import { createChart, LocalRelayFeed, LiveChartController, timeframeMs, aggregateCandles, type PulseChart, type ChartColors, type Candle, type Timeframe, type FeedHealth, type DataHealth, type RangeAnalytics } from "../src/index";
import { computeMarketIntelligence } from "./market-intelligence";
import { calculateTechnicalLevels,type TechnicalLevels,type LevelName } from "./technical-levels";

const $=<T extends HTMLElement>(selector:string):T=>{const el=document.querySelector<T>(selector);if(!el)throw new Error(`missing ${selector}`);return el;};
const app=$("#app"),container=$("#chart"),chartMessage=$("#chart-message"),symbolNote=$("#symbol-note");
const inspection=$("#inspection"),viewport=$("#viewport"),modeLabel=$("#mode-label"),modeBadge=$("#mode-badge"),healthLabel=$("#health");
const integrityToggle=$<HTMLButtonElement>("#integrity-toggle"),integrityOverlay=$<HTMLInputElement>("#integrity-overlay"),rangeTool=$<HTMLButtonElement>("#range-tool"),rangeSelect=$<HTMLButtonElement>("#range-select");
const integritySummary=$("#integrity-summary"),rangeSummary=$("#range-summary"),rangeWarnings=$("#range-warnings"),rangeEmpty=$("#range-empty"),exportStatus=$("#export-status");
const overview=$("#overview"),agentMeta=$("#agent-meta"),agentWarnings=$("#agent-warnings"),agentJson=$("#agent-json");
const historyStatus=$("#history-status"),candleCount=$("#candle-count"),inspectIndicator=$("#inspect-indicator");
const symbolLabel=$("#symbol"),lastPrice=$("#last-price"),lastChange=$("#last-change");
const ohlc={time:$("#ohlc-time"),o:$("#ohlc-o"),h:$("#ohlc-h"),l:$("#ohlc-l"),c:$("#ohlc-c"),chg:$("#ohlc-chg"),v:$("#ohlc-v"),flag:$("#ohlc-flag")};
const volumeToggle=$<HTMLButtonElement>("#volume-toggle"),themeToggle=$<HTMLButtonElement>("#theme-toggle"),inspectorToggle=$<HTMLButtonElement>("#inspector-toggle");
/**
 * History policy (all 1m requests; other timeframes are aggregated from the canonical 1m candles).
 * Twelve Data returns at most 5000 rows per request and the relay paces requests under the account's credit limit.
 */
const HISTORY={initialCandles:1500,pageCandles:1500,coveragePageCandles:5000,visibleCandles:150,maxCoveragePages:4,edgeFraction:0.25} as const;
const controls=[...document.querySelectorAll<HTMLButtonElement|HTMLInputElement>("#app button:not(#theme-toggle):not(#inspector-toggle):not([role=tab]), #integrity-overlay")];
const utc=(ms:number)=>new Date(ms).toISOString().slice(11,16);
const clock=(ms:number)=>`${new Date(ms).toISOString().slice(11,19)} UTC`;
const stamp=(ms:number)=>`${new Date(ms).toISOString().slice(0,16).replace("T"," ")} UTC`;

// ---- application state: one chart, one controller at a time; `sequence` invalidates late callbacks ----
let chart:PulseChart|undefined,controller:LiveChartController|undefined,symbol="",sequence=0,attempts=0,closed=false;
let retryTimer:number|undefined,ageTimer:number|undefined,health:FeedHealth|undefined,lastEventMs:number|null=null,lastReceived:number|null=null,historyLoaded=false;
let hovered:Candle|null=null,hovering=false;
let activeTab="overview";
let levels:TechnicalLevels|null=null,levelsKey="",levelsVisible=false;
$("#visualize-levels").addEventListener("click",()=>{levelsVisible=true;showLevelOverlay();});
$("#hide-levels").addEventListener("click",()=>{levelsVisible=false;chart?.setTechnicalLevels([]);});
function showLevelOverlay():void{if(!chart)return;chart.setTechnicalLevels(levelsVisible&&levels?(["S1","S2","R1","R2"] as LevelName[]).flatMap(name=>levels!.levels[name]===null?[]:[{name,price:levels!.levels[name]!}]):[]);}

