/**
 * Kip-Thorne Geodesic Ray-Marched Schwarzschild Black Hole ("Gargantua") for Ephemeris v6.0.
 * Volumetric null-geodesic proxy sphere rendering the pitch-black shadow, azimuthally-shimmering
 * photon ring, equatorial Keplerian plasma disk, lensed arches, and relativistic Doppler beaming.
 */

import * as THREE from "three";
import { GLSL_NOISE_2D, GLSL_SAFE_MATH } from "./common";

export const GARGANTUA_DEFAULT_DEFINES = {
  MAX_STEPS: 60,
  MIN_STEP: "0.020",
  MAX_STEP: "0.16",
} as const;

const GARGANTUA_SOFTWARE_DEFINES = {
  MAX_STEPS: 46,
  MIN_STEP: "0.036",
  MAX_STEP: "0.18",
} as const;

export const GARGANTUA_RAYMARCH_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vLocalCam;

  void main() {
    vLocalPos = position;
    // Exact inverse of translation + rotation + uniform scale (WebGL2 GLSL)
    vec3 delta = cameraPosition - modelMatrix[3].xyz;
    float s2 = max(1e-6, dot(modelMatrix[0].xyz, modelMatrix[0].xyz));
    vLocalCam = (transpose(mat3(modelMatrix)) * delta) / s2;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const GARGANTUA_RAYMARCH_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uBetaMax;
  uniform float uOpacity;
  uniform float uProxyRadius;
  uniform int uMaxSteps;
  uniform sampler2D uStarEnvMap;
  uniform float uHasStarEnv;
  varying vec3 vLocalPos;
  varying vec3 vLocalCam;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_2D}

  vec4 sampleAccretionDisk(vec3 hitPos, vec3 rayDir, float r, float rIn) {
    float rOut = 2.85;
    float t = clamp((r - rIn) / (rOut - rIn), 0.0, 1.0);
    float ang = atan(hitPos.z, hitPos.x);
    float omega = 1.85 / safePow(max(0.48, r), 1.48);
    float shear = ang + omega * uTime * 1.18 - r * 4.8;

    // Periodic angular coordinates eliminate any atan(z, x) ±pi seam
    vec2 ringAz = vec2(cos(shear), sin(shear));
    float f1 = noise2(vec2(r * 10.5, 0.0) + ringAz * 1.6);
    float f2 = noise2(vec2(r * 22.0, 4.3) + ringAz * 2.4);
    float f3 = noise2(vec2(r * 42.0, 9.1) + vec2(cos(shear * 2.0), sin(shear * 2.0)) * 2.6);
    float f4 = noise2(vec2(r * 58.0, 15.7) + vec2(cos(shear * 3.0), sin(shear * 3.0)) * 2.8);
    float filament = f1 * 0.34 + f2 * 0.28 + f3 * 0.22 + f4 * 0.16;
    float spiral = 0.5 + 0.5 * sin(shear * 3.0 + r * 7.2 + filament * 2.8);
    float streak = 0.28 + 0.72 * (filament * 0.62 + spiral * 0.38);

    // Smooth prograde Kerr ISCO plunge ramp — eliminates razor-edge detached lower-arch crescent
    float radialMask = smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(0.38, 1.0, t));
    float dIsco = (r - (rIn + 0.20)) * 3.6;
    float iscoPeak = exp(-(dIsco * dIsco)) * 0.44 * smoothstep(0.0, 0.10, t);

    // Keplerian tangent velocity in XZ disk plane: matches clockwise visual shear (+omega * uTime)
    // At hitPos = (-r, 0, 0) (left side), tanDir = (0, 0, +1) -> approaching camera (+Z) -> blueshifted & boosted
    vec3 tanDir = safeNormalize(vec3(hitPos.z, 0.0, -hitPos.x), vec3(0.0, 0.0, 1.0));
    float radialBeta = uBetaMax * sqrt(rIn / max(rIn, r));
    // Exact SR Lorentz + Doppler factor D and Kerr-modified gravitational redshift
    float gammaD = inversesqrt(max(0.05, 1.0 - radialBeta * radialBeta));
    float cosTheta = clamp(dot(tanDir, -rayDir), -1.0, 1.0);
    float dopplerD = 1.0 / (gammaD * max(0.20, 1.0 - cosTheta * radialBeta));
    float gravRedshift = sqrt(max(0.08, 1.0 - 0.42 / max(r, 0.48)));
    float gFactor = clamp(dopplerD * gravRedshift, 0.24, 2.48);
    // Exact Liouville phase-space invariant I_nu / nu^3 => specific intensity scales as g^3
    float beam = clamp(safePow(gFactor, 3.0), 0.14, 2.45);

    // Planck blackbody thermal emission: 9200 K ISCO inner plasma -> 4600 K golden mid-disk -> 1800 K ember edge
    vec3 cIsco = vec3(1.82, 1.88, 2.12);
    vec3 cMid = vec3(1.48, 0.76, 0.22);
    vec3 cEdge = vec3(0.46, 0.11, 0.024);
    vec3 col = t < 0.28
      ? mix(cIsco, cMid, t / 0.28)
      : mix(cMid, cEdge, (t - 0.28) / 0.72);
    // Approaching blueshift vs receding gravitational+Doppler redshift
    col = gFactor >= 1.0
      ? mix(col, col * vec3(0.76, 0.98, 1.40), clamp((gFactor - 1.0) * 1.24, 0.0, 1.0))
      : mix(col, col * vec3(1.24, 0.56, 0.34), clamp((1.0 - gFactor) * 1.22, 0.0, 1.0));

    float alpha = clamp((radialMask * streak + iscoPeak * 0.45) * 0.92, 0.0, 0.96);
    vec3 diskCol = min(col * (streak + iscoPeak * 0.72) * beam, vec3(2.45));
    return vec4(diskCol, alpha);
  }

  vec3 sampleBackgroundLensed(vec3 d, float deflection) {
    vec3 nd = safeNormalize(d, vec3(0.0, 0.0, 1.0));
    if (uHasStarEnv > 0.5) {
      float v = asin(clamp(nd.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
      vec2 xz = vec2(nd.x, nd.z);
      if (length(xz) < 1e-5) xz = vec2(1.0, 0.0);
      float uA = atan(xz.y, xz.x) / 6.28318530718 + 0.5;
      float uB = atan(-xz.y, -xz.x) / 6.28318530718 + 1.0;
      vec3 realSky = mix(
        texture2D(uStarEnvMap, vec2(uA, v)).rgb,
        texture2D(uStarEnvMap, vec2(uB, v)).rgb,
        1.0 - smoothstep(-0.2, 0.2, nd.x)
      );
      vec3 starPeak = max(realSky - vec3(0.06), vec3(0.0));
      return pow(max(starPeak, vec3(1e-4)), vec3(1.15)) * (0.85 + deflection * 1.35);
    }
    // Synchronous fallback starfield before milkyway-2020.webp finishes uploading
    vec3 arcCoord = vec3(nd.x * (1.0 - deflection * 0.45), nd.y, nd.z * (1.0 + deflection * 0.45));
    vec3 p = arcCoord * 60.0;
    vec3 cell = floor(p);
    vec3 f = fract(p) - 0.5;
    float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
    float starTerm = 0.0;
    vec3 starTint = vec3(0.0);
    if (h >= 0.85) {
      vec3 fArc = vec3(f.x, f.y * (1.0 + deflection * 3.8), f.z);
      float r = length(fArc);
      starTerm = exp(-r * r * 34.0) * smoothstep(0.85, 1.0, h);
      starTint = mix(vec3(0.75, 0.90, 1.22), vec3(1.22, 0.92, 0.66), fract(h * 17.3));
    }
    float bCoord = dot(nd, normalize(vec3(0.45, 0.49, -0.74)));
    float gal = exp(-bCoord * bCoord * 12.0);
    vec3 mw = vec3(0.055, 0.088, 0.165) * gal;
    return starTint * starTerm * (1.35 + deflection * 0.85) + mw;
  }

  void main() {
    vec3 rd = safeNormalize(vLocalPos - vLocalCam, vec3(0.0, 0.0, -1.0));
    // Entry point onto bounding sphere
    float b = dot(vLocalCam, rd);
    float c = dot(vLocalCam, vLocalCam) - uProxyRadius * uProxyRadius;
    float disc = b * b - c;
    if (disc < 0.0) discard;
    float tEntry = max(0.0, -b - sqrt(max(0.0, disc)));
    vec3 pos = vLocalCam + rd * tEntry;

    // Tilt disk plane gently so we see both foreground disk & upper/lower lensed arches
    float tilt = 0.17;
    float cs = cos(tilt);
    float sn = sin(tilt);
    mat3 diskRot = mat3(
      1.0, 0.0, 0.0,
      0.0, cs, -sn,
      0.0, sn, cs
    );
    pos = diskRot * pos;
    vec3 dir = safeNormalize(diskRot * rd, vec3(0.0, 0.0, -1.0));

    float rs = 0.42;
    float spin = 0.86;
    float rIn = 0.90;
    vec3 angMom = cross(pos, dir);
    float h = length(angMom);
    float h2 = h * h;
    // Physical photon axial angular momentum along +Y spin axis (+prograde on left, -retrograde on right)
    float cosPro = clamp(-angMom.y / max(h, 0.001), -1.0, 1.0);
    // Kerr spin asymmetry: prograde rays graze closer (D-shaped left flattening), retrograde rays capture wider
    float kerrBend = clamp(1.0 - 0.18 * spin * cosPro, 0.78, 1.22);

    vec3 accumCol = vec3(0.0);
    float trans = 1.0;
    bool captured = false;
    bool escaped = false;
    int diskHits = 0;
    float minR = 10.0;

    for (int i = 0; i < MAX_STEPS; i++) {
      if (i >= uMaxSteps) break;
      float r = length(pos);
      minR = min(minR, r);
      if (r < rs) {
        captured = true;
        break;
      }
      if (r > uProxyRadius + 0.06 && dot(pos, dir) > 0.0) {
        escaped = true;
        break;
      }

      // Adaptive null-geodesic integration step with Kerr frame-dragging deflection modulation
      float stepSize = clamp((r - rs * 0.88) * 0.125, MIN_STEP, MAX_STEP);
      float denomR = max(r, 0.24);
      vec3 accel = -1.5 * rs * kerrBend * h2 * pos / (denomR * denomR * denomR * denomR * denomR);
      vec3 nextDir = safeNormalize(dir + accel * stepSize, dir);
      vec3 nextPos = pos + (dir + nextDir) * (0.5 * stepSize);

      // Detect equatorial disk crossing cleanly on BOTH direct and gravitationally bent passes
      if (pos.y * nextPos.y <= 0.0 && diskHits < 2) {
        float denom = abs(nextPos.y - pos.y);
        float frac = denom > 1e-5 ? abs(pos.y) / denom : 0.5;
        vec3 hit = mix(pos, nextPos, frac);
        float hr = length(hit);
        if (hr >= rIn && hr <= 2.85) {
          vec4 dSample = sampleAccretionDisk(hit, nextDir, hr, rIn);
          // Blend secondary lensed underside smoothly behind foreground disk without harsh double-arc step
          float passWeight = diskHits == 0 ? 1.0 : mix(0.62, 1.0, smoothstep(0.35, 0.88, trans));
          accumCol += trans * dSample.rgb * dSample.a * passWeight;
          trans *= (1.0 - dSample.a * 0.88 * passWeight);
          diskHits++;
          if (trans < 0.025) break;
        }
      }

      // Subtle volumetric coronal haze above/below thin accretion plane (skipped in eco mode)
      if (uMaxSteps > 42 && abs(pos.y) < 0.14 && r > rIn * 0.96 && r < 2.75) {
        float hzMask = exp(-pos.y * pos.y * 95.0) * smoothstep(rIn * 0.96, rIn + 0.28, r) * (1.0 - smoothstep(2.15, 2.75, r));
        vec3 hzCol = mix(vec3(1.15, 0.62, 0.22), vec3(1.45, 1.25, 0.95), 1.0 - smoothstep(1.25, 2.2, r));
        accumCol += trans * hzCol * hzMask * stepSize * 0.36;
      }

      pos = nextPos;
      dir = nextDir;
    }

    float lastAz = atan(pos.z, pos.x);
    float bCrit = 2.598 * rs;
    // Bardeen Kerr D-shaped critical impact parameter: flattened prograde left edge, shifted retrograde right limb
    float bCritKerr = bCrit * (1.0 - 0.14 * spin * cosPro - 0.04 * spin * spin * cosPro * cosPro);
    bool isShadow = captured || h < bCritKerr * 0.996;
    // Single razor-sharp photon ring hugging the exact exterior boundary of the pitch-black Kerr shadow (zero detached inner ring)
    float dCrit = (h - bCritKerr * 1.012) * 34.0;
    float outerEdge = smoothstep(bCritKerr * 0.996, bCritKerr * 1.018, h);
    float kerrAsym = 0.54 + 0.78 * smoothstep(-0.35, 1.0, cosPro);
    float photonRing = isShadow ? 0.0 : exp(-(dCrit * dCrit)) * outerEdge * 1.18;
    float caustic = 0.90 + 0.18 * sin(lastAz * 6.0 - uTime * 2.2) * cos(uTime * 1.3 + minR * 8.0);
    vec3 ringCol = vec3(1.62, 1.26, 0.80) * photonRing * caustic * kerrAsym * 0.78;

    if (isShadow) {
      // Event horizon shadow is 100% opaque pitch-black (#000000) behind foreground accretion emission only
      vec3 finalCol = accumCol * uOpacity;
      gl_FragColor = vec4(finalCol, uOpacity);
    } else if (!escaped && trans < 0.05) {
      vec3 finalCol = (accumCol + ringCol) * uOpacity;
      gl_FragColor = vec4(finalCol, uOpacity);
    } else {
      vec3 skyRay = transpose(diskRot) * dir;
      float deflection = length(dir - diskRot * rd);
      float impactNorm = length(cross(vLocalPos, rd)) / max(0.001, uProxyRadius);
      float proxyEdgeFade = 1.0 - smoothstep(0.86, 1.0, impactNorm);
      float lensBoost = smoothstep(0.035, 0.28, deflection) * proxyEdgeFade;
      vec3 deflectedCol = sampleBackgroundLensed(skyRay, deflection) * lensBoost * trans;
      vec3 finalCol = ((accumCol + ringCol) * proxyEdgeFade + deflectedCol) * uOpacity;
      float alpha = clamp((1.0 - trans) + photonRing * 0.72, 0.0, 1.0) * proxyEdgeFade * uOpacity;
      if (alpha < 0.004 && length(finalCol) < 0.006) discard;
      gl_FragColor = vec4(finalCol, alpha);
    }
  }
`;

export interface GargantuaHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export function createGargantuaBlackHole(
  proxyRadius = 2.95,
  isSoftware = false,
  starEnvMap: THREE.Texture | null = null,
): GargantuaHandle {
  const mat = new THREE.ShaderMaterial({
    vertexShader: GARGANTUA_RAYMARCH_VERTEX,
    fragmentShader: GARGANTUA_RAYMARCH_FRAGMENT,
    defines: { ...(isSoftware ? GARGANTUA_SOFTWARE_DEFINES : GARGANTUA_DEFAULT_DEFINES) },
    uniforms: {
      uTime: { value: 0 },
      uBetaMax: { value: 0.58 },
      uOpacity: { value: 1.0 },
      uProxyRadius: { value: proxyRadius },
      uMaxSteps: { value: isSoftware ? 46 : 60 },
      uStarEnvMap: { value: starEnvMap },
      uHasStarEnv: { value: starEnvMap?.image ? 1 : 0 },
    },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(proxyRadius, 40, 28),
    mat,
  );
  mesh.renderOrder = 1;
  return { mesh, material: mat };
}
