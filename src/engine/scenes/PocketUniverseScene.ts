/**
 * Act 09 — Pocket Universe 647 & Morris–Thorne Wormhole:
 *  - `portal3d`: Canonical Death's End (Liu Cixin) enclosed 1 km² pastoral sanctuary
 *    (Blender 4.5 PBR GLB cottage, footbridge, pasture fence, branching deciduous orchard
 *    trees, obsidian Gate/Door, and human-scale plinth — seamlessly embedded inside a
 *    continuous sunlit rolling-hills landscape under a procedural Rayleigh/cumulus sky vault
 *    with subtle supermembrane zenith resonance, custom GLSL flowing brook, GPU-instanced
 *    wind-swaying wheat & meadow grass, drifting sunlit pollen & hearth smoke, orbiting
 *    miniature artificial sun with crisp shadows, refracting 5-kg sealed crystal ecosphere
 *    with oxygen bubbles & swimming goldfish, and an opaque relativistic Doorway looking OUT
 *    into the pitch-black dying Great Universe).
 *  - `embedding`: Analytical 2D radial Flamm Paraboloid metric cross-section diagram
 *    (seam-free analytical normals & mass-fate coupled sheet) + live mass-return stream +
 *    Universe 647 miniature nested below.
 */

import * as THREE from "three";
import { SceneLabels } from "../sceneLabels";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncPocketConsequence } from "../../state/liveConsequence";
import rawPocket647Layout from "../../data/layouts/pocket-647.v1.json";
import {
  computeChimneyRimAnchor,
  computePocket647LayoutHash,
  type Pocket647LayoutV1,
} from "../../data/layoutHash";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import {
  evaluatePocketMassLedger,
  formatDeltaOmegaScientific,
  morrisThorneEmbeddingZ,
  type PocketMassLedgerResult,
} from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  WORMHOLE_PORTAL_FRAGMENT,
  WORMHOLE_PORTAL_VERTEX,
} from "../shaders";
import { GLSL_SAFE_MATH } from "../shaders/common";
import { GLSL_HILLAIRE_ATMO_LUT } from "../shaders/planet";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";

const POCKET647_LAYOUT = rawPocket647Layout as Pocket647LayoutV1;
const POCKET647_LAYOUT_HASH = computePocket647LayoutHash(POCKET647_LAYOUT);
const POCKET647_CHIMNEY_ANCHOR = computeChimneyRimAnchor(POCKET647_LAYOUT);
export const POCKET647_SUN_DIRECTION = new THREE.Vector3(0.76, 0.36, -0.54).normalize();
export const POCKET647_SHADOW_FRUSTUM = 1.45;
export const POCKET647_MINI_SUN_CAST_SHADOW = true;
export const POCKET647_HORIZON_HAZE_WARM = [0.86, 0.46, 0.22] as const;
export const POCKET647_HORIZON_HAZE_COOL = [0.32, 0.21, 0.24] as const;

export function shouldRefreshPocketShadowMap(
  isPortal: boolean,
  lsx: number,
  lsy: number,
  lsz: number,
  lastShadowX: number,
  lastShadowY: number,
  lastShadowZ: number,
): boolean {
  if (!isPortal) return false;
  if (!Number.isFinite(lastShadowX)) return true;
  return (
    Math.hypot(lsx - lastShadowX, lsy - lastShadowY, lsz - lastShadowZ) > 0.04
  );
}

export function configurePocket647SunShadow(
  light: THREE.DirectionalLight,
  mapSize: number,
): void {
  light.castShadow = POCKET647_MINI_SUN_CAST_SHADOW;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.camera.near = 0.4;
  light.shadow.camera.far = 9.5;
  light.shadow.camera.left = -POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.right = POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.top = POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.bottom = -POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.004;
}

const RADIAL_SEGS = 28;
const ANGULAR_SEGS = 52;
const RINGS = RADIAL_SEGS * 2 + 1;
const VERT_COUNT = RINGS * (ANGULAR_SEGS + 1);

/** Exact terrain height matching scripts/build-pocket647-blender.py in Three.js Y-up (y_b = -z_t). */
function islandGroundY(x: number, z: number): number {
  const yb = -z;
  let hill =
    0.11 * Math.exp(-((x + 0.52) ** 2 + (yb - 0.52) ** 2) / 0.65) +
    0.06 * Math.exp(-((x - 0.62) ** 2 + (yb - 0.48) ** 2) / 0.55);
  const yardFlat = Math.exp(-((x + 0.45) ** 2 + (yb - 0.22) ** 2) / 0.22);
  const gateFlat = Math.exp(-(x ** 2 + (yb - 0.65) ** 2) / 0.18);
  let h = hill * (1.0 - 0.75 * yardFlat) * (1.0 - 0.85 * gateFlat);
  const brookCx = 0.18 * Math.sin(yb * 2.1 + 0.4) - 0.06;
  const distB = Math.abs(x - brookCx);
  if (distB < 0.2) {
    const t = distB / 0.2;
    h -= 0.082 * (1.0 - t * t);
  }
  const edge = Math.max(Math.abs(x), Math.abs(yb));
  if (edge > 1.05) {
    h -= (edge - 1.05) * 0.22;
  }
  return h;
}

function pastoralTerrainY(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const blend = Math.min(1, Math.max(0, (r - 1.18) / (3.8 - 1.18)));
  const smoothBlend = blend * blend * (3 - 2 * blend);
  const baseH = islandGroundY(
    Math.max(-1.24, Math.min(1.24, x)),
    Math.max(-1.24, Math.min(1.24, z)),
  );
  const rolling =
    Math.sin(x * 0.24 + 0.5) * Math.cos(z * 0.21 - 0.3) * 0.28 +
    Math.sin(x * 0.10 - z * 0.13 + 1.4) * 0.42 +
    Math.max(0, (r - 12.0) * 0.022);
  const behindGateDip = Math.exp(-((x * 0.24) ** 2 + Math.max(0, -z - 0.4) ** 2 * 0.02));
  return baseH * (1 - smoothBlend) + (rolling * (1 - 0.60 * behindGateDip) - 0.03) * smoothBlend;
}

/** Integer-harmonic distant valley ridge heights (C^infinity periodic across +-pi azimuth). */
export function evaluatePastoralRidgeHeights(angleRad: number): {
  farHeight: number;
  nearHeight: number;
} {
  // Canonicalize the shared endpoint before evaluating floating-point sine.
  if (angleRad === -Math.PI) angleRad = Math.PI;
  const ridgeNoiseA =
    0.5 + 0.5 * Math.sin(angleRad * 3.0 + Math.sin(angleRad * 2.0) * 1.4);
  const ridgeNoiseB =
    0.5 + 0.5 * Math.sin(angleRad * 5.0 + 1.4 + Math.sin(angleRad * 3.0) * 1.1);
  return {
    farHeight: 0.048 + ridgeNoiseA * 0.064,
    nearHeight: 0.024 + ridgeNoiseB * 0.038,
  };
}

const PASTORAL_SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PASTORAL_SKY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform float uRecollapse;
  uniform float uReturnerPulse;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  varying vec3 vWorldDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = safeNormalize(vWorldDir, vec3(0.0, 1.0, 0.0));
    float elev = clamp(dir.y, -0.25, 1.0);
    vec3 sunDir = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    float sunDot = max(0.0, dot(dir, sunDir));

    // Golden-hour pastoral chiaroscuro sky gradient (deep indigo-azure zenith + warm amber horizon, NaN-free via safePow)
    vec3 zenithWarm = vec3(0.018, 0.055, 0.16);
    vec3 zenithCool = vec3(0.012, 0.028, 0.09);
    vec3 horizonWarm = vec3(0.82, 0.38, 0.14);
    vec3 horizonCool = vec3(0.34, 0.19, 0.17);
    vec3 zenithCol = mix(zenithCool, zenithWarm, uRecollapse);
    vec3 horizonCol = mix(horizonCool, horizonWarm, uRecollapse);
    vec3 sky = mix(horizonCol, zenithCol, 1.0 - exp(-max(elev, 0.0) * 6.0));

    // Mie golden solar aureole & smooth exponential sunset horizon haze (eliminates hard elevation banding)
    vec3 lutSunTrans = sampleHillaireTrans(uAtmoTransLut, sunDir.y, 0.02);
    vec3 lutMsBounce = sampleHillaireMs(uAtmoMsLut, sunDir.y, 0.04);
    float sunMie = safePow(sunDot, 5.0) * 0.46 + safePow(sunDot, 36.0) * 0.62 + safePow(sunDot, 140.0) * 0.55;
    sky += mix(vec3(1.0, 0.78, 0.44), lutSunTrans * vec3(1.22, 0.98, 0.72), 0.50) * sunMie * smoothstep(-0.12, 0.14, elev);
    float horizonExp = exp(-max(0.0, elev) * 5.8);
    vec3 horizonHaze = mix(
      vec3(${POCKET647_HORIZON_HAZE_COOL.map((c) => c.toFixed(2)).join(", ")}),
      vec3(${POCKET647_HORIZON_HAZE_WARM.map((c) => c.toFixed(2)).join(", ")}),
      uRecollapse
    );
    sky += lutMsBounce * (0.45 + 0.95 * horizonExp) * smoothstep(-0.08, 0.22, elev);
    sky = mix(sky, horizonHaze, horizonExp * 0.38);

    // Directional shafts emerge from the solar disc, attenuated by the aerosol column.
    vec3 tangent = safeNormalize(cross(sunDir, vec3(0.,1.,0.)), vec3(1.,0.,0.));
    vec2 offsetSun = vec2(dot(dir,tangent), dot(dir,cross(tangent,sunDir)));
    vec2 spoke = offsetSun / max(length(offsetSun), 0.001);
    float shafts = fbmClouds(spoke * 9.0 + uTime * 0.018);
    sky += vec3(1.0,0.49,0.21) * smoothstep(0.0,0.16,elev) *
      (safePow(sunDot, 12.0) * shafts * shafts + 3.0 * smoothstep(0.99972,0.99988,sunDot));
    sky += vec3(0.34,0.095,0.11) * horizonExp * (1.0-horizonExp) * (1.0+sunDot*sunDot);

    // Soft layered cumulus wisps projected onto upper sky dome
    if (elev > 0.025) {
      vec2 cloudUv = dir.xz / (elev + 0.24) * 1.45 + vec2(uTime * 0.008, -uTime * 0.004);
      float c1 = fbmClouds(cloudUv);
      float c2 = fbmClouds(cloudUv * 2.1 + vec2(3.4, -1.8));
      float cloudMask = smoothstep(0.47, 0.76, c1 * 0.72 + c2 * 0.28) * smoothstep(0.025, 0.10, elev) * (1.0 - smoothstep(0.75, 0.98, elev));
      float underside = 1.0 - smoothstep(0.08, 0.40, elev + (c2 - 0.5) * 0.28);
      float backlight = clamp((0.30 + 0.70 * sunDot) * (0.20 + 0.80 * underside), 0.0, 1.0);
      vec3 cloudLit = mix(vec3(0.075, 0.088, 0.17), vec3(1.32, 0.57, 0.16), backlight);
      sky = mix(sky, cloudLit, cloudMask * 0.74);
      float cirrus = fbmClouds(cloudUv * vec2(1.4, 9.0) + c1 * 2.0);
      sky += vec3(0.45,0.31,0.32) * smoothstep(0.56,0.83,cirrus) * smoothstep(0.08,0.36,elev);
    }

    // Integer-harmonic distant ridges (strictly 2pi-periodic across atan +-pi seam) fading cleanly to 0 at elev <= 0.
    float horizonAngle = dot(dir.xz, dir.xz) > 1e-10 ? atan(dir.z, dir.x) : 0.0;
    float ridgeNoiseA = 0.5 + 0.5 * sin(horizonAngle * 3.0 + sin(horizonAngle * 2.0) * 1.4);
    float ridgeNoiseB = 0.5 + 0.5 * sin(horizonAngle * 5.0 + 1.4 + sin(horizonAngle * 3.0) * 1.1);
    float ridgeHeightA = 0.048 + ridgeNoiseA * 0.064;
    float ridgeHeightB = 0.024 + ridgeNoiseB * 0.038;
    float aboveHorizon = smoothstep(-0.008, 0.018, elev);
    float ridgeBandA = aboveHorizon * (1.0 - smoothstep(ridgeHeightA, ridgeHeightA + 0.014, elev));
    float ridgeBandB = aboveHorizon * (1.0 - smoothstep(ridgeHeightB, ridgeHeightB + 0.010, elev));
    vec3 ridgeFar = mix(vec3(0.14, 0.13, 0.24), vec3(0.28, 0.20, 0.26), uRecollapse);
    vec3 ridgeNear = mix(vec3(0.08, 0.09, 0.14), vec3(0.17, 0.14, 0.16), uRecollapse);
    vec3 crest = vec3(0.28, 0.14, 0.045) * sunDot * uRecollapse;
    ridgeFar = mix(ridgeFar + crest * smoothstep(ridgeHeightA - 0.010, ridgeHeightA, elev), horizonHaze, 0.36);
    ridgeNear = mix(ridgeNear + crest * smoothstep(ridgeHeightB - 0.008, ridgeHeightB, elev), horizonHaze, 0.20);
    sky = mix(sky, ridgeFar, ridgeBandA * 0.64);
    sky = mix(sky, ridgeNear, ridgeBandB * 0.80);

    // Subtle artificial supermembrane zenith shimmer (pulses delicately on Returner broadcast / mass changes)
    float zenithMask = smoothstep(0.14, 0.36, elev);
    // Three families of great circles intersect on the enclosed celestial sphere.
    vec3 arcs = abs(sin(12.0 * vec3(horizonAngle, atan(dir.x, max(dir.y, 0.001)), atan(dir.z, max(dir.y, 0.001)))));
    float lattice = 1.0 - smoothstep(0.0,0.055,min(arcs.x,min(arcs.y,arcs.z)));
    sky += zenithMask * lattice * (0.034 + 0.012 * cos(vec3(0.,2.,4.) + elev*18.0 + uTime*0.3));
    float angle = horizonAngle;
    float ringWave = sin(elev * 36.0 - uTime * 2.4) * 0.5 + 0.5;
    float hexShimmer = abs(sin(angle * 6.0 + uTime * 0.18)) * ringWave;
    vec3 memTint = mix(vec3(0.45, 0.80, 1.0), vec3(1.0, 0.84, 0.48), uRecollapse);
    sky += memTint * zenithMask * (0.022 + 0.12 * uReturnerPulse) * (0.45 + 0.55 * hexShimmer);

    // Below-horizon soft pastoral ground bounce
    if (elev < 0.0) {
      sky = mix(sky, vec3(0.32, 0.20, 0.16), clamp(-elev * 5.0, 0.0, 1.0));
    }

    // Triangular screen-space dither hides 8-bit gradient steps without
    // introducing temporal noise or changing the sky's large-scale palette.
    vec2 ditherCell = floor(gl_FragCoord.xy);
    float ditherA = hash21(ditherCell);
    float ditherB = hash21(ditherCell + vec2(17.0, 59.0));
    float triangularDither = (ditherA - ditherB) * (0.6 / 255.0);
    gl_FragColor = vec4(clamp(sky + vec3(triangularDither), vec3(0.0), vec3(4.0)), 1.0);
  }
