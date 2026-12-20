# Ephemeris — 10-Act Per-Screen Retro, Photorealism Review & December 2026 Scientific Accuracy Audit

> **Audit Date:** December 20, 2026  
> **Reference Corpus:** `docs/reference-library/INDEX.md` (`>= 100` verified photos, realistic simulations & peer-reviewed astrophysics/physics papers per act)  
> **Review Panel:** Independent Code & Visual Auditors (Acts 01–05 & Acts 06–10) + **GPT-6.3 Astra** + **DeepSeek V4.1 Flash**

---

## Master 10-Act Scorecard (Pre-Cycle 17 Baseline)

| Act | ID | Photorealism | 3D Fidelity | Dec 2026 Science | Book Canon | Key Blocker / Audit Verdict |
|---|---|---:|---:|---:|---:|---|
| **01** | `red-coast` | 6.5 / 10 | 5.5 / 10 | 7.5 / 10 | 6.5 / 10 | Faceted Parker orbit (uniform $\nu$); Voyager 1 geocentric vs. heliocentric 1 light-day wording; Bunker Era year offset (`2368` vs. `2399`). |
| **02** | `three-suns` | 5.5 / 10 | 5.0 / 10 | 8.5 / 10 | 7.5 / 10 | Textbook potential grid; `piano-trio-3d` uses Sitnikov plunge; Alpha Cen A S1 missing 2025 non-redetection caveat. |
| **03** | `surface-sky` | 5.5 / 10 | 6.0 / 10 | 7.0 / 10 | 7.0 / 10 | Terrain never frosts at `243 K`; `BoxGeometry` vault stubs; `26.1°` vs. `32°` lat mismatch; flux vs. tidal gravity for pendulums. |
| **04** | `droplet-qcd` | **5.5 / 10** | **5.0 / 10** | **6.5 / 10** | **6.0 / 10** | **#1 Target:** Clumped box/cyl fleet stubs in anti-canon wedge; Droplet scale & dark reflection; missing NICER 2024–2026 $R_{1.4}$ & GW170817 $\Lambda_{1.4}$; nuclear pasta cubic/coaster/cube stubs & cold-$Y_p$ vs. supernova-waffle conflation. |
| **05** | `dark-forest` | 6.5 / 10 | 5.0 / 10 | 7.5 / 10 | 7.0 / 10 | **Relativistic causality bug:** `187J3X1` (`49.5 ly`) triggered at `2070` (< `2114` min RTT, canon `~2194`); dead `lm.id === "proxima"` bug; `DX3906` missing `→` directional prefix. |
| **06** | `photoid-time` | 5.0 / 10 | 4.0 / 10 | 6.0 / 10 | 7.0 / 10 | Pure Schwarzschild ($a_*=0$); `uBetaMax` coupled to test clock `dilationRsRatio`; `pow(g, 2.75)` vs. Liouville $g^3$; unlit black-dot `doomedPlanetMesh`; unphysical degenerate remnant on G-star. |
| **07** | `geometry-cosmos` | 6.5 / 10 | 6.0 / 10 | 7.0 / 10 | 8.0 / 10 | Fuchs et al. 2024 WEC/NEC badge paired with Alcubierre 1994 dipole $\theta$; `Ωk = -0.00` signed-zero bug; bare sphere+torus GW binary. |
| **08** | `dimensions` | 7.0 / 10 | 5.5 / 10 | 8.0 / 10 | 8.5 / 10 | `pluto_vault_memorial.glb` larger than Pluto; Foil card slides to Sun instead of radial expansion; Hopf fibers rebuilt when paused; bare torus Tomb. |
| **09** | `pocket-universe` | 4.0 / 10 | 5.0 / 10 | 7.5 / 10 | 7.5 / 10 | `WORMHOLE_PORTAL_FRAGMENT` stretched Einstein ring into 1.57:1 vertical oval; low-poly icosphere canopies & oversized ecosphere. |
| **10** | `redemption-time` | 6.5 / 10 | 5.5 / 10 | 6.0 / 10 | 7.5 / 10 | Blue Earth inside Calabi–Yau; 5-arm pinwheel fake cosmic web; smooth entropy ramp-down; missing Hawking-points null controversy (Jow & Scott 2020) & JWST Cosmic Dawn (`JADES-GS-z14-0`/`MoM-z14`). |

