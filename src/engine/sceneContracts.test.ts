import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { filterSagaActs, SAGA_SPATIAL_NODES } from "../ui/SagaMapOverlay";
import { OBSERVATORY_ACTS } from "../content/acts";
import { buildSmoothSpiralPath } from "../content/sagaAtlasData";
import { COMET_SPECS, earthMoonPositionAu, galileanMoonsAu, heliocentricKeplerPositionAu, MAJOR_KEPLER_MOONS, majorMoonUnitDirectionEcl, SYSTEM_DURATION, systemSnapshot } from "../domain/systems";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { calabiYauQuinticPoint4D } from "../domain/sagaPhysics";
import { disposeObjectTree } from "./modelUtils";
import { writeHopfFibrationSegments } from "../domain/geometry4d";
import { PLANET_VISUALS } from "./scenes/solar/solarConfig";
import { DISPLAY_GRADE_SHADER } from "./shaders/post";
import { getCanvasDockLabels } from "../ui/hud/HudCanvasDock";
import { parseObservatoryQuery } from "../state/observatoryStore";
import { hasAutoLiveDeepLinkConflict, triggerActPhenomenon } from "../ui/hud/actPhenomenon";
import { formatLabToggleLabel } from "../ui/lab/ObservatoryLabModal";
import { BUILTIN_CLASSROOM_MISSIONS } from "../content/classroomMissions";
import { ACT_ORDER, type ActId, useObservatoryStore } from "../state/observatoryStore";
import { MAX_RESIDENT_SCENES, selectEvictableSceneAct } from "./ObservatoryEngine";
import { TripleSunsScene } from "./scenes/TripleSunsScene";
import { makeTestContext } from "./sceneTestContext";
import { RedemptionCCCScene } from "./scenes/RedemptionCCCScene";
import { shouldEmitHistoricalLabel, shouldEmitSecondarySolarLabel } from "./scenes/solar/SolarLabels";
import { buildDoomsdayFleet } from "./spacecraftModels";
import { POCKET647_HORIZON_HAZE_COOL, POCKET647_HORIZON_HAZE_WARM } from "./scenes/PocketUniverseScene";

