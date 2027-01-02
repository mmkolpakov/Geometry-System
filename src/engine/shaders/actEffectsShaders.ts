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
export const PHOTOID_REMNANT_SHELL_VERTEX = `
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `;
export const PHOTOID_REMNANT_SHELL_FRAGMENT = `
          uniform float uOpacity;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
            float core = pow(ndv, 3.2);
            float inner = pow(ndv, 1.65);
            float halo = pow(ndv, 1.05);
            vec3 col = vec3(3.0, 3.3, 4.0) * core
              + vec3(0.55, 0.95, 2.05) * inner
              + vec3(0.14, 0.34, 0.85) * halo;
            float falloff = smoothstep(0.0, 0.42, ndv);
            float alpha = clamp(falloff * falloff * uOpacity, 0.0, 1.0);
            gl_FragColor = vec4(col, alpha);
          }
        `;
export const PHOTOID_NEBULA_FRAGMENT = `
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vLocalPos;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float swirl = 0.55 + 0.45 * sin(vLocalPos.x * 7.5 + vLocalPos.y * 5.2 - uTime * 0.9)
            * cos(vLocalPos.z * 6.8 + uTime * 0.65);
          float innerGlow = pow(ndv, 1.85);
          float shellGlow = pow(clamp(1.0 - ndv * 0.65, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.25, ndv);
          vec3 col = mix(vec3(1.15, 0.46, 0.16), vec3(0.58, 0.88, 1.65), innerGlow * 0.65) * (0.78 + 0.42 * swirl);
          float alpha = clamp((innerGlow * 0.45 + shellGlow * 0.55) * (0.55 + 0.45 * swirl) * uOpacity, 0.0, 0.78);
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `;
export const PHOTOID_DEBRIS_VERTEX = `
        attribute vec4 aSeed;
        uniform float uPostCycle;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vHeat;
        varying float vBeam;
        varying vec2 vScreenDir;
        void main() {
          float theta = aSeed.x * 6.2831853;
          float phi = acos(2.0 * aSeed.y - 1.0);
          float speed = 0.85 + aSeed.z * 2.65;
          vec3 dir = normalize(vec3(sin(phi) * cos(theta) + 0.42, cos(phi) * 0.78, sin(phi) * sin(theta)));
          float r = 0.62 + uPostCycle * speed * 1.45;
          vec3 pos = dir * r;
          vec3 wPos = (modelMatrix * vec4(pos, 1.0)).xyz;
          vec3 viewDir = normalize(cameraPosition - wPos);
          float beta = 0.52;
          float mu = clamp(dot(dir, viewDir), -1.0, 1.0);
          float ratio = (1.0 - beta) / max(1.0 - beta * mu, 1e-4);
          vBeam = 0.42 + 0.58 * clamp(ratio * ratio * ratio, 0.0, 1.0);
          vHeat = clamp(1.0 - uPostCycle * (0.45 + 0.45 * aSeed.w), 0.0, 1.0);
          vAlpha = smoothstep(0.02, 0.14, uPostCycle) * (1.0 - 0.62 * smoothstep(0.65, 1.0, uPostCycle));
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          vec4 clip0 = projectionMatrix * mv;
          vec4 clip1 = projectionMatrix * (modelViewMatrix * vec4(pos + dir * 0.18, 1.0));
          vec2 sd = (clip1.xy / max(0.001, clip1.w)) - (clip0.xy / max(0.001, clip0.w));
          float sdLen = length(sd);
          vScreenDir = sdLen > 1e-4 ? vec2(sd.x, -sd.y) / sdLen : vec2(1.0, 0.0);
          gl_PointSize = clamp((38.0 * uPixelRatio * (0.5 + 0.7 * aSeed.z)) / max(1.0, -mv.z), 2.5, 22.0 * uPixelRatio);
          gl_Position = clip0;
        }
      `;
export const PHOTOID_DEBRIS_FRAGMENT = `
        varying float vAlpha;
        varying float vHeat;
        varying float vBeam;
        varying vec2 vScreenDir;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float along = dot(uv, vScreenDir);
          float across = dot(uv, vec2(-vScreenDir.y, vScreenDir.x));
          vec2 stretched = vec2(along * 1.1, across * 2.7);
          float r2 = dot(stretched, stretched);
          if (r2 > 0.25 || vAlpha < 0.01) discard;
          float core = exp(-r2 * 18.0);
          vec3 hot = vec3(1.52, 1.46, 1.42);
          vec3 ember = vec3(1.28, 0.50, 0.15);
          vec3 col = mix(ember, hot, vHeat) * vBeam;
          gl_FragColor = vec4(col, core * vAlpha * 0.85);
        }
      `;
export const TRIPLE_SUNS_GHOST_ECHO_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  __GLSL_SAFE_MATH__
  void main() {
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float rim = safePow(1.0 - ndv, 2.2);
    float alpha = (0.12 + 0.88 * rim) * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uColor * (0.85 + 0.65 * rim), alpha);
  }
