/**
 * Planetary solid & cloud-top surface shaders: Moon regolith, Earth (aurora + ocean glint), Saturn globe, and bespoke Solar planets.
 */

import { GLSL_ECLIPSE_MATH, GLSL_NOISE_2D, GLSL_SAFE_MATH } from "./common";
import { GLSL_HILLAIRE_ATMO_LUT } from "./planetAtmoRings";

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
 *  - Analytical sphere-tangent crater normal mapping (DPR-invariant, no screen-space derivatives)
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
      // Analytical sphere tangent basis: stable at every DPR/zoom with a clean pole fallback
      vec3 poleAxis = abs(geoN.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 T = safeNormalize(cross(poleAxis, geoN), vec3(1.0, 0.0, 0.0));
      vec3 Tb = safeNormalize(cross(geoN, T), vec3(0.0, 0.0, 1.0));
      N = safeNormalize(T * mapN.x + Tb * mapN.y + geoN * mapN.z, geoN);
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
    float regolithLit = mix(ndl, ls, 0.78) * (1.0 + 0.34 * shoe);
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

    // Subtle cool Earthshine fresnel rim hugging the dark limb (night side only, never washes the day crescent)
    vec3 earthshineRim = vec3(0.0);
    if (uIsEarthMoon > 0.5) {
      float ndvGeo = clamp(dot(geoN, V), 0.0, 1.0);
      float grazing = safePow(1.0 - ndvGeo, 3.2);
      float darkLimb = 1.0 - smoothstep(-0.06, 0.10, dot(geoN, L));
      earthshineRim = vec3(0.30, 0.46, 0.74) * grazing * darkLimb * planetHemi * max(0.04, lambertPhase) * 0.055;
    }

    vec3 col = albedo * 0.006 + directCol + bloodGlow + shineCol + earthshineRim;
    gl_FragColor = vec4(col, 1.0);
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
    float roughness = mix(0.032, 0.085, 0.5 + 0.5 * noise2(vUv * 560.0 + uTime * 0.14));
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
    float dTw = (ndl - 0.01) * 7.8;
    float twilight = exp(-(dTw * dTw));
    vec3 sunsetTint = mix(vec3(1.16, 0.48, 0.18), sunTrans * vec3(1.35, 0.78, 0.42), 0.62) * twilight * 0.24 * sunVis;
    vec3 mieTerminator = vec3(1.12, 0.42, 0.14) * twilight * (1.0 - smoothstep(-0.02, 0.18, ndl)) * 0.06 * sunVis;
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
      mieTerminator * (0.35 + 0.65 * dayAlbedo) +
      sunGlint * 1.42 +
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
    float rim = safePow(1.0 - ndv, 3.6) * smoothstep(-0.15, 0.25, ndl);
    float rimCrown = safePow(1.0 - ndv, 7.5) * smoothstep(-0.10, 0.30, ndl);
    float warmTerminator = smoothstep(-0.12, 0.16, ndl) * (1.0 - smoothstep(0.16, 0.42, ndl));
    col += mix(vec3(0.22, 0.64, 1.52), vec3(1.08, 0.38, 0.12), warmTerminator * 0.42) * rim
      + vec3(0.72, 0.92, 1.32) * rimCrown * 0.72;

    gl_FragColor = vec4(col, 1.0);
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
      rimCol = vec3(0.88, 0.60, 0.36);
      rimPow = 4.4;
      rimStrength = 0.17;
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
