import { describe, expect, it, vi } from "vitest";
import { parseObservatoryQuery, ACT_ORDER, useObservatoryStore } from "../../state/observatoryStore";
import {
  ACT_AUTO_LIVE_MODE,
  getActControlSignature,
  shouldRunAutoLive,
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

  it("blocks stale auto-live triggers when a user changes act controls before 1150ms", () => {
    const before = useObservatoryStore.getState();
    try {
      // Act 04: user clicks Swordholder before auto-live timer fires
      useObservatoryStore.setState({
        act: "droplet-qcd",
        testMode: false,
        dropletScenario: "battle",
        dropletView: "exterior",
        actActionDone: { ...before.actActionDone, "droplet-qcd": false },
      });
      const sig04 = getActControlSignature("droplet-qcd", useObservatoryStore.getState());
      expect(shouldRunAutoLive("droplet-qcd", sig04, useObservatoryStore.getState())).toBe(true);
      useObservatoryStore.setState({ dropletScenario: "swordholder" });
      expect(shouldRunAutoLive("droplet-qcd", sig04, useObservatoryStore.getState())).toBe(false);

      // Act 06: user switches to Gargantua dilation before auto-live timer fires
      useObservatoryStore.setState({
        act: "photoid-time",
        photoidMode: "strike",
        actActionDone: { ...before.actActionDone, "photoid-time": false },
      });
      const sig06 = getActControlSignature("photoid-time", useObservatoryStore.getState());
      expect(shouldRunAutoLive("photoid-time", sig06, useObservatoryStore.getState())).toBe(true);
      useObservatoryStore.setState({ photoidMode: "dilation" });
      expect(shouldRunAutoLive("photoid-time", sig06, useObservatoryStore.getState())).toBe(false);

      // Act 07: user toggles GW ripples before auto-live timer fires
      useObservatoryStore.setState({
        act: "geometry-cosmos",
        gwRipples: false,
        actActionDone: { ...before.actActionDone, "geometry-cosmos": false },
      });
      const sig07 = getActControlSignature("geometry-cosmos", useObservatoryStore.getState());
      expect(shouldRunAutoLive("geometry-cosmos", sig07, useObservatoryStore.getState())).toBe(true);
      useObservatoryStore.setState({ gwRipples: true });
      expect(shouldRunAutoLive("geometry-cosmos", sig07, useObservatoryStore.getState())).toBe(false);
    } finally {
      useObservatoryStore.setState(before);
    }
  });

  it("keeps the Act 07 triangle on passive entry and enables warp from the CTA", () => {
    const before = useObservatoryStore.getState();
    const physics = { reset: vi.fn(), kickStar: vi.fn(), runEnsemble: vi.fn() };
    try {
      useObservatoryStore.setState({
        act: "geometry-cosmos",
        warpMode: false,
        curvatureK: 0.85,
        geometryProbe: "triangle",
      });
      triggerActPhenomenon("geometry-cosmos", { physics, allowCameraMove: false });
      expect(useObservatoryStore.getState().warpMode).toBe(false);
      triggerActPhenomenon("geometry-cosmos", { physics, allowCameraMove: true });
      expect(useObservatoryStore.getState().warpMode).toBe(true);
    } finally {
      useObservatoryStore.setState(before);
    }
  });
});

it("keeps an explicit dilation landing intact even if the passive timer fires", () => {
  const before = useObservatoryStore.getState();
  const search = "?act=photoid-time&mode=dilation";
  vi.stubGlobal("window", { location: { search } });
  try {
    useObservatoryStore.setState(parseObservatoryQuery(search));
    triggerActPhenomenon("photoid-time", {
      allowCameraMove: false,
      physics: { reset: vi.fn(), kickStar: vi.fn(), runEnsemble: vi.fn() },
    });
    expect(useObservatoryStore.getState()).toMatchObject({
      photoidMode: "dilation", photoidReplayCounter: before.photoidReplayCounter,
    });
  } finally {
    vi.unstubAllGlobals();
    useObservatoryStore.setState(before, true);
  }
});
