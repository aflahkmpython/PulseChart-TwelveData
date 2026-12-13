import { describe, expect, it, vi } from "vitest";
import { MockFeed } from "../src/feed/mock";
import { RequestScheduler } from "../src/feed/scheduler";
import { TwelveDataFeed } from "../src/feed/twelve-data";

describe("feed adapters", () => {
  it("replays seeded edge cases and stops callbacks after unsubscribe", () => {
    const feed = new MockFeed(new Map(), 7);
    const events: string[] = [];
    const stop = feed.subscribe("X", tick => events.push(String(tick.t)), status => events.push(status));
    for (const event of feed.chaos("X", 60_000)) feed.emit("X", event);
    expect(events).toEqual(["connected","60000","60000","180000","61000","disconnected","0","connected","180000"]);
    stop(); feed.emit("X", {kind:"disconnect"}); expect(events).toHaveLength(9);
  });
  it("deduplicates concurrent backfill requests and parses UTC history without logging a credential", async () => {
    const calls: string[] = [];
    const fetcher = (async (url: string) => { calls.push(url); return {ok:true,json:async()=>({values:[{datetime:"2026-12-13 00:00:00",open:"10",high:"11",low:"9",close:"10.5"}]})} as Response; }) as typeof fetch;
    const feed = new TwelveDataFeed("private-placeholder", new RequestScheduler(60), fetcher);
    const signal = new AbortController().signal;
    const from = Date.UTC(2026,11,13), to = from+60_000;
    const [a,b] = await Promise.all([feed.loadHistory("X","1m",from,to,signal),feed.loadHistory("X","1m",from,to,signal)]);
    expect(calls).toHaveLength(1); expect(a).toEqual(b); expect(a[0]).toMatchObject({t:from,v:null,closed:true});
    expect(calls[0]).not.toContain("private-placeholder");
    expect(calls[0]).toContain("interval=1min");
  });
  it("observes cancellation before a scheduled request", async () => {
    const scheduler = new RequestScheduler(60);
    const controller = new AbortController(); controller.abort();
    const request = vi.fn();
    await expect(scheduler.run("x",controller.signal,request)).rejects.toBeDefined();
    expect(request).not.toHaveBeenCalled();
  });
});
