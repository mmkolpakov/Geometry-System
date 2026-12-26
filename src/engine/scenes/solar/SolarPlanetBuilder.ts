/**
 * Solar System planets, atmospheres, Saturn/Uranus rings, 15 major moons + Keplerian orbit lines,
 * Ceres, Asteroid & Kuiper instanced belts, and phase-faded heliocentric orbits.
 */

import * as THREE from "three";
import { getEarthCityLightsGainForYear, solarYearsToCalendarYear } from "../../../domain/epochLifecycle";
import { ASTRO } from "../../../domain/constants";
import {
  ceresPositionAu,
  earthMoonPositionAu,
  galileanMoonsAu,
  heliocentricKeplerPositionAu,
  majorMoonUnitDirectionEcl,
  MINOR_BODY_SPECS,
  plutoPositionAu,
  SYSTEM_BODIES,
  type MinorBodyKeplerSpec,
} from "../../../domain/systems";
import { createAtmosphereRimMaterial } from "../../shaders/factories";
import {
  EARTH_CLOUDS_FRAGMENT,
  EARTH_CLOUDS_VERTEX,
  SATURN_RING_FRAGMENT,
  SATURN_RING_VERTEX,
} from "../../shaders/planetAtmoRings";
import {
  EARTH_SURFACE_FRAGMENT,
  EARTH_SURFACE_VERTEX,
  PLANET_BESPOKE_FRAGMENT,
  PLANET_BESPOKE_VERTEX,
  SATURN_SURFACE_FRAGMENT,
  SATURN_SURFACE_VERTEX,
} from "../../shaders/planetSurface";
import { createBatchedProminenceLoops } from "../../prominenceBatch";
import { getPlanetSpinRates, SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";

const COMET_ORBIT_STEPS = 256;
const PLANET_SPIN_RATES: Readonly<Record<string, number>> = getPlanetSpinRates(
  SOLAR_SYSTEM_PRESET,
  false,
);
import {
  buildMoons as buildMoonsInModule,
  buildMoonOrbitBatch as buildMoonOrbitBatchInModule,
  writeMoonOrbitLoop as writeMoonOrbitLoopInModule,
  syncMoonOrbitBatch as syncMoonOrbitBatchInModule,
} from "./SolarMoonBuilder";
import {
  buildCometTailBatch as buildCometTailBatchInModule,
  syncCometTailBatch as syncCometTailBatchInModule,
  buildCeresAndBelts as buildCeresAndBeltsInModule,
  createBelt as createBeltInModule,
  layoutTrojans as layoutTrojansInModule,
  rebuildSolarOrbitBatch as rebuildSolarOrbitBatchInModule,
} from "./SolarBeltBuilder";
import {
  applySolarOpticalScaling,
  PlanetBeaconLayer,
  recordBodyAu,
  type AuVec3,
} from "./SolarOpticalScaling";
import type { SolarFramePreset } from "../../../state/observatoryStore";
import type { EngineContext } from "../../types";
import {
  getPlanetVisualRadius,
  PLANET_VISUALS,
  solarScalePoint,
  getPlanetPoleDirectionScene,
  type MoonVisualSpec,
  type TargetEntry,
} from "./solarConfig";

export class SolarPlanetBuilder {
  readonly planetRoots = new Map<string, THREE.Group>();
  private readonly planetTiltPivots = new Map<string, THREE.Group>();
  readonly planetSurfaces = new Map<string, THREE.Mesh>();
  readonly moonMeshes = new Map<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>();
  /**
   * Batched moon orbit loops: all 15 Kepler/ephemeris loops live in ONE `THREE.LineSegments`
   * (group space) instead of 15 per-moon `THREE.Line` draws. Per-moon loop points stay in
   * `moonOrbitLocal` (parent-local) and are re-offset by their parent root every position update.
   */
  private moonOrbitBatch: THREE.LineSegments | null = null;
  readonly moonOrbitSlots = new Map<string, number>();
  moonOrbitParents: (THREE.Object3D | null)[] = [];
  moonOrbitLocal = new Float32Array(0);
  readonly plutoRoot = new THREE.Group();
  plutoSurface: THREE.Mesh | null = null;
  ceresMesh: THREE.Mesh | null = null;
  readonly minorBodyMeshes = new Map<string, THREE.Mesh>();
  readonly cometGroups = new Map<
    string,
    {
      root: THREE.Group;
      ionTail: THREE.Mesh;
      dustTail: THREE.Mesh;
      coma: THREE.Sprite;
      spec: MinorBodyKeplerSpec;
    }
  >();

  private readonly group: THREE.Group;
  readonly ctx: EngineContext;
  private readonly targets: Map<string, TargetEntry>;
  readonly bodyPositionsAu = new Map<string, AuVec3>();
  readonly planetBeacons: PlanetBeaconLayer;

  private earthSurfaceMat: THREE.ShaderMaterial | null = null;
  private earthCloudsMat: THREE.ShaderMaterial | null = null;
  /** Pre-indexed list of planetary ShaderMaterials requiring per-frame uSunWorldPos sync (zero per-frame Map iterator GC). */
  private readonly sunSyncedMats: THREE.ShaderMaterial[] = [];
  private earthCloudsMesh: THREE.Mesh | null = null;
  private jupiterSurfaceMat: THREE.ShaderMaterial | null = null;
  private moonMats = new Map<string, THREE.ShaderMaterial>();
  private saturnSurfaceMat: THREE.ShaderMaterial | null = null;
  private saturnRingMat: THREE.ShaderMaterial | null = null;
  private saturnRingMesh: THREE.Mesh | null = null;
  private uranusRingMesh: THREE.Mesh | null = null;
  private tmpMoonWorld = new THREE.Vector3();
  private tmpParentWorld = new THREE.Vector3();
  private tmpBestShadowPos = new THREE.Vector3();

  private hildaBeltMesh: THREE.InstancedMesh | null = null;
  private trojanBeltMesh: THREE.InstancedMesh | null = null;
  hildaSeeds: { aAu: number; relAngle: number; yOff: number; scale: number }[] = [];
  trojanSeeds: { aAu: number; lAngleOffset: number; libAmp: number; libPhase: number; yOff: number; scale: number }[] = [];
  /** Batched heliocentric orbit trails: ONE `THREE.LineSegments` replaces 9 per-body draws. */
  private solarOrbitBatch: THREE.LineSegments | null = null;
  private readonly solarOrbitHeadIndex = new Map<string, number>();
  private solarOrbitHeads: THREE.Vector3[] = [];
  /** Batched comet orbit loops: ONE `THREE.LineSegments` replaces 4 per-comet draws. */
  private cometOrbitBatch: THREE.LineSegments | null = null;
  private cometOrbitsVisible = true;
  /** Instanced comet nuclei: ONE `InstancedMesh` replaces 4 per-comet nucleus draws. */
  private cometNuclei: THREE.InstancedMesh | null = null;
  /**
   * Batched comet ion + dust tails: 8 per-comet additive draws collapse into ONE mesh whose
   * vertices are re-baked from the per-comet tail transforms every ephemeris update.
   */
  cometTailBatch: THREE.Mesh | null = null;
  cometTailSlots: {
    carrier: THREE.Object3D;
    root: THREE.Object3D;
    templateIndex: number;
    vertStart: number;
  }[] = [];
  cometTailLayout: { templateIndex: number; vertStart: number; vertCount: number }[] = [];
  cometTailTemplates: {
    pos: Float32Array;
    nor: Float32Array;
    vertCount: number;
    color: THREE.Color;
    streak: number;
  }[] = [];
  readonly tmpTailMat = new THREE.Matrix4();
  readonly tmpTailMat2 = new THREE.Matrix4();
  readonly tmpTailNrm = new THREE.Matrix3();
  readonly tmpTailVec = new THREE.Vector3();
  readonly tmpTailOrigin = new THREE.Vector3(0, 0, 0);
  private orbitsVisible = true;
  private secondaryOrbitsVisible = true;
  private physicalScale = false;
  private readonly beltUniforms = {
    uDeltaYr: { value: 0 },
    uPhysical: { value: 0 },
    uScaleLaw: { value: new THREE.Vector4(
      SOLAR_SYSTEM_PRESET.scaleLaw.physicalAuScale,
      SOLAR_SYSTEM_PRESET.scaleLaw.overviewBase,
      SOLAR_SYSTEM_PRESET.scaleLaw.overviewLogCoeff,
      SOLAR_SYSTEM_PRESET.scaleLaw.overviewLogScale,
    ) },
  };
  private lastEclipseSolarYears = Number.NaN;
  private lastEclipsePhys: boolean | null = null;
  private lastJupAngle = 0;
  private prevSolarYears: number = ASTRO.SOLAR_DEFAULT_YEARS;
  private moonAccumYears: number = ASTRO.SOLAR_DEFAULT_YEARS;
  private marsMoonAccumYears: number = ASTRO.SOLAR_DEFAULT_YEARS;
  private outerMoonAccumYears: number = ASTRO.SOLAR_DEFAULT_YEARS;
  private lastMoonOrbitRebuildYr: number = ASTRO.SOLAR_DEFAULT_YEARS;
  private lastMarsMoonOrbitRebuildYr: number = ASTRO.SOLAR_DEFAULT_YEARS;
  private lastOuterMoonOrbitRebuildYr: number = ASTRO.SOLAR_DEFAULT_YEARS;
  private lastMoonOrbitPhysical: boolean | null = null;

  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private tmpNext = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpAxisY = new THREE.Vector3(0, 1, 0);
  private tmpRingNorm = new THREE.Vector3();
  private tmpRingQuat = new THREE.Quaternion();

  constructor(
    group: THREE.Group,
    ctx: EngineContext,
    targets: Map<string, TargetEntry>,
  ) {
    this.group = group;
    this.ctx = ctx;
    this.targets = targets;
    this.buildBodies();
    this.buildMoons();
    this.buildCeresAndBelts();
    this.planetBeacons = new PlanetBeaconLayer(this.group, SYSTEM_BODIES.solar.length + 1);
    recordBodyAu(this.bodyPositionsAu, "sun", 0, 0, 0);
    this.applyScaleAndRebuildOrbits(false);
  }

  private createBatchedProminenceLoops(count: number): THREE.Object3D {
    return createBatchedProminenceLoops(ASTRO.SOLAR_TEFF_K, this.ctx.uGlobalTime, count);
  }
  private buildMoons(): void { buildMoonsInModule(this); }
  buildMoonOrbitBatch(): void { buildMoonOrbitBatchInModule(this); }
  private writeMoonOrbitLoop(
    ms: MoonVisualSpec,
    radius: number,
    epochYr: number = ASTRO.SOLAR_DEFAULT_YEARS,
  ): void {
    writeMoonOrbitLoopInModule(this, ms, radius, epochYr);
  }
  private syncMoonOrbitBatch(): void { syncMoonOrbitBatchInModule(this); }
  buildCometTailBatch(ionGeo: THREE.BufferGeometry, dustGeo: THREE.BufferGeometry): boolean {
    return buildCometTailBatchInModule(this, ionGeo, dustGeo);
  }
  private syncCometTailBatch(): void { syncCometTailBatchInModule(this); }
  private buildCeresAndBelts(): void { buildCeresAndBeltsInModule(this); }
  private rebuildSolarOrbitBatch(physical: boolean): void { rebuildSolarOrbitBatchInModule(this, physical); }
  createBelt(template: THREE.BufferGeometry, count: number, roughness: number, metalness: number) {
    return createBeltInModule(this, template, count, roughness, metalness);
  }
  private layoutTrojans(physical: boolean, jupAngle: number, deltaYr = 0): void {
    layoutTrojansInModule(this, physical, jupAngle, deltaYr);
  }

  private buildBodies(): void {
    const { assets } = this.ctx;
    for (const body of SYSTEM_BODIES.solar) {
      const cfg = PLANET_VISUALS[body.id] ?? { radius: 0.14, obliquityRad: 0, roughness: 0.84 };
      const isStar = body.kind === "star";

      const root = new THREE.Group();
      root.userData = { bodyId: body.id, baseRadius: cfg.radius, radiusKm: body.radiusKm };
      this.group.add(root);
      this.planetRoots.set(body.id, root);

      const tiltPivot = new THREE.Group();
      tiltPivot.quaternion.setFromUnitVectors(
        this.tmpAxisY,
        getPlanetPoleDirectionScene(body.id),
      );
      tiltPivot.userData = { isTiltPivot: true };
      root.add(tiltPivot);
      this.planetTiltPivots.set(body.id, tiltPivot);

      let mat: THREE.Material;
      if (isStar) {
        mat = this.ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K);
      } else if (body.id === "earth") {
        const dayMap = assets.loadImageTexture("./textures/earth.webp");
        this.earthSurfaceMat = new THREE.ShaderMaterial({
          vertexShader: EARTH_SURFACE_VERTEX,
          fragmentShader: EARTH_SURFACE_FRAGMENT,
          uniforms: {
            uCityLightsGain: { value: 1.0 },
            uDayMap: { value: dayMap },
            uCloudMap: { value: assets.earthCloudsTex },
            uCityLightsMap: { value: assets.earthCityLightsTex },
            uAtmoTransLut: { value: assets.atmoLuts.transmittanceTex },
            uAtmoMsLut: { value: assets.atmoLuts.multiScatterTex },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uSunRadius: { value: PLANET_VISUALS.sun.radius },
            uMoonWorldPos: { value: new THREE.Vector3(999, 0, 0) },
            uMoonRadius: { value: 0 },
            uCloudOffset: { value: 0 },
            uTime: this.ctx.uGlobalTime,
          },
        });
        mat = this.earthSurfaceMat;
      } else if (body.id === "saturn") {
        const satMap = assets.loadImageTexture("./textures/saturn.webp");
        this.saturnSurfaceMat = new THREE.ShaderMaterial({
          vertexShader: SATURN_SURFACE_VERTEX,
          fragmentShader: SATURN_SURFACE_FRAGMENT,
          uniforms: {
            uMap: { value: satMap },
            uRingTex: { value: assets.saturnRingTex },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uPlanetCenter: { value: new THREE.Vector3() },
            uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
            uRingInnerR: { value: cfg.radius * 1.38 },
            uRingOuterR: { value: cfg.radius * 2.34 },
          },
        });
        mat = this.saturnSurfaceMat;
      } else if (
        body.id === "mercury" ||
        body.id === "mars" ||
        body.id === "venus" ||
        body.id === "jupiter" ||
        body.id === "uranus" ||
        body.id === "neptune"
      ) {
        const map = cfg.texFile
          ? assets.loadImageTexture(`./textures/${cfg.texFile}`)
          : body.id === "mercury"
            ? assets.mercuryTex
            : assets.uranusTex;
        const normalMap = cfg.normalFile
          ? assets.loadImageTexture(`./textures/${cfg.normalFile}`, false)
          : null;
        if (normalMap) {
          normalMap.wrapS = THREE.RepeatWrapping;
          normalMap.wrapT = THREE.ClampToEdgeWrapping;
        }
        const kindMap: Record<string, number> = {
          mars: 0,
          venus: 1,
          jupiter: 2,
          uranus: 3,
          neptune: 4,
          mercury: 5,
        };
        mat = new THREE.ShaderMaterial({
          vertexShader: PLANET_BESPOKE_VERTEX,
          fragmentShader: PLANET_BESPOKE_FRAGMENT,
          uniforms: {
            uMap: { value: map },
            uNormalMap: { value: normalMap ?? map },
            uHasNormalMap: { value: normalMap ? 1.0 : 0.0 },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uSunRadius: { value: PLANET_VISUALS.sun.radius },
            uShadowMoonPos: { value: new THREE.Vector3(999, 0, 0) },
            uShadowMoonRadius: { value: 0 },
            uTime: this.ctx.uGlobalTime,
            uPlanetKind: { value: kindMap[body.id] ?? 0 },
          },
        });
        if (body.id === "jupiter") {
          this.jupiterSurfaceMat = mat as THREE.ShaderMaterial;
        }
      } else {
        const map = cfg.texFile
          ? assets.loadImageTexture(`./textures/${cfg.texFile}`)
          : body.id === "mercury"
            ? assets.mercuryTex
            : assets.uranusTex;
        const normalMap = cfg.normalFile
          ? assets.loadImageTexture(`./textures/${cfg.normalFile}`, false)
          : null;
        mat = new THREE.MeshStandardMaterial({
          map,
          roughness: cfg.roughness,
          metalness: 0.04,
          ...(normalMap
            ? { normalMap, normalScale: new THREE.Vector2(0.55, 0.55) }
            : {
                bumpMap: cfg.isGas ? assets.gasBandBumpTex : assets.rockyBumpTex,
                bumpScale: cfg.isGas ? 0.008 : 0.018,
              }),
        });
      }

      const surfaceMesh = new THREE.Mesh(assets.sphereHigh, mat);
      surfaceMesh.scale.set(
        cfg.radius,
        body.id === "saturn" ? cfg.radius * 0.905 : cfg.radius,
        cfg.radius,
      );
      surfaceMesh.userData = { bodyId: body.id, baseRadius: cfg.radius, radiusKm: body.radiusKm };
      tiltPivot.add(surfaceMesh);
      this.planetSurfaces.set(body.id, surfaceMesh);

      if (isStar) {
        const coronaShell = this.ctx.createCoronaShell(ASTRO.SOLAR_TEFF_K, cfg.radius * 1.36);
        coronaShell.userData.coronaMult = 1.36;
        root.add(coronaShell);
        root.add(this.ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, cfg.radius * 3.5, 0.30));
        const anamorphicStreak = this.ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 1, 0.18);
        anamorphicStreak.scale.set(cfg.radius * 10.5, cfg.radius * 0.34, 1);
        (anamorphicStreak.material as THREE.SpriteMaterial).color.set("#ffd996");
        anamorphicStreak.userData.isAnamorphicFlare = true;
        root.add(anamorphicStreak);
        surfaceMesh.add(this.createBatchedProminenceLoops(7));
        if (mat instanceof THREE.ShaderMaterial) {
          mat.uniforms.uTime = { value: 0 };
        }
      } else if (cfg.atmo) {
        if (body.id === "earth") {
          this.earthCloudsMat = new THREE.ShaderMaterial({
            vertexShader: EARTH_CLOUDS_VERTEX,
            fragmentShader: EARTH_CLOUDS_FRAGMENT,
            uniforms: {
              uCloudMap: { value: assets.earthCloudsTex },
              uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
              uSunRadius: { value: PLANET_VISUALS.sun.radius },
              uMoonWorldPos: { value: new THREE.Vector3(999, 0, 0) },
              uMoonRadius: { value: 0 },
            },
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          this.earthCloudsMesh = new THREE.Mesh(assets.sphereHigh, this.earthCloudsMat);
          this.earthCloudsMesh.scale.setScalar(cfg.radius * 1.012);
          tiltPivot.add(this.earthCloudsMesh);
        }
        const rim = new THREE.Mesh(
          assets.sphereMed,
          createAtmosphereRimMaterial(
            new THREE.Color(...cfg.atmo.rgb),
            Math.min(1.85, cfg.atmo.intensity * 1.45),
          ),
        );
        (rim.material as THREE.ShaderMaterial).side = THREE.FrontSide;
        rim.scale.setScalar(cfg.radius * cfg.atmo.radiusMult);
        root.add(rim);
      }

      if (body.id === "saturn") {
        const rIn = cfg.radius * 1.32;
        const rOut = cfg.radius * 2.55;
        const ringGeo = new THREE.RingGeometry(rIn, rOut, 96);
        const pos = ringGeo.attributes.position as THREE.BufferAttribute;
        const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const r = Math.hypot(pos.getX(k), pos.getY(k));
          uv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        uv.needsUpdate = true;
        this.saturnRingMat = new THREE.ShaderMaterial({
          vertexShader: SATURN_RING_VERTEX,
          fragmentShader: SATURN_RING_FRAGMENT,
          uniforms: {
            uRingTex: { value: assets.saturnRingTex },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uPlanetCenter: { value: new THREE.Vector3() },
            uPlanetRadius: { value: cfg.radius },
          },
          side: THREE.DoubleSide,
          transparent: true,
        });
        this.saturnRingMesh = new THREE.Mesh(ringGeo, this.saturnRingMat);
        this.saturnRingMesh.rotation.set(Math.PI / 2, 0, 0);
        tiltPivot.add(this.saturnRingMesh);
      } else if (body.id === "uranus") {
        this.uranusRingMesh = new THREE.Mesh(
          new THREE.RingGeometry(cfg.radius * 1.48, cfg.radius * 1.64, 56),
          new THREE.MeshBasicMaterial({
            color: "#9bc6d6",
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.36,
          }),
        );
        this.uranusRingMesh.rotation.set(Math.PI / 2, 0, 0);
        tiltPivot.add(this.uranusRingMesh);
      }

      this.targets.set(body.id, {
        object: root,
        flyDist: (physical) => {
          const r = getPlanetVisualRadius(body.id, body.radiusKm, cfg.radius, physical);
          if (body.id === "sun") return physical ? r * 3.1 : r * 2.85;
          if (body.id === "jupiter") return physical ? Math.max(0.024, r * 3.2) : r * 3.15;
          if (body.id === "saturn") return physical ? r * 4.8 : r * 4.5;
          return physical ? Math.max(0.022, r * 3.8) : Math.max(0.28, cfg.radius * 4.2);
        },
        bias: "default",
      });
    }

    // Pluto (Hapke regolith + Tombaugh Regio N2 frost sheen + New Horizons blue haze)
    this.group.add(this.plutoRoot);
    this.plutoRoot.userData = { bodyId: "pluto", baseRadius: 0.08 };
    const plutoTex = assets.loadImageTexture("./textures/pluto.jpg");
    this.plutoSurface = new THREE.Mesh(
      assets.sphereMed,
      new THREE.ShaderMaterial({
        vertexShader: PLANET_BESPOKE_VERTEX,
        fragmentShader: PLANET_BESPOKE_FRAGMENT,
        uniforms: {
          uMap: { value: plutoTex },
          uNormalMap: { value: plutoTex },
          uHasNormalMap: { value: 0.0 },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
          uSunRadius: { value: PLANET_VISUALS.sun.radius },
          uShadowMoonPos: { value: new THREE.Vector3(999, 0, 0) },
          uShadowMoonRadius: { value: 0 },
          uTime: this.ctx.uGlobalTime,
          uPlanetKind: { value: 6.0 },
        },
      }),
    );
    this.plutoSurface.scale.setScalar(0.08);
    this.plutoSurface.userData = { bodyId: "pluto", baseRadius: 0.08 };
    this.plutoRoot.add(this.plutoSurface);
    this.planetSurfaces.set("pluto", this.plutoSurface);
    this.targets.set("pluto", {
      object: this.plutoRoot,
      flyDist: (physical) => (physical ? 0.032 : 0.48),
      bias: "pluto",
    });

    // Populate flat zero-GC array for floating-origin uSunWorldPos sync in updateLighting()
    this.sunSyncedMats.length = 0;
    for (const surf of this.planetSurfaces.values()) {
      if (surf.material instanceof THREE.ShaderMaterial && surf.material.uniforms.uSunWorldPos) {
        this.sunSyncedMats.push(surf.material);
      }
    }
    if (this.saturnRingMat?.uniforms.uSunWorldPos) {
      this.sunSyncedMats.push(this.saturnRingMat);
    }
  }

  getPlanetPhysicalScale(bodyId: string, physical: boolean): number {
    const surface = this.planetSurfaces.get(bodyId);
    const body = SYSTEM_BODIES.solar.find((b) => b.id === bodyId);
    const baseR = (surface?.userData.baseRadius as number) || PLANET_VISUALS[bodyId]?.radius || 0.14;
    if (!physical) return 1;
    return getPlanetVisualRadius(bodyId, body?.radiusKm, baseR, true) / baseR;
  }

  /**
   * Rebuilds every heliocentric orbit trail into ONE `THREE.LineSegments`.
   * Per-trail colour/opacity ride on vertex attributes and each trail's head position is a
   * `uHeads[i]` uniform entry, so the phase-faded look of `ORBIT_LINE_*` is preserved exactly
   * (same maths, same draw order) while collapsing 9 draws into 1.
   */
  applyScaleAndRebuildOrbits(physical: boolean): void {
    this.rebuildSolarOrbitBatch(physical);

    for (const body of SYSTEM_BODIES.solar) {
      const surface = this.planetSurfaces.get(body.id);
      const root = this.planetRoots.get(body.id);
      if (!surface || !root) continue;
      const baseR = (surface.userData.baseRadius as number) || 0.15;
      const propR = getPlanetVisualRadius(body.id, body.radiusKm, baseR, physical);
      surface.scale.set(
        propR,
        body.id === "saturn" ? propR * 0.905 : propR,
        propR,
      );
      root.scale.setScalar(1);

      const tiltPivot = this.planetTiltPivots.get(body.id);
      const children = tiltPivot ? [...root.children, ...tiltPivot.children] : root.children;
      for (const ch of children) {
        if (ch === surface || ch === tiltPivot) continue;
        if (ch instanceof THREE.Mesh && ch.material instanceof THREE.ShaderMaterial) {
          if (typeof ch.userData.coronaMult === "number") {
            ch.scale.setScalar(propR * ch.userData.coronaMult);
          } else if ("uIntensity" in ch.material.uniforms) {
            const cfg = PLANET_VISUALS[body.id];
            ch.scale.setScalar(propR * (cfg?.atmo?.radiusMult ?? 1.1));
          } else if ("uPlanetRadius" in ch.material.uniforms) {
            ch.scale.setScalar(propR / baseR);
            ch.material.uniforms.uPlanetRadius.value = propR;
          } else if ("uCloudMap" in ch.material.uniforms) {
            ch.scale.setScalar(propR * 1.012);
          } else if ("uTime" in ch.material.uniforms) {
            ch.scale.setScalar(propR * 1.38);
          }
        }
        if (ch instanceof THREE.Sprite) {
          if (ch.userData.isAnamorphicFlare) {
            ch.scale.set(propR * 10.5, propR * 0.34, 1);
          } else {
            ch.scale.setScalar(propR * 3.1);
          }
        }
      }

      if (body.id === "saturn" && this.saturnSurfaceMat) {
        this.saturnSurfaceMat.uniforms.uRingInnerR.value = propR * 1.38;
        this.saturnSurfaceMat.uniforms.uRingOuterR.value = propR * 2.34;
      }
      if (body.id === "uranus" && this.uranusRingMesh) {
        this.uranusRingMesh.scale.setScalar(propR / baseR);
      }
    }

    if (this.plutoSurface) {
      this.plutoRoot.scale.setScalar(1);
      this.plutoSurface.scale.setScalar(physical ? 0.0028 : 0.08);
    }
    if (this.ceresMesh) {
      this.ceresMesh.scale.setScalar(physical ? 0.0028 : 0.052);
    }
    for (const { mesh, spec } of this.moonMeshes.values()) {
      mesh.visible = true;
      mesh.scale.setScalar(physical ? spec.physicalRadius : spec.radius);
      const orbitR = physical ? spec.physicalOrbitRadius : spec.orbitRadius;
      const mEpoch =
        spec.id === "moon"
          ? this.moonAccumYears
          : spec.parentId === "mars"
            ? this.marsMoonAccumYears
            : this.outerMoonAccumYears;
      this.writeMoonOrbitLoop(spec, orbitR, mEpoch);
    }
    if (this.moonOrbitBatch) {
      this.moonOrbitBatch.visible = this.secondaryOrbitsVisible;
      this.syncMoonOrbitBatch();
    }

    if (this.solarOrbitBatch) this.solarOrbitBatch.visible = this.orbitsVisible;

    const pTmp = new THREE.Vector3();
    const cometBatch = this.cometOrbitBatch;
    let cometCursor = 0;
    for (const { root, spec } of this.cometGroups.values()) {
      root.scale.setScalar(physical ? 0.16 : 1.0);
      if (cometBatch) {
        const pts: THREE.Vector3[] = [];
        const cols: number[] = [];
        const periodYr = spec.periodDays / ASTRO.JULIAN_YEAR_DAYS;
        const e = Math.min(0.992, Math.max(0, spec.e));
        const m0Rad = (spec.m0Deg * Math.PI) / 180;
        // Uniform eccentric-anomaly sampling offset by m0Rad keeps max segment turn < 6.1° even at e = 0.973 (perihelion + aphelion)
        const steps = COMET_ORBIT_STEPS;
        for (let i = 0; i <= steps; i++) {
          const eccAnom = (i / steps) * Math.PI * 2;
          const meanAnom = eccAnom - e * Math.sin(eccAnom);
          const dtYr = ((meanAnom - m0Rad) / (Math.PI * 2)) * periodYr;
          const p = heliocentricKeplerPositionAu(spec, dtYr);
          pts.push(solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone());
          const periGlow = 0.26 + 0.74 * Math.pow(0.5 + 0.5 * Math.cos(eccAnom), 1.6);
          cols.push(
            0.30 * periGlow + 0.75 * Math.pow(periGlow, 3),
            0.78 * periGlow + 0.28 * Math.pow(periGlow, 3),
            1.05 * (0.38 + 0.62 * periGlow),
          );
        }
        const posAttr = cometBatch.geometry.getAttribute("position") as THREE.BufferAttribute;
        const colAttr = cometBatch.geometry.getAttribute("color") as THREE.BufferAttribute;
        const posArr = posAttr.array as Float32Array;
        const colArr = colAttr.array as Float32Array;
        for (let i = 0; i < steps; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const w = cometCursor * 3;
          posArr[w] = a.x;
          posArr[w + 1] = a.y;
          posArr[w + 2] = a.z;
          posArr[w + 3] = b.x;
          posArr[w + 4] = b.y;
          posArr[w + 5] = b.z;
          colArr[w] = cols[i * 3];
          colArr[w + 1] = cols[i * 3 + 1];
          colArr[w + 2] = cols[i * 3 + 2];
          colArr[w + 3] = cols[(i + 1) * 3];
          colArr[w + 4] = cols[(i + 1) * 3 + 1];
          colArr[w + 5] = cols[(i + 1) * 3 + 2];
          cometCursor += 2;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
      }
    }
    if (cometBatch) cometBatch.visible = this.cometOrbitsVisible;
    for (const m of this.minorBodyMeshes.values()) {
      m.scale.setScalar(physical ? 0.0022 : 0.035);
    }

    this.physicalScale = physical;
    this.beltUniforms.uPhysical.value = physical ? 1 : 0;
    this.layoutTrojans(physical, 0);
    if (this.trojanBeltMesh) this.trojanBeltMesh.rotation.y = this.lastJupAngle;
    if (this.hildaBeltMesh) this.hildaBeltMesh.rotation.y = this.lastJupAngle;
  }

  setOrbitsVisible(visible: boolean, showSecondary = visible, showCometOrbits = showSecondary): void {
    this.orbitsVisible = visible;
    this.secondaryOrbitsVisible = visible && showSecondary;
    this.cometOrbitsVisible = visible && showCometOrbits;
    if (this.solarOrbitBatch) this.solarOrbitBatch.visible = visible;
    if (this.moonOrbitBatch) this.moonOrbitBatch.visible = this.secondaryOrbitsVisible;
    if (this.cometOrbitBatch) this.cometOrbitBatch.visible = this.cometOrbitsVisible;
  }

  updatePositions(
    snapBodies: readonly { id: string; position: { x: number; y: number; z: number } }[],
    solarYears: number,
    physical: boolean,
    solarSpeed = 12,
  ): void {
    for (const b of snapBodies) {
      recordBodyAu(this.bodyPositionsAu, b.id, b.position.x, b.position.y, b.position.z);
      const root = this.planetRoots.get(b.id);
      if (!root) continue;
      solarScalePoint(b.position.x, b.position.y, b.position.z, physical, root.position);
      const headIdx = this.solarOrbitHeadIndex.get(b.id);
      if (headIdx !== undefined) this.solarOrbitHeads[headIdx]?.copy(root.position);
    }

    const pp = plutoPositionAu(solarYears);
    recordBodyAu(this.bodyPositionsAu, "pluto", pp.x, pp.y, pp.z);
    solarScalePoint(pp.x, pp.y, pp.z, physical, this.plutoRoot.position);
    const plutoHeadIdx = this.solarOrbitHeadIndex.get("pluto");
    if (plutoHeadIdx !== undefined) this.solarOrbitHeads[plutoHeadIdx]?.copy(this.plutoRoot.position);
    if (this.solarOrbitBatch) {
      (this.solarOrbitBatch.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
    }

    if (this.ceresMesh) {
      const cp = ceresPositionAu(solarYears);
      recordBodyAu(this.bodyPositionsAu, "ceres", cp.x, cp.y, cp.z);
      solarScalePoint(cp.x, cp.y, cp.z, physical, this.ceresMesh.position);
    }
    for (const spec of MINOR_BODY_SPECS) {
      const m = this.minorBodyMeshes.get(spec.id);
      if (m) {
        const p = heliocentricKeplerPositionAu(spec, solarYears);
        recordBodyAu(this.bodyPositionsAu, spec.id, p.x, p.y, p.z);
        solarScalePoint(p.x, p.y, p.z, physical, m.position);
      }
    }
    for (const { root, ionTail, dustTail, coma, spec } of this.cometGroups.values()) {
      const pAu = heliocentricKeplerPositionAu(spec, solarYears);
      const rAu = Math.hypot(pAu.x, pAu.y, pAu.z);
      solarScalePoint(pAu.x, pAu.y, pAu.z, physical, root.position);
      const outgas = THREE.MathUtils.clamp(Math.pow(1.15 / Math.max(0.42, rAu), 1.8), 0.04, 1.0);
      const tailLen = THREE.MathUtils.clamp(0.08 + outgas * 0.36, 0.07, 0.46);
      this.tmpDir.copy(root.position).normalize();
      ionTail.quaternion.setFromUnitVectors(this.tmpAxisY, this.tmpDir);
      ionTail.scale.set(0.85 + outgas * 0.25, tailLen, 0.85 + outgas * 0.25);
      ionTail.userData.tailOpacity = 0.04 + outgas * 0.16;
      if (ionTail.material instanceof THREE.ShaderMaterial) {
        ionTail.material.uniforms.uOpacity.value = 0.04 + outgas * 0.16;
      }
      const pNextAu = heliocentricKeplerPositionAu(spec, solarYears + 0.006);
      solarScalePoint(pNextAu.x, pNextAu.y, pNextAu.z, physical, this.tmpNext);
      this.tmpNext.sub(root.position).normalize();
      this.tmpDir.addScaledVector(this.tmpNext, -0.38).normalize();
      dustTail.quaternion.setFromUnitVectors(this.tmpAxisY, this.tmpDir);
      dustTail.scale.set(0.9 + outgas * 0.3, tailLen * 0.82, 0.9 + outgas * 0.3);
      dustTail.userData.tailOpacity = 0.03 + outgas * 0.11;
      if (dustTail.material instanceof THREE.ShaderMaterial) {
        dustTail.material.uniforms.uOpacity.value = 0.03 + outgas * 0.11;
      }
      coma.scale.setScalar(0.06 + outgas * 0.05);
      coma.material.opacity = Math.min(0.42, Math.max(0.14, 0.14 + outgas * 0.28));
    }
    if (this.cometNuclei) {
      const d = this.dummy;
      let nIdx = 0;
      for (const { root } of this.cometGroups.values()) {
        d.position.copy(root.position);
        d.rotation.set(0, 0, 0);
        d.scale.setScalar(0.012 * root.scale.x);
        d.updateMatrix();
        this.cometNuclei.setMatrixAt(nIdx++, d.matrix);
      }
      this.cometNuclei.instanceMatrix.needsUpdate = true;
      // Keep InstancedMesh raycast bounds fresh (instances move every ephemeris update)
      this.cometNuclei.computeBoundingSphere();
    }
    this.syncCometTailBatch();

    const jupRoot = this.planetRoots.get("jupiter");
    if (jupRoot) {
      this.lastJupAngle = Math.atan2(-jupRoot.position.z, jupRoot.position.x);
    }

    const deltaYr = solarYears - ASTRO.SOLAR_DEFAULT_YEARS;
    const stepYr = solarYears - this.prevSolarYears;
    this.prevSolarYears = solarYears;
    const mScale = solarSpeed <= 12 ? 1 : Math.min(1, 0.25 * (12 / Math.max(12, solarSpeed)));
    const mrScale = solarSpeed <= 12 ? 1 : Math.min(1, 0.08 * (12 / Math.max(12, solarSpeed)));
    const oScale = solarSpeed <= 12 ? 1 : Math.min(1, 0.28 * (12 / Math.max(12, solarSpeed)));

    // Snap moons to exact astronomical ephemeris on reset, era switch, or epoch scrub (|stepYr| > 0.25 yr)
    if (Math.abs(deltaYr) < 1e-5 || Math.abs(stepYr) > 0.25) {
      this.moonAccumYears = solarYears;
      this.marsMoonAccumYears = solarYears;
      this.outerMoonAccumYears = solarYears;
    } else {
      this.moonAccumYears += stepYr * mScale;
      this.marsMoonAccumYears += stepYr * mrScale;
      this.outerMoonAccumYears += stepYr * oScale;
    }
    const moonYears = this.moonAccumYears;
    const marsMoonYears = this.marsMoonAccumYears;
    const outerMoonYears = this.outerMoonAccumYears;

    // Keep ephemeris & precessing Kepler moon orbit rings synced across nodal precession & physical scale switches.
    const forceMoonOrbitRebuild = Math.abs(stepYr) > 0.25;
    const physicalMoonOrbitChange = this.lastMoonOrbitPhysical !== physical;
    const rebuildEarthMoon =
      physicalMoonOrbitChange ||
      forceMoonOrbitRebuild ||
      Math.abs(moonYears - this.lastMoonOrbitRebuildYr) > 0.08;
    const rebuildMarsMoons =
      physicalMoonOrbitChange ||
      forceMoonOrbitRebuild ||
      Math.abs(marsMoonYears - this.lastMarsMoonOrbitRebuildYr) > 0.015;
    const rebuildOuterMoons =
      physicalMoonOrbitChange ||
      forceMoonOrbitRebuild ||
      Math.abs(outerMoonYears - this.lastOuterMoonOrbitRebuildYr) > 0.45;
    if (rebuildEarthMoon || rebuildMarsMoons || rebuildOuterMoons) {
      this.lastMoonOrbitPhysical = physical;
      if (rebuildEarthMoon) this.lastMoonOrbitRebuildYr = moonYears;
      if (rebuildMarsMoons) this.lastMarsMoonOrbitRebuildYr = marsMoonYears;
      if (rebuildOuterMoons) this.lastOuterMoonOrbitRebuildYr = outerMoonYears;
      for (const mId of [
        "moon",
        "io",
        "europa",
        "ganymede",
        "callisto",
        "phobos",
        "deimos",
        "iapetus",
        "triton",
      ] as const) {
        const entry = this.moonMeshes.get(mId);
        const shouldRebuild =
          mId === "moon"
            ? rebuildEarthMoon
            : mId === "phobos" || mId === "deimos"
              ? rebuildMarsMoons
              : rebuildOuterMoons;
        if (entry && shouldRebuild) {
          const orbR = physical ? entry.spec.physicalOrbitRadius : entry.spec.orbitRadius;
          const mEpoch =
            mId === "moon"
              ? moonYears
              : mId === "phobos" || mId === "deimos"
                ? marsMoonYears
                : outerMoonYears;
          this.writeMoonOrbitLoop(entry.spec, orbR, mEpoch);
        }
      }
    }

    const earthMoonAu = earthMoonPositionAu(moonYears);
    const gmAu = galileanMoonsAu(outerMoonYears);
    for (const { mesh, spec } of this.moonMeshes.values()) {
      const r = physical ? spec.physicalOrbitRadius : spec.orbitRadius;
      if (spec.id === "moon") {
        const mLen = Math.hypot(earthMoonAu.x, earthMoonAu.y, earthMoonAu.z) || 1;
        mesh.position.set(
          (earthMoonAu.x / mLen) * r,
          (earthMoonAu.z / mLen) * r,
          (-earthMoonAu.y / mLen) * r,
        );
      } else if (spec.id === "io" || spec.id === "europa" || spec.id === "ganymede" || spec.id === "callisto") {
        const gv = gmAu[spec.id];
        const gLen = Math.hypot(gv.x, gv.y, gv.z) || 1;
        mesh.position.set((gv.x / gLen) * r, (gv.z / gLen) * r, (-gv.y / gLen) * r);
      } else if (spec.keplerSpec) {
        const mYr = spec.parentId === "mars" ? marsMoonYears : outerMoonYears;
        const dir = majorMoonUnitDirectionEcl(spec.keplerSpec, mYr);
        mesh.position.set(dir.x * r, dir.z * r, -dir.y * r);
      }
      const lockOffset = spec.id === "phobos" || spec.id === "deimos" ? -Math.PI / 2 : 0;
      mesh.rotation.y = Math.atan2(-mesh.position.x, -mesh.position.z) + lockOffset;
    }
    // Parents moved this frame: re-offset the batched moon loops (single upload, 1 draw call)
    this.syncMoonOrbitBatch();
  }

  updateSpinAndUniforms(
    dt: number,
    solarYears: number,
    playing: boolean,
    speed: number,
  ): void {
    // At speed <= 1 (1 Earth day/s), Earth completes literally 2*PI rad (1 full rotation) per second
    if (this.earthSurfaceMat) {
      this.earthSurfaceMat.uniforms.uCityLightsGain.value = getEarthCityLightsGainForYear(solarYearsToCalendarYear(solarYears));
    }
    const spinRevsPerSec = speed <= 1 ? speed : 1 + Math.log1p(speed - 1) * 0.22;
    const spinStepRad = playing ? dt * spinRevsPerSec * Math.PI * 2 : 0;
    for (const [id, surface] of this.planetSurfaces.entries()) {
      if (id === "sun") {
        if (surface.material instanceof THREE.ShaderMaterial) {
          // Drive solar photosphere convection from simulation elapsed days (~25.38-day Carrington spin)
          surface.material.uniforms.uTime.value =
            (solarYears - ASTRO.SOLAR_DEFAULT_YEARS) * 28.0 + 1.5;
        }
      } else {
        surface.rotation.y += spinStepRad * (PLANET_SPIN_RATES[id] ?? 1.0);
      }
    }
    if (this.earthCloudsMesh) {
      this.earthCloudsMesh.rotation.y += spinStepRad * 1.06;
      if (this.earthSurfaceMat) {
        const surf = this.planetSurfaces.get("earth");
        this.earthSurfaceMat.uniforms.uCloudOffset.value =
          (this.earthCloudsMesh.rotation.y - (surf?.rotation.y ?? 0)) / (Math.PI * 2);
      }
    }
    if (this.ceresMesh) this.ceresMesh.rotation.y += spinStepRad * 0.08;
    for (const mesh of this.minorBodyMeshes.values()) {
      mesh.rotation.y += spinStepRad * 0.06;
    }

    const physNow = this.physicalScale;
    const eclipseDirty =
      this.lastEclipsePhys !== physNow ||
      Math.abs(solarYears - this.lastEclipseSolarYears) > 1e-7;
    if (eclipseDirty) {
      this.lastEclipseSolarYears = solarYears;
      this.lastEclipsePhys = physNow;
      const saturnRoot = this.planetRoots.get("saturn");
      if (saturnRoot && this.saturnSurfaceMat && this.saturnRingMat && this.saturnRingMesh) {
        saturnRoot.getWorldPosition(this.tmpPos);
        this.saturnSurfaceMat.uniforms.uPlanetCenter.value.copy(this.tmpPos);
        this.saturnRingMat.uniforms.uPlanetCenter.value.copy(this.tmpPos);
        this.saturnRingMesh.getWorldQuaternion(this.tmpRingQuat);
        this.tmpRingNorm.set(0, 0, 1).applyQuaternion(this.tmpRingQuat).normalize();
        this.saturnSurfaceMat.uniforms.uRingNormal.value.copy(this.tmpRingNorm);
      }

      // Update analytical eclipse shadows & Lambert-phase planetshine for Earth, Moon, and Galilean system
      const sunR = physNow ? 0.068 : PLANET_VISUALS.sun.radius;
      const sunRoot = this.planetRoots.get("sun");
      if (sunRoot) sunRoot.getWorldPosition(this.tmpNext);
      else this.tmpNext.set(0, 0, 0);

      // Keep every custom planetary shader synced with world-space Sun position (floating-origin & barycenter safe, zero GC)
      for (let i = 0; i < this.sunSyncedMats.length; i++) {
        const sMat = this.sunSyncedMats[i];
        (sMat.uniforms.uSunWorldPos.value as THREE.Vector3).copy(this.tmpNext);
        if (sMat.uniforms.uSunRadius) {
          sMat.uniforms.uSunRadius.value = sunR;
        }
      }

      // Moon eclipses & planetshine
      for (const [mId, { mesh, spec }] of this.moonMeshes.entries()) {
      const mMat = this.moonMats.get(mId);
      if (!mMat) continue;
      const parentObj = spec.parentId === "pluto" ? this.plutoRoot : this.planetRoots.get(spec.parentId);
      if (!parentObj) continue;
      parentObj.getWorldPosition(this.tmpParentWorld);
      const pSurf =
        spec.parentId === "pluto" ? this.plutoSurface : this.planetSurfaces.get(spec.parentId);
      const pRadius = pSurf ? pSurf.scale.x : 0.14;
      mMat.uniforms.uSunWorldPos.value.copy(this.tmpNext);
      mMat.uniforms.uSunRadius.value = sunR;
      mMat.uniforms.uOccluderPos.value.copy(this.tmpParentWorld);
      mMat.uniforms.uOccluderRadius.value = mId === "moon" && !physNow
        ? Math.min(pRadius, spec.orbitRadius * 0.032)
        : pRadius;
      if (mId === "moon" && this.earthSurfaceMat) {
        mesh.getWorldPosition(this.tmpMoonWorld);
        this.earthSurfaceMat.uniforms.uSunWorldPos.value.copy(this.tmpNext);
        this.earthSurfaceMat.uniforms.uSunRadius.value = sunR;
        this.earthSurfaceMat.uniforms.uMoonWorldPos.value.copy(this.tmpMoonWorld);
        this.earthSurfaceMat.uniforms.uMoonRadius.value = mesh.scale.x;
        if (this.earthCloudsMat) {
          this.earthCloudsMat.uniforms.uSunWorldPos.value.copy(this.tmpNext);
          this.earthCloudsMat.uniforms.uSunRadius.value = sunR;
          this.earthCloudsMat.uniforms.uMoonWorldPos.value.copy(this.tmpMoonWorld);
          this.earthCloudsMat.uniforms.uMoonRadius.value = mesh.scale.x;
        }
      }
    }

    // Jupiter transit shadow from closest sunlit Galilean moon
    const jupRoot = this.planetRoots.get("jupiter");
    if (jupRoot && this.jupiterSurfaceMat) {
      jupRoot.getWorldPosition(this.tmpParentWorld);
      let bestCos = -1;
      let bestR = 0;
      this.tmpDir.copy(this.tmpNext).sub(this.tmpParentWorld).normalize();
      for (const gId of ["io", "europa", "ganymede", "callisto"] as const) {
        const entry = this.moonMeshes.get(gId);
        if (!entry) continue;
        entry.mesh.getWorldPosition(this.tmpMoonWorld);
        this.tmpPos.copy(this.tmpMoonWorld).sub(this.tmpParentWorld);
        const d = this.tmpPos.length();
        if (d < 1e-5) continue;
        const c = this.tmpPos.dot(this.tmpDir) / d;
        if (c > bestCos) {
          bestCos = c;
          bestR = entry.mesh.scale.x;
          this.tmpBestShadowPos.copy(this.tmpMoonWorld);
        }
      }
      this.jupiterSurfaceMat.uniforms.uSunWorldPos.value.copy(this.tmpNext);
      this.jupiterSurfaceMat.uniforms.uSunRadius.value = sunR;
        if (bestCos > 0.5) {
          this.jupiterSurfaceMat.uniforms.uShadowMoonPos.value.copy(this.tmpBestShadowPos);
          this.jupiterSurfaceMat.uniforms.uShadowMoonRadius.value = bestR;
        } else {
          this.jupiterSurfaceMat.uniforms.uShadowMoonRadius.value = 0;
        }
      }
    }

    // O(1) Trojan & Hilda co-rotation with Jupiter (zero per-frame matrix rebuilds)
    if (this.trojanBeltMesh) this.trojanBeltMesh.rotation.y = this.lastJupAngle;
    if (this.hildaBeltMesh) this.hildaBeltMesh.rotation.y = this.lastJupAngle;

    const deltaYr = solarYears - ASTRO.SOLAR_DEFAULT_YEARS;
    this.beltUniforms.uDeltaYr.value = deltaYr;
    this.beltUniforms.uPhysical.value = physNow ? 1 : 0;
  }

  syncSaturnRingOpticalUniforms(scaleFactor: number, propR: number): void {
    const effR = propR * scaleFactor;
    if (this.saturnSurfaceMat) {
      this.saturnSurfaceMat.uniforms.uRingInnerR.value = effR * 1.38;
      this.saturnSurfaceMat.uniforms.uRingOuterR.value = effR * 2.34;
    }
    if (this.saturnRingMat) this.saturnRingMat.uniforms.uPlanetRadius.value = effR;
  }
  syncMoonOrbitBatchPublic(): void { this.syncMoonOrbitBatch(); }
  updateOpticalScaling(
    cameraPos: THREE.Vector3,
    selectedBodyId: string,
    solarFramePreset: SolarFramePreset | null,
    physical: boolean,
    fovDeg = 44,
    viewportHeightPx = 1080,
  ): void {
    applySolarOpticalScaling(this, cameraPos, selectedBodyId, solarFramePreset, physical, fovDeg, viewportHeightPx);
  }

  getPickCandidates(): THREE.Object3D[] {
    return [
      ...Array.from(this.planetSurfaces.values()),
      ...(this.plutoSurface ? [this.plutoSurface] : []),
      ...(this.ceresMesh ? [this.ceresMesh] : []),
      ...Array.from(this.minorBodyMeshes.values()),
      ...Array.from(this.cometGroups.values()).map((c) => c.root),
      ...(this.cometNuclei ? [this.cometNuclei] : []),
      ...Array.from(this.moonMeshes.values()).map((m) => m.mesh),
    ];
  }
}
