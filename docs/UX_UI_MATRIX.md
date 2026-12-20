# Ephemeris v33.7.0 — UX/UI Contract Matrix

Authoritative specification for HUD hierarchy, unified global controls, dual-audience clarity (Grade 8 intuition + MIPT/MIT quantitative rigor), localization, and responsive layout across all 10 acts.

## 1. Global HUD Ownership & Layout Architecture

| Zone / Component | Test ID / Selector | Desktop (`>= md`, `1440x900`) | Mobile (`< md`, `390x844`) | Ownership Invariant |
| :--- | :--- | :--- | :--- | :--- |
| Top Navigation Bar (`HudTopBar`) | `[data-hud-role="topbar"]` | Always visible (except `H` Presentation Mode) | 2 compact rows (brand + depth L1/L2/L3 + 3D/VR + deck/settings/help) | Controls Depth (`L1`/`L2`/`L3`), Saga Map (`M`), **3D Glasses / WebXR** (`StereoXRPopover`), Music Deck, Locale (`ru`/`en`/`zh-CN`), Help |
| Global Transport Dock (`HudCanvasDock`) | `[data-testid="global-transport-dock"]` | Bottom-right dock above footer | Visible when bottom sheet collapsed (`hudCollapsed`) | Single global owner of Play/Pause (`global-play-toggle`), Zoom In/Out, Reset View, Presentation Mode (`dock-presentation-button`). Zero duplicate Play/Pause inside Act 01/02 controls. |
| Inspector (`HudInspector`) | `[data-testid="observatory-inspector"]` | Responsive left sidebar (`304px` `md` / `336px` `lg` / `356–368px` `xl`), single unified scroll container | Bottom sheet (`max-h-[48dvh]`), 2-tab switcher (`Controls` / `Theory`), both independently scrollable | **Controls-First on Desktop:** Interactive Controls (`[data-hud-section="controls"]`) ALWAYS render above Theory (`[data-hud-section="theory"]`) so L2/L3 prose never buries sliders off-screen. |
| Quick Story Beats (`HudInspector`) | `[data-testid="quick-story-beats"]` | Inline pill strip right below act `<h1>` | Compact wrapping pills in inspector header | 1-click signature visual moments per act using localized RU/EN/ZH-CN titles (`SCENE_CONTRACTS[act].storyBeats`). |
| Act Stepper (`HudActStepper`) | `[data-hud-role="footer"]` | Bottom navigation bar + `CompactScaleReadout` | Horizontal scrollable act strip | Switching acts updates scene + keeps `CompactScaleReadout` synced cleanly without label clipping. |

## 2. Per-Act Conceptual Clarity & Control Contract

