import * as THREE from "three";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
} from "./planet";
import { WAVE_SHELL_FRAGMENT, WAVE_SHELL_VERTEX } from "./star";
import {
  BROOK_WATER_FRAGMENT, BROOK_WATER_VERTEX, GOD_RAYS_FRAGMENT, GOD_RAYS_VERTEX,
  HILLS_SKIRT_FRAGMENT, HILLS_SKIRT_VERTEX, OAK_FOLIAGE_FRAGMENT, OAK_FOLIAGE_VERTEX,
  PASTORAL_SKY_FRAGMENT, PASTORAL_SKY_VERTEX, SMOKE_FRAGMENT, SMOKE_VERTEX,
  WIND_FLORA_FRAGMENT, WIND_FLORA_VERTEX,
} from "./pocketUniverse";
import { WORMHOLE_PORTAL_FRAGMENT, WORMHOLE_PORTAL_VERTEX } from "./cosmos";

export type ShaderUniforms = Record<string, THREE.IUniform | { value: unknown }>;

export interface ShaderSpec {
  vertexShader: string;
  fragmentShader: string;
  uniforms?: ShaderUniforms;
  defines?: Record<string, string | number>;
  materialParams?: THREE.ShaderMaterialParameters;
}

const shaderSpecs = new Map<string, ShaderSpec>();
const SHARED_PSF_VIEWPORT_SCALE = { value: 540 };
const SHARED_PSF_PIXEL_RATIO = { value: 1 };

export function syncRadialPsfViewport(cssHeight: number, pixelRatio: number): void {
  const clampedPixelRatio = Math.max(0.5, pixelRatio);
  SHARED_PSF_PIXEL_RATIO.value = clampedPixelRatio;
  SHARED_PSF_VIEWPORT_SCALE.value = Math.max(1, cssHeight * clampedPixelRatio * 0.5);
}

function cloneUniforms(uniforms: ShaderUniforms = {}): ShaderUniforms {
  return THREE.UniformsUtils.clone(uniforms as Record<string, THREE.IUniform>);
}

export function registerShaderSpec(id: string, spec: ShaderSpec): void {
  if (shaderSpecs.has(id)) return;
  shaderSpecs.set(id, {
    ...spec,
    uniforms: cloneUniforms(spec.uniforms),
    defines: { ...spec.defines },
    ...(spec.materialParams ? { materialParams: { ...spec.materialParams } } : {}),
  });
}

export function getRegisteredShaderSpecs(): ReadonlyMap<string, ShaderSpec> {
  return new Map(shaderSpecs);
}

export function createRegisteredShaderMaterial(
  id: string,
  uniforms: ShaderUniforms = {},
  params: THREE.ShaderMaterialParameters = {},
): THREE.ShaderMaterial {
  const spec = shaderSpecs.get(id);
  if (!spec) throw new Error(`Unknown registered shader spec: ${id}`);
  const defines = {
    ...spec.defines,
    ...spec.materialParams?.defines,
    ...params.defines,
  };
  return new THREE.ShaderMaterial({
    ...spec.materialParams,
    ...params,
    vertexShader: spec.vertexShader,
    fragmentShader: spec.fragmentShader,
    ...(Object.keys(defines).length > 0 ? { defines } : {}),
    uniforms: {
      ...cloneUniforms(spec.uniforms),
      ...cloneUniforms(uniforms),
    },
  });
}

export interface RadialPsfPointsMaterialOptions {
  color?: THREE.ColorRepresentation;
  size?: number;
  sizeAttenuation?: boolean;
  opacity?: number;
  vertexColors?: boolean;
  blending?: THREE.Blending;
  alphaTest?: number;
  depthWrite?: boolean;
  transparent?: boolean;
  softness?: number;
  dither?: boolean;
  map?: THREE.Texture | null;
}

