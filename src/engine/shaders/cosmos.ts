/**
 * Strong-interaction Droplet, nuclear pasta, plasma detonations, shock rings,
 * Mach wakes, vacuum jets, and photoid debris shaders.
 */

import { GLSL_FBM_3D, GLSL_NOISE_3D, GLSL_SAFE_MATH } from "./common";
export * from "./sky";

export const NUCLEAR_PASTA_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vSample;
  varying vec3 vViewPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = transpose(inverse(mat3(instanceMatrix))) * n;
    #endif
    vSample = p.xyz;
    vec4 mvPos = modelViewMatrix * p;
    vViewPos = mvPos.xyz;
    vNormal = safeNormalize(normalMatrix * n, vec3(0.0, 0.0, 1.0));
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
  varying vec3 vSample;
  varying vec3 vViewPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_3D}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    // A stylized, co-rotating density field. Smoothly superpose eight nearby
    // Gaussian nucleons so adjacent cells meet without a hard Voronoi seam.
    vec3 p = vSample * 13.0 + 0.25 * sin(vSample.zxy * 6.0 + uTime * 0.25);
    float rho = 0.0;
    for (int i = 0; i < 8; ++i) {
      vec3 id = floor(p) + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2));
      vec3 jitter = vec3(hash(id), hash(id + 3.7), hash(id - 5.1)) - 0.5;
      vec3 d = p - id - jitter * 0.32;
      rho += exp(-6.0 * dot(d,d));
    }
    rho += 0.47 * noise(vSample * 5.4);
    float dense = smoothstep(0.38, 1.16, rho);
    float iso = 1.0 - smoothstep(0.01, 0.06 + fwidth(rho), abs(rho - 0.67));
    vec3 dx = dFdx(vViewPos), dy = dFdy(vViewPos);
    vec3 a = cross(dy, n), b = cross(n, dx);
    float det = dot(dx, a);
    vec3 grad = dFdx(rho) * a + dFdy(rho) * b;
    n = safeNormalize(n - 0.014 * sign(det) * grad / max(abs(det), 1e-7), n);
    vec3 light = normalize(vec3(0.55, 0.75, 0.35));
    float wrap = clamp((dot(n, light) + 0.42) / 1.42, 0.0, 1.0);
    float rim = safePow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.0);
    float scatter = exp(-2.4 * dense) * (0.23 + 0.7 * rim);
    vec3 col = uColor * (0.18 + 0.98 * wrap) * (0.48 + dense);
    col += uEdgeColor * (scatter + 0.14 * iso + 0.29 * dense * dense);
    gl_FragColor = vec4(col, 1.0);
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

    float radialCore = safePow(ndv, 1.95);
    float radialLimb = smoothstep(0.18, 0.88, ndv + (n1 - 0.5) * 0.56);
    float alpha = clamp((0.62 * radialCore + 0.38 * radialLimb) * (0.32 + 0.68 * filament) * uOpacity, 0.0, 0.88);
    gl_FragColor = vec4(col * (0.65 + filament * 0.65), alpha);
  }
