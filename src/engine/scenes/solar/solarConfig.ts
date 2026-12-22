/**
 * Authoritative configuration, scaling laws, physical moon/ring clearances, and framing presets
 * for Act 01 (Solar System & Three-Body Cosmic Eras).
 */

import * as THREE from "three";
import { MAJOR_KEPLER_MOONS, type MoonKeplerSpec } from "../../../domain/systems";
import type { SolarFramePreset } from "../../../state/observatoryStore";

export const DEG2RAD = Math.PI / 180;
export const SUN_PHYS_RADIUS = 0.068;

export function solarScaleRadius(rAu: number, physical: boolean): number {
  if (physical) return rAu * 0.42;
  return rAu > 1e-6 ? 1.55 + 3.15 * Math.log1p(rAu * 1.35) : 0;
}

export function solarScalePoint(
  x: number,
  y: number,
  z: number,
  physical: boolean,
  out: THREE.Vector3,
): THREE.Vector3 {
  const r = Math.hypot(x, y, z);
  if (r <= 1e-6) return out.set(0, 0, 0);
  const scale = solarScaleRadius(r, physical) / r;
  return out.set(x * scale, z * scale, -y * scale);
}

export function getPlanetVisualRadius(
  bodyId: string,
  radiusKm: number | undefined,
  overviewRadius: number,
  physical: boolean,
): number {
  if (!physical) return overviewRadius;
  if (bodyId === "sun") return SUN_PHYS_RADIUS;
  switch (bodyId) {
    case "jupiter":
      return 0.024;
    case "saturn":
      return 0.020;
    case "uranus":
      return 0.0125;
    case "neptune":
      return 0.0122;
    case "earth":
      return 0.0085;
    case "venus":
      return 0.0081;
    case "mars":
      return 0.0048;
    case "mercury":
      return 0.0036;
    case "pluto":
      return 0.0028;
    default:
      return Math.max(
        0.0028,
        SUN_PHYS_RADIUS * Math.cbrt((radiusKm ?? 6371) / 695700) * 0.42,
      );
  }
}

export interface PlanetVisualConfig {
  radius: number;
  obliquityRad: number;
  poleDirectionScene: [number, number, number];
  texFile?: string;
  normalFile?: string;
  isGas?: boolean;
  roughness: number;
  atmo?: { radiusMult: number; rgb: [number, number, number]; intensity: number };
}

function poleDirectionFromInclinationRaan(
  inclinationDeg: number,
  raanDeg: number,
): [number, number, number] {
  const inclination = inclinationDeg * DEG2RAD;
  const raan = raanDeg * DEG2RAD;
  return [
    Math.sin(raan) * Math.sin(inclination),
    Math.cos(inclination),
    Math.cos(raan) * Math.sin(inclination),
  ];
}

export const PLANET_VISUALS: Record<string, PlanetVisualConfig> = {
  sun: {
    radius: 0.78,
    obliquityRad: 7.25 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(7.25, 180),
    roughness: 1,
  },
  mercury: {
    radius: 0.09,
    obliquityRad: 0.03 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(0.03, 180),
    roughness: 0.86,
  },
  venus: {
    radius: 0.135,
    obliquityRad: 177.4 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(177.4, 180),
    texFile: "venus.jpg",
    roughness: 0.84,
    atmo: { radiusMult: 1.052, rgb: [0.95, 0.78, 0.45], intensity: 0.92 },
  },
  earth: {
    radius: 0.145,
    obliquityRad: 23.44 * DEG2RAD,
    poleDirectionScene: [0, Math.cos(23.44 * DEG2RAD), -Math.sin(23.44 * DEG2RAD)],
    texFile: "earth.webp",
    roughness: 0.72,
    atmo: { radiusMult: 1.056, rgb: [0.35, 0.72, 1.35], intensity: 1.25 },
  },
  mars: {
    radius: 0.105,
    obliquityRad: 25.19 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(26.0, 47.0),
    texFile: "mars.webp",
    normalFile: "mars-normal.webp",
    roughness: 0.84,
    atmo: { radiusMult: 1.048, rgb: [0.92, 0.48, 0.28], intensity: 0.62 },
  },
  jupiter: {
    radius: 0.34,
    obliquityRad: 3.13 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(3.13, 180),
    texFile: "jupiter.webp",
    isGas: true,
    roughness: 0.82,
  },
  saturn: {
    radius: 0.28,
    obliquityRad: 26.73 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(26.73, 169.5),
    texFile: "saturn.webp",
    isGas: true,
    roughness: 0.82,
  },
  uranus: {
    radius: 0.20,
    obliquityRad: 97.77 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(97.8, 167.0),
    isGas: true,
    roughness: 0.84,
  },
  neptune: {
    radius: 0.20,
    obliquityRad: 28.32 * DEG2RAD,
    poleDirectionScene: poleDirectionFromInclinationRaan(28.32, 180),
    texFile: "neptune.jpg",
    isGas: true,
    roughness: 0.84,
  },
};

export function getPlanetPoleDirectionScene(bodyId: string): THREE.Vector3 {
  const cfg = PLANET_VISUALS[bodyId];
  if (!cfg) return new THREE.Vector3(0, 1, 0);
  return new THREE.Vector3(...cfg.poleDirectionScene).normalize();
}

export interface MoonVisualSpec {
  id: string;
  parentId: string;
  texFile: string;
  normalFile?: string;
  radius: number;
  physicalRadius: number;
  orbitRadius: number;
  physicalOrbitRadius: number;
  physicalAu: number;
  keplerSpec?: MoonKeplerSpec;
  hazeColor?: [number, number, number];
}

