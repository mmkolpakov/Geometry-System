import { describe, expect, it } from "vitest";
import { BUILTIN_CLASSROOM_MISSIONS } from "../content/classroomMissions";
import { parseObservatoryQuery } from "../state/observatoryStore";
import { hasAutoLiveDeepLinkConflict } from "../ui/hud/actPhenomenon";
import { formatLabToggleLabel } from "../ui/lab/ObservatoryLabModal";

describe("v36.57.0 Curvature Deep-Link Mode Isolation, Localized Lab Toggles & ZH Mission Deduplication", () => {
  it("disables default Warp and GW modes when ?k= or ?probe= is provided without explicit warp=1/gw=1", () => {
    const hyp = parseObservatoryQuery("?act=geometry-cosmos&k=-1");
    expect(hyp.curvatureK).toBe(-1);
    expect(hyp.warpMode).toBe(false);
    expect(hyp.gwRipples).toBe(false);

    const probe = parseObservatoryQuery("?act=geometry-cosmos&probe=parallels");
    expect(probe.geometryProbe).toBe("parallels");
    expect(probe.warpMode).toBe(false);
    expect(probe.gwRipples).toBe(false);

    // Explicit warp=1 or gw=1 still takes precedence
    const explicitWarp = parseObservatoryQuery("?act=geometry-cosmos&k=0.5&warp=1");
    expect(explicitWarp.curvatureK).toBe(0.5);
    expect(explicitWarp.warpMode).toBe(true);

    const explicitGw = parseObservatoryQuery("?act=geometry-cosmos&k=0&gw=1");
    expect(explicitGw.gwRipples).toBe(true);
  });

  it("blocks auto-live phenomenon overwrite for explicit sub-mode deep links (?k, ?gw, ?probe, ?photoid, ?dimObj) and parses post-spell radioYear up to 2210", () => {
    expect(hasAutoLiveDeepLinkConflict("geometry-cosmos", "?act=geometry-cosmos&k=-1")).toBe(true);
    expect(hasAutoLiveDeepLinkConflict("geometry-cosmos", "?act=geometry-cosmos&gw=1")).toBe(true);
    expect(hasAutoLiveDeepLinkConflict("geometry-cosmos", "?act=geometry-cosmos&probe=parallels")).toBe(true);
    expect(hasAutoLiveDeepLinkConflict("photoid-time", "?act=photoid-time&photoid=dilation")).toBe(true);
    expect(hasAutoLiveDeepLinkConflict("dimensions", "?act=dimensions&dimObj=hopf")).toBe(true);
    expect(hasAutoLiveDeepLinkConflict("geometry-cosmos", "?act=geometry-cosmos")).toBe(false);

    expect(parseObservatoryQuery("?act=dark-forest&radio=2130").radioYear).toBe(2130);
    expect(parseObservatoryQuery("?act=dark-forest&radio=2210").radioYear).toBe(2210);
  });

  it("localizes Science Truth toggle state labels cleanly across RU, ZH-CN, and EN", () => {
    expect(formatLabToggleLabel(true, "ru")).toBe("ВКЛ");
    expect(formatLabToggleLabel(false, "ru")).toBe("ВЫКЛ");
    expect(formatLabToggleLabel(true, "zh-CN")).toBe("开启");
    expect(formatLabToggleLabel(false, "zh-CN")).toBe("关闭");
    expect(formatLabToggleLabel(true, "en")).toBe("ON");
    expect(formatLabToggleLabel(false, "en")).toBe("OFF");
  });

  it("keeps classroom mission audience labels free of redundant duration text when rendered alongside durationMin", () => {
    for (const mission of BUILTIN_CLASSROOM_MISSIONS) {
      expect(mission.audience["zh-CN"]).not.toMatch(/\d+\s*分钟/);
      expect(mission.audience.ru).not.toMatch(/\d+\s*мин/i);
      expect(mission.audience.en).not.toMatch(/\d+\s*min/i);
    }
  });
});
