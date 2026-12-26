/**
 * Pure portrait viewport framing & horizontal-FOV distance compensation helpers for Act 01
 * (`SolarSystemScene`). Keeps landscape viewports unchanged while preventing horizontal edge
 * clipping on narrow mobile screens (`390x844`, `360x780`, etc.).
 */

import * as THREE from "three";
import { SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";
import { getPlanetVisualRadius, MAJOR_MOONS, PLANET_VISUALS } from "./solarConfig";

export const SECONDARY_ORBIT_TARGET_IDS: ReadonlySet<string> = new Set([
  "moon",
  "phobos",
  "deimos",
  "io",
  "europa",
  "ganymede",
  "callisto",
  "enceladus",
  "rhea",
  "titan",
  "iapetus",
  "titania",
  "oberon",
  "triton",
  "charon",
  "iss",
  "tiangong",
  "arktika-m1",
  "jwst",
  "hubble",
  "juno",
  "tesla-roadster",
  "europa-clipper",
  "parker",
  "voyager-1",
  "voyager-2",
  "new-horizons",
  "cassini",
]);

const SOLAR_BODY_RADIUS_KM_MAP = new Map<string, number>(
  SOLAR_SYSTEM_PRESET.planets.map((p) => [p.id, p.radiusKm]),
);
const PLUTO_PRESET_VISUAL = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")?.visual;

export function getSolarPortraitFraming(
  width: number,
  height: number,
): { targetOffsetY: number; distanceScale: number } | null {
  const aspect = width / Math.max(1, height);
  if (!Number.isFinite(aspect) || aspect >= 0.72) return null;
  return {
    targetOffsetY: -0.62,
    distanceScale: THREE.MathUtils.clamp(0.73 / Math.max(0.38, aspect), 1.32, 1.62),
  };
}

/**
 * Returns the horizontal half-span (in scene units) of a canonical Solar System target so
 * portrait viewports can pull the camera back enough to prevent horizontal edge clipping.
 */
export function getSolarTargetHalfSpan(bodyId: string, physical: boolean): number {
  if (bodyId === "space-elevator") {
    const earthR = getPlanetVisualRadius("earth", 6371.0084, PLANET_VISUALS.earth.radius, physical);
    return physical ? earthR * 2.15 : 0.145;
  }
  if (bodyId === "bunker-jupiter") {
    const jupR = getPlanetVisualRadius("jupiter", 69911, PLANET_VISUALS.jupiter.radius, physical);
    return (physical ? jupR / PLANET_VISUALS.jupiter.radius : 1) * 0.134;
  }
  if (bodyId === "halo-city") {
    const jupR = getPlanetVisualRadius("jupiter", 69911, PLANET_VISUALS.jupiter.radius, physical);
    return (physical ? jupR / PLANET_VISUALS.jupiter.radius : 1) * 0.052;
  }
  if (bodyId === "bunker-saturn" || bodyId === "bunker-uranus" || bodyId === "bunker-neptune") {
    const hostId = bodyId.replace("bunker-", "");
    const baseR = PLANET_VISUALS[hostId]?.radius ?? 0.12;
    const hostR = getPlanetVisualRadius(hostId, SOLAR_BODY_RADIUS_KM_MAP.get(hostId), baseR, physical);
    return (physical ? hostR / baseR : 1) * (hostId === "saturn" ? 0.045 : 0.036);
  }
  if (bodyId === "doomsday-fleet") {
    return physical ? 0.032 : 0.21;
  }
  if (bodyId === "pluto") {
    return physical
      ? (PLUTO_PRESET_VISUAL?.physicalRadius ?? 0.0028)
      : (PLUTO_PRESET_VISUAL?.overviewRadius ?? 0.032);
  }
  if (bodyId === "pluto-vault") {
    return physical ? 0.004 : 0.036;
  }
  const cfg = PLANET_VISUALS[bodyId];
  if (cfg) {
    const r = getPlanetVisualRadius(bodyId, SOLAR_BODY_RADIUS_KM_MAP.get(bodyId), cfg.radius, physical);
    if (bodyId === "saturn") return r * 2.55;
    if (bodyId === "uranus") return r * 1.64;
    if (bodyId === "sun") return r * 1.1;
    return r * (cfg.atmo?.radiusMult ?? 1.0);
  }
  const moon = MAJOR_MOONS.find((m) => m.id === bodyId);
  if (moon) {
    return physical ? moon.physicalRadius : moon.radius;
  }
  return 0;
}

/**
 * Compensates camera fly-to distance on narrow/portrait viewports so a target with horizontal
 * half-span `targetHalfSpan` fits within `fillRatio` of the horizontal FOV without clipping.
 * Leaves landscape viewports (`aspect >= 0.95`) strictly unchanged.
 */
export function computePortraitCompensatedDistance(
  baseDist: number,
  targetHalfSpan: number,
  viewportW: number,
  viewportH: number,
  fovDeg = 38,
  fillRatio = 0.76,
): number {
  const safeBase = Math.max(1e-4, Number.isFinite(baseDist) ? baseDist : 1);
  if (!Number.isFinite(viewportW) || !Number.isFinite(viewportH) || viewportW <= 0 || viewportH <= 0) {
    return safeBase;
  }
  const aspect = viewportW / viewportH;
  if (aspect >= 0.95) return safeBase;

  const tanHalfVFov = Math.tan(THREE.MathUtils.degToRad(Math.max(10, fovDeg) * 0.5));
  const tanHalfHFov = tanHalfVFov * aspect;
  if (tanHalfHFov <= 1e-5) return safeBase;

  const safeFill = Math.max(0.25, Math.min(0.92, fillRatio));
  const minDistForSpan =
    Number.isFinite(targetHalfSpan) && targetHalfSpan > 0
      ? targetHalfSpan / (tanHalfHFov * safeFill)
      : 0;
  const aspectFloor = safeBase * Math.min(2.1, 0.95 / Math.max(0.38, aspect));
  return Math.max(safeBase, minDistForSpan, aspectFloor);
}

/**
 * Computes the portrait pullback distance for the default Earth hero view so Earth + atmosphere
 * clear the left viewport edge while staying comfortably below `computeCloseupBlend`'s 14R threshold.
 */
export function computeEarthHeroPortraitDistance(
  baseCamDist: number,
  distanceScale: number,
  portraitShift: number,
  earthR: number,
  width: number,
  height: number,
  fovDeg = 38,
): number {
  const aspect = width / Math.max(1, height);
  const tanHalfHFov = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5)) * aspect;
  const shiftedHalfSpan = portraitShift + earthR * (PLANET_VISUALS.earth.atmo?.radiusMult ?? 1.06);
  const minFitDist =
    tanHalfHFov > 1e-5 ? shiftedHalfSpan / (tanHalfHFov * 0.91) : baseCamDist * distanceScale;
  return Math.min(earthR * 13.0, Math.max(baseCamDist * distanceScale, minFitDist));
}