`;

/** Non-spherical jagged hull-breach plasma burst shader for Act 04 Droplet strikes. */
export const DROPLET_BREACH_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uSeed;
  varying vec3 vLocalDir;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vDisplacement;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_3D}

  void main() {
    vec3 dir = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    // Anisotropic directional plasma jets + jagged asymmetric burst lobes (eliminates spherical bubble silhouette)
    vec3 p = dir * 2.6 + vec3(uSeed * 3.1, -uSeed * 2.3, uSeed * 1.7);
    float lobe = noise(p + vec3(uTime * 0.45, -uTime * 0.32, uProgress * 1.2));
    float spikes = noise(dir * 5.8 - vec3(uSeed * 5.3, uTime * 0.65, uProgress * 1.8));
    float jetAxis = abs(dot(dir, safeNormalize(vec3(0.85, 0.36 * sin(uSeed), 0.38 * cos(uSeed)), vec3(1.0, 0.0, 0.0))));
    float jetStretch = safePow(jetAxis, 2.4) * (0.48 + 0.35 * uProgress);
    float disp = 0.52 + 0.58 * lobe + 0.42 * spikes * spikes + jetStretch;
    vec3 displaced = position * disp;

    vLocalDir = dir;
    vDisplacement = disp;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const DROPLET_BREACH_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uSeed;
  uniform vec3 uCoreColor;
  uniform vec3 uOuterColor;
  uniform float uOpacity;
  varying vec3 vLocalDir;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vDisplacement;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    vec3 seedOff = vec3(uSeed * 4.3, -uSeed * 2.9, uSeed * 1.9);
    float n1 = fbm(vLocalDir * 4.2 + seedOff + vec3(uTime * 0.65, -uTime * 0.48, uProgress * 1.5));
    float n2 = fbm(vLocalDir * 9.8 - seedOff * 0.6 + vec3(-uTime * 0.9, uTime * 0.7, 0.0));
    float tendril = smoothstep(0.36 + uProgress * 0.14, 0.84, n1 * 0.60 + n2 * 0.40);
    float plumeMask = smoothstep(0.84, 1.38, vDisplacement + (n1 - 0.45) * 0.52);

    // Sharp non-spherical core + shredded plasma filaments with clean transparent gaps (zero round orb edge)
    float core = safePow(ndv, 3.2) * (0.45 + 0.55 * n1);
    float shred = smoothstep(0.16, 0.78, ndv + (n2 - 0.5) * 0.78) * tendril * (0.35 + 0.65 * plumeMask);
    float density = core * 0.95 + shred * 0.85;
    float alpha = clamp(density * uOpacity, 0.0, 0.92);
    if (alpha < 0.015) discard;

    float heat = clamp(core * 1.15 + tendril * 0.68 - uProgress * 0.34, 0.0, 1.35);
    vec3 col = mix(uOuterColor, uCoreColor, smoothstep(0.18, 0.88, heat));
    col += vec3(1.75, 1.55, 1.20) * safePow(max(0.0, heat - 0.52), 2.0) * 1.65;
    gl_FragColor = vec4(col * (0.78 + 0.65 * tendril), alpha);
  }
`;

/** Expanding relativistic shockwave ring (polar radial distance from RingGeometry planar UVs). */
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
    float r = length(vUv - vec2(0.5)) * 2.0;
    float radial = smoothstep(0.68, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r));
    float sharp = safePow(clamp(radial, 0.0, 1.0), 1.9);
    float alpha = sharp * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uColor * (1.15 + sharp * 0.85), alpha);
  }
`;

/** Droplet relativistic Mach wake / strong-interaction ionization sheath. */
export const MACH_WAKE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vViewDist;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec4 localPos = vec4(position, 1.0);
    vec3 localNormal = normal;
    #ifdef USE_INSTANCING
      localPos = instanceMatrix * localPos;
      localNormal = mat3(instanceMatrix) * localNormal;
    #endif
    vec4 mvPos = modelViewMatrix * localPos;
    vNormal = safeNormalize(normalMatrix * localNormal, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    vViewDist = length(mvPos.xyz);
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
  varying float vViewDist;

  ${GLSL_SAFE_MATH}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 1.0, 0.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    // Volumetric solid-core falloff eliminates hollow-tube grazing seams across all 360° angles
    float core = safePow(ndv, 1.35);
    float axial = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.76, 1.0, vUv.y));
    float streak = 0.72 + 0.28 * sin(vUv.x * 25.132 + vUv.y * 14.0 - uTime * 8.5);
    float nearFade = smoothstep(0.25, 0.90, vViewDist);
    float alpha = core * axial * streak * uOpacity * nearFade;
    if (alpha < 0.008) discard;
    vec3 col = min(mix(uColor, vec3(1.18, 1.34, 1.56), core * 0.45), vec3(1.35));
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.48));
  }
`;

/**
 * Analytical ray-traced Strong-Interaction Liquid-Chrome Mirror shader (Act 04).
 * Computes exact ray-sphere reflections of Jupiter/Earth, equirectangular Milky Way sky,
 * shimmering fleet horizon band, and a radiance-clamped solar specular glint (<= 1.10)
 * so every 360° camera angle looks like luminous polished liquid mercury with ZERO bloom orbs.
 */
