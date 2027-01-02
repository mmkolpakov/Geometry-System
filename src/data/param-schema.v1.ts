import * as v from "valibot";
import type { ObservatoryState } from "../state/observatoryTypes";

type ParamKind = "number" | "boolean" | "enum" | "string";
export type ParamSpec = {
  kind: ParamKind;
  default: unknown;
  min?: number;
  max?: number;
  values?: readonly string[];
  url?: string;
  aliases?: readonly string[];
  act?: readonly string[];
  precision?: number;
  storageKey?: string;
  resetGroup?: "canonical" | "session" | "persistent";
};

const number = (min: number, max: number) => v.pipe(v.number(), v.finite(), v.minValue(min), v.maxValue(max));
const enumValue = (values: readonly [string, ...string[]]) => v.picklist(values);
const allActs = ["red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest", "photoid-time", "geometry-cosmos", "dimensions", "pocket-universe", "redemption-time"] as const;

const fieldSchemas = {
  locale: enumValue(["ru", "en", "zh-CN"]),
  depth: enumValue(["L1", "L2", "L3"]),
  spoilerTier: enumValue(["cosmos", "book1", "trilogy", "redemption"]),
  act: enumValue(allActs),
  presentationMode: v.boolean(),
  testMode: v.boolean(),
  testSeed: number(-2147483648, 2147483647),
  testTime: number(-1_000_000_000, 1_000_000_000),
  testFreeze: v.boolean(),
  clarityTimeSec: number(0, 5),
  solarYears: number(-43, 420),
  solarSpeed: number(0, 20),
  tripleSpeed: number(0, 20),
  surfaceFov: number(20, 120),
  surfaceSkyAltOffsetDeg: number(-90, 90),
  pastaLogDensity: number(0, 30),
  solarEra: enumValue(["real-2026", "crisis-deterrence", "bunker-era"]),
  activeStarSystemId: v.string(),
  solarPhysicalScale: v.boolean(),
  triplePreset: enumValue(["chaotic", "alpha-centauri", "figure-eight", "lagrange", "butterfly", "broucke-a2", "broucke-rosette", "kozai-lidov", "piano-trio-3d"]),
  integrator: enumValue(["yoshida4", "rk4"]),
  perturbationVx: number(0, 0.2),
  surfaceAimTarget: v.nullable(enumValue(["ziggurat", "colonnade", "sun-0", "sun-1", "sun-2"])),
  radioYear: number(1900, 2210),
  techDoublingYears: number(1, 200),
  aliceAngleDeg: number(-360, 360),
  dropletView: enumValue(["exterior", "pasta"]),
  dropletScenario: enumValue(["inspect", "battle", "swordholder"]),
  photoidMode: enumValue(["strike", "dilation"]),
  photoidSpeedNines: number(1, 16),
  photoidMassExp: number(0, 30),
  dilationSpeedNines: number(1, 16),
  dilationRsRatio: number(0, 0.98),
  gwRipples: v.boolean(),
  warpMode: v.boolean(),
  curvatureK: number(-1, 1),
  triangleScale: number(0.01, 10),
  warpBeta: number(-1, 1),
  w0: number(-5, 5),
  wa: number(-5, 5),
  omegaM: number(0, 2),
  omegaL: number(0, 2),
  sliceW: number(-2, 2),
  rotXW: number(-Math.PI, Math.PI),
  rotYW: number(-Math.PI, Math.PI),
  rotZW: number(-Math.PI, Math.PI),
  geometryProbe: enumValue(["triangle", "circle", "parallels"]),
  cosmologyPreset: enumValue(["lcdm", "desi-2026", "closed-recollapse"]),
  dimMode: enumValue(["slice4d", "flatten2d"]),
  dimObject: enumValue(["tesseract", "cell16", "cell24", "hopf", "vault4d"]),
  flattenProgress: number(0, 1),
  pocketMassWithdrawnPct: number(0, 44),
  wormholeView: enumValue(["embedding", "portal3d"]),
  wormholeThroat: number(0, 2),
  cccProgress: number(0, 1),
  calabiYauAlpha: number(0, 1),
  act10View: enumValue(["calabi-yau", "compactification", "ccc-aeons"]),
  stereoMode: enumValue(["off", "sbs", "anaglyph", "xr"]),
  audioVolume: number(0, 1),
  audioTheme: enumValue(["auto", "interstellar", "vangelis-cosmos", "kino-pulse", "solaris-80s", "glass-minimal", "red-coast-elegy", "droplet-menace", "bunker-requiem", "arrival-eternity"]),
  stereoIpdMm: number(56, 74),
  stereoDepthScale: number(0.5, 2),
  performanceMode: enumValue(["auto", "quality", "eco"]),
  showFpsMeter: v.boolean(),
  truthOverlay: v.boolean(),
  presentationCaptions: v.boolean(),
  tourStep: number(0, 3),
  cameraZoomDelta: number(-10, 10),
} as const;

