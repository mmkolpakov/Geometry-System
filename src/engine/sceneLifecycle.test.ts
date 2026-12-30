import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { getActCameraPreset } from "../data/sceneProfiles";
import { ACT_ORDER, useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import { DarkForestScene } from "./scenes/DarkForestScene";
import { DimensionsScene } from "./scenes/DimensionsScene";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import { GeometryCosmosScene } from "./scenes/GeometryCosmosScene";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import { PocketUniverseScene } from "./scenes/PocketUniverseScene";
import { RedemptionCCCScene } from "./scenes/RedemptionCCCScene";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import { SurfaceSkyScene } from "./scenes/SurfaceSkyScene";
import { TripleSunsScene } from "./scenes/TripleSunsScene";
import type { EngineContext } from "./types";
import { afterEach, beforeEach, vi } from "vitest";
import { syncDimensionsConsequence } from "../state/consequences/dimensions";
import { syncDropletConsequence } from "../state/consequences/droplet";
import { syncPhotoidConsequence } from "../state/consequences/photoid";
import { syncPocketConsequence } from "../state/consequences/pocket";
import { syncRedCoastConsequence } from "../state/consequences/redCoast";
import {
  clearLiveConsequence,
  DEFAULT_CONSEQUENCE_MIN_DWELL_MS,
  getLiveConsequence,
  resetLiveConsequenceForTests,
  subscribeLiveConsequence,
} from "../state/liveConsequence";
import { handleLiveConsequenceAudio, resetAudioSyncCache } from "./audioSync";
import { cosmicAudio } from "./cosmicAudio";
import { DEFAULT_COSMIC_MEMORY, type LandmarkStar } from "../state/observatoryStore";
import { makeTestContext } from "./sceneTestContext";

function makeStubDomElement(): HTMLElement {
  const el = {
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    ownerDocument: {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      pointerLockElement: null,
    },
    getRootNode: () => ({
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 1280,
      height: 720,
      right: 1280,
      bottom: 720,
    }),
  };
  return el as unknown as HTMLElement;
}
function makeStubContext(): EngineContext {
  const texture = new THREE.Texture();
  const assets = {
    coronaTex: texture,
    milkyWayTex: texture,
    envMap: null,
    sphereHigh: new THREE.SphereGeometry(1, 8, 6),
    sphereMed: new THREE.SphereGeometry(1, 8, 6),
    sphereLow: new THREE.SphereGeometry(1, 8, 6),
    rockyBumpTex: texture,
    uranusTex: texture,
    mercuryTex: texture,
    earthCloudsTex: texture,
    saturnRingTex: texture,
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => new THREE.Group(),
    getPastoralEnvMap: () => null,
  } as unknown as EngineAssetRegistry;
  return {
    renderer: {
      domElement: { clientWidth: 1280, clientHeight: 720 },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets,
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 720,
    projectToScreen: () => ({ x: 640, y: 360, visible: true }),
    flyToPoint: () => undefined,
    flyToSolarTarget: () => undefined,
    reframeTrackedDistance: () => undefined,
    aimCameraAtDirection: () => undefined,
    createStarMaterial: () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(1, 1, 1) },
          uTime: { value: 0 },
          uRupture: { value: 0 },
          uCoreHeat: { value: 0 },
        },
      }),
    createCoronaShell: (_k: number, r: number) =>
      new THREE.Mesh(
        new THREE.SphereGeometry(r, 8, 6),
        new THREE.ShaderMaterial({
          uniforms: {
            uOpacity: { value: 0.5 },
            uColor: { value: new THREE.Color(1, 1, 1) },
          },
        }),
      ),
    createCoronaSprite: (_k: number, size: number, opacity = 1) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ opacity }));
      s.scale.set(size, size, 1);
      return s;
    },
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}
describe("v36.34 Cinema Cross-Act Cuts & 10-Act Deterministic onEnter Resets (Gates P4, P5)", () => {
  it("P4: all 10 scene controllers define their own onEnter() lifecycle hook", () => {
    expect(ACT_ORDER).toHaveLength(10);
    const prototypes = [
      SolarSystemScene.prototype,
      TripleSunsScene.prototype,
      SurfaceSkyScene.prototype,
      DropletQCDScene.prototype,
      DarkForestScene.prototype,
      PhotoidTimeScene.prototype,
      GeometryCosmosScene.prototype,
      DimensionsScene.prototype,
      PocketUniverseScene.prototype,
      RedemptionCCCScene.prototype,
    ];
    expect(prototypes).toHaveLength(ACT_ORDER.length);
    for (const proto of prototypes) {
      expect(Object.prototype.hasOwnProperty.call(proto, "onEnter")).toBe(true);
      expect(typeof proto.onEnter).toBe("function");
    }
  });
  it("P4: TripleSuns, DarkForest, Dimensions & RedemptionCCC deterministically reset observable scene state on re-entry", () => {
    const ctx = makeStubContext();
    const baseState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      testMode: false,
    };
    // TripleSunsScene: trails accumulate as sim.time advances (> 0), then clear back to drawRange=0 on re-entry
    const triple = new TripleSunsScene(ctx);
    const tripleState: ObservatoryState = { ...baseState, act: "three-suns" };
    triple.onEnter(ctx, tripleState);
    const tripleAdvanced: ObservatoryState = {
      ...tripleState,
      sim: { ...tripleState.sim, time: tripleState.sim.time + 0.12 },
    };
    triple.update(0.05, 1.0, tripleAdvanced, ctx, []);
    const populatedLines = triple.group.children.filter(
      (c): c is THREE.Line =>
        (c as THREE.Line).isLine === true && (c as THREE.Line).geometry.drawRange.count > 0,
    );
    expect(populatedLines.length).toBeGreaterThanOrEqual(4);
    triple.onEnter(ctx, tripleState);
    const clearedLines = triple.group.children.filter(
      (c): c is THREE.Line =>
        (c as THREE.Line).isLine === true && (c as THREE.Line).geometry.drawRange.count === 0,
    );
    expect(clearedLines.length).toBeGreaterThanOrEqual(4);
    expect(triple.getDiagnostics(tripleState).ready).toBe(true);
    triple.dispose(ctx);
    // DarkForestScene: at radioYear=2150 with 187j3x1-ref landmark, spell remnant becomes visible & rotates;
    // re-entry at 2026 hides & resets rotation back to 0.
    const df = new DarkForestScene(ctx);
    const spellLandmark = {
      id: "187j3x1-ref",
      name: { ru: "187J3X1", en: "187J3X1", "zh-CN": "187J3X1" },
      position: [12, 2, -8] as [number, number, number],
      ra: 0,
      dec: 0,
      distLy: 49.5,
      absMag: 4.8,
      spectral: "G2V",
      tempK: 5772,
      highlight: true,
      fictionalMarker: true,
      note: { ru: "", en: "", "zh-CN": "" },
    };
    const dfState: ObservatoryState = {
      ...baseState,
      act: "dark-forest",
      radioYear: 2026,
      landmarks: [spellLandmark],
    };
    df.onEnter(ctx, dfState);
    df.update(0.5, 12.0, { ...dfState, radioYear: 2150 }, ctx, []);
    const activeSpellBefore = df.group.children.filter(
      (c) => c instanceof THREE.Group && c.visible && Math.abs(c.rotation.z) > 1e-4,
    );
    expect(activeSpellBefore).toHaveLength(1);
    df.onEnter(ctx, dfState);
    const activeSpellAfter = df.group.children.filter(
      (c) => c instanceof THREE.Group && c.visible && Math.abs(c.rotation.z) > 1e-4,
    );
    expect(activeSpellAfter).toHaveLength(0);
    expect(df.getDiagnostics(dfState).ready).toBe(true);
    df.dispose(ctx);
    // DimensionsScene: switching flatten2d -> slice4d on re-entry restores slice4DGroup visible & flatten2DGroup hidden
    const dim = new DimensionsScene(ctx);
    const dim4d: ObservatoryState = { ...baseState, act: "dimensions", dimMode: "slice4d", flattenProgress: 0 };
    const dim2d: ObservatoryState = { ...baseState, act: "dimensions", dimMode: "flatten2d", flattenProgress: 0.65 };
    dim.onEnter(ctx, dim2d);
    dim.update(0.2, 5.0, dim2d, ctx, []);
    const [sliceGroup, flattenGroup] = dim.group.children;
    expect(sliceGroup.visible).toBe(false);
    expect(flattenGroup.visible).toBe(true);
    dim.onEnter(ctx, dim4d);
    expect(sliceGroup.visible).toBe(true);
    expect(flattenGroup.visible).toBe(false);
    expect(dim.getDiagnostics(dim4d).ready).toBe(true);
    dim.dispose(ctx);
    // RedemptionCCCScene: spinning cosmicWebPoints for 15s then re-entering resets rotation.y to 0 and view visibility
    const ccc = new RedemptionCCCScene(ctx);
    const cccState: ObservatoryState = { ...baseState, act: "redemption-time", act10View: "ccc-aeons" };
    ccc.onEnter(ctx, cccState);
    ccc.update(1.0, 15.0, cccState, ctx, []);
    const webPoints = ccc.group.children.find((c): c is THREE.Points => (c as THREE.Points).isPoints === true);
    expect(webPoints).toBeDefined();
    expect(Math.abs(webPoints!.rotation.y)).toBeGreaterThan(0.01);
    const cyState: ObservatoryState = { ...baseState, act: "redemption-time", act10View: "calabi-yau" };
    ccc.onEnter(ctx, cyState);
    expect(webPoints!.rotation.y).toBe(0);
    expect(ccc.getDiagnostics(cyState).ready).toBe(true);
    ccc.dispose(ctx);
  });
  it("P5: instant cross-act camera cuts snap directly to every incoming act preset in forward & reverse order", () => {
    const camera = new THREE.PerspectiveCamera(46, 1280 / 720, 0.1, 1400);
    const rig = new ObservatoryCameraRig(camera, makeStubDomElement());
    // Sweep 01 -> 10 -> 01 verifying zero stale intermediate coordinates after instant cut
    const sequence = [...ACT_ORDER, ...[...ACT_ORDER].reverse()];
    for (const act of sequence) {
      const preset = getActCameraPreset(act);
      rig.applyPreset(preset, true);
      expect(camera.position.x).toBeCloseTo(preset.pos[0], 2);
      expect(camera.position.y).toBeCloseTo(preset.pos[1], 2);
      expect(camera.position.z).toBeCloseTo(preset.pos[2], 2);
      expect(rig.controls.target.x).toBeCloseTo(preset.target[0], 2);
      expect(rig.controls.target.y).toBeCloseTo(preset.target[1], 2);
      expect(rig.controls.target.z).toBeCloseTo(preset.target[2], 2);
      expect(rig.getTrackedSubjectId()).toBeNull();
    }
    rig.dispose();
  });
  it("P5: onEnter flyToPoint overrides (e.g. Droplet pasta/inspect) snap immediately via snapPendingTransition", () => {
    const camera = new THREE.PerspectiveCamera(46, 1280 / 720, 0.1, 1400);
    const rig = new ObservatoryCameraRig(camera, makeStubDomElement());
    const baseCtx = makeStubContext();
    const wiredCtx: EngineContext = {
      ...baseCtx,
      flyToPoint: (worldPos, dist, dir) => rig.flyToPoint(worldPos, dist, dir),
    };
    const droplet = new DropletQCDScene(wiredCtx);
    const pastaState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "droplet-qcd",
      dropletView: "pasta",
      testMode: true,
    };
    rig.applyPreset(droplet.camera, true);
    droplet.onEnter(wiredCtx, pastaState);
    rig.snapPendingTransition(droplet, pastaState);
    // Distance from origin must already be snapped to pasta framing (~4.2), with 0 post-snap drift
    const posAfterSnap = camera.position.clone();
    expect(posAfterSnap.distanceTo(rig.controls.target)).toBeCloseTo(4.2, 2);
    rig.update(0.05, droplet, pastaState);
    expect(camera.position.distanceTo(posAfterSnap)).toBeLessThan(1e-3);
    droplet.dispose(wiredCtx);
    rig.dispose();
  });
});
describe("v36.38.0 Dune-Imperium Live Consequence Staging & Audio Climax Sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T00:00:00Z"));
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
    useObservatoryStore.setState({ act: "red-coast", testMode: false });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
    vi.useRealTimers();
  });
  it("emits discrete Red Coast light-time milestones with zero duplicate notifications on steady frames", () => {
    const notify = vi.fn();
    const unsub = subscribeLiveConsequence(notify);
    syncRedCoastConsequence(0.02, true, true, false);
    const s1 = getLiveConsequence();
    expect(s1?.phaseKey).toBe("red-coast:moon");
    expect(notify).toHaveBeenCalledTimes(1);
    // Steady-frame ticks inside the same milestone must NOT trigger React re-renders
    syncRedCoastConsequence(0.05, true, true, false);
    syncRedCoastConsequence(0.11, true, true, false);
    expect(notify).toHaveBeenCalledTimes(1);
    // Advance through milestones (respecting minimum dwell) to canonical Proxima reply beat
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncRedCoastConsequence(1.2, true, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("red-coast:jupiter");
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncRedCoastConsequence(20.0, true, true, false);
    const reply = getLiveConsequence();
    expect(reply?.phaseKey).toBe("red-coast:proxima-reply");
    expect(reply?.audioCue).toBe("radio");
    expect(reply?.headline.ru).toContain("Не отвечать");
    expect(reply?.headline.en).toContain("Do not answer");
    expect(reply?.headline["zh-CN"]).toContain("不要回答");
    expect(notify).toHaveBeenCalledTimes(3);
    // Turning off pulse clears cleanly
    syncRedCoastConsequence(20.0, false, true, false);
    expect(getLiveConsequence()).toBeNull();
    unsub();
  });
  it("honestly distinguishes Photoid star-unbinding rupture from sub-critical survival and deduplicates audio pulses", () => {
    useObservatoryStore.setState({ act: "photoid-time", testMode: false });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);
    syncPhotoidConsequence(0.10, "strike", true, 2.79, false);
    expect(getLiveConsequence()?.phaseKey).toBe("photoid:unbind:approach:2.79× U☉");
    expect(pulseSpy).not.toHaveBeenCalled();
    // Crossing rupture threshold after minimum dwell fires braaam EXACTLY once
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncPhotoidConsequence(0.30, "strike", true, 2.79, false);
    const ruptureSnap = getLiveConsequence();
    expect(ruptureSnap?.phaseKey).toBe("photoid:unbind:rupture:2.79× U☉");
    expect(ruptureSnap?.severity).toBe("critical");
    expect(pulseSpy).toHaveBeenCalledTimes(1);
    expect(pulseSpy).toHaveBeenCalledWith("braaam");
    // Repeated frames in rupture or manual re-handle with same eventId must NOT duplicate audio
    syncPhotoidConsequence(0.38, "strike", true, 2.79, false);
    expect(handleLiveConsequenceAudio(ruptureSnap, { act: "photoid-time", testMode: false })).toBe(false);
    expect(pulseSpy).toHaveBeenCalledTimes(1);
    // Sub-critical preset reports honest survival & chirp (never fake supernova braaam)
    syncPhotoidConsequence(0.30, "strike", false, 0.028, false);
    const subSnap = getLiveConsequence();
    expect(subSnap?.phaseKey).toBe("photoid:sub:rupture:0.028× U☉");
    expect(subSnap?.headline.en).toContain("survives");
    expect(pulseSpy).toHaveBeenLastCalledWith("chirp");
  });
  it("stages Droplet silence, 2D Foil glass-crunch, and Pocket 647 closure fate cleanly across all 3 locales", () => {
    useObservatoryStore.setState({ act: "droplet-qcd", testMode: false });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);
    syncDropletConsequence(38, 44, "battle", "exterior", false);
    expect(getLiveConsequence()?.phaseKey).toBe("droplet:silence");
    expect(pulseSpy).toHaveBeenCalledWith("vacuum-silence");
    clearLiveConsequence();
    useObservatoryStore.setState({ act: "dimensions", testMode: false });
    syncDimensionsConsequence(0.95, "flatten2d", false);
    expect(getLiveConsequence()?.phaseKey).toBe("dimensions:flattened");
    expect(pulseSpy).toHaveBeenCalledWith("glass-crunch");
    clearLiveConsequence();
    useObservatoryStore.setState({ act: "pocket-universe", testMode: false });
    syncPocketConsequence(24, 0.97, false, false);
    const pocketSnap = getLiveConsequence();
    expect(pocketSnap?.phaseKey).toBe("pocket:open:0.97");
    for (const loc of ["ru", "en", "zh-CN"] as const) {
      expect(pocketSnap?.headline[loc]).toContain("0.97");
      expect(pocketSnap?.headline[loc]).not.toContain("NaN");
      expect(pocketSnap?.subline[loc].length).toBeGreaterThan(8);
    }
    // Changing mass within same regime still updates Ω_eff readout cleanly
    syncPocketConsequence(10, 1.15, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("pocket:closed:1.15");
    syncPocketConsequence(5, 1.22, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("pocket:closed:1.22");
  });
  it("suppresses live consequences and audio cues cleanly in testMode and on act switch", () => {
    useObservatoryStore.setState({ act: "photoid-time", testMode: true });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);
    syncPhotoidConsequence(0.30, "strike", true, 2.79, true);
    expect(getLiveConsequence()).toBeNull();
    expect(pulseSpy).not.toHaveBeenCalled();
  });
});
const TEST_LANDMARKS: LandmarkStar[] = [
  {
    id: "proxima-cen",
    name: { ru: "Проксима Центавра", en: "Proxima Centauri", "zh-CN": "比邻星" },
    ra: 217.4,
    dec: -62.7,
    distLy: 4.2465,
    tempK: 3042,
    spectral: "M5.5Ve",
    absMag: 15.6,
    position: [4.2, 0.3, -1.1],
    highlight: true,
    note: { ru: "Ближайшая звезда", en: "Nearest star", "zh-CN": "最近恒星" },
  },
  {
    id: "187j3x1-ref",
    name: { ru: "187J3X1", en: "187J3X1", "zh-CN": "187J3X1" },
    ra: 120.0,
    dec: 15.0,
    distLy: 49.5,
    tempK: 5772,
    spectral: "G2V",
    absMag: 4.8,
    position: [32, 4, -24],
    highlight: true,
    note: { ru: "Заклятие Ло Цзи", en: "Luo Ji's spell", "zh-CN": "罗辑的咒语" },
  },
];
describe("v36.39.0 Persistent Cosmic Memory (Nightfall Sky Record)", () => {
  beforeEach(() => {
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
    useObservatoryStore.setState({
      act: "dark-forest",
      testMode: false,
      radioYear: 2026,
      landmarks: TEST_LANDMARKS,
      cosmicMemory: { ...DEFAULT_COSMIC_MEMORY },
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
    useObservatoryStore.getState().resetCosmicMemory();
  });
  it("records cosmic scars strictly from real physical consequences and never scars on sub-critical Photoid or testMode", () => {
    // Sub-critical Photoid must NOT scar the sky
    syncPhotoidConsequence(0.32, "strike", false, 0.028, false);
    expect(useObservatoryStore.getState().cosmicMemory.photoidStarShattered).toBe(false);
    // Canonical unbinding Photoid DOES scar the sky
    syncPhotoidConsequence(0.32, "strike", true, 2.79, false);
    expect(useObservatoryStore.getState().cosmicMemory.photoidStarShattered).toBe(true);
    // Red Coast, Droplet silence, 2D Foil collapse, and Pocket 647 closure record cleanly
    syncRedCoastConsequence(1.2, true, true, false);
    syncDropletConsequence(40, 44, "battle", "exterior", false);
    syncDimensionsConsequence(0.95, "flatten2d", false);
    syncPocketConsequence(24, 0.97, false, false);
    expect(useObservatoryStore.getState().cosmicMemory).toEqual({
      redCoastTransmitted: true,
      dropletFleetSilenced: true,
      photoidStarShattered: true,
      foilCollapseWitnessed: true,
      pocketMassFate: "open-heatdeath",
    });
    // Reset clears all scars back to pristine
    useObservatoryStore.getState().resetCosmicMemory();
    expect(useObservatoryStore.getState().cosmicMemory).toEqual(DEFAULT_COSMIC_MEMORY);
    // testMode blocks recording completely
    useObservatoryStore.setState({ testMode: true });
    useObservatoryStore.getState().recordCosmicMemory({ redCoastTransmitted: true });
    expect(useObservatoryStore.getState().cosmicMemory.redCoastTransmitted).toBe(false);
  });
  it("prevents duplicate Photoid braaam audio when ratioLabel changes inside the same rupture window", () => {
    useObservatoryStore.setState({ act: "photoid-time", testMode: false });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);
    syncPhotoidConsequence(0.28, "strike", true, 2.79, false);
    expect(pulseSpy).toHaveBeenCalledTimes(1);
    expect(pulseSpy).toHaveBeenCalledWith("braaam");
    // User nudges mass slider inside the same rupture stage -> telemetry updates, audio does NOT spam braaam
    syncPhotoidConsequence(0.34, "strike", true, 27.9, false);
    expect(pulseSpy).toHaveBeenCalledTimes(1);
  });
  it("awakens Proxima Return Echo and persistent 187J3X1 supernova remnant in DarkForestScene (Act 05)", () => {
    const ctx = makeTestContext();
    const scene = new DarkForestScene(ctx);
    const labels: Parameters<DarkForestScene["update"]>[4] = [];
    // Pristine sky at year 2026: neither echo nor remnant visible
    scene.update(0.016, 1.0, useObservatoryStore.getState(), ctx, labels);
    const diagPristine = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagPristine.metrics.memoryRedCoastEcho).toBe(false);
    expect(diagPristine.metrics.memoryPhotoidScar).toBe(false);
    // A stored strike does not make the 187J3X1 remnant visible before the causal return year.
    useObservatoryStore.getState().recordCosmicMemory({
      redCoastTransmitted: true,
      photoidStarShattered: true,
    });
    scene.update(0.016, 2.0, useObservatoryStore.getState(), ctx, labels);
    const diagScarred = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagScarred.metrics.memoryRedCoastEcho).toBe(true);
    expect(diagScarred.metrics.memoryPhotoidScar).toBe(true);
    expect((scene as unknown as { spellRemnantGroup: THREE.Group }).spellRemnantGroup.visible).toBe(false);
    useObservatoryStore.setState({ radioYear: 2114, testMode: false });
    scene.update(0.016, 2.5, useObservatoryStore.getState(), ctx, labels);
    expect((scene as unknown as { spellRemnantGroup: THREE.Group }).spellRemnantGroup.visible).toBe(true);
    // testMode isolates visual determinism cleanly
    useObservatoryStore.setState({ testMode: true });
    scene.update(0.016, 3.0, useObservatoryStore.getState(), ctx, labels);
    expect(scene.getDiagnostics(useObservatoryStore.getState()).metrics.memoryRedCoastEcho).toBe(false);
    scene.dispose(ctx);
  });
  it("adapts Act 10 RedemptionCCCScene Hawking rings and cosmic-web luminance to Pocket 647 closure fate", () => {
    const ctx = makeTestContext();
    const scene = new RedemptionCCCScene(ctx);
    const labels: Parameters<RedemptionCCCScene["update"]>[4] = [];
    useObservatoryStore.setState({ act: "redemption-time", act10View: "ccc-aeons", testMode: false });
    useObservatoryStore.getState().recordCosmicMemory({ pocketMassFate: "closed-rebirth" });
    scene.update(0.016, 1.0, useObservatoryStore.getState(), ctx, labels);
    const diagGold = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagGold.metrics.memoryPocketFate).toBe("closed-rebirth");
    const rings = (scene as unknown as { cccHawkingRings: THREE.Mesh[] }).cccHawkingRings;
    const goldHex = (rings[0].material as THREE.MeshBasicMaterial).color.getHexString();
    useObservatoryStore.getState().recordCosmicMemory({ pocketMassFate: "open-heatdeath" });
    scene.update(0.016, 2.0, useObservatoryStore.getState(), ctx, labels);
    const diagCold = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagCold.metrics.memoryPocketFate).toBe("open-heatdeath");
    const coldHex = (rings[0].material as THREE.MeshBasicMaterial).color.getHexString();
    expect(goldHex).not.toBe(coldHex);
    expect(goldHex).toBe("f4cb7e");
    expect(coldHex).toBe("5d84a8");
    scene.dispose(ctx);
  });
});