export class RadialPsfPointsMaterial extends THREE.ShaderMaterial {
  declare size: number;
  declare opacity: number;
  declare color: THREE.Color;
  declare sizeAttenuation: boolean;
  constructor(options: RadialPsfPointsMaterialOptions = {}) {
    const vertexColors = options.vertexColors ?? false;
    super({
      uniforms: {
        uColor: { value: new THREE.Color(options.color ?? 0xffffff) },
        uSize: { value: options.size ?? 1 },
        uSizeAttenuation: { value: options.sizeAttenuation ?? true },
        uViewportScale: SHARED_PSF_VIEWPORT_SCALE,
        uPixelRatio: SHARED_PSF_PIXEL_RATIO,
        uOpacity: { value: options.opacity ?? 1 },
        uSoftness: { value: Math.max(0.01, options.softness ?? 1) },
        uDither: { value: options.dither ?? true },
        uAlphaTest: { value: Math.max(0.001, options.alphaTest ?? 0.001) },
        uMap: { value: options.map ?? null },
      },
      vertexShader: RADIAL_PSF_VERTEX,
      fragmentShader: RADIAL_PSF_FRAGMENT,
      transparent: options.transparent ?? true,
      depthWrite: options.depthWrite ?? false,
      blending: options.blending ?? THREE.NormalBlending,
      alphaTest: options.alphaTest ?? 0,
      vertexColors,
      defines: options.map ? { USE_MAP: "" } : {},
    });
    Object.defineProperties(this, {
      size: { configurable: true, enumerable: true, get: () => this.uniforms.uSize.value, set: (value: number) => { this.uniforms.uSize.value = value; } },
      opacity: { configurable: true, enumerable: true, get: () => this.uniforms.uOpacity.value, set: (value: number) => { this.uniforms.uOpacity.value = value; } },
      color: { configurable: true, enumerable: true, get: () => this.uniforms.uColor.value, set: (value: THREE.ColorRepresentation) => { this.uniforms.uColor.value = new THREE.Color(value); } },
      sizeAttenuation: { configurable: true, enumerable: true, get: () => this.uniforms.uSizeAttenuation.value, set: (value: boolean) => { this.uniforms.uSizeAttenuation.value = value; } },
    });
    this.name = "RadialPsfPointsMaterial";
  }
}

export const RADIAL_PSF_VERTEX = /* glsl */ `
  uniform float uSize;
  uniform bool uSizeAttenuation;
  uniform float uViewportScale;
  uniform float uPixelRatio;
  #ifdef USE_COLOR
    varying vec3 vColor;
  #endif
  void main() {
    #ifdef USE_COLOR
      vColor = color;
    #endif
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float pointSize = uSizeAttenuation ? uSize * (uViewportScale / max(0.001, -mvPosition.z)) : uSize * uPixelRatio;
    gl_PointSize = clamp(pointSize, 1.0, 2048.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const RADIAL_PSF_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uSoftness;
  uniform bool uDither;
  uniform float uAlphaTest;
  uniform sampler2D uMap;
  #ifdef USE_COLOR
    varying vec3 vColor;
  #endif
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;
    float radius = sqrt(max(r2, 0.0));
    float core = exp(-radius * radius * (2.4 + 8.0 * uSoftness));
    float airy = pow(max(0.0, 1.0 - radius), 0.35 + 0.3 * uSoftness);
    float alpha = max(core, airy * 0.34) * uOpacity;
    vec3 tint = uColor;
    #ifdef USE_COLOR
      tint *= vColor;
    #endif
    #ifdef USE_MAP
      vec4 texel = texture2D(uMap, gl_PointCoord);
      tint *= texel.rgb;
      alpha *= texel.a;
    #endif
    if (uDither) {
      float threshold = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      alpha *= 0.96 + 0.04 * threshold;
    }
    if (alpha < uAlphaTest) discard;
    gl_FragColor = vec4(tint, alpha);
    #include <colorspace_fragment>
  }
`;

registerShaderSpec("radialPsfPoints", {
  vertexShader: RADIAL_PSF_VERTEX,
  fragmentShader: RADIAL_PSF_FRAGMENT,
});
registerShaderSpec("waveShell", {
  vertexShader: WAVE_SHELL_VERTEX,
  fragmentShader: WAVE_SHELL_FRAGMENT,
});
registerShaderSpec("atmosphereRim", {
  vertexShader: ATMOSPHERE_RIM_VERTEX,
  fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
});

for (const [id, vertexShader, fragmentShader] of [
  ["pocket.skyVault", PASTORAL_SKY_VERTEX, PASTORAL_SKY_FRAGMENT],
  ["pocket.hills", HILLS_SKIRT_VERTEX, HILLS_SKIRT_FRAGMENT],
  ["pocket.brook", BROOK_WATER_VERTEX, BROOK_WATER_FRAGMENT],
  ["pocket.godRays", GOD_RAYS_VERTEX, GOD_RAYS_FRAGMENT],
  ["pocket.flora", WIND_FLORA_VERTEX, WIND_FLORA_FRAGMENT],
  ["pocket.oakFoliage", OAK_FOLIAGE_VERTEX, OAK_FOLIAGE_FRAGMENT],
  ["pocket.smoke", SMOKE_VERTEX, SMOKE_FRAGMENT],
  ["pocket.portal", WORMHOLE_PORTAL_VERTEX, WORMHOLE_PORTAL_FRAGMENT],
] as const) {
  registerShaderSpec(id, { vertexShader, fragmentShader });
}

export function createRadialPsfPointsMaterial(
  options: RadialPsfPointsMaterialOptions = {},
): RadialPsfPointsMaterial {
  return new RadialPsfPointsMaterial(options);
}
