/**
 * Stellar photosphere, corona, Gaia PSF starfield, radio wave shell, and gravitational potential well shaders.
 */

import * as THREE from "three";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { GLSL_FBM_3D, GLSL_SAFE_MATH } from "./common";
import { registerShaderSpec } from "./materialRegistry";

const WAVE_SHELL_NEAR_CAM_FADE = [2.4, 8.2] as const;
const WAVE_SHELL_ALPHA_CAP = 0.28;

export const GAIA_STAR_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpikeGain;
  varying float vDoppler;
  uniform float uPixelRatio;
  uniform float uScale;
  uniform float uRelBeta;
  uniform vec3 uRelDir;

  void main() {
    vColor = aColor;
    vec3 starPos = position;
    float doppler = 1.0;
    float beta = clamp(uRelBeta, 0.0, 0.94);
    if (beta > 0.001) {
      float rad = length(starPos);
      if (rad > 1e-4) {
        vec3 d = starPos / rad;
        vec3 vHat = normalize(length(uRelDir) > 1e-4 ? uRelDir : vec3(1.0, 0.0, 0.0));
        float cosT = clamp(dot(d, vHat), -1.0, 1.0);
        float invGamma = sqrt(max(1e-5, 1.0 - beta * beta));
        float denom = max(1e-4, 1.0 + beta * cosT);
        vec3 dPerp = d - cosT * vHat;
        vec3 dPrime = normalize(((cosT + beta) * vHat + invGamma * dPerp) / denom);
        starPos = dPrime * rad;
        doppler = clamp(denom / invGamma, 0.25, 3.8);
      }
    }
    vDoppler = doppler;
    vec4 mvPos = modelViewMatrix * vec4(starPos, 1.0);
    float dist = max(1.5, -mvPos.z);
    float px = max(1.0, uPixelRatio);
    float ptSize = aSize * uScale * px * (82.0 / pow(dist, 0.80));
    gl_PointSize = clamp(ptSize, 0.9 * px, 9.0 * px);
    vSpikeGain = smoothstep(4.2 * px, 8.2 * px, gl_PointSize);
    float beamBoost = mix(1.0, clamp(pow(doppler, 0.65), 0.42, 1.55), step(0.001, beta));
    vAlpha = clamp((1.35 / pow(dist * 0.015 + 1.0, 0.42)) * beamBoost, 0.20, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const GAIA_STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpikeGain;
  varying float vDoppler;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;
    float r = sqrt(r2);
    float gaussian = exp(-10.5 * r2);
    // Moffat-Airy PSF: sharp diffraction-limited Gaussian core + power-law optical halo
    float core = exp(-28.0 * r2);
    float halo = pow(1.0 + 8.0 * r2, -2.5);
    float edgeTaper = 1.0 - smoothstep(0.55, 1.0, r);
    // JWST 6-spike hexagonal Fraunhofer diffraction PSF (0 deg, 60 deg, 120 deg axes);
    // skipped entirely for sub-threshold points so faint stars pay zero spike ALU cost
    float diffraction = 0.0;
    if (vSpikeGain >= 0.01) {
      vec2 a60 = vec2(0.5, 0.8660254);
      vec2 a120 = vec2(-0.5, 0.8660254);
      float s0 = exp(-abs(p.y) * 18.0) * exp(-abs(p.x) * 3.8);
      float s60 = exp(-abs(dot(p, vec2(-a60.y, a60.x))) * 18.0) * exp(-abs(dot(p, a60)) * 3.8);
      float s120 = exp(-abs(dot(p, vec2(-a120.y, a120.x))) * 18.0) * exp(-abs(dot(p, a120)) * 3.8);
      diffraction = (s0 + s60 + s120) * 0.125 * vSpikeGain;
    }
    float intensity = (0.72 * gaussian + 0.20 * core + 0.08 * halo + diffraction) * edgeTaper;

    vec3 starTint = vColor;
    if (abs(vDoppler - 1.0) > 0.015) {
      float blueAmt = clamp((vDoppler - 1.0) * 0.72, 0.0, 0.88);
      float redAmt = clamp((1.0 - vDoppler) * 1.15, 0.0, 0.88);
      starTint = mix(starTint, vec3(0.52, 0.76, 1.38), blueAmt);
      starTint = mix(starTint, vec3(1.22, 0.42, 0.16), redAmt);
    }
    vec3 col = mix(starTint, vec3(1.0), core * 0.48) * intensity * 1.14;
    gl_FragColor = vec4(col, clamp(intensity * vAlpha, 0.0, 1.0));
  }
`;

export const STAR_SURFACE_VERTEX = /* glsl */ `
  uniform float uRupture;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    vec3 nrm = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    vLocalPos = nrm;
    vec3 displaced = position;
    if (uRupture > 0.001) {
      float cr = fbm(nrm * 4.2);
      float alignment = clamp(nrm.x, -1.0, 1.0);
      float waveBias = 0.72 + 0.28 * alignment;
      float localFrac = smoothstep(0.0, 0.55, uRupture * waveBias * 1.32);
      float jetAxis = exp(-abs(nrm.y) * 2.8) * smoothstep(-0.25, 0.92, alignment);
      vec3 pushDir = safeNormalize(nrm * 0.78 + vec3(0.22, 0.0, 0.0), nrm);
      float swell = localFrac * (0.26 + 0.48 * cr + 0.42 * jetAxis);
      displaced = position + pushDir * (length(position) * swell);
    }
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const STAR_SURFACE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform sampler2D uSunMap;
  uniform float uHasSunMap;
  uniform float uRupture;
  uniform float uCoreHeat;
  uniform float uLimbLinear;
  uniform float uGranSharp;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  // Zero-loop analytical domain-warped solar granulation (~15x fewer ALU ops than 3x3x3 Worley)
  void main() {
    float mu = clamp(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0))), 0.0, 1.0);
    // Rigid Carrington rotation with subtle bounded convective turnover (prevents secular shear striping)
    float lat = clamp(vLocalPos.y, -1.0, 1.0);
    float ang = uTime * 0.095 + 0.14 * sin(uTime * 0.06) * (1.0 - lat * lat);
    float ca = cos(ang);
    float sa = sin(ang);
    vec3 pRot = vec3(
      vLocalPos.x * ca - vLocalPos.z * sa,
      vLocalPos.y,
      vLocalPos.x * sa + vLocalPos.z * ca
    );

    // Analytical domain-warped granulation ridges + supergranulation cells
    vec3 boil = vec3(0.0, uTime * 0.04, 0.0) + 0.16 * sin(vec3(uTime * 0.11, -uTime * 0.09, uTime * 0.07));
    vec3 warp = vec3(
      fbm(pRot * 5.2 + boil * 0.35),
      fbm(pRot * 5.2 - boil * 0.28 + vec3(3.1, 1.7, 4.9)),
      0.0
    );
    float cellRaw = fbm(pRot * 14.0 + warp * 0.65 + boil * 0.6);
    float ridge = 1.0 - abs(cellRaw * 2.0 - 1.0);
    float granuleDome = mix(smoothstep(0.18, 0.86, ridge), smoothstep(0.30, 0.74, ridge), uGranSharp);
    float fineRaw = fbm(pRot * 28.0 - warp * 0.45 - boil * 1.1);
    float intergranular = mix(smoothstep(0.22, 0.78, fineRaw), smoothstep(0.34, 0.70, fineRaw), uGranSharp);
    float superGran = warp.x;
    float conv = mix(0.56, 1.22, granuleDome * 0.62 + superGran * 0.30);
    conv *= 0.84 + 0.26 * intergranular;

    // NASA SDO/HMI continuum map (6173 A) with true sunspots & pores
    float hmiSample = 0.78;
    if (uHasSunMap > 0.5) {
      float u = atan(pRot.z, pRot.x) / (2.0 * 3.14159265) + 0.5;
      float v = asin(clamp(pRot.y, -0.9999, 0.9999)) / 3.14159265 + 0.5;
      hmiSample = texture2D(uSunMap, vec2(u, v)).r;
    }

    // Spörer-belt bipolar active regions (restricted cleanly to +/-5..35 deg latitude)
    float dLat = (abs(lat) - 0.34) / 0.22;
    float sporerBand = exp(-(dLat * dLat));
    float spotNoise = fbm(pRot * 4.4 + vec3(1.4, 0.5, -1.1));
    float hmiDark = 1.0 - smoothstep(0.26, 0.70, hmiSample);
    float activeMask = clamp(max(spotNoise * sporerBand, hmiDark * 0.95), 0.0, 1.0);
    float umbra = smoothstep(0.68, 0.83, activeMask);
    float penumbra = smoothstep(0.54, 0.70, activeMask) * (1.0 - umbra);
    // Limb-peaking faculae around active regions (max at mu ~ 0.25..0.55)
    float facLimbWeight = smoothstep(0.08, 0.26, mu) * (1.0 - smoothstep(0.46, 0.82, mu));
    float faculae = smoothstep(0.42, 0.62, activeMask) * (1.0 - umbra - 0.5 * penumbra) * facLimbWeight;

    float photosphereMod = conv * (1.0 - 0.82 * umbra - 0.42 * penumbra) + faculae * 0.18;

    // Separate physical T_eff from display chromaticity: G/K stars render rich golden-orange without white washout
    float oneMinusMu = 1.0 - mu;
    // Eddington-style photospheric limb darkening with a smooth warm amber falloff at the edge.
    float limbPow = pow(0.06 + 0.94 * mu, 1.18);
    float limbLinear = 1.0 - 0.62 * oneMinusMu;
    float limb = mix(limbPow, limbLinear, uLimbLinear);
    float granule = mix(0.56, 1.24, granuleDome) * (0.86 + 0.24 * intergranular);

    vec3 spec = clamp(uColor, vec3(0.04), vec3(1.0));
    float solarWarmth = 1.0 - smoothstep(0.93, 0.995, spec.b);
    vec3 warmLane = vec3(0.46, 0.12, 0.015);
    vec3 warmMid = vec3(1.16, 0.54, 0.11);
    vec3 warmGran = vec3(1.66, 0.96, 0.30);
    vec3 warmPeak = vec3(2.45, 1.82, 0.88);
    vec3 warmLimb = vec3(0.98, 0.24, 0.025);

    vec3 solarDisk = mix(warmMid, warmGran, smoothstep(0.28, 0.82, granuleDome));
    solarDisk = mix(solarDisk, warmPeak, smoothstep(0.76, 1.0, granuleDome) * 0.62 * mu);
    solarDisk = mix(warmLimb, solarDisk, smoothstep(0.44, 0.92, mu));

    vec3 hotDisk = mix(pow(spec, vec3(0.90, 1.25, 1.70)), spec * 1.18, smoothstep(0.08, 0.82, mu));
    vec3 laneCol = mix(pow(spec, vec3(0.95, 1.38, 1.95)) * 0.68, warmLane, solarWarmth);
    vec3 domeHdr = mix(hotDisk * 1.12, solarDisk, solarWarmth);
    vec3 umbraHdr = mix(pow(spec, vec3(1.0, 1.55, 2.2)) * 0.22, vec3(0.14, 0.018, 0.002), solarWarmth);

    float modMask = clamp((photosphereMod - 0.50) / 0.58, 0.0, 1.0);
    vec3 col = mix(laneCol, domeHdr * granule, modMask);
    col = mix(col, umbraHdr, umbra * 0.92 + penumbra * 0.36);
    col *= limb;
    // Controlled golden photospheric core radiance (feeds bloom on bright convective crests without flat white blowout)
    col += vec3(0.28, 0.18, 0.06) * pow(mu, 3.0) * solarWarmth * (1.0 - umbra * 0.85);
    vec3 facCol = mix(spec * 1.22, vec3(1.42, 0.92, 0.36), solarWarmth);
    col += facCol * faculae * 0.45 * smoothstep(0.08, 0.62, mu);

    // Fiery golden-orange chromospheric limb rim (blends photosphere smoothly into K-corona)
    float rim = pow(oneMinusMu, 3.6);
    vec3 chromo = mix(spec * 1.65, vec3(1.68, 0.46, 0.06), solarWarmth);
    col += chromo * rim * 0.62;

    // Core-outward relativistic photoid disruption cracks (>50,000 K X-ray/UV breakout)
    if (uRupture > 0.001) {
      float axisBias = 0.72 + 0.28 * clamp(vLocalPos.x, -1.0, 1.0);
      float locRupt = clamp(uRupture * axisBias * 1.28, 0.0, 1.0);
      float fissureRaw = 1.0 - abs(fbm(pRot * 5.6 + vec3(0.0, locRupt * 0.4, 0.0)) * 2.0 - 1.0);
      float secondaryCrack = 1.0 - abs(fbm(pRot * 11.2 - vec3(locRupt * 0.3, 0.0, 0.0)) * 2.0 - 1.0);
      float fissure = max(fissureRaw, secondaryCrack * 0.82);
      // Preserve fractured photospheric plates between incandescent blue-white breakout fissures (zero flat #FFF washout)
      float crustBreak = smoothstep(mix(0.90, 0.44, locRupt), mix(0.98, 0.72, locRupt), fissure);
      float fissureCore = smoothstep(mix(0.95, 0.62, locRupt), mix(0.995, 0.86, locRupt), fissure);
      float ruptWeight = smoothstep(0.03, 0.32, locRupt);
      vec3 cooledPlate = col * mix(1.0, 0.34, ruptWeight * 0.85) + vec3(0.45, 0.14, 0.02) * ruptWeight * 0.45;
      vec3 amberSeam = vec3(1.85, 0.82, 0.24) * (1.0 + uCoreHeat * 0.65);
      vec3 uvBreakout = vec3(2.3, 3.1, 4.8) * (1.0 + uCoreHeat * 0.75);
      col = mix(cooledPlate, amberSeam, crustBreak * ruptWeight);
      col = mix(col, uvBreakout, fissureCore * ruptWeight);
      col += vec3(0.18, 0.34, 0.68) * uCoreHeat * (0.25 + 0.75 * crustBreak) * (0.55 + 0.45 * axisBias);
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const STAR_CORONA_SHELL_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vLocalPos = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const STAR_CORONA_SHELL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uCoronaEdgeExp;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    // ndv vanishes at the shell silhouette and increases toward the photosphere.
    float edgePow = safePow(smoothstep(0.0, 0.72, ndv), 1.85);
    float edgeCore = exp(-max(0.0, 0.78 - ndv) * 4.4);
    float edgeFade = mix(edgePow, edgeCore, uCoronaEdgeExp);
    float band = edgeFade * mix(smoothstep(0.06, 0.58, ndv), 1.0, uCoronaEdgeExp);
    // Radial dipole helmet streamers near solar equator & polar plumes (SOHO/LASCO white-light K-corona)
    float phi = atan(vLocalPos.z, vLocalPos.x);
    float lat = abs(vLocalPos.y);
    float eqT = lat / 0.42;
    float eqStreamer = exp(-(eqT * eqT));
    float rayMod = 0.72 + 0.28 * cos(phi * 11.0 + uTime * 0.25) * sin(phi * 5.0 - uTime * 0.14);
    float streamerNoise = fbm(vec3(cos(phi) * 3.8, sin(phi) * 3.8, uTime * 0.06));
    float polarPlume = (1.0 - eqStreamer) * fbm(vec3(vLocalPos.x * 9.0, vLocalPos.z * 9.0, uTime * 0.05));
    float glow = band * (0.42 + 1.18 * eqStreamer * streamerNoise * rayMod + 0.62 * polarPlume);
    // Warm golden-amber solar corona (never chalky grey) while hot blue stars stay crisp
    vec3 spec = clamp(uColor, vec3(0.05), vec3(1.0));
    float solarWarmth = 1.0 - smoothstep(0.93, 0.995, spec.b);
    vec3 warmCrown = mix(vec3(1.48, 0.34, 0.025), spec * 1.48, 1.0 - solarWarmth * 0.85);
    // Solar prominence loops stay on the photosphere via createSolarProminenceLoops.
    vec3 col = warmCrown * glow * 1.92;
    float alpha = clamp(glow * 0.62, 0.0, 0.84) * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const WAVE_SHELL_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const WAVE_SHELL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    float camDist = length(cameraPosition - vWorldPos);
    float nearCamFade = smoothstep(${WAVE_SHELL_NEAR_CAM_FADE[0]}, ${WAVE_SHELL_NEAR_CAM_FADE[1]}, camDist);
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    // Razor-thin grazing-angle electromagnetic wavefront: keeps interior deep space pitch-black
    float rim = safePow(1.0 - ndv, 4.6) * 1.45;
    float bandPhase = 92.0 * (1.0 - ndv) - uTime * 2.4;
    float bandAa = 1.0 - smoothstep(0.6, 2.4, fwidth(92.0 * (1.0 - ndv)));
    float bands = mix(1.0, 0.76 + 0.24 * cos(bandPhase), bandAa);
    float alpha = min(${WAVE_SHELL_ALPHA_CAP}, rim * bands * 0.62 * uOpacity) * nearCamFade;
    if (!gl_FrontFacing) alpha *= 0.14;
    if (alpha < 0.004) discard;
    vec3 cyanWave = vec3(0.24, 0.72, 1.02);
    vec3 amberWave = vec3(1.42, 0.68, 0.16);
    vec3 causticTint = mix(cyanWave, amberWave, clamp(rim * 0.92, 0.0, 1.0));
    causticTint = mix(causticTint, uColor, 0.14);
    gl_FragColor = vec4(causticTint * (0.92 + 0.72 * rim), alpha);
  }
