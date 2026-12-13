import { afterEach,describe,expect,it,vi } from "vitest";
import { createChart } from "../src/browser/chart";
import { CanvasRenderer,fmtPrice,type RenderModel } from "../src/browser/canvas-renderer";
import { ChartInteractions } from "../src/browser/interactions";
import { chartPlot,volumePanel,candleChange,tooltipBox } from "../src/core/geometry";
import { TimeScale } from "../src/core/scales";
import { aggregateCandles } from "../src/core/timeframe";
import { TickAggregator } from "../src/core/aggregate";
import type { Candle } from "../src/core/types";

const M=60_000;
const candle=(t:number,o=10,c=11,v:number|null=null):Candle=>({t,o,h:Math.max(o,c)+1,l:Math.min(o,c)-1,c,v,rev:1,closed:true});

/** Canvas 2D fake that records draw calls together with the fill style in effect. */
function recordingCanvas(){
  const calls:{name:string;args:unknown[];fill:string;alpha:number}[]=[];const state:Record<string,unknown>={fillStyle:"",globalAlpha:1};
  const names=["clearRect","fillRect","setTransform","beginPath","moveTo","lineTo","stroke","fillText","save","rect","clip","restore","setLineDash"];
  const stack:Record<string,unknown>[]=[];// save()/restore() restore drawing state, as a real 2D context does
  const ctx=new Proxy({},{get:(_t,k)=>{
    if(k==="save")return()=>{stack.push({...state});};
    if(k==="restore")return()=>{Object.assign(state,stack.pop()??{});};
    return typeof k==="string"&&names.includes(k)?(...args:unknown[])=>{calls.push({name:k,args,fill:String(state.fillStyle),alpha:Number(state.globalAlpha)});}:state[k as string];
  },set:(_t,k,v)=>{state[k as string]=v;return true;}}) as unknown as CanvasRenderingContext2D;
  const canvas={width:0,height:0,style:{} as Record<string,string>,setAttribute(){},getContext:()=>ctx};
  return{canvas,calls};
}
function mountChart(){
  const canvases:ReturnType<typeof recordingCanvas>[]=[];let frame:FrameRequestCallback|undefined;
  vi.stubGlobal("requestAnimationFrame",(cb:FrameRequestCallback)=>{frame=cb;return 1;});vi.stubGlobal("cancelAnimationFrame",()=>{frame=undefined;});
  vi.stubGlobal("ResizeObserver",class{observe(){}disconnect(){}});
  vi.stubGlobal("document",{createElement:(kind:string)=>{if(kind==="canvas"){const c=recordingCanvas();canvases.push(c);return c.canvas;}return{style:{},append(){},remove(){},addEventListener(){},setAttribute(){}};}});
  vi.stubGlobal("window",{devicePixelRatio:1});
  const host={clientWidth:800,clientHeight:400,style:{},append(){},addEventListener(){}} as unknown as HTMLElement;
  const chart=createChart(host,{symbol:"BTC/USD",initialVisibleCandles:100});
  const flush=()=>{const cb=frame;frame=undefined;cb?.(0);};
  return{chart,base:canvases[0]!,overlay:canvases[1]!,flush};
}
afterEach(()=>{vi.unstubAllGlobals();});

describe("candle change and tooltip placement (pure)",()=>{
  it("computes change as close minus open and percent relative to open",()=>{
    expect(candleChange(candle(0,100,103))).toEqual({change:3,percent:3});
    expect(candleChange(candle(0,200,190))).toEqual({change:-10,percent:-5});
    expect(candleChange({...candle(0,0,0),o:0}).percent).toBeNull();
    expect([fmtPrice(-26.28),fmtPrice(26.28),fmtPrice(-1234.5),fmtPrice(-0.0123)]).toEqual(["-26.280","26.280","-1234.50","-0.0123"]);
  });
  it("keeps the tooltip inside the plot and flips away from right and bottom edges",()=>{
    const bounds={left:8,top:10,width:500,height:300};
    expect(tooltipBox(100,100,180,120,bounds)).toEqual({x:114,y:114});
    expect(tooltipBox(480,100,180,120,bounds)).toEqual({x:286,y:114});        // flipped left of the pointer
    expect(tooltipBox(100,290,180,120,bounds)).toEqual({x:114,y:156});        // flipped above the pointer
    expect(tooltipBox(20,20,180,400,bounds)).toEqual({x:34,y:10});            // taller than the plot: clamped to the top
    const box=tooltipBox(500,300,180,120,bounds);expect(box.x+180).toBeLessThanOrEqual(508);expect(box.y+120).toBeLessThanOrEqual(310);
  });
  it("gives the price plot the volume panel's height when volume is hidden; panels share the horizontal extent",()=>{
    const withVol=chartPlot(800,400),without=chartPlot(800,400,false),panel=volumePanel(800,400);
    expect(without.height).toBeGreaterThan(withVol.height);expect(panel.left).toBe(withVol.left);expect(panel.width).toBe(withVol.width);
    expect(panel.top).toBeGreaterThan(withVol.top+withVol.height);expect(panel.top+panel.height).toBeLessThanOrEqual(400-26);
  });
});

