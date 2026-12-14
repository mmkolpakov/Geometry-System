import { describe, expect, it } from "vitest";
import { OBSERVATORY_ACTS } from "./acts";
import { UI_STRINGS } from "./uiStrings";
import {
  ACT_ORDER,
  serializeObservatoryQuery,
  useObservatoryStore,
  type Locale,
} from "../state/observatoryStore";

const LOCALES: Locale[] = ["ru", "en", "zh-CN"];

describe("Trilingual observatory content & cognitive budget", () => {
  it("provides complete RU, EN, and ZH-CN localization for all 10 acts (Books I-IV) and all 3 depth layers", () => {
    expect(OBSERVATORY_ACTS).toHaveLength(10);
    expect(OBSERVATORY_ACTS).toHaveLength(ACT_ORDER.length);
    for (const act of OBSERVATORY_ACTS) {
      expect([1, 2, 3, 4]).toContain(act.book);
      for (const loc of LOCALES) {
        expect(act.shortNav[loc].trim().length).toBeGreaterThan(1);
        expect(act.title[loc].trim().length).toBeGreaterThan(4);
        expect(act.l1.hook[loc].trim().length).toBeGreaterThan(8);
        expect(act.l1.copy[loc].trim().length).toBeGreaterThan(20);
        expect(act.l1.tryAction[loc].trim().length).toBeGreaterThan(10);
        expect(act.l2.copy[loc].trim().length).toBeGreaterThan(20);
        expect(act.l3.copy[loc].trim().length).toBeGreaterThan(30);
        expect(act.storyMotif.cosmos[loc].trim().length).toBeGreaterThan(10);
        expect(act.storyMotif.book1[loc].trim().length).toBeGreaterThan(10);
        expect(act.storyMotif.trilogy[loc].trim().length).toBeGreaterThan(10);
        expect(act.storyMotif.redemption[loc].trim().length).toBeGreaterThan(10);
      }
      expect(act.l2.equations.length).toBeGreaterThan(0);
      expect(act.l3.equations.length).toBeGreaterThan(0);
      expect(act.l3.citations.length).toBeGreaterThan(0);
    }
  });

  it("enforces Grade-8 cognitive budget on L1 Intuition explanations (concise word count)", () => {
    for (const act of OBSERVATORY_ACTS) {
      const ruWords = act.l1.copy.ru.trim().split(/\s+/).length;
      const enWords = act.l1.copy.en.trim().split(/\s+/).length;
      expect(ruWords).toBeLessThanOrEqual(65);
      expect(enWords).toBeLessThanOrEqual(65);
    }
  });

  it("provides complete UI string bundles for RU, EN, and ZH-CN", () => {
    for (const loc of LOCALES) {
      expect(UI_STRINGS[loc].brand.length).toBeGreaterThan(2);
      expect(UI_STRINGS[loc].depthLabels.L1.short.length).toBeGreaterThan(1);
      expect(UI_STRINGS[loc].depthLabels.L3.short.length).toBeGreaterThan(1);
    }
  });

  it("serializes observatory state cleanly to shareable URL query strings", () => {
    useObservatoryStore.setState({
      locale: "en",
      act: "three-suns",
      depth: "L3",
      triplePreset: "butterfly",
      integrator: "rk4",
      perturbationVx: 0.001,
    });
    const q = serializeObservatoryQuery(useObservatoryStore.getState());
    expect(q).toContain("lang=en");
    expect(q).toContain("act=three-suns");
    expect(q).toContain("depth=L3");
    expect(q).toContain("preset=butterfly");
    expect(q).toContain("int=rk4");
    expect(q).toContain("dv=0.001");
  });
});
