/**
 * Leaf GPU disposal utility (zero dependencies on assetRegistry or modelUtils).
 */

import * as THREE from "three";

const MATERIAL_TEXTURE_SLOTS = [
  "map",
  "normalMap",
  "bumpMap",
  "roughnessMap",
  "metalnessMap",
  "emissiveMap",
  "alphaMap",
  "aoMap",
  "envMap",
  "specularMap",
  "lightMap",
] as const;

/**
 * Disposes geometries, materials, InstancedMesh buffers, Light shadow maps, and non-shared
 * textures across an object subtree while skipping shared registry resources.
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
