/** Pocket Universe shader sources. Kept separate from scene orchestration for auditability. */

import { GLSL_HASH21_VNOISE, GLSL_NOISE_2D_DERIV, GLSL_SAFE_MATH } from "./common";
import { GLSL_HILLAIRE_ATMO_LUT } from "./planetAtmoRings";
import rawPocket647Layout from "../../data/layouts/pocket-647.v1.json";
import { WORMHOLE_PORTAL_FRAGMENT, WORMHOLE_PORTAL_VERTEX } from "./cosmosRelativity";
import { registerShaderSpec } from "./materialRegistry";

const POCKET647_HORIZON_HAZE_WARM = [0.86, 0.46, 0.22] as const;
const POCKET647_HORIZON_HAZE_COOL = [0.32, 0.21, 0.24] as const;
const OAK_TREES: readonly [number, number, number, number][] = rawPocket647Layout.oaks.map((o) => [o.x, o.y, o.height, o.variant] as const);
const OAK_TREES_GLSL = OAK_TREES.map(([tx, tyB, h], i) => `    oaks[${i}] = vec3(${tx.toFixed(2)}, ${(-tyB).toFixed(2)}, ${h.toFixed(2)});`).join("\n");

// Finite 1 km^3 containment dome helpers: jittered-grid voronoi seams that read
// as a shimmering hexagonal crystalline sky-wall vault over the pastoral world.
const POCKET_VAULT_GLSL = /* glsl */ `
  vec2 pocketVoronoiEdge(vec2 p, float seed) {
    vec2 g = floor(p);
    vec2 f = fract(p);
    float f1 = 8.0;
    float f2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 r = o + vec2(hash21(g + o + vec2(seed)), hash21(g + o + vec2(seed + 31.7))) - f;
        float d = dot(r, r);
        if (d < f1) { f2 = f1; f1 = d; }
        else if (d < f2) { f2 = d; }
      }
    }
    return vec2(sqrt(f2) - sqrt(f1), hash21(g + vec2(seed * 0.37)));
  }
`;

// Swirling dying amber galaxy framed inside the dark cosmic doorway: a tilted
// two-arm spiral disk with hot core, advected slowly so cosmic time reads upward.
const POCKET_DYING_GALAXY_GLSL = /* glsl */ `
  vec3 pocketDyingGalaxy(vec3 dir, float t) {
    vec3 axis = safeNormalize(vec3(0.12, 0.30, -1.0), vec3(0.0, 0.0, -1.0));
    vec3 t1 = safeNormalize(cross(axis, vec3(0.0, 1.0, 0.0)), vec3(1.0, 0.0, 0.0));
    vec3 t2 = cross(axis, t1);
    float rad = acos(clamp(dot(dir, axis), -1.0, 1.0));
    vec2 pl = vec2(dot(dir, t1), dot(dir, t2)) / max(rad, 0.035);
    float theta = atan(pl.y, pl.x);
    float spiral = mix(0.5, 0.5 + 0.5 * sin(theta * 2.0 - log(max(rad, 0.03)) * 6.5 + t * 0.22), smoothstep(0.02, 0.09, rad));
    float disk = exp(-rad * rad * 26.0) * (0.30 + 0.70 * spiral);
    float halo = exp(-rad * rad * 7.5) * 0.35;
    float core = exp(-rad * rad * 240.0);
    float mote = noise(dir * 9.0 + vec3(t * 0.05, 0.0, -t * 0.04));
    vec3 col = vec3(0.0);
    col += vec3(0.72, 0.20, 0.07) * disk * (0.55 + 0.45 * mote);
    col += vec3(0.90, 0.38, 0.12) * halo * 0.5;
    col += vec3(1.05, 0.72, 0.38) * core * 1.4;
    col += vec3(0.10, 0.06, 0.14) * exp(-rad * rad * 4.0) * 0.4;
    return col;
  }
`;

// Pocket-local portal fragment: the shared wormhole shader plus the dying-galaxy
// swirl injected into the outer-cosmos face so the doorway frames a cooling
// universe instead of a generic starfield.
const POCKET_PORTAL_FRAGMENT = (() => {
  const src = WORMHOLE_PORTAL_FRAGMENT.replace(
    "void main() {",
    `${POCKET_DYING_GALAXY_GLSL}\n\n  void main() {`,
  ).replace(
    "vec3 cosmosView = sampleCosmos(lensedDir) * cosmosTint;",
    "vec3 cosmosView = sampleCosmos(lensedDir) * cosmosTint + pocketDyingGalaxy(lensedDir, uTime);",
  );
  if (!src.includes("pocketDyingGalaxy(lensedDir, uTime)")) {
    throw new Error("pocket portal galaxy injection failed");
  }
  return src;
})();

