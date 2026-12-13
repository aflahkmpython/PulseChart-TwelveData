import { afterEach,describe,expect,it,vi } from "vitest";
import { createChart } from "../src/browser/chart";
import type { Candle } from "../src/core/types";
const candle=(t:number):Candle=>({t,o:10,h:11,l:9,c:10,v:null,rev:1,closed:true});
function fakeContext(){return new Proxy({}, {get:(_t,k)=>typeof k==="string"&&["clearRect","fillRect","setTransform","beginPath","moveTo","lineTo","stroke","fillText","save","rect","clip","restore","setLineDash"].includes(k)?()=>{}:undefined,set:()=>true}) as CanvasRenderingContext2D;}
function node(kind:string){const children:unknown[]=[];const n={kind,style:{} as Record<string,string>,width:0,height:0,children,removed:false,append(child:unknown){children.push(child);},remove(){this.removed=true;},setAttribute(){},getContext:()=>fakeContext()};return n;}
afterEach(()=>{vi.unstubAllGlobals();});
describe("PulseChart lifecycle",()=>{
 it("coalesces updates, culls history, disconnects observer and cancels owned frame",()=>{
  const frames=new Map<number,FrameRequestCallback>();let id=0;
  const request=vi.fn((cb:FrameRequestCallback)=>{frames.set(++id,cb);return id;});const cancel=vi.fn((n:number)=>frames.delete(n));
  const disconnect=vi.fn();const observe=vi.fn();
  vi.stubGlobal("requestAnimationFrame",request);vi.stubGlobal("cancelAnimationFrame",cancel);
  vi.stubGlobal("ResizeObserver",class{observe=observe;disconnect=disconnect;});
  vi.stubGlobal("document",{createElement:(kind:string)=>node(kind)});vi.stubGlobal("window",{devicePixelRatio:2});
  const host=node("section") as unknown as HTMLElement;Object.assign(host,{clientWidth:600,clientHeight:300});
  const chart=createChart(host,{symbol:"X"});
  chart.setHistory(Array.from({length:200},(_,i)=>candle(i*60000)));
  expect(request).toHaveBeenCalledTimes(1);
  frames.get(1)?.(0);frames.delete(1);
  expect(chart.getRenderStats().visibleCandles).toBeLessThan(200);
  chart.pushUpdate(candle(200*60000));expect(request).toHaveBeenCalledTimes(2);
  chart.destroy();chart.destroy();expect(cancel).toHaveBeenCalledTimes(1);expect(disconnect).toHaveBeenCalledTimes(1);expect(observe).toHaveBeenCalledTimes(1);
  expect((host as unknown as ReturnType<typeof node>).children).toHaveLength(1);
  expect(((host as unknown as ReturnType<typeof node>).children[0] as ReturnType<typeof node>).removed).toBe(true);
  chart.invalidate();expect(request).toHaveBeenCalledTimes(2);
 });
 it("handles hidden zero-sized container",()=>{vi.stubGlobal("requestAnimationFrame",vi.fn(()=>1));vi.stubGlobal("cancelAnimationFrame",vi.fn());vi.stubGlobal("ResizeObserver",undefined);vi.stubGlobal("document",{createElement:(kind:string)=>node(kind)});vi.stubGlobal("window",{devicePixelRatio:1});const host=node("section") as unknown as HTMLElement;Object.assign(host,{clientWidth:0,clientHeight:0});const chart=createChart(host);chart.resize(0,0,1);chart.destroy();});
});

