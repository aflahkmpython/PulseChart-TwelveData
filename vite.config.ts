import { defineConfig, transformWithEsbuild, type Plugin } from "vite";
import { resolve } from "node:path";

/** Emits dist/lib/pulsechart.min.js beside the readable ES module (Vite does not whitespace-minify ES library output). */
function minifiedCopy(): Plugin {
  return {
    name: "pulsechart-minified-copy",
    apply: "build",
    async generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk" || !chunk.isEntry) continue;
        const result = await transformWithEsbuild(chunk.code, chunk.fileName, { minify: true, format: "esm", target: "es2022", legalComments: "none" });
        this.emitFile({ type: "asset", fileName: chunk.fileName.replace(/\.js$/, ".min.js"), source: result.code });
      }
    }
  };
}

export default defineConfig({
  plugins: [minifiedCopy()],
  build: {
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      name: "PulseChart",
      formats: ["es"],
      fileName: "pulsechart"
    },
    outDir: "dist/lib",
    emptyOutDir: true
  }
});
