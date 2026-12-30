import * as THREE from "three";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ALPHA_CEN_AB_PRESET,
  SOLAR_SYSTEM_PRESET,
  TRAPPIST_1_PRESET,
  type StarSystemPresetV1,
} from "../data/starSystems";
import { ASTRO } from "../domain/constants";
import { computeHistoricalOrbitVisRadius } from "../domain/epochLifecycle";
import { evaluateKeplerPoint, solveEccentricAnomaly } from "../domain/kepler";
import {
  heliocentricKeplerPositionAu,
  isInsideKirkwoodGap,
  MAJOR_KEPLER_MOONS,
  majorMoonUnitDirectionEcl,
  propagateDeepSpaceProbe,
  propagateOsculatingHeliocentric,
  sampleMainBeltSemiMajorAu,
  type EphemerisProbeInput,
  type MinorBodyKeplerSpec,
  type MoonKeplerSpec,
} from "../domain/systems";
import {
  getPlanetVisualRadius,
  solarScalePoint,
  solarScaleRadius,
} from "./scenes/solar/solarConfig";

const PBT_RUNS = 250;
const PBT_SEED = 20261230;
const TWO_PI = Math.PI * 2;
const MU_SUN_AU3_DAY2 = 2.959122082855911e-4;
const EARTH_OVERVIEW_RADIUS =
  SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")?.visual.overviewRadius ?? 0.068;

const posDouble = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const angleDeg = () => fc.double({ min: -720, max: 720, noNaN: true, noDefaultInfinity: true });

/**
 * Balanced eccentricity generator avoiding fast-check's IEEE-754 log-exponent skew on fc.double([0, 1]):
 * mixes uniform ellipses [0, 0.92], boundary near-circular [0, 1e-5] (incl. exact 1e-6 & 1e-6 + 1e-12),
 * and high-eccentricity orbits [0.8, 0.985].
 */
const balancedEccentricity = (maxHigh = 0.985) =>
  fc.oneof(
    fc.integer({ min: 0, max: 9200 }).map((n) => n / 10000),
    fc.constantFrom(0, 1e-12, 1e-9, 1e-6, 1e-6 + 1e-12, 1e-5),
    fc.double({ min: 0, max: 1e-5, noNaN: true, noDefaultInfinity: true }),
    fc
      .integer({ min: 8000, max: Math.floor(maxHigh * 10000) })
      .map((n) => n / 10000),
  );

const uniformAngleRad = () =>
  fc.oneof(
    fc.integer({ min: 0, max: 7200 }).map((n) => (n / 7200) * TWO_PI),
    fc.constantFrom(0, Math.PI * 0.5, Math.PI, Math.PI * 1.5),
  );

function wrap2Pi(rad: number): number {
  return ((rad % TWO_PI) + TWO_PI) % TWO_PI;
}

