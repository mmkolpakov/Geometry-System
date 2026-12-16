/**
 * Deep-space cosmology, 4D soap film, 2D foil, phase-faded orbits, plasma bursts, and Mach wake shaders.
 */

import { GLSL_FBM_3D, GLSL_NOISE_2D, GLSL_NOISE_3D, GLSL_SAFE_MATH } from "./common";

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
  varying vec3 vDir;

  ${GLSL_FBM_3D}

  void main() {
    vec3 d = normalize(vDir);
    if (uHasMilkyWayMap > 0.5) {
      // Sample real NASA SVS 4851 Gaia DR2 + Tycho-2 celestial sky map in equirectangular UV
      vec2 eqUv = vec2(
        atan(d.z, d.x) / 6.28318530718 + 0.5,
        asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5
      );
      vec3 skyTex = texture2D(uMilkyWayMap, eqUv).rgb;
      vec3 deepBase = vec3(0.0025, 0.0045, 0.012);
      vec3 col = deepBase + skyTex * 0.42;
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    // Synchronous analytical Milky Way fallback while WebP loads
    vec3 galNormal = normalize(vec3(0.45, 0.49, -0.74));
    float lat = dot(d, galNormal);
    float band = exp(-lat * lat * 18.0);
    vec3 deepSpace = vec3(0.002, 0.004, 0.011);
    vec3 col = deepSpace;
    if (band > 0.004) {
      float core = pow(max(0.0, dot(d, normalize(vec3(-0.62, -0.22, -0.75)))), 4.0) * band;
      float warp = fbm(d * 4.5);
      float dustRift = smoothstep(0.42, 0.72, fbm(d * 11.0 + warp * 0.65)) * exp(-lat * lat * 82.0);
      float starCloud = fbm(d * 24.0) * band;
      float cloud = fbm(d * 3.2 + 4.1);
      float bulgeScatter = exp(-lat * lat * 48.0) * core;

      vec3 sapphireArm = vec3(0.022, 0.046, 0.095);
      vec3 bulgeGold = vec3(0.14, 0.088, 0.044);
      vec3 bulgeRose = vec3(0.085, 0.042, 0.056);

      col += sapphireArm * band * (0.42 + 0.68 * cloud + 0.35 * starCloud);
      col += mix(bulgeGold, bulgeRose, 0.32) * (core * 0.75 + bulgeScatter * 0.55);
      col *= 1.0 - dustRift * 0.68;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const WORMHOLE_ORB_VERTEX = /* glsl */ `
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

export const WORMHOLE_ORB_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_3D}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(n, v), 0.0, 1.0);

    // Gravitational deflection bends light tangentially near the photon sphere (ndv -> 0)
    vec3 refracted = safeNormalize(reflect(-v, n) + n * (1.0 - ndv) * 1.45, v);
    float swirl = noise(refracted * 4.5 + vec3(uTime * 0.08, -uTime * 0.05, 0.0));
    float stars = safePow(max(0.0, noise(refracted * 32.0)), 9.0) * 3.8;
    float bBand = refracted.y * 2.6 + swirl * 0.4;
    float band = exp(-(bBand * bBand));

    // Pocket Universe warm amber core seen through center, cyan parent rim, HDR Einstein ring
    vec3 pocketNebula = mix(vec3(0.05, 0.11, 0.22), vec3(0.95, 0.56, 0.18), band * 0.72 + swirl * 0.25);
    vec3 col = pocketNebula * 0.85 + vec3(1.4, 1.35, 1.2) * stars;

    // Razor-sharp golden-cyan Einstein photon ring at the limb
    float photonRing = safePow(1.0 - ndv, 4.2);
    vec3 einsteinCol = mix(vec3(0.55, 1.35, 1.75), vec3(1.85, 1.35, 0.55), 0.65);
    col += einsteinCol * photonRing * 1.45;

    gl_FragColor = vec4(col, 0.94);
  }
`;

export const CALABI_YAU_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vColor;

  ${GLSL_SAFE_MATH}

  void main() {
    vColor = color;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CALABI_YAU_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vColor;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.4);
    float spec = safePow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.4, 0.8, 0.5)))), 18.0);
    vec3 col = vColor * (0.45 + 0.95 * fresnel) + vec3(1.25, 1.15, 0.95) * spec * 0.7;
    float alpha = 0.28 + 0.58 * fresnel;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

