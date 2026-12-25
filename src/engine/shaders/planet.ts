/**
 * Planetary sky dome, atmosphere rim, Earth surface (aurora + ocean glint), clouds, and Saturn ring shaders.
 */

import {
  ATMO_LUT_COS_MAX,
  ATMO_LUT_COS_MIN,
  ATMO_MS_MAX_RADIANCE,
  ATMO_MS_SIZE,
  ATMO_TRANS_HEIGHT,
  ATMO_TRANS_WIDTH,
} from "../../domain/atmosphereLut";
import { GLSL_NOISE_2D, GLSL_SAFE_MATH } from "./common";
import { registerShaderSpec } from "./materialRegistry";

/**
 * Analytical ray-sphere angular coverage eclipse test:
 * returns 0 (full sunlight) .. 1 (total umbra), smooth penumbra band of width 2*sigma.
 */
const GLSL_ECLIPSE_MATH = /* glsl */ `
  float computeSphereEclipse(vec3 P, vec3 sunPos, float sunR, vec3 occPos, float occR) {
    if (occR <= 0.0 || sunR <= 0.0) return 0.0;
    vec3 toS = sunPos - P;
    vec3 toO = occPos - P;
    float dS = length(toS);
    float dO = length(toO);
    if (dO >= dS || dO < 1e-5) return 0.0;
    vec3 uS = toS / dS;
    vec3 uO = toO / dO;
    float cosT = dot(uS, uO);
    if (cosT <= 0.0) return 0.0;
    float theta = acos(clamp(cosT, -1.0, 1.0));
    float sigma = asin(clamp(sunR / max(dS, sunR + 1e-4), 0.0, 1.0));
    float alpha = asin(clamp(occR / max(dO, occR + 1e-4), 0.0, 1.0));
    return 1.0 - smoothstep(max(0.0, alpha - sigma), alpha + sigma, theta);
  }
`;

/**
 * Hapke (1986, 2012) Shadow-Hiding Opposition Effect (SHOE) for porous airless regolith:
 * peaks sharply near zero phase angle (L dot V -> 1) and decays over ~5-15 deg.
 */
const GLSL_HAPKE_REGOLITH = /* glsl */ `
  float hapkeOppositionSurge(float cosPhase, float b0, float h) {
    float alpha = acos(clamp(cosPhase, -1.0, 1.0));
    float halfA = min(alpha * 0.5, 1.54);
    return b0 / (1.0 + tan(halfA) / max(0.01, h));
  }
`;