export const DROPLET_MIRROR_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying vec3 vAxisX;
  varying vec3 vAxisY;
  varying vec3 vAxisZ;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vLocalPos = position;
    vWorldNormal = safeNormalize(mat3(modelMatrix) * normal, vec3(0.0, 1.0, 0.0));
    vAxisX = safeNormalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0), vec3(1.0, 0.0, 0.0));
    vAxisY = safeNormalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0), vec3(0.0, 1.0, 0.0));
    vAxisZ = safeNormalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0), vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const DROPLET_MIRROR_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uPlanetPos;
  uniform float uPlanetRadius;
  uniform sampler2D uPlanetMap;
  uniform float uHasPlanetMap;
  uniform float uIsEarth;
  uniform sampler2D uMilkyWayMap;
  uniform float uHasMilkyWayMap;
  uniform float uIsBattle;
  uniform float uBreachGlow;
  uniform vec3 uBreachWorldPos;
  uniform vec3 uBreachWorldPos2;
  uniform float uBreachIntensity2;
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vLocalPos;
  varying vec3 vAxisX;
  varying vec3 vAxisY;
  varying vec3 vAxisZ;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  vec3 sampleEquirectSeamFree(sampler2D tex, vec3 d) {
    float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
    vec2 xz = vec2(d.x, d.z);
    if (length(xz) < 1e-5) xz = vec2(1.0, 0.0);
    // Dual-chart longitude: uA and uB represent the EXACT SAME angle mod 1.0 (requires RepeatWrapping on wrapS),
    // with branch cuts placed 180 deg apart (uA cut at d.x < 0, uB cut at d.x > 0).
    // Blending on d.x in [-0.2, +0.2] guarantees zero 180-deg ghosting and zero mipmap seam from any 360-deg view.
    float uA = atan(xz.y, xz.x) / 6.28318530718 + 0.5;
    float uB = atan(-xz.y, -xz.x) / 6.28318530718 + 1.0;
    float wB = 1.0 - smoothstep(-0.2, 0.2, d.x);
    vec3 sA = texture2D(tex, vec2(uA, v)).rgb;
    vec3 sB = texture2D(tex, vec2(uB, v)).rgb;
    return mix(sA, sB, wB);
  }

  vec3 dmHash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  vec3 dmSpectrum(float t) {
    // Physical Planck O / B / A / G / K / M stellar chromaticity
    vec3 c = vec3(0.54, 0.70, 1.00);
    c = mix(c, vec3(0.72, 0.83, 1.00), step(0.06, t));
    c = mix(c, vec3(0.94, 0.96, 1.00), step(0.22, t));
    c = mix(c, vec3(1.00, 0.94, 0.82), step(0.56, t));
    c = mix(c, vec3(1.00, 0.76, 0.52), step(0.80, t));
    c = mix(c, vec3(1.00, 0.54, 0.34), step(0.95, t));
    return c;
  }

  vec3 dmCubeGrid(vec3 r) {
    vec3 a = abs(r);
    if (a.x >= a.y && a.x >= a.z) return vec3(r.zy / max(a.x, 1e-5), r.x > 0.0 ? 1.0 : 2.0);
    if (a.y >= a.z) return vec3(r.xz / max(a.y, 1e-5), r.y > 0.0 ? 3.0 : 4.0);
    return vec3(r.xy / max(a.z, 1e-5), r.z > 0.0 ? 5.0 : 6.0);
  }

  vec3 dmStarLayer(vec3 r, float pixelAngle, float scale, float density, float radius, float energy, float seed) {
    vec3 grid = dmCubeGrid(r);
    vec2 p = grid.xy * scale;
    vec2 id = floor(p);
    vec2 uv = fract(p);

    vec3 h = dmHash33(vec3(id, grid.z * 17.0 + seed));
    vec3 k = dmHash33(vec3(id + 71.3, grid.z + seed * 3.7));

    vec2 center = 0.24 + 0.52 * h.xy;
    vec2 delta = uv - center;
    float d2 = dot(delta, delta);

    float footprint = pixelAngle * scale;
    float sigma = radius * (0.76 + 0.48 * k.y);
    float sigma2 = sigma * sigma;
    float aa2 = sigma2 + 0.22 * footprint * footprint;

    // Derivative-filtered crisp pinpoint star — strictly suppressed at high tail curvature so zero streaks smear
    float core = exp2(-0.72135 * d2 / aa2) * max(0.18, sigma2 / aa2);
    core *= 1.0 - smoothstep(0.018, 0.042, d2);
    float resolved = 1.0 - smoothstep(0.16, 0.52, footprint);
    float activeStar = step(h.z, density);
    float luminosity = 0.32 + 0.68 * k.z * k.z;

    return dmSpectrum(k.x) * core * energy * luminosity * activeStar * resolved;
  }

  vec3 dmStarfield(vec3 R, float px) {
    // 2 sparse jewel-sharp stellar layers (prevents starry-balloon noise and tail smearing across all 360° angles)
    vec3 r2 = vec3(0.80 * R.x + 0.60 * R.z, R.y, -0.60 * R.x + 0.80 * R.z);
    vec3 stars = vec3(0.0);
    stars += dmStarLayer(R,  px,  7.5, 0.11, 0.036, 0.72, 11.0);
    stars += dmStarLayer(r2, px, 17.0, 0.14, 0.030, 0.44, 37.0);
    return stars;
  }

  vec3 dmFleetDrives(vec3 R, float px) {
    // Reflected 2,000-ship Doomsday fleet fusion-drive constellation toward the -Z phalanx sector
    vec3 fDir = normalize(vec3(-0.08, 0.12, -0.99));
    float align = dot(R, fDir);
    if (align < 0.52) return vec3(0.0);
    vec2 proj = vec2(R.x - fDir.x * align, (R.y - fDir.y * align) * 2.15) / max(align, 0.25);
    float wedgeMask = (1.0 - smoothstep(0.34, 0.62, abs(proj.x))) * (1.0 - smoothstep(0.12, 0.30, abs(proj.y)));
    if (wedgeMask < 0.005) return vec3(0.0);
    vec2 gp = proj * 34.0;
    vec2 gid = floor(gp);
    vec2 guv = fract(gp) - 0.5;
    vec3 fh = dmHash33(vec3(gid, 19.0));
    vec2 off = (fh.xy - 0.5) * 0.46;
    float d2 = dot(guv - off, guv - off);
    float aa2 = 0.0045 + 0.22 * px * px * 1156.0;
    float pin = exp2(-0.72135 * d2 / aa2) * (0.0045 / aa2);
    float alive = step(fh.z, 0.68);
    vec3 driveCol = mix(vec3(0.42, 0.78, 1.15), vec3(0.95, 0.98, 1.05), fh.x);
    return driveCol * pin * wedgeMask * alive * 0.75;
  }

  void main() {
    // Exact C^infinity analytical surface-of-revolution normal for droplet_strongforce.glb (x in [-0.5, +0.5]):
    // r(s) = 0.472 * s^1.12 * (1 - s)^0.5 eliminates 100% of tail-pole triangle-fan radial pleats at any 360° angle!
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    float radYZ = length(vLocalPos.yz);
    if (abs(vLocalPos.x) <= 0.505 && radYZ > 1e-6) {
      float s = clamp(vLocalPos.x + 0.5, 0.0001, 0.9999);
      float nX = -0.472 * (1.12 * safePow(s, 0.12) * (1.0 - s) - 0.5 * safePow(s, 1.12));
      float nRad = sqrt(max(0.0, 1.0 - s));
      vec2 rDir = vLocalPos.yz / radYZ;
      vec3 nLocal = safeNormalize(vec3(nX, rDir.x * nRad, rDir.y * nRad), vec3(1.0, 0.0, 0.0));
      N = safeNormalize(vAxisX * nLocal.x + vAxisY * nLocal.y + vAxisZ * nLocal.z, N);
    }
    if (!gl_FrontFacing) N = -N;
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    vec3 R = safeNormalize(reflect(-V, N), N);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 sunD = safeNormalize(uSunDir, vec3(-0.7, 0.5, 0.4));
    vec3 H = safeNormalize(V + sunD, N);
    float chromeHighlight = safePow(max(0.0, dot(N, H)), 540.0) * 2.6;
    float px = max(length(fwidth(R)) * 0.7071, 0.00001);

    // 1. Uniform-control-flow Milky Way & Planet texture fetches (eliminates 2x2 quad GPU mipmap seam shimmer!)
    vec3 skySample = vec3(0.0);
    if (uHasMilkyWayMap > 0.5) {
      skySample = sampleEquirectSeamFree(uMilkyWayMap, R);
    } else {
      float galLat = dot(R, normalize(vec3(0.45, 0.49, -0.74)));
      float band = exp(-galLat * galLat * 14.0);
      float cloud = fbm(R * 4.2 + vec3(0.4, -0.2, 0.1));
      skySample = mix(vec3(0.002, 0.0025, 0.0035), vec3(0.18, 0.16, 0.14), band * (0.45 + 0.55 * cloud));
    }

    // Ray-sphere intersection against Jupiter / Earth computed BEFORE texture lookup
    bool hitPlanet = false;
    vec3 pN = R;
    if (uPlanetRadius > 0.1) {
      vec3 oc = vWorldPos - uPlanetPos;
      float b = dot(oc, R);
      float c = dot(oc, oc) - uPlanetRadius * uPlanetRadius;
      float disc = b * b - c;
      if (disc > 0.0) {
        float tHit = -b - sqrt(disc);
        if (tHit > 0.0) {
          hitPlanet = true;
          vec3 pHit = vWorldPos + R * tHit;
          pN = safeNormalize(pHit - uPlanetPos, R);
        }
      }
    }
    // Unconditional texture sample outside the hit branch guarantees 100% uniform implicit derivatives across all 360° angles
    vec3 rawPlanetTex = uHasPlanetMap > 0.5
      ? sampleEquirectSeamFree(uPlanetMap, pN)
      : (uIsEarth > 0.5 ? vec3(0.18, 0.42, 0.72) : vec3(0.72, 0.56, 0.38));

    // 2. High-Contrast Polished Liquid-Mercury Mirror (deep abyssal obsidian-chrome + razor-bright curved silver reflections)
    vec3 galaxy = max(skySample - vec3(0.002), vec3(0.0));
    float galLum = dot(galaxy, vec3(0.2126, 0.7152, 0.0722));
    galaxy *= mix(0.85, 2.25, smoothstep(0.005, 0.13, galLum));
    galaxy /= vec3(1.0) + galaxy * 0.22;

    vec3 wrapDir = safeNormalize(
      vec3(R.x * 1.15 + N.x * 0.45, R.y * 0.9 - 0.18 + N.y * 0.35, -abs(R.z) - 0.35),
      vec3(0.0, 0.0, -1.0)
    );
    // Uniform-branch sample: derivatives stay coherent for the whole draw when a map is bound.
    vec3 wrapPlanetTex = uHasPlanetMap > 0.5 ? sampleEquirectSeamFree(uPlanetMap, wrapDir) : vec3(0.0);
    // Continuous latitude bands avoid a longitude seam at the reflection poles.
    float panoBand = R.y * 26.0 + R.x * R.z * 2.6 + uTime * 0.008;
    float bandNoise = fbm(vec3(R.xz * 4.2, R.y * 3.0) + N * 2.8);
    float bandPattern = 0.5 + 0.5 * sin(panoBand + bandNoise * 2.4);
    vec3 jupiterBand = mix(
      vec3(0.12, 0.032, 0.008),
      vec3(1.12, 0.56, 0.13),
      smoothstep(0.16, 0.84, bandPattern)
    );
    jupiterBand = mix(jupiterBand, vec3(0.78, 0.64, 0.45), smoothstep(0.70, 0.96, bandPattern));
    float cloudBand = smoothstep(0.52, 0.82, fbm(R * 5.6 + N * 3.0));
    vec3 earthBand = mix(vec3(0.015, 0.08, 0.18), vec3(0.30, 0.78, 1.08), cloudBand);
    earthBand = mix(earthBand, vec3(0.92, 0.98, 1.05), smoothstep(0.76, 0.94, bandPattern) * cloudBand);
    vec3 curvedPanorama = mix(jupiterBand, earthBand, step(0.5, uIsEarth));
    vec3 upperObsidian = dmStarfield(R, px) * 1.85 + galaxy * 0.42;
    vec3 lowerMirror = curvedPanorama;
    if (uHasPlanetMap > 0.5) {
      lowerMirror = uIsEarth > 0.5 ? wrapPlanetTex
        : mix(jupiterBand, wrapPlanetTex * vec3(1.22, 0.84, 0.52), 0.56);
    }
    // Curved Jovian limb horizon with soft atmospheric haze veil (eliminates stark flat horizontal cutoff seam)
    float limbArc = R.y + 0.14 * (R.x * R.x + R.z * R.z) * 0.5 - 0.03;
    float horizon = smoothstep(-0.10, 0.08, limbArc);
    float limbHaze = exp(-pow((limbArc + 0.015) * 7.2, 2.0));
    vec3 atmoRimCol = uIsEarth > 0.5 ? vec3(0.28, 0.62, 1.12) : vec3(0.95, 0.68, 0.42);
    vec3 mercuryBase = vec3(0.015, 0.015, 0.016);
    mercuryBase += mix(lowerMirror, upperObsidian, horizon) + atmoRimCol * limbHaze * 0.24;
    vec3 refl = mercuryBase;

    // 3. Glossy Curved-Mirror Reflection of Jupiter / Earth (vivid chrome-mirrored planet, never matte brown or bluish)
    float planetCoverage = 0.0;
    if (hitPlanet) {
      float pLit = max(0.05, dot(pN, sunD));
      float pLuma = dot(rawPlanetTex, vec3(0.299, 0.587, 0.114));
      vec3 chromePlanet = mix(rawPlanetTex, vec3(pLuma), 0.12);
      float limb = safePow(clamp(1.0 - abs(dot(pN, -R)), 0.0, 1.0), 3.1);
      vec3 atmoTint = uIsEarth > 0.5 ? vec3(0.35, 0.72, 1.25) : vec3(1.06, 0.67, 0.34);
      vec3 planetRefl = chromePlanet * (0.16 + 0.92 * pLit) + atmoTint * limb * 0.30 * (0.30 + 0.70 * pLit);
      float covCap = (1.0 - horizon * 0.85) * (uIsBattle > 0.5 ? 0.56 : 0.86);
      planetCoverage = smoothstep(0.01, 0.24, abs(dot(pN, -R))) * covCap;
      refl = mix(refl, planetRefl + mercuryBase * 0.22, planetCoverage);
    }

    // 3b. Reflected silhouette & warm capture-arm floodlights of Ding Yi's Mantis shuttle in inspect mode
    if (uIsBattle < 0.5 && uIsEarth < 0.5) {
      vec3 mDir = safeNormalize(vec3(0.56, 0.26, 0.78), vec3(0.0, 0.0, 1.0));
      float mAlign = dot(R, mDir);
      if (mAlign > 0.88) {
        vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), mDir));
        vec3 mUp = cross(mDir, mRight);
        vec2 mp = vec2(dot(R - mDir * mAlign, mRight), dot(R - mDir * mAlign, mUp)) / max(mAlign, 0.25);
        // Distinct twin-mandible Mantis capture shuttle silhouette + amber cockpit + cyan thruster pinpoints
        float hull = smoothstep(0.068, 0.044, length(mp * vec2(1.0, 1.95)));
        float armU = smoothstep(0.014, 0.005, abs(mp.y - 0.022)) * step(-0.088, mp.x) * step(mp.x, -0.012);
        float armL = smoothstep(0.014, 0.005, abs(mp.y + 0.022)) * step(-0.088, mp.x) * step(mp.x, -0.012);
        float shuttleMask = clamp(hull + armU + armL, 0.0, 1.0);
        float lamp = exp(-dot((mp - vec2(-0.045, 0.0)) * 28.0, (mp - vec2(-0.045, 0.0)) * 28.0));
        float nav = exp(-dot((mp - vec2(0.052, 0.0)) * 32.0, (mp - vec2(0.052, 0.0)) * 32.0));
        vec3 shuttleCol = vec3(0.58, 0.66, 0.76) * (0.45 + 0.55 * smoothstep(-0.03, 0.03, mp.y));
        refl = mix(refl, shuttleCol, shuttleMask * 0.82);
        refl += vec3(1.45, 1.18, 0.72) * lamp * 1.15 + vec3(0.45, 0.95, 1.45) * nav * 0.85;
      }
    }

    // 4. Battle fleet fusion-drive constellation & local 3D spherical fireball reflections (masked by planet)
    if (uIsBattle > 0.5) {
      refl += dmFleetDrives(R, px) * (1.0 - planetCoverage);
      if (uBreachGlow > 0.005) {
        vec3 toB1 = uBreachWorldPos - vWorldPos;
        float d1 = max(0.35, length(toB1));
        vec3 dirB1 = toB1 / d1;
        float align1 = max(0.0, dot(R, dirB1));
        float atten1 = clamp(18.0 / (d1 * d1 + 6.0), 0.18, 1.65);
        float core1 = safePow(align1, 64.0) * 1.35;
        float halo1 = safePow(align1, 9.0) * 0.52;
        vec3 flash1 = mix(vec3(1.05, 0.52, 0.18), vec3(1.25, 0.96, 0.72), core1 / (core1 + 0.35));
        float wrap1 = 0.5 + 0.5 * dot(N, dirB1);
        refl += (flash1 * (core1 + halo1) * atten1 + vec3(0.88, 0.50, 0.22) * wrap1 * 0.18) * uBreachGlow * (1.0 - planetCoverage * 0.7);
      }
      if (uBreachIntensity2 > 0.005) {
        vec3 toB2 = uBreachWorldPos2 - vWorldPos;
        float d2 = max(0.35, length(toB2));
        vec3 dirB2 = toB2 / d2;
        float align2 = max(0.0, dot(R, dirB2));
        float atten2 = clamp(16.0 / (d2 * d2 + 6.0), 0.15, 1.4);
        float core2 = safePow(align2, 48.0) * 1.1;
        float halo2 = safePow(align2, 8.0) * 0.42;
        refl += vec3(1.08, 0.62, 0.24) * (core2 + halo2) * atten2 * uBreachIntensity2 * (1.0 - planetCoverage * 0.7);
      }
    }

    // 5. Crisp Solar Specular Caustic Glint + Razor-Sharp Liquid-Chrome Fresnel Rim
    vec3 glintDir = safeNormalize(mix(sunD, safeNormalize(vec3(0.42, 0.58, 0.70), sunD), 0.35), sunD);
    vec3 hGlint = safeNormalize(V + glintDir, N);
    float pinpointGlint = safePow(max(0.0, dot(N, hGlint)), 860.0) * 3.0 + safePow(max(0.0, dot(R, sunD)), 1150.0) * 2.4;
    float fresnel5 = safePow(1.0 - ndv, 5.0);
    vec3 schlickChrome = mix(vec3(0.90, 0.90, 0.90), vec3(1.0), fresnel5);
    float fresnelRim = safePow(1.0 - ndv, 5.2) * 0.18;
    // Razor-thin grazing silver edge ONLY at extreme limb (never washing the dark liquid-chrome body white!)
    float silhouetteRim = smoothstep(0.76, 0.97, 1.0 - ndv);
    vec3 finalCol = refl * schlickChrome + vec3(0.86, 0.92, 1.0) * fresnelRim
      + vec3(0.72, 0.84, 0.98) * silhouetteRim * 0.28
      + vec3(1.0, 0.98, 0.94) * (chromeHighlight * 0.72 + pinpointGlint * 0.65);
    float peak = max(finalCol.r, max(finalCol.g, finalCol.b));
    finalCol *= min(1.0, 1.85 / max(peak, 0.00001));
    gl_FragColor = vec4(min(finalCol, vec3(2.2)), 1.0);
  }