export const PARAM_SCHEMA = v.partial(v.object(fieldSchemas));

const DEFAULT_DEFINITIONS = {
  locale: { kind: "enum", default: "ru", values: ["ru", "en", "zh-CN"], url: "lang", resetGroup: "canonical" },
  depth: { kind: "enum", default: "L1", values: ["L1", "L2", "L3"], url: "depth", resetGroup: "canonical" },
  spoilerTier: { kind: "enum", default: "redemption", values: ["cosmos", "book1", "trilogy", "redemption"], url: "story", resetGroup: "canonical" },
  act: { kind: "enum", default: "red-coast", values: allActs, url: "act", resetGroup: "canonical" },
  solarEra: { kind: "enum", default: "real-2026", values: ["real-2026", "crisis-deterrence", "bunker-era"], url: "era", act: ["red-coast"], resetGroup: "canonical" },
  triplePreset: { kind: "enum", default: "chaotic", values: ["chaotic", "alpha-centauri", "figure-eight", "lagrange", "butterfly", "broucke-a2", "broucke-rosette", "kozai-lidov", "piano-trio-3d"], url: "preset", act: ["three-suns", "surface-sky"], resetGroup: "canonical" },
  integrator: { kind: "enum", default: "yoshida4", values: ["yoshida4", "verlet", "rk4"], url: "int", act: ["three-suns", "surface-sky"], resetGroup: "canonical" },
  perturbationVx: { kind: "number", default: 0, min: 0, max: 0.2, url: "dv", precision: 3, act: ["three-suns", "surface-sky"], resetGroup: "canonical" },
  radioYear: { kind: "number", default: 2026, min: 1900, max: 2210, url: "radio", aliases: ["year"], precision: 0, act: ["dark-forest"], resetGroup: "canonical" },
  dropletView: { kind: "enum", default: "exterior", values: ["exterior", "pasta"], url: "droplet", act: ["droplet-qcd"], resetGroup: "canonical" },
  dropletScenario: { kind: "enum", default: "battle", values: ["inspect", "battle", "swordholder"], url: "scenario", act: ["droplet-qcd"], resetGroup: "canonical" },
  photoidMode: { kind: "enum", default: "strike", values: ["strike", "dilation"], url: "mode", aliases: ["photoid"], act: ["photoid-time"], resetGroup: "canonical" },
  curvatureK: { kind: "number", default: 1, min: -1, max: 1, url: "k", precision: 2, act: ["geometry-cosmos"], resetGroup: "canonical" },
  gwRipples: { kind: "boolean", default: false, url: "gw", act: ["geometry-cosmos"], resetGroup: "canonical" },
  warpMode: { kind: "boolean", default: false, url: "warp", act: ["geometry-cosmos"], resetGroup: "canonical" },
  geometryProbe: { kind: "enum", default: "triangle", values: ["triangle", "circle", "parallels"], url: "probe", act: ["geometry-cosmos"], resetGroup: "canonical" },
  cosmologyPreset: { kind: "enum", default: "desi-2026", values: ["lcdm", "desi-2026", "closed-recollapse"], url: "cosmo", act: ["geometry-cosmos"], resetGroup: "canonical" },
  dimMode: { kind: "enum", default: "flatten2d", values: ["slice4d", "flatten2d"], url: "dim", act: ["dimensions"], resetGroup: "canonical" },
  dimObject: { kind: "enum", default: "vault4d", values: ["tesseract", "cell16", "cell24", "hopf", "vault4d"], url: "dimObj", act: ["dimensions"], resetGroup: "canonical" },
  flattenProgress: { kind: "number", default: 0.44, min: 0, max: 1, url: "flatten", act: ["dimensions"], resetGroup: "canonical" },
  pocketMassWithdrawnPct: { kind: "number", default: 14, min: 0, max: 44, url: "wd", precision: 0, act: ["pocket-universe"], resetGroup: "canonical" },
  wormholeView: { kind: "enum", default: "portal3d", values: ["embedding", "portal3d"], url: "wormhole", act: ["pocket-universe"], resetGroup: "canonical" },
  cccProgress: { kind: "number", default: 0.32, min: 0, max: 1, url: "ccc", precision: 2, act: ["redemption-time"], resetGroup: "canonical" },
  act10View: { kind: "enum", default: "ccc-aeons", values: ["calabi-yau", "compactification", "ccc-aeons"], url: "act10", aliases: ["redemption"], act: ["redemption-time"], resetGroup: "canonical" },
  audioVolume: { kind: "number", default: 0.72, min: 0, max: 1, storageKey: "ephemeris:audio:vol", resetGroup: "persistent" },
  audioTheme: { kind: "enum", default: "auto", values: ["auto", "interstellar", "vangelis-cosmos", "kino-pulse", "solaris-80s", "glass-minimal", "red-coast-elegy", "droplet-menace", "bunker-requiem", "arrival-eternity"], storageKey: "ephemeris:audio:theme", resetGroup: "persistent" },
  stereoMode: { kind: "enum", default: "off", values: ["off", "sbs", "anaglyph", "xr"], url: "stereo", storageKey: "ephemeris:stereo:mode", resetGroup: "persistent" },
  stereoIpdMm: { kind: "number", default: 64, min: 56, max: 74, storageKey: "ephemeris:stereo:ipd", resetGroup: "persistent" },
  stereoDepthScale: { kind: "number", default: 1, min: 0.5, max: 2, storageKey: "ephemeris:stereo:depth", resetGroup: "persistent" },
} as const satisfies Partial<Record<keyof ObservatoryState, ParamSpec>>;

