import { describe, expect, it } from "vitest";
import { BUILTIN_CLASSROOM_MISSIONS } from "../content/classroomMissions";
import redCoastSrc from "./acts/RedCoastControls.tsx?raw";
import hudTopBarSrc from "./hud/HudTopBar.tsx?raw";
import labModalSrc from "./lab/ObservatoryLabModal.tsx?raw";

describe("v36.47.0 Era Hero Camera Fly-To, Zero-Truncation Topbar & Lab Tab Parity", () => {
  it("flies camera to the target era hero body on Act 01 era switch instead of leaving it in empty space", () => {
    expect(redCoastSrc).toContain('if (nextEra === "bunker-era") return "bunker-jupiter";');
    expect(redCoastSrc).toContain('if (nextEra === "crisis-deterrence") return "space-elevator";');
    expect(redCoastSrc).toContain("setSolarTimeline(nextYears, nextEra, resolveEraHeroBody(nextEra));");
    expect(redCoastSrc).toContain("requestFlyToSelected();");
  });

  it("renders concise shortNav on xl (1280px) and full title on 2xl+ in HudTopBar", () => {
    expect(hudTopBarSrc).toContain("xl:inline 2xl:hidden");
    expect(hudTopBarSrc).toContain("{currentAct.shortNav[locale]}");
    expect(hudTopBarSrc).toContain("2xl:inline");
  });

  it("renders ObservatoryLabModal tabs without frame-lagged transition desync", () => {
    const tabBtnMatch = labModalSrc.match(/data-testid=\{`lab-tab-\$\{id\}`\}[\s\S]*?className=\{`([^`]+)`/);
    expect(tabBtnMatch).toBeTruthy();
    expect(tabBtnMatch![1]).not.toMatch(/\btransition\b/);
  });

  it("keeps 5x15 classroom missions free of stale left-panel wording and raw Δv_x underscore", () => {
    const serialized = JSON.stringify(BUILTIN_CLASSROOM_MISSIONS);
    expect(serialized).not.toMatch(/левом пульте|левой панели|left panel|左侧栏/i);
    expect(serialized).not.toContain("Δv_x");
    expect(serialized).not.toContain("dv_x");
    expect(serialized).toContain("Δvₓ ≥ 0.005");
  });
});
