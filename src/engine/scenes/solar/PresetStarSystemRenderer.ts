/**
 * Universal 3D Star-System Renderer for any declarative `ephemeris.star-system.v1` preset
 * (TRAPPIST-1, Alpha Centauri A+B, or user-imported exoplanet systems) in Act 01.
 *
 * Zero-GC per frame, single batched LineSegments draw call for all orbital trails,
 * physical/overview scale switching, click picking, fly-to framing, and full GPU disposal.
 */

import * as THREE from "three";
import { ASTRO } from "../../../domain/constants";
import { UI_STRINGS } from "../../../content/uiStrings";
import { kelvinToLinearRgb } from "../../../domain/blackbody";
import {
  evaluateStarSystemSnapshot,
  evaluateStarSystemTrails,
  majorMoonUnitDirectionEcl,
  type MoonKeplerSpec,
} from "../../../domain/systems";
import {
  getPlanetSpinRates,
  type MoonBodyPreset,
  type PlanetBodyPreset,
  type StarSystemPresetV1,
} from "../../../data/starSystems";
import type { ObservatoryState, SolarFramePreset } from "../../../state/observatoryStore";
import { createBatchedProminenceLoops } from "../../prominenceBatch";
import { createAtmosphereRimMaterial } from "../../shaders/factories";
import type { EngineContext, ScreenLabel } from "../../types";
import {
  applyPresetOpticalScaling,
  PlanetBeaconLayer,
  recordBodyAu,
  type AuVec3,
  type PresetOpticalMoon,
  type PresetOpticalPlanet,
  type PresetOpticalStar,
} from "./SolarOpticalScaling";
import {
  buildPresetVisualMap,
  MOON_RADII_KM,
  solarScalePoint,
  type PlanetVisualConfig,
  type TargetEntry,
} from "./solarConfig";

const STELLAR_COMPANION_MIN_RADIUS_KM = 200_000;
const ORBIT_TRAIL_STEPS = 192;

interface BuiltStarEntry {
  id: string;
  name: string;
  tempK: number;
  radiusKm: number;
  root: THREE.Group;
  surface: THREE.Mesh;
  coronaShell: THREE.Object3D;
  coronaSprite: THREE.Object3D;
  overviewRadius: number;
  physicalRadius: number;
}

interface BuiltPlanetEntry {
  preset: PlanetBodyPreset;
  root: THREE.Group;
  surface: THREE.Mesh;
  atmoMesh: THREE.Mesh | null;
  companionCoronaShell: THREE.Object3D | null;
  companionCoronaSprite: THREE.Object3D | null;
  isStellarCompanion: boolean;
  overviewRadius: number;
  physicalRadius: number;
  spinRate: number;
}

interface BuiltMoonEntry {
  preset: MoonBodyPreset;
  keplerSpec: MoonKeplerSpec | null;
  mesh: THREE.Mesh;
  physicalRadius: number;
}

export class PresetStarSystemRenderer {
  readonly preset: StarSystemPresetV1;
  readonly root = new THREE.Group();
  readonly targets = new Map<string, TargetEntry>();

  private readonly stars = new Map<string, BuiltStarEntry>();
  private readonly planets = new Map<string, BuiltPlanetEntry>();
  private readonly moons: BuiltMoonEntry[] = [];
  readonly bodyPositionsAu = new Map<string, AuVec3>();
  private readonly planetBeacons: PlanetBeaconLayer;
  private readonly opticalStars = new Map<string, PresetOpticalStar>();
  private readonly opticalPlanets = new Map<string, PresetOpticalPlanet>();
  private readonly opticalMoons: PresetOpticalMoon[] = [];
  private orbitBatch: THREE.LineSegments | null = null;
  private orbitsVisible = true;
  private lastPhysical = false;

  private readonly tmpAxisY = new THREE.Vector3(0, 1, 0);
  private readonly tmpPole = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpNext = new THREE.Vector3();
  private readonly tmpCam = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();

  constructor(
    parentGroup: THREE.Group,
    private readonly ctx: EngineContext,
    preset: StarSystemPresetV1,
  ) {
    this.preset = preset;
    this.root.name = `star-system-${preset.id}`;
    parentGroup.add(this.root);

    const visualMap = buildPresetVisualMap(preset);
    const spinRates = getPlanetSpinRates(preset, false);

    this.buildStars(visualMap);
    this.buildPlanets(visualMap, spinRates);
    this.buildMoons();
    this.planetBeacons = new PlanetBeaconLayer(this.root, Math.max(1, this.planets.size));
    this.rebuildOrbits(false);
  }

  get majorPlanetCount(): number {
    return this.planets.size;
  }

