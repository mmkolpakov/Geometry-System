import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { host: "0.0.0.0", port: 3000 },
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) return "three";
          if (id.includes("node_modules/katex")) return "katex";
          if (
            id.includes("node_modules/astronomy-engine") ||
            id.includes("node_modules/d3-geo") ||
            id.includes("node_modules/odex")
          ) {
            return "astro-math";
          }
          return undefined;
        },
      },
    },
  },
});
