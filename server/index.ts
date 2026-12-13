import { createServer,type ServerResponse } from "node:http";
import { readFileSync,existsSync,createReadStream } from "node:fs";
import { resolve,sep,extname } from "node:path";
import { TwelveDataFeed } from "../src/feed/twelve-data";
import { RequestScheduler } from "../src/feed/scheduler";
import type { FeedStatus } from "../src/feed/shared-socket";
const root=resolve(process.cwd(),"dist/demo");
function config():Record<string,string>{const file=resolve(process.cwd(),".env.local");if(!existsSync(file))return{};const out:Record<string,string>={};for(const line of readFileSync(file,"utf8").split(/\r?\n/)){if(!line.includes("=")||line.trimStart().startsWith("#"))continue;const n=line.indexOf("=");out[line.slice(0,n).trim()]=line.slice(n+1).trim().replace(/^["']|["']$/g,"");}return out;}
const env=config(),symbol=env.TWELVE_DATA_ALLOWED_SYMBOL;
const enabled=process.env.PULSECHART_LOCAL_LIVE==="1"&&!!env.TWELVE_DATA_API_KEY&&!!symbol;
const configured=Number(env.TWELVE_DATA_REST_CREDITS_PER_MINUTE)||610;
const credits=Math.min(480,configured,610);
const feed=enabled?new TwelveDataFeed(env.TWELVE_DATA_API_KEY!,new RequestScheduler(credits)):undefined;
const streams=new Set<ServerResponse>();let pendingHistory=0;
const port=Number(process.env.PULSECHART_PORT)||4174;
const json=(res:ServerResponse,status:number,body:unknown)=>{res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});res.end(JSON.stringify(body));};
const event=(res:ServerResponse,type:"tick"|"status",body:unknown)=>{if(!res.destroyed)res.write(`event: ${type}\ndata: ${JSON.stringify(body)}\n\n`);};
const server=createServer(async(req,res)=>{
  if(req.method!=="GET"){json(res,405,{error:"method not allowed"});return;}
  const url=new URL(req.url??"/","http://127.0.0.1");
  if(url.pathname==="/api/config"){json(res,200,{liveAvailable:enabled,symbol:enabled?symbol:null,mode:enabled?"local-live":"simulation"});return;}
  if(url.pathname==="/api/diagnostics"){json(res,200,{streams:streams.size,pendingHistory,...(feed?feed.diagnostics():{socketState:"disabled",symbols:0,connections:0})});return;}
  if(url.pathname==="/api/history"){
    if(!feed||url.searchParams.get("symbol")!==symbol||url.searchParams.get("timeframe")!=="1m"){json(res,403,{error:"local live unavailable"});return;}
    const from=Number(url.searchParams.get("from")),to=Number(url.searchParams.get("to"));
    if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<=from||to-from>86_400_000||to>Date.now()+60_000){json(res,400,{error:"invalid range"});return;}
    const abort=new AbortController();req.on("aborted",()=>abort.abort());res.on("close",()=>{if(!res.writableEnded)abort.abort();});
    pendingHistory++;try{json(res,200,await feed.loadHistory(symbol!,"1m",from,to,abort.signal));}catch{if(!res.destroyed)json(res,503,{error:"history unavailable"});}finally{pendingHistory--;}return;
  }
  if(url.pathname==="/api/events"){
    if(!feed||url.searchParams.get("symbol")!==symbol){json(res,403,{error:"local live unavailable"});return;}
    res.writeHead(200,{"content-type":"text/event-stream; charset=utf-8","cache-control":"no-store","connection":"keep-alive","x-content-type-options":"nosniff"});res.write(": local relay\n\n");streams.add(res);
    const stop=feed.subscribe(symbol!,tick=>event(res,"tick",tick),(status:FeedStatus)=>event(res,"status",status));
    const keepalive=setInterval(()=>{if(!res.destroyed)res.write(": keepalive\n\n");},15_000);
    res.on("close",()=>{streams.delete(res);clearInterval(keepalive);stop();});return;
  }
  const path=resolve(root,"."+url.pathname);if(path!==root&&!path.startsWith(root+sep)){json(res,403,{error:"forbidden"});return;}
  const file=path===root?resolve(root,"index.html"):path;if(!existsSync(file)){json(res,404,{error:"not found"});return;}
  const mime:Record<string,string>={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png"};
  res.writeHead(200,{"content-type":mime[extname(file)]??"application/octet-stream","x-content-type-options":"nosniff"});createReadStream(file).pipe(res);
});
server.listen(port,"127.0.0.1",()=>{process.stdout.write(`PulseChart local relay on 127.0.0.1:${port}; ${enabled?"local live test enabled":"simulation only"}\n`);});
const stop=()=>{for(const res of streams){event(res,"status","disconnected");res.end();}streams.clear();feed?.destroy();server.close();};process.on("SIGINT",stop);process.on("SIGTERM",stop);
