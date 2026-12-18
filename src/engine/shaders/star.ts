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
      float jetAxis = exp(-abs(nrm.y) * 3.0) * smoothstep(-0.35, 0.9, nrm.x);
      float swell = uRupture * (0.28 + 0.45 * cr + 0.38 * jetAxis);
      displaced = position * (1.0 + swell);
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
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  // Full 3x3x3 Worley F2-F1 cellular ridges reproducing DKIST polygonal convection granules & narrow intergranular lanes
  float dkistGranulation(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float f1 = 8.0;
    float f2 = 8.0;
    for (int x = -1; x <= 1; x++) {
      for (int y = -1; y <= 1; y++) {
        for (int z = -1; z <= 1; z++) {
          vec3 n = vec3(float(x), float(y), float(z));
          vec3 cell = i + n;
          vec3 j = vec3(
            hash(cell + vec3(0.11, 0.37, 0.73)),
            hash(cell + vec3(0.59, 0.19, 0.43)),
            hash(cell + vec3(0.83, 0.61, 0.13))
          );
          vec3 diff = n + 0.76 * j - f;
          float d = dot(diff, diff);
          if (d < f1) {
            f2 = f1;
            f1 = d;
          } else if (d < f2) {
            f2 = d;
          }
        }
      }
    }
    return clamp(sqrt(f2) - sqrt(f1), 0.0, 1.0);
  }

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

    // Eddington limb darkening with a restrained wavelength tint at the resolved edge.
    // I(mu) / I(1) = 0.4 + 0.6 mu keeps the disc luminous without a plastic white rim.
    float oneMinusMu = 1.0 - mu;
    float eddington = 0.40 + 0.60 * mu;
    vec3 limbRgb = clamp(vec3(eddington) * (1.0 - vec3(0.05, 0.02, -0.04) * oneMinusMu), vec3(0.14, 0.08, 0.03), vec3(1.0));

    // Fine polygonal DKIST granulation (peaks ~1.0 inside convection dome, drops sharply in narrow downflow lanes)
    vec3 boil = vec3(0.0, uTime * 0.04, 0.0) + 0.18 * sin(vec3(uTime * 0.11, -uTime * 0.09, uTime * 0.07));
    float f21 = dkistGranulation(pRot * 34.0 + boil);
    float f42 = dkistGranulation(pRot * 68.0 - boil * 1.7);
    float granuleDome = smoothstep(0.035, 0.22, f21);
    float intergranular = smoothstep(0.07, 0.20, f42);
    float superGran = fbm(pRot * 8.5 + boil * 0.45);
    float conv = mix(0.72, 1.08, granuleDome * 0.58 + superGran * 0.24);
    conv *= 0.94 + 0.12 * intergranular;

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

    float photosphereMod = conv * (1.0 - 0.82 * umbra - 0.42 * penumbra) + faculae * 0.44;

    // Calibrated Planckian CIE-D65 HDR radiance kept below selective bloom (1.12) across disk
    // so SDO/HMI sunspots, DKIST granulation & Neckel–Labs limb darkening remain crisp
    vec3 spec = clamp(uColor, vec3(0.04), vec3(1.0));
    vec3 laneCoolTint = pow(spec, vec3(1.0, 1.38, 1.92)) * 0.56;
    vec3 domeHdr = spec * 1.08;
    vec3 umbraHdr = pow(spec, vec3(1.0, 1.65, 2.40)) * 0.14;

    vec3 col = mix(laneCoolTint, domeHdr, clamp((photosphereMod - 0.55) / 0.55, 0.0, 1.0));
    col = mix(col, umbraHdr, umbra * 0.92 + penumbra * 0.35);
    col *= limbRgb;
    col += spec * 1.35 * faculae;

    // Core-outward relativistic photoid disruption cracks (>50,000 K X-ray/UV breakout)
    if (uRupture > 0.001) {
      float fissureRaw = 1.0 - abs(fbm(pRot * 5.6 + vec3(0.0, uRupture * 0.4, 0.0)) * 2.0 - 1.0);
      float fissureMask = smoothstep(mix(0.96, 0.26, clamp(uRupture, 0.0, 1.0)), mix(0.99, 0.52, clamp(uRupture, 0.0, 1.0)), fissureRaw);
      vec3 uvBreakout = vec3(5.5, 7.2, 11.5) * (1.0 + uCoreHeat * 1.8);
      col = mix(col, uvBreakout, fissureMask * smoothstep(0.04, 0.35, uRupture));
      col += vec3(0.85, 1.15, 1.85) * uCoreHeat * 0.65;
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
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    float outerFade = smoothstep(0.0, 0.58, ndv);
    float band = outerFade * outerFade * safePow(clamp(1.0 - smoothstep(0.30, 0.96, ndv), 0.0, 1.0), 2.8);
    // Radial dipole helmet streamers near solar equator & polar plumes (SOHO/LASCO white-light K-corona)
    float phi = atan(vLocalPos.z, vLocalPos.x);
    float lat = abs(vLocalPos.y);
    float eqStreamer = exp(-pow(lat / 0.42, 2.0));
    float streamerNoise = fbm(vec3(cos(phi) * 3.8, sin(phi) * 3.8, uTime * 0.06));
    float polarPlume = (1.0 - eqStreamer) * fbm(vec3(vLocalPos.x * 9.0, vLocalPos.z * 9.0, uTime * 0.05));
    float glow = band * (0.34 + 0.78 * eqStreamer * streamerNoise + 0.42 * polarPlume);
    // Thomson-scattered white-light K-corona tinted subtly by photospheric color
    vec3 kCorona = mix(vec3(1.0, 0.86, 0.62), clamp(uColor, vec3(0.05), vec3(1.0)), 0.58);
    vec3 col = kCorona * glow * 0.72;
    float alpha = clamp(glow * 0.28, 0.0, 0.48);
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
