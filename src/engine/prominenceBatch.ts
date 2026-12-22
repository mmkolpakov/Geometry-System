/**
 * Shared solar prominence loop batcher: merges N per-loop additive TubeGeometry
 * meshes into ONE draw call by promoting per-material `uSeed` to a per-vertex
 * `aSeed` attribute. Falls back cleanly to the upstream group if shader tokens change.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createSolarProminenceLoops } from "./shaders";

export function createBatchedProminenceLoops(
  tempK: number,
  uGlobalTime: { value: number },
  count: number,
): THREE.Object3D {
  const group = createSolarProminenceLoops(tempK, uGlobalTime, count);
  const loops = group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
  const baseMat = loops[0]?.material;
  if (loops.length <= 1 || !(baseMat instanceof THREE.ShaderMaterial)) return group;

  const patchedVertex = baseMat.vertexShader
    .replace("varying vec2 vUv;", "attribute float aSeed;\nvarying vec2 vUv;\nvarying float vSeed;")
    .replace("vUv = uv;", "vUv = uv;\n    vSeed = aSeed;");
  const patchedFragment = baseMat.fragmentShader
    .replace("uniform float uSeed;", "")
    .replace("varying vec2 vUv;", "varying vec2 vUv;\nvarying float vSeed;")
    .replace(/uSeed/g, "vSeed");
  if (
    patchedVertex === baseMat.vertexShader ||
    patchedFragment === baseMat.fragmentShader ||
    !patchedVertex.includes("vSeed = aSeed;") ||
    !patchedFragment.includes("varying float vSeed;")
  ) {
    return group;
  }

  const geos: THREE.BufferGeometry[] = [];
  for (const loop of loops) {
    const mat = loop.material as THREE.ShaderMaterial;
    const geo = loop.geometry.clone();
    const seed = (mat.uniforms.uSeed?.value as number) ?? 0;
    geo.setAttribute(
      "aSeed",
      new THREE.Float32BufferAttribute(
        new Float32Array(geo.attributes.position.count).fill(seed),
        1,
      ),
    );
    geos.push(geo);
  }
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  if (!merged) return group;

  baseMat.vertexShader = patchedVertex;
  baseMat.fragmentShader = patchedFragment;
  delete baseMat.uniforms.uSeed;
  baseMat.needsUpdate = true;
  for (const loop of loops) {
    if (loop.material !== baseMat) (loop.material as THREE.Material).dispose();
    loop.geometry.dispose();
  }
  const mergedMesh = new THREE.Mesh(merged, baseMat);
  mergedMesh.renderOrder = 12;
  return mergedMesh;
}
