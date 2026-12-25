import { describe, expect, it } from "vitest";
import { parseObservatoryQuery, useObservatoryStore } from "../state/observatoryStore";
import { hasAutoLiveDeepLinkConflict, triggerActPhenomenon } from "../ui/hud/actPhenomenon";
import { RedemptionCCCScene } from "./scenes/RedemptionCCCScene";
import { makeTestContext } from "./sceneTestContext";

describe("v36.63.0 Act 10 redemption landing", () => {
  it("shows the 25-patch fiber in CCC while preserving an explicit Calabi–Yau deep link", () => {
    const parsed = parseObservatoryQuery("?act=redemption-time&redemption=calabi-yau");
    expect(parsed.act10View).toBe("calabi-yau");
    expect(hasAutoLiveDeepLinkConflict("redemption-time", "?redemption=calabi-yau")).toBe(true);

    const ctx = makeTestContext();
    const before = useObservatoryStore.getState();
    const scene = new RedemptionCCCScene(ctx);
    try {
      const cccState = { ...before, testMode: true, act: "redemption-time" as const, act10View: "ccc-aeons" as const };
      scene.onEnter(ctx, cccState);
      const cyGroup = (scene as unknown as { cyGroup: { visible: boolean; children: unknown[] } }).cyGroup;
      expect(cyGroup.visible).toBe(true);
      expect(cyGroup.children.length).toBeGreaterThan(0);
      expect(scene.getDiagnostics(cccState).metrics.cyPatchCount).toBe(25);

      useObservatoryStore.setState({ ...before, act: "redemption-time", act10View: "calabi-yau" });
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
          location: { search: "?redemption=calabi-yau" },
          matchMedia: () => ({ matches: false }),
        },
      });
      triggerActPhenomenon("redemption-time", {
        physics: { reset: () => undefined } as never,
        allowCameraMove: false,
      });
      expect(useObservatoryStore.getState().act10View).toBe("calabi-yau");
    } finally {
      scene.dispose(ctx);
      useObservatoryStore.setState(before, true);
      delete (globalThis as { window?: unknown }).window;
    }
  });
});
