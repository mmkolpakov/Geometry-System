import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { host: "0.0.0.0", port: 3000 },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "three-addons",
              test: /node_modules\/three\/examples\//,
              priority: 20,
            },
            {
              name: "three-core",
              test: /node_modules\/three\//,
              priority: 10,
            },
            {
              name: "katex",
              test: /node_modules\/katex\//,
              priority: 15,
            },
            {
              name: "react-vendor",
              test: /node_modules\/(react|react-dom|scheduler|zustand)\//,
              priority: 15,
            },
            {
              name: "astro-math",
              test: /node_modules\/(astronomy-engine|d3-geo)\//,
              priority: 15,
            },
          ],
        },
      },
    },
  },
});