export const MAJOR_MOONS: MoonVisualSpec[] = [
  { id: "moon", parentId: "earth", texFile: "moon.webp", normalFile: "moon-normal.webp", radius: 0.036, physicalRadius: 0.0023, orbitRadius: 0.44, physicalOrbitRadius: 0.042, physicalAu: 0.00257 },
  { id: "phobos", parentId: "mars", texFile: "phobos.webp", radius: 0.0075, physicalRadius: 0.00055, orbitRadius: 0.175, physicalOrbitRadius: 0.011, physicalAu: 0.000063, keplerSpec: MAJOR_KEPLER_MOONS[0] },
  { id: "deimos", parentId: "mars", texFile: "deimos.webp", radius: 0.0055, physicalRadius: 0.00042, orbitRadius: 0.255, physicalOrbitRadius: 0.017, physicalAu: 0.000157, keplerSpec: MAJOR_KEPLER_MOONS[1] },
  { id: "io", parentId: "jupiter", texFile: "io.jpg", radius: 0.032, physicalRadius: 0.0019, orbitRadius: 0.56, physicalOrbitRadius: 0.042, physicalAu: 0.00282 },
  { id: "europa", parentId: "jupiter", texFile: "europa.jpg", radius: 0.028, physicalRadius: 0.0017, orbitRadius: 0.68, physicalOrbitRadius: 0.054, physicalAu: 0.00449 },
  { id: "ganymede", parentId: "jupiter", texFile: "ganymede.jpg", radius: 0.046, physicalRadius: 0.0029, orbitRadius: 0.84, physicalOrbitRadius: 0.068, physicalAu: 0.00716 },
  { id: "callisto", parentId: "jupiter", texFile: "callisto.jpg", radius: 0.041, physicalRadius: 0.0026, orbitRadius: 1.02, physicalOrbitRadius: 0.088, physicalAu: 0.01259 },
  { id: "enceladus", parentId: "saturn", texFile: "enceladus.jpg", radius: 0.014, physicalRadius: 0.0008, orbitRadius: 0.80, physicalOrbitRadius: 0.058, physicalAu: 0.00159, keplerSpec: MAJOR_KEPLER_MOONS[2] },
  { id: "rhea", parentId: "saturn", texFile: "rhea.webp", radius: 0.022, physicalRadius: 0.0011, orbitRadius: 0.92, physicalOrbitRadius: 0.070, physicalAu: 0.00352, keplerSpec: MAJOR_KEPLER_MOONS[3] },
  { id: "titan", parentId: "saturn", texFile: "titan.jpg", radius: 0.046, physicalRadius: 0.0028, orbitRadius: 1.08, physicalOrbitRadius: 0.088, physicalAu: 0.00817, keplerSpec: MAJOR_KEPLER_MOONS[4], hazeColor: [0.95, 0.68, 0.28] },
  { id: "iapetus", parentId: "saturn", texFile: "iapetus.webp", radius: 0.020, physicalRadius: 0.0011, orbitRadius: 1.28, physicalOrbitRadius: 0.125, physicalAu: 0.0238, keplerSpec: MAJOR_KEPLER_MOONS[5] },
  { id: "titania", parentId: "uranus", texFile: "titania.webp", radius: 0.022, physicalRadius: 0.0012, orbitRadius: 0.44, physicalOrbitRadius: 0.036, physicalAu: 0.00291, keplerSpec: MAJOR_KEPLER_MOONS[6] },
  { id: "oberon", parentId: "uranus", texFile: "oberon.webp", radius: 0.020, physicalRadius: 0.0011, orbitRadius: 0.56, physicalOrbitRadius: 0.048, physicalAu: 0.0039, keplerSpec: MAJOR_KEPLER_MOONS[7] },
  { id: "triton", parentId: "neptune", texFile: "enceladus.jpg", radius: 0.033, physicalRadius: 0.0018, orbitRadius: 0.44, physicalOrbitRadius: 0.036, physicalAu: 0.00237, keplerSpec: MAJOR_KEPLER_MOONS[8] },
  { id: "charon", parentId: "pluto", texFile: "moon.webp", radius: 0.030, physicalRadius: 0.0013, orbitRadius: 0.22, physicalOrbitRadius: 0.014, physicalAu: 0.00013, keplerSpec: MAJOR_KEPLER_MOONS[9] },
];

export interface TargetEntry {
  object: THREE.Object3D;
  flyDist: (physical: boolean) => number;
  bias: "bunker" | "pluto" | "default";
}

export const SOLAR_FRAME_CONFIG: Record<
  SolarFramePreset,
  { bodyId?: string; pos: [number, number, number]; target: [number, number, number]; offset: (physical: boolean) => number }
> = {
  inner: {
    pos: [0, 3.8, 7.2],
    target: [0, 0, 0],
    offset: (physical) => (physical ? 1.4 : 8.2),
  },
  earth: {
    bodyId: "earth",
    pos: [0, 1.4, 2.2],
    target: [0, 0, 0],
    offset: (physical) => (physical ? 0.048 : 0.72),
  },
  outer: {
    pos: [0, 11.5, 22.5],
    target: [0, 0, 0],
    offset: (physical) => (physical ? 12 : 25),
  },
  full: {
    pos: [0, 19, 38],
    target: [0, 0, 0],
    offset: (physical) => (physical ? 24 : 42),
  },
};

export function isObjectTreeVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}