`;

const BROOK_WATER_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BROOK_WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uPortalPos;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}

  float bHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  vec3 bNoiseD(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    vec2 du = 6.0 * f * (1.0 - f);
    float a = bHash(i);
    float b = bHash(i + vec2(1.0, 0.0));
    float c = bHash(i + vec2(0.0, 1.0));
    float d = bHash(i + vec2(1.0, 1.0));
    float k = a - b - c + d;
    return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du.x * (b - a + k * u.y), du.y * (c - a + k * u.x));
  }

  void main() {
    // 2-octave scrolled analytical-derivative capillary water flow along brook length (vUv.y)
    float flow = uTime * 0.72;
    vec3 n1 = bNoiseD(vec2(vUv.x * 11.0, vUv.y * 28.0 - flow * 2.1));
    vec3 n2 = bNoiseD(vec2(vUv.x * 23.0 + 4.1, vUv.y * 54.0 - flow * 3.4));
    vec2 slope = n1.yz * 0.065 + n2.yz * 0.038;
    vec3 n = safeNormalize(vec3(-slope.x, 1.0, -slope.y), vec3(0.0, 1.0, 0.0));

    vec3 viewDir = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));
    vec3 sunDir = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    float ndv = clamp(dot(n, viewDir), 0.02, 1.0);
    float fresnel = safePow(max(0.0, 1.0 - ndv), 3.6);

    // Beer-Lambert depth absorption + analytical reflected sky/sun-aureole gradient
    float bankDist = abs(vUv.x - 0.5) * 2.0;
    float depth = mix(1.0, 0.14, smoothstep(0.20, 0.96, bankDist));
    vec3 bedCol = vec3(0.14, 0.17, 0.11);
    vec3 waterTint = bedCol * exp(-depth * vec3(1.15, 0.58, 0.44)) + vec3(0.025, 0.065, 0.085) * depth;
    vec3 reflDir = reflect(-viewDir, n);
    float reflElev = clamp(reflDir.y, 0.0, 1.0);
    float sunRefl = max(0.0, dot(reflDir, sunDir));
    vec3 lutTrans = sampleHillaireTrans(uAtmoTransLut, sunDir.y, 0.02);
    vec3 lutMs = sampleHillaireMs(uAtmoMsLut, sunDir.y, 0.04);
    vec3 skyRefl = mix(vec3(0.76, 0.72, 0.62) + lutMs * 1.45, vec3(0.36, 0.56, 0.78), safePow(reflElev, 0.6));
    skyRefl += mix(vec3(0.42, 0.32, 0.16), lutTrans * 0.48, 0.45) * safePow(sunRefl, 8.0);

    // Local specular reflection of the 647 Wormhole Portal gateway & overhanging bank oaks
    vec3 toPortal = uPortalPos - vWorldPos;
    float pDist = max(0.25, length(toPortal));
    vec3 pDir = toPortal / pDist;
    float pAlign = max(0.0, dot(reflDir, pDir));
    float pGlow = (safePow(pAlign, 22.0) * 0.62 + safePow(pAlign, 5.0) * 0.18) / (1.0 + pDist * pDist * 1.4);
    skyRefl += vec3(1.18, 0.78, 0.34) * pGlow;
    float bankCanopy = smoothstep(0.42, 0.92, bankDist) * (1.0 - smoothstep(0.30, 0.72, reflElev));
    skyRefl = mix(skyRefl, vec3(0.11, 0.19, 0.09), bankCanopy * 0.38);

    vec3 hVec = safeNormalize(sunDir + viewDir, vec3(0.0, 1.0, 0.0));
    float spec = safePow(max(0.0, dot(n, hVec)), 160.0) * 2.15;
    float caustic = smoothstep(0.38, 0.88, n1.x * 0.6 + n2.x * 0.4) * (1.0 - bankDist * 0.45) * 0.16;

    float bfD = (vUv.y - 0.5) * 15.0;
    float bridgeFoam = exp(-(bfD * bfD)) * 0.18 * (0.45 + 0.55 * n2.x);
    float bankFoam = smoothstep(0.80, 0.98, bankDist) * 0.20 * (0.45 + 0.55 * n1.x);

    vec3 col = mix(waterTint + vec3(0.18, 0.24, 0.14) * caustic, skyRefl, clamp(fresnel * 0.78 + 0.06, 0.0, 0.88));
    col += vec3(1.0, 0.93, 0.76) * spec;
    col = mix(col, vec3(0.88, 0.91, 0.90), clamp(bridgeFoam + bankFoam, 0.0, 0.34));

    float edgeAlpha = (1.0 - smoothstep(0.60, 1.0, bankDist)) * 0.74;
    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.0)), clamp(edgeAlpha + fresnel * 0.24, 0.0, 0.92));
  }
`;

const HILLS_SKIRT_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vRadial;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vRadial = length(wp.xz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Cross-toolchain SSOT loaded from `src/data/layouts/pocket-647.v1.json` (Blender Z-up -> Three.js Y-up: z = -y_b)
const OAK_TREES: readonly [number, number, number, number][] = POCKET647_LAYOUT.oaks.map(
  (o) => [o.x, o.y, o.height, o.variant] as const,
);

const OAK_TREES_GLSL = OAK_TREES.map(
  ([tx, tyB, h], i) => `    oaks[${i}] = vec3(${tx.toFixed(2)}, ${(-tyB).toFixed(2)}, ${h.toFixed(2)});`,
).join("\n");

const HILLS_SKIRT_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uRecollapse;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vRadial;

  ${GLSL_SAFE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}

  float h21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  // Value noise with analytical derivatives (val, d/dx, d/dz)
  vec3 n2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    vec2 du = 6.0 * f * (1.0 - f);
    float a = h21(i);
    float b = h21(i + vec2(1.0, 0.0));
    float c = h21(i + vec2(0.0, 1.0));
    float d = h21(i + vec2(1.0, 1.0));
    float k = a - b - c + d;
    return vec3(
      a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
      du.x * (b - a + k * u.y),
      du.y * (c - a + k * u.x)
    );
  }

  vec3 hillFBM(vec2 p) {
    const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);
    mat2 J = mat2(1.0);
    vec3 res = vec3(0.0);
    float amp = 0.57142857;
    for (int i = 0; i < 3; i++) {
      vec3 o = n2d(p);
      res.x += amp * o.x;
      res.yz += amp * (o.yz * J);
      p = R * p * 2.03 + vec2(17.17, 31.73);
      J = R * J * 2.03;
      amp *= 0.5;
    }
    return res;
  }

  float meadowFBM(vec2 p) {
    const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amp * n2d(p).x;
      p = R * p * 2.01 + vec2(11.7, 23.4);
      amp *= 0.5;
    }
    return clamp(value / 0.9375, 0.0, 1.0);
  }

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 L = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));
    float dist = length(cameraPosition - vWorldPos);
    float radialNorm = clamp((vRadial - 1.1) / 24.0, 0.0, 1.0);
    vec2 p = vWorldPos.xz;

    vec2 warp = vec2(
      n2d(p * 0.11 + vec2(13.4, 4.8)).x,
      n2d(p * 0.11 - vec2(27.8, 9.2)).x
    ) - 0.5;
    vec2 warpedP = p * 0.24 + warp * 1.35;
    float meadow = meadowFBM(warpedP);
    float broad = meadowFBM(p * 0.075 + warp * 0.42 + vec2(4.7, -8.3));
    float grainField = meadowFBM(p * 0.92 + warp * 1.8 + vec2(-17.0, 6.5));
    float hedgerowNoise = meadowFBM(p * 0.16 + warp * 0.72 + vec2(21.0, -12.0));
    float hedgerowCurve = abs(hedgerowNoise - 0.56);

    vec3 detail = hillFBM(p * 2.15);
    float grain = detail.x;
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    float hollow = (1.0 - smoothstep(0.25, 0.68, broad)) * (1.0 - smoothstep(0.12, 0.55, slope));

    // Seamless transition from the post-grade leafy_grass atlas tile into rolling meadows.
    float seamRadius = length(p);
    float nearSeam = 1.0 - smoothstep(1.15, 4.6, seamRadius + (grain - 0.5) * 0.46);
    vec3 sanctuaryTurf = mix(vec3(0.022,0.105,0.035), vec3(0.36,0.43,0.085), smoothstep(0.24,0.76,grain));
    vec3 moss = vec3(0.060, 0.115, 0.045);
    vec3 clover = vec3(0.115, 0.205, 0.072);
    vec3 pasture = vec3(0.235, 0.285, 0.115);
    vec3 wheat = vec3(0.60, 0.345, 0.092);
    vec3 cypress = vec3(0.022, 0.046, 0.025);

    vec3 farCol = mix(clover, pasture, smoothstep(0.18, 0.82, meadow));
    farCol = mix(farCol, moss, hollow * 0.65);
    float wheatMask = smoothstep(0.54, 0.78, grainField) * smoothstep(2.4, 7.5, vRadial) * (1.0 - smoothstep(0.10, 0.40, slope));
    farCol = mix(farCol, wheat, wheatMask * (0.46 + 0.54 * smoothstep(-0.05, 0.5, dot(N, L))));
    float hedgerow = (1.0 - smoothstep(0.012, 0.070, hedgerowCurve))
      * smoothstep(0.22, 0.62, broad)
      * smoothstep(2.5, 6.0, vRadial);
    farCol = mix(farCol, cypress, hedgerow * 0.86);
    float pastureRidges = smoothstep(0.46, 0.78,
      sin(p.x * 1.7 + p.y * 0.34 + detail.x * 2.2) * 0.5 + 0.5);
    pastureRidges *= smoothstep(2.8, 8.8, vRadial) * (1.0 - smoothstep(10.5, 16.0, vRadial));
    farCol = mix(farCol, vec3(0.42, 0.30, 0.12), pastureRidges * 0.24);
    float woodedHollow = smoothstep(0.54, 0.82, meadowFBM(p * 0.22 + vec2(5.0, -9.0)));
    woodedHollow *= smoothstep(5.0, 11.0, vRadial);
    farCol = mix(farCol, vec3(0.018, 0.030, 0.030), woodedHollow * 0.48);
    float horizonRelief = smoothstep(8.0, 17.0, vRadial);
    farCol = mix(farCol, vec3(0.105, 0.12, 0.24), horizonRelief * 0.28);
    farCol *= 0.86 + 0.28 * grain;

    vec3 albedo = mix(farCol, sanctuaryTurf, nearSeam * 0.86);

    // Tangent-projected analytical micro-normals for sunlit raking grass grain
    float detailFade = 1.0 / (1.0 + 0.0028 * dist * dist);
    vec3 grad = vec3(detail.y, 0.0, detail.z) * 2.15;
    vec3 blades = hillFBM(p * 38.0);
    grad += vec3(blades.y, 0., blades.z) * (1.0 - smoothstep(0.002, 0.026, length(fwidth(p))));
    grad -= N * dot(N, grad);
    vec3 microN = safeNormalize(N - grad * (0.095 * detailFade), N);

    float macroLight = dot(N, L);
    float microLight = dot(microN, L);
    float raking = 1.0 - smoothstep(0.05, 0.70, abs(macroLight));
    float vis = smoothstep(-0.14, 0.25, microLight);
    float microShadow = mix(1.0, 0.56 + 0.44 * vis, raking * detailFade);
    float diffuse = max(microLight, 0.0) * microShadow;
    float ao = (1.0 - 0.38 * hollow) * (1.0 - 0.32 * hedgerow);

    // Projected directional canopy shadows & trunk contact AO generated from OAK_TREES SSOT
    vec2 shDir = -L.xz / max(0.42, L.y);
    float treeShade = 1.0;
    vec3 oaks[${OAK_TREES.length}];
