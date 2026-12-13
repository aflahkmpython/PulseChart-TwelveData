import type { Candle, Gap } from "./types";
import type { TimeScale, PriceScale } from "./scales";
export type Dimensions={width:number;height:number;devicePixelRatio:number};
export type PlotArea={left:number;top:number;width:number;height:number};
export type AxisTick={value:number;position:number;label:string};
export type CandleGeometry={t:number;x:number;bodyTop:number;bodyBottom:number;wickTop:number;wickBottom:number;up:boolean};
export type CrosshairGeometry={x:number;y:number;t:number;price:number};
export type GapOverlay={from:number;to:number;x0:number;x1:number;state:Gap["state"]};
/** Pure geometry contract for Canvas 2D or Flutter CustomPainter. */
export function candleGeometry(candles:readonly Candle[],time:TimeScale,price:PriceScale):CandleGeometry[]{return candles.filter(c=>c.t>=time.range.from&&c.t<time.range.to).map(c=>({t:c.t,x:time.x(c.t),bodyTop:price.y(Math.max(c.o,c.c)),bodyBottom:price.y(Math.min(c.o,c.c)),wickTop:price.y(c.h),wickBottom:price.y(c.l),up:c.c>=c.o}));}
export function gapOverlays(gaps:readonly Gap[],time:TimeScale):GapOverlay[]{return gaps.filter(g=>g.to>time.range.from&&g.from<time.range.to).map(g=>({from:g.from,to:g.to,x0:time.x(Math.max(g.from,time.range.from)),x1:time.x(Math.min(g.to,time.range.to)),state:g.state}));}
export function crosshair(x:number,y:number,time:TimeScale,price:PriceScale):CrosshairGeometry{return{x,y,t:time.time(x),price:price.price(y)};}

export type DisplayCandle={t:number;end:number;o:number;h:number;l:number;c:number;v:number|null;count:number;closed:boolean};
/** Groups contiguous, subpixel candles; each group retains true OHLC extremes. */
export function displayCandles(candles:readonly Candle[],intervalMs:number,pixelsPerInterval:number):DisplayCandle[]{
  if(!Number.isSafeInteger(intervalMs)||intervalMs<=0||!Number.isFinite(pixelsPerInterval)||pixelsPerInterval<0)throw new RangeError("display aggregation");
  const maxGroup=Math.max(1,Math.ceil(1/Math.max(pixelsPerInterval,1e-9)));
  const out:DisplayCandle[]=[];let group:DisplayCandle|undefined;let previous=-Infinity;
  for(const c of candles){
    if(!group||c.t!==previous+intervalMs||group.count>=maxGroup){group={t:c.t,end:c.t+intervalMs,o:c.o,h:c.h,l:c.l,c:c.c,v:c.v,count:1,closed:!!c.closed};out.push(group);}
    else{group.end=c.t+intervalMs;group.h=Math.max(group.h,c.h);group.l=Math.min(group.l,c.l);group.c=c.c;group.v=group.v===null||c.v===null?null:group.v+c.v;group.count++;group.closed=group.closed&&!!c.closed;}
    previous=c.t;
  }
  return out;
}

export function chartPlot(width:number,height:number):PlotArea{
  const axisWidth=72,timeHeight=26,volumeHeight=Math.max(40,Math.floor(height*.2));
  return{left:8,top:10,width:Math.max(0,width-axisWidth-16),height:Math.max(0,height-timeHeight-volumeHeight-22)};
}
