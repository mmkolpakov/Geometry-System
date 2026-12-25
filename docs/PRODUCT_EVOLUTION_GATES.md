# Ephemeris — Product Evolution Architecture & Binary Verification Gates (P1–P12)

> **Foundational shift (from `v36.32.0` onward):** Stop iterative heuristic parameter tweaking and synthetic rubric optimization. Every release must close a concrete, falsifiable scientific, cinematic, transition, interaction, or musical defect verified against binary gates (`P1–P12`).

---

## 1. Five Proven Industry Benchmarks Projected onto Ephemeris

Each benchmark below reflects verified shipped capabilities in real production software and film scoring — projected onto concrete Ephemeris modules rather than vague aesthetic wishes.

| # | Proven Reference | Verified Production Capability | Concrete Ephemeris Projection |
| :--- | :--- | :--- | :--- |
| **1** | **NASA Eyes** (`eyes.nasa.gov`) | Single authoritative time-dependent simulation state driving trajectories, cameras, readouts, and telemetry without unit drift. | Single-source physics helpers (`computePhotoidImpactFromExponent`, shared snapshot metrics) consumed identically by `observatoryStore`, scene controllers, `CompactScaleReadout`, `audioSync`, and `getDiagnostics()` — zero duplicated exponent/unit math. |
| **2** | **SpaceEngine** (`spaceengine.org`) | Continuous multi-scale astronomy with explicit physical thresholds, honest model boundaries, and zero scale popping. | Clear scientific provenance separating established physics (`U_☉ = 3GM_☉²/5R_☉` uniform-sphere lower bound, SR/GR Schwarzschild clock dilation) from Liu Cixin's *Remembrance of Earth's Past* extrapolations (compact photoid hydrodynamic coupling, reduced-$c$ Death Line). |
| **3** | **Dune: Imperium Digital** | Disciplined spatial staging (`establish → inspect → intervene → consequence → contemplate`) with clean focus hierarchy instead of cluttered controls. | Quiet cinematic entry (`establish`) → single primary action CTA (`intervene`) that reliably triggers the advertised physical consequence → progressive `L1 → L2 → L3` depth reveal on demand. |
| **4** | **Lusion / Active Theory** | Subject-owned tracking cameras, clean screen-space scene cuts between unrelated worlds, and restrained camera breathing / pointer parallax. | Live subject-tracking reflection camera for moving targets (Act 04 Waterdrop mirror chase), hard camera snap under a 260 ms warm-obsidian cross-dissolve curtain between unrelated acts (zero flying through foreign pyramids/planets), and restrained breathing parallax paused during drag / `reduced-motion` / `testMode`. |
| **5** | **Hans Zimmer (*Interstellar*) + Alexey Rybnikov (*Большое космическое путешествие*, *Звёздный мальчик*) & Eduard Artemyev (*Через тернии к звёздам*, *Солярис*)** | Long-breath lyrical themes (Lydian `#4` & open quartal yearning), staggered solo-to-ensemble entrances, real silence/breath bars, and earned apex climaxes (32' cathedral pipe organ only at the peak). | Refactor `scripts/render_concert_tracks.py` from repetitive 2-bar tutti chord stacks into 16-bar melodic arcs with solo felt piano / solo cello openings, intentional breath rests, and earned cathedral organ apexes — verified by `scripts/audit_concert_tracks.py` (`LRA`, quiet floor, zero seam click, `dist <= 22.00 MB`). |

---

## 2. Binary Verification Gates (`P1–P12`)

Every gate evaluates strictly to **`PASS`**, **`FAIL`**, or **`NOT VERIFIED`** (blocking release for the affected capability). Subjective composite scores never override a failing binary gate.

### A. Scientific & Interaction Integrity

| Gate | Binary PASS Condition | Automated / Live Verification |
| :--- | :--- | :--- |
| **P1 — Physical Truth & Unit Parity** | All physics consumers share one unit-safe calculation (`kg`, `J`, `AU`, `rad`); diagnostics, HUD, audio, and renderer report identical derived values; sci-fi extrapolations are explicitly labeled. | Unit tests on `sagaPhysics.ts` & scene `getDiagnostics()` asserting exact agreement with analytical formulas. |
| **P2 — Action / Outcome Integrity** | Clicking every act's default primary CTA on a fresh load or re-entry reliably produces its promised physical outcome (e.g., Act 06 default photoid unbinds and destroys the star: `canUnbindSun === true`, `E_k / U_☉ >= 1.0`, stellar rupture + plasma shell + debris activate). Sub-critical outcomes remain available as explicit named presets. | Vitest behavioral simulation tests + Playwright E2E action replay + multi-frame contact sheet inspected via `read_file`. |
| **P3 — Subject Ownership** | Every tracking or inspection shot (`waterdrop-mirror`, planetary focus, etc.) keeps its declared hero subject inside the authored NDC safe-rect (`|x|, |y| <= 0.60`, `z in (-1, 1)`) across the entire live motion sequence — zero staring at empty void after the subject departs. | Multi-timestamp world-to-NDC projection tests across battle/motion waypoints + live PNG visual verification. |
| **P4 — Lifecycle Determinism** | Every act controller implements deterministic `onEnter()` resets so cold entry, repeated re-entry, and rapid Up/Down switching start cleanly at frame 0 without leaking stale debris, half-finished explosions, or drifted clocks. | All 10 scenes tested across cold entry + mid-cycle exit + re-entry asserting clean initial phase and zero stale state. |

### B. Cinematic & Rendering Integrity

| Gate | Binary PASS Condition | Automated / Live Verification |
| :--- | :--- | :--- |
| **P5 — Transition Isolation** | Switching between unrelated acts (`ArrowUp`/`ArrowDown`, `ArrowLeft`/`ArrowRight`, stepper, Saga Map) never interpolates the 3D camera across unrelated world coordinates; transitions execute as crisp screen-space cross-dissolve cuts (instant cut under `prefers-reduced-motion`). | Transition unit/E2E suite verifying immediate camera target/position snap on act change + zero foreign-act geometry intersection. |
| **P6 — Living Frame** | Every non-paused opening shot exhibits authored causal motion visible on frame 0 without user interaction (orbital motion, coronal flow, clouds, fleet/droplet progression, subtle camera breathing when not in `testMode` or `reduced-motion`). | Multi-timestamp frame delta audit (`t = 0s` vs `t = 2.5s`) + live PNG inspection. |
| **P7 — Light & Depth Legibility** | Every major shot maintains identifiable illumination, clear figure-ground separation, WCAG AAA/AA typography contrast, and unified Warm Obsidian & Champagne-Gold HUD chrome (no clashing legacy cyan modals). | Playwright axe-core accessibility audit + visual inspection of desktop (`1440×900`) and mobile (`360×780`) renders. |
| **P8 — Scale Credibility & VRAM Discipline** | Scale boundaries remain continuous without popping; 10-act tour respects bounded LRU scene residency (`MAX_RESIDENT_SCENES = 5`), zero per-frame `update()` heap allocations, zero GLSL ES undefined behavior, and `dist <= 22.00 MB`. | `npm run validate:assets`, LRU residency tests, hardware DRS checks, and strict-blind 2-family Disprover audit. |

### C. Meaning & Musical Integrity

| Gate | Binary PASS Condition | Automated / Live Verification |
| :--- | :--- | :--- |
| **P9 — L1 Immediate Comprehension** | A first-time visitor identifies the subject, active phenomenon, and single primary action within seconds without reading docs or hunting through nested drawers. | Quiet entry layout contract (`ux-ui-matrix.spec.ts`) + human/blind visual verification. |
| **P10 — L2/L3 Intellectual Depth** | Each act connects observable event → physical mechanism → cosmological/canon consequence, honestly flagging real astrophysics vs novel canon. | `canonVsReality.ts`, `sagaActsExtra.ts`, and `audit:matrix` localization parity checks (`ru` / `en` / `zh-CN`). |
| **P11 — Musical Authorship** | Flagship cues feature genuine multi-bar lyrical themes, staggered instrumentation (solo openings before tutti), intentional silence/breath passages, and single earned apexes rather than flat 2-bar chord loops. | Composition structure checks + `scripts/audit_concert_tracks.py` dynamic-range (`LRA >= 8 LU`), quiet-section ratio, and crest-factor gates. |
| **P12 — Acoustic & Transport Integrity** | All shipped `.ogg` concert tracks maintain consistent perceived loudness (`-16..-13 LUFS`), zero digital clipping (`peak < -0.5 dBFS`), zero loop-seam click (`|start - end| < 0.002`), and clean act-to-act crossfading without stuck voices. | Automated `scripts/audit_concert_tracks.py` + `npm run validate:assets` + Playwright Web Audio E2E checks. |

---

## 3. Five-Release Overnight Execution Roadmap (`v36.32.0` → `v36.36.0`)

| Release | Target Gates | Concrete Engineering Scope |
| :--- | :--- | :--- |
| **`v36.32.0`** | **P1, P2, P4** | Canonical Photoid strike default (`10^18 kg`, `14 nines` → `2.79× U_☉`, `canUnbindSun = true`), fix `PhotoidTimeScene.ts:875` unit bug, add Act 06 `onEnter()` reset, honest CTA & `(1 − 10⁻¹⁴) c` copy, explicit sub-critical (`0.028× U_☉`) educational preset, multi-frame destruction verification. |
| **`v36.33.0`** | **P3, P4, P6** | Live subject-locked `waterdrop-mirror` reflection chase camera in `DropletQCDScene` + `ObservatoryEngine` tracking moving `dropletGroup.position` & velocity tangent across the fleet (releasing cleanly on manual drag), 0 empty-void frames verified across 20 battle timestamps. |
| **`v36.34.0`** | **P4, P5** | Hard camera snap (`instantCamera = true`) under a 260 ms warm-obsidian screen-space cinema cross-dissolve curtain on act switches (`prefers-reduced-motion` → instant cut) + deterministic `onEnter()` resets across all 5 remaining scenes (`TripleSunsScene`, `DarkForestScene`, `PhotoidTimeScene`, `DimensionsScene`, `RedemptionCCCScene`). |
| **`v36.35.0`** | **P6, P7, P8** | Restrained breathing camera + pointer parallax with inertia in `cameraRig.ts` (auto-paused during drag / `testMode` / `reduced-motion`), unified Warm Obsidian & Champagne-Gold styling in secondary modals (`ObservatoryLabModal`, `HelpPopover`), and living-frame delta audit. |
| **`v36.36.0`** | **P11, P12** | Re-compose flagship concert suites in `scripts/render_concert_tracks.py` (long-breath Lydian/quartal melodies, solo piano/cello openings, real silence/breath bars, earned Temple Church 32' organ apexes), add `scripts/audit_concert_tracks.py`, re-render `.ogg` within `dist <= 22.00 MB`. |

---

## 4. Wave 2 Execution Roadmap (`v36.37.0` → `v36.39.0` — 4-Family Expanded Council Consensus)

| Release | Target Gates | Concrete Engineering Scope |
| :--- | :--- | :--- |
| **`v36.37.0`** | **P11, P12** | Real-ear DSP purity: kill 0.30 s (3.3 Hz) sustain-loop flutter in `render_note()`, remove robotic `-45c` nasal erhu, re-compose remaining 4 cues (`kino-pulse`, `vangelis-cosmos`, `glass-minimal`, `bunker-requiem`), fix Tomoko RU stress (`звезд+ы`, `э-о+нов`), enforce all 9/9 tracks in `audit:concert` & wire into `npm run check` / CI. |
| **`v36.38.0`** | **P2, P9, P10, P12** | Dune-Imperium live consequence staging & climax audio coupling: throttled `liveSimBridge` snapshots drive live unfolding physical consequence readouts inside `QuietStoryOverlay` (zero new panels, zero 60 Hz React churn) and phase-synchronized climax audio triggers in `audioSync.ts`. |
| **`v36.39.0`** | **P6, P9, P10** | Persistent Cosmic Memory ("Nightfall Sky Record"): shader/catalog-level persistent scars across acts (Red Coast Proxima return echo, Droplet fleet memorial wake, Photoid supernova remnant ring, Pocket 647 Ω closure fate in Act 10) — zero HUD bloat, deterministic `testMode` isolation & 1-click reset. |

---

## 5. Wave 3 Execution Roadmap (`v36.40.0` → `v36.41.0` — 4-Family Expanded Council Consensus)

| Release | Target Gates | Concrete Engineering Scope |
| :--- | :--- | :--- |
| **`v36.40.0`** | **P2, P9, P10, P12** | 30/30 real-ear voice tail purity (`scripts/build-tomoko-voices.py` soft tail trim + re-rendered `en/pocket-universe.mp3` & `en/dark-forest.mp3`), indivisible physics typography (`\u00A0` + `whitespace-nowrap` on hero highlights), and complete 10/10 live consequence staging (`three-suns`, `surface-sky`, `dark-forest`, `geometry-cosmos`, `redemption-time`) with Schmitt-trigger hysteresis, zero-alloc early exits, and monotonic audio cue latches. |
| **`v36.41.0`** | **P6, P7, P9, P10** | Durable versioned `localStorage` persistence for `cosmicMemory` (`ephemeris.cosmicMemory.v1`, Safari private-mode guarded, strictly bypassed in `testMode` before hydration), subtle non-interactive champagne-gold scar pips in `SagaMapOverlay`, and refreshed live visual documentation (`docs/images/*.png`). |
| **`v36.42.0`** | **P6, P7, P8** | Live mobile `360×780` defect closure: single-row post-action control bar with full unclamped Tomoko copy (reclaiming ~55 px of mobile 3D sky), wrapped Console story-beat pills & soft scroll-edge fade masks (eliminating mid-word pill clips and mid-letter scroll slices), plus Pocket 647 distant valley copse atmospheric blending. |
| **`v36.43.0`** | **P9, P10, P12** | Single-source-of-truth climax audio (`audioSync.ts` legacy duplicate tension-edge `braaam` triggers removed for Photoid/Foil so `liveConsequence` milestones drive exact physical SFX) and Act 10 CTA camera preset parity (`aeon-horizon` synced on *"Cross aeon boundary"*). |
| **`v36.44.0`** | **P6, P7** | Eliminated the last legacy `wireframe: true` material in the observatory (`TripleSunsScene.ts`): replaced Act 02 perturbed ghost-star cages with a separation-gated Fresnel spectral echo shader (`GLSL_SAFE_MATH`, zero coincident overlap at `t = 0`, zero per-frame allocations). |
| **`v36.45.0`** | **P1, P4, P6** | Fixed deep-linked/switched non-Solar Act 01 systems (`TRAPPIST-1`, `Alpha Centauri AB`, custom presets) staring into empty Solar-Earth space by framing `activeFrameConfig` in `SolarSystemScene.onEnter`; replaced hardcoded Solar director presets & epoch with dynamic `getEffectiveDirectorCameraPresets()` in `QuietStoryOverlay` + `ObservatoryEngine`; added breakpoint-exact mobile/tablet `Lab` (`sm:hidden`) & `Help` (`lg:hidden`) triggers inside `SettingsPopover`. |
| **`v36.46.0`** | **P4, P6, P8** | Added zero-alloc sunlit 3/4 terminator camera tracking (`SolarSystemScene.getTrackedTargetOffset`) so exoplanet habitable-zone views (`TRAPPIST-1 e`, `Alpha Cen A C1/S1`) always illuminate cleanly instead of night-side silhouettes; fixed `360px` mobile `zh-CN` brand/Tomoko topbar overlap (`HudTopBar.tsx` compact `星历` wordmark `< sm`); eliminated redundant distance truncation on Act 05 `187J3X1` landmark (`landmarks.json`) and raw `Ω_eff` underscore in Act 09 readout (`liveConsequence.ts`). |
| **`v36.47.0`** | **P2, P4, P8** | Fixed Act 01 Era switching (`RedCoastControls.tsx`) leaving the camera in empty black space by selecting & flying to the era hero body (`bunker-jupiter` / `space-elevator` / `earth`); eliminated 100% of `1280px` topbar mid-word title truncations (`HudTopBar.tsx` `shortNav` on `xl`, full `title` on `2xl+`); removed frame-lagged CSS transition desync on `ObservatoryLabModal` tabs; fixed stale left-panel wording and `Δv_x` underscore in `classroomMissions.ts`. |
| **`v36.48.0`** | **P4, P8** | Suppressed `QuietStoryOverlay` while `OnboardingTour` is active (`tourOpen`) and hardened the tour backdrop (`bg-[#0c0a08]/95`), eliminating desktop & mobile tour-vs-CTA text collisions; restored `shrink-0` on `HudTopBar` mobile brand wordmark (`11.5px`) so RU `ЭФЕМЕРИДЫ`, EN `EPHEMERIS`, and ZH-CN `星历` all render 100% untruncated with zero overlap at `360px`. |
| **`v36.49.0`** | **P8** | Fixed Act 07 EN/ZH-CN double-comparative hero headlines (`exceed > 180°` → `exceed 180°`, `超过 > 180°` → `超过 180°`) and Act 05 EN tautology (`crossed 90 ly across` → `swept 90 ly across`) in `canonManifest.ts`; refreshed live README showcase screenshots (`docs/images/warp-2024.png`, `dark-forest-gaia.png`, `three-suns-l3.png`, `mobile-entry.png`) directly from the live v36.49.0 build. |
| **`v36.50.0`** | **P1, P2, P8** | Upgraded `PhysicsTruthBar.tsx` to complete 10/10 live domain telemetry: fixed Act 05 Science Truth Bar showing only `1971` Red Coast radius (`55 ly`) by displaying both exact shells (`R₁₉₃₆ = 90 ly · R₁₉₇₁ = 55 ly`) with `Gaia DR3 + Hipparcos (≤130 ly)`, added dedicated live solver readouts for Acts 08 (`4D w` / `2D %`), 09 (`evaluatePocketMassLedger` `Ωeff`), and 10 (`evaluateCCCStage` `d` & `log₁₀S`), explicitly distinguished the 90 ly shell from the 130 ly star field across RU/EN/ZH-CN, and refreshed `docs/images/dark-forest-gaia.png`. |
| **`v36.51.0`** | **P1, P2, P6, P8** | Fixed Marsaglia/XOR hyperplane stripe collapse in `src/domain/random.ts` (`hashIndex` upgraded to Murmur3/SplitMix32 bit-avalanche finalizer across all 9 3D particle/field subsystems including Nuclear Pasta neutron gas, asteroid/Kuiper belts, procedural stars, cosmic web & debris); fixed Act 06 Black Hole mode so `Horizon proximity (rₛ/r)` is the primary visible slider and the static `Hovering clock (τ)` reflects true Schwarzschild GR `√(1 − rₛ/r)` (`0.806×` at `rₛ/r = 0.35`, not 7,000×-off `GR × SR`); gated Act 04's 3.5 m Droplet spec card to exterior mode so Nuclear Pasta immediately shows its live fm-scale phase; replaced Act 10 raw enum slugs in `PhysicsTruthBar.tsx` with `Calabi–Yau α=… rad` / `M⁴×CY₆ Lattice` / `CCC Aeons`; extended soft scroll fade to desktop `HudInspector.tsx`. |
| **`v36.52.0`** | **P1, P2, P6, P8** | Fixed critical IEEE 754 `NaN` cache trap in `DimensionsScene.ts` (`Math.abs(angles.xw - NaN) > 1e-4` always `false`) that left Act 08's **Hopf Fibration `S³`** permanently invisible; added dedicated `Hopf Fibration · S³→S² · SO(4)` branch to `PhysicsTruthBar.tsx`; harmonized Act 06 `Distant clock (t∞)` to symmetric 3-decimal `1.000×`; refreshed all 6 older README showcase PNGs in `docs/images/` from the live post-`hashIndex` build. |
| **`v36.53.0`** | **P1, P2, P6, P8** | Upgraded Act 07 Gravitational Wave membrane (`CURVATURE_SURFACE_FRAGMENT`) from washed-out opaque gray washout to deep obsidian-indigo quadrupole fabric with sapphire/amber `h₊` spiral crests and soft radial edge fade; isolated distant `valleyGroves` foliage out of `oakFoliageInstanced.count` in Act 09 `Flamm Embedding` mode so zero green bushes float in outer space around the wormhole; added dedicated `GW h₊ / hₓ` & `S³ → S²` badges to `CompactScaleReadout.tsx`, GW TruthBar branch, and L1 GW summary card in `GeometryControls.tsx`; cleaned raw ASCII math (`T_eq`, `F^(1/4)`, `r_s/r`, `Ω_m`) in `canonVsReality.ts` across RU/EN/ZH-CN. |