export const PASTORAL_SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PASTORAL_SKY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform float uRecollapse;
  uniform float uReturnerPulse;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  varying vec3 vWorldDir;

  ${GLSL_SAFE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}
  ${GLSL_HASH21_VNOISE}
  ${POCKET_VAULT_GLSL}

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = safeNormalize(vWorldDir, vec3(0.0, 1.0, 0.0));
    float elev = clamp(dir.y, -0.25, 1.0);
    vec3 sunDir = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    float sunDot = max(0.0, dot(dir, sunDir));

    // Golden-hour pastoral chiaroscuro sky gradient (deep indigo-azure zenith + warm amber horizon, NaN-free via safePow)
    vec3 zenithWarm = vec3(0.018, 0.055, 0.16);
    vec3 zenithCool = vec3(0.012, 0.028, 0.09);
    vec3 horizonWarm = vec3(0.82, 0.38, 0.14);
    vec3 horizonCool = vec3(0.34, 0.19, 0.17);
    vec3 zenithCol = mix(zenithCool, zenithWarm, uRecollapse);
    vec3 horizonCol = mix(horizonCool, horizonWarm, uRecollapse);
    vec3 sky = mix(horizonCol, zenithCol, 1.0 - exp(-max(elev, 0.0) * 6.0));

    // Mie golden solar aureole & smooth exponential sunset horizon haze (eliminates hard elevation banding)
    vec3 lutSunTrans = sampleHillaireTrans(uAtmoTransLut, sunDir.y, 0.02);
    vec3 lutMsBounce = sampleHillaireMs(uAtmoMsLut, sunDir.y, 0.04);
    float sunMie = safePow(sunDot, 5.0) * 0.46 + safePow(sunDot, 36.0) * 0.62 + safePow(sunDot, 140.0) * 0.55;
    sky += mix(vec3(1.0, 0.78, 0.44), lutSunTrans * vec3(1.22, 0.98, 0.72), 0.50) * sunMie * smoothstep(-0.12, 0.14, elev);
    float horizonExp = exp(-max(0.0, elev) * 5.8);
    vec3 horizonHaze = mix(
      vec3(${POCKET647_HORIZON_HAZE_COOL.map((c) => c.toFixed(2)).join(", ")}),
      vec3(${POCKET647_HORIZON_HAZE_WARM.map((c) => c.toFixed(2)).join(", ")}),
      uRecollapse
    );
    sky += lutMsBounce * (0.45 + 0.95 * horizonExp) * smoothstep(-0.08, 0.22, elev);
    sky = mix(sky, horizonHaze, horizonExp * 0.38);

    // Directional shafts emerge from the solar disc, attenuated by the aerosol column.
    vec3 tangent = safeNormalize(cross(sunDir, vec3(0.,1.,0.)), vec3(1.,0.,0.));
    vec2 offsetSun = vec2(dot(dir,tangent), dot(dir,cross(tangent,sunDir)));
    vec2 spoke = offsetSun / max(length(offsetSun), 0.001);
    float shafts = fbmClouds(spoke * 9.0 + uTime * 0.018);
    sky += vec3(1.0,0.49,0.21) * smoothstep(0.0,0.16,elev) *
      (safePow(sunDot, 12.0) * shafts * shafts + 3.0 * smoothstep(0.99972,0.99988,sunDot));
    sky += vec3(0.34,0.095,0.11) * horizonExp * (1.0-horizonExp) * (1.0+sunDot*sunDot);

    // Soft layered cumulus wisps projected onto upper sky dome
    if (elev > 0.025) {
      vec2 cloudUv = dir.xz / (elev + 0.24) * 1.45 + vec2(uTime * 0.008, -uTime * 0.004);
      float c1 = fbmClouds(cloudUv);
      float c2 = fbmClouds(cloudUv * 2.1 + vec2(3.4, -1.8));
      float cloudMask = smoothstep(0.47, 0.76, c1 * 0.72 + c2 * 0.28) * smoothstep(0.025, 0.10, elev) * (1.0 - smoothstep(0.75, 0.98, elev));
      float underside = 1.0 - smoothstep(0.08, 0.40, elev + (c2 - 0.5) * 0.28);
      float backlight = clamp((0.30 + 0.70 * sunDot) * (0.20 + 0.80 * underside), 0.0, 1.0);
      vec3 cloudLit = mix(vec3(0.075, 0.088, 0.17), vec3(1.32, 0.57, 0.16), backlight);
      sky = mix(sky, cloudLit, cloudMask * 0.74);
      float cirrus = fbmClouds(cloudUv * vec2(1.4, 9.0) + c1 * 2.0);
      sky += vec3(0.45,0.31,0.32) * smoothstep(0.56,0.83,cirrus) * smoothstep(0.08,0.36,elev);
    }

    // Integer-harmonic distant ridges (strictly 2pi-periodic across atan +-pi seam) fading cleanly to 0 at elev <= 0.
    float horizonAngle = dot(dir.xz, dir.xz) > 1e-10 ? atan(dir.z, dir.x) : 0.0;
    float ridgeNoiseA = 0.5 + 0.5 * sin(horizonAngle * 3.0 + sin(horizonAngle * 2.0) * 1.4);
    float ridgeNoiseB = 0.5 + 0.5 * sin(horizonAngle * 5.0 + 1.4 + sin(horizonAngle * 3.0) * 1.1);
    float ridgeHeightA = 0.048 + ridgeNoiseA * 0.064;
    float ridgeHeightB = 0.024 + ridgeNoiseB * 0.038;
    float aboveHorizon = smoothstep(-0.008, 0.018, elev);
    float ridgeBandA = aboveHorizon * (1.0 - smoothstep(ridgeHeightA, ridgeHeightA + 0.014, elev));
    float ridgeBandB = aboveHorizon * (1.0 - smoothstep(ridgeHeightB, ridgeHeightB + 0.010, elev));
    vec3 ridgeFar = mix(vec3(0.14, 0.13, 0.24), vec3(0.28, 0.20, 0.26), uRecollapse);
    vec3 ridgeNear = mix(vec3(0.08, 0.09, 0.14), vec3(0.17, 0.14, 0.16), uRecollapse);
    vec3 crest = vec3(0.28, 0.14, 0.045) * sunDot * uRecollapse;
    ridgeFar = mix(ridgeFar + crest * smoothstep(ridgeHeightA - 0.010, ridgeHeightA, elev), horizonHaze, 0.36);
    ridgeNear = mix(ridgeNear + crest * smoothstep(ridgeHeightB - 0.008, ridgeHeightB, elev), horizonHaze, 0.20);
    sky = mix(sky, ridgeFar, ridgeBandA * 0.64);
    sky = mix(sky, ridgeNear, ridgeBandB * 0.80);

    // Subtle artificial supermembrane zenith shimmer (pulses delicately on Returner broadcast / mass changes)
    float zenithMask = smoothstep(0.14, 0.36, elev);
    // Three families of great circles intersect on the enclosed celestial sphere.
    vec3 arcs = abs(sin(12.0 * vec3(horizonAngle, atan(dir.x, max(dir.y, 0.001)), atan(dir.z, max(dir.y, 0.001)))));
    float lattice = 1.0 - smoothstep(0.0,0.055,min(arcs.x,min(arcs.y,arcs.z)));
    sky += zenithMask * lattice * (0.034 + 0.012 * cos(vec3(0.,2.,4.) + elev*18.0 + uTime*0.3));
    float angle = horizonAngle;
    float ringWave = sin(elev * 36.0 - uTime * 2.4) * 0.5 + 0.5;
    float hexShimmer = abs(sin(angle * 6.0 + uTime * 0.18)) * ringWave;
    vec3 memTint = mix(vec3(0.45, 0.80, 1.0), vec3(1.0, 0.84, 0.48), uRecollapse);
    sky += memTint * zenithMask * (0.022 + 0.12 * uReturnerPulse) * (0.45 + 0.55 * hexShimmer);

    // ===== Finite 1 km^3 containment dome inside a dying outer cosmos =====
    // The cozy pastoral sky is sealed inside a fragile crystalline bubble:
    // below the rim an infinite farm horizon would lie, but here the dome
    // gives way to deep void, dim stars and fading red-amber galaxies.
    vec3 pDir = safeNormalize(vWorldDir, vec3(0.0, 1.0, 0.0));
    float pAz = dot(pDir.xz, pDir.xz) > 1e-10 ? atan(pDir.z, pDir.x) : 0.0;
    float pEl = asin(clamp(pDir.y, -1.0, 1.0));
    const float pStarAzCells = 688.0;
    const float pStarFreq = pStarAzCells / 6.2831853;
    vec2 pSky = vec2((pAz + 3.14159265) * pStarFreq, pEl * pStarFreq);
    vec2 pCell = vec2(mod(floor(pSky.x), pStarAzCells), floor(pSky.y));
    vec2 pFrac = fract(pSky);
    float pHash = hash21(pCell);
    vec2 pStarCenter = vec2(
      0.26 + 0.48 * hash21(pCell + vec2(19.3, 47.1)),
      0.26 + 0.48 * hash21(pCell + vec2(73.7, 13.9))
    );
    vec2 pDelta = vec2(
      pFrac.x - pStarCenter.x,
      (pFrac.y - pStarCenter.y) / max(cos(pEl), 0.18)
    );
    float pR2 = dot(pDelta, pDelta);
    float pSigma = clamp(fwidth(pEl) * pStarFreq * 0.62, 0.008, 0.072);
    float pStar = step(0.996, pHash) * exp(-pR2 / (2.0 * pSigma * pSigma)) * smoothstep(0.01, 0.08, pEl) * (1.0 - smoothstep(1.05, 1.35, abs(pEl)));
    float pTw = 0.5 + 0.5 * sin(uTime * 1.9 + pHash * 44.0);
    vec3 outerCol = vec3(0.0015, 0.0020, 0.0042);
    outerCol += vec3(0.60, 0.68, 0.85) * pStar * pTw * 0.55;
    vec3 gA = normalize(vec3(-0.82, 0.38, -0.42));
    vec3 gB = normalize(vec3(0.88, 0.34, 0.36));
    vec3 gC = normalize(vec3(0.05, 0.46, -0.96));
    float gBand = smoothstep(0.46, 0.05, abs(pEl - 0.14)) * smoothstep(-0.02, 0.06, pEl);
    float gAmt = 0.0;
    gAmt += exp(-(1.0 - dot(pDir, gA)) * 30.0) * 0.85;
    gAmt += exp(-(1.0 - dot(pDir, gB)) * 22.0) * 0.60;
    gAmt += exp(-(1.0 - dot(pDir, gC)) * 16.0) * 0.45;
    float gTintMix = 0.5 + 0.5 * sin(pAz * 3.0 + uTime * 0.05);
    vec3 galaxyTint = mix(vec3(0.62, 0.20, 0.09), vec3(0.88, 0.46, 0.17), gTintMix);
    outerCol += galaxyTint * gAmt * gBand * 0.60;
    float outerMask = clamp(gBand * 0.68 + smoothstep(0.42, 0.12, pEl) * 0.22, 0.0, 0.82);
    sky = mix(sky, outerCol * 2.6, outerMask);
    sky += vec3(0.60, 0.68, 0.85) * pStar * pTw * (0.30 + 0.40 * smoothstep(0.0, 0.25, pEl));
    // Shimmering hexagonal crystalline containment-vault seams on an angular dome grid
    vec2 vp = vec2(pAz * 5.5, pEl * 8.0);
    vec2 vorFine = pocketVoronoiEdge(vp + vec2(uTime * 0.010, -uTime * 0.007), 3.1);
    vec2 vorCoarse = pocketVoronoiEdge(vp * 0.42 - vec2(uTime * 0.005, uTime * 0.004), 11.7);
    float vaultMask = smoothstep(-0.02, 0.10, pEl);
    float shimmer = 0.72 + 0.28 * sin(uTime * 0.7 + vorCoarse.y * 6.2831853);
    float lineFine = smoothstep(0.16, 0.014, vorFine.x);
    float lineCoarse = smoothstep(0.22, 0.028, vorCoarse.x);
    vec3 vaultCol = vec3(0.36, 0.58, 0.95) * lineFine * 0.50 * shimmer
                  + vec3(0.95, 0.55, 0.24) * lineCoarse * 0.30 * shimmer;
    sky += vaultCol * vaultMask;
    // Luminous containment rim sealing the dome against the void horizon
    float rim = exp(-abs(pEl - 0.012) * 24.0);
    sky += (vec3(0.30, 0.42, 0.85) * 0.9 + vec3(0.95, 0.55, 0.22) * uRecollapse * 0.7) * rim * 0.15 * vaultMask;

    // Below-horizon soft pastoral ground bounce
    if (elev < 0.0) {
      sky = mix(sky, vec3(0.32, 0.20, 0.16), clamp(-elev * 5.0, 0.0, 1.0));
    }

    // Triangular screen-space dither hides 8-bit gradient steps without
    // introducing temporal noise or changing the sky's large-scale palette.
    vec2 ditherCell = floor(gl_FragCoord.xy);
    float ditherA = hash21(ditherCell);
    float ditherB = hash21(ditherCell + vec2(17.0, 59.0));
    float triangularDither = (ditherA - ditherB) * (0.6 / 255.0);
    gl_FragColor = vec4(clamp(sky + vec3(triangularDither), vec3(0.0), vec3(4.0)), 1.0);
  }
