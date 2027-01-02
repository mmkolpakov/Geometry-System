import consequenceData from "../data/consequences.v1.json" with { type: "json" };
import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { ActId } from "../content/actTypes";
import { useObservatoryStore } from "./observatoryStore";
import { clearLiveConsequence, getConsequenceState, isCurrentConsequencePhase, publishLiveConsequence, setConsequenceState } from "./liveConsequence";
import type { Locale } from "./observatoryTypes";
type ConsequenceSeverity = "calm" | "escalating" | "critical" | "memorial";
type DataValue = string | { variants: string[] };
type DataEntry = { headline: Record<Locale, DataValue>; subline: Record<Locale, DataValue> };
const data = consequenceData as unknown as Record<string, DataEntry[]>;
type Context = Record<string, string | number | boolean>;
type Severity = ConsequenceSeverity;
function render(value: DataValue, context: Context): string {
  const source = typeof value === "string" ? value : value.variants[Number(context.variant ?? 0)] ?? value.variants[0] ?? "";
  return source.replace(/\{(\w+)\}/g, (_, key: string) => String(context[key] ?? `{${key}}`));
}
function publishEntry(act: ActId, index: number, phaseKey: string, severity: Severity, context: Context = {}, cue?: PulseSoundKind, immediate = false, cueSlot?: string, cueVal?: string): void {
  if (isCurrentConsequencePhase(act, phaseKey)) return;
  const entry = data[act === "red-coast" ? "redCoast" : act === "three-suns" ? "threeSuns" : act === "surface-sky" ? "surfaceSky" : act === "droplet-qcd" ? "droplet" : act === "dark-forest" ? "darkForest" : act === "photoid-time" ? "photoid" : act === "geometry-cosmos" ? "geometryCosmos" : act === "pocket-universe" ? "pocket" : act === "redemption-time" ? "redemption" : "dimensions"]?.[index];
  if (!entry) return;
  const fireCue = Boolean(cue && cueSlot && cueVal !== undefined && getConsequenceState(act, cueSlot) !== cueVal);
  if (fireCue && cueSlot && cueVal !== undefined) setConsequenceState(act, cueSlot, cueVal);
  const locales = ["ru", "en", "zh-CN"] as const;
  const headline = Object.fromEntries(locales.map((locale) => [locale, render(entry.headline[locale], context)])) as Record<Locale, string>;
  const subline = Object.fromEntries(locales.map((locale) => [locale, render(entry.subline[locale], context)])) as Record<Locale, string>;
  publishLiveConsequence({ act, phaseKey, severity, headline, subline, ...(fireCue && cue ? { audioCue: cue } : {}), ...(immediate ? { immediate: true } : {}) });
}
const finite = (value: number): boolean => Number.isFinite(value);
const clear = (act: ActId): void => clearLiveConsequence(act);

