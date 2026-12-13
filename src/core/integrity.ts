import type { Candle,Gap } from "./types";
import type { TimeRange } from "./scales";
import type { ExpectedSession } from "./gaps";
import { analyzeRange,type RangeAnalytics } from "./analytics";
const STEP=60_000;
/** Copies an event without materialising absent optional fields. */
export function cloneEvent(e:IntegrityEvent):IntegrityEvent{const out:IntegrityEvent={...e};if(e.before)out.before={...e.before};if(e.after)out.after={...e.after};return out;}
export type ConnectionHealth="connecting"|"connected"|"disconnected"|"reconnecting"|"stale"|"unavailable"|"degraded";
export type CorrectionValues=Pick<Candle,"o"|"h"|"l"|"c"|"v">;
export type IntegrityEvent={kind:"correction"|"filled"|"disconnect"|"reconnect"|"stale"|"duplicate";at:number;from?:number;to?:number;source?:"history";before?:CorrectionValues;after?:CorrectionValues};
export type DataHealth={connection:ConnectionHealth;lastEventMs:number|null;duplicateEvents:number;reconnects:number;corrections:number;gaps:readonly Gap[];coveragePercent:number|null;availableCandles:number;expectedCandles:number|null;provisional:boolean;events:readonly IntegrityEvent[]};
/** Portable feed-integrity state over canonical 1m candles. All times are supplied by the caller.
 * The health report is computed once per updateCandles (bounded by store retention) and cached. */
export class DataIntegrity {
  private range:TimeRange={from:0,to:60_000};private clock=0;
  private connection:ConnectionHealth="connecting";private lastEventMs:number|null=null;
  private duplicateEvents=0;private reconnects=0;private corrections=0;
  private history:IntegrityEvent[]=[];private gaps:Gap[]=[];private backfilling=false;private outage=false;private backfillFrom=-Infinity;private backfillTo=Infinity;private report:RangeAnalytics|undefined;
  constructor(private readonly expected:ExpectedSession,private readonly maxEvents=256){if(!Number.isInteger(maxEvents)||maxEvents<1)throw new RangeError("integrity retention");}
  private append(event:IntegrityEvent):void{this.history.push(event);if(this.history.length>this.maxEvents)this.history.splice(0,this.history.length-this.maxEvents);}
  /** Records a connection state. Returns true when this transition recovers from an outage (any intermediate "connecting" states are allowed). */
  setConnection(status:ConnectionHealth,at:number):boolean{if(!Number.isSafeInteger(at)||at<0)throw new RangeError("event time");let recovered=false;if(status==="disconnected"||status==="reconnecting"||status==="stale"||status==="degraded")this.outage=true;else if(status==="connected"&&this.outage){this.outage=false;recovered=true;this.reconnects++;this.append({kind:"reconnect",at});}if(status==="disconnected"&&this.connection!=="disconnected")this.append({kind:"disconnect",at});if(status==="stale"&&this.connection!=="stale")this.append({kind:"stale",at});this.connection=status;this.clock=at;return recovered;}
  recordTick(eventMs:number):void{if(!Number.isSafeInteger(eventMs)||eventMs<0)throw new RangeError("tick time");this.lastEventMs=Math.max(this.lastEventMs??0,eventMs);}
  recordDuplicate(at:number):void{this.duplicateEvents++;this.append({kind:"duplicate",at});}
  recordCorrection(t:number,at:number,before?:CorrectionValues,after?:CorrectionValues):void{this.corrections++;const event:IntegrityEvent={kind:"correction",at,from:t,to:t+STEP,source:"history"};if(before)event.before={o:before.o,h:before.h,l:before.l,c:before.c,v:before.v};if(after)event.after={o:after.o,h:after.h,l:after.l,c:after.c,v:after.v};this.append(event);}
  /** Marks missing gaps overlapping (`fromMs`,`toMs`) as backfilling: only the window the transport actually requests (default: all). */
  beginBackfill(fromMs=-Infinity,toMs=Infinity):void{this.backfilling=true;this.backfillFrom=fromMs;this.backfillTo=toMs;this.gaps=this.gaps.map(g=>g.state==="missing"&&g.to>fromMs&&g.from<toMs?{...g,state:"backfilling"}:g);
    // An outage window after the last known candle has no detectable gap yet; show the requested part as backfilling (never as missing).
    const known=this.report?this.range.to:-Infinity,from=Math.max(known,Math.ceil(fromMs/STEP)*STEP),to=Math.floor(toMs/STEP)*STEP;
    if(Number.isFinite(from)&&Number.isFinite(to)&&to>from)this.gaps=[...this.gaps,{from,to,state:"backfilling" as const}];}
  /** Ends a backfill attempt. Unsupplied intervals inside known data return to "missing"; recovered ones become "filled" via updateCandles. */
  finishBackfill(_success:boolean):void{this.backfilling=false;const known=this.report?this.range.to:Infinity;
    // Beyond the last known candle an unsupplied interval is unknown, not confirmed missing: drop it. Earlier ones return to missing.
    this.gaps=this.gaps.filter(g=>!(g.state==="backfilling"&&g.from>=known)).map(g=>g.state==="backfilling"?{...g,state:"missing"}:g);}
  updateCandles(candles:readonly Candle[],range:TimeRange,nowMs:number):void{
    const prior=this.gaps.filter(g=>g.state==="missing"||g.state==="backfilling");const report=analyzeRange(candles,range,"1m",this.expected,nowMs);
    this.report=report;this.range={...range};this.clock=nowMs;
    const next=report.missingIntervals.map(g=>({...g,state:this.backfilling&&g.state==="missing"&&g.to>this.backfillFrom&&g.from<this.backfillTo?"backfilling" as const:g.state}));
    const present=new Set<number>();if(prior.length){const earliest=Math.min(...prior.map(g=>g.from));for(const c of candles)if(c.closed&&c.t>=earliest)present.add(c.t);}for(const old of prior){for(let t=old.from;t<old.to;t+=STEP){if(present.has(t)){this.append({kind:"filled",at:nowMs,from:t,to:t+STEP});next.push({from:t,to:t+STEP,state:"filled"});}}}
    const recentFilled=this.gaps.filter(g=>g.state==="filled"&&g.to>=range.from&&g.from<range.to);this.gaps=[...next,...recentFilled].sort((a,b)=>a.from-b.from).slice(-this.maxEvents);
  }
  get():DataHealth{const report=this.report;return{connection:this.connection,lastEventMs:this.lastEventMs,duplicateEvents:this.duplicateEvents,reconnects:this.reconnects,corrections:this.corrections,gaps:this.gaps.map(g=>({...g})),coveragePercent:report?.coveragePercent??null,availableCandles:report?.availableCandles??0,expectedCandles:report?report.expectedCandles:null,provisional:report?.provisional??false,events:this.history.map(cloneEvent)};}
}
