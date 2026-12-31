// @ts-expect-error Vitest's Node runtime provides node:fs while the app tsconfig omits Node types.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BUILTIN_CLASSROOM_MISSIONS } from "../content/classroomMissions";
import { CANON_MANIFEST } from "../content/canonManifest";
import { SAGA_SCALE_RINGS, SAGA_SPATIAL_NODES } from "../content/sagaAtlasData";
import { UI_STRINGS } from "../content/uiStrings";
import {
  restoreSagaRailScroll,
  SAGA_RING_LABEL_DY,
  scrollChapterIntoRail,
  type SagaRailScrollState,
} from "./SagaMapOverlay";
import { formatEraCardChapterHeading } from "./hud/EraTitleCard";
import { estimateSilentCaptionDurationMs } from "./hud/TomokoNarratorPanel";
import { getGeometryProbeScaleLabel } from "./acts/GeometryControls";
import { getPocketCriticalityKey } from "./acts/PocketControls";
import {
  ACT10_COMPACT_VIEW_LABELS,
  getAct10LegendItems,
} from "./acts/RedemptionControls";
import { formatPhysicsTruthTelemetry, type PhysicsTruthTelemetryInput } from "./hud/PhysicsTruthBar";
import { ALPHA_CEN_AB_PRESET, SOLAR_SYSTEM_PRESET, TRAPPIST_1_PRESET } from "../data/starSystems";
import { defaultImporterRegistry } from "../domain/importers/registry";
import { computeSolarFlyDirection } from "../engine/cameraRig";
import { evaluateCCCStage, evaluatePocketMassLedger } from "../domain/sagaPhysics";
import { formatStarSystemSpanAu } from "./hud/CompactScaleReadout";
import hudInspectorSource from "./hud/HudInspector.tsx?raw";
import quietPostActionTraySource from "./hud/QuietPostActionTray.tsx?raw";
import redemptionControlsSource from "./acts/RedemptionControls.tsx?raw";
import sagaMapSource from "./SagaMapOverlay.tsx?raw";
import tomokoNarratorSource from "./hud/TomokoNarratorPanel.tsx?raw";
const stylesSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
import { ACT10_VIEW_IDS, parseObservatoryQuery } from "../state/observatoryStore";

const BASE_TRUTH_INPUT: PhysicsTruthTelemetryInput = {
  locale: "en", act: "red-coast", solarPhysicalScale: false, solarYears: 26.96,
  presetName: "Solar System (J2000)", starTempK: 5772, majorPlanetCount: 8,
  isCanonicalSolar: true, integrator: "yoshida4", energyDrift: 1.1e-12,
  lyapunovEst: 0.542, equilibriumTempK: 255.4, omegaM: 0.311, omegaL: 0.689,
  w0: -0.75, wa: -0.86, gwRipples: false, warpMode: false, warpBeta: 0.65,
  dropletView: "exterior", dropletScenario: "battle", photoidMode: "dilation",
  dilationRsRatio: 0.35, photoidSpeedNines: 6, radioYear: 2026,
  selectedLandmark: null, dimMode: "slice4d", dimObject: "tesseract", sliceW: 0,
  flattenProgress: 0, pocketMassWithdrawnPct: 24, act10View: "calabi-yau",
  cccProgress: 0.68, calabiYauAlpha: 0.52,
};