describe("volume data",()=>{
  it("aggregates volume across timeframes only when every constituent minute has it",()=>{
    const full=aggregateCandles([candle(0,10,11,2),candle(M,11,12,3),candle(2*M,12,13,4),candle(3*M,13,12,5),candle(4*M,12,14,6)],"1m","5m");
    expect(full[0]!.v).toBe(20);
    const partial=aggregateCandles([candle(0,10,11,2),candle(M,11,12,null)],"1m","5m");
    expect(partial[0]!.v).toBeNull();
  });
  it("derives candle volume from cumulative day volume without double counting duplicates",()=>{
    const agg=new TickAggregator("1m");
    agg.push({symbol:"X",t:1_000,price:10,dayVolume:100});
    const dup=agg.push({symbol:"X",t:1_000,price:10,dayVolume:100});expect(dup.duplicate).toBe(true);
    const r=agg.push({symbol:"X",t:30_000,price:11,dayVolume:130});expect(r.candle.v).toBe(30);
    expect(agg.push({symbol:"X",t:30_000,price:11,dayVolume:130}).duplicate).toBe(true);
    expect(agg.get("X")[0]!.v).toBe(30);
  });
  it("keeps volume null when the provider omits it (never zero, never tick counts)",()=>{
    const agg=new TickAggregator("1m");
    agg.push({symbol:"X",t:1_000,price:10});const r=agg.push({symbol:"X",t:2_000,price:11});
    expect(r.candle.v).toBeNull();
  });
});

describe("volume panel rendering",()=>{
  const model=(candles:Candle[],extra:Partial<RenderModel>={}):RenderModel=>({candles,range:{from:0,to:10*M},timeframe:"1m",width:800,height:400,dpr:1,...extra});
  it("draws up/down coloured bars at reduced opacity aligned with the candle bodies",()=>{
    const a=recordingCanvas(),b=recordingCanvas(),r=new CanvasRenderer(a.canvas as unknown as HTMLCanvasElement,b.canvas as unknown as HTMLCanvasElement,{background:"bg",grid:"grid",text:"text",up:"UP",down:"DOWN",volume:"vol",priceLine:"pl",crosshair:"ch",strong:"st"});
    r.resize(800,400,1);
    const panel=volumePanel(800,400);
    const check=(range:{from:number;to:number})=>{
      a.calls.length=0;
      const stats=r.renderBase(model([candle(2*M,10,12,50),candle(3*M,12,11,100)],{range}));expect(stats.unknownVolume).toBe(0);
      const bars=a.calls.filter(c=>c.name==="fillRect"&&Number(c.args[1])>=panel.top&&c.alpha<1);
      expect(bars.map(c=>c.fill)).toEqual(["UP","DOWN"]);
      const bodies=a.calls.filter(c=>c.name==="fillRect"&&c.alpha===1&&(c.fill==="UP"||c.fill==="DOWN"));
      expect(bars.map(c=>c.args[0])).toEqual(bodies.map(c=>c.args[0]));        // same x: shared time scale
      expect(Number(bars[1]!.args[3])).toBeCloseTo(panel.height,5);             // tallest bar fills the panel
    };
    check({from:0,to:10*M});check({from:M,to:6*M});                            // after pan/zoom the bars still align
    expect(a.calls.some(c=>c.name==="fillText"&&c.args[0]==="100")).toBe(true); // readable scale
  });
  it("shows an explicit unavailable state and draws no bars when volume is null",()=>{
    const a=recordingCanvas(),b=recordingCanvas(),r=new CanvasRenderer(a.canvas as unknown as HTMLCanvasElement,b.canvas as unknown as HTMLCanvasElement);r.resize(800,400,1);
    const stats=r.renderBase(model([candle(2*M),candle(3*M)]));
    expect(stats.unknownVolume).toBe(2);
    expect(a.calls.some(c=>c.name==="fillText"&&c.args[0]==="Volume unavailable from data provider")).toBe(true);
    expect(a.calls.filter(c=>c.name==="fillRect"&&c.alpha<1)).toHaveLength(0);
  });
  it("omits the panel entirely when hidden",()=>{
    const a=recordingCanvas(),b=recordingCanvas(),r=new CanvasRenderer(a.canvas as unknown as HTMLCanvasElement,b.canvas as unknown as HTMLCanvasElement);r.resize(800,400,1);
    r.renderBase(model([candle(2*M,10,12,50)],{volume:false}));
    expect(a.calls.some(c=>c.name==="fillText"&&String(c.args[0]).startsWith("Vol"))).toBe(false);
  });
});

