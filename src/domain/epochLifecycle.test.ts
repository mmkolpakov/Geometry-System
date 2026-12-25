import * as THREE from "three";
import { describe, expect, it } from "vitest";
import orbitalCatalog from "../../public/data/orbitals.json?raw";
import spacecraftCatalog from "../../public/data/spacecraft.json?raw";
import registry from "../data/epoch-lifecycle.v1.json";
import { buildHistoricalOrbitalMesh } from "../engine/historicalOrbitals";
import { makeTestContext } from "../engine/sceneTestContext";
import { SolarSatellitesController, starlinkSampleCount } from "../engine/scenes/solar/SolarSatellitesController";
import { useObservatoryStore, type ObservatoryState, type SolarEra } from "../state/observatoryStore";
import { resolveEraFallbackBody } from "../ui/acts/RedCoastControls";
import {
  computeHistoricalOrbitVisRadius,
  getEpochEntry, getEarthCityLightsGainForYear, getHistoricalOrbitalEntries, getSolarTimelineMilestones,
  isEpochObjectActive, solarYearsToCalendarYear, solarYearsToJulianDate,
} from "./epochLifecycle";
import { SOLAR_ERA_RANGES } from "./constants";
import { solarDate, systemSnapshot } from "./systems";

const voyagers = ["voyager-1", "voyager-2"];
const probes = [...voyagers, "new-horizons"];
const modern = [...probes, "hubble", "glonass", "starlink", "tiangong", "arktika-m1",
  "parker", "jwst", "tesla-roadster", "europa-clipper"];
const epochs: [number, SolarEra, string[]][] = [
  [1957.8, "real-2026", ["sputnik-1"]],
  [1961.3, "real-2026", ["vostok-1"]],
  [1971.5, "real-2026", ["apollo-11", "salyut-1", "molniya-1"]],
  [1988.87, "real-2026", [...voyagers, "glonass", "mir", "buran", "space-shuttle", "salyut-6-7"]],
  [2001.2, "real-2026", [...voyagers, "glonass", "mir", "iss", "space-shuttle", "hubble"]],
  [2026.95, "real-2026", [...modern, "iss", "artemis-lunar"]],
  [2035, "real-2026", [...modern, "artemis-lunar"]],
  [2208.5, "crisis-deterrence", [...probes, "doomsday-fleet", "space-elevator", "gw-earth",
    "staircase-probe", "gravity-bluespace", "lunar-city", "earth-space-cities"]],
  [2368.5, "bunker-era", [...probes, "bunker-jupiter", "bunker-saturn", "bunker-uranus",
    "bunker-neptune", "halo-city", "pluto-vault"]],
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
    expect(resolveEraFallbackBody("iss", 26.952, "real-2026")).toBeUndefined();
    expect(resolveEraFallbackBody("iss", 35, "real-2026")).toBe("earth");
    expect(resolveEraFallbackBody("mir", -11.13, "real-2026")).toBeUndefined();
    expect(resolveEraFallbackBody("mir", 26.952, "real-2026")).toBe("earth");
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

  it.each(dates)("lands on %s with the correct midnight JD and active focus", (iso, jd, era, focusBody) => {
    const id = iso.slice(0, 4);
    const year = Number(id);
    const milestone = getSolarTimelineMilestones().find(m => m.id === id)!;
    expect(milestone).toMatchObject({ year, era, focusBody });
    const { solarYears } = milestone;
    if (year === 2026) expect(solarYears).toBe(26.952);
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
    const raans = new Set<number>();
    for (const entry of entries) {
      const orbit = entry.historicalOrbital!;
      expect(orbit.perigeeKm).toBeGreaterThan(0);
      expect(orbit.apogeeKm).toBeGreaterThan(orbit.perigeeKm);
      expect(orbit.argPericenterDeg).toBeGreaterThanOrEqual(0);
      expect(orbit.raanDeg).toBeGreaterThanOrEqual(0);
      raans.add(orbit.raanDeg);
      const radius = computeHistoricalOrbitVisRadius(
        orbit.perigeeKm,
        orbit.apogeeKm,
        orbit.eccentricity,
      );
      expect(radius * (1 - orbit.eccentricity)).toBeGreaterThanOrEqual(0.16);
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

  it("covers all registered model kinds including both Salyut entries", () => {
    expect(entries.map(e => e.historicalOrbital!.modelKind).sort()).toEqual([
      "apollo", "buran", "gateway", "hubble", "lunar-city", "mir", "molniya", "salyut", "salyut", "shuttle", "space-city", "sputnik", "vostok",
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
  expect(rings()).toEqual(["arktika-m1", "hubble", "iss", "tiangong"]);
  expect(controller.historicalMeshes.get("artemis-lunar")?.visible).toBe(true);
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
  expect(rings()).toEqual(["molniya-1", "salyut-1"]);
  expect(visible(controller.historicalMeshes)).toEqual(["apollo-11", ...rings()]);
  expect(visible(controller.stationMeshes)).toEqual([]);
  expect(visible(controller.spacecraftMarkers)).toEqual([]);
  expect(visible(controller.deepSpaceMarkers)).toEqual([]);
  expect(controller.getParkerGroup()?.visible).toBe(false);
  expect(earthGroup.children.some(o => o instanceof THREE.InstancedMesh && o.visible)).toBe(false);
  frame("1988");
  expect(rings()).toEqual(["buran", "mir", "salyut-6-7", "space-shuttle"]);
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
  expect(rings()).toEqual(["hubble", "iss", "mir", "space-shuttle"]);
  frame("2035");
  expect(rings()).toEqual(["arktika-m1", "tiangong"]);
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

  it("preserves Molniya's apsides and visible perigee clearance", () => {
    const { perigeeKm, apogeeKm, eccentricity, meanMotionRevPerDay } = getEpochEntry("molniya-1")!.historicalOrbital!;
    const e = (apogeeKm - perigeeKm) / (apogeeKm + perigeeKm + 2 * 6371);
    expect(Math.abs(eccentricity - e)).toBeLessThan(0.005);
    expect(meanMotionRevPerDay).toBe(2.03);
    expect(computeHistoricalOrbitVisRadius(perigeeKm, apogeeKm, eccentricity) * (1 - eccentricity)).toBeGreaterThanOrEqual(0.165);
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
    const m2026 = getSolarTimelineMilestones().find((m) => m.id === "2026")!;
    state.solarYears = m2026.solarYears;
    state.solarEra = m2026.era;
    controller.update(1 / 60, state.solarYears, false, false, true, earth, 0.125, state);
    root.updateMatrixWorld(true);
    const moonWorld = moon.getWorldPosition(new THREE.Vector3());
    const earthWorld = earth.getWorldPosition(new THREE.Vector3());
    const artemisWorld = controller.historicalMeshes.get("artemis-lunar")!.getWorldPosition(new THREE.Vector3());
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
