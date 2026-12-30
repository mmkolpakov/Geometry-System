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
| `v36.89.0` | `880958d` | **Zero-Jump Monotonic Optical Scale, Camera Physics, UX/UI & Epistemic Truth** | Zero 1-frame click jumps (`Δscale=0.0`), strictly monotonic zoom-in, non-void landing zoom-out, multi-body collision, portrait FOV Acts 02–10, pinned Music Deck volume/credits, aligned Year slider, cold-route loader, honest `VSOP87 · verified vs DE440`, Bunker Era `2333 CE`, truthful audio labels & Act→Track mapping | **Deployed** (Pages `200`, `aek` `a_9f9e2c84ed69b835`) |
| `v36.90.0` | `9a036ec` | **Photorealism, Performance, Act 08/10 Visual Clarity & Deep Corpus Re-Audit** | Analytical Lommel-Seeliger Moon + Earthshine + fixed lunar craft scale, IGN-dithered star halos (zero Mach rings), Surface Sky 3-sun contrast + daylight scrim, Droplet chrome rim + authentic 2,000-ship fleet (`1,476` wedge `InstancedMesh` + `1,856` drives), Act 08 instancing (`-34` DC) + entry 3D orientation labels for Acts 08 & 10, 9 `.jpg→.webp` (`-46 KB`), 187J3X1 `~2165 CE`, `tomoko-stress-lexicon`, `render-audit` SSOT fix | **Deployed** (Pages `200`, `aek` `a_2f2fc924dd0e2241`) |
| `v36.91.0` | `b049289` | **2026–2027 Semantic Music Oracle (CLAP) & RTX 5070 Ti Cosmic Soundtrack Overhaul** | Added `scripts/audit_music_semantic.py` (`laion/larger_clap_music_and_speech` + Meta `audiobox-aesthetics`); remastered 5 drifted cues (`vangelis-cosmos`, `interstellar`, `solaris-80s`, `droplet-menace`, `bunker-requiem`) from 39 GPU candidates; mean CLAP margin `-0.0999 → +0.0392 (+0.1391)`, `9/9` minor keys, `9/9` `A6` anti-beeper, `9/9` `P11–P14`, `-78 KiB` audio footprint | **Deployed** (Release `v36.91.0`, `aek` `a_6aa8281706ce4436`) |
| `v36.92.0` | `e35a750` | **Tomoko Natural 1.0× BF16 Voices, Observatory Curator UX & Code-Diet** | Rebuilt all 30/30 RU/EN/ZH-CN voices natively at 1.0× full-sentence BF16 (`Qwen3-TTS-12Hz-1.7B-CustomVoice` `vivian`, `40 kbps` fullband Opus, `-16.0 LUFS`, zero `0.72×` WSOLA stretching/chopping; mean Meta Audiobox `PQ 7.933 / CE 6.155`, Whisper ASR verified 30/30); removed robotic `window.speechSynthesis` fallback (`useTomokoSpeech.ts` studio-only + ownership-safe ducking + live progress bar); repositioned Tomoko as calm Observatory Audio-Guide / Curator (`TomokoNarratorPanel.tsx`, `QuietPostActionTray.tsx`); pruned dead `scalePhysical`/`scaleReal` UI & `-586` net LOC | **Deployed** (Release `v36.92.0`, `aek` `a_6ae141c468372bbd`) |
| `v36.93.0` | `d51276b` | **Live 12-Shot Showcase Gallery Refresh & SSOT Audit Version Sync** | Recaptured all 12 `docs/images/*.png` README gallery screenshots from live `v36.92.0` build; wired `window.__EPHEMERIS_AUDIT__.version` via Vite `__APP_VERSION__` from `package.json` SSOT; verified 6/6 responsive viewports (`360px` to `4K 3840×2160`) | **Deployed** (Release `v36.93.0`, `aek` `a_2ac6101be3322e74`) |
| `v36.94.0` | *Hotfix* | **Zero-Flicker Continuous Earth Orbits & Stable Satellite Zoom** | Eliminated hard binary `zoomedOutFromHero` (`d > 1.35`) orbit & deep-space satellite pop-in/out (`SolarSystemScene.ts`); added C1-continuous `uGlobalFade` shader ramp to `SolarBeltBuilder.ts` + `setOrbitOpacityFactor` (`SolarPlanetBuilder.ts`); lowered overview `camera.near` (`0.015 → 0.003`) and disabled premature `frustumCulled` on all Earth satellite orbit rings & GLB craft (`SolarSatellitesController.ts`, `modelUtils.ts`); scaled JWST to balanced `0.56`; added `opticalScaling.test.ts` continuous zoom regression oracle (`369/369` Vitest) | Verifying |

