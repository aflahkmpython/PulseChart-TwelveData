import type { Candle,Tick } from "../core/types";
import { TickAggregator } from "../core/aggregate";
import { detectGaps,type ExpectedSession } from "../core/gaps";
import type { Gap } from "../core/types";
import type { PulseChart } from "../browser/chart";
import type { FeedAdapter } from "./types";
import { FeedSession } from "./session";
import type { FeedStatus } from "./shared-socket";
export type FeedHealth={status:FeedStatus;lastEventMs:number|null;gaps:readonly Gap[];recovered:boolean};
/** Provider-independent bridge from a FeedAdapter to the chart public API. */
export class LiveChartController {
  private readonly aggregator=new TickAggregator("1m");
  private session:FeedSession|undefined;
  private health:FeedHealth={status:"connecting",lastEventMs:null,gaps:[],recovered:false};
  private destroyed=false;
  constructor(private readonly chart:Pick<PulseChart,"setHistory"|"pushUpdate"|"reconcileHistory">&Partial<Pick<PulseChart,"recordFeedStatus"|"recordFeedEvent"|"recordDuplicate">>,private readonly adapter:FeedAdapter,private readonly symbol:string,private readonly onHealth:(health:FeedHealth)=>void,private readonly expected:ExpectedSession=()=>null,private readonly now:()=>number=Date.now){}
  async start(from:number,to:number):Promise<void>{
    if(this.session||this.destroyed)throw new Error("controller already started or destroyed");
    this.session=new FeedSession(this.adapter,this.symbol,"1m",(candles,kind)=>this.history(candles,kind),(tick)=>this.tick(tick),(status)=>this.status(status),2048,this.now);
    await this.session.start(from,to);
  }
  private publish(change:Partial<FeedHealth>):void{this.health={...this.health,...change};this.onHealth({...this.health,gaps:this.health.gaps.map(g=>({...g}))});}
  private history(candles:readonly Candle[],kind:"initial"|"backfill"):void{
    if(this.destroyed)return;
    if(kind==="initial"){
      this.chart.setHistory(candles);this.aggregator.reconcile(this.symbol,candles);
    }else{
      const closed=candles.filter(c=>c.closed);
      this.chart.reconcileHistory(closed);this.aggregator.reconcile(this.symbol,closed);
    }
    const observed=this.aggregator.get(this.symbol),from=observed[0]?.t,to=observed.at(-1)?.t;
    const gaps=from!==undefined&&to!==undefined?detectGaps(observed,from,to+60_000,"1m",this.expected):[];
    this.publish({gaps,recovered:kind==="backfill"});
  }
  private tick(tick:Tick):void{if(this.destroyed||tick.symbol!==this.symbol)return;const result=this.aggregator.push(tick);if(result.duplicate)this.chart.recordDuplicate?.(this.now());else{this.chart.pushUpdate(result.candle);for(const closed of result.finalized)this.chart.pushUpdate(closed);}this.chart.recordFeedEvent?.(tick.t);this.publish({lastEventMs:tick.t});}
  private status(status:FeedStatus):void{if(this.destroyed)return;this.chart.recordFeedStatus?.(status,this.now());this.publish({status,recovered:status==="connected"?this.health.recovered:false});}
  getHealth():FeedHealth{return{...this.health,gaps:this.health.gaps.map(g=>({...g}))};}
  destroy():void{if(this.destroyed)return;this.destroyed=true;this.session?.destroy();}
}
