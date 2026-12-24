import { describe, expect, it } from "vitest";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { getSolarPortraitFraming } from "./scenes/SolarSystemScene";
import { formatSolarEraHeader } from "../ui/acts/RedCoastControls";
import { computeDrawerLabelExclusion } from "../ui/labelOverlay";

describe("v36.13 right-drawer label exclusion, mobile framing & reference epoch clarity", () => {
  it("excludes only the right drawer band when Console or Tomoko docks on the right half", () => {
    // Desktop 1280px with right-hand Console drawer [912..1268]
    const consoleRight = computeDrawerLabelExclusion(
      1280,
      { left: 912, right: 1268 },
      null,
    );
    expect(consoleRight.inspectorRight).toBe(0);
    expect(consoleRight.tomokoLeft).toBe(912 - 28);

    // Desktop 1280px with right-hand Tomoko drawer [912..1268]
    const tomokoRight = computeDrawerLabelExclusion(
      1280,
      null,
      { left: 912, right: 1268 },
    );
    expect(tomokoRight.inspectorRight).toBe(0);
    expect(tomokoRight.tomokoLeft).toBe(912 - 28);

    // Legacy left-hand drawer fallback still sets inspectorRight without clobbering right half
    const legacyLeft = computeDrawerLabelExclusion(
      1280,
      { left: 12, right: 368 },
      null,
    );
    expect(legacyLeft.inspectorRight).toBe(368 + 28);
    expect(legacyLeft.tomokoLeft).toBe(1280);

    // Both closed: full viewport clear
    expect(computeDrawerLabelExclusion(1280, null, null)).toEqual({
      inspectorRight: 0,
      tomokoLeft: 1280,
    });
  });

  it("elevates and pulls back the 360x780 portrait solar overview to eliminate upper dead-space", () => {
    const mobile = getSolarPortraitFraming(360, 780);
    expect(mobile).not.toBeNull();
    expect(mobile!.targetOffsetY).toBeLessThanOrEqual(-0.5);
    expect(mobile!.distanceScale).toBeGreaterThanOrEqual(1.25);
    expect(getSolarPortraitFraming(1280, 800)).toBeNull();
  });

  it("labels the fixed JPL/NORAD reference epoch explicitly across RU, EN, and ZH-CN", () => {
    const base = SOLAR_ERA_DEFAULT_YEARS["real-2026"];
    expect(formatSolarEraHeader(base, "real-2026", "ru").eraBadge).toBe(
      "Опорная · JPL / NORAD · 2026-12-14",
    );
    expect(formatSolarEraHeader(base, "real-2026", "en").eraBadge).toBe(
      "Ref · JPL / NORAD · 2026-12-14",
    );
    expect(formatSolarEraHeader(base, "real-2026", "zh-CN").eraBadge).toBe(
      "基准 · JPL / NORAD · 2026-12-14",
    );
  });
});