${OAK_TREES_GLSL}
    for (int i = 0; i < ${OAK_TREES.length}; i++) {
      vec2 baseXZ = oaks[i].xy;
      float th = oaks[i].z;
      vec2 canopyProj = baseXZ + shDir * (th * 0.68);
      float dCanopy = length(p - canopyProj) / (th * 0.52);
      float dTrunk = length(p - baseXZ) / (th * 0.28);
      float cMask = smoothstep(0.30, 1.18, dCanopy);
      float tMask = smoothstep(0.24, 1.04, dTrunk);
      treeShade = min(treeShade, mix(0.30, 1.0, cMask) * mix(0.42, 1.0, tMask));
    }
    // Analytical contact ambient occlusion under sanctuary structures (cottage, obsidian Gate, raised bed, pedestal)
    float cottageAo = smoothstep(0.18, 0.62, length((p - vec2(-0.48, -0.22)) * vec2(1.0, 1.25)));
    float bridgeAo = smoothstep(0.10, 0.34, length((p - vec2(-0.06, 0.02)) * vec2(1.8, 0.8)));
    float gateAo = smoothstep(0.12, 0.46, length((p - vec2(0.0, -0.64)) * vec2(1.15, 1.65)));
    float bedAo = smoothstep(0.14, 0.44, length((p - vec2(-0.62, 0.50)) * vec2(1.0, 1.1)));
    float pedAo = smoothstep(0.05, 0.20, length(p - vec2(0.30, -0.58)));
    float propAo = mix(0.22, 1.0, cottageAo) * mix(0.24, 1.0, bridgeAo) * mix(0.20, 1.0, gateAo) * mix(0.34, 1.0, bedAo) * mix(0.30, 1.0, pedAo);
    vec2 fence = p - vec2(-0.59,0.79);
    fence.x -= clamp(fence.x,-0.34,0.34);
    propAo *= mix(0.38, 1.0, smoothstep(0.01,0.085,length(fence)));
    diffuse *= treeShade * mix(0.35, 1.0, propAo);
    ao *= mix(0.76, 1.0, treeShade) * propAo;

    vec3 skyLight = vec3(0.24, 0.31, 0.42) * (0.55 + 0.45 * max(N.y, 0.0));
    vec3 sunLight = vec3(1.24, 0.98, 0.68);
    vec3 col = albedo * (skyLight * ao + sunLight * diffuse);
    vec2 porch = (p - vec2(-0.56,-0.02)) * vec2(6.0,4.0);
    col += vec3(0.46,0.16,0.022) * exp(-dot(porch,porch)) * (0.5+grain);
    float portalDist = length(p - vec2(0.0, -0.46));
    float portalSpill = exp(-(portalDist * portalDist) * 2.4) * smoothstep(-0.78, -0.35, p.y);
    col += albedo * vec3(1.15, 0.72, 0.32) * portalSpill * 0.48;

    // Subtle morning dew sheen at grazing angle
    vec3 H = safeNormalize(V + L, vec3(0.0, 1.0, 0.0));
    float fresnel = safePow(1.0 - clamp(dot(microN, V), 0.0, 1.0), 4.0);
    float dew = safePow(max(dot(microN, H), 0.0), 36.0) * (0.015 + 0.085 * fresnel) * vis * (1.0 - 0.72 * wheatMask);
    col += sunLight * dew;

    // Match PASTORAL_SKY_FRAGMENT identically at elev = 0.0 (zero blue-to-tan horizon stripe).
    float horizon = safePow(1.0 - clamp(abs(V.y), 0.0, 1.0), 3.0);
    vec3 horizonDir = safeNormalize(vec3(-V.x, 0.0, -V.z), vec3(0.0, 0.0, 1.0));
    float horizonSunDot = max(0.0, dot(horizonDir, L));
    vec3 horizonCool = vec3(0.34, 0.19, 0.17);
    vec3 horizonWarm = vec3(0.82, 0.38, 0.14);
    vec3 horizonSky = mix(horizonCool, horizonWarm, uRecollapse);
    vec3 lutSunTrans = sampleHillaireTrans(uAtmoTransLut, L.y, 0.02);
    vec3 lutMsBounce = sampleHillaireMs(uAtmoMsLut, L.y, 0.04);
    float sunMie = safePow(horizonSunDot, 5.0) * 0.46 + safePow(horizonSunDot, 36.0) * 0.62 + safePow(horizonSunDot, 140.0) * 0.55;
    horizonSky += mix(vec3(1.0, 0.78, 0.44), lutSunTrans * vec3(1.22, 0.98, 0.72), 0.50)
      * sunMie * smoothstep(-0.12, 0.14, 0.0);
    vec3 horizonHaze = mix(
      vec3(${POCKET647_HORIZON_HAZE_COOL.map((c) => c.toFixed(2)).join(", ")}),
      vec3(${POCKET647_HORIZON_HAZE_WARM.map((c) => c.toFixed(2)).join(", ")}),
      uRecollapse
    );
    horizonSky += lutMsBounce * 1.40 * smoothstep(-0.08, 0.22, 0.0);
    horizonSky = mix(horizonSky, horizonHaze, 0.38);
    vec3 atmosphere = mix(horizonSky, uFogColor, 0.06 * (1.0 - horizon));

    float fd = dist * uFogDensity * (1.0 + 0.50 * horizon + 0.40 * radialNorm);
    float fogFactor = 1.0 - exp(-(fd * fd));
    float edgeFade = smoothstep(6.0, 24.0, vRadial);
    vec3 valleyMist = mix(atmosphere, horizonSky, smoothstep(0.25, 0.92, radialNorm));
    col = mix(col, valleyMist, clamp(mix(fogFactor, 1.0, edgeFade), 0.0, 1.0));
    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.0)), 1.0);
  }
`;

const WIND_FLORA_VERTEX = /* glsl */ `
  uniform float uTime;
  varying float vTip;
  varying float vGust;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec3 vGustNorm;

  void main() {
    vTip = clamp(position.y / 0.075, 0.0, 1.0);
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(0.78, 0.62, 0.22);
    #endif
    vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 p = instWorld.xz;
    vec2 wind = vec2(0.8944, 0.4472);
    vec2 crossW = vec2(-wind.y, wind.x);
    float along = dot(p, wind);
    float across = dot(p, crossW);
    float phase = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;

    float swell = sin(along * 2.4 - uTime * 1.35 + 0.6 * sin(across * 1.4 + uTime * 0.32));
    float front = sin(along * 4.8 - uTime * 2.45 + across * 0.9 + 0.4 * swell);
    float gust = smoothstep(-0.5, 0.9, swell * 0.72 + front * 0.28);
    float flutter = sin(uTime * 5.8 + phase + along * 3.1);
    vGust = gust;

    float bend = vTip * vTip;
    vec2 defl = wind * (0.008 + 0.024 * gust + 0.004 * flutter) + crossW * (0.006 * sin(across * 2.2 - uTime * 1.5));
    vec3 displaced = (instanceMatrix * vec4(position, 1.0)).xyz;
    displaced.xz += defl * bend;
    displaced.y -= 0.18 * dot(defl, defl) * bend * vTip * 8.0;

    vGustNorm = normalize(vec3(defl.x * 16.0 * vTip, 1.0, defl.y * 16.0 * vTip));
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WIND_FLORA_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  varying float vTip;
  varying float vGust;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec3 vGustNorm;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 L = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));
    vec3 N = safeNormalize(vGustNorm, vec3(0.0, 1.0, 0.0));
    // Deep root ambient occlusion -> sunlit directional gust sheen & warm golden translucent tip
    float rootAo = mix(0.16, 1.04, safePow(max(0.0, vTip), 0.85));
    float sunWrap = 0.70 + 0.38 * clamp(dot(N, L), -0.2, 1.0);
    float backLit = safePow(max(0.0, dot(V, -L)), 3.0) * smoothstep(0.35, 1.0, vTip);
    vec3 col = vColor * rootAo * sunWrap;
    col += vec3(0.34, 0.23, 0.04) * smoothstep(0.52, 1.0, vTip) * (0.62 + 0.38 * vGust);
    col += vec3(0.46, 0.33, 0.08) * backLit * (0.85 + 0.45 * vGust);
    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.4)), 1.0);
  }
`;

const OAK_FOLIAGE_VERTEX = /* glsl */ `
  attribute vec3 aCrownNorm;
  attribute float aCanopyAo;

  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vCrownNorm;
  varying float vCanopyAo;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(0.24, 0.38, 0.15);
    #endif
    vCanopyAo = aCanopyAo;

    vec4 instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float phase = dot(instOrigin.xz, vec2(4.7, 3.9)) + instOrigin.y * 5.2;
    float gust = sin(uTime * 1.45 + phase) * 0.65 + sin(uTime * 3.1 + phase * 1.7) * 0.35;
    vec3 localPos = position;
    float swayAmp = (0.004 + 0.009 * aCanopyAo) * (0.4 + 0.6 * uv.y);
    localPos.x += gust * swayAmp;
    localPos.z += cos(uTime * 1.75 + phase * 1.3) * swayAmp * 0.72;

    vec4 wp = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
    vWorldPos = wp.xyz;
    vCrownNorm = normalize(mat3(modelMatrix) * aCrownNorm);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OAK_FOLIAGE_FRAGMENT = /* glsl */ `
  uniform sampler2D uLeafMap;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vCrownNorm;
  varying float vCanopyAo;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 tex = texture2D(uLeafMap, vUv);
    if (tex.a < 0.36) discard;

    // Decode sRGB canvas leaf spray into linear space for rich ACES-filmic foliage (pow(vec3, vec3) on strictly positive clamp)
    vec3 leafLin = pow(max(tex.rgb, vec3(0.001)), vec3(2.2));
    vec3 albedo = leafLin * vColor;

    vec3 N = safeNormalize(vCrownNorm, vec3(0.0, 1.0, 0.0));
    vec3 L = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));

    vec3 cluster = sin(vWorldPos.xyz * 95.0 + sin(vWorldPos.zxy * 38.0));
    N = safeNormalize(N + 0.34 * cluster, N);
    albedo *= 0.84 + 0.23 * cluster.y;
    // Smooth wrapped canopy lighting + interior self-shadow AO + sunlit subsurface translucency
    float ndl = dot(N, L);
    float wrapDiff = clamp((ndl + 0.36) / 1.36, 0.0, 1.0);
    float ao = mix(0.11, 0.92, vCanopyAo * vCanopyAo);
    float sss = safePow(max(0.0, dot(V, -L)), 2.6) * (0.32 + 0.68 * vCanopyAo) * (0.45 + 0.55 * wrapDiff);
    vec3 H = safeNormalize(V + L, vec3(0.0, 1.0, 0.0));
    float leafSheen = safePow(max(0.0, dot(N, H)), 24.0) * 0.075 * vCanopyAo;

    vec3 skyBounce = mix(vec3(0.11, 0.14, 0.07), vec3(0.24, 0.35, 0.50), N.y * 0.5 + 0.5);
    vec3 sunCol = vec3(1.20, 0.98, 0.70);
    vec3 col = albedo * (skyBounce * ao + sunCol * wrapDiff * (0.58 + 0.62 * ao));
    col += albedo * vec3(1.15, 0.95, 0.38) * sss * 0.85;
    float rim = safePow(1.0 - abs(dot(N,V)), 2.0);
    col += sunCol * leafSheen + vec3(0.65,0.37,0.048) * rim * sss * ao;

    float dist = length(cameraPosition - vWorldPos);
    float fd = dist * uFogDensity * 0.65;
    float fogFactor = 1.0 - exp(-(fd * fd));
    float distMist = smoothstep(2.4, 6.2, length(vWorldPos.xz)) * 0.56;
    vec3 horizonMist = mix(uFogColor, vec3(0.58, 0.48, 0.20), 0.42);
    float distFade = clamp(max(fogFactor * 0.45, distMist), 0.0, 0.68);
    vec3 shrubCol = col;
    col = mix(shrubCol, horizonMist, distFade);

    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.8)), 1.0);
  }
`;

