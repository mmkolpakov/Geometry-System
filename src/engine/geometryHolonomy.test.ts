import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createTriangle, signedAngleInTangentPlane } from "../domain/geometry";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { makeTestContext } from "./sceneTestContext";
import { GeometryCosmosScene } from "./scenes/GeometryCosmosScene";
import {
  computeGwWaveCrestAngleRad,
  computeManifoldScale,
  computeManifoldTiltRad,
  computeManifoldYOffset,
  computeTangentFrameMatrix,
  orientArrowInTangentFrame,
} from "./scenes/geometry/GeometryManifoldBuilder";

function baseGeometryState(overrides: Partial<ObservatoryState> = {}): ObservatoryState {
  return {
    ...useObservatoryStore.getState(),
    act: "geometry-cosmos",
    geometryProbe: "triangle",
    warpMode: false,
    gwRipples: false,
    curvatureK: 1.0,
    triangleScale: 0.85,
    testMode: true,
    ...overrides,
  };
}

describe("Act 07 parallel-transport holonomy & GW geometry invariants", () => {
  it("constructs a right-handed orthonormal tangent frame (det = +1, dot(dir, normal) = 0)", () => {
    const cases: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(1, 0.35, -0.4), new THREE.Vector3(0, 0.7, 0.7)],
      [new THREE.Vector3(-0.8, 0.2, 0.9), new THREE.Vector3(0.4, 0.8, -0.45)],
      [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)], // degenerate parallel input fallback
      [new THREE.Vector3(0.2, -0.5, 0.8), new THREE.Vector3(-0.6, 0.75, 0.27)],
    ];

    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();
    const arrow = new THREE.Group();

    for (const [rawDir, rawNormal] of cases) {
      const m = computeTangentFrameMatrix(rawDir, rawNormal);
      expect(m.determinant()).toBeCloseTo(1, 10);
      m.extractBasis(xAxis, yAxis, zAxis);

      expect(xAxis.length()).toBeCloseTo(1, 10);
      expect(yAxis.length()).toBeCloseTo(1, 10);
      expect(zAxis.length()).toBeCloseTo(1, 10);
      expect(Math.abs(yAxis.dot(zAxis))).toBeLessThan(1e-10);
      expect(Math.abs(xAxis.dot(yAxis))).toBeLessThan(1e-10);
      expect(Math.abs(xAxis.dot(zAxis))).toBeLessThan(1e-10);

      orientArrowInTangentFrame(arrow, rawDir, rawNormal);
      const arrowForward = new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion);
      const arrowNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(arrow.quaternion);
      expect(Math.abs(arrowForward.dot(arrowNormal))).toBeLessThan(1e-6);
      expect(arrowForward.distanceTo(yAxis)).toBeLessThan(1e-6);
      expect(arrowNormal.distanceTo(zAxis)).toBeLessThan(1e-6);
    }
  });

  it.each([
    { K: 1.0, scale: 1.0, label: "unit sphere octant (K=+1, scale=1)" },
    { K: 1.0, scale: 0.85, label: "default sphere (K=+1, scale=0.85)" },
    { K: 0.0, scale: 0.85, label: "flat plane (K=0)" },
    { K: -1.0, scale: 0.85, label: "hyperbolic saddle (K=-1)" },
  ])("maintains strict tangency, unit length, co-located vertex pivot, and exact Gauss-Bonnet holonomy on $label", ({ K, scale }) => {
    const ctx = makeTestContext();
    const scene = new GeometryCosmosScene(ctx);
    try {
      const state = baseGeometryState({ curvatureK: K, triangleScale: scale });
      scene.onEnter(ctx, state);
      scene.update(0.016, 2.5, state, ctx, []);

      // Surface mesh and all curvature probes share the exact same tilt, vertical lift, and scale
      const expectedTilt = computeManifoldTiltRad(K, false);
      const expectedY = computeManifoldYOffset(K, false);
      const expectedScale = computeManifoldScale(K, false);
      for (const obj of [
        scene.curvatureMesh,
        scene.geodesicGroup,
        scene.circleProbeGroup,
        scene.parallelsProbeGroup,
      ]) {
        expect(obj.rotation.x).toBeCloseTo(expectedTilt, 8);
        expect(obj.position.y).toBeCloseTo(expectedY, 8);
        expect(obj.scale.x).toBeCloseTo(expectedScale, 8);
      }

      // Every parallel-transport sample along the closed loop is unit-length and strictly tangent
      expect(scene.holonomySamples.length).toBeGreaterThanOrEqual(120);
      for (const sample of scene.holonomySamples) {
        expect(sample.dir.length()).toBeCloseTo(1, 6);
        expect(sample.normal.length()).toBeCloseTo(1, 6);
        expect(Math.abs(sample.dir.dot(sample.normal))).toBeLessThan(1e-5);

        const qDir = new THREE.Vector3(0, 1, 0).applyQuaternion(sample.quat);
        const qNorm = new THREE.Vector3(0, 0, 1).applyQuaternion(sample.quat);
        expect(Math.abs(qDir.dot(qNorm))).toBeLessThan(1e-5);
        expect(qDir.distanceTo(sample.dir)).toBeLessThan(1e-5);
        expect(qNorm.distanceTo(sample.normal)).toBeLessThan(1e-5);
      }

      // Reference (v0) and returned (vEnd) arrows originate at the exact same Vertex 0 pivot
      // with purely normal micro-separation (zero lateral offset in the tangent plane)
      const first = scene.holonomySamples[0];
      expect(scene.holonomyRefArrow.group.position.length()).toBeLessThan(1e-8);
      const rotOffset = scene.holonomyRotArrow.group.position.clone();
      const rotNormalComp = rotOffset.dot(first.normal);
      const rotLateral = rotOffset.clone().addScaledVector(first.normal, -rotNormalComp);
      expect(rotLateral.length()).toBeLessThan(1e-6);
      expect(rotNormalComp).toBeGreaterThanOrEqual(0);
      expect(rotNormalComp).toBeLessThan(0.02);

      // Exact 3D signed angle between ref arrow +Y and rot arrow +Y matches measuredHolonomyDeg
      const refDir = new THREE.Vector3(0, 1, 0).applyQuaternion(scene.holonomyRefArrow.group.quaternion);
      const rotDir = new THREE.Vector3(0, 1, 0).applyQuaternion(scene.holonomyRotArrow.group.quaternion);
      const arrowAngleDeg = THREE.MathUtils.radToDeg(
        signedAngleInTangentPlane(
          { x: refDir.x, y: refDir.y, z: refDir.z },
          { x: rotDir.x, y: rotDir.y, z: rotDir.z },
          { x: first.normal.x, y: first.normal.y, z: first.normal.z },
        ),
      );
      expect(arrowAngleDeg).toBeCloseTo(scene.measuredHolonomyDeg, 4);

      // Exact Gauss-Bonnet agreement: Δθ = Σ - 180° matches theoretical excess / flat zero / saddle defect
      expect(scene.measuredVertexAnglesDeg).toHaveLength(3);
      const measuredExcessDeg =
        scene.measuredVertexAnglesDeg[0] +
        scene.measuredVertexAnglesDeg[1] +
        scene.measuredVertexAnglesDeg[2] -
        180;

      if (K > 0) {
        const theoreticalExcess = createTriangle("sphere", scale).angleSum - 180;
        expect(scene.measuredHolonomyDeg).toBeCloseTo(theoreticalExcess, 0);
        expect(Math.abs(scene.measuredHolonomyDeg - measuredExcessDeg)).toBeLessThan(0.6);
        expect(scene.holonomyRotArrow.group.visible).toBe(true);
      } else if (K === 0) {
        expect(Math.abs(scene.measuredHolonomyDeg)).toBeLessThan(1e-4);
        expect(Math.abs(measuredExcessDeg)).toBeLessThan(1e-3);
        expect(scene.holonomyRotArrow.group.visible).toBe(false);
      } else {
        expect(scene.measuredHolonomyDeg).toBeLessThan(-30);
        expect(Math.abs(scene.measuredHolonomyDeg - measuredExcessDeg)).toBeLessThan(1.0);
        expect(scene.holonomyRotArrow.group.visible).toBe(true);
      }

      // All 6 breadcrumbs are visible on testMode stop-frame, strictly tangent, and clear of the surface
      expect(scene.holonomyBreadcrumbs).toHaveLength(6);
      const surfTmp = new THREE.Vector3();
      for (const bc of scene.holonomyBreadcrumbs) {
        expect(bc.handle.group.visible).toBe(true);
        const s = scene.holonomySamples[bc.sampleIdx];
        const bcDir = new THREE.Vector3(0, 1, 0).applyQuaternion(bc.handle.group.quaternion);
        expect(Math.abs(bcDir.dot(s.normal))).toBeLessThan(1e-5);
        scene.projectToCurvedSurface(bc.handle.group.position, K, 0, surfTmp);
        const clearance = bc.handle.group.position.distanceTo(surfTmp);
        expect(clearance).toBeGreaterThan(0.065);
      }

      // On testMode stop-frame (t=2.5), sweep arrow sits cleanly away from Vertex 0 so v0 & vEnd stay unobstructed
      expect(scene.holonomySweepArrow.group.visible).toBe(true);
      expect(scene.holonomySweepArrow.group.position.distanceTo(first.pos)).toBeGreaterThan(0.5);
    } finally {
      scene.dispose(ctx);
    }
  });

  it("keeps the GW ripples spacetime plane strictly horizontal with in-phase binary and crest-locked ±22% tidal ring", () => {
    const ctx = makeTestContext();
    const scene = new GeometryCosmosScene(ctx);
    try {
      const state = baseGeometryState({ gwRipples: true, warpMode: false });
      scene.onEnter(ctx, state);
      const r0 = 1.50;
      const amp = 0.22;
      const m = new THREE.Matrix4();
      const pos = new THREE.Vector3();

      for (const elapsed of [0, 1.0, 2.5, 4.2]) {
        scene.update(0.016, elapsed, state, ctx, []);

        expect(scene.curvatureMesh.rotation.x).toBe(0);
        expect(scene.curvatureMesh.rotation.y).toBe(0);
        expect(scene.gwBinaryGroup.visible).toBe(true);
        expect(scene.gwTidalGroup.visible).toBe(true);
        expect(Math.abs(scene.gwBinaryGroup.position.y)).toBeLessThan(0.15);
        expect(scene.gwBinaryGroup.rotation.y).toBeCloseTo(elapsed * 2.4, 6);

        // Verify the maximum-radius axis of the tidal ring coincides strictly with the spiral wave crest at r0
        const thetaCrest = computeGwWaveCrestAngleRad(r0, elapsed);
        expect(Math.sin(-2 * thetaCrest + 4.0 * r0 - 4.8 * elapsed)).toBeCloseTo(1, 10);

        let maxR = -Infinity;
        let minR = Infinity;
        let maxTheta = 0;
        let minTheta = 0;
        for (let i = 0; i < scene.gwTidalMasses.count; i++) {
          scene.gwTidalMasses.getMatrixAt(i, m);
          pos.setFromMatrixPosition(m);
          expect(pos.y).toBeGreaterThanOrEqual(0.2);
          const r = Math.hypot(pos.x, pos.z);
          const th = Math.atan2(pos.z, pos.x);
          const expectedR = r0 * (1 + amp * Math.cos(2 * (th - thetaCrest)));
          expect(r).toBeCloseTo(expectedR, 5);
          if (r > maxR) {
            maxR = r;
            maxTheta = th;
          }
          if (r < minR) {
            minR = r;
            minTheta = th;
          }
        }

        // Exact ±22% tidal stretch/squeeze and exact phase lock (within half-sample step π/32)
        expect(maxR / r0).toBeGreaterThan(1 + amp - 0.01);
        expect(minR / r0).toBeLessThan(1 - amp + 0.01);
        expect(Math.sin(-2 * maxTheta + 4.0 * r0 - 4.8 * elapsed)).toBeGreaterThan(0.96);
        expect(Math.sin(-2 * minTheta + 4.0 * r0 - 4.8 * elapsed)).toBeLessThan(-0.96);
      }
    } finally {
      scene.dispose(ctx);
    }
  });
});
