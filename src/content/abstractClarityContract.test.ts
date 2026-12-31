import { describe, expect, it } from "vitest";

const ABSTRACT_ACTS = [
  "three-suns",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
] as const;
const LOCALES = ["ru", "en", "zh-CN"] as const;
const PHASES = ["object", "process", "scale"] as const;
const AI_MARKERS = /\b(?:AI|GPT|ChatGPT|generated)\b/i;
const RAW_MATH = /[$\\]/;
const FALSE_METRIC_SCALE = /(?:\b(?:km|m|AU|pc|ly)\b|(?:^|\s)(?:км|м|а\.е\.|св\.\s*л)(?:\s|$)|公里|千米|天文单位)/i;

type Locale = (typeof LOCALES)[number];
type Phase = (typeof PHASES)[number];
type Act = (typeof ABSTRACT_ACTS)[number];
type AbstractClarityModule = {
  ABSTRACT_CLARITY_ACTS: readonly string[];
  ABSTRACT_CLARITY_SPECS: Record<Act, {
    scaleKind: "physical" | "topological";
    phases: Record<Phase, Record<Locale, string>>;
  }>;
  resolveClarityPhase: (elapsedSec: number) => Phase;
};

describe("v37.2.0 abstract clarity oracle contract", () => {
  it("validates the real declarative contract for all acts, locales, and phases", async () => {
    const modPath = "./abstractClarity";
    const mod = (await import(/* @vite-ignore */ modPath)) as AbstractClarityModule;

    expect(mod.ABSTRACT_CLARITY_ACTS).toEqual(ABSTRACT_ACTS);
    expect(mod.resolveClarityPhase(0)).toBe("object");
    expect(mod.resolveClarityPhase(1.49)).toBe("object");
    expect(mod.resolveClarityPhase(1.5)).toBe("process");
    expect(mod.resolveClarityPhase(3.49)).toBe("process");
    expect(mod.resolveClarityPhase(3.5)).toBe("scale");
    expect(mod.resolveClarityPhase(5)).toBe("scale");

    for (const act of ABSTRACT_ACTS) {
      const spec = mod.ABSTRACT_CLARITY_SPECS[act];
      expect(spec.scaleKind).toMatch(/^(physical|topological)$/);
      if (act === "dimensions" || act === "redemption-time") {
        expect(spec.scaleKind).toBe("topological");
      }
      for (const locale of LOCALES) {
        for (const phase of PHASES) {
          const label = spec.phases[phase][locale].trim();
          expect(label, `${act}/${locale}/${phase} must be non-empty`).not.toBe("");
          if (locale === "zh-CN") {
            expect(Array.from(label).length, `${act}/${phase} zh-CN label is too long`).toBeLessThanOrEqual(16);
          } else {
            expect(label.split(/\s+/).length, `${act}/${locale}/${phase} label is too long`).toBeLessThanOrEqual(4);
          }
          expect(label).not.toMatch(RAW_MATH);
          expect(label).not.toMatch(AI_MARKERS);
        }
        if (spec.scaleKind === "topological") {
          const scaleLabel = spec.phases.scale[locale];
          expect(scaleLabel).not.toMatch(FALSE_METRIC_SCALE);
          expect(scaleLabel).toMatch(/(?:4D|3D|topolog|тополог|проекц|投影|拓扑|conformal|конформ|共形)/i);
        }
      }
    }
  });
});
