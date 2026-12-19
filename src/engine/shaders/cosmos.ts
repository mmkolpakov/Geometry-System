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
      // Sample real NASA SVS 4851 Gaia DR2 + Tycho-2 celestial sky map seam-free (dual-chart longitude)
      float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
      vec2 xz = vec2(d.x, d.z);
      if (length(xz) < 1e-5) xz = vec2(1.0, 0.0);
      float uA = atan(xz.y, xz.x) / 6.28318530718 + 0.5;
      float uB = atan(-xz.y, -xz.x) / 6.28318530718 + 1.0;
      float wB = smoothstep(0.2, -0.2, d.x);
      vec3 skyTex = mix(
        texture2D(uMilkyWayMap, vec2(uA, v)).rgb,
        texture2D(uMilkyWayMap, vec2(uB, v)).rgb,
        wB
      );
      vec3 deepBase = vec3(0.00022, 0.00024, 0.00030);
      vec3 col = deepBase + skyTex * 0.62;
      gl_FragColor = vec4(col, 1.0);
      return;
    }

    // Synchronous analytical Milky Way fallback while WebP loads
    vec3 galNormal = normalize(vec3(0.45, 0.49, -0.74));
    float lat = dot(d, galNormal);
    float band = exp(-lat * lat * 18.0);
    vec3 deepSpace = vec3(0.00022, 0.00024, 0.00030);
    vec3 col = deepSpace;
    if (band > 0.004) {
      float core = pow(max(0.0, dot(d, normalize(vec3(-0.62, -0.22, -0.75)))), 4.0) * band;
      float warp = fbm(d * 4.5);
      float dustRift = smoothstep(0.42, 0.72, fbm(d * 11.0 + warp * 0.65)) * exp(-lat * lat * 82.0);
      float starCloud = fbm(d * 24.0) * band;
      float cloud = fbm(d * 3.2 + 4.1);
      float bulgeScatter = exp(-lat * lat * 48.0) * core;

      vec3 sapphireArm = vec3(0.032, 0.035, 0.042);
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
  attribute float aHiddenW;
  attribute vec2 aPatchUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHiddenW;
  varying vec2 vPatchUv;

  ${GLSL_SAFE_MATH}

  void main() {
    vHiddenW = aHiddenW;
    vPatchUv = aPatchUv;
    vec4 localPos = vec4(position, 1.0);
    vec3 localNormal = normal;
    #ifdef USE_INSTANCING
      localPos = instanceMatrix * localPos;
      localNormal = mat3(instanceMatrix) * localNormal;
    #endif
    vec4 mvPos = modelViewMatrix * localPos;
    vNormal = safeNormalize(normalMatrix * localNormal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CALABI_YAU_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHiddenW;
  varying vec2 vPatchUv;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    if (!gl_FrontFacing) n = -n;
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.5);
    float key = 0.20 + 0.80 * safePow(max(0.0, dot(n, normalize(vec3(0.45, 0.85, 0.4)))), 1.4);
    float backFill = 0.18 * max(0.0, dot(n, normalize(vec3(-0.6, -0.5, -0.6))));
    float spec = safePow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.4, 0.8, 0.5)))), 96.0);

    // Map hidden 4th coordinate wHidden in [-1.2, 1.2] across deep sapphire-obsidian -> sapphire -> molten gold
    float w01 = clamp(vHiddenW * 0.48 + 0.5, 0.0, 1.0);
    vec3 deepObsidian = vec3(0.025, 0.065, 0.16);
    vec3 sapphire = vec3(0.08, 0.42, 0.76);
    vec3 moltenGold = vec3(1.18, 0.76, 0.22);
    vec3 baseCol = w01 < 0.5
      ? mix(deepObsidian, sapphire, w01 * 2.0)
      : mix(sapphire, moltenGold, (w01 - 0.5) * 2.0);

    // Subtle back-lit translucent subsurface sheen + cosine phase iridescence along grazing curvature
    float backLit = safePow(max(0.0, dot(-v, normalize(vec3(0.45, 0.85, 0.4)))), 2.8) * (0.28 + 0.72 * fresnel);
    vec3 iridescence = 0.5 + 0.5 * cos(6.28318 * (w01 * 0.62 + (1.0 - ndv) * 0.45 + vec3(0.0, 0.28, 0.56)));

    // Analytical screen-space holomorphic coordinate grid lines across all 25 Fermat patches
    vec2 gCoord = vPatchUv * 4.0;
    vec2 gridFw = clamp(fwidth(gCoord), vec2(0.004), vec2(0.25));
    vec2 gridDist = abs(fract(gCoord - 0.5) - 0.5) / gridFw;
    float gridLine = 1.0 - min(min(gridDist.x, gridDist.y), 1.0);

    vec3 rimCol = mix(vec3(0.28, 0.78, 1.28), vec3(1.42, 0.94, 0.34), w01);
    vec3 col = baseCol * (key + backFill)
      + rimCol * (fresnel * 0.88 + gridLine * 0.12)
      + iridescence * (fresnel * 0.36 + backLit * 0.42)
      + vec3(1.42, 1.28, 1.02) * spec * 1.35;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const WORMHOLE_PORTAL_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vCamWorld;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormal = safeNormalize(mat3(modelMatrix) * normal, vec3(0.0, 1.0, 0.0));
    vCamWorld = cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WORMHOLE_PORTAL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uThroatB0;
  uniform float uRecollapse;
  uniform vec3 uPortalCenter;
  uniform float uPortalScale;
  uniform sampler2D uStarEnvMap;
  uniform float uHasStarEnv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vCamWorld;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_3D}

  vec3 sampleCosmos(vec3 dir) {
    if (uHasStarEnv > 0.5) {
      vec3 nd = safeNormalize(dir, vec3(0.0, 0.0, 1.0));
      float v = asin(clamp(nd.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
      vec2 xz = vec2(nd.x, nd.z);
      if (length(xz) < 1e-5) xz = vec2(1.0, 0.0);
      float uA = atan(xz.y, xz.x) / 6.28318530718 + 0.5;
      float uB = atan(-xz.y, -xz.x) / 6.28318530718 + 1.0;
      vec3 texCol = mix(
        texture2D(uStarEnvMap, vec2(uA, v)).rgb,
        texture2D(uStarEnvMap, vec2(uB, v)).rgb,
        smoothstep(0.2, -0.2, nd.x)
      );
      return pow(max(texCol, vec3(0.0)), vec3(1.12)) * 1.05;
    }
    float galLat = dot(dir, normalize(vec3(0.45, 0.49, -0.74))) * 4.5;
    float band = exp(-(galLat * galLat));
    float neb = noise(dir * 4.8 + vec3(0.2, 0.1, -0.1));
    float stars = safePow(max(0.0, noise(dir * 38.0)), 10.0) * 4.2;
    return vec3(0.002, 0.0025, 0.004) + vec3(0.04, 0.045, 0.058) * band * (0.5 + 0.6 * neb) + vec3(0.92, 0.94, 1.0) * stars;
  }

  vec3 samplePocket647(vec3 dir) {
    // Coherent sunlit Universe 647 pastoral sanctuary visible through the Gate aperture
    float horizon = exp(-dir.y * dir.y * 6.5);
    float swirl = noise(dir * 3.8 + vec3(uTime * 0.025, -uTime * 0.015, 0.0));
    float meadow = smoothstep(-0.38, 0.04, -dir.y);
    float skyDome = smoothstep(-0.04, 0.65, dir.y);
    // Warm miniature artificial sun nestled in upper sky vault
    vec3 miniSunDir = normalize(vec3(0.32, 0.42, -0.84));
    float sunDot = max(0.0, dot(dir, miniSunDir));
    vec3 miniSun = vec3(1.15, 0.92, 0.56) * (smoothstep(0.985, 0.998, sunDot) * 0.85 + safePow(sunDot, 16.0) * 0.35);
    // Pastoral hillside contour & warm golden horizon glow
    float hills = smoothstep(0.01, -0.05, dir.y - (0.045 * sin(dir.x * 5.0 + 0.6) + 0.02));
    vec3 goldHorizon = mix(vec3(0.18, 0.14, 0.06), vec3(0.76, 0.62, 0.38), horizon * (0.68 + 0.32 * swirl));
    vec3 meadowGreen = mix(vec3(0.16, 0.44, 0.20), vec3(0.34, 0.58, 0.24), 0.5 + 0.5 * swirl) * max(meadow, hills * 0.85);
    vec3 upperDome = mix(vec3(0.18, 0.36, 0.58), vec3(0.09, 0.22, 0.48), skyDome) * skyDome;
    // Band-limited (fwidth-damped) faint stars peeking through upper supermembrane vault
    float fw = max(fwidth(dir.x), max(fwidth(dir.y), fwidth(dir.z)));
    float starAa = clamp(1.0 - fw * 18.0, 0.0, 1.0);
    float starField = smoothstep(0.82, 0.95, noise(dir * 12.0));
    float stars = starField * starAa * smoothstep(0.28, 0.72, dir.y) * 0.42;
    vec3 pocketCol = vec3(0.04, 0.06, 0.10) + goldHorizon + meadowGreen + upperDome + miniSun + vec3(0.95, 0.90, 0.78) * stars;
    return min(pocketCol * mix(vec3(0.84, 0.92, 1.06), vec3(1.08, 1.02, 0.94), uRecollapse), vec3(1.15));
  }

  void main() {
    vec3 rayOrigin = vCamWorld - uPortalCenter;
    vec3 rayDir = safeNormalize(vWorldPos - vCamWorld, vec3(0.0, 0.0, -1.0));
    float outerR = max(1.55, uThroatB0 * 2.95);

    // Intersect analytical sphere of radius outerR centered at origin
    float bHalf = dot(rayOrigin, rayDir);
    float cTerm = dot(rayOrigin, rayOrigin) - outerR * outerR;
    float disc = max(0.0, bHalf * bHalf - cTerm);
    float tHit = -bHalf - sqrt(disc);
    vec3 entryPos = rayOrigin + rayDir * max(0.0, tHit);

    // Impact parameter relative to scaled optical throat radius framed cleanly inside the Universe 647 Gate doorway
    vec3 crossOrb = cross(entryPos, rayDir);
    float bImpact = length(crossOrb);
    float b0 = clamp(uThroatB0 * 0.15, 0.06, 0.165) * max(0.1, uPortalScale);

    // Exact Ellis-Morris-Thorne null-geodesic integral along proper radial coordinate l
    bool crossedThroat = bImpact < b0;
    float deltaPhi = 0.0;
    if (crossedThroat) {
      float lMax = sqrt(max(0.0, outerR * outerR - b0 * b0));
      float dl = lMax / 24.0;
      float bDiff2 = max(1e-4, b0 * b0 - bImpact * bImpact);
      for (int i = 0; i < 24; i++) {
        float lMid = (float(i) + 0.5) * dl;
        float r2 = b0 * b0 + lMid * lMid;
        deltaPhi += (2.0 * bImpact * dl) / sqrt(r2 * (bDiff2 + lMid * lMid));
      }
    } else {
      float sMax = sqrt(max(0.0, outerR * outerR - bImpact * bImpact));
      float ds = sMax / 24.0;
      float bOver2 = max(1e-4, bImpact * bImpact - b0 * b0);
      for (int i = 0; i < 24; i++) {
        float sMid = (float(i) + 0.5) * ds;
        float s2 = sMid * sMid;
        deltaPhi += (2.0 * bImpact * ds) / sqrt(max(1e-5, (bImpact * bImpact + s2) * (bOver2 + s2)));
      }
    }

    float flatSweep = 2.0 * acos(clamp(bImpact / outerR, 0.0, 1.0));
    float totalDefl = clamp(deltaPhi - flatSweep, -12.0, 12.0);

    vec3 rotAxis = safeNormalize(crossOrb, vec3(0.0, 1.0, 0.0));
    float ca = cos(totalDefl);
    float sa = sin(totalDefl);
    vec3 deflectedDir = rayDir * ca + cross(rotAxis, rayDir) * sa + rotAxis * dot(rotAxis, rayDir) * (1.0 - ca);
    deflectedDir = safeNormalize(deflectedDir, rayDir);

    // Inside Universe 647 looking out through the matte-black Gate: throat opens to parent cosmos, outer rim bends local light
    vec3 col = crossedThroat
      ? sampleCosmos(deflectedDir) * mix(vec3(0.76, 0.88, 1.24), vec3(1.05, 1.02, 0.96), uRecollapse)
      : samplePocket647(deflectedDir);

    // Balanced Einstein photon-sphere ring precisely where b_impact -> b0 (amber recollapse vs cool heat-death shift)
    float eDelta = (bImpact - b0) / max(0.014, b0 * 0.11);
    float einstein = exp(-(eDelta * eDelta));
    float eCaustic = exp(-(eDelta * eDelta) * 5.2);
    vec3 ringTint = mix(
      vec3(0.38, 0.72, 1.25),
      mix(vec3(0.48, 1.12, 1.55), vec3(1.52, 1.02, 0.38), crossedThroat ? 0.68 : 0.30),
      uRecollapse
    );
    col += ringTint * (einstein * mix(0.58, 0.82, uRecollapse) + eCaustic * 0.42);

    // Soft sphere silhouette fade at outer portal rim
    vec3 surfN = safeNormalize(vNormal, vec3(0.0, 1.0, 0.0));
    float rimFade = smoothstep(0.02, 0.28, abs(dot(surfN, -rayDir)));
    float outerLensFade = 1.0 - smoothstep(b0 * 1.04, outerR * 0.94, bImpact);
    float baseAlpha = crossedThroat
      ? (0.14 + 0.64 * rimFade)
      : (0.42 * outerLensFade * rimFade);
    gl_FragColor = vec4(col, clamp(baseAlpha + 0.34 * einstein, 0.0, 0.86));
  }
`;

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
      // 2-arm inspiral gravitational quadrupole wave co-rotating & trailing behind orbiting binary (+Y rotation -> az decreases)
      float phase = -2.0 * az + r * 3.8 - uTime * 4.8;
      float ramp = smoothstep(0.0, 0.45, r);
      float denom = 1.0 + r * 0.42;
      float env = (0.22 * ramp) / denom;
      float ripple = sin(phase) * env;
      pos.y = ripple;
      if (r > 0.04) {
        float dR = (3.8 * cos(phase) * env) - sin(phase) * (0.22 * 0.42 * ramp) / (denom * denom);
        float dAz = (-2.0 * cos(phase) * env) / r;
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
  uniform float uCurvatureK;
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

    // Polar UV grid: fade azimuth lines smoothly at north AND spherical south pole (when K -> +1)
    float radLines = 12.0;
    float azLines = 24.0;
    float radialCoord = vUv.y * radLines;
    float rDist = abs(fract(radialCoord - 0.5) - 0.5) / max(fwidth(radialCoord), 1e-4);
    float rLine = 1.0 - min(rDist, 1.0);

    float azSin = abs(sin(vUv.x * 3.14159265359 * azLines));
    float azWidth = max(fwidth(vUv.x * 3.14159265359 * azLines), 1e-4);
    float poleFade = smoothstep(0.03, 0.14, vUv.y) * (1.0 - smoothstep(0.86, 0.99, vUv.y) * smoothstep(0.55, 0.98, uCurvatureK));
    float azLine = (1.0 - smoothstep(0.0, azWidth * 1.4, azSin)) * poleFade;

    float line = max(rLine, azLine);
    float majorR = 1.0 - min(abs(fract(vUv.y * 4.0 - 0.5) - 0.5) / max(fwidth(vUv.y * 4.0), 1e-4), 1.0);

    // Constant obsidian-slate geometry palette across ALL curvatures (does not shift hue with K)
    vec3 surfCol = vec3(0.022, 0.038, 0.072);
    vec3 lineCol = vec3(0.44, 0.86, 1.04);

    if (uGwActive > 0.5) {
      vec3 gwNeg = vec3(0.04, 0.14, 0.26);
      vec3 gwPos = vec3(0.28, 0.16, 0.06);
      surfCol = mix(gwNeg, gwPos, smoothstep(-0.18, 0.18, vHeight));
    }

    vec3 col = surfCol * key + lineCol * (line * 0.94 + majorR * 0.48 + fresnel * 0.32);
    gl_FragColor = vec4(col, 0.92);
  }
`;

/** York extrinsic curvature theta(x) shell for Alcubierre vs Bobrick-Martire-Fuchs warp drive (Act 07). */
export const WARP_METRIC_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const WARP_METRIC_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uBeta;
  uniform float uFtlViolation;
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float rim = safePow(1.0 - ndv, 3.4);

    // York expansion scalar theta(x) ~ (x_bow / r) along bow (+X) vs stern (-X)
    vec3 dir = safeNormalize(vLocalPos, vec3(1.0, 0.0, 0.0));
    float bow = dir.x;
    float wave = 0.72 + 0.28 * sin(vLocalPos.x * 5.0 - uTime * 3.8 * (0.4 + uBeta));
    vec3 contractBow = vec3(0.28, 0.85, 1.35);
    vec3 expandStern = vec3(1.38, 0.62, 0.18);
    vec3 thetaCol = bow >= 0.0
      ? mix(vec3(0.18, 0.45, 0.75), contractBow, bow)
      : mix(vec3(0.18, 0.45, 0.75), expandStern, -bow);

    // FTL v >= c introduces NEC-violating negative-energy crimson belt at equator
    float eqBelt = exp(-dir.x * dir.x * 9.0) * uFtlViolation;
    thetaCol = mix(thetaCol, vec3(1.45, 0.22, 0.38), eqBelt * 0.88);

    // Seamless gravitational lensing warp volume (zero hard soap-bubble eggshell silhouette)
    float outerSoft = safePow(ndv, 1.35) * smoothstep(0.0, 0.45, ndv);
    float metricBands = 0.62 + 0.38 * sin(vLocalPos.x * 14.0 - uTime * 4.6 * (0.4 + uBeta));
    float volumeTerm = outerSoft * metricBands;

    float alpha = (volumeTerm * 0.34 + eqBelt * outerSoft * 0.38) * wave;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(thetaCol * (0.72 + volumeTerm * 0.62), clamp(alpha, 0.0, 0.42));
  }
`;

/** Hyperplane-sliced 4D polytope facets & struts color-coded by 4th coordinate w (Act 08). */
export const SLICE_4D_STRUT_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = viewMatrix * wp;
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const SLICE_4D_STRUT_FRAGMENT = /* glsl */ `
  uniform float uSliceW;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 1.0, 0.0));
    if (!gl_FrontFacing) n = -n;
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.8);
    float key = 0.08 + 0.52 * safePow(max(0.0, dot(n, normalize(vec3(0.45, 0.85, 0.5)))), 1.5);
    float spec = safePow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.45, 0.85, 0.5)))), 48.0);
    float wTint = clamp(uSliceW * 0.5 + 0.5, 0.0, 1.0);
    vec3 obsidianSapphire = mix(vec3(0.008, 0.025, 0.075), vec3(0.04, 0.22, 0.52), wTint);
    vec3 crystalCol = mix(obsidianSapphire, vec3(0.78, 0.46, 0.12), smoothstep(0.55, 1.0, wTint));
    vec3 rimCol = mix(vec3(0.32, 0.88, 1.45), vec3(1.45, 0.92, 0.34), wTint);
    vec3 finalCol = crystalCol * key + rimCol * fresnel * 1.1 + vec3(1.38, 1.42, 1.5) * spec * 1.25;
    gl_FragColor = vec4(finalCol, clamp(uOpacity * (0.58 + 0.42 * fresnel), 0.0, 0.94));
  }
