# Ephemeris v36.8.0 — Master Test Matrix

`v36_8PhotorealAndUX.test.ts` checks projected orb and gate anchors, alpine ridge amplitude and seam continuity, UTC epoch parity, and portal and mirror shader contracts.

Versioned verification contract tying physics invariants, orbital geometry, shader telemetry, localization (`ru`, `en`, `zh-CN`), accessibility, and visual regression together across all 10 acts.

`src/engine/v36_5BlindMatrix.test.ts` retains the v36.5.0 hardening coverage. `src/engine/v36_6Polish.test.ts` behaviorally verifies default Act 01 orbit visibility, finite localized Act 04 Droplet probe labels in all three locales, the expanded UI string schema, and finite narrow-portrait solar framing. `src/engine/v36_7CinemaRealism.test.ts` verifies additive light-pulse material state, Waterdrop separation above Jupiter at one second, and distinct Act 01 bunker labels in all supported locales.

## 1. Automated Verification Suites & Pass Gates

| Suite | Command | Scope | Pass Criteria |
| :--- | :--- | :--- | :--- |
| TypeScript Check | `npm run typecheck` | App + Node scripts (`tsconfig.app.json`, `tsconfig.node.json`) | 0 type errors |
| Unit & Physics Tests | `npm test` | 45 Vitest suites, including `v36_8PhotorealAndUX.test.ts`, `v36_6Polish.test.ts` and `v36_7CinemaRealism.test.ts` (Kepler, 3-body Yoshida-4/RK4, 4D geometry, saga physics, orbital smoothness + Kirkwood/Hilda/Plutino belts, audio scores, scene contracts, v21–v36 disposal/WebXR/stereo regressions) | 100% tests pass, max turn angle `< 8 deg` at `1P/Halley` perihelion, 0 asteroids inside 5 Kirkwood gaps |
| Production Build | `npm run build` | Vite chunking + license notice generation | Clean exit `0`, zero chunk/runtime errors |
| Asset & Bundle Gate | `npm run validate:assets` | 20 remastered Draco GLBs, 24 textures, 9 `-14 LUFS` concert MP3s | `dist <= 22.00 MB`, `duplicateDecoderBytes = 0`, 0 missing models/textures |
| Matrix Integrity Audit | `npm run audit:matrix` | Cross-checks `ACT_ORDER`, `SCENE_CONTRACTS`, `capture-matrix.mjs`, `TEST_MATRIX.md`, `UX_UI_MATRIX.md` | All 10 acts >= 3 captures, all beats localized `ru`/`en`/`zh-CN`, 100% doc coverage |
| Playwright Functional E2E | `npm run test:e2e -- --workers=2` | Core observatory flows + Web Audio + locales + axe WCAG 2A/2AA | 100% pass, 0 console/page errors, 0 critical/serious axe violations |
| UX/UI Contract Suite | `tests/e2e/ux-ui-matrix.spec.ts` | All 10 acts x desktop (`1440x900`), tablet (`768x1024`), laptop (`1024x768`), mobile (`360x740`, `390x844`) & 3D stereo popover | Single Global Transport Dock, Quick Story Beats present, Controls above Theory on desktop, zero HUD overlap, SBS/anaglyph mode sync |
| Visual QA Matrix | `npm run capture:matrix` | 80 screenshots across L1/L2/L3, RU/EN/ZH-CN, `360px`..`2560px` responsive viewports, SBS/Dubois 3D stereo & 12-angle `droplet-qcd` orbit sweep | 0 clipped KaTeX, 0 clipped charts, 0 overlapping labels, 0 fallbacks, sweep `maxAdjacentLumaDelta <= 0.14` |

## 2. Per-Act Physics, Visual & Functional Coverage Matrix

