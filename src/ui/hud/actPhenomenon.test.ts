import { describe, expect, it, vi } from "vitest";
import { ACT_ORDER, useObservatoryStore } from "../../state/observatoryStore";
import {
  ACT_AUTO_LIVE_MODE,
  triggerActPhenomenon,
} from "./actPhenomenon";

describe("shared act phenomenon launcher", () => {
  it("declares an auto-live policy for every canonical act", () => {
    expect(Object.keys(ACT_AUTO_LIVE_MODE).sort()).toEqual([...ACT_ORDER].sort());
    expect(ACT_AUTO_LIVE_MODE["red-coast"]).toBe("interactive-trigger");
    expect(ACT_AUTO_LIVE_MODE["dark-forest"]).toBe("interactive-trigger");
    expect(ACT_AUTO_LIVE_MODE["pocket-universe"]).toBe("interactive-trigger");
    expect(ACT_AUTO_LIVE_MODE["three-suns"]).toBe("auto-live");
    expect(ACT_AUTO_LIVE_MODE["surface-sky"]).toBe("auto-live");
    expect(ACT_AUTO_LIVE_MODE["droplet-qcd"]).toBe("auto-live");
    expect(ACT_AUTO_LIVE_MODE["photoid-time"]).toBe("auto-live");
    expect(ACT_AUTO_LIVE_MODE["geometry-cosmos"]).toBe("auto-live");
    expect(ACT_AUTO_LIVE_MODE.dimensions).toBe("auto-live");
    expect(ACT_AUTO_LIVE_MODE["redemption-time"]).toBe("auto-live");
  });

  it("updates the signature state while keeping camera movement opt-in", () => {
    const before = useObservatoryStore.getState();
    const onPulseSound = vi.fn();
    const physics = { reset: vi.fn(), kickStar: vi.fn(), runEnsemble: vi.fn() };

    useObservatoryStore.setState({
      act: "droplet-qcd",
      directorPresetId: "before-replay",
      directorPresetCounter: 9,
      dropletScenario: "inspect",
      dropletView: "pasta",
    });

    triggerActPhenomenon("droplet-qcd", {
      physics,
      onPulseSound,
      allowCameraMove: false,
      replay: true,
    });

    const after = useObservatoryStore.getState();
    expect(after.dropletScenario).toBe("battle");
    expect(after.dropletView).toBe("exterior");
    expect(after.directorPresetId).toBe("before-replay");
    expect(after.directorPresetCounter).toBe(9);
    expect(onPulseSound).toHaveBeenCalledWith("vacuum-silence");
    expect(physics.reset).not.toHaveBeenCalled();

    useObservatoryStore.setState(before);
  });
});
