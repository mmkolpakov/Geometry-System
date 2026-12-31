/** Exact sphere optics used by the rigid Solar System renderer. */
import { ASTRO } from "./constants";

export const AU_KM = ASTRO.AU_KM;
export const RAD_TO_DEG = 180 / Math.PI;
export const RAD_TO_ARCSEC = RAD_TO_DEG * 3600;

/** Exact angular diameter of a sphere in radians. */
export function computeTrueAngularDiameterRad(radiusKm: number, distanceKm: number): number {
  if (!Number.isFinite(radiusKm) || !Number.isFinite(distanceKm) || radiusKm <= 0 || distanceKm <= 0) return 0;
  return 2 * Math.asin(Math.min(1, radiusKm / distanceKm));
}

/** Projects an angular diameter into vertical-FOV pixels. */
export function angularDiameterToPixels(angularDiameterRad: number, fovDeg = 44, viewportHeightPx = 1080): number {
  if (!Number.isFinite(angularDiameterRad) || angularDiameterRad <= 0 || !Number.isFinite(fovDeg) || fovDeg <= 0 || !Number.isFinite(viewportHeightPx) || viewportHeightPx <= 0) return 0;
  return Math.tan(Math.min(Math.PI * 0.495, angularDiameterRad * 0.5)) /
    Math.tan((fovDeg * Math.PI) / 360) * viewportHeightPx;
}
