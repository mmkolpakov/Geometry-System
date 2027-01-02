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
export const TRISOLARIS_STARS_VERTEX = `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uPixelRatio;
        uniform float uDaylight;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float elev = normalize(wp.xyz).y;
          float horExtinct = smoothstep(0.015, 0.18, elev);
          float nightFade = 1.0 - smoothstep(0.03, 0.11, uDaylight);
          vAlpha = horExtinct * nightFade;
          vec4 mv = viewMatrix * wp;
          float px = max(1.0, uPixelRatio);
          gl_PointSize = clamp(aSize * px * 1.45, 1.0 * px, 6.2 * px);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const TRISOLARIS_STARS_FRAGMENT = `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.008) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv);
          if (r > 0.5) discard;
          float core = exp(-r * r * 28.0);
          float halo = exp(-r * 6.5) * 0.22;
          float i = core + halo;
          vec3 col = mix(vColor, vec3(1.0), core * 0.45) * i * 1.35;
          gl_FragColor = vec4(col, i * vAlpha);
        }
      `;
export const SURFACE_ERA_PARTICLES_VERTEX = `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uTempNorm;
        varying float vAlpha;
        void main() {
          float dirY = uTempNorm > 0.55 ? 0.55 : -0.65;
          float py = mod(aSeed.y + uTime * dirY, 12.0);
          float px = aSeed.x + sin(uTime * 0.6 + aSeed.z) * 0.85;
          float pz = aSeed.z + cos(uTime * 0.5 + aSeed.x) * 0.85;
          vAlpha = smoothstep(0.0, 2.0, py) * (1.0 - smoothstep(9.5, 12.0, py));
          vec4 mv = modelViewMatrix * vec4(px, py, pz, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 1.5, 6.5);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const SURFACE_ERA_PARTICLES_FRAGMENT = `
        uniform float uTempNorm;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv);
          if (r > 0.5) discard;
          float soft = exp(-r * r * 14.0);
          vec3 iceCol = vec3(0.75, 0.90, 1.15);
          vec3 emberCol = vec3(1.45, 0.58, 0.16);
          vec3 col = mix(iceCol, emberCol, smoothstep(0.32, 0.78, uTempNorm));
          float coldGate = 1.0 - smoothstep(0.10, 0.26, uTempNorm);
          float hotGate = smoothstep(0.66, 0.85, uTempNorm);
          float eraGate = max(coldGate, hotGate) * 0.55;
          if (eraGate < 0.005) discard;
          gl_FragColor = vec4(col, soft * vAlpha * eraGate);
        }
      `;
export const SURFACE_DUST_SHAFT_VERTEX = `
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
export const SURFACE_DUST_SHAFT_FRAGMENT = `
        uniform float uTime;
        uniform vec3 uColor;
        uniform vec3 uSunDir;
        uniform float uStrength;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          float yFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          float dy = (vUv.y - 0.26) * 2.2;
          float hor = exp(-(dy * dy)) * yFade;
          float xFade = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 S = normalize(uSunDir);
          float grazingFade = smoothstep(0.08, 0.45, abs(dot(normalize(vWorldNormal), V)));
          float cosTheta = clamp(dot(-V, S), -1.0, 1.0);
          float g = 0.72;
          float miePhase = (1.0 - g * g) / pow(max(0.12, 1.0 + g * g - 2.0 * g * cosTheta), 1.5);
          float sunBoost = clamp(0.55 + 0.30 * miePhase, 0.55, 1.85);
          float ray = 0.68 + 0.32 * sin(vUv.x * 16.0 - vUv.y * 5.0 + uTime * 0.22);
          float wisp = 0.74 + 0.26 * sin(vUv.x * 7.5 + uTime * 0.14);
          float alpha = hor * xFade * grazingFade * ray * wisp * uStrength * sunBoost;
          gl_FragColor = vec4(uColor * (0.9 + 0.5 * ray), clamp(alpha, 0.0, 0.38));
        }
      `;
export const SURFACE_DUST_MOTE_VERTEX = `
        attribute vec3 aSeed;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float drift = aSeed.y * 0.018;
          float px = aSeed.x + sin(uTime * 0.13 + aSeed.z * 0.17) * drift;
          float py = aSeed.y + mod(uTime * (0.10 + drift) + aSeed.x * 0.03, 2.4) - 1.2;
          float pz = aSeed.z + cos(uTime * 0.11 + aSeed.x * 0.12) * 0.55;
          vec4 mv = modelViewMatrix * vec4(px, py, pz, 1.0);
          float distanceFade = smoothstep(1.5, 10.0, -mv.z) * (1.0 - smoothstep(45.0, 86.0, -mv.z));
          vAlpha = distanceFade * (0.22 + 0.78 * smoothstep(0.0, 12.0, py));
          gl_PointSize = clamp((1.3 + 2.2 * fract(aSeed.x * 4.7 + aSeed.z)) * (22.0 / max(2.0, -mv.z)), 1.0, 4.8);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const SURFACE_DUST_MOTE_FRAGMENT = `
        uniform vec3 uColor;
        uniform float uStrength;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = dot(p, p);
          if (r > 0.25) discard;
          float soft = exp(-r * 28.0);
          gl_FragColor = vec4(uColor * (0.72 + soft * 0.6), soft * vAlpha * uStrength);
        }
      `;
export function createTrisolarisStarsMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(TRISOLARIS_STARS_VERTEX, TRISOLARIS_STARS_FRAGMENT, options);
}
export function createSurfaceEraParticlesMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(SURFACE_ERA_PARTICLES_VERTEX, SURFACE_ERA_PARTICLES_FRAGMENT, options);
}
export function createSurfaceDustShaftMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(SURFACE_DUST_SHAFT_VERTEX, SURFACE_DUST_SHAFT_FRAGMENT, options);
}
export function createSurfaceDustMoteMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(SURFACE_DUST_MOTE_VERTEX, SURFACE_DUST_MOTE_FRAGMENT, options);
}
