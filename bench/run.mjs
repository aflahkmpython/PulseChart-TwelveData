import { chromium } from "playwright-core";
import fs from "node:fs";
const [url,out,headed]=process.argv.slice(2);
const b=await chromium.launch({headless:headed!=="headed"});const all={browserVersion:b.version(),headless:headed!=="headed",runs:[]};
for(const dpr of [1,2]){const ctx=await b.newContext({viewport:{width:1300,height:800},deviceScaleFactor:dpr});const p=await ctx.newPage();const errs=[];p.on("pageerror",e=>errs.push(String(e)));
await p.goto(url);await p.waitForSelector("body[data-done='1']",{timeout:600000});const r=await p.evaluate(()=>window.__results);r.errors=errs;all.runs.push(r);await ctx.close();console.error("done dpr",dpr);}
await b.close();fs.writeFileSync(out,JSON.stringify(all,null,1));
