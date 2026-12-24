import { describe, expect, it } from "vitest";
import { CURVATURE_SURFACE_FRAGMENT } from "./shaders/cosmos";

describe("v36.30 Act 07 Smoked-Glass Obsidian Manifold & Tomoko Gold Harmony", () => {
  it("restrains minor manifold coordinate lines below major meridians and adds Fresnel glass specular sheen", () => {
    const gridWeights = CURVATURE_SURFACE_FRAGMENT.match(/line \* ([0-9.]+) \+ majorR \* ([0-9.]+)/);
    expect(gridWeights).not.toBeNull();
    const minorWeight = Number(gridWeights![1]);
    const majorWeight = Number(gridWeights![2]);
    expect(minorWeight).toBeGreaterThan(0.15);
    expect(minorWeight).toBeLessThan(majorWeight);
    expect(CURVATURE_SURFACE_FRAGMENT).toContain("glassSpec");
    expect(CURVATURE_SURFACE_FRAGMENT).toContain("rimCol * (fresnel *");
  });
});