describe("crosshair inspection in the chart",()=>{
  const history=(skip:number[]=[])=>Array.from({length:100},(_,i)=>i*M).filter(t=>!skip.includes(t)).map((t,i)=>candle(t,10+i%3,11-i%2,i+1));
  it("reports the bucket under the pointer exactly, and a missing interval as missing (no snapping)",()=>{
    const {chart}=mountChart();chart.setHistory(history([50*M]));chart.setViewport({from:40*M,to:60*M});
    const s=chart.getViewport(),plot=chartPlot(800,400),time=new TimeScale(s.range,plot.left,plot.width);
    const seen:unknown[]=[];chart.on("crosshair",v=>seen.push(v));
    chart.setCrosshair(time.x(45*M+30_000),100);
    expect(seen.at(-1)).toMatchObject({t:45*M,candle:{t:45*M}});
    chart.setCrosshair(time.x(50*M+20_000),100);
    expect(seen.at(-1)).toMatchObject({t:50*M,candle:null});
    chart.setCrosshair(time.x(51*M+1_000),100);expect(seen.at(-1)).toMatchObject({t:51*M,candle:{t:51*M}});
    chart.destroy();
  });
  it("uses the active timeframe's bucket and aggregated candle after switching",()=>{
    const {chart}=mountChart();chart.setHistory(history());chart.setTimeframe("5m");chart.setViewport({from:0,to:100*M});
    const plot=chartPlot(800,400),time=new TimeScale(chart.getViewport().range,plot.left,plot.width);let info:{t:number;candle:Candle|null}|null=null;
    chart.on("crosshair",v=>{info=v;});chart.setCrosshair(time.x(12*M),100);
    expect(info!.t).toBe(10*M);expect(info!.candle?.v).toBe(11+12+13+14+15);
    chart.destroy();
  });
  it("flags candles with a recorded historical correction",()=>{
    const {chart}=mountChart();chart.setHistory(history());chart.setViewport({from:0,to:20*M});
    chart.reconcileHistory([{...candle(5*M,10,15,6),rev:2}]);
    const plot=chartPlot(800,400),time=new TimeScale(chart.getViewport().range,plot.left,plot.width);const seen:{corrected?:boolean}[]=[];
    chart.on("crosshair",v=>{if(v)seen.push(v);});
    chart.setCrosshair(time.x(5*M+M/2),100);chart.setCrosshair(time.x(6*M+M/2),100);
    expect(seen.map(v=>v.corrected)).toEqual([true,false]);
    chart.destroy();
  });
  it("redraws only the overlay while the pointer moves, and both layers for theme or volume changes",()=>{
    const {chart,base,overlay,flush}=mountChart();chart.setHistory(history());flush();
    base.calls.length=0;overlay.calls.length=0;
    chart.setCrosshair(300,120);flush();chart.setCrosshair(320,140);flush();
    expect(base.calls).toHaveLength(0);expect(overlay.calls.some(c=>c.name==="fillText")).toBe(true);
    const view=chart.getViewport();
    chart.setColors({background:"#000001",strong:"#fff"});flush();
    expect(base.calls.some(c=>c.name==="fillRect"&&c.fill==="#000001")).toBe(true);
    expect(chart.getViewport()).toEqual(view);
    base.calls.length=0;chart.setVolumeVisible(false);flush();expect(chart.isVolumeVisible()).toBe(false);
    expect(base.calls.some(c=>c.name==="fillText"&&String(c.args[0]).startsWith("Vol"))).toBe(false);
    chart.destroy();
  });
  it("clears inspection on leave and releases everything on destroy",()=>{
    const {chart,flush}=mountChart();chart.setHistory(history());flush();
    const seen:unknown[]=[];chart.on("crosshair",v=>seen.push(v));
    chart.setCrosshair(300,120);chart.clearCrosshair();expect(seen.at(-1)).toBeNull();
    chart.destroy();const after=seen.length;
    chart.setCrosshair(300,120);chart.setVolumeVisible(false);chart.setColors({up:"x"});
    expect(seen.length).toBe(after);expect(chart.isVolumeVisible()).toBe(true);
  });
});

describe("touch inspection",()=>{
  it("a single touch inspects the candle under the finger; lifting it clears the inspection",()=>{
    const target=Object.assign(new EventTarget(),{style:{touchAction:""},clientHeight:300,getBoundingClientRect:()=>({left:0,top:0}),setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){}});
    const hover=vi.fn(),clearHover=vi.fn(),pan=vi.fn();
    const c=new ChartInteractions(target as unknown as HTMLElement,{pan,zoom:()=>{},hover,clearHover});
    const fire=(type:string,x:number)=>target.dispatchEvent(Object.assign(new Event(type),{pointerId:1,clientX:x,clientY:80,pointerType:"touch",button:0}));
    fire("pointerdown",120);expect(hover).toHaveBeenLastCalledWith(120,80);
    fire("pointermove",140);expect(pan).toHaveBeenCalledWith(20);expect(hover).toHaveBeenLastCalledWith(140,80);
    fire("pointerup",140);expect(clearHover).toHaveBeenCalled();
    c.destroy();
  });
});
