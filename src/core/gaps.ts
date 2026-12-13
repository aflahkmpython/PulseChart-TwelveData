import type { Candle, Gap, Timeframe } from "./types";
import { timeframeMs } from "./scales";
/** true = an interval is expected to contain a candle; null = schedule unknown. */
export type ExpectedSession=(startMs:number,timeframe:Timeframe)=>boolean|null;
export function detectGaps(candles:readonly Candle[],from:number,to:number,timeframe:Timeframe,expected:ExpectedSession):Gap[]{
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||to<from)throw new RangeError("range");
  const step=timeframeMs[timeframe],present=new Set(candles.map(c=>c.t)),gaps:Gap[]=[];
  for(let t=Math.ceil(from/step)*step;t<to;t+=step){
    if(present.has(t))continue;
    const state=expected(t,timeframe);
    if(state===false)continue;
    const kind=state===true?"missing":"unavailable";
    const last=gaps[gaps.length-1];if(last?.state===kind&&last.to===t)last.to=t+step;else gaps.push({from:t,to:t+step,state:kind});
  }
  return gaps;
}
export function transitionGap(gap:Gap,state:Gap["state"]):Gap{
  if(gap.state==="filled"&&state!=="filled")throw new Error("filled gap is terminal");
  if(state==="filled"&&gap.state!=="backfilling")throw new Error("backfill required");
  return {...gap,state};
}
