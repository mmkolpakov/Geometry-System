# EPHEMERIS · ЭФЕМЕРИДЫ · 星历

**English** · [Русский](README.ru.md) · [简体中文](README.zh-CN.md) · **Release `v36.95.0`**

Interactive 3D astrophysics observatory built around Liu Cixin's *Remembrance of Earth's Past* trilogy (*The Three-Body Problem*, *The Dark Forest*, *Death's End*) and Baoshu's authorized sequel *The Redemption of Time*. Explore real planetary ephemerides, gravitational chaos, relativistic astrophysics, and cosmology in one browser scene (EN / RU / 中文).

**[Open Live Observatory →](https://mmkolpakov.github.io/Geometry-System/)**

![Act 01 — Solar System & Light Speed](docs/images/red-coast-l1.png)

<details>
<summary>Showcase gallery — all 10 scenes, Tomoko narrator &amp; mobile layout (v36.95.0)</summary>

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

Act 01 spans 1957–2420 with day/hour-precision spaceflight ephemerides across 43 tracked entries (17 historical orbitals, 29 catalog-grounded vs GCAT/CelesTrak with `0` drift `< 1 min`), exact-flight reachability on integer Year Slider milestones, honest commemorative window badges, `endIso` & lifecycle notes, and NASA's March 2026 Artemis restructuring. First-principles camera-optics scaling ($\theta_{\text{true}} = 2 \arctan(R_{\text{km}} / D_{\text{km}})$) runs uniformly across `solar-j2000`, `trappist-1`, `alpha-cen-ab`, and user imports.

| # | Scene | Book Motif | Astrophysics & Models |
|---|-------|-----------|-----------------------|
| 01 | **Red Coast & Scale** | 1971 broadcast, Space Elevators, Bunker Cities, Pluto Museum | First-principles optical angular scaling ($\theta_{\text{true}} = 2\arctan(R/D)$) + single-draw Moffat–Airy PSF star-beacons across `Solar System`, `TRAPPIST-1`, `Alpha Centauri A+B`, `Kepler-186` & `ephemeris.star-system.v1`; VSOP87 / DE440 orbits, 2K NASA MODIS clouds & Black Marble city lights, `5772 K` solar $T_{\text{eff}}$, 43 day/hour-precision spacecraft (`halo_city_ring.glb`, remastered `ISS`, `JWST`, `Pluto Vault`, `Staircase Sail`, `Shuttle`, `Buran`, `Vostok-1`, `Mir`, `Voyager 1/2`, `Parker`, `Tiangong`) |
| 02 | **Three Suns & Chaos** | Chaotic vs. stable Trisolaran eras | Symplectic Yoshida-4 vs. RK4 integration, 9 3D periodic presets (`Li & Liao 2025/2026`), Montgomery Shape Sphere $S^2$, Stone–Leigh decay |
| 03 | **Planet Sky** | Megalithic Foucault pylons, ashlar Pyramid, Rehydration | Hillaire (2020) spherical-shell transmittance & multi-scattering atmosphere LUT, limb-darkened suns, local tangent solar altitude & clock, Stefan–Boltzmann surface temperature |
| 04 | **Droplet & Strong Force** | Mirror probe vs. combined Solar Fleet | Razor-sharp needle `droplet_strongforce.glb` reflecting Milky Way, Jupiter planetshine & localized 3D hull detonations, titanium armada & *Mantis* shuttle, inner-crust neutron-star nuclear pasta EOS |
| 05 | **Dark Forest (Gaia)** | 50 ly `187J3X1` spell timeline & sophon entanglement limit | 18,657 real 3D Gaia + Hipparcos stars (Alpha Cen `4.344 ly`, Proxima `4.2465 ly`), 207 exoplanets, expanding 1936 radio sphere, No-Communication Theorem |
| 06 | **Photoid & Time** | Stellar strike & 12-day / 18.9M-year death-line gap | Relativistic kinetic unbinding ($E_k \ge U_\odot$), core-outward volumetric additive breakout plasma plume, true `#000000` Kerr D-shadow + single photon ring, hollow SR+GR clock bezels |
| 07 | **Curvature & Warp** | *Gravity* GW broadcast, Death-Line wake & curvature drive | Curved-space Gauss–Bonnet triangle geometry, quadrupole $h_+$ waves, Bobrick–Martire–Fuchs (2024) physical warp, seamless Death-Line wake, DESI 2025–26 (incl. Aguado 2026 DESI 1917, `arXiv:2612.29532`) + Euclid |
| 08 | **4D & 2D Foil** | *Blue Space* 4D ambush & Dual-Vector Foil | 4D → 3D hyperplane slicing (tesseract, 16-cell, 24-cell, Hopf $S^3$), 4D liquid-chrome Droplet, iridescent Foil, Van Gogh Jupiter/Saturn frescoes, Eöt-Wash & GW170817 limits |
| 09 | **Pocket Universe #647** | The Returners' mass-return broadcast | `512²` Cycles AO pastoral clearing (`pocket_universe_647.glb`), grounded garden bed, woodland copses, engraved Returners Obsidian Gate, Morris–Thorne portal & critical density $\rho_c$ balance |
| 10 | **Redemption of Time** | Book IV (*The Redemption of Time*) canon boundary, 10D manifold & renewal | Brass Calabi–Yau quintic astrolabe & crisp Meissner–Penrose (2025) Conformal Cyclic Cosmology Hawking rings |

## Quiet UI & Three Reading Levels (Same 3D Scene)

- **Quiet Observatory Interface:** Full-bleed 3D canvas by default across desktop (`1440×900`), tablet (`1024×768`), and mobile (`360×780` / `390×844`), with unified drawers (**Console** `C` — clean full-height tablet sliders, zero eyebrow truncation, and a zero-dependency GPU-composited single-shot attention nudge suppressed under `prefers-reduced-motion` — and **Tomoko** `T`, with a circular full-bleed `44px` mobile portrait, always-visible mobile `50dvh` drawer footer, `4:5` desktop frame, and zero-jump `3.6 s` `min-dwell` caption scheduler reserving constant height in `QuietPostActionTray` for `0 px` vertical jitter) that smoothly re-center the 3D scene via camera frustum `viewOffset`, keyboard-accessible Saga Atlas (`M`), plus 3D Stereo (`SBS`, Dubois anaglyph) and WebXR viewing.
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

Built with React, TypeScript, Three.js WebGL2 (`AgXToneMapping`, **72/72** compiled GLSL shader pairs, **20/20** Draco+WebP GLBs scoring `100/100` avg across `68/95` primitives with `0` orphans, **26** offline bundled textures including 2K NASA MODIS `earth-clouds.webp` & Black Marble `earth-city-lights.webp`, progressive 6-step WebGPU compute capability gate via `?gpu=`, `dist = 20.44 MB <= 22.00 MB`, `44/44` Vitest files / `367/367` tests, `0` depcruise violations across `266` modules, `0/0` horizontally packed lines), KaTeX, the interactive **Tomoko** narrator (real-time WebGL2 2.5D living portrait with all 30/30 studio-mastered 48 kHz Ogg Opus voice lines across RU / EN / 中文 via local Apache-2.0 `Qwen3-TTS-12Hz-1.7B-Base` + merged Russian `U+0301` stress LoRA and calm contralto anchors, `1,085,229 B <= 1,100,000 B`, `30/30` V1/V2/V3 PASS via `npm run audit:voices` & `audit:voices-prosody`), 7 industry-standard configuration importers (`CCSDS OMM`, `NORAD 3LE/TLE`, `REBOUND`, `Gaia/IVOA`, `CPL`, `MissionPackV1`, `StarSystemV1`), and 9 studio-mastered (`-15.4` to `-14.1 LUFS`) Ogg Opus concert tracks (`7,054,508 B` / `6.73 MiB`, `1,065.7 s`, offline `ACE-Music-V1-Flash Q8_0`, `9/9 audit:concert --strict PASS`, `9/9` `A6` anti-beeper + `9/9` Meta Audiobox `O1` [mean `PC 5.28`, `CE 7.48`, `PQ 7.97`] + `9/9` local CED AudioSet `O2` + `9/9` `A5` arc PASS; `1/9` overall strict `A1–A6` masterwork diagnostic with `A1–A4` structural nuances tracked in [docs/MUSIC_BENCHMARK.md](docs/MUSIC_BENCHMARK.md)). Astronomical data via NASA SDO/HMI, NASA MODIS & Black Marble, NASA/JPL Horizons, ESA Gaia, NASA Exoplanet Archive, GCAT, and CelesTrak.

**License & Co-Authorship:** Code is licensed under [**GNU AGPL-3.0-or-later** with Section 7 Mandatory Co-Author Attribution](LICENSE); original 3D models, soundtrack, and curated libraries are licensed under [**CC BY-SA 4.0**](LICENSE-ASSETS.md). All forks, derivative works, and deployments must retain [NOTICE](NOTICE) and credit Co-Authors **Maksim Maksimovich Kolpakov** (Scientific Programming Centre, MIPT, Dolgoprudny) and **Fedor Maksimovich Kolpakov** (Physics and Mathematics Lyceum No. 5, Dolgoprudny).
