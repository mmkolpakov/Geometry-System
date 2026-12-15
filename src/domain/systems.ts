import {
  Body as AstronomyBody,
  HelioVector,
  RotateVector,
  Rotation_EQJ_ECL,
} from "astronomy-engine";
import { ASTRO } from "./constants";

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

export const SOLAR_EPOCH = ASTRO.J2000_ISO;

export function solarDate(years: number): Date {
  if (!Number.isFinite(years))
    throw new RangeError("Solar time (years) must be finite.");
  return new Date(ASTRO.J2000_MS + years * ASTRO.JULIAN_YEAR_DAYS * ASTRO.MS_PER_DAY);
}

/** JPL fitted J2000 semimajor axes, sidereal periods (Julian years), mean radii (km). */
const planets = [
  ["mercury", "Mercury", "#b8b0a3", 0.38709927, 0.2408467, 2439.4],
  ["venus", "Venus", "#e5b97f", 0.72333566, 0.61519726, 6051.8],
  ["earth", "Earth", "#62a7e8", 1.00000261, 1.0000174, 6371.0084],
  ["mars", "Mars", "#da7956", 1.52371034, 1.8808476, 3389.5],
  ["jupiter", "Jupiter", "#d6b592", 5.202887, 11.862615, 69911],
  ["saturn", "Saturn", "#edce8f", 9.53667594, 29.447498, 58232],
  ["uranus", "Uranus", "#8edadd", 19.18916464, 84.016846, 25362],
  ["neptune", "Neptune", "#587ce8", 30.06992276, 164.79132, 24622],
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
    HelioVector(astronomyBodies[index], years * ASTRO.JULIAN_YEAR_DAYS),
  );
  return { x: v.x, y: v.y, z: v.z };
}

export const SYSTEM_BODIES: Record<SystemId, readonly SystemBody[]> = {
  solar: [
    {
      id: "sun",
      name: "Sun",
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

export interface EphemerisProbeInput {
  epoch: string;
  positionAu: SystemVector;
  velocityAuDay: SystemVector;
}

export interface PropagatedProbeState {
  positionAu: SystemVector;
  distanceAu: number;
  lightHours: number;
}

/** Shared linear velocity propagation around JPL Horizons epoch for both 3D labels and HUD cards. */
export function propagateDeepSpaceProbe(
  probe: EphemerisProbeInput,
  solarYears: number,
): PropagatedProbeState {
  const epochMs = Date.parse(probe.epoch);
  const currentMs = ASTRO.J2000_MS + solarYears * ASTRO.JULIAN_YEAR_DAYS * ASTRO.MS_PER_DAY;
  const dtDays = (currentMs - (Number.isFinite(epochMs) ? epochMs : ASTRO.J2000_MS)) / ASTRO.MS_PER_DAY;
  const x = probe.positionAu.x + probe.velocityAuDay.x * dtDays;
  const y = probe.positionAu.y + probe.velocityAuDay.y * dtDays;
  const z = probe.positionAu.z + probe.velocityAuDay.z * dtDays;
  const distanceAu = Math.hypot(x, y, z);
  return {
    positionAu: { x, y, z },
    distanceAu,
    lightHours: distanceAu / ASTRO.AU_PER_LIGHT_HOUR,
  };
}

/** Raw physical coordinates: AU/Julian years for solar ephemeris. */
export function systemSnapshot(id: SystemId, time: number): SystemSnapshot {
  if (!Number.isFinite(time))
    throw new RangeError("Solar time (years) must be finite.");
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
