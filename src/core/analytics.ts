import type { Candle,Gap,Timeframe } from "./types";
import type { ExpectedSession } from "./gaps";
import type { TimeRange } from "./scales";
import { timeframeMs } from "./scales";
import { validateCandle } from "./series-store";

export type RangeAnalytics={range:TimeRange;durationMs:number;timeframe:Timeframe;availableCandles:number;expectedCandles:number|null;missingIntervals:readonly Gap[];coveragePercent:number|null;firstPrice:number|null;lastPrice:number|null;absoluteChange:number|null;percentageReturn:number|null;highestHigh:number|null;lowestLow:number|null;maximumDrawdown:number|null;realizedVolatility:number|null;totalVolume:number|null;provisional:boolean;complete:boolean;warnings:readonly string[]};
/** Finalized source-candle statistics for a half-open UTC range. nowMs is injected. */
export function analyzeRange(candles:readonly Candle[],range:TimeRange,timeframe:Timeframe,expected:ExpectedSession,nowMs:number):RangeAnalytics{
  const step=timeframeMs[timeframe];
  if(!Number.isSafeInteger(range.from)||!Number.isSafeInteger(range.to)||range.to<=range.from||!Number.isSafeInteger(nowMs)||nowMs<0)throw new RangeError("range or clock");
  const sorted=candles.filter(c=>c.t>=range.from&&c.t<range.to).map(c=>{validateCandle(c);if(c.t%step)throw new TypeError("misaligned candle");return {...c};}).sort((a,b)=>a.t-b.t);
  for(let i=1;i<sorted.length;i++)if(sorted[i]!.t===sorted[i-1]!.t)throw new TypeError("duplicate candle");
  const completeTo=Math.min(Math.floor(range.to/step)*step,Math.floor(nowMs/step)*step),from=Math.ceil(range.from/step)*step;
  const byTime=new Map(sorted.map(c=>[c.t,c]));const gaps:Gap[]=[];let expectedCount=0,unknown=0,available=0,provisional=false;
  for(let t=from;t<completeTo;t+=step){const policy=expected(t,timeframe);if(policy===false)continue;if(policy===null){unknown++;if(!byTime.has(t))appendGap(gaps,t,step,"unavailable");continue;}expectedCount++;const c=byTime.get(t);if(c?.closed)available++;else if(c)provisional=true;else appendGap(gaps,t,step,"missing");}
  for(const c of sorted)if(!c.closed||c.t+step>nowMs)provisional=true;
  const closed=sorted.filter(c=>c.closed&&c.t+step<=nowMs&&c.t>=from&&c.t+step<=range.to&&expected(c.t,timeframe)!==false);
  const first=closed[0],last=closed.at(-1);const firstPrice=first?.o??null,lastPrice=last?.c??null;
  const change=first&&last?last.c-first.o:null,ret=first&&last?last.c/first.o-1:null;
  const high=closed.length?Math.max(...closed.map(c=>c.h)):null,low=closed.length?Math.min(...closed.map(c=>c.l)):null;
  // Drawdown: running peak over ordered finalized closes across the whole range (gaps warn, never reset the peak).
  let maxDrawdown:number|null=null,peak=0;const logReturns:number[]=[];
  for(let i=0;i<closed.length;i++){const c=closed[i]!;peak=Math.max(peak,c.c);maxDrawdown=Math.min(maxDrawdown??0,c.c/peak-1);if(i>0&&c.t-closed[i-1]!.t===step)logReturns.push(Math.log(c.c/closed[i-1]!.c));}
  let volatility:number|null=null;if(logReturns.length>=2){const mean=logReturns.reduce((a,b)=>a+b,0)/logReturns.length;volatility=Math.sqrt(logReturns.reduce((n,v)=>n+(v-mean)**2,0)/(logReturns.length-1));}
  const expectedCandles=unknown?null:expectedCount,coverage=expectedCandles===null?null:expectedCount?available/expectedCount*100:null;
  const complete=unknown===0&&expectedCount===available&&!provisional&&gaps.every(g=>g.state!=="missing");
  const volume=complete&&closed.every(c=>c.v!==null)?closed.reduce((n,c)=>n+c.v!,0):null;
  const warnings:string[]=[];if(range.from%step||range.to%step)warnings.push("Partial boundary intervals excluded from finalized statistics");if(unknown)warnings.push("Trading-session expectations unavailable for part of this range");if(gaps.some(g=>g.state==="missing"))warnings.push("Missing expected intervals; range statistics may be incomplete, drawdown spans gaps and volatility skips gap-crossing returns");if(provisional)warnings.push("Unfinished or provisional candle excluded from finalized statistics");if(closed.some(c=>c.v===null))warnings.push("Source volume unavailable; total volume withheld");if(volatility===null)warnings.push("At least two contiguous log returns are required for volatility");if(!closed.length)warnings.push("No finalized candles in this range");
  return{range:{...range},durationMs:range.to-range.from,timeframe,availableCandles:available,expectedCandles,missingIntervals:gaps,coveragePercent:coverage,firstPrice,lastPrice,absoluteChange:change,percentageReturn:ret,highestHigh:high,lowestLow:low,maximumDrawdown:maxDrawdown,realizedVolatility:volatility,totalVolume:volume,provisional,complete,warnings};
}
function appendGap(out:Gap[],t:number,step:number,state:Gap["state"]):void{const last=out.at(-1);if(last&&last.state===state&&last.to===t)last.to=t+step;else out.push({from:t,to:t+step,state});}
export type AnalyticalSnapshot={schemaVersion:1;symbol:string;source:string;simulated:boolean;timeframe:Timeframe;range:{startUtc:string;endUtc:string};calculatedAtUtc:string;return:number|null;drawdown:number|null;volatility:number|null;highest:number|null;lowest:number|null;volume:number|null;availableCandles:number;expectedCandles:number|null;missingIntervals:readonly Gap[];coveragePercent:number|null;provisional:boolean;complete:boolean;warnings:readonly string[]};
export function exportAnalytics(symbol:string,source:string,simulated:boolean,analytics:RangeAnalytics,nowMs:number):AnalyticalSnapshot{
  if(!symbol||!source||!Number.isSafeInteger(nowMs)||nowMs<0)throw new RangeError("snapshot metadata");
  const f=(n:number|null)=>n!==null&&Number.isFinite(n)?n:null;
  return{schemaVersion:1,symbol,source,simulated,timeframe:analytics.timeframe,range:{startUtc:new Date(analytics.range.from).toISOString(),endUtc:new Date(analytics.range.to).toISOString()},calculatedAtUtc:new Date(nowMs).toISOString(),return:f(analytics.percentageReturn),drawdown:f(analytics.maximumDrawdown),volatility:f(analytics.realizedVolatility),highest:f(analytics.highestHigh),lowest:f(analytics.lowestLow),volume:f(analytics.totalVolume),availableCandles:analytics.availableCandles,expectedCandles:analytics.expectedCandles,coveragePercent:f(analytics.coveragePercent),missingIntervals:analytics.missingIntervals.map(g=>({...g})),provisional:analytics.provisional,complete:analytics.complete,warnings:[...analytics.warnings]};
}
