import * as THREE from "three";
import { describe, expect, it } from "vitest";
import orbitalCatalog from "../../public/data/orbitals.json?raw";
import spacecraftCatalog from "../../public/data/spacecraft.json?raw";
import { UI_STRINGS } from "../content/uiStrings";
import registry from "../data/epoch-lifecycle.v1.json";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import { buildHistoricalOrbitalMesh } from "../engine/historicalOrbitals";
import { makeTestContext } from "../engine/sceneTestContext";
import { SolarSatellitesController, starlinkSampleCount } from "../engine/scenes/solar/SolarSatellitesController";
import { useObservatoryStore, type ObservatoryState, type SolarEra } from "../state/observatoryStore";
import { resolveEraFallbackBody } from "../ui/acts/SolarTimelinePanel";
import {
  COMMEMORATIVE_WINDOW_BADGE,
  computeHistoricalOrbitVisRadius,
  formatEpochYears,
  formatLaunchDate,
  getEarthCityLightsGainForYear,
  getEpochEntry,
  getEpochObjectStatus,
  getHistoricalOrbitalEntries,
  getSolarTimelineMilestones,
  isEpochObjectActive,
  solarYearsToCalendarYear,
  solarYearsToJulianDate,
} from "./epochLifecycle";
import { ASTRO, SOLAR_ERA_RANGES } from "./constants";
import { solarDate, systemSnapshot } from "./systems";

const voyagers = ["voyager-1", "voyager-2"];
const probes = [...voyagers, "new-horizons"];
const modern = [...probes, "hubble", "glonass", "starlink", "tiangong", "arktika-m1",
  "parker", "jwst", "tesla-roadster", "europa-clipper"];
const epochs: [number, SolarEra, string[]][] = [
  [1957.8, "real-2026", ["sputnik-1"]],
  [1961.3, "real-2026", ["vostok-1", "explorer-1", "vanguard-1"]],
  [1971.5, "real-2026", ["vanguard-1", "salyut-1", "molniya-1"]],
  [1988.87, "real-2026", [...voyagers, "vanguard-1", "glonass", "mir", "buran", "space-shuttle", "salyut-6-7"]],
  [2001.2, "real-2026", [...voyagers, "vanguard-1", "glonass", "mir", "iss", "space-shuttle", "hubble"]],
  [2026.95, "real-2026", [...modern, "vanguard-1", "iss"]],
  [2035, "real-2026", [...modern, "vanguard-1", "artemis-lunar"]],
  [2208.5, "crisis-deterrence", [...probes, "doomsday-fleet", "space-elevator",
    "staircase-probe", "lunar-city", "earth-space-cities"]],
  [2225, "crisis-deterrence", [...probes, "space-elevator", "gw-earth",
    "staircase-probe", "gravity-bluespace", "lunar-city", "earth-space-cities"]],
  [2343.5, "bunker-era", [...probes, "bunker-jupiter", "bunker-saturn", "bunker-uranus",
    "bunker-neptune", "halo-city"]],
  [2368.5, "bunker-era", [...probes, "bunker-jupiter", "bunker-saturn", "bunker-uranus",
    "bunker-neptune", "pluto-vault"]],
];

const dates = [
  ["1957-10-04", 2436115.5, "real-2026", "sputnik-1"],
  ["1971-05-01", 2441072.5, "real-2026", "salyut-1"],
  ["1988-11-15", 2447480.5, "real-2026", "buran"],
  ["2001-03-01", 2451969.5, "real-2026", "mir"],
  ["2026-12-14", 2461388.5, "real-2026", "earth"],
  ["2035-06-01", 2464479.5, "real-2026", "earth"],
  ["2208-07-02", 2527697.5, "crisis-deterrence", "doomsday-fleet"],
  ["2368-07-02", 2586136.5, "bunker-era", "bunker-jupiter"],
] as const;

