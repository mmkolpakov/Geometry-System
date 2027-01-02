import * as THREE from "three";
import { createShaderMaterial } from "./factories";
import { DUAL_VECTOR_FOIL_VERTEX } from "./cosmosFoil";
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
export const FOIL_INFALL_CURTAIN_VERTEX = `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `;
export const FOIL_INFALL_CURTAIN_FRAGMENT = `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        __HASH21_VNOISE__
        float veilFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = p * 2.07 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          float y = clamp(vUv.y, 0.0, 1.0);
          float ang = vUv.x * 6.2831853;
          vec2 ringCoord = vec2(cos(ang), sin(ang)) * 2.6;
          float warp = veilFbm(ringCoord * 1.4 + vec2(0.0, y * 1.8 + uTime * 0.45));
          float wisps = veilFbm(ringCoord * 2.4 + vec2(warp * 1.6, y * 2.6 + uTime * 0.85));
          float fineMist = smoothstep(0.32, 0.82, wisps);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = abs(dot(normalize(vWorldNorm), V));
          float softEdge = smoothstep(0.04, 0.52, ndv);
          float baseSeam = exp(-y * 8.5);
          float midGlow = exp(-y * 3.1) * (0.35 + 0.65 * fineMist);
          float topFade = 1.0 - smoothstep(0.35, 0.96, y);
          vec3 col = mix(vec3(0.26, 0.68, 1.12), vec3(1.55, 1.24, 0.72), clamp(baseSeam * 0.88 + warp * 0.18, 0.0, 1.0));
          float alpha = clamp((baseSeam * 0.52 + midGlow * 0.28) * topFade * (0.45 + 0.55 * softEdge) * uOpacity, 0.0, 0.68);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
`.replace("__HASH21_VNOISE__", GLSL_HASH21_VNOISE);
export const FOIL_CRYSTAL_FRAGMENT = `
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vec2 p = vUv - 0.5;
          vec2 d = (abs(p) - 0.28) * vec2(1.62, 1.0);
          float edge = max(d.x, d.y);
          float aa = max(fwidth(edge), 0.003);
          float face = 1.0 - smoothstep(-aa, aa, edge);
          float rim = 1.0 - smoothstep(0.0, 2.2 * aa, abs(edge));
          float aura = exp(-max(0.0, edge) * 14.0) * (1.0 - face);
          float phase = 11.0 * p.x + 7.5 * p.y - uTime * 2.1 + 1.8 * sin(length(p) * 22.0 - uTime * 2.6);
          vec3 prism = 0.55 + 0.45 * cos(phase + vec3(0.0, 2.094, 4.188));
          float lattice = 0.5 + 0.5 * sin(p.x * 58.0 + uTime * 1.2) * cos(p.y * 58.0 - uTime * 0.9);
          vec3 crystalFace = mix(vec3(0.84, 0.94, 1.04), prism * vec3(1.18, 1.06, 1.25), 0.54)
            + vec3(0.42, 0.88, 1.32) * lattice * 0.22;
          vec3 edgeFlare = mix(vec3(0.55, 0.95, 1.45), vec3(1.45, 0.92, 0.52), prism.r);
          vec3 color = crystalFace * face + edgeFlare * (rim * 1.45 + aura * 0.85);
          float alpha = clamp(0.84 * face + 0.92 * rim + 0.56 * aura, 0.0, 0.96);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(color, alpha);
        }`;
export const FOIL_ESCAPE_WAKE_VERTEX = `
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
export const FOIL_ESCAPE_WAKE_FRAGMENT = `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float axial = vUv.y;
          float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
          float rim = pow(1.0 - ndv, 2.2);
          float ripple = 0.65 + 0.35 * sin(axial * 28.0 - uTime * 9.0);
          vec3 coreDark = vec3(0.015, 0.025, 0.06);
          vec3 cherenkov = mix(vec3(0.32, 0.84, 1.35), vec3(0.68, 0.42, 1.25), axial) * ripple;
          vec3 col = mix(coreDark, cherenkov, clamp(rim * 1.45, 0.0, 1.0));
          float fade = smoothstep(0.0, 0.14, axial) * (1.0 - smoothstep(0.55, 1.0, axial));
          float alpha = clamp((0.26 * (1.0 - rim) + 0.58 * rim) * fade, 0.0, 0.72);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `;
export function createFoilInfallCurtainMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(FOIL_INFALL_CURTAIN_VERTEX, FOIL_INFALL_CURTAIN_FRAGMENT, options);
}
export function createFoilEscapeWakeMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(FOIL_ESCAPE_WAKE_VERTEX, FOIL_ESCAPE_WAKE_FRAGMENT, options);
}
export function createFoilCrystalMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(DUAL_VECTOR_FOIL_VERTEX, FOIL_CRYSTAL_FRAGMENT, options);
}
