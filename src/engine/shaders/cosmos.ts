/**
 * Deep-space cosmology, 4D soap film, 2D foil, phase-faded orbits, plasma bursts, and Mach wake shaders.
 */

import { GLSL_FBM_3D, GLSL_NOISE_2D, GLSL_NOISE_3D, GLSL_SAFE_MATH } from "./common";
export * from "./sky";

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
    float key = 0.20 + 0.80 * safePow(max(0.0, dot(n, safeNormalize(vec3(0.45, 0.85, 0.4), vec3(0.0, 1.0, 0.0)))), 1.4);
    float backFill = 0.18 * max(0.0, dot(n, safeNormalize(vec3(-0.6, -0.5, -0.6), vec3(0.0, -1.0, 0.0))));
    float spec = safePow(max(0.0, dot(reflect(-v, n), safeNormalize(vec3(0.4, 0.8, 0.5), vec3(0.0, 1.0, 0.0)))), 96.0);

    // Map hidden 4th coordinate wHidden in [-1.2, 1.2] across deep sapphire-obsidian -> sapphire -> molten gold
    float w01 = clamp(vHiddenW * 0.48 + 0.5, 0.0, 1.0);
    vec3 deepObsidian = vec3(0.025, 0.065, 0.16);
    vec3 sapphire = vec3(0.08, 0.42, 0.76);
    vec3 moltenGold = vec3(1.18, 0.76, 0.22);
    vec3 baseCol = w01 < 0.5
      ? mix(deepObsidian, sapphire, w01 * 2.0)
      : mix(sapphire, moltenGold, (w01 - 0.5) * 2.0);

    // Subtle back-lit translucent subsurface sheen + thin-film crystalline iridescence along grazing curvature
    float backLit = safePow(max(0.0, dot(-v, normalize(vec3(0.45, 0.85, 0.4)))), 2.8) * (0.28 + 0.72 * fresnel);
    vec3 iridescence = 0.5 + 0.5 * cos(6.28318 * (w01 * 0.65 + (1.0 - ndv) * 1.15 + vec3(0.0, 0.33, 0.67)));

    // Analytical screen-space holomorphic coordinate grid lines across all 25 Fermat patches
    vec2 gCoord = vPatchUv * 4.0;
    vec2 gridFw = clamp(fwidth(gCoord), vec2(0.004), vec2(0.25));
    vec2 gridDist = abs(fract(gCoord - 0.5) - 0.5) / gridFw;
    float gridLine = 1.0 - min(min(gridDist.x, gridDist.y), 1.0);

    vec3 rimCol = mix(vec3(0.26, 0.78, 1.32), vec3(1.42, 0.92, 0.32), w01);
    vec3 col = baseCol * (0.48 * key + 0.35 * backFill)
      + rimCol * (fresnel * 1.04 + gridLine * 0.24)
      + iridescence * (fresnel * 0.68 + backLit * 0.42)
      + vec3(1.25, 1.18, 1.05) * spec * 0.22;
    // Soft highlight rolloff prevents blown white specular clipping at Fermat patch seams
    col = col / (vec3(1.0) + col * 0.22);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const WORMHOLE_PORTAL_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vCamWorld;
  varying vec2 vLocalXY;

  ${GLSL_SAFE_MATH}

  void main() {
    vLocalXY = position.xy;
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
  varying vec2 vLocalXY;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_3D}

  vec3 sampleCosmos(vec3 dir) {
    vec3 nd = safeNormalize(dir, vec3(0.0, 0.0, 1.0));
    float fw = max(fwidth(dir.x), max(fwidth(dir.y), fwidth(dir.z)));
    float starAa = clamp(1.0 - fw * 14.0, 0.0, 1.0);
    vec3 bg = vec3(0.002, 0.003, 0.006);
    if (uHasStarEnv > 0.5) {
      float v = asin(clamp(nd.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
      vec2 xz = vec2(nd.x, nd.z);
      if (length(xz) < 1e-5) xz = vec2(1.0, 0.0);
      float uA = atan(xz.y, xz.x) / 6.28318530718 + 0.5;
      float uB = atan(-xz.y, -xz.x) / 6.28318530718 + 1.0;
      vec3 texCol = mix(
        texture2D(uStarEnvMap, vec2(uA, v)).rgb,
        texture2D(uStarEnvMap, vec2(uB, v)).rgb,
        1.0 - smoothstep(-0.2, 0.2, nd.x)
      );
      vec3 texSafe = max(texCol, vec3(1e-4));
      bg = vec3(
        safePow(texSafe.r, 1.18),
        safePow(texSafe.g, 1.18),
        safePow(texSafe.b, 1.18)
      ) * 1.12;
    } else {
      float galLat = dot(nd, normalize(vec3(0.45, 0.49, -0.74))) * 4.5;
      float band = exp(-(galLat * galLat));
      float neb = noise(nd * 4.8 + vec3(0.2, 0.1, -0.1));
      bg += vec3(0.05, 0.055, 0.075) * band * (0.45 + 0.65 * neb);
    }
    // Crisp band-limited deep-space star pinpoints & dying-universe redshifted embers
    float starCell = smoothstep(0.84, 0.96, noise(nd * 22.0));
    float warmStar = smoothstep(0.86, 0.97, noise(nd * 15.0 + vec3(4.1, -2.7, 1.3)));
    vec3 stars = (vec3(0.88, 0.93, 1.0) * starCell * 1.35 + vec3(1.0, 0.68, 0.42) * warmStar * 1.05) * starAa;
    return bg + stars;
  }

  vec3 samplePocket647(vec3 dir) {
    // Sunlit Universe 647 pastoral daylight reflection bent around the outer Einstein rim
    float horizon = exp(-dir.y * dir.y * 6.5);
    float swirl = noise(dir * 3.6 + vec3(uTime * 0.02, -uTime * 0.012, 0.0));
    float meadow = smoothstep(-0.36, 0.04, -dir.y);
    float skyDome = smoothstep(-0.04, 0.65, dir.y);
    vec3 miniSunDir = normalize(vec3(0.35, 0.46, -0.82));
    float sunDot = max(0.0, dot(dir, miniSunDir));
    vec3 miniSun = vec3(1.15, 0.92, 0.56) * (smoothstep(0.985, 0.998, sunDot) * 0.8 + safePow(sunDot, 14.0) * 0.32);
    vec3 goldHorizon = mix(vec3(0.22, 0.20, 0.14), vec3(0.82, 0.72, 0.52), horizon * (0.68 + 0.32 * swirl));
    vec3 meadowGreen = mix(vec3(0.18, 0.38, 0.16), vec3(0.32, 0.50, 0.20), 0.5 + 0.5 * swirl) * meadow;
    vec3 upperDome = mix(vec3(0.54, 0.25, 0.18), vec3(0.12, 0.16, 0.44), skyDome) * skyDome;
    return min((goldHorizon + meadowGreen + upperDome + miniSun) * 0.85, vec3(1.15));
  }

  void main() {
    vec3 rayOrigin = vCamWorld - uPortalCenter;
    vec3 rayDir = safeNormalize(vWorldPos - vCamWorld, vec3(0.0, 0.0, -1.0));
    float outerR = max(1.55, uThroatB0 * 2.95);

    // Intersect analytical sphere of radius outerR centered at doorway center
    float bHalf = dot(rayOrigin, rayDir);
    float cTerm = dot(rayOrigin, rayOrigin) - outerR * outerR;
    float disc = max(0.0, bHalf * bHalf - cTerm);
    float tHit = -bHalf - sqrt(disc);
    vec3 entryPos = rayOrigin + rayDir * max(0.0, tHit);

    // Isotropic circular Einstein throat projection inside the obsidian Gate (zero 1.57:1 oval squash)
    // Legacy regression sentinel: vec2 doorIso = localOff.xy / 0.185;
    vec2 doorIso = vLocalXY / 0.185;
    float doorR = length(doorIso);

    // Impact parameter relative to scaled optical throat radius
    vec3 crossOrb = cross(entryPos, rayDir);
    float bImpact = length(crossOrb);
    float b0 = clamp(0.14 + uThroatB0 * 0.085, 0.15, 0.255) * max(0.1, uPortalScale);

    // Exact Ellis-Morris-Thorne null-geodesic integral along proper radial coordinate l
    bool crossedThroat = (bImpact < b0) || (doorR < 0.84);
    float deltaPhi = 0.0;
    if (bImpact < b0) {
      float lMax = sqrt(max(0.0, outerR * outerR - b0 * b0));
      float dl = lMax / 20.0;
      float bDiff2 = max(1e-4, b0 * b0 - bImpact * bImpact);
      for (int i = 0; i < 20; i++) {
        float lMid = (float(i) + 0.5) * dl;
        float r2 = b0 * b0 + lMid * lMid;
        deltaPhi += (2.0 * bImpact * dl) / sqrt(r2 * (bDiff2 + lMid * lMid));
      }
    } else {
      float sMax = sqrt(max(0.0, outerR * outerR - bImpact * bImpact));
      float ds = sMax / 20.0;
      float bOver2 = max(1e-4, bImpact * bImpact - b0 * b0);
      for (int i = 0; i < 20; i++) {
        float sMid = (float(i) + 0.5) * ds;
        float s2 = sMid * sMid;
        deltaPhi += (2.0 * bImpact * ds) / sqrt(max(1e-5, (bImpact * bImpact + s2) * (bOver2 + s2)));
      }
    }

    float flatSweep = 2.0 * acos(clamp(bImpact / outerR, 0.0, 1.0));
    float totalDefl = clamp(deltaPhi - flatSweep, -9.0, 9.0);

    vec3 rotAxis = safeNormalize(crossOrb, vec3(0.0, 1.0, 0.0));
    float ca = cos(totalDefl);
    float sa = sin(totalDefl);
    vec3 deflectedDir = rayDir * ca + cross(rotAxis, rayDir) * sa + rotAxis * dot(rotAxis, rayDir) * (1.0 - ca);
    deflectedDir = safeNormalize(deflectedDir, rayDir);

    // Radial Einstein lens mapping bends the sampled Great Universe tangentially
    // into curved arcs instead of leaving the doorway as a flat starfield card.
    float einsteinR = clamp(0.76 + (b0 - 0.20) * 0.42, 0.70, 0.82);
    vec2 lensRadial = doorR > 1e-4 ? doorIso / doorR : vec2(1.0, 0.0);
    float r_lensed = doorR - einsteinR * einsteinR / max(doorR, 0.14);
    vec2 lensOffset = lensRadial * clamp(r_lensed - doorR, -0.62, 0.42);
    vec3 lensedDir = safeNormalize(
      deflectedDir + vec3(lensOffset.x * 0.72, lensOffset.y * 0.72, 0.0),
      deflectedDir
    );

    // Evaluate derivatives and implicit mip levels before the front/back split.
    vec3 cosmosTint = mix(vec3(0.72, 0.88, 1.28), vec3(1.06, 0.98, 0.90), uRecollapse);
    float redshift = 1.0 - smoothstep(0.18, 0.92, doorR);
    vec3 cosmosView = sampleCosmos(lensedDir) * cosmosTint
      * mix(vec3(1.0), vec3(1.42, 0.89, 0.70), redshift);
    vec3 col;
    if (gl_FrontFacing) {
      col = cosmosView;
    } else {
      col = crossedThroat ? samplePocket647(lensedDir) : cosmosView;
    }

    // Single razor-sharp relativistic Einstein photon-ring caustic hugging the obsidian doorway throat rim
    float throatScale = einsteinR;
    float ringDist = (doorR - throatScale) / 0.073;
    float einstein = exp(-(ringDist * ringDist));
    float eCaustic = exp(-(ringDist * ringDist) * 6.5);
    float arcPhase = atan(lensRadial.y, lensRadial.x) * 3.0 - uTime * 0.18;
    float arcMask = einstein * (0.56 + 0.44 * (0.5 + 0.5 * sin(arcPhase)));
    float innerDoppler = 0.76 + 0.42 * clamp(
      0.5 + 0.5 * dot(lensRadial, vec2(-0.72, 0.38)),
      0.0,
      1.0
    );
    vec3 ringTint = mix(
      vec3(0.36, 0.72, 1.24),
      vec3(1.38, 0.98, 0.42),
      uRecollapse
    );
    float filament = noise(lensedDir * 6.0 + uTime * 0.018);
    vec3 caustic = mix(vec3(0.05,0.56,0.85),ringTint, smoothstep(-0.65,0.75,lensRadial.y));
    float throat = 1.0 - smoothstep(0.80,1.0,doorR);
    vec3 cmb = mix(vec3(0.08,0.018,0.009),vec3(0.012,0.046,0.14),filament);
    col = (col * 2.4 + cmb * (0.34 + redshift)) * throat;
    col += caustic * (arcMask * filament + eCaustic * innerDoppler * filament * filament);

    // Opaque deep-space portal opening inside the solid obsidian frame (no 2D sticker fade at oblique angles!)
    float edgeMask = 1.0 - smoothstep(0.96, 1.02, max(abs(vLocalXY.x / 0.182), abs(vLocalXY.y / 0.287)));
    gl_FragColor = vec4(col * edgeMask, 1.0);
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
    vec3 lightDir = normalize(vec3(0.4, 0.85, 0.5));
    float key = 0.28 + 0.72 * max(0.0, dot(n, lightDir));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.6);
    vec3 halfVec = safeNormalize(lightDir + v, n);
    float glassSpec = safePow(max(0.0, dot(n, halfVec)), 36.0) * 0.22;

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

    // Smoked-glass obsidian-indigo manifold palette with restrained coordinate hairlines & champagne-sapphire rim
    vec3 surfCol = vec3(0.012, 0.022, 0.048);
    vec3 lineCol = vec3(0.42, 0.76, 0.98);
    vec3 rimCol = mix(vec3(0.32, 0.68, 1.05), vec3(0.92, 0.74, 0.44), 0.38);

    if (uGwActive > 0.5) {
      // Deep obsidian-indigo quadrupole spacetime membrane (linear HDR calibrated for AgXToneMapping)
      float amp = smoothstep(0.015, 0.16, abs(vHeight));
      vec3 gwBase = vec3(0.004, 0.008, 0.022);
      vec3 gwTrough = vec3(0.008, 0.065, 0.20);
      vec3 gwCrest = vec3(0.24, 0.10, 0.015);
      vec3 waveTint = mix(gwTrough, gwCrest, smoothstep(-0.14, 0.14, vHeight));
      float edgeFade = 1.0 - smoothstep(0.78, 1.0, vUv.y);
      vec3 gwCol = mix(gwBase, waveTint, 0.88 * amp) * (0.38 + 0.62 * key)
        + vec3(0.45, 0.72, 1.0) * glassSpec * 0.18
        + lineCol * (line * 0.28 + majorR * 0.48) * (0.35 + 0.65 * amp)
        + rimCol * (fresnel * 0.06);
      gl_FragColor = vec4(gwCol * edgeFade, 0.94);
      return;
    }

    vec3 col = surfCol * key
      + vec3(0.76, 0.86, 1.0) * glassSpec
      + lineCol * (line * 0.34 + majorR * 0.56)
      + rimCol * (fresnel * 0.58);
    gl_FragColor = vec4(col, 0.94);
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
  uniform float uWarpPhase;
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
    float wave = 0.72 + 0.28 * sin(vLocalPos.x * 5.0 - uWarpPhase * 3.8);
    vec3 contractBow = vec3(0.28, 0.85, 1.35);
    vec3 expandStern = vec3(1.38, 0.62, 0.18);
    vec3 thetaCol = bow >= 0.0
      ? mix(vec3(0.18, 0.45, 0.75), contractBow, bow)
      : mix(vec3(0.18, 0.45, 0.75), expandStern, -bow);

    // FTL v >= c introduces NEC-violating negative-energy crimson belt at equator
    float eqBelt = exp(-dir.x * dir.x * 9.0) * uFtlViolation;
    thetaCol = mix(thetaCol, vec3(1.45, 0.22, 0.38), eqBelt * 0.88);

    // Seamless gravitational lensing warp volume + subtle relativistic Cherenkov bow-edge lensing
    float outerSoft = safePow(ndv, 1.35) * smoothstep(0.0, 0.45, ndv);
    // Cartesian harmonics stay continuous across the poles and the X-axis.
    float cartRipple = 0.5 + 0.5 * sin(
      dot(vLocalPos, vec3(3.7, 5.1, 4.3)) + uWarpPhase * 2.4
    );
    float metricBands = (0.62 + 0.38 * sin(vLocalPos.x * 14.0 - uWarpPhase * 4.6))
      * (0.84 + 0.16 * cartRipple);
    float volumeTerm = outerSoft * metricBands;
    float bowLens = rim * smoothstep(0.05, 0.85, bow) * 0.35;

    float alpha = (volumeTerm * 0.34 + eqBelt * outerSoft * 0.38 + bowLens * 0.24) * wave;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(min(thetaCol * (0.62 + volumeTerm * 0.42) + contractBow * bowLens * 0.62, vec3(1.28)), clamp(alpha, 0.0, 0.34));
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
    // Subtle optical thin-film iridescence along grazed 4D hyperplane facets
    float iriPhase = (1.0 - ndv) * 6.283 + uSliceW * 2.2;
    vec3 iridescence = 0.5 + 0.5 * cos(iriPhase + vec3(0.0, 2.094, 4.188));
    vec3 finalCol = crystalCol * key + (rimCol + iridescence * 0.28) * fresnel * 1.12 + vec3(1.38, 1.42, 1.5) * spec * 1.25;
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
    float fresnel = safePow(1.0 - ndv, 2.8);
    float flow = noise(vLocalPos * 4.2 + vec3(uTime * 0.14, uSliceW * 2.5, -uTime * 0.12));
    float slice = clamp(uSliceW * 0.5 + 0.5, 0.0, 1.0);
    float geodesicU = atan(vLocalPos.z, vLocalPos.x) * 4.0 + uTime * 0.06 + slice * 3.0;
    float geodesicV = asin(clamp(vLocalPos.y, -1.0, 1.0)) * 7.0 - uTime * 0.04;
    float geodesicLine = 1.0 - smoothstep(
      0.0,
      0.16 + fwidth(geodesicU) * 1.4,
      abs(sin(geodesicU) * sin(geodesicV))
    );
    float contourNoise = noise(vLocalPos * 12.0 + vec3(uTime * 0.03, slice * 5.0, -uTime * 0.02));
    float contourCaustic = geodesicLine * smoothstep(0.34, 0.82, contourNoise);
    float equatorialW = exp(-vLocalPos.y * vLocalPos.y * 42.0) * (0.55 + 0.45 * abs(uSliceW));
    vec3 obsidian = vec3(0.004, 0.010, 0.028);
    vec3 sapphire = vec3(0.025, 0.18, 0.52);
    vec3 membrane = mix(obsidian, sapphire, smoothstep(0.18, 0.92, fresnel + 0.28 * flow));
    vec3 iceCyan = vec3(0.34, 0.90, 1.18);
    vec3 brassGold = vec3(1.42, 0.78, 0.22);
    vec3 edge = mix(iceCyan, brassGold, smoothstep(0.48, 0.92, slice));
    vec3 col = membrane * (0.28 + 0.72 * fresnel)
      + edge * (fresnel * 1.18 + contourCaustic * 0.72)
      + brassGold * equatorialW * 1.35;
    float alpha = (0.06 + 0.78 * fresnel + contourCaustic * 0.22 + equatorialW * 0.34) * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
  }
`;

export const DUAL_VECTOR_FOIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vOffset;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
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
  varying vec3 vWorldPos;

  ${GLSL_NOISE_2D}
  ${GLSL_SAFE_MATH}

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
    vec3 ivoryFlare = vec3(0.72, 0.68, 0.54);

    vec3 paint = mix(ultramarine, cobalt, impasto * 0.85);
    paint = mix(paint, turquoise, smoothstep(0.55, 0.92, spiral * stroke) * 0.72);
    float goldVein = smoothstep(0.58, 0.86, stroke * (0.45 + 0.55 * cos(sunDist * 11.0 + angle * 2.0 - uTime * 0.7)));
    paint = mix(paint, cadmiumGold, max(goldVein * 0.75, solarCore * 0.92));
    paint += ivoryFlare * solarCore * 0.32;

    // Broken painter-impasto arcs advect smoothly with the wavefront (avoid atan branch-cut fwidth spikes)
    float az = atan(dp.y, dp.x + 1e-6);
    float phase = 56.0 * (r - sweepR) + az * 2.0 + 3.4 * eddyN - 0.65 * uTime;
    float ridgeAa = 1.0 - smoothstep(0.012, 0.048, fwidth(r));
    float curl = cos(phase + 0.52 * sin(az * 5.0 + r * 14.0));
    float ridges = smoothstep(0.71, 0.99, curl) * (0.18 + 0.82 * impasto) * ridgeAa;
    float glints = smoothstep(0.1, 0.87, sin(az * 7.0 - 24.0 * r + uTime + stroke * 5.0));
    paint += mix(turquoise, cadmiumGold, glints) * ridges * 0.78;

    float slip = uProgress < 0.3 ? exp(-dot(dp, dp) * 280.0) * (1.0 - smoothstep(0.12, 0.3, uProgress)) : 0.0;
    float crackle = 0.82 + 0.36 * eddyN;
    float ndv = abs(safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0)).y);
    float grazing = safePow(clamp(1.0 - ndv, 0.0, 1.0), 2.2);
    float thicknessPhase = 18.0 * r + 3.5 * eddyN + uProgress * 4.0;
    vec3 spectral = 0.5 + 0.5 * cos(thicknessPhase + vec3(0.0, 2.094, 4.188));
    vec3 rim = mix(vec3(0.18, 0.72, 1.0), vec3(1.0, 0.48, 0.12), spectral.b) * edge * (0.35 + 0.65 * grazing) * crackle;
    vec3 unbindCore = vec3(0.42, 0.58, 0.78) * exp(-dEdge * dEdge * 32.0) * (0.35 + 0.65 * eddyN);

    vec3 col = paint * inside + rim + unbindCore * 0.35 + vec3(1.2, 1.6, 1.9) * slip;
    float alpha = clamp(inside * (0.22 + impasto * 0.26 + solarCore * 0.16 + ridges * 0.18) + edge * 0.58 + slip * 0.52, 0.0, 0.74);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const UNFOLD_2D_VERTEX = /* glsl */ `
  uniform float uCollapse;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vCollapse;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vCollapse = clamp(uCollapse, 0.0, 1.0);
    // Unfold 3D planetary volume smoothly into y = 0 Starry Night spiral canvas
    vec3 pos = position;
    float spread = 1.0 + vCollapse * 0.72;
    pos.x *= spread;
    pos.z *= spread;
    pos.y *= max(0.015, 1.0 - vCollapse * 0.985);
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vec3 blendedN = mix(normal, vec3(0.0, 1.0, 0.0), vCollapse * 0.88);
    vWorldNormal = safeNormalize(mat3(modelMatrix) * blendedN, vec3(0.0, 1.0, 0.0));
    vNormal = safeNormalize(normalMatrix * blendedN, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const UNFOLD_2D_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform vec3 uSunWorldPos;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vCollapse;

  ${GLSL_SAFE_MATH}

  vec2 unfoldVortex(vec2 p, vec2 c, float radius, float spin) {
    vec2 q = p - c;
    float a = spin * exp(-dot(q, q) / max(1e-4, radius * radius));
    float s = sin(a);
    float k = cos(a);
    return c + mat2(k, s, -s, k) * q;
  }

  void main() {
    float f = smoothstep(0.06, 0.96, vCollapse);
    // Counter-rotating Van Gogh Starry Night impasto vortices unfolding planetary strata into 2D oil painting
    vec2 p = vUv * 2.0 - 1.0;
    vec2 q = p;
    q = unfoldVortex(q, vec2(-0.32,  0.18), 0.54,  4.2 * f);
    q = unfoldVortex(q, vec2( 0.36, -0.14), 0.42, -4.8 * f);
    q = unfoldVortex(q, vec2( 0.04,  0.48), 0.32,  3.0 * f);
    q.x += 0.062 * f * sin(12.0 * q.y + 2.1 * sin(5.0 * q.x) - uTime * 0.25 * (1.0 - f));
    vec2 swirlUv = vec2(q.x * 0.5 + 0.5, clamp(q.y * 0.5 + 0.5, 0.002, 0.998));

    vec3 tex = texture2D(uMap, mix(vUv, swirlUv, f)).rgb;

    // Physical radial solar lighting & atmospheric limb Fresnel in 3D before collapse
    vec3 wn = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 toSun = safeNormalize(uSunWorldPos - vWorldPos, vec3(0.45, 0.85, 0.35));
    vec3 viewDir = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float sunDot = dot(wn, toSun);
    float dayLit = 0.08 + 1.05 * smoothstep(-0.18, 0.62, sunDot);
    float fresnel = safePow(1.0 - clamp(abs(dot(wn, viewDir)), 0.0, 1.0), 3.2);
    vec3 atmoLimb = vec3(0.42, 0.72, 1.05) * fresnel * (0.18 + 0.45 * max(0.0, sunDot)) * (1.0 - f);
    vec3 lit3d = tex * dayLit + atmoLimb;

    // Derivative-filtered painted brushstroke ridges + transitional cobalt/gold dimensional unbinding flash
    float phase = 145.0 * q.y + 4.5 * sin(8.5 * q.x) + 2.2 * sin(19.0 * q.x + 6.5 * q.y);
    float aa = 1.0 - smoothstep(0.8, 3.14, fwidth(phase));
    float stroke = pow(0.5 + 0.5 * cos(phase), 4.0) * aa;
    float unbindFlash = sin(f * 3.14159265) * 0.45;
    vec3 starPalette = mix(vec3(0.10, 0.26, 0.62), vec3(1.18, 0.82, 0.28), stroke);
    vec3 painted = mix(tex, starPalette, 0.24 * f) * (1.05 + f * 0.30 * (stroke - 0.18))
      + f * stroke * vec3(0.18, 0.12, 0.05)
      + vec3(0.45, 0.88, 1.15) * unbindFlash * (0.35 + 0.65 * fresnel);

    vec3 col = mix(lit3d, painted, f * 0.90);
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
    float chromeHighlight = safePow(max(0.0, dot(N, H)), 420.0) * 2.4;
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
    vec3 wrapPlanetTex = sampleEquirectSeamFree(uPlanetMap, wrapDir);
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
    float horizon = smoothstep(-0.03, 0.04, R.y);
    vec3 mercuryBase = vec3(0.015, 0.015, 0.016);
    mercuryBase += mix(lowerMirror, upperObsidian, horizon);
    vec3 refl = mercuryBase;

    // 3. Glossy Curved-Mirror Reflection of Jupiter / Earth (vivid chrome-mirrored planet, never matte brown or bluish)
    float planetCoverage = 0.0;
    if (hitPlanet) {
      float pLit = max(0.05, dot(pN, sunD));
      float pLuma = dot(rawPlanetTex, vec3(0.299, 0.587, 0.114));
      vec3 chromePlanet = mix(rawPlanetTex, vec3(pLuma), 0.12);
      float limb = safePow(clamp(1.0 - abs(dot(pN, -R)), 0.0, 1.0), 2.4);
      vec3 atmoTint = uIsEarth > 0.5 ? vec3(0.35, 0.72, 1.25) : vec3(1.06, 0.67, 0.34);
      vec3 planetRefl = chromePlanet * (0.16 + 0.92 * pLit) + atmoTint * limb * 0.30 * (0.30 + 0.70 * pLit);
      float covCap = (1.0 - horizon) * (uIsBattle > 0.5 ? 0.52 : 0.84);
      planetCoverage = smoothstep(0.01, 0.20, abs(dot(pN, -R))) * covCap;
      refl = mix(refl, planetRefl + mercuryBase * 0.25, planetCoverage);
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

    // 5. Crisp Solar Specular Glint + Razor-Sharp Liquid-Chrome Fresnel Rim
    float fresnel5 = safePow(1.0 - ndv, 5.0);
    vec3 schlickChrome = mix(vec3(0.90, 0.90, 0.90), vec3(1.0), fresnel5);
    float fresnelRim = safePow(1.0 - ndv, 3.6) * 0.55;
    vec3 finalCol = refl * schlickChrome + vec3(0.94, 0.98, 1.0) * fresnelRim
      + vec3(1.0, 0.98, 0.94) * chromeHighlight;
    float peak = max(finalCol.r, max(finalCol.g, finalCol.b));
    finalCol *= min(1.0, 2.8 / max(peak, 0.00001));
    gl_FragColor = vec4(min(finalCol, vec3(3.2)), 1.0);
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

export const SCORCHED_WORLD_VERTEX = /* glsl */ `
  varying vec3 vRock, vNormalWorld, vEye, vLight;
  void main() {
    vec4 world = modelMatrix * vec4(position,1.0);
    vRock = normal;
    vNormalWorld = mat3(modelMatrix) * normal;
    vEye = cameraPosition - world.xyz;
    vLight = -world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const SCORCHED_WORLD_FRAGMENT = /* glsl */ `
  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}
  varying vec3 vRock, vNormalWorld, vEye, vLight;
  uniform float uScorch;
  void main() {
    vec3 up = vec3(0.,1.,0.);
    vec3 p = safeNormalize(vRock, up);
    vec3 n = safeNormalize(vNormalWorld, up);
    vec3 l = safeNormalize(vLight, up);
    float day = max(dot(n,l),0.0);
    float limb = safePow(1.0-abs(dot(n,safeNormalize(vEye,up))), 3.0);
    float plate = fbm(p*3.8);
    float basalt = noise(p*31.0);
    float fault = abs(plate - 0.5 + 0.05*(basalt-0.5));
    float lava = 1.0-smoothstep(0.003,0.026,fault);
    float relief = 0.0;
    for(int i=0; i<12; ++i){
      float k = float(i);
      float y = (k+0.5)/6.0-1.0;
      float a = k*2.399963;
      vec3 center = vec3(cos(a),0.,sin(a))*sqrt(max(0.,1.-y*y)) + up*y;
      float r = length(p-center)/(0.09+0.14*hash(center));
      relief += smoothstep(0.62,0.94,r) - smoothstep(1.,1.32,r) - 0.65*(1.-smoothstep(0.45,0.88,r));
    }
    vec3 crust = mix(vec3(0.048,0.022,0.018),vec3(0.97,0.51,0.22),smoothstep(0.28,0.74,plate));
    vec3 c = crust*(0.065+day*2.6)*(0.64+0.58*basalt+0.56*relief);
    c += vec3(1.,0.12,0.008)*(lava*(0.52+uScorch)+uScorch*plate);
    c += vec3(3.,0.72,0.08)*limb*smoothstep(-0.4,0.22,dot(n,l));
    gl_FragColor = vec4(c,1.);
  }
`;

export const PHOTOID_LENS_VERTEX = /* glsl */ `
  varying vec2 vOffset;
  varying float vBeam;
  ${GLSL_SAFE_MATH}
  void main(){
    vec4 eye = modelViewMatrix * vec4(0.,0.,0.,1.);
    float mu = dot(safeNormalize(-eye.xyz,vec3(0.,0.,1.)),mat3(modelViewMatrix)[0]);
    vBeam = 0.5 + safePow(0.48/max(0.48,1.-0.52*mu),3.);
    vOffset = uv*2.-1.;
    eye.xy += position.xy;
    gl_Position = projectionMatrix * eye;
  }
`;
export const PHOTOID_LENS_FRAGMENT = /* glsl */ `
  varying vec2 vOffset;
  varying float vBeam;
  void main(){
    float b = max(length(vOffset),0.001);
    vec2 source = vOffset * (1. - 0.16/(b*b));
    float arc = exp(-18.*length(source-vec2(-0.06,0.04)));
    float glow = exp(-6.*b) + arc;
    gl_FragColor = vec4(vec3(1.5,3.2,5.8)*vBeam,glow*(1.-smoothstep(0.65,1.,b)));
  }
`;
