/**
 * First-principles camera-optics planetary scaling law (NASA Eyes / SpaceEngine / Celestia architecture).
 *
 * Pure mathematical domain module (zero Three.js dependency) deriving exact angular diameters,
 * close-up vs. overview optical blending, magnitude-aware star-beacon photometry, and moon
 * visibility/sizing strictly from physical radii (km) and instantaneous ephemeris distances (AU).
 */

import { ASTRO } from "./constants";

export const AU_KM = ASTRO.AU_KM;
export const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_ARCSEC = (180 * 3600) / Math.PI;

export type OpticalBodyKind = "star" | "planet" | "dwarf" | "stellar-companion";

export interface OpticalBodyScaleParams {
  bodyId: string;
  bodyKind: OpticalBodyKind;
  /** Resolved planet/star host of current camera focus (null in unconstrained overview). */
  focusedHostId: string | null;
  /** Continuous blend in [0, 1]: 0 = system overview, 1 = tight planet/star close-up. */
  closeupBlend: number;
  /** Current base scene radius of this body (overviewRadius or physicalRadius). */
  baseRadius: number;
  /** Distance from camera to this body in scene units. */
  camToBodyDist: number;
  /** Real physical mean volumetric radius of this body in kilometers. */
  radiusKm: number;
  /** Real instantaneous physical distance from observer/host to this body in AU. */
  realDistanceAu: number;
  /** True when user enabled 1:1 physical orbital layout (`solarPhysicalScale = true`). */
  physicalScale: boolean;
  /** Vertical camera field of view in degrees (default 44). */
  fovDeg?: number;
  /** Viewport height in pixels (default 1080). */
  viewportHeightPx?: number;
  /** Geometric albedo proxy in [0.02, 1.0] for reflected-light planet photometry (default 0.35). */
  albedo?: number;
  /** Real heliocentric distance of this body in AU for inverse-square solar illumination flux. */
  bodyHelioAu?: number;
}

export interface OpticalBodyScaleResult {
  /** Multiplicative scale factor relative to `baseRadius` (`effectiveRadius / baseRadius`). */
  scaleFactor: number;
  /** Final effective scene radius (`baseRadius * scaleFactor`). */
  effectiveRadius: number;
  /** Exact physical angular diameter at `realDistanceAu` (radians). */
  trueAngularDiameterRad: number;
  /** Resulting rendered angular diameter on screen (radians). */
  renderedAngularDiameterRad: number;
  /** Resulting rendered disk diameter in viewport pixels. */
  renderedDiameterPx: number;
  /** Opacity [0, 1] for the magnitude-tinted planetary star-beacon point. */
  beaconOpacity: number;
  /** Screen-space diameter in CSS pixels for the star-beacon PSF point. */
  beaconSizePx: number;
  /** Compensating glare scale factor for stellar corona sprites when star shrinks optically. */
  coronaGlareScale: number;
}

export interface OpticalMoonScaleParams {
  moonId: string;
  parentId: string;
  /** Raw selected target id (may be a moon id, planet id, spacecraft id, etc.). */
  selectedBodyId: string;
  /** Resolved planet/star host of current camera focus (null in overview). */
  focusedHostId: string | null;
  /** Continuous close-up blend [0, 1]. */
  closeupBlend: number;
  /** Current base scene radius of this moon (overview or physical). */
  baseMoonRadius: number;
  /** Distance from camera to this moon in scene units. */
  camToMoonDist: number;
  /** Real physical mean radius of this moon in km. */
  moonRadiusKm: number;
  /** Real physical semi-major axis of this moon around its parent in km. */
  moonOrbitKm: number;
}

export interface OpticalMoonScaleResult {
  visible: boolean;
  scaleFactor: number;
}

