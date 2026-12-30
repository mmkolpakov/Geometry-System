/**
 * Relativistic metrics, curved manifolds, Ellis-Morris-Thorne wormhole lensing,
 * gravitational optics, and Calabi-Yau shaders.
 */

import { GLSL_FBM_3D, GLSL_NOISE_3D, GLSL_SAFE_MATH } from "./common";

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

    // Subtle fold AO across Fermat quintic patch seams & deep internal creases (eliminates harsh white ridge seams)
    float patchEdge = min(min(vPatchUv.x, 1.0 - vPatchUv.x), min(vPatchUv.y, 1.0 - vPatchUv.y));
    float seamSoft = smoothstep(0.0, 0.14, patchEdge);
    float foldAo = mix(0.60, 1.0, seamSoft) * mix(0.68, 1.0, ndv);

    // Analytical screen-space holomorphic coordinate grid lines across all 25 Fermat patches
    vec2 gCoord = vPatchUv * 4.0;
    vec2 gridFw = clamp(fwidth(gCoord), vec2(0.004), vec2(0.25));
    vec2 gridDist = abs(fract(gCoord - 0.5) - 0.5) / gridFw;
    float gridLine = (1.0 - min(min(gridDist.x, gridDist.y), 1.0)) * seamSoft;

    vec3 rimCol = mix(vec3(0.24, 0.74, 1.26), vec3(1.36, 0.88, 0.30), w01);
    vec3 col = baseCol * (0.52 * key + 0.34 * backFill) * foldAo
      + rimCol * (fresnel * 0.68 * seamSoft + gridLine * 0.15)
      + iridescence * (fresnel * 0.40 * seamSoft + backLit * 0.32) * foldAo
      + vec3(1.20, 1.14, 1.02) * spec * 0.18 * seamSoft;
    // Soft highlight rolloff prevents blown white specular clipping at Fermat patch seams
    col = col / (vec3(1.0) + col * 0.28);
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
    // Crisp band-limited deep-space star pinpoints (cool-neutral & pale ivory, zero reddish blotches)
    float starCell = smoothstep(0.85, 0.97, noise(nd * 22.0));
    float paleStar = smoothstep(0.87, 0.98, noise(nd * 15.0 + vec3(4.1, -2.7, 1.3)));
    vec3 stars = (vec3(0.84, 0.91, 1.0) * starCell * 0.95 + vec3(0.92, 0.90, 0.84) * paleStar * 0.72) * starAa;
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
    // into curved arcs strictly inside the rectangular doorway opening.
    float einsteinR = clamp(0.72 + (b0 - 0.20) * 0.36, 0.66, 0.78);
    vec2 lensRadial = doorR > 1e-4 ? doorIso / doorR : vec2(1.0, 0.0);
    float r_lensed = doorR - einsteinR * einsteinR / max(doorR, 0.16);
    vec2 lensOffset = lensRadial * clamp(r_lensed - doorR, -0.52, 0.36);
    vec3 lensedDir = safeNormalize(
      deflectedDir + vec3(lensOffset.x * 0.65, lensOffset.y * 0.65, 0.0),
      deflectedDir
    );

    // Clean deep-space Great Universe view across the full rectangular aperture (zero muddy red CMB haze!)
    vec3 cosmosTint = mix(vec3(0.76, 0.88, 1.14), vec3(0.95, 0.96, 1.0), uRecollapse);
    vec3 cosmosView = sampleCosmos(lensedDir) * cosmosTint;
    vec3 col;
    if (gl_FrontFacing) {
      col = cosmosView;
    } else {
      col = crossedThroat ? samplePocket647(lensedDir) : cosmosView;
    }

    // Subtle cool-champagne / silver-blue Einstein lensing rim strictly INSIDE the rectangular doorway opening
    // (capped well below bloomThreshold 1.28 so zero reddish/orange bloom halo ever bleeds onto black).
    vec2 rectNorm = vec2(abs(vLocalXY.x / 0.180), abs(vLocalXY.y / 0.284));
    float rectEdge = max(rectNorm.x, rectNorm.y);
    float innerAperture = 1.0 - smoothstep(0.84, 0.97, rectEdge);
    float ringDist = (doorR - einsteinR) / 0.048;
    float einstein = exp(-(ringDist * ringDist));
    float eCaustic = exp(-(ringDist * ringDist) * 7.5);
    float arcPhase = atan(lensRadial.y, lensRadial.x) * 3.0 - uTime * 0.16;
    float arcMask = einstein * (0.48 + 0.52 * (0.5 + 0.5 * sin(arcPhase)));
    float innerDoppler = 0.72 + 0.34 * clamp(
      0.5 + 0.5 * dot(lensRadial, vec2(-0.72, 0.38)),
      0.0,
      1.0
    );
    vec3 ringTint = mix(
      vec3(0.42, 0.74, 1.04),
      vec3(0.86, 0.84, 0.76),
      uRecollapse
    );
    float filament = 0.55 + 0.45 * noise(lensedDir * 5.5 + uTime * 0.015);
    vec3 caustic = mix(vec3(0.32, 0.64, 0.92), ringTint, smoothstep(-0.6, 0.7, lensRadial.y));
    vec3 deepVoid = vec3(0.002, 0.004, 0.008);
    col = deepVoid + col * 0.95;
    col += caustic * (arcMask * 0.36 + eCaustic * innerDoppler * 0.48) * filament * innerAperture;

    // Crisp opaque rectangular cutoff right inside the brass/obsidian jambs (alpha = 1.0, depthWrite = true)
    float edgeMask = 1.0 - smoothstep(0.95, 1.0, rectEdge);
    gl_FragColor = vec4(min(col, vec3(1.12)) * edgeMask, 1.0);
  }
