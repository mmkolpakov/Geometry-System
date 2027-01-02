import * as THREE from "three";
import { buildCadAssembly } from "./cadAssemblyInterpreter";
import { tagObjectTree } from "./modelUtils";

function buildProbe(
  name: "voyager" | "new-horizons",
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagBodyId?: string,
): THREE.Group {
  const root = buildCadAssembly(name, { metalNormalTex, envMap });
  root.name = tagBodyId ?? name;
  const locator = root.getObjectByName("ring-10") ?? root.children[root.children.length - 1];
  if (locator) locator.name = "probe-locator";
  tagObjectTree(root, tagBodyId);
  return root;
}

export function buildVoyagerProbe(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagBodyId?: string,
): THREE.Group {
  return buildProbe("voyager", metalNormalTex, envMap, tagBodyId);
}

export function buildNewHorizonsProbe(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagBodyId?: string,
): THREE.Group {
  return buildProbe("new-horizons", metalNormalTex, envMap, tagBodyId);
}
