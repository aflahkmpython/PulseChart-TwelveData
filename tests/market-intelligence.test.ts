import {describe,it,expect} from "vitest";
import {sma,ema,rsiWilder,macd,computeMarketIntelligence} from "../demo/market-intelligence";
import type {Candle} from "../src/core/types";
const rows=(closes:number[]):Candle[]=>closes.map((c,i)=>({t:i*60_000,o:c,h:c+1,l:c-1,c,v:null,rev:1,closed:true}));
describe("application market intelligence",()=>{
 it("seeds SMA and EMA with the first complete period",()=>{expect(sma([1,2,3],3)).toBe(2);expect(ema([1,2,3],3)).toBe(2);expect(ema([1,2,3,4],3)).toBe(3);});
 it("uses Wilder smoothing with honest warm-up",()=>{expect(rsiWilder([1,2,3])).toBeNull();expect(rsiWilder(Array.from({length:15},(_,i)=>i+1))).toBe(100);expect(rsiWilder(Array(15).fill(10))).toBe(50);});
 it("calculates MACD only after 26 plus 9 warm-up closes",()=>{expect(macd(Array(33).fill(10)).line).toBeNull();expect(macd(Array(34).fill(10))).toMatchObject({line:0,signal:0});expect(macd(Array.from({length:40},(_,i)=>i+1)).line).toBeGreaterThan(0);});
 it("uses exact timestamps for positive and negative returns",()=>{const up=computeMarketIntelligence(rows(Array.from({length:61},(_,i)=>10+i)));expect(up.returns["5m"]).toBeCloseTo(70/65-1);expect(up.returns["24h"]).toBeNull();const down=computeMarketIntelligence(rows(Array.from({length:61},(_,i)=>100-i)));expect(down.returns["5m"]).toBeLessThan(0);});
 it("withholds missing history and insufficient indicators",()=>{const x=computeMarketIntelligence(rows([10,11,12]));expect(x.bias).toBe("insufficient data");expect(x.ema50).toBeNull();expect(x.returns["24h"]).toBeNull();});
 it("does not bridge gaps for indicator warm-up",()=>{const x=rows(Array(60).fill(10));x.splice(30,1);const m=computeMarketIntelligence(x);expect(m.ema50).toBeNull();expect(m.bias).toBe("insufficient data");});
 it("excludes provisional closes from indicators and marks current price",()=>{const x=rows(Array(50).fill(10));x[49]!.closed=false;x[49]!.c=12;x[49]!.h=13;const m=computeMarketIntelligence(x);expect(m.provisional).toBe(true);expect(m.latest).toBe(12);expect(m.ema50).toBeNull();});
 it("changes after a historical correction and rejects non-finite values",()=>{const x=rows(Array(60).fill(10));const before=computeMarketIntelligence(x);x[55]!.c=12;x[55]!.h=13;const after=computeMarketIntelligence(x);expect(after.ema20).not.toBe(before.ema20);x[55]!.c=Infinity;expect(()=>computeMarketIntelligence(x)).toThrow(TypeError);});
 it("classifies technical conditions without claiming a forecast",()=>{const up=computeMarketIntelligence(rows(Array.from({length:70},(_,i)=>10+i)));expect(up.bias).toBe("bullish");expect(up.alignment).toBeGreaterThanOrEqual(.75);});
});
