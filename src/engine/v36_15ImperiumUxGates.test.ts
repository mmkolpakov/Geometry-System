import { describe, expect, it } from "vitest";
import { getCanvasDockLabels } from "../ui/hud/HudCanvasDock";

describe("v36.15 Imperium-benchmarked UX/UI gates (labeled dock & localized controls)", () => {
  it("provides non-empty localized visible labels for every global transport dock action (G5)", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const labels = getCanvasDockLabels(locale);
      for (const value of Object.values(labels)) {
        expect(typeof value).toBe("string");
        expect(value.trim().length).toBeGreaterThanOrEqual(2);
      }
      expect(labels.pause).not.toBe(labels.play);
      expect(labels.reset).not.toBe(labels.clean);
    }
    expect(getCanvasDockLabels("ru").clean).toBe("Чисто");
    expect(getCanvasDockLabels("en").clean).toBe("Clean");
    expect(getCanvasDockLabels("zh-CN").clean).toBe("纯净");
  });
});
