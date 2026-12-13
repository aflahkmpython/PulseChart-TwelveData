import { afterEach,describe,expect,it,vi } from "vitest";
import { SharedTwelveSocket } from "../src/feed/shared-socket";
import { FeedSession } from "../src/feed/session";
import { RequestScheduler } from "../src/feed/scheduler";
import { LiveChartController } from "../src/feed/live-chart";
import { MockFeed } from "../src/feed/mock";
import type { FeedAdapter } from "../src/feed/types";
import type { Candle,Tick } from "../src/core/types";
class FakeSocket {
  readyState=0;onopen:(()=>void)|null=null;onclose:(()=>void)|null=null;onerror:(()=>void)|null=null;onmessage:((e:{data:string})=>void)|null=null;sent:string[]=[];closed=0;
  send(data:string){this.sent.push(data);}open(){this.readyState=1;this.onopen?.();}message(value:unknown){this.onmessage?.({data:JSON.stringify(value)});}close(){this.closed++;this.readyState=3;this.onclose?.();}
}
const candle=(t:number):Candle=>({t,o:10,h:11,l:9,c:10,v:null,rev:1,closed:true});
afterEach(()=>{vi.useRealTimers();});
describe("shared Twelve Data socket",()=>{
 it("multiplexes symbols, reference-counts subscriptions and waits for acknowledgements",()=>{
  const sockets:FakeSocket[]=[];const manager=new SharedTwelveSocket("placeholder",{socketFactory:()=>{const s=new FakeSocket();sockets.push(s);return s as unknown as WebSocket;},maxSymbols:2,random:()=>0});
  const ticks:Tick[]=[],statuses:string[]=[];
  const off1=manager.subscribe("BTC/USD",t=>ticks.push(t),s=>statuses.push(s));const off2=manager.subscribe("BTC/USD",t=>ticks.push(t),s=>statuses.push(s));const off3=manager.subscribe("ETH/USD",()=>{},()=>{});
  expect(sockets).toHaveLength(1);expect(manager.symbols).toBe(2);expect(()=>manager.subscribe("X",()=>{},()=>{})).toThrow(RangeError);
  sockets[0]!.open();expect(sockets[0]!.sent.filter(x=>x.includes('"subscribe"'))).toHaveLength(2);
  sockets[0]!.message({event:"price",symbol:"BTC/USD",timestamp:100,price:10});expect(ticks).toHaveLength(0);
  sockets[0]!.message({event:"subscribe-status",status:"ok",success:[{symbol:"BTC/USD"},{symbol:"ETH/USD"}],fails:[]});
  sockets[0]!.message({event:"price",symbol:"BTC/USD",timestamp:100,price:10});expect(ticks).toHaveLength(2);expect(statuses).toContain("connected");
  off1();expect(manager.symbols).toBe(2);expect(sockets[0]!.sent.filter(x=>x.includes('"unsubscribe"'))).toHaveLength(0);
  off2();expect(manager.symbols).toBe(1);expect(sockets[0]!.sent.filter(x=>x.includes('"unsubscribe"'))).toHaveLength(1);
  off3();expect(sockets[0]!.closed).toBe(1);expect(manager.connectionCount).toBe(0);manager.destroy();manager.destroy();
 });
 it("bounds reconnect attempts and cancels timers on destroy",()=>{
  vi.useFakeTimers();const sockets:FakeSocket[]=[];const statuses:string[]=[];const manager=new SharedTwelveSocket("placeholder",{socketFactory:()=>{const s=new FakeSocket();sockets.push(s);return s as unknown as WebSocket;},maxRetries:1,random:()=>0});
  manager.subscribe("BTC/USD",()=>{},s=>statuses.push(s));sockets[0]!.close();expect(manager.state).toBe("reconnecting");vi.advanceTimersByTime(500);expect(sockets).toHaveLength(2);sockets[1]!.close();expect(manager.state).toBe("degraded");expect(statuses).toContain("degraded");manager.destroy();vi.runOnlyPendingTimers();expect(sockets).toHaveLength(2);
 });
 it("marks a silent socket stale, reconnects once, and releases its timers",()=>{
  vi.useFakeTimers();const sockets:FakeSocket[]=[],states:string[]=[];
  const manager=new SharedTwelveSocket("placeholder",{socketFactory:()=>{const s=new FakeSocket();sockets.push(s);return s as unknown as WebSocket;},heartbeatMs:1000,staleMs:2000,maxRetries:1,random:()=>0});
  const off=manager.subscribe("BTC/USD",()=>{},s=>states.push(s));sockets[0]!.open();
  vi.advanceTimersByTime(3000);expect(states).toContain("stale");expect(sockets[0]!.closed).toBe(1);
  vi.advanceTimersByTime(500);expect(sockets).toHaveLength(2);off();manager.destroy();vi.runOnlyPendingTimers();expect(sockets).toHaveLength(2);
 });
});
describe("session recovery and scheduler",()=>{
 it("buffers the history race and serializes reconnect backfill without old callbacks",async()=>{
  let resolveInitial!:(v:readonly Candle[])=>void;let live!:(t:Tick)=>void;let status!:(s:"connected"|"disconnected")=>void;let calls=0,stops=0;
  const adapter:FeedAdapter={loadHistory:(_s,_t,_f,_to)=>{calls++;return calls===1?new Promise(r=>resolveInitial=r):Promise.resolve([candle(0)]);},subscribe:(_s,t,s)=>{live=t;status=s;return()=>{stops++;};}};
  const events:string[]=[];const session=new FeedSession(adapter,"BTC/USD","1m",(_h,kind)=>events.push(kind),t=>events.push(`tick:${t.t}`),s=>events.push(s),2,()=>120000);
  const started=session.start(0,60000);live({symbol:"BTC/USD",t:500,price:10});status("disconnected");resolveInitial([candle(0)]);await started;
  expect(events).toContain("initial");expect(events).toContain("tick:500");expect(events).toContain("backfill");expect(calls).toBe(2);
  status("connected");await Promise.resolve();expect(calls).toBe(2);session.destroy();live({symbol:"BTC/USD",t:1000,price:11});expect(stops).toBe(1);expect(events).not.toContain("tick:1000");
 });
 it("spaces credit requests, coalesces keys and honors cancellation",async()=>{
  let clock=0;const waits:number[]=[];const scheduler=new RequestScheduler(2,()=>clock,async ms=>{waits.push(ms);clock+=ms;});const signal=new AbortController().signal;let count=0;
  const [a,b]=await Promise.all([scheduler.run("a",signal,async()=>++count),scheduler.run("a",signal,async()=>++count)]);expect([a,b]).toEqual([1,1]);await scheduler.run("b",signal,async()=>++count);expect(waits).toEqual([30000]);expect(()=>new RequestScheduler(611)).toThrow(RangeError);
 });
 it("keeps a failed recovery degraded and bounds the live buffer",async()=>{
  let resolveInitial!:(v:readonly Candle[])=>void;let live!:(t:Tick)=>void;let status!:(s:"connected"|"disconnected")=>void;const states:string[]=[];
  let loads=0;const adapter:FeedAdapter={loadHistory:(_s,_t,_f,_to)=>++loads===1?new Promise(r=>resolveInitial=r):Promise.reject(new Error("backfill down")),subscribe:(_s,t,s)=>{live=t;status=s;return()=>{};}};
  const session=new FeedSession(adapter,"BTC/USD","1m",()=>{},()=>{},s=>states.push(s),1,()=>180000);
  const started=session.start(0,60000);live({symbol:"BTC/USD",t:1,price:10});live({symbol:"BTC/USD",t:2,price:11});expect(states).toContain("degraded");status("disconnected");resolveInitial([candle(0)]);await started;expect(states.at(-1)).toBe("degraded");session.destroy();
 });
 it("connects deterministic mock ticks through the public chart surface and ignores late events",async()=>{
  const symbol="BTC/USD",feed=MockFeed.generated(symbol,0,4,17),calls:string[]=[],health:string[]=[];
  const chart={setHistory:(rows:readonly Candle[])=>calls.push(`initial:${rows.length}`),pushUpdate:(row:Candle)=>calls.push(`tick:${row.t}`),reconcileHistory:(rows:readonly Candle[])=>calls.push(`backfill:${rows.length}`)};
  const controller=new LiveChartController(chart,feed,symbol,h=>health.push(h.status),()=>true,()=>300000);
  await controller.start(0,240000);expect(calls[0]).toBe("initial:3");
  const tick=feed.nextTick(symbol,240001);feed.emit(symbol,{kind:"tick",tick});feed.emit(symbol,{kind:"tick",tick});expect(calls.filter(c=>c==="tick:240000")).toHaveLength(1);
  feed.emit(symbol,{kind:"tick",tick:{symbol:"OTHER",t:240002,price:1}});expect(calls).toHaveLength(2);
  controller.destroy();feed.emit(symbol,{kind:"tick",tick:feed.nextTick(symbol,240003)});expect(calls).toHaveLength(2);expect(health).toContain("connected");
 });
});