`;

export const BROOK_WATER_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const BROOK_WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uPortalPos;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}
  ${GLSL_NOISE_2D_DERIV}

  void main() {
    // 2-octave scrolled analytical-derivative capillary water flow along brook length (vUv.y)
    float flow = uTime * 0.72;
    vec3 n1 = n2d(vec2(vUv.x * 11.0, vUv.y * 28.0 - flow * 2.1));
    vec3 n2 = n2d(vec2(vUv.x * 23.0 + 4.1, vUv.y * 54.0 - flow * 3.4));
    vec2 slope = n1.yz * 0.065 + n2.yz * 0.038;
    vec3 n = safeNormalize(vec3(-slope.x, 1.0, -slope.y), vec3(0.0, 1.0, 0.0));

    vec3 viewDir = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));
    vec3 sunDir = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    float ndv = clamp(dot(n, viewDir), 0.02, 1.0);
    float fresnel = safePow(max(0.0, 1.0 - ndv), 3.6);

    // Beer-Lambert depth absorption + analytical reflected sky/sun-aureole gradient
    float bankDist = abs(vUv.x - 0.5) * 2.0;
    float depth = mix(1.0, 0.14, smoothstep(0.20, 0.96, bankDist));
    vec3 bedCol = vec3(0.14, 0.17, 0.11);
    vec3 waterTint = bedCol * exp(-depth * vec3(1.15, 0.58, 0.44)) + vec3(0.025, 0.065, 0.085) * depth;
    // Shoreline wetness: banks darken & saturate where the waterline laps the gravel
    float wetBand = smoothstep(0.52, 0.97, bankDist);
    waterTint *= 1.0 - 0.38 * wetBand;
    vec3 reflDir = reflect(-viewDir, n);
    float reflElev = clamp(reflDir.y, 0.0, 1.0);
    float sunRefl = max(0.0, dot(reflDir, sunDir));
    vec3 lutTrans = sampleHillaireTrans(uAtmoTransLut, sunDir.y, 0.02);
    vec3 lutMs = sampleHillaireMs(uAtmoMsLut, sunDir.y, 0.04);
    vec3 skyRefl = mix(vec3(0.76, 0.72, 0.62) + lutMs * 1.45, vec3(0.36, 0.56, 0.78), safePow(reflElev, 0.6));
    skyRefl += mix(vec3(0.42, 0.32, 0.16), lutTrans * 0.48, 0.45) * safePow(sunRefl, 8.0);

    // Local specular reflection of the 647 Wormhole Portal gateway & overhanging bank oaks
    vec3 toPortal = uPortalPos - vWorldPos;
    float pDist = max(0.25, length(toPortal));
    vec3 pDir = toPortal / pDist;
    float pAlign = max(0.0, dot(reflDir, pDir));
    float pGlow = (safePow(pAlign, 22.0) * 0.62 + safePow(pAlign, 5.0) * 0.18) / (1.0 + pDist * pDist * 1.4);
    skyRefl += vec3(1.18, 0.78, 0.34) * pGlow;
    float bankCanopy = smoothstep(0.42, 0.92, bankDist) * (1.0 - smoothstep(0.30, 0.72, reflElev));
    skyRefl = mix(skyRefl, vec3(0.11, 0.19, 0.09), bankCanopy * 0.38);

    vec3 hVec = safeNormalize(sunDir + viewDir, vec3(0.0, 1.0, 0.0));
    float spec = safePow(max(0.0, dot(n, hVec)), 160.0) * 2.15;
    // Animated capillary sparkle shimmer riding the two scrolling ripple octaves
    float sparkleSeed = n2d(vec2(vUv.x * 140.0 - uTime * 3.1, vUv.y * 240.0 - uTime * 6.7)).x;
    float sparkle = smoothstep(0.90, 0.995, sparkleSeed) * (0.35 + 0.65 * n1.y) * (1.0 - wetBand * 0.45);
    spec *= 0.8 + 0.6 * sparkle;
    float caustic = smoothstep(0.38, 0.88, n1.x * 0.6 + n2.x * 0.4) * (1.0 - bankDist * 0.45) * 0.16;

    float bfD = (vUv.y - 0.5) * 15.0;
    float bridgeFoam = exp(-(bfD * bfD)) * 0.18 * (0.45 + 0.55 * n2.x);
    float bankFoam = smoothstep(0.80, 0.98, bankDist) * 0.20 * (0.45 + 0.55 * n1.x);

    vec3 col = mix(waterTint + vec3(0.18, 0.24, 0.14) * caustic, skyRefl, clamp(fresnel * 0.78 + 0.06, 0.0, 0.88));
    col += vec3(1.0, 0.93, 0.76) * spec + vec3(1.0, 0.96, 0.82) * sparkle * 0.55;
    col = mix(col, vec3(0.88, 0.91, 0.90), clamp(bridgeFoam + bankFoam, 0.0, 0.34));

    float edgeAlpha = (1.0 - smoothstep(0.60, 1.0, bankDist)) * 0.74;
    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.0)), clamp(edgeAlpha + fresnel * 0.24, 0.0, 0.92));
  }
`;

