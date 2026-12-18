import { describe, expect, it } from "vitest";
import { ACT_ORDER } from "../state/observatoryStore";
import { SCENE_CONTRACTS } from "./sceneContracts";

describe("declarative scene contracts", () => {
  it("covers every act in ACT_ORDER with canon/visual references and story beats", () => {
    for (const actId of ACT_ORDER) {
      const contract = SCENE_CONTRACTS[actId];
      expect(contract).toBeDefined();
      expect(contract.actId).toBe(actId);
      expect(contract.canonRefs.saga.length).toBeGreaterThan(0);
      expect(contract.canonRefs.screenAndConceptArt.length).toBeGreaterThan(0);
      expect(contract.canonRefs.scientificViz.length).toBeGreaterThan(0);
      expect(contract.storyBeats.length).toBeGreaterThanOrEqual(2);
      expect(contract.targetGates.maxKatexClipped).toBe(0);
      expect(contract.targetGates.maxLabelOverlaps).toBe(0);
    }
  });
});
