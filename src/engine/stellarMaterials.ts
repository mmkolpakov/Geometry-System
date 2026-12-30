import * as THREE from "three";
import type { EngineAssetRegistry } from "./assetRegistry";
import { kelvinToLinearRgb } from "../domain/blackbody";
import {
  STAR_CORONA_SHELL_FRAGMENT,
  STAR_CORONA_SHELL_VERTEX,
  STAR_SURFACE_FRAGMENT,
  STAR_SURFACE_VERTEX,
} from "./shaders/star";

export function createStellarMaterials(
  assets: EngineAssetRegistry,
  clock: { value: number },
  disposed: () => boolean,
) {
  function createStarMaterial(tempK: number): THREE.ShaderMaterial {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const mat = new THREE.ShaderMaterial({
      vertexShader: STAR_SURFACE_VERTEX,
      fragmentShader: STAR_SURFACE_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(r, g, b) },
        uTime: { value: 0 },
        uSunMap: { value: assets.sunHmiTex },
        uHasSunMap: { value: assets.sunHmiTex.image ? 1 : 0 },
        uRupture: { value: 0 },
        uCoreHeat: { value: 0 },
        uLimbLinear: { value: 0 },
        uGranSharp: { value: 0 },
      },
    });
    // Share live global clock by default; scenes with pauseable time override uniforms.uTime cleanly
    mat.uniforms.uTime = clock;
    if (!assets.sunHmiTex.image) {
      assets.onSunHmiReady(() => {
        if (!disposed()) {
          mat.uniforms.uHasSunMap.value = 1;
        }
      });
    }
    return mat;
  }

  function createCoronaShell(tempK: number, scale = 1.42): THREE.Mesh {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const mesh = new THREE.Mesh(
      assets.sphereMed,
      new THREE.ShaderMaterial({
        vertexShader: STAR_CORONA_SHELL_VERTEX,
        fragmentShader: STAR_CORONA_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(r, g, b) },
          uTime: clock,
          uOpacity: { value: 1.0 },
          uCoronaEdgeExp: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.scale.setScalar(scale);
    return mesh;
  }

  function createCoronaSprite(
    tempK: number,
    scale: number,
    opacity = 0.16,
  ): THREE.Sprite {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: assets.coronaTex,
        color: new THREE.Color(r, g, b),
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    sp.scale.setScalar(scale);
    return sp;
  }

  return { createStarMaterial, createCoronaShell, createCoronaSprite };
}