`;

export const POTENTIAL_WELL_VERTEX = /* glsl */ `
  uniform vec4 uWellStars[3];
  varying vec2 vXZ;
  varying vec3 vNormal;

  float evalPotentialY(vec2 xz) {
    float yRef = -0.35;
    float phi = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 st = uWellStars[i];
      if (st.w > 0.0) {
        vec2 d2 = xz - st.xz;
        float dy = st.y - yRef;
        float dist = sqrt(dot(d2, d2) + dy * dy * 0.35 + 0.24);
        phi -= st.w / dist;
      }
    }
    // Smooth GLSL1 tanh compression eliminates polygonal pancake kinks near stellar throats
    float x = clamp(-phi * 0.34, 0.0, 12.0);
    return -2.35 * (2.0 / (1.0 + exp(-2.0 * x)) - 1.0);
  }

  void main() {
    vec2 xz = position.xz;
    float y = evalPotentialY(xz);
    float eps = 0.08;
    float dydx = (evalPotentialY(xz + vec2(eps, 0.0)) - evalPotentialY(xz - vec2(eps, 0.0))) / (2.0 * eps);
    float dydz = (evalPotentialY(xz + vec2(0.0, eps)) - evalPotentialY(xz - vec2(0.0, eps))) / (2.0 * eps);
    vec3 displaced = vec3(xz.x, y, xz.y);
    vec3 analyticN = normalize(vec3(-dydx, 1.0, -dydz));

    vXZ = xz;
    vNormal = normalize(normalMatrix * analyticN);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const POTENTIAL_WELL_FRAGMENT = /* glsl */ `
  varying vec2 vXZ;
  varying vec3 vNormal;
  uniform float uMaxRadius;
  uniform vec4 uWellStars[3];

  void main() {
    float r = length(vXZ);
    float radialFade = 1.0 - smoothstep(uMaxRadius * 0.42, uMaxRadius * 0.92, r);
    if (radialFade <= 0.004) discard;

    // Exact per-pixel analytic gravitational potential & 2D gradient pull for warped spacetime grid
    float yRef = -0.35;
    float phi = 0.0;
    vec2 gradPhi = vec2(0.0);
    for (int i = 0; i < 3; i++) {
      vec4 st = uWellStars[i];
      if (st.w > 0.0) {
        vec2 d2 = vXZ - st.xz;
        float dy = st.y - yRef;
        float distSq = dot(d2, d2) + dy * dy * 0.35 + 0.24;
        float dist = sqrt(distSq);
        phi -= st.w / dist;
        gradPhi += (st.w / (distSq * dist)) * d2;
      }
    }
    float x = clamp(-phi * 0.34, 0.0, 12.0);
    float analyticY = -2.35 * (2.0 / (1.0 + exp(-2.0 * x)) - 1.0);
    float depth = clamp(-analyticY / 2.35, 0.0, 1.0);

    // Equipotential contours derived from uncompressed Newtonian phi with fwidth aliasing damper
    float contourCoord = phi * 2.35;
    float fw = max(0.0005, fwidth(contourCoord));
    float cDist = abs(fract(contourCoord + 0.5) - 0.5) / fw;
    float contourLine = (1.0 - smoothstep(0.0, 1.35, cDist)) * (1.0 - smoothstep(0.35, 0.78, fw));

    // Spacetime coordinate grid physically pinches inward around each stellar gravity well
    vec2 pull = clamp(gradPhi * 0.14, vec2(-0.48), vec2(0.48));
    vec2 gCoord = vXZ + pull;
    vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(gCoord));
    float gridLine = 1.0 - min(smoothstep(0.0, 1.25, gDist.x), smoothstep(0.0, 1.25, gDist.y));
    float gridFade = 1.0 - smoothstep(uMaxRadius * 0.24, uMaxRadius * 0.58, r);
    gridLine *= gridFade;

    vec3 cOuter = vec3(0.010, 0.018, 0.038);
    vec3 cMid = vec3(0.032, 0.115, 0.210);
    vec3 cDeep = vec3(1.32, 0.52, 0.14);
    vec3 baseCol = depth < 0.5
      ? mix(cOuter, cMid, depth * 2.0)
      : mix(cMid, cDeep, (depth - 0.5) * 2.0);

    vec3 n = normalize(vNormal);
    float slopeLight = 0.58 + 0.42 * abs(dot(n, normalize(vec3(0.35, 0.88, 0.32))));
    vec3 col = baseCol * slopeLight;

    vec3 contourCol = mix(vec3(0.35, 0.96, 1.32), vec3(1.95, 1.25, 0.42), pow(depth, 0.68));
    col += contourCol * contourLine * (0.26 + 0.42 * depth);
    col += vec3(0.16, 0.48, 0.74) * gridLine * 0.05;

    float alpha = (0.055 + 0.18 * depth + 0.26 * contourLine + 0.07 * gridLine) * radialFade;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

export const PROMINENCE_ARC_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PROMINENCE_ARC_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uSeed;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float span = exp(-pow((vUv.x - 0.5) * 2.35, 2.0) * 3.0);
    float strand = 0.52 + 0.48 * sin(vUv.x * 36.0 - uTime * 3.2 + uSeed * 6.2831 + vUv.y * 6.2831);
    float pulse = 0.68 + 0.32 * sin(uTime * 1.45 + uSeed * 11.0);
    float core = 1.0 - smoothstep(0.12, 0.5, abs(vUv.y - 0.5));
    float alpha = span * (0.45 + 0.55 * strand) * core * pulse * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor * (2.6 + 1.8 * strand) * pulse, clamp(alpha, 0.0, 0.95));
  }
`;

/** Builds animated magnetic solar prominence loops anchored onto the unit stellar sphere. */
export function createSolarProminenceLoops(
  tempK: number,
  uTime: { value: number },
  count = 6,
): THREE.Group {
  const group = new THREE.Group();
  const [r, g, b] = kelvinToLinearRgb(tempK);
  const tint = new THREE.Color(
    Math.min(1, r * 1.1 + 0.25),
    g * 0.72,
    Math.max(0.15, b * 0.55),
  );
  const tmpAxis = new THREE.Vector3();
  const tmpOrthoA = new THREE.Vector3();
  const tmpOrthoB = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const seed = (i * 0.61803398875) % 1;
    const lat = (seed - 0.5) * 0.92; // Active solar belt +-26 deg
    const lon = i * 2.3999632 + seed * 1.2;
    const cLat = Math.cos(lat);
    tmpAxis.set(cLat * Math.cos(lon), Math.sin(lat), cLat * Math.sin(lon)).normalize();
    tmpOrthoA.set(-Math.sin(lon), 0, Math.cos(lon)).normalize();
    if (tmpOrthoA.lengthSq() < 0.01) tmpOrthoA.set(1, 0, 0);
    tmpOrthoB.crossVectors(tmpAxis, tmpOrthoA).normalize();

    const tiltAng = (seed - 0.5) * 1.4;
    const spanDir = tmpOrthoA
      .clone()
      .multiplyScalar(Math.cos(tiltAng))
      .addScaledVector(tmpOrthoB, Math.sin(tiltAng))
      .normalize();

    const halfSpan = 0.16 + (i % 3) * 0.055;
    const apexHeight = 1.07 + (i % 3) * 0.032;
    const p0 = tmpAxis
      .clone()
      .multiplyScalar(0.985)
      .addScaledVector(spanDir, -halfSpan)
      .normalize()
      .multiplyScalar(0.985);
    const p2 = tmpAxis
      .clone()
      .multiplyScalar(0.985)
      .addScaledVector(spanDir, halfSpan)
      .normalize()
      .multiplyScalar(0.985);
    const p1 = tmpAxis
      .clone()
      .addScaledVector(tmpOrthoB, 0.08 * Math.sin(i * 2.1))
      .normalize()
      .multiplyScalar(apexHeight);

    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.009 + (i % 2) * 0.004, 6, false);
    const mat = new THREE.ShaderMaterial({
      vertexShader: PROMINENCE_ARC_VERTEX,
      fragmentShader: PROMINENCE_ARC_FRAGMENT,
      uniforms: {
        uTime,
        uColor: { value: tint },
        uSeed: { value: seed },
        uOpacity: { value: 0.38 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const loopMesh = new THREE.Mesh(tubeGeo, mat);
    loopMesh.renderOrder = 12;
    group.add(loopMesh);
  }
  return group;
}

registerShaderSpec("waveShell", {
  vertexShader: WAVE_SHELL_VERTEX,
  fragmentShader: WAVE_SHELL_FRAGMENT,
});
