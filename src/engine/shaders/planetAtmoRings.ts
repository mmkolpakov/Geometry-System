/**
 * Planetary atmosphere rims, Hillaire (2020) LUT samplers, Earth cloud deck, Saturn rings, and comet tail shaders.
 */

import {
  ATMO_LUT_COS_MAX,
  ATMO_LUT_COS_MIN,
  ATMO_MS_MAX_RADIANCE,
  ATMO_MS_SIZE,
  ATMO_TRANS_HEIGHT,
  ATMO_TRANS_WIDTH,
} from "../../domain/atmosphereLut";
import { GLSL_ECLIPSE_MATH, GLSL_NOISE_2D, GLSL_SAFE_MATH } from "./common";
import { registerShaderSpec } from "./materialRegistry";

const ATMO_COS_MIN_GLSL = ATMO_LUT_COS_MIN.toFixed(4);
const ATMO_COS_SPAN_GLSL = (ATMO_LUT_COS_MAX - ATMO_LUT_COS_MIN).toFixed(4);
const ATMO_MS_MAX_GLSL = ATMO_MS_MAX_RADIANCE.toFixed(4);
const ATMO_TW_GLSL = ATMO_TRANS_WIDTH.toFixed(1);
const ATMO_TH_GLSL = ATMO_TRANS_HEIGHT.toFixed(1);
const ATMO_MS_GLSL = ATMO_MS_SIZE.toFixed(1);

/**
 * Hillaire (2020) Spherical-Shell Transmittance & Multi-Scattering LUT samplers (shared SSOT).
 * Maps cos(zenith) in [ATMO_LUT_COS_MIN, ATMO_LUT_COS_MAX] and normalized altitude in [0, 1]
 * with exact half-texel center alignment matching `generateHillaireAtmosphereLuts`.
 */
export const GLSL_HILLAIRE_ATMO_LUT = /* glsl */ `
  vec2 atmoLutUv(float cosVal, float altNorm, float w, float h) {
    float u = clamp((cosVal - (${ATMO_COS_MIN_GLSL})) / ${ATMO_COS_SPAN_GLSL}, 0.0, 1.0);
    float v = clamp(altNorm, 0.0, 1.0);
    return vec2((0.5 + u * (w - 1.0)) / w, (0.5 + v * (h - 1.0)) / h);
  }
  vec3 sampleHillaireTrans(sampler2D lut, float cosZenith, float altNorm) {
    return texture2D(lut, atmoLutUv(cosZenith, altNorm, ${ATMO_TW_GLSL}, ${ATMO_TH_GLSL})).rgb;
  }
  vec3 sampleHillaireMs(sampler2D lut, float cosSunZenith, float altNorm) {
    vec3 enc = texture2D(lut, atmoLutUv(cosSunZenith, altNorm, ${ATMO_MS_GLSL}, ${ATMO_MS_GLSL})).rgb;
    return enc * enc * ${ATMO_MS_MAX_GLSL};
  }
`;

export const ATMOSPHERE_RIM_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const ATMOSPHERE_RIM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSunWorldPos;
  uniform float uIntensity;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));

    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float ndl = dot(N, L);
    // Peaks smoothly near the planetary limb and decays softly to 0 at the outer atmosphere edge
    float limbCurve = smoothstep(0.02, 0.34, ndv) * safePow(clamp(1.0 - ndv, 0.0, 1.0), 2.4);
    float sunGate = smoothstep(-0.28, 0.32, ndl);
    float dTw = (ndl - 0.02) * 5.8;
    float twilight = exp(-(dTw * dTw));
    float mieForward = safePow(max(0.0, dot(-V, L)), 7.0) * 0.35;

    vec3 limbCol = mix(uColor, vec3(1.22, 0.44, 0.14), twilight * 0.65);
    float alpha = limbCurve * (0.14 + 0.86 * sunGate + mieForward * 0.45);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(limbCol * uIntensity * (0.28 + 0.92 * sunGate + mieForward) * limbCurve, clamp(alpha, 0.0, 0.82));
  }