export const PARAM_DEFINITIONS = {
  ...DEFAULT_DEFINITIONS,
  activeStarSystemId: { kind: "string", default: "solar-j2000", url: "starSystem", act: ["red-coast"], resetGroup: "canonical" },
  solarPhysicalScale: { kind: "boolean", default: false, url: "phys", act: ["red-coast"], resetGroup: "canonical" },
  surfaceAimTarget: { kind: "enum", default: null, values: ["ziggurat", "colonnade", "sun-0", "sun-1", "sun-2"], url: "aim", act: ["three-suns", "surface-sky"], resetGroup: "canonical" },
  photoidSpeedNines: { kind: "number", default: 8, min: 1, max: 16, url: "nines", precision: 0, act: ["photoid-time"], resetGroup: "canonical" },
  dilationRsRatio: { kind: "number", default: 0.35, min: 0, max: 0.98, url: "rs", act: ["photoid-time"], resetGroup: "canonical" },
  presentationMode: { kind: "boolean", default: false, resetGroup: "session" },
  presentationCaptions: { kind: "boolean", default: false, url: "labels", resetGroup: "session" },
  truthOverlay: { kind: "boolean", default: false, url: "truth", resetGroup: "session" },
  performanceMode: { kind: "enum", default: "auto", values: ["auto", "quality", "eco"], url: "perf", resetGroup: "persistent" },
  showFpsMeter: { kind: "boolean", default: false, url: "fps", resetGroup: "session" },
  solarYears: { kind: "number", default: 0, min: -43, max: 420, resetGroup: "canonical" },
  solarSpeed: { kind: "number", default: 2, min: 0, max: 20, resetGroup: "canonical" },
  tripleSpeed: { kind: "number", default: 1, min: 0, max: 20, resetGroup: "canonical" },
  surfaceFov: { kind: "number", default: 58, min: 20, max: 120, resetGroup: "canonical" },
  surfaceSkyAltOffsetDeg: { kind: "number", default: 0, min: -90, max: 90, resetGroup: "canonical" },
  pastaLogDensity: { kind: "number", default: 13.75, min: 0, max: 30, resetGroup: "canonical" },
  techDoublingYears: { kind: "number", default: 25, min: 1, max: 200, resetGroup: "canonical" },
  aliceAngleDeg: { kind: "number", default: 45, min: -360, max: 360, resetGroup: "canonical" },
  photoidMassExp: { kind: "number", default: 0, min: 0, max: 30, resetGroup: "canonical" },
  dilationSpeedNines: { kind: "number", default: 8, min: 1, max: 16, resetGroup: "canonical" },
  triangleScale: { kind: "number", default: 0.85, min: 0.01, max: 10, resetGroup: "canonical" },
  warpBeta: { kind: "number", default: 0.65, min: -1, max: 1, resetGroup: "canonical" },
  w0: { kind: "number", default: -1, min: -5, max: 5, resetGroup: "canonical" },
  wa: { kind: "number", default: 0, min: -5, max: 5, resetGroup: "canonical" },
  omegaM: { kind: "number", default: 0.3, min: 0, max: 2, resetGroup: "canonical" },
  omegaL: { kind: "number", default: 0.7, min: 0, max: 2, resetGroup: "canonical" },
  sliceW: { kind: "number", default: 0, min: -2, max: 2, resetGroup: "canonical" },
  rotXW: { kind: "number", default: 0.55, min: -Math.PI, max: Math.PI, resetGroup: "canonical" },
  rotYW: { kind: "number", default: 0.35, min: -Math.PI, max: Math.PI, resetGroup: "canonical" },
  rotZW: { kind: "number", default: 0.35, min: -Math.PI, max: Math.PI, resetGroup: "canonical" },
  wormholeThroat: { kind: "number", default: 0.55, min: 0, max: 2, resetGroup: "canonical" },
  calabiYauAlpha: { kind: "number", default: 0.55, min: 0, max: 1, resetGroup: "canonical" },
  tourStep: { kind: "number", default: 0, min: 0, max: 3, resetGroup: "session" },
  cameraZoomDelta: { kind: "number", default: 0, min: -10, max: 10, resetGroup: "session" },
} as const satisfies Partial<Record<keyof ObservatoryState, ParamSpec>>;

type DefaultKeys = keyof typeof DEFAULT_DEFINITIONS;
export const DEFAULT_OBSERVATORY_PARAMS = Object.fromEntries(
  Object.keys(DEFAULT_DEFINITIONS).map((key) => [key, DEFAULT_DEFINITIONS[key as DefaultKeys].default]),
) as { [K in DefaultKeys]: (typeof DEFAULT_DEFINITIONS)[K]["default"] };

export function clampParam<K extends keyof ObservatoryState>(key: K, value: ObservatoryState[K]): ObservatoryState[K] {
  const spec = (PARAM_DEFINITIONS as Partial<Record<keyof ObservatoryState, ParamSpec>>)[key];
  if (!spec || typeof value !== "number") return value;
  if (!Number.isFinite(value)) return spec.default as ObservatoryState[K];
  const bounded = Math.min(spec.max ?? value, Math.max(spec.min ?? value, value));
  const parsed = v.safeParse(PARAM_SCHEMA, { [key]: bounded });
  return parsed.success ? (parsed.output as Partial<ObservatoryState>)[key] as ObservatoryState[K] : spec.default as ObservatoryState[K];
}
