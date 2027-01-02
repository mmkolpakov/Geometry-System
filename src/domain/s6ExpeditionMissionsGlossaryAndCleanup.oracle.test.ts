import { describe, expect, it } from "vitest";
import { ACT_ORDER } from "../state/observatoryStore";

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
const dataSources: Record<string, string> = import.meta.glob("../data/*.json", {
  eager: true,
  query: "?raw",
  import: "default",
});
const classroomSources: Record<string, string> = import.meta.glob(
  "../content/classroomMissions.ts",
  { eager: true, query: "?raw", import: "default" },
);
const classroomModules: Record<string, unknown> = import.meta.glob(
  "../content/classroomMissions.ts",
  { eager: true },
);
const importerSources: Record<string, string> = import.meta.glob(
  "../domain/importers/registry.ts",
  { eager: true, query: "?raw", import: "default" },
);
const importerModules: Record<string, unknown> = import.meta.glob(
  "../domain/importers/registry.ts",
  { eager: true },
);
const atlasSources: Record<string, string> = {
  ...import.meta.glob("../content/sagaAtlasData.ts", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
  ...import.meta.glob("../content/tomokoUiStrings.ts", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
  ...import.meta.glob("../content/abstractClarity.ts", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
};
const atlasModules: Record<string, unknown> = {
  ...import.meta.glob("../content/sagaAtlasData.ts", { eager: true }),
  ...import.meta.glob("../content/tomokoUiStrings.ts", { eager: true }),
  ...import.meta.glob("../content/abstractClarity.ts", { eager: true }),
};
const tomokoModules: Record<string, unknown> = import.meta.glob(
  "../content/tomokoGuide.ts",
  { eager: true },
);
const glossarySources: Record<string, string> = import.meta.glob(
  "../data/glossary.ts",
  { eager: true, query: "?raw", import: "default" },
);
const glossaryModules: Record<string, unknown> = import.meta.glob(
  "../data/glossary.ts",
  { eager: true },
);
const uiSources: Record<string, string> = {
  ...import.meta.glob("../ui/lab/ObservatoryLabModal.tsx", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
  ...import.meta.glob("../ui/hud/HudInspector.tsx", {
    eager: true,
    query: "?raw",
    import: "default",
  }),
};

const BASELINE_ALL_SRC_LINES = 59_367;
const BASELINE_NON_EMPTY_SRC_LINES = 56_341;
const BASELINE_MULTI_STATEMENT_LINES = 127;
const BASELINE_ALL_SRC_LONG_LINES = 129;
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
const EXPECTED_MISSION_IDS = [
  "mission-solar-light-time",
  "mission-three-body-chaos",
  "mission-relativity-blackhole",
  "mission-curvature-4d",
  "mission-dark-forest-gaia",
] as const;
const EXPECTED_TEMPLATE_IDS = [
  "tpl-omm-hubble",
  "tpl-tle-pack",
  "tpl-rebound-triple",
  "tpl-gaia-csv",
  "tpl-cosmology-cpl",
  "tpl-mission-pack",
  "tpl-star-system-kepler186",
] as const;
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

function moduleNamespace(modules: Record<string, unknown>): UnknownRecord | null {
  const value = Object.values(modules)[0];
  return isRecord(value) ? value : null;
}

function namedExport(modules: Record<string, unknown>, name: string): unknown {
  return moduleNamespace(modules)?.[name];
}

function invokeMember(
  receiver: UnknownRecord,
  name: string,
  args: unknown[],
): unknown {
  const member = receiver[name];
  return isCallable(member) ? member.apply(receiver, args) : undefined;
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

function jsonAsset(name: string): { path: string; raw: string; value: unknown } | null {
  const entry = Object.entries(dataSources).find(([path]) => path.endsWith(name));
  if (!entry) return null;
  const [path, raw] = entry;
  return { path, raw, value: parseJson(raw) };
}

function hasLocaleText(value: unknown): boolean {
  return (
    isRecord(value) &&
    LOCALE_KEYS.every(
      (locale) => typeof value[locale] === "string" && value[locale].trim().length > 0,
    )
  );
}

function collectStrings(value: unknown, output: Set<string>): void {
  if (typeof value === "string") {
    output.add(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, output);
    return;
  }
  if (!isRecord(value)) return;
  for (const item of Object.values(value)) collectStrings(item, output);
}

function collectVoicePaths(value: unknown): Set<string> {
  const strings = new Set<string>();
  collectStrings(value, strings);
  return new Set(
    [...strings].filter((value) => /^audio\/voices\/tomoko-(?:ru|en|zh-CN)-act\d{2}\.ogg$/.test(value)),
  );
}

function productionEntries(sources: Record<string, string>): [string, string][] {
  return Object.entries(sources).filter(
    ([path]) => !path.includes(".test.") && !path.endsWith(".d.ts"),
  );
}

function productionLineCount(sources: Record<string, string>): number {
  return productionEntries(sources).reduce(
    (total, [, source]) => total + source.split(/\r?\n/).length,
    0,
  );
}

function productionNonEmptyLineCount(sources: Record<string, string>): number {
  return productionEntries(sources).reduce(
    (total, [, source]) =>
      total + source.split(/\r?\n/).filter((line) => line.trim().length > 0).length,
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
    productionEntries(allSrcSources).some(([, source]) => source.includes(strykerMarker))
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
      if (chars[position] !== "\r" && chars[position] !== "\n") chars[position] = " ";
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

function minifiedImportExportViolations(sources: Record<string, string>): string[] {
  return productionEntries(sources)
    .filter(([, source]) => /(?:^|\s)(?:import|export)\{/m.test(source))
    .map(([path]) => path);
}

function jsonImportAttributeViolations(sources: Record<string, string>): string[] {
  const withoutAttribute = /^\s*import\s+(?!type\b)[^;\r\n]*from\s+["'][^"']+\.json(?:\?[^"']*)?["'](?!\s+with\s*\{\s*type\s*:\s*["']json["']\s*\})/gm;
  return productionEntries(sources).flatMap(([path, source]) =>
    withoutAttribute.test(source) ? [path] : [],
  );
}

function expeditionStops(value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return undefined;
  for (const key of ["stops", "route", "acts"]) {
    if (Array.isArray(value[key])) return value[key];
  }
  return undefined;
}

function actReference(value: UnknownRecord): unknown {
  return value.actId ?? value.act ?? value.id;
}

function voiceMap(value: UnknownRecord): UnknownRecord | undefined {
  for (const key of ["voices", "voiceAssets", "audio"]) {
    if (isRecord(value[key])) return value[key];
  }
  return undefined;
}

describe("S6 frozen expedition, mission, glossary and cleanup oracle", () => {
  it("requires the five declarative classroom missions and the preserved public API", () => {
    const asset = jsonAsset("mission-manifest.v1.json");
    const source = sourceValue(classroomSources, "classroomMissions.ts");
    expect(asset?.raw, "mission-manifest.v1.json must exist").toBeTruthy();
    expect(source, "classroomMissions.ts must resolve").toBeTruthy();
    expect(source.split(/\r?\n/).length).toBeLessThanOrEqual(80);
    expect(source).toMatch(/mission-manifest\.v1\.json/);
    expect(source).toMatch(JSON_IMPORT_WITH_ATTRIBUTE);
    expect(source).not.toMatch(/\b(?:ru|en|zh-CN)\s*:\s*["'`]/);

    const classroom = moduleNamespace(classroomModules);
    expect(isRecord(classroom)).toBe(true);
    expect(isCallable(classroom?.localizeClassroomMissions)).toBe(true);
    expect(isCallable(classroom?.isMissionStepComplete)).toBe(true);
    const builtin = classroom?.BUILTIN_CLASSROOM_MISSIONS;
    expect(Array.isArray(builtin), "BUILTIN_CLASSROOM_MISSIONS must remain an array").toBe(true);
    if (!asset || !isRecord(asset.value) || !Array.isArray(builtin)) return;

    expect(asset.value.schemaVersion).toBe("mission-manifest.v1");
    const missions = asset.value.missions;
    expect(Array.isArray(missions)).toBe(true);
    if (!Array.isArray(missions)) return;
    expect(missions.map((mission) => (isRecord(mission) ? mission.id : undefined)).sort()).toEqual(
      [...EXPECTED_MISSION_IDS].sort(),
    );
    for (const expectedId of EXPECTED_MISSION_IDS) {
      const manifestMission = missions.find(
        (mission) => isRecord(mission) && mission.id === expectedId,
      );
      const builtinMission = builtin.find(
        (mission) => isRecord(mission) && mission.id === expectedId,
      );
      expect(isRecord(manifestMission), `${expectedId} must be declarative`).toBe(true);
      expect(isRecord(builtinMission), `${expectedId} must remain built in`).toBe(true);
      if (!isRecord(manifestMission) || !isRecord(builtinMission)) continue;
      expect(manifestMission.act).toBe(builtinMission.act);
      expect(manifestMission.durationMin).toBe(builtinMission.durationMin);
      for (const field of ["audience", "title", "summary"] as const) {
        expect(hasLocaleText(manifestMission[field]), `${expectedId}.${field} locales`).toBe(true);
        expect(manifestMission[field]).toEqual(builtinMission[field]);
      }
      expect(Array.isArray(manifestMission.steps)).toBe(true);
      if (!Array.isArray(manifestMission.steps)) continue;
      expect(manifestMission.steps).toEqual(builtinMission.steps);
      for (const step of manifestMission.steps) {
        expect(isRecord(step)).toBe(true);
        if (!isRecord(step)) continue;
        expect(typeof step.query).toBe("string");
        if (typeof step.query === "string") {
          const query = new URL(step.query, "https://ephemeris.invalid");
          expect(step.query.startsWith("?act=")).toBe(true);
          const stepAct = query.searchParams.get("act");
          expect(ACT_ORDER).toContain(stepAct);
          if (step.id === "m4-4d") expect(stepAct).toBe("dimensions");
          else expect(stepAct).toBe(manifestMission.act);
        }
        expect(typeof step.checkKey).toBe("string");
        expect(
          typeof step.checkMin === "number" ||
            typeof step.checkMax === "number" ||
            step.checkEquals !== undefined,
        ).toBe(true);
      }
    }
  });

  it("binds every act to one default track and exactly thirty canonical Tomoko voices", () => {
    const asset = jsonAsset("mission-manifest.v1.json");
    expect(asset?.value, "mission manifest JSON must parse").toBeDefined();
    if (!asset || !isRecord(asset.value)) return;
    const stops = expeditionStops(asset.value.expedition);
    expect(stops, "expedition must expose a route of stops").toBeDefined();
    if (!stops) return;
    expect(stops).toHaveLength(ACT_ORDER.length);
    const stopActs = stops.map((stop) => (isRecord(stop) ? actReference(stop) : undefined));
    expect(stopActs).toEqual([...ACT_ORDER]);
    const voicePaths: string[] = [];
    for (const stop of stops) {
      expect(isRecord(stop)).toBe(true);
      if (!isRecord(stop)) continue;
      expect(typeof stop.defaultTrack).toBe("string");
      const voices = voiceMap(stop);
      expect(voices).toBeDefined();
      if (!voices) continue;
      for (const locale of LOCALE_KEYS) {
        expect(typeof voices[locale]).toBe("string");
        if (typeof voices[locale] === "string") voicePaths.push(voices[locale]);
      }
    }
    const expectedVoicePaths = new Set(
      LOCALE_KEYS.flatMap((locale) =>
        ACT_ORDER.map(
          (_, index) =>
            `audio/voices/tomoko-${locale}-act${String(index + 1).padStart(2, "0")}.ogg`,
        ),
      ),
    );
    expect(new Set(voicePaths)).toEqual(expectedVoicePaths);
    expect(voicePaths).toHaveLength(30);
    const tomoko = namedExport(tomokoModules, "TOMOKO_GUIDE");
    expect(collectVoicePaths(tomoko)).toEqual(expectedVoicePaths);

    const classroom = moduleNamespace(classroomModules);
    const resolveStop = classroom?.resolveExpeditionStop;
    expect(isCallable(resolveStop)).toBe(true);
    if (!isCallable(resolveStop)) return;
    for (const act of ACT_ORDER) {
      const resolved = resolveStop(act, "en");
      expect(isRecord(resolved)).toBe(true);
      if (isRecord(resolved)) expect(actReference(resolved)).toBe(act);
    }
  });

  it("moves importer templates into JSON and proves each sample through the live registry", () => {
    const asset = jsonAsset("importer-templates.v1.json");
    const source = sourceValue(importerSources, "registry.ts");
    expect(asset?.raw, "importer-templates.v1.json must exist").toBeTruthy();
    expect(source.split(/\r?\n/).length).toBeLessThanOrEqual(115);
    expect(source).toMatch(/importer-templates\.v1\.json/);
    expect(source).toMatch(JSON_IMPORT_WITH_ATTRIBUTE);
    expect(source).not.toMatch(/\b(?:ru|en|zh-CN)\s*:\s*["'`]/);
    const registry = moduleNamespace(importerModules);
    expect(isRecord(registry)).toBe(true);
    expect(isCallable(registry?.parseAuto)).toBe(true);
    expect(Array.isArray(registry?.BUILTIN_TEMPLATES)).toBe(true);
    if (!asset || !isRecord(asset.value) || !isRecord(registry)) return;
    expect(asset.value.schemaVersion).toBe("importer-templates.v1");
    const templates = asset.value.templates;
    expect(Array.isArray(templates)).toBe(true);
    if (!Array.isArray(templates)) return;
    expect(templates.map((template) => (isRecord(template) ? template.id : undefined)).sort()).toEqual(
      [...EXPECTED_TEMPLATE_IDS].sort(),
    );
    const builtins = registry.BUILTIN_TEMPLATES;
    if (!Array.isArray(builtins)) return;
    for (const expectedId of EXPECTED_TEMPLATE_IDS) {
      const template = templates.find(
        (candidate) => isRecord(candidate) && candidate.id === expectedId,
      );
      const builtin = builtins.find(
        (candidate) => isRecord(candidate) && candidate.id === expectedId,
      );
      expect(isRecord(template), `${expectedId} JSON template`).toBe(true);
      expect(isRecord(builtin), `${expectedId} registry template`).toBe(true);
      if (!isRecord(template) || !isRecord(builtin)) continue;
      expect(template).toEqual(builtin);
      expect(typeof template.filename).toBe("string");
      expect(typeof template.sampleText).toBe("string");
      const parsed = invokeMember(registry, "parseAuto", [
        template.sampleText,
        { filename: template.filename },
      ]);
      expect(isRecord(parsed), `${expectedId} parse result`).toBe(true);
      if (isRecord(parsed)) expect(parsed.ok, `${expectedId} sample must parse`).toBe(true);
    }
  });

  it("preserves saga, Tomoko UI and abstract-clarity exports from the saga atlas", () => {
    const asset = jsonAsset("saga-atlas.v1.json");
    expect(asset?.raw, "saga-atlas.v1.json must exist").toBeTruthy();
    const sourceEntries = Object.entries(atlasSources);
    expect(sourceEntries).toHaveLength(3);
    for (const [, source] of sourceEntries) {
      expect(source).toMatch(/saga-atlas\.v1\.json/);
      expect(source).toMatch(JSON_IMPORT_WITH_ATTRIBUTE);
      expect(source).not.toMatch(/\b(?:ru|en|zh-CN)\s*:\s*["'`]/);
    }
    expect(asset?.value, "saga atlas JSON must parse").toBeDefined();
    if (!asset || !isRecord(asset.value)) return;
    expect(asset.value.schemaVersion).toBe("saga-atlas.v1");
    const requiredSections = [
      "spatialNodes",
      "scaleRings",
      "stars",
      "tomokoUi",
      "abstractClarityActs",
      "abstractClaritySpecs",
    ];
    for (const section of requiredSections) expect(asset.value[section]).toBeDefined();
    expect(namedExport(atlasModules, "SAGA_SPATIAL_NODES")).toEqual(asset.value.spatialNodes);
    expect(namedExport(atlasModules, "SAGA_SCALE_RINGS")).toEqual(asset.value.scaleRings);
    expect(namedExport(atlasModules, "SAGA_ATLAS_STARS")).toEqual(asset.value.stars);
    expect(namedExport(atlasModules, "TOMOKO_UI")).toEqual(asset.value.tomokoUi);
    expect(namedExport(atlasModules, "ABSTRACT_CLARITY_ACTS")).toEqual(
      asset.value.abstractClarityActs,
    );
    expect(namedExport(atlasModules, "ABSTRACT_CLARITY_SPECS")).toEqual(
      asset.value.abstractClaritySpecs,
    );
    const buildPath = namedExport(atlasModules, "buildSmoothSpiralPath");
    expect(isCallable(buildPath)).toBe(true);
    if (isCallable(buildPath)) {
      expect(
        buildPath([
          { x: 0, y: 0 },
          { x: 10, y: 10 },
          { x: 20, y: 0 },
        ]),
      ).toBe("M 0 0 Q 10 10, 15.0 5.0 L 20 0");
    }
    const resolvePhase = namedExport(atlasModules, "resolveClarityPhase");
    expect(isCallable(resolvePhase)).toBe(true);
    if (isCallable(resolvePhase)) {
      expect(resolvePhase(0)).toBe("object");
      expect(resolvePhase(1.5)).toBe("process");
      expect(resolvePhase(3.5)).toBe("scale");
    }
  });

  it("requires a three-language glossary covering every act and live UI integration", () => {
    const asset = jsonAsset("glossary.v1.json");
    const source = sourceValue(glossarySources, "glossary.ts");
    expect(asset?.raw, "glossary.v1.json must exist").toBeTruthy();
    expect(source).toMatch(/glossary\.v1\.json/);
    expect(source).toMatch(JSON_IMPORT_WITH_ATTRIBUTE);
    const uiSource = Object.values(uiSources).join("\n");
    expect(uiSource).toMatch(/getGlossaryForAct|GLOSSARY_V1/);
    expect(uiSource).toMatch(/\.definition\b/);
    const glossary = moduleNamespace(glossaryModules);
    expect(Array.isArray(glossary?.GLOSSARY_V1)).toBe(true);
    expect(isCallable(glossary?.getGlossaryForAct)).toBe(true);
    expect(asset?.value, "glossary JSON must parse").toBeDefined();
    if (!asset || !isRecord(asset.value) || !isRecord(glossary)) return;
    expect(asset.value.schemaVersion).toBe("glossary.v1");
    const entries = asset.value.terms;
    expect(Array.isArray(entries)).toBe(true);
    if (!Array.isArray(entries)) return;
    expect(entries.length).toBeGreaterThanOrEqual(12);
    const coveredActs = new Set<string>();
    for (const entry of entries) {
      expect(isRecord(entry)).toBe(true);
      if (!isRecord(entry)) continue;
      expect(typeof entry.id).toBe("string");
      const acts = Array.isArray(entry.acts)
        ? entry.acts.filter((act): act is string => typeof act === "string")
        : typeof entry.actId === "string"
          ? [entry.actId]
          : [];
      expect(acts.length).toBeGreaterThan(0);
      for (const act of acts) coveredActs.add(act);
      expect(hasLocaleText(entry.term)).toBe(true);
      expect(hasLocaleText(entry.definition)).toBe(true);
      expect(typeof entry.symbolOrUnit === "string" && entry.symbolOrUnit.trim()).toBeTruthy();
    }
    expect(coveredActs).toEqual(new Set(ACT_ORDER));
    expect(glossary.GLOSSARY_V1).toEqual(entries);
    for (const act of ACT_ORDER) {
      const localized = invokeMember(glossary, "getGlossaryForAct", [act, "en"]);
      expect(Array.isArray(localized), `${act} glossary lookup`).toBe(true);
      if (Array.isArray(localized)) expect(localized.length).toBeGreaterThan(0);
    }
  });

  it("holds the anti-Goodhart source shape baseline", () => {
    if (isStrykerInstrumentation()) return;
    const unexpectedDirectories = Object.keys(allSrcSources)
      .map((path) => path.match(/^\.\.\/([^/]+)\//)?.[1])
      .filter(
        (directory): directory is string =>
          typeof directory === "string" && !ALLOWED_SRC_DIRECTORIES.has(directory),
    );
    expect(unexpectedDirectories).toEqual([]);
    expect(minifiedImportExportViolations(allSrcSources)).toEqual([]);
    expect(multiStatementLineCount(allSrcSources)).toBeLessThanOrEqual(
      BASELINE_MULTI_STATEMENT_LINES,
    );
    expect(productionLongLineCount(allSrcSources)).toBeLessThanOrEqual(
      BASELINE_ALL_SRC_LONG_LINES + 3,
    );
  });

  it("requires every production JSON import to use the Node 22 attribute", () => {
    if (isStrykerInstrumentation()) return;
    expect(jsonImportAttributeViolations(allSrcSources)).toEqual([]);
  });

  it("requires an honest reduction of at least eight hundred production source lines", () => {
    if (isStrykerInstrumentation()) return;
    const allSrcLines = productionLineCount(allSrcSources);
    const nonEmptySrcLines = productionNonEmptyLineCount(allSrcSources);
    expect(allSrcLines).toBeLessThanOrEqual(BASELINE_ALL_SRC_LINES - 800);
    expect(BASELINE_ALL_SRC_LINES - allSrcLines).toBeGreaterThanOrEqual(800);
    expect(BASELINE_NON_EMPTY_SRC_LINES - nonEmptySrcLines).toBeGreaterThanOrEqual(680);
  });
});
