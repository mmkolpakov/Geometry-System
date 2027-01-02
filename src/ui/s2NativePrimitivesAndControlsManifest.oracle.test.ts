import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { UI_STRINGS } from "../content/uiStrings";
import { ACT_ORDER } from "../state/observatoryStore";
import { PARAM_DEFINITIONS } from "../data/param-schema.v1";
import { useObservatoryStore } from "../state/observatoryStore";
import { getActCameraPreset } from "../data/sceneProfiles";
import * as auRodModule from "../engine/scenes/metrology/auRod";

const manifestSources: Record<string, string> = import.meta.glob(
  "../data/controls-manifest.v1.json",
  { eager: true, query: "?raw", import: "default" },
);
const platformPrimitiveSources: Record<string, string> = import.meta.glob(
  "./primitives/PlatformPrimitives.tsx",
  { eager: true, query: "?raw", import: "default" },
);
const legacyComponentSources: Record<string, string> = import.meta.glob(
  "./components/*.tsx",
  { eager: true, query: "?raw", import: "default" },
);
const appSources: Record<string, string> = import.meta.glob("../App.tsx", {
  eager: true,
  query: "?raw",
  import: "default",
});
const stylesSources: Record<string, string> = import.meta.glob("../styles.css", {
  eager: true,
  query: "?raw",
  import: "default",
});
const styleDirectorySources: Record<string, string> = import.meta.glob("../**/*.css", {
  eager: true,
  query: "?raw",
  import: "default",
});
const auRodSources: Record<string, string> = import.meta.glob(
  "../engine/scenes/metrology/auRod.ts",
  { eager: true, query: "?raw", import: "default" },
);
const auRodAllSourceFiles: Record<string, string> = import.meta.glob(
  "../engine/scenes/metrology/*.ts",
  { eager: true, query: "?raw", import: "default" },
);
const uiTypeScriptSources: Record<string, string> = {
  ...import.meta.glob("./**/*.ts", { eager: true, query: "?raw", import: "default" }),
  ...import.meta.glob("./**/*.tsx", { eager: true, query: "?raw", import: "default" }),
};
const allSrcSources: Record<string, string> = {
  ...import.meta.glob("../**/*.ts", { eager: true, query: "?raw", import: "default" }),
  ...import.meta.glob("../**/*.tsx", { eager: true, query: "?raw", import: "default" }),
};
const manifestControlSources: Record<string, string> = import.meta.glob(
  "./acts/ManifestControls.tsx",
  { eager: true, query: "?raw", import: "default" },
);
const actControlSources: Record<string, string> = import.meta.glob("./acts/*Controls.tsx", {
  eager: true,
  query: "?raw",
  import: "default",
});

const locales = ["ru", "en", "zh-CN"] as const;
const controlTypes = new Set(["slider", "segmented", "toggle", "action", "preset"]);
const depthLevels = new Set(["L1", "L2", "L3"]);
const stateKeys = new Set(Object.keys(useObservatoryStore.getState()));
const parameterKeys = new Set(Object.keys(PARAM_DEFINITIONS));
const allowedSrcDirectories = new Set([
  "content",
  "data",
  "domain",
  "engine",
  "hooks",
  "state",
  "ui",
  "workers",
]);
const BASELINE_ALL_SRC_LINES = 64822;
const BASELINE_UI_LONG_LINES = 72;
const MAX_UI_LONG_LINES = BASELINE_UI_LONG_LINES + 5;

type UnknownCallable = (...args: unknown[]) => unknown;
type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCallable(value: unknown): value is UnknownCallable {
  return typeof value === "function";
}

function isBounds(value: unknown): value is Bounds {
  return (
    isRecord(value) &&
    typeof value.minX === "number" &&
    typeof value.maxX === "number" &&
    typeof value.minY === "number" &&
    typeof value.maxY === "number"
  );
}

function resolvePath(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, segment) => {
    return isRecord(current) ? current[segment] : undefined;
  }, value);
}

