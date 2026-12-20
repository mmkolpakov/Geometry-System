import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { disposeObjectTree } from "./modelUtils";
import { calabiYauQuinticPoint4D } from "../domain/sagaPhysics";
import dimSrc from "./scenes/DimensionsScene.ts?raw";
import redSrc from "./scenes/RedemptionCCCScene.ts?raw";
import audioSyncSrc from "./audioSync.ts?raw";
import hudSrc from "../ui/hud/HudInspector.tsx?raw";
import tomokoSrc from "../ui/hud/TomokoNarratorPanel.tsx?raw";

describe("v22.0.0 regressions", () => {
  it("disposes shared geometry and material strictly once in disposeObjectTree", () => {
    const group = new THREE.Group();
    const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
    const sharedMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
    const geoSpy = vi.spyOn(sharedGeo, "dispose");
    const matSpy = vi.spyOn(sharedMat, "dispose");

    group.add(new THREE.Mesh(sharedGeo, sharedMat));
    group.add(new THREE.Mesh(sharedGeo, sharedMat));

    disposeObjectTree(group);
    expect(geoSpy).toHaveBeenCalledTimes(1);
    expect(matSpy).toHaveBeenCalledTimes(1);
  });

  it("writes identical coordinates into optional scratch out tuple in calabiYauQuinticPoint4D", () => {
    const fresh = calabiYauQuinticPoint4D(0.32, 0.74, 2, 4, 0.55, 0.22, 5);
    const out: [number, number, number, number] = [0, 0, 0, 0];
    const ret = calabiYauQuinticPoint4D(0.32, 0.74, 2, 4, 0.55, 0.22, 5, out);
    expect(ret).toBe(out);
    expect(out).toEqual(fresh);
  });

  it("caches 4D polytope slice updates in DimensionsScene", () => {
    expect(dimSrc).toContain("lastSliceCacheKey");
    expect(dimSrc).toContain("if (sliceKey !== this.lastSliceCacheKey)");
  });

  it("instances the 27-node M^4 x CY_6 lattice in RedemptionCCCScene", () => {
    expect(redSrc).toContain("compactNodesInst = new THREE.InstancedMesh");
    expect(redSrc).toContain("compactHalosInst = new THREE.InstancedMesh");
    expect(redSrc).toContain("this.tmpCyPt");
  });

  it("populates beta and entropy context fields in audioSync", () => {
    expect(audioSyncSrc).toContain("beta,");
    expect(audioSyncSrc).toContain("entropy,");
  });

  it("separates Simulation Controls in HudInspector from Tomoko Narrator Panel with accessible depth controls", () => {
    expect(hudSrc).toContain('id="hud-panel-controls"');
    expect(hudSrc).toContain('data-hud-section="controls"');
    expect(tomokoSrc).toContain('id="tomoko-narrator-panel"');
    expect(tomokoSrc).toContain('data-hud-section="theory"');
    expect(tomokoSrc).toContain('data-testid={`depth-${lvl}`}');
  });
});
