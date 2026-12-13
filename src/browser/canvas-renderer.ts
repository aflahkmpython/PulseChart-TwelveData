import type { Candle,Timeframe,Gap } from "../core/types";
import { TimeScale,PriceScale,timeframeMs } from "../core/scales";
import { displayCandles,chartPlot,volumePanel,candleChange,tooltipBox } from "../core/geometry";
export type ChartColors={background:string;grid:string;text:string;up:string;down:string;volume:string;priceLine:string;crosshair:string;strong:string};
export const defaultColors:ChartColors={background:"#101827",grid:"#243247",text:"#a8b7ca",up:"#21c7a8",down:"#f16f78",volume:"#54799b",priceLine:"#e7b75d",crosshair:"#c3d3e7",strong:"#e8eef6"};
export type HoverInfo={t:number;price:number;candle:Candle|null;corrected?:boolean};
export type RenderModel={symbol?:string;volume?:boolean;candles:readonly Candle[];range:{from:number;to:number};timeframe:Timeframe;width:number;height:number;dpr:number;crosshair?:{x:number;y:number;info:HoverInfo};selection?:{from:number;to:number};integrity?:{gaps:readonly Gap[];corrections:readonly number[]};levels?:readonly {name:"S1"|"S2"|"R1"|"R2";price:number}[];priceRange?:{min:number;max:number};latestPrice?:number};
export type RenderStats={visibleCandles:number;displayCandles:number;unknownVolume:number};
// Precision follows magnitude, so a negative change gets the same decimals as a positive one.
export const fmtPrice=(v:number)=>{const a=Math.abs(v);return a>=100?v.toFixed(2):a>=1?v.toFixed(3):v.toPrecision(3);};
const fmtTime=(t:number)=>new Date(t).toISOString().slice(11,16);
const compact=new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:2}),fmtVolume=(v:number)=>compact.format(v);
const FONT="11px system-ui, sans-serif",MONO="11px ui-monospace, Menlo, monospace";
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
    const showVolume=model.volume!==false,plot=chartPlot(width,height,showVolume);
    if(plot.width<=0||plot.height<=0)return{visibleCandles:0,displayCandles:0,unknownVolume:0};
    const time=new TimeScale(range,plot.left,plot.width);
    const price=PriceScale.auto(candles);
    const scale=new PriceScale(price,plot.top,plot.height);
    ctx.strokeStyle=this.colors.grid;ctx.fillStyle=this.colors.text;ctx.font=FONT;ctx.lineWidth=1;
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
    if(showVolume){
      // Volume panel: same time scale as the price plot. Bars only for candles with provider volume; null is never drawn as 0.
      const panel=volumePanel(width,height),base=panel.top+panel.height;
      ctx.save();ctx.beginPath();ctx.rect(panel.left,panel.top,panel.width,panel.height);ctx.clip();ctx.globalAlpha=.45;
      for(const c of groups){if(c.v===null){unknownVolume++;continue;}const bar=maxVolume>0?c.v/maxVolume*panel.height:0;ctx.fillStyle=c.c>=c.o?this.colors.up:this.colors.down;ctx.fillRect(time.x((c.t+c.end)/2)-bodyWidth/2,base-bar,bodyWidth,bar);}
      ctx.restore();ctx.strokeStyle=this.colors.grid;ctx.beginPath();ctx.moveTo(plot.left,panel.top-.5);ctx.lineTo(plot.left+plot.width,panel.top-.5);ctx.stroke();
      ctx.fillStyle=this.colors.text;
      if(unknownVolume===groups.length)ctx.fillText("Volume unavailable from data provider",plot.left+4,panel.top+14);
      else{ctx.fillText(`Vol${unknownVolume?` · ${unknownVolume} unavailable`:""}`,plot.left+4,panel.top+12);ctx.fillText(fmtVolume(maxVolume),plot.left+plot.width+8,panel.top+10);}
    }else for(const c of groups)if(c.v===null)unknownVolume++;
    const latest=candles[candles.length-1]!;const latestY=scale.y(latest.c);ctx.strokeStyle=this.colors.priceLine;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(plot.left,latestY);ctx.lineTo(plot.left+plot.width,latestY);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=this.colors.priceLine;ctx.fillText(fmtPrice(latest.c),plot.left+plot.width+8,latestY-4);
    return{visibleCandles:candles.length,displayCandles:groups.length,unknownVolume};
  }
  renderOverlay(model:RenderModel):void{
    const ctx=this.overlay;ctx.clearRect(0,0,model.width,model.height);
    const plot=chartPlot(model.width,model.height,model.volume!==false),time=plot.width>0?new TimeScale(model.range,plot.left,plot.width):undefined;
    if(time&&plot.height>0){ctx.save();ctx.beginPath();ctx.rect(plot.left,plot.top,plot.width,plot.height);ctx.clip();
      for(const gap of model.integrity?.gaps??[]){if(gap.to<=model.range.from||gap.from>=model.range.to)continue;const left=time.x(gap.from),right=time.x(gap.to);ctx.fillStyle=gap.state==="missing"?"#ef696944":gap.state==="backfilling"?"#f6b64c55":gap.state==="filled"?"#3fcf9a33":"#a7b5c633";ctx.fillRect(left,plot.top,Math.max(1,right-left),plot.height);}
      ctx.fillStyle="#c78fff";for(const stamp of model.integrity?.corrections??[]){if(stamp<model.range.from||stamp>=model.range.to)continue;const x=time.x(stamp+timeframeMs[model.timeframe]/2);ctx.beginPath();ctx.moveTo(x,plot.top+4);ctx.lineTo(x+5,plot.top+9);ctx.lineTo(x,plot.top+14);ctx.lineTo(x-5,plot.top+9);ctx.closePath();ctx.fill();}
      if(model.selection){const left=time.x(model.selection.from),right=time.x(model.selection.to);ctx.fillStyle="#6aa9f333";ctx.fillRect(left,plot.top,right-left,plot.height);ctx.strokeStyle="#88bfff";ctx.setLineDash([4,3]);for(const x of [left,right]){ctx.beginPath();ctx.moveTo(x,plot.top);ctx.lineTo(x,plot.top+plot.height);ctx.stroke();}ctx.setLineDash([]);}
      ctx.restore();}
    if(model.levels?.length&&model.priceRange&&plot.height>0){const scale=new PriceScale(model.priceRange,plot.top,plot.height),used:number[]=[];ctx.save();ctx.beginPath();ctx.rect(plot.left,plot.top,plot.width,plot.height);ctx.clip();for(const level of model.levels){const y=scale.y(level.price);if(y<plot.top||y>plot.top+plot.height)continue;ctx.strokeStyle=level.name.startsWith("S")?this.colors.up:this.colors.down;ctx.lineWidth=1;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(plot.left,y);ctx.lineTo(plot.left+plot.width,y);ctx.stroke();ctx.setLineDash([]);}ctx.restore();ctx.font=FONT;for(const level of model.levels){const y=scale.y(level.price);if(y<plot.top+8||y>plot.top+plot.height-8||used.some(v=>Math.abs(v-y)<16)||model.latestPrice!==undefined&&Math.abs(scale.y(model.latestPrice)-y)<17)continue;used.push(y);ctx.fillStyle=level.name.startsWith("S")?this.colors.up:this.colors.down;ctx.fillText(`${level.name} ${fmtPrice(level.price)}`,plot.left+plot.width+3,y-3);ctx.fillText(level.name,plot.left+5,y-3);}}
    if(!model.crosshair||!time)return;
    const {y,info}=model.crosshair,step=timeframeMs[model.timeframe],k=info.candle,axis=plot.left+plot.width;
    // The vertical line marks the hovered interval's centre (never snapped to a neighbouring candle across a gap).
    const x=Math.round(time.x(info.t+step/2))+.5,timeAxisY=model.height-26;
    ctx.strokeStyle=this.colors.crosshair;ctx.lineWidth=1;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(x,plot.top);ctx.lineTo(x,timeAxisY);ctx.moveTo(plot.left,y);ctx.lineTo(axis,y);ctx.stroke();ctx.setLineDash([]);
    ctx.font=MONO;const stamp=new Date(info.t).toISOString().slice(5,16).replace("T"," ");
    const label=(text:string,lx:number,ly:number,w:number)=>{ctx.fillStyle=this.colors.strong;ctx.fillRect(lx,ly,w,18);ctx.fillStyle=this.colors.background;ctx.fillText(text,lx+5,ly+13);};
    label(stamp,Math.max(0,Math.min(x-42,model.width-86)),timeAxisY+3,84);label(fmtPrice(info.price),axis+2,y-9,72);
    // Floating tooltip.
    const rows:[string,string,string?][]=[[`${new Date(info.t).toISOString().slice(0,16).replace("T"," ")} UTC`,""],[`${model.symbol??""} · ${model.timeframe}`,""]];
    if(k){// The change uses the same decimals as the candle's prices.
      const {change,percent}=candleChange(k),tone=change>=0?this.colors.up:this.colors.down;
      rows.push(["Open",fmtPrice(k.o)],["High",fmtPrice(k.h)],["Low",fmtPrice(k.l)],["Close",fmtPrice(k.c),tone],["Change",`${change>=0?"+":""}${change.toFixed(fmtPrice(k.o).split(".")[1]?.length??2)}`,tone],["Change %",percent===null?"N/A":`${percent>=0?"+":""}${percent.toFixed(2)}%`,tone],["Volume",k.v===null?"N/A":fmtVolume(k.v)],["Status",k.closed?"final":"provisional"]);
      if(info.corrected)rows.push(["Corrected","history revised"]);}
    else rows.push(["No candle in this interval",""]);
    const w=188,h=rows.length*16+10,box=tooltipBox(x,y,w,h,{left:plot.left,top:plot.top,width:plot.width,height:Math.max(h,timeAxisY-plot.top)});
    ctx.fillStyle=this.colors.background;ctx.strokeStyle=this.colors.grid;ctx.fillRect(box.x,box.y,w,h);ctx.beginPath();ctx.rect(box.x+.5,box.y+.5,w-1,h-1);ctx.stroke();
    rows.forEach(([name,value,color],i)=>{const ry=box.y+18+i*16;ctx.font=i<2||!value?FONT:MONO;ctx.fillStyle=i===0?this.colors.strong:this.colors.text;ctx.fillText(name,box.x+8,ry);if(value){ctx.textAlign="right";ctx.fillStyle=color??this.colors.strong;ctx.fillText(value,box.x+w-8,ry);ctx.textAlign="left";}});
  }
}
