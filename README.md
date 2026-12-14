# Kontur · Контур · 界线

**An interactive 3D astrophysical observatory interwoven with Liu Cixin’s *Remembrance of Earth’s Past* trilogy.**

One continuous full-viewport 3D cosmos (`100vw × 100vh`) built for **two audiences at once** through a live **Progressive Cognitive Layering (`L1` / `L2` / `L3`)** lens:

- **`L1 · Intuition` (Grade 8):** direct physical manipulation, light-travel time, planetary sky & Era climate, concise plain-language questions (≤ 65 words), zero intimidating formulas.
- **`L2 · Model` (High School / Undergrad):** explicit Newtonian/radiative/geometric equations rendered in KaTeX, perturbation $\Delta v_x$, velocity vectors, orbital scales, Friedmann expansion plots.
- **`L3 · Frontier` (MIPT / December 2026):** symplectic **Yoshida-4** vs non-symplectic **RK4** live energy-drift comparison, phase-space **Poincaré sections**, **Stone–Leigh–Kol–Ginat–Perets** chaotic 3-body decay ensemble vs $f(e) = 2e$, real **Gaia** 3D starfield & **NASA Exoplanet Archive** hosts, **JWST MIRI Alpha Centauri A (C1/S1)** context, **DESI 2025–2026 ($w_0, w_a$) + ESA Euclid**, **LVK GWTC-5.0 / LISA** quadrupole strain benchmarks, exact **Quantum No-Communication** partial-trace check, primary arXiv/NASA/ESA links, and CSV export.

Available in **Russian (`RU`), English (`EN`), and Simplified Chinese (`简体中文`)**.  
Runs **100% client-side at \$0/month** — zero backend, zero runtime API keys, zero tracking.

