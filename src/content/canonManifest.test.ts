import { describe, expect, it } from "vitest";
import { OBSERVATORY_ACTS } from "./acts";
import { CANON_MANIFEST } from "./canonManifest";

describe("v35.0 CanonManifest & Animation-Canon Director Contracts", () => {
  it("covers all 10 canonical OBSERVATORY_ACTS in exact order with camera presets", () => {
    expect(OBSERVATORY_ACTS).toHaveLength(10);
    for (const act of OBSERVATORY_ACTS) {
      const entry = CANON_MANIFEST[act.id];
      expect(entry, `Missing CANON_MANIFEST entry for ${act.id}`).toBeDefined();
      expect(entry.actId).toBe(act.id);
      expect(entry.cameraPresets.length).toBeGreaterThanOrEqual(2);
      for (const loc of ["ru", "en", "zh-CN"] as const) {
        expect(entry.eraLabel[loc].length).toBeGreaterThan(3);
        expect(entry.ctaLabel[loc].length).toBeGreaterThan(2);
        expect(entry.postFormula[loc].length).toBeGreaterThan(4);
        expect(entry.postFormula[loc]).not.toMatch(/T_eq|\^\(1\/4\)|E_k|r_s|v_s|Ω_total|Ω_m|Ω_Λ/);
        expect(entry.postSub[loc]).not.toMatch(/T_eq|\^\(1\/4\)|E_k|r_s|v_s|Ω_total|Ω_m|Ω_Λ/);
      }
    }
  });

  it("enforces Waterdrop 2015 mirror camera + silence lead-in and My Three-Body S4 4D/2D/Pluto views", () => {
    const droplet = CANON_MANIFEST["droplet-qcd"];
    expect(droplet.silenceLeadIn).toBe(true);
    expect(droplet.cameraPresets.some((p) => p.id === "waterdrop-mirror")).toBe(true);
    expect(droplet.postFormula.ru).toContain("108,2");

    const dims = CANON_MANIFEST.dimensions;
    const dimIds = dims.cameraPresets.map((p) => p.id);
    expect(dimIds).toContain("cutaway-4d");
    expect(dimIds).toContain("foil-scroll");
    expect(dimIds).toContain("pluto-museum");
  });

  it("keeps exact Proxima & Gaia DR3 metrology and bans patronizing AI subcaptions", () => {
    const rc = CANON_MANIFEST["red-coast"];
    expect(rc.heroHighlight.ru).toBe("8,49");
    expect(rc.postFormula.ru).toContain("4,2465 ± 0,0003");
    expect(rc.postSub.ru).toContain("8,493");

    const df = CANON_MANIFEST["dark-forest"];
    expect(df.postFormula.ru).toContain("130");
    expect(df.postFormula.ru).toContain("50");
    expect(df.postFormula.ru).toContain("11 205");

    const ph = CANON_MANIFEST["photoid-time"];
    expect(ph.book).toBe(3);
    expect(ph.eraLabel.en).toContain("Book III");
    expect(ph.eraLabel.ru).toContain("Книга III");
    expect(ph.eraLabel["zh-CN"]).toContain("第三部");

    const serialized = JSON.stringify(CANON_MANIFEST).toLowerCase();
    expect(serialized).not.toContain("даже если не читали");
    expect(serialized).not.toContain("читать книгу заранее не нужно");
    expect(serialized).not.toContain("углубить");
  });
});
