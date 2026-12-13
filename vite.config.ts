import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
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
