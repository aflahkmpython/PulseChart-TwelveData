import { createChart, MockFeed, LocalRelayFeed, LiveChartController, type Timeframe, type FeedHealth, type DataHealth, type RangeAnalytics } from "../src/index";

const $=<T extends HTMLElement>(selector:string):T=>{const el=document.querySelector<T>(selector);if(!el)throw new Error(`missing ${selector}`);return el;};
const container=$("#chart");
const chart=createChart(container,{symbol:"BTC/USD",timeframe:"1m"});
const inspection=$("#inspection"),viewport=$("#viewport"),modeLabel=$("#mode-label"),modeBadge=$("#mode-badge"),healthLabel=$("#health");
const mockButton=$<HTMLButtonElement>("#mode-mock"),liveButton=$<HTMLButtonElement>("#mode-live"),chaosButton=$<HTMLButtonElement>("#chaos");
const recoverButton=$<HTMLButtonElement>("#recover-mock"),correctButton=$<HTMLButtonElement>("#correct-mock");
const integrityToggle=$<HTMLButtonElement>("#integrity-toggle"),rangeTool=$<HTMLButtonElement>("#range-tool");
const integritySummary=$("#integrity-summary"),rangeSummary=$("#range-summary"),rangeWarnings=$("#range-warnings"),rangeEmpty=$("#range-empty"),exportStatus=$("#export-status");
const symbol="BTC/USD";
let controller:LiveChartController|undefined,mock:MockFeed|undefined,timer:number|undefined,sequence=0,mockGapTime=0;
let mode:"simulation"|"local-live"="simulation";
const utc=(ms:number)=>new Date(ms).toISOString().slice(11,16);

// ---- display formatting only; library values stay unrounded ----
type Cell=[label:string,value:string|null,tone?:"bad"|"good"|undefined];
const num=(n:number|null,digits=2)=>n===null?null:n.toFixed(digits);
const pct=(n:number|null,digits=2)=>n===null?null:`${(n*100).toFixed(digits)}%`;
const sig=(n:number|null)=>n===null?null:`${Number(n.toPrecision(4))}`;
function fill(list:HTMLElement,cells:readonly Cell[]):void{
  list.replaceChildren(...cells.map(([label,value,tone])=>{const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label;dd.textContent=value??"unavailable";if(value===null)dd.className="na";else if(tone)dd.className=tone;row.append(dt,dd);return row;}));
}

// ---- chart readouts ----
const showViewport=()=>{const s=chart.getViewport();viewport.textContent=`View ${utc(s.range.from)}–${utc(s.range.to)} UTC · ${s.timeframe} · ${s.followLatest?"following live":"historical view"}`;};
chart.on("viewport",showViewport);showViewport();
chart.on("crosshair",info=>{const c=info?.candle;inspection.textContent=!info?"Hover or touch the chart to inspect a candle.":!c?`${new Date(info.t).toISOString().slice(0,16)}Z · no candle in this interval`:
  `${new Date(c.t).toISOString().slice(0,16)}Z  O ${c.o.toFixed(2)}  H ${c.h.toFixed(2)}  L ${c.l.toFixed(2)}  C ${c.c.toFixed(2)}  V ${c.v===null?"unavailable":c.v.toFixed(2)}${c.closed?"":"  (provisional)"}`;});

