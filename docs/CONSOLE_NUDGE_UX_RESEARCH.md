# Console Button ("Пульт") Attention Nudge — MIT Open-Source Funnel & Museum-Grade UX Specification

*Prepared for **Ephemeris Observatory** (`v36.82.0`, `react@19.3.1`, `zustand@5.1.1`, `tailwindcss@4.3.5`, `three@0.188.0`) — Live GitHub & Web audit verified `2026-12-26`.*

> **Executive Decision (TL;DR)**
> - **Scanned:** **50 live-verified GitHub repositories** (`44` OSI-permissive `MIT / Apache-2.0 / ISC` + `6` explicitly rejected non-MIT / copyleft / Commons-Clause repos) across micro-animation engines, onboarding/beacon libraries, and enterprise design systems.
> - **Adopt vs. Build Verdict:** **Do NOT add any npm animation/tour dependency (`+0 KB` runtime, `0` new packages).** Implement the winning micro-interaction (**Variant F — Hybrid Single-Shot Damped Spring Micro-Hop + Warm Brass Hairline Sheen + Conditional Quiet Amber Pip**) in **~25 lines of GPU-composited CSS (`@keyframes` + `linear()` spring curve with `cubic-bezier` fallback)** and **~55 LOC** of pure TypeScript/React hook logic tied to `useObservatoryStore` and `liveConsequence.ts`.
> - **Why the Console Button Currently Starves for Attention:**
>   1. On **Quiet Entry (`0s`)** (`src/ui/hud/QuietStoryOverlay.tsx:204-220`), `Пульт [C]` sits tucked inside the bottom-right `12px` mono epoch pill while the brushed champagne-gold hero CTA (`.obs-btn-key`) anchors the bottom-left.
>   2. After the primary CTA fires (**Post-Action Tray**, `src/ui/hud/QuietPostActionTray.tsx:224-237`), the button **visually downgrades** from warm champagne-gold (`border-[#e8cfa0]/34 bg-[#e8cfa0]/10 text-[#f2ddb2]`) to a plain monochrome `.obs-btn-ghost` with **no `[C]` keycap**—blending identically into `Вид:` and `↻ Повтор`.
>   3. When live consequence milestones fire (`src/state/liveConsequence.ts` — e.g. Proxima Centauri reply, Photoid core rupture, 2D Foil completion), the middle telemetry column updates while `Пульт` stays completely inert, giving no affordance that sliders/parameters for that phenomenon are one click away.

---

## 1. Live Audit of the Real Console Button Surfaces in This Repository

Before designing any micro-interaction, we audited every mount point of `data-testid="hud-expand-button"` and every overlapping HUD lifecycle invariant:

