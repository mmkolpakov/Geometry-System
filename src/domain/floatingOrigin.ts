/**
 * 64-bit Floating Origin helpers and dynamic frustum bounds (`v17.0.0+`).
 * Keeps macro astronomical distances (up to 173+ AU) free of 32-bit GPU vertex jitter
 * while preventing close-range near-plane clipping across 41 orders of magnitude.
 */

export type Vec3F64 = readonly [number, number, number];

export function shiftToCameraOrigin(
  worldPos64: Vec3F64,
  cameraOrigin64: Vec3F64,
  scale = 1,
): [number, number, number] {
  return [
    (worldPos64[0] - cameraOrigin64[0]) * scale,
    (worldPos64[1] - cameraOrigin64[1]) * scale,
    (worldPos64[2] - cameraOrigin64[2]) * scale,
  ];
}

export function computeSafeNearFar(
  camDist: number,
  presetBaseNear: number,
  far: number,
): { near: number; far: number } {
  const finiteDist = Number.isFinite(camDist) ? camDist : 0.001;
  const finiteBaseNear = Number.isFinite(presetBaseNear) ? presetBaseNear : 0.02;
  const safeDist = Math.max(0.001, finiteDist);
  const finiteFar = Number.isFinite(far) ? far : safeDist * 4;
  const safeFar = Math.max(safeDist * 4, finiteFar);
  const maxNear = Math.min(safeFar * 0.0025, 0.8);
  const minNear = Math.min(Math.max(1e-4, finiteBaseNear), 0.02, safeFar * 0.0015);
  const near = Math.max(minNear, Math.min(safeDist * 0.006, maxNear));
  return { near, far: safeFar };
}
