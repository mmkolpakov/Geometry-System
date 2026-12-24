# Ephemeris v36.15.0 — UX/UI Contract Matrix

Authoritative specification for HUD hierarchy, unified global controls, dual-audience clarity (Grade 8 intuition + MIPT/MIT quantitative rigor), localization, and responsive layout across all 10 acts.

Release v36.15.0 introduces the hardened SOTY head-to-head UX/UI benchmark against `imperium.paulbarbaste.workers.dev` and codifies binary release gates `G1–G10` (split explicitly across Playwright E2E, Vitest, `audit:matrix` contract checks, and 3-family blind visual audits): text-labeled desktop Global Transport Dock (`md+`) with inline `11px` `[H]`/`[F]` keycaps, flat borderless editorial rhythm in Tomoko (eliminating nested box soup), preserved mobile `360×780` `ЭФЕМЕРИДЫ` brand wordmark with `44px`-tall uniform pill/circular targets on one baseline, and `>= 12px` high-contrast telemetry with `[C]` keycap cues. Release v36.14.0 unifies Pocket 647 sky-to-hills horizon haze (eliminating the blue-to-tan seam), sharpens Doomsday Fleet titanium specular contrast, keeps L1/L2 Console overview free of unselected probe labels, and boosts Console header/epoch contrast. Release v36.13.0 preserves right-drawer planet label visibility when Console or Tomoko opens, deepens Sun chromospheric corona bloom and Pocket 647 sunset atmospheric haze, elevates mobile 360×780 solar framing, and aligns desktop/mobile Console drawer indicators. Release v36.12.0 aligns the year slider with the UTC epoch and restores 2026-12-14 when selecting 2026. At 360×740 and 390×844, verify 44px Tomoko, map and console targets, a single provenance row without JD, and no horizontal overflow. Check the Waterdrop’s amber mirror horizon and the Pocket 647 orb and gate labels against the alpine sunset. The Act 01 star-system selector uses a custom museum-chrome shell with an aligned Lucide chevron and no native operating-system arrow. Range controls use a 16px amber instrument dial with a dark inset border and hover scale. The third Act 01 story beat is labelled “Бункеры у Юпитера” in Russian, “Jupiter Bunkers” in English, and “木星掩体城” in Simplified Chinese. The Act 01 light pulse is a thin additive Fresnel wavefront, the Waterdrop opens above Jupiter’s sunlit limb, and the solar overview uses stronger radial shading with a brighter Saturn ring.

## 1. Global HUD Ownership & Layout Architecture

| Zone / Component | Test ID / Selector | Desktop (`>= md`, `1440x900`) | Mobile (`< md`, `390x844`) | Ownership Invariant |
| :--- | :--- | :--- | :--- | :--- |
| Top Navigation Bar (`HudTopBar`) | `[data-hud-role="topbar"]` | Always visible (except `H` Presentation Mode) | Single compact 48 px row hosting 44 px touch targets (Saga Map + Tomoko toggle + deck/settings) | Controls Saga Map (`M`), **Tomoko toggle (`T`)**, **3D Glasses / WebXR** (`StereoXRPopover`), Music Deck, Locale (`ru`/`en`/`zh-CN`), Help |
| Global Transport Dock (`HudCanvasDock`) | `[data-testid="global-transport-dock"]` | Bottom-right dock below Tomoko & above footer | Visible when both Controls & Tomoko sheets are collapsed | Single global owner of Play/Pause (`global-play-toggle`), Zoom In/Out, Reset View, Presentation Mode (`dock-presentation-button`), Fullscreen (`F`). Zero duplicate Play/Pause inside Act 01/02 controls. |
| Simulation Controls (`HudInspector`) | `[data-testid="observatory-inspector"]` | Responsive right control deck (`356px` `md+`, mutually exclusive with Tomoko; positive camera view-offset shifts 3D scene left into the unobstructed viewport) | Exclusive bottom sheet (`max-h-[46dvh]`), automatically collapses Tomoko on open and shifts 3D scene up | **Pure Controls Deck ("Пульт"):** Act title, Quick Story Beats, and interactive `<ActControls />` cleanly decoupled from narration. |
| Tomoko Living Narrator (`TomokoNarratorPanel`) | `[data-testid="tomoko-narrator-panel"]` | Right narrator dock (`356px` `md+`, mutually exclusive with Controls; positive camera view-offset shifts 3D scene left into the unobstructed viewport) with live WebGL2 2.5D animated portrait | Exclusive bottom sheet (`max-h-[50dvh]`), automatically collapses Controls on open and shifts 3D scene up | Owns **Depth (`L1`/`L2`/`L3`)**, canonical spoken quote + optional Web Speech voice, 2 clickable contextual hints, KaTeX equations & 2026 citations (`[data-hud-section="theory"]`). |
| Quick Story Beats (`HudInspector`) | `[data-testid="quick-story-beats"]` | Inline pill strip right below act `<h1>` | Compact wrapping pills in inspector header | 1-click signature visual moments per act using localized RU/EN/ZH-CN titles (`SCENE_CONTRACTS[act].storyBeats`). |
| Act Stepper (`HudActStepper`) | `[data-hud-role="footer"]` | Bottom navigation bar + `CompactScaleReadout` | Horizontal scrollable act strip | Switching acts updates scene + keeps `CompactScaleReadout` synced cleanly without label clipping. |