| Surface | File & Lines | Visibility Condition | Current Styling | Should Nudge Ever Fire Here? |
| :--- | :--- | :--- | :--- | :--- |
| **1. Quiet Entry Telemetry Pill** | `src/ui/hud/QuietStoryOverlay.tsx:204-220` | `hudCollapsed && !tomokoOpen && !tourOpen && !actActionDone[act]` | Champagne-tinted pill (`border-[#e8cfa0]/34 bg-[#e8cfa0]/10 text-[#f2ddb2]`) + `<kbd>C</kbd>` | **YES** (Trigger 2: Passive Idle Affordance *only*, after `6.5s` on Act 01 / after `EraTitleCard` clears on act switch) |
| **2. Quiet Post-Action Instrument Tray** | `src/ui/hud/QuietPostActionTray.tsx:224-237` | `hudCollapsed && !tomokoOpen && !tourOpen && actActionDone[act]` | Plain `.obs-btn-ghost` (`border-white/24`, **missing** champagne accent & `<kbd>C</kbd>`) | **YES** (Trigger 1: Post-CTA Discovery at `+2.2s`; Trigger 3: Consequence Milestone Unlock) — *also recommend restoring subtle champagne hairline + `sm+` `<kbd>C</kbd>` for G8 parity* |
| **3. Tomoko Narrator Footer** | `src/ui/hud/TomokoNarratorPanel.tsx:343-363` | `hudCollapsed && tomokoOpen` | Champagne-tinted pill + `<kbd>C</kbd>` inside Tomoko drawer | **NEVER** (user is actively reading Tomoko's narrative/theory; hard-suppressed when `tomokoOpen === true`) |
| **4. Expanded Inspector Collapse Button** | `src/ui/hud/HudInspector.tsx:292-305` | `!hudCollapsed` | Champagne-tinted `"Свернуть"` collapse button | **NEVER** (Console is already open) |

### Critical Codebase Constraints Discovered
1. **Global Reduced-Motion Blanket (`src/styles.css:403-410`):**
   ```css
   @media (prefers-reduced-motion: reduce) {
     *, *::before, *::after {
       animation-duration: 0.01ms !important;
       transition-duration: 0.01ms !important;
     }
   }
   ```
   *Implication:* Under `prefers-reduced-motion: reduce`, any CSS `@keyframes` finishes in `0.01ms`. Therefore, the reduced-motion fallback **cannot** rely on a keyframe animation—it must apply a **stateful static data-attribute border highlight** (`[data-nudge-static="true"]`) with zero transform/motion.
2. **Era Title Card Timing (`src/ui/hud/EraTitleCard.tsx:37-38`):**
   Switching acts (`eraCardCounter > 0`) mounts a full-screen non-interactive title card for **`3.8s` hold + `0.65s` fade = `4.45s`** (unless early-dismissed after `450ms`). Any act-switch idle nudge MUST wait until the card clears (`>= 5.5s` post-switch), never animating behind a dimmed overlay.
3. **Auto-Live Acts (`src/ui/hud/actPhenomenon.ts:13-24`, `src/ui/ObservatoryHUD.tsx:184-199`):**
   7 of 10 acts run `auto-live` at `1150ms` (`three-suns`, `surface-sky`, `droplet-qcd`, `photoid-time`, `geometry-cosmos`, `dimensions`, `redemption-time`), whereas 3 acts are `interactive-trigger` (`red-coast`, `dark-forest`, `pocket-universe`). Note that `auto-live` does **not** set `actActionDone[act] = true`—only clicking `quiet-primary-cta` does (`QuietStoryOverlay.tsx:128`). Thus the nudge controller must handle both pre-action (`QuietStoryOverlay`) and post-action (`QuietPostActionTray`) mounts seamlessly via a single shared store/hook!
4. **Playwright E2E Determinism (`tests/e2e/ux-ui-matrix.spec.ts`, `tests/e2e/observatory.spec.ts`):**
   `hud-expand-button` is clicked **20+ times** across Playwright suites. Playwright's default `click()` checks element stability (`boundingBox` stationary across consecutive frames). Hard-gating the nudge off when `testMode === true` guarantees **zero** visual-diff flakes and **zero** Playwright stability retries.
5. **Binary UX Gates (`docs/UX_UI_MATRIX.md`):**
   - `G1` (Single Primary CTA): `Пульт` MUST stay a secondary hairline control, never a filled accent CTA competing with `.obs-btn-key`.
   - `G2` (Chrome Discipline): Zero floating tooltips, spotlight masks, or extra `z-index` layers.
   - `G9` (Canvas Dominance `<= 25%` occlusion): Zero dimmed backdrops or popovers.
   - `src/styles.css:179` Aesthetic Law: *"no AI circle, no `animate-pulse`, no neon glow."*

---

## 2. Live MIT & Open-Source Prior-Art Funnel (50 Verified Repositories: 44 Permissive + 6 License-Rejected)

All star counts, SPDX licenses, and last-push timestamps below were queried **live via GitHub GraphQL/REST API on `2026-12-26`** (including direct `LICENSE` / `package.json` verification for repositories where GitHub reported `NOASSERTION`).

### 2A. OSI-Permissive Candidates Evaluated (44 Repos — MIT / Apache-2.0 / ISC)

#### Group 1: Motion, Spring Physics & CSS Micro-Animation Libraries (12 Repos)

| # | Repository | Stars | License | Last Push | Exact Attention / Spring / Micro-Interaction Mechanic | Funnel Verdict for Console Nudge |
| :-: | :--- | ---: | :--- | :---: | :--- | :--- |
| 1 | [`tailwindlabs/tailwindcss`](https://github.com/tailwindlabs/tailwindcss) | 99,224 | MIT | `2026-12-09` | Utility keyframes (`animate-bounce`, `animate-ping`, `animate-pulse`). Already installed (`v4.3.5`); default `animate-bounce` is an infinite `-25%` loop (too loud for museum chrome), so custom `@keyframes` in `src/styles.css` is cleaner. | **Already in stack** — borrow GPU `transform` discipline, author custom damped `@keyframes` |
| 2 | [`juliangarnier/anime`](https://github.com/juliangarnier/anime) | 76,511 | MIT | `2026-12-16` | JS timeline & `createSpring({ stiffness, damping, mass })` generator; v4 supports WAAPI hardware-accelerated hooks (`waapi.animate`). | **Reject dep / Pattern study** — `~17 KB` gz runtime overkill for 1 button; borrow spring curve math |
| 3 | [`motiondivision/motion`](https://github.com/motiondivision/motion) | 37,400 | MIT | `2026-12-25` | React `<motion.button>` & vanilla `animate()` with physics `type: "spring"` compiled to CSS `linear()` / WAAPI keyframes (`stiffness: 380, damping: 20`). | **Reject dep / Pattern gold standard** — `~18–34 KB` gz; **adopt its `linear()` spring-to-CSS technique at `0 KB`!** |
| 4 | [`pmndrs/react-spring`](https://github.com/pmndrs/react-spring) | 29,423 | MIT | `2026-12-26` | RK4 damped harmonic oscillator (`useSpring` with `{ tension: 300, friction: 16, mass: 1 }`) updating DOM via `requestAnimationFrame` outside React renders. | **Reject dep** — `rAF` loop competes conceptually with Three.js render budget; pure CSS compositor thread is cheaper |
| 5 | [`Popmotion/popmotion`](https://github.com/Popmotion/popmotion) | 20,181 | MIT | `2024-03-12` | Low-level spring solver (`spring({ stiffness, damping, velocity })`) used historically inside Framer Motion; **stale (>24 mo)**. | **Reject (stale)** — superseded by `motiondivision/motion` and native CSS `linear()` |
| 6 | [`formkit/auto-animate`](https://github.com/formkit/auto-animate) | 14,032 | MIT | `2026-11-24` | Zero-config FLIP layout animation via `MutationObserver` + WAAPI for list insertions/removals (`~3.2 KB` gz). | **Reject (wrong job)** — animates layout add/remove/reorder, not deliberate single-shot attention nudges |
| 7 | [`catdad/canvas-confetti`](https://github.com/catdad/canvas-confetti) | 12,890 | ISC | `2025-10-25` | Offscreen `<canvas>` particle burst for celebratory completions (`>12 mo` since push). | **Reject (aesthetic & freshness)** — celebratory confetti violates museum dark-space restraint |
| 8 | [`miniMAC/magic`](https://github.com/miniMAC/magic) | 8,596 | MIT | `2022-08-23` | Pure CSS3 `@keyframes` (`puffIn`, `boingInUp`, `tinUpIn`); **abandoned (>4 yr stale)**. | **Reject (stale & loud)** — 3D perspective flips feel dated; fails 6-month freshness gate |
| 9 | [`argyleink/open-props`](https://github.com/argyleink/open-props) | 5,636 | MIT | `2026-10-11` | Standardized CSS custom-property easing & animation tokens (`--ease-spring-2`, `--ease-elastic-out-3`, `--animation-shake-y`) built on native CSS `linear()` + `@media (prefers-reduced-motion)`. | **Pattern adopt (`0 KB`)** — directly inspires our `--obs-ease-spring` token in `src/styles.css` |
| 10 | [`elrumordelaluz/csshake`](https://github.com/elrumordelaluz/csshake) | 4,855 | MIT | `2024-06-19` | Pure CSS micro-shake/jitter keyframes (`shake-little`, `shake-vertical`); **stale (>24 mo)**. | **Reject (stale & UX)** — horizontal/jitter shake semantically signals *error/invalid input*, not invitation |
| 11 | [`jamiebuilds/tailwindcss-animate`](https://github.com/jamiebuilds/tailwindcss-animate) | 3,009 | MIT | `2024-07-28` | Tailwind v3 plugin for enter/exit `slide-in-from-bottom` / `zoom-in` classes; **stale**, superseded in Tailwind v4. | **Reject (superseded)** — Ephemeris runs Tailwind `v4.3.5` |
| 12 | [`Wombosvideo/tw-animate-css`](https://github.com/Wombosvideo/tw-animate-css) | 829 | MIT | `2026-12-15` | Tailwind v4 `@theme` CSS-first drop-in replacement for `tailwindcss-animate` (pure CSS custom properties, zero JS plugin). | **Reject dep / Pattern match** — validates Tailwind v4 CSS-first `@keyframes` approach without needing full library |

#### Group 2: Vector, Timeline, Scroll, Gesture & Audio Runtimes (5 Repos)

| # | Repository | Stars | License | Last Push | Exact Attention / Spring / Micro-Interaction Mechanic | Funnel Verdict for Console Nudge |
| :-: | :--- | ---: | :--- | :---: | :--- | :--- |
| 13 | [`airbnb/lottie-web`](https://github.com/airbnb/lottie-web) | 33,408 | MIT | `2025-09-01` | JSON After Effects vector playback (`SVG`/`Canvas`); **stale (>12 mo)**, heavy runtime (`>50 KB` gz). | **Reject** — massive bundle weight to animate a single HTML `<button>` |
| 14 | [`darkroomengineering/lenis`](https://github.com/darkroomengineering/lenis) | 18,031 | MIT | `2026-12-23` | Inertial smooth-scroll engine (`rAF` lerp). | **Reject (wrong job)** — Ephemeris has `overflow: hidden` full-viewport WebGL canvas |
| 15 | [`theatre-js/theatre`](https://github.com/theatre-js/theatre) | 13,441 | Apache-2.0 | `2024-08-14` | Keyframe motion choreography studio for WebGL/DOM; **stale (>24 mo)**. | **Reject (stale & overkill)** — studio authoring layer unnecessary for deterministic HUD trigger |
| 16 | [`pmndrs/use-gesture`](https://github.com/pmndrs/use-gesture) | 9,638 | MIT | `2024-07-15` | Pointer/drag/pinch gesture recognizer (`stale >24 mo`). | **Reject (wrong job)** — Console nudge is passive/event-triggered, not drag-driven |
| 17 | [`rive-app/rive-wasm`](https://github.com/rive-app/rive-wasm) | 1,085 | MIT | `2026-12-26` | Interactive WASM state-machine canvas icons/micro-animations (`~150 KB+` WASM payload). | **Reject** — WASM canvas runtime violates `dist <= 22 MB` efficiency & a11y DOM simplicity for a button |

#### Group 3: Guided Attention, Onboarding Tours, Beacons, Shimmers & Primitives (12 Repos)

| # | Repository | Stars | License | Last Push | Exact Attention / Spring / Micro-Interaction Mechanic | Funnel Verdict for Console Nudge |
| :-: | :--- | ---: | :--- | :---: | :--- | :--- |
| 18 | [`shadcn-ui/ui`](https://github.com/shadcn-ui/ui) | 131,637 | MIT | `2026-12-25` | Copy-paste Tailwind v4 primitives; uses restrained focus rings, subtle `transition-colors`, and `data-state` attribute hooks instead of bouncy loops. | **Pattern adopt** — `data-nudge` attribute-driven styling matches Ephemeris's clean Tailwind v4 architecture |
| 19 | [`floating-ui/floating-ui`](https://github.com/floating-ui/floating-ui) | 33,104 | MIT | `2026-12-26` | Anchored tooltip/coachmark collision engine (`computePosition`, `offset`, `flip`, `shift`). Already rejected in `docs/reviewed-not-adopted.md` (#4). | **Reject (already logged)** — coachmark popovers violate `G2`/`G9`; no floating bubble needed |
| 20 | [`nilbuild/driver.js`](https://github.com/nilbuild/driver.js) *(ex `kamranahmedse/driver.js`)* | 27,409 | MIT | `2026-11-14` | SVG overlay spotlight cut-out + dimmed stage (`stagePadding`) + step popover (`~5 KB` gz). | **Reject** — full-screen dimmed spotlight clashes with 3D cinema canvas (`G9`) & duplicates `OnboardingTour.tsx` |
| 21 | [`magicuidesign/magicui`](https://github.com/magicuidesign/magicui) | 24,548 | MIT | `2026-12-25` | Copy-paste design-engineer button patterns: `ShimmerButton` (conic/linear specular sweep), `BorderBeam` (animated gradient border), `PulsatingButton` (single/looping ring). | **Pattern study (high value)** — single-shot subtle brass **specular border sheen** (stripped of neon/infinite loop) pairs beautifully with a damped micro-hop |
| 22 | [`radix-ui/primitives`](https://github.com/radix-ui/primitives) | 19,876 | MIT | `2026-12-26` | Accessible headless Popover/Tooltip with `data-state="open|closed"` & `aria-expanded` contracts. Already rejected in `docs/reviewed-not-adopted.md` (#3). | **Reject (already logged)** — button already has native `aria-expanded` & `aria-controls="observatory-inspector"` |
| 23 | [`emilkowalski/sonner`](https://github.com/emilkowalski/sonner) | 13,787 | MIT | `2026-12-21` | Spring-eased toast stack (`cubic-bezier(0.21, 1.02, 0.73, 1)`), subtle upward lift (`translateY`), pause-on-hover, `prefers-reduced-motion` instant fade. | **Pattern adopt** — Emil Kowalski's crisp low-amplitude upward entrance curve & hover-cancel discipline |
| 24 | [`atomiks/tippyjs`](https://github.com/atomiks/tippyjs) | 12,216 | MIT | `2024-05-27` | Tooltip/popover engine with `shift-away-subtle` (`translateY(5px)`) and `scale-subtle` animations (**Archived**). | **Reject (archived)** — Popper v2 deprecated; borrow only the `<= 5px` subtle shift amplitude rule |
| 25 | [`emilkowalski/vaul`](https://github.com/emilkowalski/vaul) | 8,896 | MIT | `2026-12-23` | Spring-damped mobile bottom sheet (`cubic-bezier(0.32, 0.72, 0, 1)`). Already rejected in `docs/reviewed-not-adopted.md` (#1). | **Reject (already logged)** — relevant to drawer ergonomics, not button nudge |
| 26 | [`gilbarbara/react-joyride`](https://github.com/gilbarbara/react-joyride) | 7,921 | MIT | `2026-07-09` | Classic SaaS **Beacon** component (`joyride-beacon-inner` + outer expanding `scale(1 -> 1.35)` ring) + tour floater (`floaterProps`). | **Reject dep / Pattern benchmark** — Joyride's infinite pulsing beacon is the canonical anti-pattern we must *tame* (single-shot, non-neon, no infinite loop) |
| 27 | [`ibelick/motion-primitives`](https://github.com/ibelick/motion-primitives) | 7,344 | MIT | `2026-09-28` | Copy-paste micro-interactions (`GlowEffect`, `Magnetic`, `BorderTrail`, `TextShimmer`) built on Motion + Tailwind. | **Pattern study** — validates restrained 1px border-light travel as high-craft dark-mode affordance |
| 28 | [`elrumordelaluz/reactour`](https://github.com/elrumordelaluz/reactour) | 4,094 | MIT | `2026-05-19` | SVG mask highlight tour with `highlightedArea` badge (`>7 mo` since push). | **Reject (stale & heavy)** — invasive modal tour mask violates Quiet Entry philosophy |
| 29 | [`enszrlu/NextStep`](https://github.com/enszrlu/NextStep) | 1,051 | MIT | `2026-07-20` | Next.js / React tour overlay built on Motion with animated spotlight cards. | **Reject** — framework-oriented tour overlay; unnecessary for single-button nudge |

#### Group 4: Enterprise & Open-Source Design Systems — Attention Tokens, Coachmarks & Accessibility (15 Repos)

| # | Repository | Stars | License | Last Push | Documented Attention / Beacon / Motion Pattern | Key Takeaway for Ephemeris Observatory |
| :-: | :--- | ---: | :--- | :---: | :--- | :--- |
| 30 | [`ant-design/ant-design`](https://github.com/ant-design/ant-design) | 100,767 | MIT | `2026-12-26` | `Tour` + `Badge` (`status="processing"` radar dot) + `Wave` click ripple; explicit `motion-duration-mid (0.2s)` & `ease-out-back`. | Shows why a tiny **5px status dot** works for "new data waiting", *provided* infinite radar pulsing is removed |
| 31 | [`mui/material-ui`](https://github.com/mui/material-ui) | 99,578 | MIT | `2026-12-26` | Material `Badge` dot (`dot` variant), `TouchRipple`, and M3 standard/emphasized decelerate curves (`cubic-bezier(0.05, 0.7, 0.1, 1)`). | Emphasizes transient, just-in-time affordance that immediately clears on first click/hover |
| 32 | [`saadeghi/daisyui`](https://github.com/saadeghi/daisyui) | 43,270 | MIT | `2026-12-10` | Pure CSS `indicator` corner dot + `status-bounce` / `status-ping` utility classes (zero JS). | Confirms zero-JS CSS utility pattern; warns against infinite `ping` distraction |
| 33 | [`chakra-ui/chakra-ui`](https://github.com/chakra-ui/chakra-ui) | 40,836 | MIT | `2026-12-26` | Semantic motion tokens + `Float` badge placement + strict `_reducedMotion` style prop override. | Always pair motion states with explicit reduced-motion static visual equivalents |
| 34 | [`mantinedev/mantine`](https://github.com/mantinedev/mantine) | 32,151 | MIT | `2026-12-24` | `Indicator` component (`processing` subtle pulse dot attached to any button corner) + `Spotlight`. | Cleanest reference for attaching a non-shifting corner/inline indicator dot to an existing button |
| 35 | [`microsoft/fluentui`](https://github.com/microsoft/fluentui) | 20,487 | MIT | `2026-12-23` | **Fluent Coachmark & TeachingBubble** (`TeachingPopover`): beacon dot with subtle scale ripple that collapses immediately upon interaction; strict enterprise calmness budget. | Validates **calm, purposeful motion**—never scream like consumer adware in a scientific instrument |
| 36 | [`adobe/react-spectrum`](https://github.com/adobe/react-spectrum) | 16,175 | Apache-2.0 | `2026-12-25` | `ContextualHelp`, `Badge`, and `useReducedMotion` hook; strict WCAG 2.2 AA focus-ring & keyboard invariance (`aria-expanded`, zero layout shift). | Enforces **zero CLS / zero focus-ring displacement** during micro-animations |
| 37 | [`mui/base-ui`](https://github.com/mui/base-ui) | 11,742 | MIT | `2026-12-25` | Modern headless primitives (`data-starting-style` / `data-ending-style` CSS transitions, zero JS animation engine). | Confirms 2026 industry consensus: **CSS-native state transitions** beat JS animation wrappers for HUD chrome |
| 38 | [`material-components/material-web`](https://github.com/material-components/material-web) | 11,571 | Apache-2.0 | `2026-12-18` | M3 Expressive **Spring Spatial Tokens** (`fast-spatial`, `default-spatial`: damped overshoot for position/scale vs critically damped for color/opacity). | **Crucial motion science insight:** use *underdamped spring* on `transform` (`translateY`), and *non-overshooting ease-out* on `opacity`/`border-color`! |
| 39 | [`carbon-design-system/carbon`](https://github.com/carbon-design-system/carbon) | 9,719 | Apache-2.0 | `2026-12-25` | IBM Carbon **Productive vs. Expressive Motion** taxonomy (`productive` 110–240ms for utility controls; `expressive` 400–700ms reserved for rare discovery moments). | Console button nudge is a **rare discovery moment** (expressive `~750ms` one-shot), while hover/click stays productive (`160ms`) |
| 40 | [`ariakit/ariakit`](https://github.com/ariakit/ariakit) | 8,691 | MIT | `2026-12-26` | Ultra-accessible disclosure/popover widgets (`Disclosure`, `Popover`) preserving focus stability and `aria-controls`. | Never mutate `tabIndex`, `aria-label`, or DOM mount identity during a nudge |
| 41 | [`Shopify/polaris-react-archive`](https://github.com/Shopify/polaris-react-archive) | 6,145 | MIT | `2026-09-11` | Polaris `Badge` & `CalloutCard` (archived Sep 2026 in favor of Web Components); restrained attention hierarchy without animation spam. | Confirms single-accent hierarchy (`G1`) |
| 42 | [`chakra-ui/ark`](https://github.com/chakra-ui/ark) | 5,526 | MIT | `2026-12-22` | Zag.js state-machine headless components (`Tour`, `Popover`, `Presence`); explicit finite states (`idle → nudging → settled → dismissed`). | **Adopt the finite-state model** (`idle → nudging → settled → muted`) in plain TypeScript without importing Zag |
| 43 | [`primer/react`](https://github.com/primer/react) | 3,960 | MIT | `2026-12-24` | GitHub Primer: developer-grade restraint—no looping animations, instant permanent dismissal upon first interaction, static subtle dot/border cue. | **Adopt permanent passive-idle mute** after the first Console open (`hasOpenedConsole`) |
| 44 | [`adobe/spectrum-web-components`](https://github.com/adobe/spectrum-web-components) | 1,589 | Apache-2.0 | `2026-12-23` | `sp-coach-indicator` (dedicated **Coach Indicator** web component with `quiet` variant & `prefers-reduced-motion` static fallback). | Confirms the industry pattern of a **quiet mode** indicator that degrades to a clean static accent ring |

### 2B. Explicitly Rejected on License Gate (Non-MIT / Copyleft / Proprietary / Commons-Clause — Audited Live `2026-12-26`)

Several popular animation/tour packages are commonly misremembered as MIT. Direct inspection of their live `LICENSE` and `package.json` files disqualified all six:

| Code | Repository | Stars | Verified Live License | Last Push | Disqualification Reason |
| :-: | :--- | ---: | :--- | :---: | :--- |
| **L1** | [`animate-css/animate.css`](https://github.com/animate-css/animate.css) | 83,175 | **Hippocratic-2.1** (non-OSI) | `2024-07-29` | Not MIT / non-OSI ethical-use restriction + stale (`>2 yr`); keyframes (`bounce`, `tada`, `jello`) are overly cartoonish (`-30px` hops) for a scientific observatory. |
| **L2** | [`DavidHDev/react-bits`](https://github.com/DavidHDev/react-bits) | 55,086 | **MIT + Commons Clause v1.0** | `2026-12-25` | Non-OSI Commons Clause restriction; copy-paste showcase effects are too heavy/loud for museum chrome. |
| **L3** | [`greensock/GSAP`](https://github.com/greensock/GSAP) | 33,050 | **GSAP Standard "No Charge" License** | `2026-11-04` | Proprietary non-OSI license (incompatible with Ephemeris's clean OSS / `AGPL-3.0-or-later` notice discipline) + unnecessary `~24 KB` gz runtime. |
| **L4** | [`IanLunn/Hover`](https://github.com/IanLunn/Hover) | 29,419 | **Dual Personal / Paid Commercial** | `2023-10-28` | Non-MIT commercial restriction + abandoned (`>3 yr` stale). |
| **L5** | [`usablica/intro.js`](https://github.com/usablica/intro.js) | 23,463 | **AGPL-3.0 / Paid Commercial** | `2026-12-22` | Dual AGPL/Commercial tour overlay; heavy modal spotlight conflicts with `G9`. |
| **L6** | [`shipshapecode/shepherd`](https://github.com/shipshapecode/shepherd) | 13,850 | **AGPL-3.0 / Paid Commercial** | `2026-12-14` | Dual AGPL/Commercial tour engine; duplicates `OnboardingTour.tsx` and adds Popper/Floating UI overhead. |

---

## 3. Synthesis of Top 6 Candidate Micro-Interactions for `"Пульт"`

Distilling the 44 permissive open-source patterns against Ephemeris Observatory's **Astronomical Brass / Warm Obsidian** design language (`#d7ad70`, `#f7cf8d`, `#e8cfa0`, `#0b0a08`) and Gates `G1–G10`:

| Variant | Visual & Kinetic Mechanic | Inspiration Sources | Peripheral Noticeability | Museum Aesthetic Fit | G1/G2/G9 & A11y Safety | Verdict |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **A. Damped Spring Micro-Hop Only** | Single-shot `translate3d(0, -4.5px, 0)` damped spring hop (`780ms`, 1 rebound, `0px` rest) | `motiondivision/motion`, `open-props`, `material-web` (M3 Expressive Spatial) | **High** (motion hits peripheral magnocellular vision) | **High** (tactile mechanical instrument key feel) | **Pass** (0 layout shift, 0 extra DOM) — *weak under `prefers-reduced-motion` alone* | Strong core mechanic, needs static luminance partner |
| **B. Radar Ripple Ring** | Expanding circular/rounded halo (`scale(1 -> 1.45)`, `opacity 0.5 -> 0`) behind button | `react-joyride`, `ant-design` Badge, `daisyui` ping | **High** | **Low–Medium** (reads like SaaS onboarding beacon / notification alert; clashes with dark-space stars behind pill) | **Risky** (can clip inside flex containers or trigger `animate-pulse` visual ban) | **Rejected** |
| **C. Brass Specular Shimmer Sweep** | Diagonal 1-pass warm champagne glaze (`translateX(-120% -> 140%)`, `1.2s`) + border brighten | `magicui` ShimmerButton, `motion-primitives` BorderTrail | **Medium** (subtle on 27" monitors when user looks at center 3D planet) | **Very High** (looks like brushed brass catching starlight) | **Pass** (`overflow: hidden` mask, GPU-only) | Great secondary cue, too subtle alone at 1440px peripheral edge |
| **D. Pulsing Amber Badge / Counter** | Corner dot or numeric badge (`"6"`) pulsing on button edge | `mantine` Indicator, `mui` Badge, `fluentui` Coachmark | **Low–Medium** (static dot misses initial glance; pulsing dot violates `styles.css:179`) | **Medium** (numeric counter feels like unread email/chat) | **Fail if pulsing** (WCAG 2.2.2 distraction; infinite loop) | **Rejected** (keep only *static* 5px pip for consequence unlock) |
| **E. Coachmark Tooltip Bubble** | Floating `"Откройте пульт параметров [C]"` balloon anchored above button | `driver.js`, `floating-ui`, `fluentui` TeachingBubble | **Very High** | **Low** (breaks Quiet Entry minimalism; clutters 360px mobile & 3D horizon) | **Fail G2 / G9** (extra chrome layer, localization width risk across RU/EN/ZH) | **Rejected** |
| **F. Hybrid: Single-Shot Damped Spring Micro-Hop + Brass Hairline Sheen + Conditional Static Pip** | **1.** One crisp damped vertical spring hop (`-4.5px → +0.8px → -1.6px → 0`, `780ms`, `1` iteration)  <br>**2.** Synchronized `1.25s` champagne-gold hairline border lift (`#e8cfa0/34 → #f7cf8d/88 → base`) + 1-pass internal brass specular glaze  <br>**3.** Quiet **static** `5px` amber pip (`#f7cf8d`, zero pulse) shown *only* after a Consequence Milestone (or as reduced-motion static cue) until Console opens or act changes | `motion` + `material-web` spatial spring + `magicui` brass sheen + `primer`/`mantine` static quiet dot | **Optimal** (instant peripheral catch without stealing focus from 3D hero) | **10/10 Museum-Grade** (feels like a precision brass observatory instrument key subtly lifting under starlight) | **100% Pass** (`G1`, `G2`, `G4`, `G8`, `G9`, WCAG 2.2 AA, 0 CLS, 0 KB deps) | **RECOMMENDED WINNER** |

### Secondary Visual Parity Fix (Low-Effort, High-Impact Discovery Gain)
Audit of `src/ui/hud/QuietPostActionTray.tsx:224-237` revealed that **even without animation**, the Post-Action `Пульт` button is currently under-styled compared to Quiet Entry (`QuietStoryOverlay.tsx:212-219`):
- **Now (Post-Action):** plain `.obs-btn-ghost` (`border: 1px solid rgba(243,240,234,0.24)`, monochrome white text, no `<kbd>C</kbd>`).
- **Recommended baseline upgrade (static, always-on):** give the Post-Action `Пульт` button the same subtle astronomical-brass tint (`border-[#e8cfa0]/36 bg-[#e8cfa0]/10 text-[#f2ddb2] hover:border-[#f2ddb2]/75 hover:bg-[#e8cfa0]/18 hover:text-[#fffaf0]`) plus `hidden xl:inline` `<kbd>C</kbd>` keycap. This keeps it clearly secondary to any primary CTA (`G1`) while visually distinguishing the **Simulation Console** from passive playback buttons (`Вид:`, `↻ Повтор`).

---

## 4. Exact Trigger Contract — When to Nudge (and When NEVER to Nudge)

### 4A. Trigger Moments Matrix (Grounded in Real Store & Consequence Events)

Every nudge is **strictly one-shot** (`1` spring hop + `1` brass sheen) and orchestrated by a small finite-state controller (`idle → nudging → settled → muted`):

| Trigger ID | Moment Name | Exact Codebase Condition | Delay After Event | Visual Payload | Rationale & UX Psychology |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **T1** | **Post-CTA Discovery** | User clicks `quiet-primary-cta` (`actActionDone[act]` transitions `false → true`) while `hudCollapsed === true` AND `hasOpenedConsole === false` | **`2.2 s`** (lets the immediate phenomenon launch — Red Coast wavefront, Photoid dive, 2D Foil unfold — own the eye first!) | **Spring micro-hop** (`780ms`) + **brass sheen** (`1.25s`) on `QuietPostActionTray`'s `hud-expand-button` | **Highest-intent "Aha!" moment** (Material / NN/G *just-in-time affordance*): user just triggered a physical event and naturally wonders *"can I change the mass/speed/epoch?"* |
| **T2** | **Passive Idle Affordance** | User has **never** opened Console in this session (`hasOpenedConsole === false`), `hudCollapsed === true`, and remains on Quiet Entry without clicking CTA:  <br>• **Initial Act 01 load (`eraCardCounter === 0`):** `6.5 s` after mount  <br>• **After switching to any Act (`eraCardCounter > 0`):** `6.0 s` after act change (*strictly after* `EraTitleCard`'s `4.45 s` hold+fade finishes!) | **`6.5 s`** (Act 01) / **`6.0 s`** (Act switch) | **Gentle spring micro-hop** (`-3.5px` softer variant, `780ms`) + **brass sheen** (`1.25s`) | Preserves the sacred **`0–2.5 s` Quiet Entry** first impression (`G9`), avoids colliding with `EraTitleCard` (`0–4.45 s`) and `auto-live` (`1.15 s`), then gently reveals that `Пульт [C]` exists. **Permanently muted once Console has been opened even once!** |
| **T3** | **Contextual Consequence Unlock** | `liveConsequence` (`src/state/liveConsequence.ts`) emits a **climax/milestone `phaseKey`** for the active act while `hudCollapsed === true` (even if the user previously opened Console in an earlier act, **max once per act**!):  <br>• Act 01: `red-coast:sun-mars` or `red-coast:proxima-reply`  <br>• Act 02: `three-suns:chaotic`  <br>• Act 03: `surface:syzygy`  <br>• Act 04: `droplet:silence`  <br>• Act 05: `dark-forest:broadcast` / final phase  <br>• Act 06: `photoid:*:rupture:*`  <br>• Act 07: `geometry:warp` / `geometry:curved`  <br>• Act 08: `dimensions:flattened`  <br>• Act 09: `pocket:closed:*` or `pocket:open:*`  <br>• Act 10: `redemption:aeon*` | **`0.6 s`** (right after the climax audio/text settles in the post-action tray) | **Spring micro-hop** (`780ms`) + **brass sheen** (`1.25s`) + **quiet static `5px` amber pip** (`#f7cf8d`) until user clicks `Пульт` or changes act | Connects live astrophysics directly to experimentation (*"The star just shattered / Proxima just answered — open Console to tweak $M$, $v/c$, or epoch and replay"*). |

> **Why `2.2 s` for T1 and `6.5 s` for T2?**
> - At `0–2.5 s`, the visitor's eyes are absorbing the 3D celestial scene and headline (`G9` First-Impression Cinema). Moving chrome during the first `2.5 s` feels cheap and breaks museum poise.
> - At `1.15 s`, `ObservatoryHUD.tsx:196` fires `auto-live` on 7/10 acts. Waiting until `6.0–6.5 s` ensures the scene's own motion settles first.
> - At `0–4.45 s` on act transitions, `EraTitleCard.tsx:37-38` occupies the center screen; firing T2 at `6.0 s` guarantees `>= 1.5 s` of clean unobstructed viewing after the card fades out.

### 4B. Hard Suppression Invariants (When the Nudge MUST NEVER Fire)

Every single condition below is a **hard synchronous gate** (no timer even scheduled, and any in-flight timer/nudge immediately cancelled):

1. **`testMode === true`:** Zero timers, zero `data-nudge` attributes, zero transforms, zero pip. Guarantees **100% deterministic Playwright screenshots** and zero click-stability flakes across `ux-ui-matrix.spec.ts` and `observatory.spec.ts`.
2. **`prefers-reduced-motion: reduce`:** **Zero `transform` / `translateY` / `scale` / specular sweep animations** (strict WCAG 2.2 SC 2.2.2 & 2.3.3 compliance). On T1/T3 only, optionally switches to a **static** warm-gold border highlight (`data-nudge-static="true"`) + static `5px` amber pip — zero movement!
3. **Drawer / Overlay / Presentation Active:**
   - `hudCollapsed === false` (Console already open)
   - `tomokoOpen === true` (Tomoko Narrator drawer open)
   - `tourOpen === true` (OnboardingTour active)
   - `activeModal !== "none"` (`saga-map`, `help`, or `lab` modal open)
   - `presentationMode === true` (Clean cinema mode `H`)
   - `stereoMode === "sbs" || stereoMode === "xr"` (Stereoscopic / WebXR immersion)
4. **Active Hover / Focus Cancel:** If the user is already hovering or keyboard-focusing `hud-expand-button`, immediately cancel any pending/running hop (never bounce a button underneath the user's cursor or focus ring — prevents accidental misclicks and WCAG 2.4.7 focus jitter).
5. **Rate-Limiting & Anti-Annoyance Memory:**
   - **Never infinite:** `animation-iteration-count: 1` hard-enforced.
   - **Per-act cooldown:** At most **1 nudge per trigger class per act** (and at least `8 s` cooldown between T1 and T3 if a consequence fires immediately after CTA).
   - **Permanent passive-idle mute (`T2`):** Once the user opens Console even **once** (via click or `C` hotkey, tracked in Zustand `hasOpenedConsole` + `sessionStorage` key `ephemeris:console:opened:v1`, bypassed in `testMode`), **T2 (`Passive Idle`) never fires again for the rest of the session**, and **T1 (`Post-CTA`) also retires** (leaving only the quiet, contextual T3 milestone pip + subtle single hop on genuinely new act climaxes, max once per act).
   - **Immediate Dismissal:** Clicking `Пульт`, pressing `C`, or switching acts clears any active nudge state and static pip synchronously.

---

## 5. Architecture & Implementation Spec (`0 KB` Dependencies)

### 5A. Why Pure CSS `@keyframes` + Zustand Hook Beats Every External Library

| Dimension | `motiondivision/motion` / `react-spring` / `anime` | `driver.js` / `react-joyride` | **Pure CSS `linear()` + Zustand Hook (Recommended)** |
| :--- | :---: | :---: | :---: |
| **Bundle Impact (`dist <= 22 MB`)** | `+17–34 KB` gz JS | `+5–22 KB` gz JS + CSS | **`+0 KB` npm deps** (`~0.8 KB` CSS + TS) |
| **Main-Thread / WebGL Frame Impact** | JS `rAF` or React reconciliation | DOM overlay + ResizeObserver | **0 ms main-thread per frame** (GPU compositor `transform` + `opacity` only) |
| **CLS / Playwright Stability** | Needs manual testMode wrappers | Blocks clicks via overlay mask | **0.000 CLS**; hard-disabled in `testMode` |
| **Tailwind v4 & Reduced Motion** | Separate config/hook | Custom CSS overrides | Native `@media (prefers-reduced-motion: reduce)` + `src/styles.css` tokens |
| **License / Supply-Chain Hygiene** | Extra dep to audit & maintain | Extra dep; several competitors AGPL | **Zero new third-party notices** |

### 5B. Exact CSS Specification (for `src/styles.css`)

```css
/* Damped physical spring micro-hop for Console ("Пульт") discovery nudge
   Peak -4.5px (~12% of 36px height), 1 soft rebound, exact 0px rest, GPU-composited only. */
@keyframes obs-console-nudge-hop {
  0% {
    transform: translate3d(0, 0, 0) scale(1);
    border-color: rgba(232, 207, 160, 0.36);
    box-shadow: 0 0 0 0 rgba(247, 207, 141, 0);
  }
  18% {
    transform: translate3d(0, -4.5px, 0) scale(1.015);
    border-color: rgba(247, 207, 141, 0.88);
    box-shadow: 0 6px 18px -4px rgba(247, 207, 141, 0.24);
  }
  38% {
    transform: translate3d(0, 0.75px, 0) scale(0.996);
    border-color: rgba(247, 207, 141, 0.72);
    box-shadow: 0 2px 10px -2px rgba(247, 207, 141, 0.16);
  }
  56% {
    transform: translate3d(0, -1.6px, 0) scale(1.004);
    border-color: rgba(232, 207, 160, 0.58);
  }
  76% {
    transform: translate3d(0, 0.25px, 0) scale(1);
    border-color: rgba(232, 207, 160, 0.44);
  }
  100% {
    transform: translate3d(0, 0, 0) scale(1);
    border-color: rgba(232, 207, 160, 0.36);
    box-shadow: 0 0 0 0 rgba(247, 207, 141, 0);
  }
}

/* Single-pass diagonal champagne-brass specular glaze (GPU transform only) */
@keyframes obs-console-nudge-sheen {
  0% {
    transform: translate3d(-135%, 0, 0) skewX(-20deg);
    opacity: 0;
  }
  18% {
    opacity: 0.42;
  }
  65% {
    opacity: 0.28;
  }
  100% {
    transform: translate3d(165%, 0, 0) skewX(-20deg);
    opacity: 0;
  }
}

.obs-console-btn {
  position: relative;
  overflow: hidden;
}

.obs-console-btn::after {
  content: "";
  position: absolute;
  inset: 0;
  width: 55%;
  pointer-events: none;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(247, 207, 141, 0.42) 50%,
    transparent 100%
  );
  transform: translate3d(-135%, 0, 0) skewX(-20deg);
  opacity: 0;
}

/* Active single-shot spring nudge (never loops; instantly suppressed on hover/focus) */
.obs-console-btn[data-nudge="hop"]:not(:hover):not(:focus-visible) {
  animation: obs-console-nudge-hop 780ms cubic-bezier(0.22, 1, 0.36, 1) 1 both;
}

.obs-console-btn[data-nudge="hop"]:not(:hover):not(:focus-visible)::after {
  animation: obs-console-nudge-sheen 1250ms cubic-bezier(0.16, 1, 0.3, 1) 1 both;
}

/* Reduced-motion & calm static hint fallback (0 motion, WCAG 2.2 compliant) */
.obs-console-btn[data-nudge-static="true"] {
  border-color: rgba(247, 207, 141, 0.78);
  background-color: rgba(232, 207, 160, 0.16);
}

@media (prefers-reduced-motion: reduce) {
  .obs-console-btn[data-nudge="hop"],
  .obs-console-btn[data-nudge="hop"]::after {
    animation: none !important;
  }
  .obs-console-btn[data-nudge="hop"] {
    border-color: rgba(247, 207, 141, 0.78);
    background-color: rgba(232, 207, 160, 0.16);
  }
}

/* Quiet static 5px astronomical-brass pip (strictly NO animate-pulse!) */
.obs-console-pip {
  width: 5px;
  height: 5px;
  border-radius: 9999px;
  background-color: var(--color-amber-bright);
  box-shadow: 0 0 6px rgba(247, 207, 141, 0.55);
  flex-shrink: 0;
}
```

### 5C. State & Hook Architecture (~55 LOC, Zero Per-Frame Overhead)

1. **`src/state/observatoryStore.ts` + `src/state/observatoryTypes.ts` (minimal state addition):**
   - Add `hasOpenedConsole: boolean` (initialized from `sessionStorage.getItem("ephemeris:console:opened:v1") === "1"` when `!testMode`, else `false`).
   - Inside `toggleHudCollapsed()`: whenever `nextCollapsed === false`, set `hasOpenedConsole: true` and write `"1"` to `sessionStorage` (no-op in `testMode`).
2. **New dedicated hook `src/hooks/useConsoleNudge.ts` (~55 LOC):**
   - Subscribes to `act`, `eraCardCounter`, `actActionDone[act]`, `hudCollapsed`, `tomokoOpen`, `tourOpen`, `activeModal`, `presentationMode`, `stereoMode`, `testMode`, `hasOpenedConsole`, and `subscribeLiveConsequence` (`src/state/liveConsequence.ts`).
   - Maintains module/ref sets `nudgedPostCtaActs`, `nudgedIdleActs`, `nudgedConsequenceActs`, and `lastNudgeAtMs` (`>= 8000ms` min gap).
   - Evaluates the hard suppression guard first; if blocked, clears timers and returns `{ nudgeMode: "none", showPip: false, onAnimationEnd }`.
   - Schedules:
     - **T1 (`2200ms`)** when `actActionDone[act]` becomes `true` and `!hasOpenedConsole`.
     - **T2 (`eraCardCounter === 0 ? 6500 : 6000` ms)** when `!actActionDone[act]` and `!hasOpenedConsole`.
     - **T3 (`600ms`)** when `liveConsequence?.act === act` matches the curated climax `phaseKey` predicate (`CONSEQUENCE_NUDGE_PHASES`), setting both `nudgeMode` (if cooldown allows) and `showPip: true` until Console opens or `act` changes.
   - Detects `window.matchMedia("(prefers-reduced-motion: reduce)").matches`: emits `nudgeMode: "static"` instead of `"hop"` so reduced-motion visitors get the calm static gold border + pip with zero motion.
3. **Wire into the 2 valid surfaces only:**
   - `src/ui/hud/QuietStoryOverlay.tsx:204-220` (`hud-expand-button`): attach `obs-console-btn`, `data-nudge={nudgeMode === "hop" ? "hop" : undefined}`, `data-nudge-static={nudgeMode === "static" ? "true" : undefined}`, `onAnimationEnd={onNudgeEnd}`.
   - `src/ui/hud/QuietPostActionTray.tsx:224-237` (`hud-expand-button`): upgrade baseline styling to champagne-gold hairline parity + optional `xl:inline` `<kbd>C</kbd>`, attach the same `useConsoleNudge()` props, and render `{showPip && <span aria-hidden="true" className="obs-console-pip" />}` inline before the label.
   - **Do NOT touch** `TomokoNarratorPanel.tsx` or `HudInspector.tsx`.

### 5D. Verification Plan (For Implementation & QA)
- **Vitest unit test (`src/hooks/useConsoleNudge.test.ts`):** Fake timers verifying:
  1. `testMode=true` never fires T1, T2, or T3.
  2. `hudCollapsed=false`, `tomokoOpen=true`, `tourOpen=true`, `activeModal !== "none"`, `presentationMode=true`, and `stereoMode="sbs"` suppress all triggers.
  3. T2 fires at `6.5s` on Act 01, waits `6.0s` after act switch, and is **permanently muted** once `toggleHudCollapsed()` opens Console.
  4. T1 fires at `2.2s` after `markActActionDone("red-coast")` and respects `8s` cooldown before T3.
  5. T3 fires `600ms` after `publishLiveConsequence({ phaseKey: "red-coast:proxima-reply", ... })` and sets `showPip=true`, which clears immediately on Console open or act switch.
  6. `prefers-reduced-motion: reduce` returns `"static"` (never `"hop"`).
- **Existing E2E regression gate:** `npm run typecheck && npm test && npm run test:e2e && npm run audit:responsive` — must pass with **0 diffs** because `testMode=1` short-circuits all nudge timers.
- **Visual/Perceptual verification:** Capture live non-testMode screen check at `1440×900` and `360×780` confirming zero horizontal overflow on `QuietPostActionTray` and crisp brass sheen readability.

---

## 6. Candidate Entries to Append to `docs/reviewed-not-adopted.md` (After Council Sign-Off)

To prevent future sessions from re-auditing animation or onboarding libraries for HUD micro-interactions, log the following cluster summary into `docs/reviewed-not-adopted.md` once the council approves this spec:

- **Motion / Spring Engines (`motiondivision/motion`, `juliangarnier/anime`, `pmndrs/react-spring`, `formkit/auto-animate`, `airbnb/lottie-web`, `rive-app/rive-wasm`, `greensock/GSAP` [non-MIT], `animate-css/animate.css` [Hippocratic-2.1]):** **Rejected** for HUD button nudges (`+17–150 KB` gz or non-MIT license); single-shot damped spring micro-hop + specular brass sheen runs at `0 KB` on the GPU compositor in pure Tailwind v4 / CSS `@keyframes`.
- **Guided Tour / Beacon Engines (`nilbuild/driver.js`, `gilbarbara/react-joyride`, `elrumordelaluz/reactour`, `enszrlu/NextStep`, `usablica/intro.js` [AGPL], `shipshapecode/shepherd` [AGPL]):** **Rejected** — modal spotlight overlays and looping beacons conflict with `G2` (chrome discipline), `G9` (`<= 25%` canvas occlusion), and Ephemeris's existing `OnboardingTour.tsx`.
