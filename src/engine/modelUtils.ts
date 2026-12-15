/**
 * Shared procedural PBR material and hierarchy helpers for Kontur CAD assemblies.
 */

import * as THREE from "three";

export function createMetalMaterial(
  color: string,
  metalness: number,
  roughness: number,
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  options: {
    doubleSide?: boolean;
    normalScale?: number;
    envMapIntensity?: number;
    emissive?: string;
    emissiveIntensity?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const ns = options.normalScale ?? 0.32;
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    normalMap: metalNormalTex,
    normalScale: new THREE.Vector2(ns, ns),
    envMap,
    envMapIntensity: options.envMapIntensity ?? 1.25,
    side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    ...(options.emissive
      ? {
          emissive: options.emissive,
          emissiveIntensity: options.emissiveIntensity ?? 0.85,
        }
      : {}),
  });
}

export function tagObjectTree(root: THREE.Object3D, tagId?: string): void {
  if (!tagId) return;
  root.userData = { bodyId: tagId };
  root.traverse((obj) => {
    obj.userData = { bodyId: tagId };
  });
}
