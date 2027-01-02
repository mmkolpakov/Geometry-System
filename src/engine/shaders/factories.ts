/**
 * Shared ShaderMaterial factories deduplicating recurring wave shells & Rayleigh atmosphere limbs.
 */
import * as THREE from "three";
import { WAVE_SHELL_FRAGMENT, WAVE_SHELL_VERTEX } from "./star";
import { ATMOSPHERE_RIM_FRAGMENT, ATMOSPHERE_RIM_VERTEX } from "./planetAtmoRings";
export function createWaveShellMaterial(
  color: THREE.ColorRepresentation,
  opacity = 0,
  uTime: { value: number } = { value: 0 },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: WAVE_SHELL_VERTEX,
    fragmentShader: WAVE_SHELL_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime,
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}
export function createAtmosphereRimMaterial(options: {
  fragmentShader: string;
  uniforms: Record<string, THREE.IUniform>;
  side?: THREE.Side;
}): THREE.ShaderMaterial;
export function createAtmosphereRimMaterial(
  color: THREE.ColorRepresentation,
  intensity?: number,
  sunWorldPos?: THREE.Vector3,
): THREE.ShaderMaterial;
export function createAtmosphereRimMaterial(
  colorOrOptions:
    | THREE.ColorRepresentation
    | {
        fragmentShader: string;
        uniforms: Record<string, THREE.IUniform>;
        side?: THREE.Side;
      },
  intensity = 1.1,
  sunWorldPos?: THREE.Vector3,
): THREE.ShaderMaterial {
  if (
    typeof colorOrOptions === "object" &&
    colorOrOptions !== null &&
    "fragmentShader" in colorOrOptions
  ) {
    return new THREE.ShaderMaterial({
      vertexShader: ATMOSPHERE_RIM_VERTEX,
      fragmentShader: colorOrOptions.fragmentShader,
      uniforms: colorOrOptions.uniforms,
      transparent: true,
      depthWrite: false,
      side: colorOrOptions.side ?? THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
  }
  return new THREE.ShaderMaterial({
    vertexShader: ATMOSPHERE_RIM_VERTEX,
    fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(colorOrOptions) },
      uSunWorldPos: { value: (sunWorldPos ?? new THREE.Vector3(0, 0, 0)).clone() },
      uIntensity: { value: intensity },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
}
export function createShaderMaterial(
  parameters: THREE.ShaderMaterialParameters,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial(parameters);
}
