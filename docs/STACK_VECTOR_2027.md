# Ephemeris Stack Vector 2026 → 2027 (ADR)

**Status:** Accepted (`v24.0.0`, December 2026)  
**Review Panel:** Internal Research Auditor, GPT-6.3 Astra (`xhigh` vision + repo audit), Claude Fable 5.2, DeepSeek V4.1 Flash.

## 1. Delivered in `v24.0.0`

### Dependency Modernization & Lockfile Hygiene
- **Core UI & Bundler:** `react` / `react-dom` `^19.3.1`, `@types/react` `^19.3.4`, `vite` `8.4.4`, `@vitejs/plugin-react` `6.3.1`, `vitest` `5.1.2`.
- **TypeScript:** Upgraded to **TypeScript `7.1.2`** (Go-native `tsc`), keeping `tsconfig.app.json` and `tsconfig.node.json` on strict ESNext/bundler defaults (`strict: true`, `exactOptionalPropertyTypes: true`, explicit `types`).
- **Icons (`lucide-react@1.94.0`):** Migrated the 3 removed v0.x icon exports (`HelpCircle` → `CircleQuestionMark`, `BarChart3` → `ChartColumn`, `Music` → `AudioLines`).
- **Runtime Alignment:** `@types/node` kept strictly on `^22.20.8` matching Node `v22.24.0` LTS (holding `26.x`).
- **Browser QA:** `@playwright/test@1.66.1` + `@axe-core/playwright@^4.14.1` synced with Playwright Chromium rev `1260`, plus `expect: { timeout: 12_000 }` for software WebGL CI.
- **Unchanged (already latest):** `three` / `@types/three` `0.187.0`, `tailwindcss` / `@tailwindcss/vite` `4.3.5`, `zustand` `5.1.0`, `katex` `0.19.1`, `astronomy-engine` `2.1.19`.
- **Lockfile:** Regenerated `package-lock.json` root version (fixing stale `15.0.0` metadata).

### Asset & Runtime Improvements
- **Earth Texture Budget Win:** Converted `public/textures/earth.png` (`1.5 MB`) → `public/textures/earth.webp` (`246 KB`, `2048×1024`, libwebp q92) saving **`~1.25 MB`** in `dist/`.
- **Zero-Flake E2E & Instant HUD:** Converted the 9 lightweight `ActControls` panels in `src/ui/acts/actRegistry.tsx` from `React.lazy()` to static imports (eliminating Suspense races on act switch while keeping 3D `SCENE_LOADERS` code-split).
- **Act 04 Main-Thread Relief:** Downsampled software `hullPBR` trim sheet (`512px` → `128px` on SwiftShader) and skipped blocking 6-face `CubeCamera` + `PMREMGenerator` updates on software WebGL (deferring HW initial capture by 2 frames).
- **Act 04 Visual Upgrade:** Replaced `MeshStandardMaterial` on Jupiter (`DropletQCDScene.ts`) with the atmospheric `PLANET_BESPOKE_FRAGMENT` shader (zonal bands, limb scatter, soft terminator) and added seeded per-instance alloy tint variation across all `180` near-fleet + `1,820` far-fleet hulls (`setColorAt`, 0 extra draw calls).

## 2. Why WebGL2 + `EffectComposer` + WebP + Draco Stays the `v24.0.0` Baseline
1. **Single Render Path = Lowest Maintenance:** Running dual WebGPU + WebGL2 shaders doubles QA and regression risk before visual parity is proven. Keeping WebGL2 + `EffectComposer` preserves deterministic SwiftShader Playwright CI and guarantees 100% browser reach.
2. **Highest Quality per MB:** Rebuilding shaders, lighting, AO, and asset PBR maps yields far higher visual ROI than swapping `EffectComposer` for `pmndrs/postprocessing` or duplicating Draco + Meshopt / WebP + KTX2 decoders inside the `22.00 MB` GitHub Pages budget.

## 3. `v25.0.0` Frontier Quality-Leap Roadmap
1. **Blender 4.5.18 LTS AAA PBR Remaster:** Bake procedural hull-panel Albedo + ORM (AO/Roughness/Metallic) + Tangent Normal maps (`1024px` hero / `512px` secondary) across all 9 CAD ships/stations, and remaster untextured NASA models (`iss.glb`, `jwst.glb`, `voyager.glb`, `juno.glb`) while swapping Earth clouds/lights and Saturn (`720×360` → `2048×1024`) to real NASA imagery.
2. **True HDR Space IBL & Hero Self-Shadowing:** Replace 8-bit sRGB `milkyway-2020.webp` PMREM with a compact baked `.hdr`/`.exr` space IBL (`>10.0` solar/nebula specular peaks) and enable selective self-shadowing (`PCFSoftShadowMap`) + `LUTPass` filmic grade on close-up scenes.
3. **Selective `KTX2 / BasisU` GPU Textures:** Introduce `KTX2Loader` (UASTC for normals/ORM, ETC1S for large low-frequency albedo) after updating `scripts/validate-assets.mjs` — cutting VRAM usage 4–8× without duplicating WebP copies.
4. **Progressive `WebGPURenderer` + TSL Flagship Path:** Add an opt-in `three/webgpu` + TSL backend (`GTAONode`, `GodraysNode` replacing Act 03 billboard haze, `TAAUNode`, and compute-driven fleet/debris simulation) behind runtime capability detection, validated against WebGL2 golden captures while SwiftShader CI remains on the WebGL2 reference path.
