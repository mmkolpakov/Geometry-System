/**
 * Planetary sky dome, atmosphere rim, Earth surface (aurora + ocean glint), clouds, and Saturn ring shaders.
 */

import { GLSL_NOISE_2D, GLSL_SAFE_MATH } from "./common";

export const SURFACE_SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  ${GLSL_SAFE_MATH}
  void main() {
    vDir = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SURFACE_SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uStarDirs[3];
  uniform vec3 uStarColors[3];
  uniform float uStarFlux[3];
  uniform float uTempNorm;
  uniform float uDaylight;
  uniform float uTime;
  varying vec3 vDir;

  ${GLSL_SAFE_MATH}

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 d = safeNormalize(vDir, vec3(0.0, 1.0, 0.0));
    float elev = clamp(d.y, 0.0, 1.0);
    float horizonBand = safePow(1.0 - elev, 4.2);

    vec3 nightZenith = vec3(0.003, 0.006, 0.016);
    vec3 nightHorizon = vec3(0.012, 0.022, 0.042);

    vec3 coldZenith = vec3(0.012, 0.032, 0.085);
    vec3 coldHorizon = vec3(0.065, 0.135, 0.24);
    vec3 stableZenith = vec3(0.024, 0.085, 0.22);
    vec3 stableHorizon = vec3(0.18, 0.31, 0.46);
    vec3 hotZenith = vec3(0.18, 0.065, 0.028);
    vec3 hotHorizon = vec3(0.58, 0.24, 0.085);

    vec3 dayZenith = uTempNorm < 0.5
      ? mix(coldZenith, stableZenith, uTempNorm * 2.0)
      : mix(stableZenith, hotZenith, (uTempNorm - 0.5) * 2.0);
    vec3 dayHorizon = uTempNorm < 0.5
      ? mix(coldHorizon, stableHorizon, uTempNorm * 2.0)
      : mix(stableHorizon, hotHorizon, (uTempNorm - 0.5) * 2.0);

    vec3 zenith = mix(nightZenith, dayZenith, uDaylight);
    vec3 horizon = mix(nightHorizon, dayHorizon, uDaylight);
    vec3 sky = mix(zenith, horizon, safePow(1.0 - elev, 2.3));

    for (int i = 0; i < 3; i++) {
      vec3 sDir = safeNormalize(uStarDirs[i], vec3(0.0, 1.0, 0.0));
      float starElev = sDir.y;
      float twilight = smoothstep(-0.18, 0.14, starElev);
      float aboveHor = smoothstep(-0.04, 0.06, starElev);
      float cosTheta = clamp(dot(d, sDir), 0.0, 1.0);

      float lowSun = 1.0 - smoothstep(0.0, 0.36, max(0.0, starElev));
      vec3 sunTint = mix(uStarColors[i], vec3(1.0, 0.38, 0.12), lowSun * 0.68);
      float weight = clamp(safePow(max(0.02, uStarFlux[i]), 0.45) * 0.72, 0.08, 1.35);

      float dHorLen2 = dot(d.xz, d.xz);
      float sHorLen2 = dot(sDir.xz, sDir.xz);
      float azCos = (dHorLen2 > 1e-8 && sHorLen2 > 1e-8)
        ? clamp(dot(d.xz * inversesqrt(dHorLen2), sDir.xz * inversesqrt(sHorLen2)), 0.0, 1.0)
        : 0.0;
      float azGlow = safePow(azCos, 4.0);
      sky += sunTint * horizonBand * azGlow * twilight * (0.28 + 0.35 * lowSun) * weight;

      float mieBroad = safePow(cosTheta, 10.0) * 0.16;
      float mieTight = safePow(cosTheta, 140.0) * 0.72;
      // 22-degree hexagonal ice crystal halo around visible stars during cool/stable air
      float halo22 = exp(-pow((cosTheta - 0.92718) * 34.0, 2.0)) * (1.0 - uTempNorm * 0.55) * 0.13;
      sky += sunTint * (mieBroad + mieTight + halo22) * aboveHor * weight;
    }

    // Subtle horizon heat-shimmer band during scorching Chaotic Eras
    float heatFactor = smoothstep(0.62, 0.98, uTempNorm) * uDaylight;
    if (heatFactor > 0.02) {
      float shimmer = 0.5 + 0.5 * sin(d.x * 46.0 + d.z * 38.0 + uTime * 7.5);
      sky += vec3(0.45, 0.16, 0.04) * horizonBand * shimmer * heatFactor * 0.32;
    }

    // Subtle night Milky Way arch when all 3 suns set
    float nightFactor = (1.0 - uDaylight) * smoothstep(0.02, 0.28, d.y);
    float galArch = exp(-pow(d.x * 0.52 + d.z * 0.68 - 0.14, 2.0) * 16.0);
    sky += vec3(0.018, 0.036, 0.068) * galArch * nightFactor;

    float starVis = (1.0 - uDaylight * 0.88) * smoothstep(0.03, 0.22, d.y);
    if (starVis > 0.02) {
      vec3 cell = floor(d * 240.0);
      float h = hash31(cell);
      if (h > 0.992) {
        vec3 center = normalize(cell + 0.5);
        float ang = length(d - center) * 240.0;
        float twinkle = exp(-ang * ang * 18.0) * (0.55 + 0.45 * fract(h * 137.0));
        vec3 sCol = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.72), fract(h * 53.0));
        sky += sCol * twinkle * starVis * 1.45;
      }
    }

    sky *= smoothstep(-0.08, 0.015, d.y);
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
    float twilight = exp(-pow((ndl - 0.02) * 5.8, 2.0));
    float mieForward = safePow(max(0.0, dot(-V, L)), 7.0) * 0.35;

    vec3 limbCol = mix(uColor, vec3(1.22, 0.44, 0.14), twilight * 0.65);
    float alpha = limbCurve * (0.14 + 0.86 * sunGate + mieForward * 0.45);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(limbCol * uIntensity * (0.28 + 0.92 * sunGate + mieForward) * limbCurve, clamp(alpha, 0.0, 0.82));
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
  uniform sampler2D uDayMap;
  uniform sampler2D uCloudMap;
  uniform sampler2D uCityLightsMap;
  uniform vec3 uSunWorldPos;
  uniform float uCloudOffset;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    vec3 L = safeNormalize(uSunWorldPos - vWorldPos, vec3(1.0, 0.0, 0.0));
    float ndl = dot(N, L);

    vec3 dayAlbedo = texture2D(uDayMap, vUv).rgb;
    float cloudAlpha = texture2D(uCloudMap, vec2(vUv.x + uCloudOffset, vUv.y)).a;
    float cityDensity = texture2D(uCityLightsMap, vUv).r;

    // Tangent basis for projected cloud shadow offset
    vec3 T = cross(vec3(0.0, 1.0, 0.0), N);
    T = dot(T, T) < 1e-8 ? vec3(1.0, 0.0, 0.0) : normalize(T);
    vec3 B = cross(N, T);
    vec2 shadowUv = vec2(vUv.x + uCloudOffset, vUv.y) + vec2(dot(T, L), dot(B, L)) * 0.0085;
    float cloudShadow = texture2D(uCloudMap, shadowUv).a;

    // Ocean vs land chroma derivation + crisp GGX-like orbital ocean sun glint
    float ocean = smoothstep(0.04, 0.14, dayAlbedo.b - max(dayAlbedo.r, dayAlbedo.g) * 0.85);
    vec3 H = safeNormalize(L + V, N);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * safePow(1.0 - ndv, 5.0);
    float spec = safePow(max(0.0, dot(N, H)), 96.0) * ocean * (1.0 - cloudAlpha) * max(0.0, ndl);
    vec3 sunGlint = vec3(1.48, 1.36, 1.14) * spec * (0.48 + 0.88 * fresnel);

    // Day/night terminator + warm twilight scatter
    float dayMask = smoothstep(-0.10, 0.14, ndl);
    float direct = max(0.0, ndl) * (1.0 - cloudShadow * 0.58);
    float twilight = exp(-pow((ndl - 0.015) * 6.8, 2.0));
    vec3 sunsetTint = vec3(1.18, 0.36, 0.11) * twilight * 0.36;

    // Soft starlight/earthshine ambient floor on night side + warm HDR sodium-vapor city lights
    vec3 dayLit = dayAlbedo * (direct * 1.18 + 0.08 * dayMask) + sunsetTint * dayAlbedo + sunGlint;
    vec3 nightAmbient = dayAlbedo * vec3(0.035, 0.048, 0.075);
    float nightMask = 1.0 - smoothstep(-0.14, 0.05, ndl);
    vec3 cityGlow = vec3(1.42, 0.88, 0.34) * cityDensity * nightMask * (1.0 - ocean) * (1.0 - cloudAlpha * 0.72);

    // Polar auroral oval (~65°-75° latitude) visible along night & twilight limb
    float absLat = abs(vUv.y * 2.0 - 1.0);
    float oval = exp(-pow((absLat - 0.74) * 14.0, 2.0));
    float curtain = 0.5 + 0.5 * sin(vUv.x * 48.0 + uTime * 0.85) * cos(vUv.x * 19.0 - uTime * 0.52);
    vec3 auroraCol = mix(vec3(0.14, 1.25, 0.62), vec3(0.68, 0.28, 1.15), curtain) * oval * (0.35 + 0.65 * curtain) * nightMask * 0.42;

    vec3 col = mix(nightAmbient, dayLit, dayMask) + cityGlow + auroraCol;
    // Slight sunlit Rayleigh atmospheric scatter across planet limb
    float rim = safePow(1.0 - ndv, 4.2) * smoothstep(-0.22, 0.35, ndl);
    col += vec3(0.26, 0.54, 0.96) * rim * 0.65;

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
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const EARTH_CLOUDS_FRAGMENT = /* glsl */ `
  uniform sampler2D uCloudMap;
  uniform vec3 uSunWorldPos;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunWorldPos - vWorldPos);
    float ndl = dot(N, L);
    float c = texture2D(uCloudMap, vUv).a;
    if (c < 0.02) discard;

    // 2-tap tangent sunward relief so storm crests catch directional light
    vec3 T = cross(vec3(0.0, 1.0, 0.0), N);
    T = length(T) < 1e-4 ? vec3(1.0, 0.0, 0.0) : normalize(T);
    vec3 B = cross(N, T);
    vec2 sunStep = vec2(dot(T, L), dot(B, L)) * 0.0045;
    float cSun = texture2D(uCloudMap, vUv + sunStep).a;
    float relief = clamp(0.86 + (c - cSun) * 2.1, 0.55, 1.28);

    float lit = 0.04 + 1.06 * smoothstep(-0.08, 0.18, ndl);
    float twilight = exp(-pow((ndl - 0.01) * 7.0, 2.0));
    vec3 cloudCol = mix(vec3(0.95, 0.97, 1.0), vec3(1.15, 0.56, 0.28), twilight * 0.45) * lit * relief;
    gl_FragColor = vec4(cloudCol, c * (0.28 + 0.62 * smoothstep(-0.15, 0.15, ndl)));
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
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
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

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunWorldPos - vWorldPos);
    float ndl = max(0.0, dot(N, L));

    // Analytical ray-plane intersection from surface toward Sun through Saturn's rings
    float denom = dot(L, normalize(uRingNormal));
    float ringLit = 1.0;
    if (abs(denom) > 1e-4) {
      float t = dot(uPlanetCenter - vWorldPos, normalize(uRingNormal)) / denom;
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
    float ambient = 0.05;
    vec3 col = albedo * (ambient + ndl * ringLit * 1.15);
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

    // Icy ring phase scattering (opposition surge + subtle forward glow)
    float phaseCos = dot(L, V);
    float phaseGain = 0.86 + 0.34 * safePow(max(0.0, phaseCos), 2.5) + 0.18 * safePow(max(0.0, -phaseCos), 4.0);

    vec3 directCol = tex.rgb * phaseGain * planetLit * 1.08;
    vec3 shadowBounce = tex.rgb * vec3(0.07, 0.06, 0.045);
    gl_FragColor = vec4(directCol + shadowBounce, tex.a);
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
  uniform vec3 uStarDirs[3];
  uniform vec3 uStarColors[3];
  uniform float uStarFlux[3];
  uniform float uTempNorm;
  uniform float uDaylight;
  varying vec3 vDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_2D}

  void main() {
    vec3 d = safeNormalize(vDir, vec3(0.0, 1.0, 0.0));
    if (d.y < 0.025) discard;

    // Project sphere direction onto high-altitude cloud plane
    vec2 uv = d.xz / (d.y + 0.16);
    float wind = uTime * 0.018;
    float n1 = fbm2(uv * 0.75 + vec2(wind, wind * 0.35));
    float n2 = fbm2(uv * 1.85 - vec2(wind * 0.7, 0.0));
    float cover = smoothstep(0.44, 0.82, n1 * 0.72 + n2 * 0.28);
    // Thin out near horizon for smooth aerial perspective fade
    float horFade = smoothstep(0.03, 0.18, d.y);
    float alpha = cover * horFade * 0.44;
    if (alpha < 0.008) discard;

    // 1-tap silver lining forward edge modulation toward primary sun direction
    vec2 sunProj = normalize(uStarDirs[0].xz + vec2(1e-4, 0.0)) * 0.08;
    float nEdge = fbm2((uv + sunProj) * 0.75 + vec2(wind, wind * 0.35));
    float silverEdge = smoothstep(0.0, 0.25, cover - smoothstep(0.44, 0.82, nEdge));

    vec3 cloudLit = mix(vec3(0.02, 0.03, 0.05), vec3(0.16, 0.22, 0.31), uDaylight);
    for (int i = 0; i < 3; i++) {
      vec3 sDir = safeNormalize(uStarDirs[i], vec3(0.0, 1.0, 0.0));
      float above = smoothstep(-0.08, 0.08, sDir.y);
      float lowSun = 1.0 - smoothstep(0.0, 0.35, max(0.0, sDir.y));
      vec3 rimCol = mix(uStarColors[i], vec3(1.0, 0.42, 0.16), lowSun * 0.7);
      float forward = safePow(max(0.0, dot(d, sDir)), 5.0);
      float w = clamp(uStarFlux[i] * 0.5, 0.06, 1.1);
      cloudLit += rimCol * (0.14 + 0.85 * forward + silverEdge * 0.35) * above * w;
    }
    cloudLit = mix(cloudLit, cloudLit * vec3(1.15, 0.82, 0.68), max(0.0, uTempNorm - 0.5));
    gl_FragColor = vec4(cloudLit, alpha);
  }
`;
