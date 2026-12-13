import { createChart, type Timeframe } from "../src/index";
import { MockFeed } from "../src/feed/mock";
import { LocalRelayFeed } from "../src/feed/local-relay";
import { LiveChartController,type FeedHealth } from "../src/feed/live-chart";
const container=document.querySelector<HTMLElement>("#chart");if(!container)throw new Error("chart container missing");
const chart=createChart(container,{symbol:"BTC/USD",timeframe:"1m"});
const inspection=document.querySelector<HTMLElement>("#inspection")!,viewport=document.querySelector<HTMLElement>("#viewport")!;
const modeLabel=document.querySelector<HTMLElement>("#mode-label")!,healthLabel=document.querySelector<HTMLElement>("#health")!;
const mockButton=document.querySelector<HTMLButtonElement>("#mode-mock")!,liveButton=document.querySelector<HTMLButtonElement>("#mode-live")!,chaosButton=document.querySelector<HTMLButtonElement>("#chaos")!;
let controller:LiveChartController|undefined,mock:MockFeed|undefined,timer:number|undefined,sequence=0,mockGapTime=0;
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
const showHealth=(health:FeedHealth)=>{healthLabel.textContent=`Connection: ${health.status} · Last event: ${health.lastEventMs===null?"none":new Date(health.lastEventMs).toISOString()}${health.recovered?" · history recovered":""}`;};
const stop=()=>{sequence++;if(timer!==undefined)clearInterval(timer);timer=undefined;controller?.destroy();controller=undefined;mock=undefined;};
async function start(next:"simulation"|"local-live"):Promise<void>{
  stop();const current=sequence;mode=next;chart.setHistory([]);modeLabel.textContent=next==="simulation"?"Simulated BTC/USD feed":"Local live BTC/USD feed";
  mockButton.setAttribute("aria-pressed",String(next==="simulation"));liveButton.setAttribute("aria-pressed",String(next==="local-live"));chaosButton.disabled=next!=="simulation";document.querySelector<HTMLButtonElement>("#recover-mock")!.disabled=next!=="simulation";document.querySelector<HTMLButtonElement>("#correct-mock")!.disabled=next!=="simulation";
  const now=Date.now(),from=Math.floor(now/60_000)*60_000-359*60_000,to=now+60_000;
  mockGapTime=from+Math.floor(360*.7)*60_000;mock=next==="simulation"?MockFeed.generated(symbol,from,360,42):undefined;
  const adapter=mock??new LocalRelayFeed();controller=new LiveChartController(chart,adapter,symbol,health=>{if(current===sequence)showHealth(health);},()=>true);
  try{await controller.start(from,to);}catch{if(current===sequence){healthLabel.textContent="Connection: unavailable · historical data could not load";controller?.destroy();controller=undefined;}return;}
  if(current!==sequence)return;
  if(mock){timer=window.setInterval(()=>{if(!mock)return;mock.emit(symbol,{kind:"tick",tick:mock.nextTick(symbol,Date.now())});},1000);}
}
mockButton.addEventListener("click",()=>void start("simulation"));liveButton.addEventListener("click",()=>void start("local-live"));
chaosButton.addEventListener("click",()=>{if(mode!=="simulation"||!mock)return;const startTime=Math.floor(Date.now()/60_000)*60_000;for(const event of mock.chaos(symbol,startTime))mock.emit(symbol,event);healthLabel.textContent+=" · injected duplicate, late tick and reconnect";});
void fetch("/api/config",{cache:"no-store"}).then(async response=>{if(!response.ok)return;const config:unknown=await response.json();if(config&&typeof config==="object"&&"liveAvailable" in config&&config.liveAvailable===true)liveButton.disabled=false;}).catch(()=>{});
void start("simulation");
window.addEventListener("pagehide",()=>{stop();chart.destroy();},{once:true});
const integrityToggle=document.querySelector<HTMLButtonElement>("#integrity-toggle")!,rangeTool=document.querySelector<HTMLButtonElement>("#range-tool")!;
const rangeSummary=document.querySelector<HTMLElement>("#range-summary")!,integritySummary=document.querySelector<HTMLElement>("#integrity-summary")!,exportStatus=document.querySelector<HTMLElement>("#export-status")!;
// Display rounding only; library values stay unrounded. Prices: 2 dp; percentages: 2 dp; volatility: 4 significant figures.
const fmt=(n:number|null,suffix="",digits=2)=>n===null?"unavailable":`${n.toFixed(digits)}${suffix}`;
const sig=(n:number|null)=>n===null?"unavailable":`${Number(n.toPrecision(4))}`;
const updateAnalysis=()=>{const h=chart.getDataHealth();integritySummary.textContent=`Data health: ${h.connection} · Coverage ${fmt(h.coveragePercent,"%")} · ${h.availableCandles}/${h.expectedCandles??"?"} finalized intervals · Missing ${h.gaps.filter(g=>g.state==="missing").length} · Backfilling ${h.gaps.filter(g=>g.state==="backfilling").length} · Filled ${h.gaps.filter(g=>g.state==="filled").length} · Corrections ${h.corrections} · Duplicate or history-superseded ticks ${h.duplicateEvents} · Reconnects ${h.reconnects}`;
  const a=chart.getRangeAnalytics();if(!a){rangeSummary.textContent="Select a range on the chart to see coverage-aware statistics.";return;}
  rangeSummary.textContent=`UTC ${new Date(a.range.from).toISOString()} to ${new Date(a.range.to).toISOString()} · ${a.availableCandles}/${a.expectedCandles??"?"} finalized candles · Coverage ${fmt(a.coveragePercent,"%")} · Return ${fmt(a.percentageReturn===null?null:a.percentageReturn*100,"%")} · Change ${fmt(a.absoluteChange)} · High ${fmt(a.highestHigh)} · Low ${fmt(a.lowestLow)} · Max drawdown ${fmt(a.maximumDrawdown===null?null:a.maximumDrawdown*100,"%")} · Volatility ${sig(a.realizedVolatility===null?null:a.realizedVolatility*100)}% per 1m (sample stdev of log returns, not annualized) · Volume ${a.totalVolume===null?"unavailable":sig(a.totalVolume)} · ${a.complete?"Complete":"Incomplete"}${a.provisional?" · provisional candle present":""}${a.warnings.length?` · Warnings: ${a.warnings.join("; ")}`:""}`;
};
chart.onIntegrityChange(updateAnalysis);chart.onRangeChange(updateAnalysis);updateAnalysis();
integrityToggle.addEventListener("click",()=>{const visible=!chart.isIntegrityVisible();chart.setIntegrityVisible(visible);integrityToggle.setAttribute("aria-pressed",String(visible));});
rangeTool.addEventListener("click",()=>{const enabled=!chart.isRangeSelectionMode();chart.setRangeSelectionMode(enabled);rangeTool.setAttribute("aria-pressed",String(enabled));});
document.querySelector("#range-clear")?.addEventListener("click",()=>{chart.clearRangeSelection();chart.setRangeSelectionMode(false);rangeTool.setAttribute("aria-pressed","false");});
container.addEventListener("keyup",event=>{if(event.key==="Escape")rangeTool.setAttribute("aria-pressed","false");});
const snapshot=()=>chart.exportSnapshot({source:mode==="simulation"?"MockFeed":"Twelve Data",simulated:mode==="simulation"});
document.querySelector("#json-copy")?.addEventListener("click",()=>{const value=snapshot();if(!value){exportStatus.textContent="Select a range before exporting.";return;}void navigator.clipboard.writeText(JSON.stringify(value,null,2)).then(()=>{exportStatus.textContent="JSON copied.";}).catch(()=>{exportStatus.textContent="Clipboard unavailable; use Download JSON.";});});
document.querySelector("#json-download")?.addEventListener("click",()=>{const value=snapshot();if(!value){exportStatus.textContent="Select a range before exporting.";return;}const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="pulsechart-range.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);exportStatus.textContent="JSON downloaded.";});
document.querySelector("#recover-mock")?.addEventListener("click",()=>{if(!mock)return;const base=mockGapTime-60_000;void mock.loadHistory(symbol,"1m",base,base+60_000,new AbortController().signal).then(rows=>{const prior=rows[0];if(!prior)return;const recovered={t:mockGapTime,o:prior.c,h:prior.c,l:prior.c,c:prior.c,v:null,rev:1,closed:true};mock?.correct(symbol,recovered);chart.reconcileHistory([recovered]);exportStatus.textContent="Simulated missing interval recovered from MockFeed.";});});
document.querySelector("#correct-mock")?.addEventListener("click",()=>{if(!mock)return;const base=mockGapTime-60_000;void mock.loadHistory(symbol,"1m",base,base+60_000,new AbortController().signal).then(rows=>{const prior=rows[0];if(!prior)return;const close=prior.c+100,corrected={...prior,h:Math.max(prior.h,close),c:close,rev:prior.rev+1,closed:true};mock?.correct(symbol,corrected);chart.reconcileHistory([corrected]);exportStatus.textContent="Simulated historical correction applied.";});});
