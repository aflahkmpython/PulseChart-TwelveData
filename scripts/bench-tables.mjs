// Renders markdown tables from docs/evidence/benchmarks/*.json (so documented numbers are never hand-copied).
import fs from "node:fs";
const dir = "docs/evidence/benchmarks", load = f => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
const fmt = v => v == null ? "—" : v.median !== undefined ? `${v.median} / ${v.p95}` : v.frameInterval ? `${v.frameInterval.median} / ${v.frameInterval.p95} ms; CPU ${(v.renderCpu ?? v.stepCpu).median} / ${(v.renderCpu ?? v.stepCpu).p95}${v.renderCpu && v.stepCpu?.median > 0 ? ` + step ${v.stepCpu.median}` : ""}; slow ${v.over16_7ms}` : JSON.stringify(v);
function table(file, title) {
  const a = load(file); let out = `### ${title}\n\nChromium ${a.browserVersion}, ${a.headless ? "headless" : "headed (visible window)"}. Cells: median / p95 ms. Frame rows: presented frame interval median / p95, CPU per frame, slow = frames > 25 ms.\n\n`;
  for (const run of a.runs) {
    const sizes = Object.keys(run.sizes), keys = [...new Set(sizes.flatMap(n => Object.keys(run.sizes[n])))];
    out += `**DPR ${run.env.dpr}**, page viewport ${run.env.viewport.w}×${run.env.viewport.h}, chart 1200×700 CSS px\n\n| Measure | ${sizes.map(n => `${Number(n).toLocaleString("en")} candles`).join(" | ")} |\n|---|${sizes.map(() => "---").join("|")}|\n`;
    for (const k of keys) out += `| ${k} | ${sizes.map(n => fmt(run.sizes[n][k])).join(" | ")} |\n`;
    out += "\n";
  }
  return out;
}
let md = table("pulsechart-headless.json", "PulseChart (headless)") + table("pulsechart-headed.json", "PulseChart (headed, real display presentation)") + table("lwc.json", "Lightweight Charts 5.4.0 (research harness, headless)") + table("uplot.json", "uPlot 1.6.32 — line of closes, NOT an OHLC-equivalent workload (headless)");
const m = load("memory.json"); md += `### Memory (CDP Runtime.getHeapUsage after 3× HeapProfiler.collectGarbage; Chromium ${m.browser})\n\n| Phase | Result | JS heap used (MB) | DOM nodes | JS listeners |\n|---|---|---|---|---|\n`;
for (const r of m.log) md += `| ${r.phase} | ${r.result === null ? "—" : typeof r.result === "object" ? Object.entries(r.result).map(([k, v]) => `${k} ${v}`).join(", ") : r.result} | ${r.heapMB} | ${r.dom.nodes} | ${r.dom.jsEventListeners} |\n`;
fs.writeFileSync("docs/evidence/benchmarks/tables.md", md); console.log(md.length, "chars");
