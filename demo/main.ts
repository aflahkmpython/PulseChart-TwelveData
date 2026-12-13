import { createChart, LocalRelayFeed, LiveChartController, timeframeMs, type PulseChart, type Timeframe, type FeedHealth, type DataHealth, type RangeAnalytics } from "../src/index";

const $=<T extends HTMLElement>(selector:string):T=>{const el=document.querySelector<T>(selector);if(!el)throw new Error(`missing ${selector}`);return el;};
const container=$("#chart"),chartMessage=$("#chart-message"),symbolNote=$("#symbol-note");
const inspection=$("#inspection"),viewport=$("#viewport"),modeLabel=$("#mode-label"),modeBadge=$("#mode-badge"),healthLabel=$("#health");
const integrityToggle=$<HTMLButtonElement>("#integrity-toggle"),rangeTool=$<HTMLButtonElement>("#range-tool");
const integritySummary=$("#integrity-summary"),rangeSummary=$("#range-summary"),rangeWarnings=$("#range-warnings"),rangeEmpty=$("#range-empty"),exportStatus=$("#export-status");
const historyStatus=$("#history-status");
/**
 * History policy (all 1m requests; other timeframes are aggregated from the canonical 1m candles).
 * Twelve Data returns at most 5000 rows per request and the relay paces requests under the account's credit limit.
 */
const HISTORY={initialCandles:1500,pageCandles:1500,coveragePageCandles:5000,visibleCandles:150,maxCoveragePages:4,edgeFraction:0.25} as const;
const controls=[...document.querySelectorAll<HTMLButtonElement>(".toolbar button, .export button")];
const utc=(ms:number)=>new Date(ms).toISOString().slice(11,16);
const clock=(ms:number)=>`${new Date(ms).toISOString().slice(11,19)} UTC`;

// ---- application state: one chart, one controller at a time; `sequence` invalidates late callbacks ----
let chart:PulseChart|undefined,controller:LiveChartController|undefined,symbol="",sequence=0,attempts=0,closed=false;
let retryTimer:number|undefined,ageTimer:number|undefined,health:FeedHealth|undefined,lastEventMs:number|null=null,lastReceived:number|null=null,historyLoaded=false;

// ---- connection presentation ----
type View="loading"|"live"|"stale"|"reconnecting"|"offline"|"unavailable";
const badges:Record<View,[text:string,tone:string]>={loading:["LOADING","muted"],live:["LIVE · TWELVE DATA","live"],stale:["NO RECENT TICKS","warn"],reconnecting:["RECONNECTING","warn"],offline:["OFFLINE","bad"],unavailable:["UNAVAILABLE","bad"]};
function setView(view:View,status:string,message?:string):void{
  const [text,tone]=badges[view];modeBadge.textContent=text;modeBadge.className=`badge ${tone}`;healthLabel.textContent=status;
  chartMessage.hidden=message===undefined;if(message!==undefined)chartMessage.textContent=message;
}
const ago=(ms:number)=>{const s=Math.max(0,Math.round((Date.now()-ms)/1000));return s<60?`${s}s ago`:`${Math.floor(s/60)}m ${s%60}s ago`;};
function render():void{
  if(closed||!health||retryTimer!==undefined)return;
  const updated=lastReceived===null?"no ticks yet":`last update ${clock(lastReceived)} (${ago(lastReceived)})`,recovered=health.recovered?" · history recovered":"";
  // A data message covers the chart only while there is nothing to show; existing candles stay visible during outages.
  const cover=(text:string)=>historyLoaded?undefined:text;
  switch(health.status){
    case "connected":
      if(lastReceived!==null&&Date.now()-lastReceived>120_000)setView("stale",`Connected · ${updated}${recovered}`,cover("Connected, waiting for ticks…"));
      else setView("live",`Live · ${updated}${recovered}`,cover("Loading history…"));break;
    case "connecting":setView("loading",`Connecting… · ${updated}`,cover("Connecting to live market data…"));break;
    case "reconnecting":case "disconnected":case "stale":setView("reconnecting",`Reconnecting… · ${updated}`,cover("Connection lost. Reconnecting…"));break;
    case "degraded":setView("reconnecting",`Degraded · live updates interrupted, recovering · ${updated}`,cover("Live updates interrupted. Recovering…"));break;
    case "unavailable":setView("unavailable",`The provider rejected ${symbol}`,cover(`Live data for ${symbol} is unavailable from the provider.`));break;
  }
}

