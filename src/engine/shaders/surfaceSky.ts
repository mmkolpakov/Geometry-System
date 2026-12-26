/**
 * Act 03 Trisolaris ground-level sky dome (Hillaire 2020 spherical-shell LUT + 3-sun Mie/Rayleigh)
 * and dual-layer volumetric surface clouds shaders.
 */

import { GLSL_SAFE_MATH } from "./common";
import { GLSL_HILLAIRE_ATMO_LUT } from "./planetAtmoRings";

export const SURFACE_SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  ${GLSL_SAFE_MATH}
  void main() {
    vDir = safeNormalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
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
        // Physical Eddington solar limb-darkening + warm amber chromospheric edge blending seamlessly into Mie corona
        float limb = 0.56 + 0.44 * safePow(mu, 0.58);
        // Spectral extinction is strongest along the lowest, dustiest sightline.
        vec3 dustFilter = exp(-vec3(0.0, 0.24, 0.57) * float(i) * dustLoad);
        vec3 discTint = mix(uStarColors[i], transmittedSun, 0.44) * dustFilter;
        vec3 limbGrad = mix(discTint * vec3(1.22, 0.62, 0.24), discTint * vec3(1.05, 1.01, 0.96), smoothstep(0.0, 0.82, mu));
        vec3 discCol = max(sky * 0.96, limbGrad * (1.42 + 2.35 * mu * mu) * limb);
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
