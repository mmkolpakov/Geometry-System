# Kontur · Контур · 界线 (v4.0)

**English** · [Русский](README.ru.md) · [简体中文](README.zh-CN.md)

**EN:** Client-side 3D astrophysical observatory interwoven with the four-book *Three-Body* saga (Three.js HDR pipeline, real NASA GLB models, synchronous Web Audio synthesizer, and Web Worker dynamics).  
**RU:** Клиентская 3D-обсерватория астрофизики и космологии по мотивам тетралогии «Задача трёх тел» (HDR-конвейер Three.js, модели NASA GLB, процедурный синтезатор Web Audio и расчёты в Web Worker).  
**ZH:** 基于 Three.js HDR 管线、NASA 官方 GLB 三维模型、程序化 Web Audio 合成器与 Web Worker 的纯前端三维天体物理与宇宙学观测站。

[Live Observatory (GitHub Pages)](https://mmkolpakov.github.io/Geometry-System/) · [Design & Scientific Contract](DESIGN_CONTRACT.md) · [Mathematical Models](docs/models.md)

---

## Architecture & Visual Pipeline (v4.0)

- **10 Modular `ISceneController` Scenes & Asset Registry:** Every act runs as an isolated controller under `src/engine/scenes/` backed by a central `EngineAssetRegistry` and a thin `438`-line `ObservatoryEngine`.
- **Official NASA 3D `.glb` Spacecraft + Trim-Sheet PBR Fleet:** Act 01 loads normalized NASA 3D Resources models (`iss.glb`, `jwst.glb`, `voyager.glb`, `cassini.glb`, `juno.glb`, `parker.glb`) merged cleanly with procedurally framed detail; Act 04 pairs a throttled live `THREE.CubeCamera` (`WebGLCubeRenderTarget`) reflection on the mirror Droplet with multi-part dreadnought hulls textured by generated metallic trim-sheets.
- **Volumetric 3D Geometry:** Geodesic triangles use real `TubeGeometry` ribbons (`Curvature` Act 07), and the 4D tesseract (`Dimensions` Act 08) uses instanced metallic cylindrical struts rather than hairline 1px primitives.
- **Synchronous Web Audio Synthesizer:** Unlocks synchronously from the user gesture via exported singleton `cosmicAudio` across three motif families (*Solaris 80s*, *Kino Post-Punk Pulse*, *Interstellar Organ*), cleanly frees graph nodes on voice end, and exposes real-time `AnalyserNode` telemetry via `window.__konturAudioDiag()`.
- **Design System & Slim Bundle:** Built on Tailwind v4 semantic `@theme` tokens (`#05070c` obsidian canvas), modular `src/ui/acts/` controls, strict `tsconfig.app.json` + `tsconfig.node.json` checks, lazy-loaded `.woff2`-only KaTeX (`L1` ships 0 bytes of KaTeX), and separate `three-core` / `three-addons` vendor chunks.

---

## Progressive Depth (`L1` / `L2` / `L3`)

Every one of the 10 acts shares the same live 3D scene while switching explanation density and telemetry:

- **`Basics` (Grade 8):** Formula-free manipulation of solar scale, three-body perturbations, free-look three-sun horizon climate, Droplet vs. nuclear pasta phases, and cosmic mass balance.
- **`Models` (High School / Undergrad):** KaTeX equations for Newtonian gravity, radiative equilibrium, Schwarzschild dilation, Gauss–Bonnet curvature, Morris–Thorne wormholes, plus linked 2D Gaia Hertzsprung–Russell and Friedmann plots.
- **`Research` (Dec 2026 Frontier):** Symplectic **Yoshida-4** vs **RK4** at equal force-evaluation cost, Poincaré sections, **Stone–Leigh–Kol–Ginat–Perets** 160-run chaotic decay statistics against $f(e) = 2e$, **Gaia DR3/Hipparcos** 3D starfield & **NASA Exoplanet Archive** hosts, **JWST MIRI Alpha Centauri A (C1/S1)** context, relativistic QCD nuclear pasta EOS, **Bobrick–Martire–Fuchs (2024, `arXiv:2405.02709`)** physical warp bubble, **DESI 2025–2026 ($w_0, w_a$) + ESA Euclid** 2nd-order Friedmann RK4 integrator, **LVK GWTC-5.0 / LISA** strain benchmarks, exact **Quantum No-Communication** partial trace, **Meissner & Penrose (2025, `arXiv:2503.24263`)** Conformal Cyclic Cosmology, and CSV export.

---

## Inside the Observatory (v4.0)

<img src="docs/images/red-coast-l1.png" alt="Act 01: Solar System in Real 2026 Epoch with ISS, JWST, Europa Clipper, and Deep-Space Probes" width="860">

*Act 01 (`L1`, RU): Live VSOP87 orbits populated with official NASA GLB spacecraft (`ISS`, `JWST`, `Voyager 1/2`, `New Horizons`, `Europa Clipper`), Main & Kuiper asteroid belts, and epoch switches.*

<img src="docs/images/three-suns-l3.png" alt="Act 02: 3D chaotic three-body system with correlated gravitational potential wells, Yoshida-4 drift, and Poincare section" width="860">

*Act 02 (`L3`, EN): Three blackbody suns above correlated 3D gravitational potential wells $\Phi(x,z)$, with Yoshida-4 vs RK4 telemetry, Poincaré section, and Stone–Leigh decay statistics.*

<img src="docs/images/surface-sky.png" alt="Act 03: Trisolaris surface horizon with three sunlit blackbody stars above mountainous basin" width="860">

*Act 03 (`L1`, RU): Three directional suns rising above the Trisolaris basin, reflective crater lake, and multi-tier Foucault pendulum ziggurat under live Stefan–Boltzmann equilibrium.*

<img src="docs/images/droplet-qcd.png" alt="Act 04: Strong-interaction CubeCamera mirror Droplet, PBR dreadnought fleet, and neutron-star QCD nuclear pasta" width="860">

*Act 04 (`L2`, RU): Live `CubeCamera` mirror Droplet reflecting Jupiter's amber banded limb and starfield alongside trim-sheet PBR Stellar Dreadnoughts and inner-crust QCD Nuclear Pasta phases.*

<img src="docs/images/dark-forest-gaia.png" alt="Act 05: 18,657 Gaia 3D stars, expanding Radio Sphere, and linked 2D Hertzsprung-Russell diagram" width="860">

*Act 05 (`L2`, EN): 18,657 real 3D Gaia/Hipparcos stars, click-to-fly-to landmarks, expanding 1936–2026 Radio Sphere, and linked 2D Hertzsprung–Russell diagram.*

<img src="docs/images/photoid-time.png" alt="Act 06: Relativistic photoid coronal wake, Gargantua Doppler accretion disk, and SR/GR clock" width="860">

*Act 06 (`L2`, EN): Relativistic photoid aberration cone ($1/\gamma$) and unbinding dynamics alongside a Doppler-beamed Schwarzschild accretion disk and combined SR + GR time-dilation clock.*

<img src="docs/images/warp-2024.png" alt="Act 07: Bobrick-Martire-Fuchs 2024 physical warp bubble metric and DESI 2026 cosmology" width="860">

*Act 07 (`L3`, EN): 3D warp-drive contraction/expansion shell comparing Bobrick–Martire–Fuchs (2024) positive-energy solutions against FTL NEC violation, plus DESI/Euclid cosmology and LVK/LISA strain.*

<img src="docs/images/pocket-647.png" alt="Act 09: Morris-Thorne wormhole throat with gravitational-lens orb coupled to Friedmann mass ledger" width="860">

*Act 09 (`L2`, RU): Morris–Thorne wormhole throat and spherical lens portal for Pocket Universe 647 wired directly to the Friedmann recollapse threshold.*

<img src="docs/images/redemption-ccc.png" alt="Act 10: 10D Calabi-Yau quintic projection and Meissner-Penrose 2025 Conformal Cyclic Cosmology in Simplified Chinese" width="860">

*Act 10 (`L3`, 简体中文 · Book IV): Parametric Calabi–Yau quintic projection ($z_1^5 + z_2^5 = 1$) and Meissner–Penrose (2025) Conformal Cyclic Cosmology aeon crossover.*

---

## Ten Acts Across Four Books

| Act | Book | Physics & Interactive Models | Tag |
| --- | --- | --- | --- |
| **01. Red Coast & Scale** | I–III | Live VSOP87 Solar System with NASA maps for planets, moons & Pluto, Main & Kuiper belts, **Dec 2026 NORAD/CelesTrak & JPL Horizons** orbitals (`ISS` GLB, `Tiangong`, `Arktika-M`, `GLONASS`, `Starlink`, `JWST` GLB, `Starman`, `Europa Clipper`/`Juno` GLB, `Voyager 1/2` GLB, `New Horizons`/`Cassini` GLB), plus **Crisis & Bunker Era** toggles | Verified Physics |
| **02. Three Suns & Chaos** | I | 3D N-body Worker (Chaotic, Alpha Cen A/B/Proxima + JWST C1/S1, Figure-Eight, Lagrange, Moth I Class I.A.2), correlated $\Phi(x,z)$, Yoshida-4 vs RK4, twin $\Delta v_x$, Poincaré section, Stone–Leigh ensemble | Science Frontier · 2026 |
| **03. Planetary Surface Sky** | I | Free-look sky camera framing all 3 suns above PBR basalt ridges, rippled basin lake & tiered Foucault pendulum ziggurat; live Stefan–Boltzmann $T_{\text{eq}}$ | Verified Physics |
| **04. Droplet & Dense QCD** | II | Live `CubeCamera` mirror Droplet + curved Jupiter limb + trim-sheet PBR Dreadnoughts & 180-ship fleet, plus perforated **Nuclear Pasta** & $P_F$ | Science Frontier · 2026 |
| **05. Solar Neighborhood & Dark Forest** | II | 18,657 Gaia/Hipparcos stars, 207 NASA exoplanets, 1936–2100 Radio Sphere, linked **Gaia H–R diagram**, $2d/c$ latency & Quantum No-Communication partial trace | Science Frontier · 2026 |
| **06. Relativistic Photoid & Time** | III | Cherenkov wake, visual stellar & planetary system unbinding ($E_k \ge U_\odot$), geodesic ray-marched Schwarzschild Gargantua disk & photon ring + SR/GR clock | Verified Physics |
| **07. Curvature, Warp (2024), GW & Cosmology** | II–III | Continuous $K \in [-1, +1]$ surface closing to full $S^2$ with volumetric `TubeGeometry` geodesics, **Bobrick–Martire–Fuchs (2024)** warp metric, $h_+$, LVK GWTC-5.0 / LISA, Friedmann RK4 integrator | Science Frontier · 2026 |
| **08. 4D Fragment & 2D Foil** | III | Instanced metallic 4D tesseract struts, 4-sphere slice $r(w_0)$, 3D → 2D projection sweep, QFT false vacuum decay & AdS/CFT holography parallels | Narrative Bridge |
| **09. Pocket Universe 647** | III–IV | **Morris–Thorne wormhole throat** + gravitational portal wired live into the cosmic recollapse threshold | Narrative Bridge |
| **10. Redemption of Time: 10D & CCC** | IV (Baoshu) | **Calabi–Yau quintic** ($z_1^5+z_2^5=1$) & **Meissner–Penrose (2025)** CCC entropy evolution | Book IV · Science Bridge |

---

## Controls & Local Development

- `←` / `→` — switch acts · `M` — Saga Map · `1` / `2` / `3` — `L1` / `L2` / `L3` · `H` — clean Presentation Mode · click any planet or landmark star in 3D to fly there.

```sh
git clone https://github.com/mmkolpakov/Geometry-System.git
cd Geometry-System
npm ci
npm run dev           # Local server at http://localhost:3000
npm run bake:data     # Refresh Gaia / NASA Exoplanet Archive / JPL Horizons catalogs
npm run bake:orbitals # Refresh CelesTrak GP (ISS/Tiangong/GLONASS/Starlink) & Horizons probes
npm run check         # TypeScript (app + node) + 48 Vitest tests + Vite build + 6 Playwright E2E
```

Static output (`dist/`) deploys automatically to **GitHub Pages** ([deploy.yml](.github/workflows/deploy.yml)) and works out of the box on **Cloudflare Pages** (`npm run build`, output `dist`).

## License & Credits

MIT License ([LICENSE](LICENSE)). NASA textures, 3D GLB resources, and third-party notices: [public/textures/CREDITS.txt](public/textures/CREDITS.txt), [public/models/CREDITS.txt](public/models/CREDITS.txt), [public/THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt).