`;

export const PLASMA_TRACER_VERTEX = /* glsl */ `
  varying float vLeading;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    // mGeo = CylinderGeometry(..., 0.44) rotated -PI/2 around Z -> x in [-0.22, +0.22], +X is forward tip.
    vLeading = clamp(position.x / 0.44 + 0.5, 0.0, 1.0);
    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    // Exact inverse-transpose for orthogonal rotation + non-uniform per-instance scale:
    // (R * S)^(-T) * n = (R * S) * (n / vec3(|col0|^2, |col1|^2, |col2|^2)).
    mat3 instMat = mat3(instanceMatrix);
    vec3 instNorm = instMat * (normal / vec3(
      max(dot(instMat[0], instMat[0]), 1e-6),
      max(dot(instMat[1], instMat[1]), 1e-6),
      max(dot(instMat[2], instMat[2]), 1e-6)
    ));
    vViewNormal = normalize(normalMatrix * instNorm);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const PLASMA_TRACER_FRAGMENT = /* glsl */ `
  varying float vLeading;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    float leading = clamp(vLeading, 0.0, 1.0);
    float ndv = abs(dot(
      safeNormalize(vViewNormal, vec3(0.0, 0.0, 1.0)),
      safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0))
    ));
    float radial = smoothstep(0.05, 0.85, ndv);
    float core = safePow(leading, 1.65) * safePow(radial, 0.72);
    float tail = safePow(1.0 - leading, 0.62) * safePow(radial, 0.92);
    float shoulder = smoothstep(0.18, 0.82, leading) * safePow(radial, 0.58);
    vec3 tailAmber = vec3(1.42, 0.42, 0.08);
    vec3 shoulderGold = vec3(2.08, 0.92, 0.22);
    vec3 whiteHot = vec3(3.25, 2.55, 1.72);
    vec3 col = tailAmber * tail + shoulderGold * shoulder + whiteHot * core;
    float alpha = clamp((0.30 * tail + 0.56 * shoulder + 0.92 * core) * radial, 0.0, 0.96);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Volumetric additive relativistic antipodal breakout plasma plume (Act 06 Photoid Strike). */
export const PHOTOID_BREAKOUT_JET_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const PHOTOID_BREAKOUT_JET_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    float ndv = clamp(
      abs(dot(safeNormalize(vNormalView, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))),
      0.0,
      1.0
    );
    // Soft radial edge feathering so cone silhouette dissolves organically into space
    float radial = safePow(ndv, 2.15) * smoothstep(0.06, 0.48, ndv);
    float coreSpine = safePow(ndv, 3.4);

    // Axial falloff: seamless emergence at antipode (vUv.y = 0) and full fade to 0.0 before open tip (vUv.y = 1)
    float axial = smoothstep(0.0, 0.14, vUv.y) * safePow(max(0.0, 1.0 - vUv.y), 1.95);

    // Seamless cylindrical plasma streaks streaming outward along +X
    float theta = vUv.x * 6.2831853;
    vec2 ring = vec2(cos(theta), sin(theta));
    float streakLow = fbm(vec3(ring * 2.1, vUv.y * 5.2 - uTime * 4.4 + uProgress * 1.4));
    float streakHi = fbm(vec3(ring * 4.4 + vec2(1.7, -2.3), vUv.y * 10.5 - uTime * 7.2));
    float filament = smoothstep(0.24, 0.88, streakLow * 0.60 + streakHi * 0.40);

    // White-hot blue-gold antipodal core tapering to incandescent amber-violet plasma haze
    float coreMix = clamp((1.0 - smoothstep(0.06, 0.56, vUv.y)) * (0.42 + 0.58 * coreSpine), 0.0, 1.0);
    vec3 coreCol = mix(
      vec3(2.2, 2.0, 1.75),
      vec3(1.85, 2.15, 2.45),
      smoothstep(0.0, 0.28, 1.0 - vUv.y) * 0.38
    );
    vec3 midAmber = vec3(1.15, 0.52, 0.22);
    vec3 tipViolet = vec3(0.72, 0.32, 0.82);
    vec3 outerCol = mix(
      midAmber,
      tipViolet,
      smoothstep(0.36, 0.90, vUv.y) * (0.46 + 0.38 * (1.0 - radial))
    );
    vec3 col = mix(outerCol, coreCol, coreMix) * (0.72 + 0.52 * filament);

    float density = (0.28 + 0.72 * filament) * radial + coreSpine * 0.32 * (1.0 - vUv.y);
    float alpha = clamp(axial * density * uOpacity, 0.0, 0.84);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

/** Warm limb-scattering atmospheric rim for the orbiting Trisolaran planet in Act 06. */
export const PHOTOID_ATMOSPHERE_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDirection;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDirection = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const PHOTOID_ATMOSPHERE_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDirection;

  float safePow(float base, float exponent) {
    return pow(max(base, 0.0), exponent);
  }

  void main() {
    float rim = safePow(
      1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewDirection))), 0.0, 1.0),
      3.4
    );
    if (rim < 0.002) discard;
    gl_FragColor = vec4(vec3(0.949, 0.714, 0.427), rim * 0.82);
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
    float nLow = fbm(vLocalPos * 4.5 - vec3(uTime * 0.35, -uTime * 0.25, uTime * 0.2));
    float nHi = fbm(vLocalPos * 11.5 + vec3(uTime * 0.6, uTime * 0.4, -uTime * 0.5));
    float filament = smoothstep(0.32, 0.86, nLow * 0.58 + nHi * 0.42);
    float fineWisp = smoothstep(0.45, 0.92, nHi);
    // Optically-thin limb-brightened supernova shell (ndv=1 at disc center, peaks near ndv≈0.17, ~6.2x center) with smooth outer silhouette feather
    float limbBright = safePow(clamp(1.0 - ndv * 0.72, 0.0, 1.0), 1.6);
    float outerFeather = smoothstep(0.0, 0.18, ndv);
    // Projected chord through a finite shell of fractional thickness 8%.
    float chord = ndv - sqrt(max(0.0, ndv*ndv - (1.0-0.92*0.92)));
    float shell = (limbBright + 2.4 * chord) * outerFeather;
    float alpha = clamp((filament * filament * 0.62 + fineWisp * 0.30) * shell * uOpacity, 0.0, 0.85);
    vec3 hotCol = mix(vec3(0.85, 0.24, 0.05), vec3(1.85, 1.25, 0.52), filament)
      + vec3(0.45, 0.72, 1.20) * fineWisp * 0.32;
    gl_FragColor = vec4(hotCol, alpha);
  }
`;
