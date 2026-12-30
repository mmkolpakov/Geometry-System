import * as THREE from "three";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ALPHA_CEN_AB_PRESET, TRAPPIST_1_PRESET } from "../data/starSystems";
import { ASTRO } from "../domain/constants";
import {
  angularDiameterToPixels,
  AU_KM,
  computeCloseupBlend,
  computeOpticalBodyScale,
  computeOpticalMoonScale,
  computeTrueAngularDiameterRad,
  computeViewDirectionGate,
  computeViewGatedCloseupBlend,
  resolveOpticalFocusHostId,
  type OpticalBodyKind,
} from "../domain/opticalScale";
import { systemSnapshot } from "../domain/systems";
import type { SolarFramePreset } from "../state/observatoryStore";
import { makeTestContext } from "./sceneTestContext";
import { PresetStarSystemRenderer } from "./scenes/solar/PresetStarSystemRenderer";
import { PLANET_VISUALS, type TargetEntry } from "./scenes/solar/solarConfig";
import { SolarPlanetBuilder } from "./scenes/solar/SolarPlanetBuilder";

const PBT_RUNS = 250;
const PBT_SCENE_RUNS = 200;
const PBT_SEED = 20261230;

const posDouble = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function makeOpticalTestContext() {
  const ctx = makeTestContext();
  const tex = new THREE.Texture();
  Object.assign(ctx.assets, {
    earthCloudsTex: tex,
    earthCityLightsTex: tex,
    saturnRingTex: tex,
    mercuryTex: tex,
    uranusTex: tex,
    gasBandBumpTex: tex,
  });
  return ctx;
}

