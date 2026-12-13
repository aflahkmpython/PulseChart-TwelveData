import type { Candle,Timeframe,Gap } from "../core/types";
import { TimeScale,PriceScale,timeframeMs } from "../core/scales";
import { displayCandles,chartPlot } from "../core/geometry";
export type ChartColors={background:string;grid:string;text:string;up:string;down:string;volume:string;priceLine:string;crosshair:string};
export const defaultColors:ChartColors={background:"#101827",grid:"#243247",text:"#a8b7ca",up:"#21c7a8",down:"#f16f78",volume:"#54799b",priceLine:"#e7b75d",crosshair:"#c3d3e7"};
export type HoverInfo={t:number;price:number;candle:Candle|null};
export type RenderModel={candles:readonly Candle[];range:{from:number;to:number};timeframe:Timeframe;width:number;height:number;dpr:number;crosshair?:{x:number;y:number;info:HoverInfo};selection?:{from:number;to:number};integrity?:{gaps:readonly Gap[];corrections:readonly number[]}};
export type RenderStats={visibleCandles:number;displayCandles:number;unknownVolume:number};
const fmtPrice=(v:number)=>v>=100? v.toFixed(2):v>=1?v.toFixed(3):v.toPrecision(3);
const fmtTime=(t:number)=>new Date(t).toISOString().slice(11,16);
/** Canvas commands only; all data/range math comes from the portable core. */
export class CanvasRenderer {
  private readonly base:CanvasRenderingContext2D;
  private readonly overlay:CanvasRenderingContext2D;
  constructor(readonly baseCanvas:HTMLCanvasElement,readonly overlayCanvas:HTMLCanvasElement,readonly colors:ChartColors=defaultColors){
    const base=baseCanvas.getContext("2d"),overlay=overlayCanvas.getContext("2d");if(!base||!overlay)throw new Error("Canvas 2D unavailable");this.base=base;this.overlay=overlay;
  }
  resize(width:number,height:number,dpr:number):boolean{
    if(!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(dpr)||width<0||height<0||dpr<=0)throw new RangeError("canvas size");
    let changed=false;
    for(const [canvas,ctx] of [[this.baseCanvas,this.base],[this.overlayCanvas,this.overlay]] as const){
      const w=Math.round(width*dpr),h=Math.round(height*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;changed=true;}
      canvas.style.width=`${width}px`;canvas.style.height=`${height}px`;ctx.setTransform(dpr,0,0,dpr,0,0);
    }
    return changed;
  }
  renderBase(model:RenderModel):RenderStats{
    const {width,height,candles,range,timeframe}=model,ctx=this.base;
    ctx.clearRect(0,0,width,height);ctx.fillStyle=this.colors.background;ctx.fillRect(0,0,width,height);
    if(width<=0||height<=0)return{visibleCandles:0,displayCandles:0,unknownVolume:0};
    const timeHeight=26;
    const plot=chartPlot(width,height);
    if(plot.width<=0||plot.height<=0)return{visibleCandles:0,displayCandles:0,unknownVolume:0};
    const time=new TimeScale(range,plot.left,plot.width);
    const price=PriceScale.auto(candles);
    const scale=new PriceScale(price,plot.top,plot.height);
    ctx.strokeStyle=this.colors.grid;ctx.fillStyle=this.colors.text;ctx.font="11px system-ui, sans-serif";ctx.lineWidth=1;
    const lastY=candles.length?scale.y(candles[candles.length-1]!.c)-8:Number.NaN; // last-price label baseline offset
    for(const value of scale.ticks(5)){const y=Math.round(scale.y(value))+.5;ctx.beginPath();ctx.moveTo(plot.left,y);ctx.lineTo(plot.left+plot.width,y);ctx.stroke();if(!(Math.abs(y-lastY)<14))ctx.fillText(fmtPrice(value),plot.left+plot.width+8,y+4);}
    for(const stamp of time.ticks(Math.max(2,Math.floor(plot.width/100)))){const x=Math.round(time.x(stamp))+.5;ctx.beginPath();ctx.moveTo(x,plot.top);ctx.lineTo(x,height-timeHeight);ctx.stroke();ctx.fillText(fmtTime(stamp),x-16,height-8);}
    if(!candles.length){ctx.fillStyle=this.colors.text;ctx.fillText("No data",plot.left+plot.width/2-20,plot.top+plot.height/2);return{visibleCandles:0,displayCandles:0,unknownVolume:0};}
    const groups=displayCandles(candles,timeframeMs[timeframe],time.spacing(timeframe));
    const bodyWidth=Math.max(1,Math.min(12,time.spacing(timeframe)*.7));
    let maxVolume=0;for(const group of groups)if(group.v!==null)maxVolume=Math.max(maxVolume,group.v);
    let unknownVolume=0;
    ctx.save();ctx.beginPath();ctx.rect(plot.left,plot.top,plot.width,plot.height);ctx.clip();
    for(const c of groups){const x=time.x((c.t+c.end)/2),openY=scale.y(c.o),closeY=scale.y(c.c),highY=scale.y(c.h),lowY=scale.y(c.l);ctx.strokeStyle=ctx.fillStyle=c.c>=c.o?this.colors.up:this.colors.down;ctx.beginPath();ctx.moveTo(Math.round(x)+.5,highY);ctx.lineTo(Math.round(x)+.5,lowY);ctx.stroke();const top=Math.min(openY,closeY),body=Math.max(1,Math.abs(closeY-openY));ctx.fillRect(x-bodyWidth/2,top,bodyWidth,body);}
    ctx.restore();
    const volumeTop=plot.top+plot.height+12,volumePixels=Math.max(0,height-timeHeight-volumeTop-6);
    ctx.save();ctx.beginPath();ctx.rect(plot.left,volumeTop,plot.width,volumePixels);ctx.clip();ctx.fillStyle=this.colors.volume;
    for(const c of groups){if(c.v===null){unknownVolume++;continue;}const bar=maxVolume>0?c.v/maxVolume*volumePixels:0;const x=time.x((c.t+c.end)/2);ctx.fillRect(x-bodyWidth/2,volumeTop+volumePixels-bar,bodyWidth,bar);}
    ctx.restore();
    ctx.fillStyle=this.colors.text;ctx.fillText(unknownVolume?`Volume unavailable: ${unknownVolume}`:"Volume",plot.left,volumeTop+11);
    const latest=candles[candles.length-1]!;const latestY=scale.y(latest.c);ctx.strokeStyle=this.colors.priceLine;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(plot.left,latestY);ctx.lineTo(plot.left+plot.width,latestY);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=this.colors.priceLine;ctx.fillText(fmtPrice(latest.c),plot.left+plot.width+8,latestY-4);
    return{visibleCandles:candles.length,displayCandles:groups.length,unknownVolume};
  }
  renderOverlay(model:RenderModel):void{
    const ctx=this.overlay;ctx.clearRect(0,0,model.width,model.height);
    const plot=chartPlot(model.width,model.height),time=plot.width>0?new TimeScale(model.range,plot.left,plot.width):undefined;
    if(time&&plot.height>0){ctx.save();ctx.beginPath();ctx.rect(plot.left,plot.top,plot.width,plot.height);ctx.clip();
      for(const gap of model.integrity?.gaps??[]){if(gap.to<=model.range.from||gap.from>=model.range.to)continue;const left=time.x(gap.from),right=time.x(gap.to);ctx.fillStyle=gap.state==="missing"?"#ef696944":gap.state==="backfilling"?"#f6b64c55":gap.state==="filled"?"#3fcf9a33":"#a7b5c633";ctx.fillRect(left,plot.top,Math.max(1,right-left),plot.height);}
      ctx.fillStyle="#c78fff";for(const stamp of model.integrity?.corrections??[]){if(stamp<model.range.from||stamp>=model.range.to)continue;const x=time.x(stamp+timeframeMs[model.timeframe]/2);ctx.beginPath();ctx.moveTo(x,plot.top+4);ctx.lineTo(x+5,plot.top+9);ctx.lineTo(x,plot.top+14);ctx.lineTo(x-5,plot.top+9);ctx.closePath();ctx.fill();}
      if(model.selection){const left=time.x(model.selection.from),right=time.x(model.selection.to);ctx.fillStyle="#6aa9f333";ctx.fillRect(left,plot.top,right-left,plot.height);ctx.strokeStyle="#88bfff";ctx.setLineDash([4,3]);for(const x of [left,right]){ctx.beginPath();ctx.moveTo(x,plot.top);ctx.lineTo(x,plot.top+plot.height);ctx.stroke();}ctx.setLineDash([]);}
      ctx.restore();}
    if(!model.crosshair)return;
    const {x,y,info}=model.crosshair;
    ctx.strokeStyle=this.colors.crosshair;ctx.fillStyle=this.colors.text;ctx.font="11px system-ui, sans-serif";ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(x,plot.top);ctx.lineTo(x,model.height-26);ctx.moveTo(plot.left,y);ctx.lineTo(plot.left+plot.width,y);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle=this.colors.background;ctx.fillRect(Math.min(x-34,Math.max(0,model.width-74)),model.height-24,72,18);ctx.fillRect(plot.left+plot.width+2,y-10,68,20);
    ctx.fillStyle=this.colors.text;ctx.fillText(new Date(info.t).toISOString().slice(11,19),Math.min(x-32,Math.max(0,model.width-72)),model.height-11);ctx.fillText(fmtPrice(info.price),plot.left+plot.width+6,y+4);
    const label=info.candle?`${new Date(info.candle.t).toISOString().slice(0,19)}  O ${fmtPrice(info.candle.o)}  H ${fmtPrice(info.candle.h)}  L ${fmtPrice(info.candle.l)}  C ${fmtPrice(info.candle.c)}  V ${info.candle.v===null?"unavailable":info.candle.v.toFixed(2)}${info.candle.closed?"":"  provisional"}`:"No candle in this interval";
    ctx.fillStyle=this.colors.background;ctx.fillRect(plot.left+4,plot.top+2,Math.min(plot.width-8,650),19);ctx.fillStyle=this.colors.text;ctx.fillText(label,plot.left+8,plot.top+15);
  }
}