export const NUCLEAR_PASTA_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = viewMatrix * wp;
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const NUCLEAR_PASTA_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uEdgeColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.1);

    // Directional nuclear-density illumination + subsurface scatter warmth
    float key = max(0.15, dot(n, normalize(vec3(0.55, 0.75, 0.35))));
    float micro = 0.90 + 0.10 * sin(vWorldPos.x * 9.0 + uTime * 0.4) * cos(vWorldPos.y * 9.0 - uTime * 0.3) * sin(vWorldPos.z * 9.0);
    float spec = safePow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.45, 0.75, 0.5)))), 22.0);

    vec3 core = uColor * (0.48 + 0.72 * key) * micro;
    vec3 col = mix(core, uEdgeColor * 1.15, fresnel * 0.78) + vec3(1.1, 0.95, 0.85) * spec * 0.35;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const CURVATURE_SURFACE_VERTEX = /* glsl */ `
  uniform float uGwActive;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHeight;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec3 pos = position;
    vec3 nrm = normal;
    if (uGwActive > 0.5) {
      float r = length(pos.xz);
      float az = atan(pos.z, pos.x);
      float phase = r * 5.2 - uTime * 6.0;
      float env = 0.22 / (1.0 + r * 0.45);
      float ripple = cos(2.0 * az) * sin(phase) * env;
      pos.y = ripple;
      // Analytic heightfield normal for polarized h+ strain wave
      if (r > 0.02) {
        float dR = cos(2.0 * az) * (5.2 * cos(phase) * env - sin(phase) * (0.22 * 0.45) / ((1.0 + r * 0.45) * (1.0 + r * 0.45)));
        float dAz = (-2.0 * sin(2.0 * az) * sin(phase) * env) / r;
        float ca = pos.x / r;
        float sa = pos.z / r;
        float dHx = dR * ca - dAz * sa;
        float dHz = dR * sa + dAz * ca;
        nrm = safeNormalize(vec3(-dHx, 1.0, -dHz), vec3(0.0, 1.0, 0.0));
      } else {
        nrm = vec3(0.0, 1.0, 0.0);
      }
    }
    vHeight = pos.y;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vNormal = safeNormalize(normalMatrix * nrm, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CURVATURE_SURFACE_FRAGMENT = /* glsl */ `
  uniform float uGwActive;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHeight;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 1.0, 0.0));
    if (!gl_FrontFacing) n = -n;
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float key = 0.36 + 0.64 * max(0.0, dot(n, normalize(vec3(0.4, 0.85, 0.5))));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.5);

    // Polar UV grid: vUv.x = az/2pi (wrapped seamlessly), vUv.y = radial norm [0, 1]
    float radLines = 12.0;
    float azLines = 24.0;
    float radialCoord = vUv.y * radLines;
    float rDist = abs(fract(radialCoord - 0.5) - 0.5) / max(fwidth(radialCoord), 1e-4);
    float rLine = 1.0 - min(rDist, 1.0);

    // Seamless periodic azimuth grid line via sin(azLines * pi * u) — zero UV wrap derivative spike at seam
    float azSin = abs(sin(vUv.x * 3.14159265359 * azLines));
    float azWidth = max(fwidth(vUv.x * 3.14159265359 * azLines), 1e-4);
    float azLine = (1.0 - smoothstep(0.0, azWidth * 1.4, azSin)) * smoothstep(0.03, 0.14, vUv.y);

    float line = max(rLine, azLine);
    float majorR = 1.0 - min(abs(fract(vUv.y * 4.0 - 0.5) - 0.5) / max(fwidth(vUv.y * 4.0), 1e-4), 1.0);

    // Constant pure sapphire geometry palette across ALL curvatures (does not shift hue with K)
    vec3 surfCol = vec3(0.08, 0.13, 0.21);
    vec3 lineCol = vec3(0.48, 0.84, 0.98);

    if (uGwActive > 0.5) {
      vec3 gwNeg = vec3(0.08, 0.20, 0.34);
      vec3 gwPos = vec3(0.32, 0.20, 0.09);
      surfCol = mix(gwNeg, gwPos, smoothstep(-0.18, 0.18, vHeight));
    }

    vec3 col = surfCol * key + lineCol * (line * 0.82 + majorR * 0.42 + fresnel * 0.26);
    gl_FragColor = vec4(col, 0.90);
  }
