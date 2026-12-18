/**
 * Stellar photosphere, corona, Gaia PSF starfield, radio wave shell, and gravitational potential well shaders.
 */

import * as THREE from "three";
import { kelvinToLinearRgb } from "../../domain/blackbody";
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
    float ptSize = aSize * uScale * px * (82.0 / pow(dist, 0.80));
    gl_PointSize = clamp(ptSize, 0.9 * px, 9.0 * px);
    vSpikeGain = smoothstep(4.2 * px, 8.2 * px, gl_PointSize);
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
    float halo = exp(-r * 6.8) * 0.20;
    float spikeH = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 6.5);
    float spikeV = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 6.5);
    float diffraction = (spikeH + spikeV) * 0.18 * vSpikeGain;
    float intensity = core + halo + diffraction;
    vec3 col = mix(vColor, vec3(1.0), core * 0.52) * intensity * 1.12;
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

    // Fine polygonal DKIST granulation (peaks ~1.0 inside convection dome, drops sharply in narrow downflow lanes)
    vec3 boil = vec3(0.0, uTime * 0.04, 0.0) + 0.18 * sin(vec3(uTime * 0.11, -uTime * 0.09, uTime * 0.07));
    float f21 = dkistGranulation(pRot * 18.0 + boil);
    float f42 = dkistGranulation(pRot * 36.0 - boil * 1.7);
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

    // Physical limb darkening + warm chromospheric limb tint
    float oneMinusMu = 1.0 - mu;
    float limb = pow(0.24 + 0.76 * mu, 0.68);
    float granule = mix(0.70, 1.24, granuleDome) * (0.90 + 0.16 * intergranular);

    // Calibrated HDR photosphere radiance for AgXToneMapping + UnrealBloomPass (threshold = 1.18)
    vec3 spec = clamp(uColor, vec3(0.04), vec3(1.0));
    float coolStarWeight = 1.0 - smoothstep(0.84, 0.99, spec.b);
    vec3 warmLimb = mix(pow(spec, vec3(0.90, 1.38, 2.05)), vec3(1.0, 0.56, 0.14), 0.68 * coolStarWeight);
    vec3 centerTint = mix(spec, vec3(1.0, 0.80, 0.40), 0.52 * coolStarWeight);
    vec3 limbTint = mix(warmLimb, centerTint, smoothstep(0.08, 0.82, mu));
    vec3 laneCoolTint = mix(pow(spec, vec3(0.95, 1.48, 2.15)), vec3(0.92, 0.44, 0.12), 0.45 * coolStarWeight) * 0.88;
    vec3 domeHdr = limbTint * 1.32;
    vec3 umbraHdr = pow(spec, vec3(1.0, 1.65, 2.40)) * 0.26;

    float modMask = clamp((photosphereMod - 0.55) / 0.55, 0.0, 1.0);
    vec3 col = mix(laneCoolTint, domeHdr * granule, modMask);
    col = mix(col, umbraHdr, umbra * 0.92 + penumbra * 0.35);
    col *= limb;
    col += spec * 1.65 * faculae * smoothstep(0.08, 0.62, mu);

    // Fiery Fresnel chromospheric rim driving subtle bloom halo without washing spots
    float rim = pow(oneMinusMu, 3.0);
    vec3 chromo = mix(vec3(2.2, 0.78, 0.18), spec * 2.4, smoothstep(0.55, 0.92, spec.b));
    col += chromo * rim * 0.78;

    // Core-outward relativistic photoid disruption cracks (>50,000 K X-ray/UV breakout)
    if (uRupture > 0.001) {
      float fissureRaw = 1.0 - abs(fbm(pRot * 5.6 + vec3(0.0, uRupture * 0.4, 0.0)) * 2.0 - 1.0);
      float fissureMask = smoothstep(mix(0.96, 0.26, clamp(uRupture, 0.0, 1.0)), mix(0.99, 0.52, clamp(uRupture, 0.0, 1.0)), fissureRaw);
      vec3 uvBreakout = vec3(5.5, 7.2, 11.5) * (1.0 + uCoreHeat * 1.8);
      col = mix(col, uvBreakout, fissureMask * smoothstep(0.04, 0.35, uRupture));
      col += vec3(0.95, 1.35, 2.15) * uCoreHeat * 0.85;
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
    float rayMod = 0.72 + 0.28 * cos(phi * 11.0 + uTime * 0.25) * sin(phi * 5.0 - uTime * 0.14);
    float streamerNoise = fbm(vec3(cos(phi) * 3.8, sin(phi) * 3.8, uTime * 0.06));
    float polarPlume = (1.0 - eqStreamer) * fbm(vec3(vLocalPos.x * 9.0, vLocalPos.z * 9.0, uTime * 0.05));
    float glow = band * (0.45 + 1.05 * eqStreamer * streamerNoise * rayMod + 0.55 * polarPlume);
    // Thomson-scattered white-light K-corona with fiery inner chromosphere warmth
    vec3 warmCrown = mix(vec3(1.55, 0.85, 0.32), clamp(uColor, vec3(0.05), vec3(1.0)) * 1.65, 0.52);
    vec3 col = warmCrown * glow * 1.35;
    float alpha = clamp(glow * 0.26, 0.0, 0.64);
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

    vec3 cOuter = vec3(0.010, 0.018, 0.038);
    vec3 cMid = vec3(0.032, 0.115, 0.210);
    vec3 cDeep = vec3(1.32, 0.52, 0.14);
    vec3 baseCol = depth < 0.5
      ? mix(cOuter, cMid, depth * 2.0)
      : mix(cMid, cDeep, (depth - 0.5) * 2.0);

    vec3 n = normalize(vNormal);
    float slopeLight = 0.58 + 0.42 * abs(dot(n, normalize(vec3(0.35, 0.88, 0.32))));
    vec3 col = baseCol * slopeLight;

    vec3 contourCol = mix(vec3(0.35, 0.96, 1.32), vec3(1.95, 1.25, 0.42), pow(depth, 0.68));
    col += contourCol * contourLine * (0.58 + 0.92 * depth);
    col += vec3(0.16, 0.48, 0.74) * gridLine * 0.12;

    float alpha = (0.11 + 0.36 * depth + 0.58 * contourLine + 0.15 * gridLine) * radialFade;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

export const PROMINENCE_ARC_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PROMINENCE_ARC_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    float span = exp(-pow((vUv.x - 0.5) * 2.35, 2.0) * 3.0);
    float strand = 0.52 + 0.48 * sin(vUv.x * 36.0 - uTime * 3.2 + uSeed * 6.2831 + vUv.y * 6.2831);
    float pulse = 0.68 + 0.32 * sin(uTime * 1.45 + uSeed * 11.0);
    float core = 1.0 - smoothstep(0.12, 0.5, abs(vUv.y - 0.5));
    float alpha = span * (0.45 + 0.55 * strand) * core * pulse;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor * (2.6 + 1.8 * strand) * pulse, clamp(alpha, 0.0, 0.95));
  }
