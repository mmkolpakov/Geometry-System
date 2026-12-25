import { describe, expect, it } from "vitest";
import { UI_STRINGS } from "../content/uiStrings";
import { getAct10LegendItems } from "../ui/acts/RedemptionControls";
import {
  formatPhotoidSpeedBeta,
  formatPhysicsTruthTelemetry,
  type PhysicsTruthTelemetryInput,
} from "../ui/hud/PhysicsTruthBar";
import { PHOTOID_DEBRIS_FRAGMENT, PLASMA_DETONATION_FRAGMENT } from "./shaders/cosmos";
import photoidSceneSrc from "./scenes/PhotoidTimeScene.ts?raw";

describe("v36.55.0 Photoid Supernova Remnant/Ejecta Shaders, Unclamped Speed-Nines TruthBar & Act 10 View Legends", () => {
  it("eliminates hard alpha-discard cliffs from additive Photoid debris and detonation shaders with strictly ascending GLSL smoothsteps", () => {
    for (const src of [PHOTOID_DEBRIS_FRAGMENT, PLASMA_DETONATION_FRAGMENT]) {
      expect(src).not.toContain("if (alpha < 0.01) discard;");
      const matches = [...src.matchAll(/smoothstep\(\s*(-?[0-9.]+)\s*,\s*(-?[0-9.]+)\s*,/g)];
      expect(matches.length).toBeGreaterThan(0);
      for (const m of matches) {
        expect(Number(m[1])).toBeLessThan(Number(m[2]));
      }
    }
    expect(photoidSceneSrc).toContain("float falloff = smoothstep(0.0, 0.45, ndv);");
    expect(photoidSceneSrc).toContain("blending: THREE.AdditiveBlending");
  });

  it("formats Photoid relativistic speeds without clamping 14 nines down to 8 nines in PhysicsTruthBar", () => {
    expect(formatPhotoidSpeedBeta(4)).toBe("0.9999c");
    expect(formatPhotoidSpeedBeta(6)).toBe("0.999999c");
    expect(formatPhotoidSpeedBeta(14)).toBe("(1−10⁻¹⁴)c");
    expect(formatPhotoidSpeedBeta(12)).toBe("(1−10⁻¹²)c");

    const telemetry = formatPhysicsTruthTelemetry({
      locale: "en",
      act: "photoid-time",
      solarPhysicalScale: false,
      solarYears: 26.96,
      presetName: "Solar System",
      starTempK: 5772,
      majorPlanetCount: 8,
      isCanonicalSolar: true,
      integrator: "yoshida4",
      energyDrift: 0,
      lyapunovEst: 0,
      equilibriumTempK: 255,
      omegaM: 0.311,
      omegaL: 0.689,
      w0: -0.75,
      wa: -0.86,
      gwRipples: false,
      warpMode: false,
      warpBeta: 0.65,
      dropletView: "exterior",
      dropletScenario: "battle",
      photoidMode: "strike",
      dilationRsRatio: 0.35,
      photoidSpeedNines: 14,
      radioYear: 2026,
      selectedLandmark: null,
      dimMode: "slice4d",
      dimObject: "tesseract",
      sliceW: 0,
      flattenProgress: 0,
      pocketMassWithdrawnPct: 14,
      act10View: "calabi-yau",
      cccProgress: 0.68,
      calabiYauAlpha: 0.52,
    } satisfies PhysicsTruthTelemetryInput);
    expect(telemetry).toContain("v=(1−10⁻¹⁴)c");
    expect(telemetry).not.toContain("0.99999999c");
  });

  it("returns view-accurate Act 10 legends for Calabi-Yau, M4xCY6 Lattice, and Penrose CCC Aeons across RU/EN/ZH-CN", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const cy = getAct10LegendItems("calabi-yau", locale, UI_STRINGS[locale].act10Legend);
      const lat = getAct10LegendItems("compactification", locale, UI_STRINGS[locale].act10Legend);
      const ccc = getAct10LegendItems("ccc-aeons", locale, UI_STRINGS[locale].act10Legend);
      expect(cy).toEqual(UI_STRINGS[locale].act10Legend);
      expect(lat.join(" ")).toContain("CY₆");
      expect(lat.join(" ")).not.toContain("z₁⁵");
      expect(ccc.join(" ")).toContain("I⁺");
      expect(ccc.join(" ")).not.toContain("z₁⁵");
    }
  });
});