export const HILLS_SKIRT_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vRadial;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vRadial = length(wp.xz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const HILLS_SKIRT_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uRecollapse;
  uniform float uTime;
  uniform sampler2D uAtmoTransLut;
  uniform sampler2D uAtmoMsLut;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vRadial;

  ${GLSL_SAFE_MATH}
  ${GLSL_HILLAIRE_ATMO_LUT}
  ${GLSL_NOISE_2D_DERIV}

  vec3 hillFBM(vec2 p) {
    const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);
    mat2 J = mat2(1.0);
    vec3 res = vec3(0.0);
    float amp = 0.57142857;
    for (int i = 0; i < 3; i++) {
      vec3 o = n2d(p);
      res.x += amp * o.x;
      res.yz += amp * (o.yz * J);
      p = R * p * 2.03 + vec2(17.17, 31.73);
      J = R * J * 2.03;
      amp *= 0.5;
    }
    return res;
  }

  float meadowFBM(vec2 p) {
    const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);
    float value = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amp * n2d(p).x;
      p = R * p * 2.01 + vec2(11.7, 23.4);
      amp *= 0.5;
    }
    return clamp(value / 0.9375, 0.0, 1.0);
  }

  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 L = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));
    float dist = length(cameraPosition - vWorldPos);
    float radialNorm = clamp((vRadial - 1.1) / 24.0, 0.0, 1.0);
    vec2 p = vWorldPos.xz;

    vec2 warp = vec2(
      n2d(p * 0.11 + vec2(13.4, 4.8)).x,
      n2d(p * 0.11 - vec2(27.8, 9.2)).x
    ) - 0.5;
    vec2 warpedP = p * 0.24 + warp * 1.35;
    float meadow = meadowFBM(warpedP);
    float broad = meadowFBM(p * 0.075 + warp * 0.42 + vec2(4.7, -8.3));
    float grainField = meadowFBM(p * 0.92 + warp * 1.8 + vec2(-17.0, 6.5));
    float hedgerowNoise = meadowFBM(p * 0.16 + warp * 0.72 + vec2(21.0, -12.0));
    float hedgerowCurve = abs(hedgerowNoise - 0.56);
    // Additional multi-scale world-space micro-detail: fine soil grain, mid-scale
    // turf patchiness and broad wildflower drift so the plain never reads as one flat olive slab.
    float soilMicro = meadowFBM(p * 6.9 + warp * 2.3 + vec2(-3.1, 11.2));
    float turfMicro = meadowFBM(p * 3.3 - warp * 1.1 + vec2(8.4, -4.7));
    float blossomMicro = meadowFBM(p * 1.35 + warp * 0.6 + vec2(-12.0, 7.0));

    vec3 detail = hillFBM(p * 2.15);
    float grain = detail.x;
    float slope = 1.0 - clamp(N.y, 0.0, 1.0);
    float hollow = (1.0 - smoothstep(0.25, 0.68, broad)) * (1.0 - smoothstep(0.12, 0.55, slope));

    // Seamless rounded-square transition from the GLB meadow border into rolling hills with macro variation.
    float seamRadius = mix(max(abs(p.x), abs(p.y)), length(p), 0.34);
    // Wide dual-octave noise feather dissolves the rounded-square meadow border into the rolling hills.
    float nearSeam = 1.0 - smoothstep(0.90, 4.9, seamRadius + (grain - 0.5) * 0.85 + (meadow - 0.5) * 0.60);
    vec3 sanctuaryTurf = mix(vec3(0.085, 0.145, 0.048), vec3(0.32, 0.35, 0.125), smoothstep(0.22, 0.78, grain));
    vec3 moss = vec3(0.052, 0.105, 0.038);
    vec3 clover = vec3(0.108, 0.192, 0.064);
    vec3 pasture = vec3(0.225, 0.270, 0.105);
    vec3 dryMeadow = vec3(0.38, 0.31, 0.13);
    vec3 wheat = vec3(0.58, 0.34, 0.095);
    vec3 cypress = vec3(0.020, 0.042, 0.022);

    vec3 farCol = mix(clover, pasture, smoothstep(0.18, 0.82, meadow));
    farCol = mix(farCol, moss, hollow * 0.68);
    // Macro dry-grass ridge patches & dark woodland swales break up distant hill smoothness
    float ridgeDry = smoothstep(0.56, 0.84, broad) * smoothstep(2.2, 6.8, vRadial);
    farCol = mix(farCol, dryMeadow, ridgeDry * 0.36);
    float wheatMask = smoothstep(0.54, 0.78, grainField) * smoothstep(2.4, 7.5, vRadial) * (1.0 - smoothstep(0.10, 0.40, slope));
    farCol = mix(farCol, wheat, wheatMask * (0.46 + 0.54 * smoothstep(-0.05, 0.5, dot(N, L))));
    float hedgerow = (1.0 - smoothstep(0.012, 0.070, hedgerowCurve))
      * smoothstep(0.22, 0.62, broad)
      * smoothstep(2.5, 6.0, vRadial);
    farCol = mix(farCol, cypress, hedgerow * 0.88);
    float pastureRidges = smoothstep(0.46, 0.78,
      sin(p.x * 1.7 + p.y * 0.34 + detail.x * 2.2) * 0.5 + 0.5);
    pastureRidges *= smoothstep(2.8, 8.8, vRadial) * (1.0 - smoothstep(10.5, 16.0, vRadial));
    farCol = mix(farCol, vec3(0.42, 0.30, 0.12), pastureRidges * 0.24);
    float woodedHollow = smoothstep(0.52, 0.80, meadowFBM(p * 0.24 + vec2(5.0, -9.0)));
    woodedHollow *= smoothstep(4.2, 10.5, vRadial);
    farCol = mix(farCol, vec3(0.018, 0.032, 0.024), woodedHollow * 0.54);
    float horizonRelief = smoothstep(8.0, 17.0, vRadial);
    farCol = mix(farCol, vec3(0.105, 0.12, 0.24), horizonRelief * 0.28);
    farCol *= 0.84 + 0.32 * grain;
    // Multi-scale micro-detail pass: soil grain mottling, sunlit turf patchiness, wildflower drift
    farCol *= 0.90 + 0.20 * soilMicro;
    farCol = mix(farCol, farCol * vec3(1.10, 1.03, 0.82), turfMicro * 0.38 * smoothstep(0.30, 0.75, meadow));
    float wildflowerDrift = smoothstep(0.62, 0.86, blossomMicro) * smoothstep(2.0, 6.5, vRadial) * (1.0 - smoothstep(0.10, 0.42, slope));
    farCol = mix(farCol, vec3(0.50, 0.42, 0.17), wildflowerDrift * 0.30);

    vec3 albedo = mix(farCol, sanctuaryTurf, nearSeam * 0.88);

    // Tangent-projected analytical micro-normals for sunlit raking grass grain
    float detailFade = 1.0 / (1.0 + 0.0028 * dist * dist);
    vec3 grad = vec3(detail.y, 0.0, detail.z) * 2.15;
    vec3 blades = hillFBM(p * 38.0);
    grad += vec3(blades.y, 0., blades.z) * (1.0 - smoothstep(0.002, 0.026, length(fwidth(p))));
    grad -= N * dot(N, grad);
    vec3 microN = safeNormalize(N - grad * (0.095 * detailFade), N);

    // Traveling meadow wind waves: gentle brightness & raking-light shimmer (uTime driven)
    vec2 windDirW = vec2(0.83, 0.55);
    float windPhase = dot(p, windDirW) * 2.6 - uTime * 1.35 + meadow * 4.2;
    float windGust = 0.5 + 0.5 * sin(windPhase) * sin(windPhase * 0.37 + 1.7);
    float windAmt = windGust * smoothstep(1.4, 4.5, vRadial) * (1.0 - smoothstep(18.0, 32.0, vRadial)) * detailFade;

    float macroLight = dot(N, L);
    float microLight = dot(microN, L);
    float raking = 1.0 - smoothstep(0.05, 0.70, abs(macroLight));
    float vis = smoothstep(-0.14, 0.25, microLight);
    float microShadow = mix(1.0, 0.56 + 0.44 * vis, raking * detailFade);
    float diffuse = max(microLight, 0.0) * microShadow * (1.0 + 0.12 * windAmt * max(macroLight, 0.0));
    float ao = (1.0 - 0.38 * hollow) * (1.0 - 0.32 * hedgerow);

    // Projected directional canopy shadows & trunk contact AO generated from OAK_TREES SSOT
    vec2 shDir = -L.xz / max(0.42, L.y);
    float treeShade = 1.0;
    vec3 oaks[${OAK_TREES.length}];
