/**
 * Deep-space cosmology, 4D soap film, 2D foil, phase-faded orbits, plasma bursts, and Mach wake shaders.
 */

import { GLSL_FBM_3D, GLSL_NOISE_3D, GLSL_SAFE_MATH } from "./common";

export const MILKY_WAY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const MILKY_WAY_FRAGMENT = /* glsl */ `
  varying vec3 vDir;

  ${GLSL_FBM_3D}

  void main() {
    vec3 d = normalize(vDir);
    // Tilt galactic plane by 60.2 deg relative to ecliptic
    vec3 galNormal = normalize(vec3(0.45, 0.49, -0.74));
    float lat = dot(d, galNormal);
    float band = exp(-lat * lat * 18.0);
    float core = pow(max(0.0, dot(d, normalize(vec3(-0.62, -0.22, -0.75)))), 4.0) * band;

    float dustNoise = fbm(d * 5.5);
    float darkRift = smoothstep(0.42, 0.7, dustNoise) * exp(-lat * lat * 72.0);
    float cloud = fbm(d * 3.2 + 4.1);

    vec3 deepSpace = vec3(0.002, 0.004, 0.011);
    vec3 sapphireArm = vec3(0.022, 0.044, 0.088);
    vec3 bulgeGold = vec3(0.11, 0.072, 0.036);

    vec3 col = deepSpace;
    col += sapphireArm * band * (0.45 + 0.75 * cloud);
    col += bulgeGold * core * 0.85;
    // Dust lanes absorb light authentically
    col *= 1.0 - darkRift * 0.62;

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
    float band = exp(-pow(refracted.y * 2.6 + swirl * 0.4, 2.0));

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
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHeight;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vHeight = position.y;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 1.0, 0.0));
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

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float sweepR = 0.06 + uProgress * 0.96;
    float inside = 1.0 - smoothstep(sweepR - 0.045, sweepR + 0.015, r);
    float edge = exp(-pow((r - sweepR) * 32.0, 2.0));

    // Dual-vector crystalline lattice & golden annihilation shockwave front
    vec2 grid = abs(fract(vUv * 26.0 - 0.5) - 0.5) / max(fwidth(vUv * 26.0), vec2(1e-4));
    float gLine = 1.0 - min(min(grid.x, grid.y), 1.0);
    float radRing = exp(-pow(fract(r * 14.0 - uTime * 0.45) - 0.5, 2.0) * 65.0) * 0.35;

    float wave = 0.5 + 0.5 * sin(r * 26.0 - uTime * 2.6);
    float shimmer = 0.5 + 0.5 * cos(p.x * 18.0 - p.y * 15.0 + uTime * 1.9);
    vec3 foilA = vec3(0.05, 0.14, 0.26);
    vec3 foilB = vec3(0.32, 0.78, 0.98);
    vec3 irid = vec3(0.84, 0.54, 1.05) * shimmer * 0.38;
    vec3 foil = mix(foilA, foilB, wave * 0.32 + gLine * 0.52) + irid + vec3(0.45, 0.85, 1.15) * radRing;
    vec3 rim = mix(vec3(0.62, 1.25, 1.55), vec3(1.65, 1.08, 0.52), 0.65) * edge;

    vec3 col = foil * inside + rim;
    float alpha = clamp(inside * (0.20 + gLine * 0.28) + edge * 0.86, 0.0, 0.92);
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

  void main() {
    float phaseGain = 1.0;
    if (dot(uHeadPos, uHeadPos) > 1e-6) {
      vec2 h = normalize(uHeadPos.xz);
      vec2 p = normalize(vLocalPos.xz + vec2(1e-6, 0.0));
      float d = dot(p, h);
      float side = h.x * p.y - h.y * p.x;
      // Bright leading arc + soft trailing tail
      phaseGain = 0.32 + 0.68 * smoothstep(-0.9, 0.95, d) + 0.18 * max(0.0, side);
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

/** HDR energy/motion ribbon trail (uv.x: 0 tail -> 1 head, uv.y: transverse 0..1). */
export const RIBBON_TRAIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const RIBBON_TRAIL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  ${GLSL_SAFE_MATH}

  void main() {
    float headFade = safePow(clamp(vUv.x, 0.0, 1.0), 1.65);
    float widthShape = max(0.0, sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265));
    float alpha = headFade * safePow(widthShape, 0.9) * uOpacity;
    if (alpha < 0.008) discard;
    vec3 col = mix(uColor, vec3(1.4, 1.35, 1.25), headFade * 0.45);
    gl_FragColor = vec4(col, alpha);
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
    float axial = safePow(clamp(vUv.y, 0.0, 1.0), 1.35) * smoothstep(1.0, 0.84, vUv.y);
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
    vec3 irid = 0.52 + 0.48 * cos(opd + vec3(0.0, 2.094, 4.188));
    vec3 rimCol = mix(vec3(0.38, 0.92, 1.25), irid * 1.45, 0.68);
    float spec = safePow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.45, 0.82, 0.35)))), 28.0);

    vec3 col = rimCol * (0.25 + 1.05 * fresnel) + vec3(1.3, 1.35, 1.45) * spec * 0.55;
    float alpha = (0.08 + 0.62 * fresnel + spec * 0.25) * uOpacity;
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