describe("PBT: first-principles planetary optics domain laws (opticalScale.ts)", () => {
  it("computeTrueAngularDiameterRad is finite, scale-invariant, strictly monotonic, and tangent-invertible", () => {
    fc.assert(
      fc.property(
        posDouble(1, 1e8),
        posDouble(10, 1e12),
        posDouble(0.01, 1e4),
        (radiusKm, distKm, k) => {
          const theta = computeTrueAngularDiameterRad(radiusKm, distKm);
          expect(Number.isFinite(theta)).toBe(true);
          expect(theta).toBeGreaterThanOrEqual(0);
          expect(theta).toBeLessThan(Math.PI);

          // Homogeneity of degree 0: theta(k*R, k*D) == theta(R, D)
          const thetaScaled = computeTrueAngularDiameterRad(radiusKm * k, distKm * k);
          expect(Math.abs(thetaScaled - theta)).toBeLessThanOrEqual(1e-12);

          // Inverse tangent identity: tan(theta/2) == R/D (well-conditioned away from atan(x)->pi/2 pole)
          if (radiusKm / distKm < 1e3) {
            const recovered = Math.tan(theta * 0.5);
            expect(Math.abs(recovered - radiusKm / distKm)).toBeLessThanOrEqual(
              Math.max(1e-12, (radiusKm / distKm) * 1e-10),
            );
          }

          // Monotonicity in R and D (away from float underflow)
          if (radiusKm / distKm > 1e-11 && radiusKm / distKm < 1e6) {
            expect(computeTrueAngularDiameterRad(radiusKm * 1.1, distKm)).toBeGreaterThan(theta);
            expect(computeTrueAngularDiameterRad(radiusKm, distKm * 1.1)).toBeLessThan(theta);
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );

    // Non-positive / non-finite guard
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
          fc.constant(Number.NEGATIVE_INFINITY),
          fc.double({ min: -1e6, max: 0, noNaN: true }),
        ),
        posDouble(1, 1e9),
        (bad, good) => {
          expect(computeTrueAngularDiameterRad(bad, good)).toBe(0);
          expect(computeTrueAngularDiameterRad(good, bad)).toBe(0);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("angularDiameterToPixels is finite, linear in viewport height, monotonic in angle/FOV, and full-FOV calibrated", () => {
    fc.assert(
      fc.property(
        posDouble(1e-7, Math.PI * 0.9),
        posDouble(5, 160),
        posDouble(200, 4320),
        posDouble(0.25, 4),
        (angRad, fovDeg, heightPx, scaleH) => {
          const px = angularDiameterToPixels(angRad, fovDeg, heightPx);
          expect(Number.isFinite(px)).toBe(true);
          expect(px).toBeGreaterThanOrEqual(0);

          // Linear homogeneity in viewport height
          const pxScaled = angularDiameterToPixels(angRad, fovDeg, heightPx * scaleH);
          expect(Math.abs(pxScaled - px * scaleH)).toBeLessThanOrEqual(
            Math.max(1e-9, px * scaleH * 1e-11),
          );

          // Monotonicity in angle and FOV
          const largerAng = Math.min(Math.PI * 0.98, angRad * 1.05);
          if (largerAng > angRad + 1e-10) {
            expect(angularDiameterToPixels(largerAng, fovDeg, heightPx)).toBeGreaterThanOrEqual(px);
          }
          expect(angularDiameterToPixels(angRad, fovDeg * 1.05, heightPx)).toBeLessThanOrEqual(
            px + 1e-12,
          );

          // Exact full-FOV calibration: angular diameter == fovRad -> viewportHeightPx
          const fullFovRad = (fovDeg * Math.PI) / 180;
          const fullPx = angularDiameterToPixels(fullFovRad, fovDeg, heightPx);
          expect(Math.abs(fullPx - heightPx)).toBeLessThanOrEqual(1e-6 * heightPx);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeCloseupBlend is ratio-invariant, monotonic, plateau-exact, and C2-Lipschitz continuous in log-distance", () => {
    fc.assert(
      fc.property(
        posDouble(1e-4, 500),
        posDouble(1e-4, 500),
        posDouble(1e-4, 20),
        posDouble(0.05, 50),
        fc.boolean(),
        (d1, d2, bodyR, k, isStar) => {
          const loDist = Math.min(d1, d2);
          const hiDist = Math.max(d1, d2);

          // Force overview invariant
          expect(computeCloseupBlend(loDist, bodyR, isStar, true)).toBe(0);

          const bLo = computeCloseupBlend(loDist, bodyR, isStar, false);
          const bHi = computeCloseupBlend(hiDist, bodyR, isStar, false);
          expect(Number.isFinite(bLo)).toBe(true);
          expect(Number.isFinite(bHi)).toBe(true);
          expect(bLo).toBeGreaterThanOrEqual(0);
          expect(bLo).toBeLessThanOrEqual(1);
          expect(bHi).toBeGreaterThanOrEqual(0);
          expect(bHi).toBeLessThanOrEqual(1);

          // Monotonicity: closer distance => higher or equal closeupBlend
          expect(bLo).toBeGreaterThanOrEqual(bHi - 1e-12);

          // Dimensionless ratio invariance
          const bScaled = computeCloseupBlend(loDist * k, bodyR * k, isStar, false);
          expect(Math.abs(bScaled - bLo)).toBeLessThanOrEqual(1e-12);

          // Plateau boundary exactness
          const loEdge = isStar ? 3.0 : 14.0;
          const hiEdge = isStar ? 4.6 : 28.0;
          if (loDist / bodyR <= loEdge) expect(bLo).toBe(1);
          if (hiDist / bodyR >= hiEdge) expect(bHi).toBe(0);

          // Exact C2 smootherstep Lipschitz bound in log-distance: max |S'(t)| = 15/8 = 1.875
          const logSpan = Math.log(hiEdge / loEdge);
          const maxDelta = (1.875 / logSpan) * Math.log(hiDist / loDist) + 1e-9;
          expect(bLo - bHi).toBeLessThanOrEqual(maxDelta);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeOpticalBodyScale preserves finiteness, clamping bounds, effectiveRadius == baseRadius * scaleFactor consistency, and blend monotonicity", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<OpticalBodyKind>("star", "planet", "dwarf", "stellar-companion"),
        posDouble(0.002, 5.0),
        posDouble(0.05, 200),
        posDouble(200, 1.5e6),
        posDouble(0.005, 60),
        posDouble(0, 1),
        posDouble(0, 1),
        posDouble(15, 90),
        posDouble(0.04, 1.0),
        fc.boolean(),
        (bodyKind, baseRadius, camDist, radiusKm, realDistanceAu, bA, bB, fovDeg, albedo, physicalScale) => {
          const b1 = Math.min(bA, bB);
          const b2 = Math.max(bA, bB);
          const baseParams = {
            bodyId: "target-body",
            bodyKind,
            focusedHostId: "other-host",
            baseRadius,
            camToBodyDist: camDist,
            radiusKm,
            realDistanceAu,
            physicalScale,
            fovDeg,
            viewportHeightPx: 1080,
            albedo,
            bodyHelioAu: realDistanceAu,
          };

          const r1 = computeOpticalBodyScale({ ...baseParams, closeupBlend: b1 });
          const r2 = computeOpticalBodyScale({ ...baseParams, closeupBlend: b2 });

          for (const r of [r1, r2]) {
            expect(Number.isFinite(r.scaleFactor)).toBe(true);
            expect(Number.isFinite(r.effectiveRadius)).toBe(true);
            expect(Number.isFinite(r.trueAngularDiameterRad)).toBe(true);
            expect(Number.isFinite(r.renderedAngularDiameterRad)).toBe(true);
            expect(Number.isFinite(r.renderedDiameterPx)).toBe(true);
            expect(Number.isFinite(r.beaconOpacity)).toBe(true);
            expect(Number.isFinite(r.beaconSizePx)).toBe(true);
            expect(Number.isFinite(r.coronaGlareScale)).toBe(true);

            expect(r.scaleFactor).toBeGreaterThanOrEqual(1e-5);
            expect(r.scaleFactor).toBeLessThanOrEqual(1);
            expect(r.effectiveRadius).toBeGreaterThan(0);
            expect(r.effectiveRadius).toBeLessThanOrEqual(baseRadius + 1e-12);
            expect(r.beaconOpacity).toBeGreaterThanOrEqual(0);
            expect(r.beaconOpacity).toBeLessThanOrEqual(1);
            expect(r.beaconSizePx).toBeGreaterThanOrEqual(0);
            expect(r.coronaGlareScale).toBeGreaterThanOrEqual(1);
            expect(r.coronaGlareScale).toBeLessThanOrEqual(4.8);

            // Contract consistency: effectiveRadius == baseRadius * scaleFactor
            expect(Math.abs(r.effectiveRadius - baseRadius * r.scaleFactor)).toBeLessThanOrEqual(
              Math.max(1e-9, baseRadius * 1e-6),
            );

            // Stars never emit a planetary beacon dot; planets/dwarfs keep coronaGlareScale == 1
            if (bodyKind === "star") {
              expect(r.beaconOpacity).toBe(0);
              expect(r.beaconSizePx).toBe(0);
            }
            if (bodyKind === "planet" || bodyKind === "dwarf") {
              expect(r.coronaGlareScale).toBe(1);
            }
          }

          // Monotonicity in closeupBlend: increasing closeupBlend shrinks distant bodies and grows stellar glare compensation
          expect(r2.effectiveRadius).toBeLessThanOrEqual(r1.effectiveRadius + 1e-12);
          expect(r2.scaleFactor).toBeLessThanOrEqual(r1.scaleFactor + 1e-12);
          expect(r2.coronaGlareScale).toBeGreaterThanOrEqual(r1.coronaGlareScale - 1e-12);

          // Focused hero invariance
          const hero = computeOpticalBodyScale({
            ...baseParams,
            focusedHostId: "target-body",
            closeupBlend: b2,
          });
          expect(hero.scaleFactor).toBe(1);
          expect(hero.effectiveRadius).toBe(baseRadius);
          expect(hero.beaconOpacity).toBe(0);
          expect(hero.beaconSizePx).toBe(0);
          expect(hero.coronaGlareScale).toBe(1);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeOpticalBodyScale guarantees strictly monotonic zoom-in angular growth in overview and exact physical angular accuracy in unclamped close-up", () => {
    fc.assert(
      fc.property(
        posDouble(0.01, 1.0),
        posDouble(0.2, 80),
        posDouble(0.2, 80),
        posDouble(500, 7e5),
        posDouble(0.05, 40),
        (baseRadius, dA, dB, radiusKm, realDistanceAu) => {
          const dNear = Math.min(dA, dB);
          const dFar = Math.max(dA, dB);
          if (dFar - dNear < 1e-3) return;

          // Overview (closeupBlend = 0): approaching strictly increases rendered angular diameter
          const nearRes = computeOpticalBodyScale({
            bodyId: "p",
            bodyKind: "planet",
            focusedHostId: null,
            closeupBlend: 0,
            baseRadius,
            camToBodyDist: dNear,
            radiusKm,
            realDistanceAu,
            physicalScale: false,
          });
          const farRes = computeOpticalBodyScale({
            bodyId: "p",
            bodyKind: "planet",
            focusedHostId: null,
            closeupBlend: 0,
            baseRadius,
            camToBodyDist: dFar,
            radiusKm,
            realDistanceAu,
            physicalScale: false,
          });
          expect(nearRes.scaleFactor).toBe(1);
          expect(farRes.scaleFactor).toBe(1);
          expect(nearRes.renderedAngularDiameterRad).toBeGreaterThan(farRes.renderedAngularDiameterRad);

          // Full close-up (closeupBlend = 1): reproduces exact physical angular diameter whenever unclamped
          const fullClose = computeOpticalBodyScale({
            bodyId: "p",
            bodyKind: "planet",
            focusedHostId: "other",
            closeupBlend: 1,
            baseRadius,
            camToBodyDist: dFar,
            radiusKm,
            realDistanceAu,
            physicalScale: false,
          });
          const trueAng = computeTrueAngularDiameterRad(radiusKm, realDistanceAu * AU_KM);
          const rTrueOptical = Math.tan(trueAng * 0.5) * dFar;
          const minOpticalRadius = Math.max(1e-5, dFar * 1e-5);
          if (rTrueOptical >= minOpticalRadius * 1.01 && rTrueOptical <= baseRadius * 0.99) {
            expect(
              Math.abs(fullClose.renderedAngularDiameterRad - trueAng),
            ).toBeLessThanOrEqual(Math.max(1e-9, trueAng * 1e-6));
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeOpticalMoonScale is selection-invariant, bounded, continuous in camera distance, and monotonically hides foreign moons", () => {
    fc.assert(
      fc.property(
        posDouble(0.002, 0.08),
        posDouble(0.01, 20),
        posDouble(10, 3000),
        posDouble(5000, 2e6),
        posDouble(0, 1),
        posDouble(0, 1),
        fc.constantFrom("earth", "moon", "jupiter", "europa", "iss"),
        (baseMoonR, camDist, moonRadiusKm, moonOrbitKm, bA, bB, altSelected) => {
          const b1 = Math.min(bA, bB);
          const b2 = Math.max(bA, bB);

          // 1. Foreign moon: monotonically non-increasing scaleFactor with closeupBlend
          const foreign1 = computeOpticalMoonScale({
            moonId: "europa",
            parentId: "jupiter",
            selectedBodyId: "earth",
            focusedHostId: "earth",
            closeupBlend: b1,
            baseMoonRadius: baseMoonR,
            camToMoonDist: camDist,
            moonRadiusKm,
            moonOrbitKm,
          });
          const foreign2 = computeOpticalMoonScale({
            moonId: "europa",
            parentId: "jupiter",
            selectedBodyId: "earth",
            focusedHostId: "earth",
            closeupBlend: b2,
            baseMoonRadius: baseMoonR,
            camToMoonDist: camDist,
            moonRadiusKm,
            moonOrbitKm,
          });
          expect(Number.isFinite(foreign1.scaleFactor)).toBe(true);
          expect(Number.isFinite(foreign2.scaleFactor)).toBe(true);
          expect(foreign2.scaleFactor).toBeLessThanOrEqual(foreign1.scaleFactor + 1e-12);
          if (b2 >= 0.55) expect(foreign2.visible).toBe(false);

          // 2. Own moon: exact selection invariance (clicking Moon from afar causes 0.0 snap)
          const ownA = computeOpticalMoonScale({
            moonId: "moon",
            parentId: "earth",
            selectedBodyId: "earth",
            focusedHostId: "earth",
            closeupBlend: b2,
            baseMoonRadius: baseMoonR,
            camToMoonDist: camDist,
            moonRadiusKm,
            moonOrbitKm,
          });
          const ownB = computeOpticalMoonScale({
            moonId: "moon",
            parentId: "earth",
            selectedBodyId: altSelected,
            focusedHostId: "earth",
            closeupBlend: b2,
            baseMoonRadius: baseMoonR,
            camToMoonDist: camDist,
            moonRadiusKm,
            moonOrbitKm,
          });
          expect(ownA).toEqual(ownB);
          expect(ownA.visible).toBe(true);
          expect(ownA.scaleFactor).toBeGreaterThanOrEqual(0.22 - 1e-12);
          expect(ownA.scaleFactor).toBeLessThanOrEqual(1);

          // Proximity guarantee: within 10 * baseMoonR, own moon is full 1.0 hero scale
          const closeMoon = computeOpticalMoonScale({
            moonId: "moon",
            parentId: "earth",
            selectedBodyId: "earth",
            focusedHostId: "earth",
            closeupBlend: 1,
            baseMoonRadius: baseMoonR,
            camToMoonDist: baseMoonR * 5,
            moonRadiusKm,
            moonOrbitKm,
          });
          expect(closeMoon.visible).toBe(true);
          expect(closeMoon.scaleFactor).toBe(1);

          // Continuity in camToMoonDist for own moon: tiny relative distance step => bounded scaleFactor step
          const ownPerturbed = computeOpticalMoonScale({
            moonId: "moon",
            parentId: "earth",
            selectedBodyId: "earth",
            focusedHostId: "earth",
            closeupBlend: b2,
            baseMoonRadius: baseMoonR,
            camToMoonDist: camDist * 1.01,
            moonRadiusKm,
            moonOrbitKm,
          });
          expect(Math.abs(ownPerturbed.scaleFactor - ownA.scaleFactor)).toBeLessThan(0.05);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("resolveOpticalFocusHostId is idempotent and always returns null or a member of knownHostIds", () => {
    const knownHosts = new Set(["sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"]);
    const moonParents = new Map([
      ["moon", "earth"],
      ["phobos", "mars"],
      ["europa", "jupiter"],
      ["titan", "saturn"],
      ["charon", "pluto"],
    ]);
    fc.assert(
      fc.property(
        fc.constantFrom(
          "",
          "sun",
          "earth",
          "moon",
          "iss",
          "space-elevator",
          "bunker-jupiter",
          "europa",
          "titan",
          "pluto-vault",
          "parker",
          "voyager-1",
          "halley",
          "unknown-body",
        ),
        (id) => {
          const resolved = resolveOpticalFocusHostId(id, knownHosts, moonParents);
          if (resolved !== null) {
            expect(knownHosts.has(resolved)).toBe(true);
            // Idempotency: resolving an already-resolved host returns itself
            expect(resolveOpticalFocusHostId(resolved, knownHosts, moonParents)).toBe(resolved);
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });
});

describe("PBT: 3D multi-body optical scaling integration (Solar System & Exoplanet Presets)", () => {
  it("Solar System applySolarOpticalScaling is selection/preset-invariant, spatially continuous everywhere, and monotonic on planet approach", () => {
    const ctx = makeOpticalTestContext();
    const root = new THREE.Group();
    const targets = new Map<string, TargetEntry>();
    const builder = new SolarPlanetBuilder(root, ctx, targets);
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, false, 12);
    root.updateMatrixWorld(true);

    const bodyIds = ["sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];
    const bodyRoots = bodyIds.map((id) => ({ id, root: builder.planetRoots.get(id)! }));

    // 1. Arbitrary 3D camera position: selection invariance + spatial continuity under tiny perturbation
    fc.assert(
      fc.property(
        fc.double({ min: -22, max: 22, noNaN: true }),
        fc.double({ min: -8, max: 8, noNaN: true }),
        fc.double({ min: -22, max: 22, noNaN: true }),
        fc.double({ min: -0.015, max: 0.015, noNaN: true }),
        fc.double({ min: -0.015, max: 0.015, noNaN: true }),
        fc.double({ min: -0.015, max: 0.015, noNaN: true }),
        fc.constantFrom("earth", "mars", "jupiter", "sun", "saturn", "moon"),
        fc.constantFrom<SolarFramePreset | null>(null, "full", "inner", "outer", "earth"),
        (cx, cy, cz, dx, dy, dz, altSel, altPreset) => {
          const camA = new THREE.Vector3(cx, cy, cz);
          builder.updateOpticalScaling(camA, "earth", null, false, 38, 1080);
          const scalesA = bodyRoots.map((b) => b.root.scale.x);
          for (const s of scalesA) {
            expect(Number.isFinite(s)).toBe(true);
            expect(s).toBeGreaterThanOrEqual(1e-5);
            expect(s).toBeLessThanOrEqual(1);
          }

          // Exact zero-jump under selection / preset change at same camera pose
          builder.updateOpticalScaling(camA, altSel, altPreset, false, 38, 1080);
          for (let i = 0; i < bodyRoots.length; i++) {
            expect(bodyRoots[i].root.scale.x).toBe(scalesA[i]);
          }

          // Spatial continuity: tiny camera nudge (<= 0.026 units) never causes a discrete cliff jump
          const camB = new THREE.Vector3(cx + dx, cy + dy, cz + dz);
          builder.updateOpticalScaling(camB, "earth", null, false, 38, 1080);
          for (let i = 0; i < bodyRoots.length; i++) {
            const sB = bodyRoots[i].root.scale.x;
            expect(Number.isFinite(sB)).toBe(true);
            const logStep = Math.abs(Math.log(Math.max(1e-6, sB) / Math.max(1e-6, scalesA[i])));
            expect(logStep).toBeLessThan(0.5);
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );

    // 2. Strictly monotonic angular growth on radial zoom-in toward any major planet
    fc.assert(
      fc.property(
        fc.constantFrom("mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: 0.25, max: Math.PI - 0.25, noNaN: true }),
        (planetId, theta, phi) => {
          const pRoot = builder.planetRoots.get(planetId)!;
          const pRadius = PLANET_VISUALS[planetId].radius;
          const dir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
          // Approach from far outside closeup zone (30R) down to close hero (3R)
          const mults = [30, 22, 16, 12, 8, 5, 3];
          let prevAng = 0;
          for (const m of mults) {
            const d = pRadius * m;
            const cam = pRoot.position.clone().addScaledVector(dir, d);
            builder.updateOpticalScaling(cam, "earth", null, false, 38, 1080);
            const effR = pRadius * pRoot.scale.x;
            const ang = 2 * Math.atan(effR / d);
            expect(ang).toBeGreaterThan(prevAng);
            prevAng = ang;
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );

    // 3. Bisector crossover continuity on canonical Solar System (straddling equal-distance plane by +/- 1e-4)
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: bodyRoots.length - 1 }),
        fc.double({ min: -2.0, max: 2.0, noNaN: true }),
        fc.double({ min: -2.0, max: 2.0, noNaN: true }),
        (planetIdx, lateral, height) => {
          const sunPos = bodyRoots[0].root.position;
          const plPos = bodyRoots[planetIdx].root.position;
          const axis = plPos.clone().sub(sunPos);
          const sep = axis.length();
          if (sep < 1e-4) return;
          axis.divideScalar(sep);
          const perp = new THREE.Vector3(-axis.z, 0, axis.x).normalize();
          const mid = sunPos.clone().add(plPos).multiplyScalar(0.5);
          mid.addScaledVector(perp, lateral);
          mid.y += height;

          const camSunSide = mid.clone().addScaledVector(axis, -1e-4);
          const camPlSide = mid.clone().addScaledVector(axis, 1e-4);

          builder.updateOpticalScaling(camSunSide, "earth", null, false, 38, 1080);
          const s1 = bodyRoots.map((b) => b.root.scale.x);
          builder.updateOpticalScaling(camPlSide, "earth", null, false, 38, 1080);
          const s2 = bodyRoots.map((b) => b.root.scale.x);

          for (let i = 0; i < bodyRoots.length; i++) {
            const logJump = Math.abs(Math.log(Math.max(1e-6, s2[i]) / Math.max(1e-6, s1[i])));
            expect(logJump).toBeLessThan(0.2);
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );
  });

  it("TRAPPIST-1 & Alpha Centauri AB applyPresetOpticalScaling maintains finiteness, selection invariance, and spatial continuity without crossover cliffs", () => {
    const ctx = makeOpticalTestContext();

    // Test TRAPPIST-1 (compact system where neighboring planets have close spatial proximity)
    const tRoot = new THREE.Group();
    const trappist = new PresetStarSystemRenderer(tRoot, ctx, TRAPPIST_1_PRESET);
    trappist.updatePositions(0, false);
    tRoot.updateMatrixWorld(true);

    const tStarIds = TRAPPIST_1_PRESET.stars.map((s) => s.id);
    const tPlanetIds = TRAPPIST_1_PRESET.planets.map((p) => p.id);
    const tAllIds = [...tStarIds, ...tPlanetIds];
    const tObjects = tAllIds.map((id) => ({ id, obj: trappist.targets.get(id)!.object }));

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: tObjects.length - 1 }),
        fc.integer({ min: 0, max: tObjects.length - 1 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: -2.2, max: 2.2, noNaN: true }),
        fc.double({ min: 0.001, max: 0.012, noNaN: true }),
        (idxA, idxB, t, yOff, stepSize) => {
          const posA = tObjects[idxA].obj.position;
          const posB = tObjects[idxB].obj.position;
          const cam1 = posA.clone().lerp(posB, t);
          cam1.y += yOff;
          // Perturb along the line connecting body A and body B (probes exact host-dominance crossover!)
          const dir = posB.clone().sub(posA);
          if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
          dir.normalize();
          const cam2 = cam1.clone().addScaledVector(dir, stepSize);

          trappist.updateOpticalScaling(cam1, tAllIds[0], null, false, 44, 1080);
          const scales1 = tObjects.map((x) => x.obj.scale.x);
          for (const s of scales1) {
            expect(Number.isFinite(s)).toBe(true);
            expect(s).toBeGreaterThanOrEqual(1e-5);
            expect(s).toBeLessThanOrEqual(1);
          }

          // Selection invariance at same camera position
          trappist.updateOpticalScaling(cam1, tAllIds[idxB], "full", false, 44, 1080);
          for (let i = 0; i < tObjects.length; i++) {
            expect(tObjects[i].obj.scale.x).toBe(scales1[i]);
          }

          // Spatial continuity: a tiny 0.001..0.012 step along A->B must NOT cause a discrete scale cliff!
          trappist.updateOpticalScaling(cam2, tAllIds[0], null, false, 44, 1080);
          for (let i = 0; i < tObjects.length; i++) {
            const s2 = tObjects[i].obj.scale.x;
            expect(Number.isFinite(s2)).toBe(true);
            const logJump = Math.abs(Math.log(Math.max(1e-6, s2) / Math.max(1e-6, scales1[i])));
            expect(logJump).toBeLessThan(0.5);
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );

    // Bisector crossover probe: straddle the exact equal-distance plane d(star) == d(planet) by +/- 0.002 units
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: tObjects.length - 1 }),
        fc.double({ min: -2.4, max: 2.4, noNaN: true }),
        fc.double({ min: -2.4, max: 2.4, noNaN: true }),
        (planetIdx, lateral, height) => {
          const starPos = tObjects[0].obj.position;
          const plPos = tObjects[planetIdx].obj.position;
          const axis = plPos.clone().sub(starPos);
          const sep = axis.length();
          if (sep < 1e-4) return;
          axis.divideScalar(sep);
          const perp = new THREE.Vector3(-axis.z, 0, axis.x).normalize();
          const mid = starPos.clone().add(plPos).multiplyScalar(0.5);
          mid.addScaledVector(perp, lateral);
          mid.y += height;

          const camStarSide = mid.clone().addScaledVector(axis, -1e-4);
          const camPlanetSide = mid.clone().addScaledVector(axis, 1e-4);

          trappist.updateOpticalScaling(camStarSide, tAllIds[0], null, false, 44, 1080);
          const s1 = tObjects.map((x) => x.obj.scale.x);
          trappist.updateOpticalScaling(camPlanetSide, tAllIds[0], null, false, 44, 1080);
          const s2 = tObjects.map((x) => x.obj.scale.x);

          for (let i = 0; i < tObjects.length; i++) {
            const logJump = Math.abs(Math.log(Math.max(1e-6, s2[i]) / Math.max(1e-6, s1[i])));
            expect(logJump).toBeLessThan(0.2);
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );

    trappist.dispose(ctx);

    // Also verify Alpha Centauri AB finiteness, selection invariance, and continuity across the suppressBlend ≈ 1e-5 threshold
    const aRoot = new THREE.Group();
    const alphaCen = new PresetStarSystemRenderer(aRoot, ctx, ALPHA_CEN_AB_PRESET);
    alphaCen.updatePositions(0, false);
    aRoot.updateMatrixWorld(true);
    const aIds = [
      ...ALPHA_CEN_AB_PRESET.stars.map((s) => s.id),
      ...ALPHA_CEN_AB_PRESET.planets.map((p) => p.id),
    ];
    const aObjs = aIds.map((id) => alphaCen.targets.get(id)!.object);

    fc.assert(
      fc.property(
        fc.double({ min: -20, max: 20, noNaN: true }),
        fc.double({ min: -5, max: 5, noNaN: true }),
        fc.double({ min: -20, max: 20, noNaN: true }),
        (cx, cy, cz) => {
          const cam = new THREE.Vector3(cx, cy, cz);
          alphaCen.updateOpticalScaling(cam, aIds[0], null, false, 44, 1080);
          const before = aObjs.map((o) => o.scale.x);
          for (const s of before) {
            expect(Number.isFinite(s)).toBe(true);
            expect(s).toBeGreaterThanOrEqual(1e-5);
            expect(s).toBeLessThanOrEqual(1);
          }
          alphaCen.updateOpticalScaling(cam, aIds[aIds.length - 1], "outer", false, 44, 1080);
          for (let i = 0; i < aObjs.length; i++) {
            expect(aObjs[i].scale.x).toBe(before[i]);
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );

    alphaCen.dispose(ctx);
  });

  it("Alpha Centauri AB applyPresetOpticalScaling stays continuous across suppressBlend ≈ 1e-5 threshold on Alpha Cen B (zero 23x cliff)", () => {
    const ctx = makeOpticalTestContext();
    const aRoot = new THREE.Group();
    const alphaCen = new PresetStarSystemRenderer(aRoot, ctx, ALPHA_CEN_AB_PRESET);
    alphaCen.updatePositions(0, false);
    aRoot.updateMatrixWorld(true);

    const starObj = alphaCen.targets.get("alpha-cen-a")!.object;
    const c1Obj = alphaCen.targets.get("alpha-cen-a-c1")!.object;
    const cenBObj = alphaCen.targets.get("alpha-cen-b-companion")!.object;
    const c1Radius = ALPHA_CEN_AB_PRESET.planets.find((p) => p.id === "alpha-cen-a-c1")!.visual.overviewRadius;
    const starRadius = ALPHA_CEN_AB_PRESET.stars[0].visual.overviewRadius;
    const cenBRadius = ALPHA_CEN_AB_PRESET.planets.find((p) => p.id === "alpha-cen-b-companion")!.visual.overviewRadius;
    const allObjs = [starObj, c1Obj, cenBObj];

    // Probe tiny +/- 1e-3 steps crossing the outer close-up threshold (28*R_c1, 4.6*R_star, 28*R_cenB)
    // and radial rays from Alpha Cen A/C1 toward Alpha Cen B where suppressBlend crosses 1e-5.
    fc.assert(
      fc.property(
        fc.constantFrom<"star-edge" | "c1-edge" | "cenB-edge" | "c1-to-cenB">("star-edge", "c1-edge", "cenB-edge", "c1-to-cenB"),
        fc.integer({ min: 0, max: 3599 }).map((d) => (d / 3600) * Math.PI * 2),
        fc.integer({ min: 50, max: 1750 }).map((d) => (d / 1800) * Math.PI),
        fc.integer({ min: -50, max: 50 }).map((k) => k / 1000),
        (probeKind, theta, phi, radialOffset) => {
          const dir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
          let baseCam: THREE.Vector3;
          let stepDir: THREE.Vector3;
          if (probeKind === "star-edge") {
            const edgeR = starRadius * 4.6 + radialOffset;
            baseCam = starObj.position.clone().addScaledVector(dir, edgeR);
            stepDir = dir;
          } else if (probeKind === "c1-edge") {
            const edgeR = c1Radius * 28.0 + radialOffset;
            baseCam = c1Obj.position.clone().addScaledVector(dir, edgeR);
            stepDir = dir;
          } else if (probeKind === "cenB-edge") {
            const edgeR = cenBRadius * 28.0 + radialOffset;
            baseCam = cenBObj.position.clone().addScaledVector(dir, edgeR);
            stepDir = dir;
          } else {
            // Segment between Alpha Cen A C1 and Alpha Cen B near C1's 28R boundary
            const axis = cenBObj.position.clone().sub(c1Obj.position).normalize();
            const dFromC1 = c1Radius * 28.0 + radialOffset;
            baseCam = c1Obj.position.clone().addScaledVector(axis, dFromC1);
            stepDir = axis;
          }

          const camBefore = baseCam.clone().addScaledVector(stepDir, -1e-3);
          const camAfter = baseCam.clone().addScaledVector(stepDir, 1e-3);

          alphaCen.updateOpticalScaling(camBefore, "alpha-cen-a-c1", null, false, 44, 1080);
          const s1 = allObjs.map((o) => o.scale.x);
          alphaCen.updateOpticalScaling(camAfter, "alpha-cen-a-c1", null, false, 44, 1080);
          const s2 = allObjs.map((o) => o.scale.x);

          for (let i = 0; i < allObjs.length; i++) {
            expect(Number.isFinite(s1[i]) && Number.isFinite(s2[i])).toBe(true);
            const logJump = Math.abs(Math.log(Math.max(1e-6, s2[i]) / Math.max(1e-6, s1[i])));
            expect(logJump).toBeLessThan(0.2);
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );

    alphaCen.dispose(ctx);
  });

  it("computeViewDirectionGate & computeViewGatedCloseupBlend are bounded, monotonic in cosAngle, 0 behind camera, 1 on axis, and C2-Lipschitz continuous", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.double({ min: -1, max: 1, noNaN: true }),
        posDouble(15, 90),
        posDouble(0.38, 2.5),
        posDouble(0.05, 40),
        posDouble(0.02, 1.0),
        fc.boolean(),
        (c1, c2, fovDeg, aspect, dist, bodyR, isStar) => {
          const cLo = Math.min(c1, c2);
          const cHi = Math.max(c1, c2);
          const gLo = computeViewDirectionGate(cLo, fovDeg, aspect);
          const gHi = computeViewDirectionGate(cHi, fovDeg, aspect);

          expect(Number.isFinite(gLo) && Number.isFinite(gHi)).toBe(true);
          expect(gLo).toBeGreaterThanOrEqual(0);
          expect(gLo).toBeLessThanOrEqual(1);
          expect(gHi).toBeGreaterThanOrEqual(0);
          expect(gHi).toBeLessThanOrEqual(1);

          // Monotonicity: closer to optical axis (higher cosAngle) => higher or equal gate
          expect(gHi).toBeGreaterThanOrEqual(gLo - 1e-12);

          // Exact plateaus: dead-center (cos=1) => 1.0; behind camera (cos<=0) => 0.0
          expect(computeViewDirectionGate(1, fovDeg, aspect)).toBe(1);
          if (cLo <= 0) expect(gLo).toBe(0);

          // C2 smootherstep Lipschitz bound in angle: max |S'(t)| = 15/8 = 1.875, min span >= 8.5 deg
          const angLo = Math.acos(Math.max(-1, Math.min(1, cHi)));
          const angHi = Math.acos(Math.max(-1, Math.min(1, cLo)));
          const minSpanRad = (8.5 * Math.PI) / 180;
          expect(gHi - gLo).toBeLessThanOrEqual((1.875 / minSpanRad) * (angHi - angLo) + 1e-9);

          // Composition consistency: gated blend == distBlend * gate and <= distBlend
          const raw = computeCloseupBlend(dist, bodyR, isStar, false);
          const gated = computeViewGatedCloseupBlend(dist, bodyR, isStar, false, cHi, fovDeg, aspect);
          expect(Math.abs(gated - raw * gHi)).toBeLessThanOrEqual(1e-12);
          expect(gated).toBeLessThanOrEqual(raw + 1e-12);
          // Omitting cosAngle falls back identically to un-gated proximity
          expect(computeViewGatedCloseupBlend(dist, bodyR, isStar, false, undefined, fovDeg, aspect)).toBe(raw);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );

    // Non-finite cosAngle safely returns 0 (never randomly collapses Sun on corrupted camera vector)
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(computeViewDirectionGate(bad, 38, 390 / 844)).toBe(0);
    }
  });

  it("Solar System overview spheres (mobile 390x844 & desktop 1440x900) never collapse the Sun, and arbitrary 3D view-direction rotations stay continuous & selection-invariant", () => {
    const ctx = makeOpticalTestContext();
    const root = new THREE.Group();
    const targets = new Map<string, TargetEntry>();
    const builder = new SolarPlanetBuilder(root, ctx, targets);
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, false, 12);
    root.updateMatrixWorld(true);

    const sunRoot = builder.planetRoots.get("sun")!;
    const bodyIds = ["sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];
    const bodyRoots = bodyIds.map((id) => ({ id, root: builder.planetRoots.get(id)! }));

    // 1. Overview sphere invariant: looking at the Sun from ANY normal overview elevation (12..65 deg)
    //    and ANY azimuth at R in [8, 26] on mobile 390x844 or desktop 1440x900 keeps Sun scale > 0.99
    fc.assert(
      fc.property(
        posDouble(8, 26),
        posDouble(12, 65),
        fc.double({ min: 0, max: 360, noNaN: true }),
        fc.constantFrom<[number, number]>([390, 844], [360, 780], [1440, 900]),
        (camR, elevDeg, azDeg, [vw, vh]) => {
          const elev = (elevDeg * Math.PI) / 180;
          const az = (azDeg * Math.PI) / 180;
          const cam = new THREE.Vector3(
            camR * Math.cos(elev) * Math.cos(az),
            camR * Math.sin(elev),
            camR * Math.cos(elev) * Math.sin(az),
          );
          const lookSun = cam.clone().negate().normalize();
          builder.updateOpticalScaling(cam, "earth", "outer", false, 38, vh, lookSun, vw);
          expect(sunRoot.scale.x).toBeGreaterThan(0.99);
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );

    // 2. Arbitrary 3D pose + tiny view-direction rotation continuity + exact selection/preset invariance
    fc.assert(
      fc.property(
        fc.double({ min: -20, max: 20, noNaN: true }),
        fc.double({ min: -6, max: 6, noNaN: true }),
        fc.double({ min: -20, max: 20, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: 0.2, max: Math.PI - 0.2, noNaN: true }),
        fc.double({ min: -0.004, max: 0.004, noNaN: true }),
        fc.double({ min: -0.004, max: 0.004, noNaN: true }),
        fc.constantFrom("earth", "mars", "jupiter", "sun", "saturn"),
        fc.constantFrom<SolarFramePreset | null>(null, "full", "inner", "outer"),
        (cx, cy, cz, theta, phi, dTheta, dPhi, altSel, altPreset) => {
          const cam = new THREE.Vector3(cx, cy, cz);
          const dirA = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
          const dirB = new THREE.Vector3().setFromSphericalCoords(1, phi + dPhi, theta + dTheta);

          builder.updateOpticalScaling(cam, "earth", null, false, 38, 844, dirA, 390);
          const scalesA = bodyRoots.map((b) => b.root.scale.x);

          // Exact selection/preset invariance with view-direction gating enabled
          builder.updateOpticalScaling(cam, altSel, altPreset, false, 38, 844, dirA, 390);
          for (let i = 0; i < bodyRoots.length; i++) {
            expect(bodyRoots[i].root.scale.x).toBe(scalesA[i]);
          }

          // Smooth C2 rotational continuity: tiny <= 0.0056 rad look-direction change never cliffs
          builder.updateOpticalScaling(cam, "earth", null, false, 38, 844, dirB, 390);
          for (let i = 0; i < bodyRoots.length; i++) {
            const sB = bodyRoots[i].root.scale.x;
            expect(Number.isFinite(sB)).toBe(true);
            const logJump = Math.abs(Math.log(Math.max(1e-6, sB) / Math.max(1e-6, scalesA[i])));
            expect(logJump).toBeLessThan(0.35);
          }
        },
      ),
      { numRuns: PBT_SCENE_RUNS, seed: PBT_SEED },
    );
  });
});