## 2. Per-Act Conceptual Clarity & Control Contract

| Act ID | Core Visual "Aha!" on Screen | Above-the-Fold Controls & Presets | Screen Labels & Readouts |
| :--- | :--- | :--- | :--- |
| `red-coast` | Volumetric blazing solar photosphere + coronal loops; bespoke Jupiter/Mars/Venus/Saturn/ice-giant shaders; Kirkwood-gapped Main Belt + Hilda 3:2 triangle + Trojans + Kuiper Belt; smooth elliptical & Halley comet orbits visible on entry | Epoch switcher (`Present` / `Crisis` / `Bunker`), orbital cards (`ISS`, `Tiangong`, `JWST`, `Voyager 1`), framing (`Inner`/`Earth`/`Outer`/`Full`), speed slider, scale & orbit toggles | Planet/probe badges + `Overview/Physical AU` readout, balanced 360×780 portrait framing |
| `three-suns` | Three distinctly colored Planck stars with prominence arcs over sculpted 3D Roche potential contours | 9 orbital presets (`Chaotic`, `3D Piano-Trio`, `Kozai-Lidov`, etc.), Reset, `Kick star`, Speed, Velocity Vectors toggle, Shape Sphere plot (L2+) | `1 unit ≈ X AU` scale readout |
| `surface-sky` | Golden Trisolaran sand plaza, stepped masonry Khufu Pyramid & 10 rugged stone Foucault pendulum gates under 3 solar disks + day/night dome | Orbit preset pills, Aim sun `0`/`1`/`2` optical zoom buttons, `0.25x/1x/3x` speed, solar alt/flux/temp telemetry | `Sun A/B/C · Teff`, `T_eq`, optical `FOV` |
| `droplet-qcd` | Specular strong-interaction Droplet streaking past multi-class 3D wedge fleet (`Natural Selection`, `Asian Ring Carrier`, `Gravity Frigate`, `Dreadnought`) / Swordholder antennas, with a visible Droplet probe badge and atmospheric Jupiter limb, or nuclear pasta cube | `Doomsday Battle` / `Swordholder` / `Inspect 3.5 m` + `3D Fleet` / `Nuclear Pasta` density slider | `3.5 m` / `fm` readout + phase badge (`gnocchi`..`uniform-core`) + localized `Droplet · strong-force probe` label |
| `dark-forest` | 18,657 Gaia DR3 3D stars + expanding 1936 radio wave sphere + red 187J3X1 spell remnant + Gaia BH21 / DX3906 beacons | Radio year slider (`1936..2100`), Landmark selector + Fly-to, Gaia H-R diagram & No-Communication circuit (L2/L3) | Persistent `Sun · Earth (0.0 ly)`, `<100 ly` landmark counter |
| `photoid-time` | Core-outward solar rupture with blue Cherenkov photoid beam OR centered Schwarzschild proxy Gargantua + shrinking clock orbit | `Star Strike` vs `Gargantua` mode toggle, Safe vs Unbind presets, `r_s/r` & velocity 9s sliders, explicit `GR √(1−r_s/r)` + `SR √(1−β²)` + combined `dτ/dt` readout | `E_k / U_☉` or `r_s/r`, `Hovering clock (τ)` (`SR×GR` & `GR`), `Distant clock (t∞)` |
| `geometry-cosmos` | Curved sphere/saddle surface + thick illuminated geodesic triangle + animated swept holonomy arrow OR Bobrick-Fuchs warp drive | `Curvature K` / `GW Ripples h_+` / `Warp (2024)` mode switch, `K` & triangle scale sliders, `GWBenchmarkChart` / `CosmologyPlot` | `K`, `v_s = X c`, angle sum `Σ`, `Parallel-transport holonomy` |
| `dimensions` | Luminous $w$-depth 4D Tesseract struts & solid $S^3$ hyperslice OR Dual-Vector Foil flattening Solar System while Halo escapes | `4D Slice & Vault` vs `3D -> 2D Flatten` mode switch, `Tesseract`/`16-Cell`/`24-Cell`/`Hopf`/`Vault 4D`, $w_0$ slider | `w = X` or `2D: XX%`, `Dual-Vector Foil (2D)`, `Halo` |
| `pocket-universe` | Luminous geodesic Pocket 647 portal + orbiting 5-kg ecosphere (cooling on heat death), atmospheric distant mountain ridges and a seamless golden-hour valley horizon, OR Flamm wormhole embedding | `Portal 3D` vs `Flamm Diagram`, Mass withdrawn `%` & throat `b_0` sliders, $\Omega_{\text{tot}}$ vs $\Omega_{\text{crit}}=1$ card & chart | `Pocket 5-kg Ecosphere`, `Wormhole throat b_0` |
| `redemption-time` | Artifact-free 25-patch Fermat quintic 2D slice ($z_1^5+z_2^5=1 \subset \mathbb{C}^2$ toy projection of $CY_6$) OR instanced 27-node $M^4 \times CY_6$ lattice OR Penrose CCC double-cone aeons | `Quintic CY 25` / `M^4 x CY_6` / `CCC Aeons`, Aeon evolution slider, Projection `α` slider (hidden in CCC mode) | `Calabi-Yau`, `Aeon cycle rings`, `Past/Next aeon` |

