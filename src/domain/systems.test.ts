import { describe, expect, it } from "vitest";
import {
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
    expect(() => systemSnapshot("solar", NaN)).toThrow(/конечным/);
  });
});
