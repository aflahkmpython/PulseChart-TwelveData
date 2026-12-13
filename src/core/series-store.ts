import type { Candle, Timeframe } from "./types";
import { timeframeMs } from "./scales";

export function validateCandle(c: Candle): void {
  if (!Number.isSafeInteger(c.t) || c.t < 0 || !Number.isSafeInteger(c.rev) || c.rev < 0 || ![c.o,c.h,c.l,c.c].every(Number.isFinite) || c.o <= 0 || c.c <= 0 || c.l <= 0 || c.l > Math.min(c.o,c.c) || c.h < Math.max(c.o,c.c) || c.h < c.l || (c.v !== null && (!Number.isFinite(c.v) || c.v < 0))) throw new TypeError("invalid candle");
}
function lowerBound(items: readonly Candle[], t: number): number { let lo=0,hi=items.length; while(lo<hi){const mid=(lo+hi)>>>1;if(items[mid]!.t<t)lo=mid+1;else hi=mid;}return lo; }
const clone = (c: Candle): Candle => ({...c});

/** Independently keyed, ordered private series. Returned candles are copies. */
export class SeriesStore {
  private readonly data = new Map<string,Candle[]>();
  constructor(private readonly maxCandles = 50_000) { if (!Number.isInteger(maxCandles)||maxCandles<1) throw new RangeError("maxCandles"); }
  private key(symbol: string, timeframe: Timeframe): string { if (!symbol) throw new TypeError("symbol"); return `${symbol.length}:${symbol}:${timeframe}`; }
  setHistory(symbol: string, timeframe: Timeframe, candles: readonly Candle[]): void {
    const sorted=candles.map(c=>{validateCandle(c);if(c.t%timeframeMs[timeframe]!==0)throw new TypeError("misaligned candle");return clone(c);}).sort((a,b)=>a.t-b.t);
    const unique:Candle[]=[];
    for(const c of sorted){const last=unique[unique.length-1];if(last?.t===c.t){if(c.rev>last.rev)unique[unique.length-1]=c;else if(c.rev===last.rev && JSON.stringify(c)!==JSON.stringify(last)) throw new Error("conflicting history revision");}else unique.push(c);}
    this.data.set(this.key(symbol,timeframe),unique.slice(-this.maxCandles));
  }
  upsert(symbol:string,timeframe:Timeframe,incoming:Candle,authoritative=false):"inserted"|"updated"|"duplicate"|"stale" {
    validateCandle(incoming);
    if(incoming.t%timeframeMs[timeframe]!==0)throw new TypeError("misaligned candle");
    const key=this.key(symbol,timeframe), items=this.data.get(key)??[];
    const i=lowerBound(items,incoming.t),old=items[i];
    if(old?.t===incoming.t){
      if(authoritative&&old.o===incoming.o&&old.h===incoming.h&&old.l===incoming.l&&old.c===incoming.c&&old.v===incoming.v&&old.closed===incoming.closed)return "duplicate";
      if(!authoritative && (old.closed && !incoming.closed || incoming.rev<old.rev))return "stale";
      if(!authoritative && incoming.rev===old.rev){return JSON.stringify(incoming)===JSON.stringify(old)?"duplicate":"stale";}
      const next=clone(incoming);next.rev=old.rev+1;items[i]=next;this.data.set(key,items);return "updated";
    }
    if(items.length>=this.maxCandles && incoming.t<items[0]!.t)return "stale";
    items.splice(i,0,clone(incoming));while(items.length>this.maxCandles)items.shift();this.data.set(key,items);return "inserted";
  }
  at(symbol:string,timeframe:Timeframe,t:number):Candle|undefined {const items=this.data.get(this.key(symbol,timeframe))??[];const i=lowerBound(items,t);return items[i]?.t===t?clone(items[i]!):undefined;}
  visible(symbol:string,timeframe:Timeframe,from:number,to:number):readonly Candle[]{if(!Number.isFinite(from)||!Number.isFinite(to)||to<from)throw new RangeError("range");const a=this.data.get(this.key(symbol,timeframe))??[];return a.slice(lowerBound(a,from),lowerBound(a,to)).map(clone);}
  all(symbol:string,timeframe:Timeframe):readonly Candle[]{return (this.data.get(this.key(symbol,timeframe))??[]).map(clone);}
  first(symbol:string,timeframe:Timeframe):Candle|undefined{const a=this.data.get(this.key(symbol,timeframe));return a?.[0]?clone(a[0]):undefined;}
  last(symbol:string,timeframe:Timeframe):Candle|undefined{const a=this.data.get(this.key(symbol,timeframe));return a?.at(-1)?clone(a.at(-1)!):undefined;}
  clear(symbol:string,timeframe:Timeframe):void{this.data.delete(this.key(symbol,timeframe));}
  reset():void{this.data.clear();}
}
