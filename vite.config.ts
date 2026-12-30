import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

function katexWoff2OnlyPlugin(): Plugin {
  return {
    name: "katex-woff2-only",
    enforce: "pre",
    transform(code, id) {
      const cleanId = id.split("?")[0];
      if (!/katex.*\.css$/.test(cleanId)) return null;
      let out = code.replace(
        /,\s*url\([^)]+\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g,
        "",
      );
      // Strip unused KaTeX font families (0 uses of \mathfrak, \mathscr, \mathsf, \mathtt, bold \mathcal)
      out = out.replace(
        /@font-face\s*\{[^}]*KaTeX_(?:Fraktur|SansSerif|Typewriter|Script|Caligraphic-Bold)[^}]*\}/g,
        "",
      );
      return {
        code: out,
        map: null,
      };
    },
  };
}

function stripThreeBundledDracoPlugin(): Plugin {
  return {
    name: "strip-three-bundled-draco",
    enforce: "pre",
    transform(code, id) {
      const cleanId = id.split("?")[0].replace(/\\/g, "/");
      if (!/node_modules\/three\/examples\/jsm\/loaders\/DRACOLoader\.js$/.test(cleanId)) {
        return null;
      }
      return {
        code: code.replace(
          /new URL\(\s*['"]\.\.\/libs\/draco\/[^'"]+['"]\s*,\s*import\.meta\.url\s*\)\.toString\(\)/g,
          '""',
        ),
        map: null,
      };
    },
  };
}

export default defineConfig({
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [stripThreeBundledDracoPlugin(), katexWoff2OnlyPlugin(), react(), tailwindcss()],
  server: { host: "0.0.0.0", port: 3000 },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "three-core",
              test: /node_modules\/three\/build\//,
              priority: 25,
            },
            {
              name: "three-addons",
              test: /node_modules\/three\/examples\/jsm\/(?!loaders\/|libs\/)/,
              priority: 20,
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
              test: /node_modules\/astronomy-engine\//,
              priority: 15,
            },
            {
              name: "content-i18n",
              test: /src\/content\/(?!canonVsReality\.ts$|classroomMissions\.ts$|sagaAtlasData\.ts$|acts\.ts$|sagaActsExtra\.ts$|sceneContracts\.ts$|tomokoGuide\.ts$)/,
              priority: 12,
            },
            {
              name: "cosmic-audio",
              test: /src\/engine\/(cosmicAudio|audio\/)/,
              priority: 11,
            },
            {
              name: "materialRegistry",
              test: /src\/engine\/shaders\/materialRegistry\.ts$/,
              priority: 14,
            },
          ],
        },
      },
    },
  },
});
