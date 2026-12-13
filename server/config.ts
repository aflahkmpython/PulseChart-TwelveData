/** Pure relay configuration, limits and caching. No I/O here, so it is testable in Node. */
export type LiveState="enabled"|"disabled"|"missing-credentials"|"not-authorized";
export type RelayConfig={
  host:string;port:number;publicHost:boolean;
  key:string|undefined;symbols:readonly string[];creditsPerMinute:number;
  live:LiveState;trustProxy:boolean;
  maxClients:number;maxClientsPerIp:number;maxPendingHistory:number;historyPerIpPerMinute:number;
};
type Env=Readonly<Record<string,string|undefined>>;
const SYMBOL=/^[A-Z0-9]{1,12}(?:[/:.-][A-Z0-9]{1,12})?$/;
const PLACEHOLDER=/^replace_with_/;
const int=(value:string|undefined,fallback:number,min:number,max:number)=>{const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;};
export const isLoopback=(host:string)=>host==="127.0.0.1"||host==="::1"||host==="localhost";

/** Parses a dotenv file body. Only used locally; hosting platforms inject process.env directly. */
export function parseDotenv(text:string):Record<string,string>{
  const out:Record<string,string>={};
  for(const line of text.split(/\r?\n/)){if(!line.includes("=")||line.trimStart().startsWith("#"))continue;const n=line.indexOf("=");out[line.slice(0,n).trim()]=line.slice(n+1).trim().replace(/^["']|["']$/g,"");}
  return out;
}

/**
 * Resolves configuration. Precedence: process environment, then the local .env.local file.
 * Live data needs PULSECHART_LIVE_ENABLED=1 (legacy PULSECHART_LOCAL_LIVE=1), a key and an allowed symbol.
 * On any non-loopback host it also needs PULSECHART_PUBLIC_LIVE_AUTHORIZED=1, set only once public display is authorized.
 */
export function resolveConfig(processEnv:Env,fileEnv:Env={}):RelayConfig{
  const get=(name:string)=>{const v=processEnv[name]??fileEnv[name];return v===undefined||v===""||PLACEHOLDER.test(v)?undefined:v;};
  const hosted=processEnv.PORT!==undefined||processEnv.NODE_ENV==="production";
  const host=get("HOST")??(hosted?"0.0.0.0":"127.0.0.1");
  const port=int(processEnv.PORT??get("PULSECHART_PORT"),4174,1,65535);
  const symbols=(get("TWELVE_DATA_ALLOWED_SYMBOL")??"").split(",").map(s=>s.trim().toUpperCase()).filter(s=>SYMBOL.test(s)).slice(0,5);
  const key=get("TWELVE_DATA_API_KEY");
  const requested=get("PULSECHART_LIVE_ENABLED")==="1"||get("PULSECHART_LOCAL_LIVE")==="1";
  const publicHost=!isLoopback(host);
  const live:LiveState=!requested?"disabled":!key||!symbols.length?"missing-credentials":publicHost&&get("PULSECHART_PUBLIC_LIVE_AUTHORIZED")!=="1"?"not-authorized":"enabled";
  return{host,port,publicHost,key:live==="enabled"?key:undefined,symbols:live==="enabled"?symbols:[],
    // Stay below the provider's per-minute REST credit limit; 610 is the verified plan ceiling, 480 leaves headroom.
    creditsPerMinute:Math.min(480,int(get("TWELVE_DATA_REST_CREDITS_PER_MINUTE"),480,1,610)),
    live,trustProxy:get("PULSECHART_TRUST_PROXY")==="1",
    maxClients:int(get("PULSECHART_MAX_CLIENTS"),100,1,10_000),
    maxClientsPerIp:int(get("PULSECHART_MAX_CLIENTS_PER_IP"),4,1,100),
    maxPendingHistory:int(get("PULSECHART_MAX_PENDING_HISTORY"),8,1,100),
    historyPerIpPerMinute:int(get("PULSECHART_HISTORY_PER_IP_PER_MINUTE"),30,1,1000)};
}

/** Client address. X-Forwarded-For is honoured only behind a trusted proxy (Render sets it). */
export function clientIp(forwarded:string|string[]|undefined,remote:string|undefined,trustProxy:boolean):string{
  const header=Array.isArray(forwarded)?forwarded[0]:forwarded;
  const first=trustProxy?header?.split(",")[0]?.trim():undefined;
  return (first||remote||"unknown").slice(0,64);
}

const MINUTE=60_000;
/** Twelve Data returns at most 5000 rows per time_series request, so one window may span at most 5000 one-minute candles. */
export const MAX_HISTORY_CANDLES=5000;
/** Snaps a requested 1m window to minute boundaries so concurrent clients share cache keys. Returns null when invalid. */
export function normalizeWindow(from:number,to:number,now:number):{from:number;to:number}|null{
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<=from)return null;
  const end=Math.min(Math.ceil(to/MINUTE)*MINUTE,Math.floor(now/MINUTE)*MINUTE+MINUTE),start=Math.floor(from/MINUTE)*MINUTE;
  // A client clock running ahead is clamped to the server's current bucket rather than rejected.
  if(end<=start||end-start>MAX_HISTORY_CANDLES*MINUTE)return null;
  return{from:start,to:end};
}

/** Bounded concurrent-stream accounting, global and per client address. */
export class ClientLimiter{
  private readonly perIp=new Map<string,number>();private total=0;
  constructor(private readonly max:number,private readonly maxPerIp:number){}
  get size():number{return this.total;}
  acquire(ip:string):(()=>void)|null{
    const current=this.perIp.get(ip)??0;if(this.total>=this.max||current>=this.maxPerIp)return null;
    this.total++;this.perIp.set(ip,current+1);let released=false;
    return()=>{if(released)return;released=true;this.total--;const n=(this.perIp.get(ip)??1)-1;if(n<=0)this.perIp.delete(ip);else this.perIp.set(ip,n);};
  }
}

/** Fixed-window per-address request budget with a bounded address table. */
export class RateLimiter{
  private readonly windows=new Map<string,{start:number;count:number}>();
  constructor(private readonly perMinute:number,private readonly maxAddresses=10_000){}
  allow(ip:string,now:number):boolean{
    let w=this.windows.get(ip);
    if(!w||now-w.start>=MINUTE){if(!w&&this.windows.size>=this.maxAddresses){for(const [k,v] of this.windows)if(now-v.start>=MINUTE)this.windows.delete(k);if(this.windows.size>=this.maxAddresses)return false;}w={start:now,count:0};this.windows.set(ip,w);}
    if(w.count>=this.perMinute)return false;w.count++;return true;
  }
}

/** Short-lived, size-bounded cache of serialized history responses, with in-flight coalescing. Failures are not cached. */
export class HistoryCache{
  private readonly entries=new Map<string,{at:number;value:Promise<string>}>();
  constructor(private readonly ttlMs=15_000,private readonly maxEntries=64){}
  get size():number{return this.entries.size;}
  has(key:string,now:number):boolean{const hit=this.entries.get(key);return!!hit&&now-hit.at<this.ttlMs;}
  get(key:string,now:number,load:()=>Promise<string>):Promise<string>{
    const hit=this.entries.get(key);if(hit&&now-hit.at<this.ttlMs)return hit.value;
    if(hit)this.entries.delete(key);
    while(this.entries.size>=this.maxEntries){const oldest=this.entries.keys().next().value;if(oldest===undefined)break;this.entries.delete(oldest);}
    const value=load();this.entries.set(key,{at:now,value});
    value.catch(()=>{if(this.entries.get(key)?.value===value)this.entries.delete(key);});
    return value;
  }
  clear():void{this.entries.clear();}
}
