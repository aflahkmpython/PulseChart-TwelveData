import type { Candle,Timeframe } from "../core/types";
import { SeriesStore } from "../core/series-store";
import { ChartState,type ChartSnapshot } from "../core/state";
import { TimeScale,PriceScale,timeframeMs,type TimeRange } from "../core/scales";
import { aggregateCandles } from "../core/timeframe";
import { bucketStart } from "../core/aggregate";
import { chartPlot } from "../core/geometry";
import { CanvasRenderer,defaultColors,type ChartColors,type HoverInfo,type RenderModel,type RenderStats } from "./canvas-renderer";
import { RenderScheduler } from "./scheduler";
import { ChartInteractions } from "./interactions";
export type ChartOptions={symbol?:string;timeframe?:Timeframe;colors?:Partial<ChartColors>;maxCandles?:number;minZoomCandles?:number;maxZoomCandles?:number};
export type ChartEventMap={crosshair:HoverInfo|null;viewport:ChartSnapshot};
export class PulseChart {
  private readonly store:SeriesStore;
  private readonly state:ChartState;
  private readonly base:HTMLCanvasElement;
  private readonly overlay:HTMLCanvasElement;
  private readonly renderer:CanvasRenderer;
  private readonly scheduler:RenderScheduler;
  private readonly interactions:ChartInteractions;
  private readonly observer:ResizeObserver|undefined;
  private readonly host:HTMLDivElement;
  private readonly listeners={crosshair:new Set<(value:HoverInfo|null)=>void>(),viewport:new Set<(value:ChartSnapshot)=>void>()};
  private hover:RenderModel["crosshair"];
  private destroyed=false;
  private height=0;
  private width=0;
  private dpr=1;
  private hasHistory=false;
  private hoverPriceScale:PriceScale|undefined;
  private stats:RenderStats={visibleCandles:0,displayCandles:0,unknownVolume:0};
  constructor(private readonly container:HTMLElement,options:ChartOptions={}){
    this.store=new SeriesStore(options.maxCandles);
    const symbol=options.symbol??"BTC/USD",timeframe=options.timeframe??"1m";
    this.state=new ChartState(symbol,timeframe,{from:0,to:120*timeframeMs[timeframe]},Math.max(0,container.clientWidth),options.minZoomCandles,options.maxZoomCandles);
    this.host=document.createElement("div");this.host.className="pulsechart";this.host.style.cssText="position:relative;width:100%;height:100%;min-height:0;overflow:hidden";
    this.base=document.createElement("canvas");this.overlay=document.createElement("canvas");
    for(const canvas of [this.base,this.overlay]){canvas.style.position="absolute";canvas.style.inset="0";canvas.setAttribute("aria-hidden","true");this.host.append(canvas);}this.overlay.style.pointerEvents="none";
    container.append(this.host);
    this.renderer=new CanvasRenderer(this.base,this.overlay,{...defaultColors,...options.colors});
    this.scheduler=new RenderScheduler((base,overlay)=>this.render(base,overlay));
    this.interactions=new ChartInteractions(this.base,{pan:dx=>this.pan(dx),zoom:(factor,x)=>this.zoom(factor,x),hover:(x,y)=>this.setCrosshair(x,y),clearHover:()=>this.clearCrosshair()});
    this.observer=typeof ResizeObserver==="undefined"?undefined:new ResizeObserver(()=>this.resize());
    this.observer?.observe(container);this.resize();
  }
  private latest():number|undefined{return this.store.last(this.state.snapshot.symbol,"1m")?.t;}
  private refreshBounds():void{const symbol=this.state.snapshot.symbol,first=this.store.first(symbol,"1m"),last=this.store.last(symbol,"1m");this.state.setBounds(first&&last?{from:first.t,to:last.t+timeframeMs["1m"]}:undefined);}
  private model(includeCandles:boolean):RenderModel{const s=this.state.snapshot;const candles=includeCandles?this.store.visible(s.symbol,s.timeframe,s.range.from,s.range.to):[];return this.hover?{candles,range:s.range,timeframe:s.timeframe,width:s.width,height:this.height,dpr:this.dpr,crosshair:this.hover}:{candles,range:s.range,timeframe:s.timeframe,width:s.width,height:this.height,dpr:this.dpr};}
  private render(base:boolean,overlay:boolean):void{if(this.destroyed)return;const model=this.model(base);if(base){const plot=chartPlot(model.width,model.height);this.hoverPriceScale=plot.height>0?new PriceScale(PriceScale.auto(model.candles),plot.top,plot.height):undefined;this.stats=this.renderer.renderBase(model);}if(overlay)this.renderer.renderOverlay(model);}
  private emitViewport():void{const value=this.state.snapshot;for(const listener of this.listeners.viewport)listener(value);}
  private emitCrosshair(value:HoverInfo|null):void{for(const listener of this.listeners.crosshair)listener(value);}
  private rebuild(timeframe:Timeframe):void{if(timeframe==="1m")return;const s=this.state.snapshot;this.store.setHistory(s.symbol,timeframe,aggregateCandles(this.store.all(s.symbol,"1m"),"1m",timeframe));}
  setHistory(candles:readonly Candle[]):void{if(this.destroyed)return;const s=this.state.snapshot;this.store.setHistory(s.symbol,"1m",candles);this.rebuild(s.timeframe);this.refreshBounds();if(!candles.length)this.hasHistory=false;if(!this.hasHistory&&candles.length){const latest=this.latest();if(latest!==undefined)this.state.scrollToLive(bucketStart(latest,s.timeframe));this.hasHistory=true;this.emitViewport();}this.invalidate();}
  reconcileHistory(candles:readonly Candle[]):void{
    if(this.destroyed||!candles.length)return;
    const s=this.state.snapshot;let changed=false;
    for(const candle of candles){
      if(!candle.closed)continue;
      const result=this.store.upsert(s.symbol,"1m",candle,true);
      if(result!=="duplicate"&&result!=="stale")changed=true;
    }
    if(!changed)return;
    if(s.timeframe!=="1m")this.rebuild(s.timeframe);
    this.refreshBounds();
    const latest=this.latest();if(s.followLatest&&latest!==undefined){this.state.onLive(bucketStart(latest,s.timeframe));this.emitViewport();}
    this.invalidate();
  }
  pushUpdate(candle:Candle):void{if(this.destroyed)return;const s=this.state.snapshot;const result=this.store.upsert(s.symbol,"1m",candle);if(result==="duplicate"||result==="stale")return;const latest=this.latest();if(s.timeframe!=="1m"&&latest!==undefined){const start=bucketStart(candle.t,s.timeframe),parts=this.store.visible(s.symbol,"1m",start,start+timeframeMs[s.timeframe]);const derived=aggregateCandles(parts,"1m",s.timeframe)[0];if(derived)this.store.upsert(s.symbol,s.timeframe,derived,true);}this.refreshBounds();if(latest!==undefined&&candle.t===latest){this.state.onLive(bucketStart(latest,s.timeframe));if(s.followLatest)this.emitViewport();}this.invalidate();}
  setTimeframe(timeframe:Timeframe):void{if(this.destroyed||this.state.snapshot.timeframe===timeframe)return;this.rebuild(timeframe);const following=this.state.snapshot.followLatest;this.state.switchTimeframe(timeframe);this.refreshBounds();if(following){const latest=this.latest();if(latest!==undefined)this.state.scrollToLive(bucketStart(latest,timeframe));}this.invalidate();this.emitViewport();this.clearCrosshair();}
  setViewport(range:TimeRange):void{if(this.destroyed)return;this.state.setRange(range);this.clearCrosshair();this.invalidate();this.emitViewport();}
  getViewport():ChartSnapshot{return this.state.snapshot;}
  private pan(dx:number):void{if(this.destroyed||!Number.isFinite(dx)||dx===0)return;const plot=chartPlot(this.width,this.height);if(plot.width<=0)return;this.state.pan(dx*this.width/plot.width);this.clearCrosshair();this.invalidate();this.emitViewport();}
  private zoom(factor:number,x:number):void{if(this.destroyed||!Number.isFinite(factor)||factor<=0)return;const plot=chartPlot(this.width,this.height);if(plot.width<=0)return;const ratio=(Math.max(plot.left,Math.min(x,plot.left+plot.width))-plot.left)/plot.width;this.state.zoom(factor,ratio*this.width);this.clearCrosshair();this.invalidate();this.emitViewport();}
  zoomIn():void{this.zoom(1.25,this.width/2);}
  zoomOut():void{this.zoom(.8,this.width/2);}
  resetViewport():void{if(this.destroyed)return;const s=this.state.snapshot,latest=this.latest();if(latest===undefined)return;const span=120*timeframeMs[s.timeframe],to=bucketStart(latest,s.timeframe)+timeframeMs[s.timeframe];this.state.setRange({from:to-span,to});this.state.scrollToLive(bucketStart(latest,s.timeframe));this.clearCrosshair();this.invalidate();this.emitViewport();}
  scrollToLive():void{if(this.destroyed)return;const s=this.state.snapshot,latest=this.latest();if(latest===undefined)return;this.state.scrollToLive(bucketStart(latest,s.timeframe));this.clearCrosshair();this.invalidate();this.emitViewport();}
  setLiveFollow(enabled:boolean):void{if(this.destroyed)return;if(enabled){this.scrollToLive();return;}this.state.setFollowLatest(false);this.emitViewport();}
  setCrosshair(x:number,y:number):void{if(this.destroyed)return;const s=this.state.snapshot,plot=chartPlot(this.width,this.height);if(plot.width<=0||plot.height<=0||x<plot.left||x>plot.left+plot.width||y<plot.top||y>plot.top+plot.height){this.clearCrosshair();return;}const time=new TimeScale(s.range,plot.left,plot.width),t=time.time(x),bucket=bucketStart(t,s.timeframe);const candle=this.store.at(s.symbol,s.timeframe,bucket)??null;const price=(this.hoverPriceScale??new PriceScale({min:0,max:1},plot.top,plot.height)).price(y);const info:HoverInfo={t:bucket,price,candle};this.hover={x,y,info};this.invalidate(false,true);this.emitCrosshair(info);}
  clearCrosshair():void{if(this.destroyed||!this.hover)return;this.hover=undefined;this.invalidate(false,true);this.emitCrosshair(null);}
  on<K extends keyof ChartEventMap>(event:K,listener:(value:ChartEventMap[K])=>void):()=>void{if(this.destroyed)return()=>{};const set=this.listeners[event] as Set<(value:ChartEventMap[K])=>void>;set.add(listener);return()=>set.delete(listener);}
  resize(width=this.container.clientWidth,height=this.container.clientHeight,dpr=window.devicePixelRatio||1):void{if(this.destroyed)return;if(!Number.isFinite(width)||!Number.isFinite(height)||width<0||height<0)return;const ratio=Math.max(1,dpr);if(width===this.width&&height===this.height&&ratio===this.dpr)return;this.width=width;this.height=height;this.dpr=ratio;this.state.resize(width);this.renderer.resize(width,height,this.dpr);this.invalidate();this.emitViewport();}
  invalidate(base=true,overlay=true):void{this.scheduler.invalidate(base,overlay);}
  getRenderStats():RenderStats{return{...this.stats};}
  destroy():void{if(this.destroyed)return;this.interactions.destroy();this.destroyed=true;this.scheduler.destroy();this.observer?.disconnect();this.listeners.crosshair.clear();this.listeners.viewport.clear();this.host.remove();}
}
export function createChart(container:HTMLElement,options:ChartOptions={}):PulseChart{return new PulseChart(container,options);}
