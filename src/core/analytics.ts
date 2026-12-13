import type { Candle,Gap,Timeframe } from "./types";
import type { ExpectedSession } from "./gaps";
import type { TimeRange } from "./scales";
import { timeframeMs } from "./scales";
import { validateCandle } from "./series-store";

export type RangeAnalytics={range:TimeRange;durationMs:number;timeframe:Timeframe;availableCandles:number;expectedCandles:number|null;missingIntervals:readonly Gap[];coveragePercent:number|null;firstPrice:number|null;lastPrice:number|null;absoluteChange:number|null;percentageReturn:number|null;highestHigh:number|null;lowestLow:number|null;maximumDrawdown:number|null;realizedVolatility:number|null;totalVolume:number|null;provisional:boolean;complete:boolean;warnings:readonly string[]};
/** Finalized source-candle statistics for a half-open UTC range. nowMs is injected. Linear in the candles inside the range. */
export function analyzeRange(candles:readonly Candle[],range:TimeRange,timeframe:Timeframe,expected:ExpectedSession,nowMs:number):RangeAnalytics{
  const step=timeframeMs[timeframe];
  if(!Number.isSafeInteger(range.from)||!Number.isSafeInteger(range.to)||range.to<=range.from||!Number.isSafeInteger(nowMs)||nowMs<0)throw new RangeError("range or clock");
  // Validate and order the in-range candles; input is read only, so no copies are made. Sort only when the caller's order is not ascending.
  let sorted:Candle[]=[];let ordered=true;
  for(const c of candles){if(c.t<range.from||c.t>=range.to)continue;validateCandle(c);if(c.t%step)throw new TypeError("misaligned candle");const prev=sorted[sorted.length-1];if(prev&&c.t<=prev.t)ordered=false;sorted.push(c);}
  if(!ordered){sorted=sorted.slice().sort((a,b)=>a.t-b.t);}
  for(let i=1;i<sorted.length;i++)if(sorted[i]!.t===sorted[i-1]!.t)throw new TypeError("duplicate candle");
  const completeTo=Math.min(Math.floor(range.to/step)*step,Math.floor(nowMs/step)*step),from=Math.ceil(range.from/step)*step;
  const gaps:Gap[]=[];let expectedCount=0,unknown=0,available=0,provisional=false,j=0;
  for(let t=from;t<completeTo;t+=step){
    while(j<sorted.length&&sorted[j]!.t<t)j++;const c=sorted[j]?.t===t?sorted[j]:undefined;
    const policy=expected(t,timeframe);if(policy===false)continue;
    if(policy===null){unknown++;if(!c)appendGap(gaps,t,step,"unavailable");continue;}
    expectedCount++;if(c?.closed)available++;else if(c)provisional=true;else appendGap(gaps,t,step,"missing");
  }
  const closed:Candle[]=[];let high:number|null=null,low:number|null=null,anyNullVolume=false;
  for(const c of sorted){
    if(!c.closed||c.t+step>nowMs){provisional=true;continue;}
    if(c.t<from||c.t+step>range.to||expected(c.t,timeframe)===false)continue;
    closed.push(c);high=high===null||c.h>high?c.h:high;low=low===null||c.l<low?c.l:low;if(c.v===null)anyNullVolume=true;
  }
  const first=closed[0],last=closed[closed.length-1];const firstPrice=first?.o??null,lastPrice=last?.c??null;
  const change=first&&last?last.c-first.o:null,ret=first&&last?last.c/first.o-1:null;
  // Drawdown: running peak over ordered finalized closes across the whole range (gaps warn, never reset the peak).
  // Volatility: Welford sample variance of log returns between strictly adjacent buckets only.
  let maxDrawdown:number|null=null,peak=0,count=0,mean=0,m2=0;
  for(let i=0;i<closed.length;i++){const c=closed[i]!;peak=Math.max(peak,c.c);maxDrawdown=Math.min(maxDrawdown??0,c.c/peak-1);
    if(i>0&&c.t-closed[i-1]!.t===step){const x=Math.log(c.c/closed[i-1]!.c);count++;const d=x-mean;mean+=d/count;m2+=d*(x-mean);}}
  const volatility=count>=2?Math.sqrt(m2/(count-1)):null;
  const expectedCandles=unknown?null:expectedCount,coverage=expectedCandles===null?null:expectedCount?available/expectedCount*100:null;
  const complete=unknown===0&&expectedCount===available&&!provisional&&gaps.every(g=>g.state!=="missing");
  let volume:number|null=null;if(complete&&!anyNullVolume){volume=0;for(const c of closed)volume+=c.v!;}
  const warnings:string[]=[];if(range.from%step||range.to%step)warnings.push("Partial boundary intervals excluded from finalized statistics");if(unknown)warnings.push("Trading-session expectations unavailable for part of this range");if(gaps.some(g=>g.state==="missing"))warnings.push("Missing expected intervals; range statistics may be incomplete, drawdown spans gaps and volatility skips gap-crossing returns");if(provisional)warnings.push("Unfinished or provisional candle excluded from finalized statistics");if(anyNullVolume)warnings.push("Source volume unavailable; total volume withheld");if(volatility===null)warnings.push("At least two contiguous log returns are required for volatility");if(!closed.length)warnings.push("No finalized candles in this range");
  return{range:{...range},durationMs:range.to-range.from,timeframe,availableCandles:available,expectedCandles,missingIntervals:gaps,coveragePercent:coverage,firstPrice,lastPrice,absoluteChange:change,percentageReturn:ret,highestHigh:high,lowestLow:low,maximumDrawdown:maxDrawdown,realizedVolatility:volatility,totalVolume:volume,provisional,complete,warnings};
}
function appendGap(out:Gap[],t:number,step:number,state:Gap["state"]):void{const last=out.at(-1);if(last&&last.state===state&&last.to===t)last.to=t+step;else out.push({from:t,to:t+step,state});}
export type AnalyticalSnapshot={schemaVersion:1;symbol:string;source:string;simulated:boolean;timeframe:Timeframe;range:{startUtc:string;endUtc:string};calculatedAtUtc:string;return:number|null;drawdown:number|null;volatility:number|null;highest:number|null;lowest:number|null;volume:number|null;availableCandles:number;expectedCandles:number|null;missingIntervals:readonly Gap[];coveragePercent:number|null;provisional:boolean;complete:boolean;warnings:readonly string[]};
export function exportAnalytics(symbol:string,source:string,simulated:boolean,analytics:RangeAnalytics,nowMs:number):AnalyticalSnapshot{
  if(!symbol||!source||!Number.isSafeInteger(nowMs)||nowMs<0)throw new RangeError("snapshot metadata");
  const f=(n:number|null)=>n!==null&&Number.isFinite(n)?n:null;
  return{schemaVersion:1,symbol,source,simulated,timeframe:analytics.timeframe,range:{startUtc:new Date(analytics.range.from).toISOString(),endUtc:new Date(analytics.range.to).toISOString()},calculatedAtUtc:new Date(nowMs).toISOString(),return:f(analytics.percentageReturn),drawdown:f(analytics.maximumDrawdown),volatility:f(analytics.realizedVolatility),highest:f(analytics.highestHigh),lowest:f(analytics.lowestLow),volume:f(analytics.totalVolume),availableCandles:analytics.availableCandles,expectedCandles:analytics.expectedCandles,coveragePercent:f(analytics.coveragePercent),missingIntervals:analytics.missingIntervals.map(g=>({...g})),provisional:analytics.provisional,complete:analytics.complete,warnings:[...analytics.warnings]};
}
