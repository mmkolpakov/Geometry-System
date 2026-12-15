/**
 * Kip-Thorne Geodesic Ray-Marched Schwarzschild Black Hole ("Gargantua") for Kontur v3.3.
 * Renders a volumetric null-geodesic proxy sphere that bends light rays around r_s,
 * naturally producing the pitch-black shadow, photon ring, equatorial Keplerian plasma disk,
 * upper/lower gravitationally lensed arches, and relativistic Doppler beaming with ZERO
 * flat-plane cross-clipping artifacts.
 */

import * as THREE from "three";

export const GARGANTUA_RAYMARCH_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vLocalCam;

  vec3 sampleBackgroundStars(vec3 d) {
    vec3 p = normalize(d) * 58.0;
    vec3 cell = floor(p);
    vec3 f = fract(p) - 0.5;
    float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
    if (h < 0.88) return vec3(0.0);
    float r = length(f);
    float star = exp(-r * r * 36.0) * smoothstep(0.88, 1.0, h);
    vec3 starTint = mix(vec3(0.75, 0.88, 1.15), vec3(1.18, 0.92, 0.68), fract(h * 17.3));
    return starTint * star * 1.1;
  }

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
    float rIn = 0.72;
    float rOut = 2.38;
    float t = (r - rIn) / (rOut - rIn);
    float ang = atan(hitPos.z, hitPos.x);
    float omega = 1.65 / pow(max(0.45, r), 1.35);
    float shear = ang + omega * uTime * 1.15 - r * 4.4;

    float ringBand = noise(vec2(r * 9.5, shear * 1.5)) * 0.65 + noise(vec2(r * 22.0, shear * 3.1)) * 0.35;
    float spiral = 0.5 + 0.5 * sin(shear * 3.0 + r * 6.5 + ringBand * 2.2);
    float streak = 0.34 + 0.66 * (ringBand * 0.58 + spiral * 0.42);

    float radialMask = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.42, 1.0, t));
    // Sharp inner ISCO brighten ring
    float iscoPeak = exp(-pow((r - 0.79) * 9.5, 2.0)) * 0.75;

    // Keplerian tangent velocity in XZ disk plane: counter-clockwise
    vec3 tanDir = normalize(vec3(-hitPos.z, 0.0, hitPos.x));
    float radialBeta = uBetaMax * sqrt(rIn / max(rIn, r));
    // Exact SR Lorentz + Doppler factor D and Schwarzschild gravitational redshift sqrt(1 - rs/r)
    float gammaD = inversesqrt(max(0.05, 1.0 - radialBeta * radialBeta));
    float cosTheta = clamp(dot(tanDir, -rayDir), -1.0, 1.0);
    float dopplerD = 1.0 / (gammaD * max(0.25, 1.0 - cosTheta * radialBeta));
    float gravRedshift = sqrt(max(0.08, 1.0 - 0.42 / max(r, 0.48)));
    float gFactor = clamp(dopplerD * gravRedshift, 0.28, 2.15);
    float beam = clamp(pow(gFactor, 3.0), 0.15, 2.45);

    vec3 cIsco = vec3(1.65, 1.48, 1.18);
    vec3 cMid = vec3(1.28, 0.62, 0.16);
    vec3 cEdge = vec3(0.42, 0.10, 0.025);
    vec3 col = t < 0.28
      ? mix(cIsco, cMid, t / 0.28)
      : mix(cMid, cEdge, (t - 0.28) / 0.72);
    // Approaching blueshift vs receding gravitational+Doppler redshift
    col = gFactor >= 1.0
      ? mix(col, col * vec3(0.84, 0.99, 1.28), clamp((gFactor - 1.0) * 1.1, 0.0, 1.0))
      : mix(col, col * vec3(1.18, 0.66, 0.42), clamp((1.0 - gFactor) * 1.1, 0.0, 1.0));

    float alpha = clamp((radialMask * streak + iscoPeak * 0.45) * 0.88, 0.0, 0.94);
    return vec4(col * (streak + iscoPeak) * beam, alpha);
  }

  vec3 sampleBackgroundStars(vec3 d) {
    vec3 p = normalize(d) * 58.0;
    vec3 cell = floor(p);
    vec3 f = fract(p) - 0.5;
    float h = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
    if (h < 0.88) return vec3(0.0);
    float r = length(f);
    float star = exp(-r * r * 36.0) * smoothstep(0.88, 1.0, h);
    vec3 starTint = mix(vec3(0.75, 0.88, 1.15), vec3(1.18, 0.92, 0.68), fract(h * 17.3));
    return starTint * star * 1.1;
  }

  void main() {
    vec3 rd = normalize(vLocalPos - vLocalCam);
    // Entry point onto bounding sphere
    float b = dot(vLocalCam, rd);
    float c = dot(vLocalCam, vLocalCam) - uProxyRadius * uProxyRadius;
    float disc = b * b - c;
    if (disc < 0.0) discard;
    float tEntry = max(0.0, -b - sqrt(disc));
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
    vec3 dir = normalize(diskRot * rd);

    float rs = 0.42;
    float h = length(cross(pos, dir));
    float h2 = h * h;

    vec3 accumCol = vec3(0.0);
    float trans = 1.0;
    bool captured = false;
    float minR = 10.0;

    vec3 deflectedCol = vec3(0.0);
    for (int i = 0; i < MAX_STEPS; i++) {
      float r = length(pos);
      minR = min(minR, r);
      if (r < rs) {
        captured = true;
        break;
      }
      if (r > uProxyRadius + 0.06 && dot(pos, dir) > 0.0) {
        break;
      }

      // Adaptive null-geodesic integration step (fast on both GPU & CPU SwiftShader)
      float stepSize = clamp(r * 0.19, 0.055, 0.19);
      // True Schwarzschild photon-bending acceleration scaled by r_s (M = r_s/2): a = -1.5 * r_s * h^2 * r / r^5
      vec3 accel = -1.5 * rs * h2 * pos / pow(max(r, 0.24), 5.0);
      vec3 nextDir = normalize(dir + accel * stepSize);
      vec3 nextPos = pos + (dir + nextDir) * (0.5 * stepSize);

      // Detect equatorial disk crossing cleanly on BOTH direct and gravitationally bent passes
      if (pos.y * nextPos.y <= 0.0) {
        float denom = abs(nextPos.y - pos.y);
        float frac = denom > 1e-5 ? abs(pos.y) / denom : 0.5;
        vec3 hit = mix(pos, nextPos, frac);
        float hr = length(hit);
        if (hr >= 0.72 && hr <= 2.38) {
          vec4 dSample = sampleAccretionDisk(hit, nextDir, hr);
          accumCol += trans * dSample.rgb * dSample.a;
          trans *= (1.0 - dSample.a * 0.85);
          if (trans < 0.03) break;
        }
      }

      pos = nextPos;
      dir = nextDir;
    }

    // Photon ring around critical impact parameter (b_crit ~ 1.68 * rs)
    float bCrit = 1.68 * rs;
    float photonRing = exp(-pow((minR - bCrit) * 18.0, 2.0)) * (captured ? 0.45 : 1.0);
    vec3 ringCol = vec3(1.45, 1.08, 0.58) * photonRing * 0.62;

    if (captured) {
      vec3 finalCol = accumCol + ringCol;
      gl_FragColor = vec4(finalCol * uOpacity, uOpacity);
    } else {
      float deflection = length(dir - diskRot * rd);
      float lensBoost = smoothstep(0.04, 0.28, deflection);
      deflectedCol = sampleBackgroundStars(dir) * lensBoost * trans;
      vec3 finalCol = accumCol + ringCol + deflectedCol;
      float alpha = clamp((1.0 - trans) + photonRing * 0.65 + length(deflectedCol) * 0.8, 0.0, 1.0) * uOpacity;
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
  const stepDefine = isSoftware ? "#define MAX_STEPS 24\n" : "#define MAX_STEPS 44\n";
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
    new THREE.SphereGeometry(proxyRadius, 36, 24),
    mat,
  );
  mesh.renderOrder = 2;
  return { mesh, material: mat };
}
