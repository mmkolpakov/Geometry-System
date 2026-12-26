/**
 * Authoritative configuration, scaling laws, physical moon/ring clearances, and framing presets
 * for Act 01 — derived cleanly from declarative StarSystemPresetV1 (`solar-j2000.v1.json`).
 */

import * as THREE from "three";
import { MAJOR_KEPLER_MOONS, type MoonKeplerSpec } from "../../../domain/systems";
import {
  SOLAR_SYSTEM_PRESET,
  type BodyVisualPreset,
  type StarSystemPresetV1,
} from "../../../data/starSystems";
import type { SolarFramePreset } from "../../../state/observatoryStore";

export const DEG2RAD = Math.PI / 180;
const SUN_PHYS_RADIUS = SOLAR_SYSTEM_PRESET.scaleLaw.starPhysicalRadius;

export function solarScaleRadius(
  rAu: number,
  physical: boolean,
  preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET,
): number {
  const s = preset.scaleLaw;
  if (physical) return rAu * s.physicalAuScale;
  return rAu > 1e-6 ? s.overviewBase + s.overviewLogCoeff * Math.log1p(rAu * s.overviewLogScale) : 0;
}

export function solarScalePoint(
  x: number,
  y: number,
  z: number,
  physical: boolean,
  out: THREE.Vector3,
  preset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET,
): THREE.Vector3 {
  const r = Math.hypot(x, y, z);
  if (r <= 1e-6) return out.set(0, 0, 0);
  const scale = solarScaleRadius(r, physical, preset) / r;
  return out.set(x * scale, z * scale, -y * scale);
}

const PRESET_PHYSICAL_RADII: Readonly<Record<string, number>> = (() => {
  const out: Record<string, number> = {};
  for (const st of SOLAR_SYSTEM_PRESET.stars) out[st.id] = st.visual.physicalRadius;
  for (const pl of SOLAR_SYSTEM_PRESET.planets) out[pl.id] = pl.visual.physicalRadius;
  return out;
})();

export function getPlanetVisualRadius(
  bodyId: string,
  radiusKm: number | undefined,
  overviewRadius: number,
  physical: boolean,
): number {
  if (!physical) return overviewRadius;
  const presetPhys = PRESET_PHYSICAL_RADII[bodyId];
  if (presetPhys !== undefined) return presetPhys;
  return Math.max(
    0.0028,
    SUN_PHYS_RADIUS * Math.cbrt((radiusKm ?? 6371) / 695700) * 0.42,
  );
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

function toPlanetVisualConfig(vis: BodyVisualPreset): PlanetVisualConfig {
  const poleDirectionScene: [number, number, number] = vis.poleDirectionOverride
    ? [vis.poleDirectionOverride[0], vis.poleDirectionOverride[1], vis.poleDirectionOverride[2]]
    : poleDirectionFromInclinationRaan(vis.poleInclinationDeg ?? vis.obliquityDeg, vis.poleRaanDeg);
  return {
    radius: vis.overviewRadius,
    obliquityRad: vis.obliquityDeg * DEG2RAD,
    poleDirectionScene,
    ...(vis.texFile ? { texFile: vis.texFile } : {}),
    ...(vis.normalFile ? { normalFile: vis.normalFile } : {}),
    ...(vis.isGas ? { isGas: true } : {}),
    roughness: vis.roughness,
    ...(vis.atmo ? { atmo: vis.atmo } : {}),
  };
}

/** Build a Three.js visual configuration dictionary from any StarSystemPresetV1. */
export function buildPresetVisualMap(
  preset: StarSystemPresetV1,
): Record<string, PlanetVisualConfig> {
  const map: Record<string, PlanetVisualConfig> = {};
  for (const st of preset.stars) {
    map[st.id] = toPlanetVisualConfig(st.visual);
  }
  for (const pl of preset.planets) {
    if (pl.category === "major") {
      map[pl.id] = toPlanetVisualConfig(pl.visual);
    }
  }
  return map;
}

export const PLANET_VISUALS: Record<string, PlanetVisualConfig> =
  buildPresetVisualMap(SOLAR_SYSTEM_PRESET);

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

const KEPLER_MOON_BY_ID = new Map<string, MoonKeplerSpec>(
  MAJOR_KEPLER_MOONS.map((m) => [m.id, m]),
);

export const MAJOR_MOONS: MoonVisualSpec[] = SOLAR_SYSTEM_PRESET.moons.map((m) => {
  const keplerSpec = KEPLER_MOON_BY_ID.get(m.id);
  return {
    id: m.id,
    parentId: m.parentId,
    texFile: m.visual.texFile,
    ...(m.visual.normalFile ? { normalFile: m.visual.normalFile } : {}),
    radius: m.visual.radius,
    physicalRadius: m.visual.physicalRadius,
    orbitRadius: m.visual.orbitRadius,
    physicalOrbitRadius: m.visual.physicalOrbitRadius,
    physicalAu: m.visual.physicalAu,
    ...(keplerSpec ? { keplerSpec } : {}),
    ...(m.visual.hazeColor ? { hazeColor: m.visual.hazeColor } : {}),
  };
});

export interface TargetEntry {
  object: THREE.Object3D;
  /** Optional non-rotating inertial anchor for rock-steady camera tracking when `object` spins rapidly on a planet surface. */
  trackAnchor?: THREE.Object3D;
  flyDist: (physical: boolean) => number;
  bias: "bunker" | "pluto" | "default";
}

export function buildPresetFrameConfig(
  preset: StarSystemPresetV1,
): Record<
  SolarFramePreset,
  { bodyId?: string; pos: [number, number, number]; target: [number, number, number]; offset: (physical: boolean) => number }
> {
  const fp = preset.framePresets;
  const wrap = (entry: StarSystemPresetV1["framePresets"][SolarFramePreset]) => ({
    ...(entry.bodyId ? { bodyId: entry.bodyId } : {}),
    pos: entry.pos,
    target: entry.target,
    offset: (physical: boolean) => (physical ? entry.physicalOffset : entry.overviewOffset),
  });
  return {
    inner: wrap(fp.inner),
    earth: wrap(fp.earth),
    outer: wrap(fp.outer),
    full: wrap(fp.full),
  };
}

export const SOLAR_FRAME_CONFIG = buildPresetFrameConfig(SOLAR_SYSTEM_PRESET);

export function isObjectTreeVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}
