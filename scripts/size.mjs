// Reproducible bundle measurement: byte counts of the built artifacts plus gzip level 9 of each.
import { readFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
const files = ["dist/lib/pulsechart.js", "dist/lib/pulsechart.min.js"];
for (const file of files) {
  if (!existsSync(file)) { console.error(`missing ${file}; run npm run build:lib`); process.exit(1); }
  const bytes = readFileSync(file);
  console.log(`${file}\t${bytes.length} B raw\t${gzipSync(bytes, { level: 9 }).length} B gzip-9`);
}
const min = readFileSync("dist/lib/pulsechart.min.js").length;
console.log(`minified target (< 50,000 B): ${min < 50_000 ? "MET" : "NOT MET"}`);
