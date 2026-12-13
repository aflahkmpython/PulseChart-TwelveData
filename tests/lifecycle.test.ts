import { afterEach,describe,expect,it,vi } from "vitest";
import { createChart } from "../src/browser/chart";
import { LiveChartController } from "../src/feed/live-chart";
import type { FeedAdapter } from "../src/feed/types";
import type { FeedStatus } from "../src/feed/shared-socket";
import type { Candle,Tick } from "../src/core/types";

/** Resource ledger: every listener, frame, observer and subscription is recorded so tests can assert what stays live. */
function ledger(){
  const listeners:{type:string;signal?:AbortSignal|undefined;removed:boolean;target:object;fn:unknown}[]=[];const frames=new Map<number,FrameRequestCallback>();let frameId=0;const observers:{disconnected:boolean}[]=[];
  const ctx=new Proxy({},{get:(_t,k)=>k==="measureText"?()=>({width:10}):()=>{},set:()=>true});
  const node=(kind:string)=>{const target=new EventTarget();const n=Object.assign(target,{kind,style:{} as Record<string,string>,width:0,height:0,tabIndex:-1,clientWidth:600,clientHeight:300,children:[] as unknown[],removed:false,
    append(child:unknown){this.children.push(child);},remove(){this.removed=true;},setAttribute(){},getContext:()=>ctx,getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){}});
    const add=target.addEventListener.bind(target),remove=target.removeEventListener.bind(target);
    n.addEventListener=((type:string,fn:EventListener,opts?:AddEventListenerOptions)=>{listeners.push({type,signal:opts?.signal,removed:false,target:n,fn});add(type,fn,opts);}) as typeof n.addEventListener;
    n.removeEventListener=((type:string,fn:EventListener)=>{for(const l of listeners)if(l.target===n&&l.type===type&&l.fn===fn)l.removed=true;remove(type,fn);}) as typeof n.removeEventListener;
    return n;};
  vi.stubGlobal("requestAnimationFrame",(cb:FrameRequestCallback)=>{frames.set(++frameId,cb);return frameId;});
  vi.stubGlobal("cancelAnimationFrame",(id:number)=>frames.delete(id));
  vi.stubGlobal("ResizeObserver",class{constructor(){observers.push(this.state);}state={disconnected:false};observe(){}disconnect(){this.state.disconnected=true;}});
  vi.stubGlobal("document",{createElement:node});vi.stubGlobal("window",{devicePixelRatio:2});
  const live=()=>({listeners:listeners.filter(l=>!l.removed&&!l.signal?.aborted).length,frames:frames.size,observers:observers.filter(o=>!o.disconnected).length});
  return{node,frames,live,flush:()=>{for(const [id,cb] of [...frames]){frames.delete(id);cb(0);}}};
}
const candle=(t:number):Candle=>({t,o:10,h:11,l:9,c:10,v:1,rev:1,closed:true});
afterEach(()=>{vi.unstubAllGlobals();});

