# ADR-0001: Observability, Traceability, and Dec 2026 Rendering Pipeline

- **Status:** Accepted (`v15.5.0`)
- **Context:** Across `v1.0.0 → v15.0.0`, automated unit/E2E suites stayed green while silent visual and packaging regressions accumulated: `tools/blender/remaster.py` had never been executed (5 of 6 NASA GLBs remained untextured, `cassini.glb` retained 306 primitives), Three.js r187 `DRACOLoader` leaked `1.31 MB` of redundant assets into `dist/assets/`, SwiftShader visual calibration masked lighting/MSAA defects, Act 04 exhibited 8 camera-angle rendering glitches, and KaTeX formulas clipped inside the `28dvh` inspector pane.

## Decision

1. **Traceable Scene Contracts (`src/content/sceneContracts.ts`):** Every act binds its narrative/scientific sources, required hero assets (`remastered` expectation), deterministic `storyBeats`, and numerical/visual `targetGates` into one checked-in contract.
2. **Runtime & DOM Observability Hook (`window.__EPHEMERIS_OBS__`):** `ObservatoryEngine` + `observability.ts` expose live render stats (`backend`, `glRenderer`, `isSoftwareRenderer`, `drawCalls`, `triangles`, `shadowMapEnabled`, `frameTimeMsAvg/P95`), asset provenance (`loadedModels`, `fallbackCount`), camera pose (`near`, `far`, `fov`), and DOM clarity metrics (`katexClippedCount`, `chartClippedCount`, `labelOverlapCount`, `hudViewportCoveragePct`).
3. **Zero-Waste Static Delivery (`<= 22 MB` GitHub Pages):** Strip redundant Three.js bundled Draco URLs in `vite.config.ts`, wire `MeshoptDecoder` + `KTX2` support alongside self-hosted `public/draco/`, and emit `dist/build-manifest.json` from `scripts/validate-assets.mjs`.
4. **Two-Phase Stack Progression:**
   - **`v16.0` (WebGL2 Production Realism):** Blender 4.5.18 LTS `OptiX` hero assets, Cascaded Shadow Maps (CSM) + Hillaire-style scattering/volumetrics in Act 03, complete spatial VFX rewrite of Act 04, and non-clipping editorial HUD with `camera.setViewOffset`.
   - **`v17.0` (Dec 2026 Frontier):** Incremental migration to Three.js `WebGPURenderer` + TSL (with automatic WebGL2 fallback), 64-bit Floating Origin, GPU Compute particle/isosurface passes, and `.spz` 3D Gaussian Splatting terrain.
