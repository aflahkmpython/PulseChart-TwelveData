import { describe, it, expect, vi } from "vitest";
import { resolveConfig,parseDotenv,clientIp,normalizeWindow,ClientLimiter,RateLimiter,HistoryCache } from "../server/config";
import { LocalRelayFeed } from "../src/feed/local-relay";

const live={PULSECHART_LIVE_ENABLED:"1",TWELVE_DATA_API_KEY:"k".repeat(32),TWELVE_DATA_ALLOWED_SYMBOL:"BTC/USD"};

describe("relay configuration", () => {
  it("binds loopback locally and 0.0.0.0 on a hosting platform's PORT", () => {
    expect(resolveConfig({},{})).toMatchObject({host:"127.0.0.1",port:4174,publicHost:false,live:"disabled"});
    expect(resolveConfig({PORT:"10000"})).toMatchObject({host:"0.0.0.0",port:10000,publicHost:true});
    expect(resolveConfig({NODE_ENV:"production"}).host).toBe("0.0.0.0");
  });
  it("enables live data locally but requires explicit public-display authorization on a public host", () => {
    expect(resolveConfig({},live).live).toBe("enabled");
    const hosted=resolveConfig({...live,PORT:"10000"});
    expect(hosted.live).toBe("not-authorized");expect(hosted.key).toBeUndefined();expect(hosted.symbols).toEqual([]);
    expect(resolveConfig({...live,PORT:"10000",PULSECHART_PUBLIC_LIVE_AUTHORIZED:"1"}).live).toBe("enabled");
  });
  it("treats placeholders and missing values as missing credentials, and process env overrides the file", () => {
    expect(resolveConfig({},{...live,TWELVE_DATA_API_KEY:"replace_with_hackathon_key"}).live).toBe("missing-credentials");
    expect(resolveConfig({},{...live,TWELVE_DATA_ALLOWED_SYMBOL:""}).live).toBe("missing-credentials");
    expect(resolveConfig({PULSECHART_LIVE_ENABLED:"0"},live).live).toBe("disabled");
  });
  it("restricts symbols to a small validated allow-list and caps REST credits", () => {
    const c=resolveConfig({},{...live,TWELVE_DATA_ALLOWED_SYMBOL:"btc/usd, ETH/USD,bad symbol!,A,B,C,D",TWELVE_DATA_REST_CREDITS_PER_MINUTE:"610"});
    expect(c.symbols).toEqual(["BTC/USD","ETH/USD","A","B","C"]);expect(c.creditsPerMinute).toBe(480);
    expect(resolveConfig({},{...live,TWELVE_DATA_REST_CREDITS_PER_MINUTE:"60"}).creditsPerMinute).toBe(60);
  });
  it("parses dotenv text and honours X-Forwarded-For only behind a trusted proxy", () => {
    expect(parseDotenv("# c\nA=1\nB = \"two\"\nbad line")).toEqual({A:"1",B:"two"});
    expect(clientIp("1.1.1.1, 10.0.0.1","10.0.0.2",true)).toBe("1.1.1.1");
    expect(clientIp("1.1.1.1","10.0.0.2",false)).toBe("10.0.0.2");
  });
});

