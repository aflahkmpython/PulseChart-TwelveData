import { createServer,type ServerResponse,type IncomingMessage } from "node:http";
import { readFileSync,existsSync,createReadStream,statSync } from "node:fs";
import { resolve,sep,extname } from "node:path";
import { TwelveDataFeed } from "../src/feed/twelve-data";
import { RequestScheduler } from "../src/feed/scheduler";
import type { FeedStatus } from "../src/feed/shared-socket";
import { resolveConfig,parseDotenv,clientIp,normalizeWindow,ClientLimiter,RateLimiter,HistoryCache } from "./config";

// ---- configuration: process.env (hosting) first, then .env.local (local development only) ----
const envFile=resolve(process.cwd(),".env.local");
const config=resolveConfig(process.env,existsSync(envFile)?parseDotenv(readFileSync(envFile,"utf8")):{});
const builtRoot=resolve(import.meta.dirname,"../demo");
const root=existsSync(builtRoot)?builtRoot:resolve(process.cwd(),"dist/demo");

// ---- upstream: one shared provider WebSocket and one credit-aware REST scheduler for every browser ----
const feed=config.live==="enabled"&&config.key?new TwelveDataFeed(config.key,new RequestScheduler(config.creditsPerMinute)):undefined;
const lifetime=new AbortController();
const streams=new Set<ServerResponse>();
const clients=new ClientLimiter(config.maxClients,config.maxClientsPerIp);
const historyRate=new RateLimiter(config.historyPerIpPerMinute);
const historyCache=new HistoryCache();
let pendingHistory=0,shuttingDown=false;

const security={"x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"SAMEORIGIN",
  "content-security-policy":"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"};
