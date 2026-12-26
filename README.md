# EPHEMERIS · ЭФЕМЕРИДЫ · 星历

**English** · [Русский](README.ru.md) · [简体中文](README.zh-CN.md) · **Release `v36.84.0`**

Interactive 3D astrophysics observatory built around Liu Cixin's *Remembrance of Earth's Past* trilogy (*The Three-Body Problem*, *The Dark Forest*, *Death's End*) and Baoshu's authorized sequel *The Redemption of Time*. Explore real planetary ephemerides, gravitational chaos, relativistic astrophysics, and cosmology in one browser scene (EN / RU / 中文).

**[Open Live Observatory →](https://mmkolpakov.github.io/Geometry-System/)**

![Act 01 — Solar System & Light Speed](docs/images/red-coast-l1.png)

<details>
<summary>Showcase gallery — all 10 scenes, Tomoko narrator &amp; mobile layout (v36.84.0)</summary>

- **Act 02 — Three-Body Chaos:** ![Three Suns Chaos](docs/images/three-suns-l3.png)
- **Act 03 — Trisolaris Horizon:** ![Trisolaris Surface Sky](docs/images/surface-sky.png)
- **Act 04 — Doomsday Battle & Droplet:** ![Droplet and Fleet](docs/images/droplet-qcd.png)
- **Act 05 — Solar Neighborhood (Gaia):** ![Gaia Starfield](docs/images/dark-forest-gaia.png)
- **Act 06 — Relativistic Photoid & Time:** ![Photoid & Gargantua](docs/images/photoid-time.png)
- **Act 07 — Curvature, Warp & Cosmology:** ![Curvature & Physical Warp](docs/images/warp-2024.png)
- **Act 08 — 4D Slice & 2D Foil (中文):** ![Dual-Vector Foil Collapse](docs/images/dimensions-zh.png)
- **Act 09 — Pocket Universe 647:** ![Pocket Universe 647](docs/images/pocket-647.png)
- **Act 10 — Redemption of Time:** ![Penrose CCC Aeons](docs/images/redemption-ccc.png)
- **Tomoko Living Narrator (2.5D WebGL2 + Optical Recentering):** ![Tomoko Narrator](docs/images/tomoko-narrator.png)
- **Responsive Mobile Layout (360×780):** ![Mobile Quiet UI](docs/images/mobile-entry.png)

</details>

## 10 Interactive Scenes

Act 01 spans 1957–2420. Eight milestones take you from Sputnik-1 to the bunker cities. The date controls spacecraft visibility and Earth’s night lights. Short flights use extended display windows and illustrative orbital phases.

| # | Scene | Book Motif | Astrophysics & Models |
|---|-------|-----------|-----------------------|
| 01 | **Red Coast & Scale** | 1971 broadcast, Space Elevators, Bunker Cities, Pluto Museum | Generalized star-system presets (`Solar System`, `TRAPPIST-1`, `Alpha Centauri A+B`, `Kepler-186` & `ephemeris.star-system.v1` import), VSOP87 / DE440 orbits, Kirkwood asteroids, Trojans, Kuiper Belt, comets, NASA spacecraft (`Voyager 1/2`, `JWST`, `Parker`, `ISS`, `Tiangong`) |
| 02 | **Three Suns & Chaos** | Chaotic vs. stable Trisolaran eras | Symplectic Yoshida-4 vs. RK4 integration, 9 3D periodic presets (`Li & Liao 2025/2026`), Montgomery Shape Sphere $S^2$, Stone–Leigh decay |
| 03 | **Planet Sky** | Twin 5-gate Foucault colonnades, central Pyramid, Rehydration | Hillaire (2020) spherical-shell transmittance & multi-scattering atmosphere LUT, local tangent solar altitude & clock, Stefan–Boltzmann surface temperature |
| 04 | **Droplet & Strong Force** | Mirror probe vs. combined Solar Fleet | Liquid-mercury mirror shell reflecting Milky Way, Jupiter & localized 3D hull detonations, full Blender fleet & combat breach dynamics, inner-crust neutron-star nuclear pasta EOS |
| 05 | **Dark Forest (Gaia)** | 50 ly spell test & sophon entanglement limit | 18,657 real 3D Gaia + Hipparcos stars, 207 exoplanets, expanding 1936 radio sphere, No-Communication Theorem |
| 06 | **Photoid & Time** | Stellar strike & 12-day / 18.9M-year death-line gap | Relativistic kinetic unbinding ($E_k \ge U_\odot$), core-outward disruption with volumetric additive breakout plasma plume, dark-limb transiting exoplanet, Doppler-beamed Schwarzschild disk & SR+GR clock |
| 07 | **Curvature & Warp** | *Gravity* GW broadcast & curvature propulsion | Gauss–Bonnet sphere/saddle geometry, quadrupole $h_+$ waves, Bobrick–Martire–Fuchs (2024) physical warp, DESI 2025–26 + Euclid |
| 08 | **4D & 2D Foil** | *Blue Space* 4D ambush & Dual-Vector Foil | 4D → 3D hyperplane slicing (tesseract, 16-cell, 24-cell, Hopf $S^3$), orthogonal projection bounds, Eöt-Wash & GW170817 limits |
| 09 | **Pocket Universe #647** | The Returners' mass-return broadcast | Golden-hour pastoral clearing, Morris–Thorne traversable deep-space portal, critical cosmic density $\rho_c$ balance |
| 10 | **Redemption of Time** | 10D manifold & cosmic renewal | Fermat Calabi–Yau quintic compactification projection & Meissner–Penrose (2025) Conformal Cyclic Cosmology |

## Quiet UI & Three Reading Levels (Same 3D Scene)

- **Quiet Observatory Interface:** Full-bleed 3D canvas by default across desktop (`1440×900`), tablet (`1024×768`), and mobile (`360×780` / `390×844`), with unified drawers (**Console** `C` — clean full-height tablet sliders, zero eyebrow truncation, and a zero-dependency GPU-composited single-shot attention nudge suppressed under `prefers-reduced-motion` — and **Tomoko** `T`, with a circular full-bleed `44px` mobile portrait, always-visible mobile `50dvh` drawer footer, and `4:5` desktop frame) that smoothly re-center the 3D scene via camera frustum `viewOffset`, keyboard-accessible Saga Atlas (`M`), plus 3D Stereo (`SBS`, Dubois anaglyph) and WebXR viewing.
- **Basics (`1`):** Clear explanations without equations and hands-on controls accessible from middle school up.
- **Models (`2`):** Core physical laws rendered with KaTeX alongside interactive 2D phase, H–R, and expansion plots.
- **Research (`3`):** Numerical diagnostics, conservation drift telemetry, 2024–2026 papers (`arXiv`), and CSV export.

## Controls & Local Development

- **Camera:** Drag to orbit, scroll/pinch to zoom (optical telescope zoom on Trisolaris sky), click any body to fly to it.
- **Shortcuts:** `←` / `→` switch scene · `1` / `2` / `3` depth · `C` Simulation Console · `T` Tomoko narrator · `M` Saga Map & Story Beats · `H` or `P` clean presentation mode & 4K PNG capture · `F` browser fullscreen · `Esc` close dialog / exit 3D stereo.

```bash
npm install
npm run dev
npm run build
npm test
npm run audit:matrix
npm run audit:voices
npm run update:readme-shots
```

- **Quality Matrices:** [Test & Verification Matrix](docs/TEST_MATRIX.md) · [UX/UI Matrix](docs/UX_UI_MATRIX.md) (validated via `npm run audit:matrix`, Vitest, and Playwright E2E/visual suites).

Built with React, TypeScript, Three.js WebGL2 (`AgXToneMapping`, 66 compiled GLSL shader pairs including volumetric additive Photoid breakout plasma, Hapke regolith BRDF, Hillaire 2020 atmosphere LUT, progressive 6-step WebGPU compute capability gate via `?gpu=`), KaTeX, the interactive **Tomoko** narrator (real-time WebGL2 2.5D living portrait with 30 studio-mastered 48 kHz Ogg Opus voice lines across RU / EN / 中文 via local Apache-2.0 `Qwen3-TTS-12Hz-1.7B-Base`, `985.07 KiB` total, audited by `npm run audit:voices`), 7 industry-standard configuration importers (`CCSDS OMM`, `NORAD 3LE/TLE`, `REBOUND`, `Gaia/IVOA`, `CPL`, `MissionPackV1`, `StarSystemV1`), and 9 studio-mastered `-14 LUFS` Ogg Opus concert tracks (including Wave 5 icy deep-space C-minor `droplet-menace.ogg` and contemplative 96 BPM `kino-pulse.ogg`). Astronomical data via NASA SDO/HMI, NASA/JPL Horizons, ESA Gaia, NASA Exoplanet Archive, and CelesTrak.

**License & Co-Authorship:** Code is licensed under [**GNU AGPL-3.0-or-later** with Section 7 Mandatory Co-Author Attribution](LICENSE); original 3D models, soundtrack, and curated libraries are licensed under [**CC BY-SA 4.0**](LICENSE-ASSETS.md). All forks, derivative works, and deployments must retain [NOTICE](NOTICE) and credit Co-Authors **Maksim Maksimovich Kolpakov** (Scientific Programming Centre, MIPT, Dolgoprudny) and **Fedor Maksimovich Kolpakov** (Physics and Mathematics Lyceum No. 5, Dolgoprudny).
