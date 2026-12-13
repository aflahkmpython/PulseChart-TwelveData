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

/** Price plot. With `volume` (default) a volume panel sits between the plot and the 26 px time axis. */
export function chartPlot(width:number,height:number,volume=true):PlotArea{
  const volumeHeight=volume?Math.max(40,Math.floor(height*.2))+22:10;
  return{left:8,top:10,width:Math.max(0,width-88),height:Math.max(0,height-26-volumeHeight)};
}
/** Volume panel beneath the price plot; it shares the plot's horizontal extent, so bars align with candles. */
export function volumePanel(width:number,height:number):PlotArea{const plot=chartPlot(width,height);const top=plot.top+plot.height+12;return{left:plot.left,top,width:plot.width,height:Math.max(0,height-32-top)};}
/** Close minus open, and that change as a percentage of the open (null when the open is 0). */
export function candleChange(candle:Candle):{change:number;percent:number|null}{const change=candle.c-candle.o;return{change,percent:candle.o?change/candle.o*100:null};}
/**
 * Places a w×h box near the pointer: right of and below it by default, flipped left or above when it would cross the
 * bounds, then clamped inside them. Keeps the hovered candle under the pointer visible.
 */
export function tooltipBox(x:number,y:number,w:number,h:number,bounds:PlotArea,gap=14):{x:number;y:number}{
  const right=bounds.left+bounds.width,bottom=bounds.top+bounds.height;
  let left=x+gap>right-w?x-gap-w:x+gap,top=y+gap>bottom-h?y-gap-h:y+gap;
  left=Math.max(bounds.left,Math.min(left,right-w));top=Math.max(bounds.top,Math.min(top,bottom-h));
  return{x:left,y:top};
}