describe("UI contracts", () => {
  it("keeps classroom missions free of stale panel wording and raw ASCII delta-v", () => {
    const serialized = JSON.stringify(BUILTIN_CLASSROOM_MISSIONS);
    expect(serialized).not.toMatch(/левом пульте|левой панели|left panel|左侧栏/i);
    expect(serialized).not.toContain("Δv_x");
    expect(serialized).not.toContain("dv_x");
    expect(serialized).toContain("Δvₓ ≥ 0.005");
  });

  it("keeps live TruthBar solver branches numerically consistent", () => {
    const openLedger = evaluatePocketMassLedger(24);
    expect(openLedger.effectiveOmegaM).toBeCloseTo(0.9728, 3);
    expect(openLedger.recollapsePreserved).toBe(false);
    const ccc = evaluateCCCStage(0.68);
    expect(ccc.effectiveDimensions).toBe(3);
    expect(ccc.logEntropyS).toBeGreaterThan(100);
  });

  it("preserves science typography in hero copy across locales", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      expect(CANON_MANIFEST["dark-forest"].heroSuffix[locale]).toContain("130");
      expect(CANON_MANIFEST["dark-forest"].heroSuffix[locale]).not.toMatch(/18[ ,]657/);
    }
  });

  it("formats dedicated telemetry without raw ASCII math notation", () => {
    const solar = formatPhysicsTruthTelemetry(BASE_TRUTH_INPUT);
    expect(solar).toContain("Rⱼ/R⊕=11.21");
    expect(solar).not.toMatch(/R_J|R_⊕/);
    const warp = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "geometry-cosmos", warpMode: true });
    expect(warp).toContain("Warp Metric (Fuchs et al. 2024)");
    expect(warp).toContain("vₛ=0.65c");
    expect(warp).toContain("WEC/NEC satisfied");
    const superluminal = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "geometry-cosmos", warpMode: true, warpBeta: 1.2 });
    expect(superluminal).toContain("exotic matter (vₛ ≥ c)");
    const curv = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "geometry-cosmos", warpMode: false, gwRipples: false });
    expect(curv).toContain("Ωₘ=0.311 ΩΛ=0.689 Ωₖ=0.000 · w₀=-0.75 wₐ=-0.86");
    expect(curv).not.toMatch(/Ω_m|Ω_Λ|Ω_k|w_a/);
    const pasta = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "droplet-qcd", dropletView: "pasta" });
    expect(pasta).toContain("NICER PSR J0437");
    const dilation = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "photoid-time", dilationRsRatio: 0.35 });
    expect(dilation).toContain("√(1−rₛ/r)=0.806×");
    expect(dilation).toContain("Iₒ=g³Iₑ");
    expect(dilation).not.toMatch(/r_s|I_obs|I_emit/);
    const strike = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "photoid-time", photoidMode: "strike", photoidSpeedNines: 6 });
    expect(strike).toContain("SR Photoid");
    expect(strike).toContain("0.999999c");
    const physical = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, solarPhysicalScale: true });
    expect(physical).toContain("True 1:1 geometry · real orbits, radii & angles · visibility markers");
    expect(physical).not.toContain("Log distance compression");
    expect(physical).not.toMatch(/radii to scale|radii real/i);
    const physicalRu = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, locale: "ru", solarPhysicalScale: true });
    expect(physicalRu).not.toContain("радиусы реальны");
    const physicalZh = formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, locale: "zh-CN", solarPhysicalScale: true });
    expect(physicalZh).not.toContain("半径按比例");
  });

  it("maps geometry probe labels and keeps Saga ring clearances safe", () => {
    expect(getGeometryProbeScaleLabel("circle", "en", UI_STRINGS.en.triangleSizeLabel)).toBe("Circle radius R");
    expect(getGeometryProbeScaleLabel("circle", "ru", UI_STRINGS.ru.triangleSizeLabel)).toBe("Радиус окружности R");
    expect(getGeometryProbeScaleLabel("parallels", "en", UI_STRINGS.en.triangleSizeLabel)).toBe("Geodesic distance d");
    const labelY = 176 + SAGA_RING_LABEL_DY;
    for (const id of ["photoid-time", "dark-forest"]) {
      const node = SAGA_SPATIAL_NODES.find((n) => n.actId === id)!;
      expect(Math.abs(labelY - node.y)).toBeGreaterThanOrEqual(20);
    }
    for (const ring of SAGA_SCALE_RINGS) expect(ring.r).toBeGreaterThan(SAGA_RING_LABEL_DY);
    expect(UI_STRINGS.en.sceneLabels.pocketEcoSphere).toBe("Ecosphere 5 kg (#647)");
    expect(UI_STRINGS.en.sceneLabels.pocketEcoSphere.length).toBeLessThanOrEqual(24);
  });

  it("computes star-system spans, bunker framing, importer diagnostics, and era deep links", () => {
    expect(formatStarSystemSpanAu(SOLAR_SYSTEM_PRESET, false, "en", "AU")).toBe("0.4–170 AU");
    expect(formatStarSystemSpanAu(SOLAR_SYSTEM_PRESET, true, "en", "AU")).toBe("0.4–30 AU");
    expect(formatStarSystemSpanAu(TRAPPIST_1_PRESET, false, "en", "AU")).toBe("0.01–0.06 AU");
    expect(formatStarSystemSpanAu(ALPHA_CEN_AB_PRESET, false, "en", "AU")).toContain("AU");
    const jupiterPos = new THREE.Vector3(5.2, 0, 0);
    const bunkerPos = new THREE.Vector3(6.42, 0, 0);
    const dir = computeSolarFlyDirection(bunkerPos, "bunker", new THREE.Vector3());
    const viewRay = bunkerPos.clone().sub(bunkerPos.clone().addScaledVector(dir, 0.95)).normalize();
    expect(viewRay.dot(jupiterPos.clone().sub(bunkerPos).normalize())).toBeGreaterThan(0.5);
    expect(dir.length()).toBeCloseTo(1, 5);
    expect(defaultImporterRegistry.parseAuto("   ").errors[0]?.message).toContain("Input is empty");
    const bad = defaultImporterRegistry.parseAuto("not-a-valid-format");
    expect(bad.errors[0]?.message).toContain("StarSystemV1 JSON");
    expect(parseObservatoryQuery("?act=red-coast&era=bunker-era").selectedSolarBody).toBe("bunker-jupiter");
    expect(parseObservatoryQuery("?act=red-coast&era=crisis-deterrence").selectedSolarBody).toBe("space-elevator");
  });

  it("enforces mobile ergonomics in HudInspector and SagaMapOverlay", () => {
    expect(hudInspectorSource).toContain("max-h-[min(62dvh,460px)]");
    expect(hudInspectorSource).toContain("flex min-w-0 flex-nowrap items-center gap-1.5");
    expect(hudInspectorSource).toContain("grid w-full shrink-0 gap-1.5 pb-0.5 md:flex md:flex-wrap");
    expect(hudInspectorSource).toContain("grid-cols-3");
    expect(hudInspectorSource).toContain("min-h-[34px] min-w-0 items-center justify-center");
    for (const testId of [
      "observatory-inspector",
      "hud-collapse-button",
      "quick-story-beats",
      "inspector-replay-button",
      "hud-expand-button",
    ]) {
      expect(hudInspectorSource).toContain(`data-testid="${testId}"`);
    }
    expect(sagaMapSource).toMatch(/<kbd[\s\S]*?hidden[\s\S]*?md:inline-flex/);
    expect(sagaMapSource).toContain("line-clamp-2 text-[0.8125rem] leading-relaxed text-[#d7cfc0] md:line-clamp-none");
    expect(sagaMapSource).toContain("obs-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto");
  });

  it("restores SagaMap scroll position on desktop without clipping row 01 or calling scrollIntoView", () => {
    const scrollCalls: ScrollIntoViewOptions[] = [];
    const makeChapter = (offsetTop: number, offsetHeight = 58) => ({
      offsetTop,
      offsetHeight,
      scrollIntoView(options?: ScrollIntoViewOptions) {
        scrollCalls.push(options ?? {});
      },
    });
    const rail = { scrollTop: 48, clientHeight: 240, scrollHeight: 640 };

    // Row 01 ("red-coast") always resets to scrollTop = 0 even if stale scrollTop was set.
    expect(
      restoreSagaRailScroll({
        rail,
        activeChapterEl: makeChapter(8),
        activeActId: "red-coast",
        savedState: { actId: "red-coast", scrollTop: 48 },
        compact: true,
      }),
    ).toBe("scrolled");
    expect(rail.scrollTop).toBe(0);
    expect(scrollCalls).toHaveLength(0);

    // Early chapters that fit from the top (e.g. Act 02 / Act 03) also keep scrollTop = 0 so Row 01 is never clipped.
    rail.scrollTop = 36;
    expect(
      restoreSagaRailScroll({
        rail,
        activeChapterEl: makeChapter(72),
        activeActId: "three-suns",
        savedState: null,
        compact: true,
      }),
    ).toBe("scrolled");
    expect(rail.scrollTop).toBe(0);
    expect(scrollCalls).toHaveLength(0);

    // Late chapter (Act 10: redemption-time) computes bounded rail.scrollTop without invoking scrollIntoView.
    expect(
      restoreSagaRailScroll({
        rail,
        activeChapterEl: makeChapter(540),
        activeActId: "redemption-time",
        savedState: null,
      }),
    ).toBe("scrolled");
    expect(rail.scrollTop).toBe(400);
    expect(scrollCalls).toHaveLength(0);

    // Reopening on the same late act on desktop preserves the user's saved scroll offset.
    const savedOnAct10: SagaRailScrollState = {
      actId: "redemption-time",
      scrollTop: 312,
    };
    expect(
      restoreSagaRailScroll({
        rail,
        activeChapterEl: makeChapter(540),
        activeActId: "redemption-time",
        savedState: savedOnAct10,
        compact: false,
      }),
    ).toBe("restored");
    expect(rail.scrollTop).toBe(312);

    // On mobile (compact), stale savedState is NOT replayed; rail computes bounded scroll for the target.
    expect(
      restoreSagaRailScroll({
        rail,
        activeChapterEl: makeChapter(420),
        activeActId: "dimensions",
        savedState: { actId: "dimensions", scrollTop: 32 },
        compact: true,
      }),
    ).toBe("scrolled");
    expect(rail.scrollTop).toBe(329);

    // Nearest scroll brings out-of-view rows cleanly inside rail with top breathing pad.
    rail.scrollTop = 260;
    expect(scrollChapterIntoRail(rail, makeChapter(180), "nearest", false)).toBe(true);
    expect(rail.scrollTop).toBe(172);
    expect(scrollCalls).toHaveLength(0);

    // Source contracts: focusedAct syncs to currentAct, refs and mobile-tab restore are wired, zero scrollIntoView.
    expect(sagaMapSource).toContain("setFocusedActId(currentAct)");
    expect(sagaMapSource).toContain("savedScrollTopRef");
    expect(sagaMapSource).toContain("chapterButtonRefs.current[item.id] = el");
    expect(sagaMapSource).toContain("restoreSagaRailScroll");
    expect(sagaMapSource).toContain("}, [isOpen, currentAct, mobileTab]);");
    expect(sagaMapSource).toContain("overflow-hidden");
    expect(sagaMapSource).toContain("scroll-mt-2");
    expect(sagaMapSource).not.toContain("scrollIntoView({");
  });

  it("formats EraTitleCard chapter headings without duplicate suffixes across ru, en, and zh-CN", () => {
    expect(formatEraCardChapterHeading("ru", "01", "Красный берег")).toBe(
      "Глава 01 — Красный берег",
    );
    expect(formatEraCardChapterHeading("en", "01", "Red Coast")).toBe(
      "Chapter 01 — Red Coast",
    );
    expect(formatEraCardChapterHeading("zh-CN", "01", "红岸基地")).toBe(
      "第 01章 — 红岸基地",
    );
    expect(formatEraCardChapterHeading("ru", "04", "Капля")).not.toMatch(/04глава/i);
    expect(formatEraCardChapterHeading("en", "04", "Droplet")).not.toMatch(/04chapter/i);
  });

  it("derives Tomoko silent-mode lip-sync duration from caption length and skips depth re-triggers", () => {
    const shortRu = estimateSilentCaptionDurationMs("Привет.", "ru");
    const longRu = estimateSilentCaptionDurationMs(
      "До Проксимы Центавра, ближайшей звезды, ему идти больше четырёх лет. Это послание изменит историю обеих цивилизаций навсегда.",
      "ru",
    );
    const zh = estimateSilentCaptionDurationMs("这是三体文明与地球文明的第一次接触。", "zh-CN");
    expect(estimateSilentCaptionDurationMs("   ", "en")).toBe(0);
    expect(shortRu).toBe(2400);
    expect(longRu).toBeGreaterThan(shortRu);
    expect(longRu).toBeLessThanOrEqual(20_000);
    expect(zh).toBeGreaterThan(4000);
    expect(tomokoNarratorSource).toContain("estimateSilentCaptionDurationMs(spokenText, locale)");
    expect(tomokoNarratorSource).not.toContain("[act, depth, activeHintIdx, tomokoOpen, locale]");
  });

  it("prevents Chromium/Android scrollbar collision and fullbleed dialog scroll clipping in styles.css", () => {
    expect(stylesSource).toContain("@supports not selector(::-webkit-scrollbar)");
    expect(stylesSource).toContain(".obs-scroll { scrollbar-width: none; }");
    expect(stylesSource).toContain("overflow: clip;");
    expect(stylesSource).not.toContain("scrollbar-color: rgba(215, 173, 112, 0.34) transparent;");
  });

  it("keeps Act 10 RedemptionControls layout stable across all 3 views", () => {
    expect(redemptionControlsSource).toContain('colsClass="grid-cols-3"');
    expect(redemptionControlsSource).not.toContain("grid-cols-1 xl:grid-cols-3");
    expect(redemptionControlsSource).toContain('data-testid="act10-secondary-slot"');
    expect(redemptionControlsSource).toContain("min-h-[68px]");
    expect(redemptionControlsSource).toContain('data-testid="act10-legend-list"');
    expect(redemptionControlsSource).toContain("min-h-[104px]");

    for (const locale of ["ru", "en", "zh-CN"] as const) {
      for (const view of ACT10_VIEW_IDS) {
        const label = ACT10_COMPACT_VIEW_LABELS[locale][view];
        expect(label.trim().length).toBeGreaterThan(0);
        expect(label.length).toBeLessThanOrEqual(12);
        const legend = getAct10LegendItems(view, locale, UI_STRINGS[locale].act10Legend);
        expect(legend.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("only calls Ωtot near one almost critical", () => {
    expect(getPocketCriticalityKey(1.28)).toBe("closed");
    expect(getPocketCriticalityKey(0.98)).toBe("almost");
    expect(getPocketCriticalityKey(1.02)).toBe("almost");
    expect(getPocketCriticalityKey(1.01)).toBe("almost");
    expect(getPocketCriticalityKey(0.97)).toBe("open");
  });

  it("identifies the Fermat slice and localizes the billion-pocket comparison", () => {
    expect(formatPhysicsTruthTelemetry({ ...BASE_TRUTH_INPUT, act: "redemption-time", act10View: "compactification" })).toContain("Fermat g=6 slice");
    expect(redemptionControlsSource).not.toContain("CY₆");
    expect([UI_STRINGS.ru, UI_STRINGS.en, UI_STRINGS["zh-CN"]].map(ui => ui.pocketBillionPockets))
      .toEqual(["10⁹ карманов", "10⁹ pockets", "10⁹ 个小宇宙"]);
  });

  it("reserves height during lazy ActControls transitions in HudInspector", () => {
    expect(hudInspectorSource).toContain("useDeferredValue(currentAct.id)");
    expect(hudInspectorSource).toContain("actId={deferredActId}");
    expect(hudInspectorSource).toContain('data-testid="hud-controls-fallback"');
    expect(hudInspectorSource).toContain("min-h-[240px]");
    expect(hudInspectorSource).not.toContain("<Suspense fallback={null}>");
  });

  it("reserves stable height and line-clamp discipline in QuietPostActionTray live readout", () => {
    expect(quietPostActionTraySource).toContain('data-testid="quiet-consequence-readout"');
    expect(quietPostActionTraySource).toContain("min-h-[4.5rem]");
    expect(quietPostActionTraySource).toContain("sm:min-h-[4.75rem]");
    expect(quietPostActionTraySource).toContain("transition-opacity duration-200");
    expect(quietPostActionTraySource).toContain("line-clamp-2");
  });
});
