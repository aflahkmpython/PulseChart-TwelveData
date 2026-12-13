import {describe,it,expect} from "vitest";
import {calculateTechnicalLevels} from "../demo/technical-levels";
import type {Candle} from "../src/core/types";
const rows=(values:number[]):Candle[]=>values.map((v,i)=>({t:i*60_000,o:v,h:v+1,l:v-1,c:v,v:null,rev:1,closed:true}));
const wave=()=>rows([100,102,106,101,96,92,97,103,108,101,95,90,96,104,110,102,95,88,96,105,112,101,94,86,97,106,114,101]);
describe("confirmed technical levels",()=>{
 it("finds ordered support and resistance from strict pivot wings",()=>{const x=calculateTechnicalLevels(wave(),"1m",100,28,2);expect(x.levels.S1).toBeGreaterThan(x.levels.S2!);expect(x.levels.R1).toBeLessThan(x.levels.R2!);expect(x.levels.S1).toBeLessThan(100);expect(x.levels.R1).toBeGreaterThan(100);});
 it("clusters nearby pivots and avoids duplicate prices",()=>{const x=calculateTechnicalLevels(rows([100,102,110,102,90,101,110.05,102,90.03,101,111,102,89,101,112,100]),"1m",100,16,1);expect(new Set(Object.values(x.levels).filter(v=>v!==null)).size).toBe(Object.values(x.levels).filter(v=>v!==null).length);expect(x.levels.S1).toBeLessThan(100);});
 it("withholds levels for insufficient, flat, provisional or gapped history",()=>{expect(calculateTechnicalLevels(rows([1,2,3]),"1m",2,20,2).levels.S1).toBeNull();expect(calculateTechnicalLevels(rows(Array(10).fill(10)),"1m",10,10,2).levels.R1).toBeNull();const p=wave();p[10]!.closed=false;expect(calculateTechnicalLevels(p,"1m",100,28,2).levels.S1).toBeNull();const g=wave();g.splice(10,1);expect(calculateTechnicalLevels(g,"1m",100,28,2).warnings).toContain("Provisional, invalid or missing intervals in lookback; levels withheld");});
 it("recalculates when an authoritative historical high is corrected",()=>{const x=wave(),before=calculateTechnicalLevels(x,"1m",100,28,2);x[14]!.h=140;const after=calculateTechnicalLevels(x,"1m",100,28,2);expect(after.recentHigh).toBe(140);expect(after.recentHigh).not.toBe(before.recentHigh);});
 it("measures signed distance and changes with timeframe-specific source bars",()=>{const x=calculateTechnicalLevels(wave(),"1m",100,28,2);expect(x.distances.S1).toBeCloseTo(x.levels.S1!-100);expect(calculateTechnicalLevels(rows([1,2,3]),"5m",2,20,2).timeframe).toBe("5m");});
});