## 3. Knowledge Corpus & Canon Verification Matrix

| Area | Ground Truth Source | Current Verified State |
|---|---|---|
| Solar System ephemerides | `astronomy-engine` (VSOP87 + ELP2000), cross-checked vs NASA JPL DE440 | **VERIFIED (`v36.89.0`)** — Hero badge & era selector accurately state `VSOP87 · verified vs DE440` |
| Spacecraft & Orbitals | JPL Horizons (`2026-12-14`) & CelesTrak/NORAD GP (`2026-12-15`) | **VERIFIED** — Voyager 1 > 1 light-day (Nov 18, 2026), Europa Clipper flyby (Dec 3, 2026) |
| Three-Body / Death's End Chronology | Crisis Yr 0 = 2008, Deterrence = 2208–2270, Broadcast = 2270–2332, **Bunker Yr 0 = 2333 CE**, 2D Foil = 2400 CE | **VERIFIED (`v36.89.0`)** — `QuietStoryOverlay.tsx` synced (`2070` Crisis, `2271` Broadcast, `2333` Bunker); Act 04 fixed to `book: 2` |
| Act 05 Gaia DR3 Catalog | `public/data/stars.bin`: `18,657` total stars, `11,205` within `≤ 130 ly` | **VERIFIED (`v36.89.0`)** — `PhysicsTruthBar.tsx` displays exact `11,205 ≤130 ly (18,657 total)` |
| Act 06 Photoid Physics | Asteroid-mass `~10¹⁸ kg` at relativistic `v → c` | **VERIFIED (`v36.89.0`)** — `canonVsReality.ts` synced across RU/EN/ZH-CN |
| Act 07 Warp & GW | Fuchs et al. (2024) `v_s < c`; LVK GWTC-5.0 (May 2026) | **VERIFIED (`v36.89.0`)** — Formula punctuation & LVK GWTC-5.0 synced |
| Act 04 Droplet & Fleet | 2,000 warships canon vs 524 rendered | **VERIFIED (`v36.90.0`)** — authentic 2,000-ship instanced fleet (`1,476` distant wedges + `524` close/hero ships, `1,856` far drives) + liquid-chrome rim |
| Act 05 187J3X1 / Landmarks | 187J3X1 observed ~2165 CE (`49.5 ly` floor 2114); landmarks `≤49.5 ly` | **VERIFIED (`v36.90.0`)** — `tomokoGuide.ts` & `landmarksCrossed` (`≤ 50 ly`) synced across RU/EN/ZH-CN |
| Tomoko Stress Lexicon | `tomoko-stress-lexicon.v1.json` orphaned `"Крупица"`, missing `"фото́ид"`/`"астеро́идной"` | **VERIFIED (`v36.90.0`)** — orphaned entry removed, new trap words added |
| Act 08 & Act 10 On-Canvas Clarity | Abstract 4D/6D/CCC scenes hid all 3D labels on entry | **VERIFIED (`v36.90.0`)** — 3 non-overlapping 3D orientation labels visible on entry (`labelOverlay.ts`) + plain-language captions (`canonManifest.ts`) |
| Soundtrack Alignment | 9 tracks Ogg Opus; Wave 1 fixed honest labels & Act→Track mapping | **VERIFIED (`v36.91.0`)** — `scripts/audit_music_semantic.py` (CLAP + Audiobox) + 5/9 RTX 5070 Ti remaster (`-0.0999 → +0.0392` mean CLAP margin, `9/9` minor keys, `9/9` `A6`, `9/9` `P11–P14`) |
| Tomoko Voice Naturalness | 30/30 studio Ogg Opus voices + Observatory Curator audio-guide UX | **VERIFIED (`v36.92.0`)** — native 1.0× BF16 full-sentence `Qwen3-TTS-1.7B-CustomVoice` (`40 kbps` Opus, mean `PQ 7.933 / CE 6.155`, 30/30 Whisper ASR + `V1–V3` PASS), zero `SpeechSynthesis` fallback, Curator progress bar |
