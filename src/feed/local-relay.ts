import type { Candle,Tick,Timeframe } from "../core/types";
import type { FeedAdapter } from "./types";
import type { FeedStatus } from "./shared-socket";
/** Same-origin browser adapter for the optional localhost-only relay. No provider key. */
export class LocalRelayFeed implements FeedAdapter {
  async loadHistory(symbol:string,timeframe:Timeframe,from:number,to:number,signal:AbortSignal):Promise<readonly Candle[]>{
    const query=new URLSearchParams({symbol,timeframe,from:String(from),to:String(to)});
    const response=await fetch(`/api/history?${query}`,{signal,cache:"no-store"});if(!response.ok)throw new Error(`local history HTTP ${response.status}`);
    const body:unknown=await response.json();if(!Array.isArray(body))throw new Error("invalid local history");return body as Candle[];
  }
  subscribe(symbol:string,onTick:(tick:Tick)=>void,onStatus:(status:FeedStatus)=>void):()=>void{
    const source=new EventSource(`/api/events?${new URLSearchParams({symbol})}`);
    source.addEventListener("tick",event=>{try{onTick(JSON.parse((event as MessageEvent).data) as Tick);}catch{}});
    source.addEventListener("status",event=>{try{onStatus(JSON.parse((event as MessageEvent).data) as FeedStatus);}catch{}});
    source.onerror=()=>onStatus("disconnected");
    return()=>source.close();
  }
}
