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
export const DROPLET_BEAM_VERTEX = `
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
export const DROPLET_BEAM_FRAGMENT = `
            uniform float uTime;
            uniform float uPhase;
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewDir;
            void main() {
              float axial = smoothstep(0.0, 0.16, vUv.y) * (1.0 - vUv.y > 1e-4 ? pow(1.0 - vUv.y, 2.1) : 0.0);
              float ndvBeam = abs(dot(normalize(vNormal), normalize(vViewDir)));
              float edge = ndvBeam > 1e-4 ? pow(ndvBeam, 2.2) : 0.0;
              float pulse = 0.78 + 0.22 * sin(vUv.y * 14.0 - uTime * 3.2 + uPhase);
              vec3 col = vec3(0.48, 0.84, 1.02) * pulse;
              gl_FragColor = vec4(col, axial * edge * 0.13);
            }
          `;
export const SOLAR_BELT_VERTEX = `
          varying vec2 vPosXZ;
          varying vec3 vWorldPos;
          void main() {
            vPosXZ = position.xy;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `;
export const SOLAR_BELT_FRAGMENT = `
          uniform float uFade;
          varying vec2 vPosXZ;
          varying vec3 vWorldPos;
          void main() {
            float r = length(vPosXZ);
            float t = clamp((r - 0.95) / (19.5 - 0.95), 0.0, 1.0);
            float radialFade = smoothstep(0.0, 0.36, t) * pow(max(0.0, 1.0 - t), 3.0);
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float elevFade = pow(smoothstep(0.08, 0.52, abs(viewDir.y)), 1.8);
            vec3 col = mix(vec3(0.92, 0.74, 0.48), vec3(0.28, 0.46, 0.78), t);
            gl_FragColor = vec4(col, radialFade * 0.032 * elevFade * uFade);
          }
        `;
export const CALABI_YAU_FRAGMENT = `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHiddenW;
  varying vec2 vPatchUv;
  __GLSL_SAFE_MATH__
  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    if (!gl_FrontFacing) n = -n;
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.4);
    float w01 = clamp(vHiddenW * 0.48 + 0.5, 0.0, 1.0);
    vec3 glassDeep = vec3(0.018, 0.050, 0.150);
    vec3 glassCyan = vec3(0.045, 0.28, 0.60);
    vec3 moltenGold = vec3(1.00, 0.58, 0.15);
    vec3 body = w01 < 0.5 ? mix(glassDeep, glassCyan, w01 * 2.0) : mix(glassCyan, moltenGold, (w01 - 0.5) * 1.55);
    float key = 0.28 + 0.72 * safePow(max(0.0, dot(n, safeNormalize(vec3(0.45, 0.85, 0.4), vec3(0.0, 1.0, 0.0)))), 1.5);
    float backLit = safePow(max(0.0, dot(-v, safeNormalize(vec3(0.45, 0.85, 0.4), vec3(0.0, 1.0, 0.0)))), 2.6) * (0.22 + 0.78 * fresnel);
    float patchEdge = min(min(vPatchUv.x, 1.0 - vPatchUv.x), min(vPatchUv.y, 1.0 - vPatchUv.y));
    float seamSoft = smoothstep(0.0, 0.16, patchEdge);
    float pinchFade = 1.0 - smoothstep(0.10, 0.55, clamp(fwidth(ndv) * 5.0, 0.0, 1.0));
    vec2 gCoord = vPatchUv * 4.0;
    vec2 gridFw = clamp(fwidth(gCoord), vec2(0.004), vec2(0.25));
    vec2 gridDist = abs(fract(gCoord - 0.5) - 0.5) / gridFw;
    float gridLine = (1.0 - min(min(gridDist.x, gridDist.y), 1.0)) * seamSoft * pinchFade;
    float fiberGlow = pow(gridLine, 1.6) * (0.60 + 0.40 * sin(vPatchUv.x * 44.0 + vPatchUv.y * 37.0 + vHiddenW * 6.0));
    vec3 fiberCol = mix(vec3(0.28, 0.78, 1.30), vec3(1.22, 0.74, 0.26), w01);
    vec3 rimCol = mix(vec3(0.30, 0.80, 1.32), vec3(1.28, 0.78, 0.28), w01);
    vec3 col = body * (0.30 + 0.85 * key) * (0.55 + 0.45 * seamSoft) + fiberCol * fiberGlow * 1.20 + rimCol * fresnel * 0.90 * seamSoft + vec3(0.30, 0.52, 0.78) * backLit * 0.38;
    col = min(col / (vec3(1.0) + col * 0.38), vec3(1.42));
    float alpha = clamp(0.60 + fresnel * 0.36 + fiberGlow * 0.10, 0.0, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;
export const DROPLET_FLEET_VERTEX = `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 localPos = vec4(position, 1.0);
          vec3 localNorm = normal;
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNorm = mat3(instanceMatrix) * localNorm;
          #endif
          vec4 mv = modelViewMatrix * localPos;
          vNormal = normalize(normalMatrix * localNorm);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const DROPLET_FLEET_FRAGMENT = `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float axial = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float core = ndv > 1e-4 ? pow(ndv, 1.8) : 0.0;
          float alpha = axial * core * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor * (0.82 + 0.45 * core), alpha);
        }
      `;
export const NUCLEAR_PASTA_VERTEX = `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `;
export const NUCLEAR_PASTA_FRAGMENT = `
        varying vec3 vDir;
        void main() {
          float elev = clamp(1.0 - abs(vDir.y), 0.0, 1.0);
          vec3 zenith = vec3(0.003, 0.006, 0.013);
          vec3 equator = vec3(0.008, 0.017, 0.036);
          vec3 col = mix(zenith, equator, pow(max(elev, 1e-4), 1.6));
          gl_FragColor = vec4(col, 1.0);
        }