describe("lifecycle and cleanup",()=>{
 it("returns to zero listeners, frames and observers over 200 create/destroy cycles, including destroy with a pending frame",()=>{
  const l=ledger();const host=l.node("section") as unknown as HTMLElement;let maxLive={listeners:0,frames:0,observers:0};
  for(let i=0;i<200;i++){
    const chart=createChart(host,{symbol:"X"});chart.setHistory(Array.from({length:50},(_,k)=>candle(k*60_000)));
    const off=chart.onIntegrityChange(()=>{});chart.on("viewport",()=>{});chart.setRangeSelection({from:0,to:600_000});
    const during=l.live();maxLive={listeners:Math.max(maxLive.listeners,during.listeners),frames:Math.max(maxLive.frames,during.frames),observers:Math.max(maxLive.observers,during.observers)};
    if(i%2)l.flush(); // half the cycles destroy with a frame still pending
    chart.destroy();off();
    expect(l.live()).toEqual({listeners:0,frames:0,observers:0});
  }
  expect(maxLive).toEqual({listeners:8,frames:1,observers:1}); // 7 pointer/wheel + 1 keydown while alive
 });
 it("ignores pointer events and API calls after destroy during an active range drag",()=>{
  const l=ledger();const host=l.node("section") as unknown as HTMLElement;const chart=createChart(host,{symbol:"X",expectedSession:()=>true});
  chart.setHistory(Array.from({length:30},(_,k)=>candle(k*60_000)));l.flush();chart.setRangeSelectionMode(true);
  const ranges:unknown[]=[];chart.onRangeChange(r=>ranges.push(r));
  const base=(host as unknown as {children:{children:EventTarget[]}[]}).children[0]!.children[0]!;
  const ev=(type:string,x:number)=>base.dispatchEvent(Object.assign(new Event(type),{pointerId:1,clientX:x,clientY:100,pointerType:"mouse",button:0}));
  ev("pointerdown",100);ev("pointermove",300);chart.destroy();
  expect(()=>{ev("pointermove",400);ev("pointerup",400);chart.setRangeSelection({from:0,to:60_000});chart.pushUpdate(candle(31*60_000));chart.resize(100,100,1);}).not.toThrow();
  expect(ranges).toEqual([]);expect(chart.getRangeSelection()).toBeNull();expect(l.live()).toEqual({listeners:0,frames:0,observers:0});
 });
});

describe("transport destroy races",()=>{
 function adapter(){const pending:{resolve:(c:readonly Candle[])=>void;signal:AbortSignal}[]=[];let emitTick:((t:Tick)=>void)|undefined,emitStatus:((s:FeedStatus)=>void)|undefined,subscriptions=0;
  const a:FeedAdapter={loadHistory:(_s,_tf,_f,_t,signal)=>new Promise(resolve=>{pending.push({resolve,signal});}),subscribe:(_s,tick,status)=>{subscriptions++;emitTick=tick;emitStatus=status;status("connected");return()=>{subscriptions--;emitTick=undefined;emitStatus=undefined;};}};
  return{a,pending,tick:(t:Tick)=>emitTick?.(t),status:(s:FeedStatus)=>emitStatus?.(s),subs:()=>subscriptions};}
 const fakeChart=()=>({setHistory:vi.fn(),pushUpdate:vi.fn(),reconcileHistory:vi.fn(),recordFeedStatus:vi.fn(),recordFeedEvent:vi.fn(),recordDuplicate:vi.fn()});
 it("aborts a pending initial history request and never mutates the chart after destroy",async()=>{
  const f=adapter(),chart=fakeChart(),c=new LiveChartController(chart,f.a,"X",()=>{});const started=c.start(0,600_000);
  expect(f.subs()).toBe(1);f.tick({symbol:"X",t:1000,price:10});c.destroy();
  expect(f.pending[0]!.signal.aborted).toBe(true);expect(f.subs()).toBe(0);
  f.pending[0]!.resolve([candle(0)]);await started;f.tick({symbol:"X",t:2000,price:10});
  expect(chart.setHistory).not.toHaveBeenCalled();expect(chart.pushUpdate).not.toHaveBeenCalled();
 });
 it("drops a reconnect backfill that resolves after destroy",async()=>{
  const f=adapter(),chart=fakeChart(),c=new LiveChartController(chart,f.a,"X",()=>{},()=>true,()=>900_000);const started=c.start(0,600_000);
  f.pending[0]!.resolve([candle(0)]);await started;f.status("disconnected");f.status("connected");
  expect(f.pending).toHaveLength(2);c.destroy();expect(f.pending[1]!.signal.aborted).toBe(true);
  f.pending[1]!.resolve([candle(60_000)]);await Promise.resolve();await Promise.resolve();
  expect(chart.reconcileHistory).not.toHaveBeenCalled();expect(f.subs()).toBe(0);
 });
});
