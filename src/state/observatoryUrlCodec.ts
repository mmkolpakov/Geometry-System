import * as v from "valibot";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { BUILTIN_STAR_SYSTEM_PRESETS, DEFAULT_STAR_SYSTEM_ID, hasBuiltinStarSystemPreset } from "../data/starSystems";
import { PARAM_DEFINITIONS, PARAM_SCHEMA, type ParamSpec } from "../data/param-schema.v1";
import { SOLAR_ERA_IDS, type ObservatoryState } from "./observatoryTypes";

type StateKey = keyof ObservatoryState;
type QueryRule = [StateKey, ParamSpec];
const rules = Object.entries(PARAM_DEFINITIONS) as QueryRule[];
const visualModes: Record<string, Partial<ObservatoryState>> = {
  "TRAPPIST-1": { activeStarSystemId: "trappist-1" },
  zoom: { solarFramePreset: "outer" },
  "syzygy-chaos": { triplePreset: "alpha-centauri" },
  "aim-sun": { surfaceAimTarget: "sun-0" },
  battle: { dropletScenario: "battle" },
  pasta: { dropletView: "pasta" },
  "radio-2080": { radioYear: 2080 },
  "photoid-strike": { photoidMode: "strike" },
  saddle: { geometryProbe: "parallels" },
  gwRipples: { gwRipples: true },
  flatten2d: { dimMode: "flatten2d" },
  portal3d: { wormholeView: "portal3d" },
  flamm: { wormholeView: "embedding" },
  "ccc-aeons": { act10View: "ccc-aeons" },
};

function inScope(spec: ParamSpec, act: string | undefined): boolean { return !spec.act || !act || spec.act.includes(act); }
function parseValue(key: StateKey, raw: string | null, spec: ParamSpec): unknown {
  if (raw === null || raw.trim() === "") return undefined;
  if (spec.values && !spec.values.includes(raw)) return undefined;
  let value: unknown = raw;
  if (spec.kind === "boolean") { if (raw !== "1" && raw !== "0") return undefined; value = raw === "1"; }
  if (spec.kind === "number") { const number = Number(raw); if (!Number.isFinite(number)) return undefined; value = spec.precision === 0 ? Math.round(number) : number; }
  const parsed = v.safeParse(PARAM_SCHEMA, { [key]: value });
  return parsed.success ? (parsed.output as Record<string, unknown>)[key as string] : undefined;
}
function setIfValid(out: Partial<ObservatoryState>, key: StateKey, raw: string | null, spec: ParamSpec): void {
  const value = parseValue(key, raw, spec);
  if (value !== undefined) (out as Record<string, unknown>)[key as string] = value;
}
function setTestNumber(out: Partial<ObservatoryState>, key: "testSeed" | "testTime" | "clarityTimeSec", raw: string | null, min: number, max: number): void {
  const value = Number(raw);
  if (raw !== null && raw.trim() && Number.isFinite(value) && value >= min && value <= max) (out as Record<string, unknown>)[key] = key === "testSeed" ? Math.trunc(value) : value;
}