`;

export const DUAL_VECTOR_FOIL_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const DUAL_VECTOR_FOIL_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;

  ${GLSL_NOISE_2D}

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float sweepR = 0.06 + uProgress * 0.96;
    float inside = 1.0 - smoothstep(sweepR - 0.045, sweepR + 0.015, r);
    float dEdge = (r - sweepR) * 34.0;
    float edge = exp(-(dEdge * dEdge));

    // Van Gogh "Starry Night" swirling curl-vortex impasto brushstroke field
    vec2 swirl = vec2(-p.y, p.x) / (r + 0.14);
    float eddyN = fbm2(p * 3.2 + vec2(uTime * 0.04, -uTime * 0.03));
    vec2 curlOffset = vec2(cos(eddyN * 6.283), sin(eddyN * 6.283)) * 0.42;
    vec2 flowDir = normalize(swirl + curlOffset + vec2(1e-4, 0.0));
    vec2 flowNorm = vec2(-flowDir.y, flowDir.x);

    vec2 strokeUv = vec2(dot(p, flowDir) * 3.8 + uTime * 0.12, dot(p, flowNorm) * 19.0 + eddyN * 3.5);
    float stroke = fbm2(strokeUv);
    float impasto = smoothstep(0.28, 0.82, stroke);

    float angle = atan(p.y, p.x);
    float spiral = 0.5 + 0.5 * sin(r * 18.0 - angle * 3.0 - uTime * 1.4 + stroke * 2.4);
    float solarCore = exp(-r * r * 14.0);

    vec3 ultramarine = vec3(0.035, 0.095, 0.28);
    vec3 cobalt = vec3(0.11, 0.34, 0.72);
    vec3 turquoise = vec3(0.34, 0.78, 0.94);
    vec3 cadmiumGold = vec3(1.18, 0.78, 0.24);
    vec3 ivoryFlare = vec3(1.65, 1.48, 1.12);

    vec3 paint = mix(ultramarine, cobalt, impasto * 0.85);
    paint = mix(paint, turquoise, smoothstep(0.55, 0.92, spiral * stroke) * 0.72);
    float goldVein = smoothstep(0.58, 0.86, stroke * (0.45 + 0.55 * cos(r * 11.0 + angle * 2.0 - uTime * 0.7)));
    paint = mix(paint, cadmiumGold, max(goldVein * 0.75, solarCore * 0.92));
    paint += ivoryFlare * solarCore * 0.65;

    float slip = uProgress < 0.3 ? exp(-dot(p, p) * 280.0) * (1.0 - smoothstep(0.12, 0.3, uProgress)) : 0.0;
    vec3 rim = mix(vec3(0.65, 1.32, 1.65), vec3(1.75, 1.12, 0.48), 0.55) * edge;

    vec3 col = paint * inside + rim + vec3(1.2, 1.6, 1.9) * slip;
    float alpha = clamp(inside * (0.34 + impasto * 0.38 + solarCore * 0.24) + edge * 0.92 + slip * 0.85, 0.0, 0.95);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Phase-faded orbital loop: brightest ahead of current body direction, gently tapering behind. */
export const ORBIT_LINE_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const ORBIT_LINE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform vec3 uHeadPos;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}

  void main() {
    float phaseGain = 1.0;
    if (dot(uHeadPos, uHeadPos) > 1e-6) {
      vec3 h = safeNormalize(uHeadPos, vec3(1.0, 0.0, 0.0));
      vec3 p = safeNormalize(vLocalPos, vec3(1.0, 0.0, 0.0));
      float d = dot(p, h);
      float side = h.x * p.z - h.z * p.x;
      // Bright leading 3D orbital arc + soft trailing tail (works across inclined orbits)
      phaseGain = 0.28 + 0.72 * smoothstep(-0.92, 0.96, d) + 0.16 * max(0.0, side);
    }
    gl_FragColor = vec4(uColor, clamp(uOpacity * phaseGain, 0.04, 0.92));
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

/** Volumetric swirling plasma detonation fireball for Doomsday Battle & Photoid Strike. */
export const PLASMA_DETONATION_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vLocalPos = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const PLASMA_DETONATION_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform vec3 uCoreColor;
  uniform vec3 uOuterColor;
  uniform float uOpacity;
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    float n1 = fbm(vLocalPos * 4.5 + vec3(uTime * 0.55, -uTime * 0.42, uTime * 0.38));
    float n2 = fbm(vLocalPos * 9.5 - vec3(uTime * 0.85, uTime * 0.6, -uTime * 0.5));
    float filament = smoothstep(0.28, 0.88, n1 * 0.65 + n2 * 0.35);

    float heat = clamp(ndv * 0.72 + filament * 0.62 - uProgress * 0.35, 0.0, 1.3);
    vec3 col = mix(uOuterColor, uCoreColor, smoothstep(0.2, 0.95, heat));
    col += vec3(1.45, 1.32, 1.05) * safePow(max(0.0, heat - 0.55), 2.0) * 1.4;

    float fresnelFade = smoothstep(0.02, 0.42, ndv);
    float alpha = clamp((0.35 + 0.65 * filament) * fresnelFade * uOpacity, 0.0, 0.95);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * (0.9 + filament * 0.9), alpha);
  }
`;