function showHealth(h:DataHealth):void{
  const count=(state:string)=>h.gaps.filter(g=>g.state===state).length;
  fill(integritySummary,[
    ["Connection",h.connection,h.connection==="connected"?"good":h.connection==="connecting"?undefined:"bad"],
    ["Last event",h.lastEventMs===null?null:`${new Date(h.lastEventMs).toISOString().slice(11,19)} UTC`],
    ["Coverage",h.coveragePercent===null?null:`${h.coveragePercent.toFixed(2)}%`,h.coveragePercent!==null&&h.coveragePercent<100?"bad":undefined],
    ["Finalized / expected",`${h.availableCandles} / ${h.expectedCandles??"unknown"}`],
    ["Missing gaps",String(count("missing")),count("missing")?"bad":undefined],
    ["Backfilling",String(count("backfilling"))],
    ["Filled",String(count("filled"))],
    ["Corrections",String(h.corrections)],
    ["Duplicate / superseded ticks",String(h.duplicateEvents)],
    ["Reconnects",String(h.reconnects)],
  ]);
}
function showRange(a:RangeAnalytics|null):void{
  rangeEmpty.hidden=!!a;
  if(!a){rangeSummary.replaceChildren();rangeWarnings.replaceChildren();return;}
  fill(rangeSummary,[
    ["Range (UTC)",`${new Date(a.range.from).toISOString().slice(5,16).replace("T"," ")} → ${utc(a.range.to)}`],
    ["Candles",`${a.availableCandles} / ${a.expectedCandles??"unknown"}`],
    ["Coverage",a.coveragePercent===null?null:`${a.coveragePercent.toFixed(2)}%`,a.coveragePercent!==null&&a.coveragePercent<100?"bad":undefined],
    ["Status",a.complete?"complete":a.provisional?"incomplete · provisional":"incomplete",a.complete?"good":"bad"],
    ["Return",pct(a.percentageReturn),a.percentageReturn===null?undefined:a.percentageReturn>=0?"good":"bad"],
    ["Change",num(a.absoluteChange)],
    ["High",num(a.highestHigh)],
    ["Low",num(a.lowestLow)],
    ["Max drawdown",pct(a.maximumDrawdown)],
    ["Volatility / 1m",a.realizedVolatility===null?null:`${sig(a.realizedVolatility*100)}%`],
    ["Volume",sig(a.totalVolume)],
  ]);
  rangeWarnings.replaceChildren(...a.warnings.map(w=>{const li=document.createElement("li");li.textContent=w;return li;}));
}
// Analytics are recomputed on data/feed changes and on selection changes, never on pointer movement.
const updateAnalysis=()=>{showHealth(chart.getDataHealth());showRange(chart.getRangeAnalytics());};
chart.onIntegrityChange(updateAnalysis);chart.onRangeChange(updateAnalysis);updateAnalysis();

// ---- controls ----
for(const button of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))button.addEventListener("click",()=>{chart.setTimeframe(button.dataset.timeframe as Timeframe);for(const item of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))item.setAttribute("aria-pressed",String(item===button));});
$("#zoom-in").addEventListener("click",()=>chart.zoomIn());
$("#zoom-out").addEventListener("click",()=>chart.zoomOut());
$("#reset").addEventListener("click",()=>chart.resetViewport());
$("#go-live").addEventListener("click",()=>chart.scrollToLive());
integrityToggle.addEventListener("click",()=>{const visible=!chart.isIntegrityVisible();chart.setIntegrityVisible(visible);integrityToggle.setAttribute("aria-pressed",String(visible));});
const setRangeMode=(enabled:boolean)=>{chart.setRangeSelectionMode(enabled);rangeTool.setAttribute("aria-pressed",String(enabled));rangeTool.textContent=enabled?"Selecting… (Esc)":"Select range";};
rangeTool.addEventListener("click",()=>setRangeMode(!chart.isRangeSelectionMode()));
$("#range-clear").addEventListener("click",()=>{chart.clearRangeSelection();setRangeMode(false);});
container.addEventListener("keyup",event=>{if(event.key==="Escape"&&!chart.isRangeSelectionMode())setRangeMode(false);});

const showFeed=(health:FeedHealth)=>{healthLabel.textContent=`${health.status}${health.lastEventMs===null?"":` · last tick ${new Date(health.lastEventMs).toISOString().slice(11,19)} UTC`}${health.recovered?" · history recovered":""}`;};
const stop=()=>{sequence++;if(timer!==undefined)clearInterval(timer);timer=undefined;controller?.destroy();controller=undefined;mock=undefined;};
async function start(next:"simulation"|"local-live"):Promise<void>{
  stop();const current=sequence;mode=next;chart.setHistory([]);
  const sim=next==="simulation";
  modeBadge.textContent=sim?"SIMULATED DATA":"LOCAL LIVE · TWELVE DATA";modeBadge.className=`badge ${sim?"sim":"live"}`;
  modeLabel.textContent=sim?"Simulated BTC/USD feed (seeded MockFeed, not market data)":"BTC/USD via your localhost relay (credentials stay server-side)";
  mockButton.setAttribute("aria-pressed",String(sim));liveButton.setAttribute("aria-pressed",String(!sim));
  for(const b of [chaosButton,recoverButton,correctButton])b.disabled=!sim;
  const now=Date.now(),from=Math.floor(now/60_000)*60_000-359*60_000,to=now+60_000;
  mockGapTime=from+Math.floor(360*.7)*60_000;mock=sim?MockFeed.generated(symbol,from,360,42):undefined;
  const adapter=mock??new LocalRelayFeed();controller=new LiveChartController(chart,adapter,symbol,health=>{if(current===sequence)showFeed(health);},()=>true);
  try{await controller.start(from,to);}catch{if(current===sequence){healthLabel.textContent="unavailable · historical data could not load";controller?.destroy();controller=undefined;}return;}
  if(current!==sequence)return;
  if(mock)timer=window.setInterval(()=>{if(mock)mock.emit(symbol,{kind:"tick",tick:mock.nextTick(symbol,Date.now())});},1000);
}
mockButton.addEventListener("click",()=>void start("simulation"));
liveButton.addEventListener("click",()=>void start("local-live"));

