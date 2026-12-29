# Ephemeris Observatory — Release & Knowledge Corpus Map

Authoritative living map of releases, verified scientific/canon corpus invariants, anti-heuristic QA gates, and open waves. Updated on every release.

## 1. Release Verification Process (Anti-Goodhart Contract)

Every release follows four non-negotiable contours:
1. **Deterministic Oracles (`npm run check` + domain gates):** `typecheck`, `vitest`, `build`, `validate:assets` (`dist <= 22.00 MB`), `audit:models` (`20/20 GLB, 100/100`), `audit:concert`, `audit:voices`, `audit:voices-prosody`, `audit:matrix`, `audit:arch`, `audit:shaders`, `audit:deadcode`, `audit:deps`, and Playwright E2E across desktop + mobile viewports.
2. **Real Rendered Visual Evidence:** Headless Chrome screenshots across target acts, zoom sweeps, and mobile `390×844` / desktop `1440×900` — verified visually, never by DOM-presence alone.
3. **Independent 2-Family Blind Disprover:** Raw `git diff -U15` + Grounding Pack reviewed by ≥2 independent model families (`architect` + `editor`, with Chinese & Western council panels on architectural/domain pivots).
4. **Content-Addressed Receipt (`aek`) + Live Pages Check:** Tier-3 `aek record` + `aek verify --strict` (`FRESH PASS`), followed by live `HTTP/2 200` verification on GitHub Pages.

## 2. Recent Release Ledger

| Release | Commit | Scope | Key Verified Invariants | Status |
|---|---|---|---|---|
| `v36.86.0` | `f0cec0e` | 30/30 Qwen3-TTS Tomoko contralto overhaul + Path A music attempt | 30/30 voices V1 PASS; exposed `cover-nofsq` audio regression | Superseded |
| `v36.87.0` | `b4e4b5f` | 18 Cycle-8 mobile UI/3D/corpus fixes, 30/30 Tomoko V1+V2+V3, `music-gate-1` | 30/30 Tomoko V1–V3 PASS; `cover-nofsq` banned fail-closed | Deployed |
| `v36.88.0` | `5c110fe` | 7/9 `ACE-Music-V1-Flash Q8_0` remaster | `9/9` `A6+O1+O2+A5+P11-P14`; `1/9` `A1–A4` masterwork (semantic gap identified) | Deployed |
| `v36.89.0` | *Wave 1* | **Zero-Jump Monotonic Optical Scale, Camera Physics, UX/UI & Epistemic Truth** | Zero 1-frame click jumps (`Δscale=0.0`), strictly monotonic zoom-in, non-void landing zoom-out, multi-body collision, portrait FOV Acts 02–10, pinned Music Deck volume/credits, aligned Year slider, cold-route loader, honest `VSOP87 · verified vs DE440`, Bunker Era `2333 CE`, truthful audio labels & Act→Track mapping | In progress |
| `v36.90.0` | *Wave 2* | **Photorealism, Performance & Deep Corpus Re-Verification** | Analytical dithered star glow (zero Mach rings), Apollo Lommel-Seeliger Moon + Earthshine + fixed lunar satellite scale, 5,000-star sky cap, Surface Sky 3-sun contrast + daylight scrim, Droplet mirror rim + true 2,000-ship fleet (`-28` DC), Act 08 instancing (`-34` DC), `.jpg→.webp` (`-160 KB`), remaining corpus fixes | Planned (tonight) |
| `v36.91.0` | *Wave 3* | **2026–2027 Semantic Music Oracle (CLAP) & Cosmic Soundtrack Overhaul** | Contrastive semantic alignment (`CLAP` positive vs hard-negative margin) + key/mode/stereo lock + RTX 5070 Ti cosmic soundtrack remaster (`droplet-menace`, `interstellar`, `vangelis-cosmos`, `solaris-80s`, `red-coast-elegy`, `glass-minimal`, `arrival-eternity`) | Planned (tonight) |

## 3. Knowledge Corpus & Canon Verification Matrix

| Area | Ground Truth Source | Current Verified State |
|---|---|---|
| Solar System ephemerides | `astronomy-engine` (VSOP87 + ELP2000), cross-checked vs NASA JPL DE440 | **VERIFIED (`v36.89.0`)** — Hero badge & era selector accurately state `VSOP87 · verified vs DE440` |
| Spacecraft & Orbitals | JPL Horizons (`2026-12-14`) & CelesTrak/NORAD GP (`2026-12-15`) | **VERIFIED** — Voyager 1 > 1 light-day (Nov 18, 2026), Europa Clipper flyby (Dec 3, 2026) |
| Three-Body / Death's End Chronology | Crisis Yr 0 = 2008, Deterrence = 2208–2270, Broadcast = 2270–2332, **Bunker Yr 0 = 2333 CE**, 2D Foil = 2400 CE | **VERIFIED (`v36.89.0`)** — `QuietStoryOverlay.tsx` synced (`2070` Crisis, `2271` Broadcast, `2333` Bunker); Act 04 fixed to `book: 2` |
| Act 05 Gaia DR3 Catalog | `public/data/stars.bin`: `18,657` total stars, `11,205` within `≤ 130 ly` | **VERIFIED (`v36.89.0`)** — `PhysicsTruthBar.tsx` displays exact `11,205 ≤130 ly (18,657 total)` |
| Act 06 Photoid Physics | Asteroid-mass `~10¹⁸ kg` at relativistic `v → c` | **VERIFIED (`v36.89.0`)** — `canonVsReality.ts` synced across RU/EN/ZH-CN |
| Act 07 Warp & GW | Fuchs et al. (2024) `v_s < c`; LVK GWTC-5.0 (May 2026) | **VERIFIED (`v36.89.0`)** — Formula punctuation & LVK GWTC-5.0 synced |
| Act 04 Droplet & Fleet | 2,000 warships canon vs 524 rendered; 1 t benchmark vs ~10 t novel | **QUEUED Wave 2 (`v36.90.0`)** — true 2,000-ship instanced fleet (`-28` DC) + mass footnote |
| Act 05 187J3X1 / Landmarks | 187J3X1 observed ~2165 CE; exoplanets `<15 pc` (`48.92 ly`); landmarks `≤49.5 ly` | **QUEUED Wave 2 (`v36.90.0`)** |
| Tomoko Stress Lexicon | `tomoko-stress-lexicon.v1.json` orphaned `"Крупица"`, missing `"фото́ид"`/`"астеро́идной"` | **QUEUED Wave 2 (`v36.90.0`)** |
| Soundtrack Alignment | 9 tracks Ogg Opus; Wave 1 fixed honest labels & Act→Track mapping | **QUEUED Wave 3 (`v36.91.0`)** — semantic CLAP oracle + cosmic remaster |