`;
export function createDropletBeamMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(DROPLET_BEAM_VERTEX, DROPLET_BEAM_FRAGMENT, options);
}
export function createSolarBeltMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(SOLAR_BELT_VERTEX, SOLAR_BELT_FRAGMENT, options);
}
export function createCalabiYauMaterial(vertexShader: string, options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(vertexShader, CALABI_YAU_FRAGMENT, options);
}
export function createDropletFleetBattleBeamMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(DROPLET_FLEET_VERTEX, DROPLET_FLEET_FRAGMENT, options);
}
export function createNuclearPastaMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(NUCLEAR_PASTA_VERTEX, NUCLEAR_PASTA_FRAGMENT, options);
}
export function createOrbitLineVertexShader(entryCount: number): string {
  return `
    attribute vec3 aColor;
    attribute float aOpacity;
    attribute float aLine;
    uniform vec3 uHeads[${entryCount}];
    varying vec3 vLocalPos;
    varying vec3 vColor;
    varying float vOpacity;
    varying vec3 vHeadPos;
    varying float vViewDist;
    void main() {
      vLocalPos = position;
      vColor = aColor;
      vOpacity = aOpacity;
      vHeadPos = uHeads[int(aLine + 0.5)];
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vViewDist = length(mvPos.xyz);
      gl_Position = projectionMatrix * mvPos;
    }
  `;
}
export const ORBIT_LINE_FRAGMENT = `
  uniform float uGlobalFade;
  varying vec3 vLocalPos;
  varying vec3 vColor;
  varying float vOpacity;
  varying vec3 vHeadPos;
  varying float vViewDist;
  __GLSL_SAFE_MATH__
  void main() {
    float phaseGain = 1.0;
    if (dot(vHeadPos, vHeadPos) > 1e-6) {
      vec3 h = safeNormalize(vHeadPos, vec3(1.0, 0.0, 0.0));
      vec3 p = safeNormalize(vLocalPos, vec3(1.0, 0.0, 0.0));
      float d = dot(p, h);
      float side = h.x * p.z - h.z * p.x;
      phaseGain = 0.28 + 0.72 * smoothstep(-0.92, 0.96, d) + 0.16 * max(0.0, side);
    }
    float depthGain = mix(1.12, 0.56, smoothstep(8.0, 58.0, vViewDist));
    float alpha = clamp(vOpacity * phaseGain * depthGain, 0.04, 0.92) * uGlobalFade;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;
