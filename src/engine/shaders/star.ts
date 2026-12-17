/**
 * Stellar photosphere, corona, Gaia PSF starfield, radio wave shell, and gravitational potential well shaders.
 */

import { GLSL_FBM_3D, GLSL_SAFE_MATH } from "./common";

export const GAIA_STAR_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpikeGain;
  uniform float uPixelRatio;
  uniform float uScale;

  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.5, -mvPos.z);
    float px = max(1.0, uPixelRatio);
    float ptSize = aSize * uScale * px * (115.0 / pow(dist, 0.72));
    gl_PointSize = clamp(ptSize, 1.35 * px, 18.0 * px);
    vSpikeGain = smoothstep(6.5 * px, 13.0 * px, gl_PointSize);
    vAlpha = clamp(1.35 / pow(dist * 0.015 + 1.0, 0.42), 0.28, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const GAIA_STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpikeGain;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;
    float core = exp(-r * r * 30.0);
    float halo = exp(-r * 6.8) * 0.38;
    float spikeH = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 6.5);
    float spikeV = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 6.5);
    float diffraction = (spikeH + spikeV) * 0.34 * vSpikeGain;
    float intensity = core + halo + diffraction;
    vec3 col = mix(vColor, vec3(1.0), core * 0.52) * intensity * 1.58;
    gl_FragColor = vec4(col, intensity * vAlpha);
  }
`;

export const STAR_SURFACE_VERTEX = /* glsl */ `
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

