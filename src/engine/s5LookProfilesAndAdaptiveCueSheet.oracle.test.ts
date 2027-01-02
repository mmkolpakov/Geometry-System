import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ACT_MANIFEST } from "../content/acts.manifest";
import { THEME_MOTIFS } from "./audio/motifs";
import {
  ACT_ORDER,
  AUDIO_THEME_IDS,
  useObservatoryStore,
  type ObservatoryState,
} from "../state/observatoryStore";

const allSrcSources: Record<string, string> = {
  ...import.meta.glob("../**/*.ts", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
  ...import.meta.glob("../**/*.tsx", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
};

const contentSources: Record<string, string> = import.meta.glob(
  "../content/*.ts",
  { eager: true, query: "?raw", import: "default" },
);
const contentJsonSources: Record<string, string> = import.meta.glob(
  "../data/*.json",
  { eager: true, query: "?raw", import: "default" },
);
const lookProfileSources: Record<string, string> = {
  ...import.meta.glob("../data/lookProfiles.ts", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
  ...import.meta.glob("../data/sceneProfiles.ts", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
};
const lookProfileModules: Record<string, unknown> = {
  ...import.meta.glob("../data/lookProfiles.ts", { eager: true }),
  ...import.meta.glob("../data/sceneProfiles.ts", { eager: true }),
};
const cueSheetSources: Record<string, string> = import.meta.glob(
  "../data/cueSheet.v1.json",
  { eager: true, query: "?raw", import: "default" },
);
const motifsSources: Record<string, string> = import.meta.glob(
  "./audio/motifs.ts",
  { eager: true, query: "?raw", import: "default" },
);
const cosmicAudioSources: Record<string, string> = import.meta.glob(
  "./cosmicAudio.ts",
  { eager: true, query: "?raw", import: "default" },
);
const audioSyncSources: Record<string, string> = import.meta.glob(
  "./audioSync.ts",
  { eager: true, query: "?raw", import: "default" },
);
const motifsModules: Record<string, unknown> = import.meta.glob(
  "./audio/motifs.ts",
  { eager: true },
);
const audioSyncModules: Record<string, unknown> = import.meta.glob(
  "./audioSync.ts",
  { eager: true },
);
const actsModules: Record<string, unknown> = import.meta.glob(
  "../content/acts.ts",
  { eager: true },
);
const canonManifestModules: Record<string, unknown> = import.meta.glob(
  "../content/canonManifest.ts",
  { eager: true },
);
const tomokoModules: Record<string, unknown> = import.meta.glob(
  "../content/tomokoGuide.ts",
  { eager: true },
);
const canonRealityModules: Record<string, unknown> = import.meta.glob(
  "../content/canonVsReality.ts",
  { eager: true },
);
const actMetaModules: Record<string, unknown> = import.meta.glob(
  "../content/actMeta.ts",
  { eager: true },
);
const actsManifestSources: Record<string, string> = import.meta.glob(
  "../content/acts.manifest.ts",
  { eager: true, query: "?raw", import: "default" },
);
const sceneContractSources: Record<string, string> = import.meta.glob(
  "../content/sceneContracts.ts",
  { eager: true, query: "?raw", import: "default" },
);
const auditMatrixSources: Record<string, string> = import.meta.glob(
  "../../scripts/audit-matrix.mjs",
  { eager: true, query: "?raw", import: "default" },
);
const validateAssetsSources: Record<string, string> = import.meta.glob(
  "../../scripts/validate-assets.mjs",
  { eager: true, query: "?raw", import: "default" },
);

const BASELINE_ALL_SRC_LINES = 61_382;
const BASELINE_MULTI_STATEMENT_LINES = 127;
const BASELINE_ALL_SRC_LONG_LINES = 297;
const BASELINE_CONTENT_TS_LINES = 3_647;
const MAX_CONTENT_TS_LINES = 1_850;
const ALLOWED_SRC_DIRECTORIES = new Set([
  "content",
  "data",
  "domain",
  "engine",
  "hooks",
  "state",
  "ui",
  "workers",
]);
const LOCALE_KEYS = ["ru", "en", "zh-CN"] as const;
const JSON_IMPORT_WITH_ATTRIBUTE =
  /from\s+["'][^"']+\.json["']\s+with\s*\{\s*type\s*:\s*["']json["']\s*\}/;

type UnknownRecord = Record<string, unknown>;
type UnknownCallable = (...args: unknown[]) => unknown;

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCallable(value: unknown): value is UnknownCallable {
  return typeof value === "function";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isProductionPath(path: string): boolean {
  return !path.includes(".test.") && !path.endsWith(".d.ts");
}

function productionEntries(
  sources: Record<string, string>,
): [string, string][] {
  return Object.entries(sources).filter(([path]) => isProductionPath(path));
}

function productionLineCount(sources: Record<string, string>): number {
  return productionEntries(sources).reduce(
    (total, [, source]) => total + source.split(/\r?\n/).length,
    0,
  );
}

function productionLongLineCount(sources: Record<string, string>): number {
  return productionEntries(sources).reduce(
    (total, [, source]) =>
      total + source.split(/\r?\n/).filter((line) => line.length > 180).length,
    0,
  );
}

function isStrykerInstrumentation(): boolean {
  const strykerMarker = ["stryker", "NS_"].join("");
  return (
    import.meta.url.includes(".stryker-tmp") ||
    productionEntries(allSrcSources).some(([, source]) =>
      source.includes(strykerMarker),
    )
  );
}

function replaceLexicalNoise(match: string): string {
  return match.replace(/[^\r\n]/g, " ");
}

function stripCommentsAndStringLiterals(source: string): string {
  return source.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g,
    replaceLexicalNoise,
  );
}

function isIdentifierCharacter(value: string | undefined): boolean {
  return value !== undefined && /[A-Za-z0-9_$]/.test(value);
}

function stripForHeaders(source: string): string {
  const chars = source.split("");
  for (let index = 0; index < chars.length; index++) {
    if (
      !source.startsWith("for", index) ||
      isIdentifierCharacter(chars[index - 1]) ||
      isIdentifierCharacter(chars[index + 3])
    ) {
      continue;
    }
    let cursor = index + 3;
    while (cursor < chars.length && /\s/.test(chars[cursor] ?? "")) cursor++;
    if (chars[cursor] !== "(") continue;
    let depth = 0;
    let end = cursor;
    for (; end < chars.length; end++) {
      if (chars[end] === "(") depth++;
      if (chars[end] === ")") {
        depth--;
        if (depth === 0) {
          end++;
          break;
        }
      }
    }
    for (let position = index; position < end; position++) {
      if (chars[position] !== "\r" && chars[position] !== "\n") {
        chars[position] = " ";
      }
    }
    index = end - 1;
  }
  return chars.join("");
}

function multiStatementLineCount(sources: Record<string, string>): number {
  return productionEntries(sources).reduce((total, [, source]) => {
    const stripped = stripForHeaders(stripCommentsAndStringLiterals(source));
    return (
      total +
      stripped
        .split(/\r?\n/)
        .filter((line) => (line.match(/;/g) ?? []).length >= 2).length
    );
  }, 0);
}

function minifiedImportExportViolations(
  sources: Record<string, string>,
): string[] {
  return productionEntries(sources)
    .filter(([, source]) => /(?:^|\s)(?:import|export)\{/m.test(source))
    .map(([path]) => path);
}

function sourceValue(sources: Record<string, string>, suffix: string): string {
  return Object.entries(sources).find(([path]) => path.endsWith(suffix))?.[1] ?? "";
}

function parseJson(raw: string): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function jsonAsset(
  matcher: (path: string) => boolean,
): { path: string; raw: string; value: unknown } | null {
  const entry = Object.entries(contentJsonSources).find(([path]) => matcher(path));
  if (!entry) return null;
  const [path, raw] = entry;
  return { path, raw, value: parseJson(raw) };
}

function moduleNamespace(
  modules: Record<string, unknown>,
): UnknownRecord | null {
  const value = Object.values(modules)[0];
  return isRecord(value) ? value : null;
}

function namedExport(
  modules: Record<string, unknown>,
  name: string,
): unknown {
  const namespace = moduleNamespace(modules);
  return namespace?.[name];
}

function pathValue(value: unknown, path: readonly string[]): unknown {
  let current = value;
  for (const segment of path) {
    if (!isRecord(current)) return undefined;
    current = current[segment];
  }
  return current;
}

function firstNumber(
  value: unknown,
  paths: readonly (readonly string[])[],
): number | undefined {
  for (const path of paths) {
    const candidate = pathValue(value, path);
    if (isFiniteNumber(candidate)) return candidate;
  }
  return undefined;
}

function firstRecord(
  value: unknown,
  paths: readonly (readonly string[])[],
): UnknownRecord | undefined {
  for (const path of paths) {
    const candidate = pathValue(value, path);
    if (isRecord(candidate)) return candidate;
  }
  return undefined;
}

function firstArray(
  value: unknown,
  paths: readonly (readonly string[])[],
): unknown[] | undefined {
  for (const path of paths) {
    const candidate = pathValue(value, path);
    if (Array.isArray(candidate)) return candidate;
    if (isRecord(candidate)) return Object.values(candidate);
  }
  return undefined;
}

function collectLocaleStrings(value: unknown, output: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectLocaleStrings(item, output);
    return;
  }
  if (!isRecord(value)) return;
  for (const locale of LOCALE_KEYS) {
    const localized = value[locale];
    if (typeof localized === "string") output.add(localized);
  }
  for (const item of Object.values(value)) collectLocaleStrings(item, output);
}

function hasLocaleText(value: unknown): boolean {
  return (
    isRecord(value) &&
    LOCALE_KEYS.every(
      (locale) => typeof value[locale] === "string" && value[locale].trim().length > 0,
    )
  );
}

function hasDeepKey(value: unknown, key: string): boolean {
  if (Array.isArray(value)) return value.some((item) => hasDeepKey(item, key));
  if (!isRecord(value)) return false;
  if (key in value) return true;
  return Object.values(value).some((item) => hasDeepKey(item, key));
}

function collectContentExportLocaleStrings(): Set<string> {
  const output = new Set<string>();
  const exportsToRead: [Record<string, unknown>, readonly string[]][] = [
    [actsModules, ["OBSERVATORY_ACTS"]],
    [canonManifestModules, ["CANON_MANIFEST"]],
    [tomokoModules, ["TOMOKO_GUIDE", "TOMOKO_ACT_GUIDES"]],
    [canonRealityModules, ["CANON_VS_REALITY", "CANON_VERDICT_LABELS"]],
    [actMetaModules, ["ACT_META_BY_ID", "OBSERVATORY_ACT_META"]],
  ];
  for (const [modules, names] of exportsToRead) {
    for (const name of names) {
      const value = namedExport(modules, name);
      if (value !== undefined) collectLocaleStrings(value, output);
    }
  }
  return output;
}

function stateWith(slice: Partial<ObservatoryState>): ObservatoryState {
  return { ...useObservatoryStore.getState(), ...slice };
}

function assertModulationShape(value: unknown): value is UnknownRecord {
  expect(isRecord(value)).toBe(true);
  if (!isRecord(value)) return false;
  expect(isFiniteNumber(value.cutoffHz)).toBe(true);
  expect(isFiniteNumber(value.tensionLayerGain)).toBe(true);
  expect(isFiniteNumber(value.headroomGain)).toBe(true);
  if (
    !isFiniteNumber(value.cutoffHz) ||
    !isFiniteNumber(value.tensionLayerGain) ||
    !isFiniteNumber(value.headroomGain)
  ) {
    return false;
  }
  expect(value.cutoffHz).toBeGreaterThanOrEqual(320);
  expect(value.cutoffHz).toBeLessThanOrEqual(6400);
  expect(value.tensionLayerGain).toBeGreaterThanOrEqual(0);
  expect(value.tensionLayerGain).toBeLessThanOrEqual(1);
  expect(value.headroomGain).toBeLessThanOrEqual(1);
  return true;
}

function modulationChanged(a: UnknownRecord, b: UnknownRecord): boolean {
  const aCutoff = a.cutoffHz;
  const bCutoff = b.cutoffHz;
  const aLayer = a.tensionLayerGain;
  const bLayer = b.tensionLayerGain;
  return (
    isFiniteNumber(aCutoff) &&
    isFiniteNumber(bCutoff) &&
    isFiniteNumber(aLayer) &&
    isFiniteNumber(bLayer) &&
    (Math.abs(aCutoff - bCutoff) > 1e-9 || Math.abs(aLayer - bLayer) > 1e-9)
  );
}

describe("S5 frozen look profiles, adaptive cue sheet and content data oracle", () => {
  it("requires calibrated look profiles for every act and the JSON import seam", () => {
    const asset = jsonAsset((path) => /lookProfiles\.v1\.json$/i.test(path));
    expect(asset?.raw, "src/data/lookProfiles.v1.json must exist").toBeTruthy();
    if (!asset) return;
    expect(asset.value, "lookProfiles.v1.json must contain valid JSON").toBeDefined();
    if (!isRecord(asset.value)) return;
    expect(asset.value.schemaVersion).toBe("lookProfiles.v1");

    const acts = asset.value.acts;
    expect(isRecord(acts), "lookProfiles.v1.json must contain an acts map").toBe(true);
    if (!isRecord(acts)) return;
    expect(Object.keys(acts).sort()).toEqual([...ACT_ORDER].sort());

    for (const act of ACT_ORDER) {
      const profile = acts[act];
      expect(isRecord(profile), `${act} look profile must be an object`).toBe(true);
      if (!isRecord(profile)) continue;
      expect(
        firstRecord(profile, [["lighting"], ["light"], ["environment"]]),
        `${act} must declare lighting scalars`,
      ).toBeDefined();
      expect(
        firstRecord(profile, [["background"], ["environment"]]),
        `${act} must declare a background profile`,
      ).toBeDefined();

      const exposure = firstNumber(profile, [
        ["exposure"],
        ["lighting", "exposure"],
        ["environment", "toneMappingExposure"],
      ]);
      const bloomStrength = firstNumber(profile, [
        ["bloomStrength"],
        ["lighting", "bloomStrength"],
        ["environment", "bloomStrength"],
      ]);
      const bloomThreshold = firstNumber(profile, [
        ["bloomThreshold"],
        ["lighting", "bloomThreshold"],
        ["environment", "bloomThreshold"],
      ]);
      const keyToAmbientRatio = firstNumber(profile, [
        ["keyToAmbientRatio"],
        ["lighting", "keyToAmbientRatio"],
      ]);
      const deepSpaceLumaFloor = firstNumber(profile, [
        ["deepSpaceLumaFloor"],
        ["background", "deepSpaceLumaFloor"],
      ]);
      expect(isFiniteNumber(exposure), `${act} exposure`).toBe(true);
      expect(isFiniteNumber(bloomStrength), `${act} bloomStrength`).toBe(true);
      expect(isFiniteNumber(bloomThreshold), `${act} bloomThreshold`).toBe(true);
      expect(isFiniteNumber(keyToAmbientRatio), `${act} keyToAmbientRatio`).toBe(true);
      expect(isFiniteNumber(deepSpaceLumaFloor), `${act} deepSpaceLumaFloor`).toBe(true);
      if (
        !isFiniteNumber(exposure) ||
        !isFiniteNumber(bloomStrength) ||
        !isFiniteNumber(bloomThreshold) ||
        !isFiniteNumber(keyToAmbientRatio) ||
        !isFiniteNumber(deepSpaceLumaFloor)
      ) {
        continue;
      }
      expect(exposure).toBeGreaterThanOrEqual(0.65);
      expect(exposure).toBeLessThanOrEqual(1.55);
      expect(bloomStrength).toBeGreaterThanOrEqual(0);
      expect(bloomThreshold).toBeGreaterThanOrEqual(0);
      expect(keyToAmbientRatio).toBeGreaterThanOrEqual(1.1);
      if (act !== "pocket-universe") {
        expect(deepSpaceLumaFloor).toBeLessThanOrEqual(0.035);
      }
      if (act === "pocket-universe") {
        const preset = pathValue(profile, ["environmentPreset"])
          ?? pathValue(profile, ["background", "environmentPreset"])
          ?? pathValue(profile, ["environment", "environmentPreset"]);
        expect(preset, "Act 09 must use photographic pastoral environment").toBe(
          "pastoral",
        );
      }

      const shots = firstArray(profile, [["shots"], ["shotProfiles"]]);
      expect(shots?.length, `${act} must declare shot profiles`).toBeGreaterThan(0);
      if (!shots) continue;
      for (const [index, shot] of shots.entries()) {
        expect(isRecord(shot), `${act} shot ${index} must be an object`).toBe(true);
        if (!isRecord(shot)) continue;
        const id = shot.id ?? shot.name ?? shot.shotId;
        expect(typeof id === "string" && id.trim().length > 0).toBe(true);
      }
    }

    const profileModuleSource = Object.values(lookProfileSources).find((source) =>
      /lookProfiles\.v1\.json/.test(source),
    ) ?? "";
    expect(profileModuleSource, "lookProfiles module must import the profile JSON").toMatch(
      JSON_IMPORT_WITH_ATTRIBUTE,
    );
    expect(profileModuleSource).toMatch(
      /export\s+(?:function|const)\s+evaluateTemporalFrameStability\b/,
    );
  });

  it("tests temporal stability with smooth trajectories, spikes and rapid ping-pong", () => {
    const evaluate = namedExport(
      lookProfileModules,
      "evaluateTemporalFrameStability",
    );
    expect(isCallable(evaluate)).toBe(true);
    if (!isCallable(evaluate)) return;

    const smoothDeltas = fc.array(fc.integer({ min: 0, max: 4 }), {
      minLength: 4,
      maxLength: 16,
    });
    fc.assert(
      fc.property(smoothDeltas, (deltas) => {
        const samples = deltas.map((delta, index) => ({
          timeSec: index * 0.2,
          meanLuma: 0.2 + index * 0.005 + delta * 0.0001,
          exposure: 0.9 + index * 0.002,
        }));
        const result = evaluate(samples);
        expect(isRecord(result)).toBe(true);
        if (!isRecord(result)) return;
        expect(result.stable).toBe(true);
        expect(result.flickerSpikes).toBe(0);
      }),
      { numRuns: 80, seed: 20270102 },
    );

    fc.assert(
      fc.property(
        fc.tuple(
          fc.integer({ min: 19, max: 80 }),
          fc.integer({ min: 19, max: 80 }),
        ),
        ([lumaDelta, exposureDelta]) => {
          const result = evaluate([
            { timeSec: 0, meanLuma: 0.2, exposure: 1 },
            {
              timeSec: 0.2,
              meanLuma: 0.2 + lumaDelta / 100,
              exposure: 1 + exposureDelta / 100,
            },
            { timeSec: 0.4, meanLuma: 0.2, exposure: 1 },
          ]);
          expect(isRecord(result)).toBe(true);
          if (!isRecord(result)) return;
          expect(result.stable).toBe(false);
          expect(isFiniteNumber(result.flickerSpikes)).toBe(true);
          if (isFiniteNumber(result.flickerSpikes)) {
            expect(result.flickerSpikes).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: 80, seed: 20270103 },
    );

    const pingPong = evaluate([
      { timeSec: 0, meanLuma: 0.2, exposure: 1 },
      { timeSec: 0.04, meanLuma: 0.62, exposure: 1.28 },
      { timeSec: 0.08, meanLuma: 0.2, exposure: 1 },
    ]);
    expect(isRecord(pingPong)).toBe(true);
    if (isRecord(pingPong)) {
      expect(pingPong.stable).toBe(false);
      expect(pingPong.flickerSpikes).toBeGreaterThan(0);
    }
  });

  it("requires a declarative cue sheet, nine themes, ten bindings and physics curves", () => {
    const asset = jsonAsset((path) => /cueSheet\.v1\.json$/i.test(path));
    const cueSheetRaw = Object.values(cueSheetSources)[0] ?? "";
    expect(cueSheetRaw, "cueSheet.v1.json glob must resolve one asset").toBeTruthy();
    expect(asset?.raw, "src/data/cueSheet.v1.json must exist").toBeTruthy();
    if (!asset || !cueSheetRaw) return;
    expect(asset.value, "cueSheet.v1.json must contain valid JSON").toBeDefined();
    if (!isRecord(asset.value)) return;
    expect(asset.value.schemaVersion).toBe("cueSheet.v1");

    const themes = firstRecord(asset.value, [["themes"], ["tracks"]]);
    const actBindings = firstRecord(asset.value, [["acts"], ["actBindings"]]);
    expect(themes, "cue sheet must contain a theme table").toBeDefined();
    expect(actBindings, "cue sheet must bind every act").toBeDefined();
    if (!themes || !actBindings) return;

    expect(Object.keys(themes).sort()).toEqual(Object.keys(THEME_MOTIFS).sort());
    expect(AUDIO_THEME_IDS.filter((id) => id !== "auto")).toHaveLength(9);
    for (const [themeId, theme] of Object.entries(themes)) {
      expect(isRecord(theme), `${themeId} cue profile`).toBe(true);
      if (!isRecord(theme)) continue;
      const bpm = firstNumber(theme, [["bpm"], ["profile", "bpm"]]);
      const stepMs = firstNumber(theme, [["stepMs"], ["profile", "stepMs"]]);
      const meterSteps = firstNumber(theme, [["meterSteps"], ["profile", "meterSteps"]]);
      const cutoffBase = firstNumber(theme, [["cutoffBase"], ["profile", "cutoffBase"]]);
      const organLevel = firstNumber(theme, [["organLevel"], ["profile", "organLevel"]]);
      expect(isFiniteNumber(bpm), `${themeId} bpm`).toBe(true);
      expect(isFiniteNumber(stepMs), `${themeId} stepMs`).toBe(true);
      expect(isFiniteNumber(meterSteps), `${themeId} meterSteps`).toBe(true);
      expect(isFiniteNumber(cutoffBase), `${themeId} cutoffBase`).toBe(true);
      expect(isFiniteNumber(organLevel), `${themeId} organLevel`).toBe(true);
      if (
        !isFiniteNumber(bpm) ||
        !isFiniteNumber(stepMs) ||
        !isFiniteNumber(meterSteps) ||
        !isFiniteNumber(cutoffBase) ||
        !isFiniteNumber(organLevel)
      ) {
        continue;
      }
      expect(bpm).toBeGreaterThanOrEqual(40);
      expect(bpm).toBeLessThanOrEqual(200);
      expect(stepMs).toBeGreaterThan(0);
      expect(meterSteps).toBeGreaterThan(0);
      expect(cutoffBase).toBeGreaterThan(0);
      expect(organLevel).toBeGreaterThanOrEqual(0);
      expect(organLevel).toBeLessThanOrEqual(1);
    }

    for (const act of ACT_ORDER) {
      const binding = actBindings[act];
      expect(binding, `${act} cue binding`).toBeDefined();
      const track = isRecord(binding)
        ? binding.track ?? binding.theme ?? binding.themeId
        : binding;
      expect(
        typeof track === "string" && Object.hasOwn(themes, track),
        `${act} must bind to one of the nine themes`,
      ).toBe(true);
    }

    const mastering = firstRecord(asset.value, [["mastering"], ["levels"]]);
    expect(mastering, "cue sheet must declare mastering targets").toBeDefined();
    if (mastering) {
      expect(firstNumber(mastering, [["targetLufs"]])).toBe(-14);
      expect(firstNumber(mastering, [["voiceTargetLufs"]])).toBe(-16);
      expect(firstNumber(mastering, [["truePeakCeilingDb"]])).toBe(-1);
    }

    const quantization = firstRecord(asset.value, [["quantization"], ["beatGrid"]]);
    expect(quantization, "cue sheet must declare beat-grid quantization").toBeDefined();
    if (quantization) {
      expect(
        firstNumber(quantization, [["subdivisionBeats"], ["subdivision"]]),
      ).toBeGreaterThan(0);
      expect(firstNumber(quantization, [["maxWaitSec"], ["maxWait"]])).toBeGreaterThan(0);
    }

    const physics = firstRecord(asset.value, [["physics"], ["physicsCurves"]]);
    expect(physics, "cue sheet must declare physical response curves").toBeDefined();
    if (physics) {
      expect(hasDeepKey(physics, "photoidSpeedNines")).toBe(true);
      expect(hasDeepKey(physics, "dilationRsRatio")).toBe(true);
      expect(hasDeepKey(physics, "flattenProgress")).toBe(true);
      expect(hasDeepKey(physics, "pocketMassWithdrawnPct")).toBe(true);
    }

    const importSource = Object.values({
      ...motifsSources,
      ...cosmicAudioSources,
      ...audioSyncSources,
    }).find((source) => /cueSheet\.v1\.json/.test(source)) ?? "";
    expect(importSource, "audio code must import cueSheet.v1.json").toMatch(
      JSON_IMPORT_WITH_ATTRIBUTE,
    );
    expect(Object.values(motifsSources).join("\n")).toMatch(/cueSheet\.v1\.json|CUE_SHEET_V1/);
    expect(Object.values(cosmicAudioSources).join("\n")).toMatch(/cueSheet\.v1\.json|CUE_SHEET_V1|ACT_MOTIFS/);
    expect(Object.values(audioSyncSources).join("\n")).toMatch(/computePhysicsAudioModulation|CUE_SHEET_V1|cueSheet\.v1\.json/);
  });

  it("tests beat-grid quantization as a bounded independent property", () => {
    const quantize =
      namedExport(motifsModules, "quantizeCueTransitionSec") ??
      namedExport(audioSyncModules, "quantizeCueTransitionSec");
    expect(isCallable(quantize)).toBe(true);
    if (!isCallable(quantize)) return;

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 60_000 }).map((value) => value / 100),
        fc.integer({ min: 40, max: 200 }),
        (trackElapsedSec, bpm) => {
          const maxWaitSec = 2.5;
          const delayValue = quantize(trackElapsedSec, bpm, 1, maxWaitSec);
          expect(isFiniteNumber(delayValue)).toBe(true);
          if (!isFiniteNumber(delayValue)) return;
          expect(delayValue).toBeGreaterThanOrEqual(0);
          expect(delayValue).toBeLessThanOrEqual(maxWaitSec);

          const beatSec = 60 / bpm;
          const ratio = trackElapsedSec / beatSec;
          const rounded = Math.round(ratio);
          const gridIndex = Math.abs(ratio - rounded) < 1e-9
            ? rounded
            : Math.ceil(ratio);
          const gridTimeSec = gridIndex * beatSec;
          expect(Math.abs(trackElapsedSec + delayValue - gridTimeSec)).toBeLessThanOrEqual(1e-6);
        },
      ),
      { numRuns: 100, seed: 20270104 },
    );
  });

  it("tests physics-reactive audio modulation across the real ObservatoryState", () => {
    const compute = namedExport(audioSyncModules, "computePhysicsAudioModulation");
    expect(isCallable(compute)).toBe(true);
    if (!isCallable(compute)) return;

    const photoidStrikeA = compute(
      stateWith({
        act: "photoid-time",
        photoidMode: "strike",
        photoidSpeedNines: 3,
        dilationRsRatio: 0.1,
      }),
      0.4,
    );
    const photoidStrikeB = compute(
      stateWith({
        act: "photoid-time",
        photoidMode: "strike",
        photoidSpeedNines: 14,
        dilationRsRatio: 0.9,
      }),
      0.4,
    );
    const photoidDilationA = compute(
      stateWith({
        act: "photoid-time",
        photoidMode: "dilation",
        dilationSpeedNines: 4,
        dilationRsRatio: 0.1,
      }),
      0.4,
    );
    const photoidDilationB = compute(
      stateWith({
        act: "photoid-time",
        photoidMode: "dilation",
        dilationSpeedNines: 14,
        dilationRsRatio: 0.9,
      }),
      0.4,
    );
    const dimensionsA = compute(
      stateWith({ act: "dimensions", dimMode: "flatten2d", flattenProgress: 0 }),
      0.4,
    );
    const dimensionsB = compute(
      stateWith({ act: "dimensions", dimMode: "flatten2d", flattenProgress: 1 }),
      0.4,
    );
    const pocketA = compute(
      stateWith({ act: "pocket-universe", pocketMassWithdrawnPct: 0 }),
      0.4,
    );
    const pocketB = compute(
      stateWith({ act: "pocket-universe", pocketMassWithdrawnPct: 80 }),
      0.4,
    );

    const outputs = [
      photoidStrikeA,
      photoidStrikeB,
      photoidDilationA,
      photoidDilationB,
      dimensionsA,
      dimensionsB,
      pocketA,
      pocketB,
    ].filter((value): value is UnknownRecord => assertModulationShape(value));
    expect(outputs).toHaveLength(8);
    if (outputs.length !== 8) return;
    expect(modulationChanged(outputs[0], outputs[1])).toBe(true);
    expect(modulationChanged(outputs[2], outputs[3])).toBe(true);
    expect(modulationChanged(outputs[4], outputs[5])).toBe(true);
    expect(modulationChanged(outputs[6], outputs[7])).toBe(true);
  });

  it("keeps acts.manifest and sceneContracts as typed script-facing boundaries", () => {
    const actsManifest = sourceValue(actsManifestSources, "acts.manifest.ts");
    const sceneContracts = sourceValue(sceneContractSources, "sceneContracts.ts");
    const auditMatrix = Object.values(auditMatrixSources)[0] ?? "";
    const validateAssets = Object.values(validateAssetsSources)[0] ?? "";
    expect(ACT_MANIFEST).toHaveLength(10);
    expect(ACT_MANIFEST.map(({ id }) => id)).toEqual([...ACT_ORDER]);
    expect(actsManifest).toContain("ACT_MANIFEST");
    expect(sceneContracts).toContain("SCENE_CONTRACTS");
    expect(auditMatrix).toContain("src/content/acts.manifest.ts");
    expect(auditMatrix).toContain("src/content/sceneContracts.ts");
    expect(validateAssets).toContain("sceneContracts.ts");
  });

  it("preserves the four public content export signatures and every locale string in JSON", () => {
    const acts = namedExport(actsModules, "OBSERVATORY_ACTS");
    const canon = namedExport(canonManifestModules, "CANON_MANIFEST");
    const tomoko = namedExport(tomokoModules, "TOMOKO_GUIDE");
    const meta = namedExport(actMetaModules, "OBSERVATORY_ACT_META");
    expect(Array.isArray(acts), "OBSERVATORY_ACTS must remain an array").toBe(true);
    expect(isRecord(canon), "CANON_MANIFEST must remain an act map").toBe(true);
    expect(isRecord(tomoko), "TOMOKO_GUIDE must remain an act map").toBe(true);
    expect(Array.isArray(meta), "OBSERVATORY_ACT_META must remain an array").toBe(true);

    if (Array.isArray(acts)) {
      expect(acts).toHaveLength(10);
      for (const act of acts) {
        expect(isRecord(act)).toBe(true);
        if (!isRecord(act)) continue;
        expect(typeof act.id).toBe("string");
        expect(hasLocaleText(act.shortNav)).toBe(true);
        expect(hasLocaleText(act.title)).toBe(true);
        expect(isRecord(act.l1)).toBe(true);
        expect(isRecord(act.l2)).toBe(true);
        expect(isRecord(act.l3)).toBe(true);
      }
    }
    if (isRecord(canon)) {
      expect(Object.keys(canon).sort()).toEqual([...ACT_ORDER].sort());
      for (const act of ACT_ORDER) {
        const entry = canon[act];
        expect(isRecord(entry)).toBe(true);
        if (!isRecord(entry)) continue;
        expect(hasLocaleText(entry.eraLabel)).toBe(true);
        expect(hasLocaleText(entry.titleCardSub)).toBe(true);
        expect(Array.isArray(entry.cameraPresets)).toBe(true);
      }
    }
    if (isRecord(tomoko)) {
      expect(Object.keys(tomoko).sort()).toEqual([...ACT_ORDER].sort());
      for (const act of ACT_ORDER) {
        const guide = tomoko[act];
        expect(isRecord(guide)).toBe(true);
        if (!isRecord(guide)) continue;
        expect(hasLocaleText(guide.greeting)).toBe(true);
        expect(Array.isArray(guide.hints)).toBe(true);
        if (Array.isArray(guide.hints)) expect(guide.hints).toHaveLength(2);
      }
    }
    if (Array.isArray(meta)) {
      expect(meta).toHaveLength(10);
      for (const entry of meta) {
        expect(isRecord(entry)).toBe(true);
        if (!isRecord(entry)) continue;
        expect(hasLocaleText(entry.shortNav)).toBe(true);
        expect(hasLocaleText(entry.title)).toBe(true);
        expect(hasLocaleText(entry.cosmosMotif)).toBe(true);
      }
    }

    const requiredAssetMatchers: ((path: string) => boolean)[] = [
      (path) => /(?:^|\/)acts(?:\.v1)?\.json$/i.test(path),
      (path) => /saga.?acts.?extra(?:\.v1)?\.json$/i.test(path),
      (path) => /canon.?manifest(?:\.v1)?\.json$/i.test(path),
      (path) => /canon.?vs.?reality(?:\.v1)?\.json$/i.test(path),
      (path) => /tomoko.?guide(?:\.v1)?\.json$/i.test(path),
      (path) => /act.?meta(?:\.v1)?\.json$/i.test(path),
    ];
    const jsonLocaleStrings = new Set<string>();
    for (const matcher of requiredAssetMatchers) {
      const asset = jsonAsset(matcher);
      expect(asset?.raw, "each migrated content dataset must exist").toBeTruthy();
      if (asset?.value !== undefined) collectLocaleStrings(asset.value, jsonLocaleStrings);
    }
    const legacyLocaleStrings = collectContentExportLocaleStrings();
    const missing = [...legacyLocaleStrings].filter((text) => !jsonLocaleStrings.has(text));
    expect(missing, "all ru/en/zh-CN content must be preserved in JSON").toEqual([]);

    const migratedNames = [
      "acts.ts",
      "sagaActsExtra.ts",
      "canonManifest.ts",
      "canonVsReality.ts",
      "tomokoGuide.ts",
      "actMeta.ts",
    ];
    for (const name of migratedNames) {
      const source = sourceValue(contentSources, name);
      expect(source).not.toMatch(/\b(?:ru|en|zh-CN)\s*:\s*["'`]/);
    }
  });

  it("holds the anti-Goodhart source shape and anti-minification baseline", () => {
    if (isStrykerInstrumentation()) return;

    const unexpectedDirectories = Object.keys(allSrcSources)
      .map((path) => path.match(/^\.\.\/([^/]+)\//)?.[1])
      .filter(
        (directory): directory is string =>
          typeof directory === "string" && !ALLOWED_SRC_DIRECTORIES.has(directory),
      );
    expect(unexpectedDirectories).toEqual([]);
    expect(minifiedImportExportViolations(allSrcSources)).toEqual([]);

    const currentMultiStatementLines = multiStatementLineCount(allSrcSources);
    expect(currentMultiStatementLines).toBeLessThanOrEqual(
      BASELINE_MULTI_STATEMENT_LINES,
    );
    const currentLongLines = productionLongLineCount(allSrcSources);
    expect(currentLongLines).toBeLessThanOrEqual(
      BASELINE_ALL_SRC_LONG_LINES + 3,
    );
  });

  it("requires an honest reduction across content and the whole production src", () => {
    if (isStrykerInstrumentation()) return;

    const contentLines = productionLineCount(contentSources);
    expect(BASELINE_CONTENT_TS_LINES - contentLines).toBeGreaterThanOrEqual(1_780);
    expect(contentLines).toBeLessThanOrEqual(MAX_CONTENT_TS_LINES);
    const allSrcLines = productionLineCount(allSrcSources);
    expect(allSrcLines).toBeLessThanOrEqual(BASELINE_ALL_SRC_LINES - 1_600);
  });
});
