import { defineConfig } from "vite";
import { resolve } from "node:path";
export default defineConfig({build:{ssr:resolve(import.meta.dirname,"server/index.ts"),outDir:"dist/server",emptyOutDir:true,rollupOptions:{output:{entryFileNames:"server.js"}}}});