export const STAR_SURFACE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  // Fast 2x2x2 3D cellular granulation (8 taps) for crisp solar convection domes & dark intergranular lanes
  float solarGranulation(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float minD = 1.0;
    for (int x = 0; x <= 1; x++) {
      for (int y = 0; y <= 1; y++) {
        for (int z = 0; z <= 1; z++) {
          vec3 n = vec3(float(x), float(y), float(z));
          vec3 cell = i + n;
          vec3 j = vec3(
            hash(cell + vec3(0.11, 0.37, 0.73)),
            hash(cell + vec3(0.59, 0.19, 0.43)),
            hash(cell + vec3(0.83, 0.61, 0.13))
          );
          vec3 diff = n + 0.72 * j - f;
          minD = min(minD, dot(diff, diff));
        }
      }
    }
    return 1.0 - sqrt(minD);
  }

  void main() {
    float mu = clamp(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0))), 0.0, 1.0);
    // Solar differential rotation (faster at equator, slower at poles)
    float lat = clamp(vLocalPos.y, -1.0, 1.0);
    float ang = uTime * 0.14 * (1.0 - 0.28 * lat * lat);
    float ca = cos(ang);
    float sa = sin(ang);
    vec3 pRot = vec3(
      vLocalPos.x * ca - vLocalPos.z * sa,
      vLocalPos.y,
      vLocalPos.x * sa + vLocalPos.z * ca
    );

    // Quadratic Eddington limb darkening
    float oneMinusMu = 1.0 - mu;
    float limb = clamp(1.0 - 0.46 * oneMinusMu - 0.24 * oneMinusMu * oneMinusMu, 0.16, 1.0);

    vec3 warp = vec3(
      fbm(pRot * 4.5 + vec3(uTime * 0.04)),
      fbm(pRot * 4.5 + vec3(2.3, -uTime * 0.03, 1.1)),
      fbm(pRot * 4.5 + vec3(-1.2, 0.7, uTime * 0.04))
    ) * 0.35;

    float granCell = solarGranulation(pRot * 14.0 + warp + vec3(0.0, uTime * 0.05, 0.0));
    float granLarge = fbm(pRot * 6.5 + vec3(uTime * 0.08, -uTime * 0.05, uTime * 0.06));
    float conv = smoothstep(0.18, 0.85, granCell * 0.62 + granLarge * 0.38);

    // Active magnetic sunspots (dark umbra + warm penumbra) + bright HDR magnetic plage ribbons
    float spotField = fbm(pRot * 3.2 + vec3(1.4, 0.5, -1.1));
    float umbra = smoothstep(0.65, 0.76, spotField);
    float penumbra = smoothstep(0.57, 0.66, spotField) * (1.0 - umbra * 0.5);
    float faculae = smoothstep(0.50, 0.60, spotField) * (1.0 - penumbra) * 0.46;

    float surf = clamp(conv * (1.0 - 0.68 * umbra - 0.26 * penumbra) + faculae, 0.06, 1.45);

    // Spectral-faithful solar & blackbody photosphere (warm stars stay golden-amber/crimson, O/B/A stars stay crisp azure)
    vec3 clampedU = clamp(uColor, vec3(0.02), vec3(1.0));
    float isWarm = uColor.r >= uColor.b ? 1.0 : 0.0;
    vec3 warmDark = pow(clampedU, vec3(1.0, 1.55, 2.85)) * 0.42;
    vec3 warmPhoto = clampedU * vec3(1.24, 0.90, 0.42);
    vec3 warmFacula = vec3(1.42, 1.12, 0.56);

    vec3 coolDark = pow(clampedU, vec3(2.1, 1.35, 1.0)) * 0.44;
    vec3 coolPhoto = clampedU * vec3(0.64, 0.88, 1.30);
    vec3 coolFacula = vec3(0.95, 1.24, 1.55);

    vec3 sunDark = mix(coolDark, warmDark, isWarm);
    vec3 sunBright = mix(coolPhoto, warmPhoto, isWarm) * (1.28 + 0.16 * mu);
    vec3 sunFac = mix(coolFacula, warmFacula, isWarm);

    vec3 col = mix(sunDark, sunBright, clamp(surf, 0.08, 1.18)) * limb;
    col += sunFac * smoothstep(0.55, 0.63, spotField) * (1.0 - umbra) * 0.45 * limb;

    // Chromospheric limb prominence glow in star's true saturated spectral band
    float rim = safePow(oneMinusMu, 3.2);
    col += mix(coolPhoto, warmDark * 2.8 + vec3(0.32, 0.08, 0.0), isWarm) * 1.35 * rim;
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
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    // Radially symmetric BackSide K-corona halo (zero horizontal egg-squash)
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    float outerFade = smoothstep(0.0, 0.58, ndv);
    float band = outerFade * outerFade * safePow(clamp(1.0 - smoothstep(0.32, 0.96, ndv), 0.0, 1.0), 2.5);
    float radialRay = fbm(vLocalPos * 5.2 + vec3(uTime * 0.12, -uTime * 0.08, uTime * 0.10));
    float prominence = smoothstep(0.46, 0.84, fbm(vLocalPos * 8.5 - vec3(uTime * 0.18)));
    float glow = band * (0.48 + 0.72 * radialRay + 0.45 * prominence);
    vec3 deepSpec = pow(clamp(uColor, vec3(0.02), vec3(1.0)), vec3(1.0, 1.4, 2.2));
    vec3 coreTint = mix(uColor, deepSpec, 0.48);
    vec3 col = coreTint * glow * 0.85;
    float alpha = clamp(glow * 0.44, 0.0, 0.74);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const WAVE_SHELL_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const WAVE_SHELL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 3.8);
    float alpha = fresnel * 0.88 * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor * (1.05 + 0.95 * fresnel), alpha);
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
    return max(-2.35, phi * 0.62);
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
    float radialFade = 1.0 - smoothstep(uMaxRadius * 0.68, uMaxRadius * 0.98, r);
    if (radialFade <= 0.004) discard;

    // Exact per-pixel analytic gravitational potential eliminates polygon octagon faceting on contours
    float yRef = -0.35;
    float phi = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 st = uWellStars[i];
      if (st.w > 0.0) {
        vec2 d2 = vXZ - st.xz;
        float dy = st.y - yRef;
        float dist = sqrt(dot(d2, d2) + dy * dy * 0.35 + 0.24);
        phi -= st.w / dist;
      }
    }
    float analyticY = max(-2.35, phi * 0.62);
    float depth = clamp(-analyticY / 2.25, 0.0, 1.0);

    float contourCoord = analyticY * 5.2;
    float cDist = abs(fract(contourCoord - 0.5) - 0.5) / max(0.0005, fwidth(contourCoord));
    float contourLine = 1.0 - smoothstep(0.0, 1.35, cDist);

    vec2 gCoord = vXZ;
    vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(gCoord));
    float gridLine = 1.0 - min(smoothstep(0.0, 1.25, gDist.x), smoothstep(0.0, 1.25, gDist.y));

    vec3 cOuter = vec3(0.008, 0.012, 0.024);
    vec3 cMid = vec3(0.022, 0.075, 0.125);
    vec3 cDeep = vec3(0.88, 0.38, 0.10);
    vec3 baseCol = depth < 0.5
      ? mix(cOuter, cMid, depth * 2.0)
      : mix(cMid, cDeep, (depth - 0.5) * 2.0);

    vec3 n = normalize(vNormal);
    float slopeLight = 0.55 + 0.45 * abs(dot(n, normalize(vec3(0.35, 0.88, 0.32))));
    vec3 col = baseCol * slopeLight;

    vec3 contourCol = mix(vec3(0.28, 0.78, 0.96), vec3(1.42, 0.98, 0.46), pow(depth, 0.72));
    col += contourCol * contourLine * (0.42 + 0.72 * depth);
    col += vec3(0.14, 0.42, 0.62) * gridLine * 0.24;

    float alpha = (0.09 + 0.30 * depth + 0.52 * contourLine + 0.14 * gridLine) * radialFade;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
  }
`;
