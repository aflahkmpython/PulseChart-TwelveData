import { describe, expect, it } from "vitest";
import { TickAggregator } from "../src/core/aggregate";

describe("TickAggregator", () => {
  it("deduplicates, reorders, and does not sum cumulative day volume", () => {
    const a = new TickAggregator("1m");
    a.push({symbol:"X",t:61_000,price:11,dayVolume:110});
    a.push({symbol:"X",t:60_000,price:10,dayVolume:100});
    expect(a.push({symbol:"X",t:60_000,price:10,dayVolume:100}).duplicate).toBe(true);
    expect(a.get("X")[0]).toMatchObject({t:60_000,o:10,c:11,h:11,l:10,v:10,rev:2});
  });
  it("uses null volume for missing or resetting daily volume", () => {
    const a = new TickAggregator("1m");
    a.push({symbol:"X",t:60_000,price:10,dayVolume:100});
    a.push({symbol:"X",t:61_000,price:11});
    expect(a.get("X")[0]?.v).toBeNull();
    a.push({symbol:"X",t:62_000,price:12,dayVolume:2});
    expect(a.get("X")[0]?.v).toBeNull();
  });
  it("updates a provisional close for distinct prices sharing a provider timestamp", () => {
    const a=new TickAggregator("1m");
    a.reconcile("X",[{t:60_000,o:10,h:11,l:9,c:10,v:null,rev:1,closed:false}]);
    a.push({symbol:"X",t:60_000,price:12});
    expect(a.push({symbol:"X",t:60_000,price:11}).candle).toMatchObject({c:11,h:12,l:9,v:null});
    a.reconcile("X",[{t:60_000,o:10,h:13,l:9,c:12,v:null,rev:1,closed:true}]);
    expect(a.get("X")[0]).toMatchObject({c:12,closed:true});
  });
  it("bounds events and accepts authoritative historical correction", () => {
    const a = new TickAggregator("1m",1,2);
    a.push({symbol:"X",t:60_000,price:10});
    a.push({symbol:"X",t:61_000,price:11});
    expect(() => a.push({symbol:"X",t:62_000,price:12})).toThrow(RangeError);
    a.reconcile("X",[{t:60_000,o:10,h:12,l:9,c:11,v:null,rev:1}]);
    expect(a.get("X")[0]).toMatchObject({h:12,closed:true,rev:3});
    a.push({symbol:"X",t:120_000,price:12});
    expect(a.get("X")).toHaveLength(1);
    expect(a.retainedEvents("X")).toBe(1);
  });
});

describe("aggregation finality and timeframes", () => {
  it.each(["1m","5m","15m","1h"] as const)("buckets %s using UTC starts", timeframe => {
    const a = new TickAggregator(timeframe);
    a.push({symbol:"X",t:3_600_000+1,price:10});
    expect(a.get("X")[0]?.t).toBe(3_600_000);
  });
  it("reconciles late ticks in provisional closed buckets and ignores repeated REST snapshots", () => {
    const a=new TickAggregator("1m");
    a.push({symbol:"X",t:0,price:10});
    a.push({symbol:"X",t:60_000,price:12});
    expect(a.get("X")[0]?.closed).toBe(true);
    a.push({symbol:"X",t:30_000,price:11});
    expect(a.get("X")[0]).toMatchObject({c:11,closed:true});
    const history={t:0,o:10,h:12,l:9,c:11,v:null,rev:1,closed:true};
    a.reconcile("X",[history]);
    const rev=a.get("X")[0]!.rev;
    a.reconcile("X",[history]);
    expect(a.get("X")[0]!.rev).toBe(rev);
    expect(a.push({symbol:"X",t:40_000,price:15}).duplicate).toBe(true);
  });
  it("publishes finalization of the prior bucket at a live boundary",()=>{
    const a=new TickAggregator("1m");a.reconcile("X",[{t:0,o:10,h:11,l:9,c:10,v:null,rev:1,closed:false}]);
    const result=a.push({symbol:"X",t:60_000,price:12});expect(result.finalized).toEqual([{t:0,o:10,h:11,l:9,c:10,v:null,rev:2,closed:true}]);
    expect(a.get("X")[0]?.closed).toBe(true);
  });
});
describe("TickAggregator retention (Phase 6)", () => {
  it("keeps raw events for a bounded window and never rebuilds an evicted bucket from a partial late tick", () => {
    const a = new TickAggregator("1m", 100, 512, 3);
    for (let m = 0; m < 10; m++) for (let s = 0; s < 60; s += 10) a.push({ symbol: "X", t: m * 60_000 + s * 1000, price: 100 + m + s / 100 });
    expect(a.retainedEvents("X")).toBe(18); // 3 buckets x 6 ticks
    const before = a.get("X").find(c => c.t === 0)!;
    const late = a.push({ symbol: "X", t: 30_500, price: 1 });
    expect(late.duplicate).toBe(true);
    expect(a.get("X").find(c => c.t === 0)).toEqual(before);
    const recent = a.push({ symbol: "X", t: 9 * 60_000 + 59_000, price: 500 });
    expect(recent.duplicate).toBe(false); expect(recent.candle.h).toBe(500);
  });
  it("reconciles 50k history candles into a 5k-bucket cap quickly", () => {
    const a = new TickAggregator("1m");
    const history = Array.from({ length: 50_000 }, (_, i) => ({ t: i * 60_000, o: 1, h: 2, l: 0.5, c: 1.5, v: 1, rev: 1, closed: true }));
    const s = performance.now(); a.reconcile("X", history); const ms = performance.now() - s;
    expect(a.get("X")).toHaveLength(5000); expect(a.get("X")[0]!.t).toBe(45_000 * 60_000);
    expect(ms).toBeLessThan(1000);
  });
});