---

## Detailed Per-Act Engineering Findings & Action Plan

### Act 01 — `red-coast` (Solar System, Ephemeris 2026 & Red Coast Radio)
- **Visual/Geometry:** Parker Solar Probe (`e = 0.881`) sampled uniformly in true anomaly $\nu$ (`SolarSatellitesController.ts:285-294`) produced a faceted polygonal arc near aphelion.
- **Science 2026:** Voyager 1 `>173.1 AU` on Nov 18, 2026 is geocentric; heliocentric distance on Dec 14, 2026 is `172.639 AU` (`23.93 lh`).
- **Actions:** Switch Parker orbit sampling to uniform eccentric anomaly $E$; clarify Voyager 1 geocentric vs. heliocentric light-day in locales.

### Act 02 — `three-suns` (Three-Body Problem, Chaos & Alpha Centauri)
- **Science 2026:** Exact Yoshida-4 vs. RK4, Montgomery Shape Sphere, Stone–Leigh statistics, and Li & Liao (2025/2026, `arXiv:2508.08568`). Needs explicit Aug 2024 / Feb–Apr 2025 non-redetection caveat for Alpha Cen A JWST candidate S1 (`arXiv:2508.03814`).

### Act 03 — `surface-sky` (Planetary Surface Sky, Extreme Climates & Pendulum Citadel)
- **Visual/Science:** Backlit Netflix/Tencent pyramid & monolith silhouette upgraded in `v33.3.0`; next priority is cryo-frost albedo below `255 K`, aligning observer latitude (`26.1°` vs. `32°`), and driving pendulum dynamics from true tidal gravity $\sum M_i/r_i^3$.

### Act 04 — `droplet-qcd` (Strong-Interaction Droplet, Jovian Fleet & Dense QCD Nuclear Pasta) — **PRIMARY CYCLE 17 OVERHAUL**
- **Fleet Stub Clump (`spacecraftModels.ts:286-600`, `DropletQCDScene.ts:365-410`):**
  - Old code built 180 near ships & 1,820 far ships from 4-primitive box/cylinder stubs packed wing-to-wing in a noisy speckled crescent (`4.3 × 21.2` units for 2,000 ships!).
  - **Overhaul:** Restore Liu Cixin's canonical **disciplined rectangular parade formation** arrayed with monumental empty-vacuum spacing across Jupiter's sunlit terminator; replace `fleetHulls` stub geometry with **instanced Cycles-baked Blender PBR warship geometry** extracted directly from our `100/100` hero GLBs (`0 KB` added to `dist/`); remove the crimson `fleetRads` placeholder planks; add acute-angle momentum-violating Droplet turns and realistic directional vacuum plasma venting.
- **Nuclear Pasta 3D & Dec 2026 Dense QCD (`NuclearPastaModule.ts`, `sagaPhysics.ts`, `sagaActsExtra.ts`):**
  - Replace simple-cubic gnocchi / 3×3 square spaghetti / flat perforated coasters / box-around-ball uniform core with **BCC Gnocchi**, **Hexagonal Spaghetti**, **Helicoidal-Ramp Lasagna** (Caplan & Horowitz), **Anti-Spaghetti (Bucatini) + Anti-Gnocchi (Swiss-cheese bubbles)**, and a **volumetric $npe\mu$ superfluid core** (plus `safePow` NaN guard!).
  - Update Dec 2026 science copy (RU/EN/ZH-CN) with exact **NICER 2024–2026 posteriors** (**PSR J0437−4715**: $M = 1.418 \pm 0.037\,M_\odot$, $R = 11.36 \pm 0.35\text{ km}$, Choudhury et al. 2024; **PSR J0740+6620**: $M \simeq 2.08\,M_\odot$, $R = 12.39 \pm 0.74\text{ km}$; **PSR J0614−3329**, Mauviard et al. 2025), **GW170817** ($\Lambda_{1.4} = 190^{+390}_{-120}$, no confirmed quark transition), exact **3.5 m decompression timescale** ($R/v_F \sim 3\times 10^{-8}\text{ s}$, causal floor $R/c \simeq 1.2\times 10^{-8}\text{ s}$ — NOT $10^{-23}\text{ s}$), cold NS crust $Y_p \approx 0.02\text{–}0.05$ vs. proto-NS waffle $Y_p \approx 0.30$, and explicit $\pm 20\text{–}30\%$ EOS model-dependence caveat.

