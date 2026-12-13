import {describe,expect,it} from "vitest";
import {analyzeRange,exportAnalytics} from "../src/core/analytics";
import {DataIntegrity} from "../src/core/integrity";
import type {Candle} from "../src/core/types";
const c=(t:number,o:number,close:number,v:number|null=1,closed=true):Candle=>({t,o,h:Math.max(o,close)+1,l:Math.min(o,close)-1,c:close,v,rev:1,closed});
const always=()=>true;
describe("coverage-aware range analytics",()=>{
 it("calculates complete return, high/low, drawdown, sample volatility and volume",()=>{
  const rows=[c(0,10,10,2),c(60_000,10,12,3),c(120_000,12,9,4)];const a=analyzeRange(rows,{from:0,to:180_000},"1m",always,180_000);
  expect(a).toMatchObject({availableCandles:3,expectedCandles:3,coveragePercent:100,firstPrice:10,lastPrice:9,absoluteChange:-1,highestHigh:13,lowestLow:8,totalVolume:9,complete:true,provisional:false});
  expect(a.percentageReturn).toBeCloseTo(-.1);expect(a.maximumDrawdown).toBeCloseTo(-.25);const logs=[Math.log(12/10),Math.log(9/12)],mean=(logs[0]!+logs[1]!)/2;
  expect(a.realizedVolatility).toBeCloseTo(Math.sqrt(((logs[0]!-mean)**2+(logs[1]!-mean)**2)));
 });
 it("withholds volume and gap-crossing returns from volatility but reports coverage",()=>{
  const a=analyzeRange([c(0,10,11,null),c(120_000,12,10,3)],{from:0,to:180_000},"1m",always,180_000);
  expect(a).toMatchObject({availableCandles:2,expectedCandles:3,totalVolume:null,realizedVolatility:null,complete:false});
  expect(a.coveragePercent).toBeCloseTo(200/3);expect(a.missingIntervals).toEqual([{from:60_000,to:120_000,state:"missing"}]);expect(a.warnings.length).toBeGreaterThan(1);
 });
 it("excludes active and provisional candles from finalized metrics",()=>{
  const a=analyzeRange([c(0,10,11),c(60_000,11,12,2,false)],{from:0,to:120_000},"1m",always,90_000);
  expect(a).toMatchObject({availableCandles:1,expectedCandles:1,coveragePercent:100,firstPrice:10,lastPrice:11,totalVolume:null,provisional:true,complete:false});
 });
 it("handles empty and single-candle ranges and unknown market schedules",()=>{
  const empty=analyzeRange([],{from:0,to:60_000},"1m",always,60_000);expect(empty).toMatchObject({availableCandles:0,coveragePercent:0,firstPrice:null,realizedVolatility:null});
  const single=analyzeRange([c(0,10,10)],{from:0,to:60_000},"1m",always,60_000);expect(single.realizedVolatility).toBeNull();expect(single.maximumDrawdown).toBe(0);
  const unknown=analyzeRange([],{from:0,to:60_000},"1m",()=>null,60_000);expect(unknown).toMatchObject({expectedCandles:null,coveragePercent:null});expect(unknown.missingIntervals[0]?.state).toBe("unavailable");
 });
 it("rejects invalid boundaries and exports JSON-safe versioned output",()=>{
  expect(()=>analyzeRange([],{from:10,to:10},"1m",always,60_000)).toThrow(RangeError);
  const a=analyzeRange([c(0,10,12,null)],{from:0,to:60_000},"1m",always,60_000);
  const x=exportAnalytics("BTC/USD","MockFeed",true,a,60_000);expect(x).toMatchObject({schemaVersion:1,simulated:true,volume:null,complete:true});expect(x.return).toBeCloseTo(.2);expect(JSON.stringify(x)).not.toMatch(/NaN|Infinity|apikey/);
 });
 it("keeps canonical 1m results independent of the displayed timeframe",()=>{
  const rows=[c(0,10,11),c(60_000,11,12),c(120_000,12,13)];const range={from:0,to:180_000};
  const one=analyzeRange(rows,range,"1m",always,180_000);const again=analyzeRange(rows,range,"1m",always,180_000);
  expect(again).toEqual(one);expect(one.percentageReturn).toBeCloseTo(.3);
 });
 it("does not count a scheduled closure as a missing candle",()=>{
  const session=(t:number)=>t===60_000?false:true;const a=analyzeRange([c(0,10,10),c(120_000,10,10)],{from:0,to:180_000},"1m",session,180_000);
  expect(a).toMatchObject({expectedCandles:2,availableCandles:2,coveragePercent:100,complete:true,maximumDrawdown:0});expect(a.missingIntervals).toEqual([]);
 });
 it("withholds volume for a partially available series and excludes incomplete boundary buckets",()=>{
  const a=analyzeRange([c(0,10,10,5),c(60_000,10,10,null),c(120_000,10,10,7)],{from:30_000,to:180_000},"1m",always,180_000);
  expect(a).toMatchObject({availableCandles:2,expectedCandles:2,totalVolume:null,firstPrice:10});expect(a.warnings).toContain("Partial boundary intervals excluded from finalized statistics");
 });
});
describe("Data Integrity Lens",()=>{
 it("tracks missing, backfilling and filled intervals without treating disconnect as a gap",()=>{
  const lens=new DataIntegrity(always,4);lens.updateCandles([c(0,10,11),c(120_000,11,12)],{from:0,to:180_000},180_000);
  expect(lens.get().gaps).toEqual([{from:60_000,to:120_000,state:"missing"}]);lens.setConnection("disconnected",180_000);expect(lens.get().gaps[0]?.state).toBe("missing");
  lens.beginBackfill();expect(lens.get().gaps[0]?.state).toBe("backfilling");lens.updateCandles([c(0,10,11),c(60_000,11,11),c(120_000,11,12)],{from:0,to:180_000},180_000);lens.finishBackfill(true);
  expect(lens.get()).toMatchObject({coveragePercent:100,availableCandles:3});expect(lens.get().gaps.some(g=>g.state==="filled")).toBe(true);
 });
 it("bounds events and counts corrections, duplicates, reconnects and last event",()=>{
  const lens=new DataIntegrity(always,3);lens.updateCandles([c(0,10,10)],{from:0,to:60_000},60_000);
  lens.setConnection("connected",60_000);lens.setConnection("disconnected",61_000);lens.setConnection("connected",62_000);lens.recordDuplicate(63_000);lens.recordCorrection(0,64_000);lens.recordTick(65_000);lens.recordTick(64_000);
  expect(lens.get()).toMatchObject({duplicateEvents:1,reconnects:1,corrections:1,lastEventMs:65_000});expect(lens.get().events).toHaveLength(3);
 });
 it("returns an unsuccessful backfill marker to missing without inventing coverage",()=>{
  const lens=new DataIntegrity(always);lens.updateCandles([c(0,10,10),c(120_000,10,10)],{from:0,to:180_000},180_000);
  lens.beginBackfill();expect(lens.get().gaps[0]?.state).toBe("backfilling");lens.finishBackfill(false);
  expect(lens.get().coveragePercent).toBeCloseTo(200/3);expect(lens.get().gaps[0]?.state).toBe("missing");
 });
});
describe("range analytics formulas (Phase 5 additions)",()=>{
 const r={from:0,to:240_000};
 it("reports positive, negative and flat returns from first open to last close",()=>{
  expect(analyzeRange([c(0,100,105),c(60_000,105,110)],{from:0,to:120_000},"1m",always,999_000).percentageReturn).toBeCloseTo(.1);
  expect(analyzeRange([c(0,100,95),c(60_000,95,90)],{from:0,to:120_000},"1m",always,999_000).percentageReturn).toBeCloseTo(-.1);
  const flat=analyzeRange([c(0,50,50),c(60_000,50,50),c(120_000,50,50)],{from:0,to:180_000},"1m",always,999_000);
  expect(flat).toMatchObject({percentageReturn:0,absoluteChange:0,maximumDrawdown:0,realizedVolatility:0});
 });
 it("computes a known maximum drawdown on ordered closes and keeps the peak across a gap",()=>{
  expect(analyzeRange([c(0,100,100),c(60_000,100,120),c(120_000,120,90),c(180_000,90,110)],r,"1m",always,999_000).maximumDrawdown).toBeCloseTo(-.25);
  const gapped=analyzeRange([c(0,100,120),c(120_000,120,90)],{from:0,to:180_000},"1m",always,999_000);
  expect(gapped.maximumDrawdown).toBeCloseTo(-.25);expect(gapped.realizedVolatility).toBeNull();
 });
 it("treats a provisional candle inside a closed interval as present-but-provisional, not missing",()=>{
  const a=analyzeRange([c(0,10,11),c(60_000,11,12,1,false),c(120_000,12,13)],{from:0,to:180_000},"1m",always,999_000);
  expect(a.missingIntervals).toEqual([]);expect(a).toMatchObject({availableCandles:2,expectedCandles:3,provisional:true,complete:false,totalVolume:null});
 });
 it("serializes to JSON without loss and never emits NaN or Infinity",()=>{
  const a=analyzeRange([],{from:0,to:120_000},"1m",always,999_000);const snap=exportAnalytics("BTC/USD","MockFeed",true,{...a,percentageReturn:Number.NaN,realizedVolatility:Infinity},999_000);
  const text=JSON.stringify(snap);expect(text).not.toMatch(/NaN|Infinity/);expect(JSON.parse(text)).toEqual(snap);expect(snap).toMatchObject({return:null,volatility:null,coveragePercent:0,simulated:true,range:{startUtc:"1970-01-01T00:00:00.000Z"}});
  expect(text).not.toMatch(/"o"|"rev"/);
 });
 it("reflects late reconciliation when the source candle is replaced",()=>{
  const before=analyzeRange([c(0,100,100),c(60_000,100,110)],{from:0,to:120_000},"1m",always,999_000);
  const after=analyzeRange([c(0,100,100),{...c(60_000,100,120),rev:2}],{from:0,to:120_000},"1m",always,999_000);
  expect(before.percentageReturn).toBeCloseTo(.1);expect(after.percentageReturn).toBeCloseTo(.2);
 });
 it("counts filled intervals as covered after gap recovery",()=>{
  const d=new DataIntegrity(always,8);d.updateCandles([c(0,10,10),c(120_000,10,10)],{from:0,to:180_000},999_000);expect(d.get().coveragePercent).toBeCloseTo(200/3);
  d.beginBackfill();expect(d.get().gaps[0]?.state).toBe("backfilling");
  d.updateCandles([c(0,10,10),c(60_000,10,10),c(120_000,10,10)],{from:0,to:180_000},999_000);d.finishBackfill(true);
  expect(d.get()).toMatchObject({coveragePercent:100});expect(d.get().gaps).toEqual([{from:60_000,to:120_000,state:"filled"}]);
 });
 it("returns an unsupplied interval to missing when a successful backfill does not cover it",()=>{
  const d=new DataIntegrity(always,8);d.updateCandles([c(0,10,10),c(120_000,10,10)],{from:0,to:180_000},999_000);d.beginBackfill();d.finishBackfill(true);
  expect(d.get().gaps).toEqual([{from:60_000,to:120_000,state:"missing"}]);
 });
 it("marks only gaps inside the requested backfill window as backfilling",()=>{
  const d=new DataIntegrity(always,8);d.updateCandles([c(0,10,10),c(120_000,10,10),c(180_000,10,10),c(300_000,10,10)],{from:0,to:360_000},999_000);
  d.beginBackfill(180_000);expect(d.get().gaps.map(g=>g.state)).toEqual(["missing","backfilling"]);
  d.finishBackfill(true);d.beginBackfill(0,120_000);expect(d.get().gaps.map(g=>g.state)).toEqual(["backfilling","missing"]);
 });
 it("counts a reconnect when connected follows an outage through intermediate connecting states",()=>{
  const d=new DataIntegrity(always,8);expect(d.setConnection("connected",1)).toBe(false);d.setConnection("disconnected",2);d.setConnection("connecting",3);
  expect(d.setConnection("connected",4)).toBe(true);expect(d.setConnection("connected",5)).toBe(false);expect(d.get().reconnects).toBe(1);
 });
 it("shows an outage window after the last candle as backfilling, then filled when supplied or dropped (unknown) when not",()=>{
  const d=new DataIntegrity(always,16);d.updateCandles([c(0,10,10),c(60_000,10,10)],{from:0,to:120_000},999_000);
  d.beginBackfill(60_000,300_000);expect(d.get().gaps).toEqual([{from:120_000,to:300_000,state:"backfilling"}]);
  d.updateCandles([c(0,10,10),c(60_000,10,10),c(120_000,10,10),c(180_000,10,10),c(240_000,10,10)],{from:0,to:300_000},999_000);d.finishBackfill(true);
  expect(d.get().gaps.map(g=>g.state)).toEqual(["filled","filled","filled"]);
  const e=new DataIntegrity(always,16);e.updateCandles([c(0,10,10)],{from:0,to:60_000},999_000);e.beginBackfill(0,240_000);e.finishBackfill(true);
  expect(e.get().gaps).toEqual([]);
 });
});