`;

/** Multi-star simultaneous colored Rayleigh + Mie atmospheric limb scattering for Trisolaris (Act 02). */
export const TRISOLARIS_ATMO_FRAGMENT = /* glsl */ `
  uniform vec3 uSunPos[3];
  uniform vec3 uSunColors[3];
  uniform float uSunPower[3];
  uniform float uIntensity;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float limbCurve = smoothstep(0.02, 0.36, ndv) * safePow(clamp(1.0 - ndv, 0.0, 1.0), 2.35);

    vec3 scatter = vec3(0.0);
    float weightSum = 0.0;
    float g = 0.72;
    for (int i = 0; i < 3; i++) {
      if (uSunPower[i] <= 0.001) continue;
      vec3 d = uSunPos[i] - vWorldPos;
      float r2 = max(dot(d, d), 0.16);
      vec3 L = d * inversesqrt(r2);
      float ndl = dot(N, L);
      float sunGate = smoothstep(-0.26, 0.28, ndl);
      float dTw = (ndl - 0.01) * 5.2;
      float twilight = exp(-(dTw * dTw));
      float mu = clamp(dot(-L, V), -1.0, 1.0);
      float ray = 0.75 * (1.0 + mu * mu);
      float mie = (1.0 - g * g) / safePow(max(0.04, 1.0 + g * g - 2.0 * g * mu), 1.5);
      float irr = clamp((uSunPower[i] * 2.4) / r2, 0.06, 2.2);
      vec3 rayCol = mix(vec3(0.32, 0.68, 1.15) * uSunColors[i], vec3(1.24, 0.46, 0.16), twilight * 0.62);
      vec3 sCol = rayCol * (0.58 * ray + 0.042 * mie) * (0.04 + 0.96 * sunGate);
      scatter += sCol * irr;
      weightSum += irr * (0.05 + 0.95 * sunGate);
    }

    // Hue-preserving soft HDR shoulder (keeps peak <= 1.25)
    float peak = max(scatter.r, max(scatter.g, scatter.b));
    float k = max(peak - 0.92, 0.0);
    float q = min(peak, 0.92) + 0.32 * (1.0 - exp(-k / 0.32));
    scatter *= q / max(peak, 1e-5);

    float alpha = limbCurve * clamp(weightSum * 0.72, 0.0, 1.15) * uIntensity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(scatter, clamp(alpha, 0.0, 0.88));
  }
`;

export const EARTH_CLOUDS_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    // Exact cofactor/adjugate normal transform for Saturn's non-uniform oblate scale (R, 0.905*R, R)
    mat3 m = mat3(modelMatrix);
    mat3 adjT = mat3(cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1]));
    vWorldNormal = normalize(adjT * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const EARTH_CLOUDS_FRAGMENT = /* glsl */ `
  uniform sampler2D uCloudMap;
  uniform vec3 uSunWorldPos;
  uniform float uSunRadius;
  uniform vec3 uMoonWorldPos;
  uniform float uMoonRadius;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_2D}
  ${GLSL_ECLIPSE_MATH}

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float ndl = dot(N, L);
    // Compute sunward tangent offset & sample BOTH cloud taps before any non-uniform discard (zero GLSL ES derivative UB)
    vec3 T = cross(vec3(0.0, 1.0, 0.0), N);
    T = length(T) < 1e-4 ? vec3(1.0, 0.0, 0.0) : normalize(T);
    vec3 B = cross(N, T);
    vec2 sunStep = vec2(dot(T, L), dot(B, L)) * 0.0052;
    float cRaw = texture2D(uCloudMap, vUv).a;
    float cSun = texture2D(uCloudMap, vUv + sunStep).a;
    if (cRaw < 0.02) discard;

    // Multi-octave wispy trade-wind cumulus & cyclone filament breakup (reveals crisp continents & cobalt seas beneath)
    float detail =
      0.50 * noise2(vUv * vec2(84.0, 42.0)) +
      0.32 * noise2(vUv * vec2(196.0, 98.0) + vec2(4.3, 1.9)) +
      0.18 * noise2(vUv * vec2(420.0, 210.0) - vec2(2.1, 3.7));
    float c = smoothstep(0.18, 0.82, cRaw * (0.40 + 1.04 * detail));
    if (c < 0.02) discard;

    // 2-scale tangent sunward self-shadowing so macro storm fronts & cumulus towers show volumetric 3D relief
    float detailSun =
      0.62 * noise2((vUv + sunStep * 0.65) * vec2(84.0, 42.0)) +
      0.38 * noise2((vUv + sunStep * 0.65) * vec2(196.0, 98.0) + vec2(4.3, 1.9));
    float relief = clamp(0.76 + (cRaw - cSun) * 3.4 + (detail - detailSun) * 1.15, 0.46, 1.42);

    float moonEclipse = computeSphereEclipse(vWorldPos, uSunWorldPos, uSunRadius, uMoonWorldPos, uMoonRadius);
    float sunVis = 1.0 - moonEclipse * 0.88;
    float lit = 0.03 + 1.08 * smoothstep(-0.13, 0.20, ndl) * sunVis;
    float dTw = (ndl - 0.01) * 5.6;
    float twilight = exp(-(dTw * dTw));
    float forwardScatter = safePow(max(0.0, dot(-V, L)), 5.0) * twilight * 0.65;
    vec3 skyBounce = vec3(0.14, 0.24, 0.44) * (1.0 - smoothstep(-0.08, 0.28, ndl)) * (1.0 - relief * 0.45);
    vec3 cloudCol = mix(vec3(0.96, 0.98, 1.02), vec3(1.24, 0.60, 0.28), twilight * 0.56) * lit * relief
      + skyBounce * 0.35
      + vec3(1.35, 0.85, 0.45) * forwardScatter;
    gl_FragColor = vec4(cloudCol, c * (0.24 + 0.68 * smoothstep(-0.15, 0.15, ndl)));
  }
