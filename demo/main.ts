import { createChart, type Timeframe } from "../src/index";
import { MockFeed } from "../src/feed/mock";
import { LocalRelayFeed } from "../src/feed/local-relay";
import { LiveChartController,type FeedHealth } from "../src/feed/live-chart";
const container=document.querySelector<HTMLElement>("#chart");if(!container)throw new Error("chart container missing");
const chart=createChart(container,{symbol:"BTC/USD",timeframe:"1m"});
const inspection=document.querySelector<HTMLElement>("#inspection")!,viewport=document.querySelector<HTMLElement>("#viewport")!;
const modeLabel=document.querySelector<HTMLElement>("#mode-label")!,healthLabel=document.querySelector<HTMLElement>("#health")!;
const mockButton=document.querySelector<HTMLButtonElement>("#mode-mock")!,liveButton=document.querySelector<HTMLButtonElement>("#mode-live")!,chaosButton=document.querySelector<HTMLButtonElement>("#chaos")!;
let controller:LiveChartController|undefined,mock:MockFeed|undefined,timer:number|undefined,sequence=0;
let mode:"simulation"|"local-live"="simulation";
const symbol="BTC/USD";
const showViewport=()=>{const state=chart.getViewport();viewport.textContent=`View: ${new Date(state.range.from).toISOString().slice(11,16)}–${new Date(state.range.to).toISOString().slice(11,16)} UTC · ${state.timeframe} · ${state.followLatest?"Live follow":"Historical view"}`;};
chart.on("viewport",showViewport);showViewport();
chart.on("crosshair",info=>{inspection.textContent=!info?"Move over the chart to inspect a candle.":!info.candle?"No candle in this interval.":`${new Date(info.candle.t).toISOString()}  O ${info.candle.o.toFixed(2)}  H ${info.candle.h.toFixed(2)}  L ${info.candle.l.toFixed(2)}  C ${info.candle.c.toFixed(2)}  V ${info.candle.v===null?"unavailable":info.candle.v.toFixed(2)}${info.candle.closed?"":"  provisional"}`;});
for(const button of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))button.addEventListener("click",()=>{const timeframe=button.dataset.timeframe as Timeframe;chart.setTimeframe(timeframe);for(const item of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))item.setAttribute("aria-pressed",String(item===button));});
document.querySelector("#zoom-in")?.addEventListener("click",()=>chart.zoomIn());
document.querySelector("#zoom-out")?.addEventListener("click",()=>chart.zoomOut());
document.querySelector("#reset")?.addEventListener("click",()=>chart.resetViewport());
document.querySelector("#go-live")?.addEventListener("click",()=>chart.scrollToLive());
const showHealth=(health:FeedHealth)=>{healthLabel.textContent=`Connection: ${health.status} · Last event: ${health.lastEventMs===null?"none":new Date(health.lastEventMs).toISOString()} · Missing intervals: ${health.gaps.length}${health.recovered?" · history recovered":""}`;};
const stop=()=>{sequence++;if(timer!==undefined)clearInterval(timer);timer=undefined;controller?.destroy();controller=undefined;mock=undefined;};
async function start(next:"simulation"|"local-live"):Promise<void>{
  stop();const current=sequence;mode=next;chart.setHistory([]);modeLabel.textContent=next==="simulation"?"Simulated BTC/USD feed":"Local live BTC/USD feed";
  mockButton.setAttribute("aria-pressed",String(next==="simulation"));liveButton.setAttribute("aria-pressed",String(next==="local-live"));chaosButton.disabled=next!=="simulation";
  const now=Date.now(),from=Math.floor(now/60_000)*60_000-359*60_000,to=now+60_000;
  mock=next==="simulation"?MockFeed.generated(symbol,from,360,42):undefined;
  const adapter=mock??new LocalRelayFeed();controller=new LiveChartController(chart,adapter,symbol,health=>{if(current===sequence)showHealth(health);});
  try{await controller.start(from,to);}catch{if(current===sequence){healthLabel.textContent="Connection: unavailable · historical data could not load";controller?.destroy();controller=undefined;}return;}
  if(current!==sequence)return;
  if(mock){timer=window.setInterval(()=>{if(!mock)return;mock.emit(symbol,{kind:"tick",tick:mock.nextTick(symbol,Date.now())});},1000);}
}
mockButton.addEventListener("click",()=>void start("simulation"));liveButton.addEventListener("click",()=>void start("local-live"));
chaosButton.addEventListener("click",()=>{if(mode!=="simulation"||!mock)return;const startTime=Math.floor(Date.now()/60_000)*60_000;for(const event of mock.chaos(symbol,startTime))mock.emit(symbol,event);healthLabel.textContent+=" · injected duplicate, late tick and reconnect";});
void fetch("/api/config",{cache:"no-store"}).then(async response=>{if(!response.ok)return;const config:unknown=await response.json();if(config&&typeof config==="object"&&"liveAvailable" in config&&config.liveAvailable===true)liveButton.disabled=false;}).catch(()=>{});
void start("simulation");
window.addEventListener("pagehide",()=>{stop();chart.destroy();},{once:true});
