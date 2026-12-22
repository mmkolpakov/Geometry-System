import { describe, expect, it } from "vitest";
import rawPocket647Layout from "../../data/layouts/pocket-647.v1.json";
import {
  computeChimneyRimAnchor,
  computePocket647LayoutHash,
  type Pocket647LayoutV1,
} from "../../data/layoutHash";
import {
  applyEnvironmentOverride,
  getActBudget,
  getActCameraPreset,
  getActEnvironmentBase,
  SCENE_PROFILES_V1,
} from "../../data/sceneProfiles";
import { ACT_ORDER } from "../../state/observatoryStore";
import { RuntimeTraceRing } from "./traceRing";

describe("RuntimeTraceRing & declarative data seams (v33.31)", () => {
  it("records lifecycle spans in bounded circular buffer, tracks dropped count, and filters queries", () => {
    const ring = new RuntimeTraceRing(16);
    for (let i = 0; i < 20; i++) {
      ring.emit({
        kind: i % 2 === 0 ? "act:enter" : "act:exit",
        act: i % 2 === 0 ? "red-coast" : "three-suns",
        label: `span-${i}`,
        durationMs: i * 1.5,
        geometriesDelta: i % 2 === 1 ? 2 : 0,
        tsMs: 100 + i,
      });
    }
    const full = ring.snapshot();
    expect(full.version).toBe("ephemeris.trace.v1");
    expect(full.counters.totalEmitted).toBe(20);
    expect(full.counters.buffered).toBe(16);
    expect(full.counters.dropped).toBe(4);
    expect(full.spans).toHaveLength(16);
    expect(full.spans[0].seq).toBe(5);
    expect(full.spans[15].seq).toBe(20);

    const filtered = ring.snapshot({ sinceSeq: 16, kind: "act:exit" });
    expect(filtered.spans.map((s) => s.seq)).toEqual([18, 20]);

    ring.recordDrsStep(0.88, 26.4);
    ring.recordDrsStep(0.78, 28.1);
    const drsSnap = ring.snapshot({ limit: 2 });
    expect(drsSnap.spans).toHaveLength(2);
    expect(drsSnap.drs.steps).toBe(2);
    expect(drsSnap.drs.minScale).toBe(0.78);
    expect(drsSnap.drs.lastScale).toBe(0.78);

    ring.emit({ kind: "error", act: "pocket-universe", label: "fault", ok: false, detail: "injected" });
    expect(ring.getCounters().errorCount).toBe(1);

    ring.reset();
    expect(ring.getCounters().totalEmitted).toBe(0);
    expect(ring.snapshot().spans).toHaveLength(0);
  });

  it("provides declarative camera, environment, and render budgets for all 10 acts", () => {
    for (const act of ACT_ORDER) {
      expect(SCENE_PROFILES_V1.acts[act]).toBeDefined();
      const cam = getActCameraPreset(act);
      expect(cam.pos).toHaveLength(3);
      expect(cam.target).toHaveLength(3);
      expect(cam.fov).toBeGreaterThanOrEqual(20);
      const env = getActEnvironmentBase(act);
      expect(env.fog).toBeNull();
      const budget = getActBudget(act);
      expect(budget.drawCallsMax).toBeGreaterThan(0);
      expect(budget.trianglesMax).toBeGreaterThan(0);
      expect(budget.texturesMax).toBeGreaterThan(0);
    }

    const overriddenCam = getActCameraPreset("red-coast", {
      "red-coast": { camera: { fov: 50, pos: [1, 2, 3] } },
    });
    expect(overriddenCam.fov).toBe(50);
    expect(overriddenCam.pos).toEqual([1, 2, 3]);

    const { env: overriddenEnv, source } = applyEnvironmentOverride(
      "red-coast",
      getActEnvironmentBase("red-coast"),
      { "red-coast": { environment: { bloomStrength: 0.55 } } },
    );
    expect(source).toBe("imported");
    expect(overriddenEnv.bloomStrength).toBe(0.55);
  });

  it("computes deterministic cross-toolchain Act 09 layoutHash and chimney anchor from pocket-647.v1.json", () => {
    const layout = rawPocket647Layout as Pocket647LayoutV1;
    const h1 = computePocket647LayoutHash(layout);
    const h2 = computePocket647LayoutHash({
      ...layout,
      oaks: [...layout.oaks].reverse(),
    });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{8}$/);

    const anchor = computeChimneyRimAnchor(layout);
    expect(anchor.x).toBeCloseTo(-0.67, 4);
    expect(anchor.zThree).toBeCloseTo(-0.295, 4);
    expect(anchor.rimOffsetAboveGround).toBeCloseTo(0.624 - 0.012, 4);
  });
});