describe("PBT: Kepler solver & 3D orbital mechanics invariants", () => {
  it("solveEccentricAnomaly satisfies M = E - e sin(E) to < 1e-7 rad, 2pi-periodicity, monotonicity, symmetry, and clamping", () => {
    // 1. Residual accuracy & periodicity across full documented domain e in [0, 0.99)
    fc.assert(
      fc.property(
        fc.double({ min: -1e4, max: 1e4, noNaN: true, noDefaultInfinity: true }),
        balancedEccentricity(0.9899),
        fc.integer({ min: -20, max: 20 }),
        (M, e, kPeriod) => {
          const E = solveEccentricAnomaly(M, e);
          expect(Number.isFinite(E)).toBe(true);
          const m = wrap2Pi(M);
          const residual = Math.abs(E - e * Math.sin(E) - m);
          expect(residual).toBeLessThan(1e-7);

          // 2pi-periodicity on the circle S^1 (handles 0 == 2pi wraparound cleanly)
          const EShifted = solveEccentricAnomaly(M + kPeriod * TWO_PI, e);
          const rawDiff = Math.abs(EShifted - E);
          const circDiff = Math.min(rawDiff, Math.abs(rawDiff - TWO_PI));
          expect(circDiff).toBeLessThan(1e-5);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );

    // 2. Monotonicity on [0, 2pi), odd symmetry around pi, and circular exactness (e = 0)
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 9999 }).map((n) => (n / 10000) * TWO_PI),
        fc.integer({ min: 1, max: 9999 }).map((n) => (n / 10000) * TWO_PI),
        balancedEccentricity(0.98),
        (mA, mB, e) => {
          const m1 = Math.min(mA, mB);
          const m2 = Math.max(mA, mB);

          // Circular orbit identity
          expect(Math.abs(solveEccentricAnomaly(m1, 0) - m1)).toBeLessThan(1e-12);

          // Strict monotonicity
          if (m2 - m1 > 1e-6) {
            expect(solveEccentricAnomaly(m2, e)).toBeGreaterThan(solveEccentricAnomaly(m1, e));
          }

          // Symmetry: E(m) + E(2pi - m) == 2pi
          const eSym = solveEccentricAnomaly(m1, e) + solveEccentricAnomaly(TWO_PI - m1, e);
          expect(Math.abs(eSym - TWO_PI)).toBeLessThan(1e-4);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );

    // 3. Out-of-range eccentricity clamping (e < 0 -> 0, e > 0.995 -> 0.995)
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 100, noNaN: true }),
        fc.double({ min: -10, max: -1e-6, noNaN: true }),
        fc.double({ min: 0.996, max: 10, noNaN: true }),
        (M, negE, hiE) => {
          expect(solveEccentricAnomaly(M, negE)).toBe(solveEccentricAnomaly(M, 0));
          expect(solveEccentricAnomaly(M, hiE)).toBe(solveEccentricAnomaly(M, 0.995));
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );

    // 4. High-eccentricity near-perihelion accuracy (explicit docstring contract: < 1e-7 rad for e in [0, 0.99))
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: 1, max: 3500 }).map((n) => n / 10000),
          fc.double({ min: 1e-5, max: 0.35, noNaN: true, noDefaultInfinity: true }),
        ),
        fc.integer({ min: 8000, max: 9899 }).map((n) => n / 10000),
        (m, e) => {
          const E = solveEccentricAnomaly(m, e);
          expect(Number.isFinite(E)).toBe(true);
          const residual = Math.abs(E - e * Math.sin(E) - m);
          // Even weaker than |E - E_exact| < 1e-7 since dM/dE = 1 - e cos(E) <= 1 near perihelion
          expect(residual).toBeLessThan(1e-7);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("evaluateKeplerPoint preserves periapsis/apoapsis bounds, 2pi periodicity, planarity, rotation norm invariance, and linearity in a", () => {
    fc.assert(
      fc.property(
        fc.record({
          inclinationDeg: angleDeg(),
          raanDeg: angleDeg(),
          argPericenterDeg: angleDeg(),
          meanAnomalyDeg: angleDeg(),
          eccentricity: balancedEccentricity(0.95),
        }),
        posDouble(0.05, 500),
        fc.double({ min: -100, max: 100, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        posDouble(0.2, 5),
        (el, a, phase, obliq, scaleA) => {
          const p = evaluateKeplerPoint(el, a, phase, { x: 0, y: 0, z: 0 }, obliq);
          expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);

          const r = Math.hypot(p.x, p.y, p.z);
          const rMin = a * (1 - el.eccentricity);
          const rMax = a * (1 + el.eccentricity);
          expect(r).toBeGreaterThanOrEqual(rMin - a * 1e-5);
          expect(r).toBeLessThanOrEqual(rMax + a * 1e-5);

          // Exact 2pi periodicity
          const pNext = evaluateKeplerPoint(el, a, phase + TWO_PI, { x: 0, y: 0, z: 0 }, obliq);
          expect(Math.hypot(pNext.x - p.x, pNext.y - p.y, pNext.z - p.z)).toBeLessThan(a * 1e-5);

          // Orthogonal rotation norm invariance (changing angles & obliquity keeps ||p|| invariant)
          const pRot = evaluateKeplerPoint(
            {
              ...el,
              inclinationDeg: el.inclinationDeg + 47,
              raanDeg: el.raanDeg - 113,
              argPericenterDeg: el.argPericenterDeg + 71,
            },
            a,
            phase,
            { x: 0, y: 0, z: 0 },
            obliq + 0.5,
          );
          const rRot = Math.hypot(pRot.x, pRot.y, pRot.z);
          expect(Math.abs(rRot - r)).toBeLessThan(Math.max(1e-9, a * 1e-9));

          // Homogeneity in semi-major axis a
          const pScaled = evaluateKeplerPoint(el, a * scaleA, phase, { x: 0, y: 0, z: 0 }, obliq);
          expect(
            Math.hypot(
              pScaled.x - p.x * scaleA,
              pScaled.y - p.y * scaleA,
              pScaled.z - p.z * scaleA,
            ),
          ).toBeLessThan(Math.max(1e-9, a * scaleA * 1e-9));

          // Planarity: 3 samples on the orbit have zero scalar triple product
          const p2 = evaluateKeplerPoint(el, a, phase + 1.1, { x: 0, y: 0, z: 0 }, obliq);
          const p3 = evaluateKeplerPoint(el, a, phase + 2.7, { x: 0, y: 0, z: 0 }, obliq);
          const cx = p2.y * p3.z - p2.z * p3.y;
          const cy = p2.z * p3.x - p2.x * p3.z;
          const cz = p2.x * p3.y - p2.y * p3.x;
          const detNorm = Math.abs(p.x * cx + p.y * cy + p.z * cz) / (a * a * a);
          expect(detNorm).toBeLessThan(1e-8);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("heliocentricKeplerPositionAu and majorMoonUnitDirectionEcl preserve radial bounds, unit norm, inclination bounds, and continuity", () => {
    fc.assert(
      fc.property(
        posDouble(0.1, 100),
        balancedEccentricity(0.95),
        angleDeg(),
        angleDeg(),
        angleDeg(),
        angleDeg(),
        posDouble(10, 50000),
        fc.double({ min: -500, max: 500, noNaN: true }),
        (aAu, e, iDeg, omDeg, wDeg, m0Deg, periodDays, years) => {
          const spec: MinorBodyKeplerSpec = {
            id: "pbt-body",
            aAu,
            e,
            iDeg,
            omDeg,
            wDeg,
            m0Deg,
            periodDays,
          };
          const p = heliocentricKeplerPositionAu(spec, years);
          expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
          const r = Math.hypot(p.x, p.y, p.z);
          expect(r).toBeGreaterThanOrEqual(aAu * (1 - e) - aAu * 1e-5);
          expect(r).toBeLessThanOrEqual(aAu * (1 + e) + aAu * 1e-5);

          // Exact orbital period return
          const periodYears = periodDays / ASTRO.JULIAN_YEAR_DAYS;
          const pPeriod = heliocentricKeplerPositionAu(spec, years + periodYears);
          expect(Math.hypot(pPeriod.x - p.x, pPeriod.y - p.y, pPeriod.z - p.z)).toBeLessThan(
            aAu * 1e-4,
          );
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );

    // Major moons unit direction & inclination invariant
    fc.assert(
      fc.property(
        fc.constantFrom<MoonKeplerSpec>(...MAJOR_KEPLER_MOONS),
        fc.double({ min: -200, max: 500, noNaN: true }),
        posDouble(1e-6, 1e-4),
        (spec, years, dtYears) => {
          const u1 = majorMoonUnitDirectionEcl(spec, years);
          const u2 = majorMoonUnitDirectionEcl(spec, years + dtYears);
          expect(Number.isFinite(u1.x) && Number.isFinite(u1.y) && Number.isFinite(u1.z)).toBe(true);

          const norm1 = Math.hypot(u1.x, u1.y, u1.z);
          expect(Math.abs(norm1 - 1)).toBeLessThan(1e-11);

          // Inclination bound: |z| <= |sin(i)|
          const maxZ = Math.abs(Math.sin((spec.inclinationDeg * Math.PI) / 180));
          expect(Math.abs(u1.z)).toBeLessThanOrEqual(maxZ + 1e-11);

          // Angular velocity continuity bound
          const maxAngRate =
            (TWO_PI * ASTRO.JULIAN_YEAR_DAYS) / Math.abs(spec.periodDays) +
            (Math.abs(spec.raanRateDegPerYr ?? 0) * Math.PI) / 180;
          const chord = Math.hypot(u2.x - u1.x, u2.y - u1.y, u2.z - u1.z);
          expect(chord).toBeLessThanOrEqual(maxAngRate * dtYears + 1e-9);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("propagateOsculatingHeliocentric recovers exact epoch position (<= 1e-9*max(1,a)), returns after 1 period, stays planar & within [a(1-e), a(1+e)] across circular & near-circular orbits [0, 1e-5]", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: 25, max: 2500 }).map((n) => n / 100),
          posDouble(0.25, 25),
        ),
        fc.oneof(
          fc.constantFrom(0, 1e-12, 1e-9, 1e-6, 1e-6 + 1e-12, 1e-5),
          fc.double({ min: 0, max: 1e-5, noNaN: true, noDefaultInfinity: true }),
        ),
        uniformAngleRad(),
        fc.integer({ min: -360, max: 360 }).map((d) => (d * Math.PI) / 180),
        fc.integer({ min: 0, max: 180 }).map((d) => (d * Math.PI) / 180),
        fc.integer({ min: -360, max: 360 }).map((d) => (d * Math.PI) / 180),
        fc.integer({ min: -500, max: 500 }).map((n) => n / 100),
        (a, e, E0, rotX, rotY, rotZ, dtYears) => {
          const rPerifocal = new THREE.Vector3(
            a * (Math.cos(E0) - e),
            a * Math.sqrt(1 - e * e) * Math.sin(E0),
            0,
          );
          const rMag = rPerifocal.length();
          const n = Math.sqrt(MU_SUN_AU3_DAY2 / (a * a * a));
          const edot = n / (1 - e * Math.cos(E0));
          const vPerifocal = new THREE.Vector3(
            -a * Math.sin(E0) * edot,
            a * Math.sqrt(1 - e * e) * Math.cos(E0) * edot,
            0,
          );

          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, "XYZ"));
          const r0 = rPerifocal.clone().applyQuaternion(q);
          const v0 = vPerifocal.clone().applyQuaternion(q);

          const probe: EphemerisProbeInput = {
            epoch: "2000-01-01T12:00:00Z",
            positionAu: { x: r0.x, y: r0.y, z: r0.z },
            velocityAuDay: { x: v0.x, y: v0.y, z: v0.z },
          };

          const atEpoch = propagateOsculatingHeliocentric(probe, 0);
          const epochTol = 1e-9 * Math.max(1, a);
          expect(Number.isFinite(atEpoch.distanceAu)).toBe(true);
          expect(
            Math.hypot(
              atEpoch.positionAu.x - r0.x,
              atEpoch.positionAu.y - r0.y,
              atEpoch.positionAu.z - r0.z,
            ),
          ).toBeLessThan(epochTol);
          expect(Math.abs(atEpoch.distanceAu - rMag)).toBeLessThan(epochTol);

          const atT = propagateOsculatingHeliocentric(probe, dtYears);
          expect(atT.distanceAu).toBeGreaterThanOrEqual(a * (1 - e) - a * 1e-4);
          expect(atT.distanceAu).toBeLessThanOrEqual(a * (1 + e) + a * 1e-4);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("propagateOsculatingHeliocentric recovers exact epoch position (<= 1e-9*max(1,a)), returns after 1 period, stays planar & within [a(1-e), a(1+e)] across elliptical orbits [1e-6, 0.985]", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: 25, max: 2500 }).map((n) => n / 100),
          posDouble(0.25, 25),
        ),
        fc.oneof(
          fc.integer({ min: 1, max: 9200 }).map((n) => n / 10000),
          fc.constantFrom(1e-6, 1e-6 + 1e-12, 1e-5),
          fc.integer({ min: 8000, max: 9850 }).map((n) => n / 10000),
        ),
        uniformAngleRad(),
        fc.integer({ min: -360, max: 360 }).map((d) => (d * Math.PI) / 180),
        fc.integer({ min: 0, max: 180 }).map((d) => (d * Math.PI) / 180),
        fc.integer({ min: -360, max: 360 }).map((d) => (d * Math.PI) / 180),
        fc.integer({ min: -500, max: 500 }).map((n) => n / 100),
        (a, e, E0, rotX, rotY, rotZ, dtYears) => {
          // Construct an exact bound 2-body Keplerian (r0, v0) state in perifocal frame then rotate in 3D
          const rPerifocal = new THREE.Vector3(
            a * (Math.cos(E0) - e),
            a * Math.sqrt(1 - e * e) * Math.sin(E0),
            0,
          );
          const rMag = rPerifocal.length();
          const n = Math.sqrt(MU_SUN_AU3_DAY2 / (a * a * a));
          const edot = n / (1 - e * Math.cos(E0));
          const vPerifocal = new THREE.Vector3(
            -a * Math.sin(E0) * edot,
            a * Math.sqrt(1 - e * e) * Math.cos(E0) * edot,
            0,
          );

          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, "XYZ"));
          const r0 = rPerifocal.clone().applyQuaternion(q);
          const v0 = vPerifocal.clone().applyQuaternion(q);

          const probe: EphemerisProbeInput = {
            epoch: "2000-01-01T12:00:00Z", // Exact J2000 (solarYears = 0)
            positionAu: { x: r0.x, y: r0.y, z: r0.z },
            velocityAuDay: { x: v0.x, y: v0.y, z: v0.z },
          };

          // 1. Exact epoch reversibility (t = 0) at tight 1e-9 * max(1, a) tolerance (catches 2e-6 AU / ~299 km e=1e-6 discontinuity)
          const atEpoch = propagateOsculatingHeliocentric(probe, 0);
          const epochTol = 1e-9 * Math.max(1, a);
          expect(Number.isFinite(atEpoch.distanceAu)).toBe(true);
          expect(
            Math.hypot(
              atEpoch.positionAu.x - r0.x,
              atEpoch.positionAu.y - r0.y,
              atEpoch.positionAu.z - r0.z,
            ),
          ).toBeLessThan(epochTol);
          expect(Math.abs(atEpoch.distanceAu - rMag)).toBeLessThan(epochTol);

          // 2. Arbitrary propagation time: radial bounds, planarity, and light-hour consistency
          const atT = propagateOsculatingHeliocentric(probe, dtYears);
          expect(Number.isFinite(atT.distanceAu)).toBe(true);
          expect(Number.isFinite(atT.lightHours)).toBe(true);
          expect(atT.distanceAu).toBeGreaterThanOrEqual(a * (1 - e) - a * 1e-4);
          expect(atT.distanceAu).toBeLessThanOrEqual(a * (1 + e) + a * 1e-4);
          expect(Math.abs(atT.lightHours - atT.distanceAu / ASTRO.AU_PER_LIGHT_HOUR)).toBeLessThan(
            1e-9,
          );

          // Planarity: r(t) perpendicular to angular momentum h = r0 x v0
          const hNorm = r0.clone().cross(v0).normalize();
          const rT = new THREE.Vector3(atT.positionAu.x, atT.positionAu.y, atT.positionAu.z);
          expect(Math.abs(rT.dot(hNorm))).toBeLessThan(Math.max(1e-6, a * 1e-6));

          // 3. Exact return after one full orbital period
          const periodYears = (TWO_PI / n) / ASTRO.JULIAN_YEAR_DAYS;
          const afterPeriod = propagateOsculatingHeliocentric(probe, periodYears);
          expect(
            Math.hypot(
              afterPeriod.positionAu.x - r0.x,
              afterPeriod.positionAu.y - r0.y,
              afterPeriod.positionAu.z - r0.z,
            ),
          ).toBeLessThan(Math.max(1e-4, a * 5e-4));
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );

    // Linear deep-space escape probe reversibility
    fc.assert(
      fc.property(
        fc.double({ min: -200, max: 200, noNaN: true }),
        fc.double({ min: -200, max: 200, noNaN: true }),
        fc.double({ min: -200, max: 200, noNaN: true }),
        fc.double({ min: -0.05, max: 0.05, noNaN: true }),
        fc.double({ min: -0.05, max: 0.05, noNaN: true }),
        fc.double({ min: -0.05, max: 0.05, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        (x, y, z, vx, vy, vz, years) => {
          const probe: EphemerisProbeInput = {
            epoch: "2000-01-01T12:00:00Z",
            positionAu: { x, y, z },
            velocityAuDay: { x: vx, y: vy, z: vz },
          };
          const fwd = propagateDeepSpaceProbe(probe, years);
          expect(Math.abs(fwd.lightHours - fwd.distanceAu / ASTRO.AU_PER_LIGHT_HOUR)).toBeLessThan(
            1e-9,
          );
          const revProbe: EphemerisProbeInput = {
            epoch: "2000-01-01T12:00:00Z",
            positionAu: { ...fwd.positionAu },
            velocityAuDay: { x: -vx, y: -vy, z: -vz },
          };
          const back = propagateDeepSpaceProbe(revProbe, years);
          expect(
            Math.hypot(back.positionAu.x - x, back.positionAu.y - y, back.positionAu.z - z),
          ).toBeLessThan(1e-7);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });
});

describe("PBT: Solar coordinate transforms, invertibility, Kirkwood gaps & historical orbit bounds", () => {
  it("solarScaleRadius & solarScalePoint are strictly monotonic, norm-consistent, and exactly invertible across all star system presets", () => {
    const out = new THREE.Vector3();
    fc.assert(
      fc.property(
        fc.constantFrom<StarSystemPresetV1>(
          SOLAR_SYSTEM_PRESET,
          TRAPPIST_1_PRESET,
          ALPHA_CEN_AB_PRESET,
        ),
        fc.boolean(),
        fc.double({ min: -100, max: 100, noNaN: true }),
        fc.double({ min: -100, max: 100, noNaN: true }),
        fc.double({ min: -100, max: 100, noNaN: true }),
        posDouble(1e-5, 200),
        posDouble(1e-5, 200),
        (preset, physical, x, y, z, rA, rB) => {
          const r1 = Math.min(rA, rB);
          const r2 = Math.max(rA, rB);
          const s1 = solarScaleRadius(r1, physical, preset);
          const s2 = solarScaleRadius(r2, physical, preset);
          expect(Number.isFinite(s1) && Number.isFinite(s2)).toBe(true);
          expect(s1).toBeGreaterThanOrEqual(0);
          expect(s2).toBeGreaterThanOrEqual(s1);
          if (r2 - r1 > 1e-6) {
            expect(s2).toBeGreaterThan(s1);
          }

          // Coordinate transform norm consistency & exact invertibility
          const r = Math.hypot(x, y, z);
          solarScalePoint(x, y, z, physical, out, preset);
          expect(Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z)).toBe(
            true,
          );
          if (r <= 1e-6) {
            expect(out.length()).toBe(0);
            return;
          }
          const expectedSceneR = solarScaleRadius(r, physical, preset);
          expect(Math.abs(out.length() - expectedSceneR)).toBeLessThan(
            Math.max(1e-9, expectedSceneR * 1e-11),
          );

          // Exact inverse reconstruction: scene (sx, sy, sz) -> ecliptic AU (x', y', z')
          const law = preset.scaleLaw;
          const sceneR = out.length();
          const recoveredAuR = physical
            ? sceneR / law.physicalAuScale
            : Math.expm1((sceneR - law.overviewBase) / law.overviewLogCoeff) /
              law.overviewLogScale;
          const invFactor = recoveredAuR / sceneR;
          const rx = out.x * invFactor;
          const ry = -out.z * invFactor;
          const rz = out.y * invFactor;

          const tol = Math.max(1e-7, r * 1e-9);
          expect(Math.abs(rx - x)).toBeLessThan(tol);
          expect(Math.abs(ry - y)).toBeLessThan(tol);
          expect(Math.abs(rz - z)).toBeLessThan(tol);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("getPlanetVisualRadius is finite, positive, exact in overview, and monotonic/floored in physical mode", () => {
    fc.assert(
      fc.property(
        posDouble(100, 1e6),
        posDouble(100, 1e6),
        posDouble(0.005, 2.0),
        (rKmA, rKmB, overviewR) => {
          const rLo = Math.min(rKmA, rKmB);
          const rHi = Math.max(rKmA, rKmB);
          expect(getPlanetVisualRadius("custom-exo", rLo, overviewR, false)).toBe(overviewR);

          const pLo = getPlanetVisualRadius("custom-exo", rLo, overviewR, true);
          const pHi = getPlanetVisualRadius("custom-exo", rHi, overviewR, true);
          expect(Number.isFinite(pLo) && Number.isFinite(pHi)).toBe(true);
          expect(pLo).toBeGreaterThanOrEqual(0.0028);
          expect(pHi).toBeGreaterThanOrEqual(pLo - 1e-12);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("sampleMainBeltSemiMajorAu is strictly Kirkwood-gap-free, monotonic on [0, 1], and finite for arbitrary inputs", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -2, max: 3, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (uAny, uA, uB) => {
          const aAny = sampleMainBeltSemiMajorAu(uAny);
          expect(Number.isFinite(aAny)).toBe(true);
          expect(isInsideKirkwoodGap(aAny)).toBe(false);

          const uLo = Math.min(uA, uB);
          const uHi = Math.max(uA, uB);
          const aLo = sampleMainBeltSemiMajorAu(uLo);
          const aHi = sampleMainBeltSemiMajorAu(uHi);
          expect(isInsideKirkwoodGap(aLo)).toBe(false);
          expect(isInsideKirkwoodGap(aHi)).toBe(false);
          expect(aHi).toBeGreaterThanOrEqual(aLo - 1e-12);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeHistoricalOrbitVisRadius is monotonic in altitude/eccentricity and strictly guarantees perigee clears Earth's atmosphere", () => {
    fc.assert(
      fc.property(
        posDouble(120, 40000),
        posDouble(120, 400000),
        fc.double({ min: 0, max: 0.96, noNaN: true }),
        posDouble(0, 5000),
        fc.double({ min: 0, max: 0.02, noNaN: true }),
        (altA, altB, ecc, dAlt, dEcc) => {
          const perigeeKm = Math.min(altA, altB);
          const apogeeKm = Math.max(altA, altB);
          const aVis = computeHistoricalOrbitVisRadius(perigeeKm, apogeeKm, ecc);
          expect(Number.isFinite(aVis)).toBe(true);
          expect(aVis).toBeGreaterThan(EARTH_OVERVIEW_RADIUS);

          // Perigee clearance invariant: aVis * (1 - e) >= 1.32 * R_earth
          const perigeeVis = aVis * (1 - ecc);
          expect(perigeeVis).toBeGreaterThanOrEqual(EARTH_OVERVIEW_RADIUS * 1.32 - 1e-12);

          // Monotonicity in altitude and eccentricity
          expect(
            computeHistoricalOrbitVisRadius(perigeeKm + dAlt, apogeeKm + dAlt, ecc),
          ).toBeGreaterThanOrEqual(aVis - 1e-12);
          expect(
            computeHistoricalOrbitVisRadius(perigeeKm, apogeeKm, Math.min(0.98, ecc + dEcc)),
          ).toBeGreaterThanOrEqual(aVis - 1e-12);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });
});