`;
export const REDEMPTION_LIGHT_CONE_VERTEX = `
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
export const REDEMPTION_LIGHT_CONE_FRAGMENT = `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uFeatherTop;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
            float fresnel = pow(1.0 - ndv, 2.0);
            float az = vUv.x * 16.0;
            float ax = vUv.y * 10.0 - uTime * 0.45;
            float fwAz = max(fwidth(az), 0.02);
            float fwAx = max(fwidth(ax), 0.02);
            float meridian = 1.0 - smoothstep(0.0, fwAz * 1.45, abs(fract(az - 0.5) - 0.5));
            float slice = 1.0 - smoothstep(0.0, fwAx * 1.45, abs(fract(ax - 0.5) - 0.5));
            float filamentWisp = 0.72 + 0.28 * sin(vUv.x * 18.8495 + vUv.y * 5.0 - uTime * 0.35);
            float topFade = uFeatherTop > 0.5
              ? (1.0 - smoothstep(0.42, 0.96, vUv.y)) * filamentWisp
              : (1.0 - smoothstep(0.84, 1.0, vUv.y));
            float axialFade = smoothstep(0.0, 0.12, vUv.y) * topFade;
            float lum = 0.18 + fresnel * 0.46 + meridian * 0.58 + slice * 0.46;
            float alpha = clamp(axialFade * (0.11 + fresnel * 0.34 + meridian * 0.30 + slice * 0.24), 0.0, 0.56);
            if (alpha < 0.008) discard;
            gl_FragColor = vec4(uColor * lum, alpha);
          }
        `;
export const REDEMPTION_SHOCK_RING_VERTEX = `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `;
export const REDEMPTION_SHOCK_RING_FRAGMENT = `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float r = length(vUv - 0.5) * 2.0;
            float ripple = 0.5 + 0.5 * sin(r * 26.0 - uTime * 2.2);
            float dRim = (r - 0.93) * 20.0;
            float dMid = (r - 0.56) * 26.0;
            float rimRing = exp(-(dRim * dRim)) * 0.65;
            float midRing = exp(-(dMid * dMid)) * 0.22;
            float neckCore = exp(-r * r * 18.0) * 0.34;
            float env = exp(-r * r * 3.0) * (1.0 - smoothstep(0.84, 1.0, r));
            float alpha = clamp(env * (0.05 + 0.08 * ripple) + rimRing * 0.42 + midRing * 0.26 + neckCore * 0.28, 0.0, 0.44);
            if (alpha < 0.008) discard;
            vec3 col = mix(vec3(0.36, 0.82, 1.18), vec3(1.22, 0.86, 0.40), exp(-r * 2.8) + rimRing * 0.52);
            gl_FragColor = vec4(col * (0.78 + 0.36 * ripple), alpha);
          }
        `;
export const REDEMPTION_AEON_CLOUD_VERTEX = `
      attribute vec3 aColor;
      attribute float aSeed;
      attribute float aSize;
      uniform float uTime;
      uniform float uSwirl;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vTw;
      void main() {
        vColor = aColor;
        vec3 p = position;
        float ang = aSeed * 6.2831853 + uTime * uSwirl;
        float ca = cos(ang), sa = sin(ang);
        float breathe = 1.0 + 0.06 * sin(uTime * 0.5 + aSeed * 29.0);
        float rx = p.x * ca - p.z * sa;
        float rz = position.x * sa + position.z * ca;
        p.x = rx * breathe;
        p.z = rz * breathe;
        vTw = 0.60 + 0.40 * sin(uTime * (0.9 + aSeed * 1.7) + aSeed * 41.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * (210.0 / max(1.0, -mv.z)), 1.0, 64.0 * uPixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `;
export const REDEMPTION_AEON_CLOUD_FRAGMENT = `
      varying vec3 vColor;
      varying float vTw;
      uniform float uOpacity;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(q, q);
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 4.0);
        float a = core * vTw * uOpacity;
        if (a < 0.012) discard;
        gl_FragColor = vec4(vColor * (0.55 + 0.75 * core) * vTw, a);
      }
    `;