`;

/** 3-sphere S^3 hyperslice vault boundary for Droplet 4D ambush (Act 08). */
export const SPHERE_VAULT_4D_VERTEX = /* glsl */ `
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

export const SPHERE_VAULT_4D_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSliceW;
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
    float flow = noise(vLocalPos * 4.2 + vec3(uTime * 0.14, uSliceW * 2.5, -uTime * 0.12));
    float cutBand = exp(-vLocalPos.y * vLocalPos.y * 28.0) * (0.45 + 0.55 * abs(uSliceW));
    float opd = (1.0 - ndv) * 6.0 + flow * 3.5 + uSliceW * 2.8;
    vec3 irid = 0.52 + 0.48 * cos(opd + vec3(0.0, 2.094, 4.188));
    vec3 col = irid * (0.35 + 1.05 * fresnel) + vec3(1.55, 1.15, 0.45) * cutBand * 0.72;
    float alpha = (0.12 + 0.65 * fresnel + cutBand * 0.28) * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
  }
`;

export const DUAL_VECTOR_FOIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vOffset;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vOffset = position.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const DUAL_VECTOR_FOIL_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform vec2 uSunWorld;
  uniform vec2 uFoilOrigin;
  uniform float uWaveRadius;
  varying vec2 vUv;
  varying vec2 vOffset;

  ${GLSL_NOISE_2D}

  void main() {
    vec2 dp = vOffset / max(uWaveRadius, 0.2);
    float r = length(dp);
    float sweepR = clamp(0.06 + uProgress * 0.96, 0.02, 1.05);
    float inside = 1.0 - smoothstep(sweepR - 0.04, sweepR + 0.015, r);
    float dEdge = (r - sweepR) * 34.0;
    float edge = exp(-(dEdge * dEdge));

    vec2 sunRel = (vOffset + uFoilOrigin - uSunWorld) / 3.2;
    float sunDist = length(sunRel);
    vec2 swirl = vec2(-sunRel.y, sunRel.x) / (sunDist + 0.18);
    float eddyN = fbm2(sunRel * 3.0 + vec2(uTime * 0.04, -uTime * 0.03));
    vec2 curlOffset = vec2(cos(eddyN * 6.283), sin(eddyN * 6.283)) * 0.42;
    vec2 flowDir = normalize(swirl + curlOffset + vec2(1e-4, 0.0));
    vec2 flowNorm = vec2(-flowDir.y, flowDir.x);

    vec2 strokeUv = vec2(dot(sunRel, flowDir) * 3.8 + uTime * 0.12, dot(sunRel, flowNorm) * 19.0 + eddyN * 3.5);
    float stroke = fbm2(strokeUv);
    float impasto = smoothstep(0.28, 0.82, stroke);

    float angle = atan(sunRel.y, sunRel.x);
    float spiral = 0.5 + 0.5 * sin(sunDist * 18.0 - angle * 3.0 - uTime * 1.4 + stroke * 2.4);
    float solarCore = exp(-sunDist * sunDist * 14.0);

    vec3 ultramarine = vec3(0.035, 0.095, 0.28);
    vec3 cobalt = vec3(0.11, 0.34, 0.72);
    vec3 turquoise = vec3(0.34, 0.78, 0.94);
    vec3 cadmiumGold = vec3(1.18, 0.78, 0.24);
    vec3 ivoryFlare = vec3(1.65, 1.48, 1.12);

    vec3 paint = mix(ultramarine, cobalt, impasto * 0.85);
    paint = mix(paint, turquoise, smoothstep(0.55, 0.92, spiral * stroke) * 0.72);
    float goldVein = smoothstep(0.58, 0.86, stroke * (0.45 + 0.55 * cos(sunDist * 11.0 + angle * 2.0 - uTime * 0.7)));
    paint = mix(paint, cadmiumGold, max(goldVein * 0.75, solarCore * 0.92));
    paint += ivoryFlare * solarCore * 0.65;

    // Broken arcs advect with the wavefront while the longer brush strokes orbit the Sun.
    float az = atan(dp.y, dp.x + 1e-6);
    float phase = 82.0 * (r - sweepR) + az * 2.0 + 3.4 * eddyN - 0.65 * uTime;
    float ridgeAa = 1.0 - smoothstep(0.8, 3.0, fwidth(phase));
    float curl = cos(phase + 0.52 * sin(az * 5.0 + r * 19.0));
    float ridges = smoothstep(0.71, 0.99, curl) * (0.18 + 0.82 * impasto) * ridgeAa;
    float glints = smoothstep(0.1, 0.87, sin(az * 9.0 - 34.0 * r + uTime + stroke * 5.0));
    paint += mix(turquoise, cadmiumGold, glints) * ridges * 0.92;

    float slip = uProgress < 0.3 ? exp(-dot(dp, dp) * 280.0) * (1.0 - smoothstep(0.12, 0.3, uProgress)) : 0.0;
    vec3 rim = mix(vec3(0.65, 1.32, 1.65), vec3(1.75, 1.12, 0.48), 0.55) * edge;

    vec3 col = paint * inside + rim + vec3(1.2, 1.6, 1.9) * slip;
    float alpha = clamp(inside * (0.34 + impasto * 0.38 + solarCore * 0.24 + ridges * 0.25) + edge * 0.92 + slip * 0.85, 0.0, 0.95);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const UNFOLD_2D_VERTEX = /* glsl */ `
  uniform float uCollapse;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying float vCollapse;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vCollapse = clamp(uCollapse, 0.0, 1.0);
    // Unfold sphere smoothly into y = 0 planar spiral painting without losing world surface continuity
    vec3 pos = position;
    float spread = 1.0 + vCollapse * 0.62;
    pos.x *= spread;
    pos.z *= spread;
    pos.y *= max(0.015, 1.0 - vCollapse * 0.985);
    vNormal = safeNormalize(normalMatrix * mix(normal, vec3(0.0, 1.0, 0.0), vCollapse * 0.85), vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const UNFOLD_2D_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying float vCollapse;

  vec2 unfoldVortex(vec2 p, vec2 c, float radius, float spin) {
    vec2 q = p - c;
    float a = spin * exp(-dot(q, q) / max(1e-4, radius * radius));
    float s = sin(a);
    float k = cos(a);
    return c + mat2(k, s, -s, k) * q;
  }

  void main() {
    float f = smoothstep(0.08, 0.96, vCollapse);
    // Counter-rotating Van Gogh impasto vortices stretching planetary bands into 2D painting strokes
    vec2 p = vUv * 2.0 - 1.0;
    vec2 q = p;
    q = unfoldVortex(q, vec2(-0.32,  0.18), 0.52,  3.8 * f);
    q = unfoldVortex(q, vec2( 0.36, -0.14), 0.40, -4.4 * f);
    q = unfoldVortex(q, vec2( 0.04,  0.48), 0.30,  2.6 * f);
    q.x += 0.055 * f * sin(12.0 * q.y + 2.1 * sin(5.0 * q.x) - uTime * 0.25 * (1.0 - f));
    vec2 swirlUv = vec2(q.x * 0.5 + 0.5, clamp(q.y * 0.5 + 0.5, 0.002, 0.998));

    vec3 tex = texture2D(uMap, mix(vUv, swirlUv, f)).rgb;
    float key = 0.42 + 0.58 * max(0.0, dot(normalize(vNormal), normalize(vec3(0.45, 0.85, 0.35))));

    // Derivative-filtered painted brushstroke ridges (zero shimmer, freezes once 2D collapse finishes)
    float phase = 145.0 * q.y + 4.5 * sin(8.5 * q.x) + 2.2 * sin(19.0 * q.x + 6.5 * q.y);
    float aa = 1.0 - smoothstep(0.8, 3.14, fwidth(phase));
    float stroke = pow(0.5 + 0.5 * cos(phase), 4.0) * aa;

    vec3 painted = tex * (1.0 + f * 0.28 * (stroke - 0.22)) + f * stroke * vec3(0.14, 0.095, 0.042);
    vec3 col = mix(tex * key, painted, f * 0.85);
    gl_FragColor = vec4(col, 1.0);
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

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = safeNormalize(mat3(modelMatrix) * normal, vec3(0.0, 1.0, 0.0));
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
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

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
    float wB = smoothstep(0.2, -0.2, d.x);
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

    vec2 center = 0.22 + 0.56 * h.xy;
    vec2 delta = uv - center;
    float d2 = dot(delta, delta);

    float footprint = pixelAngle * scale;
    float sigma = radius * (0.72 + 0.56 * k.y);
    float sigma2 = sigma * sigma;
    float aa2 = sigma2 + 0.18 * footprint * footprint;

    // Derivative-filtered energy-preserving Gaussian pinpoint star
    float core = exp2(-0.72135 * d2 / aa2) * (sigma2 / aa2);
    core *= 1.0 - smoothstep(0.0256, 0.0484, d2);
    float resolved = 1.0 - smoothstep(0.24, 0.62, footprint);
    float activeStar = step(h.z, density);
    float luminosity = 0.28 + 0.72 * k.z * k.z;

    return dmSpectrum(k.x) * core * energy * luminosity * activeStar * resolved;
  }

  vec3 dmStarfield(vec3 R, float px) {
    // 3 independently rotated stellar depth layers (bright primary, rich mid-field, fine deep field)
    vec3 r2 = vec3(0.80 * R.x + 0.60 * R.z, R.y, -0.60 * R.x + 0.80 * R.z);
    vec3 r3 = vec3(R.z, 0.60 * R.x + 0.80 * R.y, -0.80 * R.x + 0.60 * R.y);
    vec3 stars = vec3(0.0);
    stars += dmStarLayer(R,  px,  9.0, 0.18, 0.048, 1.48, 11.0);
    stars += dmStarLayer(r2, px, 21.0, 0.30, 0.042, 0.90, 37.0);
    stars += dmStarLayer(r3, px, 46.0, 0.44, 0.036, 0.48, 83.0);
    return stars;
  }

  vec3 dmFleetDrives(vec3 R, float px) {
    // Reflected 2,000-ship Doomsday fleet fusion-drive constellation toward the -Z phalanx sector
    vec3 fDir = normalize(vec3(-0.08, 0.12, -0.99));
    float align = dot(R, fDir);
    if (align < 0.52) return vec3(0.0);
    vec2 proj = vec2(R.x - fDir.x * align, (R.y - fDir.y * align) * 2.15) / max(align, 0.25);
    float wedgeMask = smoothstep(0.62, 0.34, abs(proj.x)) * smoothstep(0.30, 0.12, abs(proj.y));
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
    return driveCol * pin * wedgeMask * alive * 0.95;
  }

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    vec3 R = reflect(-V, N);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    vec3 sunD = safeNormalize(uSunDir, vec3(-0.7, 0.5, 0.4));
    float px = max(length(fwidth(R)) * 0.7071, 0.00001);

    // 1. Abyssal mirror cosmos: pitch-black vacuum + high-contrast Milky Way dust lanes + 3-layer spectral stars
    vec3 skySample = vec3(0.0);
    if (uHasMilkyWayMap > 0.5) {
      skySample = sampleEquirectSeamFree(uMilkyWayMap, R);
    } else {
      float galLat = dot(R, normalize(vec3(0.45, 0.49, -0.74)));
      float band = exp(-galLat * galLat * 14.0);
      float cloud = fbm(R * 4.2 + vec3(0.4, -0.2, 0.1));
      skySample = mix(vec3(0.002, 0.0025, 0.0035), vec3(0.18, 0.16, 0.14), band * (0.45 + 0.55 * cloud));
    }
    vec3 galaxy = max(skySample - vec3(0.003), vec3(0.0));
    float galLum = dot(galaxy, vec3(0.2126, 0.7152, 0.0722));
    float galContrast = smoothstep(0.008, 0.145, galLum);
    galaxy *= mix(0.55, 1.55, galContrast);
    galaxy /= vec3(1.0) + galaxy * 0.25;

    vec3 abyss = vec3(0.0014, 0.0017, 0.0024);
    vec3 refl = abyss + galaxy + dmStarfield(R, px);

    // 2. Analytical ray-sphere reflection of Jupiter / Earth (seam-free, cleanly occludes stars behind limb)
    float planetCoverage = 0.0;
    if (uPlanetRadius > 0.1) {
      vec3 oc = vWorldPos - uPlanetPos;
      float b = dot(oc, R);
      float c = dot(oc, oc) - uPlanetRadius * uPlanetRadius;
      float disc = b * b - c;
      if (disc > 0.0) {
        float tHit = -b - sqrt(disc);
        if (tHit > 0.0) {
          vec3 pHit = vWorldPos + R * tHit;
          vec3 pN = safeNormalize(pHit - uPlanetPos, vec3(0.0, 1.0, 0.0));
          float pLit = max(0.04, dot(pN, sunD));
          vec3 pCol = uIsEarth > 0.5 ? vec3(0.18, 0.42, 0.72) : vec3(0.72, 0.56, 0.38);
          if (uHasPlanetMap > 0.5) {
            pCol = sampleEquirectSeamFree(uPlanetMap, pN);
          }
          float limb = safePow(clamp(1.0 - abs(dot(pN, -R)), 0.0, 1.0), 2.4);
          vec3 atmoTint = uIsEarth > 0.5 ? vec3(0.35, 0.72, 1.25) : vec3(0.92, 0.76, 0.55);
          vec3 planetRefl = pCol * pLit * 1.18 + atmoTint * limb * 0.30 * (0.30 + 0.70 * pLit);
          planetCoverage = smoothstep(0.0, 0.14, abs(dot(pN, -R)));
          refl = mix(refl, planetRefl, planetCoverage);
        }
      }
    }

    // 3. Battle fleet fusion-drive constellation & live hull-breach reflections (masked by planet)
    if (uIsBattle > 0.5) {
      refl += dmFleetDrives(R, px) * (1.0 - planetCoverage);
      if (uBreachGlow > 0.005) {
        float caustic = 0.5 + 0.5 * sin(R.x * 11.0 + uTime * 2.4) * cos(R.z * 9.0 - uTime * 1.7);
        refl += vec3(1.05, 0.62, 0.24) * uBreachGlow * (0.24 + 0.34 * caustic) * (1.0 - planetCoverage);
      }
    }

    // 4. Crisp angular distant Solar disc + subtle corona + razor-thin cold grazing mirror Fresnel edge
    float sunDist = length(R - sunD);
    float sunRadius = 0.022;
    float sunWidth = max(sunRadius, px * 0.75);
    float sunDisc = 1.0 - smoothstep(sunWidth - px * 0.75, sunWidth + px * 0.75, sunDist);
    float sunEnergy = min(1.0, (sunRadius * sunRadius) / (sunWidth * sunWidth));
    float sunHalo = exp2(-3.2 * sunDist / sunWidth);
    vec3 specTint = vec3(1.00, 0.96, 0.86) * (1.15 * sunDisc + 0.11 * sunHalo) * sunEnergy * (1.0 - planetCoverage);

    float fresnel = safePow(1.0 - ndv, 4.2);
    vec3 rimSheen = vec3(0.76, 0.86, 1.00) * (0.042 * fresnel + 0.42 * fresnel * fresnel);

    // Pure distortion-lensed liquid-mercury reflection with hue-preserving radiance ceiling <= 1.10
    vec3 finalCol = refl + rimSheen + specTint;
    float peak = max(finalCol.r, max(finalCol.g, finalCol.b));
    finalCol *= min(1.0, 1.10 / max(peak, 0.00001));
    gl_FragColor = vec4(min(finalCol, vec3(1.10)), 1.0);
  }