  get primaryStarTempK(): number {
    return this.preset.stars[0]?.tempK ?? 5772;
  }

  get primaryStarLinearRgb(): [number, number, number] {
    return kelvinToLinearRgb(this.primaryStarTempK);
  }

  /** Copies the primary star's current local position into `out` (supports barycentric binaries). */
  getPrimaryStarPosition(out: THREE.Vector3): boolean {
    const firstId = this.preset.stars[0]?.id;
    const entry = firstId ? this.stars.get(firstId) : undefined;
    if (!entry) return false;
    out.copy(entry.root.position);
    return true;
  }

  private buildStars(visualMap: Record<string, PlanetVisualConfig>): void {
    const { assets } = this.ctx;
    for (const s of this.preset.stars) {
      const vis = visualMap[s.id];
      const ovR = vis?.radius ?? s.visual.overviewRadius;
      const phR = s.radiusKm / ASTRO.AU_KM * this.preset.scaleLaw.physicalAuScale;

      const root = new THREE.Group();
      root.userData = { bodyId: s.id, baseRadius: ovR, radiusKm: s.radiusKm };
      this.root.add(root);

      const mat = this.ctx.createStarMaterial(s.tempK);
      if (mat instanceof THREE.ShaderMaterial) {
        mat.uniforms.uTime = { value: 0 };
      }
      const surface = new THREE.Mesh(assets.sphereHigh, mat);
      surface.scale.setScalar(ovR);
      surface.userData = { bodyId: s.id, baseRadius: ovR, radiusKm: s.radiusKm };
      root.add(surface);

      const coronaShell = this.ctx.createCoronaShell(s.tempK, ovR * 1.34);
      coronaShell.userData.coronaMult = 1.34;
      root.add(coronaShell);

      const coronaSprite = this.ctx.createCoronaSprite(s.tempK, ovR * 2.65, 0.48);
      root.add(coronaSprite);

      surface.add(createBatchedProminenceLoops(s.tempK, this.ctx.uGlobalTime, 5));

      const starEntry: BuiltStarEntry = {
        id: s.id,
        name: s.name,
        tempK: s.tempK,
        radiusKm: s.radiusKm,
        root,
        surface,
        coronaShell,
        coronaSprite,
        overviewRadius: ovR,
        physicalRadius: phR,
      };
      this.stars.set(s.id, starEntry);
      this.opticalStars.set(s.id, starEntry);

      this.targets.set(s.id, {
        object: root,
        flyDist: (physical) => {
          const r = physical ? phR : ovR;
          return physical ? r * 3.1 : r * 2.85;
        },
        bias: "default",
      });
    }
  }