// ---- display formatting only; library values stay unrounded ----
const price=(n:number)=>n.toLocaleString("en-US",n>=1?{minimumFractionDigits:2,maximumFractionDigits:2}:{maximumSignificantDigits:4});
const signed=(n:number,digits=2)=>`${n>=0?"+":"−"}${Math.abs(n).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits})}`;
const pct=(n:number|null,digits=2)=>n===null?null:`${(n*100).toFixed(digits)}%`;
const sig=(n:number|null)=>n===null?null:`${Number(n.toPrecision(4))}`;
const duration=(ms:number)=>{const m=Math.round(ms/60_000),d=Math.floor(m/1440),h=Math.floor(m%1440/60),r=m%60;return[d&&`${d}d`,h&&`${h}h`,(r||(!d&&!h))&&`${r}m`].filter(Boolean).join(" ");};
const ago=(ms:number)=>{const s=Math.max(0,Math.round((Date.now()-ms)/1000));return s<60?`${s}s ago`:s<3600?`${Math.floor(s/60)}m ${s%60}s ago`:`${Math.floor(s/3600)}h ago`;};
type Cell=[label:string,value:string|null,tone?:"bad"|"good"|"warn"|undefined];
function fill(list:HTMLElement,cells:readonly Cell[]):void{
  list.replaceChildren(...cells.map(([label,value,tone])=>{const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label;dd.textContent=value??"unavailable";if(value===null)dd.className="na";else if(tone)dd.className=tone;row.append(dt,dd);return row;}));
}
const items=(list:HTMLElement,texts:readonly string[])=>list.replaceChildren(...texts.map(t=>{const li=document.createElement("li");li.textContent=t;return li;}));

// ---- theme: CSS custom properties are the single source; the canvas palette is read from them ----
const THEME_KEY="pulsechart-theme";
function chartPalette():Partial<ChartColors>{
  const css=getComputedStyle(document.documentElement),v=(name:string)=>css.getPropertyValue(name).trim();
  return{strong:v("--text"),background:v("--chart-bg"),grid:v("--chart-grid"),text:v("--chart-text"),up:v("--up"),down:v("--down"),volume:v("--chart-volume"),priceLine:v("--accent"),crosshair:v("--chart-cross")};
}
function applyTheme(theme:"light"|"dark"):void{
  document.documentElement.dataset.theme=theme;
  const next=theme==="light"?"dark":"light";themeToggle.title=themeToggle.ariaLabel=`Switch to ${next} theme`;
  themeToggle.querySelector("use")?.setAttribute("href",theme==="light"?"#i-moon":"#i-sun");
  chart?.setColors(chartPalette());// colours only: data, viewport, selection and timeframe are untouched
}
let theme:"light"|"dark"=(()=>{try{return localStorage.getItem(THEME_KEY)==="dark"?"dark":"light";}catch{return"light";}})();
applyTheme(theme);
themeToggle.addEventListener("click",()=>{theme=theme==="light"?"dark":"light";applyTheme(theme);try{localStorage.setItem(THEME_KEY,theme);}catch{}});

// ---- inspector: collapsible sidebar (desktop), overlay (tablet), bottom sheet (phone) ----
const compact=window.matchMedia("(max-width:1024px)");
function setInspector(open:boolean):void{
  app.classList.toggle("inspector-closed",!open);inspectorToggle.setAttribute("aria-pressed",String(open));
  inspectorToggle.title=inspectorToggle.ariaLabel=`${open?"Hide":"Show"} market inspector`;
  if(open)renderActiveTab();
}
setInspector(!compact.matches);
inspectorToggle.addEventListener("click",()=>setInspector(app.classList.contains("inspector-closed")));
const tabs=[...document.querySelectorAll<HTMLButtonElement>("[role=tab]")];
function selectTab(tab:HTMLButtonElement,focus=false):void{
  for(const t of tabs){const on=t===tab;t.setAttribute("aria-selected",String(on));t.tabIndex=on?0:-1;$(`#${t.getAttribute("aria-controls")}`).hidden=!on;}
  activeTab=tab.id.replace("tab-","");if(focus)tab.focus();renderActiveTab();
}
for(const tab of tabs){
  tab.addEventListener("click",()=>selectTab(tab));
  tab.addEventListener("keydown",event=>{const i=tabs.indexOf(tab),step=event.key==="ArrowRight"?1:event.key==="ArrowLeft"?-1:0;if(step){event.preventDefault();selectTab(tabs[(i+step+tabs.length)%tabs.length]!,true);}});
}