function readStylesFile(): string {
  const processValue = (globalThis as Record<string, unknown>)["process"];
  if (!isRecord(processValue)) return "";
  const getBuiltinModule = processValue.getBuiltinModule;
  if (!isCallable(getBuiltinModule)) return "";
  const fsModule = getBuiltinModule("node:fs");
  if (!isRecord(fsModule)) return "";
  const readFileSync = fsModule.readFileSync;
  if (!isCallable(readFileSync)) return "";
  const source = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  return typeof source === "string" ? source : "";
}

function controlLabelKeys(control: Record<string, unknown>): Record<string, string> {
  const single = control.labelKey;
  if (typeof single === "string") {
    return Object.fromEntries(locales.map((locale) => [locale, single]));
  }
  const labels = control.labels;
  if (!isRecord(labels)) return {};
  return Object.fromEntries(
    locales.flatMap((locale) => {
      const key = labels[locale];
      return typeof key === "string" ? [[locale, key]] : [];
    }),
  );
}

function manifestActControls(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value) || !Array.isArray(value.controls)) return [];
  return value.controls.filter(isRecord);
}

function productionLineCount(sources: Record<string, string>): number {
  return Object.entries(sources)
    .filter(([path]) => !path.includes(".test.") && !path.endsWith(".d.ts"))
    .reduce((total, [, source]) => total + source.split(/\r?\n/).length, 0);
}

function productionLongLineCount(
  sources: Record<string, string>,
  pathPredicate: (path: string) => boolean,
): number {
  return Object.entries(sources)
    .filter(([path]) => pathPredicate(path) && !path.includes(".test.") && !path.endsWith(".d.ts"))
    .reduce(
      (total, [, source]) => total + source.split(/\r?\n/).filter((line) => line.length > 180).length,
      0,
    );
}

function isStrykerInstrumentation(): boolean {
  return (
    import.meta.url.includes(".stryker-tmp") ||
    Object.values(allSrcSources).some((source) => source.includes("strykerNS_"))
  );
}