  private buildPlanets(
    visualMap: Record<string, PlanetVisualConfig>,
    spinRates: Record<string, number>,
  ): void {
    const { assets } = this.ctx;
    for (const p of this.preset.planets) {
      if (p.category !== "major") continue;
      const vis = visualMap[p.id];
      const ovR = vis?.radius ?? p.visual.overviewRadius;
      const phR = p.radiusKm / ASTRO.AU_KM * this.preset.scaleLaw.physicalAuScale;
      const isStellarCompanion = p.radiusKm >= STELLAR_COMPANION_MIN_RADIUS_KM;

      const root = new THREE.Group();
      root.userData = { bodyId: p.id, baseRadius: ovR, radiusKm: p.radiusKm };
      this.root.add(root);

      const tiltPivot = new THREE.Group();
      if (vis) {
        this.tmpPole.set(...vis.poleDirectionScene).normalize();
        tiltPivot.quaternion.setFromUnitVectors(this.tmpAxisY, this.tmpPole);
      }
      root.add(tiltPivot);

      let mat: THREE.Material;
      let companionCoronaShell: THREE.Object3D | null = null;
      let companionCoronaSprite: THREE.Object3D | null = null;
      let atmoMesh: THREE.Mesh | null = null;

      if (isStellarCompanion) {
        // Secondary stellar companion (e.g. Alpha Centauri B, K1V ~5260 K)
        const companionTempK = 5260;
        mat = this.ctx.createStarMaterial(companionTempK);
        if (mat instanceof THREE.ShaderMaterial) {
          mat.uniforms.uTime = { value: 0 };
        }
        companionCoronaShell = this.ctx.createCoronaShell(companionTempK, ovR * 1.32);
        root.add(companionCoronaShell);
        companionCoronaSprite = this.ctx.createCoronaSprite(companionTempK, ovR * 2.35, 0.42);
        root.add(companionCoronaSprite);
        const compLight = new THREE.PointLight("#ffd096", 1.15, 0, 0.45);
        root.add(compLight);
      } else {
        const map = vis?.texFile ? assets.loadImageTexture(`./textures/${vis.texFile}`) : null;
        const normalMap = vis?.normalFile
          ? assets.loadImageTexture(`./textures/${vis.normalFile}`, false)
          : null;
        if (normalMap) {
          normalMap.wrapS = THREE.RepeatWrapping;
          normalMap.wrapT = THREE.ClampToEdgeWrapping;
        }
        mat = new THREE.MeshStandardMaterial({
          ...(map ? { map } : { color: new THREE.Color(p.color) }),
          roughness: vis?.roughness ?? p.visual.roughness,
          metalness: 0.04,
          ...(normalMap
            ? { normalMap, normalScale: new THREE.Vector2(0.55, 0.55) }
            : {
                bumpMap: vis?.isGas ? assets.gasBandBumpTex : assets.rockyBumpTex,
                bumpScale: vis?.isGas ? 0.009 : 0.02,
              }),
        });
      }

      const surface = new THREE.Mesh(assets.sphereHigh, mat);
      surface.scale.setScalar(ovR);
      surface.userData = { bodyId: p.id, baseRadius: ovR, radiusKm: p.radiusKm };
      tiltPivot.add(surface);

      if (!isStellarCompanion && vis?.atmo) {
        atmoMesh = new THREE.Mesh(
          assets.sphereMed,
          createAtmosphereRimMaterial(new THREE.Color(...vis.atmo.rgb), vis.atmo.intensity),
        );
        (atmoMesh.material as THREE.ShaderMaterial).side = THREE.FrontSide;
        atmoMesh.scale.setScalar(ovR * vis.atmo.radiusMult);
        root.add(atmoMesh);
      }

      this.planets.set(p.id, {
        preset: p,
        root,
        surface,
        atmoMesh,
        companionCoronaShell,
        companionCoronaSprite,
        isStellarCompanion,
        overviewRadius: ovR,
        physicalRadius: phR,
        spinRate: spinRates[p.id] ?? 1.0,
      });
      this.opticalPlanets.set(p.id, {
        id: p.id,
        color: p.color,
        root,
        companionCoronaSprite,
        isStellarCompanion,
        overviewRadius: ovR,
        physicalRadius: phR,
        radiusKm: p.radiusKm,
        semimajorAu: p.semimajorAu,
      });

      this.targets.set(p.id, {
        object: root,
        flyDist: (physical) => {
          const r = physical ? phR : ovR;
          return physical ? Math.max(0.02, r * 4.0) : Math.max(0.28, r * 4.2);
        },
        bias: "default",
      });
    }
  }

  private buildMoons(): void {
    const { assets } = this.ctx;
    for (const m of this.preset.moons) {
      const parent = this.planets.get(m.parentId);
      if (!parent) continue;
      const tex = assets.loadImageTexture(`./textures/${m.visual.texFile}`);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.9,
        metalness: 0.02,
      });
      const mesh = new THREE.Mesh(assets.sphereMed, mat);
      mesh.scale.setScalar(m.visual.radius);
      mesh.userData = { bodyId: m.id, baseRadius: m.visual.radius };
      parent.root.add(mesh);

      const keplerSpec: MoonKeplerSpec | null = m.kepler
        ? {
            id: m.id,
            parentId: m.parentId,
            periodDays: m.kepler.periodDays,
            inclinationDeg: m.kepler.inclinationDeg,
            raanDeg: m.kepler.raanDeg,
            ...(m.kepler.raanRateDegPerYr !== undefined
              ? { raanRateDegPerYr: m.kepler.raanRateDegPerYr }
              : {}),
            meanAnomalyJ2000Deg: m.kepler.meanAnomalyJ2000Deg,
          }
        : null;