describe("PulseChart viewport and hover",()=>{
 it("keeps a historical viewport through live updates and avoids snapping over a gap",()=>{
  const frames=new Map<number,FrameRequestCallback>();let id=0;vi.stubGlobal("requestAnimationFrame",(cb:FrameRequestCallback)=>{frames.set(++id,cb);return id;});vi.stubGlobal("cancelAnimationFrame",(n:number)=>frames.delete(n));vi.stubGlobal("ResizeObserver",undefined);vi.stubGlobal("document",{createElement:(kind:string)=>node(kind)});vi.stubGlobal("window",{devicePixelRatio:1});
  const host=node("section") as unknown as HTMLElement;Object.assign(host,{clientWidth:600,clientHeight:300});const chart=createChart(host,{symbol:"X"});chart.setHistory([candle(0),candle(120000),candle(180000)]);frames.get(1)?.(0);frames.delete(1);
  chart.setViewport({from:0,to:120000});const before=chart.getViewport().range;const hover:unknown[]=[];const off=chart.on("crosshair",value=>hover.push(value));chart.setCrosshair(264,100);expect(hover.at(-1)).toMatchObject({t:60000,candle:null});
  chart.pushUpdate(candle(240000));expect(chart.getViewport().range).toEqual(before);chart.setTimeframe("5m");expect(chart.getViewport().range).toEqual(before);chart.scrollToLive();expect(chart.getViewport().followLatest).toBe(true);off();chart.destroy();
 });
 it("updates public range analytics after a historical correction and returns copies",()=>{
  vi.stubGlobal("requestAnimationFrame",vi.fn(()=>1));vi.stubGlobal("cancelAnimationFrame",vi.fn());vi.stubGlobal("ResizeObserver",undefined);vi.stubGlobal("document",{createElement:(kind:string)=>node(kind)});vi.stubGlobal("window",{devicePixelRatio:1});
  const host=node("section") as unknown as HTMLElement;Object.assign(host,{clientWidth:600,clientHeight:300});const chart=createChart(host,{symbol:"X",expectedSession:()=>true});
  chart.setHistory([candle(0),candle(60_000),candle(120_000)]);chart.setRangeSelection({from:0,to:180_000});
  const originalView=chart.getViewport().range;chart.setTechnicalLevels([{name:"S1",price:9}]);expect(chart.getViewport().range).toEqual(originalView);chart.setTechnicalLevels([]);
  expect(chart.getRangeAnalytics(undefined,180_000)?.highestHigh).toBe(11);const ranges:unknown[]=[];const off=chart.onRangeChange(r=>ranges.push(r));
  chart.reconcileHistory([{...candle(60_000),h:15}]);expect(chart.getRangeAnalytics(undefined,180_000)?.highestHigh).toBe(15);expect(chart.getDataHealth().corrections).toBe(1);expect(chart.getDataHealth().events.find(e=>e.kind==="correction")).toMatchObject({source:"history",before:{h:11},after:{h:15}});
  const selection=chart.getRangeSelection()!;selection.from=60_000;expect(chart.getRangeSelection()?.from).toBe(0);
  const snapshot=chart.exportSnapshot({source:"test",simulated:true,nowMs:180_000});expect(snapshot?.highest).toBe(15);expect(snapshot?.schemaVersion).toBe(1);
  chart.clearRangeSelection();expect(ranges).toEqual([null]);off();let notices=0;chart.onIntegrityChange(()=>notices++);chart.recordDuplicate(180_000);expect(notices).toBe(1);chart.destroy();chart.recordDuplicate(181_000);chart.setRangeSelection({from:0,to:60_000});expect(notices).toBe(1);
 });
 it("keeps a UTC range selection across timeframe changes and resize",()=>{
  vi.stubGlobal("requestAnimationFrame",vi.fn(()=>1));vi.stubGlobal("cancelAnimationFrame",vi.fn());vi.stubGlobal("ResizeObserver",undefined);vi.stubGlobal("document",{createElement:(kind:string)=>node(kind)});vi.stubGlobal("window",{devicePixelRatio:1});
  const host=node("section") as unknown as HTMLElement;Object.assign(host,{clientWidth:600,clientHeight:300});const chart=createChart(host,{symbol:"X",expectedSession:()=>true});
  chart.setHistory(Array.from({length:30},(_,i)=>candle(i*60_000)));chart.setRangeSelection({from:300_000,to:900_000});
  const before=chart.getRangeAnalytics(undefined,9_000_000);chart.setTimeframe("5m");chart.resize(400,200,2);chart.zoomIn();
  expect(chart.getRangeSelection()).toEqual({from:300_000,to:900_000});expect(chart.getRangeAnalytics(undefined,9_000_000)).toEqual(before);
  expect(before).toMatchObject({availableCandles:10,expectedCandles:10,timeframe:"1m"});chart.destroy();
 });
 it("refreshes integrity on new buckets and closes but not on open-candle revisions, while analytics still see revisions",()=>{
  vi.stubGlobal("requestAnimationFrame",vi.fn(()=>1));vi.stubGlobal("cancelAnimationFrame",vi.fn());vi.stubGlobal("ResizeObserver",undefined);vi.stubGlobal("document",{createElement:(kind:string)=>node(kind)});vi.stubGlobal("window",{devicePixelRatio:1});
  const host=node("section") as unknown as HTMLElement;Object.assign(host,{clientWidth:600,clientHeight:300});const chart=createChart(host,{symbol:"X",expectedSession:()=>true});
  chart.setHistory([candle(0),candle(60_000),candle(180_000)]);const missing=()=>chart.getDataHealth().gaps.filter(g=>g.state==="missing").length;expect(missing()).toBe(1);
  const open:Candle={t:240_000,o:10,h:11,l:9,c:10,v:1,rev:1,closed:false};chart.pushUpdate(open);
  let notices=0;chart.onIntegrityChange(()=>notices++);chart.setRangeSelection({from:180_000,to:300_000});
  chart.pushUpdate({...open,c:10.5,rev:2});expect(notices).toBe(1);expect(chart.getRangeAnalytics(undefined,1e9)?.provisional).toBe(true);
  chart.pushUpdate({...open,c:10.5,rev:3,closed:true});expect(chart.getRangeAnalytics(undefined,1e9)).toMatchObject({lastPrice:10.5,provisional:false});
  chart.pushUpdate({...candle(420_000),closed:false});expect(missing()).toBe(2);chart.destroy();
 });
});
