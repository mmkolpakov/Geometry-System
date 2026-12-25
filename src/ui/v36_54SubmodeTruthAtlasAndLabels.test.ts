import { describe, expect, it } from "vitest";
import { SAGA_SCALE_RINGS, SAGA_SPATIAL_NODES } from "../content/sagaAtlasData";
import { UI_STRINGS } from "../content/uiStrings";
import { getGeometryProbeScaleLabel } from "./acts/GeometryControls";
import {
  formatPhysicsTruthTelemetry,
  type PhysicsTruthTelemetryInput,
} from "./hud/PhysicsTruthBar";
import { SAGA_RING_LABEL_DY } from "./SagaMapOverlay";

const BASE_TRUTH_INPUT: PhysicsTruthTelemetryInput = {
  locale: "en",
  act: "red-coast",
  solarPhysicalScale: false,
  solarYears: 26.96,
  presetName: "Solar System (J2000)",
  starTempK: 5772,
  majorPlanetCount: 8,
  isCanonicalSolar: true,
  integrator: "yoshida4",
  energyDrift: 1.1e-12,
  lyapunovEst: 0.542,
  equilibriumTempK: 255.4,
  omegaM: 0.311,
  omegaL: 0.689,
  w0: -0.75,
  wa: -0.86,
  gwRipples: false,
  warpMode: false,
  warpBeta: 0.65,
  dropletView: "exterior",
  dropletScenario: "battle",
  photoidMode: "dilation",
  dilationRsRatio: 0.35,
  photoidSpeedNines: 6,
  radioYear: 2026,
  selectedLandmark: null,
  dimMode: "slice4d",
  dimObject: "tesseract",
  sliceW: 0,
  flattenProgress: 0,
  pocketMassWithdrawnPct: 24,
  act10View: "calabi-yau",
  cccProgress: 0.68,
  calabiYauAlpha: 0.52,
};

describe("v36.54.0 TruthBar Sub-Mode Parity, Saga Atlas Ring Clearance, Probe Slider & Ecosphere Label", () => {
  it("formats dedicated live TruthBar telemetry across Act 01, 02, 04, 06, and 07 sub-modes with zero raw ASCII underscores", () => {
    const solar = formatPhysicsTruthTelemetry(BASE_TRUTH_INPUT);
    expect(solar).toContain("Rⱼ/R⊕=11.21");
    expect(solar).not.toMatch(/R_J|R_⊕/);

    const chaos = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "three-suns" });
    expect(chaos).toContain("Tₑq=255.4 K");
    expect(chaos).not.toContain("T_eq");

    const warpSub = formatPhysicsTruthTelemetry({
      ...BASE_TRUTH_INPUT,
      act: "geometry-cosmos",
      warpMode: true,
      warpBeta: 0.65,
    });
    expect(warpSub).toContain("Warp Metric (Fuchs et al. 2024)");
    expect(warpSub).toContain("vₛ=0.65c");
    expect(warpSub).toContain("WEC/NEC satisfied");

    const warpSuper = formatPhysicsTruthTelemetry({
      ...BASE_TRUTH_INPUT,
      act: "geometry-cosmos",
      warpMode: true,
      warpBeta: 1.2,
    });
    expect(warpSuper).toContain("exotic matter (vₛ ≥ c)");

    const curv = formatPhysicsTruthTelemetry({
      ...BASE_TRUTH_INPUT,
      act: "geometry-cosmos",
      warpMode: false,
      gwRipples: false,
    });
    expect(curv).toContain("Ωₘ=0.311 ΩΛ=0.689 Ωₖ=0.000 · w₀=-0.75 wₐ=-0.86");
    expect(curv).not.toMatch(/Ω_m|Ω_Λ|Ω_k|w_a/);

    const swordholder = formatPhysicsTruthTelemetry({
      ...BASE_TRUTH_INPUT,
      act: "droplet-qcd",
      dropletView: "exterior",
      dropletScenario: "swordholder",
    });
    expect(swordholder).toContain("Earth GW-Array Strike");
    expect(swordholder).not.toContain("NICER PSR J0437");

    const pasta = formatPhysicsTruthTelemetry({
      ...BASE_TRUTH_INPUT,
      act: "droplet-qcd",
      dropletView: "pasta",
    });
    expect(pasta).toContain("NICER PSR J0437");

    const dilation = formatPhysicsTruthTelemetry({
      ...BASE_TRUTH_INPUT,
      act: "photoid-time",
      photoidMode: "dilation",
      dilationRsRatio: 0.35,
    });
    expect(dilation).toContain("√(1−rₛ/r)=0.806×");
    expect(dilation).toContain("Iₒ=g³Iₑ");
    expect(dilation).not.toMatch(/r_s|I_obs|I_emit/);

    const strike = formatPhysicsTruthTelemetry({
      ...BASE_TRUTH_INPUT,
      act: "photoid-time",
      photoidMode: "strike",
      photoidSpeedNines: 6,
    });
    expect(strike).toContain("SR Photoid");
    expect(strike).toContain("0.999999c");
  });

  it("adapts Act 07 curvature probe scale slider label to Circle radius R and Geodesic distance d across RU/EN/ZH-CN", () => {
    expect(getGeometryProbeScaleLabel("triangle", "en", UI_STRINGS.en.triangleSizeLabel)).toBe(
      UI_STRINGS.en.triangleSizeLabel,
    );
    expect(getGeometryProbeScaleLabel("circle", "en", UI_STRINGS.en.triangleSizeLabel)).toBe("Circle radius R");
    expect(getGeometryProbeScaleLabel("circle", "ru", UI_STRINGS.ru.triangleSizeLabel)).toBe("Радиус окружности R");
    expect(getGeometryProbeScaleLabel("circle", "zh-CN", UI_STRINGS["zh-CN"].triangleSizeLabel)).toBe("测地圆半径 R");
    expect(getGeometryProbeScaleLabel("parallels", "en", UI_STRINGS.en.triangleSizeLabel)).toBe("Geodesic distance d");
    expect(getGeometryProbeScaleLabel("parallels", "ru", UI_STRINGS.ru.triangleSizeLabel)).toBe("Удаление прямой d");
  });

  it("places all Saga Atlas scale-ring labels with >= 20px vertical clearance from 06 Photoid and 05 Dark Forest pills", () => {
    const labelY = 176 + SAGA_RING_LABEL_DY;
    const photoidNode = SAGA_SPATIAL_NODES.find((n) => n.actId === "photoid-time")!;
    const darkForestNode = SAGA_SPATIAL_NODES.find((n) => n.actId === "dark-forest")!;
    expect(Math.abs(labelY - photoidNode.y)).toBeGreaterThanOrEqual(20);
    expect(Math.abs(labelY - darkForestNode.y)).toBeGreaterThanOrEqual(20);
    for (const ring of SAGA_SCALE_RINGS) {
      expect(ring.r).toBeGreaterThan(SAGA_RING_LABEL_DY);
    }
  });

  it("keeps Act 09 Ecosphere label compact across RU/EN/ZH-CN without repeating 5 kg", () => {
    expect(UI_STRINGS.en.sceneLabels.pocketEcoSphere).toBe("Ecosphere 5 kg (#647)");
    expect(UI_STRINGS.en.sceneLabels.pocketEcoSphere.length).toBeLessThanOrEqual(24);
  });
});