// ---- chaos testing (simulation only; MockFeed is synthetic, so these never touch market data) ----
chaosButton.addEventListener("click",()=>{if(mode!=="simulation"||!mock)return;for(const event of mock.chaos(symbol,Math.floor(Date.now()/60_000)*60_000))mock.emit(symbol,event);exportStatus.textContent="Injected: duplicate tick, late tick, disconnect and reconnect.";});
recoverButton.addEventListener("click",()=>{
  const feed=mock,run=sequence;if(!feed)return;
  // Simulated provider backfill with 2.5 s artificial latency so the backfilling state is visible.
  chart.markBackfill({from:mockGapTime,to:mockGapTime+60_000});recoverButton.disabled=true;exportStatus.textContent="Backfilling the seeded gap from MockFeed (simulated 2.5 s latency)…";
  window.setTimeout(()=>{if(run!==sequence)return;recoverButton.disabled=false;
    void feed.loadHistory(symbol,"1m",mockGapTime-60_000,mockGapTime,new AbortController().signal).then(rows=>{const prior=rows[0];if(!prior||run!==sequence)return;
      const recovered={t:mockGapTime,o:prior.c,h:prior.c,l:prior.c,c:prior.c,v:null,rev:1,closed:true};feed.correct(symbol,recovered);chart.reconcileHistory([recovered]);exportStatus.textContent="Simulated backfill delivered the missing interval.";});},2500);
});
correctButton.addEventListener("click",()=>{const feed=mock;if(!feed)return;void feed.loadHistory(symbol,"1m",mockGapTime-60_000,mockGapTime,new AbortController().signal).then(rows=>{const prior=rows[0];if(!prior)return;
  const close=prior.c+100,corrected={...prior,h:Math.max(prior.h,close),c:close,rev:prior.rev+1,closed:true};feed.correct(symbol,corrected);chart.reconcileHistory([corrected]);exportStatus.textContent="Simulated historical correction applied (+100 to one close).";});});

// ---- agent-readable export ----
const snapshot=()=>chart.exportSnapshot({source:mode==="simulation"?"MockFeed (simulated)":"Twelve Data via local relay",simulated:mode==="simulation"});
$("#json-copy").addEventListener("click",()=>{const value=snapshot();if(!value){exportStatus.textContent="Select a range before exporting.";return;}
  void navigator.clipboard.writeText(JSON.stringify(value,null,2)).then(()=>{exportStatus.textContent="JSON copied.";}).catch(()=>{exportStatus.textContent="Clipboard unavailable; use Download JSON.";});});
$("#json-download").addEventListener("click",()=>{const value=snapshot();if(!value){exportStatus.textContent="Select a range before exporting.";return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="pulsechart-range.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);exportStatus.textContent="JSON downloaded.";});

// Local Live is offered only when the same-origin localhost relay reports it. Public static hosting never has it, so do not ask.
if(["localhost","127.0.0.1"].includes(location.hostname))void fetch("/api/config",{cache:"no-store"}).then(async response=>{if(!response.ok)return;const config:unknown=await response.json();if(config&&typeof config==="object"&&"liveAvailable" in config&&config.liveAvailable===true)liveButton.disabled=false;}).catch(()=>{});
void start("simulation");
// pagehide releases the feed, timers and chart. If the page is later restored from the back-forward cache the chart is gone, so reload.
window.addEventListener("pagehide",()=>{stop();chart.destroy();},{once:true});
window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
