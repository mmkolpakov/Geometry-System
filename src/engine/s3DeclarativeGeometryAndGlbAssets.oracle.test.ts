import { describe, expect, it } from "vitest";

const allSrcSources: Record<string, string> = {
  ...import.meta.glob("../**/*.ts", { eager: true, query: "?raw", import: "default" }),
  ...import.meta.glob("../**/*.tsx", { eager: true, query: "?raw", import: "default" }),
};
const engineSources: Record<string, string> = Object.fromEntries(
  Object.entries({
    ...import.meta.glob("./**/*.ts", { eager: true, query: "?raw", import: "default" }),
    ...import.meta.glob("./**/*.tsx", { eager: true, query: "?raw", import: "default" }),
  }).filter(([path]) => path.startsWith("./")),
);
const solarSources: Record<string, string> = import.meta.glob(
  "./scenes/solar/*.ts",
  { eager: true, query: "?raw", import: "default" },
);
const cadAssemblySources: Record<string, string> = import.meta.glob(
  "../data/cad-assemblies.v1.json",
  { eager: true, query: "?raw", import: "default" },
);

const BASELINE_ALL_SRC_LINES = 63_481;
const BASELINE_CAD_CLUSTER_LINES = 2_412;
const BASELINE_GEOMETRY_CALLS = 473;
const BASELINE_MULTI_SEMI_LINES = 74;
const BASELINE_ENGINE_LONG_LINES = 21;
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
const PRIMITIVE_NAMES =
  "(?:Box|Cylinder|Sphere|Cone|Torus|TorusKnot|Ring|Plane|Circle|Dodecahedron|Icosahedron|Octahedron|Tetrahedron|Capsule|Lathe|Extrude|Tube)";
const GEOMETRY_CALL_PATTERN = new RegExp(
  `(?:\\bnew\\s+(?:THREE\\.)?${PRIMITIVE_NAMES}Geometry\\s*\\(|THREE\\s*\\[\\s*["']${PRIMITIVE_NAMES}Geometry["']\\s*\\]\\s*\\(|\\bcreateAssemblyGeometry\\s*\\(\\s*["'])`,
  "g",
);
const GEOMETRY_PRIMITIVES = new Set([
  "box",
  "capsule",
  "circle",
  "cone",
  "cylinder",
  "dodecahedron",
  "extrude",
  "icosahedron",
  "lathe",
  "octahedron",
  "plane",
  "ring",
  "sphere",
  "tetrahedron",
  "torus",
  "torusknot",
  "tube",
]);
const CAD_MODULE_FILES = [
  "orbitalModels.ts",
  "historicalOrbitals.ts",
  "deepSpaceProbeModels.ts",
  "spacecraftModels.ts",
] as const;

type UnknownRecord = Record<string, unknown>;
type UnknownCallable = (...args: unknown[]) => unknown;

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCallable(value: unknown): value is UnknownCallable {
  return typeof value === "function";
}

function isProductionPath(path: string): boolean {
  return !path.includes(".test.") && !path.endsWith(".d.ts");
}

function productionEntries(sources: Record<string, string>): [string, string][] {
  return Object.entries(sources).filter(([path]) => isProductionPath(path));
}

function productionLineCount(sources: Record<string, string>): number {
  return productionEntries(sources).reduce(
    (total, [, source]) => total + source.split(/\r?\n/).length,
    0,
  );
}