${OAK_TREES_GLSL}
    for (int i = 0; i < ${OAK_TREES.length}; i++) {
      vec2 baseXZ = oaks[i].xy;
      float th = oaks[i].z;
      vec2 canopyProj = baseXZ + shDir * (th * 0.68);
      float dCanopy = length(p - canopyProj) / (th * 0.52);
      float dTrunk = length(p - baseXZ) / (th * 0.28);
      float cMask = smoothstep(0.26, 1.18, dCanopy);
      float tMask = smoothstep(0.24, 1.04, dTrunk);
      treeShade = min(treeShade, mix(0.26, 1.0, cMask) * mix(0.34, 1.0, tMask));
    }
    // Analytical contact ambient occlusion under sanctuary structures (farmhouse, footbridge,
    // obsidian Gate plinth, raised kitchen bed, ecosphere pedestal & stone abutments)
    float cottageAo = smoothstep(0.18, 0.62, length((p - vec2(-0.48, -0.22)) * vec2(1.0, 1.25)));
    float bridgeAo = smoothstep(0.10, 0.34, length((p - vec2(-0.06, 0.02)) * vec2(1.8, 0.8)));
    float gateAo = smoothstep(0.12, 0.46, length((p - vec2(0.0, -0.64)) * vec2(1.15, 1.65)));
    float bedAo = smoothstep(0.14, 0.44, length((p - vec2(-0.62, 0.50)) * vec2(1.0, 1.1)));
    float pedAo = smoothstep(0.05, 0.22, length(p - vec2(0.44, -0.40)));
    float abutAoL = smoothstep(0.06, 0.20, length((p - vec2(-0.30, 0.02)) * vec2(1.6, 1.0)));
    float abutAoR = smoothstep(0.06, 0.20, length((p - vec2(0.18, 0.02)) * vec2(1.6, 1.0)));
    float propAo = mix(0.20, 1.0, cottageAo) * mix(0.22, 1.0, bridgeAo) * mix(0.18, 1.0, gateAo) * mix(0.30, 1.0, bedAo) * mix(0.26, 1.0, pedAo) * mix(0.45, 1.0, abutAoL) * mix(0.45, 1.0, abutAoR);
    vec2 fence = p - vec2(-0.59,0.79);
    fence.x -= clamp(fence.x,-0.34,0.34);
    propAo *= mix(0.38, 1.0, smoothstep(0.01,0.085,length(fence)));
    diffuse *= treeShade * mix(0.35, 1.0, propAo);
    ao *= mix(0.76, 1.0, treeShade) * propAo;

    vec3 skyLight = vec3(0.24, 0.31, 0.42) * (0.55 + 0.45 * max(N.y, 0.0));
    vec3 sunLight = vec3(1.24, 0.98, 0.68);
    vec3 col = albedo * (skyLight * ao + sunLight * diffuse);
    vec2 porch = (p - vec2(-0.56,-0.02)) * vec2(6.0,4.0);
    col += vec3(0.46,0.16,0.022) * exp(-dot(porch,porch)) * (0.5+grain);
    float portalDist = length(p - vec2(0.0, -0.46));
    float portalSpill = exp(-(portalDist * portalDist) * 2.4) * smoothstep(-0.78, -0.35, p.y);
    col += albedo * vec3(1.15, 0.72, 0.32) * portalSpill * 0.48;

    // Subtle morning dew sheen at grazing angle
    vec3 H = safeNormalize(V + L, vec3(0.0, 1.0, 0.0));
    float fresnel = safePow(1.0 - clamp(dot(microN, V), 0.0, 1.0), 4.0);
    float dew = safePow(max(dot(microN, H), 0.0), 36.0) * (0.015 + 0.085 * fresnel) * vis * (1.0 - 0.72 * wheatMask);
    col += sunLight * dew;

    // Match PASTORAL_SKY_FRAGMENT identically at elev = 0.0 (zero blue-to-tan horizon stripe).
    float horizon = safePow(1.0 - clamp(abs(V.y), 0.0, 1.0), 3.0);
    vec3 horizonDir = safeNormalize(vec3(-V.x, 0.0, -V.z), vec3(0.0, 0.0, 1.0));
    float horizonSunDot = max(0.0, dot(horizonDir, L));
    vec3 horizonCool = vec3(0.34, 0.19, 0.17);
    vec3 horizonWarm = vec3(0.82, 0.38, 0.14);
    vec3 horizonSky = mix(horizonCool, horizonWarm, uRecollapse);
    vec3 lutSunTrans = sampleHillaireTrans(uAtmoTransLut, L.y, 0.02);
    vec3 lutMsBounce = sampleHillaireMs(uAtmoMsLut, L.y, 0.04);
    float sunMie = safePow(horizonSunDot, 5.0) * 0.46 + safePow(horizonSunDot, 36.0) * 0.62 + safePow(horizonSunDot, 140.0) * 0.55;
    horizonSky += mix(vec3(1.0, 0.78, 0.44), lutSunTrans * vec3(1.22, 0.98, 0.72), 0.50)
      * sunMie * smoothstep(-0.12, 0.14, 0.0);
    vec3 horizonHaze = mix(
      vec3(${POCKET647_HORIZON_HAZE_COOL.map((c) => c.toFixed(2)).join(", ")}),
      vec3(${POCKET647_HORIZON_HAZE_WARM.map((c) => c.toFixed(2)).join(", ")}),
      uRecollapse
    );
    horizonSky += lutMsBounce * 1.40 * smoothstep(-0.08, 0.22, 0.0);
    horizonSky = mix(horizonSky, horizonHaze, 0.38);
    vec3 atmosphere = mix(horizonSky, uFogColor, 0.06 * (1.0 - horizon));

    float fd = dist * uFogDensity * (1.0 + 0.50 * horizon + 0.40 * radialNorm);
    // Continuous aerial perspective: haze asymptotes smoothly into the sky vault's own
    // golden horizon radiance (identical Hillaire/aureole colour at elev = 0) instead of
    // slamming into a flat beige fog slab at the skirt edge. Grazing views haze sooner.
    float aerial = 1.0 - exp(-(fd * fd) * 1.35);
    float grazing = pow(clamp(1.0 - abs(V.y), 0.0, 1.0), 1.6);
    float farBlend = smoothstep(7.0, 30.0, vRadial);
    float hazeAmt = clamp(aerial * (0.62 + 0.55 * grazing) + farBlend * 0.38, 0.0, 0.94);
    float horizonLift = smoothstep(0.25, 0.92, radialNorm);
    vec3 aerialCol = mix(
      mix(atmosphere, horizonSky, horizonLift),
      mix(horizonHaze, horizonSky, 0.35),
      clamp(grazing * 0.7 + farBlend * 0.3, 0.0, 1.0)
    );
    col = mix(col, aerialCol, hazeAmt);
    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.0)), 1.0);
  }