function createOakLeafSprayTexture(): THREE.Texture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([63, 82, 43, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return fallback;
  }
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext("2d");
  if (!c) {
    const data = new Uint8Array([63, 82, 43, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return fallback;
  }
  c.clearRect(0, 0, size, size);

  let s = 647901;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  c.scale(size / 256, size / 256);
  // Fine branching woody twigs radiating from the base of the sprig
  c.lineCap = "round";
  c.strokeStyle = "rgba(68, 52, 34, 0.92)";
  const twigs = [
    [128, 224, 128, 68],
    [128, 198, 68, 128],
    [128, 194, 188, 124],
    [128, 152, 62, 76],
    [128, 148, 194, 72],
    [128, 112, 92, 46],
    [128, 110, 164, 48],
  ];
  for (const [x0, y0, x1, y1] of twigs) {
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo((x0 + x1) * 0.5 + (rand() - 0.5) * 14, (y0 + y1) * 0.5, x1, y1);
    c.stroke();
  }

  // Paint 68 overlapping botanical lobed oak/orchard leaves for crisp silhouette & depth
  const drawLeaf = (cx: number, cy: number, ang: number, len: number, wid: number, lightBoost: number) => {
    c.save();
    c.translate(cx, cy);
    c.rotate(ang);
    const hue = 76 + rand() * 28;
    const sat = 34 + rand() * 18;
    const baseL = 13 + lightBoost * 10 + rand() * 5;
    const grad = c.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, `hsl(${hue - 4}, ${sat}%, ${Math.max(14, baseL - 7)}%)`);
    grad.addColorStop(0.55, `hsl(${hue}, ${sat + 4}%, ${baseL + 4}%)`);
    grad.addColorStop(1, `hsl(${hue - 12}, ${sat + 12}%, ${Math.min(44, baseL + 11)}%)`);
    c.fillStyle = grad;

    // Lobed deciduous leaf silhouette (smooth natural serrations)
    c.beginPath();
    c.moveTo(0, 0);
    for (let i = 1; i <= 24; i++) {
      const t = i <= 12 ? i / 12 : (24 - i) / 12;
      const lobe = i % 2 === 0 ? 0.67 : 0.96;
      c.lineTo(len * t, (i <= 12 ? -wid : wid) * Math.sin(Math.PI * t) * lobe);
    }
    c.closePath();
    c.fill();

    // Subtle midrib vein
    c.strokeStyle = `hsla(${hue + 8}, ${sat}%, ${Math.min(72, baseL + 18)}%, 0.42)`;
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(len * 0.08, 0);
    c.lineTo(len * 0.86, 0);
    c.stroke();
    c.restore();
  };

  for (let i = 0; i < 68; i++) {
    const r = Math.sqrt(rand()) * 72;
    const th = rand() * Math.PI * 2;
    const cx = 128 + Math.cos(th) * r * 0.96;
    const cy = 124 + Math.sin(th) * r * 0.94;
    const outAng = Math.atan2(cy - 134, cx - 128) + (rand() - 0.5) * 1.15;
    const len = 30 + rand() * 24;
    const wid = len * (0.34 + rand() * 0.14);
    drawLeaf(cx, cy, outAng, len, wid, r / 72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildLeafClusterGeometry(radius: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const tilts = [0.24, -0.22, 0.18];
  let vBase = 0;

  for (let k = 0; k < angles.length; k++) {
    const ca = Math.cos(angles[k]);
    const sa = Math.sin(angles[k]);
    const ct = Math.cos(tilts[k]);
    const st = Math.sin(tilts[k]);
    const corners: [number, number][] = [
      [-radius, -radius],
      [radius, -radius],
      [radius, radius],
      [-radius, radius],
    ];
    for (const [lx, ly] of corners) {
      // Tilt slightly around local X so top-down cameras never see edge-on paper strips
      const ry = ly * ct;
      const rz = ly * st;
      const wx = lx * ca - rz * sa;
      const wz = lx * sa + rz * ca;
      positions.push(wx, ry, wz);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildOrganicFish(mat: THREE.Material): { group: THREE.Group; tail: THREE.Mesh } {
  const fish = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), mat);
  body.scale.set(1.65, 0.78, 0.48);
  const tailGeo = new THREE.BufferGeometry();
  tailGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        0.0, 0.0, 0.0, -0.038, 0.026, 0.0, -0.024, 0.0, 0.0,
        0.0, 0.0, 0.0, -0.024, 0.0, 0.0, -0.038, -0.026, 0.0,
      ],
      3,
    ),
  );
  tailGeo.computeVertexNormals();
  const tail = new THREE.Mesh(tailGeo, mat);
  tail.position.x = -0.032;
  const dorsalGeo = new THREE.BufferGeometry();
  dorsalGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-0.012, 0.015, 0.0, 0.012, 0.014, 0.0, -0.008, 0.032, 0.0],
      3,
    ),
  );
  dorsalGeo.computeVertexNormals();
  const dorsal = new THREE.Mesh(dorsalGeo, mat);
  fish.add(body, tail, dorsal);
  return { group: fish, tail };
}

