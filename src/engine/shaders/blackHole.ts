/**
 * Kip-Thorne Geodesic Ray-Marched Schwarzschild Black Hole ("Gargantua") for Ephemeris v6.0.
 * Volumetric null-geodesic proxy sphere rendering the pitch-black shadow, azimuthally-shimmering
 * photon ring, equatorial Keplerian plasma disk, lensed arches, and relativistic Doppler beaming.
 */

import * as THREE from "three";
import { GLSL_SAFE_MATH } from "./common";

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
  varying vec3 vLocalPos;
  varying vec3 vLocalCam;

  ${GLSL_SAFE_MATH}

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  vec4 sampleAccretionDisk(vec3 hitPos, vec3 rayDir, float r) {
    float rIn = 1.18;
    float rOut = 2.46;
    float t = clamp((r - rIn) / (rOut - rIn), 0.0, 1.0);
    float ang = atan(hitPos.z, hitPos.x);
    float omega = 1.75 / safePow(max(0.5, r), 1.45);
    float shear = ang + omega * uTime * 1.18 - r * 4.2;

    float ringBand = noise(vec2(r * 10.5, shear * 1.4)) * 0.62 + noise(vec2(r * 24.0, shear * 3.0)) * 0.38;
    float spiral = 0.5 + 0.5 * sin(shear * 3.0 + r * 6.8 + ringBand * 2.4);
    float streak = 0.30 + 0.70 * (ringBand * 0.56 + spiral * 0.44);

    float radialMask = smoothstep(0.0, 0.09, t) * (1.0 - smoothstep(0.38, 1.0, t));
    // Hot inner ISCO (~3 rs) plunge-region brightening
    float iscoPeak = exp(-pow((r - (rIn + 0.09)) * 8.5, 2.0)) * 0.85;

    // Keplerian tangent velocity in XZ disk plane: counter-clockwise
    vec3 tanDir = safeNormalize(vec3(-hitPos.z, 0.0, hitPos.x), vec3(1.0, 0.0, 0.0));
    float radialBeta = uBetaMax * sqrt(rIn / max(rIn, r));
    // Exact SR Lorentz + Doppler factor D and Schwarzschild gravitational redshift sqrt(1 - rs/r)
    float gammaD = inversesqrt(max(0.05, 1.0 - radialBeta * radialBeta));
    float cosTheta = clamp(dot(tanDir, -rayDir), -1.0, 1.0);
    float dopplerD = 1.0 / (gammaD * max(0.22, 1.0 - cosTheta * radialBeta));
    float gravRedshift = sqrt(max(0.08, 1.0 - 0.42 / max(r, 0.50)));
    float gFactor = clamp(dopplerD * gravRedshift, 0.25, 2.35);
    float beam = clamp(safePow(gFactor, 3.3), 0.12, 2.85);

    vec3 cIsco = vec3(1.85, 1.62, 1.26);
    vec3 cMid = vec3(1.34, 0.64, 0.16);
    vec3 cEdge = vec3(0.45, 0.11, 0.025);
    vec3 col = t < 0.26
      ? mix(cIsco, cMid, t / 0.26)
      : mix(cMid, cEdge, (t - 0.26) / 0.74);
    // Approaching blueshift vs receding gravitational+Doppler redshift
    col = gFactor >= 1.0
      ? mix(col, col * vec3(0.82, 0.99, 1.32), clamp((gFactor - 1.0) * 1.15, 0.0, 1.0))
      : mix(col, col * vec3(1.20, 0.62, 0.38), clamp((1.0 - gFactor) * 1.15, 0.0, 1.0));

    float alpha = clamp((radialMask * streak + iscoPeak * 0.48) * 0.92, 0.0, 0.96);
    return vec4(col * (streak + iscoPeak) * beam, alpha);
  }

  vec3 sampleBackgroundLensed(vec3 d) {
    vec3 nd = safeNormalize(d, vec3(0.0, 0.0, 1.0));
    vec3 p = nd * 58.0;
    vec3 cell = floor(p);
    vec3 f = fract(p) - 0.5;
    float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
    float starTerm = 0.0;
    vec3 starTint = vec3(0.0);
    if (h >= 0.86) {
      float r = length(f);
      starTerm = exp(-r * r * 36.0) * smoothstep(0.86, 1.0, h);
      starTint = mix(vec3(0.75, 0.88, 1.15), vec3(1.18, 0.92, 0.68), fract(h * 17.3));
    }
    // Lensed galactic band wrap around the Einstein ring
    float gal = exp(-pow(nd.y * 2.8 + nd.x * 0.6, 2.0) * 4.5);
    vec3 mw = vec3(0.045, 0.075, 0.145) * gal;
    return starTint * starTerm * 1.25 + mw;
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
    float tilt = 0.22;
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
    float h = length(cross(pos, dir));
    float h2 = h * h;

    vec3 accumCol = vec3(0.0);
    float trans = 1.0;
    bool captured = false;
    float minR = 10.0;
    float lastAz = 0.0;

    for (int i = 0; i < MAX_STEPS; i++) {
      float r = length(pos);
      minR = min(minR, r);
      lastAz = atan(pos.z, pos.x);
      if (r < rs) {
        captured = true;
        break;
      }
      if (r > uProxyRadius + 0.06 && dot(pos, dir) > 0.0) {
        break;
      }

      // Adaptive null-geodesic integration step
      float stepSize = clamp(r * 0.14, 0.042, 0.15);
      float denomR = max(r, 0.24);
      vec3 accel = -1.5 * rs * h2 * pos / (denomR * denomR * denomR * denomR * denomR);
      vec3 nextDir = safeNormalize(dir + accel * stepSize, dir);
      vec3 nextPos = pos + (dir + nextDir) * (0.5 * stepSize);

      // Detect equatorial disk crossing cleanly on BOTH direct and gravitationally bent passes
      if (pos.y * nextPos.y <= 0.0) {
        float denom = abs(nextPos.y - pos.y);
        float frac = denom > 1e-5 ? abs(pos.y) / denom : 0.5;
        vec3 hit = mix(pos, nextPos, frac);
        float hr = length(hit);
        if (hr >= 1.18 && hr <= 2.46) {
          vec4 dSample = sampleAccretionDisk(hit, nextDir, hr);
          accumCol += trans * dSample.rgb * dSample.a;
          trans *= (1.0 - dSample.a * 0.88);
          if (trans < 0.025) break;
        }
      }

      pos = nextPos;
      dir = nextDir;
    }

    // Photon sphere ring around critical Schwarzschild impact parameter (b_crit = 2.598 * rs)
    float bCrit = 2.598 * rs;
    float photonRing = exp(-pow((minR - bCrit) * 14.0, 2.0)) * (captured ? 0.35 : 1.0);
    float caustic = 0.86 + 0.24 * sin(lastAz * 6.0 - uTime * 2.2) * cos(uTime * 1.3 + minR * 8.0);
    vec3 ringCol = vec3(1.58, 1.18, 0.64) * photonRing * caustic * 0.72;

    if (captured) {
      // Event horizon shadow is 100% pitch-black opaque behind foreground accretion emission
      vec3 finalCol = accumCol + ringCol;
      gl_FragColor = vec4(finalCol, 1.0);
    } else {
      float deflection = length(dir - diskRot * rd);
      float lensBoost = smoothstep(0.04, 0.28, deflection);
      vec3 deflectedCol = sampleBackgroundLensed(dir) * lensBoost * trans;
      vec3 finalCol = accumCol + ringCol + deflectedCol;
      float alpha = clamp((1.0 - trans) + photonRing * 0.72 + length(deflectedCol) * 0.85, 0.0, 1.0) * uOpacity;
      if (alpha < 0.008) discard;
      gl_FragColor = vec4(finalCol * uOpacity, alpha);
    }
  }
`;

export interface GargantuaHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export function createGargantuaBlackHole(
  proxyRadius = 2.65,
  isSoftware = false,
): GargantuaHandle {
  const stepDefine = isSoftware ? "#define MAX_STEPS 26\n" : "#define MAX_STEPS 56\n";
  const mat = new THREE.ShaderMaterial({
    vertexShader: GARGANTUA_RAYMARCH_VERTEX,
    fragmentShader: stepDefine + GARGANTUA_RAYMARCH_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uBetaMax: { value: 0.58 },
      uOpacity: { value: 0.96 },
      uProxyRadius: { value: proxyRadius },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(proxyRadius, 40, 28),
    mat,
  );
  mesh.renderOrder = 2;
  return { mesh, material: mat };
}
