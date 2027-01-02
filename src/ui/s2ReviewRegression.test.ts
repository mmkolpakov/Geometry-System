import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import controlsManifest from "../data/controls-manifest.v1.json" with { type: "json" };
import { isManifestControlVisible, resolveManifestHint, resolveManifestStep } from "./acts/ManifestControls";
import { ManifestControls } from "./acts/ManifestControls";
import { measureAuRodScreenBounds, updateAuRod, buildAuRod } from "../engine/scenes/metrology/auRod";
import { useObservatoryStore } from "../state/observatoryStore";
import * as THREE from "three";
import primitiveSource from "./primitives/PlatformPrimitives.tsx?raw";
import solarTimelineSource from "./acts/SolarTimelinePanel.tsx?raw";
import { TRIPLE_PRESET_IDS } from "../domain/nbody3d";

const actSources: Record<string, string> = import.meta.glob(
  "./acts/*Controls.tsx",
  { eager: true, query: "?raw", import: "default" },
);
const uiSources: Record<string, string> = import.meta.glob(
  "./**/*.{ts,tsx}",
  { eager: true, query: "?raw", import: "default" },
);

describe("S2 review regressions", () => {
  it("keeps manifest step, hint, and progressive depth semantics stable", () => {
    expect(resolveManifestStep({ step: 1 }, { precision: 2 }, 0, 10)).toBe(1);
    expect(resolveManifestStep({}, { precision: 2 }, 0, 10)).toBe(0.01);
    expect(resolveManifestHint(undefined, "en")).toBeUndefined();
    expect(isManifestControlVisible("L1", "L3")).toBe(true);
    expect(isManifestControlVisible("L2", "L1")).toBe(false);
  });

  it("uses a distinct localized option label for every manifest option", () => {
    for (const act of Object.values(controlsManifest.acts)) {
      for (const control of act.controls ?? []) {
        const options = "options" in control && Array.isArray(control.options) ? control.options : [];
        const labels = options.map((option) => option.labelKey);
        expect(labels).not.toContain("controlsSectionTitle");
        expect(new Set(labels).size).toBe(labels.length);
      }
    }
  });

  it("guards native dialog close events from duplicate callbacks", () => {
    expect(primitiveSource).toContain("programmaticCloseRef");
    expect(primitiveSource).toContain("dialogWasOpenRef");
    expect(primitiveSource).not.toContain("onClose={onClose}");
  });

  it("keeps AU rod label sprite dimensions after repeated updates and resize", () => {
    const root = buildAuRod(false);
    const cameraPosition = new THREE.Vector3(0, 0, 5);
    const direction = new THREE.Vector3(0, 0, -1);
    updateAuRod(root, false, cameraPosition, direction, 1440, 900, 44);
    const project = (point: THREE.Vector3) => ({ x: point.x * 100 + 720, y: 450 - point.y * 100 });
    measureAuRodScreenBounds(root, project);
    updateAuRod(root, false, cameraPosition, direction, 390, 844, 44);
    const unit = root.getObjectByName("metrology:auRodLabel:unit") as THREE.Sprite;
    expect(unit.userData.pixelW).toBeGreaterThan(0);
    expect(unit.userData.pixelH).toBeGreaterThan(0);
    expect(unit.scale.x).toBeCloseTo(Number(unit.userData.pixelW) / Number(root.userData.rodWidthPx));
    expect(unit.scale.y).toBeCloseTo(Number(unit.userData.pixelH) / Number(root.userData.rodWidthPx));
  });

  it("does not leave manual JSX duplicates for manifest-bound controls", () => {
    const actFiles: Record<string, string> = {
      "red-coast": "RedCoastControls.tsx",
      "three-suns": "ThreeSunsControls.tsx",
      "surface-sky": "SurfaceSkyControls.tsx",
      "droplet-qcd": "DropletControls.tsx",
      "dark-forest": "DarkForestControls.tsx",
      "photoid-time": "PhotoidControls.tsx",
      "geometry-cosmos": "GeometryControls.tsx",
      dimensions: "DimensionsControls.tsx",
      "pocket-universe": "PocketControls.tsx",
      "redemption-time": "RedemptionControls.tsx",
    };
    for (const [act, file] of Object.entries(actFiles)) {
      const source = Object.entries(actSources).find(([path]) => path.endsWith(file))?.[1] ?? "";
      for (const control of controlsManifest.acts[act as keyof typeof controlsManifest.acts].controls ?? []) {
        const key = "key" in control ? control.key : undefined;
        if (typeof key !== "string") continue;
        expect(source).not.toMatch(new RegExp(`<SliderControl[\\s\\S]{0,500}value={${key}}`));
        expect(source).not.toMatch(new RegExp(`<SegmentedControl[\\s\\S]{0,500}value={${key}}`));
        for (const option of ("options" in control && Array.isArray(control.options) ? control.options : [])) {
          if (typeof option.testId === "string") expect(source).not.toContain(`data-testid="${option.testId}"`);
        }
      }
    }
  });

  it("keeps the production UI long-line budget at or below 77", () => {
    const count = Object.entries(uiSources)
      .filter(([path]) => !path.includes(".test.") && !path.endsWith(".d.ts"))
      .reduce((total, [, source]) => total + source.split(/\r?\n/).filter((line) => line.length > 180).length, 0);
    expect(count).toBeLessThanOrEqual(77);
  });

  it("keeps R2 manifest actions, depth visibility, and era ownership correct", () => {
    const three = controlsManifest.acts["three-suns"].controls;
    const preset = three.find((control) => "key" in control && control.key === "triplePreset");
    expect(preset?.storeAction).toBe("selectTriplePreset");
    expect(preset?.options?.map((option) => option.id)).toEqual([...TRIPLE_PRESET_IDS]);
    const perturbation = three.find((control) => "key" in control && control.key === "perturbationVx");
    expect(perturbation?.depth).toBe("L1");
    expect(perturbation?.max).toBe(0.05);
    const photoid = controlsManifest.acts["photoid-time"].controls;
    expect(photoid.find((control) => "key" in control && control.key === "photoidSpeedNines")?.when).toEqual({ key: "photoidMode", equals: "strike" });
    expect(photoid.find((control) => "key" in control && control.key === "dilationRsRatio")?.when).toEqual({ key: "photoidMode", equals: "dilation" });
    const dimensions = controlsManifest.acts.dimensions.controls;
    expect(dimensions.every((control) => control.depth === "L1")).toBe(true);
    expect(dimensions.find((control) => "key" in control && control.key === "dimObject")?.when).toEqual({ key: "dimMode", equals: "slice4d" });
    expect(dimensions.find((control) => "key" in control && control.key === "flattenProgress")?.when).toEqual({ key: "dimMode", equals: "flatten2d" });
    const redCoast = Object.entries(actSources).find(([path]) => path.endsWith("RedCoastControls.tsx"))?.[1] ?? "";
    expect(redCoast).not.toContain('data-testid="era-real-2026"');
    expect(solarTimelineSource).toContain("testId: `era-${id}`");
  });

  it("hides geometry curvature controls outside curvature mode", () => {
    const geometry = controlsManifest.acts["geometry-cosmos"].controls;
    for (const key of ["curvatureK", "geometryProbe"]) {
      const control = geometry.find((item) => "key" in item && item.key === key) as unknown as { when?: unknown } | undefined;
      expect(control?.when).toEqual([
        { key: "warpMode", equals: false },
        { key: "gwRipples", equals: false },
      ]);
    }
  });

  it("keeps Dimensions and Geometry manifest side effects from the legacy controls", () => {
    const dimensions = controlsManifest.acts.dimensions.controls;
    const dimObject = dimensions.find((control) => "key" in control && control.key === "dimObject");
    const options = "options" in (dimObject ?? {}) && Array.isArray(dimObject?.options) ? dimObject.options : [];
    const optionExtraPatch = (id: string) => (options.find((option) => option.id === id) as unknown as { extraPatch?: unknown } | undefined)?.extraPatch;
    expect(optionExtraPatch("hopf")).toEqual({ dimIsoclinic: true });
    for (const id of ["tesseract", "cell16", "cell24", "vault4d"]) {
      expect(optionExtraPatch(id)).toEqual({ dimIsoclinic: false });
    }
    expect(dimensions.find((control) => "key" in control && control.key === "flattenProgress")?.extraPatch).toEqual({ flattenAnimating: false });
    expect(controlsManifest.acts["geometry-cosmos"].controls.find((control) => "key" in control && control.key === "geometryProbe")?.depth).toBe("L1");
  });

  it("renders conditional controls from real store state", () => {
    const initial = useObservatoryStore.getState();
    const render = (patch: Partial<ReturnType<typeof useObservatoryStore.getState>>) => {
      useObservatoryStore.getState().patch(patch as never);
      return renderToStaticMarkup(createElement(ManifestControls, { actId: "geometry-cosmos", depth: "L1" }));
    };
    try {
      const curvature = render({ warpMode: false, gwRipples: false });
      expect(curvature).toContain('data-testid="manifest-curvature-k"');
      expect(curvature).toContain('data-testid="geom-probe-triangle"');
      expect(render({ gwRipples: true })).not.toContain('data-testid="manifest-curvature-k"');
      expect(render({ warpMode: true })).not.toContain('data-testid="geom-probe-triangle"');

      useObservatoryStore.setState({ photoidMode: "strike" });
      const strike = renderToStaticMarkup(createElement(ManifestControls, { actId: "photoid-time", depth: "L1" }));
      expect(strike).toContain('data-testid="manifest-photoid-speed"');
      expect(strike).not.toContain('data-testid="manifest-rs-ratio"');
      useObservatoryStore.setState({ photoidMode: "dilation" });
      const dilation = renderToStaticMarkup(createElement(ManifestControls, { actId: "photoid-time", depth: "L1" }));
      expect(dilation).not.toContain('data-testid="manifest-photoid-speed"');
      expect(dilation).toContain('data-testid="manifest-rs-ratio"');

      useObservatoryStore.setState({ dimMode: "slice4d" });
      const slice = renderToStaticMarkup(createElement(ManifestControls, { actId: "dimensions", depth: "L1" }));
      expect(slice).toContain('data-testid="manifest-dimObject-tesseract"');
      expect(slice).not.toContain('data-testid="manifest-flatten-progress"');
      useObservatoryStore.setState({ dimMode: "flatten2d" });
      const flatten = renderToStaticMarkup(createElement(ManifestControls, { actId: "dimensions", depth: "L1" }));
      expect(flatten).not.toContain('data-testid="manifest-dimObject-tesseract"');
      expect(flatten).toContain('data-testid="manifest-flatten-progress"');
    } finally {
      useObservatoryStore.setState(initial);
    }
  });
});
