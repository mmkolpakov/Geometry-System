import * as THREE from "three";
import { createShaderMaterial } from "./factories";
import { GLSL_HASH21_VNOISE, GLSL_SAFE_MATH } from "./common";
type ShaderOptions = Omit<THREE.ShaderMaterialParameters, "vertexShader" | "fragmentShader">;
function expand(source: string): string {
  return source
    .replace("__HASH21_VNOISE__", GLSL_HASH21_VNOISE)
    .replace("__GLSL_SAFE_MATH__", GLSL_SAFE_MATH);
}
function material(vertexShader: string, fragmentShader: string, options: ShaderOptions = {}): THREE.ShaderMaterial {
  return createShaderMaterial({ ...options, vertexShader: expand(vertexShader), fragmentShader: expand(fragmentShader) });
}
export const GEOMETRY_PHOTON_RIM_VERTEX = `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const GEOMETRY_PHOTON_RIM_FRAGMENT = `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.2);
          vec3 col = mix(vec3(1.15, 0.56, 0.16), vec3(1.65, 1.48, 1.12), rim);
          gl_FragColor = vec4(col * rim * 1.45, rim * 0.92);
        }
      `;
export const GEOMETRY_BINARY_DISK_VERTEX = `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `;
export const GEOMETRY_BINARY_DISK_FRAGMENT = `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r < 0.42 || r > 1.0) discard;
          float ang = atan(p.y, p.x);
          float doppler = 0.65 + 0.55 * cos(ang + uTime * 3.8);
          float streak = 0.68 + 0.32 * sin(ang * 5.0 - r * 14.0 + uTime * 5.2);
          float radial = smoothstep(0.42, 0.52, r) * (1.0 - smoothstep(0.70, 1.0, r));
          vec3 col = mix(vec3(1.25, 0.48, 0.12), vec3(1.70, 1.45, 1.15), clamp(doppler * 0.68, 0.0, 1.0));
          gl_FragColor = vec4(col * doppler * streak, radial * 0.88);
        }
      `;
export const WARP_SHEET_VERTEX = `
          attribute vec3 aColor;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vVertColor;
          void main() {
          vVertColor = aColor;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `;
export const WARP_SHEET_FRAGMENT = `
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vVertColor;
          void main() {
            float r = length(vWorldPos.xz);
            float radialFade = 1.0 - smoothstep(2.05, 3.15, r);
            if (radialFade <= 0.004) discard;
            vec3 fN = cross(dFdx(vWorldPos), dFdy(vWorldPos));
            vec3 n = length(fN) > 1e-6 ? normalize(fN) : normalize(vWorldNormal);
            float ndl = 0.42 + 0.58 * abs(dot(n, normalize(vec3(0.45, 0.85, 0.35))));
            vec3 base = vVertColor * ndl;
            vec2 minorCoord = vWorldPos.xz * 2.5;
            vec2 majorCoord = vWorldPos.xz * 0.5;
            vec2 minorD = abs(fract(minorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(minorCoord));
            vec2 majorD = abs(fract(majorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(majorCoord));
            float minorLine = 1.0 - min(smoothstep(0.0, 1.25, minorD.x), smoothstep(0.0, 1.25, minorD.y));
            float majorLine = 1.0 - min(smoothstep(0.0, 1.35, majorD.x), smoothstep(0.0, 1.35, majorD.y));
            float hCoord = vWorldPos.y * 5.2 + 0.5;
            float hFw = max(0.0005, fwidth(hCoord));
            float hDist = abs(fract(hCoord - 0.5) - 0.5) / hFw;
            float contour = (1.0 - smoothstep(0.0, 1.3, hDist))
              * (1.0 - smoothstep(0.32, 0.72, hFw))
              * smoothstep(0.06, 0.22, abs(vWorldPos.y));
            vec3 gridTint = mix(vec3(0.45, 0.82, 1.15), vVertColor * 1.45 + vec3(0.20, 0.35, 0.52), 0.55);
            vec3 col = min(base + gridTint * (minorLine * 0.14 + majorLine * 0.36 + contour * 0.48), vec3(1.65));
            float alpha = clamp((0.68 + majorLine * 0.18 + contour * 0.22) * radialFade, 0.0, 0.90);
            gl_FragColor = vec4(col, alpha);
          }
        `;
export const BLACK_DOMAIN_WAKE_VERTEX = `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const BLACK_DOMAIN_WAKE_FRAGMENT = `
        uniform float uTime;
        uniform float uBeta;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float edgeFeather = smoothstep(0.02, 0.36, ndv);
          float tirEdge = pow(1.0 - ndv, 2.8) * edgeFeather;
          float axialIn = smoothstep(0.0, 0.18, vUv.y);
          float axialOut = 1.0 - smoothstep(0.32, 1.0, vUv.y);
          float axial = axialIn * axialOut;
          float ripple = 0.78 + 0.22 * sin(vUv.y * 28.0 - uTime * (4.4 + uBeta * 2.4) + vUv.x * 12.566);
          vec3 coreVoid = vec3(0.002, 0.004, 0.010);
          vec3 dispCyan = vec3(0.20, 0.82, 1.18);
          vec3 dispViolet = vec3(0.34, 0.22, 0.86);
          vec3 causticEdge = mix(dispCyan, dispViolet, smoothstep(0.10, 0.85, vUv.y));
          vec3 col = mix(coreVoid, causticEdge * ripple * (0.95 + 0.30 * clamp(uBeta, 0.0, 1.5)), tirEdge * 1.15);
          float alpha = axial * edgeFeather * (0.54 * (1.0 - tirEdge * 0.45) + 0.46 * tirEdge);
          if (alpha < 0.006) discard;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
        }
      `;
export function createGeometryPhotonRimMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(GEOMETRY_PHOTON_RIM_VERTEX, GEOMETRY_PHOTON_RIM_FRAGMENT, options);
}
export function createGeometryBinaryDiskMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(GEOMETRY_BINARY_DISK_VERTEX, GEOMETRY_BINARY_DISK_FRAGMENT, options);
}
export function createWarpSheetMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(WARP_SHEET_VERTEX, WARP_SHEET_FRAGMENT, options);
}
export function createBlackDomainWakeMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(BLACK_DOMAIN_WAKE_VERTEX, BLACK_DOMAIN_WAKE_FRAGMENT, options);
}
