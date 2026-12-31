/**
 * Act 08 — True 4D Hyperplane Slicing (Tesseract, 16-Cell, 24-Cell, Hopf Fibration,
 * Blue Space 3-Sphere Droplet Vault) and Unified y=0 Dual-Vector Foil 2D Collapse.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncDimensionsConsequence } from "../../state/consequences/dimensions";
import { hypersphereSliceRadius } from "../../domain/frontier";
import {
  useObservatoryStore,
  type ObservatoryState,
} from "../../state/observatoryStore";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import {
  getPlanetCanonicalPhases,
  getPlanetInclinationsDeg,
  getPlanetSpinRates,
  SOLAR_SYSTEM_PRESET,
} from "../../data/starSystems";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";
import {
  Dimensions4DBuilder,
  compute4DRotationAngles,
} from "./dimensions/Dimensions4DBuilder";
import {
  DimensionsFoilBuilder,
  FLATTEN_PLANET_SPREAD_MAX,
  FLATTEN_SUN_RADIUS,
  FLATTEN_SUN_SPREAD_MAX,
  FOIL_ORIGIN_X,
  computeFoilWaveRadius,
  computePlanetCollapse,
  type FlattenPlanetEntry,
} from "./dimensions/DimensionsFoilBuilder";

const FLATTEN_PLANET_SPIN_RATES: Readonly<Record<string, number>> = getPlanetSpinRates(
  SOLAR_SYSTEM_PRESET,
  true,
);

const J2000_INCLINATION_DEG: Readonly<Record<string, number>> =
  getPlanetInclinationsDeg(SOLAR_SYSTEM_PRESET);

const CANONICAL_PHASES: Readonly<Record<string, number>> =
  getPlanetCanonicalPhases(SOLAR_SYSTEM_PRESET);

export class DimensionsScene implements ISceneController {
  readonly actId = "dimensions" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("dimensions");

  readonly slice4DGroup = new THREE.Group();
  readonly flatten2DGroup = new THREE.Group();

  // Polytope wireframe + exact hyperplane crystal slice
  polytopeStruts!: THREE.InstancedMesh;
  polytopeBeads!: THREE.InstancedMesh;
  sliceSolidGeo!: THREE.BufferGeometry;
  sliceSolidMat!: THREE.ShaderMaterial;
  sliceSolidMesh!: THREE.Mesh;
  sliceEdgeGeo!: THREE.BufferGeometry;
  sliceEdgeLines!: THREE.LineSegments;
  sliceRefRing!: THREE.Mesh;

  // Hopf fibration S^1 -> S^3 -> S^2 linked fibers (batched single draw call)
  readonly hopfGroup = new THREE.Group();
  hopfSegments!: THREE.LineSegments;

  // Blue Space 4D Droplet Ambush 3-sphere vault
  readonly vaultGroup = new THREE.Group();
  vaultOuterShell!: THREE.Mesh;
  vaultMat!: THREE.ShaderMaterial;
  droplet4DHull!: THREE.Mesh;
  readonly vaultCore = new THREE.Group();
  vaultSliceRing!: THREE.Mesh;
  tombRing!: THREE.Mesh;
  tombEvapRing!: THREE.Mesh;
  tombEvapMat!: THREE.MeshBasicMaterial;
  readonly blueSpaceMount = new THREE.Group();
  singerTrailLine!: THREE.Line;
  singerTrailMat!: THREE.LineBasicMaterial;
  readonly singerOriginLocal = new THREE.Vector3(10.8, 2.45, -2.85);
  sliceMotes!: THREE.Points;
  beltPts!: THREE.Points;
  disposed = false;

  // Unified y=0 Dual-Vector Foil 2D projection collapse
  flatSunMesh!: THREE.Mesh;
  readonly haloEscapeShip = new THREE.Group();
  haloCoils: THREE.MeshBasicMaterial[] = [];
  haloPlumeMat: THREE.ShaderMaterial | null = null;
  flattenPlane!: THREE.Mesh;
  infallCurtain!: THREE.Mesh;
  infallCurtainMat!: THREE.ShaderMaterial;
  foilCard!: THREE.Mesh;
  flattenPlaneMat!: THREE.ShaderMaterial;
  flattenPlanets: FlattenPlanetEntry[] = [];

  readonly tmpA = new THREE.Vector3();
  readonly tmpB = new THREE.Vector3();

  private readonly builder4D: Dimensions4DBuilder;
  private readonly foilBuilder: DimensionsFoilBuilder;
  private vaultPhase = 0;
  private localFlatten = useObservatoryStore.getState().flattenProgress;
  private flattenOrbitTime = 0;
  private lastStoreFlatten = this.localFlatten;
  private lastFlattenSyncMs = 0;
  private autoRotPhase = 0;

  constructor(ctx: EngineContext) {
    this.builder4D = new Dimensions4DBuilder(this);
    this.foilBuilder = new DimensionsFoilBuilder(this);

    this.builder4D.build(ctx);
    this.foilBuilder.build(
      ctx,
      FLATTEN_PLANET_SPIN_RATES,
      J2000_INCLINATION_DEG,
      CANONICAL_PHASES,
    );

    this.group.add(this.slice4DGroup, this.flatten2DGroup);
    this.syncVisibility(useObservatoryStore.getState());
  }

  private syncVisibility(state: ObservatoryState): void {
    const isSlice4D = state.dimMode === "slice4d";
    const isPolytope =
      isSlice4D &&
      (state.dimObject === "tesseract" ||
        state.dimObject === "cell16" ||
        state.dimObject === "cell24");
    const isVault = isSlice4D && state.dimObject === "vault4d";
    const sliceR = isVault ? hypersphereSliceRadius(1.05, state.sliceW) : 0;

    this.slice4DGroup.visible = isSlice4D;
    this.flatten2DGroup.visible = state.dimMode === "flatten2d";
    this.polytopeStruts.visible = isPolytope;
    this.polytopeBeads.visible = isPolytope;
    this.sliceSolidMesh.visible = isPolytope;
    this.sliceEdgeLines.visible = isPolytope;
    this.sliceRefRing.visible = isSlice4D && (isPolytope || state.dimObject === "hopf");
    this.hopfGroup.visible = isSlice4D && state.dimObject === "hopf";
    this.vaultGroup.visible = isVault;
    this.droplet4DHull.visible = isVault && sliceR > 0.12;
    this.vaultCore.visible = isVault && sliceR > 0.12;
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("dimensions");
  }

  getClarityObservable(): number {
    return this.foilCard.rotation.z;
  }

  onEnter(_ctx: EngineContext, state: ObservatoryState): void {
    this.syncVisibility(state);
    this.autoRotPhase = 0;
    this.localFlatten = state.flattenProgress;
    this.lastStoreFlatten = state.flattenProgress;
    this.builder4D.resetSliceCache();
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const ui = UI_STRINGS[state.locale];
    this.syncVisibility(state);

    this.syncFlattenProgress(dt, state);
    syncDimensionsConsequence(this.localFlatten, state.dimMode, state.testMode);

    if (state.dimMode === "slice4d") {
      this.updateSlice4D(dt, elapsed, state, ctx, ui, labelsOut);
    } else {
      this.updateFlatten2D(dt, elapsed, state, ctx, ui, labelsOut);
    }
  }

  private syncFlattenProgress(dt: number, state: ObservatoryState): void {
    if (
      !state.flattenAnimating ||
      Math.abs(state.flattenProgress - this.lastStoreFlatten) > 0.015
    ) {
      this.localFlatten = state.flattenProgress;
      this.lastStoreFlatten = state.flattenProgress;
    }
    if (state.dimMode === "flatten2d" && state.flattenAnimating) {
      if (this.localFlatten >= 0.999) this.localFlatten = 0;
      const next = Math.min(1, this.localFlatten + dt * 0.12);
      this.localFlatten = next;
      const finished = next >= 0.999;
      const nowMs = performance.now();
      if (finished || nowMs - this.lastFlattenSyncMs > 90) {
        this.lastFlattenSyncMs = nowMs;
        this.lastStoreFlatten = this.localFlatten;
        useObservatoryStore.setState({
          flattenProgress: this.localFlatten,
          ...(finished ? { flattenAnimating: false } : {}),
        });
      }
    }
  }

  private updateSlice4D(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    ui: (typeof UI_STRINGS)[ObservatoryState["locale"]],
    labelsOut: ScreenLabel[],
  ): void {
    if (state.dimPlaying && state.dimObject !== "vault4d") {
      this.autoRotPhase += dt * 0.28;
    }
    const angles = compute4DRotationAngles(
      state,
      state.testMode && state.clarityTimeSec !== null ? elapsed * 0.28 : this.autoRotPhase,
    );

    const isPolytope =
      state.dimObject === "tesseract" ||
      state.dimObject === "cell16" ||
      state.dimObject === "cell24";
    this.polytopeStruts.visible = isPolytope;
    this.polytopeBeads.visible = isPolytope;
    this.sliceSolidMesh.visible = isPolytope;
    this.sliceEdgeLines.visible = isPolytope;
    this.sliceRefRing.visible = isPolytope || state.dimObject === "hopf";
    this.hopfGroup.visible = state.dimObject === "hopf";
    this.vaultGroup.visible = state.dimObject === "vault4d";

    if (isPolytope) {
      this.builder4D.updatePolytopeSlice(state, angles);
    } else if (state.dimObject === "hopf") {
      this.builder4D.updateHopfFibration(angles);
    } else {
      this.updateVault4D(dt, state, ctx, ui, labelsOut);
    }
  }

  private updateVault4D(
    dt: number,
    state: ObservatoryState,
    ctx: EngineContext,
    ui: (typeof UI_STRINGS)[ObservatoryState["locale"]],
    labelsOut: ScreenLabel[],
  ): void {
    // Blue Space 4D Droplet Ambush Vault
    if (state.dimPlaying) this.vaultPhase += dt;
    this.vaultMat.uniforms.uSliceW.value = state.sliceW;
    const sliceR = hypersphereSliceRadius(1.05, state.sliceW);
    this.vaultOuterShell.visible = sliceR > 0.02;
    this.vaultSliceRing.visible = sliceR > 0.02;
    this.sliceMotes.visible = sliceR > 0.02;
    this.droplet4DHull.visible = sliceR > 0.12;
    this.vaultCore.visible = sliceR > 0.12;
    if (sliceR > 0.02) {
      this.vaultOuterShell.scale.setScalar(sliceR);
      this.vaultSliceRing.scale.setScalar(sliceR);
      this.sliceMotes.scale.setScalar(sliceR);
      this.sliceMotes.rotation.y = -this.vaultPhase * 0.25;
      // Bound 4D droplet strictly inside shrinking S^3 vault slice so hull never pokes through
      this.droplet4DHull.scale.setScalar(Math.min(0.75 + sliceR * 0.28, sliceR * 0.62));
      this.droplet4DHull.rotation.y = this.vaultPhase * 0.35;
      this.droplet4DHull.rotation.x = 0.25 + state.sliceW * 0.6;
      const dropMat = this.droplet4DHull.material as THREE.ShaderMaterial;
      if (dropMat.uniforms?.uHasMilkyWayMap) {
        dropMat.uniforms.uHasMilkyWayMap.value = ctx.assets.milkyWayTex.image ? 1 : 0;
      }
    }
    this.vaultCore.rotation.y = this.vaultPhase * 0.7;
    this.vaultCore.rotation.x = this.vaultPhase * 0.45;
    this.vaultCore.scale.setScalar(Math.min(1.0, sliceR * 0.62));
    this.tombRing.rotation.z = this.vaultPhase * 0.08;
    // 4D Tomb evaporating puddle horizon contracts smoothly as |w| approaches the 3D boundary
    const puddleScale = 1.0 - Math.min(0.46, Math.abs(state.sliceW) * 0.44);
    this.tombEvapRing.scale.setScalar(puddleScale);
    this.tombEvapRing.rotation.z = -this.vaultPhase * 0.12;
    this.tombEvapMat.opacity =
      0.22 + 0.18 * (0.5 + 0.5 * Math.sin(this.vaultPhase * 1.4)) * puddleScale;
    this.blueSpaceMount.position.y = 0.42 + Math.sin(this.vaultPhase * 0.8) * 0.04;
    if (this.vaultOuterShell.visible) {
      this.tmpA.set(0, sliceR * 1.14, 0);
      const shellPt = ctx.projectToScreen(this.tmpA);
      const slicePrefix: Record<ObservatoryState["locale"], string> = {
        ru: "Срез 4D-сферы",
        en: "4D Hypersphere Slice",
        "zh-CN": "四维球截面",
      };
      labelsOut.push({
        id: "dim-4d-slice-shell",
        text: `${slicePrefix[state.locale]} (w=${state.sliceW.toFixed(1)})`,
        x: shellPt.x,
        y: shellPt.y,
        visible: shellPt.visible,
        priority: 92,
      });
    }
    if (this.droplet4DHull.visible) {
      const pt = ctx.projectToScreen(this.vaultCore.position);
      labelsOut.push({
        id: "dim-droplet-4d",
        text: ui.sceneLabels.droplet4DInterior,
        x: pt.x,
        y: pt.y,
        visible: pt.visible,
        accent: true,
        priority: 100,
      });
    }
    if (this.vaultGroup.visible && this.blueSpaceMount.visible) {
      this.blueSpaceMount.getWorldPosition(this.tmpA);
      this.tmpA.y += 0.34;
      const bsPt = ctx.projectToScreen(this.tmpA);
      labelsOut.push({
        id: "dim-blue-space-tomb",
        text: ui.sceneLabels.blueSpaceTomb,
        x: bsPt.x,
        y: bsPt.y,
        visible: bsPt.visible,
        priority: 86,
      });
    }
  }

  private updateFlatten2D(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    ui: (typeof UI_STRINGS)[ObservatoryState["locale"]],
    labelsOut: ScreenLabel[],
  ): void {
    // Unified y = 0 Dual-Vector Foil 2D dimensional collapse (canonical Act-01 Solar System scale)
    const aspect = ctx.viewportW / Math.max(1, ctx.viewportH);
    const scale = THREE.MathUtils.clamp(aspect * 0.49, 0.21, 0.47);
    this.flatten2DGroup.scale.setScalar(scale);
    this.flatten2DGroup.position.x = -scale * 0.95;
    const f = this.localFlatten;
    // Anchor dual-vector foil slip outside Pluto while the 2D collapse horizon sweeps cleanly across all orbits
    const foilX = FOIL_ORIGIN_X;
    this.flattenPlane.position.set(foilX, 0.0, 0);
    this.foilCard.position.set(foilX, 0.18, 0);
    this.foilCard.rotation.z = -0.24 + 0.045 * Math.sin(elapsed);
    this.flattenPlaneMat.uniforms.uProgress.value = f;
    this.flattenPlaneMat.uniforms.uTime.value = elapsed;
    this.flattenPlaneMat.uniforms.uFoilOrigin.value.set(foilX, 0);

    const waveWorldR = computeFoilWaveRadius(f);
    this.infallCurtain.position.set(foilX, 0.0, 0);
    this.infallCurtain.scale.set(
      waveWorldR,
      0.72 + 0.36 * Math.sin(f * Math.PI),
      waveWorldR,
    );
    this.infallCurtainMat.uniforms.uOpacity.value =
      f < 0.02 || f > 0.99 ? 0 : Math.sin(f * Math.PI) * 0.78;
    this.infallCurtain.visible = f >= 0.02 && f <= 0.99;

    const distSun = Math.hypot(foilX, 0);
    const sunCollapse = THREE.MathUtils.smoothstep(waveWorldR - distSun, -0.35, 0.55);
    const sunSpread = 1 + sunCollapse * (FLATTEN_SUN_SPREAD_MAX - 1);
    this.flatSunMesh.position.y = 0;
    this.flatSunMesh.scale.set(
      sunSpread,
      Math.max(0.015, 1 - sunCollapse * 0.985),
      sunSpread,
    );
    this.flatSunMesh.getWorldPosition(this.tmpB);

    const orbitDt = state.flattenAnimating ? dt : 0;
    const memorialDt = state.dimPlaying ? dt : 0;
    this.flattenOrbitTime += orbitDt;
    for (const p of this.flattenPlanets) {
      const angle = this.flattenOrbitTime * p.speed + p.phase;
      const x = Math.cos(angle) * p.radius;
      const y3d = Math.sin(angle) * p.radius * Math.sin(p.incl);
      const z = Math.sin(angle) * p.radius * Math.cos(p.incl);
      const dWave = Math.hypot(x - foilX, z);
      const collapse = computePlanetCollapse(waveWorldR, dWave, f);
      p.mesh.position.set(x, y3d * (1 - collapse), z);
      p.mesh.rotation.y += orbitDt * p.spinRate * (1 - collapse);
      p.mat.uniforms.uCollapse.value = collapse;
      p.mat.uniforms.uSunWorldPos.value.copy(this.tmpB);
      if (p.fresco && p.frescoMat) {
        p.fresco.visible = collapse > 0.06;
        if (p.fresco.visible) {
          p.fresco.position.set(x, 0.012, z);
          const bloomR = p.frescoBaseRadius * (0.35 + collapse * 0.95);
          p.fresco.scale.setScalar(bloomR);
          p.frescoMat.uniforms.uCollapse.value = collapse;
        }
      }
      if (p.atmoShell && p.atmoMat) {
        const atmoSpread = 1 + collapse * 0.72;
        p.atmoShell.scale.set(
          p.atmoRadiusMult * atmoSpread,
          p.atmoRadiusMult * Math.max(0.015, 1 - collapse * 0.985),
          p.atmoRadiusMult * atmoSpread,
        );
        p.atmoMat.uniforms.uSunWorldPos.value.copy(this.tmpB);
        p.atmoMat.uniforms.uIntensity.value = p.atmoBaseIntensity * (1 - collapse);
      }
      if (p.clouds) {
        const cSpread = 1.03 * (1 + collapse * 0.72);
        p.clouds.scale.set(
          cSpread,
          Math.max(0.022, 1.03 * (1 - collapse * 0.985)),
          cSpread,
        );
        p.clouds.rotation.y += orbitDt * p.spinRate * 1.06 * (1 - collapse);
      }
      if (p.vault) {
        const vaultY = Math.max(0.015, 1 - collapse * 0.985);
        p.vault.position.y = 0.96 * vaultY;
        p.vault.rotation.y = THREE.MathUtils.euclideanModulo(
          p.vault.rotation.y + memorialDt * 0.45 * (1 - collapse * 0.55),
          Math.PI * 2,
        );
        p.vault.scale.set(
          0.52 * (1 + collapse * 0.72),
          0.52 * vaultY,
          0.52 * (1 + collapse * 0.72),
        );
      }
      if (p.museumHalo) {
        p.museumHalo.rotation.y = THREE.MathUtils.euclideanModulo(
          p.museumHalo.rotation.y + memorialDt * 0.45 * (1 - collapse * 0.55),
          Math.PI * 2,
        );
        p.museumHalo.scale.setScalar(1 + collapse * 0.72);
      }
      if (p.ring) {
        p.ring.rotation.x = THREE.MathUtils.lerp(
          Math.PI / 2 - p.ringTilt,
          Math.PI / 2,
          collapse,
        );
      }
      p.orbit.scale.set(1, Math.max(0.0005, 1 - collapse), 1);
    }
    const beltCollapse = THREE.MathUtils.smoothstep(
      waveWorldR - (FOIL_ORIGIN_X - 2.6),
      -0.35,
      0.45,
    );
    this.beltPts.rotation.y += orbitDt * 0.055 * (1 - beltCollapse);
    this.beltPts.scale.y = Math.max(0.0005, 1 - beltCollapse);

    const escapeShift = Math.max(0, f - 0.14) * 3.1;
    this.haloEscapeShip.visible = f > 0.06;
    const leadX = Math.max(2.35 + escapeShift * 1.15, foilX + waveWorldR + 0.75);
    this.haloEscapeShip.position.set(
      leadX,
      0.52 + escapeShift * 0.34,
      1.15 + escapeShift * 0.58,
    );
    for (let i = 0; i < this.haloCoils.length; i++) {
      this.haloCoils[i].color.setHSL(0.55 + Math.sin(elapsed * 5 + i) * 0.04, 0.85, 0.68);
    }
    if (this.haloPlumeMat) {
      this.haloPlumeMat.uniforms.uTime.value = elapsed;
      this.haloPlumeMat.uniforms.uOpacity.value = 0.88;
    }
    if (this.haloEscapeShip.visible) {
      const pt = ctx.projectToScreen(this.haloEscapeShip.getWorldPosition(this.tmpA));
      labelsOut.push({
        id: "dim-halo-ship",
        text: ui.sceneLabels.haloEscapeShip,
        x: pt.x,
        y: pt.y,
        visible: pt.visible,
        accent: true,
        priority: 92,
      });
    }
    // 3 entry orientation labels for first-time observers: Sun/3D volume (uncollapsed) -> wavefront -> flat 2D plane
    const foilLabels: Record<ObservatoryState["locale"], readonly [string, string, string]> = {
      ru: ["3D-объём (ещё не сплющен)", "Фронт 2D-фольги (R³ → R²)", "Сплющенная плоскость (2D)"],
      en: ["3D volume (still 3D)", "2D foil front (R³ → R²)", "Flattened plane (2D)"],
      "zh-CN": ["三维体积（未压平）", "二维箔波前 (R³ → R²)", "压平平面 (2D)"],
    };
    const [volLbl, frontLbl, planeLbl] = foilLabels[state.locale];
    const sunPt = ctx.projectToScreen(this.flatSunMesh.getWorldPosition(this.tmpA));
    labelsOut.push({
      id: "dim-3d-volume",
      text: volLbl,
      x: sunPt.x,
      y: sunPt.y,
      visible: sunPt.visible,
      priority: 88,
    });
    const wavePt = ctx.projectToScreen(this.tmpB.set(foilX + waveWorldR * 0.55, 0.42, 0));
    labelsOut.push({
      id: "dim-foil-front",
      text: frontLbl,
      x: wavePt.x,
      y: wavePt.y,
      visible: wavePt.visible,
      priority: 94,
    });
    const flatPt = ctx.projectToScreen(this.tmpB.set(foilX + waveWorldR * 1.05, 0.06, 0));
    labelsOut.push({
      id: "dim-2d-plane",
      text: planeLbl,
      x: flatPt.x,
      y: flatPt.y,
      visible: flatPt.visible,
      priority: 90,
    });
    if (this.foilCard.visible) {
      const foilPt = ctx.projectToScreen(this.foilCard.getWorldPosition(this.tmpA));
      labelsOut.push({
        id: "dim-foil-card",
        text: ui.sceneLabels.dualVectorFoil,
        x: foilPt.x,
        y: foilPt.y,
        visible: foilPt.visible,
        accent: true,
        priority: 100,
      });
    }
    const singerFade = 1 - THREE.MathUtils.smoothstep(f, 0.08, 0.44);
    this.singerTrailLine.visible = singerFade > 0.02;
    if (this.singerTrailLine.visible) {
      this.singerTrailMat.opacity = 0.52 * singerFade;
      if (f < 0.30) {
        this.flatten2DGroup.updateMatrixWorld();
        this.tmpA
          .copy(this.singerOriginLocal)
          .applyMatrix4(this.flatten2DGroup.matrixWorld);
        const sPt = ctx.projectToScreen(this.tmpA);
        labelsOut.push({
          id: "dim-singer-vector",
          text: ui.sceneLabels.singerFoilVector,
          x: sPt.x,
          y: sPt.y,
          visible: sPt.visible,
          priority: 78,
        });
      }
    }
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const modeValid = state.dimMode === "slice4d" || state.dimMode === "flatten2d";
    const exclusiveMode = this.slice4DGroup.visible !== this.flatten2DGroup.visible;
    const flattenPlanetCount = this.flattenPlanets.length;
    const sunEffR = FLATTEN_SUN_RADIUS * Math.max(1, Math.abs(this.flatSunMesh.scale.x));
    const effectiveRadius = (p: FlattenPlanetEntry): number => {
      const c = Number(p.mat.uniforms.uCollapse.value ?? 0);
      const bodySpread = 1 + c * (FLATTEN_PLANET_SPREAD_MAX - 1);
      const atmoR = p.atmoRadiusMult * bodySpread;
      const ringR = p.ringOuterMult;
      const haloR = p.museumHalo ? 1.72 * bodySpread : 0;
      return Math.abs(p.mesh.scale.x) * Math.max(bodySpread, atmoR, ringR, haloR);
    };
    let minOrbitGap =
      flattenPlanetCount > 0
        ? this.flattenPlanets[0].radius - sunEffR - effectiveRadius(this.flattenPlanets[0])
        : Number.POSITIVE_INFINITY;
    for (let i = 1; i < this.flattenPlanets.length; i++) {
      const prev = this.flattenPlanets[i - 1];
      const cur = this.flattenPlanets[i];
      const gap = cur.radius - prev.radius - (effectiveRadius(cur) + effectiveRadius(prev));
      if (gap < minOrbitGap) minOrbitGap = gap;
    }
    const safeGap = Number.isFinite(minOrbitGap) ? Number(minOrbitGap.toFixed(4)) : 0;
    return {
      actId: this.actId,
      ready: !this.disposed && modeValid && exclusiveMode,
      metrics: {
        dimMode: state.dimMode,
        dimObject: state.dimObject,
        sliceW: Number(state.sliceW.toFixed(3)),
        flattenProgress: Number(this.localFlatten.toFixed(3)),
        flattenPlanetCount,
        minOrbitClearance: safeGap,
        sliceVertices: state.dimSliceStats?.vCount ?? 0,
      },
      invariants: [
        {
          id: "dimensions.valid_mode",
          ok: modeValid,
          actual: state.dimMode,
          expected: "slice4d | flatten2d",
          severity: "error",
        },
        {
          id: "dimensions.exclusive_mode_groups",
          ok: exclusiveMode,
          actual: `${this.slice4DGroup.visible}/${this.flatten2DGroup.visible}`,
          expected: "exactly one of slice4D/flatten2D visible",
          severity: "error",
        },
        {
          id: "dimensions.flatten_non_overlap",
          ok: flattenPlanetCount >= 8 && safeGap > 0,
          actual: safeGap,
          expected: "> 0 orbit gap across >= 8 planets",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    ctx.disposeTree(this.group);
  }
}