export const REDEMPTION_VAULT_DUST_VERTEX = `
        attribute float aSeed;
        uniform float uTime, uPixelRatio;
        varying float vY, vSeed;
        void main() {
          float y = mod(position.y + uTime * (0.30 + aSeed * 0.55), 5.1) - 2.55;
          float wall = 0.36 + 2.2 * pow(abs(y) * 0.40, 1.5);
          float ang = atan(position.z, position.x) + uTime * 0.05 * (aSeed - 0.5);
          float rad = clamp(length(position.xz), 0.0, 0.92) * wall * 0.82;
          vec3 p = vec3(cos(ang) * rad, y, sin(ang) * rad);
          vY = y / 2.55;
          vSeed = aSeed;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((0.65 + aSeed * 1.15) * uPixelRatio * (150.0 / max(1.0, -mv.z)), 1.0, 22.0 * uPixelRatio);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const REDEMPTION_VAULT_DUST_FRAGMENT = `
        uniform float uOpacity;
        varying float vY, vSeed;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(q, q);
          if (r2 > 1.0) discard;
          float core = exp(-r2 * 5.0);
          vec3 col = mix(vec3(1.0, 0.42, 0.13), vec3(0.42, 0.72, 1.30), smoothstep(-1.0, 1.0, vY));
          col += vec3(1.2, 0.95, 0.7) * exp(-vY * vY * 26.0) * 1.5;
          float a = core * uOpacity * (0.7 + 0.3 * sin(vSeed * 40.0));
          if (a < 0.012) discard;
          gl_FragColor = vec4(col * (0.6 + 0.9 * core), a);
        }
      `;
export const REDEMPTION_COSMIC_WEB_VERTEX = `
        attribute float aSeed;
        attribute float aNodeWeight;
        uniform float uTime;
        uniform float uProgress;
        uniform float uPixelRatio;
        varying float vFlicker;
        varying float vNodeWeight;
        void main() {
          float expandT = smoothstep(0.18, 0.84, uProgress);
          float rescaleT = smoothstep(0.84, 1.0, uProgress);
          float radialScale = mix(mix(0.86, 1.24, expandT), 0.36, rescaleT);
          float yScale = mix(1.0, 0.42, rescaleT);
          vec3 p = position * vec3(radialScale, yScale, radialScale);
          vFlicker = 0.68 + 0.32 * sin(aSeed + uTime * 1.5);
          vNodeWeight = aNodeWeight;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float basePx = mix(20.0, 34.0, aNodeWeight) * uPixelRatio;
          gl_PointSize = clamp(basePx / max(1.0, -mv.z), 1.5, 11.0 * uPixelRatio);
          gl_Position = projectionMatrix * mv;
        }
      `;
export const REDEMPTION_COSMIC_WEB_FRAGMENT = `
        uniform sampler2D uMap;
        uniform float uProgress;
        uniform float uOpacity;
        varying float vFlicker;
        varying float vNodeWeight;
        void main() {
          float texA = texture2D(uMap, gl_PointCoord).a;
          if (texA < 0.02) discard;
          vec3 col10d = vec3(1.18, 0.82, 0.28);
          vec3 col3d = vec3(0.42, 0.72, 1.18);
          vec3 colCross = vec3(0.76, 0.56, 1.18);
          vec3 baseCol = mix(col10d, col3d, smoothstep(0.18, 0.62, uProgress));
          baseCol = mix(baseCol, colCross, smoothstep(0.72, 0.94, uProgress));
          vec3 nodeGold = vec3(1.32, 1.16, 0.82);
          baseCol = mix(baseCol, nodeGold, vNodeWeight * 0.62);
          float rebirth = smoothstep(0.86, 1.0, uProgress);
          vec3 col = min(baseCol + vec3(0.55, 0.68, 0.46) * rebirth, vec3(1.38)) * vFlicker;
          gl_FragColor = vec4(col, texA * uOpacity * (0.85 + 0.35 * vNodeWeight) * vFlicker);
        }
      `;
export function createPhotoidRemnantShellMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(PHOTOID_REMNANT_SHELL_VERTEX, PHOTOID_REMNANT_SHELL_FRAGMENT, options);
}
export function createPhotoidNebulaMaterial(vertexShader: string, options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(vertexShader, PHOTOID_NEBULA_FRAGMENT, options);
}
export function createPhotoidDebrisMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(PHOTOID_DEBRIS_VERTEX, PHOTOID_DEBRIS_FRAGMENT, options);
}
export function createTripleSunsGhostEchoMaterial(vertexShader: string, options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(vertexShader, TRIPLE_SUNS_GHOST_ECHO_FRAGMENT, options);
}
export function createRedemptionLightConeMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(REDEMPTION_LIGHT_CONE_VERTEX, REDEMPTION_LIGHT_CONE_FRAGMENT, options);
}
export function createRedemptionShockRingMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(REDEMPTION_SHOCK_RING_VERTEX, REDEMPTION_SHOCK_RING_FRAGMENT, options);
}
export function createRedemptionAeonCloudMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(REDEMPTION_AEON_CLOUD_VERTEX, REDEMPTION_AEON_CLOUD_FRAGMENT, options);
}
export function createRedemptionVaultDustMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(REDEMPTION_VAULT_DUST_VERTEX, REDEMPTION_VAULT_DUST_FRAGMENT, options);
}
export function createRedemptionCosmicWebMaterial(options: ShaderOptions = {}): THREE.ShaderMaterial {
  return material(REDEMPTION_COSMIC_WEB_VERTEX, REDEMPTION_COSMIC_WEB_FRAGMENT, options);
}