// ---- connection presentation ----
type View="loading"|"live"|"stale"|"reconnecting"|"offline"|"unavailable";
const badges:Record<View,[text:string,tone:string]>={loading:["LOADING","muted"],live:["LIVE","live"],stale:["NO RECENT TICKS","warn"],reconnecting:["RECONNECTING","warn"],offline:["OFFLINE","bad"],unavailable:["UNAVAILABLE","bad"]};
function setView(view:View,status:string,message?:string):void{
  const [text,tone]=badges[view];modeBadge.textContent=text;modeBadge.className=`badge ${tone}`;healthLabel.textContent=status;
  chartMessage.hidden=message===undefined;if(message!==undefined)chartMessage.textContent=message;
}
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
  if(activeTab==="overview")renderOverview();
}

// ---- market readouts: latest price, OHLC strip, overview ----
function renderMarket():void{
  if(!chart)return;
  const latest=chart.getLatestCandle(),tf=chart.getViewport().timeframe;
  if(latest){
    lastPrice.textContent=price(latest.c);
    // Change against the previous candle's close; omitted (never guessed) when that interval is missing.
    const prior=chart.getCandle(latest.t-timeframeMs[tf]);
    if(prior){const d=latest.c-prior.c;lastChange.textContent=`${signed(d)} (${signed(d/prior.c*100)}%)`;lastChange.className=`change num ${d>=0?"up":"down"}`;lastChange.title=`vs previous ${tf} close`;}
    else{lastChange.textContent="";lastChange.title="";}
  }
  if(!hovering)renderOhlc(latest,false);
  candleCount.textContent=`${chart.getCandleCount("1m").toLocaleString("en-US")} × 1m candles`;
  if(historyLoaded)showHistory();
}
function renderOhlc(k:Candle|null,isHover:boolean):void{
  if(!k){for(const key of ["o","h","l","c","chg","v"] as const)ohlc[key].textContent="—";ohlc.time.textContent=isHover?"No candle in this interval":"—";ohlc.flag.textContent="";return;}
  const d=k.c-k.o,tone=d>=0?"up":"down";
  ohlc.time.textContent=stamp(k.t);
  ohlc.o.textContent=price(k.o);ohlc.h.textContent=price(k.h);ohlc.l.textContent=price(k.l);ohlc.c.textContent=price(k.c);
  ohlc.chg.textContent=`${signed(d)} (${signed(k.o?d/k.o*100:0)}%)`;
  for(const el of [ohlc.c,ohlc.chg])el.className=`num ${tone}`;
  ohlc.v.textContent=k.v===null?"N/A":k.v.toLocaleString("en-US",{maximumFractionDigits:2});
  ohlc.flag.textContent=`${isHover?"hovered":"latest"}${k.closed?"":" · provisional"}`;
}
function renderOverview():void{
  if(!chart){fill(overview,[["Market",symbol||null],["Connection",modeBadge.textContent]]);return;}
  const latest=chart.getLatestCandle(),view=chart.getViewport(),h=chart.getDataHealth();
  const held=chart.getHistoryRange(),rows=held?chart.getCanonicalCandles(Math.max(held.from,held.to-1501*60_000),held.to):[];
  const m=computeMarketIntelligence(rows),number=(n:number|null)=>n===null?null:price(n),percent=(n:number|null)=>n===null?null:`${signed(n*100)}%`;
  const completed=rows.filter(c=>c.closed),key=`${view.timeframe}|${completed.at(-1)?.t}|${h.corrections}|${rows.length}`;
  if(key!==levelsKey){const source=aggregateCandles(completed,"1m",view.timeframe).filter(c=>c.closed);levels=calculateTechnicalLevels(source,view.timeframe,m.latest??1);if(rows.at(-1)?.closed===false)levels={...levels,warnings:[...levels.warnings,"Current provisional candle excluded from pivots"]};levelsKey=key;showLevelOverlay();}
  else if(levels&&m.latest!==null)levels={...levels,distances:{S1:levels.levels.S1===null?null:levels.levels.S1-m.latest,S2:levels.levels.S2===null?null:levels.levels.S2-m.latest,R1:levels.levels.R1===null?null:levels.levels.R1-m.latest,R2:levels.levels.R2===null?null:levels.levels.R2-m.latest}};
  const cells:Cell[]=[["Method",levels?.method??null],["Lookback",levels?`${levels.lookbackBars} × ${view.timeframe}`:null]];
  for(const name of ["S1","S2","R1","R2"] as const){const value=levels?.levels[name]??null,distance=levels?.distances[name]??null;cells.push([name,value===null?null:`${price(value)} · ${signed(distance!)} from price`,name.startsWith("S")?"good":"bad"]);}
  fill($("#technical-levels"),cells);$("#level-warning").textContent=levels?.warnings.join(" · ")??"";
  const bias=$("#market-bias");bias.textContent=`${m.bias.toUpperCase()} · ${m.alignment===null?"insufficient finalized data":`${Math.round(m.alignment*100)}% of applicable conditions aligned`} · descriptive technical classification, not a forecast or trading recommendation`;bias.className=`bias-card ${m.bias==="bullish"?"good":m.bias==="bearish"?"bad":""}`;
  const cards=$("#indicator-cards");cards.replaceChildren();for(const [name,value,condition] of [["RSI 14",m.rsi14,m.rsi14===null?"Insufficient data":m.rsi14>=70?"Above 70":m.rsi14<=30?"Below 30":"Mid-range"],["EMA 20",m.ema20,m.ema20===null||m.latest===null?"Insufficient data":m.latest>=m.ema20?"Price above":"Price below"],["EMA 50",m.ema50,m.ema50===null||m.latest===null?"Insufficient data":m.latest>=m.ema50?"Price above":"Price below"],["SMA 20",m.sma20,m.sma20===null||m.latest===null?"Insufficient data":m.latest>=m.sma20?"Price above":"Price below"],["MACD",m.macd,m.macd===null||m.signal===null?"Insufficient data":m.macd>=m.signal?"Above signal":"Below signal"]] as const){const card=document.createElement("div"),title=document.createElement("small"),val=document.createElement("strong"),caption=document.createElement("span");title.textContent=name;val.textContent=value===null?"N/A":name==="RSI 14"?value.toFixed(1):name==="MACD"?value.toFixed(2):price(value);caption.textContent=condition;caption.className=condition.includes("above")||condition==="Above signal"?"good":condition.includes("below")||condition==="Below signal"?"bad":"";card.className="indicator-card";card.append(title,val,caption);cards.append(card);}
  fill($("#market-performance"),[["5 minutes",percent(m.returns["5m"])],["15 minutes",percent(m.returns["15m"])],["1 hour",percent(m.returns["1h"])],["24 hours",percent(m.returns["24h"])]]);
  items($("#market-signals"),m.conditions.length?m.conditions:["Insufficient finalized history for technical signals"]);
  fill($("#market-levels"),[["Observed high",number(m.recentHigh)],["Observed low",number(m.recentLow)],["Price position",m.position===null?null:`${Math.round(m.position*100)}% of observed range`],["Realized volatility / 1m",m.volatility===null?null:`${(m.volatility*100).toFixed(3)}%`]]);
  fill($("#market-quality"),[["Coverage",h.coveragePercent===null?null:`${h.coveragePercent.toFixed(2)}%`],["Missing intervals",String(h.gaps.filter(g=>g.state==="missing").length)],["Historical candles",String(chart.getCandleCount("1m"))],["Latest event age",lastReceived===null?null:ago(lastReceived)],["Connection",h.connection],["Current price",m.provisional?"provisional":"finalized"],["Volume",m.volumeAvailable?"available":"N/A · provider did not supply"]]);
  fill(overview,[
    ["Market",symbol],
    ["Latest price",latest?price(latest.c):null],
    ["Change vs previous 1m close",m.change===null?null:`${signed(m.change)} (${percent(m.changePercent)})`],
    ["Price status",m.provisional?"provisional":"finalized"],
    ["Volume",latest?latest.v===null?"N/A (not supplied)":latest.v.toLocaleString("en-US"):null],
    ["Timeframe",view.timeframe],
    ["Connection",health?.status??h.connection,health?.status==="connected"?"good":health?.status==="connecting"?undefined:"warn"],
    ["Latest event",h.lastEventMs===null?null:clock(h.lastEventMs)],
    ["Last update",lastReceived===null?null:ago(lastReceived)],
    ["Candles (1m)",chart.getCandleCount("1m").toLocaleString("en-US")],
    ...(view.timeframe==="1m"?[]:[[`Candles (${view.timeframe})`,chart.getCandleCount(view.timeframe).toLocaleString("en-US")] as Cell]),
    ["View",`${Math.round((view.range.to-view.range.from)/timeframeMs[view.timeframe])} candles · ${view.followLatest?"following live":"historical"}`],
  ]);
}
function showHealth(h:DataHealth):void{
  const count=(state:string)=>h.gaps.filter(g=>g.state===state).length;
  fill(integritySummary,[
    ["Connection",h.connection,h.connection==="connected"?"good":h.connection==="connecting"?undefined:"bad"],
    ["Last event",h.lastEventMs===null?null:clock(h.lastEventMs)],
    ["Coverage",h.coveragePercent===null?null:`${h.coveragePercent.toFixed(2)}%`,h.coveragePercent!==null&&h.coveragePercent<100?"warn":"good"],
    ["Finalized / expected",`${h.availableCandles} / ${h.expectedCandles??"unknown"}`],
    ["Missing gaps",String(count("missing")),count("missing")?"bad":undefined],
    ["Backfilling",String(count("backfilling")),count("backfilling")?"warn":undefined],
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
    ["Start",stamp(a.range.from)],
    ["End",stamp(a.range.to)],
    ["Duration",duration(a.range.to-a.range.from)],
    ["Candles",`${a.availableCandles} / ${a.expectedCandles??"unknown"}`],
    ["Coverage",a.coveragePercent===null?null:`${a.coveragePercent.toFixed(2)}%`,a.coveragePercent!==null&&a.coveragePercent<100?"warn":undefined],
    ["Status",a.complete?"complete":a.provisional?"incomplete · provisional":"incomplete",a.complete?"good":"warn"],
    ["Return",pct(a.percentageReturn),a.percentageReturn===null?undefined:a.percentageReturn>=0?"good":"bad"],
    ["Change",a.absoluteChange===null?null:signed(a.absoluteChange)],
    ["Max drawdown",pct(a.maximumDrawdown)],
    ["Realized volatility / 1m",a.realizedVolatility===null?null:`${sig(a.realizedVolatility*100)}%`],
    ["Highest high",a.highestHigh===null?null:price(a.highestHigh)],
    ["Lowest low",a.lowestLow===null?null:price(a.lowestLow)],
    ["Volume",sig(a.totalVolume)],
  ]);
  items(rangeWarnings,a.warnings);
}
// ---- agent-readable export: always labelled as provider data, never as simulated ----
const snapshot=()=>{const base=chart?.exportSnapshot({source:"Twelve Data via PulseChart relay",simulated:false})??null;return base?{...base,technicalLevels:levels?{estimated:true,method:levels.method,timeframe:levels.timeframe,lookbackBars:levels.lookbackBars,support:[levels.levels.S1,levels.levels.S2],resistance:[levels.levels.R1,levels.levels.R2],recentHigh:levels.recentHigh,recentLow:levels.recentLow,warnings:levels.warnings}:null}:null;};
function renderAgent():void{
  const value=snapshot();
  if(!value){fill(agentMeta,[["Schema version",null],["Data source","Twelve Data via PulseChart relay"]]);agentWarnings.replaceChildren();agentJson.textContent="Select a range to generate a snapshot.";return;}
  const v=value as unknown as Record<string,unknown>;
  fill(agentMeta,[["Schema version",String(v.schemaVersion)],["Data source",String(v.source)],["Simulated",String(v.simulated)],["Calculated at",typeof v.calculatedAtUtc==="string"?v.calculatedAtUtc.replace("T"," ").replace(/\.\d+Z$/," UTC"):null]]);
  items(agentWarnings,Array.isArray(v.warnings)?v.warnings.map(String):[]);
  agentJson.textContent=JSON.stringify(value,null,2);
}
function renderActiveTab():void{
  if(app.classList.contains("inspector-closed"))return;
  if(activeTab==="overview")renderOverview();else if(activeTab==="agent")renderAgent();
}

