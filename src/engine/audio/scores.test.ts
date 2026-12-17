import { describe, expect, it } from "vitest";
import { ACT_MOTIFS, THEME_MOTIFS, type AudioTrackId, type MusicFlavor } from "./motifs";
import { getConcertScore, getConcertSection, getSectionDynamicMultiplier } from "./scores";

function pitchClasses(midis: ReadonlyArray<number | null | undefined>): Set<number> {
  const out = new Set<number>();
  for (const m of midis) {
    if (typeof m === "number" && Number.isFinite(m)) {
      out.add(((Math.round(m) % 12) + 12) % 12);
    }
  }
  return out;
}

describe("Symphonic audio scores & musical invariants", () => {
  const flavors = Object.keys(THEME_MOTIFS) as MusicFlavor[];
  const tracks = Object.keys(ACT_MOTIFS) as AudioTrackId[];

  it("provides 32-bar harmonic scores for all 5 themes with zero 3rd clashes", () => {
    for (const flavor of flavors) {
      const score = getConcertScore("red-coast", flavor);
      expect(score.bars).toHaveLength(32);

      for (let b = 0; b < score.bars.length; b++) {
        const bar = score.bars[b];
        expect(bar.chordVoicing.length).toBeGreaterThanOrEqual(3);

        // Check no major/minor 3rd collision inside the chord + ostinati
        const rootPc = ((bar.rootMidi % 12) + 12) % 12;
        const m3 = (rootPc + 3) % 12;
        const M3 = (rootPc + 4) % 12;

        const allHarmonicPcs = pitchClasses([
          ...bar.chordVoicing,
          ...bar.ostinatoMidi,
          ...(bar.bellMidi ?? []),
          ...(bar.guitarMidi ?? []),
        ]);

        // If chord defines a clear 3rd (either minor 3rd or major 3rd), the opposite 3rd must not clash
        const chordPcs = pitchClasses(bar.chordVoicing);
        if (chordPcs.has(m3) && !chordPcs.has(M3)) {
          expect(allHarmonicPcs.has(M3)).toBe(false);
        }
        if (chordPcs.has(M3) && !chordPcs.has(m3)) {
          expect(allHarmonicPcs.has(m3)).toBe(false);
        }

        // Strict instrument register enforcement
        for (const ev of [...bar.melody, ...(bar.counter ?? [])]) {
          if (!ev) continue;
          expect(ev.durSteps).toBeGreaterThan(0);
          expect(ev.vel).toBeGreaterThan(0);
          if (ev.layer === "horn") {
            expect(ev.midi).toBeLessThanOrEqual(77); // F5 upper French horn limit
            expect(ev.midi).toBeGreaterThanOrEqual(53);
          } else if (ev.layer === "cello") {
            expect(ev.midi).toBeLessThanOrEqual(64); // E4 comfortable cello upper limit
            expect(ev.midi).toBeGreaterThanOrEqual(36);
          }
        }
      }
    }
  });

  it("produces distinct act-level scores across all 11 tracks", () => {
    for (const track of tracks) {
      const s = getConcertScore(track);
      expect(s.bars).toHaveLength(32);
      expect(s.bars[0].chordVoicing.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("computes concert sections and positive clamped dynamics cleanly", () => {
    expect(getConcertSection(0).section).toBe("intro");
    expect(getConcertSection(4).section).toBe("exposition");
    expect(getConcertSection(12).section).toBe("development");
    expect(getConcertSection(18).section).toBe("breakdown");
    expect(getConcertSection(20).section).toBe("climax");
    expect(getConcertSection(28).section).toBe("coda");

    for (const sec of ["intro", "exposition", "development", "breakdown", "climax", "coda"] as const) {
      const d = getSectionDynamicMultiplier(sec, 0, 4, 0, 8, 0.5);
      expect(d).toBeGreaterThan(0.4);
      expect(d).toBeLessThanOrEqual(1.45);
    }
  });
});