export function parseObservatoryQuery(search: string): Partial<ObservatoryState> {
  if (!search) return {};
  const q = new URLSearchParams(search.replace(/^\?+/, "?"));
  const out: Partial<ObservatoryState> = {};
  if (q.get("testMode") === "1") {
    out.testMode = true;
    setTestNumber(out, "testSeed", q.get("seed"), -2147483648, 2147483647);
    setTestNumber(out, "testTime", q.get("t"), -1_000_000_000, 1_000_000_000);
    setTestNumber(out, "clarityTimeSec", q.get("clarityTimeSec"), 0, 5);
    out.testFreeze = q.get("freeze") === "1" || q.get("testFreeze") === "1";
    if (q.get("clean") === "1") out.presentationMode = true;
  }
  for (const [key, spec] of rules) {
    if (!spec.url) continue;
    const raw = q.get(spec.url) ?? spec.aliases?.map((alias) => q.get(alias)).find((value) => value !== null) ?? null;
    setIfValid(out, key, raw, spec);
  }
  if (q.get("stereo") !== "sbs" && q.get("stereo") !== "anaglyph") delete out.stereoMode;
  const era = out.solarEra;
  if (era && SOLAR_ERA_IDS.includes(era)) {
    out.solarYears = SOLAR_ERA_DEFAULT_YEARS[era];
    out.selectedSolarBody = era === "bunker-era" ? "bunker-jupiter" : era === "crisis-deterrence" ? "space-elevator" : "earth";
    if (era !== "real-2026") out.flyToCounter = 1;
  }
  const starSystem = q.get("starSystem");
  if (starSystem && hasBuiltinStarSystemPreset(starSystem)) {
    const preset = BUILTIN_STAR_SYSTEM_PRESETS[starSystem];
    out.activeStarSystemId = preset.id;
    out.selectedSolarBody = preset.framePresets.earth.bodyId ?? preset.planets[0]?.id ?? preset.stars[0]?.id ?? "earth";
  } else if (starSystem) delete out.activeStarSystemId;
  if (q.get("pasta") === "1") out.dropletView = "pasta";
  if (q.get("pasta") === "0") out.dropletView = "exterior";
  const scenario = q.get("scenario");
  if ((scenario === "battle" || scenario === "swordholder" || scenario === "inspect") && q.get("pasta") !== "1") {
    out.dropletView = "exterior";
  }
  const legacyDroplet = q.get("droplet");
  if (legacyDroplet === "pasta" || legacyDroplet === "exterior") out.dropletView = legacyDroplet;
  if (q.get("wormhole") === "flamm") out.wormholeView = "embedding";
  const mode = q.get("mode");
  if (mode === "strike" || mode === "dilation") out.photoidMode = mode;
  if (mode && visualModes[mode]) Object.assign(out, visualModes[mode]);
  if (mode === "photoid-strike") out.photoidMode = "strike";
  if (q.get("dimObj") && q.get("dim") !== "flatten2d") out.dimMode = "slice4d";
  if (q.get("flatten") !== null) out.flattenAnimating = false;
  if ((q.get("k") !== null || q.get("probe") !== null) && q.get("warp") === null && q.get("gw") === null) {
    out.warpMode = false;
    out.gwRipples = false;
  }
  if (q.get("overlay") === "hud") out.hudCollapsed = false;
  if (q.get("overlay") === "labels" || q.get("labels") === "1") out.presentationCaptions = true;
  if (q.get("tool") && ["import", "missions", "stars", "compare", "record"].includes(q.get("tool") as string)) {
    out.activeModal = "lab";
    out.labTab = q.get("tool") as "import" | "missions" | "stars" | "compare" | "record";
  }
  return out;
}

function serializeValue(value: unknown, spec: ParamSpec): string {
  if (spec.kind === "boolean") return value ? "1" : "0";
  if (typeof value === "number" && spec.precision !== undefined) return value.toFixed(spec.precision);
  return String(value);
}

export function serializeObservatoryQuery(state: ObservatoryState): string {
  const q = new URLSearchParams();
  for (const [key, spec] of rules) {
    if (!spec.url || !inScope(spec, state.act)) continue;
    if (key === "dropletView" || key === "stereoMode" || key === "photoidMode") continue;
    if (key === "activeStarSystemId" && (state.activeStarSystemId === DEFAULT_STAR_SYSTEM_ID || !hasBuiltinStarSystemPreset(state.activeStarSystemId))) continue;
    const value = state[key];
    if (value === undefined || value === null || value === spec.default) continue;
    if (key === "flattenProgress" && state.flattenAnimating) continue;
    q.set(spec.url, serializeValue(value, spec));
  }
  if (state.act === "droplet-qcd" && state.dropletView === "pasta") q.set("pasta", "1");
  if (state.act === "dimensions" && state.dimObject !== "vault4d" && !q.has("dim")) q.set("dim", state.dimMode);
  if (state.act === "photoid-time") q.set("mode", state.photoidMode);
  if (state.stereoMode === "sbs" || state.stereoMode === "anaglyph") q.set("stereo", state.stereoMode);
  if (state.presentationCaptions) q.set("labels", "1");
  if (state.truthOverlay) q.set("truth", "1");
  return q.toString();
}
