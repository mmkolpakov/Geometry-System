import { describe, expect, it } from "vitest";
import { act09AuditPasses, validateCoverageManifest } from "../../scripts/render-audit-helpers.mjs";
import { VISUAL_MATRIX } from "../../scripts/visual-matrix.manifest.mjs";

describe("visual matrix SSOT", () => {
  it("rejects a manifest with an act removed", () => {
    const release = VISUAL_MATRIX.release.filter((frame) => frame.act !== "geometry-cosmos");
    const errors = validateCoverageManifest({ ...VISUAL_MATRIX, release });
    expect(errors.some((error) => error.includes("geometry-cosmos"))).toBe(true);
  });

  it("rejects a manifest with a required submode removed", () => {
    const release = VISUAL_MATRIX.release.filter(
      (frame) => !(frame.act === "geometry-cosmos" && frame.mode === "gwRipples"),
    );
    const errors = validateCoverageManifest({ ...VISUAL_MATRIX, release });
    expect(errors.some((error) => error.includes("geometry-cosmos/gwRipples"))).toBe(true);
  });

  it("rejects an empty PR tier", () => {
    const errors = validateCoverageManifest({ ...VISUAL_MATRIX, pr: [] });
    expect(errors.some((error) => error.includes("pr tier"))).toBe(true);
  });

  it("rejects a PR tier with an act removed", () => {
    const pr = VISUAL_MATRIX.pr.filter((frame) => frame.act !== "pocket-universe");
    const errors = validateCoverageManifest({ ...VISUAL_MATRIX, pr });
    expect(errors.some((error) => error.includes("pr tier missing act pocket-universe"))).toBe(true);
  });

  it("requires every Act 09 readiness and asset invariant", () => {
    const valid = {
      act: "pocket-universe",
      ready: true,
      glbLoaded: true,
      fallback: false,
      invariantsFailed: 0,
    };
    expect(act09AuditPasses(valid)).toBe(true);
    for (const patch of [
      { ready: false },
      { glbLoaded: false },
      { fallback: true },
      { invariantsFailed: 1 },
    ]) {
      expect(act09AuditPasses({ ...valid, ...patch })).toBe(false);
    }
  });
});
