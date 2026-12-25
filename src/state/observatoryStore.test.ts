import { describe, expect, it } from "vitest";
import {
  DEFAULT_OBSERVATORY_PARAMS,
  parseObservatoryQuery,
  serializeObservatoryQuery,
  useObservatoryStore,
} from "./observatoryStore";
import { readEnumStorage, readNumberStorage, readStringStorage } from "./storage";

describe("observatory storage & URL query parsing", () => {
  it("preserves an explicit Act 08 slice4d deep link", () => {
    const parsed = parseObservatoryQuery("?act=dimensions&dim=slice4d");
    expect(parsed.act).toBe("dimensions");
    expect(parsed.dimMode).toBe("slice4d");
  });

  it("keeps default audio volume 0.72 when storage key is missing or empty", () => {
    expect(readNumberStorage("ephemeris:missing-key", 0.72, 0, 1)).toBe(0.72);
    expect(readEnumStorage("ephemeris:missing-enum", ["auto", "interstellar"], "auto")).toBe("auto");
    expect(useObservatoryStore.getState().audioVolume).toBe(0.72);
  });

  it("persists and reads typed ephemeris:* storage keys cleanly", () => {
    const store = new Map<string, string>([["ephemeris:tour:v1:done", "1"]]);
    const origWin = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
        },
      },
      configurable: true,
    });
    expect(readStringStorage("ephemeris:tour:v1:done")).toBe("1");
    Object.defineProperty(globalThis, "window", { value: origWin, configurable: true });
  });

  it("ignores empty or out-of-range numeric URL params rather than coercing '' to 0", () => {
    const parsed = parseObservatoryQuery("?act=geometry-cosmos&k=&wd=&ccc=&dv=&radio=");
    expect(parsed.act).toBe("geometry-cosmos");
    expect(parsed.curvatureK).toBeUndefined();
    expect(parsed.pocketMassWithdrawnPct).toBeUndefined();
    expect(parsed.cccProgress).toBeUndefined();
    expect(parsed.perturbationVx).toBeUndefined();
    expect(parsed.radioYear).toBeUndefined();
  });

  it("ignores invalid enum params and preserves valid deep links", () => {
    const parsed = parseObservatoryQuery(
      "?lang=xx&act=photoid-time&depth=L3&cosmo=bogus&k=0.5&warp=1",
    );
    expect(parsed.locale).toBeUndefined();
    expect(parsed.act).toBe("photoid-time");
    expect(parsed.depth).toBe("L3");
    expect(parsed.cosmologyPreset).toBeUndefined();
    expect(parsed.curvatureK).toBe(0.5);
    expect(parsed.warpMode).toBe(true);
  });

  it("serializes cleanly and omits unchanged default parameters", () => {
    const base = useObservatoryStore.getState();
    const qs = serializeObservatoryQuery({
      ...base,
      ...DEFAULT_OBSERVATORY_PARAMS,
    });
    expect(qs).toBe("");

    const warpQs = serializeObservatoryQuery({
      ...base,
      act: "geometry-cosmos",
      warpMode: true,
      curvatureK: 0.25,
    });
    expect(warpQs).toContain("act=geometry-cosmos");
    expect(warpQs).toContain("warp=1");
    expect(warpQs).toContain("k=0.25");
  });
});