function buildRollingHillsSkirtGeometry(): THREE.BufferGeometry {
  const radSegs = 40;
  const angSegs = 96;
  const rInner = 0.78;
  const rOuter = 38.0;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= radSegs; ir++) {
    const t = ir / radSegs;
    const r = rInner + (rOuter - rInner) * Math.pow(t, 2.35);
    for (let ia = 0; ia <= angSegs; ia++) {
      const a = (ia / angSegs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // Seamlessly hug the sanctuary perimeter, then roll gently into distant 1 km² pastoral hills
      const y = pastoralTerrainY(x, z);
      positions.push(x, y, z);
    }
  }

  const stride = angSegs + 1;
  for (let ir = 0; ir < radSegs; ir++) {
    for (let ia = 0; ia < angSegs; ia++) {
      const a = ir * stride + ia;
      const b = a + stride;
      // Upward-facing (+Y) normals in Three.js XZ plane
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCrossBladeGeometry(height: number, width: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  // Both ribbons follow one bending midrib, tapering to a shared drooping tip.
  for (const axis of [0, 1]) {
    const base = positions.length / 3;
    for (const [rise, bend, taper] of [[0, 0, 1], [0.52, 0.035, 0.76], [0.96, 0.16, 0.39]]) {
      for (const side of [-1, 1]) {
        const offset = side * width * taper * 0.5;
        positions.push(height * bend + axis * offset, height * rise, height * bend + (1 - axis) * offset);
      }
    }
    positions.push(height * 0.32, height * 0.92, height * 0.32);
    for (const i of [base, base + 2]) indices.push(i, i + 1, i + 3, i, i + 3, i + 2);
    indices.push(base + 4, base + 5, base + 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class PocketUniverseScene implements ISceneController {
  private readonly labels = new SceneLabels();
  readonly actId = "pocket-universe" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("pocket-universe");

  private flammGroup = new THREE.Group();
  private throatSolid: THREE.Mesh;
  private throatWire: THREE.LineSegments;
  private einsteinRing: THREE.Mesh;
  private matterStream: THREE.Points;

  private sanctuaryGroup = new THREE.Group();
  private sanctuaryFallback = new THREE.Group();
  private sanctuaryGlbLoaded = false;
  private sanctuaryGlbLoading = false;
  private pastoralWorldGroup = new THREE.Group();
  private skyVaultMat: THREE.ShaderMaterial;
  private hillsMat: THREE.ShaderMaterial;
  private brookMat: THREE.ShaderMaterial;
  private sanctuaryGodRaysGroup = new THREE.Group();
  private godRaysMat: THREE.ShaderMaterial;
  private floraMat: THREE.ShaderMaterial;
  private oakFoliageMat: THREE.ShaderMaterial;
  private leafSprayTex: THREE.Texture;
  private oakFoliageInstanced: THREE.InstancedMesh;
  private oakFoliageSanctuaryCount = 0;
  private oakFoliageTotalCount = 0;
  private wheatInstanced: THREE.InstancedMesh;
  private grassInstanced: THREE.InstancedMesh;
  private pollenPoints: THREE.Points;
  private smokePoints: THREE.Points;
  private portalApertureMesh: THREE.Mesh;
  private portalMat: THREE.ShaderMaterial;
  private miniSunMesh: THREE.Mesh;
  private miniSunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ecoGroup = new THREE.Group();
  private ecoShellMat!: THREE.MeshPhysicalMaterial;
  private ecoWaterMat!: THREE.MeshPhysicalMaterial;
  private ecoMeniscusMat!: THREE.MeshPhysicalMaterial;
  private ecoFishPivot = new THREE.Group();
  private ecoFishTail: THREE.Mesh;
  private ecoBubbles: THREE.Points;
  private ecoWorldPos = new THREE.Vector3();
  private gateWorldPos = new THREE.Vector3();
  private sunDirVec = POCKET647_SUN_DIRECTION.clone();
  private readonly pastoralFog = new THREE.FogExp2("#34282b", 0.011);

  private disposed = false;
  private lastThroat = -1;
  private lastWithdrawnPct = -1;
  private lastMassLocale: ObservatoryState["locale"] | undefined;
  private ecoSubtext = "";
  private throatSubtext = "";
  private returnerPulse = 0;
  private cachedRecollapse = true;
  private cachedLedger: PocketMassLedgerResult = evaluatePocketMassLedger(0);
  private lastFateRecollapse: boolean | null = null;
  private lastViewIsPortal: boolean | null = null;
  private lastShadowX = Number.NaN;
  private lastShadowY = Number.NaN;
  private lastShadowZ = Number.NaN;
  private streamPhase = 0;
  private readonly rMax = 2.75;

  private buildSanctuaryFallback(): void {
    const fallback = this.sanctuaryFallback;
    fallback.clear();

    const makeMaterial = (
      color: THREE.ColorRepresentation,
      roughness: number,
      metalness = 0,
    ) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
      });
    const meadowMat = makeMaterial("#708849", 0.94);
    const meadowEdgeMat = makeMaterial("#536b38", 0.98);
    const stoneMat = makeMaterial("#8d8c7f", 0.84);
    const plasterMat = makeMaterial("#d4c5a3", 0.88);
    const timberMat = makeMaterial("#70452b", 0.78);
    const roofMat = makeMaterial("#1d2730", 0.76, 0.12);
    const soilMat = makeMaterial("#6d452e", 0.96);
    const obsidianMat = makeMaterial("#090b0d", 0.27, 0.72);
    const brassMat = makeMaterial("#a97736", 0.26, 0.78);
    const windowMat = new THREE.MeshStandardMaterial({
      color: "#ffd68b",
      emissive: "#ffad48",
      emissiveIntensity: 2.25,
      roughness: 0.28,
    });

    const addBox = (
      size: [number, number, number],
      position: [number, number, number],
      material: THREE.Material,
      rotation?: [number, number, number],
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(...position);
      if (rotation) mesh.rotation.set(...rotation);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      fallback.add(mesh);
      return mesh;
    };
    const addCylinder = (
      radiusTop: number,
      radiusBottom: number,
      height: number,
      position: [number, number, number],
      material: THREE.Material,
      radialSegments = 24,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
        material,
      );
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      fallback.add(mesh);
      return mesh;
    };

    // A shallow bevelled meadow island gives the immediate proxy the same grounded footprint as the GLB.
    const islandBaseY = islandGroundY(0, 0) - 0.06;
    addCylinder(1.18, 1.25, 0.12, [0, islandBaseY, 0], meadowEdgeMat, 64);
    addCylinder(1.16, 1.19, 0.038, [0, islandBaseY + 0.079, 0], meadowMat, 64);

    // Cottage at the canonical Three.js coordinates from pocket-647.v1.json.
    const cottageX = POCKET647_LAYOUT.cottage.x;
    const cottageZ = -POCKET647_LAYOUT.cottage.y;
    const cottageGroundY = islandGroundY(cottageX, cottageZ);
    addBox([0.62, 0.08, 0.42], [cottageX, cottageGroundY + 0.04, cottageZ], stoneMat);
    addBox([0.54, 0.30, 0.32], [cottageX, cottageGroundY + 0.23, cottageZ], plasterMat);

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-0.24, 0);
    gableShape.lineTo(0, 0.17);
    gableShape.lineTo(0.24, 0);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
      depth: 0.30,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: 0.004,
      bevelThickness: 0.004,
    });
    const gable = new THREE.Mesh(gableGeo, plasterMat);
    gable.position.set(cottageX, cottageGroundY + 0.38, cottageZ - 0.15);
    gable.castShadow = true;
    gable.receiveShadow = true;
    fallback.add(gable);
    // True A-frame pitched gable roof slabs (atan2(0.17, 0.24) ≈ 0.62 rad) sitting flush on the extruded plaster gable
    addBox([0.34, 0.036, 0.40], [cottageX - 0.135, cottageGroundY + 0.472, cottageZ], roofMat, [0, 0, 0.62]);
    addBox([0.34, 0.036, 0.40], [cottageX + 0.135, cottageGroundY + 0.472, cottageZ], roofMat, [0, 0, -0.62]);
    addBox([0.07, 0.044, 0.43], [cottageX, cottageGroundY + 0.558, cottageZ], roofMat);

    // Front porch and warm window accents make the fallback read as a home on frame zero.
    const porchZ = cottageZ + 0.225;
    addBox([0.46, 0.034, 0.16], [cottageX, cottageGroundY + 0.098, porchZ], timberMat);
    addBox([0.48, 0.026, 0.18], [cottageX, cottageGroundY + 0.275, porchZ], roofMat, [-0.16, 0, 0]);
    for (const px of [-0.20, -0.08, 0.08, 0.20]) {
      addBox([0.018, 0.20, 0.018], [cottageX + px, cottageGroundY + 0.18, cottageZ + 0.25], timberMat);
    }
    for (const wx of [cottageX - 0.15, cottageX + 0.15]) {
      addBox([0.10, 0.10, 0.014], [wx, cottageGroundY + 0.23, cottageZ + 0.166], windowMat);
      addBox([0.012, 0.112, 0.020], [wx, cottageGroundY + 0.23, cottageZ + 0.178], timberMat);
      addBox([0.112, 0.012, 0.020], [wx, cottageGroundY + 0.23, cottageZ + 0.178], timberMat);
    }
    addBox([0.075, 0.16, 0.018], [cottageX, cottageGroundY + 0.16, cottageZ + 0.166], timberMat);

    // The chimney body is centered on the canonical smoke origin from pocket-647.v1.json.
    const chimneyX = POCKET647_CHIMNEY_ANCHOR.x;
    const chimneyZ = POCKET647_CHIMNEY_ANCHOR.zThree;
    const chimneyGroundY = islandGroundY(chimneyX, chimneyZ);
    addBox([0.10, 0.22, 0.10], [chimneyX, chimneyGroundY + 0.48, chimneyZ], stoneMat);
    addBox([0.12, 0.025, 0.12], [chimneyX, chimneyGroundY + 0.60, chimneyZ], stoneMat);
    addCylinder(0.018, 0.014, 0.045, [chimneyX - 0.016, chimneyGroundY + 0.635, chimneyZ], timberMat, 10);
    addCylinder(0.018, 0.014, 0.045, [chimneyX + 0.016, chimneyGroundY + 0.635, chimneyZ], timberMat, 10);

    // Arched timber footbridge over the brook from pocket-647.v1.json (exact Blender -> Three.js Y-up coords).
    const bridgeX = POCKET647_LAYOUT.bridge.x;
    const bridgeZ = -POCKET647_LAYOUT.bridge.y;
    const bridgeGroundY = islandGroundY(bridgeX, bridgeZ);
    for (let step = -4; step <= 4; step++) {
      const sx = bridgeX + step * 0.056;
      const arch = 0.052 * (1 - (step / 4.3) ** 2);
      addBox([0.052, 0.022, 0.22], [sx, bridgeGroundY + 0.10 + arch, bridgeZ], timberMat, [0, -0.14 * (step / 4.3), 0]);
    }
    for (const rz of [bridgeZ - 0.10, bridgeZ + 0.10]) {
      for (const step of [-4, -2, 0, 2, 4]) {
        const sx = bridgeX + step * 0.056;
        const arch = 0.052 * (1 - (step / 4.3) ** 2);
        addBox([0.018, 0.14, 0.018], [sx, bridgeGroundY + 0.18 + arch, rz], timberMat);
      }
      addBox([0.44, 0.018, 0.018], [bridgeX, bridgeGroundY + 0.27, rz], timberMat);
    }

    // Low pasture fence and the raised kitchen garden bed from pocket-647.v1.json.
    const gardenX = POCKET647_LAYOUT.garden.x;
    const gardenZ = -POCKET647_LAYOUT.garden.y;
    const gardenGroundY = islandGroundY(gardenX, gardenZ);
    addBox([0.44, 0.045, 0.34], [gardenX, gardenGroundY + 0.035, gardenZ], soilMat);
    for (const side of [-1, 1]) {
      addBox([0.018, 0.07, 0.38], [gardenX + side * 0.23, gardenGroundY + 0.075, gardenZ], timberMat);
      addBox([0.48, 0.07, 0.018], [gardenX, gardenGroundY + 0.075, gardenZ + side * 0.19], timberMat);
    }
    for (let row = 0; row < 4; row++) {
      addBox([0.38, 0.018, 0.042], [gardenX, gardenGroundY + 0.073, gardenZ - 0.135 + row * 0.09], soilMat);
    }
    const fenceZ = 0.79;
    for (let i = 0; i < 6; i++) {
      const fx = -0.92 + i * 0.13;
      const fy = islandGroundY(fx, fenceZ);
      addBox([0.018, 0.12, 0.018], [fx, fy + 0.06, fenceZ], timberMat);
    }
    addBox([0.68, 0.018, 0.018], [-0.59, gardenGroundY + 0.10, fenceZ], timberMat);
    addBox([0.68, 0.018, 0.018], [-0.59, gardenGroundY + 0.055, fenceZ], timberMat);

    // Obsidian Gate jambs, stepped lintel, and brass aperture trim around the live portal.
    const gateX = POCKET647_LAYOUT.gate.x;
    const gateZ = -POCKET647_LAYOUT.gate.y;
    const gateGroundY = islandGroundY(gateX, gateZ);
    addBox([0.74, 0.05, 0.42], [gateX, gateGroundY + 0.025, gateZ], stoneMat);
    addBox([0.62, 0.035, 0.28], [gateX, gateGroundY + 0.067, gateZ], obsidianMat);
    for (const side of [-1, 1]) {
      addBox([0.10, 0.63, 0.16], [gateX + side * 0.235, gateGroundY + 0.315, gateZ], obsidianMat);
      addBox([0.025, 0.58, 0.18], [gateX + side * 0.285, gateGroundY + 0.30, gateZ], obsidianMat);
      addBox([0.014, 0.58, 0.012], [gateX + side * 0.186, gateGroundY + 0.30, gateZ + 0.088], brassMat);
    }
    addBox([0.59, 0.085, 0.18], [gateX, gateGroundY + 0.665, gateZ], obsidianMat);
    addBox([0.64, 0.028, 0.20], [gateX, gateGroundY + 0.72, gateZ], obsidianMat);
    addBox([0.39, 0.014, 0.012], [gateX, gateGroundY + 0.645, gateZ + 0.088], brassMat);

    // Obsidian and antique-brass ecosphere pedestal from pocket-647.v1.json.
    const pedestalX = POCKET647_LAYOUT.pedestal.x;
    const pedestalZ = -POCKET647_LAYOUT.pedestal.y;
    const pedestalGroundY = islandGroundY(pedestalX, pedestalZ);
    addCylinder(0.09, 0.11, 0.035, [pedestalX, pedestalGroundY + 0.018, pedestalZ], obsidianMat);
    addCylinder(0.07, 0.07, 0.016, [pedestalX, pedestalGroundY + 0.043, pedestalZ], brassMat);
    addCylinder(0.032, 0.028, 0.060, [pedestalX, pedestalGroundY + 0.081, pedestalZ], obsidianMat);
    addCylinder(0.052, 0.058, 0.016, [pedestalX, pedestalGroundY + 0.119, pedestalZ], brassMat);
  }

  private ensureSanctuaryGlbLoaded(ctx: EngineContext): void {
    if (this.disposed || this.sanctuaryGlbLoaded || this.sanctuaryGlbLoading) return;
    this.sanctuaryGlbLoading = true;
    const loadOptions = {
      preserveScale: true,
      castShadow: true,
      receiveShadow: true,
      priority: "high" as const,
    };
    void ctx.assets
      .loadNormalizedGLB("./models/pocket_universe_647.glb", 1, loadOptions)
      .then((diorama) => {
        this.sanctuaryGlbLoading = false;
        if (!diorama || this.disposed) return;
        diorama.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          for (const material of materials) {
            if (
              material instanceof THREE.MeshStandardMaterial ||
              material instanceof THREE.MeshPhysicalMaterial
            ) {
              material.normalScale.setScalar(1.08);
              material.envMapIntensity = 0.85;
              if (!material.transparent && material.metalness < 0.2) {
                material.roughness = Math.max(material.roughness, 0.78);
              }
            }
          }
          child.castShadow = true;
          child.receiveShadow = true;
        });
        this.sanctuaryGlbLoaded = true;
        this.sanctuaryFallback.visible = false;
        if (this.sanctuaryFallback.children.length > 0) {
          ctx.disposeTree(this.sanctuaryFallback);
          this.sanctuaryFallback.clear();
        }
        this.sanctuaryGroup.add(diorama);
        ctx.renderer.shadowMap.needsUpdate = true;
      })
      .catch(() => {
        this.sanctuaryGlbLoading = false;
      });
  }

  constructor(ctx: EngineContext) {
    // 1. Morris–Thorne Flamm Paraboloid embedding sheet (shown in `embedding` mode)
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(VERT_COUNT * 3);
    const norm = new Float32Array(VERT_COUNT * 3);
    const cols = new Float32Array(VERT_COUNT * 3);
    const indices: number[] = [];

    const stride = ANGULAR_SEGS + 1;
    for (let ir = 0; ir < RINGS - 1; ir++) {
      for (let ia = 0; ia < ANGULAR_SEGS; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.setIndex(indices);

    this.throatSolid = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.48,
        metalness: 0.22,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const wireVertCount = ((RINGS - 1) * ANGULAR_SEGS + RINGS * ANGULAR_SEGS) * 2;
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(wireVertCount * 3), 3),
    );
    this.throatWire = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({
        color: "#8bc9e0",
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      }),
    );
    this.einsteinRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.018, 12, 72),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.05, 0.48) }),
    );
    this.einsteinRing.rotation.x = Math.PI / 2;

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(240 * 3), 3));
    this.matterStream = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(1.55, 1.18, 0.62),
        map: ctx.assets.coronaTex,
        size: 0.14,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.matterStream.frustumCulled = false;
    this.flammGroup.add(this.throatSolid, this.throatWire, this.einsteinRing, this.matterStream);
    this.flammGroup.scale.setScalar(0.48);
    this.flammGroup.position.set(0, 0.46, 0);
    this.group.add(this.flammGroup);

    // 2. Enclosed 1 km² Pastoral World Enclosure (Sky Vault + Seamless Rolling Hills — portal3d only)
    this.skyVaultMat = new THREE.ShaderMaterial({
      vertexShader: PASTORAL_SKY_VERTEX,
      fragmentShader: PASTORAL_SKY_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirVec.clone() },
        uRecollapse: { value: 1.0 },
        uReturnerPulse: { value: 0.0 },
        uAtmoTransLut: { value: ctx.assets.atmoLuts.transmittanceTex },
        uAtmoMsLut: { value: ctx.assets.atmoLuts.multiScatterTex },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyVault = new THREE.Mesh(new THREE.SphereGeometry(48, 44, 24), this.skyVaultMat);
    this.pastoralWorldGroup.add(skyVault);

    this.hillsMat = new THREE.ShaderMaterial({
      vertexShader: HILLS_SKIRT_VERTEX,
      fragmentShader: HILLS_SKIRT_FRAGMENT,
      uniforms: {
        uSunDir: { value: this.sunDirVec.clone() },
        uFogColor: { value: new THREE.Color("#8c5236") },
        uFogDensity: { value: 0.011 },
        uRecollapse: { value: 1.0 },
        uAtmoTransLut: { value: ctx.assets.atmoLuts.transmittanceTex },
        uAtmoMsLut: { value: ctx.assets.atmoLuts.multiScatterTex },
      },
      side: THREE.DoubleSide,
      fog: false,
    });
    const hillsSkirt = new THREE.Mesh(buildRollingHillsSkirtGeometry(), this.hillsMat);
    this.pastoralWorldGroup.add(hillsSkirt);
    this.group.add(this.pastoralWorldGroup);

    // 3. Canonical Universe 647 Pastoral Sanctuary (Blender 4.5 PBR GLB)
    this.group.add(this.sanctuaryGroup);
    this.sanctuaryGroup.add(this.sanctuaryFallback);
    this.buildSanctuaryFallback();
    this.ensureSanctuaryGlbLoaded(ctx);

    // Winding animated GLSL brook surface ribbon with smooth 72-step banks
    const brookPts: number[] = [];
    const brookUvs: number[] = [];
    const brookSegs = 72;
    const hw = 0.132;
    for (let i = 0; i < brookSegs; i++) {
      const t0 = i / brookSegs;
      const t1 = (i + 1) / brookSegs;
      const z0 = -1.04 + 2.08 * t0;
      const z1 = -1.04 + 2.08 * t1;
      const x0 = 0.18 * Math.sin(-z0 * 2.1 + 0.4) - 0.06;
      const x1 = 0.18 * Math.sin(-z1 * 2.1 + 0.4) - 0.06;
      const y = -0.026;
      brookPts.push(
        x0 - hw, y, z0, x0 + hw, y, z0, x1 + hw, y, z1,
        x0 - hw, y, z0, x1 + hw, y, z1, x1 - hw, y, z1,
      );
      brookUvs.push(
        0, t0, 1, t0, 1, t1,
        0, t0, 1, t1, 0, t1,
      );
    }
    const brookGeo = new THREE.BufferGeometry();
    brookGeo.setAttribute("position", new THREE.Float32BufferAttribute(brookPts, 3));
    brookGeo.setAttribute("uv", new THREE.Float32BufferAttribute(brookUvs, 2));
    brookGeo.computeVertexNormals();
    this.brookMat = new THREE.ShaderMaterial({
      vertexShader: BROOK_WATER_VERTEX,
      fragmentShader: BROOK_WATER_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirVec.clone() },
        uPortalPos: { value: new THREE.Vector3(0, 0.34, -0.64) },
        uAtmoTransLut: { value: ctx.assets.atmoLuts.transmittanceTex },
        uAtmoMsLut: { value: ctx.assets.atmoLuts.multiScatterTex },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const brookMesh = new THREE.Mesh(brookGeo, this.brookMat);
    this.sanctuaryGroup.add(brookMesh);

    // Sun-aligned crepuscular golden-hour shafts filtering past the oak canopy (gated off in eco & SwiftShader CI)
    this.godRaysMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uStrength;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          float axial = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
          float radial = smoothstep(0.0, 0.42, vUv.x) * (1.0 - smoothstep(0.58, 1.0, vUv.x));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 S = normalize(uSunDir);
          float grazing = smoothstep(0.10, 0.52, abs(dot(normalize(vWorldNormal), V)));
          float cosT = clamp(dot(-V, S), -1.0, 1.0);
          float g = 0.76;
          float mie = (1.0 - g * g) / pow(max(0.14, 1.0 + g * g - 2.0 * g * cosT), 1.5);
          float shimmer = 0.78 + 0.22 * sin(vUv.x * 14.0 + uTime * 0.35);
          float alpha = axial * radial * grazing * shimmer * clamp(0.45 + 0.28 * mie, 0.45, 1.55) * uStrength;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(vec3(1.0, 0.89, 0.66), clamp(alpha, 0.0, 0.16));
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirVec.clone() },
        uStrength: { value: 0.095 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const rayGeo = new THREE.PlaneGeometry(0.48, 1.85);
    for (const [rx, ry, rz, rotY] of [
      [-0.42, 0.62, -0.18, 0.28],
      [0.34, 0.68, -0.12, -0.22],
      [-0.08, 0.64, 0.24, 0.08],
    ] as const) {
      const shaft = new THREE.Mesh(rayGeo, this.godRaysMat);
      shaft.position.set(rx, ry, rz);
      shaft.rotation.set(0.18, rotY, -0.34);
      shaft.renderOrder = 4;
      this.sanctuaryGodRaysGroup.add(shaft);
    }
    this.sanctuaryGodRaysGroup.visible = !ctx.isSoftwareRenderer;
    this.sanctuaryGroup.add(this.sanctuaryGodRaysGroup);

    // 4. Live GTA-6 GPU Wind-Swaying Wheat Field & Meadow Grass Tufts (0 KB GLB cost!)
    this.floraMat = new THREE.ShaderMaterial({
      vertexShader: WIND_FLORA_VERTEX,
      fragmentShader: WIND_FLORA_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirVec.clone() },
      },
      side: THREE.DoubleSide,
    });

    const wheatCount = ctx.isSoftwareRenderer ? 420 : 1150;
    const wheatGeo = buildCrossBladeGeometry(0.092, 0.0075);
    this.wheatInstanced = new THREE.InstancedMesh(wheatGeo, this.floraMat, wheatCount);
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();
    let seed = 647101;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < wheatCount; i++) {
      // Exact wheat field bounds in Three.js Y-up (Blender yb in [-0.82,-0.18] => z in [0.18,0.82])
      const wx = 0.28 + nextRand() * 0.64;
      const wz = 0.19 + nextRand() * 0.62;
      const wy = islandGroundY(wx, wz) - 0.008;
      dummy.position.set(wx, wy, wz);
      dummy.rotation.set(
        (nextRand() - 0.5) * 0.16,
        nextRand() * Math.PI * 2,
        (nextRand() - 0.5) * 0.16,
      );
      const s = 0.78 + nextRand() * 0.48;
      dummy.scale.set(s, s * (0.85 + nextRand() * 0.35), s);
      dummy.updateMatrix();
      this.wheatInstanced.setMatrixAt(i, dummy.matrix);
      tmpCol.setHSL(0.095 + nextRand() * 0.024, 0.72, 0.30 + nextRand() * 0.12);
      this.wheatInstanced.setColorAt(i, tmpCol);
    }
    this.wheatInstanced.instanceMatrix.needsUpdate = true;
    if (this.wheatInstanced.instanceColor) this.wheatInstanced.instanceColor.needsUpdate = true;
    this.sanctuaryGroup.add(this.wheatInstanced);

    const grassCount = ctx.isSoftwareRenderer ? 1240 : 4200;
    const grassGeo = buildCrossBladeGeometry(0.054, 0.0075);
    this.grassInstanced = new THREE.InstancedMesh(grassGeo, this.floraMat, grassCount);
    let placedGrass = 0;
    let attempts = 0;
    while (placedGrass < grassCount && attempts < grassCount * 6) {
      attempts++;
      // Keep every tuft inside the sanctuary meadow envelope so distant pastoral hills stay smooth.
      const gx = (nextRand() * 2 - 1) * 1.08;
      const gz = (nextRand() * 2 - 1) * 1.08;
      if (Math.hypot(gx, gz) > 1.24) continue;
      // Avoid cottage footprint, tilled soil, wheat patch, brook bed & Gate terrace
      const brookCx = 0.18 * Math.sin(-gz * 2.1 + 0.4) - 0.06;
      if (Math.abs(gx - brookCx) < 0.145) continue;
      if (gx > 0.24 && gx < 0.96 && gz > 0.14 && gz < 0.86) continue;
      if (gx > -0.96 && gx < -0.24 && gz > 0.18 && gz < 0.86) continue;
      if (gx > -0.82 && gx < -0.22 && gz > -0.45 && gz < 0.06) continue;
      if (Math.abs(gx) < 0.42 && gz < -0.40 && gz > -0.88) continue;
      const gy = pastoralTerrainY(gx, gz) - 0.012;
      dummy.position.set(gx, gy, gz);
      dummy.rotation.set((nextRand() - 0.5) * 0.24, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.24);
      const gs = 0.72 + nextRand() * 1.1;
      dummy.scale.set(gs, gs, gs);
      dummy.updateMatrix();
      this.grassInstanced.setMatrixAt(placedGrass, dummy.matrix);
      // 7% subtle chamomile/buttercup meadow wildflowers woven organically through olive-emerald turf
      const flowerRoll = nextRand();
      if (flowerRoll > 0.965) {
        tmpCol.setHSL(0.13 + nextRand() * 0.02, 0.75, 0.68); // warm buttercup
      } else if (flowerRoll > 0.93) {
        tmpCol.setHSL(0.16, 0.22, 0.78); // soft white chamomile
      } else if (flowerRoll < 0.18) {
        tmpCol.setHSL(0.10 + nextRand() * 0.032, 0.64, 0.28 + nextRand() * 0.12);
      } else {
        tmpCol.setHSL(0.22 + nextRand() * 0.075, 0.44 + nextRand() * 0.16, 0.16 + nextRand() * 0.12);
      }
      this.grassInstanced.setColorAt(placedGrass, tmpCol);
      placedGrass++;
    }
    this.grassInstanced.count = placedGrass;
    this.grassInstanced.instanceMatrix.needsUpdate = true;
    if (this.grassInstanced.instanceColor) this.grassInstanced.instanceColor.needsUpdate = true;
    this.sanctuaryGroup.add(this.grassInstanced);

    // 4b. Photorealistic GPU-Instanced Backlit Botanical Oak-Leaf Canopy, Orchard Boughs & Kitchen Garden Foliage (0 KB GLB!)
    this.leafSprayTex = createOakLeafSprayTexture();
    this.oakFoliageMat = new THREE.ShaderMaterial({
      vertexShader: OAK_FOLIAGE_VERTEX,
      fragmentShader: OAK_FOLIAGE_FRAGMENT,
      uniforms: {
        uLeafMap: { value: this.leafSprayTex },
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirVec.clone() },
        uFogColor: { value: new THREE.Color("#34282b") },
        uFogDensity: { value: 0.011 },
      },
      side: THREE.DoubleSide,
    });

    const oakTrees = OAK_TREES;
    const perLobe = ctx.isSoftwareRenderer ? 22 : 38;
    const gardenHerbCount = 64;
    const hedgeBushCount = 96;
    const valleyGroves = 14;
    const totalCanopyClusters = valleyGroves * 4 + oakTrees.length * 5 * perLobe + gardenHerbCount + hedgeBushCount;
    const leafClusterGeo = buildLeafClusterGeometry(0.068);
    const crownNormArr = new Float32Array(totalCanopyClusters * 3);
    const canopyAoArr = new Float32Array(totalCanopyClusters);
    this.oakFoliageInstanced = new THREE.InstancedMesh(
      leafClusterGeo,
      this.oakFoliageMat,
      totalCanopyClusters,
    );

    let fIdx = 0;
    const normTmp = new THREE.Vector3();
    for (let ti = 0; ti < oakTrees.length; ti++) {
      const [tx, tyB, h, variant] = oakTrees[ti];
      const gz = islandGroundY(tx, -tyB) - 0.015;
      const leanX = 0.024 * Math.sin(ti * 2.1);
      const leanYB = 0.020 * Math.cos(ti * 1.7);
      const crownCenterX = tx + leanX;
      const crownCenterY = gz + h * 0.78;
      const crownCenterZ = -(tyB + leanYB);

      // 4 primary forked bough lobes + 1 sunlit apex lobe matching Blender's connected add_bm_limb tips
      const lobes: [number, number, number, number][] = [
        [tx + leanX * 1.2, gz + h * 0.88, -(tyB + leanYB * 1.2), h * 0.19],
      ];
      for (let bi = 0; bi < 4; bi++) {
        const ba = ti * 1.35 + bi * (Math.PI * 0.5) + 0.28 * Math.sin(bi + ti);
        const blen = h * (0.34 + 0.06 * (bi % 2));
        const btx = tx + leanX + Math.cos(ba) * blen * 0.86;
        const btyB = tyB + leanYB + Math.sin(ba) * blen * 0.86;
        const btz = gz + h * 0.54 + blen * 0.54;
        lobes.push([btx, btz, -btyB, h * 0.18]);
      }

      for (const [lx, ly, lz, lRad] of lobes) {
        for (let k = 0; k < perLobe; k++) {
          // Volumetric shell distribution biased slightly toward outer sunlit twigs
          const u = nextRand() * 2 - 1;
          const phi = nextRand() * Math.PI * 2;
          const rShell = Math.pow(0.25 + 0.75 * nextRand(), 0.58) * lRad;
          const sinT = Math.sqrt(Math.max(0, 1 - u * u));
          const px = lx + sinT * Math.cos(phi) * rShell * 1.15;
          const py = ly + u * rShell * 0.78;
          const pz = lz + sinT * Math.sin(phi) * rShell * 1.15;

          dummy.position.set(px, py, pz);
          dummy.rotation.set(
            (nextRand() - 0.5) * 0.85,
            nextRand() * Math.PI * 2,
            (nextRand() - 0.5) * 0.85,
          );
          const sc = (0.58 + nextRand() * 0.34) * (h / 0.52);
          dummy.scale.set(sc, sc * (0.85 + nextRand() * 0.3), sc);
          dummy.updateMatrix();
          this.oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);

          // Spherical foliage-proxy normal from whole tree crown center for smooth cinema lighting
          normTmp.set(px - crownCenterX, (py - crownCenterY) * 1.25 + 0.04, pz - crownCenterZ);
          const distFromCenter = normTmp.length();
          if (distFromCenter > 1e-4) normTmp.divideScalar(distFromCenter);
          else normTmp.set(0, 1, 0);
          crownNormArr[fIdx * 3] = normTmp.x;
          crownNormArr[fIdx * 3 + 1] = normTmp.y;
          crownNormArr[fIdx * 3 + 2] = normTmp.z;

          const radialAo = Math.min(1, Math.max(0.08, distFromCenter / (h * 0.44)));
          const heightAo = Math.min(1, Math.max(0.12, (py - (gz + h * 0.46)) / (h * 0.62)));
          canopyAoArr[fIdx] = Math.min(1, radialAo * 0.55 + heightAo * 0.45);

          // Rich natural deciduous palette: deep moss-olive shadows -> warm golden-green sunlit crown tips
          const hueBase = variant === 0 ? 0.255 : 0.215;
          const hueShift = (nextRand() - 0.5) * 0.045 - canopyAoArr[fIdx] * 0.025;
          const sat = 0.25 + nextRand() * 0.12;
          const lum = 0.30 + canopyAoArr[fIdx] * 0.26 + (nextRand() - 0.5) * 0.08;
          tmpCol.setHSL(hueBase + hueShift, sat, Math.min(0.64, Math.max(0.20, lum)));
          this.oakFoliageInstanced.setColorAt(fIdx, tmpCol);
          fIdx++;
        }
      }
    }

    // Cultivated leafy vegetable/herb rows growing inside the raised timber kitchen garden bed (x=-0.60, z=+0.52)
    for (let r = 0; r < 4; r++) {
      const rz = 0.52 + 0.135 - r * 0.090;
      for (let c = 0; c < 16; c++) {
        const rx = -0.60 - 0.165 + (c / 15) * 0.33 + (nextRand() - 0.5) * 0.014;
        const ry = islandGroundY(rx, rz) + 0.048;
        dummy.position.set(rx, ry, rz);
        dummy.rotation.set((nextRand() - 0.5) * 0.35, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.35);
        const sc = 0.34 + nextRand() * 0.14;
        dummy.scale.set(sc, sc * 0.72, sc);
        dummy.updateMatrix();
        this.oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);
        crownNormArr[fIdx * 3] = 0;
        crownNormArr[fIdx * 3 + 1] = 1;
        crownNormArr[fIdx * 3 + 2] = 0;
        canopyAoArr[fIdx] = 0.78;
        tmpCol.setHSL(0.28 + (r % 2) * 0.03 + (nextRand() - 0.5) * 0.02, 0.52, 0.56 + nextRand() * 0.16);
        this.oakFoliageInstanced.setColorAt(fIdx, tmpCol);
        fIdx++;
      }
    }

    // Soft pastoral shrubs & ferns tucking the cottage plinth, bridge abutments & pasture fence into the meadow
    const bushCenters: [number, number, number][] = [
      [-1.08, -0.48, 0.10],
      [-1.08, 0.68, 0.10],
      [1.02, 0.58, 0.10],
      [1.08, -0.18, 0.09],
      [1.02, -0.76, 0.10],
      [0.72, -0.78, 0.09],
    ];
    const perBush = Math.floor(hedgeBushCount / bushCenters.length);
    for (const [bx, bz, brad] of bushCenters) {
      const by = islandGroundY(bx, bz) + 0.036;
      for (let k = 0; k < perBush && fIdx < totalCanopyClusters; k++) {
        const ang = nextRand() * Math.PI * 2;
        const rr = Math.sqrt(nextRand()) * brad;
        const px = bx + Math.cos(ang) * rr;
        const pz = bz + Math.sin(ang) * rr;
        const py = by + nextRand() * brad * 0.55;
        dummy.position.set(px, py, pz);
        dummy.rotation.set((nextRand() - 0.5) * 0.5, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.5);
        const sc = 0.44 + nextRand() * 0.24;
        dummy.scale.set(sc, sc * 0.85, sc);
        dummy.updateMatrix();
        this.oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);
        normTmp.set(px - bx, 0.12, pz - bz).normalize();
        crownNormArr[fIdx * 3] = normTmp.x;
        crownNormArr[fIdx * 3 + 1] = normTmp.y;
        crownNormArr[fIdx * 3 + 2] = normTmp.z;
        canopyAoArr[fIdx] = 0.45 + nextRand() * 0.45;
        tmpCol.setHSL(0.24 + nextRand() * 0.06, 0.44, 0.44 + nextRand() * 0.24);
        this.oakFoliageInstanced.setColorAt(fIdx, tmpCol);
        fIdx++;
      }
    }

    this.oakFoliageSanctuaryCount = fIdx;

    // Two distant rolling-hill woodland arcs leave the foreground meadow and Gate sightline open and cohesive.
    for (let grove = 0; grove < valleyGroves; grove++) {
      const bearing = -1.14 + (grove % 7) * 0.30;
      const radius = 4.8 + nextRand() * 1.0;
      for (let tree = 0; tree < 4; tree++) {
        const angle = bearing + (tree - 1.5) * 0.017;
        const r = Math.min(6.05, radius + (tree % 2 === 0 ? -0.14 : 0.14) + (nextRand() - 0.5) * 0.18);
        const x = (grove < 7 ? -1 : 1) * Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        const scale = 1.25 + nextRand() * 0.68;
        dummy.position.set(x, pastoralTerrainY(x, z) + 0.02 * scale, z);
        dummy.rotation.set(0, angle + tree * 0.9, 0);
        dummy.scale.set(scale * 1.22, scale * 0.96, scale * 1.22);
        dummy.updateMatrix();
        this.oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);
        tmpCol.setHSL(0.24 + (nextRand() - 0.5) * 0.04, 0.24, 0.36 + nextRand() * 0.10);
        this.oakFoliageInstanced.setColorAt(fIdx, tmpCol);
        crownNormArr[fIdx * 3 + 1] = 1;
        canopyAoArr[fIdx++] = 0.50 + nextRand() * 0.24;
      }
    }

    leafClusterGeo.setAttribute("aCrownNorm", new THREE.InstancedBufferAttribute(crownNormArr, 3));
    leafClusterGeo.setAttribute("aCanopyAo", new THREE.InstancedBufferAttribute(canopyAoArr, 1));
    this.oakFoliageTotalCount = fIdx;
    this.oakFoliageInstanced.count = fIdx;
    this.oakFoliageInstanced.frustumCulled = false;
    this.oakFoliageInstanced.instanceMatrix.needsUpdate = true;
    if (this.oakFoliageInstanced.instanceColor) this.oakFoliageInstanced.instanceColor.needsUpdate = true;
    this.sanctuaryGroup.add(this.oakFoliageInstanced);

    // Sunlit drifting pollen / blossom motes & gentle curling cottage hearth smoke
    const pollenN = 72;
    const pollenPos = new Float32Array(pollenN * 3);
    for (let i = 0; i < pollenN; i++) {
      let px = (nextRand() * 2 - 1) * 1.15;
      pollenPos[i * 3 + 1] = 0.12 + nextRand() * 0.75;
      const pz = (nextRand() * 2 - 1) * 1.15;
      // Keep motes out of the obsidian Gate aperture corridor so no bright speck floats in front of it.
      if (Math.abs(px) < 0.36 && pz < -0.35 && pz > -0.88) {
        px = (px < 0 ? -1 : 1) * (0.36 + 0.04 + Math.abs(px) * 0.5);
      }
      pollenPos[i * 3] = px;
      pollenPos[i * 3 + 2] = pz;
    }
    const pollenGeo = new THREE.BufferGeometry();
    pollenGeo.setAttribute("position", new THREE.BufferAttribute(pollenPos, 3));
    this.pollenPoints = new THREE.Points(
      pollenGeo,
      new THREE.PointsMaterial({
        color: "#ffe69a",
        map: ctx.assets.coronaTex,
        size: 0.012,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sanctuaryGroup.add(this.pollenPoints);

    const smokeN = 36;
    const smokeGeo = new THREE.BufferGeometry();
    const chimX = POCKET647_CHIMNEY_ANCHOR.x;
    const chimZ = POCKET647_CHIMNEY_ANCHOR.zThree;
    const chimY =
      islandGroundY(POCKET647_LAYOUT.cottage.x, -POCKET647_LAYOUT.cottage.y) +
      POCKET647_CHIMNEY_ANCHOR.rimOffsetAboveGround;
    const smokePos = new Float32Array(smokeN * 3);
    const smokePhase = new Float32Array(smokeN);
    for (let i = 0; i < smokeN; i++) {
      smokePos[i * 3] = chimX;
      smokePos[i * 3 + 1] = chimY;
      smokePos[i * 3 + 2] = chimZ;
      smokePhase[i] = i / smokeN;
    }
    smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
    smokeGeo.setAttribute("aPhase", new THREE.BufferAttribute(smokePhase, 1));
    this.smokePoints = new THREE.Points(
      smokeGeo,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: ctx.uGlobalTime,
          uOrigin: { value: new THREE.Vector3(chimX, chimY, chimZ) },
        },
        vertexShader: /* glsl */ `
          attribute float aPhase;
          uniform float uTime;
          uniform vec3 uOrigin;
          varying float vAge;
          varying float vSeed;
          void main() {
            float age = fract(uTime * 0.16 + aPhase);
            vAge = age;
            vSeed = aPhase * 6.28318;
            float curl = uTime * 0.42 + aPhase * 6.28318 + age * 5.2;
            vec3 p = uOrigin + vec3(
              age * 0.20 + sin(curl) * 0.075 * age,
              age * 0.30,
              sin(curl * 0.78) * 0.065 * age + cos(curl * 1.6) * 0.022 * age
            );
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp((28.0 + 44.0 * age) / max(0.8, -mv.z), 4.0, 46.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vAge;
          varying float vSeed;
          void main() {
            vec2 uv = gl_PointCoord * 2.0 - 1.0;
            float r2 = dot(uv, uv);
            if (r2 > 1.0) discard;
            float puff = exp(-r2 * 2.8) * (1.0 - smoothstep(0.55, 1.0, r2));
            float wisp = 0.78 + 0.22 * sin(uv.x * 5.0 + vSeed) * cos(uv.y * 5.0 - vSeed * 0.7);
            float env = sin(vAge * 3.14159265) * (1.0 - 0.35 * vAge);
            float belowHorizonFade = 1.0 - smoothstep(0.38, 0.68, vAge);
            float alpha = puff * wisp * env * belowHorizonFade * 0.19;
            if (alpha < 0.004) discard;
            vec3 col = mix(vec3(0.88, 0.84, 0.78), vec3(0.95, 0.94, 0.91), vAge);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.smokePoints.frustumCulled = false;
    this.sanctuaryGroup.add(this.smokePoints);

    // 5. Morris–Thorne 3D portal aperture nestled inside the matte-black monolithic Gate/Door
    this.portalMat = new THREE.ShaderMaterial({
      vertexShader: WORMHOLE_PORTAL_VERTEX,
      fragmentShader: WORMHOLE_PORTAL_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uThroatB0: { value: 0.55 },
        uRecollapse: { value: 1.0 },
        uPortalCenter: { value: new THREE.Vector3(0, 0, 0) },
        uPortalScale: { value: 1.0 },
        uStarEnvMap: { value: ctx.assets.milkyWayTex },
        uHasStarEnv: { value: ctx.assets.milkyWayTex.image ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const gateY = islandGroundY(0, -0.64) - 0.01;
    this.portalApertureMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.365, 0.575),
      this.portalMat,
    );
    this.portalApertureMesh.position.set(0, gateY + 0.368, -0.64);
    this.sanctuaryGroup.add(this.portalApertureMesh);

    // 6. Orbiting miniature artificial sun casting warm golden-hour shadows across cottage & furrows
    this.miniSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 20, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.92, 1.48, 0.84) }),
    );
    const sunHalo = ctx.createCoronaSprite(4600, 1.35, 0.78);
    this.miniSunMesh.add(sunHalo);
    this.sanctuaryGroup.add(this.miniSunMesh);

    this.miniSunLight = new THREE.DirectionalLight("#ffba6b", 4.35);
    const shSize = ctx.isSoftwareRenderer ? 1024 : 2048;
    configurePocket647SunShadow(this.miniSunLight, shSize);
    this.sanctuaryGroup.add(this.miniSunLight, this.miniSunLight.target);

    // Deep twilight fill balanced against the warm grazing key for crisp chiaroscuro.
    this.hemiLight = new THREE.HemisphereLight("#182246", "#1d2612", 0.15);
    this.sanctuaryGroup.add(this.hemiLight);

    // Warm golden porch lantern glow illuminating the recessed cottage veranda & oak doorway
    const porchLight = new THREE.PointLight("#ffad48", 0.38, 1.05, 2.0);
    porchLight.position.set(-0.56, islandGroundY(-0.56, -0.04) + 0.19, -0.02);
    this.sanctuaryGroup.add(porchLight);

    // Warm Einstein-ring illumination spilling across the sanctuary gate and meadow
    const portalLight = new THREE.PointLight("#ffc878", 0.72, 2.35, 2.0);
    portalLight.position.set(0.0, 0.36, -0.44);
    this.sanctuaryGroup.add(portalLight);

    // 7. Human-tabletop-scale 5-kg sealed crystal aquatic ecosphere resting on its obsidian/brass plinth beside the Gate
    // (Scale is CONSTANT — proportionate to the cottage doorway, never inflated by macro-universe mass withdrawal!)
    const pedX = 0.44;
    const pedZ = -0.40;
    const pedTopY = islandGroundY(pedX, pedZ) - 0.01 + 0.118;
    this.ecoGroup.position.set(pedX, pedTopY + 0.058, pedZ);
    this.ecoGroup.scale.setScalar(0.22);

    this.ecoShellMat = new THREE.MeshPhysicalMaterial({
      color: "#eefaff",
      emissive: "#4cc9d9",
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.28,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.5,
      metalness: 0.04,
      depthWrite: false,
    });
    const ecoShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 28, 18),
      this.ecoShellMat,
    );
    this.ecoWaterMat = new THREE.MeshPhysicalMaterial({
      color: "#43b5da",
      emissive: "#0b5d7a",
      emissiveIntensity: 0.32,
      transparent: true,
      opacity: 0.32,
      roughness: 0.06,
      depthWrite: false,
    });
    const waterBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.236, 24, 16, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.66),
      this.ecoWaterMat,
    );
    const waterTopY = 0.236 * Math.cos(Math.PI * 0.34);
    const waterTopR = 0.236 * Math.sin(Math.PI * 0.34);
    this.ecoMeniscusMat = new THREE.MeshPhysicalMaterial({
      color: "#9ae8ff",
      emissive: "#ffd28a",
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.44,
      roughness: 0.04,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const meniscus = new THREE.Mesh(
      new THREE.CircleGeometry(waterTopR, 28),
      this.ecoMeniscusMat,
    );
    meniscus.rotation.x = -Math.PI / 2;
    meniscus.position.y = waterTopY;

    const fishMat = new THREE.MeshStandardMaterial({
      color: "#ffb347",
      emissive: "#ff9933",
      emissiveIntensity: 0.9,
      roughness: 0.28,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    const builtFish = buildOrganicFish(fishMat);
    builtFish.group.scale.setScalar(1.35);
    builtFish.group.position.set(0.095, -0.02, 0);
    builtFish.group.rotation.y = Math.PI / 2;
    this.ecoFishTail = builtFish.tail;
    this.ecoFishPivot.add(builtFish.group);

    // Rising micro oxygen bubbles produced by photosynthetic Vallisneria inside the sealed glass orb
    const bubGeo = new THREE.BufferGeometry();
    bubGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    this.ecoBubbles = new THREE.Points(
      bubGeo,
      new THREE.PointsMaterial({
        color: "#e8fbff",
        map: ctx.assets.coronaTex,
        size: 0.016,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );

    this.ecoGroup.add(
      waterBody,
      meniscus,
      this.ecoFishPivot,
      this.ecoBubbles,
      ecoShell,
    );
    this.sanctuaryGroup.add(this.ecoGroup);

    this.updateSheetColors(true);
    this.updateThroatInPlace(0.55);
  }

  getEnvironment(state: ObservatoryState): ActEnvironmentConfig {
    const isPortal = state.wormholeView === "portal3d";
    if (isPortal) {
      return {
        ...getActEnvironmentBase("pocket-universe"),
        fog: this.pastoralFog,
      };
    }
    return getActEnvironmentBase("pocket-universe", "embedding");
  }

  private updateSheetColors(recollapsePreserved: boolean): void {
    const colAttr = this.throatSolid.geometry.attributes.color as THREE.BufferAttribute;
    const cUpper = new THREE.Color(recollapsePreserved ? "#56d4ef" : "#3a6592");
    const cThroat = new THREE.Color("#d0eaf5");
    const cLower = new THREE.Color(PALETTE.amber);
    const cTmp = new THREE.Color();

    let vIdx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const signed = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(signed);
      cTmp.copy(cThroat).lerp(signed >= 0 ? cUpper : cLower, t);
      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        colAttr.setXYZ(vIdx++, cTmp.r, cTmp.g, cTmp.b);
      }
    }
    colAttr.needsUpdate = true;
    (this.throatWire.material as THREE.LineBasicMaterial).color.set(
      recollapsePreserved ? "#8bc9e0" : "#5a7fa8",
    );
  }

  private updateThroatInPlace(b0: number): void {
    const geo = this.throatSolid.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const drCoeff = 2 * (this.rMax - b0);
    const dyCoeff = 2 * Math.sqrt(Math.max(1e-5, b0 * (this.rMax - b0)));

    let idx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const s = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(s);
      const r = b0 + (this.rMax - b0) * t * t;
      const y = (s >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);

      const drDs = drCoeff * s;
      const dyDs = dyCoeff;
      const nLen = Math.max(1e-6, Math.hypot(dyDs, drDs));
      const nr = -dyDs / nLen;
      const ny = drDs / nLen;

      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        const a = (ia / ANGULAR_SEGS) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pos.setXYZ(idx, ca * r, y, sa * r);
        norm.setXYZ(idx, ca * nr, ny, sa * nr);
        idx++;
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
    geo.computeBoundingSphere();

    const wirePos = this.throatWire.geometry.attributes.position as THREE.BufferAttribute;
    const stride = ANGULAR_SEGS + 1;
    let wIdx = 0;
    const pushSeg = (ia: number, ib: number) => {
      wirePos.setXYZ(wIdx++, pos.getX(ia), pos.getY(ia), pos.getZ(ia));
      wirePos.setXYZ(wIdx++, pos.getX(ib), pos.getY(ib), pos.getZ(ib));
    };
    for (let ir = 0; ir < RINGS; ir++) {
      for (let ia = 0; ia < ANGULAR_SEGS; ia++) {
        const a = ir * stride + ia;
        pushSeg(a, a + 1);
        if (ir < RINGS - 1) pushSeg(a, a + stride);
      }
    }
    wirePos.needsUpdate = true;
    this.throatWire.geometry.computeBoundingSphere();

    this.einsteinRing.position.y = 0.04;
    this.einsteinRing.scale.setScalar(b0 * 1.04);
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const b0 = state.wormholeThroat;
    const isPortal = state.wormholeView === "portal3d";

    this.flammGroup.visible = !isPortal;
    this.pastoralWorldGroup.visible = isPortal;
    this.oakFoliageInstanced.visible = true;
    this.oakFoliageInstanced.count = isPortal
      ? this.oakFoliageTotalCount
      : this.oakFoliageSanctuaryCount;
    this.wheatInstanced.visible = isPortal;
    this.grassInstanced.visible = isPortal;
    this.pollenPoints.visible = isPortal;
    this.smokePoints.visible = isPortal;

    if (this.lastViewIsPortal !== isPortal) {
      const wasInitialized = this.lastViewIsPortal !== null;
      this.lastViewIsPortal = isPortal;
      this.lastThroat = -1;
      ctx.refreshEnvironment?.();
      ctx.renderer.shadowMap.needsUpdate = true;
      if (wasInitialized) {
        if (isPortal) {
          const target = new THREE.Vector3(...this.camera.target);
          const dir = new THREE.Vector3(...this.camera.pos).sub(target);
          ctx.flyToPoint(target, dir.length(), dir);
        } else {
          ctx.flyToPoint(new THREE.Vector3(0, 0.25, 0), 5.2, new THREE.Vector3(2.8, 2.2, 4.0));
        }
      }
    }

    if (Math.abs(b0 - this.lastThroat) > 0.01) {
      this.lastThroat = b0;
      this.updateThroatInPlace(b0);
    }

    if (state.pocketMassWithdrawnPct !== this.lastWithdrawnPct) {
      if (this.lastWithdrawnPct >= 0) {
        this.returnerPulse = 1.0;
      }
      this.lastWithdrawnPct = state.pocketMassWithdrawnPct;
      this.cachedLedger = evaluatePocketMassLedger(
        state.pocketMassWithdrawnPct,
      );
      this.cachedRecollapse = this.cachedLedger.recollapsePreserved;
      this.lastMassLocale = undefined;
    }
    this.returnerPulse = Math.max(0, this.returnerPulse - dt * 0.45);
    const recollapsePreserved = this.cachedRecollapse;
    syncPocketConsequence(
      state.pocketMassWithdrawnPct,
      this.cachedLedger.effectiveOmegaM,
      recollapsePreserved,
      state.testMode,
    );
    if (recollapsePreserved !== this.lastFateRecollapse) {
      this.lastFateRecollapse = recollapsePreserved;
      this.updateSheetColors(recollapsePreserved);
    }

    // Orbiting miniature artificial sun casting warm golden-hour shadows across cottage, orchard & wheat
    const sx = POCKET647_SUN_DIRECTION.x;
    const sy = POCKET647_SUN_DIRECTION.y;
    const sz = POCKET647_SUN_DIRECTION.z;
    this.miniSunMesh.position.set(sx, sy, sz);
    this.miniSunMesh.visible = isPortal;
    this.sunDirVec.set(sx, sy, sz);
    this.miniSunLight.position.copy(this.sunDirVec).multiplyScalar(3.6);
    this.miniSunLight.castShadow = isPortal;
    this.miniSunLight.intensity = recollapsePreserved ? 4.35 : 2.04;
    this.hemiLight.intensity = recollapsePreserved ? 0.15 : 0.13;
    // Cool the sealed 5-kg ecosphere glow when withdrawn mass pushes the cosmos toward heat death
    this.ecoShellMat.emissiveIntensity = recollapsePreserved ? 0.12 : 0.03;
    this.ecoWaterMat.emissiveIntensity = recollapsePreserved ? 0.32 : 0.08;
    this.ecoMeniscusMat.emissiveIntensity = recollapsePreserved ? 0.22 : 0.04;

    const lsx = this.miniSunLight.position.x;
    const lsy = this.miniSunLight.position.y;
    const lsz = this.miniSunLight.position.z;
    if (!isPortal) {
      this.lastShadowX = Number.NaN;
    } else if (
      shouldRefreshPocketShadowMap(
        isPortal,
        lsx,
        lsy,
        lsz,
        this.lastShadowX,
        this.lastShadowY,
        this.lastShadowZ,
      )
    ) {
      this.lastShadowX = lsx;
      this.lastShadowY = lsy;
      this.lastShadowZ = lsz;
      ctx.renderer.shadowMap.needsUpdate = true;
    }

    // Update pastoral world, brook water & wind-swaying wheat uniforms
    this.skyVaultMat.uniforms.uTime.value = elapsed;
    this.skyVaultMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.skyVaultMat.uniforms.uRecollapse.value = recollapsePreserved ? 1.0 : 0.0;
    this.skyVaultMat.uniforms.uReturnerPulse.value = this.returnerPulse;
    this.hillsMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.hillsMat.uniforms.uRecollapse.value = recollapsePreserved ? 1.0 : 0.0;
    this.brookMat.uniforms.uTime.value = elapsed;
    this.brookMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.sanctuaryGodRaysGroup.visible =
      isPortal && !ctx.isSoftwareRenderer && state.performanceMode !== "eco";
    if (this.sanctuaryGodRaysGroup.visible) {
      this.godRaysMat.uniforms.uTime.value = elapsed;
      this.godRaysMat.uniforms.uSunDir.value.copy(this.sunDirVec);
      this.godRaysMat.uniforms.uStrength.value = recollapsePreserved ? 0.095 : 0.062;
    }
    this.floraMat.uniforms.uTime.value = elapsed;
    this.floraMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.oakFoliageMat.uniforms.uTime.value = elapsed;
    this.oakFoliageMat.uniforms.uSunDir.value.copy(this.sunDirVec);

    // Living goldfish with organic tail-wag + rising photosynthetic oxygen micro-bubbles (portal3d only)
    if (isPortal) {
      this.ecoFishPivot.rotation.y = elapsed * 0.88;
      this.ecoFishPivot.position.y = Math.sin(elapsed * 1.55) * 0.016;
      this.ecoFishTail.rotation.y = Math.sin(elapsed * 9.2) * 0.36;
      const bubAttr = this.ecoBubbles.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < bubAttr.count; i++) {
        const ph = (elapsed * 0.24 + i * 0.173) % 1;
        const ang = i * 2.1 + elapsed * 0.4;
        const rad = 0.03 + (i % 4) * 0.022 + Math.sin(ph * 6.0 + i) * 0.01;
        bubAttr.setXYZ(i, Math.cos(ang) * rad, -0.15 + ph * 0.24, Math.sin(ang) * rad);
      }
      bubAttr.needsUpdate = true;
    }

    // Sunlit pollen drift (portal3d only; hearth chimney smoke is advected purely on GPU via uTime)
    if (isPortal) {
      this.pollenPoints.rotation.y = elapsed * 0.03;
      this.pollenPoints.position.y = Math.sin(elapsed * 0.45) * 0.025;
    }

    // Grounded sanctuary in portal3d (ZERO toy turntable wobble!), nested miniature in Flamm diagram
    if (isPortal) {
      this.sanctuaryGroup.position.set(0, 0, 0);
      this.sanctuaryGroup.scale.setScalar(1.0);
      this.sanctuaryGroup.rotation.y = 0;
    } else {
      const lowerZ = morrisThorneEmbeddingZ(this.rMax, b0);
      const flammScale = this.flammGroup.scale.y;
      const flammY = this.flammGroup.position.y;
      this.sanctuaryGroup.position.set(0, flammY - (lowerZ + 0.42) * flammScale, 0);
      this.sanctuaryGroup.scale.setScalar(0.38);
      this.sanctuaryGroup.rotation.y = elapsed * 0.16;
    }
    this.sanctuaryGroup.updateMatrixWorld();

    // Update Morris–Thorne portal aperture shader & mirror portal position onto brook water
    this.portalApertureMesh.getWorldPosition(this.gateWorldPos);
    (this.brookMat.uniforms.uPortalPos.value as THREE.Vector3).copy(this.gateWorldPos);
    this.portalMat.uniforms.uTime.value = elapsed;
    this.portalMat.uniforms.uThroatB0.value = b0;
    this.portalMat.uniforms.uPortalScale.value = isPortal ? 1.0 : 0.38;
    this.portalMat.uniforms.uRecollapse.value = recollapsePreserved ? 1.0 : 0.0;
    this.portalMat.uniforms.uPortalCenter.value.copy(this.gateWorldPos);
    this.portalMat.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;

    if (isPortal) {
      this.ecoGroup.getWorldPosition(this.ecoWorldPos);
      this.ecoWorldPos.x += 0.06;
      this.ecoWorldPos.y += 0.19;
      const ptEco = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push(this.labels.project("pocket-eco-sphere", UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere, ptEco, true, undefined, 100));

      this.portalApertureMesh.getWorldPosition(this.gateWorldPos);
      this.gateWorldPos.y += 0.38;
      const ptGate = ctx.projectToScreen(this.gateWorldPos);
      labelsOut.push(this.labels.project("pocket-throat", UI_STRINGS[state.locale].sceneLabels.wormholeThroat, ptGate, false, undefined, 92));
    } else {
      this.throatSolid.rotation.y = elapsed * 0.08;
      this.throatWire.rotation.y = elapsed * 0.08;

      const withdrawnPct = state.pocketMassWithdrawnPct;
      this.streamPhase = (this.streamPhase + dt * (0.075 + withdrawnPct * 0.0035)) % 1;
      const attr = this.matterStream.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const phase = (i / attr.count + this.streamPhase) % 1;
        const signed = 1 - phase * 2;
        const t = Math.abs(signed);
        const r = b0 + (this.rMax - b0) * t * t;
        const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);
        const angle = i * 2.39996 + elapsed * 0.55 + phase * 3.0;
        attr.setXYZ(i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      }
      attr.needsUpdate = true;

      this.ecoGroup.getWorldPosition(this.ecoWorldPos);
      this.ecoWorldPos.y += 0.16;
      const ptEco = ctx.projectToScreen(this.ecoWorldPos);
      if (this.lastMassLocale !== state.locale) {
        const delta = formatDeltaOmegaScientific(this.cachedLedger.ecosphereDeltaOmega, 2);
        this.ecoSubtext = `ΔΩ ≈ ${delta}`;
        this.throatSubtext = `Ωₘ = ${this.cachedLedger.effectiveOmegaM.toFixed(2)}`;
        this.lastMassLocale = state.locale;
      }
      labelsOut.push(this.labels.project("pocket-eco-sphere", UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere, ptEco, true, this.ecoSubtext, 100));

      const flammScale = this.flammGroup.scale.y;
      const flammY = this.flammGroup.position.y;
      this.ecoWorldPos.set((b0 + 0.72) * flammScale, flammY + 0.22 * flammScale, 0.15 * flammScale);
      const ptThroat = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push(this.labels.project("pocket-throat", UI_STRINGS[state.locale].sceneLabels.wormholeThroat, ptThroat, true, this.throatSubtext, 95));
    }
  }

  onEnter(ctx: EngineContext): void {
    this.lastShadowX = Number.NaN;
    this.lastViewIsPortal = null;
    ctx.renderer.shadowMap.autoUpdate = false;
    ctx.renderer.shadowMap.needsUpdate = true;
    this.ensureSanctuaryGlbLoaded(ctx);
  }

  onExit(ctx: EngineContext): void {
    ctx.renderer.shadowMap.autoUpdate = true;
    if (this.miniSunLight.shadow.map) {
      this.miniSunLight.shadow.map.dispose();
      this.miniSunLight.shadow.map = null;
    }
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const isPortal = state.wormholeView === "portal3d";
    const oakCount = OAK_TREES.length;
    const fallbackActive = !this.sanctuaryGlbLoaded && this.sanctuaryFallback.visible;
    const ready = !this.disposed && (!isPortal || this.sanctuaryGlbLoaded);
    return {
      actId: this.actId,
      ready,
      layoutHash: POCKET647_LAYOUT_HASH,
      assets: {
        required: ["./models/pocket_universe_647.glb"],
        loaded: this.sanctuaryGlbLoaded ? ["./models/pocket_universe_647.glb"] : [],
        fallbackActive,
      },
      metrics: {
        wormholeView: state.wormholeView,
        glbLoaded: this.sanctuaryGlbLoaded,
        fallbackActive,
        oakCount,
        layoutHash: POCKET647_LAYOUT_HASH,
        withdrawnPct: state.pocketMassWithdrawnPct,
        effectiveOmegaM: Number(this.cachedLedger.effectiveOmegaM.toFixed(3)),
        ecosphereMassKg: this.cachedLedger.ecosphereMassKg,
        ecosphereDeltaOmega: this.cachedLedger.ecosphereDeltaOmega,
      },
      invariants: [
        {
          id: "pocket.glb_loaded",
          ok: !isPortal || this.sanctuaryGlbLoaded,
          actual: this.sanctuaryGlbLoaded,
          expected: "true in portal3d view",
          severity: "error",
        },
        {
          id: "pocket.no_sticky_fallback",
          ok: !isPortal || !fallbackActive,
          actual: fallbackActive,
          expected: "false after GLB loads",
          severity: "error",
        },
        {
          id: "pocket.oak_count_ssot",
          ok: oakCount === 7,
          actual: oakCount,
          expected: "=== 7 SSOT oaks",
          severity: "error",
        },
        {
          id: "pocket.layout_hash_present",
          ok: POCKET647_LAYOUT_HASH.length === 8,
          actual: POCKET647_LAYOUT_HASH,
          expected: "8-char deterministic FNV-1a layout hash",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    if (this.miniSunLight.shadow.map) {
      this.miniSunLight.shadow.map.dispose();
      this.miniSunLight.shadow.map = null;
    }
    this.leafSprayTex.dispose();
    ctx.disposeTree(this.group);
  }
}