describe("S2 frozen native primitives and controls-manifest oracle", () => {
  it("requires a complete typed controls manifest for all acts and locales", () => {
    const rawManifest = Object.values(manifestSources)[0] ?? "";
    expect(rawManifest, "src/data/controls-manifest.v1.json must exist").toBeTruthy();
    if (!rawManifest) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawManifest);
    } catch {
      throw new Error("controls-manifest.v1.json must contain valid JSON");
    }
    expect(isRecord(parsed)).toBe(true);
    if (!isRecord(parsed)) return;
    expect(parsed.schemaVersion ?? parsed.version).toBe("controls-manifest.v1");

    const acts = parsed.acts;
    expect(isRecord(acts)).toBe(true);
    if (!isRecord(acts)) return;

    for (const act of ACT_ORDER) {
      const controls = manifestActControls(acts[act]);
      expect(controls.length, `${act} must declare controls`).toBeGreaterThan(0);
      const actParameterKeys = Object.entries(PARAM_DEFINITIONS)
        .filter(
          ([, spec]) =>
            "act" in spec && Array.isArray(spec.act) && spec.act.includes(act),
        )
        .map(([key]) => key);
      const l1ParameterBindings = new Set<string>();

      for (const control of controls) {
        const type = control.type;
        const depth = control.depth;
        const binding =
          typeof control.key === "string"
            ? control.key
            : typeof control.param === "string"
              ? control.param
              : typeof control.action === "string"
                ? control.action
                : "";
        expect(controlTypes.has(String(type)), `${act} control type`).toBe(true);
        expect(depthLevels.has(String(depth)), `${act} control depth`).toBe(true);
        expect(binding.length, `${act} control binding`).toBeGreaterThan(0);
        expect(
          stateKeys.has(binding) || parameterKeys.has(binding),
          `${act} control binding ${binding} must be a state or parameter key`,
        ).toBe(true);
        if (depth === "L1" && actParameterKeys.includes(binding)) {
          l1ParameterBindings.add(binding);
        }

        const labelKeys = controlLabelKeys(control);
        expect(Object.keys(labelKeys).sort()).toEqual([...locales].sort());
        for (const locale of locales) {
          const label = resolvePath(UI_STRINGS[locale], labelKeys[locale] ?? "");
          expect(
            typeof label === "string" && label.trim().length > 0,
            `${act} ${locale} control label ${labelKeys[locale] ?? ""}`,
          ).toBe(true);
        }
      }

      if (actParameterKeys.length > 0) {
        expect(
          l1ParameterBindings.size,
          `${act} needs an L1 parameter control for the initial inspector`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it("centralizes native primitives and removes the legacy component wrappers", () => {
    const primitiveSource = Object.values(platformPrimitiveSources)[0] ?? "";
    expect(Object.keys(platformPrimitiveSources)).toHaveLength(1);
    expect(primitiveSource).toContain("<dialog");
    expect(primitiveSource).toContain("obs-touch-target");
    expect(primitiveSource).toMatch(/min-[wh]-\[44px\]|min-h-11|min-w-11/);
    expect(primitiveSource).not.toMatch(/0\.54|opacity-50/);

    const removedWrappers = [
      "ModalDialog.tsx",
      "SegmentedControl.tsx",
      "SliderControl.tsx",
      "AdvancedDetails.tsx",
      "CloseButton.tsx",
    ].filter((name) => Object.keys(legacyComponentSources).some((path) => path.endsWith(name)));
    expect(removedWrappers).toEqual([]);

  });

  it("keeps every TypeScript source under an approved src directory", () => {
    const unexpectedDirectories = Object.keys(allSrcSources)
      .map((path) => path.match(/^\.\.\/([^/]+)\//)?.[1])
      .filter(
        (directory): directory is string =>
          typeof directory === "string" && !allowedSrcDirectories.has(directory),
      );
    expect(unexpectedDirectories).toEqual([]);
  });

  it("requires ManifestControls to be rendered by at least eight act panels", () => {
    const manifestSource = Object.values(manifestControlSources)[0] ?? "";
    expect(Object.keys(manifestControlSources)).toHaveLength(1);
    expect(manifestSource).toBeTruthy();
    expect(manifestSource).not.toMatch(/useObservatoryStore\(\s*\)/);

    const renderedByActPanels = Object.entries(actControlSources).filter(
      ([path, source]) =>
        !path.endsWith("ManifestControls.tsx") && /<ManifestControls[\s/>]/.test(source),
    );
    expect(renderedByActPanels.length).toBeGreaterThanOrEqual(8);
  });

  it("keeps the inspector panel opaque while a slider is dragged", () => {
    const stylesSource = [
      readStylesFile(),
      ...Object.values(stylesSources),
      ...Object.values(styleDirectorySources),
    ].join("\n");
    const sliderDraggingRule =
      stylesSource.match(/\.obs-panel\[data-slider-dragging="true"\]\s*\{[^}]*\}/)?.[0] ?? "";
    expect(sliderDraggingRule).toBeTruthy();
    expect(sliderDraggingRule).not.toMatch(/54%/);
    expect(sliderDraggingRule).not.toMatch(
      /color-mix\([^)]*\s(?:[1-7]\d)%\s*,\s*transparent/i,
    );
  });

  it("uses View Transitions with deterministic reduced-motion and test-mode bypass", () => {
    const appSource = Object.values(appSources)[0] ?? "";
    expect(appSource).toBeTruthy();
    expect(appSource).toContain("startViewTransition");
    expect(appSource).toMatch(/prefers-reduced-motion/);
    expect(appSource).toContain("testMode");
    expect(appSource).not.toContain("cutCurtainPhase");
    expect(appSource).not.toMatch(/requestAnimationFrame\(\s*\(\)\s*=>\s*\{[\s\S]*requestAnimationFrame/);
    expect(appSource).not.toMatch(/setTimeout\([\s\S]*260/);
  });

  it("requires the AU rod canvas label helper and its dark backing plate", () => {
    const auRodSource = Object.values(auRodSources)[0] ?? "";
    const auRodAllSources = Object.values(auRodAllSourceFiles).join("\n");
    expect(auRodSource).toContain("buildAuRod");
    expect(auRodSource).toContain("updateAuRod");
    expect(auRodSource).toContain("measureAuRodScreenBounds");
    expect(auRodAllSources).toMatch(/fillRect|roundRect/);
    expect(auRodAllSources).toMatch(/fillStyle\s*=\s*["'`](?:#0|rgba?\(\s*0)/i);
    expect(auRodAllSources).toContain("fillText");
  });

  it("keeps the 1 AU rod and both labels inside the mobile viewport", () => {
    const buildAuRod = Object.entries(auRodModule).find(([name]) => name === "buildAuRod")?.[1];
    const updateAuRod = Object.entries(auRodModule).find(([name]) => name === "updateAuRod")?.[1];
    const measureAuRodScreenBounds = Object.entries(auRodModule).find(
      ([name]) => name === "measureAuRodScreenBounds",
    )?.[1];
    expect(isCallable(buildAuRod)).toBe(true);
    expect(isCallable(updateAuRod)).toBe(true);
    expect(isCallable(measureAuRodScreenBounds)).toBe(true);
    if (!isCallable(buildAuRod) || !isCallable(updateAuRod) || !isCallable(measureAuRodScreenBounds)) return;

    const cameraPreset = getActCameraPreset("red-coast");
    const camera = new THREE.PerspectiveCamera(
      cameraPreset.fov ?? 44,
      390 / 844,
      cameraPreset.near ?? 0.1,
      cameraPreset.far ?? 1000,
    );
    camera.position.fromArray(cameraPreset.pos);
    camera.lookAt(new THREE.Vector3().fromArray(cameraPreset.target));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    const rootValue = buildAuRod(false);
    expect(rootValue instanceof THREE.Object3D).toBe(true);
    if (!(rootValue instanceof THREE.Object3D)) return;
    const direction = camera.getWorldDirection(new THREE.Vector3());
    updateAuRod(
      rootValue,
      false,
      camera.position.clone(),
      direction,
      390,
      844,
      camera.fov,
    );
    const boundsValue = measureAuRodScreenBounds(rootValue, (point: unknown) => {
      if (!(point instanceof THREE.Vector3)) return { x: 0, y: 0 };
      const projected = point.clone().project(camera);
      return { x: (projected.x + 1) * 195, y: (1 - projected.y) * 422 };
    });
    expect(isBounds(boundsValue)).toBe(true);
    if (!isBounds(boundsValue)) return;
    expect(boundsValue.minX).toBeGreaterThanOrEqual(8);
    expect(boundsValue.maxX).toBeLessThanOrEqual(382);

    const userData: unknown = rootValue.userData;
    const labelBounds = isRecord(userData) ? userData.labelBounds : undefined;
    expect(isRecord(labelBounds)).toBe(true);
    if (!isRecord(labelBounds)) return;
    for (const id of ["zero", "unit"]) {
      const label = labelBounds[id];
      expect(isBounds(label), `${id} label screen bounds`).toBe(true);
      if (!isBounds(label)) continue;
      expect(label.minX, `${id} label left`).toBeGreaterThanOrEqual(8);
      expect(label.maxX, `${id} label right`).toBeLessThanOrEqual(382);
    }
  });

  it("moves the S2 control surface into the manifest and native primitive layer", () => {
    if (isStrykerInstrumentation()) return;
    const actLines = productionLineCount(
      Object.fromEntries(Object.entries(uiTypeScriptSources).filter(([path]) => path.includes("/acts/"))),
    );
    const allSrcLines = productionLineCount(allSrcSources);
    const uiLongLines = productionLongLineCount(
      allSrcSources,
      (path) => path.startsWith("../ui/"),
    );
    expect(actLines).toBeLessThanOrEqual(2250);
    expect(allSrcLines).toBeLessThanOrEqual(BASELINE_ALL_SRC_LINES - 1200);
    expect(uiLongLines).toBeLessThanOrEqual(MAX_UI_LONG_LINES);
  });
});