`;

export const SATURN_RING_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SATURN_RING_FRAGMENT = /* glsl */ `
  uniform sampler2D uRingTex;
  uniform vec3 uSunWorldPos;
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 tex = texture2D(uRingTex, vUv);
    if (tex.a < 0.01) discard;

    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));

    // Ray-sphere umbra/penumbra from ring point toward Sun against Saturn's globe
    vec3 oc = vWorldPos - uPlanetCenter;
    float proj = dot(oc, L);
    float planetLit = 1.0;
    if (proj < 0.0) {
      float perpDist = length(oc - L * proj);
      planetLit = smoothstep(uPlanetRadius * 0.96, uPlanetRadius * 1.04, perpDist);
    }

    // Analytical Cassini Division (u ~ 0.56..0.635) & Encke Gap (u ~ 0.848..0.862, aligned to baked ring texture)
    float cassini = smoothstep(0.545, 0.562, vUv.x) * (1.0 - smoothstep(0.625, 0.642, vUv.x));
    float encke = smoothstep(0.846, 0.851, vUv.x) * (1.0 - smoothstep(0.859, 0.864, vUv.x));
    float ringAlpha = tex.a * (1.0 - 0.90 * cassini) * (1.0 - 0.85 * encke);
    if (ringAlpha < 0.01) discard;

    // Icy ring micro-ringlets + opposition surge + backlit Mie forward dust scatter + warm Saturnshine
    float microRing = 0.90 + 0.10 * sin(vUv.x * 980.0);
    float phaseCos = dot(L, V);
    float backScatter = 0.86 + 0.34 * safePow(max(0.0, phaseCos), 2.5);
    float forwardDust = (1.0 - ringAlpha * 0.45) * 0.36 * safePow(max(0.0, -phaseCos), 6.0);
    float saturnShine = max(0.0, dot(safeNormalize(oc, vec3(1.0, 0.0, 0.0)), L)) * (1.0 - vUv.x * 0.55);

    vec3 directCol = tex.rgb * microRing * (backScatter + forwardDust) * planetLit * 1.30;
    vec3 shadowBounce = tex.rgb * vec3(0.06, 0.055, 0.04) + vec3(0.18, 0.13, 0.075) * tex.rgb * saturnShine * (1.0 - planetLit * 0.65);
    gl_FragColor = vec4(directCol + shadowBounce, ringAlpha);
  }
`;

export const COMET_TAIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const COMET_TAIL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uStreakFreq;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_2D}

  void main() {
    // vUv.y runs 0 at coma root -> 1 at tail tip; gossamer feathered plume (zero hard cylinder edges)
    float rootFade = smoothstep(0.0, 0.14, vUv.y);
    float axialFade = safePow(clamp(1.0 - vUv.y, 0.0, 1.0), 2.4) * rootFade;
    float ndv = abs(dot(safeNormalize(vNormal, vec3(0.0, 1.0, 0.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0))));
    float radialSoft = safePow(clamp(ndv, 0.0, 1.0), 2.2);
    // Seamless periodic azimuth prevents longitudinal seam across cylinder UV wrap
    float az = vUv.x * 6.28318530718;
    float pFreq = max(1.0, floor(uStreakFreq + 0.5));
    float n1 = noise2(vec2(cos(az) * pFreq * 0.5 + sin(az) * 0.5, vUv.y * 4.5 - uTime * 0.65));
    float n2 = noise2(vec2(sin(az * 2.0) * pFreq * 0.4 + 1.7, vUv.y * 8.0 - uTime * 1.05));
    float striation = 0.55 + 0.45 * (n1 * 0.65 + n2 * 0.35);
    float alpha = axialFade * radialSoft * striation * uOpacity;
    if (alpha < 0.003) discard;
    vec3 col = uColor * (0.72 + 0.38 * (1.0 - vUv.y));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.24));
  }
`;

registerShaderSpec("atmosphereRim", {
  vertexShader: ATMOSPHERE_RIM_VERTEX,
  fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
});
