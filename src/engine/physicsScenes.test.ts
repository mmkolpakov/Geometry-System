import { describe, expect, it } from "vitest";
import { solarEraForYears } from "../domain/constants";
import { writeHopfFibrationSegments } from "../domain/geometry4d";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import { makeTestContext } from "./sceneTestContext";
import { useObservatoryStore } from "../state/observatoryStore";
import type { ScreenLabel } from "./types";
import { BILLION_POCKET_ECOSPHERE_DELTA_OMEGA, evaluateFiveKgDeficit, evaluatePocketMassLedger, formatDeltaOmegaScientific, OBSERVABLE_UNIVERSE_MATTER_MASS_KG, POCKET_ECOSPHERE_MASS_KG } from "../domain/sagaPhysics";
import { UI_STRINGS } from "../content/uiStrings";
import { TOMOKO_ACT_GUIDES } from "../content/tomokoGuide";
import { formatPhotoidSpeedBeta, formatPhysicsTruthTelemetry, type PhysicsTruthTelemetryInput } from "../ui/hud/PhysicsTruthBar";
import { getAct10LegendItems } from "../ui/acts/RedemptionControls";
import * as THREE from "three";
import { aberrateDirection, blackDomainOptics, EARTH_THIRD_COSMIC_VELOCITY_KM_S, hapkeOppositionSurge, relativisticDopplerFactor, SPEED_OF_LIGHT_KM_S, warpOpticalBeta } from "../domain/relativisticOptics";
import { ATMO_MS_MAX_RADIANCE, ATMO_MS_SIZE, ATMO_TRANS_HEIGHT, ATMO_TRANS_WIDTH, computeTransmittanceRgb, EARTH_ATMO_PARAMS, generateHillaireAtmosphereLuts, rayHitsPlanet, raySphereExitDistanceKm, sampleAtmoLutRgba } from "../domain/atmosphereLut";
import { BUILTIN_CLASSROOM_MISSIONS } from "../content/classroomMissions";
import { type ObservatoryState } from "../state/observatoryStore";
import { QUIET_STORY_SCRIM_STYLE } from "../ui/hud/QuietStoryOverlay";
import { DimensionsScene } from "./scenes/DimensionsScene";
import { PocketUniverseScene } from "./scenes/PocketUniverseScene";
import { buildDoomsdayFleet, computeFleetStaggerOffset } from "./spacecraftModels";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { solarDate, solarYearsForCalendarYear } from "../domain/systems";
import { evaluatePastoralRidgeHeights } from "./scenes/PocketUniverseScene";

