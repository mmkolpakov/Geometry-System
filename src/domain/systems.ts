import {
  Body as AstronomyBody,
  HelioVector,
  RotateVector,
  Rotation_EQJ_ECL,
} from "astronomy-engine";

export type SystemId = "solar";

export interface SystemBody {
  id: string;
  name: string;
  kind: "star" | "planet";
  color: string;
  radiusKm?: number;
  semimajorAu?: number;
  periodYears?: number;
}

export type SystemVector = { x: number; y: number; z: number };

export interface PositionedBody extends SystemBody {
  position: SystemVector;
}

export interface SystemSnapshot {
  time: number;
  bodies: PositionedBody[];
  halted: boolean;
  reason?: string;
}

export const SYSTEM_DURATION: Record<SystemId, number> = {
  solar: 165,
};

export const SOLAR_EPOCH = "2000-01-01T12:00:00Z";

export function solarDate(years: number): Date {
  if (!Number.isFinite(years))
    throw new RangeError("Время должно быть конечным.");
  return new Date(Date.parse(SOLAR_EPOCH) + years * 365.25 * 86400000);
}

// JPL fitted J2000 semimajor axes, sidereal periods (Julian years), mean radii (km).
const planets = [
  ["mercury", "Меркурий", "#b8b0a3", 0.38709927, 0.2408467, 2439.4],
  ["venus", "Венера", "#e5b97f", 0.72333566, 0.61519726, 6051.8],
  ["earth", "Земля", "#62a7e8", 1.00000261, 1.0000174, 6371.0084],
  ["mars", "Марс", "#da7956", 1.52371034, 1.8808476, 3389.5],
  ["jupiter", "Юпитер", "#d6b592", 5.202887, 11.862615, 69911],
  ["saturn", "Сатурн", "#edce8f", 9.53667594, 29.447498, 58232],
  ["uranus", "Уран", "#8edadd", 19.18916464, 84.016846, 25362],
  ["neptune", "Нептун", "#587ce8", 30.06992276, 164.79132, 24622],
] as const;

const astronomyBodies = [
  AstronomyBody.Sun,
  AstronomyBody.Mercury,
  AstronomyBody.Venus,
  AstronomyBody.Earth,
  AstronomyBody.Mars,
  AstronomyBody.Jupiter,
  AstronomyBody.Saturn,
  AstronomyBody.Uranus,
  AstronomyBody.Neptune,
];

const equatorialToEcliptic = Rotation_EQJ_ECL();

function solarPosition(index: number, years: number): SystemVector {
  const v = RotateVector(
    equatorialToEcliptic,
    HelioVector(astronomyBodies[index], years * 365.25),
  );
  return { x: v.x, y: v.y, z: v.z };
}

export const SYSTEM_BODIES: Record<SystemId, readonly SystemBody[]> = {
  solar: [
    {
      id: "sun",
      name: "Солнце",
      kind: "star",
      color: "#ffd36d",
      radiusKm: 695700,
    },
    ...planets.map(([id, name, color, semimajorAu, periodYears, radiusKm]) => ({
      id,
      name,
      color,
      semimajorAu,
      periodYears,
      radiusKm,
      kind: "planet" as const,
    })),
  ],
};

/** Raw physical coordinates: AU/Julian years for solar ephemeris. */
export function systemSnapshot(id: SystemId, time: number): SystemSnapshot {
  if (!Number.isFinite(time))
    throw new RangeError("Время должно быть конечным.");
  const bounded = Math.max(0, Math.min(SYSTEM_DURATION[id], time));
  return {
    time: bounded,
    halted: false,
    bodies: SYSTEM_BODIES.solar.map((body, i) => ({
      ...body,
      position: solarPosition(i, bounded),
    })),
  };
}

/** Whole paths for scene orientation; display compression belongs only in the renderer. */
export function systemTrails(
  _id: SystemId,
): { id: string; points: SystemVector[] }[] {
  return SYSTEM_BODIES.solar.slice(1).map((body, index) => ({
    id: body.id,
    points: Array.from({ length: 361 }, (_, i) =>
      solarPosition(index + 1, (body.periodYears! * i) / 360),
    ),
  }));
}