## 3. Accessibility, Typography & Non-Overlap Standards

- **CJK Typography (`zh-CN`):** `:root:lang(zh-CN)` prioritizes `"Noto Serif SC"` and `"Noto Sans SC"` across serif, sans, and tabular mono tokens so short bold UI buttons never fall back to tofu boxes.
- **Collision & Overflow Gates:** Zero overlapping HUD bounding boxes between `topbar`, `inspector`, `transport-dock`, and `footer`; `katexClippedCount = 0`, `labelOverlapCount = 0`; touch targets `>= 44px` on mobile coarse pointers.
- **WCAG 2A/2AA (`axe-core`):** 0 critical/serious automated violations across main flows, native `<dialog>` modals (`M`, `?`), and keyboard shortcuts (`←`/`→`, `1`/`2`/`3`, `C`, `T`, `H`, `P`, `F`, `M`, `Escape`).

## 4. Hardened Head-to-Head Benchmark (`imperium.paulbarbaste.workers.dev`) & Binary Fail Gates (`G1–G10`)

Calibrated at **Apple Design Award / Awwwards SOTY** strictness via 3-family blind paired evaluation (`claude-opus-5-6`, `qwen4-max`, `grok-4.7`) comparing Ephemeris against live captures of `https://imperium.paulbarbaste.workers.dev`:

