/**
 * Shared procedural PBR material, tagging, and GPU resource disposal helpers.
 */

import * as THREE from "three";
import type { EngineAssetRegistry } from "./assetRegistry";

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
    roughnessMap?: THREE.Texture | null;
    map?: THREE.Texture | null;
    emissive?: string;
    emissiveMap?: THREE.Texture | null;
    emissiveIntensity?: number;
  } = {},
): THREE.MeshStandardMaterial {
  const ns = options.normalScale ?? 0.32;
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    map: options.map ?? null,
    roughnessMap: options.roughnessMap ?? null,
    normalMap: metalNormalTex,
    normalScale: new THREE.Vector2(ns, ns),
    envMap,
    envMapIntensity: options.envMapIntensity ?? 1.25,
    side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    ...(options.emissive
      ? {
          emissive: options.emissive,
          emissiveMap: options.emissiveMap ?? null,
          emissiveIntensity: options.emissiveIntensity ?? 0.85,
        }
      : {}),
  });
}

export function tagObjectTree(root: THREE.Object3D, tagId?: string): void {
  if (!tagId) return;
  root.userData = { ...root.userData, bodyId: tagId };
  root.traverse((obj) => {
    obj.userData = { ...obj.userData, bodyId: tagId };
  });
}

/**
 * Replaces synchronous fallback CAD meshes inside `root` (except any child named `"probe-locator"`)
 * with an official normalized NASA `.glb` assembly once loaded, preserving raycast bodyId tags.
 */
export function upgradeGroupWithNASA_GLB(
  root: THREE.Group,
  glbUrl: string,
  targetExtent: number,
  registry: EngineAssetRegistry | null | undefined,
  tagId?: string,
  rotationOffset?: [number, number, number],
): void {
  if (!registry) return;
  void registry.loadNormalizedGLB(glbUrl, targetExtent).then((glbGroup) => {
    if (!glbGroup) return;
    if (rotationOffset) {
      glbGroup.rotation.set(rotationOffset[0], rotationOffset[1], rotationOffset[2]);
    }
    const toRemove: THREE.Object3D[] = [];
    for (const child of root.children) {
      if (child.name !== "probe-locator") {
        toRemove.push(child);
      }
    }
    for (const child of toRemove) {
      root.remove(child);
      disposeObjectTree(
        child,
        registry.protectedTextures,
        registry.protectedGeometries,
        registry.protectedMaterials,
      );
    }
    tagObjectTree(glbGroup, tagId);
    root.add(glbGroup);
  });
}

const MATERIAL_TEXTURE_SLOTS = [
  "map",
  "emissiveMap",
  "normalMap",
  "bumpMap",
  "roughnessMap",
  "metalnessMap",
  "alphaMap",
  "aoMap",
  "displacementMap",
] as const;

/**
 * Disposes geometries, materials, InstancedMesh buffers, and non-shared textures
 * across an object subtree while skipping shared registry textures/geometries.
 */
export function disposeObjectTree(
  root: THREE.Object3D,
  protectedTextures: ReadonlySet<THREE.Texture> = new Set(),
  protectedGeometries: ReadonlySet<THREE.BufferGeometry> = new Set(),
  protectedMaterials: ReadonlySet<THREE.Material> = new Set(),
): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();

  const disposeTex = (tex: THREE.Texture) => {
    if (protectedTextures.has(tex) || seenTex.has(tex)) return;
    seenTex.add(tex);
    tex.dispose();
  };

  const disposeMat = (mat: THREE.Material) => {
    if (protectedMaterials.has(mat) || seenMats.has(mat)) return;
    seenMats.add(mat);
    const rec = mat as unknown as Record<string, unknown>;
    for (const slot of MATERIAL_TEXTURE_SLOTS) {
      const tex = rec[slot];
      if (tex instanceof THREE.Texture) {
        disposeTex(tex);
      }
    }
    if (mat instanceof THREE.ShaderMaterial) {
      for (const uniform of Object.values(mat.uniforms)) {
        if (uniform.value instanceof THREE.Texture) {
          disposeTex(uniform.value);
        }
      }
    }
    mat.dispose();
  };

  root.traverse((obj) => {
    const lightShadow = (obj as { shadow?: THREE.LightShadow | null }).shadow;
    if (obj instanceof THREE.Light && lightShadow?.map) {
      lightShadow.map.dispose();
      lightShadow.map = null;
    }
    if (obj instanceof THREE.InstancedMesh) {
      obj.dispose();
    }
    const geo = (obj as { geometry?: unknown }).geometry;
    if (
      geo instanceof THREE.BufferGeometry &&
      !protectedGeometries.has(geo) &&
      !seenGeos.has(geo)
    ) {
      seenGeos.add(geo);
      geo.dispose();
    }
    const mat = (obj as { material?: unknown }).material;
    if (Array.isArray(mat)) {
      for (const m of mat) {
        if (m instanceof THREE.Material) disposeMat(m);
      }
    } else if (mat instanceof THREE.Material) {
      disposeMat(mat);
    }
  });
}