`;

/** Directional hard-vacuum magnetic-confinement breach plasma vent jet (Act 04 Doomsday Battle). */
export const VACUUM_JET_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vViewDist;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    vViewDist = length(mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const VACUUM_JET_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform vec3 uCoreColor;
  uniform vec3 uOuterColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vLocalPos;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vViewDist;

  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}

  void main() {
    float ndv = clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0);
    // vUv.y = 0 at hull breach throat -> 1 at dispersing vacuum plume tip
    float throat = exp(-vUv.y * 2.2);
    float axial = smoothstep(0.0, 0.07, vUv.y) * (1.0 - smoothstep(0.52, 1.0, vUv.y));
    float twist = fbm(vec3(vUv.x * 6.0, vUv.y * 7.5 - uTime * 3.8, uProgress * 2.5));
    float filament = smoothstep(0.24, 0.86, twist);
    float heat = clamp(throat * 0.88 + filament * 0.42 - uProgress * 0.45, 0.0, 1.25);
    vec3 col = mix(uOuterColor, uCoreColor, smoothstep(0.18, 0.88, heat));
    col += vec3(0.75, 0.68, 0.55) * throat * (1.0 - uProgress);
    col = min(col, vec3(1.45));
    float edgeFade = smoothstep(0.06, 0.55, ndv);
    float nearFade = smoothstep(0.85, 2.35, vViewDist);
    float alpha = clamp(axial * (0.28 + 0.72 * filament + throat * 0.45) * edgeFade * nearFade * uOpacity, 0.0, 0.62);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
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

/** Hard-sci-fi D-3He magnetic fusion drive plume: standing Mach shock diamonds & soft dual-end fade. */
export const FUSION_PLUME_VERTEX = /* glsl */ `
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

