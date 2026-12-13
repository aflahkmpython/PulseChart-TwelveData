import type { Candle,Tick,Timeframe } from "../core/types";
import type { FeedAdapter } from "./types";
import type { FeedStatus } from "./shared-socket";
export type RelayFeedOptions={baseUrl?:string;eventSource?:(url:string)=>EventSource;random?:()=>number;maxDelayMs?:number};
/**
 * Same-origin browser adapter for the PulseChart relay (local or hosted). Holds no provider key.
 * EventSource retries network drops itself; when the relay answers with an error status (for example 503 while
 * restarting or at its client limit) the browser gives up, so this adapter reopens with bounded, jittered backoff.
 */
export class LocalRelayFeed implements FeedAdapter {
  private readonly base:string;private readonly open:(url:string)=>EventSource;private readonly random:()=>number;private readonly maxDelay:number;
  constructor(options:RelayFeedOptions={}){this.base=options.baseUrl??"";this.open=options.eventSource??(url=>new EventSource(url));this.random=options.random??Math.random;this.maxDelay=options.maxDelayMs??30_000;}
  async loadHistory(symbol:string,timeframe:Timeframe,from:number,to:number,signal:AbortSignal):Promise<readonly Candle[]>{
    const query=new URLSearchParams({symbol,timeframe,from:String(from),to:String(to)});
    const response=await fetch(`${this.base}/api/history?${query}`,{signal,cache:"no-store"});if(!response.ok)throw new Error(`relay history HTTP ${response.status}`);
    const body:unknown=await response.json();if(!Array.isArray(body))throw new Error("invalid relay history");return body as Candle[];
  }
  subscribe(symbol:string,onTick:(tick:Tick)=>void,onStatus:(status:FeedStatus)=>void):()=>void{
    const url=`${this.base}/api/events?${new URLSearchParams({symbol})}`;
    let source:EventSource|undefined,timer:ReturnType<typeof setTimeout>|undefined,attempts=0,closed=false;
    const connect=()=>{
      timer=undefined;if(closed)return;
      const current=this.open(url);source=current;
      current.onopen=()=>{attempts=0;};
      current.addEventListener("tick",event=>{try{onTick(JSON.parse((event as MessageEvent).data) as Tick);}catch{}});
      current.addEventListener("status",event=>{try{onStatus(JSON.parse((event as MessageEvent).data) as FeedStatus);}catch{}});
      current.onerror=()=>{
        if(closed||current!==source)return;
        onStatus("disconnected");
        if(current.readyState!==2)return;// CONNECTING: the browser is already retrying.
        current.close();const delay=Math.min(1000*2**attempts,this.maxDelay)+Math.floor(this.random()*500);attempts=Math.min(attempts+1,10);
        onStatus("reconnecting");timer=setTimeout(connect,delay);
      };
    };
    connect();
    return()=>{if(closed)return;closed=true;if(timer!==undefined)clearTimeout(timer);timer=undefined;source?.close();source=undefined;};
  }
}
