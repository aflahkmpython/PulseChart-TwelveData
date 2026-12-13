import { describe,expect,it } from "vitest";
import { SeriesStore } from "../src/core/series-store";
import { TimeScale,PriceScale } from "../src/core/scales";
import { ChartState } from "../src/core/state";
import { detectGaps,transitionGap } from "../src/core/gaps";
import { aggregateCandles } from "../src/core/timeframe";
import { candleGeometry,crosshair,gapOverlays } from "../src/core/geometry";
import type { Candle } from "../src/core/types";
const candle=(t:number,c=10,rev=1):Candle=>({t,o:c,h:c+1,l:c-1,c,v:2,rev,closed:true});

describe("SeriesStore",()=>{
 it("validates, sorts, queries half-open ranges and protects private objects",()=>{const s=new SeriesStore(3);s.setHistory("X","1m",[candle(120000),candle(0),candle(60000)]);expect(s.all("X","1m").map(c=>c.t)).toEqual([0,60000,120000]);expect(s.visible("X","1m",60000,120000).map(c=>c.t)).toEqual([60000]);const a=s.at("X","1m",0)!;a.o=999;expect(s.at("X","1m",0)?.o).toBe(10);expect(s.all("Y","1m")).toEqual([]);});
 it("rejects invalid OHLCV and stale revisions, applies corrections and retention",()=>{const s=new SeriesStore(2);expect(()=>s.setHistory("X","1m",[{...candle(0),h:5}])).toThrow();expect(()=>s.setHistory("X","1m",[{...candle(0),v:-1}])).toThrow();s.setHistory("X","1m",[candle(0)]);expect(s.upsert("X","1m",candle(0))).toBe("duplicate");expect(s.upsert("X","1m",candle(0,11,0))).toBe("stale");expect(s.upsert("X","1m",candle(0,11,2))).toBe("updated");expect(s.at("X","1m",0)).toMatchObject({c:11,rev:2});s.upsert("X","1m",candle(120000));s.upsert("X","1m",candle(60000));expect(s.all("X","1m").map(c=>c.t)).toEqual([60000,120000]);s.clear("X","1m");expect(s.all("X","1m")).toEqual([]);s.reset();});
});
describe("scales and state",()=>{
 it("round trips UTC time and price, keeps missing-time spacing",()=>{const t=new TimeScale({from:0,to:180000},10,900),p=new PriceScale({min:5,max:15},20,500);expect(t.time(t.x(75000))).toBeCloseTo(75000,8);expect(p.price(p.y(8))).toBeCloseTo(8,8);expect(t.spacing("1m")).toBe(300);expect(new TimeScale({from:0,to:1},0,0).time(12)).toBe(0);expect(t.ticks().every(v=>v>=0&&v<180000)).toBe(true);});
 it("handles empty and flat prices with readable ticks",()=>{expect(PriceScale.auto([])).toEqual({min:0,max:1});const range=PriceScale.auto([candle(0,10)]);expect(range.min).toBeLessThan(9);expect(range.max).toBeGreaterThan(11);const flat=PriceScale.auto([{...candle(0),h:10,l:10}]);expect(flat.max).toBeGreaterThan(flat.min);expect(new PriceScale(flat,0,100).ticks().length).toBeGreaterThan(0);});
 it("zooms at cursor, pans, preserves range on resize and historic inspection",()=>{const s=new ChartState("X","1m",{from:0,to:600000},1000);s.zoom(2,250);expect(s.snapshot.range).toEqual({from:75000,to:375000});expect(s.snapshot.followLatest).toBe(false);s.pan(100);expect(s.snapshot.range).toEqual({from:45000,to:345000});s.resize(500);s.switchTimeframe("5m");expect(s.snapshot.range).toEqual({from:45000,to:345000});s.onLive(900000);expect(s.snapshot.range.to).toBe(345000);s.scrollToLive(900000);expect(s.snapshot.followLatest).toBe(true);expect(s.snapshot.range.to).toBe(1200000);});
});
describe("aggregation, gaps and geometry",()=>{
 it("aggregates complete and partial timeframes without invented volume",()=>{const source=[candle(0),candle(60000,12),{...candle(120000,11),v:null},candle(180000,13),candle(240000,14)];const a=aggregateCandles(source,"1m","5m");expect(a[0]).toMatchObject({t:0,o:10,h:15,l:9,c:14,v:null,closed:true});expect(aggregateCandles(source.slice(0,2),"1m","5m")[0]?.closed).toBe(false);});
 it("classifies known gaps, skips closures and marks unknown sessions unavailable",()=>{const gaps=detectGaps([candle(0),candle(180000)],0,240000,"1m",t=>t===60000?true:t===120000?false:null);expect(gaps).toEqual([{from:60000,to:120000,state:"missing"}]);const unknown=detectGaps([],0,60000,"1m",()=>null);expect(unknown[0]?.state).toBe("unavailable");expect(transitionGap(transitionGap(gaps[0]!,"backfilling"),"filled").state).toBe("filled");});
 it("produces platform-neutral visible geometry",()=>{const t=new TimeScale({from:0,to:120000},0,600),p=new PriceScale({min:0,max:20},0,200);expect(candleGeometry([candle(0),candle(120000)],t,p)).toHaveLength(1);expect(crosshair(300,100,t,p)).toMatchObject({t:60000,price:10});expect(gapOverlays([{from:60000,to:120000,state:"missing"}],t)[0]).toMatchObject({x0:300,x1:600});});
});

describe("viewport bounds",()=>{
 it("clamps pan to available history and zoom to configured candle spans",()=>{const s=new ChartState("X","1m",{from:0,to:600000},1000,2,20);s.setBounds({from:0,to:1200000});s.pan(10000);expect(s.snapshot.range.from).toBe(0);s.pan(-10000);expect(s.snapshot.range.to).toBe(1200000);s.zoom(10000,500);expect(s.snapshot.range.to-s.snapshot.range.from).toBe(120000);s.zoom(.00001,500);expect(s.snapshot.range.to-s.snapshot.range.from).toBe(1200000);});
});
