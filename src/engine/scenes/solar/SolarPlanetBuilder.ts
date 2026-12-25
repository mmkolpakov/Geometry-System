/**
 * Solar System planets, atmospheres, Saturn/Uranus rings, 15 major moons + Keplerian orbit lines,
 * Ceres, Asteroid & Kuiper instanced belts, and phase-faded heliocentric orbits.
 */

import * as THREE from "three";
import { getEarthCityLightsGainForYear, solarYearsToCalendarYear } from "../../../domain/epochLifecycle";
import { ASTRO } from "../../../domain/constants";
import { hashIndex } from "../../../domain/random";
import {
  ceresPositionAu,
  COMET_SPECS,
  earthMoonPositionAu,
  galileanMoonsAu,
  heliocentricKeplerPositionAu,
  HILDA_SEMI_MAJOR_AU,
  majorMoonUnitDirectionEcl,
  MINOR_BODY_SPECS,
  plutoPositionAu,
  PLUTINO_SEMI_MAJOR_AU,
  plutoTrailAu,
  sampleMainBeltSemiMajorAu,
  SYSTEM_BODIES,
  systemTrails,
  type MinorBodyKeplerSpec,
} from "../../../domain/systems";
import { createAtmosphereRimMaterial } from "../../shaders/factories";
import {
  COMET_TAIL_FRAGMENT,
  COMET_TAIL_VERTEX,
  EARTH_CLOUDS_FRAGMENT,
  EARTH_CLOUDS_VERTEX,
  EARTH_SURFACE_FRAGMENT,
  EARTH_SURFACE_VERTEX,
  MOON_SURFACE_FRAGMENT,
  MOON_SURFACE_VERTEX,
  PLANET_BESPOKE_FRAGMENT,
  PLANET_BESPOKE_VERTEX,
  SATURN_RING_FRAGMENT,
  SATURN_RING_VERTEX,
  SATURN_SURFACE_FRAGMENT,
  SATURN_SURFACE_VERTEX,
} from "../../shaders/planet";
import { GLSL_SAFE_MATH } from "../../shaders/common";
import { createBatchedProminenceLoops } from "../../prominenceBatch";
import { getPlanetSpinRates, SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";

const MOON_ORBIT_SEGS = 128;
const COMET_ORBIT_STEPS = 256;
const PLANET_SPIN_RATES: Readonly<Record<string, number>> = getPlanetSpinRates(
  SOLAR_SYSTEM_PRESET,
  false,
);
import type { EngineContext } from "../../types";
import {
  getPlanetVisualRadius,
  MAJOR_MOONS,
  PLANET_VISUALS,
  solarScalePoint,
  solarScaleRadius,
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
  private readonly moonOrbitSlots = new Map<string, number>();
  private moonOrbitParents: (THREE.Object3D | null)[] = [];
  private moonOrbitLocal = new Float32Array(0);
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
  private readonly ctx: EngineContext;
  private readonly targets: Map<string, TargetEntry>;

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

  private asteroidBeltMesh: THREE.InstancedMesh | null = null;
  private hildaBeltMesh: THREE.InstancedMesh | null = null;
  private trojanBeltMesh: THREE.InstancedMesh | null = null;
  private kuiperBeltMesh: THREE.InstancedMesh | null = null;
  private asteroidSeeds: { aAu: number; e: number; incRad: number; nodeRad: number; argPeriRad: number; angle: number; scale: number; omega: number }[] = [];
  private hildaSeeds: { aAu: number; relAngle: number; yOff: number; scale: number }[] = [];
  private trojanSeeds: { aAu: number; lAngleOffset: number; libAmp: number; libPhase: number; yOff: number; scale: number }[] = [];
  private kuiperSeeds: { aAu: number; e: number; incRad: number; nodeRad: number; argPeriRad: number; angle: number; scale: number; omega: number }[] = [];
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
  private cometTailBatch: THREE.Mesh | null = null;
  private cometTailSlots: {
    carrier: THREE.Object3D;
    root: THREE.Object3D;
    templateIndex: number;
    vertStart: number;
  }[] = [];
  private cometTailLayout: { templateIndex: number; vertStart: number; vertCount: number }[] = [];
  private cometTailTemplates: {
    pos: Float32Array;
    nor: Float32Array;
    vertCount: number;
    color: THREE.Color;
    streak: number;
  }[] = [];
  private readonly tmpTailMat = new THREE.Matrix4();
  private readonly tmpTailMat2 = new THREE.Matrix4();
  private readonly tmpTailNrm = new THREE.Matrix3();
  private readonly tmpTailVec = new THREE.Vector3();
  private readonly tmpTailOrigin = new THREE.Vector3(0, 0, 0);
  private orbitsVisible = true;
  private secondaryOrbitsVisible = true;
  private lastDeltaYr = Number.NaN;
  private lastBeltLayoutMs = 0;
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
    this.applyScaleAndRebuildOrbits(false);
  }

  private createBatchedProminenceLoops(count: number): THREE.Object3D {
    return createBatchedProminenceLoops(ASTRO.SOLAR_TEFF_K, this.ctx.uGlobalTime, count);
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
        const coronaShell = this.ctx.createCoronaShell(ASTRO.SOLAR_TEFF_K, cfg.radius * 1.92);
        coronaShell.userData.coronaMult = 1.92;
        root.add(coronaShell);
        root.add(this.ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, cfg.radius * 3.1, 0.24));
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

  private buildMoons(): void {
    const { assets } = this.ctx;
    const potatoGeo = new THREE.IcosahedronGeometry(1, 2);
    const pAttr = potatoGeo.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < pAttr.count; k++) {
      const x = pAttr.getX(k);
      const y = pAttr.getY(k);
      const z = pAttr.getZ(k);
      const ridge =
        1 +
        0.18 * Math.sin(x * 3.1 + y * 2.4) +
        0.12 * Math.cos(z * 4.2 - x * 1.8);
      pAttr.setXYZ(k, x * 1.32 * ridge, y * 0.84 * ridge, z * 0.96 * ridge);
    }
    potatoGeo.computeVertexNormals();

    for (const ms of MAJOR_MOONS) {
      const parentRoot =
        ms.parentId === "pluto"
          ? this.plutoRoot
          : this.planetRoots.get(ms.parentId);
      if (!parentRoot) continue;
      const mTex = assets.loadImageTexture(`./textures/${ms.texFile}`);
      const mNorm = ms.normalFile
        ? assets.loadImageTexture(`./textures/${ms.normalFile}`, false)
        : null;
      const isPotato = ms.id === "phobos" || ms.id === "deimos";
      const shineColor =
        ms.parentId === "earth"
          ? new THREE.Color(0.28, 0.50, 0.88)
          : ms.parentId === "jupiter"
            ? new THREE.Color(0.72, 0.56, 0.38)
            : ms.parentId === "saturn"
              ? new THREE.Color(0.78, 0.66, 0.44)
              : ms.parentId === "uranus"
                ? new THREE.Color(0.42, 0.72, 0.78)
                : ms.parentId === "neptune"
                  ? new THREE.Color(0.28, 0.48, 0.86)
                  : new THREE.Color(0.50, 0.46, 0.44);
      const shineStrength =
        ms.parentId === "earth" ? 0.32 : ms.parentId === "jupiter" || ms.parentId === "saturn" ? 0.24 : 0.14;
      const moonMat = new THREE.ShaderMaterial({
        vertexShader: MOON_SURFACE_VERTEX,
        fragmentShader: MOON_SURFACE_FRAGMENT,
        uniforms: {
          uMap: { value: mTex },
          uNormalMap: { value: mNorm ?? assets.earthCloudsTex },
          uHasNormal: { value: mNorm ? 1.0 : 0.0 },
          uTint: { value: new THREE.Color(ms.id === "triton" ? "#e6cfc8" : "#ffffff") },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
          uSunRadius: { value: PLANET_VISUALS.sun.radius },
          uOccluderPos: { value: new THREE.Vector3(999, 0, 0) },
          uOccluderRadius: { value: 0 },
          uPlanetshineColor: { value: shineColor },
          uPlanetshineStrength: { value: shineStrength },
          uIsEarthMoon: { value: ms.id === "moon" ? 1.0 : 0.0 },
        },
      });
      this.moonMats.set(ms.id, moonMat);
      const moonMesh = new THREE.Mesh(
        isPotato ? potatoGeo : ms.id === "moon" ? assets.sphereHigh : assets.sphereMed,
        moonMat,
      );
      moonMesh.scale.setScalar(ms.radius);
      moonMesh.userData = { bodyId: ms.id, baseRadius: ms.radius };
      if (ms.hazeColor) {
        const haze = new THREE.Mesh(
          assets.sphereMed,
          createAtmosphereRimMaterial(new THREE.Color(...ms.hazeColor), 0.92),
        );
        (haze.material as THREE.ShaderMaterial).side = THREE.FrontSide;
        haze.scale.setScalar(1.14);
        moonMesh.add(haze);
      }
      parentRoot.add(moonMesh);
      this.moonMeshes.set(ms.id, { mesh: moonMesh, spec: ms });
      this.targets.set(ms.id, {
        object: moonMesh,
        flyDist: (physical) => (physical ? 0.022 : 0.34),
        bias: "default",
      });

      this.moonOrbitSlots.set(ms.id, this.moonOrbitParents.length);
      this.moonOrbitParents.push(parentRoot);
    }
    this.buildMoonOrbitBatch();
  }

  /** Allocates the single batched moon-orbit LineSegments and seeds every loop at overview scale. */
  private buildMoonOrbitBatch(): void {
    const slotCount = this.moonOrbitParents.length;
    if (slotCount === 0) return;
    this.moonOrbitLocal = new Float32Array(slotCount * (MOON_ORBIT_SEGS + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(slotCount * MOON_ORBIT_SEGS * 2 * 3), 3),
    );
    const batch = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        color: "#8fa8c8",
        transparent: true,
        opacity: 0.18,
      }),
    );
    batch.frustumCulled = false;
    batch.visible = this.secondaryOrbitsVisible;
    this.group.add(batch);
    this.moonOrbitBatch = batch;
    for (const ms of MAJOR_MOONS) {
      if (!this.moonOrbitSlots.has(ms.id)) continue;
      this.writeMoonOrbitLoop(ms, ms.orbitRadius);
    }
    this.syncMoonOrbitBatch();
  }

  /** Writes one moon's closed orbit loop (parent-local) into its slot of `moonOrbitLocal`. */
  private writeMoonOrbitLoop(
    ms: MoonVisualSpec,
    radius: number,
    epochYr: number = ASTRO.SOLAR_DEFAULT_YEARS,
  ): void {
    const slot = this.moonOrbitSlots.get(ms.id);
    if (slot === undefined) return;
    const segs = MOON_ORBIT_SEGS;
    const out = this.moonOrbitLocal;
    const base = slot * (segs + 1) * 3;
    const put = (i: number, x: number, y: number, z: number) => {
      const o = base + i * 3;
      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
    };

    if (ms.id === "moon") {
      // Sample exact ELP2000/VSOP87 lunar ephemeris over one sidereal month so Moon never drifts off its drawn orbit
      const periodYr = 27.32166 / ASTRO.JULIAN_YEAR_DAYS;
      for (let i = 0; i <= segs; i++) {
        const v = earthMoonPositionAu(epochYr + (i / segs) * periodYr);
        const len = Math.hypot(v.x, v.y, v.z) || 1;
        put(i, (v.x / len) * radius, (v.z / len) * radius, (-v.y / len) * radius);
      }
    } else if (ms.id === "io" || ms.id === "europa" || ms.id === "ganymede" || ms.id === "callisto") {
      const periodDays =
        ms.id === "io" ? 1.76914 : ms.id === "europa" ? 3.55118 : ms.id === "ganymede" ? 7.15455 : 16.68902;
      const periodYr = periodDays / ASTRO.JULIAN_YEAR_DAYS;
      for (let i = 0; i <= segs; i++) {
        const gm = galileanMoonsAu(epochYr + (i / segs) * periodYr);
        const v = gm[ms.id];
        const len = Math.hypot(v.x, v.y, v.z) || 1;
        put(i, (v.x / len) * radius, (v.z / len) * radius, (-v.y / len) * radius);
      }
    } else if (ms.keplerSpec) {
      const periodYr = Math.abs(ms.keplerSpec.periodDays) / ASTRO.JULIAN_YEAR_DAYS;
      for (let i = 0; i <= segs; i++) {
        const dir = majorMoonUnitDirectionEcl(ms.keplerSpec, epochYr + (i / segs) * periodYr);
        put(i, dir.x * radius, dir.z * radius, -dir.y * radius);
      }
    }

    // Guarantee exact closed-loop vertex closure so nodal precession never leaves a visible orbit seam/stub
    put(segs, out[base], out[base + 1], out[base + 2]);
  }

  /** Re-offsets every moon loop by its (moving) parent root and uploads the batched segment buffer. */
  private syncMoonOrbitBatch(): void {
    const batch = this.moonOrbitBatch;
    if (!batch) return;
    const posAttr = batch.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const local = this.moonOrbitLocal;
    const segs = MOON_ORBIT_SEGS;
    let w = 0;
    for (let slot = 0; slot < this.moonOrbitParents.length; slot++) {
      const parent = this.moonOrbitParents[slot];
      const px = parent ? parent.position.x : 0;
      const py = parent ? parent.position.y : 0;
      const pz = parent ? parent.position.z : 0;
      const s = parent ? parent.scale.x : 1;
      const base = slot * (segs + 1) * 3;
      for (let i = 0; i < segs; i++) {
        const a = base + i * 3;
        const b = a + 3;
        arr[w++] = local[a] * s + px;
        arr[w++] = local[a + 1] * s + py;
        arr[w++] = local[a + 2] * s + pz;
        arr[w++] = local[b] * s + px;
        arr[w++] = local[b + 1] * s + py;
        arr[w++] = local[b + 2] * s + pz;
      }
    }
    posAttr.needsUpdate = true;
  }

  /**
   * Builds ONE additive mesh for every comet ion + dust tail (8 draws -> 1).
   * The per-tail colour / streak frequency / opacity uniforms become vertex attributes and the
   * tail transforms are re-baked into the position + normal buffers each ephemeris update, so
   * the `COMET_TAIL_*` shading is unchanged (additive blending is order-independent).
   * Returns false (and keeps the per-comet meshes) if the upstream shader shape ever changes.
   */
  private buildCometTailBatch(ionGeo: THREE.BufferGeometry, dustGeo: THREE.BufferGeometry): boolean {
    const baseMat = new THREE.ShaderMaterial({
      vertexShader: COMET_TAIL_VERTEX,
      fragmentShader: COMET_TAIL_FRAGMENT,
      uniforms: {
        uTime: this.ctx.uGlobalTime,
        uColor: { value: new THREE.Color("#6fb7ff") },
        uOpacity: { value: 0.16 },
        uStreakFreq: { value: 5.5 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const patchedVertex = baseMat.vertexShader
      .replace(
        "varying vec2 vUv;",
        "attribute vec3 aColor;\nattribute float aOpacity;\nattribute float aStreak;\nvarying vec2 vUv;\nvarying vec3 vColor;\nvarying float vOpacity;\nvarying float vStreak;",
      )
      .replace("vUv = uv;", "vUv = uv;\n    vColor = aColor;\n    vOpacity = aOpacity;\n    vStreak = aStreak;");
    const patchedFragment = baseMat.fragmentShader
      .replace("uniform vec3 uColor;", "varying vec3 vColor;")
      .replace("uniform float uOpacity;", "varying float vOpacity;")
      .replace("uniform float uStreakFreq;", "varying float vStreak;")
      .replace(/uColor/g, "vColor")
      .replace(/uOpacity/g, "vOpacity")
      .replace(/uStreakFreq/g, "vStreak");
    if (
      !patchedVertex.includes("vOpacity = aOpacity;") ||
      !patchedFragment.includes("varying vec3 vColor;") ||
      !patchedFragment.includes("varying float vOpacity;") ||
      !patchedFragment.includes("varying float vStreak;") ||
      patchedFragment.includes("uColor") ||
      patchedFragment.includes("uOpacity") ||
      patchedFragment.includes("uStreakFreq")
    ) {
      baseMat.dispose();
      return false;
    }

    this.cometTailTemplates = [
      {
        pos: new Float32Array((ionGeo.attributes.position as THREE.BufferAttribute).array),
        nor: new Float32Array((ionGeo.attributes.normal as THREE.BufferAttribute).array),
        vertCount: ionGeo.attributes.position.count,
        color: new THREE.Color("#6fb7ff"),
        streak: 5.5,
      },
      {
        pos: new Float32Array((dustGeo.attributes.position as THREE.BufferAttribute).array),
        nor: new Float32Array((dustGeo.attributes.normal as THREE.BufferAttribute).array),
        vertCount: dustGeo.attributes.position.count,
        color: new THREE.Color("#e8c9a0"),
        streak: 2.8,
      },
    ];

    this.cometTailLayout = [];
    const indexArr: number[] = [];
    let vertTotal = 0;
    for (let i = 0; i < COMET_SPECS.length; i++) {
      for (let t = 0; t < 2; t++) {
        const tpl = this.cometTailTemplates[t];
        const srcIndex = (t === 0 ? ionGeo : dustGeo).index;
        this.cometTailLayout.push({ templateIndex: t, vertStart: vertTotal, vertCount: tpl.vertCount });
        if (srcIndex) {
          for (let k = 0; k < srcIndex.count; k++) indexArr.push(srcIndex.getX(k) + vertTotal);
        }
        vertTotal += tpl.vertCount;
      }
    }

    const uv = new Float32Array(vertTotal * 2);
    const col = new Float32Array(vertTotal * 3);
    const streak = new Float32Array(vertTotal);
    for (const slot of this.cometTailLayout) {
      const tpl = this.cometTailTemplates[slot.templateIndex];
      const srcUv = (slot.templateIndex === 0 ? ionGeo : dustGeo).attributes.uv as THREE.BufferAttribute;
      for (let v = 0; v < slot.vertCount; v++) {
        const o = slot.vertStart + v;
        uv[o * 2] = srcUv.getX(v);
        uv[o * 2 + 1] = srcUv.getY(v);
        col[o * 3] = tpl.color.r;
        col[o * 3 + 1] = tpl.color.g;
        col[o * 3 + 2] = tpl.color.b;
        streak[o] = tpl.streak;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vertTotal * 3), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(vertTotal * 3), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aOpacity", new THREE.BufferAttribute(new Float32Array(vertTotal), 1));
    geo.setAttribute("aStreak", new THREE.BufferAttribute(streak, 1));
    geo.setIndex(indexArr);

    baseMat.vertexShader = patchedVertex;
    baseMat.fragmentShader = patchedFragment;
    delete baseMat.uniforms.uColor;
    delete baseMat.uniforms.uOpacity;
    delete baseMat.uniforms.uStreakFreq;
    baseMat.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, baseMat);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.cometTailBatch = mesh;
    return true;
  }

  /** Re-bakes every comet tail's world-space vertices/normals/opacity into the batched mesh. */
  private syncCometTailBatch(): void {
    const batch = this.cometTailBatch;
    if (!batch) return;
    const posAttr = batch.geometry.getAttribute("position") as THREE.BufferAttribute;
    const norAttr = batch.geometry.getAttribute("normal") as THREE.BufferAttribute;
    const opaAttr = batch.geometry.getAttribute("aOpacity") as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const nor = norAttr.array as Float32Array;
    const opa = opaAttr.array as Float32Array;
    const v = this.tmpTailVec;
    for (const slot of this.cometTailSlots) {
      const tpl = this.cometTailTemplates[slot.templateIndex];
      // world = T(root.position) * S(root.scale) * R(carrier.quaternion) * S(carrier.scale)
      this.tmpTailMat.compose(this.tmpTailOrigin, slot.carrier.quaternion, slot.carrier.scale);
      this.tmpTailMat2
        .makeScale(slot.root.scale.x, slot.root.scale.y, slot.root.scale.z)
        .setPosition(slot.root.position)
        .multiply(this.tmpTailMat);
      this.tmpTailNrm.getNormalMatrix(this.tmpTailMat2);
      const opacity = (slot.carrier.userData.tailOpacity as number) ?? 0.16;
      for (let i = 0; i < tpl.vertCount; i++) {
        const src = i * 3;
        const dst = (slot.vertStart + i) * 3;
        v.set(tpl.pos[src], tpl.pos[src + 1], tpl.pos[src + 2]).applyMatrix4(this.tmpTailMat2);
        pos[dst] = v.x;
        pos[dst + 1] = v.y;
        pos[dst + 2] = v.z;
        v.set(tpl.nor[src], tpl.nor[src + 1], tpl.nor[src + 2])
          .applyMatrix3(this.tmpTailNrm)
          .normalize();
        nor[dst] = v.x;
        nor[dst + 1] = v.y;
        nor[dst + 2] = v.z;
        opa[slot.vertStart + i] = opacity;
      }
    }
    posAttr.needsUpdate = true;
    norAttr.needsUpdate = true;
    opaAttr.needsUpdate = true;
  }

  private buildCeresAndBelts(): void {
    const { assets } = this.ctx;
    this.ceresMesh = new THREE.Mesh(
      assets.sphereLow,
      new THREE.MeshStandardMaterial({
        map: assets.mercuryTex,
        bumpMap: assets.rockyBumpTex,
        bumpScale: 0.02,
        roughness: 0.92,
      }),
    );
    this.ceresMesh.scale.setScalar(0.052);
    this.ceresMesh.userData = { bodyId: "ceres", baseRadius: 0.052 };
    this.group.add(this.ceresMesh);
    this.targets.set("ceres", {
      object: this.ceresMesh,
      flyDist: (physical) => (physical ? 0.024 : 0.42),
      bias: "default",
    });

    const beltGeo = new THREE.IcosahedronGeometry(1, 1);
    const bPos = beltGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      const crater = 0.84 + 0.26 * Math.sin(vx * 5.2 + vy * 6.7) * Math.cos(vz * 4.9) + 0.1 * Math.sin(vz * 11.3);
      bPos.setXYZ(i, vx * crater * 1.15, vy * crater * 0.68, vz * crater * 0.92);
    }
    beltGeo.computeVertexNormals();

    for (const spec of MINOR_BODY_SPECS) {
      const m = new THREE.Mesh(
        beltGeo,
        new THREE.MeshStandardMaterial({
          color: spec.id === "vesta" ? "#b0a496" : "#808a94",
          bumpMap: assets.rockyBumpTex,
          bumpScale: 0.024,
          roughness: 0.92,
        }),
      );
      m.scale.setScalar(spec.id === "vesta" ? 0.036 : 0.034);
      m.userData = { bodyId: spec.id, baseRadius: 0.035 };
      this.group.add(m);
      this.minorBodyMeshes.set(spec.id, m);
      this.targets.set(spec.id, {
        object: m,
        flyDist: (physical) => (physical ? 0.024 : 0.34),
        bias: "default",
      });
    }

    // 1. Main Asteroid Belt (1200 bodies on true 3D inclined elliptical Keplerian orbits respecting 4:1..2:1 Kirkwood gaps)
    const mainCount = 1200;
    this.asteroidBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0.10 }),
      mainCount,
    );
    this.asteroidBeltMesh.frustumCulled = false;
    const colTmp = new THREE.Color();
    for (let i = 0; i < mainCount; i++) {
      const h1 = hashIndex(i + 7, 1);
      const h2 = hashIndex(i + 7, 2);
      const h3 = hashIndex(i + 7, 3);
      const h4 = hashIndex(i + 7, 4);
      const h5 = hashIndex(i + 7, 5);
      const aAu = sampleMainBeltSemiMajorAu(h1);
      // Authentic Main Belt eccentricity (Rayleigh-like 0.02..0.20) & inclination (0..15 deg)
      const e = 0.02 + 0.18 * h4 * h4;
      const incRad = (0.015 + 0.245 * h3 * h3) * (i % 2 === 0 ? 1 : -1);
      this.asteroidSeeds.push({
        aAu,
        e,
        incRad,
        nodeRad: h5 * Math.PI * 2,
        argPeriRad: hashIndex(i + 7, 6) * Math.PI * 2,
        angle: h2 * Math.PI * 2,
        scale: 0.0028 + (i % 6) * 0.0008,
        omega: (Math.PI * 2) / Math.pow(aAu, 1.5),
      });
      // Spectral zoning: inner belt S-type silicate -> outer belt C-type carbonaceous + M-type metallic
      const outerMix = THREE.MathUtils.smoothstep(aAu, 2.35, 3.05);
      const ochre = 0.74 + h1 * 0.16;
      const amber = 0.56 + h1 * 0.13;
      const dust = 0.36 + h1 * 0.11;
      if (i % 12 === 0) {
        colTmp.setRGB(ochre * 1.02, amber * 1.02, dust * 0.98);
      } else if (h4 > outerMix) {
        colTmp.setRGB(ochre, amber, dust);
      } else {
        colTmp.setRGB(ochre * 0.82, amber * 0.82, dust * 0.84);
      }
      this.asteroidBeltMesh.setColorAt(i, colTmp);
    }
    if (this.asteroidBeltMesh.instanceColor) {
      this.asteroidBeltMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.asteroidBeltMesh);

    // 2. Hilda 3:2 Resonance Triangle (180 bodies at a ≈ 3.97 AU, corotating around Jupiter lambda + 2πk/3)
    const hildaCount = 180;
    this.hildaBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#b69878", roughness: 0.90, metalness: 0.06 }),
      hildaCount,
    );
    this.hildaBeltMesh.frustumCulled = false;
    for (let i = 0; i < hildaCount; i++) {
      const h1 = hashIndex(i + 251, 1);
      const h2 = hashIndex(i + 251, 2);
      const h3 = hashIndex(i + 251, 3);
      const vertexAngle = (i % 3) * ((Math.PI * 2) / 3);
      const relAngle = vertexAngle + (h1 + h2 - 1.0) * 0.42;
      const radialTri = HILDA_SEMI_MAJOR_AU * (1 - 0.16 * Math.cos(3 * relAngle)) + (h1 - 0.5) * 0.14;
      this.hildaSeeds.push({
        aAu: radialTri,
        relAngle,
        yOff: (h3 - 0.5) * 0.34,
        scale: 0.0030 + (i % 5) * 0.0008,
      });
    }
    this.group.add(this.hildaBeltMesh);

    // 3. Jupiter Trojans at L4 (+60 deg) & L5 (-60 deg) Lagrange clouds (a ≈ 5.204 AU)
    const trojanCount = 260;
    this.trojanBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#9c8d7a", roughness: 0.9, metalness: 0.06 }),
      trojanCount,
    );
    this.trojanBeltMesh.frustumCulled = false;
    for (let i = 0; i < trojanCount; i++) {
      const h1 = hashIndex(i + 401, 1);
      const h2 = hashIndex(i + 401, 2);
      const h3 = hashIndex(i + 401, 3);
      const branch = i % 2 === 0 ? Math.PI / 3 : -Math.PI / 3;
      const lSpread = (h1 + h2 - 1.0) * 0.28;
      this.trojanSeeds.push({
        aAu: 5.204 + (h2 - 0.5) * 0.30,
        lAngleOffset: branch + lSpread,
        libAmp: 0.08 + hashIndex(i + 401, 4) * 0.11,
        libPhase: hashIndex(i + 401, 5) * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.38,
        scale: 0.011 + (i % 5) * 0.003,
      });
    }
    this.group.add(this.trojanBeltMesh);

    // 4. Structured 3-Zone Kuiper Belt: 25% Plutinos (39.4 AU), 55% Classical Cubewanos (42-47.8 AU), 20% Scattered Disk (48-70 AU)
    const kuiperCount = 620;
    this.kuiperBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.65, metalness: 0.08 }),
      kuiperCount,
    );
    this.kuiperBeltMesh.frustumCulled = false;
    for (let i = 0; i < kuiperCount; i++) {
      const h1 = hashIndex(i + 101, 11);
      const h2 = hashIndex(i + 101, 12);
      const h3 = hashIndex(i + 101, 13);
      let aAu: number;
      let yAmp = 0.68;
      if (i < 155) {
        aAu = PLUTINO_SEMI_MAJOR_AU + (h1 - 0.5) * 1.4;
        yAmp = 0.95;
        colTmp.setRGB(0.62, 0.78, 0.92);
      } else if (i < 496) {
        aAu = Math.sqrt(42.0 * 42.0 + h1 * (47.8 * 47.8 - 42.0 * 42.0));
        yAmp = 0.45;
        colTmp.setRGB(0.56, 0.72, 0.88);
      } else {
        aAu = 48.0 + h1 * 22.0;
        yAmp = 1.45;
        colTmp.setRGB(0.76, 0.68, 0.62);
      }
      const h4 = hashIndex(i + 101, 14);
      const h5 = hashIndex(i + 101, 15);
      const eK = i < 155 ? 0.12 + h4 * 0.16 : i < 496 ? 0.02 + h4 * 0.08 : 0.18 + h4 * 0.24;
      const incK = (yAmp * 0.18) * (0.2 + 0.8 * h3) * (i % 2 === 0 ? 1 : -1);
      this.kuiperSeeds.push({
        aAu,
        e: eK,
        incRad: incK,
        nodeRad: h5 * Math.PI * 2,
        argPeriRad: hashIndex(i + 101, 16) * Math.PI * 2,
        angle: h2 * Math.PI * 2,
        scale: 0.0040 + (i % 5) * 0.0011,
        omega: (Math.PI * 2) / Math.pow(aAu, 1.5),
      });
      this.kuiperBeltMesh.setColorAt(i, colTmp);
    }
    if (this.kuiperBeltMesh.instanceColor) {
      this.kuiperBeltMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.kuiperBeltMesh);

    // Real Eccentric Comets (flaring outward from coma root y=0 toward tail tip y=1)
    const ionTailGeo = new THREE.CylinderGeometry(0.022, 0.004, 1.0, 12, 1, true);
    ionTailGeo.translate(0, 0.5, 0);
    const dustTailGeo = new THREE.CylinderGeometry(0.042, 0.006, 0.80, 12, 1, true);
    dustTailGeo.translate(0, 0.40, 0);
    const tailsBatched = this.buildCometTailBatch(ionTailGeo, dustTailGeo);

    for (const spec of COMET_SPECS) {
      const root = new THREE.Group();
      root.userData = { bodyId: spec.id };

      const coma = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: assets.coronaTex,
          color: new THREE.Color(0.52, 0.96, 1.45),
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      coma.scale.setScalar(0.09);

      const ionTail = new THREE.Mesh(
        ionTailGeo,
        new THREE.ShaderMaterial({
          vertexShader: COMET_TAIL_VERTEX,
          fragmentShader: COMET_TAIL_FRAGMENT,
          uniforms: {
            uTime: this.ctx.uGlobalTime,
            uColor: { value: new THREE.Color("#6fb7ff") },
            uOpacity: { value: 0.16 },
            uStreakFreq: { value: 5.5 },
          },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const dustTail = new THREE.Mesh(
        dustTailGeo,
        new THREE.ShaderMaterial({
          vertexShader: COMET_TAIL_VERTEX,
          fragmentShader: COMET_TAIL_FRAGMENT,
          uniforms: {
            uTime: this.ctx.uGlobalTime,
            uColor: { value: new THREE.Color("#e8c9a0") },
            uOpacity: { value: 0.11 },
            uStreakFreq: { value: 2.8 },
          },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      root.add(coma);
      if (tailsBatched) {
        // Tails are drawn by the single batched mesh; the meshes stay as transform carriers
        for (const [carrier, templateIndex] of [
          [ionTail, 0],
          [dustTail, 1],
        ] as const) {
          const layout = this.cometTailLayout[this.cometTailSlots.length];
          this.cometTailSlots.push({
            carrier,
            root,
            templateIndex,
            vertStart: layout?.vertStart ?? 0,
          });
        }
      } else {
        root.add(ionTail, dustTail);
      }
      this.group.add(root);
      this.cometGroups.set(spec.id, { root, ionTail, dustTail, coma, spec });
      this.targets.set(spec.id, {
        object: root,
        flyDist: (physical) => (physical ? 0.045 : 0.65),
        bias: "default",
      });

    }

    // One instanced draw for all comet nuclei (identical geometry + HDR emissive colour)
    const nuclei = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.42, 1.65) }),
      COMET_SPECS.length,
    );
    nuclei.frustumCulled = false;
    nuclei.userData = { instancedBodyIds: COMET_SPECS.map((s) => s.id) };
    // Park every instance at zero scale until the first updatePositions() places the comets
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < COMET_SPECS.length; i++) nuclei.setMatrixAt(i, zero);
    nuclei.instanceMatrix.needsUpdate = true;
    this.group.add(nuclei);
    this.cometNuclei = nuclei;

    // One batched draw for all comet orbit loops (shared vertex-coloured material)
    const cometSegs = COMET_ORBIT_STEPS;
    const cometGeo = new THREE.BufferGeometry();
    cometGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(COMET_SPECS.length * cometSegs * 2 * 3), 3),
    );
    cometGeo.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(COMET_SPECS.length * cometSegs * 2 * 3), 3),
    );
    const cometBatch = new THREE.LineSegments(
      cometGeo,
      new THREE.LineBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        transparent: true,
        opacity: 0.15,
      }),
    );
    cometBatch.frustumCulled = false;
    cometBatch.visible = this.secondaryOrbitsVisible;
    this.group.add(cometBatch);
    this.cometOrbitBatch = cometBatch;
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
  private rebuildSolarOrbitBatch(physical: boolean): void {
    const pTmp = new THREE.Vector3();
    const entries: {
      id: string;
      points: THREE.Vector3[];
      color: THREE.Color;
      opacity: number;
    }[] = [];
    for (const trail of systemTrails("solar")) {
      const pts = trail.points.map((p) =>
        solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
      );
      if (pts.length > 1) pts[pts.length - 1].copy(pts[0]);
      const body = SYSTEM_BODIES.solar.find((b) => b.id === trail.id);
      entries.push({
        id: trail.id,
        points: pts,
        color: new THREE.Color(body?.color ?? "#8ca4c8"),
        opacity: trail.id === "earth" ? 0.22 : 0.09,
      });
    }
    const plutoPts = plutoTrailAu().map((p) =>
      solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
    );
    if (plutoPts.length > 1) plutoPts[plutoPts.length - 1].copy(plutoPts[0]);
    entries.push({
      id: "pluto",
      points: plutoPts,
      color: new THREE.Color("#c5a98b"),
      opacity: 0.15,
    });

    let segTotal = 0;
    for (const e of entries) segTotal += Math.max(0, e.points.length - 1);
    const vertTotal = segTotal * 2;
    const pos = new Float32Array(vertTotal * 3);
    const col = new Float32Array(vertTotal * 3);
    const opa = new Float32Array(vertTotal);
    const lineIdx = new Float32Array(vertTotal);
    this.solarOrbitHeadIndex.clear();
    this.solarOrbitHeads = entries.map(() => new THREE.Vector3());

    let v = 0;
    entries.forEach((e, li) => {
      this.solarOrbitHeadIndex.set(e.id, li);
      for (let i = 0; i < e.points.length - 1; i++) {
        const a = e.points[i];
        const b = e.points[i + 1];
        const w = v * 3;
        pos[w] = a.x;
        pos[w + 1] = a.y;
        pos[w + 2] = a.z;
        pos[w + 3] = b.x;
        pos[w + 4] = b.y;
        pos[w + 5] = b.z;
        col[w] = e.color.r;
        col[w + 1] = e.color.g;
        col[w + 2] = e.color.b;
        col[w + 3] = e.color.r;
        col[w + 4] = e.color.g;
        col[w + 5] = e.color.b;
        opa[v] = e.opacity;
        opa[v + 1] = e.opacity;
        lineIdx[v] = li;
        lineIdx[v + 1] = li;
        v += 2;
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aOpacity", new THREE.BufferAttribute(opa, 1));
    geo.setAttribute("aLine", new THREE.BufferAttribute(lineIdx, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aOpacity;
        attribute float aLine;
        uniform vec3 uHeads[${entries.length}];
        varying vec3 vLocalPos;
        varying vec3 vColor;
        varying float vOpacity;
        varying vec3 vHeadPos;
        varying float vViewDist;
        void main() {
          vLocalPos = position;
          vColor = aColor;
          vOpacity = aOpacity;
          vHeadPos = uHeads[int(aLine + 0.5)];
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDist = length(mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vLocalPos;
        varying vec3 vColor;
        varying float vOpacity;
        varying vec3 vHeadPos;
        varying float vViewDist;

        ${GLSL_SAFE_MATH}

        void main() {
          float phaseGain = 1.0;
          if (dot(vHeadPos, vHeadPos) > 1e-6) {
            vec3 h = safeNormalize(vHeadPos, vec3(1.0, 0.0, 0.0));
            vec3 p = safeNormalize(vLocalPos, vec3(1.0, 0.0, 0.0));
            float d = dot(p, h);
            float side = h.x * p.z - h.z * p.x;
            // Bright leading 3D orbital arc + soft trailing tail (works across inclined orbits)
            phaseGain = 0.28 + 0.72 * smoothstep(-0.92, 0.96, d) + 0.16 * max(0.0, side);
          }
          float depthGain = mix(1.12, 0.56, smoothstep(8.0, 58.0, vViewDist));
          gl_FragColor = vec4(vColor, clamp(vOpacity * phaseGain * depthGain, 0.04, 0.92));
        }
      `,
      uniforms: {
        uHeads: { value: this.solarOrbitHeads },
      },
      transparent: true,
      depthWrite: false,
    });

    if (this.solarOrbitBatch) {
      this.group.remove(this.solarOrbitBatch);
      this.solarOrbitBatch.geometry.dispose();
      (this.solarOrbitBatch.material as THREE.Material).dispose();
    }
    const batch = new THREE.LineSegments(geo, mat);
    batch.frustumCulled = false;
    batch.visible = this.orbitsVisible;
    this.group.add(batch);
    this.solarOrbitBatch = batch;
  }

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
      this.plutoSurface.scale.setScalar(physical ? 0.0028 : 0.08);
    }
    if (this.ceresMesh) {
      this.ceresMesh.scale.setScalar(physical ? 0.0028 : 0.052);
    }
    for (const { mesh, spec } of this.moonMeshes.values()) {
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

    this.lastDeltaYr = 0;
    this.layoutBeltInstances(this.asteroidBeltMesh, this.asteroidSeeds, physical, 0);
    this.layoutBeltInstances(this.kuiperBeltMesh, this.kuiperSeeds, physical, 0);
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

  private layoutBeltInstances(
    mesh: THREE.InstancedMesh | null,
    seeds: { aAu: number; e: number; incRad: number; nodeRad: number; argPeriRad: number; angle: number; scale: number; omega: number }[],
    physical: boolean,
    deltaYr: number,
  ): void {
    if (!mesh || seeds.length === 0) return;
    const d = this.dummy;
    const scaleFactor = physical ? 0.22 : 1.0;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      // Fast 1-step Newton Kepler solver for authentic inclined elliptical belt orbits
      const M = s.angle + deltaYr * s.omega;
      const E = M + s.e * Math.sin(M) + 0.5 * s.e * s.e * Math.sin(2 * M);
      const xOrb = s.aAu * (Math.cos(E) - s.e);
      const yOrb = s.aAu * Math.sqrt(Math.max(0.01, 1 - s.e * s.e)) * Math.sin(E);
      const cosW = Math.cos(s.argPeriRad);
      const sinW = Math.sin(s.argPeriRad);
      const x1 = xOrb * cosW - yOrb * sinW;
      const y1 = xOrb * sinW + yOrb * cosW;
      const cosI = Math.cos(s.incRad);
      const sinI = Math.sin(s.incRad);
      const y2 = y1 * cosI;
      const zEcl = y1 * sinI;
      const cosO = Math.cos(s.nodeRad);
      const sinO = Math.sin(s.nodeRad);
      const xEcl = x1 * cosO - y2 * sinO;
      const yEcl = x1 * sinO + y2 * cosO;
      solarScalePoint(xEcl, yEcl, zEcl, physical, d.position);
      d.rotation.set(i * 0.5 + deltaYr * 0.4, M, i * 0.3);
      d.scale.set(
        s.scale * scaleFactor,
        s.scale * 0.72 * scaleFactor,
        s.scale * 1.15 * scaleFactor,
      );
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private layoutTrojans(physical: boolean, jupAngle: number, deltaYr = 0): void {
    const scaleFactor = physical ? 0.22 : 1.0;
    const d = this.dummy;
    // Authentic ~148-yr libration cycle around Jupiter L4/L5 Lagrange equilibria
    const libOmega = (Math.PI * 2) / 148;
    if (this.trojanBeltMesh && this.trojanSeeds.length > 0) {
      for (let i = 0; i < this.trojanSeeds.length; i++) {
        const s = this.trojanSeeds[i];
        const lib = s.libAmp * Math.sin(deltaYr * libOmega + s.libPhase);
        const rVis = solarScaleRadius(s.aAu + lib * 0.22, physical);
        const a = jupAngle + s.lAngleOffset + lib;
        d.position.set(Math.cos(a) * rVis, s.yOff * scaleFactor, -Math.sin(a) * rVis);
        d.rotation.set(i * 0.4, a, i * 0.25);
        d.scale.set(s.scale * scaleFactor, s.scale * 0.76 * scaleFactor, s.scale * 1.1 * scaleFactor);
        d.updateMatrix();
        this.trojanBeltMesh.setMatrixAt(i, d.matrix);
      }
      this.trojanBeltMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.hildaBeltMesh && this.hildaSeeds.length > 0) {
      for (let i = 0; i < this.hildaSeeds.length; i++) {
        const s = this.hildaSeeds[i];
        const rVis = solarScaleRadius(s.aAu, physical);
        const a = jupAngle + s.relAngle;
        d.position.set(Math.cos(a) * rVis, s.yOff * scaleFactor, -Math.sin(a) * rVis);
        d.rotation.set(i * 0.35, a, i * 0.2);
        d.scale.set(s.scale * scaleFactor, s.scale * 0.74 * scaleFactor, s.scale * 1.12 * scaleFactor);
        d.updateMatrix();
        this.hildaBeltMesh.setMatrixAt(i, d.matrix);
      }
      this.hildaBeltMesh.instanceMatrix.needsUpdate = true;
    }
  }

  updatePositions(
    snapBodies: readonly { id: string; position: { x: number; y: number; z: number } }[],
    solarYears: number,
    physical: boolean,
    solarSpeed = 12,
  ): void {
    for (const b of snapBodies) {
      const root = this.planetRoots.get(b.id);
      if (!root) continue;
      solarScalePoint(b.position.x, b.position.y, b.position.z, physical, root.position);
      const headIdx = this.solarOrbitHeadIndex.get(b.id);
      if (headIdx !== undefined) this.solarOrbitHeads[headIdx]?.copy(root.position);
    }

    const pp = plutoPositionAu(solarYears);
    solarScalePoint(pp.x, pp.y, pp.z, physical, this.plutoRoot.position);
    const plutoHeadIdx = this.solarOrbitHeadIndex.get("pluto");
    if (plutoHeadIdx !== undefined) this.solarOrbitHeads[plutoHeadIdx]?.copy(this.plutoRoot.position);
    if (this.solarOrbitBatch) {
      (this.solarOrbitBatch.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
    }

    if (this.ceresMesh) {
      const cp = ceresPositionAu(solarYears);
      solarScalePoint(cp.x, cp.y, cp.z, physical, this.ceresMesh.position);
    }
    for (const spec of MINOR_BODY_SPECS) {
      const m = this.minorBodyMeshes.get(spec.id);
      if (m) {
        const p = heliocentricKeplerPositionAu(spec, solarYears);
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

    const physNow = this.earthCloudsMesh
      ? Math.abs(this.earthCloudsMesh.scale.x - 0.145 * 1.012) > 0.01
      : false;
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
      mMat.uniforms.uOccluderRadius.value = pRadius;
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
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    const beltInitial = !Number.isFinite(this.lastDeltaYr);
    if (
      beltInitial ||
      (Math.abs(deltaYr - this.lastDeltaYr) > 0.008 && nowMs - this.lastBeltLayoutMs >= 120)
    ) {
      const prevDelta = this.lastDeltaYr;
      this.lastDeltaYr = deltaYr;
      this.lastBeltLayoutMs = nowMs;
      this.layoutBeltInstances(this.asteroidBeltMesh, this.asteroidSeeds, physNow, deltaYr);
      if (beltInitial || Math.abs(deltaYr - prevDelta) > 0.05) {
        this.layoutBeltInstances(this.kuiperBeltMesh, this.kuiperSeeds, physNow, deltaYr);
      }
    }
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
