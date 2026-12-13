import type { Candle, Tick, Timeframe } from "../core/types";
import { bucketStart } from "../core/aggregate";
import { timeframeMs } from "../core/scales";
import type { FeedAdapter } from "./types";
import type { FeedStatus } from "./shared-socket";
/** Owns a symbol's history/live race and serial, cancellable backfill. */
export class FeedSession {
  private stopLive:(()=>void)|undefined;
  private readonly abort=new AbortController();
  private loading=false;
  private destroyed=false;
  private buffered:Tick[]=[];
  private overflowed=false;
  private hadDisconnect=false;
  private lastTime=0;
  private backfill:Promise<void>|undefined;
  constructor(private readonly adapter:FeedAdapter,private readonly symbol:string,private readonly timeframe:Timeframe,private readonly onHistory:(candles:readonly Candle[],kind:"initial"|"backfill")=>void,private readonly onTick:(tick:Tick)=>void,private readonly onStatus:(state:FeedStatus)=>void,private readonly maxBuffer=2048,private readonly now:()=>number=Date.now){if(!Number.isInteger(maxBuffer)||maxBuffer<1)throw new RangeError("buffer");}
  async start(from:number,to:number):Promise<void>{
    if(this.stopLive||this.destroyed)throw new Error("session already started or destroyed");
    this.lastTime=from;this.loading=true;
    this.stopLive=this.adapter.subscribe(this.symbol,tick=>{
      if(this.destroyed||tick.symbol!==this.symbol)return;
      if(this.loading){if(this.buffered.length>=this.maxBuffer){this.overflowed=true;this.onStatus("degraded");return;}this.buffered.push(tick);}
      else{this.lastTime=Math.max(this.lastTime,tick.t);this.onTick(tick);}
    },state=>{
      if(this.destroyed)return;
      this.onStatus(state);
      if(state==="disconnected"||state==="reconnecting")this.hadDisconnect=true;
      if(state==="connected"&&!this.loading&&this.hadDisconnect){this.hadDisconnect=false;void this.recover();}
    });
    try{
      const history=await this.adapter.loadHistory(this.symbol,this.timeframe,from,to,this.abort.signal);
      if(this.destroyed)return;
      this.onHistory(history,"initial");
      for(const candle of history)this.lastTime=Math.max(this.lastTime,candle.t);
      this.buffered.sort((a,b)=>a.t-b.t);
      for(const tick of this.buffered){this.lastTime=Math.max(this.lastTime,tick.t);this.onTick(tick);}
      this.buffered=[];this.loading=false;
      if(this.overflowed||this.hadDisconnect){this.overflowed=false;this.hadDisconnect=false;await this.recover();}
    }catch(error){this.loading=false;this.buffered=[];if(!this.destroyed){this.stopLive?.();this.stopLive=undefined;throw error;}}
  }
  private recover():Promise<void>{
    if(this.backfill)return this.backfill;
    const end=bucketStart(this.now(),this.timeframe),from=Math.max(0,end-86_400_000,this.lastTime-timeframeMs[this.timeframe]);
    if(end<=from)return Promise.resolve();
    const task=(async()=>{try{const history=await this.adapter.loadHistory(this.symbol,this.timeframe,from,end,this.abort.signal);if(!this.destroyed)this.onHistory(history,"backfill");}catch{if(!this.destroyed)this.onStatus("degraded");}})();
    this.backfill=task;void task.finally(()=>{if(this.backfill===task)this.backfill=undefined;});return task;
  }
  destroy():void{if(this.destroyed)return;this.destroyed=true;this.abort.abort();this.stopLive?.();this.stopLive=undefined;this.buffered=[];}
}
