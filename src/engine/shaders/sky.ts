/**
 * Lightweight startup-safe celestial sky dome & volumetric planetary umbra cone shaders.
 * Kept separate from cosmos.ts so startup (Act 01) never pulls Acts 04–10 shaders eagerly.
 */

import { GLSL_FBM_3D, GLSL_SAFE_MATH } from "./common";

export const MILKY_WAY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const MILKY_WAY_FRAGMENT = /* glsl */ `
  uniform sampler2D uMilkyWayMap;
  uniform float uHasMilkyWayMap;
  uniform float uRelBeta;
  uniform vec3 uRelDir;
  varying vec3 vDir;

  ${GLSL_FBM_3D}

  void main() {
    vec3 d = normalize(vDir);
    float doppler = 1.0;
    float beta = clamp(uRelBeta, 0.0, 0.94);
    if (beta > 0.001) {
      vec3 vHat = normalize(length(uRelDir) > 1e-4 ? uRelDir : vec3(1.0, 0.0, 0.0));
      float cosPrime = clamp(dot(d, vHat), -1.0, 1.0);
      float invGamma = sqrt(max(1e-5, 1.0 - beta * beta));
      float invDenom = max(1e-4, 1.0 - beta * cosPrime);
      vec3 dPerp = d - cosPrime * vHat;
      // Inverse Lorentz aberration maps viewer sky direction d' back to rest-frame celestial sphere d
      d = normalize(((cosPrime - beta) * vHat + invGamma * dPerp) / invDenom);
      doppler = clamp(invGamma / invDenom, 0.28, 3.6);
    }
    if (uHasMilkyWayMap > 0.5) {
      // Sample real NASA SVS 4851 Gaia DR2 + Tycho-2 celestial sky map seam-free (dual-chart longitude)
      float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
      vec2 xz = vec2(d.x, d.z);
      if (length(xz) < 1e-5) xz = vec2(1.0, 0.0);
      float uA = atan(xz.y, xz.x) / 6.28318530718 + 0.5;
      float uB = atan(-xz.y, -xz.x) / 6.28318530718 + 1.0;
      float wB = 1.0 - smoothstep(-0.2, 0.2, d.x);
      vec3 skyTex = mix(
        texture2D(uMilkyWayMap, vec2(uA, v)).rgb,
        texture2D(uMilkyWayMap, vec2(uB, v)).rgb,
        wB
      );
      // Smooth astronomical noise-floor roll-off with neutral black subtraction (prevents WebP dark-block clumps & brownish cast)
      float skyLum = dot(skyTex, vec3(0.2126, 0.7152, 0.0722));
      float dustGate = smoothstep(0.004, 0.12, skyLum);
      vec3 skyClean = max(skyTex - vec3(0.005), vec3(0.0)) * dustGate;
      float cleanLum = dot(skyClean, vec3(0.2126, 0.7152, 0.0722));
      // Keep faint outer Milky Way dust silvery-subtle while preserving true warm Galactic Center starlight
      skyClean = mix(vec3(cleanLum), skyClean, mix(0.42, 0.82, smoothstep(0.015, 0.18, cleanLum)));
      if (beta > 0.001) {
        vec3 dTint = doppler >= 1.0
          ? mix(vec3(1.0), vec3(0.72, 0.88, 1.38), clamp((doppler - 1.0) * 0.55, 0.0, 0.78))
          : mix(vec3(1.0), vec3(1.28, 0.62, 0.32), clamp((1.0 - doppler) * 0.95, 0.0, 0.78));
        skyClean *= dTint * clamp(pow(doppler, 0.75), 0.35, 1.85);
      }
      vec3 deepBase = vec3(0.0014, 0.0024, 0.0052);
      vec3 col = deepBase + skyClean * 1.08 * vec3(0.86, 0.94, 1.18);
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    // Synchronous analytical Milky Way fallback while WebP loads
    vec3 galNormal = normalize(vec3(0.45, 0.49, -0.74));
    float lat = dot(d, galNormal);
    float band = exp(-lat * lat * 18.0);
    vec3 deepSpace = vec3(0.00022, 0.00024, 0.00030);
    vec3 col = deepSpace;
    if (band > 0.004) {
      float core = pow(max(0.0, dot(d, normalize(vec3(-0.62, -0.22, -0.75)))), 4.0) * band;
      float warp = fbm(d * 4.5);
      float dustRift = smoothstep(0.46, 0.76, fbm(d * 11.0 + warp * 0.65)) * exp(-lat * lat * 82.0);
      float starCloud = fbm(d * 24.0) * band;
      float cloud = fbm(d * 3.2 + 4.1);
      float bulgeScatter = exp(-lat * lat * 48.0) * core;

      vec3 sapphireArm = vec3(0.044, 0.056, 0.084);
      vec3 bulgeGold = vec3(0.085, 0.068, 0.048);
      vec3 bulgeRose = vec3(0.062, 0.048, 0.064);

      col += sapphireArm * band * (0.42 + 0.50 * cloud + 0.28 * starCloud);
      col += mix(bulgeGold, bulgeRose, 0.35) * (core * 0.52 + bulgeScatter * 0.38);
      col *= 1.0 - dustRift * 0.38;
      if (beta > 0.001) {
        vec3 dTint = doppler >= 1.0
          ? mix(vec3(1.0), vec3(0.72, 0.88, 1.38), clamp((doppler - 1.0) * 0.55, 0.0, 0.78))
          : mix(vec3(1.0), vec3(1.28, 0.62, 0.32), clamp((1.0 - doppler) * 0.95, 0.0, 0.78));
        col = deepSpace + (col - deepSpace) * dTint * clamp(pow(doppler, 0.75), 0.35, 1.85);
      }
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Magnitude-tinted planetary / companion star-beacon PSF points when distant bodies shrink sub-pixel. */
export const PLANET_BEACON_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aDepthBias;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpike;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    // Shift slightly toward camera to clear the body's own sub-pixel sphere while staying occluded by foreground planets
    mvPos.z += aDepthBias;
    float px = max(1.0, uPixelRatio);
    float ptSize = clamp(aSize * px, 1.5 * px, 18.0 * px);
    vSpike = smoothstep(5.5 * px, 11.5 * px, ptSize);
    gl_PointSize = aAlpha > 0.005 ? ptSize : 0.0;
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const PLANET_BEACON_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpike;

  void main() {
    if (vAlpha < 0.005) discard;
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;
    float r = sqrt(r2);
    float core = exp(-26.0 * r2);
    float moffat = pow(1.0 + 7.5 * r2, -2.35);
    float edgeTaper = 1.0 - smoothstep(0.58, 1.0, r);
    // Subtle 4-point cross diffraction glint for very bright worlds (Venus, Jupiter, Alpha Cen B)
    float glint = (exp(-abs(p.y) * 16.0) * exp(-abs(p.x) * 3.4) + exp(-abs(p.x) * 16.0) * exp(-abs(p.y) * 3.4)) * 0.22 * vSpike;
    float intensity = (0.72 * moffat + 0.34 * core + glint) * edgeTaper;
    vec3 col = mix(vColor, vec3(1.0), core * 0.56) * intensity * 1.32;
    float alpha = clamp(intensity * vAlpha, 0.0, 1.0);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Soft volumetric shadow umbra cone cast anti-sunward by Bunker worlds / moons. */
export const UMBRA_CONE_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  ${GLSL_SAFE_MATH}
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const UMBRA_CONE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;

  ${GLSL_SAFE_MATH}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    float softEdge = safePow(ndv, 0.85);
    float axialFade = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
    float alpha = softEdge * axialFade * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/** Hard-sci-fi D-3He magnetic fusion drive plume: standing Mach shock diamonds & soft dual-end fade. */
export const FUSION_PLUME_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vViewDist;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec4 localPos = vec4(position, 1.0);
    vec3 localNormal = normal;
    #ifdef USE_INSTANCING
      localPos = instanceMatrix * localPos;
      localNormal = mat3(instanceMatrix) * localNormal;
    #endif
    vec4 mvPos = modelViewMatrix * localPos;
    vNormal = safeNormalize(normalMatrix * localNormal, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    vViewDist = length(mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const FUSION_PLUME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCoreColor;
  uniform vec3 uTailColor;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vViewDist;

  ${GLSL_SAFE_MATH}

  void main() {
    // Open cylinder/cone rotated along +X -> vUv.y = 1.0 at thruster throat, 0.0 at downstream wake tail
    float axial = clamp(vUv.y, 0.0, 1.0);
    float throatFade = 1.0 - smoothstep(0.84, 1.0, axial);
    float tailFade = smoothstep(0.0, 0.52, axial);
    float radialPinch = safePow(clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0), 0.85);

    // Standing supersonic Mach shock diamonds pulsing gently down the plasma jet
    float shockWave = 0.5 + 0.5 * sin((1.0 - axial) * 26.0 - uTime * 7.5);
    float diamonds = safePow(shockWave, 3.2) * smoothstep(0.12, 0.88, axial);
    float coreHot = smoothstep(0.45, 0.96, axial) * radialPinch;

    vec3 col = mix(uTailColor, uCoreColor, clamp(coreHot + diamonds * 0.55, 0.0, 1.0));
    col *= 0.85 + diamonds * 0.55 + coreHot * 0.35;
    col = min(col, vec3(1.35));

    float nearFade = smoothstep(0.25, 0.90, vViewDist);
    float edgeMask = smoothstep(0.14, 0.55, radialPinch);
    float alpha = throatFade * tailFade * edgeMask * (0.28 + 0.72 * radialPinch) * (0.58 + 0.55 * diamonds) * uOpacity * nearFade;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.58));
  }
`;
