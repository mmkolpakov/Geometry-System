import { describe, expect, it } from "vitest";
import { writeHopfFibrationSegments } from "../domain/geometry4d";
import dimensionsSceneSrc from "./scenes/DimensionsScene.ts?raw";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import { makeTestContext } from "./sceneTestContext";
import { useObservatoryStore } from "../state/observatoryStore";
import type { ScreenLabel } from "./types";
import truthBarSrc from "../ui/hud/PhysicsTruthBar.tsx?raw";

describe("v36.52.0 Hopf Fibration NaN Cache Guard, TruthBar Hopf Branch & Clock Precision Symmetry", () => {
  it("guards initial NaN lastHopfAngles with Number.isFinite so Hopf Fibration S^3 renders on frame 1", () => {
    expect(dimensionsSceneSrc).toContain("!Number.isFinite(this.lastHopfAngles.xw)");

    // Verify writeHopfFibrationSegments emits non-zero finite 3D linked fibers
    const lat = 6;
    const per = 5;
    const steps = 40;
    const out = new Float32Array(lat * per * steps * 2 * 3);
    writeHopfFibrationSegments(
      { xw: 0.4, yz: 0.4, yw: 0, zw: 0, xy: 0, xz: 0 },
      out,
      lat,
      per,
      steps,
      0.92,
    );
    let maxAbs = 0;
    for (let i = 0; i < out.length; i++) {
      expect(Number.isFinite(out[i])).toBe(true);
      const a = Math.abs(out[i]);
      if (a > maxAbs) maxAbs = a;
    }
    expect(maxAbs).toBeGreaterThan(0.5);
  });

  it("displays Hopf Fibration S^3 -> S^2 telemetry in PhysicsTruthBar instead of hyperplane w=0.00", () => {
    expect(truthBarSrc).toContain('dimObject === "hopf"');
    expect(truthBarSrc).toContain("Hopf Fibration · S³→S² · SO(4)");
  });

  it("matches Distant clock (1.000x) and Hovering clock (3-decimal GR) precision in Act 06", () => {
    const ctx = makeTestContext();
    const scene = new PhotoidTimeScene(ctx);
    const state = { ...useObservatoryStore.getState(), photoidMode: "dilation" as const, testMode: true, dilationRsRatio: 0.75 };
    scene.onEnter(ctx, state);
    const labels: ScreenLabel[] = [];
    scene.update(0, 0, state, ctx, labels);
    expect(labels.map(label => label.subtext)).toEqual(["1.000×", "0.500×"]);
    const horizon = labels[1];
    labels.length = 0;
    state.dilationRsRatio = 0.35;
    scene.update(0.016, 0.016, state, ctx, labels);
    expect(labels[1]).toBe(horizon);
    expect(horizon.subtext).toBe("0.806×");
    scene.dispose(ctx);
  });
});