      const physicalRadius = (MOON_RADII_KM[m.id] ?? 1000) / ASTRO.AU_KM * this.preset.scaleLaw.physicalAuScale;
      this.moons.push({ preset: m, keplerSpec, mesh, physicalRadius });
      this.opticalMoons.push({
        id: m.id,
        parentId: m.parentId,
        mesh,
        overviewRadius: m.visual.radius,
        physicalRadius,
        physicalAu: m.visual.physicalAu,
      });
      this.targets.set(m.id, {
        object: mesh,
        flyDist: (physical) => (physical ? 0.022 : 0.34),
        bias: "default",
      });
    }
  }

  private rebuildOrbits(physical: boolean): void {
    if (this.orbitBatch) {
      this.orbitBatch.geometry.dispose();
      (this.orbitBatch.material as THREE.Material).dispose();
      this.orbitBatch.removeFromParent();
      this.orbitBatch = null;
    }
    const trails = evaluateStarSystemTrails(this.preset, ORBIT_TRAIL_STEPS);
    if (trails.length === 0) return;

    const segsPerTrail = ORBIT_TRAIL_STEPS;
    const totalVerts = trails.length * segsPerTrail * 2;
    const positions = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);
    let cursor = 0;

    for (const tr of trails) {
      const pEntry = this.planets.get(tr.id);
      this.tmpColor.set(pEntry?.preset.color ?? "#8fb2d8");
      const r = this.tmpColor.r;
      const g = this.tmpColor.g;
      const b = this.tmpColor.b;
      for (let i = 0; i < segsPerTrail; i++) {
        const ptA = tr.points[i];
        const ptB = tr.points[i + 1];
        solarScalePoint(ptA.x, ptA.y, ptA.z, physical, this.tmpPos, this.preset);
        solarScalePoint(ptB.x, ptB.y, ptB.z, physical, this.tmpNext, this.preset);
        const o = cursor * 3;
        positions[o] = this.tmpPos.x;
        positions[o + 1] = this.tmpPos.y;
        positions[o + 2] = this.tmpPos.z;
        positions[o + 3] = this.tmpNext.x;
        positions[o + 4] = this.tmpNext.y;
        positions[o + 5] = this.tmpNext.z;
        colors[o] = r;
        colors[o + 1] = g;
        colors[o + 2] = b;
        colors[o + 3] = r;
        colors[o + 4] = g;
        colors[o + 5] = b;
        cursor += 2;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const batch = new THREE.LineSegments(geo, mat);
    batch.frustumCulled = false;
    batch.visible = this.orbitsVisible;
    this.root.add(batch);
    this.orbitBatch = batch;
  }

  setOrbitsVisible(visible: boolean): void {
    this.orbitsVisible = visible;
    if (this.orbitBatch) this.orbitBatch.visible = visible;
  }

  applyScale(physical: boolean): void {
    this.lastPhysical = physical;
    for (const st of this.stars.values()) {
      const r = physical ? st.physicalRadius : st.overviewRadius;
      st.root.scale.setScalar(1);
      st.surface.scale.setScalar(r);
      st.coronaShell.scale.setScalar(r * 1.34);
      st.coronaSprite.scale.setScalar(r * 2.65);
    }
    for (const pl of this.planets.values()) {
      const r = physical ? pl.physicalRadius : pl.overviewRadius;
      pl.root.scale.setScalar(1);
      pl.surface.scale.setScalar(r);
      if (pl.atmoMesh && pl.preset.visual.atmo) {
        pl.atmoMesh.scale.setScalar(r * pl.preset.visual.atmo.radiusMult);
      }
      if (pl.companionCoronaShell) pl.companionCoronaShell.scale.setScalar(r * 1.32);
      if (pl.companionCoronaSprite) pl.companionCoronaSprite.scale.setScalar(r * 2.35);
    }
    for (const m of this.moons) {
      m.mesh.visible = true;
       m.mesh.scale.setScalar(physical ? m.physicalRadius : m.preset.visual.radius);
    }
    this.rebuildOrbits(physical);
  }

  updatePositions(systemYears: number, physical: boolean): void {
    const dur = Math.max(0.01, this.preset.durationYears);
    const wrappedYears = ((systemYears % dur) + dur) % dur;
    const snap = evaluateStarSystemSnapshot(this.preset, wrappedYears);

    for (const b of snap.bodies) {
      recordBodyAu(this.bodyPositionsAu, b.id, b.position.x, b.position.y, b.position.z);
      const st = this.stars.get(b.id);
      if (st) {
        solarScalePoint(b.position.x, b.position.y, b.position.z, physical, st.root.position, this.preset);
        continue;
      }
      const pl = this.planets.get(b.id);
      if (pl) {
        solarScalePoint(b.position.x, b.position.y, b.position.z, physical, pl.root.position, this.preset);
      }
    }

    for (const m of this.moons) {
      const orbitR = physical ? m.preset.visual.physicalOrbitRadius : m.preset.visual.orbitRadius;
      if (m.keplerSpec) {
        const dir = majorMoonUnitDirectionEcl(m.keplerSpec, wrappedYears);
        m.mesh.position.set(dir.x * orbitR, dir.z * orbitR, -dir.y * orbitR);
      } else {
        const angle = wrappedYears * 12;
        m.mesh.position.set(Math.cos(angle) * orbitR, 0, -Math.sin(angle) * orbitR);
      }
    }
  }

  updateSpin(dt: number, systemYears: number, playing: boolean, speed: number): void {
    const spinRevsPerSec = speed <= 1 ? speed : 1 + Math.log1p(speed - 1) * 0.22;
    const spinStepRad = playing ? dt * spinRevsPerSec * Math.PI * 2 : 0;

    for (const st of this.stars.values()) {
      if (st.surface.material instanceof THREE.ShaderMaterial && st.surface.material.uniforms.uTime) {
        st.surface.material.uniforms.uTime.value = systemYears * 28.0 + 1.5;
      }
    }
    for (const pl of this.planets.values()) {
      if (pl.isStellarCompanion) {
        if (pl.surface.material instanceof THREE.ShaderMaterial && pl.surface.material.uniforms.uTime) {
          pl.surface.material.uniforms.uTime.value = systemYears * 22.0 + 3.1;
        }
      } else {
        pl.surface.rotation.y += spinStepRad * pl.spinRate;
      }
    }
  }

  updateOpticalScaling(
    cameraPos: THREE.Vector3,
    selectedBodyId: string,
    solarFramePreset: SolarFramePreset | null,
    physical: boolean,
    fovDeg = 44,
    viewportHeightPx = 1080,
    cameraViewDir?: THREE.Vector3 | null,
    viewportWidthPx?: number,
    isTransitioning = false,
    transitionTargetId: string | null = null,
  ): void {
    applyPresetOpticalScaling(
      {
        stars: this.opticalStars,
        planets: this.opticalPlanets,
        moons: this.opticalMoons,
        bodyPositionsAu: this.bodyPositionsAu,
        physicalAuScale: this.preset.scaleLaw.physicalAuScale,
        planetBeacons: this.planetBeacons,
        ctx: this.ctx,
      },
      cameraPos,
      selectedBodyId,
      solarFramePreset,
      physical,
      fovDeg,
      viewportHeightPx,
      cameraViewDir,
      viewportWidthPx,
      isTransitioning,
      transitionTargetId,
    );
  }

  getPickCandidates(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const st of this.stars.values()) out.push(st.surface);
    for (const pl of this.planets.values()) out.push(pl.surface);
    for (const m of this.moons) out.push(m.mesh);
    return out;
  }

  emitLabels(state: ObservatoryState, ctx: EngineContext, labelsOut: ScreenLabel[]): void {
    const ui = UI_STRINGS[state.locale];
    const selectedId = state.selectedSolarBody;
    const selTarget = this.targets.get(selectedId);
    let isCloseup = false;
    if (selTarget) {
      ctx.getCameraPosition(this.tmpCam);
      selTarget.object.getWorldPosition(this.tmpPos);
      const pl = this.planets.get(selectedId);
      const st = this.stars.get(selectedId);
      const r = pl
        ? (this.lastPhysical ? pl.physicalRadius : pl.overviewRadius)
        : st
          ? (this.lastPhysical ? st.physicalRadius : st.overviewRadius)
          : 0.14;
      isCloseup = this.tmpCam.distanceTo(this.tmpPos) < Math.max(0.45, r * 6.5);
    }

    for (const st of this.stars.values()) {
      if (isCloseup && selectedId !== st.id) continue;
      st.root.getWorldPosition(this.tmpPos);
      this.tmpPos.y += (this.lastPhysical ? st.physicalRadius : st.overviewRadius) * st.root.scale.y * 1.45;
      const scr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: `exo-${st.id}`,
        text: st.name,
        ...(selectedId === st.id ? { subtext: `${Math.round(st.tempK)} K` } : {}),
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === st.id,
      });
    }

    for (const pl of this.planets.values()) {
      if (isCloseup && selectedId !== pl.preset.id) continue;
      pl.root.getWorldPosition(this.tmpPos);
      this.tmpPos.y += (this.lastPhysical ? pl.physicalRadius : pl.overviewRadius) * pl.root.scale.y * 1.55;
      const scr = ctx.projectToScreen(this.tmpPos);
      const a = pl.preset.semimajorAu;
      labelsOut.push({
        id: `exo-${pl.preset.id}`,
        text: pl.preset.name,
        ...(selectedId === pl.preset.id
          ? { subtext: `${a < 0.1 ? a.toFixed(4) : a.toFixed(2)} ${ui.units.au}` }
          : {}),
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === pl.preset.id,
      });
    }
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.root);
    this.root.removeFromParent();
    this.stars.clear();
    this.planets.clear();
    this.moons.length = 0;
    this.opticalStars.clear();
    this.opticalPlanets.clear();
    this.opticalMoons.length = 0;
    this.bodyPositionsAu.clear();
    this.targets.clear();
    this.orbitBatch = null;
  }
}