| Act ID | Core Visual "Aha!" on Screen | Above-the-Fold Controls & Presets | Screen Labels & Readouts |
| :--- | :--- | :--- | :--- |
| `red-coast` | Volumetric blazing solar photosphere + coronal loops; bespoke Jupiter/Mars/Venus/Saturn/ice-giant shaders; Kirkwood-gapped Main Belt + Hilda 3:2 triangle + Trojans + Kuiper Belt; smooth elliptical & Halley comet orbits | Epoch switcher (`2026` / `Crisis` / `Bunker`), orbital cards (`ISS`, `Tiangong`, `JWST`, `Voyager 1`), framing (`Inner`/`Earth`/`Outer`/`Full`), speed slider, scale & orbit toggles | Planet/probe badges + `Overview/Physical AU` readout |
| `three-suns` | Three distinctly colored Planck stars with prominence arcs over sculpted 3D Roche potential contours | 9 orbital presets (`Chaotic`, `3D Piano-Trio`, `Kozai-Lidov`, etc.), Reset, `Kick star`, Speed, Velocity Vectors toggle, Shape Sphere plot (L2+) | `1 unit ≈ X AU` scale readout |
| `surface-sky` | Golden Trisolaran sand plaza, stepped masonry Khufu Pyramid & 10 rugged stone Foucault pendulum gates under 3 solar disks + day/night dome | Orbit preset pills, Aim sun `0`/`1`/`2` optical zoom buttons, `0.25x/1x/3x` speed, solar alt/flux/temp telemetry | `Sun A/B/C · Teff`, `T_eq`, optical `FOV` |
| `droplet-qcd` | Specular strong-interaction Droplet streaking past multi-class 3D wedge fleet (`Natural Selection`, `Asian Ring Carrier`, `Gravity Frigate`, `Dreadnought`) / Swordholder antennas, or nuclear pasta cube | `Doomsday Battle` / `Swordholder` / `Inspect 3.5 m` + `3D Fleet` / `Nuclear Pasta` density slider | `3.5 m` / `fm` readout + phase badge (`gnocchi`..`uniform-core`) |
| `dark-forest` | 18,657 Gaia DR3 3D stars + expanding 1936 radio wave sphere + red 187J3X1 spell remnant + Gaia BH21 / DX3906 beacons | Radio year slider (`1936..2100`), Landmark selector + Fly-to, Gaia H-R diagram & No-Communication circuit (L2/L3) | Persistent `Sun · Earth (0.0 ly)`, `<100 ly` landmark counter |
| `photoid-time` | Core-outward solar rupture with blue Cherenkov photoid beam OR centered Schwarzschild proxy Gargantua + shrinking clock orbit | `Star Strike` vs `Gargantua` mode toggle, Safe vs Unbind presets, `r_s/r` & velocity 9s sliders, explicit `GR √(1−r_s/r)` + `SR √(1−β²)` + combined `dτ/dt` readout | `E_k / U_☉` or `r_s/r`, `Hovering clock (τ)` (`SR×GR` & `GR`), `Distant clock (t∞)` |
| `geometry-cosmos` | Curved sphere/saddle surface + thick illuminated geodesic triangle + animated swept holonomy arrow OR Bobrick-Fuchs warp drive | `Curvature K` / `GW Ripples h_+` / `Warp (2024)` mode switch, `K` & triangle scale sliders, `GWBenchmarkChart` / `CosmologyPlot` | `K`, `v_s = X c`, angle sum `Σ`, `Parallel-transport holonomy` |
| `dimensions` | Luminous $w$-depth 4D Tesseract struts & solid $S^3$ hyperslice OR Dual-Vector Foil flattening Solar System while Halo escapes | `4D Slice & Vault` vs `3D -> 2D Flatten` mode switch, `Tesseract`/`16-Cell`/`24-Cell`/`Hopf`/`Vault 4D`, $w_0$ slider | `w = X` or `2D: XX%`, `Dual-Vector Foil (2D)`, `Halo` |
| `pocket-universe` | Luminous geodesic Pocket 647 portal + orbiting 5-kg ecosphere (cooling on heat death) OR Flamm wormhole embedding | `Portal 3D` vs `Flamm Diagram`, Mass withdrawn `%` & throat `b_0` sliders, $\Omega_{\text{tot}}$ vs $\Omega_{\text{crit}}=1$ card & chart | `Pocket 5-kg Ecosphere`, `Wormhole throat b_0` |
| `redemption-time` | Artifact-free 25-patch Fermat quintic 2D slice ($z_1^5+z_2^5=1 \subset \mathbb{C}^2$ toy projection of $CY_6$) OR instanced 27-node $M^4 \times CY_6$ lattice OR Penrose CCC double-cone aeons | `Quintic CY 25` / `M^4 x CY_6` / `CCC Aeons`, Aeon evolution slider, Projection `α` slider (hidden in CCC mode) | `Calabi-Yau`, `Aeon cycle rings`, `Past/Next aeon` |

## 3. Accessibility, Typography & Non-Overlap Standards

- **CJK Typography (`zh-CN`):** `:root:lang(zh-CN)` prioritizes `"Noto Serif SC"` and `"Noto Sans SC"` across serif, sans, and tabular mono tokens so short bold UI buttons never fall back to tofu boxes.
- **Collision & Overflow Gates:** Zero overlapping HUD bounding boxes between `topbar`, `inspector`, `transport-dock`, and `footer`; `katexClippedCount = 0`, `labelOverlapCount = 0`; touch targets `>= 44px` on mobile coarse pointers.
- **WCAG 2A/2AA (`axe-core`):** 0 critical/serious automated violations across main flows, native `<dialog>` modals (`M`, `?`), and keyboard shortcuts (`←`/`→`, `1`/`2`/`3`, `H`, `P`, `M`, `Escape`).