export const RED_COAST_MAX_PULSE_HOURS = 26;
export function advanceRedCoastLightPulseHours(hours: number, dt: number): number { if (!finite(hours) || !finite(dt)) return 0;
const h = Math.max(0, Math.min(26, hours));
if (h >= 26 || dt <= 0) return h;
return Math.min(26, (h + 0.018 / 0.28) * Math.exp(0.28 * Math.min(dt, 0.25)) - 0.018 / 0.28);
}
export function syncRedCoastConsequence(hours: number, active: boolean, canonical: boolean, testMode: boolean): void { if (testMode || !active || !canonical || !finite(hours)) return clear("red-coast");
const h = Math.max(0, hours);
const stage = h < 0.14 ? "moon" : h < 0.55 ? "sun-mars" : h < 5.5 ? "jupiter" : h < 18 ? "pluto" : "proxima-reply";
const index = ["moon", "sun-mars", "jupiter", "pluto", "proxima-reply"].indexOf(stage);
useObservatoryStore.getState().recordCosmicMemory({ redCoastTransmitted: true });
if (stage === "moon") setConsequenceState("red-coast", "cueStage", "moon");
publishEntry("red-coast", index, `red-coast:${stage}`, stage === "moon" ? "calm" : stage === "proxima-reply" ? "memorial" : "escalating", {}, stage === "proxima-reply" ? "radio" : undefined, false, "cueStage", "proxima-reply");
}
export function syncThreeSunsConsequence(rms: number, perturbation: number, playing: boolean, testMode: boolean): void { if (testMode || !playing || !finite(rms) || !finite(perturbation) || perturbation <= 0) return clear("three-suns");
const x = Math.max(0, rms);
const last = getConsequenceState("three-suns", "stage");
const stage = last === "chaotic" ? (x < 0.04 ? "coherent" : x < 0.30 ? "diverging" : "chaotic") : last === "diverging" ? (x >= 0.45 ? "chaotic" : x < 0.04 ? "coherent" : "diverging") : x >= 0.45 ? "chaotic" : x >= 0.08 ? "diverging" : "coherent";
setConsequenceState("three-suns", "stage", stage);
publishEntry("three-suns", ["coherent", "diverging", "chaotic"].indexOf(stage), `three-suns:${stage}`, stage === "chaotic" ? "critical" : stage === "diverging" ? "escalating" : "calm", {}, stage === "chaotic" ? "chirp" : undefined, false, "cueStage", "chaotic");
}
export function syncSurfaceSkyConsequence(temp: number, suns: number, playing: boolean, testMode: boolean): void { if (testMode || !playing || !finite(temp) || temp <= 0) return clear("surface-sky");
const tK = Math.round(temp);
const last = getConsequenceState("surface-sky", "band");
const band = last === "hot" ? (tK < 230 ? "cold" : tK < 300 ? "temperate" : "hot") : last === "cold" ? (tK > 320 ? "hot" : tK > 250 ? "temperate" : "cold") : tK > 320 ? "hot" : tK < 230 ? "cold" : "temperate";
setConsequenceState("surface-sky", "band", band);
const stage = suns >= 3 ? "syzygy" : band;
const index = { syzygy: 0, hot: 1, cold: 2, temperate: 3 }[stage];
publishEntry("surface-sky", index, `surface:${stage}`, stage === "syzygy" ? "critical" : stage === "hot" ? "escalating" : stage === "cold" ? "memorial" : "calm", { tK }, stage === "syzygy" ? "braaam" : undefined, false, "cueStage", "syzygy");
}
export function syncDropletConsequence(sec: number, period: number, scenario: "inspect" | "battle" | "swordholder", view: "exterior" | "pasta", testMode: boolean): void { if (testMode || view !== "exterior" || scenario !== "battle" || !finite(sec) || period <= 0) return clear("droplet-qcd");
const f = Math.max(0, Math.min(1, sec / period));
const stage = f < 0.14 ? "formation" : f < 0.45 ? "breach" : f < 0.78 ? "cascade" : "silence";
if (stage === "silence") useObservatoryStore.getState().recordCosmicMemory({ dropletFleetSilenced: true });
publishEntry("droplet-qcd", ["formation", "breach", "cascade", "silence"].indexOf(stage), `droplet:${stage}`, stage === "formation" ? "calm" : stage === "silence" ? "memorial" : "critical", {}, stage === "breach" ? "chirp" : stage === "silence" ? "vacuum-silence" : undefined, false, stage === "breach" ? "cueBreach" : stage === "silence" ? "cueSilence" : undefined, stage === "breach" || stage === "silence" ? "1" : undefined);
}
export function syncDarkForestConsequence(year: number, stars: number, exoplanets: number, testMode: boolean): void { if (testMode || !finite(year) || year <= 1936) return clear("dark-forest");
const rLy = Math.max(0, year - 1936);
const stage = rLy < 4.25 ? "near-sol" : rLy < 49.5 ? "proxima" : rLy < 89.5 ? "spell-50ly" : year < 2114 ? "radiosphere-90ly" : "spell-return";
const starsTxt = stars > 0 ? stars.toLocaleString("en-US") : "Gaia DR3";
const exoTxt = exoplanets > 0 ? exoplanets : "200+";
const distance = stage === "near-sol" ? rLy.toFixed(1) : String(Math.round(rLy));
publishEntry("dark-forest", ["near-sol", "proxima", "spell-50ly", "radiosphere-90ly", "spell-return"].indexOf(stage), `dark-forest:${stage}`, stage === "spell-return" ? "memorial" : stage === "near-sol" || stage === "proxima" ? "calm" : "escalating", { rLy: distance, starsTxt, exoTxt }, stage === "spell-return" ? "radio" : undefined, true, "cueStage", "spell-return");
}
export function syncPhotoidConsequence(cycle: number, mode: "strike" | "dilation", unbind: boolean, ratio: number, testMode: boolean): void { if (testMode || mode !== "strike" || !finite(cycle) || !finite(ratio)) return clear("photoid-time");
const c = Math.max(0, Math.min(1, cycle));
const tier = unbind ? "unbind" : "sub";
const stage = c < 0.205 ? "approach" : c < 0.24 ? "penetration" : c < 0.5 ? "rupture" : "remnant";
const label = ratio >= 1 ? `${ratio.toFixed(2)}× U☉` : `${ratio.toFixed(3)}× U☉`;
const previous = (getConsequenceState("photoid-time", "lastTier") !== "" && getConsequenceState("photoid-time", "lastTier") !== tier) || (getConsequenceState("photoid-time", "lastStage") === stage && getConsequenceState("photoid-time", "lastRatio") !== "" && getConsequenceState("photoid-time", "lastRatio") !== label);
setConsequenceState("photoid-time", "lastTier", tier);
setConsequenceState("photoid-time", "lastStage", stage);
setConsequenceState("photoid-time", "lastRatio", label);
if (unbind && stage === "rupture") useObservatoryStore.getState().recordCosmicMemory({ photoidStarShattered: true });
const variant = unbind ? 0 : 1;
const severity = stage === "penetration" ? "critical" : stage === "rupture" ? (unbind ? "critical" : "calm") : stage === "remnant" ? (unbind ? "memorial" : "calm") : "escalating";
publishEntry("photoid-time", ["approach", "penetration", "rupture", "remnant"].indexOf(stage), `photoid:${tier}:${stage}:${label}`, severity, { ratioLabel: label, variant }, stage === "rupture" ? (unbind ? "braaam" : "chirp") : undefined, previous, "firedRuptureTier", `fired:${tier}`);
}
export function syncGeometryCosmosConsequence(warp: boolean, beta: number, gw: boolean, k: number, testMode: boolean): void { if (testMode || !finite(beta) || !finite(k)) return clear("geometry-cosmos");
const stage = warp && Math.abs(beta) > 0.12 ? "warp-deathline" : warp ? "warp-subluminal" : gw ? "gw" : Math.abs(k) < 0.08 ? "flat" : k < -0.15 ? "hyperbolic" : Math.abs(k - 1) > 0.18 ? "spherical" : "";
if (!stage) return clear("geometry-cosmos");
const index = ["warp-deathline", "warp-subluminal", "gw", "flat", "hyperbolic", "spherical"].indexOf(stage);
publishEntry("geometry-cosmos", index, `geometry:${stage}`, stage === "warp-deathline" ? "critical" : stage === "flat" || stage === "hyperbolic" || stage === "spherical" ? "calm" : "escalating", {}, stage === "warp-deathline" || stage === "gw" ? "chirp" : undefined, true, "cueStage", stage);
}
export function syncDimensionsConsequence(progress: number, mode: "slice4d" | "flatten2d", testMode: boolean): void { if (testMode || mode !== "flatten2d" || !finite(progress) || progress < 0.04) return clear("dimensions");
const stage = progress < 0.45 ? "unfolding" : progress < 0.9 ? "collapsing" : "flattened";
if (stage === "flattened") useObservatoryStore.getState().recordCosmicMemory({ foilCollapseWitnessed: true });
publishEntry("dimensions", ["unfolding", "collapsing", "flattened"].indexOf(stage), `dimensions:${stage}`, stage === "flattened" ? "memorial" : stage === "collapsing" ? "critical" : "escalating", {}, stage === "flattened" ? "glass-crunch" : undefined, false, "cueStage", "flattened");
}
export function syncPocketConsequence(withdrawn: number, omega: number, closed: boolean, testMode: boolean): void { if (testMode || !finite(withdrawn) || !finite(omega)) return clear("pocket-universe");
const value = omega.toFixed(2);
useObservatoryStore.getState().recordCosmicMemory({ pocketMassFate: closed ? "closed-rebirth" : "open-heatdeath" });
publishEntry("pocket-universe", closed ? 0 : 1, `pocket:${closed ? "closed" : "open"}:${value}`, closed ? "calm" : "memorial", { om: value }, undefined, true);
}
export function syncRedemptionConsequence(view: "calabi-yau" | "compactification" | "ccc-aeons", progress: number, fate: "pending" | "closed-rebirth" | "open-heatdeath", testMode: boolean): void { if (testMode || view === "calabi-yau" || !finite(progress)) return clear("redemption-time");
const stage = view === "compactification" ? "compactification" : progress < 0.45 ? "ccc-late" : progress < 0.8 ? "ccc-crossover" : "ccc-rebirth";
const index = ["compactification", "ccc-late", "ccc-crossover", "ccc-rebirth"].indexOf(stage);
const variant = fate === "closed-rebirth" ? 0 : fate === "open-heatdeath" ? 1 : 2;
publishEntry("redemption-time", index, `redemption:${stage}:${fate}`, fate === "open-heatdeath" && (stage === "ccc-crossover" || stage === "ccc-rebirth") ? "memorial" : stage === "ccc-crossover" ? "escalating" : "calm", { variant }, stage === "ccc-crossover" ? "chime" : undefined, true, "cueStage", "ccc-crossover");
}
