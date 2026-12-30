/**
 * Shared procedural PBR material, tagging, and GPU resource disposal helpers.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { EngineAssetRegistry } from "./assetRegistry";
import { disposeObjectTree } from "./gpuDispose";

export { disposeObjectTree } from "./gpuDispose";

const _partMatrix = new THREE.Matrix4();
const _partPos = new THREE.Vector3();
const _partQuat = new THREE.Quaternion();
const _partEuler = new THREE.Euler();
const _partScale = new THREE.Vector3();

/**
 * Clones (or converts to non-indexed), applies an affine TRS transform, and appends
 * the resulting BufferGeometry to `dst` for batch merging. Does not mutate or dispose
 * `geo` so callers may reuse a single template geometry across loops.
 */
export function pushPart(
  dst: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  px: number,
  py: number,
  pz: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  _partMatrix.compose(
    _partPos.set(px, py, pz),
    _partQuat.setFromEuler(_partEuler.set(rx, ry, rz)),
    _partScale.set(sx, sy, sz),
  );
  g.applyMatrix4(_partMatrix);
  dst.push(g);
}

/**
 * Normalizes `parts` to non-indexed geometries with guaranteed `uv` attributes,
 * merges them into a single BufferGeometry, and auto-disposes every input/intermediate geometry.
 */
export function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return g;
  });
  const merged = mergeGeometries(clean, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
    if (clean[i] !== parts[i]) clean[i].dispose();
  }
  return merged ?? new THREE.BoxGeometry(0.01, 0.01, 0.01);
}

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
    glbGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
    });
    root.add(glbGroup);
  });
}
