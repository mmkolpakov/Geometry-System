import { describe, expect, it } from "vitest";
import { ASTRO } from "./constants";
import { solveEccentricAnomaly } from "./kepler";
import {
  ceresPositionAu,
  COMET_SPECS,
  earthMoonPositionAu,
  galileanMoonsAu,
  heliocentricKeplerPositionAu,
  HILDA_SEMI_MAJOR_AU,
  isInsideKirkwoodGap,
  JUPITER_KIRKWOOD_GAPS_AU,
  MAJOR_KEPLER_MOONS,
  majorMoonUnitDirectionEcl,
  plutoPositionAu,
  PLUTINO_SEMI_MAJOR_AU,
  propagateOsculatingHeliocentric,
  sampleMainBeltSemiMajorAu,
  solarDate,
  SYSTEM_BODIES,
  systemSnapshot,
  systemTrails,
} from "./systems";

describe("solar ephemeris system", () => {
  it("uses eight planets, physical JPL metadata and a stated calendar epoch", () => {
    expect(SYSTEM_BODIES.solar).toHaveLength(9);
    expect(SYSTEM_BODIES.solar.map((body) => body.id)).toEqual([
      "sun",
      "mercury",
      "venus",
      "earth",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune",
    ]);
    expect(
      SYSTEM_BODIES.solar.find((body) => body.id === "earth"),
    ).toMatchObject({
      radiusKm: 6371.0084,
      semimajorAu: 1.00000261,
      periodYears: 1.0000174,
    });
    expect(
      SYSTEM_BODIES.solar.find((body) => body.id === "neptune"),
    ).toMatchObject({ semimajorAu: 30.06992276, periodYears: 164.79132 });
    expect(solarDate(0).toISOString()).toBe("2000-01-01T12:00:00.000Z");
    expect(solarDate(1).getTime() - solarDate(0).getTime()).toBe(
      365.25 * 86400000,
    );
    const mercury = [0, 0.06, 0.12, 0.18, 0.24].map(
      (time) => systemSnapshot("solar", time).bodies[1].position,
    );
    const radii = mercury.map((p) => Math.hypot(p.x, p.y, p.z));
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(0.1);
    expect(mercury.some((p) => Math.abs(p.z) > 0.02)).toBe(true);
    expect(systemTrails("solar")).toHaveLength(8);
  });

  it("matches independent JPL Horizons heliocentric reference vectors", () => {
    const reference = [
      {
        id: "mercury",
        position: [
          -0.1300777328324658, -0.4472924077888585, -0.02460015509549487,
        ],
        tolerance: 0.00002,
      },
      {
        id: "earth",
        position: [
          -0.1771478822733411, 0.9672393401210591, -0.000004085203551709195,
        ],
        tolerance: 0.00002,
      },
      {
        id: "neptune",
        position: [16.81204952165866, -24.99176193299895, 0.1272224403813134],
        tolerance: 0.002,
      },
    ];
    for (const { id, position, tolerance } of reference) {
      const actual = systemSnapshot("solar", 0).bodies.find(
        (body) => body.id === id,
      )!.position;
      [actual.x, actual.y, actual.z].forEach((value, i) =>
        expect(Math.abs(value - position[i])).toBeLessThan(tolerance),
      );
    }
    expect(() => systemSnapshot("solar", NaN)).toThrow(/finite/);
  });

  it("computes bounded Pluto (29-50 AU), GeoMoon, Galilean moons, Ceres, and osculating ellipses", () => {
    for (let yr = 0; yr <= 100; yr += 5) {
      const p = plutoPositionAu(yr);
      const r = Math.hypot(p.x, p.y, p.z);
      expect(r).toBeGreaterThan(29.0);
      expect(r).toBeLessThan(50.0);
    }

    const moon = earthMoonPositionAu(ASTRO.SOLAR_DEFAULT_YEARS);
    const moonR = Math.hypot(moon.x, moon.y, moon.z);
    expect(moonR).toBeGreaterThan(0.0023);
    expect(moonR).toBeLessThan(0.0029);

    const jm = galileanMoonsAu(ASTRO.SOLAR_DEFAULT_YEARS);
    expect(Math.hypot(jm.io.x, jm.io.y, jm.io.z)).toBeGreaterThan(0.002);
    expect(Math.hypot(jm.callisto.x, jm.callisto.y, jm.callisto.z)).toBeGreaterThan(
      Math.hypot(jm.io.x, jm.io.y, jm.io.z),
    );

    const ceresR = Math.hypot(
      ceresPositionAu(26.95).x,
      ceresPositionAu(26.95).y,
      ceresPositionAu(26.95).z,
    );
    expect(ceresR).toBeGreaterThan(2.5);
    expect(ceresR).toBeLessThan(3.05);

    for (const spec of MAJOR_KEPLER_MOONS) {
      const dir = majorMoonUnitDirectionEcl(spec, 26.95);
      expect(Math.hypot(dir.x, dir.y, dir.z)).toBeCloseTo(1.0, 6);
    }

    // Check high-eccentricity Kepler solver (e = 0.75) converges < 1e-6 rad
    const M = 1.42;
    const e = 0.75;
    const E = solveEccentricAnomaly(M, e);
    expect(Math.abs(E - e * Math.sin(E) - M)).toBeLessThan(1e-6);

    // Check osculating propagation stays bound over 25 years for a circular Earth-like probe
    const r0 = { x: 1.0, y: 0, z: 0 };
    const vCircularAuDay = 0.01720209895;
    const osc = propagateOsculatingHeliocentric(
      {
        epoch: ASTRO.J2000_ISO,
        positionAu: r0,
        velocityAuDay: { x: 0, y: vCircularAuDay, z: 0 },
      },
      12.5,
    );
    expect(osc.distanceAu).toBeCloseTo(1.0, 2);
  });

  it("samples 1P/Halley and C/2023 A3 true-anomaly arcs cleanly around perihelion without kinks", () => {
    for (const cometId of ["halley", "tsuchinshan"] as const) {
      const spec = COMET_SPECS.find((c) => c.id === cometId);
      expect(spec).toBeDefined();
      if (!spec) continue;

      const samples = 256;
      const periodYr = spec.periodDays / ASTRO.JULIAN_YEAR_DAYS;
      const m0Rad = (spec.m0Deg * Math.PI) / 180;
      const pts: Array<{ x: number; y: number; z: number; r: number }> = [];

      for (let i = 0; i < samples; i++) {
        const E = (i / samples) * Math.PI * 2;
        const meanAnom = E - spec.e * Math.sin(E);
        const dtYr = ((meanAnom - m0Rad) / (Math.PI * 2)) * periodYr;
        const p = heliocentricKeplerPositionAu(spec, dtYr);
        pts.push({ ...p, r: Math.hypot(p.x, p.y, p.z) });
      }

      const minRadius = Math.min(...pts.map((p) => p.r));
      const expectedPerihelion = spec.aAu * (1 - spec.e);
      expect(Math.abs(minRadius - expectedPerihelion) / expectedPerihelion).toBeLessThan(0.01);

      let maxTurnDeg = 0;
      for (let i = 0; i < samples; i++) {
        const pPrev = pts[(i - 1 + samples) % samples]!;
        const pCurr = pts[i]!;
        const pNext = pts[(i + 1) % samples]!;
        const ax = pCurr.x - pPrev.x;
        const ay = pCurr.y - pPrev.y;
        const az = pCurr.z - pPrev.z;
        const bx = pNext.x - pCurr.x;
        const by = pNext.y - pCurr.y;
        const bz = pNext.z - pCurr.z;
        const aLen = Math.hypot(ax, ay, az);
        const bLen = Math.hypot(bx, by, bz);
        expect(aLen).toBeGreaterThan(0);
        expect(bLen).toBeGreaterThan(0);
        const cosTheta = Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (aLen * bLen)));
        const turnDeg = (Math.acos(cosTheta) * 180) / Math.PI;
        if (turnDeg > maxTurnDeg) maxTurnDeg = turnDeg;
      }

      expect(maxTurnDeg).toBeLessThan(8);
    }
  });

  it("models NASA/JPL Main Belt Kirkwood gaps (4:1..2:1), Hildas (3.97 AU) and Kuiper Plutinos (39.4 AU)", () => {
    expect(JUPITER_KIRKWOOD_GAPS_AU.map((g) => g.ratio)).toEqual(["4:1", "3:1", "5:2", "7:3", "2:1"]);
    expect(HILDA_SEMI_MAJOR_AU).toBeCloseTo(3.97, 2);
    expect(PLUTINO_SEMI_MAJOR_AU).toBeCloseTo(39.4, 1);

    for (let i = 0; i < 2000; i++) {
      const aAu = sampleMainBeltSemiMajorAu((i + 0.5) / 2000);
      expect(aAu).toBeGreaterThanOrEqual(2.065);
      expect(aAu).toBeLessThanOrEqual(3.277);
      expect(isInsideKirkwoodGap(aAu)).toBe(false);
    }
  });
});
