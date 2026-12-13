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
import { DataIntegrity,cloneEvent,type DataHealth,type ConnectionHealth } from "../core/integrity";
import { analyzeRange,exportAnalytics,type RangeAnalytics,type AnalyticalSnapshot } from "../core/analytics";
import type { ExpectedSession } from "../core/gaps";
export type ChartOptions={symbol?:string;timeframe?:Timeframe;colors?:Partial<ChartColors>;maxCandles?:number;initialVisibleCandles?:number;minZoomCandles?:number;maxZoomCandles?:number;expectedSession?:ExpectedSession};
export type ChartEventMap={crosshair:HoverInfo|null;viewport:ChartSnapshot;integrity:DataHealth;range:TimeRange|null};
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
  private readonly listeners={crosshair:new Set<(value:HoverInfo|null)=>void>(),viewport:new Set<(value:ChartSnapshot)=>void>(),integrity:new Set<(value:DataHealth)=>void>(),range:new Set<(value:TimeRange|null)=>void>()};
  private readonly expected:ExpectedSession;
  private integrity:DataIntegrity;
  private healthCache:DataHealth;
  private integrityVisible=false;
  private selection:TimeRange|undefined;
  private selectionDraft:TimeRange|undefined;
  private selectionMode=false;
  private selectionEdge:"from"|"to"|"new"="new";
  private selectionFixed=0;
  private readonly keyboardAbort=new AbortController();
  private hover:RenderModel["crosshair"];
  private destroyed=false;
  private height=0;
  private width=0;
  private dpr=1;
  private hasHistory=false;
  private volumeVisible=true;
  private readonly visibleCandles:number;
  private hoverPriceScale:PriceScale|undefined;
  private technicalLevels:readonly {name:"S1"|"S2"|"R1"|"R2";price:number}[]=[];
  private stats:RenderStats={visibleCandles:0,displayCandles:0,unknownVolume:0};
  constructor(private readonly container:HTMLElement,options:ChartOptions={}){
    this.store=new SeriesStore(options.maxCandles);
    this.visibleCandles=Math.max(2,Math.min(5000,Math.round(options.initialVisibleCandles??120)));
    const symbol=options.symbol??"BTC/USD",timeframe=options.timeframe??"1m";
    // Continuous-market assumption: BTC/USD trades 24/7, so every interval is expected. Other symbols default to "unknown" (null) rather than inventing closures.
    this.expected=options.expectedSession??(symbol==="BTC/USD"?()=>true:()=>null);
    this.integrity=new DataIntegrity(this.expected);
    this.healthCache=this.integrity.get();
    this.state=new ChartState(symbol,timeframe,{from:0,to:this.visibleCandles*timeframeMs[timeframe]},Math.max(0,container.clientWidth),options.minZoomCandles,options.maxZoomCandles);
    this.host=document.createElement("div");this.host.className="pulsechart";this.host.style.cssText="position:relative;width:100%;height:100%;min-height:0;overflow:hidden";this.host.tabIndex=0;
    this.host.addEventListener?.("keydown",event=>{if(event.key==="Escape"){if(this.selectionDraft){this.interactions.cancelSelection();this.cancelSelect();}else{this.selectionMode=false;this.clearRangeSelection();}}},{signal:this.keyboardAbort.signal});
    this.base=document.createElement("canvas");this.overlay=document.createElement("canvas");
    for(const canvas of [this.base,this.overlay]){canvas.style.position="absolute";canvas.style.inset="0";canvas.setAttribute("aria-hidden","true");this.host.append(canvas);}this.overlay.style.pointerEvents="none";
    container.append(this.host);
    this.renderer=new CanvasRenderer(this.base,this.overlay,{...defaultColors,...options.colors});
    this.scheduler=new RenderScheduler((base,overlay)=>this.render(base,overlay));
    this.interactions=new ChartInteractions(this.base,{pan:dx=>this.pan(dx),zoom:(factor,x)=>this.zoom(factor,x),hover:(x,y)=>this.setCrosshair(x,y),clearHover:()=>this.clearCrosshair(),selectionMode:()=>this.selectionMode,select:(a,b,commit)=>this.selectAt(a,b,commit),cancelSelect:()=>this.cancelSelect()});
    this.observer=typeof ResizeObserver==="undefined"?undefined:new ResizeObserver(()=>this.resize());
    this.observer?.observe(container);this.resize();
  }
  private latest():number|undefined{return this.store.last(this.state.snapshot.symbol,"1m")?.t;}
  private refreshBounds():void{const symbol=this.state.snapshot.symbol,first=this.store.first(symbol,"1m"),last=this.store.last(symbol,"1m");this.state.setBounds(first&&last?{from:first.t,to:last.t+timeframeMs["1m"]}:undefined);}
  private model(includeCandles:boolean):RenderModel{const s=this.state.snapshot;const candles=includeCandles?this.store.visible(s.symbol,s.timeframe,s.range.from,s.range.to):[];const model:RenderModel={symbol:s.symbol,volume:this.volumeVisible,candles,range:s.range,timeframe:s.timeframe,width:s.width,height:this.height,dpr:this.dpr};if(this.hover)model.crosshair=this.hover;if(this.selectionDraft??this.selection)model.selection={...(this.selectionDraft??this.selection)!};if(this.integrityVisible){model.integrity={gaps:this.healthCache.gaps,corrections:this.healthCache.events.filter(e=>e.kind==="correction"&&e.from!==undefined).map(e=>e.from!)};}if(this.technicalLevels.length){model.levels=this.technicalLevels;if(this.hoverPriceScale)model.priceRange=this.hoverPriceScale.range;const latest=this.store.last(s.symbol,s.timeframe);if(latest)model.latestPrice=latest.c;}return model;}
  setTechnicalLevels(levels:readonly {name:"S1"|"S2"|"R1"|"R2";price:number}[]):void{if(this.destroyed)return;if(levels.some(x=>!Number.isFinite(x.price)||x.price<=0))throw new TypeError("level price");this.technicalLevels=levels.map(x=>({...x}));this.invalidate(false,true);}
  private render(base:boolean,overlay:boolean):void{if(this.destroyed)return;const model=this.model(base);if(base){const plot=chartPlot(model.width,model.height,this.volumeVisible);this.hoverPriceScale=plot.height>0?new PriceScale(PriceScale.auto(model.candles),plot.top,plot.height):undefined;this.stats=this.renderer.renderBase(model);}if(overlay){if(model.levels&&this.hoverPriceScale)model.priceRange=this.hoverPriceScale.range;this.renderer.renderOverlay(model);}}
  private emitViewport():void{const value=this.state.snapshot;for(const listener of this.listeners.viewport)listener(value);}
  private emitCrosshair(value:HoverInfo|null):void{for(const listener of this.listeners.crosshair)listener(value);}
  private emitIntegrity():void{this.healthCache=this.integrity.get();for(const listener of this.listeners.integrity)listener(this.getDataHealth());this.invalidate(false,true);}
  private emitRange():void{const value=this.getRangeSelection();for(const listener of this.listeners.range)listener(value);}
  private refreshIntegrity():void{const first=this.store.first(this.state.snapshot.symbol,"1m"),last=this.store.last(this.state.snapshot.symbol,"1m");if(first&&last){this.integrity.updateCandles(this.store.all(this.state.snapshot.symbol,"1m"),{from:first.t,to:last.t+60_000},Date.now());this.emitIntegrity();}}
  private selectAt(startX:number,endX:number,commit:boolean):void{if(!this.selectionMode)return;const plot=chartPlot(this.width,this.height,this.volumeVisible);if(plot.width<=0)return;const time=new TimeScale(this.state.snapshot.range,plot.left,plot.width),clamp=(x:number)=>Math.max(plot.left,Math.min(plot.left+plot.width,x));const start=bucketStart(time.time(clamp(startX)),"1m"),end=bucketStart(time.time(clamp(endX)),"1m");if(startX===endX&&!commit){const old=this.selection;this.selectionEdge=old&&Math.abs(time.x(old.from)-startX)<12?"from":old&&Math.abs(time.x(old.to)-startX)<12?"to":"new";this.selectionFixed=this.selectionEdge==="from"?old!.to:this.selectionEdge==="to"?old!.from:start;this.host.focus?.();}let from:number,to:number;if(this.selectionEdge==="from"){from=Math.min(end,this.selectionFixed-60_000);to=this.selectionFixed;}else if(this.selectionEdge==="to"){from=this.selectionFixed;to=Math.max(end+60_000,from+60_000);}else{from=Math.min(this.selectionFixed,end);to=Math.max(this.selectionFixed,end)+60_000;}this.selectionDraft={from,to};this.invalidate(false,true);if(commit){this.setRangeSelection(this.selectionDraft);this.selectionDraft=undefined;}}
  private cancelSelect():void{this.selectionDraft=undefined;this.invalidate(false,true);}
  private rebuild(timeframe:Timeframe):void{if(timeframe==="1m")return;const s=this.state.snapshot;this.store.setHistory(s.symbol,timeframe,aggregateCandles(this.store.all(s.symbol,"1m"),"1m",timeframe));}
  setHistory(candles:readonly Candle[]):void{if(this.destroyed)return;const s=this.state.snapshot;this.store.setHistory(s.symbol,"1m",candles);this.rebuild(s.timeframe);this.refreshBounds();if(!candles.length){this.hasHistory=false;this.integrity=new DataIntegrity(this.expected);this.emitIntegrity();}if(!this.hasHistory&&candles.length){const latest=this.latest();if(latest!==undefined)this.state.scrollToLive(bucketStart(latest,s.timeframe));this.hasHistory=true;this.emitViewport();}if(candles.length)this.refreshIntegrity();this.invalidate();}
  reconcileHistory(candles:readonly Candle[]):void{this.merge(candles,true);}
  /**
   * Adds older or missing finalized candles (for example a page loaded while the user pans back) without ending an
   * in-progress backfill. The viewport stays where the user put it; overlapping candles that differ count as corrections.
   */
  mergeHistory(candles:readonly Candle[]):void{this.merge(candles,false);}
  /** UTC span of the 1m history currently held, half-open, or null when empty. */
  getHistoryRange():{from:number;to:number}|null{const symbol=this.state.snapshot.symbol,first=this.store.first(symbol,"1m"),last=this.store.last(symbol,"1m");return first&&last?{from:first.t,to:last.t+timeframeMs["1m"]}:null;}
  /** Latest candle at the current timeframe (a copy), or null. */
  getLatestCandle():Candle|null{const v=this.state.snapshot;return this.store.last(v.symbol,v.timeframe)??null;}
  getCanonicalCandles(from:number,to:number):readonly Candle[]{return this.store.visible(this.state.snapshot.symbol,"1m",from,to);}
  /** Candle starting exactly at `t` in the current timeframe (a copy), or null; never interpolated. */
  getCandle(t:number):Candle|null{const v=this.state.snapshot;return this.store.at(v.symbol,v.timeframe,t)??null;}
  /** Shows or hides the volume panel; the price plot takes the freed height. */
  setVolumeVisible(visible:boolean):void{if(this.destroyed||this.volumeVisible===visible)return;this.volumeVisible=visible;this.clearCrosshair();this.invalidate();}
  isVolumeVisible():boolean{return this.volumeVisible;}
  /** Changes colours at runtime (for example a theme switch) without touching data, viewport or selection. */
  setColors(colors:Partial<ChartColors>):void{if(this.destroyed)return;Object.assign(this.renderer.colors,colors);this.invalidate();}
  /** Number of candles held at a timeframe (1m is canonical; others are aggregated from it). */
  getCandleCount(timeframe:Timeframe=this.state.snapshot.timeframe):number{const minute=this.store.all(this.state.snapshot.symbol,"1m");if(timeframe==="1m")return minute.length;let count=0,last=Number.NaN;for(const c of minute){const b=bucketStart(c.t,timeframe);if(b!==last){count++;last=b;}}return count;}
  private merge(candles:readonly Candle[],endBackfill:boolean):void{
    if(this.destroyed)return;
    const s=this.state.snapshot;let changed=false;
    for(const candle of candles){
      if(!candle.closed)continue;
      const prior=this.store.at(s.symbol,"1m",candle.t),result=this.store.upsert(s.symbol,"1m",candle,true);
      if(prior?.closed&&result==="updated"&&(prior.o!==candle.o||prior.h!==candle.h||prior.l!==candle.l||prior.c!==candle.c||prior.v!==candle.v))this.integrity.recordCorrection(candle.t,Date.now(),prior,candle);
      if(result!=="duplicate"&&result!=="stale")changed=true;
    }
    if(!changed){if(endBackfill){this.integrity.finishBackfill(true);this.emitIntegrity();}return;}
    if(s.timeframe!=="1m")this.rebuild(s.timeframe);
    this.refreshBounds();
    const latest=this.latest();if(s.followLatest&&latest!==undefined){this.state.onLive(bucketStart(latest,s.timeframe));this.emitViewport();}
    // Refresh first so supplied intervals become "filled", then end the backfill (unsupplied ones return to missing or unknown).
    this.refreshIntegrity();if(endBackfill)this.integrity.finishBackfill(true);this.emitIntegrity();this.invalidate();
  }
  pushUpdate(candle:Candle):void{if(this.destroyed)return;const s=this.state.snapshot;const prior=this.store.at(s.symbol,"1m",candle.t),previousLatest=this.latest();const result=this.store.upsert(s.symbol,"1m",candle);if(result==="duplicate"||result==="stale")return;const latest=this.latest();if(s.timeframe!=="1m"&&latest!==undefined){const start=bucketStart(candle.t,s.timeframe),parts=this.store.visible(s.symbol,"1m",start,start+timeframeMs[s.timeframe]);const derived=aggregateCandles(parts,"1m",s.timeframe)[0];if(derived)this.store.upsert(s.symbol,s.timeframe,derived,true);}this.refreshBounds();if(latest!==undefined&&candle.t===latest){this.state.onLive(bucketStart(latest,s.timeframe));if(s.followLatest)this.emitViewport();}// A revision of the still-open latest candle cannot change gaps or coverage: skip the O(n) integrity scan (benchmark: 17 ms at 50k).
    const structural=!prior||prior.closed!==candle.closed||previousLatest===undefined||candle.t>previousLatest||!!candle.closed;
    if(structural)this.refreshIntegrity();else this.emitIntegrity();this.invalidate();}
  setTimeframe(timeframe:Timeframe):void{if(this.destroyed||this.state.snapshot.timeframe===timeframe)return;this.rebuild(timeframe);const following=this.state.snapshot.followLatest;this.state.switchTimeframe(timeframe);this.refreshBounds();if(following){const latest=this.latest();if(latest!==undefined)this.state.scrollToLive(bucketStart(latest,timeframe));}this.invalidate();this.emitViewport();this.clearCrosshair();}
  setViewport(range:TimeRange):void{if(this.destroyed)return;this.state.setRange(range);this.clearCrosshair();this.invalidate();this.emitViewport();}
  getViewport():ChartSnapshot{return this.state.snapshot;}
  private pan(dx:number):void{if(this.destroyed||!Number.isFinite(dx)||dx===0)return;const plot=chartPlot(this.width,this.height,this.volumeVisible);if(plot.width<=0)return;this.state.pan(dx*this.width/plot.width);this.clearCrosshair();this.invalidate();this.emitViewport();}
  private zoom(factor:number,x:number):void{if(this.destroyed||!Number.isFinite(factor)||factor<=0)return;const plot=chartPlot(this.width,this.height,this.volumeVisible);if(plot.width<=0)return;const ratio=(Math.max(plot.left,Math.min(x,plot.left+plot.width))-plot.left)/plot.width;this.state.zoom(factor,ratio*this.width);this.clearCrosshair();this.invalidate();this.emitViewport();}
  zoomIn():void{this.zoom(1.25,this.width/2);}
  zoomOut():void{this.zoom(.8,this.width/2);}
  resetViewport():void{if(this.destroyed)return;const s=this.state.snapshot,latest=this.latest();if(latest===undefined)return;const span=this.visibleCandles*timeframeMs[s.timeframe],to=bucketStart(latest,s.timeframe)+timeframeMs[s.timeframe];this.state.setRange({from:to-span,to});this.state.scrollToLive(bucketStart(latest,s.timeframe));this.clearCrosshair();this.invalidate();this.emitViewport();}
  scrollToLive():void{if(this.destroyed)return;const s=this.state.snapshot,latest=this.latest();if(latest===undefined)return;this.state.scrollToLive(bucketStart(latest,s.timeframe));this.clearCrosshair();this.invalidate();this.emitViewport();}
  setLiveFollow(enabled:boolean):void{if(this.destroyed)return;if(enabled){this.scrollToLive();return;}this.state.setFollowLatest(false);this.emitViewport();}
  getDataHealth():DataHealth{return{...this.healthCache,gaps:this.healthCache.gaps.map(g=>({...g})),events:this.healthCache.events.map(cloneEvent)};}
  setIntegrityVisible(visible:boolean):void{if(this.destroyed||this.integrityVisible===visible)return;this.integrityVisible=visible;this.invalidate(false,true);}
  isIntegrityVisible():boolean{return this.integrityVisible;}
  recordFeedStatus(status:ConnectionHealth,at=Date.now()):void{if(this.destroyed)return;if(this.integrity.setConnection(status,at))this.integrity.beginBackfill(this.healthCache.lastEventMs===null?-Infinity:this.healthCache.lastEventMs-60_000,bucketStart(at,"1m"));if(status==="degraded")this.integrity.finishBackfill(false);this.emitIntegrity();}
  /** Signals that the caller is fetching authoritative history for `range`; overlapping missing gaps show as backfilling until reconcileHistory or recordFeedStatus("degraded"). */
  markBackfill(range:TimeRange):void{if(this.destroyed)return;if(!Number.isSafeInteger(range.from)||!Number.isSafeInteger(range.to)||range.to<=range.from)throw new RangeError("backfill range");this.integrity.beginBackfill(range.from,range.to);this.emitIntegrity();}
  recordFeedEvent(eventMs:number):void{if(this.destroyed)return;this.integrity.recordTick(eventMs);this.emitIntegrity();}
  recordDuplicate(at=Date.now()):void{if(this.destroyed)return;this.integrity.recordDuplicate(at);this.emitIntegrity();}
  setRangeSelectionMode(enabled:boolean):void{if(this.destroyed)return;this.selectionMode=enabled;if(!enabled)this.cancelSelect();this.base.style.cursor=enabled?"crosshair":"";}
  isRangeSelectionMode():boolean{return this.selectionMode;}
  setRangeSelection(range:TimeRange):void{if(this.destroyed)return;new TimeScale(range,0,this.width);if(!Number.isSafeInteger(range.from)||!Number.isSafeInteger(range.to)||range.from<0)throw new RangeError("range");this.selection={...range};this.selectionDraft=undefined;this.invalidate(false,true);this.emitRange();}
  clearRangeSelection():void{if(this.destroyed)return;this.selection=undefined;this.selectionDraft=undefined;this.invalidate(false,true);this.emitRange();}
  getRangeSelection():TimeRange|null{return this.selection?{...this.selection}:null;}
  getRangeAnalytics(range:TimeRange|undefined=this.selection,nowMs=Date.now()):RangeAnalytics|null{if(!range)return null;const s=this.state.snapshot;return analyzeRange(this.store.visible(s.symbol,"1m",range.from,range.to),range,"1m",this.expected,nowMs);}
  exportSnapshot(options:{source:string;simulated:boolean;nowMs?:number}):AnalyticalSnapshot|null{const nowMs=options.nowMs??Date.now(),analytics=this.getRangeAnalytics(undefined,nowMs);return analytics?exportAnalytics(this.state.snapshot.symbol,options.source,options.simulated,analytics,nowMs):null;}
  onIntegrityChange(listener:(health:DataHealth)=>void):()=>void{return this.on("integrity",listener);}
  onRangeChange(listener:(range:TimeRange|null)=>void):()=>void{return this.on("range",listener);}
  setCrosshair(x:number,y:number):void{if(this.destroyed)return;const s=this.state.snapshot,plot=chartPlot(this.width,this.height,this.volumeVisible);if(plot.width<=0||plot.height<=0||x<plot.left||x>plot.left+plot.width||y<plot.top||y>plot.top+plot.height){this.clearCrosshair();return;}const time=new TimeScale(s.range,plot.left,plot.width),t=time.time(x),bucket=bucketStart(t,s.timeframe);const candle=this.store.at(s.symbol,s.timeframe,bucket)??null;const price=(this.hoverPriceScale??new PriceScale({min:0,max:1},plot.top,plot.height)).price(y);const step=timeframeMs[s.timeframe],info:HoverInfo={t:bucket,price,candle,corrected:!!candle&&this.healthCache.events.some(e=>e.kind==="correction"&&e.from!==undefined&&e.from>=bucket&&e.from<bucket+step)};this.hover={x,y,info};this.invalidate(false,true);this.emitCrosshair(info);}
  clearCrosshair():void{if(this.destroyed||!this.hover)return;this.hover=undefined;this.invalidate(false,true);this.emitCrosshair(null);}
  on<K extends keyof ChartEventMap>(event:K,listener:(value:ChartEventMap[K])=>void):()=>void{if(this.destroyed)return()=>{};const set=this.listeners[event] as Set<(value:ChartEventMap[K])=>void>;set.add(listener);return()=>set.delete(listener);}
  resize(width=this.container.clientWidth,height=this.container.clientHeight,dpr=window.devicePixelRatio||1):void{if(this.destroyed)return;if(!Number.isFinite(width)||!Number.isFinite(height)||width<0||height<0)return;const ratio=Math.max(1,dpr);if(width===this.width&&height===this.height&&ratio===this.dpr)return;this.width=width;this.height=height;this.dpr=ratio;this.state.resize(width);this.renderer.resize(width,height,this.dpr);this.invalidate();this.emitViewport();}
  invalidate(base=true,overlay=true):void{this.scheduler.invalidate(base,overlay);}
  getRenderStats():RenderStats{return{...this.stats};}
  destroy():void{if(this.destroyed)return;this.interactions.destroy();this.destroyed=true;this.keyboardAbort.abort();this.scheduler.destroy();this.observer?.disconnect();this.listeners.crosshair.clear();this.listeners.viewport.clear();this.listeners.integrity.clear();this.listeners.range.clear();this.host.remove();}
}
export function createChart(container:HTMLElement,options:ChartOptions={}):PulseChart{return new PulseChart(container,options);}