/** Expanding relativistic shockwave ring. */
export const SHOCK_RING_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SHOCK_RING_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  ${GLSL_SAFE_MATH}

  void main() {
    float radial = 1.0 - abs(vUv.y - 0.5) * 2.0;
    float sharp = safePow(clamp(radial, 0.0, 1.0), 2.8);
    float alpha = sharp * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor * (1.2 + sharp * 0.9), alpha);
  }
`;

/** Droplet relativistic Mach wake / strong-interaction ionization sheath. */
export const MACH_WAKE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const MACH_WAKE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    float rim = safePow(1.0 - ndv, 1.9);
    // vUv.y = 1 at the wide/forward end when rotated -pi/2 or nose-oriented; fade smoothly at both ends with brightest sheath near tip
    float axial = safePow(clamp(vUv.y, 0.0, 1.0), 1.35) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
    float streak = 0.6 + 0.4 * sin(vUv.x * 37.699 - vUv.y * 18.0 - uTime * 9.5);
    float alpha = (0.14 + 0.86 * rim) * axial * streak * uOpacity;
    if (alpha < 0.01) discard;
    vec3 col = mix(uColor, vec3(1.5, 1.65, 1.95), rim * 0.55);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  }
`;

/** Iridescent 4D thin-film interference soap-bubble fragment shader (Act 08). */
export const SOAP_FILM_4D_VERTEX = /* glsl */ `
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

export const SOAP_FILM_4D_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_3D}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.2);

    float flow = noise(vLocalPos * 3.6 + vec3(uTime * 0.18, -uTime * 0.14, uTime * 0.11));
    float opd = (1.0 - ndv) * 6.5 + flow * 3.8 + uTime * 0.35;
    float causticVein = smoothstep(0.86, 0.99, abs(sin(flow * 14.0 + opd * 2.0))) * (0.3 + 0.7 * fresnel);
    vec3 irid = 0.52 + 0.48 * cos(opd + vec3(0.0, 2.094, 4.188));
    vec3 rimCol = mix(vec3(0.38, 0.92, 1.25), irid * 1.45, 0.72);
    float spec = safePow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.45, 0.82, 0.35)))), 28.0);

    vec3 col = rimCol * (0.25 + 1.05 * fresnel + causticVein * 0.65) + vec3(1.3, 1.35, 1.45) * spec * 0.55;
    float alpha = (0.08 + 0.62 * fresnel + causticVein * 0.18 + spec * 0.25) * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  }
`;

/** Turbulent stellar ejecta shell / shock corona after photoid relativistic impact (Act 06). */
export const PHOTOID_DEBRIS_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vLocalPos = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const PHOTOID_DEBRIS_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    float streaks = fbm(vLocalPos * 6.0 - vec3(uTime * 0.45));
    float tendrils = smoothstep(0.38, 0.82, streaks);
    float limb = safePow(clamp(1.0 - ndv * 0.65, 0.0, 1.0), 1.8);
    vec3 hotCol = mix(vec3(1.15, 0.38, 0.08), vec3(1.65, 1.18, 0.55), tendrils);
    float alpha = tendrils * limb * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(hotCol, clamp(alpha, 0.0, 0.85));
  }
`;
