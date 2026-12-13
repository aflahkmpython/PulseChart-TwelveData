import { afterEach,describe,expect,it,vi } from "vitest";
import { createChart } from "../src/browser/chart";
import { LiveChartController } from "../src/feed/live-chart";
import type { FeedAdapter } from "../src/feed/types";
import type { Candle } from "../src/core/types";

const M=60_000;
const candle=(t:number,c=10):Candle=>({t,o:c,h:c+1,l:c-1,c,v:null,rev:1,closed:true});
const minutes=(from:number,count:number,skip:readonly number[]=[])=>Array.from({length:count},(_,i)=>from+i*M).filter(t=>!skip.includes(t)).map(t=>candle(t));
function fakeContext(){return new Proxy({}, {get:(_t,k)=>typeof k==="string"&&["clearRect","fillRect","setTransform","beginPath","moveTo","lineTo","stroke","fillText","save","rect","clip","restore","setLineDash"].includes(k)?()=>{}:undefined,set:()=>true}) as CanvasRenderingContext2D;}
function node(kind:string){const children:unknown[]=[];return{kind,style:{} as Record<string,string>,width:0,height:0,children,append(child:unknown){children.push(child);},remove(){},setAttribute(){},addEventListener(){},removeEventListener(){},getContext:()=>fakeContext()};}
function mount(options:Parameters<typeof createChart>[1]={}){
  vi.stubGlobal("requestAnimationFrame",()=>1);vi.stubGlobal("cancelAnimationFrame",()=>{});
  vi.stubGlobal("ResizeObserver",class{observe(){}disconnect(){}});
  vi.stubGlobal("document",{createElement:(kind:string)=>node(kind)});vi.stubGlobal("window",{devicePixelRatio:1,addEventListener(){},removeEventListener(){}});
  const host=node("section") as unknown as HTMLElement;Object.assign(host,{clientWidth:900,clientHeight:400});
  return createChart(host,{symbol:"BTC/USD",...options});
}
afterEach(()=>{vi.unstubAllGlobals();});

describe("historical paging",()=>{
  it("opens on the latest N candles of a larger history and keeps the rest for panning",()=>{
    const chart=mount({initialVisibleCandles:150});const start=1_000*M;
    chart.setHistory(minutes(start,1500));
    const view=chart.getViewport().range;
    expect((view.to-view.from)/M).toBe(150);expect(view.to).toBe(start+1500*M);
    expect(chart.getCandleCount("1m")).toBe(1500);expect(chart.getHistoryRange()).toEqual({from:start,to:start+1500*M});
    expect(chart.getCandleCount("1h")).toBe(26);
    chart.destroy();
  });
  it("merges an older page without moving a historical viewport, ending a backfill or inventing missing minutes",()=>{
    const chart=mount({initialVisibleCandles:150});const start=10_000*M;
    chart.setHistory(minutes(start,1500));
    chart.setViewport({from:start,to:start+150*M});const before=chart.getViewport();
    chart.mergeHistory(minutes(start-1500*M,1500,[start-700*M]));
    expect(chart.getViewport().range).toEqual(before.range);expect(chart.getViewport().followLatest).toBe(false);
    expect(chart.getCandleCount("1m")).toBe(2999);expect(chart.getHistoryRange()?.from).toBe(start-1500*M);
    const health=chart.getDataHealth();
    expect(health.gaps.filter(g=>g.state==="missing").map(g=>g.from)).toEqual([start-700*M]);
    expect(health.corrections).toBe(0);
    // Now the user can pan further back than before.
    chart.setViewport({from:start-1500*M,to:start-1350*M});expect(chart.getViewport().range.from).toBe(start-1500*M);
    chart.destroy();
  });
  it("keeps following live when an older page arrives",()=>{
    const chart=mount({initialVisibleCandles:100});const start=50_000*M;
    chart.setHistory(minutes(start,500));const before=chart.getViewport();
    chart.mergeHistory(minutes(start-500*M,500));
    expect(chart.getViewport()).toEqual(before);expect(before.followLatest).toBe(true);
    chart.destroy();
  });
});

describe("LiveChartController.loadOlder",()=>{
  function setup(){
    const requests:{from:number;to:number}[]=[];let resolve:((rows:readonly Candle[])=>void)|undefined;let release=()=>{};
    const pages=new Map<number,readonly Candle[]>();
    const adapter:FeedAdapter={
      loadHistory:(_s,_tf,from,to,signal)=>{requests.push({from,to});if(pages.has(from))return Promise.resolve(pages.get(from)!);return new Promise((ok,fail)=>{resolve=ok;signal.addEventListener("abort",()=>fail(signal.reason));});},
      subscribe:()=>{release=vi.fn();return release;},
    };
    const merged:Candle[][]=[];
    const chart={setHistory:vi.fn(),pushUpdate:vi.fn(),reconcileHistory:vi.fn(),mergeHistory:(c:readonly Candle[])=>{merged.push([...c]);}};
    return{requests,pages,adapter,chart,merged,resolve:(rows:readonly Candle[])=>resolve?.(rows),release:()=>release};
  }
  it("requests the page before the oldest requested time, single-flight, and stops at the provider's start of data",async()=>{
    const f=setup(),start=100_000*M,c=new LiveChartController(f.chart,f.adapter,"BTC/USD",()=>{},()=>true,()=>start+1500*M);
    f.pages.set(start,minutes(start,1500));
    await c.start(start,start+1500*M);
    f.pages.set(start-1500*M,minutes(start-1500*M,1500));
    const [a,b]=await Promise.all([c.loadOlder(1500),c.loadOlder(1500)]);
    expect(a).toBe(1500);expect(b).toBe(1500);
    expect(f.requests.slice(1)).toEqual([{from:start-1500*M,to:start}]);expect(f.merged).toHaveLength(1);
    f.pages.set(start-2000*M,[]);
    expect(await c.loadOlder(500)).toBe(0);expect(c.hasOlder).toBe(false);
    expect(await c.loadOlder(500)).toBe(0);expect(f.requests).toHaveLength(3);
    c.destroy();
  });
  it("clamps page size to the provider limit and ignores results after destroy",async()=>{
    const f=setup(),start=200_000*M,c=new LiveChartController(f.chart,f.adapter,"BTC/USD",()=>{},()=>true,()=>start+M);
    f.pages.set(start,minutes(start,1));
    await c.start(start,start+M);
    const pending=c.loadOlder(99_999);
    expect(f.requests.at(-1)).toEqual({from:start-5000*M,to:start});
    c.destroy();
    expect(await pending).toBe(0);expect(f.merged).toHaveLength(0);expect(c.hasOlder).toBe(false);
  });
});
