import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  publishLiveConsequence,
  resetLiveConsequenceForTests,
} from "../state/liveConsequence";
import { useObservatoryStore } from "../state/observatoryStore";
import {
  createConsoleNudgeController,
  isConsequenceMilestonePhase,
  type ConsoleNudgeController,
} from "./useConsoleNudge";

const INITIAL_STORE_STATE = useObservatoryStore.getState();

function installMockSessionStorage(initial?: Record<string, string>) {
  const backing = new Map<string, string>(Object.entries(initial ?? {}));
  const mockStorage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
    clear: () => {
      backing.clear();
    },
  };
  Object.defineProperty(globalThis, "sessionStorage", {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return backing;
}

function installReducedMotionMock(reduced: boolean) {
  Object.defineProperty(globalThis, "window", {
    value: {
      matchMedia: (query: string) => ({
        matches: reduced && query === "(prefers-reduced-motion: reduce)",
        media: query,
      }),
    },
    configurable: true,
    writable: true,
  });
}

describe("useConsoleNudge controller", () => {
  let controller: ConsoleNudgeController;
  let unsubscribe: (() => void) | null = null;
  const origWindow = globalThis.window;
  const origSessionStorage = globalThis.sessionStorage;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T00:00:00Z"));
    resetLiveConsequenceForTests();
    installMockSessionStorage();
    installReducedMotionMock(false);
    useObservatoryStore.setState({
      ...INITIAL_STORE_STATE,
      act: "red-coast",
      eraCardCounter: 0,
      hudCollapsed: true,
      tomokoOpen: false,
      tourOpen: false,
      activeModal: "none",
      presentationMode: false,
      stereoMode: "off",
      testMode: false,
      actActionDone: {},
    });
    controller = createConsoleNudgeController();
  });

  afterEach(() => {
    unsubscribe?.();
    unsubscribe = null;
    resetLiveConsequenceForTests();
    vi.useRealTimers();
    Object.defineProperty(globalThis, "window", {
      value: origWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "sessionStorage", {
      value: origSessionStorage,
      configurable: true,
      writable: true,
    });
  });

  it("suppresses all timers and emits idle state when testMode is true", () => {
    useObservatoryStore.setState({ testMode: true });
    unsubscribe = controller.subscribe(() => {});

    expect(vi.getTimerCount()).toBe(0);
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });

    useObservatoryStore.getState().markActActionDone("red-coast");
    publishLiveConsequence({
      act: "red-coast",
      phaseKey: "red-coast:proxima-reply",
      severity: "memorial",
      headline: { ru: "r", en: "e", "zh-CN": "z" },
      subline: { ru: "r", en: "e", "zh-CN": "z" },
    });

    vi.advanceTimersByTime(20_000);
    expect(vi.getTimerCount()).toBe(0);
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });
  });

  it("fires T2 once at 6500ms on Act 01, auto-clears after 1300ms, and permanently mutes after Console opens", () => {
    const storage = installMockSessionStorage();
    unsubscribe = controller.subscribe(() => {});

    vi.advanceTimersByTime(6499);
    expect(controller.getSnapshot().active).toBe(false);

    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({
      active: true,
      staticHint: false,
      hasPip: false,
      triggerKey: "idle",
    });

    vi.advanceTimersByTime(1299);
    expect(controller.getSnapshot().active).toBe(true);

    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });

    // Opening Console persists session mute and prevents future T2 nudges on any act
    useObservatoryStore.getState().toggleHudCollapsed();
    expect(useObservatoryStore.getState().hudCollapsed).toBe(false);
    expect(storage.get("ephemeris:console:opened:v1")).toBe("1");

    // Collapsing Console and switching acts never fires T2 again
    useObservatoryStore.getState().toggleHudCollapsed();
    useObservatoryStore.getState().setAct("three-suns");
    vi.advanceTimersByTime(15_000);
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });
  });

  it("fires T2 at 6000ms on non-Act-01 acts", () => {
    useObservatoryStore.setState({ act: "three-suns", eraCardCounter: 1 });
    unsubscribe = controller.subscribe(() => {});

    vi.advanceTimersByTime(5999);
    expect(controller.getSnapshot().active).toBe(false);

    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({
      active: true,
      staticHint: false,
      hasPip: false,
      triggerKey: "idle",
    });
  });

  it("fires T1 2200ms after actActionDone becomes true while Console is collapsed", () => {
    unsubscribe = controller.subscribe(() => {});

    vi.advanceTimersByTime(1000);
    useObservatoryStore.getState().markActActionDone("red-coast");

    vi.advanceTimersByTime(2199);
    expect(controller.getSnapshot().active).toBe(false);

    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({
      active: true,
      staticHint: false,
      hasPip: false,
      triggerKey: "post-cta",
    });

    vi.advanceTimersByTime(1300);
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });
  });

  it("fires T3 600ms after a milestone, sets hasPip, respects 8000ms cooldown, and clears on open or act change", () => {
    unsubscribe = controller.subscribe(() => {});

    // Trigger T1 first at t = 2200ms
    useObservatoryStore.getState().markActActionDone("red-coast");
    vi.advanceTimersByTime(2200);
    expect(controller.getSnapshot().active).toBe(true);
    expect(controller.getSnapshot().triggerKey).toBe("post-cta");

    // Auto-clear T1 at t = 3500ms
    vi.advanceTimersByTime(1300);
    expect(controller.getSnapshot().active).toBe(false);

    // Emit milestone within 8000ms cooldown -> suppresses motion hop, keeps quiet static pip
    publishLiveConsequence({
      act: "red-coast",
      phaseKey: "red-coast:sun-mars",
      severity: "escalating",
      headline: { ru: "r", en: "e", "zh-CN": "z" },
      subline: { ru: "r", en: "e", "zh-CN": "z" },
    });
    vi.advanceTimersByTime(600);
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: true,
      triggerKey: "consequence",
    });

    // Switching act clears hasPip immediately
    useObservatoryStore.getState().setAct("dimensions");
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });

    // Advance past 8000ms cooldown and open/close Console (T3 still allowed once per act!)
    vi.advanceTimersByTime(10_000);
    useObservatoryStore.getState().toggleHudCollapsed();
    useObservatoryStore.getState().toggleHudCollapsed();

    publishLiveConsequence({
      act: "dimensions",
      phaseKey: "dimensions:flattened",
      severity: "memorial",
      headline: { ru: "r", en: "e", "zh-CN": "z" },
      subline: { ru: "r", en: "e", "zh-CN": "z" },
    });
    vi.advanceTimersByTime(599);
    expect(controller.getSnapshot().active).toBe(false);

    vi.advanceTimersByTime(1);
    expect(controller.getSnapshot()).toEqual({
      active: true,
      staticHint: false,
      hasPip: true,
      triggerKey: "consequence",
    });

    // After 1300ms, active clears while quiet static pip stays until Console opens
    vi.advanceTimersByTime(1300);
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: true,
      triggerKey: "consequence",
    });

    // Opening Console clears hasPip synchronously
    useObservatoryStore.getState().toggleHudCollapsed();
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });
  });

  it("emits staticHint with zero motion under prefers-reduced-motion: reduce", () => {
    installReducedMotionMock(true);
    unsubscribe = controller.subscribe(() => {});

    useObservatoryStore.getState().markActActionDone("red-coast");
    vi.advanceTimersByTime(2200);

    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: true,
      hasPip: true,
      triggerKey: "post-cta",
    });

    // Opening Console clears staticHint and pip immediately
    useObservatoryStore.getState().toggleHudCollapsed();
    expect(controller.getSnapshot()).toEqual({
      active: false,
      staticHint: false,
      hasPip: false,
      triggerKey: null,
    });
  });

  it("suppresses nudges cleanly when overlays, presentation mode, or stereo modes are active", () => {
    unsubscribe = controller.subscribe(() => {});

    const blockers: Array<Partial<ReturnType<typeof useObservatoryStore.getState>>> = [
      { tomokoOpen: true },
      { activeModal: "saga-map" },
      { tourOpen: true },
      { presentationMode: true },
      { stereoMode: "sbs" },
    ];

    for (const blocker of blockers) {
      useObservatoryStore.setState({
        tomokoOpen: false,
        activeModal: "none",
        tourOpen: false,
        presentationMode: false,
        stereoMode: "off",
        hudCollapsed: true,
        ...blocker,
      });
      vi.advanceTimersByTime(10_000);
      expect(controller.getSnapshot()).toEqual({
        active: false,
        staticHint: false,
        hasPip: false,
        triggerKey: null,
      });
    }
  });

  it("matches curated consequence milestone phases across acts", () => {
    expect(isConsequenceMilestonePhase("red-coast", "red-coast:moon")).toBe(false);
    expect(isConsequenceMilestonePhase("red-coast", "red-coast:proxima-reply")).toBe(true);
    expect(isConsequenceMilestonePhase("photoid-time", "photoid:unbind:approach:2.79× U☉")).toBe(false);
    expect(isConsequenceMilestonePhase("photoid-time", "photoid:unbind:rupture:2.79× U☉")).toBe(true);
    expect(isConsequenceMilestonePhase("droplet-qcd", "droplet:silence")).toBe(true);
    expect(isConsequenceMilestonePhase("dimensions", "dimensions:flattened")).toBe(true);
    expect(isConsequenceMilestonePhase("pocket-universe", "pocket:closed:1.15")).toBe(true);
    expect(isConsequenceMilestonePhase("redemption-time", "redemption:ccc-crossover:closed-rebirth")).toBe(true);
  });
});
