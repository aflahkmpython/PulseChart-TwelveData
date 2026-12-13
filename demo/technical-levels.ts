import type {Candle,Timeframe} from "../src/core/types";
import {timeframeMs} from "../src/core/scales";
export type LevelName="S1"|"S2"|"R1"|"R2";
export type TechnicalLevels={levels:Record<LevelName,number|null>;distances:Record<LevelName,number|null>;recentHigh:number|null;recentLow:number|null;timeframe:Timeframe;lookbackBars:number;method:string;warnings:readonly string[]};
export function calculateTechnicalLevels(source:readonly Candle[],timeframe:Timeframe,currentPrice:number,lookbackBars=120,wings=2):TechnicalLevels{
  if(!Number.isInteger(lookbackBars)||lookbackBars<2*wings+3||!Number.isInteger(wings)||wings<1||!Number.isFinite(currentPrice)||currentPrice<=0)throw new RangeError("level options");
  const rows=[...source].sort((a,b)=>a.t-b.t).slice(-lookbackBars),warnings:string[]=[],empty={S1:null,S2:null,R1:null,R2:null};
  const result=(levels:Record<LevelName,number|null>,recentHigh:number|null,recentLow:number|null):TechnicalLevels=>({levels,distances:{S1:levels.S1===null?null:levels.S1-currentPrice,S2:levels.S2===null?null:levels.S2-currentPrice,R1:levels.R1===null?null:levels.R1-currentPrice,R2:levels.R2===null?null:levels.R2-currentPrice},recentHigh,recentLow,timeframe,lookbackBars:rows.length,method:`Confirmed ${wings}-bar pivot highs/lows; cluster within 0.1% of price or 1% of observed range`,warnings});
  if(rows.length<2*wings+3){warnings.push("Insufficient finalized history for confirmed pivots");return result(empty,null,null);}
  const step=timeframeMs[timeframe];if(rows.some((c,i)=>!c.closed||![c.o,c.h,c.l,c.c].every(Number.isFinite)||c.l<=0||c.h<c.l||(i>0&&c.t-rows[i-1]!.t!==step))){warnings.push("Provisional, invalid or missing intervals in lookback; levels withheld");return result(empty,null,null);}
  const high=Math.max(...rows.map(c=>c.h)),low=Math.min(...rows.map(c=>c.l));if(high===low){warnings.push("Flat observed range has no confirmed pivots");return result(empty,high,low);}
  const highs:number[]=[],lows:number[]=[];for(let i=wings;i<rows.length-wings;i++){const c=rows[i]!,neighbors=rows.slice(i-wings,i+wings+1).filter((_,n)=>n!==wings);if(neighbors.every(x=>c.h>x.h))highs.push(c.h);if(neighbors.every(x=>c.l<x.l))lows.push(c.l);}
  const tolerance=Math.max(currentPrice*.001,(high-low)*.01);
  const cluster=(values:number[])=>{const groups:{mean:number;count:number}[]=[];for(const v of values.sort((a,b)=>a-b)){const last=groups.at(-1);if(last&&Math.abs(v-last.mean)<=tolerance){last.mean=(last.mean*last.count+v)/(++last.count);}else groups.push({mean:v,count:1});}return groups.map(g=>g.mean);};
  const support=cluster(lows).filter(v=>v<currentPrice).sort((a,b)=>b-a),resistance=cluster(highs).filter(v=>v>currentPrice).sort((a,b)=>a-b);
  if(support.length<2||resistance.length<2)warnings.push("Fewer than two confirmed levels on one or both sides of price");
  return result({S1:support[0]??null,S2:support[1]??null,R1:resistance[0]??null,R2:resistance[1]??null},high,low);
}