`;

/** Builds animated magnetic solar prominence loops anchored onto the unit stellar sphere. */
export function createSolarProminenceLoops(
  tempK: number,
  uTime: { value: number },
  count = 6,
): THREE.Group {
  const group = new THREE.Group();
  const [r, g, b] = kelvinToLinearRgb(tempK);
  const tint = new THREE.Color(
    Math.min(1, r * 1.1 + 0.25),
    g * 0.72,
    Math.max(0.15, b * 0.55),
  );
  const tmpAxis = new THREE.Vector3();
  const tmpOrthoA = new THREE.Vector3();
  const tmpOrthoB = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const seed = (i * 0.61803398875) % 1;
    const lat = (seed - 0.5) * 0.92; // Active solar belt +-26 deg
    const lon = i * 2.3999632 + seed * 1.2;
    const cLat = Math.cos(lat);
    tmpAxis.set(cLat * Math.cos(lon), Math.sin(lat), cLat * Math.sin(lon)).normalize();
    tmpOrthoA.set(-Math.sin(lon), 0, Math.cos(lon)).normalize();
    if (tmpOrthoA.lengthSq() < 0.01) tmpOrthoA.set(1, 0, 0);
    tmpOrthoB.crossVectors(tmpAxis, tmpOrthoA).normalize();

    const tiltAng = (seed - 0.5) * 1.4;
    const spanDir = tmpOrthoA
      .clone()
      .multiplyScalar(Math.cos(tiltAng))
      .addScaledVector(tmpOrthoB, Math.sin(tiltAng))
      .normalize();

    const halfSpan = 0.16 + (i % 3) * 0.055;
    const apexHeight = 1.18 + (i % 3) * 0.075;
    const p0 = tmpAxis
      .clone()
      .multiplyScalar(0.985)
      .addScaledVector(spanDir, -halfSpan)
      .normalize()
      .multiplyScalar(0.985);
    const p2 = tmpAxis
      .clone()
      .multiplyScalar(0.985)
      .addScaledVector(spanDir, halfSpan)
      .normalize()
      .multiplyScalar(0.985);
    const p1 = tmpAxis
      .clone()
      .addScaledVector(tmpOrthoB, 0.08 * Math.sin(i * 2.1))
      .normalize()
      .multiplyScalar(apexHeight);

    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.016 + (i % 2) * 0.006, 6, false);
    const mat = new THREE.ShaderMaterial({
      vertexShader: PROMINENCE_ARC_VERTEX,
      fragmentShader: PROMINENCE_ARC_FRAGMENT,
      uniforms: {
        uTime,
        uColor: { value: tint },
        uSeed: { value: seed },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const loopMesh = new THREE.Mesh(tubeGeo, mat);
    loopMesh.renderOrder = 12;
    group.add(loopMesh);
  }
  return group;
}
