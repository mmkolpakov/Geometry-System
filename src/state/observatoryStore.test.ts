import { describe, expect, it } from "vitest";
import {
  DEFAULT_OBSERVATORY_PARAMS,
  parseObservatoryQuery,
  serializeObservatoryQuery,
  useObservatoryStore,
} from "./observatoryStore";
import { readEnumStorage, readNumberStorage, readStringStorage } from "./observatoryStorage";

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

  it("round-trips dark-forest radioYear in [1900, 1936) and dropletScenario cleanly", () => {
    const base = useObservatoryStore.getState();
    const darkParsed = parseObservatoryQuery("?act=dark-forest&year=1920");
    expect(darkParsed.radioYear).toBe(1920);
    const darkQs = serializeObservatoryQuery({ ...base, ...darkParsed, act: "dark-forest" });
    expect(darkQs).toContain("radio=1920");
    expect(parseObservatoryQuery(`?${darkQs}`).radioYear).toBe(1920);

    const dropParsed = parseObservatoryQuery("?act=droplet-qcd&scenario=swordholder");
    expect(dropParsed.dropletScenario).toBe("swordholder");
    const dropQs = serializeObservatoryQuery({ ...base, ...dropParsed, act: "droplet-qcd" });
    expect(dropQs).toContain("scenario=swordholder");
    expect(parseObservatoryQuery(`?${dropQs}`).dropletScenario).toBe("swordholder");

    const surfParsed = parseObservatoryQuery("?act=surface-sky&aim=sun-2");
    const surfQs = serializeObservatoryQuery({ ...base, ...surfParsed, act: "surface-sky" });
    expect(surfQs).toContain("aim=sun-2");
    expect(parseObservatoryQuery(`?${surfQs}`).surfaceAimTarget).toBe("sun-2");

    const dimParsed = parseObservatoryQuery("?act=dimensions&dim=slice4d&dimObj=cell24");
    const dimQs = serializeObservatoryQuery({ ...base, ...dimParsed, act: "dimensions" });
    expect(dimQs).toContain("dim=slice4d");
    expect(dimQs).toContain("dimObj=cell24");
    expect(parseObservatoryQuery(`?${dimQs}`).dimObject).toBe("cell24");

    const flatParsed = parseObservatoryQuery("?act=dimensions&dim=flatten2d&flatten=0.42");
    const flatQs = serializeObservatoryQuery({ ...base, ...flatParsed, act: "dimensions" });
    expect(flatQs).toContain("flatten=0.42");
    expect(parseObservatoryQuery(`?${flatQs}`).flattenProgress).toBeCloseTo(0.42, 2);

    for (const edge of ["0", "0.005", "0.01"]) {
      const p = parseObservatoryQuery(`?act=dimensions&dim=flatten2d&flatten=${edge}`);
      const qs = serializeObservatoryQuery({ ...base, ...p, act: "dimensions" });
      const reparsed = parseObservatoryQuery(`?${qs}`);
      expect(reparsed.flattenProgress).toBeCloseTo(Number(edge), 4);
      expect(reparsed.flattenAnimating).toBe(false);
    }
  });
});