/** Cubic Hermite smoothstep clamped to [0, 1]. */
function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (!Number.isFinite(x) || edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Quintic C2 smootherstep clamped to [0, 1] (zero 1st & 2nd derivative at endpoints). */
function smootherstep01(edge0: number, edge1: number, x: number): number {
  if (!Number.isFinite(x) || edge0 === edge1) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Exact angular diameter of a sphere (radians):
 *   theta = 2 * asin(R_km / D_km)
 */
export function computeTrueAngularDiameterRad(
  radiusKm: number,
  distanceKm: number,
): number {
  if (
    !Number.isFinite(radiusKm) ||
    !Number.isFinite(distanceKm) ||
    radiusKm <= 0 ||
    distanceKm <= 0
  ) {
    return 0;
  }
  const ratio = Math.min(1, radiusKm / distanceKm);
  return 2 * Math.asin(ratio);
}

/** Projects an angular diameter (radians) to screen pixels for a given vertical FOV and viewport height. */
export function angularDiameterToPixels(
  angularDiameterRad: number,
  fovDeg = 44,
  viewportHeightPx = 1080,
): number {
  if (
    !Number.isFinite(angularDiameterRad) ||
    angularDiameterRad <= 0 ||
    !Number.isFinite(fovDeg) ||
    fovDeg <= 0 ||
    !Number.isFinite(viewportHeightPx) ||
    viewportHeightPx <= 0
  ) {
    return 0;
  }
  const halfFovRad = (fovDeg * 0.5) * DEG_TO_RAD;
  const tanHalfFov = Math.tan(halfFovRad);
  if (tanHalfFov <= 1e-9) return 0;
  return (Math.tan(Math.min(Math.PI * 0.495, angularDiameterRad * 0.5)) / tanHalfFov) * viewportHeightPx;
}

/**
 * Computes the continuous close-up blend factor in [0, 1] from camera proximity to a body.
 * Uses C2 quintic log-distance blending so perceptual zoom rate is smooth with zero kinks:
 * - Planets/dwarfs: 1.0 within 8 body radii, C2 log-ramp over 8..12 radii, 0.0 beyond 12 radii.
 * - Stars: 1.0 within 3.0 stellar radii, C2 log-ramp over 3.0..4.6 radii (stays cleanly inside Earth's overview orbit).
 */
export function computeCloseupBlend(
  camToFocusDist: number,
  focusedBodyRadius: number,
  isFocusStar: boolean,
  forceOverview: boolean,
): number {
  if (
    forceOverview ||
    !Number.isFinite(camToFocusDist) ||
    !Number.isFinite(focusedBodyRadius) ||
    focusedBodyRadius <= 1e-9 ||
    camToFocusDist < 0
  ) {
    return 0;
  }
  const ratio = Math.max(1e-6, camToFocusDist / focusedBodyRadius);
  const lo = isFocusStar ? 3.0 : 8;
  const hi = isFocusStar ? 4.6 : 12;
  if (ratio <= lo + 1e-12) return 1;
  if (ratio >= hi - 1e-12) return 0;
  return 1 - smootherstep01(Math.log(lo), Math.log(hi), Math.log(ratio));
}

/**
 * Smooth C2 angular view-cone gate in [0, 1] ensuring off-screen or behind-camera bodies
 * never trigger close-up optical suppression of the Sun or other worlds during system overview.
 *
 * Uses the tighter of vertical and horizontal half-FOV so narrow mobile portrait viewports
 * (`390x844`, half-HFOV ~9 deg) never let a horizontally off-screen gas giant collapse the Sun,
 * while genuine centered/hero close-ups (Earth hero at ~3.91 deg mobile / ~5.67 deg desktop,
 * direct planet fly-tos at 0 deg) stay strictly on the 1.0 plateau.
 */
export function computeViewDirectionGate(
  cosAngle: number,
  fovDeg = 44,
  aspect = 16 / 9,
): number {
  if (!Number.isFinite(cosAngle)) return 0;
  const safeFov = Number.isFinite(fovDeg) ? Math.max(10, Math.min(120, fovDeg)) : 44;
  const halfVFov = (safeFov * 0.5) * DEG_TO_RAD;
  const safeAspect =
    Number.isFinite(aspect) && aspect > 0
      ? Math.max(0.35, Math.min(3.0, aspect))
      : 16 / 9;
  const halfHFov = Math.atan(Math.tan(halfVFov) * safeAspect);
  const minHalfFov = Math.min(halfVFov, halfHFov);
  const innerAngle = Math.max(4.5 * DEG_TO_RAD, Math.min(9.5 * DEG_TO_RAD, minHalfFov * 0.45));
  const outerAngle = Math.max(
    innerAngle + 8.5 * DEG_TO_RAD,
    Math.min(20.0 * DEG_TO_RAD, minHalfFov * 1.15),
  );
  const clampedCos = Math.max(-1, Math.min(1, cosAngle));
  const angle = Math.acos(clampedCos);
  return 1 - smootherstep01(innerAngle, outerAngle, angle);
}

/**
 * View-gated close-up blend in [0, 1]: multiplies the C2 log-distance proximity blend by
 * the C2 angular view-cone gate when `cosAngle` is supplied (`undefined` preserves un-gated proximity).
 */
export function computeViewGatedCloseupBlend(
  camToFocusDist: number,
  focusedBodyRadius: number,
  isFocusStar: boolean,
  forceOverview: boolean,
  cosAngle?: number,
  fovDeg = 44,
  aspect = 16 / 9,
): number {
  const distBlend = computeCloseupBlend(
    camToFocusDist,
    focusedBodyRadius,
    isFocusStar,
    forceOverview,
  );
  if (distBlend <= 0 || cosAngle === undefined) return distBlend;
  return distBlend * computeViewDirectionGate(cosAngle, fovDeg, aspect);
}

/** Canonical Solar System child-target → host planet/star mapping. */
const SOLAR_HOST_ALIASES: Readonly<Record<string, string>> = {
  iss: "earth",
  tiangong: "earth",
  "arktika-m1": "earth",
  jwst: "earth",
  hubble: "earth",
  "space-elevator": "earth",
  "gw-earth": "earth",
  "bunker-jupiter": "jupiter",
  "halo-city": "jupiter",
  "doomsday-fleet": "jupiter",
  juno: "jupiter",
  "europa-clipper": "jupiter",
  "bunker-saturn": "saturn",
  cassini: "saturn",
  "bunker-uranus": "uranus",
  "bunker-neptune": "neptune",
  "pluto-vault": "pluto",
  parker: "sun",
};

/**
 * Resolves any selected body, moon, satellite, or era megastructure ID to its optical host planet/star.
 * Returns null for free-flying deep-space targets (probes, comets, asteroids) without a host world.
 */
export function resolveOpticalFocusHostId(
  selectedBodyId: string,
  knownHostIds: ReadonlySet<string>,
  moonParentById: ReadonlyMap<string, string>,
  extraHostAliases: Readonly<Record<string, string>> = SOLAR_HOST_ALIASES,
): string | null {
  if (!selectedBodyId) return null;
  if (knownHostIds.has(selectedBodyId)) return selectedBodyId;
  const moonParent = moonParentById.get(selectedBodyId);
  if (moonParent && knownHostIds.has(moonParent)) return moonParent;
  const alias = extraHostAliases[selectedBodyId];
  if (alias && knownHostIds.has(alias)) return alias;
  return null;
}

/**
 * Computes exact camera-optics scaling and star-beacon photometry for any star, planet, or dwarf
 * across any star system (Solar System, TRAPPIST-1, Alpha Centauri AB, or custom presets).
 */
export function computeOpticalBodyScale(
  params: OpticalBodyScaleParams,
): OpticalBodyScaleResult {
  const {
    bodyId,
    bodyKind,
    focusedHostId,
    baseRadius,
    camToBodyDist,
    radiusKm,
    realDistanceAu,
    fovDeg = 44,
    viewportHeightPx = 1080,
    albedo = 0.35,
    bodyHelioAu,
  } = params;

  const safeBaseR = Math.max(1e-6, Number.isFinite(baseRadius) ? baseRadius : 1e-6);
  const safeCamDist = Math.max(1e-5, Number.isFinite(camToBodyDist) ? camToBodyDist : 1);
  const closeupBlend = Math.max(0, Math.min(1, Number.isFinite(params.closeupBlend) ? params.closeupBlend : 0));
  const trueAng = computeTrueAngularDiameterRad(radiusKm, realDistanceAu * AU_KM);

  // Focused hero body keeps crisp unscaled 3D geometry and never displays an artificial beacon dot.
  if (focusedHostId !== null && bodyId === focusedHostId) {
    const renderedAng = 2 * Math.atan(safeBaseR / safeCamDist);
    return {
      scaleFactor: 1,
      effectiveRadius: safeBaseR,
      trueAngularDiameterRad: trueAng,
      renderedAngularDiameterRad: renderedAng,
      renderedDiameterPx: angularDiameterToPixels(renderedAng, fovDeg, viewportHeightPx),
      beaconOpacity: 0,
      beaconSizePx: 0,
      coronaGlareScale: 1,
    };
  }

  // Exact scene radius that reproduces the body's true physical angular diameter from `camToBodyDist`.
  const rTrueOptical = Math.tan(trueAng * 0.5) * safeCamDist;
  const minOpticalRadius = Math.max(1e-5, safeCamDist * 1e-5);
  const rCloseup = Math.min(safeBaseR, Math.max(minOpticalRadius, rTrueOptical));

  // Overview radius stays strictly fixed at `safeBaseR` (NEVER capped proportionally to camDist!)
  // so zooming IN toward ANY world guarantees strictly monotonic screen-space angular growth.
  const rOverview = safeBaseR;

  // Log-space (geometric) blend gives constant-rate perceptual transition across orders of magnitude.
  const ratio = Math.max(1e-7, rCloseup / Math.max(1e-7, rOverview));
  const rawEffectiveRadius =
    closeupBlend <= 1e-6
      ? rOverview
      : closeupBlend >= 1 - 1e-6
        ? rCloseup
        : rOverview * Math.pow(ratio, closeupBlend);

  const scaleFactor = Math.max(1e-5, Math.min(1, rawEffectiveRadius / safeBaseR));
  const effectiveRadius = safeBaseR * scaleFactor;
  const renderedAng = 2 * Math.atan(effectiveRadius / safeCamDist);
  const renderedPx = angularDiameterToPixels(renderedAng, fovDeg, viewportHeightPx);

  // Star corona glare compensation: preserves realistic bright solar/stellar glare when disk hits 0.53 deg.
  const coronaGlareScale =
    bodyKind === "star" || bodyKind === "stellar-companion"
      ? Math.min(4.8, Math.max(1.0, Math.pow(safeBaseR / Math.max(1e-6, effectiveRadius), 0.36)))
      : 1.0;

  // Magnitude-tinted planetary/companion star-beacon point: activates smoothly as 3D disk drops < ~5.8 px.
  let beaconOpacity = 0;
  let beaconSizePx = 0;
  if (bodyKind !== "star") {
    const subPixelFactor = 1 - smoothstep01(1.6, 5.8, renderedPx);
    if (subPixelFactor > 0.004) {
      if (bodyKind === "stellar-companion") {
        beaconSizePx = 10.5;
        beaconOpacity = subPixelFactor * 0.96;
      } else {
        const obsAu = Math.max(0.001, realDistanceAu);
        const helioAu = Math.max(0.005, bodyHelioAu ?? realDistanceAu);
        const rEarth = Math.max(0.01, radiusKm / 6371.0084);
        const clampedAlbedo = Math.max(0.04, Math.min(1.0, albedo));
        const fluxProxy = (clampedAlbedo * rEarth * rEarth) / (obsAu * obsAu * helioAu * helioAu);
        const magScore = Math.max(0, Math.min(1, (Math.log10(Math.max(1e-12, fluxProxy)) + 5.5) / 6.0));
        beaconSizePx = 3.2 + 4.4 * magScore;
        beaconOpacity = subPixelFactor * (0.42 + 0.56 * magScore);
      }
    }
  }

  return {
    scaleFactor,
    effectiveRadius,
    trueAngularDiameterRad: trueAng,
    renderedAngularDiameterRad: renderedAng,
    renderedDiameterPx: renderedPx,
    beaconOpacity,
    beaconSizePx,
    coronaGlareScale,
  };
}

/**
 * Computes optical visibility and sizing for planetary moons:
 * - Moons of OTHER planets (`parentId !== focusedHostId`) hide cleanly during planet close-up
 *   (you cannot see Europa/Ganymede/Phobos from Earth orbit).
 * - Focused planet's OWN moons stay readable without photobombing at 20x size, and restore to
 *   full 1.0 hero scale whenever directly selected or approached closely.
 */
export function computeOpticalMoonScale(
  params: OpticalMoonScaleParams,
): OpticalMoonScaleResult {
  const {
    parentId,
    focusedHostId,
    baseMoonRadius,
    camToMoonDist,
    moonRadiusKm,
    moonOrbitKm,
  } = params;

  const closeupBlend = Math.max(0, Math.min(1, Number.isFinite(params.closeupBlend) ? params.closeupBlend : 0));
  if (closeupBlend <= 0.01 || focusedHostId === null) {
    return { visible: true, scaleFactor: 1 };
  }

  // Hide distant planets' moons smoothly without any 0.25 visibility cliff.
  if (parentId !== focusedHostId) {
    const fade = 1 - smootherstep01(0.05, 0.55, closeupBlend);
    if (fade <= 0.02) {
      return { visible: false, scaleFactor: 0.01 };
    }
    return { visible: true, scaleFactor: fade };
  }

  // Focused planet's own moon: smoothly grows to full 1.0 hero scale purely by camera proximity
  // (never a 1-frame 4.5x pop when clicking Moon from afar before camera arrives).
  const safeBaseR = Math.max(1e-6, Number.isFinite(baseMoonRadius) ? baseMoonRadius : 1e-6);
  const safeDist = Math.max(1e-5, Number.isFinite(camToMoonDist) ? camToMoonDist : 1);
  const moonProximity = 1 - smootherstep01(10, 22, safeDist / safeBaseR);
  if (moonProximity >= 0.999) {
    return { visible: true, scaleFactor: 1 };
  }

  // Keep parent-planet's own moon crisply readable (~2.1x true angular diameter, floor 0.85 deg)
  // so it never photobombs Earth at 4-7 deg while remaining unmistakably recognizable.
  const trueAngDeg = computeTrueAngularDiameterRad(moonRadiusKm, moonOrbitKm) * RAD_TO_DEG;
  const maxReadableDeg = Math.max(trueAngDeg * 2.1, 0.85);
  const maxMoonR = Math.tan((maxReadableDeg * DEG_TO_RAD) * 0.5) * safeDist;
  const cappedFactor = Math.max(0.22, Math.min(1, maxMoonR / safeBaseR));
  const effectiveWeight = closeupBlend * (1 - moonProximity);
  const scaleFactor = 1 + (cappedFactor - 1) * effectiveWeight;
  return { visible: true, scaleFactor };
}