describe("physics scenes and kinematics", () => {
  it("maps canonical solar eras across the full timeline", () => {
    expect(solarEraForYears(26.952)).toBe("real-2026");
    expect(solarEraForYears(69.9)).toBe("real-2026");
    expect(solarEraForYears(70)).toBe("crisis-deterrence");
    expect(solarEraForYears(208.5)).toBe("crisis-deterrence");
    expect(solarEraForYears(270)).toBe("bunker-era");
    expect(solarEraForYears(368.5)).toBe("bunker-era");
  });

  it("writes finite non-zero Hopf fibers and preserves Photoid clock precision", () => {
    const out = new Float32Array(6 * 5 * 40 * 2 * 3);
    writeHopfFibrationSegments(
      { xw: 0.4, yz: 0.4, yw: 0, zw: 0, xy: 0, xz: 0 },
      out,
      6,
      5,
      40,
      0.92,
    );
    let max = 0;
    for (const value of out) {
      expect(Number.isFinite(value)).toBe(true);
      max = Math.max(max, Math.abs(value));
    }
    expect(max).toBeGreaterThan(0.5);

    const ctx = makeTestContext();
    const scene = new PhotoidTimeScene(ctx);
    const state = {
      ...useObservatoryStore.getState(),
      photoidMode: "dilation" as const,
      testMode: true,
      dilationRsRatio: 0.75,
    };
    scene.onEnter(ctx, state);
    const labels: ScreenLabel[] = [];
    scene.update(0, 0, state, ctx, labels);
    expect(labels.map((label) => label.subtext)).toEqual(["1.000×", "0.500×"]);
    const horizon = labels[1];
    labels.length = 0;
    state.dilationRsRatio = 0.35;
    scene.update(0.016, 0.016, state, ctx, labels);
    expect(labels[1]).toBe(horizon);
    expect(horizon.subtext).toBe("0.806×");
    scene.dispose(ctx);
  });

  it("keeps canonical matter ledger and trilingual saga continuity", () => {
    const eco = evaluateFiveKgDeficit(POCKET_ECOSPHERE_MASS_KG);
    expect(eco.ecosphereMassKg).toBe(5);
    expect(eco.observableUniverseMassKg).toBe(OBSERVABLE_UNIVERSE_MATTER_MASS_KG);
    expect(eco.deltaOmegaFraction).toBeCloseTo(5 / 1.5e53, 60);
    const ledger = evaluatePocketMassLedger(0);
    expect(ledger.ecosphereDeltaOmega).toBe(eco.deltaOmegaFraction);
    expect(formatDeltaOmegaScientific(ledger.ecosphereDeltaOmega, 2)).toBe("3.33×10⁻⁵³");
    expect(formatDeltaOmegaScientific(BILLION_POCKET_ECOSPHERE_DELTA_OMEGA, 2)).toBe("3.33×10⁻⁴⁴");
    expect(ledger.effectiveOmegaM).toBeCloseTo(1.28, 6);
    expect(ledger.recollapsePreserved).toBe(true);
    for (const loc of ["ru", "en", "zh-CN"] as const) {
      const labels = UI_STRINGS[loc].sceneLabels;
      expect(labels.naturalSelectionEscape.trim().length).toBeGreaterThan(6);
      expect(labels.blueSpaceTomb.trim().length).toBeGreaterThan(6);
      expect(labels.singerFoilVector.trim().length).toBeGreaterThan(6);
    }
  });

  it("threads canon hints across all supported locales", () => {
    expect(TOMOKO_ACT_GUIDES["surface-sky"].hints[1].tip.en).toContain("11D to 2D");
    expect(TOMOKO_ACT_GUIDES["droplet-qcd"].hints[0].tip.en).toContain("Battle of Darkness");
    expect(TOMOKO_ACT_GUIDES["geometry-cosmos"].hints[0].tip.en).toContain("16.7 km/s");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[0].tip.en).toContain("evaporating puddle");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[1].tip.en).toContain("Singer");
    expect(TOMOKO_ACT_GUIDES["surface-sky"].hints[1].tip.ru).toContain("11D");
    expect(TOMOKO_ACT_GUIDES["droplet-qcd"].hints[0].tip.ru).toContain("Битву во Тьме");
    expect(TOMOKO_ACT_GUIDES.dimensions.hints[1].tip["zh-CN"]).toContain("歌者");
  });

  it("formats relativistic Photoid telemetry and view legends without clamping", () => {
    expect(formatPhotoidSpeedBeta(4)).toBe("0.9999c");
    expect(formatPhotoidSpeedBeta(14)).toBe("(1−10⁻¹⁴)c");
    const input = {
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
    } satisfies PhysicsTruthTelemetryInput;
    expect(formatPhysicsTruthTelemetry(input)).toContain("v=(1−10⁻¹⁴)c");
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      expect(getAct10LegendItems("calabi-yau", locale, UI_STRINGS[locale].act10Legend)).toEqual(
        UI_STRINGS[locale].act10Legend,
      );
      expect(
        getAct10LegendItems("compactification", locale, UI_STRINGS[locale].act10Legend).join(" "),
      ).toMatch(/genus-6|рода 6|亏格6/);
      expect(
        getAct10LegendItems("ccc-aeons", locale, UI_STRINGS[locale].act10Legend).join(" "),
      ).toContain("I⁺");
    }
  });
});
describe("v33.33.0 AgX Filmic, Hapke Regolith BRDF, JWST PSF & Relativistic Optics", () => {
it("satisfies exact forward/inverse relativistic Doppler invariance", () => {
    const beta = 0.6;
    const gamma = 1 / Math.sqrt(1 - beta * beta);
    expect(relativisticDopplerFactor(1, beta)).toBeCloseTo(Math.sqrt((1 + beta) / (1 - beta)), 10);
    expect(relativisticDopplerFactor(-1, beta)).toBeCloseTo(Math.sqrt((1 - beta) / (1 + beta)), 10);
    expect(relativisticDopplerFactor(0, beta)).toBeCloseTo(gamma, 10);
    // Signed-beta symmetry: -beta inverts ahead/astern boost cleanly
    expect(relativisticDopplerFactor(1, -beta)).toBeCloseTo(relativisticDopplerFactor(-1, beta), 10);
    // Verify D_rest(cosTheta) == 1 / (gamma * (1 - beta * cosThetaPrime))
    const cosTheta = -0.4;
    const sinTheta = Math.sqrt(1 - cosTheta * cosTheta);
    const boosted = aberrateDirection([cosTheta, sinTheta, 0], [1, 0, 0], beta);
    const cosPrime = boosted[0];
    const dForward = relativisticDopplerFactor(cosTheta, beta);
    const dInverse = 1 / (gamma * (1 - beta * cosPrime));
    expect(dForward).toBeCloseTo(dInverse, 9);
    expect(warpOpticalBeta(false, 1.4)).toBe(0);
    expect(warpOpticalBeta(true, 1.5)).toBeLessThanOrEqual(0.92);
    expect(warpOpticalBeta(true, 0.5)).toBeCloseTo(0.44, 6);
  });
  it("computes Book III Black Domain refractive index and TIR escape cone at c_local = 16.7 km/s", () => {
    const bd = blackDomainOptics(EARTH_THIRD_COSMIC_VELOCITY_KM_S);
    expect(bd.refractiveIndexN).toBeCloseTo(SPEED_OF_LIGHT_KM_S / 16.7, 3);
    expect(bd.refractiveIndexN).toBeGreaterThan(17_900);
    expect(bd.criticalAngleDeg).toBeGreaterThan(0.003);
    expect(bd.criticalAngleDeg).toBeLessThan(0.0035);
    expect(bd.hemisphereEscapeFraction).toBeLessThan(2e-9);
    expect(bd.fullSphereEscapeFraction).toBeCloseTo(bd.hemisphereEscapeFraction * 0.5, 15);
  });
  it("models Hapke shadow-hiding opposition surge peaking at zero phase and decaying over 5-15 deg", () => {
    const zeroPhase = hapkeOppositionSurge(1.0);
    const deg5 = hapkeOppositionSurge(Math.cos((5 * Math.PI) / 180));
    const deg15 = hapkeOppositionSurge(Math.cos((15 * Math.PI) / 180));
    const deg90 = hapkeOppositionSurge(0.0);
    expect(zeroPhase).toBeCloseTo(0.62, 6);
    expect(deg5).toBeLessThan(zeroPhase);
    expect(deg15).toBeLessThan(zeroPhase * 0.5);
    expect(deg90).toBeLessThan(deg15);
    expect(hapkeOppositionSurge(-1.0)).toBeGreaterThanOrEqual(0);
  });
});
function expectFiniteInstanceMatrices_2(meshes: readonly THREE.InstancedMesh[]): void {
  const matrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix);
      expect(matrix.elements.every(Number.isFinite)).toBe(true);
    }
  }
}
describe("v36.5.0 production hardening matrix", () => {
  it("builds finite fleet matrices, handles ranks=1 safely, and produces non-uniform stagger offsets", () => {
    const singleRank = computeFleetStaggerOffset(0, 1, 7);
    expect(Number.isFinite(singleRank.dx)).toBe(true);
    expect(Number.isFinite(singleRank.dy)).toBe(true);
    expect(Number.isFinite(singleRank.dz)).toBe(true);
    const offsets = Array.from({ length: 12 }, (_, idx) =>
      computeFleetStaggerOffset(idx, 26, idx + 1),
    );
    const uniqueDx = new Set(offsets.map((o) => o.dx.toFixed(5)));
    expect(uniqueDx.size).toBeGreaterThan(8);
    const fleet = buildDoomsdayFleet(null, null);
    const hulls = [
      fleet.fleetHulls,
      fleet.farHulls,
      fleet.carrierHulls,
      fleet.frigateHulls,
    ];
    expect(hulls.map((mesh) => mesh.count)).toEqual([140, 180, 90, 110]);
    expectFiniteInstanceMatrices_2(hulls);
  });
  it("rotates the mounted Pluto memorial while dimPlaying=true (3D and flattened) and pauses cleanly", async () => {
    const ctx = makeTestContext();
    const scene = new DimensionsScene(ctx);
    await Promise.resolve();
    const privateScene = scene as unknown as {
      flattenPlanets: Array<{
        museumHalo: THREE.Mesh | null;
        vault: THREE.Group | null;
      }>;
    };
    const pluto = privateScene.flattenPlanets.at(-1);
    expect(pluto?.museumHalo).toBeInstanceOf(THREE.Mesh);
    expect(pluto?.vault).toBeInstanceOf(THREE.Group);
    const vault = pluto!.vault!;
    const halo = pluto!.museumHalo!;
    const beforeVault = 2 * Math.PI - 0.01;
    const beforeHalo = 2 * Math.PI - 0.02;
    vault.rotation.y = beforeVault;
    halo.rotation.y = beforeHalo;
    // 1) Uncollapsed 3D (flattenProgress = 0): full rate 0.45 rad/s, wrapped in [0, 2pi)
    const state3d: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "dimensions",
      dimMode: "flatten2d",
      dimPlaying: true,
      testMode: true,
      flattenAnimating: false,
      flattenProgress: 0,
    };
    scene.update(0.5, 1, state3d, ctx, []);
    expect(vault.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(beforeVault + 0.5 * 0.45, Math.PI * 2),
    );
    expect(halo.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(beforeHalo + 0.5 * 0.45, Math.PI * 2),
    );
    expect(vault.rotation.y).toBeGreaterThanOrEqual(0);
    expect(vault.rotation.y).toBeLessThan(2 * Math.PI);
    // 2) Settled flattened 2D (flattenProgress = 1): damped rate 0.45 * (1 - 0.55) = 0.2025 rad/s
    const midVault = vault.rotation.y;
    const midHalo = halo.rotation.y;
    scene.update(0.5, 2, { ...state3d, flattenProgress: 1 }, ctx, []);
    expect(vault.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(midVault + 0.5 * 0.45 * 0.45, Math.PI * 2),
    );
    expect(halo.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(midHalo + 0.5 * 0.45 * 0.45, Math.PI * 2),
    );
    // 3) Global Pause (dimPlaying = false): memorial rotation freezes cleanly
    const pausedVault = vault.rotation.y;
    const pausedHalo = halo.rotation.y;
    scene.update(0.5, 3, { ...state3d, dimPlaying: false, flattenProgress: 1 }, ctx, []);
    expect(vault.rotation.y).toBe(pausedVault);
    expect(halo.rotation.y).toBe(pausedHalo);
  });
  it("keeps Act 09 grass inside the sanctuary and cools ecosphere emissive glow on heat death", () => {
    const ctx = makeTestContext();
    const scene = new PocketUniverseScene(ctx);
    const priv = scene as unknown as {
      grassInstanced: THREE.InstancedMesh;
      ecoWaterMat: THREE.MeshPhysicalMaterial;
      ecoMeniscusMat: THREE.MeshPhysicalMaterial;
    };
    const matrix = new THREE.Matrix4();
    for (let index = 0; index < priv.grassInstanced.count; index++) {
      priv.grassInstanced.getMatrixAt(index, matrix);
      const position = new THREE.Vector3().setFromMatrixPosition(matrix);
      expect(Math.hypot(position.x, position.z)).toBeLessThanOrEqual(1.24);
    }
    const baseState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "pocket-universe",
      wormholeView: "portal3d",
      testMode: true,
    };
    scene.update(0.016, 1, { ...baseState, pocketMassWithdrawnPct: 0 }, ctx, []);
    const warmWater = priv.ecoWaterMat.emissiveIntensity;
    const warmMeniscus = priv.ecoMeniscusMat.emissiveIntensity;
    scene.update(0.016, 2, { ...baseState, pocketMassWithdrawnPct: 100 }, ctx, []);
    expect(priv.ecoWaterMat.emissiveIntensity).toBeLessThan(warmWater);
    expect(priv.ecoMeniscusMat.emissiveIntensity).toBeLessThan(warmMeniscus);
  });
  it("ships consistent trilingual light-pulse, present-era, reference-epoch, and mission copy", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const strings = UI_STRINGS[locale];
      expect(strings.lightPulse).toContain("(v = c)");
      expect(strings.sceneLabels.lightWaveFront).toContain("(v = c)");
      expect(strings.solarEras["real-2026"].short).not.toMatch(/2026/);
      expect(strings.solarEras["real-2026"].badge).toMatch(/JPL.*NORAD|NORAD.*JPL/);
      expect(strings.solarEras["real-2026"].badge).toMatch(/2026/);
    }
    expect(UI_STRINGS.en.solarEras["crisis-deterrence"].badge).toContain("Books I–II");
    expect(BUILTIN_CLASSROOM_MISSIONS[0].steps[0].hint["zh-CN"]).toContain(
      UI_STRINGS["zh-CN"].lightPulse,
    );
  });
  it("feathers the quiet story scrim radially to full transparency inside its frame", () => {
    expect(QUIET_STORY_SCRIM_STYLE.background).toMatch(/^radial-gradient\(/);
    expect(QUIET_STORY_SCRIM_STYLE.background).toContain("var(--color-canvas)");
    expect(QUIET_STORY_SCRIM_STYLE.background).toContain("transparent 94%");
  });
});
describe("v36.8.0 scene and epoch parity", () => {
  it("projects the portal labels directly above the orb and gate", () => {
    const ctx = makeTestContext();
    const camera = new THREE.PerspectiveCamera(45, 1280 / 720, 0.01, 100);
    camera.position.set(0, 0.38, 2.4);
    camera.updateMatrixWorld();
    ctx.getCameraPosition = (out) => out.copy(camera.position);
    ctx.projectToScreen = (pos) => {
      const p = pos.clone().project(camera);
      return { x: 640 * (1 + p.x), y: 360 * (1 - p.y), visible: Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1 };
    };
    const scene = new PocketUniverseScene(ctx);
    const labels: ScreenLabel[] = [];
    try {
      const state = {
        ...useObservatoryStore.getState(),
        act: "pocket-universe",
        wormholeView: "portal3d",
        testMode: true,
      } as const;
      scene.update(0, 1, state, ctx, labels);
      const next: ScreenLabel[] = [];
      scene.update(0.016, 1.016, state, ctx, next);
      for (const [id, object] of [
        ["pocket-eco-sphere", scene["ecoGroup"]],
        ["pocket-throat", scene["portalApertureMesh"]],
      ] as const) {
        const anchor = ctx.projectToScreen(object.getWorldPosition(new THREE.Vector3()));
        const label = labels.find((item) => item.id === id)!;
        expect(next.find((item) => item.id === id)).toBe(label);
        expect(label.visible).toBe(true);
        expect(Math.abs(label.x - anchor.x)).toBeLessThan(25);
        expect(label.y).toBeLessThan(anchor.y);
      }
    } finally {
      scene.dispose(ctx);
    }
  });
  it("keeps both alpine layers finite and continuous at the azimuth seam", () => {
    const samples = Array.from({ length: 721 }, (_, i) => evaluatePastoralRidgeHeights((i - 360) * Math.PI / 360));
    expect(samples[0]).toEqual(samples[720]);
    for (const [layer, minimum] of [["farHeight", 0.08], ["nearHeight", 0.045]] as const) {
      const heights = samples.map((sample) => sample[layer]);
      expect(heights.every(Number.isFinite)).toBe(true);
      expect(Math.max(...heights)).toBeGreaterThanOrEqual(minimum);
    }
  });
  it("agrees with the real-2026 UTC epoch", () => {
    for (let year = 2000; year <= 2420; year++) {
      expect(solarDate(solarYearsForCalendarYear(year)).getUTCFullYear()).toBe(year);
    }
    expect(solarYearsForCalendarYear(2026)).toBe(SOLAR_ERA_DEFAULT_YEARS["real-2026"]);
    const date = solarDate(SOLAR_ERA_DEFAULT_YEARS["real-2026"]);
    expect(date.getUTCFullYear()).toBe(2026);
    expect(date.toISOString().slice(0, 10)).toBe("2026-12-14");
  });
});
describe("v33.37.0 Graphics Breakthrough II — Hillaire Atmosphere LUT, Local Specular & God Rays", () => {
  it("integrates physically monotonic Hillaire (2020) spherical-shell transmittance & multi-scattering LUTs", () => {
    const luts = generateHillaireAtmosphereLuts(EARTH_ATMO_PARAMS, 64, 32, 32);
    expect(luts.transmittanceRgba).toHaveLength(64 * 32 * 4);
    expect(luts.multiScatterRgba).toHaveLength(32 * 32 * 4);
    // Ray-sphere geometry sanity checks
    expect(raySphereExitDistanceKm(6360.01, 1.0, 6460.0)).toBeCloseTo(99.99, 1);
    expect(raySphereExitDistanceKm(6360.01, 0.0, 6460.0)).toBeGreaterThan(1100);
    expect(rayHitsPlanet(6370, -0.5, 6360)).toBe(true);
    expect(rayHitsPlanet(6370, 0.2, 6360)).toBe(false);
    // Zenith vs Horizon Rayleigh spectral extinction (blue attenuates far stronger than red)
    const zenithT = computeTransmittanceRgb(6360.1, 1.0);
    const horizonT = computeTransmittanceRgb(6360.1, 0.02);
    expect(zenithT[0]).toBeGreaterThan(zenithT[2]); // T_R > T_B at zenith
    expect(zenithT[2]).toBeGreaterThan(horizonT[2]); // Zenith clearer than horizon
    expect(horizonT[0]).toBeGreaterThan(horizonT[2] * 3.0); // Sunset reddens strongly near horizon
    // LUT sampling matches analytical integration closely and stays strictly bounded in [0, 1]
    const lutZen = sampleAtmoLutRgba(luts.transmittanceRgba, 64, 32, 1.0, 0.0);
    const lutHor = sampleAtmoLutRgba(luts.transmittanceRgba, 64, 32, 0.02, 0.0);
    expect(Math.abs(lutZen[0] - zenithT[0])).toBeLessThan(0.02);
    expect(Math.abs(lutZen[2] - zenithT[2])).toBeLessThan(0.02);
    expect(lutZen[2]).toBeGreaterThan(lutHor[2]);
    // Multi-scattering LUT (sqrt-companded RGBA8): strictly finite, rich per-channel precision (>= 32 codes), non-zero R/G/B in twilight
    const msNoon = sampleAtmoLutRgba(luts.multiScatterRgba, 32, 32, 0.9, 0.02, ATMO_MS_MAX_RADIANCE, true);
    const msTwil = sampleAtmoLutRgba(luts.multiScatterRgba, 32, 32, 0.02, 0.02, ATMO_MS_MAX_RADIANCE, true);
    for (const c of [...msNoon, ...msTwil]) {
      expect(Number.isFinite(c)).toBe(true);
      expect(c).toBeGreaterThan(0);
      expect(c).toBeLessThanOrEqual(ATMO_MS_MAX_RADIANCE);
    }
    expect(msNoon[2]).toBeGreaterThan(msTwil[2]);
    expect(msNoon[2]).toBeGreaterThan(0.015);
    expect(msTwil[0]).toBeGreaterThan(0); // red channel survives twilight with sqrt companding!
    // Ground-albedo multi-scattering bounce (Hillaire 2020 §5.5.2) strictly raises near-surface MS radiance
    const zeroAlbedoLuts = generateHillaireAtmosphereLuts(
      { ...EARTH_ATMO_PARAMS, groundAlbedo: 0.0 },
      ATMO_TRANS_WIDTH,
      ATMO_TRANS_HEIGHT,
      ATMO_MS_SIZE,
    );
    const msNoonZeroAlbedo = sampleAtmoLutRgba(
      zeroAlbedoLuts.multiScatterRgba,
      ATMO_MS_SIZE,
      ATMO_MS_SIZE,
      0.9,
      0.02,
      ATMO_MS_MAX_RADIANCE,
      true,
    );
    expect(msNoon[0]).toBeGreaterThan(msNoonZeroAlbedo[0]);
    expect(msNoon[2]).toBeGreaterThan(msNoonZeroAlbedo[2]);
    // Verify full 8-bit dynamic range utilization (>= 32 distinct codes per R/G/B channel across 32x32 MS LUT)
    for (let ch = 0; ch < 3; ch++) {
      const codes = new Set<number>();
      for (let i = 0; i < 32 * 32; i++) codes.add(luts.multiScatterRgba[i * 4 + ch]);
      expect(codes.size, `MS LUT channel ${ch} distinct codes`).toBeGreaterThanOrEqual(32);
    }
  });
});