function ccw_0(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): boolean {
  return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
}
function segmentsIntersect_0(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }): boolean {
  return ccw_0(a, c, d) !== ccw_0(b, c, d) && ccw_0(a, b, c) !== ccw_0(a, b, d);
}
function heliocentricDistanceAu_0(id: string, epochYearsSinceJ2000: number): number {
  const spec = COMET_SPECS.find((c) => c.id === id)!;
  const p = heliocentricKeplerPositionAu(spec, epochYearsSinceJ2000);
  return Math.hypot(p.x, p.y, p.z);
}
describe("scene contracts", () => {
  it("disposes shared geometry and material exactly once", () => {
    const group = new THREE.Group();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial({ color: "#fff" });
    const geometryDispose = vi.spyOn(geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    group.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
    disposeObjectTree(group);
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
  });
  it("writes an optional Calabi-Yau scratch tuple identically to the returned point", () => {
    const fresh = calabiYauQuinticPoint4D(0.32, 0.74, 2, 4, 0.55, 0.22, 5);
    const out: [number, number, number, number] = [0, 0, 0, 0];
    expect(calabiYauQuinticPoint4D(0.32, 0.74, 2, 4, 0.55, 0.22, 5, out)).toBe(out);
    expect(out).toEqual(fresh);
  });
  it("propagates distinct solar ephemerides through the full 400-year span", () => {
    expect(SYSTEM_DURATION.solar).toBeGreaterThanOrEqual(420);
    const s2026 = systemSnapshot("solar", 26.952);
    const s2208 = systemSnapshot("solar", 208.5);
    const s2368 = systemSnapshot("solar", 368.5);
    const j2026 = s2026.bodies.find((b) => b.id === "jupiter")!.position;
    const j2208 = s2208.bodies.find((b) => b.id === "jupiter")!.position;
    const j2368 = s2368.bodies.find((b) => b.id === "jupiter")!.position;
    expect(Math.hypot(j2208.x - j2026.x, j2208.y - j2026.y)).toBeGreaterThan(0.5);
    expect(Math.hypot(j2368.x - j2208.x, j2368.y - j2208.y)).toBeGreaterThan(0.5);
  });
  it("keeps lunar and Galilean orbits bounded and applies nodal precession", () => {
    for (const year of [26.952, 208.5, 368.5]) {
      const moon = earthMoonPositionAu(year);
      expect(Math.hypot(moon.x, moon.y, moon.z)).toBeGreaterThan(0.0023);
      expect(Math.hypot(moon.x, moon.y, moon.z)).toBeLessThan(0.0029);
      const galilean = galileanMoonsAu(year);
      expect(Math.hypot(galilean.io.x, galilean.io.y, galilean.io.z)).toBeGreaterThan(0.002);
      expect(Math.hypot(galilean.callisto.x, galilean.callisto.y, galilean.callisto.z)).toBeGreaterThan(0.011);
    }
    const triton = MAJOR_KEPLER_MOONS.find((m) => m.id === "triton")!;
    expect(triton.raanRateDegPerYr).toBeCloseTo(-0.53, 2);
    expect(MAJOR_KEPLER_MOONS.find((m) => m.id === "iapetus")!.raanRateDegPerYr).toBeCloseTo(-0.11, 2);
    expect(MAJOR_KEPLER_MOONS.find((m) => m.id === "phobos")!.raanRateDegPerYr).toBeCloseTo(-158.8, 1);
    expect(MAJOR_KEPLER_MOONS.find((m) => m.id === "deimos")!.raanRateDegPerYr).toBeCloseTo(-6.58, 2);
    const periodsYr = (1000 * Math.abs(triton.periodDays)) / 365.25;
    const d0 = majorMoonUnitDirectionEcl(triton, 0);
    const d1 = majorMoonUnitDirectionEcl(triton, periodsYr);
    expect(Math.hypot(d1.x - d0.x, d1.y - d0.y, d1.z - d0.z)).toBeGreaterThan(0.08);
  });
  it("calibrates the three tracked comet perihelia", () => {
    expect(heliocentricDistanceAu_0("halley", 2026.95 - 2000)).toBeGreaterThan(30);
    expect(heliocentricDistanceAu_0("halley", 2061.43 - 2000)).toBeLessThan(0.7);
    expect(heliocentricDistanceAu_0("tsuchinshan", 2024.74 - 2000)).toBeLessThan(0.6);
    expect(heliocentricDistanceAu_0("tsuchinshan", 2026.95 - 2000)).toBeGreaterThan(5);
    expect(heliocentricDistanceAu_0("encke", 2027.11 - 2000)).toBeLessThan(0.6);
  });
  it("keeps canonical asset, camera, display-grade, saga atlas, and bloom contracts", () => {
    expect(PLANET_VISUALS.earth.texFile).toBe("earth.webp");
    expect(getActCameraPreset("droplet-qcd").near ?? 0).toBeGreaterThanOrEqual(0.12);
    expect(DISPLAY_GRADE_SHADER.fragmentShader).toContain("vibGain");
    expect(DISPLAY_GRADE_SHADER.fragmentShader).toContain("uVignette * r2");
    expect(SAGA_SPATIAL_NODES).toHaveLength(OBSERVATORY_ACTS.length);
    expect(filterSagaActs("R06", "en").map((a) => a.id)).toEqual(["photoid-time"]);
    let crossings = 0;
    for (let i = 0; i < SAGA_SPATIAL_NODES.length - 1; i++) {
      for (let j = i + 2; j < SAGA_SPATIAL_NODES.length - 1; j++) {
        if (segmentsIntersect_0(SAGA_SPATIAL_NODES[i], SAGA_SPATIAL_NODES[i + 1], SAGA_SPATIAL_NODES[j], SAGA_SPATIAL_NODES[j + 1])) crossings++;
      }
    }
    expect(crossings).toBe(0);
    for (let i = 0; i < SAGA_SPATIAL_NODES.length; i++) for (let j = i + 1; j < SAGA_SPATIAL_NODES.length; j++) {
      expect(Math.hypot(SAGA_SPATIAL_NODES[i].x - SAGA_SPATIAL_NODES[j].x, SAGA_SPATIAL_NODES[i].y - SAGA_SPATIAL_NODES[j].y)).toBeGreaterThanOrEqual(55);
    }
    expect(buildSmoothSpiralPath(SAGA_SPATIAL_NODES)).toMatch(/^M 280 176/);
    const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    expect(env.bloomThreshold ?? 0).toBeGreaterThanOrEqual(1.4);
    expect(env.bloomStrength ?? 1).toBeLessThanOrEqual(0.24);
  });
  it("keeps Hopf fibration segments bounded and smooth under arbitrary rotations", () => {
    const lat = 4, per = 8, steps = 96;
    const out = new Float32Array(lat * per * steps * 2 * 3);
    for (let k = 0; k < 6; k++) {
      const written = writeHopfFibrationSegments({ xw: 0.4 + k * 0.5, yw: 0.3 + k * 0.4, zw: 0.25 + k * 0.3, xy: 0.2, yz: 0.35 }, out, lat, per, steps, 0.92, 1.45);
      expect(written).toBe(out.length);
      let maxR = 0, maxSegLen = 0, maxTurn = 0;
      for (let f = 0; f < lat * per; f++) for (let s = 0; s < steps; s++) {
        const i = f * steps * 6 + s * 6;
        const ax = out[i + 3] - out[i], ay = out[i + 4] - out[i + 1], az = out[i + 5] - out[i + 2];
        const length = Math.hypot(ax, ay, az);
        maxR = Math.max(maxR, Math.hypot(out[i], out[i + 1], out[i + 2]));
        maxSegLen = Math.max(maxSegLen, length);
        if (s + 1 < steps) {
          const j = i + 6;
          const bx = out[j + 3] - out[j], by = out[j + 4] - out[j + 1], bz = out[j + 5] - out[j + 2];
          const nextLength = Math.hypot(bx, by, bz);
          if (length > 0.04 && nextLength > 0.04) maxTurn = Math.max(maxTurn, Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (length * nextLength)))) * 180 / Math.PI);
        }
      }
      expect(maxR).toBeGreaterThan(0.8);
      expect(maxR).toBeLessThan(2);
      expect(maxSegLen).toBeLessThan(0.24);
      expect(maxTurn).toBeLessThan(30);
    }
  });
});
describe("scene contracts and lifecycle", () => {
  it("keeps localized transport labels visible and distinct", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const labels = getCanvasDockLabels(locale);
      for (const value of Object.values(labels)) expect(value.trim().length).toBeGreaterThanOrEqual(2);
      expect(labels.pause).not.toBe(labels.play);
      expect(labels.reset).not.toBe(labels.clean);
    }
    expect(getCanvasDockLabels("ru").clean).toBe("Чисто");
    expect(getCanvasDockLabels("en").clean).toBe("Clean");
    expect(getCanvasDockLabels("zh-CN").clean).toBe("纯净");
  });
  it("maps and filters every Saga Atlas act without duplicate spatial codes", () => {
    expect(SAGA_SPATIAL_NODES).toHaveLength(OBSERVATORY_ACTS.length);
    const actIds = new Set(OBSERVATORY_ACTS.map((a) => a.id));
    expect(new Set(SAGA_SPATIAL_NODES.map((n) => n.actId))).toEqual(actIds);
    const codes = new Set<string>();
    for (const node of SAGA_SPATIAL_NODES) {
      expect(node.x).toBeGreaterThanOrEqual(40);
      expect(node.x).toBeLessThanOrEqual(520);
      expect(node.y).toBeGreaterThanOrEqual(30);
      expect(node.y).toBeLessThanOrEqual(310);
      expect(["start", "end"]).toContain(node.labelAlign);
      expect(codes.has(node.code)).toBe(false);
      codes.add(node.code);
      expect(node.scaleTag.ru.length).toBeGreaterThan(2);
      expect(node.scaleTag.en.length).toBeGreaterThan(2);
      expect(node.scaleTag["zh-CN"].length).toBeGreaterThan(2);
    }
    expect(filterSagaActs("J04", "en").map((a) => a.id)).toEqual(["droplet-qcd"]);
    expect(filterSagaActs("Капля", "ru").some((a) => a.id === "droplet-qcd")).toBe(true);
    expect(filterSagaActs("Gaia", "en").some((a) => a.id === "dark-forest")).toBe(true);
    expect(filterSagaActs("647", "zh-CN").map((a) => a.id)).toEqual(["pocket-universe"]);
    expect(filterSagaActs("nonexistent-xyz-999", "ru")).toHaveLength(0);
  });
  it("isolates explicit deep-link modes and localized lab toggles", () => {
    const hyp = parseObservatoryQuery("?act=geometry-cosmos&k=-1");
    expect(hyp.curvatureK).toBe(-1);
    expect(hyp.warpMode).toBe(false);
    expect(hyp.gwRipples).toBe(false);
    const probe = parseObservatoryQuery("?act=geometry-cosmos&probe=parallels");
    expect(probe.geometryProbe).toBe("parallels");
    expect(probe.warpMode).toBe(false);
    expect(probe.gwRipples).toBe(false);
    expect(parseObservatoryQuery("?act=geometry-cosmos&k=0.5&warp=1").warpMode).toBe(true);
    expect(parseObservatoryQuery("?act=geometry-cosmos&k=0&gw=1").gwRipples).toBe(true);
    const conflictCases = [
      ["geometry-cosmos", "?act=geometry-cosmos&k=-1"],
      ["geometry-cosmos", "?act=geometry-cosmos&gw=1"],
      ["photoid-time", "?act=photoid-time&photoid=dilation"],
      ["dimensions", "?act=dimensions&dimObj=hopf"],
    ] as const;
    for (const [act, query] of conflictCases) {
      expect(hasAutoLiveDeepLinkConflict(act, query)).toBe(true);
    }
    expect(hasAutoLiveDeepLinkConflict("geometry-cosmos", "?act=geometry-cosmos")).toBe(false);
    expect(formatLabToggleLabel(true, "ru")).toBe("ВКЛ");
    expect(formatLabToggleLabel(false, "ru")).toBe("ВЫКЛ");
    expect(formatLabToggleLabel(true, "zh-CN")).toBe("开启");
    expect(formatLabToggleLabel(false, "zh-CN")).toBe("关闭");
    expect(formatLabToggleLabel(true, "en")).toBe("ON");
    expect(formatLabToggleLabel(false, "en")).toBe("OFF");
    expect(parseObservatoryQuery("?act=dark-forest&radio=2210").radioYear).toBe(2210);
  });
  it("keeps mission audience labels free of duplicated duration text", () => {
    for (const mission of BUILTIN_CLASSROOM_MISSIONS) {
      expect(mission.audience["zh-CN"]).not.toMatch(/\d+\s*分钟/);
      expect(mission.audience.ru).not.toMatch(/\d+\s*мин/i);
      expect(mission.audience.en).not.toMatch(/\d+\s*min/i);
    }
  });
  it("evicts only eligible least-recently-used scenes", () => {
    const resident: ActId[] = ["red-coast", "three-suns", "surface-sky", "droplet-qcd", "dark-forest"];
    const ticks = new Map<ActId, number>(resident.map((id, idx) => [id, idx + 1]));
    expect(selectEvictableSceneAct(resident, ticks, "dark-forest", MAX_RESIDENT_SCENES)).toBeNull();
    const full: ActId[] = [...resident, "photoid-time"];
    const fullTicks = new Map<ActId, number>(full.map((id, idx) => [id, idx + 1]));
    expect(selectEvictableSceneAct(full, fullTicks, "photoid-time", 5)).toBe("three-suns");
    expect(selectEvictableSceneAct(full, fullTicks, "red-coast", 5)).toBe("surface-sky");
    const live = new Set<ActId>(["red-coast"]);
    const liveTicks = new Map<ActId, number>([["red-coast", 1]]);
    let clock = 1;
    let evicted = 0;
    const evict = (active: ActId) => {
      while (live.size > MAX_RESIDENT_SCENES) {
        const victim = selectEvictableSceneAct([...live], liveTicks, active, MAX_RESIDENT_SCENES);
        if (!victim) break;
        live.delete(victim);
        liveTicks.delete(victim);
        evicted++;
      }
    };
    for (const act of ACT_ORDER) {
      live.add(act);
      liveTicks.set(act, ++clock);
      evict(act);
      const next = ACT_ORDER[(ACT_ORDER.indexOf(act) + 1) % ACT_ORDER.length];
      live.add(next);
      liveTicks.set(next, ++clock);
      evict(act);
      expect(live.size).toBeLessThanOrEqual(MAX_RESIDENT_SCENES);
      expect(live.has(act)).toBe(true);
      expect(live.has(next)).toBe(true);
    }
    expect(evicted).toBeGreaterThanOrEqual(5);
    expect(live.has("red-coast")).toBe(true);
    expect(live.has("dark-forest")).toBe(true);
  });
  it("hides coincident spectral ghosts and restores separated echoes", () => {
    const ctx = makeTestContext();
    (ctx.assets as unknown as { terrainPBR: { map: THREE.Texture } }).terrainPBR = {
      map: new THREE.Texture(),
    };
    ctx.createStarMaterial = () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 } },
      });
    const scene = new TripleSunsScene(ctx);
    const base = useObservatoryStore.getState();
    const bodies = base.sim.bodies;
    const coincident = bodies.map((b) => ({
      ...b,
      pos: [...b.pos] as [number, number, number],
      vel: [...b.vel] as [number, number, number],
    }));
    scene.update(
      0.016,
      0.1,
      { ...base, perturbationVx: 0.001, sim: { ...base.sim, bodies, ghostBodies: coincident } },
      ctx,
      [],
    );
    const meshes = (scene as unknown as { tripleGhostMeshes: THREE.Mesh[] }).tripleGhostMeshes;
    expect(meshes.length).toBeGreaterThanOrEqual(3);
    for (const mesh of meshes) {
      expect(mesh.visible).toBe(false);
    }
    const separated = bodies.map((b) => ({
      ...b,
      pos: [b.pos[0] + 0.5, b.pos[1], b.pos[2]] as [number, number, number],
      vel: [...b.vel] as [number, number, number],
    }));
    scene.update(
      0.016,
      0.2,
      { ...base, perturbationVx: 0.001, sim: { ...base.sim, bodies, ghostBodies: separated } },
      ctx,
      [],
    );
    for (const mesh of meshes) {
      expect(mesh.visible).toBe(true);
    }
    scene.dispose(ctx);
  });
  it("lands Act 10 CCC while preserving an explicit Calabi-Yau deep link", () => {
    const parsed = parseObservatoryQuery("?act=redemption-time&redemption=calabi-yau");
    expect(parsed.act10View).toBe("calabi-yau");
    expect(hasAutoLiveDeepLinkConflict("redemption-time", "?redemption=calabi-yau")).toBe(true);
    const ctx = makeTestContext();
    const before = useObservatoryStore.getState();
    const scene = new RedemptionCCCScene(ctx);
    try {
      const state = {
        ...before,
        testMode: true,
        act: "redemption-time" as const,
        act10View: "ccc-aeons" as const,
      };
      scene.onEnter(ctx, state);
      const group = (scene as unknown as { cyGroup: { visible: boolean; children: unknown[] } }).cyGroup;
      expect(group.visible).toBe(true);
      expect(group.children.length).toBeGreaterThan(0);
      expect(scene.getDiagnostics(state).metrics.cyPatchCount).toBe(25);
      useObservatoryStore.setState({ ...before, act: "redemption-time", act10View: "calabi-yau" });
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { location: { search: "" }, matchMedia: () => ({ matches: false }) },
      });
      triggerActPhenomenon("redemption-time", {
        physics: { reset: () => undefined } as never,
        allowCameraMove: false,
      });
      expect(useObservatoryStore.getState().act10View).toBe("ccc-aeons");
      expect(useObservatoryStore.getState().cccProgress).toBe(0.68);
      useObservatoryStore.setState({ ...before, act: "redemption-time", act10View: "calabi-yau" });
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { location: { search: "?redemption=calabi-yau" }, matchMedia: () => ({ matches: false }) },
      });
      triggerActPhenomenon("redemption-time", {
        physics: { reset: () => undefined } as never,
        allowCameraMove: false,
      });
      expect(useObservatoryStore.getState().act10View).toBe("calabi-yau");
    } finally {
      scene.dispose(ctx);
      useObservatoryStore.setState(before, true);
      delete (globalThis as { window?: unknown }).window;
    }
  });
  it("preserves horizon, label, and fleet material contracts", () => {
    expect(POCKET647_HORIZON_HAZE_WARM).toHaveLength(3);
    expect(POCKET647_HORIZON_HAZE_COOL).toHaveLength(3);
    for (const c of [...POCKET647_HORIZON_HAZE_WARM, ...POCKET647_HORIZON_HAZE_COOL]) {
      expect(Number.isFinite(c)).toBe(true);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
    expect(POCKET647_HORIZON_HAZE_WARM[0]).toBeGreaterThan(POCKET647_HORIZON_HAZE_WARM[2]);
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L1", selectedSolarBody: "earth" },
        "jwst",
        false,
      ),
    ).toBe(false);
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L1", selectedSolarBody: "jwst" },
        "jwst",
        false,
      ),
    ).toBe(true);
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L3", selectedSolarBody: "earth" },
        "jwst",
        true,
      ),
    ).toBe(false);
    const overview = {
      solarFramePreset: "full" as const,
      solarPhysicalScale: false,
      selectedSolarBody: "earth",
      hudCollapsed: false,
    };
    expect(shouldEmitHistoricalLabel(overview, "sputnik-1", 170)).toBe(false);
    expect(shouldEmitHistoricalLabel({ ...overview, solarFramePreset: null }, "sputnik-1", 2.39)).toBe(true);
    expect(
      shouldEmitHistoricalLabel(
        { ...overview, solarPhysicalScale: true, solarFramePreset: null },
        "sputnik-1",
        0.139,
      ),
    ).toBe(true);
    expect(
      shouldEmitHistoricalLabel({ ...overview, selectedSolarBody: "sputnik-1" }, "sputnik-1", 170),
    ).toBe(true);
    const fleet = buildDoomsdayFleet(null, null);
    const mat = fleet.fleetHulls.material as THREE.MeshStandardMaterial;
    expect(mat.metalness).toBeGreaterThanOrEqual(0.7);
    expect(mat.roughness).toBeLessThanOrEqual(0.26);
    expect(mat.emissiveIntensity).toBeGreaterThan(0.2);
  });
});
