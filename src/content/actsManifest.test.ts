// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { existsSync } from "node:fs";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ACT_DEFAULT_TRACK, ACT_MANIFEST, ACT_MANIFEST_BY_ID, ACT_MEDALLION_MAP } from "./acts.manifest";
import { OBSERVATORY_ACTS } from "./acts";
import { UI_STRINGS } from "./uiStrings";
import { SOUNDTRACK_PROFILES } from "../engine/audio/motifs";

describe("single-source act manifest", () => {
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();

  it("covers the ten acts in canonical order with valid assets and soundtrack profiles", () => {
    expect(ACT_MANIFEST).toHaveLength(10);
    expect(new Set(ACT_MANIFEST.map((entry) => entry.id)).size).toBe(10);
    expect(ACT_MANIFEST.map((entry) => entry.id)).toEqual(OBSERVATORY_ACTS.map((act) => act.id));
    for (const entry of ACT_MANIFEST) {
      expect(ACT_MANIFEST_BY_ID[entry.id]).toBe(entry);
      expect(ACT_DEFAULT_TRACK[entry.id]).toBe(entry.defaultTrack);
      expect(ACT_MEDALLION_MAP[entry.id]).toBe(entry.medallionSrc);
      expect(existsSync(resolve(cwd, "public", entry.medallionSrc))).toBe(true);
      expect(SOUNDTRACK_PROFILES[entry.defaultTrack]).toBeDefined();
      expect(existsSync(resolve(cwd, "public/audio/tracks", `${entry.defaultTrack}.ogg`))).toBe(true);
    }
  });

  it("keeps RU, EN, and ZH-CN UI key sets identical and non-empty", () => {
    const bundles = Object.values(UI_STRINGS);
    const keys = Object.keys(bundles[0]).sort();
    for (const bundle of bundles) {
      expect(Object.keys(bundle).sort()).toEqual(keys);
      expect(Object.values(bundle).every((value) => value !== "")).toBe(true);
    }
  });
});