const json=(res:ServerResponse,status:number,body:unknown,extra:Record<string,string>={})=>{res.writeHead(status,{...security,"content-type":"application/json; charset=utf-8","cache-control":"no-store",...extra});res.end(JSON.stringify(body));};
const event=(res:ServerResponse,type:"tick"|"status",body:unknown)=>{if(!res.destroyed&&!res.writableEnded)res.write(`event: ${type}\ndata: ${JSON.stringify(body)}\n\n`);};
const ipOf=(req:IncomingMessage)=>clientIp(req.headers["x-forwarded-for"],req.socket.remoteAddress,config.trustProxy);
const mime:Record<string,string>={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png",".svg":"image/svg+xml",".ico":"image/x-icon",".json":"application/json; charset=utf-8"};

async function history(req:IncomingMessage,res:ServerResponse,url:URL):Promise<void>{
  const symbol=url.searchParams.get("symbol")??"";
  if(!feed||!config.symbols.includes(symbol)||url.searchParams.get("timeframe")!=="1m"){json(res,403,{error:"live data unavailable for this symbol"});return;}
  const window=normalizeWindow(Number(url.searchParams.get("from")),Number(url.searchParams.get("to")),Date.now());
  if(!window){json(res,400,{error:"invalid range"});return;}
  if(!historyRate.allow(ipOf(req),Date.now())){json(res,429,{error:"too many history requests"},{"retry-after":"30"});return;}
  const key=`${symbol}|${window.from}|${window.to}`;
  // Coalesced and cached: concurrent clients asking for the same minute-aligned window cost one provider request.
  if(!historyCache.has(key,Date.now())&&pendingHistory>=config.maxPendingHistory){json(res,503,{error:"history busy"},{"retry-after":"5"});return;}
  try{
    const body=await historyCache.get(key,Date.now(),async()=>{pendingHistory++;try{return JSON.stringify(await feed.loadHistory(symbol,"1m",window.from,window.to,lifetime.signal));}finally{pendingHistory--;}});
    if(res.destroyed)return;
    res.writeHead(200,{...security,"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(body);
  }catch{if(!res.destroyed&&!res.headersSent)json(res,503,{error:"history unavailable"},{"retry-after":"10"});}
}

function events(req:IncomingMessage,res:ServerResponse,url:URL):void{
  const symbol=url.searchParams.get("symbol")??"";
  if(!feed||!config.symbols.includes(symbol)){json(res,403,{error:"live data unavailable for this symbol"});return;}
  if(shuttingDown){json(res,503,{error:"restarting"},{"retry-after":"5"});return;}
  const release=clients.acquire(ipOf(req));
  if(!release){json(res,503,{error:"too many live connections"},{"retry-after":"30"});return;}
  res.writeHead(200,{...security,"content-type":"text/event-stream; charset=utf-8","cache-control":"no-store","connection":"keep-alive","x-accel-buffering":"no"});
  res.write("retry: 3000\n: pulsechart relay\n\n");streams.add(res);
  const stop=feed.subscribe(symbol,tick=>event(res,"tick",tick),(status:FeedStatus)=>event(res,"status",status));
  const keepalive=setInterval(()=>{if(!res.destroyed)res.write(": keepalive\n\n");},15_000);
  res.on("close",()=>{streams.delete(res);clearInterval(keepalive);stop();release();});
}

function statics(req:IncomingMessage,res:ServerResponse,url:URL):void{
  let pathname:string;try{pathname=decodeURIComponent(url.pathname);}catch{json(res,400,{error:"bad path"});return;}
  const path=resolve(root,"."+pathname);if(path!==root&&!path.startsWith(root+sep)){json(res,403,{error:"forbidden"});return;}
  const file=path===root||pathname.endsWith("/")?resolve(path,"index.html"):path;
  let size:number;try{const s=statSync(file);if(!s.isFile())throw new Error("not a file");size=s.size;}catch{json(res,404,{error:"not found"});return;}
  // Vite fingerprints everything under /assets/, so those may be cached forever; HTML must revalidate.
  res.writeHead(200,{...security,"content-type":mime[extname(file)]??"application/octet-stream","content-length":String(size),"cache-control":pathname.startsWith("/assets/")?"public, max-age=31536000, immutable":"no-cache"});
  if(req.method==="HEAD"){res.end();return;}
  createReadStream(file).on("error",()=>res.destroy()).pipe(res);
}

const server=createServer((req,res)=>{
  if(req.method!=="GET"&&req.method!=="HEAD"){json(res,405,{error:"method not allowed"},{allow:"GET, HEAD"});return;}
  const url=new URL(req.url??"/","http://relay.invalid");
  switch(url.pathname){
    case "/healthz":json(res,shuttingDown?503:200,{status:shuttingDown?"shutting-down":"ok",live:config.live});return;
    case "/api/config":json(res,200,{liveAvailable:config.live==="enabled",state:config.live,provider:"Twelve Data",symbol:config.symbols[0]??null,symbols:config.symbols});return;
    case "/api/diagnostics":json(res,200,{streams:streams.size,pendingHistory,cachedHistory:historyCache.size,...(feed?feed.diagnostics():{socketState:"disabled",symbols:0,connections:0})});return;
    case "/api/history":if(req.method!=="GET"){json(res,405,{error:"method not allowed"});return;}void history(req,res,url);return;
    case "/api/events":if(req.method!=="GET"){json(res,405,{error:"method not allowed"});return;}events(req,res,url);return;
    default:if(url.pathname.startsWith("/api/")){json(res,404,{error:"not found"});return;}statics(req,res,url);
  }
});
server.keepAliveTimeout=65_000;server.headersTimeout=66_000;
server.listen(config.port,config.host,()=>{process.stdout.write(`PulseChart relay on ${config.host}:${config.port}; live: ${config.live}${config.live==="enabled"?` (${config.symbols.join(", ")})`:""}\n`);});

// ---- graceful shutdown: stop accepting, tell browsers to reconnect, release the upstream socket, then exit ----
function shutdown(signal:string):void{
  if(shuttingDown)return;shuttingDown=true;process.stdout.write(`${signal}: shutting down\n`);
  server.close(()=>process.exit(0));
  for(const res of streams){event(res,"status","reconnecting");res.end();}streams.clear();
  lifetime.abort();feed?.destroy();historyCache.clear();server.closeIdleConnections();
  setTimeout(()=>{server.closeAllConnections();process.exit(0);},8_000).unref();
}
process.on("SIGINT",()=>shutdown("SIGINT"));process.on("SIGTERM",()=>shutdown("SIGTERM"));
