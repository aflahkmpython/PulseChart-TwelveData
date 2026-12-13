import type { Candle, Timeframe } from "./types";
export const timeframeMs:Record<Timeframe,number>={"1m":60_000,"5m":300_000,"15m":900_000,"1h":3_600_000};
export type TimeRange={from:number;to:number};
export type PriceRange={min:number;max:number};
const validRange=(a:number,b:number)=>Number.isFinite(a)&&Number.isFinite(b)&&b>a;
/** Continuous UTC scale: missing buckets retain their true temporal width. */
export class TimeScale {
  constructor(readonly range:TimeRange,readonly left:number,readonly width:number){if(!validRange(range.from,range.to)||!Number.isFinite(left)||!Number.isFinite(width)||width<0)throw new RangeError("time scale");}
  x(t:number):number{if(!Number.isFinite(t))throw new RangeError("time");return this.left+(t-this.range.from)*this.width/(this.range.to-this.range.from);}
  time(x:number):number{if(!Number.isFinite(x))throw new RangeError("x");return this.width===0?this.range.from:this.range.from+(x-this.left)*(this.range.to-this.range.from)/this.width;}
  spacing(timeframe:Timeframe):number{return this.width*timeframeMs[timeframe]/(this.range.to-this.range.from);}
  pan(dx:number):TimeRange{if(!Number.isFinite(dx))throw new RangeError("dx");const dt=this.width===0?0:dx*(this.range.to-this.range.from)/this.width;return{from:this.range.from-dt,to:this.range.to-dt};}
  zoom(factor:number,anchorX:number,minSpan=1,maxSpan=Number.MAX_SAFE_INTEGER):TimeRange{if(!Number.isFinite(factor)||factor<=0||!Number.isFinite(anchorX)||!validRange(0,minSpan)||maxSpan<minSpan)throw new RangeError("zoom");const span=Math.max(minSpan,Math.min(maxSpan,(this.range.to-this.range.from)/factor));const ratio=this.width===0?.5:(anchorX-this.left)/this.width;const anchor=this.width===0?(this.range.from+this.range.to)/2:this.time(anchorX);return{from:anchor-ratio*span,to:anchor+(1-ratio)*span};}
  ticks(target=8):number[]{if(!Number.isFinite(target)||target<=0)throw new RangeError("ticks");const raw=(this.range.to-this.range.from)/target;const steps=[1000,5000,15000,30000,60000,300000,900000,1800000,3600000,14400000,86400000,604800000];const step=steps.find(s=>s>=raw)??Math.ceil(raw/604800000)*604800000;const out:number[]=[];for(let t=Math.ceil(this.range.from/step)*step;t<this.range.to&&out.length<1000;t+=step)out.push(t);return out;}
}
export class PriceScale {
  constructor(readonly range:PriceRange,readonly top:number,readonly height:number){if(!validRange(range.min,range.max)||!Number.isFinite(top)||!Number.isFinite(height)||height<0)throw new RangeError("price scale");}
  y(price:number):number{if(!Number.isFinite(price))throw new RangeError("price");return this.top+(this.range.max-price)*this.height/(this.range.max-this.range.min);}
  price(y:number):number{if(!Number.isFinite(y))throw new RangeError("y");return this.height===0?this.range.min:this.range.max-(y-this.top)*(this.range.max-this.range.min)/this.height;}
  ticks(target=6):number[]{if(!Number.isFinite(target)||target<=0)throw new RangeError("ticks");const raw=(this.range.max-this.range.min)/target;const base=10**Math.floor(Math.log10(raw));const step=[1,2,5,10].map(n=>n*base).find(n=>n>=raw)??base*10;const out:number[]=[];for(let v=Math.ceil(this.range.min/step)*step;v<=this.range.max&&out.length<1000;v+=step)out.push(Number(v.toPrecision(12)));return out;}
  static auto(candles:readonly Candle[],padding=.08,fallback:PriceRange={min:0,max:1}):PriceRange{if(!Number.isFinite(padding)||padding<0)throw new RangeError("padding");if(!candles.length)return{...fallback};let min=Infinity,max=-Infinity;for(const c of candles){if(!Number.isFinite(c.l)||!Number.isFinite(c.h))throw new TypeError("price");min=Math.min(min,c.l);max=Math.max(max,c.h);}const span=max-min||Math.max(Math.abs(max)*.01,1e-9);return{min:min-span*padding,max:max+span*padding};}
}
