import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
  version: string;
};

// The details panel alone (src/embed.ts), as one script another page puts inline.
export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  build: {
    target: "es2022",
    outDir: "dist-embed",
    emptyOutDir: true,
    lib: { entry: "src/embed.ts", name: "McpMediaDetailsBundle", formats: ["iife"], fileName: () => "details.js" },
  },
});