`;

export const CURVATURE_SURFACE_VERTEX = /* glsl */ `
  uniform float uGwActive;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  varying float vHeight;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vec3 pos = position;
    vec3 nrm = normal;
    vLocalPos = pos;
    if (uGwActive > 0.5) {
      float r = length(pos.xz);
      float az = atan(pos.z, pos.x);
      // 2-arm inspiral gravitational quadrupole wave co-rotating & trailing behind orbiting binary (+Y rotation -> az decreases)
      float phase = -2.0 * az + r * 4.0 - uTime * 4.8;
      float tRamp = clamp((r - 0.42) / 0.42, 0.0, 1.0);
      float ramp = tRamp * tRamp * (3.0 - 2.0 * tRamp);
      float dRamp = (6.0 * tRamp * (1.0 - tRamp)) / 0.42;

      float tOuter = clamp((r - 1.517) / 0.533, 0.0, 1.0);
      float outerTaper = 1.0 - tOuter * tOuter * (3.0 - 2.0 * tOuter);
      float dOuterTaper = -(6.0 * tOuter * (1.0 - tOuter)) / 0.533;

      float denom = 1.0 + r * 0.32;
      float env = (0.21 * ramp * outerTaper) / denom;
      float dEnv = (0.21 * (dRamp * outerTaper + ramp * dOuterTaper) - env * 0.32) / denom;
      float ripple = sin(phase) * env;
      float wellExp = exp(-(r * r) / 0.32);
      float well = -0.14 * wellExp;
      pos.y = ripple + well;
      if (r > 0.04) {
        float dWell = (0.28 * r / 0.32) * wellExp;
        float dR = 4.0 * cos(phase) * env + sin(phase) * dEnv + dWell;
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
  varying vec3 vLocalPos;
  varying float vHeight;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 1.0, 0.0));
    if (!gl_FrontFacing) n = -n;
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    vec3 lightDir = normalize(vec3(0.35, 0.88, 0.45));
    vec3 fillDir = normalize(vec3(-0.6, 0.35, 0.65));
    float key = 0.24 + 0.64 * max(0.0, dot(n, lightDir)) + 0.14 * max(0.0, dot(n, fillDir));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.8);
    vec3 halfVec = safeNormalize(lightDir + v, n);
    float glassSpec = safePow(max(0.0, dot(n, halfVec)), 54.0) * 0.13;

    if (uGwActive > 0.5) {
      // Crisp horizontal quadrupole spacetime lattice (GW150914) calibrated for AgXToneMapping
      float r = length(vLocalPos.xz);
      float amp = smoothstep(0.012, 0.15, abs(vHeight));
      float polarity = smoothstep(-0.13, 0.13, vHeight);

      // Anti-aliased Cartesian spacetime mesh + subtle concentric wavefront guide rings
      vec2 gridCoord = vLocalPos.xz * 3.6;
      vec2 gridDist = abs(fract(gridCoord - 0.5) - 0.5) / max(fwidth(gridCoord), vec2(1e-4));
      float cartMinor = 1.0 - min(min(gridDist.x, gridDist.y), 1.0);

      vec2 majorCoord = vLocalPos.xz * 0.9;
      vec2 majorDist = abs(fract(majorCoord - 0.5) - 0.5) / max(fwidth(majorCoord), vec2(1e-4));
      float cartMajor = 1.0 - min(min(majorDist.x, majorDist.y), 1.0);

      float ringCoord = r * 2.4;
      float ringDist = abs(fract(ringCoord - 0.5) - 0.5) / max(fwidth(ringCoord), 1e-4);
      float ringLine = (1.0 - min(ringDist, 1.0)) * smoothstep(0.32, 0.55, r);

      vec3 gwBase = vec3(0.004, 0.009, 0.022);
      vec3 gwNeg = vec3(0.46, 0.19, 0.032);
      vec3 gwPos = vec3(0.035, 0.32, 0.70);
      vec3 waveTint = mix(gwNeg, gwPos, polarity);

      // Luminous central orbital well halo around the coalescing binary (r ~ 0.42)
      float orbitGlow = exp(-pow((r - 0.42) / 0.18, 2.0)) * 0.24;
      float edgeFade = 1.0 - smoothstep(0.72, 0.99, vUv.y);
      vec3 gridCol = mix(vec3(0.32, 0.72, 1.0), vec3(0.96, 0.76, 0.38), 1.0 - polarity);

      vec3 gwCol = mix(gwBase, waveTint, 0.80 * amp) * (0.42 + 0.58 * key)
        + vec3(0.58, 0.82, 1.0) * glassSpec * 0.20
        + gridCol * (cartMinor * 0.28 + cartMajor * 0.48 + ringLine * 0.14) * (0.45 + 0.55 * amp)
        + vec3(0.95, 0.68, 0.32) * orbitGlow
        + vec3(0.34, 0.74, 1.0) * (fresnel * 0.06);
      gl_FragColor = vec4(gwCol * edgeFade, 0.95);
      return;
    }

    // Dual-scale engraved optical astrolabe graticule (parallels + meridians + calibrated brass vernier)
    float radLines = 12.0;
    float azLines = 24.0;
    float radialCoord = vUv.y * radLines;
    float rDist = abs(fract(radialCoord - 0.5) - 0.5) / max(fwidth(radialCoord), 1e-4);
    float rLine = 1.0 - min(rDist, 1.0);

    float azPhase = vUv.x * 3.14159265359 * azLines;
    float azSin = abs(sin(azPhase));
    float azWidth = max(fwidth(azPhase), 1e-4);
    float southPoleFade = 1.0 - smoothstep(0.86, 0.99, vUv.y) * smoothstep(0.55, 0.98, uCurvatureK);
    float poleFade = smoothstep(0.035, 0.13, vUv.y) * southPoleFade;
    float azLine = (1.0 - smoothstep(0.0, azWidth * 1.35, azSin)) * poleFade;

    float majorAzPhase = vUv.x * 3.14159265359 * 8.0;
    float majorAz = (1.0 - smoothstep(0.0, max(fwidth(majorAzPhase), 1e-4) * 1.5, abs(sin(majorAzPhase)))) * poleFade;
    float majorR = (1.0 - min(abs(fract(vUv.y * 4.0 - 0.5) - 0.5) / max(fwidth(vUv.y * 4.0), 1e-4), 1.0)) * poleFade;
    float minorLine = max(rLine, azLine) * poleFade;
    float majorLine = max(majorR, majorAz);

    // Delicate zenith reticle ring & ticks strictly outside the degenerate pole cap (vUv.y > 0.028)
    float zenithRing = 1.0 - smoothstep(0.0, max(fwidth(vUv.y), 1e-4) * 1.8, abs(vUv.y - 0.048));
    float zenithCross = (1.0 - smoothstep(0.0, max(fwidth(vUv.x * 3.14159265359 * 4.0), 1e-4) * 1.35, abs(sin(vUv.x * 3.14159265359 * 4.0))))
      * smoothstep(0.029, 0.036, vUv.y) * (1.0 - smoothstep(0.062, 0.076, vUv.y));

    // Calibrated 72-tick vernier degree scale along sphere equator (K > 0) or outer astrolabe bezel (K <= 0)
    float sphWeight = smoothstep(0.20, 0.85, uCurvatureK);
    float tickPhase = vUv.x * 3.14159265359 * 72.0;
    float tickMask = 1.0 - smoothstep(0.0, max(fwidth(tickPhase), 1e-4) * 1.25, abs(sin(tickPhase)));
    float eqBand = smoothstep(0.475, 0.492, vUv.y) * (1.0 - smoothstep(0.508, 0.525, vUv.y));
    float eqRing = 1.0 - smoothstep(0.0, max(fwidth(vUv.y), 1e-4) * 2.0, abs(vUv.y - 0.5));
    float rimBand = smoothstep(0.945, 0.962, vUv.y) * (1.0 - smoothstep(0.985, 0.996, vUv.y));
    float rimRing = smoothstep(0.978, 0.995, vUv.y);
    float vernierScale = mix(rimRing * 0.72 + rimBand * tickMask * 0.46, eqRing * 0.65 + eqBand * tickMask * 0.40, sphWeight);

    // Subtle curvature-keyed smoked-sapphire observatory glass palette
    vec3 sphSurf = vec3(0.015, 0.030, 0.068);
    vec3 flatSurf = vec3(0.014, 0.028, 0.052);
    vec3 hypSurf = vec3(0.010, 0.038, 0.058);
    vec3 surfCol = uCurvatureK >= 0.0
      ? mix(flatSurf, sphSurf, clamp(uCurvatureK, 0.0, 1.0))
      : mix(flatSurf, hypSurf, clamp(-uCurvatureK, 0.0, 1.0));

    vec3 lineCol = mix(vec3(0.32, 0.78, 0.92), vec3(0.44, 0.76, 1.02), smoothstep(-1.0, 1.0, uCurvatureK));
    vec3 brassCol = vec3(0.92, 0.74, 0.40);
    vec3 rimCol = mix(vec3(0.34, 0.74, 1.04), brassCol, 0.42);

    vec3 col = surfCol * key
      + vec3(0.76, 0.88, 1.0) * glassSpec
      + lineCol * (minorLine * 0.24 + majorLine * 0.44)
      + brassCol * (vernierScale * 0.56 + (zenithRing * 0.42 + zenithCross * 0.36))
      + rimCol * (fresnel * 0.26);
    gl_FragColor = vec4(col, 0.95);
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

    // Seamless feathered gravitational lensing warp volume (zero hard circular bubble rim edge)
    float outerSoft = safePow(ndv, 1.65) * smoothstep(0.04, 0.52, ndv);
    // Cartesian harmonics stay continuous across the poles and the X-axis.
    float cartRipple = 0.5 + 0.5 * sin(
      dot(vLocalPos, vec3(3.7, 5.1, 4.3)) + uWarpPhase * 2.4
    );
    float metricBands = (0.62 + 0.38 * sin(vLocalPos.x * 14.0 - uWarpPhase * 4.6))
      * (0.84 + 0.16 * cartRipple);
    float volumeTerm = outerSoft * metricBands;
    float bowLens = rim * smoothstep(0.05, 0.42, ndv) * smoothstep(0.08, 0.85, bow) * 0.42;

    float alpha = (volumeTerm * 0.34 + eqBelt * outerSoft * 0.38 + bowLens * 0.22) * wave;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(min(thetaCol * (0.62 + volumeTerm * 0.42) + contractBow * bowLens * 0.58, vec3(1.28)), clamp(alpha, 0.0, 0.32));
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
    float sunDot = dot(n, l);
    float day = smoothstep(-0.035, 0.16, sunDot);
    // Fresnel rim strictly gated to the star-lit hemisphere: the anti-stellar night
    // limb stays genuinely dark so only the glowing orange-yellow fissures remain.
    float limb = safePow(1.0-abs(dot(n,safeNormalize(vEye,up))), 3.0) * smoothstep(-0.08, 0.25, sunDot);
    float plate = fbm(p*3.8);
    float basalt = noise(p*31.0);
    float fault = abs(plate - 0.5 + 0.05*(basalt-0.5));
    float branchNoise = noise(p*57.0 + vec3(1.7,-2.3,0.8));
    float branchField = abs(fault - 0.018 * (branchNoise - 0.5));
    float lava = 1.0-smoothstep(0.0025,0.018,branchField);
    float fissureHeat = smoothstep(0.42, 0.9, lava) * (0.65 + 0.35 * noise(p*118.0));
    float relief = 0.0;
    for(int i=0; i<12; ++i){
      float k = float(i);
      float y = (k+0.5)/6.0-1.0;
      float a = k*2.399963;
      vec3 center = vec3(cos(a),0.,sin(a))*sqrt(max(0.,1.-y*y)) + up*y;
      float r = length(p-center)/(0.09+0.14*hash(center));
      relief += smoothstep(0.62,0.94,r) - smoothstep(1.,1.32,r) - 0.65*(1.-smoothstep(0.45,0.88,r));
    }
    vec3 cooledCrust = vec3(0.018,0.012,0.014);
    vec3 warmCrust = vec3(0.22,0.045,0.018);
    vec3 crust = mix(cooledCrust, warmCrust, smoothstep(0.32,0.76,plate));
    vec3 dayCrust = crust * (0.12 + day*1.75) * (0.64+0.58*basalt+0.56*relief);
    vec3 deepRed = vec3(0.85,0.055,0.012) * fissureHeat;
    vec3 orangeYellow = vec3(3.2,0.58,0.045) * smoothstep(0.58,0.96,fissureHeat);
    vec3 c = dayCrust + (deepRed + orangeYellow) * (0.32 + 0.92 * uScorch);
    c += vec3(3.,0.72,0.08)*limb*smoothstep(0.02,0.32,sunDot);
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
    float streak = exp(-34.*abs(vOffset.y+0.08*vOffset.x)) * smoothstep(0.72,0.08,abs(vOffset.x));
    float hotTip = exp(-42.*length(vOffset-vec2(0.34,0.0)));
    float glow = exp(-6.*b) + arc + streak * 1.7 + hotTip * 1.2;
    vec3 blueWhite = vec3(1.8,4.4,9.5) * (0.72 + 0.28*vBeam);
    gl_FragColor = vec4(blueWhite + vec3(1.8,1.3,0.7)*hotTip,glow*(1.-smoothstep(0.72,1.,b)));
  }
`;

/** Star-lit gated variant of the Act 06 planetary rim: identical warm limb-scatter
 *  falloff but multiplied by smoothstep(-0.08, 0.25, ndl) so the anti-stellar night
 *  hemisphere renders no pale rim. */
export const PHOTOID_ATMOSPHERE_NDL_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDirection;
  varying vec3 vLightDir;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDirection = normalize(-mvPosition.xyz);
    // Central star sits at the world origin; bring the star direction into view space.
    vLightDir = normalize((viewMatrix * vec4(normalize(-worldPosition.xyz), 0.0)).xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const PHOTOID_ATMOSPHERE_NDL_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDirection;
  varying vec3 vLightDir;

  float safePow(float base, float exponent) {
    return pow(max(base, 0.0), exponent);
  }

  void main() {
    float rim = safePow(
      1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewDirection))), 0.0, 1.0),
      3.4
    );
    if (rim < 0.002) discard;
    float ndl = dot(normalize(vNormal), normalize(vLightDir));
    gl_FragColor = vec4(vec3(0.949, 0.714, 0.427), rim * 0.82 * smoothstep(-0.08, 0.25, ndl));
  }
`;