// ---- chart and controls (created once the relay confirms an authorized symbol) ----
function mountChart(nextSymbol:string):PulseChart{
  const c=createChart(container,{symbol:nextSymbol,timeframe:"1m",initialVisibleCandles:HISTORY.visibleCandles,colors:chartPalette()});
  const showViewport=()=>{const s=c.getViewport();viewport.textContent=`View ${utc(s.range.from)}–${utc(s.range.to)} UTC · ${s.timeframe} · ${Math.round((s.range.to-s.range.from)/timeframeMs[s.timeframe])} candles · ${s.followLatest?"following live":"historical view"}`;};
  c.on("viewport",()=>{showViewport();void nearOldest();});showViewport();
  c.on("crosshair",info=>{
    hovering=!!info;hovered=info?.candle??null;inspectIndicator.classList.toggle("active",hovering);
    if(info){renderOhlc(hovered,true);if(info.corrected)ohlc.flag.textContent+=" · corrected";}else renderMarket();
    inspection.textContent=!info?"":!hovered?`${stamp(info.t)} · no candle in this interval`:`${stamp(hovered.t)} O ${price(hovered.o)} H ${price(hovered.h)} L ${price(hovered.l)} C ${price(hovered.c)} V ${hovered.v===null?"N/A":hovered.v}`;
  });
  // Analytics are recomputed on data/feed changes and on selection changes, never on pointer movement.
  const updateAnalysis=()=>{showHealth(c.getDataHealth());showRange(c.getRangeAnalytics());renderMarket();renderActiveTab();};
  c.onIntegrityChange(updateAnalysis);c.onRangeChange(updateAnalysis);updateAnalysis();
  return c;
}
const setRangeMode=(enabled:boolean)=>{
  chart?.setRangeSelectionMode(enabled);
  for(const b of [rangeTool,rangeSelect])b.setAttribute("aria-pressed",String(enabled));
  const label=rangeTool.querySelector("span");if(label)label.textContent=enabled?"Selecting… (Esc)":"Range";
  rangeSelect.textContent=enabled?"Selecting… (Esc)":"Select range";
};
const setIntegrity=(visible:boolean)=>{chart?.setIntegrityVisible(visible);integrityToggle.setAttribute("aria-pressed",String(visible));integrityOverlay.checked=visible;};
// ---- history paging ----
let historyNote="";
const showHistory=(note=historyNote):void=>{historyNote=note;if(!chart)return;const r=chart.getHistoryRange();historyStatus.textContent=r?`History ${chart.getCandleCount("1m")} × 1m from ${stamp(r.from)}${controller&&!controller.hasOlder?" (provider start)":""}${note?` · ${note}`:""}`:"";};
async function loadOlder(candles:number,note:string):Promise<number>{
  const current=controller;if(!current||!current.hasOlder)return 0;
  showHistory(note);
  try{const added=await current.loadOlder(candles);showHistory("");renderMarket();return added;}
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
  renderMarket();renderActiveTab();
}
for(const button of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))button.addEventListener("click",()=>{for(const item of document.querySelectorAll<HTMLButtonElement>("[data-timeframe]"))item.setAttribute("aria-pressed",String(item===button));void switchTimeframe(button.dataset.timeframe as Timeframe);});
$("#zoom-in").addEventListener("click",()=>chart?.zoomIn());
$("#zoom-out").addEventListener("click",()=>chart?.zoomOut());
$("#reset").addEventListener("click",()=>chart?.resetViewport());
$("#go-live").addEventListener("click",()=>chart?.scrollToLive());
volumeToggle.addEventListener("click",()=>{if(!chart)return;const next=!chart.isVolumeVisible();chart.setVolumeVisible(next);volumeToggle.setAttribute("aria-pressed",String(next));});
integrityToggle.addEventListener("click",()=>setIntegrity(!chart?.isIntegrityVisible()));
integrityOverlay.addEventListener("change",()=>setIntegrity(integrityOverlay.checked));
rangeTool.addEventListener("click",()=>setRangeMode(!chart?.isRangeSelectionMode()));
rangeSelect.addEventListener("click",()=>{setRangeMode(!chart?.isRangeSelectionMode());if(compact.matches&&chart?.isRangeSelectionMode())setInspector(false);});
$("#range-clear").addEventListener("click",()=>{chart?.clearRangeSelection();setRangeMode(false);});
container.addEventListener("keyup",event=>{if(event.key==="Escape"&&!chart?.isRangeSelectionMode())setRangeMode(false);});
const setControls=(enabled:boolean)=>{for(const control of controls)control.disabled=!enabled;};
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
  if(!chart){symbol=config.symbol;symbolLabel.textContent=symbol;document.title=`${symbol} · PulseChart`;chart=mountChart(symbol);setControls(true);modeLabel.textContent=`${symbol} · Twelve Data via this site's relay`;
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
  showHistory();renderMarket();render();
}
setControls(false);renderOverview();renderAgent();
ageTimer=window.setInterval(render,1000);
void boot();
// pagehide releases the stream, timers and chart. If the page is later restored from the back-forward cache, reload it.
window.addEventListener("pagehide",()=>{closed=true;stopFeed();if(ageTimer!==undefined)clearInterval(ageTimer);chart?.destroy();chart=undefined;},{once:true});
window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