[Live Observatory (GitHub Pages)](https://mmkolpakov.github.io/Geometry-System/) · [Design & Scientific Contract](DESIGN_CONTRACT.md) · [Mathematical & Astrophysical Models](docs/models.md)

---

## Inside the Observatory (v2.0)

<img src="docs/images/red-coast-l1.png" alt="Act 01: Solar System ephemerides, real JPL Horizons Voyager 1/2 positions, and expanding light-speed pulse in Russian L1 Intuition mode" width="860">

*Act 01 (`L1 · Intuition`, RU): Real Solar System VSOP87 ephemerides, JPL Horizons positions of Voyager 1, Voyager 2 & New Horizons (Dec 14, 2026), and an expanding speed-of-light sphere.*

<img src="docs/images/three-suns-l3.png" alt="Act 02: 3D chaotic three-body system with twin ghost perturbation, Yoshida-4 energy drift, Poincare section, and KaTeX equations in English L3 Frontier mode" width="860">

*Act 02 (`L3 · Frontier`, EN): True 3D N-body simulation running in a Web Worker with twin-trajectory butterfly divergence, symplectic Yoshida-4 vs RK4 drift telemetry, Poincaré section, and Stone–Leigh decay ensemble.*

<img src="docs/images/surface-sky.png" alt="Act 03: Trisolaris planetary surface horizon with three suns and dynamic Stefan-Boltzmann atmospheric scattering" width="860">

*Act 03 (`L1 · Intuition`, RU): Descending onto the test planet's horizon — three suns arc across a physically shaded sky driven by live irradiance $F(t)$ and Stefan–Boltzmann equilibrium temperature $T_{\text{eq}}$.*

<img src="docs/images/dark-forest-gaia.png" alt="Act 04: Real 18,657-star 3D Gaia neighborhood with expanding Earth Radio Sphere and landmark stars" width="860">

*Act 04 (`L2 · Model`, EN): 18,657 real 3D stars with Planckian blackbody colors, 207 confirmed nearby exoplanets (< 15 pc), and Earth's expanding 1936–2026 radio sphere.*

<img src="docs/images/dimensions-zh.png" alt="Act 06: 4D tesseract projection and 4-sphere vault hyperslicing in Simplified Chinese" width="860">

*Act 06 (`L2 · Model`, 简体中文): Exact $\mathbb{R}^4 \to \mathbb{R}^3$ tesseract rotation, 4-sphere hyperplane vault slicing ($w_0$), and live 3D $\to$ 2D Solar System projection sweep.*

---

## Six Continuous Acts

| Act | Domain & Interactive Physics | Epistemic Layer |
| --- | --- | --- |
| **01. Red Coast & Scale** | Live VSOP87 Solar System, 1:1 physical scale toggle, real JPL Horizons Voyager 1/2 & New Horizons, expanding light-pulse $c$, Solar Gravitational Lens ($548\text{ AU}$) | Verified Physics |
| **02. Three Suns & Chaos** | 3D N-body Web Worker (Chaotic Triple, real Alpha Centauri A/B/Proxima mass ratios, Figure-Eight, Lagrange, Šuvakov–Dmitrašinović Butterfly I), Yoshida-4 vs RK4, twin $\Delta v_x$, Poincaré section, Stone–Leigh 160-run decay ensemble | Science Frontier · 2026 |
| **03. Planetary Surface Sky** | 3D horizon & atmospheric scattering driven by real-time 3-sun altitudes, flux $F = \sum L_i/r_i^2$, and Stefan–Boltzmann $T_{\text{eq}}$ (Frozen / Stable / Scorching Eras) | Verified Physics |
| **04. Solar Neighborhood & Dark Forest** | 18,657 real 3D stars (Gaia + Hipparcos bright-star supplementation), 207 NASA Exoplanet Archive planets (< 15 pc), Earth 1936–2100 Radio Sphere, relativistic game-theory latency $2d/c$, exact 2-qubit No-Communication partial trace | Science Frontier · 2026 |
| **05. Curvature, GW & Cosmology 2026** | Continuous 3D curvature manifold ($K \in [-1, +1]$) & Gauss–Bonnet geodesics, quadrupole $h_+$ gravitational-wave test ring, LVK GWTC-5.0 / LISA strain benchmarks, Friedmann CPL integrator (DESI $w_0$–$w_a$ & Euclid 2026) | Science Frontier · 2026 |
| **06. 4D Slice & 2D Projection** | Rotating 4D tesseract, 4-sphere vault hyperslice $r(w_0)=\sqrt{R^2-w_0^2}$, 3D $\to$ 2D Solar System projection sweep, contrasted strictly with QFT false vacuum decay, AdS/CFT holography & LVK extra-dimension bounds | Narrative Bridge |

---

## Architecture & Tech Stack (Dec 2026)

- **3D Engine & Shaders:** Three.js `0.187` with custom GLSL shaders (Gaia Airy-disk PSF starfield, limb-darkened plasma photospheres, volumetric Fresnel wave shells, physical 3-sun atmospheric sky dome) in a single full-bleed `ObservatoryEngine`.
- **Physics Worker:** Dedicated Web Worker (`src/workers/physics.worker.ts`) executing 3D symplectic Yoshida-4 / RK4 integration and Stone–Leigh statistical decay ensembles off the UI thread.
- **UI & State:** React 19 + TypeScript 5.8 + Tailwind CSS v4 + Zustand (zero-re-render 60fps 3D coupling + shareable URL state) + KaTeX + zero-asset procedural Web Audio synthesizer.
- **Build-Time Data Bake (`data-pipeline/bake_observatory_data.py`):** Fetches real public astronomical catalogs at build time (ESA Gaia DR4 / Caltech IRSA Gaia DR3 TAP, NASA Exoplanet Archive TAP, NASA/JPL Horizons API) into compact static files (`public/data/`, 532 KB total) — **zero runtime API latency, zero CORS failures, \$0/month hosting**.

---

## Local Development, Data Baking & Verification

Requires **Node.js 22.12+** (`.nvmrc`) and **Python 3.12+** (optional, for refreshing baked astronomical catalogs).

```sh
git clone https://github.com/mmkolpakov/Geometry-System.git
cd Geometry-System
npm ci
npm run dev
```

Refresh real Gaia / NASA Exoplanet Archive / JPL Horizons catalogs locally:

```sh
npm run bake:data
```

Run the full verification gate (TypeScript strict check, 51 Vitest physics & content tests, production Vite build, Playwright E2E):

```sh
npx playwright install chromium
npm run check
```

Keyboard shortcuts inside the observatory:
- `←` / `→` — switch acts
- `1` / `2` / `3` — switch depth lens (`L1 Intuition` / `L2 Model` / `L3 Frontier`)
- `H` — toggle clean Presentation Mode (for seminars and classroom projectors)

## Hosting (\$0/month)

The production bundle (`dist/`) is 100% static:
- **GitHub Pages:** automated via [.github/workflows/deploy.yml](.github/workflows/deploy.yml) on push to `main`.
- **Cloudflare Pages (recommended primary mirror, unlimited bandwidth):** connect this repo with build command `npm run build` and output directory `dist`.

## License & Credits

MIT License — see [LICENSE](LICENSE). Planetary maps and star credits are documented in [public/textures/CREDITS.txt](public/textures/CREDITS.txt) and [public/THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt).
