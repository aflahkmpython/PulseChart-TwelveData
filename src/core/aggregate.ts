import type { Candle, Tick, Timeframe } from "./types";

const durations: Record<Timeframe, number> = { "1m": 60_000, "5m": 300_000, "15m": 900_000, "1h": 3_600_000 };
export const bucketStart = (time: number, timeframe: Timeframe): number => Math.floor(time / durations[timeframe]) * durations[timeframe];
export type AggregateResult = { candle: Candle; corrected: boolean; duplicate: boolean; finalized:readonly Candle[] };
type StoredTick = Tick & { key: string };

/** Portable, bounded tick reconciliation. No provider timestamp or transport parsing here. */
export class TickAggregator {
  private readonly bySymbol = new Map<string, Map<number, StoredTick[]>>();
  private readonly candles = new Map<string, Map<number, Candle>>();
  private readonly seen = new Map<string, Set<string>>();
  private readonly authoritative = new Map<string, Set<number>>();
  private readonly seeds = new Map<string, Map<number, Candle>>();
  constructor(private readonly timeframe: Timeframe, private readonly maxBuckets = 5000, private readonly maxEventsPerBucket = 512) {
    if (!Number.isInteger(maxBuckets) || maxBuckets < 1 || !Number.isInteger(maxEventsPerBucket) || maxEventsPerBucket < 1) throw new RangeError("invalid retention");
  }
  push(tick: Tick): AggregateResult {
    if (!tick.symbol || !Number.isSafeInteger(tick.t) || tick.t < 0 || !Number.isFinite(tick.price) || tick.price <= 0 || (tick.dayVolume !== undefined && (!Number.isFinite(tick.dayVolume) || tick.dayVolume < 0))) throw new TypeError("invalid tick");
    const bucket = bucketStart(tick.t, this.timeframe);
    const key = `${tick.t}|${tick.price}|${tick.dayVolume ?? "?"}`;
    let eventBuckets = this.bySymbol.get(tick.symbol);
    if (!eventBuckets) { eventBuckets = new Map(); this.bySymbol.set(tick.symbol, eventBuckets); }
    let candleBuckets = this.candles.get(tick.symbol);
    if (!candleBuckets) { candleBuckets = new Map(); this.candles.set(tick.symbol, candleBuckets); }
    const seenKey = `${bucket}|${key}`;
    let seen = this.seen.get(tick.symbol);
    if (!seen) { seen = new Set(); this.seen.set(tick.symbol, seen); }
    const previous = candleBuckets.get(bucket);
    if (this.authoritative.get(tick.symbol)?.has(bucket) && previous) return { candle: previous, corrected: false, duplicate: true, finalized:[] };
    if (seen.has(seenKey) && previous) return { candle: previous, corrected: false, duplicate: true, finalized:[] };
    const events = eventBuckets.get(bucket) ?? [];
    if (events.length >= this.maxEventsPerBucket) throw new RangeError("event cache full; bucket incomplete");
    events.push({ ...tick, key });
    // Equal provider timestamps have no sequence ID. Stable sort preserves arrival
    // order for the provisional close; later authoritative history resolves it.
    events.sort((a, b) => a.t - b.t);
    eventBuckets.set(bucket, events);
    seen.add(seenKey);
    const prices = events.map(e => e.price);
    const withVolume = events.filter(e => e.dayVolume !== undefined);
    let volume: number | null = null;
    if (withVolume.length >= 2 && withVolume.length === events.length) {
      const first = withVolume[0]!.dayVolume!;
      const last = withVolume[withVolume.length - 1]!.dayVolume!;
      const monotone = withVolume.every((e, i) => i === 0 || e.dayVolume! >= withVolume[i - 1]!.dayVolume!);
      if (monotone && last >= first) volume = last - first;
    }
    const finalized:Candle[]=[];for (const [oldBucket, oldCandle] of candleBuckets) if (oldBucket < bucket && !oldCandle.closed){const closed={...oldCandle,closed:true,rev:oldCandle.rev+1};candleBuckets.set(oldBucket,closed);finalized.push({...closed});}
    const seeded=this.seeds.get(tick.symbol)?.get(bucket);
    const candle: Candle = { t: bucket, o: seeded?.o??prices[0]!, h: Math.max(seeded?.h??-Infinity,...prices), l: Math.min(seeded?.l??Infinity,...prices), c: prices[prices.length - 1]!, v: seeded?null:volume, rev: (previous?.rev ?? 0) + 1, closed: previous?.closed ?? false };
    candleBuckets.set(bucket, candle);
    while (eventBuckets.size > this.maxBuckets) {
      const oldest = Math.min(...eventBuckets.keys());
      for (const e of eventBuckets.get(oldest) ?? []) seen.delete(`${oldest}|${e.key}`);
      eventBuckets.delete(oldest); candleBuckets.delete(oldest); this.authoritative.get(tick.symbol)?.delete(oldest); this.seeds.get(tick.symbol)?.delete(oldest);
    }
    while (candleBuckets.size > this.maxBuckets) { const oldest = Math.min(...candleBuckets.keys()); candleBuckets.delete(oldest); this.authoritative.get(tick.symbol)?.delete(oldest); this.seeds.get(tick.symbol)?.delete(oldest); }
    return { candle, corrected: previous !== undefined && tick.t < (events[events.length - 2]?.t ?? tick.t), duplicate: false, finalized };
  }
  reconcile(symbol: string, history: readonly Candle[]): void {
    let candles = this.candles.get(symbol);
    if (!candles) { candles = new Map(); this.candles.set(symbol, candles); }
    let authoritative = this.authoritative.get(symbol);
    if (!authoritative) { authoritative = new Set(); this.authoritative.set(symbol, authoritative); }
    let seeds=this.seeds.get(symbol);if(!seeds){seeds=new Map();this.seeds.set(symbol,seeds);}
    for (const item of history) {
      if (!Number.isSafeInteger(item.t) || item.t < 0 || item.t !== bucketStart(item.t, this.timeframe) || ![item.o,item.h,item.l,item.c].every(Number.isFinite) || item.l > Math.min(item.o,item.c) || item.h < Math.max(item.o,item.c) || item.l > item.h || (item.v !== null && (!Number.isFinite(item.v) || item.v < 0))) throw new TypeError("invalid historical candle");
      const prev = candles.get(item.t);
      const same = prev && prev.o===item.o && prev.h===item.h && prev.l===item.l && prev.c===item.c && prev.v===item.v && prev.closed;
      if (!same) candles.set(item.t, { ...item, rev: (prev?.rev ?? 0) + 1, closed: item.closed ?? true });
      if(item.closed ?? true){authoritative.add(item.t);seeds.delete(item.t);}else{authoritative.delete(item.t);seeds.set(item.t,{...item});}
      const oldEvents = this.bySymbol.get(symbol)?.get(item.t) ?? [];
      for (const event of oldEvents) this.seen.get(symbol)?.delete(`${item.t}|${event.key}`);
      this.bySymbol.get(symbol)?.delete(item.t);
    }
    while (candles.size > this.maxBuckets) { const oldest=Math.min(...candles.keys()); candles.delete(oldest); authoritative.delete(oldest); seeds.delete(oldest); }
  }
  get(symbol: string): readonly Candle[] { return [...(this.candles.get(symbol)?.values() ?? [])].sort((a,b) => a.t - b.t).map(c=>({...c})); }
  retainedEvents(symbol: string): number { return [...(this.bySymbol.get(symbol)?.values() ?? [])].reduce((n, e) => n + e.length, 0); }
}