`;

export const WIND_FLORA_VERTEX = /* glsl */ `
  uniform float uTime;
  varying float vTip;
  varying float vGust;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec3 vGustNorm;

  void main() {
    vTip = clamp(position.y / 0.075, 0.0, 1.0);
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(0.78, 0.62, 0.22);
    #endif
    vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 p = instWorld.xz;
    vec2 wind = vec2(0.8944, 0.4472);
    vec2 crossW = vec2(-wind.y, wind.x);
    float along = dot(p, wind);
    float across = dot(p, crossW);
    float phase = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;

    float swell = sin(along * 2.4 - uTime * 1.35 + 0.6 * sin(across * 1.4 + uTime * 0.32));
    float front = sin(along * 4.8 - uTime * 2.45 + across * 0.9 + 0.4 * swell);
    float gust = smoothstep(-0.5, 0.9, swell * 0.72 + front * 0.28);
    float flutter = sin(uTime * 5.8 + phase + along * 3.1);
    vGust = gust;

    float bend = vTip * vTip;
    vec2 defl = wind * (0.008 + 0.024 * gust + 0.004 * flutter) + crossW * (0.006 * sin(across * 2.2 - uTime * 1.5));
    vec3 displaced = (instanceMatrix * vec4(position, 1.0)).xyz;
    displaced.xz += defl * bend;
    displaced.y -= 0.18 * dot(defl, defl) * bend * vTip * 8.0;

    vGustNorm = normalize(vec3(defl.x * 16.0 * vTip, 1.0, defl.y * 16.0 * vTip));
    vec4 wp = modelMatrix * vec4(displaced, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WIND_FLORA_FRAGMENT = /* glsl */ `
  uniform vec3 uSunDir;
  varying float vTip;
  varying float vGust;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying vec3 vGustNorm;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 L = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));
    vec3 N = safeNormalize(vGustNorm, vec3(0.0, 1.0, 0.0));
    // Deep root ambient occlusion -> warm organic meadow sheen (eliminates harsh silvery-strip glare)
    float rootAo = mix(0.18, 0.96, safePow(max(0.0, vTip), 0.88));
    float sunWrap = 0.68 + 0.34 * clamp(dot(N, L), -0.2, 1.0);
    float backLit = safePow(max(0.0, dot(V, -L)), 3.4) * smoothstep(0.45, 1.0, vTip);
    vec3 col = vColor * rootAo * sunWrap;
    col += vec3(0.16, 0.13, 0.025) * smoothstep(0.58, 1.0, vTip) * (0.55 + 0.35 * vGust);
    col += vec3(0.24, 0.18, 0.045) * backLit * (0.75 + 0.35 * vGust);
    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.0)), 1.0);
  }
`;

export const OAK_FOLIAGE_VERTEX = /* glsl */ `
  attribute vec3 aCrownNorm;
  attribute float aCanopyAo;

  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vCrownNorm;
  varying float vCanopyAo;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(0.24, 0.38, 0.15);
    #endif
    vCanopyAo = aCanopyAo;

    vec4 instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float phase = dot(instOrigin.xz, vec2(4.7, 3.9)) + instOrigin.y * 5.2;
    float gust = sin(uTime * 1.45 + phase) * 0.65 + sin(uTime * 3.1 + phase * 1.7) * 0.35;
    vec3 localPos = position;
    float swayAmp = (0.004 + 0.009 * aCanopyAo) * (0.4 + 0.6 * uv.y);
    localPos.x += gust * swayAmp;
    localPos.z += cos(uTime * 1.75 + phase * 1.3) * swayAmp * 0.72;

    vec4 wp = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
    vWorldPos = wp.xyz;
    vCrownNorm = normalize(mat3(modelMatrix) * aCrownNorm);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const OAK_FOLIAGE_FRAGMENT = /* glsl */ `
  uniform sampler2D uLeafMap;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vCrownNorm;
  varying float vCanopyAo;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 tex = texture2D(uLeafMap, vUv);
    if (tex.a < 0.36) discard;

    // Decode sRGB canvas leaf spray into linear space for rich ACES-filmic foliage (pow(vec3, vec3) on strictly positive clamp)
    vec3 leafLin = pow(max(tex.rgb, vec3(0.001)), vec3(2.2));
    vec3 albedo = leafLin * vColor;

    vec3 N = safeNormalize(vCrownNorm, vec3(0.0, 1.0, 0.0));
    vec3 L = safeNormalize(uSunDir, vec3(0.55, 0.65, 0.52));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0));

    vec3 cluster = sin(vWorldPos.xyz * 95.0 + sin(vWorldPos.zxy * 38.0));
    N = safeNormalize(N + 0.34 * cluster, N);
    albedo *= 0.84 + 0.23 * cluster.y;
    // Smooth wrapped canopy lighting + interior self-shadow AO + sunlit subsurface translucency
    float ndl = dot(N, L);
    float wrapDiff = clamp((ndl + 0.36) / 1.36, 0.0, 1.0);
    float ao = mix(0.11, 0.92, vCanopyAo * vCanopyAo);
    float sss = safePow(max(0.0, dot(V, -L)), 2.6) * (0.32 + 0.68 * vCanopyAo) * (0.45 + 0.55 * wrapDiff);
    vec3 H = safeNormalize(V + L, vec3(0.0, 1.0, 0.0));
    float leafSheen = safePow(max(0.0, dot(N, H)), 24.0) * 0.075 * vCanopyAo;

    vec3 skyBounce = mix(vec3(0.11, 0.14, 0.07), vec3(0.24, 0.35, 0.50), N.y * 0.5 + 0.5);
    vec3 sunCol = vec3(1.20, 0.98, 0.70);
    vec3 col = albedo * (skyBounce * ao + sunCol * wrapDiff * (0.58 + 0.62 * ao));
    col += albedo * vec3(1.15, 0.95, 0.38) * sss * 0.85;
    float rim = safePow(1.0 - abs(dot(N,V)), 2.0);
    col += sunCol * leafSheen + vec3(0.65,0.37,0.048) * rim * sss * ao;

    float dist = length(cameraPosition - vWorldPos);
    float fd = dist * uFogDensity * 0.62;
    float fogFactor = 1.0 - exp(-(fd * fd));
    float distMist = smoothstep(3.4, 8.8, length(vWorldPos.xz)) * 0.28;
    vec3 horizonMist = mix(uFogColor, vec3(0.42, 0.36, 0.18), 0.38);
    float distFade = clamp(max(fogFactor * 0.42, distMist), 0.0, 0.44);
    vec3 shrubCol = col;
    col = mix(shrubCol, horizonMist, distFade);

    gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.8)), 1.0);
  }
