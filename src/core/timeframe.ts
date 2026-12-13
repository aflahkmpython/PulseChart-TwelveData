import type { Candle, Timeframe } from "./types";
import { bucketStart } from "./aggregate";
import { timeframeMs } from "./scales";
/** Aggregate lower-resolution OHLCV without filling missing source intervals. */
export function aggregateCandles(source:readonly Candle[],sourceTimeframe:Timeframe,target:Timeframe):Candle[]{
  const from=timeframeMs[sourceTimeframe],to=timeframeMs[target];if(to<from||to%from!==0)throw new RangeError("timeframe");
  const sorted=[...source].sort((a,b)=>a.t-b.t),out:Candle[]=[];let group:Candle[]=[];let bucket=-1;
  const flush=()=>{if(!group.length)return;const first=group[0]!,last=group[group.length-1]!;const complete=group.length===to/from&&group.every((c,i)=>c.closed&&c.t===bucket+i*from);out.push({t:bucket,o:first.o,h:Math.max(...group.map(c=>c.h)),l:Math.min(...group.map(c=>c.l)),c:last.c,v:group.every(c=>c.v!==null)?group.reduce((n,c)=>n+c.v!,0):null,rev:Math.max(...group.map(c=>c.rev)),closed:complete});};
  for(const c of sorted){const b=bucketStart(c.t,target);if(b!==bucket){flush();group=[];bucket=b;}if(group[group.length-1]?.t===c.t)throw new Error("duplicate source bucket");group.push(c);}flush();return out;
}