export const MOON_SURFACE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = safeNormalize(mat3(modelMatrix) * normal, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Physically motivated planetary moon shader:
 *  - Analytical parent-planet umbra/penumbra eclipse (e.g. Earth shadow on Moon, Jupiter on Galilean moons)
 *  - Rayleigh-scattered copper-red "Blood Moon" refraction glow inside Earth's total umbra
 *  - Lambert-phase planetshine bounce (Earthshine / Jupitershine / Saturnshine) on the planet-facing side
 *  - Screen-space derivative crater normal mapping
 */
export const MOON_SURFACE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uNormalMap;
  uniform float uHasNormal;
  uniform vec3 uTint;
  uniform vec3 uSunWorldPos;
  uniform float uSunRadius;
  uniform vec3 uOccluderPos;
  uniform float uOccluderRadius;
  uniform vec3 uPlanetshineColor;
  uniform float uPlanetshineStrength;
  uniform float uIsEarthMoon;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}
  ${GLSL_ECLIPSE_MATH}
  ${GLSL_HAPKE_REGOLITH}

  void main() {
    vec3 geoN = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 N = geoN;
    if (uHasNormal > 0.5) {
      vec3 mapN = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
      mapN.xy *= 1.32;
      mapN.z = max(mapN.z, 0.25);
      vec3 q1 = dFdx(vWorldPos);
      vec3 q2 = dFdy(vWorldPos);
      vec2 st1 = dFdx(vUv);
      vec2 st2 = dFdy(vUv);
      vec3 T = q1 * st2.t - q2 * st1.t;
      // Gram-Schmidt orthonormalize T against geoN so perturbed crater normals stay well-conditioned
      T = T - geoN * dot(geoN, T);
      float tLen = length(T);
      if (tLen > 1e-6) {
        T /= tLen;
        vec3 B = safeNormalize(cross(geoN, T), vec3(0.0, 0.0, 1.0));
        N = safeNormalize(T * mapN.x + B * mapN.y + geoN * mapN.z, geoN);
      }
    }

    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    // Gate perturbed crater ndl by geometric terminator horizon to avoid dark back-facing speckle
    float geoHorizon = smoothstep(-0.08, 0.06, dot(geoN, L));
    float ndl = max(0.0, dot(N, L)) * geoHorizon;
    float ndv = clamp(dot(N, V), 0.0, 1.0);

    // Analytical parent-planet umbra & penumbra shadow
    float eclipse = computeSphereEclipse(vWorldPos, uSunWorldPos, uSunRadius, uOccluderPos, uOccluderRadius);
    float sunVis = 1.0 - eclipse;

    vec3 rawAlbedo = texture2D(uMap, vUv).rgb * uTint;
    vec3 albedo = pow(max(rawAlbedo, vec3(1e-4)), vec3(1.14)) * 1.12;
    // Hapke regolith Lommel-Seeliger BRDF + crisp Apollo-grade terminator crater contrast
    float ls = ndl > 0.0 ? (2.0 * ndl) / (ndl + max(0.08, ndv)) : 0.0;
    float shoe = hapkeOppositionSurge(dot(L, V), 0.62, 0.085);
    float regolithLit = mix(ndl, ls, 0.34) * (1.0 + 0.34 * shoe);
    vec3 directCol = albedo * regolithLit * sunVis * 1.26;

    // Rayleigh-scattered copper-red Blood Moon refraction glow inside Earth's umbra
    vec3 bloodGlow = vec3(0.0);
    if (uIsEarthMoon > 0.5 && eclipse > 0.65) {
      // Atmospheric refraction reaches only the Sun-facing lunar hemisphere and only
      // the deep umbra: the night side remains charcoal with cool Earthshine.
      float umbraCore = smoothstep(0.65, 0.98, eclipse);
      float sunFacing = smoothstep(0.06, 0.35, ndl);
      vec3 refractTint = vec3(0.62, 0.24, 0.10);
      bloodGlow = albedo * refractTint * umbraCore * sunFacing * 0.20;
    }

    // Lambert-phase planetshine bounce on the planet-facing hemisphere
    vec3 toPlanet = uOccluderPos - vWorldPos;
    float dP = max(1e-4, length(toPlanet));
    vec3 B = toPlanet / dP;
    vec3 sunFromPlanet = safeNormalize(uSunWorldPos - uOccluderPos, L);
    float cosPhase = clamp(dot(sunFromPlanet, -B), -1.0, 1.0);
    float phaseAngle = acos(cosPhase);
    float lambertPhase = (sin(phaseAngle) + (3.14159265 - phaseAngle) * cosPhase) / 3.14159265;
    float planetHemi = smoothstep(-0.12, 0.75, dot(N, B));
    vec3 shineCol = albedo * uPlanetshineColor * uPlanetshineStrength * max(0.04, lambertPhase) * planetHemi;

    vec3 col = albedo * 0.006 + directCol + bloodGlow + shineCol;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const SURFACE_SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  ${GLSL_SAFE_MATH}
  void main() {
    vDir = safeNormalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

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

export const SURFACE_SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uStarDirs[3];
  uniform vec3 uStarColors[3];
  uniform float uStarFlux[3];
  uniform float uStarAngRad[3];
  uniform float uTempNorm;
  uniform float uDaylight;
  uniform float uTime;
  uniform vec3 uGalacticNorth;
  uniform vec3 uGalacticCenter;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  varying vec3 vDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}

  void main() {
    vec3 d = safeNormalize(vDir, vec3(0.0, 1.0, 0.0));
    float elev = clamp(d.y, 0.0, 1.0);
    // Air-mass optical thickness + dry desert dust turbidity driven by equilibrium temperature
    float airMass = 1.0 / (elev + 0.085);
    float dustLoad = mix(0.48, 1.55, uTempNorm);
    vec3 betaR = vec3(0.0058, 0.0135, 0.0331) * 16.5;
    vec3 betaM = vec3(0.0038, 0.0044, 0.0056) * 19.0 * dustLoad;
    vec3 betaO = vec3(0.0034, 0.0088, 0.0005) * 9.5;

    vec3 viewTransR = exp(-betaR * airMass * 0.42);
    vec3 viewTransM = exp(-betaM * airMass * 0.28);
    vec3 viewTransO = exp(-betaO * airMass * 0.22);

    // Weighted incident stellar spectrum above the horizon shapes the sky tint organically
    vec3 incidentSpec = vec3(0.0);
    float incidentSum = 0.0;
    for (int i = 0; i < 3; i++) {
      vec3 sD = safeNormalize(uStarDirs[i], vec3(0.0, 1.0, 0.0));
      float up = smoothstep(-0.08, 0.25, sD.y);
      float fl = max(0.02, uStarFlux[i]) * up;
      incidentSpec += uStarColors[i] * fl;
      incidentSum += fl;
    }
    vec3 starTint = incidentSum > 1e-4 ? incidentSpec / incidentSum : vec3(0.75, 0.85, 1.0);

    // Physical Rayleigh cobalt-cerulean zenith held across temperate eras; shifts to dusty terracotta-ochre only in scorching Chaotic heat
    vec3 temperateZenith = vec3(0.035, 0.105, 0.30) * mix(vec3(1.0), starTint, 0.36);
    vec3 scorchingZenith = vec3(0.105, 0.065, 0.23);
    vec3 dayZenith = mix(temperateZenith, scorchingZenith, smoothstep(0.55, 0.92, uTempNorm));
    vec3 dayHorizon = mix(
      vec3(0.72, 0.46, 0.30) * mix(vec3(1.0), starTint, 0.42),
      mix(vec3(0.98, 0.46, 0.16), vec3(1.08, 0.72, 0.36), max(0.0, uTempNorm - 0.25) * 1.35),
      clamp(0.55 + uTempNorm * 0.45, 0.0, 1.0)
    );
    vec3 nightZenith = vec3(0.004, 0.005, 0.008);
    vec3 nightHorizon = vec3(0.014, 0.016, 0.022);

    float lightFloor = clamp(0.08 + uDaylight * 0.92, 0.08, 1.0);
    vec3 zenith = mix(nightZenith, dayZenith, lightFloor);
    vec3 horizon = mix(nightHorizon, dayHorizon, lightFloor);
    float rScatter = clamp(1.0 - dot(viewTransR, vec3(0.2, 0.3, 0.5)), 0.0, 1.0);
    vec3 sky = mix(zenith, horizon, safePow(rScatter, 1.55)) * mix(vec3(1.0), viewTransO, lightFloor * 0.58);
    float chiaroscuro = smoothstep(0.18, 0.78, elev);
    sky *= mix(
      vec3(1.0),
      mix(vec3(1.08, 0.80, 0.58), vec3(0.62, 0.76, 1.10), chiaroscuro),
      smoothstep(0.08, 0.38, uDaylight)
    );

    float horizonBand = safePow(1.0 - elev, 3.8);
    float twilightDome = 0.0;
    float g1 = 0.76;
    float g2 = 0.945;

    for (int i = 0; i < 3; i++) {
      vec3 sDir = safeNormalize(uStarDirs[i], vec3(0.0, 1.0, 0.0));
      float starElev = sDir.y;
      float twilight = smoothstep(-0.22, 0.14, starElev);
      float aboveHor = smoothstep(-0.02, 0.05, starElev);
      float cosTheta = clamp(dot(d, sDir), -1.0, 1.0);
      float posCos = max(0.0, cosTheta);

      // Physical spherical-shell Hillaire (2020) LUT transmittance + multi-scattering ambient bounce
      vec3 lutTrans = sampleHillaireTrans(uAtmoTransLut, starElev, 0.02);
      float sunAirMass = 1.0 / (max(0.018, starElev) + 0.09);
      vec3 dustExtinct = exp(-betaM * 0.12 * max(0.0, sunAirMass - 1.0));
      vec3 transmittedSun = uStarColors[i] * lutTrans * dustExtinct;
      vec3 multiScatter = sampleHillaireMs(uAtmoMsLut, starElev, 0.04) * uStarColors[i];
      float lowSun = 1.0 - smoothstep(0.0, 0.34, max(0.0, starElev));
      float weight = clamp(safePow(max(0.02, uStarFlux[i]), 0.45) * 0.82, 0.10, 1.45);
      twilightDome = max(twilightDome, lowSun * twilight * clamp(weight, 0.0, 1.0));

      float rayPhase = 0.75 * (1.0 + cosTheta * cosTheta);
      float hgWide = (1.0 - g1 * g1) / (4.0 * 3.14159265 * safePow(max(0.05, 1.0 + g1 * g1 - 2.0 * g1 * cosTheta), 1.5));
      float hgCore = (1.0 - g2 * g2) / (4.0 * 3.14159265 * safePow(max(0.018, 1.0 + g2 * g2 - 2.0 * g2 * cosTheta), 1.5));

      float mieGlow = hgWide * (0.48 + 0.18 * dustLoad) + hgCore * (0.14 + 0.06 * dustLoad);
      vec3 dustGold = mix(horizon, transmittedSun * vec3(1.42, 1.12, 0.58), 0.74);
      float horizonPerspective = horizonBand * (0.58 + 0.42 * safePow(posCos, 1.55));
      sky += vec3(1.0,0.54,0.29) * dustGold * 0.46 * horizonPerspective * twilight * (0.42 + 0.58 * lowSun) * weight;
      sky += multiScatter * (0.35 + 0.95 * horizonBand) * twilight * weight;
      sky += transmittedSun * vec3(1.24, 1.08, 0.76) * (0.29 * mieGlow + 0.068 * rayPhase * (1.0 - viewTransM.b)) * aboveHor * weight;

      // Exact analytical circular solar disc directly in sky dome (monumental golden-white core framing the Pyramid)
      float angR = clamp(uStarAngRad[i], 0.00105, 0.245);
      float theta = acos(clamp(cosTheta, -1.0, 1.0));
      float aa = max(0.00055, angR * 0.028);
      float discMask = (1.0 - smoothstep(angR - aa, angR + aa, theta)) * smoothstep(-0.025, 0.02, d.y);
      if (discMask > 0.001) {
        float rNorm = clamp(theta / angR, 0.0, 1.0);
        float mu = sqrt(max(0.0, 1.0 - rNorm * rNorm));
        float limb = 1.0 - 0.36 * (1.0 - mu) - 0.18 * (1.0 - mu) * (1.0 - mu);
        // Spectral extinction is strongest along the lowest, dustiest sightline.
        vec3 dustFilter = exp(-vec3(0.0, 0.24, 0.57) * float(i) * dustLoad);
        vec3 discTint = mix(uStarColors[i], transmittedSun, 0.42) * dustFilter;
        vec3 discCol = discTint * (3.2 + 2.2 * mu * mu) * limb;
        sky = mix(sky, discCol, discMask * aboveHor);
      }
      // Two-lobe forward-scattering desert-dust Mie aureole: tight solar crown + broad backlit golden haze behind the Pyramid
      float aureoleWidth = max(0.026, angR * (1.65 + 0.48 * dustLoad));
      float kCorona = exp(-max(0.0, theta - angR) / aureoleWidth) * smoothstep(-0.03, 0.03, d.y) * aboveHor;
      float kBroad = exp(-max(0.0, theta - angR) / max(0.14, angR * 5.2)) * smoothstep(-0.04, 0.05, d.y) * aboveHor;
      vec3 aureole = mix(transmittedSun * vec3(1.36, 1.22, 0.88), vec3(1.94, 1.66, 1.12), 0.48 * lowSun);
      // Sun A crown breaks over the Great Pyramid apex with a tighter golden-white edge.
      float crownBoost = i == 0 ? 1.34 : 1.0;
      sky += aureole * (1.0 - discMask) * 0.38 * (kCorona * (1.28 + 0.38 * dustLoad) + kBroad * 0.54) * clamp(weight, 0.42, 1.50) * crownBoost;
    }

    // Anti-solar Belt of Venus
    float dVenus = (elev - 0.055) * 16.0;
    float venusBand = exp(-(dVenus * dVenus)) * twilightDome * (1.0 - uTempNorm * 0.45);
    sky += vec3(0.28, 0.12, 0.22) * venusBand * 0.55;

    // Authentic IAU J2000 Milky Way band & Sgr A* galactic bulge (real Gaia DR3 stars render via Points mesh)
    float nightFactor = (1.0 - smoothstep(0.04, 0.35, uDaylight)) * smoothstep(0.01, 0.22, d.y);
    if (nightFactor > 0.01) {
      vec3 gN = safeNormalize(uGalacticNorth, vec3(0.0, 1.0, 0.0));
      vec3 gC = safeNormalize(uGalacticCenter, vec3(0.0, 0.0, -1.0));
      float galLat = dot(d, gN);
      float bulge = smoothstep(-0.22, 0.88, dot(d, gC));
      float band = exp(-(galLat * galLat) * (16.5 - 5.5 * bulge));
      float dustRift = 1.0 - 0.56 * exp(-(galLat * galLat) * 95.0) * (0.55 + 0.45 * sin(dot(d, gC) * 14.0 + galLat * 24.0));
      vec3 mwCol = mix(vec3(0.024, 0.044, 0.088), vec3(0.075, 0.064, 0.056), bulge * 0.65);
      sky += mwCol * band * dustRift * (0.68 + 0.72 * bulge) * nightFactor;
    }

    // Match lower hemisphere smoothly to horizon airlight so hills never hit a 50/50 seam
    vec3 lowerHaze = mix(horizon, horizon * 0.42, clamp(-d.y * 2.8, 0.0, 1.0));
    sky = mix(sky, lowerHaze, 1.0 - smoothstep(-0.22, 0.08, d.y));
    gl_FragColor = vec4(sky, 1.0);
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

export const EARTH_SURFACE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = safeNormalize(mat3(modelMatrix) * normal, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const EARTH_SURFACE_FRAGMENT = /* glsl */ `
  uniform float uCityLightsGain;
  uniform sampler2D uDayMap;
  uniform sampler2D uCloudMap;
  uniform sampler2D uCityLightsMap;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  uniform vec3 uSunWorldPos;
  uniform float uSunRadius;
  uniform vec3 uMoonWorldPos;
  uniform float uMoonRadius;
  uniform float uCloudOffset;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_2D}
  ${GLSL_ECLIPSE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}

  float D_GGX(float h, float r) {
    float alpha = r * r;
    float denom = h * h * (alpha - 1.0) + 1.0;
    return alpha / max(1e-4, 3.14159265 * denom * denom);
  }

  void main() {

    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));
    float ndl = dot(N, L);

    vec3 dayAlbedo = texture2D(uDayMap, vUv).rgb;
    float cloudAlpha = texture2D(uCloudMap, vec2(vUv.x - uCloudOffset, vUv.y)).a;
    float cityDensity = texture2D(uCityLightsMap, vUv).r;

    // Tangent basis for projected cloud shadow offset (subtract uCloudOffset to co-rotate with cloud sphere)
    vec3 T = cross(vec3(0.0, 1.0, 0.0), N);
    T = dot(T, T) < 1e-8 ? vec3(1.0, 0.0, 0.0) : normalize(T);
    vec3 B = cross(N, T);
    vec2 shadowUv = vec2(vUv.x - uCloudOffset, vUv.y) + vec2(dot(T, L), dot(B, L)) * 0.0065;
    float cloudShadow = texture2D(uCloudMap, shadowUv).a;

    // Brightness-invariant chromaticity ocean mask + GGX sun-glint with capillary shimmer
    float chromaB = (dayAlbedo.b - max(dayAlbedo.r, dayAlbedo.g) * 0.88) / (dayAlbedo.b + dayAlbedo.g + dayAlbedo.r + 0.025);
    float ocean = smoothstep(0.12, 0.28, chromaB);
    vec3 H = safeNormalize(L + V, N);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float ndh = max(0.0, dot(N, H));
    float grazing = smoothstep(0.14, 0.62, 1.0 - ndv);
    float moonEclipse = computeSphereEclipse(vWorldPos, uSunWorldPos, uSunRadius, uMoonWorldPos, uMoonRadius);
    float sunVis = 1.0 - moonEclipse * 0.92;
    float fresnel = 0.02 + 0.98 * safePow(1.0 - ndv, 5.0);
    float roughness = mix(0.06, 0.14, 0.5 + 0.5 * noise2(vUv * 560.0 + uTime * 0.14));
    float dGgx = D_GGX(ndh, roughness);
    float visibility = 0.25 / max(0.08, ndl + ndv - ndl * ndv);
    float spec = dGgx * visibility * (0.02 + 0.98 * fresnel) * ocean
      * (1.0 - cloudAlpha * 0.88) * max(0.0, ndl) * sunVis;
    float grazingSpec = spec * grazing;
    vec3 sunGlint = vec3(1.18, 1.06, 0.86) * min(grazingSpec, 1.12);

    // Analytical Moon solar-eclipse umbra & penumbra shadow cast onto Earth
    // Soft film-grade day/night terminator + DPR-invariant texel-space sunward continental micro-relief + Hillaire (2020) transmittance
    vec2 topoStep = vec2(dot(T, L), dot(B, L)) * 0.0014;
    vec3 daySunSample = texture2D(uDayMap, vec2(fract(vUv.x + topoStep.x), clamp(vUv.y + topoStep.y, 0.001, 0.999))).rgb;
    float chromaBSun = (daySunSample.b - max(daySunSample.r, daySunSample.g) * 0.88) / (daySunSample.b + daySunSample.g + daySunSample.r + 0.025);
    float oceanSun = smoothstep(0.12, 0.28, chromaBSun);
    float interiorLand = (1.0 - ocean) * (1.0 - oceanSun);
    float landLuma = dot(dayAlbedo, vec3(0.299, 0.587, 0.114));
    float landLumaSun = dot(daySunSample, vec3(0.299, 0.587, 0.114));
    float topoBump = clamp(1.0 + (landLuma - landLumaSun) * 2.6 * interiorLand, 0.78, 1.24);
    float dayMask = smoothstep(-0.16, 0.20, ndl);
    float direct = max(0.0, ndl) * topoBump * (1.0 - cloudShadow * 0.62) * sunVis;
    vec3 sunTrans = sampleHillaireTrans(uAtmoTransLut, ndl, 0.03);
    vec3 atmoMsBounce = sampleHillaireMs(uAtmoMsLut, ndl, 0.04);
    float dTw = (ndl - 0.01) * 5.2;
    float twilight = exp(-(dTw * dTw));
    vec3 sunsetTint = mix(vec3(1.24, 0.42, 0.14), sunTrans * vec3(1.62, 0.86, 0.42), 0.58) * twilight * 0.44 * sunVis;
    sunGlint *= sunVis * mix(vec3(1.0), sunTrans, 0.45);
    // Faint warm corona-like amber tint along eclipse penumbra rim
    float eclipseRim = smoothstep(0.05, 0.45, moonEclipse) * (1.0 - smoothstep(0.65, 1.0, moonEclipse));
    vec3 eclipseAmber = vec3(0.42, 0.20, 0.08) * eclipseRim * max(0.0, ndl) * 0.35;

    // Crisp dark night earthshine + Hillaire multi-scattering sky-fill + sculpted continental albedo contrast + metropolitan HDR city glow
    float landMicro = 0.88 + 0.24 * noise2(vUv * vec2(520.0, 260.0));
    vec3 landGraded = pow(max(dayAlbedo, vec3(1e-4)), vec3(1.10)) * 1.06 * landMicro;
    vec3 sharpenedAlbedo = mix(landGraded, dayAlbedo * vec3(0.76, 1.04, 1.40), ocean * 0.74);
    vec3 dayLit =
      sharpenedAlbedo * (direct * mix(vec3(1.0), sunTrans, 0.26) * 1.40 + (0.065 * dayMask + atmoMsBounce * 1.55) * sunVis) +
      sunsetTint * dayAlbedo +
      sunGlint * 1.30 +
      eclipseAmber * dayAlbedo;
    vec3 nightAmbient = dayAlbedo * vec3(0.014, 0.024, 0.052);
    float nightMask = 1.0 - smoothstep(-0.14, 0.05, ndl);
    float metroPoints = safePow(clamp(cityDensity, 0.0, 1.0), 2.4) * smoothstep(0.42, 0.88, noise2(vUv * 460.0));
    vec3 cityGlow = vec3(2.85, 1.55, 0.42) * metroPoints * nightMask * (1.0 - ocean) * (1.0 - cloudAlpha * 0.72);

    // Restrained polar auroral oval (~68°-74° latitude, ISS photography scale — zero hemispheric neon blob)
    float absLat = abs(vUv.y * 2.0 - 1.0);
    float dOval = (absLat - 0.77) * 32.0;
    float oval = exp(-(dOval * dOval));
    float breakup = smoothstep(0.32, 0.78, noise2(vec2(vUv.x * 16.0, uTime * 0.12)));
    float curtain = 0.5 + 0.5 * sin(vUv.x * 48.0 + uTime * 0.45) * cos(vUv.x * 19.0 - uTime * 0.30);
    vec3 auroraCol = mix(vec3(0.10, 0.56, 0.30), vec3(0.32, 0.14, 0.48), curtain * 0.5) * oval * breakup * nightMask * smoothstep(0.15, 0.75, curtain) * 0.14;

    vec3 col = mix(nightAmbient, dayLit, dayMask) + cityGlow * uCityLightsGain + auroraCol;
    // Dual-band NASA ISS Rayleigh cobalt veil + crisp cyan-white Mie horizon crown
    float rim = safePow(1.0 - ndv, 3.6) * smoothstep(-0.26, 0.34, ndl);
    float rimCrown = safePow(1.0 - ndv, 7.5) * smoothstep(-0.20, 0.38, ndl);
    float warmTerminator = smoothstep(-0.12, 0.16, ndl) * (1.0 - smoothstep(0.16, 0.42, ndl));
    col += mix(vec3(0.22, 0.64, 1.52), vec3(1.08, 0.38, 0.12), warmTerminator * 0.42) * rim
      + vec3(0.72, 0.92, 1.32) * rimCrown * 0.72;

    gl_FragColor = vec4(col, 1.0);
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

export const SATURN_SURFACE_VERTEX = /* glsl */ `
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

export const SATURN_SURFACE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uRingTex;
  uniform vec3 uSunWorldPos;
  uniform vec3 uPlanetCenter;
  uniform vec3 uRingNormal;
  uniform float uRingInnerR;
  uniform float uRingOuterR;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float ndl = max(0.0, dot(N, L));
    float ndv = clamp(dot(N, V), 0.0, 1.0);

    // Analytical ray-plane intersection from surface toward Sun through Saturn's rings
    float denom = dot(L, safeNormalize(uRingNormal, vec3(0.0, 1.0, 0.0)));
    float ringLit = 1.0;
    if (abs(denom) > 1e-4) {
      float t = dot(uPlanetCenter - vWorldPos, safeNormalize(uRingNormal, vec3(0.0, 1.0, 0.0))) / denom;
      if (t > 0.0) {
        float r = length((vWorldPos + L * t) - uPlanetCenter);
        if (r >= uRingInnerR && r <= uRingOuterR) {
          float ru = (r - uRingInnerR) / max(1e-5, uRingOuterR - uRingInnerR);
          float ringAlpha = texture2D(uRingTex, vec2(ru, 0.5)).a;
          ringLit = 1.0 - ringAlpha * 0.88;
        }
      }
    }

    vec3 albedo = texture2D(uMap, vUv).rgb;
    albedo = pow(max(albedo, vec3(1e-4)), vec3(1.10)) * 1.12;
    // Lommel-Seeliger atmospheric cloud scatter + tight golden-blue limb haze (zero flat face wash)
    float ls = ndl > 0.0 ? (2.0 * ndl) / (ndl + max(0.05, ndv)) : 0.0;
    float limbDiff = mix(ndl, ls, 0.34);
    float limbHaze = safePow(1.0 - ndv, 4.4) * smoothstep(-0.15, 0.35, ndl);
    float ambient = 0.018;
    vec3 col = albedo * (ambient + limbDiff * ringLit * 1.24) + vec3(0.38, 0.50, 0.68) * limbHaze * 0.24;
    gl_FragColor = vec4(col, 1.0);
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

export const SURFACE_CLOUDS_VERTEX = /* glsl */ `
  varying vec3 vDir;
  ${GLSL_SAFE_MATH}
  void main() {
    vDir = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SURFACE_CLOUDS_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform sampler2D uCloudTex;
  uniform vec3 uStarDirs[3];
  uniform vec3 uStarColors[3];
  uniform float uStarFlux[3];
  uniform float uTempNorm;
  uniform float uDaylight;
  varying vec3 vDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 d = safeNormalize(vDir, vec3(0.0, 1.0, 0.0));
    if (d.y < 0.02) discard;

    // Curved spherical-shell cloud mapping + dual-layer volumetric self-shadowing (cumulus deck + high cirrus)
    float invDen = 1.0 / (d.y + 0.14);
    float wind = uTime * 0.008;
    vec2 baseUv = d.xz * invDen * 0.14 + vec2(wind, wind * 0.32);

    float densityLow = 0.0;
    float sunDensity = 0.0;
    // 4-step cloud slab thickness & sun-direction Beer-Powder occlusion using pre-baked multi-octave cloud map
    for (int s = 0; s < 4; s++) {
      float fs = float(s) / 3.0;
      vec2 layerUv = baseUv + d.xz * (fs * 0.028 * invDen) + vec2(fs * 0.03, -fs * 0.02);
      float texSample = texture2D(uCloudTex, layerUv).a;
      float domeShape = 1.0 - abs(fs * 2.0 - 1.0) * 0.35;
      densityLow += smoothstep(0.22, 0.82, texSample) * domeShape * 0.28;
    }

    // High-altitude icy cirrus wisps
    vec2 cirrusUv = d.xz * invDen * 0.085 - vec2(wind * 0.55, -wind * 0.25);
    float cirrus = smoothstep(0.38, 0.88, texture2D(uCloudTex, cirrusUv * vec2(1.4, 0.65)).a) * 0.42;

    float sunClear = 1.0;
    for (int s = 0; s < 3; s++) {
      vec3 sD = safeNormalize(uStarDirs[s], vec3(0.0, 1.0, 0.0));
      if (sD.y > -0.02) {
        sunClear *= 1.0 - smoothstep(0.982, 0.9965, dot(d, sD));
      }
    }
    float coverScale = mix(0.65, 1.02, smoothstep(0.15, 0.55, uTempNorm)) * (1.0 - 0.55 * smoothstep(0.68, 1.0, uTempNorm));
    float totalAlpha = clamp((densityLow * coverScale + cirrus * 0.62) * smoothstep(0.03, 0.22, d.y) * 0.46 * sunClear, 0.0, 0.36);
    if (totalAlpha < 0.008) discard;

    // Multi-sun self-shadowing offset along highest-weight star direction + 3-sun Beer-Powder scattering
    vec3 primarySun = safeNormalize(uStarDirs[0] * uStarFlux[0] + uStarDirs[1] * uStarFlux[1] + uStarDirs[2] * uStarFlux[2], vec3(0.2, 0.6, -0.7));
    sunDensity = smoothstep(0.22, 0.82, texture2D(uCloudTex, baseUv + primarySun.xz * 0.018).a) * coverScale;
    float lightDepth = exp(-sunDensity * 1.45) * (0.42 + 0.58 * (1.0 - exp(-densityLow * 2.2)));

    vec3 cloudAmb = mix(vec3(0.014, 0.024, 0.044), vec3(0.14, 0.21, 0.32), uDaylight);
    vec3 cloudLit = cloudAmb * (0.45 + 0.55 * lightDepth);

    for (int i = 0; i < 3; i++) {
      vec3 sDir = safeNormalize(uStarDirs[i], vec3(0.0, 1.0, 0.0));
      float above = smoothstep(-0.08, 0.08, sDir.y);
      float lowSun = 1.0 - smoothstep(0.0, 0.34, max(0.0, sDir.y));
      vec3 sunCol = mix(uStarColors[i], vec3(1.0, 0.46, 0.18), lowSun * 0.62);
      float cosT = clamp(dot(d, sDir), -1.0, 1.0);
      float hgFwd = 0.22 / safePow(max(0.08, 1.42 - 1.24 * cosT), 1.5);
      float silverRim = safePow(max(0.0, cosT), 10.0) * 0.42 * (1.0 - lightDepth * 0.45);
      float w = clamp(safePow(max(0.02, uStarFlux[i]), 0.46) * 0.48, 0.05, 1.05);
      cloudLit += sunCol * (0.36 * lightDepth + 0.55 * hgFwd + silverRim) * above * w;
    }
    cloudLit = mix(cloudLit, cloudLit * vec3(1.12, 0.82, 0.68), max(0.0, uTempNorm - 0.55) * 1.4);
    gl_FragColor = vec4(cloudLit, totalAlpha);
  }
`;

export const PLANET_BESPOKE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;

  void main() {
    vUv = uv;
    vLocalPos = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PLANET_BESPOKE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uNormalMap;
  uniform float uHasNormalMap;
  uniform vec3 uSunWorldPos;
  uniform float uSunRadius;
  uniform vec3 uShadowMoonPos;
  uniform float uShadowMoonRadius;
  uniform float uTime;
  // uPlanetKind: 0 = Mars, 1 = Venus, 2 = Jupiter, 3 = Uranus, 4 = Neptune, 5 = Mercury, 6 = Pluto
  uniform float uPlanetKind;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_2D}
  ${GLSL_ECLIPSE_MATH}
  ${GLSL_HAPKE_REGOLITH}

  void main() {
    vec3 geomN = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 N = geomN;
    if (uHasNormalMap > 0.5) {
      vec3 mapN = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
      vec3 poleAxis = abs(geomN.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 T = safeNormalize(cross(poleAxis, geomN), vec3(1.0, 0.0, 0.0));
      vec3 B = cross(geomN, T);
      N = safeNormalize(geomN + (T * mapN.x + B * mapN.y) * 0.46, geomN);
    }
    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float rawGeomNdl = dot(geomN, L);
    float terminator = (uPlanetKind >= 0.5 && uPlanetKind < 4.5)
      ? smoothstep(-0.14, 0.16, rawGeomNdl)
      : smoothstep(-0.08, 0.08, rawGeomNdl);
    float ndv = clamp(dot(geomN, V), 0.0, 1.0);
    float lat = clamp(vLocalPos.y, -1.0, 1.0);

    vec2 uvSample = vUv;
    vec3 albedo = texture2D(uMap, uvSample).rgb;
    vec3 rimCol = vec3(0.2);
    float rimPow = 3.5;
    float rimStrength = 0.25;
    float scatterMix = 0.25;

    if (uPlanetKind < 0.5) {
      // Mars: iron-oxide plains + seasonal CO2/H2O polar caps + thin suspended dust rim
      float polarWarp = 0.875 + 0.032 * noise2(vec2(vLocalPos.x * 5.0, vLocalPos.z * 5.0));
      float polarCap = smoothstep(polarWarp, polarWarp + 0.045, abs(lat));
      float dustDrift = fbm2(vUv * vec2(12.0, 6.0) + vec2(uTime * 0.008, 0.0));
      albedo = mix(albedo, vec3(0.84, 0.55, 0.34), 0.14 * dustDrift);
      albedo = mix(albedo, vec3(0.95, 0.94, 0.91), polarCap * 0.88);
      rimCol = vec3(0.92, 0.54, 0.32);
      rimPow = 3.6;
      rimStrength = 0.42;
      scatterMix = 0.18;
    } else if (uPlanetKind < 1.5) {
      // Venus: dense super-rotating Y-wave sulfuric-acid cloud decks (RepeatWrapping, no fract() mip seam)
      float shear = 0.018 * sin(lat * 6.0 + uTime * 0.06) + 0.035 * fbm2(vUv * vec2(6.0, 4.0) + vec2(-uTime * 0.025, 0.0));
      vec3 cloudBase = texture2D(uMap, vec2(vUv.x - uTime * 0.004 + shear, vUv.y)).rgb;
      float band = 0.5 + 0.5 * sin(lat * 10.0 + fbm2(vUv * 8.0) * 2.2);
      albedo = mix(cloudBase, vec3(0.92, 0.82, 0.60), 0.18 * band);
      rimCol = vec3(0.96, 0.86, 0.64);
      rimPow = 2.8;
      rimStrength = 0.58;
      scatterMix = 0.48;
    } else if (uPlanetKind < 2.5) {
      // Live Jupiter: counter-rotating zonal jet streams, swirling Great Red Spot anticyclone & Juno polar auroral ovals
      float jetSpeed = sin(lat * 22.0) * 0.016 + sin(lat * 44.0) * 0.005;
      float eddy = fbm2(vec2(vUv.x * 14.0 + uTime * 0.022 * sign(sin(lat * 22.0)), vUv.y * 10.0)) - 0.5;
      vec2 jUv = vec2(vUv.x + jetSpeed * uTime * 0.14 + eddy * 0.012, vUv.y + eddy * 0.004);
      // Swirling anticyclonic Great Red Spot vortex at ~22°S (vUv.y ~ 0.37)
      vec2 grsDelta = vec2(fract(vUv.x - 0.58 + 0.5) - 0.5, (vUv.y - 0.37) * 1.85);
      float grsR = length(grsDelta);
      float grsSwirl = exp(-(grsR * grsR) * 240.0);
      float swAng = grsSwirl * (1.25 + 0.35 * sin(uTime * 0.45));
      vec2 rotD = vec2(
        grsDelta.x * cos(swAng) - grsDelta.y * sin(swAng),
        grsDelta.x * sin(swAng) + grsDelta.y * cos(swAng)
      );
      jUv += (rotD - grsDelta) * vec2(0.55, 0.28) * grsSwirl;
      albedo = texture2D(uMap, jUv).rgb;
      float grsLat = (lat + 0.37) / 0.11;
      float grsBand = exp(-(grsLat * grsLat)) * smoothstep(0.52, 0.86, fbm2(jUv * vec2(18.0, 10.0) + vec2(uTime * 0.015, 0.0)));
      albedo = mix(albedo, vec3(0.88, 0.36, 0.20), clamp(0.24 * grsBand + 0.32 * grsSwirl, 0.0, 0.46));
      // NASA Juno Perijove high-frequency Kelvin-Helmholtz shear micro-filaments
      float fineJet = fbm2(vec2(jUv.x * 46.0 + eddy * 3.2, jUv.y * 110.0)) - 0.5;
      float microFil = fbm2(vec2(jUv.x * 92.0 - eddy * 4.5, jUv.y * 220.0)) - 0.5;
      albedo *= clamp(1.0 + fineJet * 0.18 + microFil * 0.10, 0.80, 1.24);
      N = safeNormalize(N + vec3(0.0, fineJet * 0.08 + microFil * 0.05, 0.0), N);
      // Shimmering Juno/JWST UV-cyan polar auroral ovals (emissive across both day and nightside!)
      float polarLat = (abs(lat) - 0.88) / 0.045;
      float polarOval = exp(-(polarLat * polarLat));
      float aurWave = 0.55 + 0.45 * sin(vUv.x * 37.699 + uTime * 1.4 + fbm2(vec2(vUv.x * 8.0, uTime * 0.25)) * 4.5);
      albedo += vec3(0.22, 0.58, 1.05) * polarOval * aurWave * 0.36;
      rimCol = vec3(0.92, 0.78, 0.60);
      rimPow = 4.0;
      rimStrength = 0.24;
      scatterMix = 0.24;
    } else if (uPlanetKind < 3.5) {
      // Uranus: hazy cryogenic cyan-aquamarine methane stratosphere
      float subtleBand = 0.5 + 0.5 * cos(lat * 11.0);
      albedo = mix(albedo, vec3(0.56, 0.86, 0.90), 0.16 * subtleBand);
      rimCol = vec3(0.58, 0.92, 0.98);
      rimPow = 2.9;
      rimStrength = 0.52;
      scatterMix = 0.46;
    } else if (uPlanetKind < 4.5) {
      // Neptune: deep azure methane atmosphere + bright high-altitude cirrus wisps
      float cirrusBand = smoothstep(0.66, 0.88, fbm2(vUv * vec2(14.0, 7.0) + vec2(uTime * 0.02, 0.0)));
      albedo = mix(albedo, vec3(0.82, 0.92, 1.0), 0.34 * cirrusBand * (1.0 - abs(lat)));
      rimCol = vec3(0.32, 0.58, 1.0);
      rimPow = 3.0;
      rimStrength = 0.55;
      scatterMix = 0.44;
    } else if (uPlanetKind < 5.5) {
      // Mercury: airless silicate cratered regolith (Hapke opposition surge, zero atmospheric rim)
      float regGrain = fbm2(vUv * vec2(26.0, 13.0));
      albedo *= 0.90 + 0.20 * regGrain;
      rimCol = vec3(0.0);
      rimPow = 4.0;
      rimStrength = 0.0;
      scatterMix = 0.62;
    } else {
      // Pluto: New Horizons tholin plains + N2/CH4 Tombaugh Regio frost sheen + tenuous blue N2 haze
      float frostMask = smoothstep(0.56, 0.82, dot(albedo, vec3(0.299, 0.587, 0.114)));
      vec3 H = safeNormalize(L + V, N);
      float frostNdl = max(0.0, dot(N, L)) * terminator;
      float frostSpec = safePow(max(0.0, dot(N, H)), 38.0) * frostMask * smoothstep(0.02, 0.25, frostNdl);
      albedo += vec3(0.32, 0.35, 0.40) * frostSpec;
      rimCol = vec3(0.42, 0.68, 1.02);
      rimPow = 3.8;
      rimStrength = 0.34;
      scatterMix = 0.54;
    }

    float ndl = max(0.0, dot(N, L)) * terminator;
    albedo = pow(max(albedo, vec3(1e-4)), vec3(1.12)) * 1.14;
    float ls = ndl > 0.0 ? (2.0 * ndl) / (ndl + max(0.05, ndv)) : 0.0;
    float lit = mix(ndl, ls, scatterMix * 0.72);
    if (uPlanetKind > 4.5) {
      float b0 = uPlanetKind < 5.5 ? 0.68 : 0.52;
      float hParam = uPlanetKind < 5.5 ? 0.075 : 0.095;
      float shoe = hapkeOppositionSurge(dot(L, V), b0, hParam);
      lit *= 1.0 + 0.34 * shoe;
    }
    float limbHaze = safePow(1.0 - ndv, rimPow + 0.8) * smoothstep(-0.18, 0.38, ndl);
    float moonTransitShadow = uShadowMoonRadius > 0.0
      ? computeSphereEclipse(vWorldPos, uSunWorldPos, uSunRadius, uShadowMoonPos, uShadowMoonRadius)
      : 0.0;
    float ambient = 0.018;
    vec3 col = albedo * (ambient + lit * (1.0 - moonTransitShadow * 0.90) * 1.22) + rimCol * limbHaze * (rimStrength * 0.68) * (1.0 - moonTransitShadow * 0.7);
    if (uPlanetKind > 1.5 && uPlanetKind < 2.5) {
      float twilightT = (rawGeomNdl - 0.01) / 0.14;
      float twilight = exp(-(twilightT * twilightT));
      col += albedo * vec3(0.42, 0.18, 0.05) * twilight * (1.0 - moonTransitShadow * 0.85);
    }
    gl_FragColor = vec4(col, 1.0);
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
