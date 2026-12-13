import type { Candle,Tick,Timeframe } from "../core/types";
import type { FeedAdapter } from "./types";
import type { FeedStatus } from "./shared-socket";
export type MockEvent={kind:"tick";tick:Tick}|{kind:"disconnect"}|{kind:"reconnect"};
/** Caller drives time; seeded history and chaos are repeatable without network access. */
export class MockFeed implements FeedAdapter {
  private readonly listeners=new Map<string,Set<(event:MockEvent)=>void>>();
  private readonly history:Map<string,Candle[]>;
  private readonly prices=new Map<string,number>();
  private randomState:number;
  constructor(history:ReadonlyMap<string,readonly Candle[]>,readonly seed:number){this.history=new Map([...history].map(([s,c])=>[s,c.map(v=>({...v}))]));this.randomState=seed>>>0;}
  private random():number{this.randomState=(this.randomState*1664525+1013904223)>>>0;return this.randomState/4294967296;}
  static generated(symbol:string,start:number,count:number,seed:number):MockFeed{
    if(!Number.isSafeInteger(start)||!Number.isInteger(count)||count<0)throw new RangeError("mock history");
    const feed=new MockFeed(new Map(),seed),candles:Candle[]=[];let price=91_000;
    for(let i=0;i<count;i++){const t=start+i*60_000;if(i===Math.floor(count*.7))continue;const o=price,c=o+(feed.random()-.5)*250,h=Math.max(o,c)+feed.random()*80,l=Math.min(o,c)-feed.random()*80;candles.push({t,o,h,l,c,v:i%17===0?null:10+feed.random()*40,rev:1,closed:i<count-1});price=c;}
    feed.history.set(symbol,candles);feed.prices.set(symbol,price);return feed;
  }
  async loadHistory(symbol:string,_timeframe:Timeframe,from:number,to:number,signal:AbortSignal):Promise<readonly Candle[]>{if(signal.aborted)throw signal.reason;return(this.history.get(symbol)??[]).filter(c=>c.t>=from&&c.t<to).map(c=>({...c}));}
  correct(symbol:string,candle:Candle):void{const rows=this.history.get(symbol)??[];const index=rows.findIndex(c=>c.t===candle.t);if(index>=0)rows[index]={...candle};else rows.push({...candle});rows.sort((a,b)=>a.t-b.t);this.history.set(symbol,rows);}
  subscribe(symbol:string,onTick:(tick:Tick)=>void,onStatus:(status:FeedStatus)=>void):()=>void{const callback=(event:MockEvent)=>{if(event.kind==="tick")onTick(event.tick);else onStatus(event.kind==="reconnect"?"connected":"disconnected");};const set=this.listeners.get(symbol)??new Set();set.add(callback);this.listeners.set(symbol,set);onStatus("connected");return()=>{set.delete(callback);if(!set.size)this.listeners.delete(symbol);};}
  emit(symbol:string,event:MockEvent):void{for(const listener of this.listeners.get(symbol)??[])listener(event);}
  nextTick(symbol:string,t:number):Tick{const price=(this.prices.get(symbol)??91_000)+(this.random()-.5)*100;this.prices.set(symbol,price);return{symbol,t,price};}
  /** Duplicate, late tick, gap, stale event, reconnect and later correction input. Prices are offsets from the current simulated price so the scale stays realistic. */
  chaos(symbol:string,start:number):readonly MockEvent[]{const base=(this.prices.get(symbol)??100)+this.seed%100;const tick=(t:number,delta:number):MockEvent=>({kind:"tick",tick:{symbol,t,price:base+delta}});return[tick(start,0),tick(start,0),tick(start+120_000,3),tick(start+1_000,1),{kind:"disconnect"},tick(start-60_000,-1),{kind:"reconnect"},tick(start+120_000,4)];}
}