`;
export const GOD_RAYS_VERTEX = /* glsl */ `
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

export const GOD_RAYS_FRAGMENT = /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uStrength;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          float axial = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
          float radial = smoothstep(0.0, 0.42, vUv.x) * (1.0 - smoothstep(0.58, 1.0, vUv.x));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 S = normalize(uSunDir);
          float grazing = smoothstep(0.10, 0.52, abs(dot(normalize(vWorldNormal), V)));
          float cosT = clamp(dot(-V, S), -1.0, 1.0);
          float g = 0.76;
          float mie = (1.0 - g * g) / pow(max(0.14, 1.0 + g * g - 2.0 * g * cosT), 1.5);
          float shimmer = 0.78 + 0.22 * sin(vUv.x * 14.0 + uTime * 0.35);
          float alpha = axial * radial * grazing * shimmer * clamp(0.45 + 0.28 * mie, 0.45, 1.55) * uStrength;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(vec3(1.0, 0.89, 0.66), clamp(alpha, 0.0, 0.16));
        }
      `;

export const SMOKE_VERTEX = /* glsl */ `
          attribute float aPhase;
          uniform float uTime;
          uniform vec3 uOrigin;
          varying float vAge;
          varying float vSeed;
          void main() {
            float age = fract(uTime * 0.16 + aPhase);
            vAge = age;
            vSeed = aPhase * 6.28318;
            float curl = uTime * 0.42 + aPhase * 6.28318 + age * 5.2;
            vec3 p = uOrigin + vec3(
              age * 0.20 + sin(curl) * 0.075 * age,
              age * 0.30,
              sin(curl * 0.78) * 0.065 * age + cos(curl * 1.6) * 0.022 * age
            );
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp((28.0 + 44.0 * age) / max(0.8, -mv.z), 4.0, 46.0);
            gl_Position = projectionMatrix * mv;
          }
        `;

export const SMOKE_FRAGMENT = /* glsl */ `
          varying float vAge;
          varying float vSeed;
          void main() {
            vec2 uv = gl_PointCoord * 2.0 - 1.0;
            float r2 = dot(uv, uv);
            if (r2 > 1.0) discard;
            float puff = exp(-r2 * 2.8) * (1.0 - smoothstep(0.55, 1.0, r2));
            float wisp = 0.78 + 0.22 * sin(uv.x * 5.0 + vSeed) * cos(uv.y * 5.0 - vSeed * 0.7);
            float env = sin(vAge * 3.14159265) * (1.0 - 0.35 * vAge);
            float belowHorizonFade = 1.0 - smoothstep(0.38, 0.68, vAge);
            float alpha = puff * wisp * env * belowHorizonFade * 0.19;
            if (alpha < 0.004) discard;
            vec3 col = mix(vec3(0.88, 0.84, 0.78), vec3(0.95, 0.94, 0.91), vAge);
            gl_FragColor = vec4(col, alpha);
          }
        `;

for (const [id, vertexShader, fragmentShader] of [
  ["pocket.skyVault", PASTORAL_SKY_VERTEX, PASTORAL_SKY_FRAGMENT],
  ["pocket.hills", HILLS_SKIRT_VERTEX, HILLS_SKIRT_FRAGMENT],
  ["pocket.brook", BROOK_WATER_VERTEX, BROOK_WATER_FRAGMENT],
  ["pocket.godRays", GOD_RAYS_VERTEX, GOD_RAYS_FRAGMENT],
  ["pocket.flora", WIND_FLORA_VERTEX, WIND_FLORA_FRAGMENT],
  ["pocket.oakFoliage", OAK_FOLIAGE_VERTEX, OAK_FOLIAGE_FRAGMENT],
  ["pocket.smoke", SMOKE_VERTEX, SMOKE_FRAGMENT],
  ["pocket.portal", WORMHOLE_PORTAL_VERTEX, POCKET_PORTAL_FRAGMENT],
] as const) {
  registerShaderSpec(id, { vertexShader, fragmentShader });
}