| Dimension (0–10 SOTY Scale) | Ephemeris `v36.14.0` (3-Family Mean) | Imperium Benchmark (3-Family Mean) | Delta (`E − I`) | Strategic Priority |
| :--- | ---: | ---: | ---: | :--- |
| **Narrative & Scientific Depth** | **`9.10`** | `6.50` | **`+2.60`** | **PROTECT** (real JPL DE440 ephemerides, light-time physics & Liu Cixin canon) |
| **Typography & Contrast** | `6.97` | `7.90` | `−0.93` | Enforce `>= 12px` meta floor (`G4`) |
| **Mobile Ergonomics (`360–390px`)** | `6.20` | `7.83` | `−1.63` | Keep brand wordmark + uniform `44px` single-baseline header (`G6`) |
| **Interaction Affordance** | `6.23` | `8.13` | `−1.90` | Replace mystery glyphs with text-labeled dock + keycaps (`G5`, `G8`) |
| **First-Impression Cinema** | `6.43` | `9.10` | `−2.67` | Unobstructed 3D stage, atmospheric rim & volumetric lighting (`G9`) |
| **Chrome Discipline** | `5.20` | `8.10` | `−2.90` | Minimize competing chrome zones & eliminate duplicates (`G2`) |
| **Drawer & Panel Elegance** | `5.40` | `8.37` | `−2.97` | Flat hairline editorial hierarchy, max nesting `<= 1` (`G3`) |
| **Navigation & Spatial Map** | `5.70` | `8.77` | `−3.07` | Persistent scale/orientation cues + inline `[C]`/`[M]`/`[H]`/`[F]` keycaps (`G8`) |
| **Visual Realism 3D** | `5.27` | `8.83` | `−3.56` | Consistent PBR/atmospheric lighting across all 10 acts |
| **Overall Product Grade** | **`6.23`** | **`8.23`** | **`−2.00`** | Target: close shell gap to `<= 0.8` while keeping `>= 9.0` scientific depth |

### Mandatory Binary Release Gates (`G1–G10`)
Enforcement split: `audit:matrix` verifies documentation contract presence & README/screenshot parity; Vitest + Playwright E2E (`tests/e2e/ux-ui-matrix.spec.ts`) verify DOM/visibility/layout gates (`G1`, `G5`, `G6`, `G9`); 3-family blind visual matrices verify perceptual/aesthetic gates (`G2`, `G3`, `G4`, `G7`, `G8`, `G10`).

- **`G1` Single Primary CTA:** Exactly one filled accent CTA per viewport (entry & mobile); secondary controls stay ghost/hairline.
- **`G2` Chrome Discipline & Zero Duplicates:** Unobstructed perimeter framing; no duplicated visible controls in the same active view.
- **`G3` Flat Panel Rhythm (Nesting `<= 1`):** Drawers use flat hairline dividers and a single accent rule — never bordered cards nested inside bordered boxes inside a panel.
- **`G4` Type & Contrast Floor (`>= 12px` meta, `>= 11px` `<kbd>`, `>= 4.5:1`):** All functional telemetry, counters, and hints render at `>= 12px` (inline shortcut `<kbd>` badges `>= 11px`) with `>= 4.5:1` contrast.
- **`G5` No Mystery Icon Row (Desktop `md+`):** Primary transport actions (`Play/Pause`, `Reset`, `Truth`, `Clean`) render visible text labels from `md+` alongside explicit `[H]`/`[F]` keycaps; compact zoom controls retain accessible names & tooltips.
- **`G6` Mobile Lockup & Single Baseline:** Mobile `360–390px` header preserves the brand wordmark (`[data-testid="topbar-brand-wordmark"]`) alongside `44px`-tall uniform pill/circular touch targets (`min-h-[44px] min-w-[44px]`) on one horizontal baseline with zero horizontal overflow.
- **`G7` Epoch Single Source of Truth:** Live simulation date and fixed reference anchor (`Опорная · JPL / NORAD · 2026-12-14`) are explicitly distinguished.
- **`G8` Orientation & Keycap Discoverability:** Scale readout and inline shortcut keycaps (`[C]`, `[H]`, `[F]`) surface without hiding in docs.
- **`G9` Canvas Dominance (`<= 25%` Entry Occlusion):** Hero celestial body and 3D labels stay unobstructed by chrome.
- **`G10` Science in the Sentence:** Quantified physical claim (`8,49 года`, `108,2 Мт ТНТ`, `1 км³`) stays visible on frame 0 without opening any drawer.
