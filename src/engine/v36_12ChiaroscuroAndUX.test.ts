import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  WAVE_SHELL_ALPHA_CAP,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_NEAR_CAM_FADE,
} from "./shaders/star";
import {
  configurePocket647SunShadow,
  POCKET647_MINI_SUN_CAST_SHADOW,
  POCKET647_SHADOW_FRUSTUM,
  POCKET647_SUN_DIRECTION,
  shouldRefreshPocketShadowMap,
} from "./scenes/PocketUniverseScene";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import {
  formatSolarEraHeader,
  SOLAR_REFERENCE_ANCHOR,
} from "../ui/acts/RedCoastControls";
import { focusInspectorIfExpanded } from "../ui/hud/HudInspector";

describe("v36.12 pocket chiaroscuro and console UX", () => {
  it("keeps the wave shell away from the camera and caps additive alpha", () => {
    expect(WAVE_SHELL_NEAR_CAM_FADE).toEqual([2.4, 8.2]);
    expect(WAVE_SHELL_ALPHA_CAP).toBeLessThanOrEqual(0.3);
    expect(WAVE_SHELL_FRAGMENT).toContain("smoothstep(2.4, 8.2, camDist)");
    expect(WAVE_SHELL_FRAGMENT).toContain(
      "min(0.28, rim * bands * 0.62 * uOpacity) * nearCamFade",
    );
  });

  it("uses a low raking sun and updates the real orthographic shadow projection matrix", () => {
    expect(POCKET647_MINI_SUN_CAST_SHADOW).toBe(true);
    expect(POCKET647_SUN_DIRECTION.y).toBeGreaterThanOrEqual(0.25);
    expect(POCKET647_SUN_DIRECTION.y).toBeLessThanOrEqual(0.45);
    expect(POCKET647_SHADOW_FRUSTUM).toBeLessThanOrEqual(1.5);

    const light = new THREE.DirectionalLight("#ffba6b", 4.35);
    configurePocket647SunShadow(light, 1024);

    expect(light.castShadow).toBe(true);
    expect(light.shadow.mapSize.x).toBe(1024);
    expect(light.shadow.mapSize.y).toBe(1024);
    expect(light.shadow.camera.left).toBe(-POCKET647_SHADOW_FRUSTUM);
    expect(light.shadow.camera.right).toBe(POCKET647_SHADOW_FRUSTUM);
    expect(light.shadow.camera.top).toBe(POCKET647_SHADOW_FRUSTUM);
    expect(light.shadow.camera.bottom).toBe(-POCKET647_SHADOW_FRUSTUM);
    // Orthographic projection matrix element [0] = 2 / (right - left) = 1 / frustum.
    // Fails if updateProjectionMatrix() was forgotten (Three.js default left=-5..5 gives 0.2).
    expect(light.shadow.camera.projectionMatrix.elements[0]).toBeCloseTo(
      1 / POCKET647_SHADOW_FRUSTUM,
      5,
    );

    // Shadow refresh state machine: refreshes on initial portal frame & after embedding->portal toggle
    const p = POCKET647_SUN_DIRECTION.clone().multiplyScalar(3.6);
    expect(
      shouldRefreshPocketShadowMap(true, p.x, p.y, p.z, Number.NaN, Number.NaN, Number.NaN),
    ).toBe(true);
    expect(shouldRefreshPocketShadowMap(true, p.x, p.y, p.z, p.x, p.y, p.z)).toBe(false);
    expect(shouldRefreshPocketShadowMap(false, p.x, p.y, p.z, Number.NaN, 0, 0)).toBe(false);
  });

  it("keeps the fixed JPL reference anchor invariant while live simulation dates advance", () => {
    expect(SOLAR_REFERENCE_ANCHOR).toBe("2026-12-14");
    const baseYears = SOLAR_ERA_DEFAULT_YEARS["real-2026"];
    const epoch0 = formatSolarEraHeader(baseYears, "real-2026", "ru");
    const epochLater = formatSolarEraHeader(
      baseYears + 7 / 365.256,
      "real-2026",
      "ru",
    );
    const crisis = formatSolarEraHeader(
      SOLAR_ERA_DEFAULT_YEARS["crisis-deterrence"],
      "crisis-deterrence",
      "en",
    );

    expect(epoch0.liveDateIso).toBe("2026-12-14");
    expect(epochLater.liveDateIso).not.toBe(epoch0.liveDateIso);
    expect(epoch0.eraBadge).toBe("Опорная · JPL / NORAD · 2026-12-14");
    expect(epochLater.eraBadge).toBe("Опорная · JPL / NORAD · 2026-12-14");
    expect(crisis.eraBadge).not.toContain("JPL / NORAD");
  });

  it("transfers focus to the inspector container only when expanded", () => {
    const focus = vi.fn();
    expect(focusInspectorIfExpanded(true, { focus })).toBe(false);
    expect(focus).not.toHaveBeenCalled();

    expect(focusInspectorIfExpanded(false, null)).toBe(false);

    expect(focusInspectorIfExpanded(false, { focus })).toBe(true);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
