import { describe, expect, it } from "vitest";
import hudTopBarSrc from "./hud/HudTopBar.tsx?raw";
import quietOverlaySrc from "./hud/QuietStoryOverlay.tsx?raw";
import onboardingTourSrc from "./OnboardingTour.tsx?raw";

describe("v36.48.0 Onboarding Tour Isolation & 360px Mobile Brand Non-Truncation", () => {
  it("hides QuietStoryOverlay whenever OnboardingTour is open to prevent CTA/headline collision", () => {
    expect(quietOverlaySrc).toContain("tourOpen: s.tourOpen");
    expect(quietOverlaySrc).toContain("if (!hudCollapsed || tomokoOpen || tourOpen) return null;");
  });

  it("renders OnboardingTour with a high-contrast solid backdrop below hero planets", () => {
    expect(onboardingTourSrc).toContain("bg-[#0c0a08]/95");
    expect(onboardingTourSrc).toContain("backdrop-blur-xl");
  });

  it("keeps topbar brand wordmark shrink-0 without truncate so RU ЭФЕМЕРИДЫ never clips at 360px", () => {
    const brandMatch = hudTopBarSrc.match(
      /data-testid="topbar-brand-wordmark"[\s\S]*?className="([^"]+)"/,
    );
    expect(brandMatch).toBeTruthy();
    expect(brandMatch![1]).toContain("shrink-0");
    expect(brandMatch![1]).not.toContain("truncate");
    expect(hudTopBarSrc).toContain('const mobileBrand = locale === "zh-CN" ? "星历" : ui.brand;');
  });
});
