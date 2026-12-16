/**
 * Shared subtree disposal helper respecting EngineAssetRegistry protected pools.
 */

import * as THREE from "three";
import type { EngineAssetRegistry } from "./assetRegistry";
import { disposeObjectTree } from "./modelUtils";

export function disposeSceneGroup(
  root: THREE.Group,
  assets: Pick<
    EngineAssetRegistry,
    "protectedTextures" | "protectedGeometries" | "protectedMaterials"
  >,
): void {
  disposeObjectTree(
    root,
    assets.protectedTextures,
    assets.protectedGeometries,
    assets.protectedMaterials,
  );
  root.clear();
}