function productionLongLineCount(
  sources: Record<string, string>,
  pathPredicate: (path: string) => boolean,
): number {
  return productionEntries(sources)
    .filter(([path]) => pathPredicate(path))
    .reduce(
      (total, [, source]) => total + source.split(/\r?\n/).filter((line) => line.length > 180).length,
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

function geometryCallCount(sources: Record<string, string>): number {
  return productionEntries(sources).reduce(
    (total, [, source]) => total + (source.match(GEOMETRY_CALL_PATTERN) ?? []).length,
    0,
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

interface NodeStat {
  size: number;
  isFile: () => boolean;
}

interface NodeFs {
  readFileSync: (path: URL, encoding?: "utf8") => string | Uint8Array;
  readdirSync: (path: URL) => string[];
  statSync: (path: URL) => NodeStat;
}

function getNodeFs(): NodeFs | null {
  const processValue = (globalThis as { process?: unknown }).process;
  if (!isRecord(processValue)) return null;
  const getBuiltinModule = processValue.getBuiltinModule;
  if (!isCallable(getBuiltinModule)) return null;
  const fsModule = getBuiltinModule("node:fs");
  if (!isRecord(fsModule)) return null;
  const readFileSyncValue = fsModule.readFileSync;
  const readdirSyncValue = fsModule.readdirSync;
  const statSyncValue = fsModule.statSync;
  if (!isCallable(readFileSyncValue) || !isCallable(readdirSyncValue) || !isCallable(statSyncValue)) return null;

  return {
    readFileSync: (path, encoding) => {
      const value = readFileSyncValue(path, encoding);
      if (typeof value === "string" || value instanceof Uint8Array) return value;
      throw new Error("node:fs readFileSync returned an unsupported value");
    },
    readdirSync: (path) => {
      const value = readdirSyncValue(path);
      if (Array.isArray(value) && value.every((entry): entry is string => typeof entry === "string")) {
        return value;
      }
      throw new Error("node:fs readdirSync returned an unsupported value");
    },
    statSync: (path) => {
      const value = statSyncValue(path);
      if (!isRecord(value) || typeof value.size !== "number" || !isCallable(value.isFile)) {
        throw new Error("node:fs statSync returned an unsupported value");
      }
      const isFile = value.isFile;
      return { size: value.size, isFile: () => Boolean(isFile.call(value)) };
    },
  };
}

function readBinaryFile(fs: NodeFs, path: URL): Uint8Array {
  const value = fs.readFileSync(path);
  if (typeof value === "string") throw new Error(`Expected binary file at ${path.href}`);
  return value;
}

function readAssemblyEntries(value: unknown): { key: string; value: unknown }[] {
  if (Array.isArray(value)) {
    return value.map((entry, index) => ({ key: String(index), value: entry }));
  }
  if (isRecord(value)) {
    return Object.entries(value).map(([key, entry]) => ({ key, value: entry }));
  }
  return [];
}

function normalizedPrimitive(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.toLowerCase().replace(/geometry$/, "").replace(/[^a-z]/g, "");
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function hasNumericPartParameters(part: UnknownRecord): boolean {
  const args = part.args;
  if (Array.isArray(args) && args.length > 0 && args.every(isFiniteNumber)) return true;
  const dimensionKeys = [
    "width",
    "height",
    "depth",
    "radius",
    "radiusTop",
    "radiusBottom",
    "length",
    "segments",
  ];
  if (dimensionKeys.some((key) => isFiniteNumber(part[key]))) return true;
  return ["size", "dimensions", "scale"].some((key) => {
    const value = part[key];
    return Array.isArray(value) && value.length > 0 && value.every(isFiniteNumber);
  });
}

function sourceForFile(sources: Record<string, string>, fileName: string): string {
  return (
    productionEntries(sources).find(
      ([path]) => path === `./${fileName}` || path.endsWith(`/${fileName}`),
    )?.[1] ?? ""
  );
}

describe("S3 frozen declarative geometry, typed solar and GLB asset oracle", () => {
  it("requires a real JSON assembly catalog and one name-based interpreter used by three CAD modules", () => {
    const rawAssemblies = Object.values(cadAssemblySources)[0] ?? "";
    expect(rawAssemblies, "src/data/cad-assemblies.v1.json must exist").toBeTruthy();
    if (!rawAssemblies) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawAssemblies);
    } catch {
      throw new Error("cad-assemblies.v1.json must contain valid JSON");
    }
    expect(isRecord(parsed)).toBe(true);
    if (!isRecord(parsed)) return;
    expect(parsed.schemaVersion).toBe("cad-assemblies.v1");

    const assemblyEntries = readAssemblyEntries(parsed.assemblies);
    expect(assemblyEntries.length, "cad-assemblies.v1 must contain at least 20 assemblies").toBeGreaterThanOrEqual(20);
    const names = assemblyEntries.map(({ key, value }) => {
      if (!isRecord(value)) return "";
      return typeof value.name === "string" ? value.name : Array.isArray(parsed.assemblies) ? "" : key;
    });
    expect(names.every((name) => name.trim().length > 0), "every assembly must have a name").toBe(true);
    expect(new Set(names).size, "assembly names must be unique").toBe(names.length);

    const requiredNameFamilies = [
      /station|iss|tiangong|arktika|jwst/i,
      /probe|voyager|horizons|clipper|staircase/i,
      /sputnik|explorer|vostok|mercury|salyut|mir|buran|shuttle|apollo|gateway|hubble|molniya/i,
      /structure|elevator|bunker|halo|vault|fleet|belt|pocket|droplet|solar/i,
    ];
    for (const family of requiredNameFamilies) {
      expect(names.some((name) => family.test(name)), `assembly names must cover ${family}`).toBe(true);
    }

    let totalParts = 0;
    for (const { key, value } of assemblyEntries) {
      expect(isRecord(value), `${key} assembly must be an object`).toBe(true);
      if (!isRecord(value)) continue;
      expect(Array.isArray(value.parts), `${key} assembly must declare parts`).toBe(true);
      if (!Array.isArray(value.parts)) continue;
      totalParts += value.parts.length;
      expect(value.parts.length, `${key} assembly must contain geometry parts`).toBeGreaterThan(0);
      for (const [index, part] of value.parts.entries()) {
        expect(isRecord(part), `${key} part ${index} must be an object`).toBe(true);
        if (!isRecord(part)) continue;
        const primitive = normalizedPrimitive(part.primitive ?? part.geometry ?? part.kind ?? part.type);
        expect(GEOMETRY_PRIMITIVES.has(primitive), `${key} part ${index} must name a supported primitive`).toBe(true);
        expect(hasNumericPartParameters(part), `${key} part ${index} must have numeric geometry parameters`).toBe(true);
      }
    }
    expect(totalParts, "the catalog must contain at least 220 declarative geometry parts").toBeGreaterThanOrEqual(220);

    const interpreterEntries = productionEntries(engineSources).filter(
      ([, source]) =>
        /from\s+["'][^"']*cad-assemblies\.v1\.json["']\s+with\s*\{\s*type:\s*["']json["']\s*\}/.test(source) &&
        /export\s+(?:(?:async)\s+)?function\s+build\w*Assembly\b|export\s+const\s+build\w*Assembly\b/.test(source),
    );
    expect(interpreterEntries.length, "src/engine must contain one exported JSON assembly interpreter").toBe(1);
    if (interpreterEntries.length !== 1) return;
    const [interpreterPath, interpreterSource] = interpreterEntries[0];
    expect(interpreterSource, `${interpreterPath} must resolve assemblies by name`).toMatch(/\b(?:CAD_ASSEMBLIES|assemblies)\b/);
    expect(interpreterSource, `${interpreterPath} must consume parts from the catalog`).toContain("parts");
    expect(interpreterSource, `${interpreterPath} must use an assembly name lookup`).toMatch(/\bname\b/);
    expect(interpreterSource.split(/\r?\n/).length, `${interpreterPath} must remain compact`).toBeLessThanOrEqual(260);

    const builderName =
      interpreterSource.match(/export\s+(?:(?:async)\s+)?function\s+(build\w*Assembly)\b/)?.[1] ??
      interpreterSource.match(/export\s+const\s+(build\w*Assembly)\b/)?.[1] ??
      "";
    expect(builderName, "the interpreter must export a build*Assembly function").toBeTruthy();
    if (!builderName) return;
    const calledBy = CAD_MODULE_FILES.filter((fileName) => {
      const source = sourceForFile(engineSources, fileName);
      return new RegExp(`\\b${builderName}\\s*\\(`).test(source);
    });
    expect(calledBy.length, `${builderName} must be called by at least three CAD modules`).toBeGreaterThanOrEqual(3);
  });

  it("rejects minified imports and newly glued production statements in engine", () => {
    const minifiedImports = minifiedImportExportViolations(engineSources);
    expect(minifiedImports, "production engine imports and exports must have a space before braces").toEqual([]);
    const currentMultiStatementLines = multiStatementLineCount(engineSources);
    expect(
      currentMultiStatementLines,
      `multiStatementLines ${currentMultiStatementLines} <= ${BASELINE_MULTI_SEMI_LINES}`,
    ).toBeLessThanOrEqual(BASELINE_MULTI_SEMI_LINES);
  });

  it("removes at least 180 manual primitive or literal-factory geometry calls from production engine code", () => {
    const currentCalls = geometryCallCount(engineSources);
    expect(currentCalls, `geometry calls ${currentCalls} <= ${BASELINE_GEOMETRY_CALLS - 180}`).toBeLessThanOrEqual(
      BASELINE_GEOMETRY_CALLS - 180,
    );
  });

  it("removes every SolarBuilderInternals any-bag from production solar builders", () => {
    const violations = productionEntries(solarSources)
      .filter(([, source]) => /SolarBuilderInternals|\[key:\s*string\]\s*:\s*any|:\s*any\b|\bas\s+any\b/.test(source))
      .map(([path]) => path);
    expect(violations).toEqual([]);
  });

  it("keeps every public GLB above 1 KiB, at or below 420000 bytes, and glTF 2.0", () => {
    const fs = getNodeFs();
    expect(fs, "typed node:fs access must be available for the GLB gate").not.toBeNull();
    if (!fs) return;

    const modelsUrl = new URL("../../public/models/", import.meta.url);
    const glbFiles = fs.readdirSync(modelsUrl).filter((name) => name.endsWith(".glb"));
    expect(glbFiles.length, "public/models must contain GLB assets").toBeGreaterThan(0);

    for (const fileName of glbFiles) {
      const fileUrl = new URL(fileName, modelsUrl);
      const stat = fs.statSync(fileUrl);
      expect(stat.isFile(), `${fileName} must be a regular file`).toBe(true);
      expect(stat.size, `${fileName} must be larger than 1 KiB`).toBeGreaterThan(1024);
      expect(stat.size, `${fileName} must be <= 420000 bytes`).toBeLessThanOrEqual(420_000);
      const bytes = readBinaryFile(fs, fileUrl);
      expect(bytes.length, `${fileName} header must be present`).toBeGreaterThanOrEqual(8);
      expect([bytes[0], bytes[1], bytes[2], bytes[3]], `${fileName} glTF magic`).toEqual([0x67, 0x6c, 0x54, 0x46]);
      const version = (bytes[4] ?? 0) | ((bytes[5] ?? 0) << 8) | ((bytes[6] ?? 0) << 16) | ((bytes[7] ?? 0) << 24);
      expect(version, `${fileName} glTF version`).toBe(2);
    }
  });

  it("holds the honest CAD-cluster and repository line budgets without adding src folders", () => {
    if (isStrykerInstrumentation()) return;

    const unexpectedDirectories = Object.keys(allSrcSources)
      .map((path) => path.match(/^\.\.\/([^/]+)\//)?.[1])
      .filter(
        (directory): directory is string =>
          typeof directory === "string" && !ALLOWED_SRC_DIRECTORIES.has(directory),
      );
    expect(unexpectedDirectories).toEqual([]);

    const allSrcLines = productionLineCount(allSrcSources);
    const cadModuleEntries = CAD_MODULE_FILES.map((fileName) => [
      fileName,
      sourceForFile(engineSources, fileName),
    ] as const);
    const interpreterEntries = productionEntries(engineSources).filter(([, source]) =>
      /cad-assemblies\.v1\.json/.test(source),
    );
    const cadBudgetSources = Object.fromEntries([...cadModuleEntries, ...interpreterEntries]);
    const cadClusterLines = productionLineCount(cadBudgetSources);
    const engineLongLines = productionLongLineCount(engineSources, () => true);

    expect(cadModuleEntries.every(([, source]) => source.length > 0)).toBe(true);
    expect(
      cadClusterLines,
      `CAD modules plus interpreter ${cadClusterLines} <= ${BASELINE_CAD_CLUSTER_LINES - 1100}`,
    ).toBeLessThanOrEqual(BASELINE_CAD_CLUSTER_LINES - 1100);
    expect(allSrcLines, `all production src ${allSrcLines} <= ${BASELINE_ALL_SRC_LINES - 1100}`).toBeLessThanOrEqual(
      BASELINE_ALL_SRC_LINES - 1100,
    );
    expect(engineLongLines, `engine long lines ${engineLongLines} <= ${BASELINE_ENGINE_LONG_LINES + 5}`).toBeLessThanOrEqual(
      BASELINE_ENGINE_LONG_LINES + 5,
    );
  });
});
