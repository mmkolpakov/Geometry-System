import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  EngineSceneLoader,
  type EngineSceneLoader as EngineSceneLoaderType,
} from "./engineSceneLoader";
import {
  installObservabilityHook,
  type EphemerisObsSnapshot,
} from "./observability";
import type {
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "./types";
import type { ActId, ObservatoryState } from "../state/observatoryStore";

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
const engineSources: Record<string, string> = Object.fromEntries(
  Object.entries({
    ...import.meta.glob("./**/*.ts", {
      eager: true,
      query: "?raw",
      import: "default",
    }),
    ...import.meta.glob("./**/*.tsx", {
      eager: true,
      query: "?raw",
      import: "default",
    }),
  }).filter(([path]) => path.startsWith("./")),
);
const sceneSources: Record<string, string> = import.meta.glob(
  "./scenes/**/*.ts",
  { eager: true, query: "?raw", import: "default" },
);
const shaderSources: Record<string, string> = import.meta.glob(
  "./shaders/**/*.ts",
  { eager: true, query: "?raw", import: "default" },
);
const runnerSources: Record<string, string> = import.meta.glob(
  "./runner/**/*.ts",
  { eager: true, query: "?raw", import: "default" },
);

const BASELINE_ALL_SRC_LINES = 62_309;
const BASELINE_MULTI_STATEMENT_LINES = 72;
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

function productionLongLineCount(
  sources: Record<string, string>,
  pathPredicate: (path: string) => boolean,
): number {
  return productionEntries(sources)
    .filter(([path]) => pathPredicate(path))
    .reduce(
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
    while (cursor < chars.length && /\s/.test(chars[cursor] ?? "")) {
      cursor++;
    }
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

function sourceEnding(
  sources: Record<string, string>,
  suffix: string,
): string {
  return (
    productionEntries(sources).find(([path]) => path.endsWith(suffix))?.[1] ??
    ""
  );
}

function familyEntries(
  sceneFile: string,
  directory: string,
): [string, string][] {
  return productionEntries(sceneSources).filter(
    ([path]) =>
      path === `./scenes/${sceneFile}.ts` ||
      path.startsWith(`./scenes/${directory}/`),
  );
}

function countInlineGlsl(entries: [string, string][]): number {
  return entries.reduce(
    (count, [, source]) =>
      count +
      (source.match(/new\s+THREE\.ShaderMaterial\s*\(/g)?.length ?? 0) +
      (source.match(/void\s+main\s*\(/g)?.length ?? 0),
    0,
  );
}

function shaderConstructionViolations(): string[] {
  const violations: string[] = [];
  for (const [path, source] of productionEntries(sceneSources)) {
    if (
      /\bnew\s+(?:THREE\.)?ShaderMaterial\s*\(/.test(source) ||
      /THREE\s*\[\s*["']ShaderMaterial["']\s*\]/.test(source) ||
      /const\s+SM\s*=\s*THREE\.ShaderMaterial\b/.test(source) ||
      /new\s+SM\s*\(/.test(source)
    ) {
      violations.push(path);
    }
  }
  return violations;
}

function updateBody(source: string): string {
  const start = source.indexOf("\n  update(");
  if (start < 0) return "";
  const end = source.indexOf("\n  getDiagnostics(", start);
  return source.slice(start, end < 0 ? source.length : end);
}

function makeSnapshot(version: string): EphemerisObsSnapshot {
  return {
    version,
    timestamp: new Date(0).toISOString(),
    renderFrame: 0,
    act: "red-coast",
    depth: "L1",
    locale: "en",
    presentationMode: false,
    render: {
      backend: "webgl2",
      glRenderer: "test",
      isSoftwareRenderer: true,
      width: 1,
      height: 1,
      dpr: 1,
      drawCalls: 0,
      triangles: 0,
      geometries: 0,
      textures: 0,
      shadowMapEnabled: false,
      frameTimeMsAvg: 0,
      frameTimeMsP95: 0,
      fps: 60,
      performanceMode: "auto",
      adaptiveDprScale: 1,
    },
    camera: {
      position: [0, 0, 1],
      target: [0, 0, 0],
      fov: 44,
      near: 0.1,
      far: 1600,
      transitioning: false,
      transitionTargetId: null,
      viewOffsetY: 0,
      viewOffsetEnabled: false,
    },
    heroAnchor: null,
    heroAnchorKind: "none",
    heroScreen: null,
    assets: { loadedModels: [], failedModels: [], fallbackCount: 0 },
    hud: {
      katexCount: 0,
      katexClippedCount: 0,
      chartCount: 0,
      chartClippedCount: 0,
      labelCount: 0,
      labelOverlapCount: 0,
      hudViewportCoveragePct: 0,
    },
  };
}

class ProbeScene implements ISceneController {
  readonly group = new THREE.Group();
  readonly camera = {
    pos: [0, 0, 5] as [number, number, number],
    target: [0, 0, 0] as [number, number, number],
  };

  constructor(readonly actId: ActId) {}

  update(
    _dt: number,
    _elapsed: number,
    _state: ObservatoryState,
    _ctx: EngineContext,
    _labelsOut: ScreenLabel[],
  ): void {}

  dispose(_ctx: EngineContext): void {
    this.group.clear();
  }
}

function constructorFor(act: ActId): new (
  ctx: EngineContext,
) => ISceneController {
  return class ActProbeScene extends ProbeScene {
    constructor(_ctx: EngineContext) {
      super(act);
    }
  };
}

function fakeEngineContext(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
): EngineContext {
  return {
    renderer,
    scene,
    assets: {} as EngineContext["assets"],
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1,
    viewportH: 1,
    projectToScreen: () => ({ x: 0, y: 0, visible: true }),
    flyToPoint: () => {},
    createStarMaterial: () => new THREE.ShaderMaterial(),
    createCoronaShell: () => new THREE.Mesh(),
    createCoronaSprite: () => new THREE.Sprite(),
    setCameraLimits: () => {},
    getCameraPosition: (out) => out,
    aimCameraAtDirection: () => {},
    disposeTree: () => {},
  };
}

type ActivatableLoader = EngineSceneLoaderType & {
  activateAct: (act: ActId) => unknown;
};

function hasActivationMethod(
  loader: EngineSceneLoaderType,
): loader is ActivatableLoader {
  return isRecord(loader) && isCallable(loader["activateAct"]);
}

interface ActivationResult {
  ok: boolean;
  value?: unknown;
  error?: unknown;
}

async function invokeActivation(
  loader: ActivatableLoader,
  act: ActId,
): Promise<ActivationResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const activation = Promise.resolve(loader.activateAct(act));
    const value = await new Promise<unknown>((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error(`activation of ${act} did not settle`)),
        1_000,
      );
      void activation.then(resolve, reject);
    });
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function readLifecycleState(loader: EngineSceneLoaderType): UnknownRecord | null {
  if (!isRecord(loader)) return null;
  const getState = loader["getState"];
  if (isCallable(getState)) {
    const value = getState.call(loader);
    if (isRecord(value)) return value;
  }
  const state = loader["state"];
  return isRecord(state) ? state : null;
}

function readGlobalAudit(): unknown {
  const globalObject: unknown = globalThis;
  return isRecord(globalObject)
    ? globalObject["__EPHEMERIS_AUDIT__"]
    : undefined;
}

function readGlobalObservation(): unknown {
  const globalObject: unknown = globalThis;
  return isRecord(globalObject)
    ? globalObject["__EPHEMERIS_OBS__"]
    : undefined;
}

describe("S4 native runner, atomic lazy rollback and modular shader oracle", () => {
  it("extracts ObservatoryEngine into an imported NativeThreeRunner", () => {
    const engineSource = sourceEnding(engineSources, "/ObservatoryEngine.ts");
    const runnerSource = sourceEnding(
      runnerSources,
      "/NativeThreeRunner.ts",
    );
    const runnerExported =
      /\bexport\s+(?:default\s+)?class\s+NativeThreeRunner\b/.test(
        runnerSource,
      ) ||
      /\bexport\s+(?:async\s+)?(?:const|function)\s+\w*(?:frame|render|lifecycle|runner|loop)\w*\b/i.test(
        runnerSource,
      );
    expect(runnerSource, "NativeThreeRunner.ts must exist").toBeTruthy();
    expect(runnerExported, "runner must export a frame lifecycle seam").toBe(
      true,
    );
    expect(engineSource).toMatch(
      /from\s+["']\.\/runner\/NativeThreeRunner(?:\.ts)?["']/,
    );
  });

  it("compresses ObservatoryEngine to the native-runner boundary", () => {
    const engineSource = sourceEnding(engineSources, "/ObservatoryEngine.ts");
    expect(engineSource.split(/\r?\n/).length).toBeLessThanOrEqual(520);
  });

  it("keeps PocketUniverseScene and pocket builders at zero inline GLSL", () => {
    const entries = familyEntries("PocketUniverseScene", "pocket");
    expect(entries.length).toBeGreaterThan(0);
    expect(countInlineGlsl(entries)).toBe(0);
  });

  it("keeps GeometryCosmosScene and geometry builders at zero inline GLSL", () => {
    const entries = familyEntries("GeometryCosmosScene", "geometry");
    expect(entries.length).toBeGreaterThan(0);
    expect(countInlineGlsl(entries)).toBe(0);
  });

  it("keeps SurfaceSkyScene and surface builders at zero inline GLSL", () => {
    const entries = familyEntries("SurfaceSkyScene", "surface");
    expect(entries.length).toBeGreaterThan(0);
    expect(countInlineGlsl(entries)).toBe(0);
  });

  it("keeps DimensionsScene and dimensions builders at zero inline GLSL", () => {
    const entries = familyEntries("DimensionsScene", "dimensions");
    expect(entries.length).toBeGreaterThan(0);
    expect(countInlineGlsl(entries)).toBe(0);
  });

  it("creates ShaderMaterial only through shader factories", () => {
    const factoryFiles = productionEntries(shaderSources).filter(
      ([, source]) =>
        /\bexport\s+(?:const|function|class)\s+\w*(?:shader|material)\w*/i.test(
          source,
        ),
    );
    expect(factoryFiles.length, "shader factories must exist").toBeGreaterThan(0);
    expect(shaderConstructionViolations()).toEqual([]);
  });

  it("runs an atomic A-failure-C activation sequence in the scene loader", async () => {
    const lifecycleSource = [
      sourceEnding(engineSources, "/engineSceneLoader.ts"),
      ...Object.values(runnerSources),
    ].join("\n");
    expect(lifecycleSource).toMatch(
      /chunkError|activationError|sceneLoading|lastError/,
    );

    const scene = new THREE.Scene();
    const renderer = {
      info: { memory: { geometries: 0, textures: 0 } },
    } as unknown as THREE.WebGLRenderer;
    const ctx = fakeEngineContext(renderer, scene);
    let activeAct: ActId = "red-coast";
    const options: ConstructorParameters<typeof EngineSceneLoader>[0] = {
      ctx,
      scene,
      renderer,
      getActiveAct: () => activeAct,
      isDisposed: () => false,
      getPendingGaiaPoints: () => null,
      setPendingGaiaPoints: () => {},
      loadChunk: async (act: ActId): Promise<unknown> => {
        if (act === "three-suns") {
          throw new Error("synthetic lazy chunk rejection");
        }
        return constructorFor(act);
      },
    };
    const loader = new EngineSceneLoader(options);
    loader.registerController("red-coast", new ProbeScene("red-coast"));
    expect(hasActivationMethod(loader), "loader needs activateAct").toBe(true);
    if (!hasActivationMethod(loader)) return;

    const enteredA = await invokeActivation(loader, "red-coast");
    expect(enteredA.ok, "initial act A must activate").toBe(true);
    expect(loader.controllers.get("red-coast")?.group.visible).toBe(true);

    const failedB = await invokeActivation(loader, "three-suns");
    if (!failedB.ok && failedB.error instanceof Error) {
      expect(failedB.error.message).not.toContain("did not settle");
    }
    expect(loader.controllers.get("red-coast")?.group.visible).toBe(true);
    expect(loader.controllers.get("three-suns")?.group.visible ?? false).toBe(
      false,
    );

    const failureState = readLifecycleState(loader);
    expect(failureState, "loader must expose settled lifecycle state").not.toBeNull();
    if (!failureState) return;
    const failureStatus = failureState["status"];
    const failureError =
      failureState["error"] ??
      failureState["chunkError"] ??
      failureState["activationError"];
    const failureLoading =
      failureState["loading"] ?? failureState["sceneLoading"];
    expect(failureLoading === false || failureStatus === "error").toBe(true);
    expect(failureError ?? failureStatus).toBeTruthy();

    activeAct = "surface-sky";
    const enteredC = await invokeActivation(loader, "surface-sky");
    expect(enteredC.ok, "next successful activation must settle").toBe(true);
    expect(loader.controllers.get("surface-sky")?.group.visible).toBe(true);
    expect(loader.controllers.get("red-coast")?.group.visible).toBe(false);
    expect(loader.controllers.get("three-suns")?.group.visible ?? false).toBe(
      false,
    );
    const successState = readLifecycleState(loader);
    expect(successState).not.toBeNull();
    if (!successState) return;
    const successStatus = successState["status"];
    const successError =
      successState["error"] ??
      successState["chunkError"] ??
      successState["activationError"];
    const successLoading =
      successState["loading"] ?? successState["sceneLoading"];
    const successSettled =
      successLoading === false ||
      ["ready", "active", "success", "idle"].includes(
        String(successStatus),
      );
    expect(successSettled).toBe(true);
    expect(successError).toBeFalsy();
  });

  it("keeps the newest observability owner after an older dispose", () => {
    const observabilitySource = sourceEnding(
      engineSources,
      "/observability.ts",
    );
    expect(observabilitySource).toContain("__EPHEMERIS_AUDIT__");

    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const previousAudit = Object.getOwnPropertyDescriptor(
      globalThis,
      "__EPHEMERIS_AUDIT__",
    );
    const firstSnapshot = makeSnapshot("first-owner");
    const secondSnapshot = makeSnapshot("second-owner");
    const firstProvider = () => firstSnapshot;
    const secondProvider = () => secondSnapshot;
    let disposeFirst = () => {};
    let disposeSecond = () => {};
    try {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: globalThis,
      });
      disposeFirst = installObservabilityHook(firstProvider);
      const firstAudit = readGlobalAudit();
      expect(firstAudit).toBeDefined();
      disposeSecond = installObservabilityHook(secondProvider);
      const secondAudit = readGlobalAudit();
      expect(secondAudit).toBeDefined();
      expect(secondAudit).not.toBe(firstAudit);
      disposeFirst();
      expect(readGlobalAudit()).toBe(secondAudit);
      const activeObservation = readGlobalObservation();
      expect(isCallable(activeObservation)).toBe(true);
      if (isCallable(activeObservation)) {
        expect(activeObservation()).toBe(secondSnapshot);
      }
    } finally {
      disposeFirst();
      disposeSecond();
      if (previousWindow) {
        Object.defineProperty(globalThis, "window", previousWindow);
      } else {
        delete (globalThis as UnknownRecord)["window"];
      }
      if (previousAudit) {
        Object.defineProperty(globalThis, "__EPHEMERIS_AUDIT__", previousAudit);
      } else {
        delete (globalThis as UnknownRecord)["__EPHEMERIS_AUDIT__"];
      }
    }
  });

  it("keeps DarkForest update free of frame allocations and DOM walks", () => {
    const source = sourceEnding(
      sceneSources,
      "/scenes/DarkForestScene.ts",
    );
    const body = updateBody(source);
    expect(body).toBeTruthy();
    expect(body).not.toMatch(/new\s+THREE\.(?:Vector3|Color|Box3)\s*\(/);
    expect(body).not.toMatch(
      /document\.(?:querySelector|querySelectorAll|getElementsBy)/,
    );
  });

  it("preserves source shape and anti-minification ceilings", () => {
    const unexpectedDirectories = Object.keys(allSrcSources)
      .map((path) => path.match(/^\.\.\/([^/]+)\//)?.[1])
      .filter(
        (directory): directory is string =>
          typeof directory === "string" &&
          !ALLOWED_SRC_DIRECTORIES.has(directory),
      );
    expect(unexpectedDirectories).toEqual([]);

    expect(minifiedImportExportViolations(engineSources)).toEqual([]);
    const currentMultiStatementLines = multiStatementLineCount(engineSources);
    expect(currentMultiStatementLines).toBeLessThanOrEqual(
      BASELINE_MULTI_STATEMENT_LINES,
    );
    const currentLongLines = productionLongLineCount(engineSources, () => true);
    expect(currentLongLines).toBeLessThanOrEqual(
      BASELINE_ENGINE_LONG_LINES + 3,
    );
  });

  it("requires an honest reduction across all production source lines", () => {
    if (isStrykerInstrumentation()) return;

    const allSrcLines = productionLineCount(allSrcSources);
    expect(allSrcLines).toBeLessThanOrEqual(BASELINE_ALL_SRC_LINES - 450);
  });
});