describe("relay limits and cache", () => {
  const now=Date.UTC(2026,11,13,12,30,25);
  it("snaps history windows to minutes, clamps future ends and rejects invalid ranges", () => {
    expect(normalizeWindow(now-3_600_000,now,now)).toEqual({from:Date.UTC(2026,11,13,11,30),to:Date.UTC(2026,11,13,12,31)});
    expect(normalizeWindow(now-60_000,now+600_000,now)?.to).toBe(Date.UTC(2026,11,13,12,31));
    expect(normalizeWindow(now,now-1,now)).toBeNull();
    expect(normalizeWindow(now-1500*60_000,now,now)).not.toBeNull();
    expect(normalizeWindow(now-5001*60_000,now,now)).toBeNull();
    expect(normalizeWindow(Number.NaN,now,now)).toBeNull();
  });
  it("bounds concurrent streams globally and per address, and release is idempotent", () => {
    const limit=new ClientLimiter(3,2);
    const a=limit.acquire("a"),b=limit.acquire("a");
    expect(limit.acquire("a")).toBeNull();
    const c=limit.acquire("b");expect(limit.acquire("c")).toBeNull();
    a!();a!();expect(limit.size).toBe(2);expect(limit.acquire("c")).not.toBeNull();
    b!();c!();
  });
  it("limits history requests per address per minute with a bounded table", () => {
    const rate=new RateLimiter(2,2);
    expect([rate.allow("a",0),rate.allow("a",1),rate.allow("a",2)]).toEqual([true,true,false]);
    expect(rate.allow("b",3)).toBe(true);expect(rate.allow("c",4)).toBe(false);
    expect(rate.allow("c",60_001)).toBe(true);expect(rate.allow("a",60_002)).toBe(false);expect(rate.allow("a",60_003)).toBe(true);
  });
  it("coalesces identical history loads, expires them, evicts the oldest and never caches failures", async () => {
    const cache=new HistoryCache(1000,2);let loads=0;const load=()=>{loads++;return Promise.resolve("[]");};
    await Promise.all([cache.get("k",0,load),cache.get("k",10,load)]);expect(loads).toBe(1);
    await cache.get("k",1000,load);expect(loads).toBe(2);
    await cache.get("x",1001,load);await cache.get("y",1002,load);expect(cache.size).toBe(2);expect(cache.has("k",1003)).toBe(false);
    await expect(cache.get("f",0,()=>Promise.reject(new Error("upstream")))).rejects.toThrow();
    expect(cache.has("f",1)).toBe(false);
  });
});

describe("LocalRelayFeed reconnection", () => {
  type Fake={url:string;readyState:number;closed:boolean;onopen:(()=>void)|null;onerror:(()=>void)|null;listeners:Map<string,(e:{data:string})=>void>;addEventListener(type:string,fn:(e:{data:string})=>void):void;close():void};
  const make=(sources:Fake[])=>(url:string)=>{const s:Fake={url,readyState:0,closed:false,onopen:null,onerror:null,listeners:new Map(),addEventListener(type,fn){this.listeners.set(type,fn);},close(){this.closed=true;this.readyState=2;}};sources.push(s);return s as unknown as EventSource;};
  it("reopens with bounded backoff after the relay refuses the stream, and stops on unsubscribe", () => {
    vi.useFakeTimers();
    const sources:Fake[]=[],statuses:string[]=[],ticks:number[]=[];
    const feed=new LocalRelayFeed({eventSource:make(sources),random:()=>0,maxDelayMs:4000});
    const stop=feed.subscribe("BTC/USD",t=>ticks.push(t.price),s=>statuses.push(s));
    expect(sources[0]!.url).toBe("/api/events?symbol=BTC%2FUSD");
    sources[0]!.listeners.get("tick")!({data:JSON.stringify({symbol:"BTC/USD",t:1,price:5})});expect(ticks).toEqual([5]);
    // Network drop: the browser retries by itself (readyState stays CONNECTING), so no extra source is opened.
    sources[0]!.onerror!();vi.advanceTimersByTime(10_000);expect(sources).toHaveLength(1);
    // HTTP error such as 503: the browser closes the source; the adapter reopens after 1 s, then 2 s.
    sources[0]!.readyState=2;sources[0]!.onerror!();expect(statuses.slice(-2)).toEqual(["disconnected","reconnecting"]);
    vi.advanceTimersByTime(999);expect(sources).toHaveLength(1);vi.advanceTimersByTime(1);expect(sources).toHaveLength(2);
    sources[1]!.readyState=2;sources[1]!.onerror!();vi.advanceTimersByTime(2000);expect(sources).toHaveLength(3);
    // A late error from a superseded source is ignored; unsubscribe cancels any pending reopen.
    sources[0]!.onerror!();sources[2]!.readyState=2;sources[2]!.onerror!();stop();stop();
    vi.advanceTimersByTime(60_000);expect(sources).toHaveLength(3);expect(sources[2]!.closed).toBe(true);
    vi.useRealTimers();
  });
});