### Act 05 — `dark-forest` (Gaia DR3/DR4 3D Star Catalog & Dark Forest)
- **Critical Causality Bug (`DarkForestScene.ts:454-489`, `DarkForestControls.tsx:53`):** `187J3X1` (`49.5 ly`) triggered destruction at `2070 CE` (violating $2 \times 49.5\text{ yr} = 99\text{ yr} \Rightarrow \ge 2114\text{ CE}$ minimum causal return, canon observation `~2194 CE`). Fix slider max to `2210`, enforce causal return `>= 2114` / canon `2194`, fix dead `lm.id === "proxima"` → `"proxima-cen"`, and add `→` directional prefix to `DX3906 · 286.5 ly`.

### Act 06 — `photoid-time` (Relativistic Photoid & Time Dilation)
- **Physics & Visual Fixes (`PhotoidTimeScene.ts`, `blackHole.ts`):** Fix Doppler beaming exponent to Liouville-exact $g^3$ (`pow(gFactor, 3.0)`), decouple accretion disk `uBetaMax` from test-clock `dilationRsRatio`, and add warm dayside + atmospheric rim fill on `doomedPlanetMesh` so it never reads as a flat black dot.

### Act 07 — `geometry-cosmos` (Curvature, Physical Warp 2024, GW & DESI 2026 Cosmology)
- **Fixes (`ScientificPlots.tsx`, `GeometryCosmosScene.ts`):** Eliminate signed `-0.00` on `Ωk`; distinguish the spherically symmetric Fuchs et al. (2024) positive-ADM shell ($|\beta| < 1$) cleanly from the Alcubierre (1994) NEC-violating dipole ($|\beta| \ge 1$).

### Act 08 — `dimensions` (4D Space Fragment, Dual-Vector Foil & Pluto Memorial Vault)
- **Fixes (`DimensionsScene.ts`):** Anchor `foilCard` at outer-system entry (`foilX = 4.45`) while `waveWorldR` expands radially; rescale `pluto_vault_memorial.glb` to a physically proportionate surface monument; cache Hopf fibration vertices when paused.

### Act 09 — `pocket-universe` (Mini-Universe 647 & Morris–Thorne Wormhole)
- **Fixes (`src/engine/shaders/cosmos.ts:169-227`):** Fix isotropic circular radial metric (`length(localOff.xy) / 0.185`) in `WORMHOLE_PORTAL_FRAGMENT` so the lensed Einstein photon ring is physically circular inside the rectangular obsidian Doorway (eliminating the 1.57:1 oval distortion).

### Act 10 — `redemption-time` (10D Calabi–Yau & Penrose CCC)
- **Fixes (`RedemptionCCCScene.ts`, `sagaPhysics.ts`, `sagaActsExtra.ts`):** Replace 5-arm pinwheel `cosmicWebPoints` with a 3D cellular Voronoi filament field; move Planet Blue (`DX3906`) clear of the Calabi–Yau interior; replace smooth linear entropy drop with discontinuous conformal-crossover reset; add Hawking-points empirical null controversy (Jow & Scott 2020), JWST Cosmic Dawn benchmarks (`JADES-GS-z14-0`, `MoM-z14`), and explicit 10D String vs. 4D CCC epistemic distinction.

---

## Reference Library Hygiene Action
- `scripts/build-reference-library.mjs` updated to apply strict astrophysics/physics domain filtering on CrossRef (`subject`/title relevance allowlist + biomedical/management blocklist) and exclude `HQ` press-briefing podium portraits from NASA Image Library results, ensuring **100% domain-pure, verified `>= 100` items per act**.
