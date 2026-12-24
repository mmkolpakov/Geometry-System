import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { solarDate, solarYearsForCalendarYear } from "../domain/systems";
import { useObservatoryStore } from "../state/observatoryStore";
import { makeTestContext } from "./sceneTestContext";
import { evaluatePastoralRidgeHeights, PocketUniverseScene } from "./scenes/PocketUniverseScene";
import { DROPLET_MIRROR_FRAGMENT, WORMHOLE_PORTAL_FRAGMENT } from "./shaders/cosmos";
import type { ScreenLabel } from "./types";

describe("v36.8.0 scene and epoch parity", () => {
  it("projects the portal labels directly above the orb and gate", () => {
    const ctx = makeTestContext();
    const camera = new THREE.PerspectiveCamera(45, 1280 / 720, 0.01, 100);
    camera.position.set(0, 0.38, 2.4);
    camera.updateMatrixWorld();
    ctx.getCameraPosition = (out) => out.copy(camera.position);
    ctx.projectToScreen = (pos) => {
      const p = pos.clone().project(camera);
      return { x: 640 * (1 + p.x), y: 360 * (1 - p.y), visible: Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1 };
    };
    const scene = new PocketUniverseScene(ctx);
    const labels: ScreenLabel[] = [];
    try {
      const state = {
        ...useObservatoryStore.getState(),
        act: "pocket-universe",
        wormholeView: "portal3d",
        testMode: true,
      } as const;
      scene.update(0, 1, state, ctx, labels);
      const next: ScreenLabel[] = [];
      scene.update(0.016, 1.016, state, ctx, next);
      for (const [id, object] of [
        ["pocket-eco-sphere", scene["ecoGroup"]],
        ["pocket-throat", scene["portalApertureMesh"]],
      ] as const) {
        const anchor = ctx.projectToScreen(object.getWorldPosition(new THREE.Vector3()));
        const label = labels.find((item) => item.id === id)!;
        expect(next.find((item) => item.id === id)).toBe(label);
        expect(label.visible).toBe(true);
        expect(Math.abs(label.x - anchor.x)).toBeLessThan(25);
        expect(label.y).toBeLessThan(anchor.y);
      }
    } finally {
      scene.dispose(ctx);
    }
  });

  it("keeps the distant groves out of the foreground and gate corridors", () => {
    const ctx = makeTestContext();
    const scene = new PocketUniverseScene(ctx);
    try {
      const foliage = scene["oakFoliageInstanced"];
      const matrix = new THREE.Matrix4();
      let distantCount = 0;
      for (let i = 0; i < foliage.count; i++) {
        foliage.getMatrixAt(i, matrix);
        const { x, z } = new THREE.Vector3().setFromMatrixPosition(matrix);
        const radius = Math.hypot(x, z);
        if (radius < 2) continue;
        expect(radius).toBeGreaterThanOrEqual(2.5);
        expect(radius).toBeLessThanOrEqual(6.2);
        expect(z > 0.8 && Math.abs(x) < 2.2).toBe(false);
        expect(z < -0.64 && Math.abs(x) < 0.36).toBe(false);
        distantCount++;
      }
      expect(distantCount).toBe(56);
    } finally {
      scene.dispose(ctx);
    }
  });

  it("keeps both alpine layers finite and continuous at the azimuth seam", () => {
    const samples = Array.from({ length: 721 }, (_, i) => evaluatePastoralRidgeHeights((i - 360) * Math.PI / 360));
    expect(samples[0]).toEqual(samples[720]);
    for (const [layer, minimum] of [["farHeight", 0.08], ["nearHeight", 0.045]] as const) {
      const heights = samples.map((sample) => sample[layer]);
      expect(heights.every(Number.isFinite)).toBe(true);
      expect(Math.max(...heights)).toBeGreaterThanOrEqual(minimum);
    }
  });

  it("agrees with the real-2026 UTC epoch", () => {
    for (let year = 2000; year <= 2420; year++) {
      expect(solarDate(solarYearsForCalendarYear(year)).getUTCFullYear()).toBe(year);
    }
    expect(solarYearsForCalendarYear(2026)).toBe(SOLAR_ERA_DEFAULT_YEARS["real-2026"]);
    const date = solarDate(SOLAR_ERA_DEFAULT_YEARS["real-2026"]);
    expect(date.getUTCFullYear()).toBe(2026);
    expect(date.toISOString().slice(0, 10)).toBe("2026-12-14");
  });

  it("keeps literal smoothstep intervals ascending and declares the scene uniforms", () => {
    for (const [shader, names] of [
      [WORMHOLE_PORTAL_FRAGMENT, ["uPortalCenter", "uThroatB0", "uStarEnvMap"]],
      [DROPLET_MIRROR_FRAGMENT, ["uBreachWorldPos", "uBreachWorldPos2", "uPlanetMap"]],
    ] as const) {
      const uniforms = new Set(Array.from(shader.matchAll(/uniform\s+\w+\s+(\w+)\s*;/g), m => m[1]));
      for (const name of names) expect(uniforms.has(name)).toBe(true);
      const edges = [...shader.matchAll(/smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g)];
      expect(edges.length).toBeGreaterThan(0);
      for (const [, low, high] of edges) expect(Number(low)).toBeLessThan(Number(high));
    }
  });
});