describe("epoch lifecycle", () => {
  it("scales Starlink sample count with constellation era", () => {
    expect(starlinkSampleCount(2018, 100)).toBe(0);
    expect(starlinkSampleCount(2020, 100)).toBe(8);
    expect(starlinkSampleCount(2022, 100)).toBe(28);
    expect(starlinkSampleCount(2024, 100)).toBe(62);
    expect(starlinkSampleCount(2030, 100)).toBe(100);
    expect(starlinkSampleCount(2055, 100)).toBeLessThan(100);
    expect(starlinkSampleCount(2066, 100)).toBe(0);
  });
  it("propagates the 1971 solar snapshot before J2000", () => {
    const snapshot = systemSnapshot("solar", -29);
    expect(snapshot.time).toBe(-29);
    expect(solarDate(snapshot.time).getUTCFullYear()).toBe(1971);
    const earth = snapshot.bodies.find(body => body.id === "earth")!;
    expect(Object.values(earth.position).every(Number.isFinite)).toBe(true);
    expect(earth.position).not.toEqual(systemSnapshot("solar", 0).bodies.find(body => body.id === "earth")!.position);
  });

  it("falls back to Earth when scrubbing past launch or retirement", () => {
    expect(resolveEraFallbackBody("iss", -29, "real-2026")).toBe("earth");
    expect(resolveEraFallbackBody("iss", ASTRO.SOLAR_DEFAULT_YEARS, "real-2026")).toBeUndefined();
    expect(resolveEraFallbackBody("iss", 35, "real-2026")).toBe("earth");
    expect(resolveEraFallbackBody("mir", -11.13, "real-2026")).toBeUndefined();
    expect(resolveEraFallbackBody("mir", ASTRO.SOLAR_DEFAULT_YEARS, "real-2026")).toBe("earth");
    expect(resolveEraFallbackBody("mars", -29, "real-2026")).toBeUndefined();
  });

  it("keeps interstellar probes across eras and clears out-of-era fleet selections", () => {
    expect(resolveEraFallbackBody("voyager-1", 208.5, "crisis-deterrence")).toBeUndefined();
    expect(resolveEraFallbackBody("doomsday-fleet", 208.5, "crisis-deterrence")).toBeUndefined();
    expect(resolveEraFallbackBody("doomsday-fleet", 208.5, "bunker-era")).toBe("earth");
    expect(resolveEraFallbackBody("doomsday-fleet", 368.5, "bunker-era")).toBe("earth");
  });

  it.each(epochs)("shows exactly the registered objects appropriate to %f", (year, era, expected) => {
    const active = registry.entries.map(e => e.id).filter(id => isEpochObjectActive(id, year, era));
    expect(active.sort()).toEqual([...expected].sort());
  });

  it("rejects mismatched eras and unknown objects", () => {
    expect(isEpochObjectActive("iss", 2026, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("doomsday-fleet", 2208, "real-2026")).toBe(false);
    expect(isEpochObjectActive("unknown", 2026, "real-2026")).toBe(false);
  });

  it("enforces Death's End Bunker Era canon construction and Halo City decommissioning lifecycles", () => {
    // Before Bunker Era city construction (2330): no shadow bunker cities active yet
    expect(isEpochObjectActive("bunker-jupiter", 2330, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("halo-city", 2330, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("pluto-vault", 2330, "bunker-era")).toBe(false);

    // Jupiter & Saturn bunkers built first (2333–2335), Halo City (2338), Uranus/Neptune (2340–2342)
    expect(isEpochObjectActive("bunker-jupiter", 2334, "bunker-era")).toBe(true);
    expect(isEpochObjectActive("halo-city", 2334, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("bunker-uranus", 2339, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("bunker-neptune", 2341, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("pluto-vault", 2350, "bunker-era")).toBe(false);

    // Bunker Era Year 10 (2343): all 4 gas-giant bunkers and Halo City (2338–2344) active
    for (const id of ["bunker-jupiter", "halo-city", "bunker-saturn", "bunker-uranus", "bunker-neptune"]) {
      expect(isEpochObjectActive(id, 2343.5, "bunker-era"), `${id} active in 2343`).toBe(true);
    }

    // After Wade's surrender/decommissioning in Bunker Era Year 11 (2344): Halo City inactive
    expect(isEpochObjectActive("halo-city", 2345, "bunker-era")).toBe(false);

    // Canonical default Bunker Era Year 35 (2368): all 4 gas-giant bunkers and Pluto Vault active; Halo City already decommissioned
    for (const id of ["bunker-jupiter", "bunker-saturn", "bunker-uranus", "bunker-neptune", "pluto-vault"]) {
      expect(isEpochObjectActive(id, 2368.5, "bunker-era"), `${id} active in 2368`).toBe(true);
    }
    expect(isEpochObjectActive("halo-city", 2368.5, "bunker-era")).toBe(false);

    // Late Bunker Era (2385): Halo City inactive while other Bunker cities remain until 2400
    expect(isEpochObjectActive("halo-city", 2385, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("bunker-jupiter", 2385, "bunker-era")).toBe(true);
    expect(isEpochObjectActive("pluto-vault", 2385, "bunker-era")).toBe(true);

    // Post-2D-Foil (> 2400): Solar System bunkers destroyed
    expect(isEpochObjectActive("bunker-jupiter", 2405, "bunker-era")).toBe(false);
    expect(isEpochObjectActive("pluto-vault", 2405, "bunker-era")).toBe(false);
  });

  it.each(dates)("lands on %s with the correct midnight JD and active focus", (iso, jd, era, focusBody) => {
    const id = iso.slice(0, 4);
    const year = Number(id);
    const milestone = getSolarTimelineMilestones().find(m => m.id === id)!;
    expect(milestone).toMatchObject({ year, era, focusBody });
    const { solarYears } = milestone;
    if (year === 2026) {
      expect(solarYears).toBe(ASTRO.SOLAR_DEFAULT_YEARS);
      expect(solarYears).toBeCloseTo(26.950034, 6);
    }
    const date = solarDate(solarYears);
    expect(date.toISOString().slice(0, 10)).toBe(iso);
    expect(solarYearsToJulianDate(solarYears)).toBe(jd);
    const start = Date.UTC(year, 0, 1);
    const fraction = (date.getTime() - start) / (Date.UTC(year + 1, 0, 1) - start);
    const calendarYear = solarYearsToCalendarYear(solarYears);
    expect(calendarYear).toBeCloseTo(year + fraction, 9);
    if (focusBody !== "earth") expect(isEpochObjectActive(focusBody, calendarYear, era)).toBe(true);
  });

  it("changes the displayed JD at UTC midnight on either side of J2000 noon", () => {
    const halfDay = 0.5 / 365.25;
    const second = 1 / (86400 * 365.25);
    expect(solarYearsToJulianDate(-halfDay - second)).toBe(2451543.5);
    expect(solarYearsToJulianDate(-halfDay)).toBe(2451544.5);
    expect(solarYearsToJulianDate(halfDay - second)).toBe(2451544.5);
    expect(solarYearsToJulianDate(halfDay)).toBe(2451545.5);
  });

  it("brightens cities through 2026 and dims them in the Bunker Era", () => {
    const gain = getEarthCityLightsGainForYear;
    expect(gain(1957)).toBeLessThan(gain(1971));
    expect(gain(1971)).toBeLessThan(gain(1988));
    expect(gain(1988)).toBeLessThan(gain(2026));
    expect(gain(2368)).toBeLessThan(gain(2026));
  });

  it("wraps solar playback around the origin-relative real-era range", () => {
    const minSolarYears = SOLAR_ERA_RANGES["real-2026"][0];
    const activeDuration = 450;
    const solarSpan = activeDuration - minSolarYears;
    const wrapSolarYears = (solarYears: number, deltaYears: number) =>
      minSolarYears + THREE.MathUtils.euclideanModulo(
        solarYears + deltaYears - minSolarYears,
        solarSpan,
      );

    expect(wrapSolarYears(activeDuration, 0)).toBe(minSolarYears);
    expect(solarYearsToCalendarYear(wrapSolarYears(activeDuration, 0))).toBeCloseTo(1957, 2);

    const belowOrigin = wrapSolarYears(minSolarYears, -1 / 365.256);
    expect(belowOrigin).toBeGreaterThanOrEqual(minSolarYears);
    expect(belowOrigin).toBeLessThan(activeDuration);
  });
});

describe("historical spacecraft geometry", () => {
  const entries = getHistoricalOrbitalEntries();
  it("uses grounded orbital elements, separated planes, safe compressed radii, and localized notes", () => {
    const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")?.visual.overviewRadius ?? 0.068;
    const raans = new Set<number>();
    for (const entry of entries) {
      const orbit = entry.historicalOrbital!;
      expect(orbit.perigeeKm).toBeGreaterThan(0);
      expect(orbit.apogeeKm).toBeGreaterThanOrEqual(orbit.perigeeKm);
      expect(orbit.argPericenterDeg).toBeGreaterThanOrEqual(0);
      expect(orbit.raanDeg).toBeGreaterThanOrEqual(0);
      raans.add(orbit.raanDeg);
      const radius = computeHistoricalOrbitVisRadius(
        orbit.perigeeKm,
        orbit.apogeeKm,
        orbit.eccentricity,
      );
      expect(radius * (1 - orbit.eccentricity)).toBeGreaterThanOrEqual(earthR * 1.32 - 1e-9);
      expect(entry.lifecycleNote.en).not.toMatch(/[\u0400-\u04ff]/);
      expect(entry.lifecycleNote["zh-CN"]).not.toMatch(/[\u0400-\u04ff]/);
    }
    expect(raans.size).toBe(entries.length);
  });

  it("keeps Buran and Shuttle aft geometry distinct", () => {
    const buran = buildHistoricalOrbitalMesh("buran", null, null, "buran");
    const shuttle = buildHistoricalOrbitalMesh("shuttle", null, null, "shuttle");
    const geometrySignature = (root: THREE.Group) => {
      const values: number[] = [];
      root.traverse(node => {
        if (node instanceof THREE.Mesh) values.push(node.geometry.getAttribute("position").count);
      });
      return values.sort((a, b) => a - b);
    };
    expect(geometrySignature(buran)).not.toEqual(geometrySignature(shuttle));
  });

  it("covers all registered model kinds including Soviet, US, and lunar milestones", () => {
    expect(entries.map(e => e.historicalOrbital!.modelKind).sort()).toEqual([
      "apollo", "apollo", "buran", "explorer", "gateway", "hubble", "lunar-city", "mercury",
      "mir", "molniya", "salyut", "salyut", "shuttle", "skylab", "space-city", "sputnik",
      "sputnik-2", "vanguard", "vostok", "vostok",
    ]);
  });

  it.each(entries)("builds a centered, unit-span, pickable $id", ({ id, historicalOrbital }) => {
    const model = buildHistoricalOrbitalMesh(historicalOrbital!.modelKind, null, null, id);
    const bounds = new THREE.Box3().setFromObject(model, true);
    const size = bounds.getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeCloseTo(1, 6);
    expect(Math.min(size.x, size.y, size.z)).toBeGreaterThan(0);
    expect(bounds.getCenter(new THREE.Vector3()).length()).toBeLessThan(1e-6);
    model.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      expect(node.userData.bodyId).toBe(id);
      expect(node.material).toBeInstanceOf(THREE.MeshStandardMaterial);
      const geometry: THREE.BufferGeometry = node.geometry;
      for (const name of ["position", "normal", "uv"]) {
        expect(geometry.getAttribute(name).array.every(Number.isFinite)).toBe(true);
      }
      const positions = geometry.getAttribute("position");
      const count = geometry.index?.count ?? positions.count;
      expect(count).toBeGreaterThan(0);
      const index = (i: number) => geometry.index?.getX(i) ?? i;
      const triangle = new THREE.Triangle();
      let minArea = Infinity;
      for (let i = 0; i < count; i += 3) {
        triangle.setFromAttributeAndIndices(positions, index(i), index(i + 1), index(i + 2));
        minArea = Math.min(minArea, triangle.getArea());
      }
      expect(minArea).toBeGreaterThan(0);
    });
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(model)[0]?.object.userData.bodyId).toBe(id);
  });
});

it("updates targets and rings across paused scrubs and advances only during playback", () => {
  const root = new THREE.Group();
  const earth = new THREE.Group();
  root.add(earth);
  const targets: ConstructorParameters<typeof SolarSatellitesController>[3] = new Map();
  const controller = new SolarSatellitesController(root, earth, makeTestContext(), targets);
  const state: ObservatoryState = {
    ...useObservatoryStore.getState(),
    orbitals: JSON.parse(orbitalCatalog),
    spacecraft: JSON.parse(spacecraftCatalog).spacecraft,
    solarPlaying: false, solarSpeed: 2,
  };
  controller.setConstellationsVisible(true);
  controller.setDeepSpaceVisible(true);
  controller.setOrbitsVisible(true);
  function frame(id: string, playing = false) {
    const milestone = getSolarTimelineMilestones().find(m => m.id === id)!;
    const changed = state.solarYears !== milestone.solarYears;
    state.solarYears = milestone.solarYears;
    state.solarEra = milestone.era;
    state.solarPlaying = playing;
    controller.update(1 / 60, state.solarYears, false, false, changed || playing, earth, 0.16, state);
  }
  const earthGroup = controller.earthRealOrbitGroup;
  const rings = () => earthGroup.children.filter(o => o instanceof THREE.Line && o.visible).map(o => o.name).sort();
  const visible = (map: Map<string, THREE.Group>) => [...map].filter(([, o]) => o.visible).map(([id]) => id).sort();
  frame("2026");
  expect(rings()).toEqual(["arktika-m1", "hubble", "iss", "tiangong", "vanguard-1"]);
  expect(controller.historicalMeshes.get("artemis-lunar")?.visible).toBe(false);
  expect(controller.historicalMeshes.get("artemis-lunar")?.parent).not.toBe(controller.earthRealOrbitGroup);
  expect(controller.historicalMeshes.get("apollo-11")?.visible).toBe(false);
  expect(visible(controller.deepSpaceMarkers)).toEqual(["europa-clipper", "jwst", "tesla-roadster"]);
  expect(controller.getParkerGroup()?.visible).toBe(true);
  const candidates = controller.getPickCandidates();
  for (const entry of getHistoricalOrbitalEntries()) {
    const mesh = controller.historicalMeshes.get(entry.id)!;
    expect(targets.get(entry.id)?.object).toBe(mesh);
    expect(candidates.includes(mesh)).toBe(true);
  }
  frame("1971");
  expect(rings()).toEqual(["molniya-1", "salyut-1", "vanguard-1"]);
  expect(visible(controller.historicalMeshes)).toEqual(rings());
  expect(visible(controller.stationMeshes)).toEqual([]);
  expect(visible(controller.spacecraftMarkers)).toEqual([]);
  expect(visible(controller.deepSpaceMarkers)).toEqual([]);
  expect(controller.getParkerGroup()?.visible).toBe(false);
  expect(earthGroup.children.some(o => o instanceof THREE.InstancedMesh && o.visible)).toBe(false);
  frame("1988");
  expect(rings()).toEqual(["buran", "mir", "salyut-6-7", "space-shuttle", "vanguard-1"]);
  expect(visible(controller.spacecraftMarkers)).toEqual(voyagers);
  const mir = controller.historicalMeshes.get("mir")!;
  expect(mir.position.distanceTo(controller.historicalMeshes.get("buran")!.position)).toBeGreaterThan(0.038);
  const paused = mir.position.clone();
  controller.setOrbitsVisible(false);
  frame("1988");
  expect(rings()).toEqual([]);
  expect(mir.visible).toBe(true);
  expect(mir.position.equals(paused)).toBe(true);
  controller.setOrbitsVisible(true);
  frame("1988", true);
  expect(mir.position.distanceTo(paused)).toBeGreaterThan(0);
  expect(rings()).toContain("mir");
  frame("2001");
  expect(rings()).toEqual(["hubble", "iss", "mir", "space-shuttle", "vanguard-1"]);
  frame("2035");
  expect(rings()).toEqual(["arktika-m1", "tiangong", "vanguard-1"]);
  expect(controller.historicalMeshes.get("artemis-lunar")?.visible).toBe(true);
  frame("2208");
  expect(rings()).toEqual([]);
  expect(controller.historicalMeshes.get("lunar-city")?.visible).toBe(true);
  expect(controller.historicalMeshes.get("earth-space-cities")?.visible).toBe(true);
  expect(controller.historicalMeshes.get("lunar-city")?.parent).not.toBe(controller.earthRealOrbitGroup);
  expect(controller.historicalMeshes.get("earth-space-cities")?.parent).not.toBe(controller.earthRealOrbitGroup);
  expect(visible(controller.spacecraftMarkers)).toEqual([...probes].sort());
  frame("1957");
  expect(rings()).toEqual(["sputnik-1"]);
  expect(visible(controller.spacecraftMarkers)).toEqual([]);
});

  it("preserves Molniya's GCAT apsides, Kepler mean motion, and visible perigee clearance", () => {
    const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")?.visual.overviewRadius ?? 0.068;
    const { perigeeKm, apogeeKm, eccentricity, meanMotionRevPerDay } = getEpochEntry("molniya-1")!.historicalOrbital!;
    const a = 6371.0084 + (perigeeKm + apogeeKm) * 0.5;
    const e = (apogeeKm - perigeeKm) / (2 * a);
    const n = 86400 / (2 * Math.PI * Math.sqrt((a ** 3) / 398600.4418));
    expect(Math.abs(eccentricity - e)).toBeLessThan(1e-4);
    expect(Math.abs(meanMotionRevPerDay - n)).toBeLessThan(1e-3);
    expect(computeHistoricalOrbitVisRadius(perigeeKm, apogeeKm, eccentricity) * (1 - eccentricity)).toBeGreaterThanOrEqual(earthR * 1.32 - 1e-9);
  });

  describe("GCAT + CelesTrak historical spaceflight provenance and honest windows", () => {
    it("grounds Gagarin's Vostok 1 to 108 min on 1961-04-12 with no fake 1-year window", () => {
      const vostok = getEpochEntry("vostok-1")!;
      expect(vostok.provenance).toBeDefined();
      expect(vostok.provenance!.cosparId).toBe("1961 MU 1");
      expect(vostok.provenance!.noradId).toBe(103);
      expect(vostok.provenance!.durationLabel.ru).toContain("108 мин");
      expect(vostok.provenance!.launchSite.latDeg).toBeCloseTo(46.0, 1);
      expect(vostok.provenance!.endSite?.latDeg).toBeCloseTo(51.27, 2);
      expect(vostok.provenance!.endSite?.lonDeg).toBeCloseTo(45.99, 2);
      expect(vostok.historicalOrbital!.perigeeKm).toBe(168);
      expect(vostok.historicalOrbital!.apogeeKm).toBe(314);
      expect(vostok.historicalOrbital!.inclinationDeg).toBeCloseTo(64.95, 2);
      expect(vostok.endYear! - vostok.startYear).toBeLessThan(0.001);
      expect(isEpochObjectActive("vostok-1", 1961.28, "real-2026")).toBe(true);
      expect(isEpochObjectActive("vostok-1", 1961.0, "real-2026")).toBe(false);
      expect(isEpochObjectActive("vostok-1", 1961.6, "real-2026")).toBe(false);
      expect(isEpochObjectActive("vostok-1", 1962.0, "real-2026")).toBe(false);
      expect(formatEpochYears(vostok, "ru")).toContain("12.04.1961");
      expect(formatEpochYears(vostok, "ru")).toContain("108 мин");
      expect(formatLaunchDate("1961-04-12T06:07:00Z", "ru")).toBe("12.04.1961");
      expect(formatLaunchDate("1961-04-12T06:07:00Z", "en")).toBe("1961-04-12");
      expect(formatLaunchDate("1961-04-12T06:07:00Z", "zh-CN")).toBe("1961-04-12");
      expect(formatLaunchDate("1961-04-12T06:07:00Z")).toBe("1961-04-12");
    });

    it("grounds Laika, Belka & Strelka, Explorer 1, Vanguard 1, Friendship 7, Apollo 8, Skylab, and Buran", () => {
      const sputnik2 = getEpochEntry("sputnik-2")!;
      expect(sputnik2.provenance!.cosparId).toBe("1957 BET 1");
      expect(sputnik2.provenance!.noradId).toBe(3);
      expect(sputnik2.displayWindowYears).toBeUndefined();
      expect(sputnik2.historicalOrbital).toMatchObject({ perigeeKm: 211, apogeeKm: 1659, inclinationDeg: 65.33 });
      expect(isEpochObjectActive("sputnik-2", 1957.95, "real-2026")).toBe(true);
      expect(isEpochObjectActive("sputnik-2", 1958.4, "real-2026")).toBe(false);

      const belka = getEpochEntry("korabl-sputnik-2")!;
      expect(belka.provenance!.cosparId).toBe("1960 LAM 1");
      expect(belka.provenance!.noradId).toBe(55);
      expect(belka.provenance!.launchIso).toBe("1960-08-19T08:44:06Z");
      expect(belka.provenance!.endIso).toBe("1960-08-20T08:02:00Z");
      expect(belka.provenance!.durationLabel.ru).toContain("~25 ч");
      expect(belka.historicalOrbital).toMatchObject({ perigeeKm: 306, apogeeKm: 339, inclinationDeg: 64.9 });
      expect(belka.historicalOrbital!.eccentricity).toBeGreaterThan(0);
      expect(isEpochObjectActive("korabl-sputnik-2", 1960.633, "real-2026")).toBe(true);
      expect(isEpochObjectActive("korabl-sputnik-2", 1960.2, "real-2026")).toBe(false);
      expect(isEpochObjectActive("korabl-sputnik-2", 1960.9, "real-2026")).toBe(false);

      const explorer1 = getEpochEntry("explorer-1")!;
      expect(explorer1.provenance!.cosparId).toBe("1958 ALP");
      expect(explorer1.provenance!.noradId).toBe(4);
      expect(explorer1.displayWindowYears).toBeUndefined();
      expect(explorer1.historicalOrbital).toMatchObject({ perigeeKm: 359, apogeeKm: 2542, inclinationDeg: 33.18 });
      expect(isEpochObjectActive("explorer-1", 1965.0, "real-2026")).toBe(true);
      expect(isEpochObjectActive("explorer-1", 1970.5, "real-2026")).toBe(false);

      const vanguard1 = getEpochEntry("vanguard-1")!;
      expect(vanguard1.provenance!.cosparId).toBe("1958 BET 2");
      expect(vanguard1.provenance!.noradId).toBe(5);
      expect(vanguard1.endYear).toBeNull();
      expect(vanguard1.displayWindowYears).toBeUndefined();
      expect(vanguard1.historicalOrbital).toMatchObject({ perigeeKm: 657, apogeeKm: 3935, inclinationDeg: 34.25 });
      expect(isEpochObjectActive("vanguard-1", 1958.3, "real-2026")).toBe(true);
      expect(isEpochObjectActive("vanguard-1", 2026.95, "real-2026")).toBe(true);

      const glenn = getEpochEntry("mercury-ma6")!;
      expect(glenn.provenance!.cosparId).toBe("1962 GAM 1");
      expect(glenn.provenance!.noradId).toBe(240);
      expect(glenn.provenance!.durationLabel.ru).toContain("4 ч 55 мин");
      expect(glenn.historicalOrbital).toMatchObject({ perigeeKm: 149, apogeeKm: 249, inclinationDeg: 32.54 });
      expect(isEpochObjectActive("mercury-ma6", 1962.139, "real-2026")).toBe(true);
      expect(isEpochObjectActive("mercury-ma6", 1962.5, "real-2026")).toBe(false);

      const apollo8 = getEpochEntry("apollo-8")!;
      expect(apollo8.provenance!.cosparId).toBe("1968-118A");
      expect(apollo8.provenance!.noradId).toBe(3626);
      expect(apollo8.provenance!.durationLabel.ru).toContain("6 сут 3 ч");
      expect(apollo8.historicalOrbital!.center).toBe("moon");
      expect(isEpochObjectActive("apollo-8", 1968.98, "real-2026")).toBe(true);
      expect(isEpochObjectActive("apollo-8", 1968.5, "real-2026")).toBe(false);

      const skylab = getEpochEntry("skylab")!;
      expect(skylab.provenance!.cosparId).toBe("1973-027A");
      expect(skylab.provenance!.noradId).toBe(6633);
      expect(skylab.displayWindowYears).toBeUndefined();
      expect(skylab.historicalOrbital).toMatchObject({ perigeeKm: 421, apogeeKm: 444, inclinationDeg: 50.04 });
      expect(isEpochObjectActive("skylab", 1975.0, "real-2026")).toBe(true);
      expect(isEpochObjectActive("skylab", 1980.0, "real-2026")).toBe(false);

      const buran = getEpochEntry("buran")!;
      expect(buran.provenance!.cosparId).toBe("1988-100A");
      expect(buran.provenance!.noradId).toBe(19637);
      expect(buran.provenance!.durationLabel.ru).toContain("205 мин");
      expect(buran.historicalOrbital).toMatchObject({ perigeeKm: 247, apogeeKm: 255, inclinationDeg: 51.62 });
      expect(isEpochObjectActive("buran", 1988.872, "real-2026")).toBe(true);
      expect(isEpochObjectActive("buran", 1988.5, "real-2026")).toBe(false);
      expect(isEpochObjectActive("buran", 1989.2, "real-2026")).toBe(false);
    });

    it("forbids fake multi-month displayWindowYears and enforces monotonic orbit compression", () => {
      const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")?.visual.overviewRadius ?? 0.068;
      for (const entry of registry.entries) {
        const dw = (entry as { displayWindowYears?: [number, number] }).displayWindowYears;
        if (dw) {
          expect(dw[1] - dw[0]).toBeLessThanOrEqual(0.15);
        }
      }
      const altitudes = [200, 350, 600, 1500, 5000, 20000];
      const radii = altitudes.map((h) => computeHistoricalOrbitVisRadius(h, h, 0));
      for (let i = 1; i < radii.length; i++) {
        expect(radii[i]).toBeGreaterThanOrEqual(radii[i - 1]);
      }
      expect(radii[radii.length - 1]).toBeGreaterThan(radii[0]);
      for (const e of [0, 0.05, 0.2, 0.74]) {
        const r = computeHistoricalOrbitVisRadius(300, 300 / Math.max(0.05, 1 - e), e);
        expect(r * (1 - e)).toBeGreaterThanOrEqual(earthR * 1.32 - 1e-9);
      }
    });

    it("enforces < 1 minute launchIso-to-startYear precision and launch-instant activity across all 29 cataloged entries", () => {
      const yearMs = ASTRO.MS_PER_DAY * ASTRO.JULIAN_YEAR_DAYS;
      const cataloged = registry.entries.filter(
        (e): e is typeof e & { provenance: { launchIso: string } } =>
          "provenance" in e && Boolean(e.provenance?.launchIso),
      );
      expect(cataloged.length).toBe(29);
      for (const entry of cataloged) {
        const launchMs = Date.parse(entry.provenance.launchIso);
        expect(Number.isFinite(launchMs), `${entry.id} parseable launchIso`).toBe(true);
        const launchSolarYears = (launchMs - ASTRO.J2000_MS) / yearMs;
        const launchCalYear = solarYearsToCalendarYear(launchSolarYears);
        expect(
          Math.abs(entry.startYear - launchCalYear),
          `${entry.id} startYear drift < 1 min`,
        ).toBeLessThan(0.000002);
        const primaryEra = entry.eras[0] as SolarEra;
        expect(
          isEpochObjectActive(entry.id, launchCalYear, primaryEra),
          `${entry.id} active at exact launchIso`,
        ).toBe(true);
        expect(
          getEpochObjectStatus(entry.id, launchCalYear, primaryEra),
          `${entry.id} exact-flight at launchIso`,
        ).toBe("exact-flight");
      }
      // Starlink obeys manifest startYear (May 24, 2019), not legacy 2019.39 (May 23)
      expect(starlinkSampleCount(2019.39, 100)).toBe(0);
      expect(starlinkSampleCount(getEpochEntry("starlink")!.startYear, 100)).toBe(8);
    });

    it("prevents Apollo 8 bleed into 1969, reaches every iconic flight in exact-flight, and exposes commemorative windows", () => {
      expect(isEpochObjectActive("apollo-8", 1969.0, "real-2026")).toBe(false);
      expect(getEpochObjectStatus("apollo-8", 1969.0, "real-2026")).toBe("inactive");
      expect(getEpochEntry("apollo-8")!.historicalOrbital!.inclinationDeg).toBe(168);
      expect(getEpochEntry("apollo-11")!.historicalOrbital!.inclinationDeg).toBe(178.75);

      const milestoneChecks: [string, string][] = [
        ["1957", "sputnik-1"],
        ["1958", "explorer-1"],
        ["1958", "sputnik-2"],
        ["1960", "korabl-sputnik-2"],
        ["1961", "vostok-1"],
        ["1962", "mercury-ma6"],
        ["1968", "apollo-8"],
        ["1969", "apollo-11"],
        ["1988", "buran"],
      ];
      for (const [milestoneId, craftId] of milestoneChecks) {
        const milestone = getSolarTimelineMilestones().find((m) => m.id === milestoneId)!;
        expect(milestone, `milestone ${milestoneId} exists`).toBeDefined();
        const calYear = solarYearsToCalendarYear(milestone.solarYears);
        expect(
          getEpochObjectStatus(craftId, calYear, milestone.era),
          `${craftId} exact-flight at milestone ${milestoneId}`,
        ).toBe("exact-flight");
      }

      const m1969 = getSolarTimelineMilestones().find((m) => m.id === "1969")!;
      expect(solarDate(m1969.solarYears).toISOString().slice(0, 16)).toBe("1969-07-20T20:17");
      expect(isEpochObjectActive("apollo-11", solarYearsToCalendarYear(m1969.solarYears), "real-2026")).toBe(true);
      expect(isEpochObjectActive("apollo-8", solarYearsToCalendarYear(m1969.solarYears), "real-2026")).toBe(false);

      // Commemorative window vs exact flight distinction
      const vostokAfterLanding = solarYearsToCalendarYear(
        (Date.parse("1961-04-20T12:00:00Z") - ASTRO.J2000_MS) / (ASTRO.MS_PER_DAY * ASTRO.JULIAN_YEAR_DAYS),
      );
      expect(getEpochObjectStatus("vostok-1", vostokAfterLanding, "real-2026")).toBe("commemorative-window");
      expect(isEpochObjectActive("vostok-1", vostokAfterLanding, "real-2026")).toBe(true);
      expect(COMMEMORATIVE_WINDOW_BADGE.ru).toBeTruthy();
      expect(COMMEMORATIVE_WINDOW_BADGE.en).toBeTruthy();
      expect(COMMEMORATIVE_WINDOW_BADGE["zh-CN"]).toBeTruthy();
    });

    it("enforces honest biological/radio vs decay copy, Artemis 2026 notes, canon fixes, and sub-year/projected formatting", () => {
      const sputnik2 = getEpochEntry("sputnik-2")!;
      for (const locale of ["ru", "en", "zh-CN"] as const) {
        expect(sputnik2.lifecycleNote[locale]).toContain("5–7");
        expect(sputnik2.lifecycleNote[locale]).toContain("162");
        expect(sputnik2.provenance!.durationLabel[locale]).toContain("5–7");
        expect(sputnik2.provenance!.durationLabel[locale]).toContain("162");
      }

      const sputnik1 = getEpochEntry("sputnik-1")!;
      for (const locale of ["ru", "en", "zh-CN"] as const) {
        expect(sputnik1.lifecycleNote[locale]).toContain("21");
        expect(sputnik1.lifecycleNote[locale]).toContain("92");
      }

      expect(formatEpochYears(sputnik1, "ru")).toBe("1957–1958 (92 сут)");
      expect(formatEpochYears(sputnik2, "en")).toBe("1957–1958 (162 d)");
      expect(formatEpochYears(getEpochEntry("salyut-1")!, "zh-CN")).toBe("1971 (175 天)");

      for (const id of ["iss", "hubble", "tiangong", "parker", "europa-clipper", "artemis-lunar"]) {
        expect(formatEpochYears(getEpochEntry(id)!, "en"), `${id} projected end ~`).toContain("~");
      }

      const artemis = getEpochEntry("artemis-lunar")!;
      expect(artemis.lifecycleNote.en).toContain("6.49");
      expect(artemis.lifecycleNote.en).toContain("2026");
      expect(getEpochEntry("gravity-bluespace")!.name["zh-CN"]).toContain("万有引力号");
      expect(getEpochEntry("salyut-1")!.lifecycleNote["zh-CN"]).toContain("红岸之年");
      expect(getEpochEntry("salyut-1")!.lifecycleNote["zh-CN"]).not.toContain("《红岸》之年");
      for (const locale of ["ru", "en", "zh-CN"] as const) {
        expect(getEpochEntry("halo-city")!.lifecycleNote[locale]).toContain("L2");
      }
    });
  });

  it("keeps lunar and cislunar craft centered on their parent bodies without double translation and guards Starlink NaN", () => {
    expect(starlinkSampleCount(Number.NaN, 120)).toBe(0);
    expect(starlinkSampleCount(2026, 0)).toBe(0);
    const root = new THREE.Group();
    const earth = new THREE.Group();
    earth.position.set(4.2, 0, -1.5);
    const moon = new THREE.Group();
    moon.position.set(0.36, 0.02, 0.04);
    earth.add(moon);
    root.add(earth);
    root.updateMatrixWorld(true);
    const targets: ConstructorParameters<typeof SolarSatellitesController>[3] = new Map([
      ["moon", { object: moon, flyDist: () => 0.34, bias: "default" }],
    ]);
    const controller = new SolarSatellitesController(root, earth, makeTestContext(), targets);
    const state: ObservatoryState = {
      ...useObservatoryStore.getState(),
      orbitals: JSON.parse(orbitalCatalog),
      spacecraft: JSON.parse(spacecraftCatalog).spacecraft,
      solarPlaying: false,
      solarSpeed: 2,
    };
    const m2035 = getSolarTimelineMilestones().find((m) => m.id === "2035")!;
    state.solarYears = m2035.solarYears;
    state.solarEra = m2035.era;
    controller.update(1 / 60, state.solarYears, false, false, true, earth, 0.125, state);
    root.updateMatrixWorld(true);
    const moonWorld = moon.getWorldPosition(new THREE.Vector3());
    const earthWorld = earth.getWorldPosition(new THREE.Vector3());
    const artemisWorld = controller.historicalMeshes.get("artemis-lunar")!.getWorldPosition(new THREE.Vector3());
    expect(controller.historicalMeshes.get("artemis-lunar")?.visible).toBe(true);
    expect(artemisWorld.distanceTo(moonWorld)).toBeLessThan(0.2);

    const m2208 = getSolarTimelineMilestones().find((m) => m.id === "2208")!;
    state.solarYears = m2208.solarYears;
    state.solarEra = m2208.era;
    controller.update(1 / 60, state.solarYears, false, false, true, earth, 0.125, state);
    root.updateMatrixWorld(true);
    const lunarCityWorld = controller.historicalMeshes.get("lunar-city")!.getWorldPosition(new THREE.Vector3());
    const spaceCitiesWorld = controller.historicalMeshes.get("earth-space-cities")!.getWorldPosition(new THREE.Vector3());
    expect(lunarCityWorld.distanceTo(moonWorld)).toBeLessThan(0.2);
    expect(spaceCitiesWorld.distanceTo(earthWorld)).toBeLessThan(0.5);
  });

  it("provides non-empty localized solarBodyNames for every historical orbital entry in ru, en, and zh-CN", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const names = UI_STRINGS[locale].solarBodyNames as Record<string, string | undefined>;
      for (const entry of getHistoricalOrbitalEntries()) {
        const label = names[entry.id];
        expect(label, `${locale} solarBodyNames[${entry.id}]`).toBeTruthy();
        expect(label).not.toContain("undefined");
      }
    }
  });
