import type { Candle, Tick, Timeframe } from "../core/types";
import { timeframeMs } from "../core/scales";
import { bucketStart } from "../core/aggregate";
import type { FeedAdapter } from "./types";
import { RequestScheduler } from "./scheduler";
import { SharedTwelveSocket,type FeedStatus } from "./shared-socket";
const intervals:Record<Timeframe,string>={"1m":"1min","5m":"5min","15m":"15min","1h":"1h"};
class ApiError extends Error{constructor(readonly status:number,readonly retryAfterMs=0){super(`Twelve Data HTTP ${status}`);}}
/** Trusted-host adapter. The key never enters the public library or demo bundle. */
export class TwelveDataFeed implements FeedAdapter {
  private readonly pending=new Map<string,Promise<readonly Candle[]>>();
  private readonly cache=new Map<string,{at:number;value:readonly Candle[]}>();
  private readonly socket:SharedTwelveSocket;
  private readonly abort=new AbortController();
  private readonly ownsSocket:boolean;
  private destroyed=false;
  constructor(private readonly key:string,private readonly scheduler:RequestScheduler,private readonly fetcher:typeof fetch=fetch,socketFactory:(url:string)=>WebSocket=url=>new WebSocket(url),sharedSocket?:SharedTwelveSocket,private readonly now:()=>number=Date.now){
    if(!key||key==="replace_with_hackathon_key")throw new Error("Twelve Data credential required");
    this.socket=sharedSocket??new SharedTwelveSocket(key,{socketFactory});this.ownsSocket=!sharedSocket;
  }
  loadHistory(symbol:string,timeframe:Timeframe,from:number,to:number,signal:AbortSignal):Promise<readonly Candle[]>{
    if(this.destroyed)return Promise.reject(new Error("adapter destroyed"));
    if(signal.aborted)return Promise.reject(signal.reason);
    if(!symbol||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<=from)return Promise.reject(new RangeError("history range"));
    const id=`${symbol}|${timeframe}|${from}|${to}`;
    const cached=this.cache.get(id);if(cached&&this.now()-cached.at<30_000)return Promise.resolve(cached.value.map(c=>({...c})));
    const prior=this.pending.get(id);if(prior)return prior;
    const combined=AbortSignal.any([signal,this.abort.signal]);
    const task=this.scheduler.run(id,combined,async()=>{
      const params=new URLSearchParams({symbol,interval:intervals[timeframe],start_date:new Date(from).toISOString(),end_date:new Date(to).toISOString(),outputsize:"5000",timezone:"UTC",format:"JSON"});
      const response=await this.fetcher(`https://api.twelvedata.com/time_series?${params}`,{headers:{Authorization:`apikey ${this.key}`},signal:combined});
      if(!response.ok){const retry=Number(response.headers?.get("Retry-After"));throw new ApiError(response.status,response.status===429&&Number.isFinite(retry)?Math.max(0,retry*1000):0);}
      const body:unknown=await response.json();
      if(!body||typeof body!=="object"||!("values" in body)||!Array.isArray(body.values))throw new Error("invalid history response");
      const values=body.values as Record<string,unknown>[];
      const out:Candle[]=values.map(v=>{
        const stamp=String(v.datetime);if(!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(stamp))throw new Error("invalid UTC timestamp");
        const t=Date.parse(stamp.replace(" ","T")+"Z");
        const c:Candle={t,o:Number(v.open),h:Number(v.high),l:Number(v.low),c:Number(v.close),v:v.volume==null?null:Number(v.volume),rev:1,closed:t+timeframeMs[timeframe]<=this.now()};
        if(!Number.isSafeInteger(t)||t%timeframeMs[timeframe]!==0||![c.o,c.h,c.l,c.c].every(Number.isFinite)||c.l<=0||c.l>Math.min(c.o,c.c)||c.h<Math.max(c.o,c.c)||(c.v!==null&&(!Number.isFinite(c.v)||c.v<0)))throw new Error("invalid history candle");
        return c;
      }).filter(c=>c.t>=from&&c.t<to).sort((a,b)=>a.t-b.t);
      if(to<=bucketStart(this.now(),timeframe))this.cache.set(id,{at:this.now(),value:out.map(c=>({...c}))});
      return out;
    });
    this.pending.set(id,task);void task.finally(()=>{if(this.pending.get(id)===task)this.pending.delete(id);}).catch(()=>{});return task;
  }
  subscribe(symbol:string,onTick:(tick:Tick)=>void,onStatus:(status:FeedStatus)=>void):()=>void{if(this.destroyed)throw new Error("adapter destroyed");return this.socket.subscribe(symbol,onTick,onStatus);}
  /** Resource counts for local verification; contains no market data or credential. */
  diagnostics():{socketState:string;symbols:number;connections:number}{return{socketState:this.socket.state,symbols:this.socket.symbols,connections:this.socket.connectionCount};}
  destroy():void{if(this.destroyed)return;this.destroyed=true;this.abort.abort();if(this.ownsSocket)this.socket.destroy();this.cache.clear();}
}
