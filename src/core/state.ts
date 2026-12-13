import type { Timeframe } from "./types";
import { TimeScale, timeframeMs, type TimeRange } from "./scales";
export type ChartSnapshot={symbol:string;timeframe:Timeframe;range:TimeRange;followLatest:boolean;width:number};
/** Immutable snapshots; pointer events and clocks stay outside the core. */
export class ChartState {
  private current:ChartSnapshot;
  constructor(symbol:string,timeframe:Timeframe,range:TimeRange,width:number,minCandles=2,maxCandles=50_000){
    if(!symbol||!Number.isFinite(width)||width<0||!Number.isInteger(minCandles)||minCandles<1||maxCandles<minCandles)throw new RangeError("state");
    this.minCandles=minCandles;this.maxCandles=maxCandles;
    new TimeScale(range,0,width);this.current={symbol,timeframe,range:{...range},followLatest:true,width};
  }
  private readonly minCandles:number;private readonly maxCandles:number;
  private bounds:TimeRange|undefined;
  get snapshot():ChartSnapshot{return{...this.current,range:{...this.current.range}};}
  setBounds(bounds:TimeRange|undefined):void{if(bounds)new TimeScale(bounds,0,this.current.width);this.bounds=bounds?{...bounds}:undefined;}
  setRange(range:TimeRange):void{
    new TimeScale(range,0,this.current.width);let {from,to}=range;const requested=to-from;const span=Math.max(this.minCandles*timeframeMs[this.current.timeframe],Math.min(this.maxCandles*timeframeMs[this.current.timeframe],requested));if(span!==requested){const center=(from+to)/2;from=center-span/2;to=from+span;}
    if(this.bounds){const low=this.bounds.from,high=this.bounds.to;if(span<=high-low){from=Math.max(low,Math.min(from,high-span));to=from+span;}else{from=low-(span-(high-low))/2;to=from+span;}}
    this.current={...this.current,range:{from,to},followLatest:false};
  }
  pan(dx:number):void{this.setRange(new TimeScale(this.current.range,0,this.current.width).pan(dx));}
  zoom(factor:number,x:number):void{const s=this.current;this.setRange(new TimeScale(s.range,0,s.width).zoom(factor,x,this.minCandles*timeframeMs[s.timeframe],this.maxCandles*timeframeMs[s.timeframe]));}
  resize(width:number):void{if(!Number.isFinite(width)||width<0)throw new RangeError("width");this.current={...this.current,width};}
  switchTimeframe(timeframe:Timeframe):void{this.current={...this.current,timeframe};}
  switchSymbol(symbol:string):void{if(!symbol)throw new TypeError("symbol");this.current={...this.current,symbol};}
  setFollowLatest(value:boolean):void{this.current={...this.current,followLatest:value};}
  scrollToLive(latestBucketStart:number):void{if(!Number.isSafeInteger(latestBucketStart)||latestBucketStart<0)throw new RangeError("latest");const span=this.current.range.to-this.current.range.from;const to=latestBucketStart+timeframeMs[this.current.timeframe];this.current={...this.current,range:{from:to-span,to},followLatest:true};}
  onLive(latestBucketStart:number):void{if(this.current.followLatest)this.scrollToLive(latestBucketStart);}
}