export const FUSION_PLUME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCoreColor;
  uniform vec3 uTailColor;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vViewDist;

  ${GLSL_SAFE_MATH}

  void main() {
    // Open cylinder/cone rotated along +X -> vUv.y = 1.0 at thruster throat, 0.0 at downstream wake tail
    float axial = clamp(vUv.y, 0.0, 1.0);
    float throatFade = 1.0 - smoothstep(0.84, 1.0, axial);
    float tailFade = smoothstep(0.0, 0.52, axial);
    float radialPinch = safePow(clamp(abs(dot(safeNormalize(vNormal, vec3(0.0, 0.0, 1.0)), safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0), 0.85);

    // Standing supersonic Mach shock diamonds pulsing gently down the plasma jet
    float shockWave = 0.5 + 0.5 * sin((1.0 - axial) * 26.0 - uTime * 7.5);
    float diamonds = safePow(shockWave, 3.2) * smoothstep(0.12, 0.88, axial);
    float coreHot = smoothstep(0.45, 0.96, axial) * radialPinch;

    vec3 col = mix(uTailColor, uCoreColor, clamp(coreHot + diamonds * 0.55, 0.0, 1.0));
    col *= 0.85 + diamonds * 0.55 + coreHot * 0.35;
    col = min(col, vec3(1.35));

    float nearFade = smoothstep(0.25, 0.90, vViewDist);
    float edgeMask = smoothstep(0.14, 0.55, radialPinch);
    float alpha = throatFade * tailFade * edgeMask * (0.28 + 0.72 * radialPinch) * (0.58 + 0.55 * diamonds) * uOpacity * nearFade;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.58));
  }
`;

export const POLYTOPE_STRUT_4D_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vInstColor;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    vec3 instCol = vec3(0.32, 0.85, 1.15);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = mat3(instanceMatrix) * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      instCol = instanceColor;
    #endif
    vInstColor = instCol;
    vec4 mvPos = modelViewMatrix * p;
    vNormal = safeNormalize(normalMatrix * n, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const POLYTOPE_STRUT_4D_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vInstColor;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 1.0, 0.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float core = pow(ndv, 0.55);
    float fresnel = pow(1.0 - ndv, 2.2);
    float pulse = 0.85 + 0.15 * sin(uTime * 1.4);
    vec3 col = vInstColor * (1.25 * core + 1.85 * fresnel) * pulse;
    gl_FragColor = vec4(col, clamp(0.45 + 0.48 * core + 0.35 * fresnel, 0.0, 0.96));
  }
`;