const tmpTerminatorDir = new THREE.Vector3();

/**
 * Computes a sunlit 3/4 terminator camera offset around a planet relative to its host star so
 * tracked worlds never present as pitch-black silhouettes. Zero per-frame heap allocations.
 */
export function computeTrackedTerminatorOffset(
  starPos: THREE.Vector3,
  planetPos: THREE.Vector3,
  dist: number,
  out: THREE.Vector3,
): boolean {
  tmpTerminatorDir.subVectors(starPos, planetPos);
  const starDist = tmpTerminatorDir.length();
  if (starDist <= 1e-4) return false;
  tmpTerminatorDir.divideScalar(starDist);

  let tx = -tmpTerminatorDir.z;
  let tz = tmpTerminatorDir.x;
  const tLen = Math.hypot(tx, tz);
  if (tLen > 1e-4) {
    tx /= tLen;
    tz /= tLen;
  } else {
    tx = 1;
    tz = 0;
  }

  out.set(
    tmpTerminatorDir.x * 0.66 + tx * 0.66,
    tmpTerminatorDir.y * 0.66 + 0.35,
    tmpTerminatorDir.z * 0.66 + tz * 0.66,
  );
  const outLen = out.length();
  if (outLen <= 1e-4) return false;
  out.multiplyScalar(dist / outLen);
  return true;
}
