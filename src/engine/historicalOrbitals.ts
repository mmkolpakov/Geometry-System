import * as THREE from "three";
import type { HistoricalModelKind } from "../domain/epochLifecycle";
import { buildCadAssembly } from "./cadAssemblyInterpreter";
import { tagObjectTree } from "./modelUtils";

const ASSEMBLIES: Record<HistoricalModelKind, string> = {
  sputnik: "hist-sputnik",
  "sputnik-2": "hist-sputnik-2",
  explorer: "hist-explorer",
  vanguard: "hist-vanguard",
  vostok: "hist-vostok",
  mercury: "hist-mercury",
  salyut: "hist-salyut",
  skylab: "hist-skylab",
  mir: "hist-mir",
  buran: "hist-buran",
  shuttle: "hist-shuttle",
  hubble: "hist-hubble",
  molniya: "hist-molniya",
  apollo: "hist-apollo",
  gateway: "hist-gateway",
  "lunar-city": "hist-lunar-city",
  "space-city": "hist-space-city",
};

export function buildHistoricalOrbitalMesh(
  modelKind: HistoricalModelKind,
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId: string,
): THREE.Group {
  const root = buildCadAssembly(ASSEMBLIES[modelKind], {
    metalNormalTex,
    envMap,
    tagId,
    mergeByMaterial: true,
  });
  tagObjectTree(root, tagId);
  return root;
}