// ---- display formatting only; library values stay unrounded ----
type Cell=[label:string,value:string|null,tone?:"bad"|"good"|undefined];
const num=(n:number|null,digits=2)=>n===null?null:n.toFixed(digits);
const pct=(n:number|null,digits=2)=>n===null?null:`${(n*100).toFixed(digits)}%`;
const sig=(n:number|null)=>n===null?null:`${Number(n.toPrecision(4))}`;
function fill(list:HTMLElement,cells:readonly Cell[]):void{
  list.replaceChildren(...cells.map(([label,value,tone])=>{const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label;dd.textContent=value??"unavailable";if(value===null)dd.className="na";else if(tone)dd.className=tone;row.append(dt,dd);return row;}));
}
function showHealth(h:DataHealth):void{
  const count=(state:string)=>h.gaps.filter(g=>g.state===state).length;
  fill(integritySummary,[
    ["Connection",h.connection,h.connection==="connected"?"good":h.connection==="connecting"?undefined:"bad"],
    ["Last event",h.lastEventMs===null?null:clock(h.lastEventMs)],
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

// ---- chart and controls (created once the relay confirms an authorized symbol) ----
function mountChart(nextSymbol:string):PulseChart{
  const c=createChart(container,{symbol:nextSymbol,timeframe:"1m",initialVisibleCandles:HISTORY.visibleCandles});
  const showViewport=()=>{const s=c.getViewport();viewport.textContent=`View ${utc(s.range.from)}–${utc(s.range.to)} UTC · ${s.timeframe} · ${Math.round((s.range.to-s.range.from)/timeframeMs[s.timeframe])} candles · ${s.followLatest?"following live":"historical view"}`;};
  c.on("viewport",()=>{showViewport();void nearOldest();});showViewport();
  c.on("crosshair",info=>{const k=info?.candle;inspection.textContent=!info?"Hover or touch the chart to inspect a candle.":!k?`${new Date(info.t).toISOString().slice(0,16)}Z · no candle in this interval`:
    `${new Date(k.t).toISOString().slice(0,16)}Z  O ${k.o.toFixed(2)}  H ${k.h.toFixed(2)}  L ${k.l.toFixed(2)}  C ${k.c.toFixed(2)}  V ${k.v===null?"unavailable":k.v.toFixed(2)}${k.closed?"":"  (provisional)"}`;});
  // Analytics are recomputed on data/feed changes and on selection changes, never on pointer movement.
  const updateAnalysis=()=>{showHealth(c.getDataHealth());showRange(c.getRangeAnalytics());};
  c.onIntegrityChange(updateAnalysis);c.onRangeChange(updateAnalysis);updateAnalysis();
  return c;
}
const setRangeMode=(enabled:boolean)=>{chart?.setRangeSelectionMode(enabled);rangeTool.setAttribute("aria-pressed",String(enabled));rangeTool.textContent=enabled?"Selecting… (Esc)":"Select range";};
// ---- history paging ----
const showHistory=(note=""):void=>{if(!chart)return;const r=chart.getHistoryRange();historyStatus.textContent=r?`History ${chart.getCandleCount("1m")} × 1m from ${new Date(r.from).toISOString().slice(0,16).replace("T"," ")} UTC${controller&&!controller.hasOlder?" (provider start)":""}${note?` · ${note}`:""}`:"";};
async function loadOlder(candles:number,note:string):Promise<number>{
  const current=controller;if(!current||!current.hasOlder)return 0;
  showHistory(note);
  try{const added=await current.loadOlder(candles);showHistory();return added;}
  catch{showHistory("older history unavailable, will retry");return 0;}
}
/** Pages in older history when the user pans or zooms to within a quarter-view of the oldest loaded candle. */
async function nearOldest():Promise<void>{
  if(!chart||!historyLoaded)return;const view=chart.getViewport(),held=chart.getHistoryRange();
  if(!held||view.followLatest)return;
  const span=view.range.to-view.range.from;
  if(view.range.from-held.from<=span*HISTORY.edgeFraction)await loadOlder(HISTORY.pageCandles,"loading older history…");
}
/** Loads enough 1m history for a full view at the target timeframe (bounded), then sizes the view to the data held. */
let timeframeRun=0;
async function switchTimeframe(timeframe:Timeframe):Promise<void>{
  if(!chart)return;const run=++timeframeRun;
  for(let page=0;page<HISTORY.maxCoveragePages&&chart&&chart.getCandleCount(timeframe)<HISTORY.visibleCandles&&controller?.hasOlder;page++){
    const added=await loadOlder(HISTORY.coveragePageCandles,`loading ${timeframe} history…`);if(run!==timeframeRun||!added)break;
  }
  if(run!==timeframeRun||!chart)return;
  const following=chart.getViewport().followLatest;chart.setTimeframe(timeframe);
  const view=chart.getViewport(),step=timeframeMs[timeframe],held=chart.getCandleCount(timeframe);
  // Never wider than the data held, so a coarse timeframe does not open on mostly empty space.
  const span=Math.max(2,Math.min(HISTORY.visibleCandles,held))*step;
  chart.setViewport({from:view.range.to-span,to:view.range.to});
  if(following)chart.scrollToLive();
}
for(const button of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))button.addEventListener("click",()=>{for(const item of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))item.setAttribute("aria-pressed",String(item===button));void switchTimeframe(button.dataset.timeframe as Timeframe);});
$("#zoom-in").addEventListener("click",()=>chart?.zoomIn());
$("#zoom-out").addEventListener("click",()=>chart?.zoomOut());
$("#reset").addEventListener("click",()=>chart?.resetViewport());
$("#go-live").addEventListener("click",()=>chart?.scrollToLive());
integrityToggle.addEventListener("click",()=>{if(!chart)return;const visible=!chart.isIntegrityVisible();chart.setIntegrityVisible(visible);integrityToggle.setAttribute("aria-pressed",String(visible));});
rangeTool.addEventListener("click",()=>setRangeMode(!chart?.isRangeSelectionMode()));
$("#range-clear").addEventListener("click",()=>{chart?.clearRangeSelection();setRangeMode(false);});
container.addEventListener("keyup",event=>{if(event.key==="Escape"&&!chart?.isRangeSelectionMode())setRangeMode(false);});
const setControls=(enabled:boolean)=>{for(const button of controls)button.disabled=!enabled;};

// ---- agent-readable export: always labelled as provider data, never as simulated ----
const snapshot=()=>chart?.exportSnapshot({source:"Twelve Data via PulseChart relay",simulated:false})??null;
$("#json-copy").addEventListener("click",()=>{const value=snapshot();if(!value){exportStatus.textContent="Select a range before exporting.";return;}
  void navigator.clipboard.writeText(JSON.stringify(value,null,2)).then(()=>{exportStatus.textContent="JSON copied.";}).catch(()=>{exportStatus.textContent="Clipboard unavailable; use Download JSON.";});});
$("#json-download").addEventListener("click",()=>{const value=snapshot();if(!value){exportStatus.textContent="Select a range before exporting.";return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="pulsechart-range.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);exportStatus.textContent="JSON downloaded.";});

// ---- connection lifecycle ----
type RelayConfig={liveAvailable:boolean;state:string;symbol:string|null};
const reasons:Record<string,string>={
  "not-authorized":"Live market data is not enabled on this deployment: public display has not been authorized under the data provider's terms. No simulated data is shown in its place.",
  "missing-credentials":"Live market data is not configured on this server (no provider credential or allowed symbol).",
  disabled:"Live market data is switched off on this server.",
};
async function readConfig():Promise<RelayConfig>{
  const response=await fetch("/api/config",{cache:"no-store"});if(!response.ok)throw new Error(`config HTTP ${response.status}`);
  const body:unknown=await response.json();
  if(!body||typeof body!=="object"||typeof (body as RelayConfig).liveAvailable!=="boolean")throw new Error("invalid config");
  const c=body as RelayConfig;return{liveAvailable:c.liveAvailable,state:String(c.state),symbol:typeof c.symbol==="string"?c.symbol:null};
}
function retry(view:View,status:string,message:string):void{
  if(closed)return;
  const delay=Math.min(2000*2**attempts,60_000)+Math.floor(Math.random()*1000);attempts=Math.min(attempts+1,10);
  setView(view,`${status} · retrying in ${Math.round(delay/1000)}s`,historyLoaded?undefined:message);
  retryTimer=window.setTimeout(()=>{retryTimer=undefined;void boot();},delay);
}
function stopFeed():void{sequence++;if(retryTimer!==undefined)clearTimeout(retryTimer);retryTimer=undefined;controller?.destroy();controller=undefined;}
async function boot():Promise<void>{
  if(closed)return;stopFeed();const run=sequence;
  if(!chart)setView("loading","Connecting…","Connecting to live market data…");
  let config:RelayConfig;
  try{config=await readConfig();}catch{if(run===sequence)retry("offline","Relay unreachable","The live data relay cannot be reached.");return;}
  if(run!==sequence||closed)return;
  if(!config.liveAvailable||!config.symbol){setView("unavailable","Live data unavailable",reasons[config.state]??"Live market data is unavailable.");return;}
  if(!chart){symbol=config.symbol;chart=mountChart(symbol);setControls(true);modeLabel.textContent=`${symbol} · Twelve Data via this site's relay`;
    symbolNote.textContent=symbol==="BTC/USD"?"BTC/USD is treated as continuously traded (24/7, UTC), so every minute is an expected interval.":"Trading sessions for this symbol are unknown, so gaps are not classified as expected closures.";}
  // The open minute counts as one of the initial candles.
  const now=Date.now(),from=Math.floor(now/60_000)*60_000-(HISTORY.initialCandles-1)*60_000;
  const next=new LiveChartController(chart,new LocalRelayFeed(),symbol,h=>{if(run!==sequence)return;if(h.lastEventMs!==lastEventMs){lastEventMs=h.lastEventMs;if(h.lastEventMs!==null)lastReceived=Date.now();}health=h;render();},symbol==="BTC/USD"?()=>true:()=>null);
  controller=next;
  try{await next.start(from,now);}
  catch{if(run!==sequence)return;next.destroy();if(controller===next)controller=undefined;retry(historyLoaded?"reconnecting":"offline","History unavailable","Historical data could not be loaded.");return;}
  if(run!==sequence)return;
  attempts=0;historyLoaded=chart.getDataHealth().availableCandles>0;
  if(!historyLoaded){setView("unavailable","No history returned","The provider returned no candles for the requested window.");return;}
  showHistory();
  render();
}
setControls(false);
ageTimer=window.setInterval(render,1000);
void boot();
// pagehide releases the stream, timers and chart. If the page is later restored from the back-forward cache, reload it.
window.addEventListener("pagehide",()=>{closed=true;stopFeed();if(ageTimer!==undefined)clearInterval(ageTimer);chart?.destroy();chart=undefined;},{once:true});
window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
