import { describe, expect, it } from "vitest";
import { CANON_MANIFEST } from "./canonManifest";

describe("v36.49.0 Tri-Locale Hero Headline Grammar & Typographic Purity", () => {
  it("contains zero double-comparatives or duplicate prepositions across all 30 hero headlines", () => {
    const locales = ["ru", "en", "zh-CN"] as const;
    for (const [actId, entry] of Object.entries(CANON_MANIFEST)) {
      for (const locale of locales) {
        const full = `${entry.heroPrefix[locale]}${entry.heroHighlight[locale]}${entry.heroSuffix[locale]}`;
        expect(full, `${actId}/${locale}`).not.toMatch(/exceed\s*>/i);
        expect(full, `${actId}/${locale}`).not.toMatch(/超过\s*>/);
        expect(full, `${actId}/${locale}`).not.toMatch(/\bcrossed\b.+\bacross\b/i);
      }
    }
    expect(
      `${CANON_MANIFEST["geometry-cosmos"].heroPrefix.en}${CANON_MANIFEST["geometry-cosmos"].heroHighlight.en}${CANON_MANIFEST["geometry-cosmos"].heroSuffix.en}`,
    ).toBe("On curved space, triangle angles exceed 180°.");
    expect(
      `${CANON_MANIFEST["geometry-cosmos"].heroPrefix["zh-CN"]}${CANON_MANIFEST["geometry-cosmos"].heroHighlight["zh-CN"]}${CANON_MANIFEST["geometry-cosmos"].heroSuffix["zh-CN"]}`,
    ).toBe("在弯曲度规中，三角形内角和超过 180°。");
  });
});