| Act ID | Primary Physics / Science Invariants Verified | Automated Test / Matrix Case Coverage |
| :--- | :--- | :--- |
| `red-coast` | VSOP87/DE440 epochs; 1P/Halley & C/2023 A3 `m0Deg`-offset perihelion smoothness (`< 8 deg` max kink); Main Belt Kirkwood gaps (4:1..2:1), Hilda 3:2 triangle (`3.97 AU`), Jupiter L4/L5 Trojans & 3-zone Kuiper Belt; visible entry orbital paths; finite narrow-portrait camera framing; `staircase_sail_probe.glb`; bespoke planet & ring shaders; HDR photosphere & prominence loops | `systems.test.ts`, `orbitalModels.test.ts`, `v36_6Polish.test.ts`, `v36_7CinemaRealism.test.ts`, `v36_8PhotorealAndUX.test.ts`, `observatory.spec.ts`, `ux-ui-matrix.spec.ts`, cases `01a`..`01n`, `m01`, `m02` |
| `three-suns` | Symplectic Yoshida-4 conservation over 9100 steps with 0 star-star collisions; Li & Liao 2025 `piano-trio-3d` & `kozai-lidov` presets; sculpted Roche well + Planck B-V colors | `nbody3d.test.ts`, `observatory.spec.ts`, `ux-ui-matrix.spec.ts`, cases `02a`..`02e`, `m06` |
| `surface-sky` | Triple-sun Stefan-Boltzmann irradiance; horizontal 10-gate Foucault colonnades (`trisolaris_citadel.glb`); zero daytime stars (`nightFactor` gate); optical FOV zoom `38 deg` | `geometry.test.ts`, `observatory.spec.ts`, `ux-ui-matrix.spec.ts`, cases `03a`..`03f`, `u04`, `m03` |
| `droplet-qcd` | Specular mirror Droplet + multi-class 3D wedge fleet (`natural_selection_cruiser.glb`, `asian_fleet_ring_carrier.glb`, `gravity_gw_frigate.glb`, `dreadnought_hero.glb`); localized finite Droplet probe label; layered Jupiter limb halo; additive railgun tracers & impact-normal breach cones; Swordholder GW breach; nuclear pasta phase progression `13.0..14.45` | `sagaPhysics.test.ts`, `v36_6Polish.test.ts`, `v36_7CinemaRealism.test.ts`, `v36_8PhotorealAndUX.test.ts`, `observatory.spec.ts`, `ux-ui-matrix.spec.ts`, cases `04a`..`04k`, `12-angle sweep`, `m04` |
| `dark-forest` | Gaia parallax distance conversion; 1936 terrestrial radio wave; `No-Communication Theorem` CHSH inequality; persistent `Sun · Earth` origin & outer DR4 BH21 / DX3906 beacons | `frontier.test.ts`, `ux-ui-matrix.spec.ts`, cases `05a`..`05d` |
| `photoid-time` | Photoid core-outward unbinding threshold ($E_k \ge U_\odot$); Schwarzschild proxy geodesic raymarch (0 gray shadow-wedge artifacts); dynamic hovering clock orbit ($r_s/r$) with explicit GR + SR×GR dilation readouts | `sagaPhysics.test.ts`, `observatory.spec.ts`, `ux-ui-matrix.spec.ts`, cases `06a`..`06d`, `m05` |
| `geometry-cosmos` | Gauss-Bonnet spherical/saddle curvature; highlighted geodesic triangle + animated parallel-transport holonomy sweep; $h_+$ quadrupole ripples + DESI/GW charts; equatorial Bobrick-Fuchs NEC ring | `geometry.test.ts`, `sagaPhysics.test.ts`, `observatory.spec.ts`, `ux-ui-matrix.spec.ts`, cases `07a`..`07e` |
| `dimensions` | 4D hyperplane polytope slicing with glowing $w$-depth struts (no black wireframe loss); smooth 72-step Hopf $S^3$ fibration; Dual-Vector Foil 2D projection & Halo curvature escape | `geometry4d.test.ts`, `frontier.test.ts`, `ux-ui-matrix.spec.ts`, cases `08a`..`08f` |
| `pocket-universe` | Morris-Thorne Flamm embedding; Pocket 647 luminous geodesic portal + orbiting 5-kg ecosphere; 2π-periodic distant valley ridges and softened horizon fade; $\Omega_{\text{tot}}$ vs $\Omega_{\text{crit}} = 1$ recollapse/heat-death transition | `sagaPhysics.test.ts`, `v36_5BlindMatrix.test.ts`, `v36_6Polish.test.ts`, `v36_8PhotorealAndUX.test.ts`, `ux-ui-matrix.spec.ts`, cases `09a`..`09d` |
| `redemption-time` | Closed 25-patch Fermat quintic 2D slice $z_1^5+z_2^5=1 \subset \mathbb{C}^2$ toy projection ($r_1, r_2 \to 0$ cosine mesh, no cusp holes); instanced 27-node $M^4 \times CY_6$ compactification lattice; CCC aeons & Penrose entropy plot; CJK typography | `sagaPhysics.test.ts`, `v22Regressions.test.ts`, `ux-ui-matrix.spec.ts`, cases `10a`..`10c`, `u05` |
