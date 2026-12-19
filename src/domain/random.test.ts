import { describe, expect, it } from "vitest";
import { THEME_MOTIFS } from "../engine/audio/motifs";
import { AUDIO_THEME_IDS } from "../state/observatoryStore";
import { xorshiftNoise } from "./random";

describe("xorshiftNoise 32-bit PRNG (v8.0 zero-buzz)", () => {
  it("runs 200k samples without short periodicity and maintains uniform spread in [-1, 1]", () => {
    const startSeed = 0x9e3779b9;
    let seed = startSeed;
    let sum = 0;
    let sqSum = 0;
    const n = 200_000;
    const sampleWindow = new Set<number>();
    let minVal = Infinity;
    let maxVal = -Infinity;
    let repeatedSeed = false;

    for (let i = 0; i < n; i++) {
      const [val, nextSeed] = xorshiftNoise(seed);
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
      if (nextSeed === seed || (i > 0 && nextSeed === startSeed)) {
        repeatedSeed = true;
      }
      if (i < 4096) sampleWindow.add(nextSeed);
      seed = nextSeed;
      sum += val;
      sqSum += val * val;
    }

    expect(minVal).toBeGreaterThanOrEqual(-1);
    expect(maxVal).toBeLessThanOrEqual(1);
    expect(repeatedSeed).toBe(false);
    expect(sampleWindow.size).toBe(4096);
    const mean = sum / n;
    const std = Math.sqrt(sqSum / n - mean * mean);
    expect(Math.abs(mean)).toBeLessThan(0.02);
    expect(std).toBeGreaterThan(0.52);
    expect(std).toBeLessThan(0.63);
  });
});

describe("Music Deck 10-option motif invariants", () => {
  it("provides distinct tempos, flavors, meters, and organ-free arrangements for Kino, Glass, Elegy", () => {
    const tracks = AUDIO_THEME_IDS.filter((id) => id !== "auto");
    expect(tracks).toEqual([
      "interstellar",
      "vangelis-cosmos",
      "kino-pulse",
      "solaris-80s",
      "glass-minimal",
      "red-coast-elegy",
      "droplet-menace",
      "bunker-requiem",
      "arrival-eternity",
    ]);

    const stepMsSet = new Set(tracks.map((id) => THEME_MOTIFS[id].stepMs));
    const flavorSet = new Set(tracks.map((id) => THEME_MOTIFS[id].flavor));
    expect(stepMsSet.size).toBe(9);
    expect(flavorSet.size).toBe(9);

    expect(THEME_MOTIFS["kino-pulse"].organLevel).toBe(0);
    expect(THEME_MOTIFS["glass-minimal"].organLevel).toBe(0);
    expect(THEME_MOTIFS["red-coast-elegy"].organLevel).toBe(0);

    expect(THEME_MOTIFS.interstellar.meterSteps).toBe(6);
    expect(THEME_MOTIFS["droplet-menace"].meterSteps).toBe(6);
    expect(THEME_MOTIFS["bunker-requiem"].meterSteps).toBe(7);
    expect(THEME_MOTIFS["glass-minimal"].meterSteps).toBe(8);
    expect(THEME_MOTIFS["vangelis-cosmos"].meterSteps).toBe(8);
    expect(THEME_MOTIFS["kino-pulse"].meterSteps).toBe(8);
    expect(THEME_MOTIFS["solaris-80s"].meterSteps).toBe(8);
    expect(THEME_MOTIFS["red-coast-elegy"].meterSteps).toBe(8);
    expect(THEME_MOTIFS["arrival-eternity"].meterSteps).toBe(8);
  });
});
