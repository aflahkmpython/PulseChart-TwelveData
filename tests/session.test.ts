import { describe, expect, it } from "vitest";
import { FeedSession } from "../src/feed/session";
import type { FeedAdapter } from "../src/feed/types";
import type { Candle, Tick } from "../src/core/types";

describe("FeedSession", () => {
  it("buffers live ticks until history and ignores callbacks after destroy", async () => {
    let resolve!: (candles: readonly Candle[]) => void;
    let emitTick!: (tick: Tick) => void;
    let closed = 0;
    const adapter: FeedAdapter = {
      loadHistory: () => new Promise(r => { resolve = r; }),
      subscribe: (_symbol,onTick) => { emitTick = onTick; return () => { closed++; }; }
    };
    const calls: string[] = [];
    const session = new FeedSession(adapter,"X","1m",h=>calls.push(`history:${h.length}`),t=>calls.push(`tick:${t.t}`),()=>{});
    const start = session.start(0,60_000);
    emitTick({symbol:"X",t:20,price:2}); emitTick({symbol:"X",t:10,price:1});
    resolve([]); await start;
    expect(calls).toEqual(["history:0","tick:10","tick:20"]);
    session.destroy(); session.destroy(); emitTick({symbol:"X",t:30,price:3});
    expect(closed).toBe(1); expect(calls).toHaveLength(3);
  });
});
