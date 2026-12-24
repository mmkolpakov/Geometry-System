# Three-Body Animation Visual Canon (`v35.0`)

Reference benchmark complementing `act-01..10` JSON libraries (`docs/reference-library/`) and `src/content/canonManifest.ts`.

## 1. Three Animation Canons Audited
1. ***Waterdrop* (水滴, Wang Ren, 2015)** — 14-min independent architectural sci-fi short endorsed by Liu Cixin (*"the Three-Body movie I have in mind"*):
   - **Adopted:** Macro mirror reflection of the 2,000-ship fleet and Jupiter on the 3.5 m strong-interaction Droplet (`waterdrop-mirror` camera preset + analytical ray-traced `DROPLET_MIRROR_FRAGMENT`), absolute cosmic vacuum silence lead-in (`"vacuum-silence"` procedural WebAudio gate, 0 KB).
   - **Rejected (`REFUTED`):** Per-frame 6-pass `CubeCamera` over 2,000 ships (breaks 60 fps budget).
2. ***My Three-Body* (我的三体, Bilibili / Shenyou, S3 *Legend of Zhang Beihai* 2020 & S4 *Chapter of Cheng Xin* 2024):**
   - **Adopted:** Cold silent Doomsday Battle kinetic realism; 4D Tomb interior cutaway (`vault4d` default instead of textbook wireframe tesseract); Dual-Vector Foil 2D unrolling (`foil-scroll` + `"glass-crunch"` procedural WebAudio, 0 KB) and Pluto horizon vista (`pluto-museum`); concise transient Era Title Cards (`EraTitleCard.tsx`, 1.85 s, 0 interactive controls).
3. ***The Three-Body Problem* Donghua (三体, Bilibili / YHKT Entertainment, 2022–2023):**
   - **Adopted:** Monumental hard-sci-fi scale contrast and chiaroscuro cosmic lighting.
   - **Rejected (`REFUTED`):** Neon-glitch gaming HUD, scanlines, and stylized action-boss anime Sophon (we keep the calm 4:5 museum narrator Tomoko from `public/images/tomoko-atlas.webp` faithful to Liu Cixin's novels and Tencent's restraint).

## 2. Canonical Lighting Correction for Act 09 (`pocket-universe`)
- In Liu Cixin's *Death's End*, Pocket Universe No. 647 is a 1 km³ pastoral sanctuary (cottage, wheat field, brook, fishbowl, monolithic doorway into black vacuum) — NOT a concrete industrial bunker.
- `v35.0` upgrades Act 09 from flat grey daylight into golden-hour chiaroscuro while preserving every canonical pastoral element.
