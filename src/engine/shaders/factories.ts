/**
 * Shared ShaderMaterial factories deduplicating recurring wave shells & Rayleigh atmosphere limbs.
 */

import * as THREE from "three";
import { WAVE_SHELL_FRAGMENT, WAVE_SHELL_VERTEX } from "./star";
import { ATMOSPHERE_RIM_FRAGMENT, ATMOSPHERE_RIM_VERTEX } from "./planetAtmoRings";

export function createWaveShellMaterial(
  color: THREE.ColorRepresentation,
  opacity = 0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: WAVE_SHELL_VERTEX,
    fragmentShader: WAVE_SHELL_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createAtmosphereRimMaterial(
  color: THREE.ColorRepresentation,
  intensity = 1.1,
  sunWorldPos: THREE.Vector3 = new THREE.Vector3(0, 0, 0),
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: ATMOSPHERE_RIM_VERTEX,
    fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uSunWorldPos: { value: sunWorldPos.clone() },
      uIntensity: { value: intensity },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
}
