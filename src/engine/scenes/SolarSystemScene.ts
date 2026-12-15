/**
 * Act 01 — Solar System, Real 2026 Spacecraft GLBs, Major Moons, Ephemerides & Book Epochs.
 * Features:
 *  - Non-rotating inertial `planetRoot` + tilted spinning `planetSurface` (fixes ring wobble & moon precession)
 *  - Zero-overlap overview orbits and ordered Earth LEO/MEO/HEO hierarchy + Moon + JWST L2
 *  - Photorealism shaders: Earth day/night city lights + ocean glint + cloud shadows, sun-gated atmospheres,
 *    Saturn bidirectional analytical ring/globe shadows, and volumetric solar corona shell
 *  - Exact `astronomy-engine` ephemerides for Planets, Pluto, Earth Moon, and Galilean moons + Keplerian Triton/Charon/Ceres
 *  - Full Book II-III Crisis/Deterrence (GW Array, Staircase Sail, Gravity & Blue Space) & Bunker Era (4 Giant Shadow Cities + Umbra cones)
 */

import * as THREE from "three";
import { ASTRO } from "../../domain/constants";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { evaluateKeplerPoint } from "../../domain/kepler";
import { hashIndex } from "../../domain/random";
import {
  ceresPositionAu,
  earthMoonPositionAu,
  galileanMoonsAu,
  MAJOR_KEPLER_MOONS,
  majorMoonUnitDirectionEcl,
  plutoPositionAu,
  plutoTrailAu,
  propagateDeepSpaceProbe,
  propagateOsculatingHeliocentric,
  SYSTEM_BODIES,
  SYSTEM_DURATION,
  systemSnapshot,
  systemTrails,
  type MoonKeplerSpec,
} from "../../domain/systems";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  useObservatoryStore,
  type ObservatoryState,
  type OrbitalCatalog,
  type OrbitalElement,
  type SpacecraftEntry,
} from "../../state/observatoryStore";
import {
  disposeObjectTree,
  upgradeGroupWithNASA_GLB,
} from "../modelUtils";
import {
  buildArktikaSatellite,
  buildBunkerCity,
  buildEuropaClipper,
  buildGWTransmitter,
  buildISSStation,
  buildJWSTObservatory,
  buildPlutoVaultBeacon,
  buildSpaceElevators,
  buildStaircaseProbe,
  buildStarmanRoadster,
  buildTiangongStation,
} from "../orbitalModels";
import { PALETTE } from "../palette";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
  EARTH_CLOUDS_FRAGMENT,
  EARTH_CLOUDS_VERTEX,
  EARTH_SURFACE_FRAGMENT,
  EARTH_SURFACE_VERTEX,
  SATURN_RING_FRAGMENT,
  SATURN_RING_VERTEX,
  SATURN_SURFACE_FRAGMENT,
  SATURN_SURFACE_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
} from "../shaders";
import {
  buildGravityBlueSpacePair,
  buildNewHorizonsProbe,
  buildVoyagerProbe,
} from "../spacecraftModels";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

export function solarScaleRadius(rAu: number, physical: boolean): number {
  if (physical) return rAu * 0.42;
  return rAu > 1e-6 ? 1.55 + 3.15 * Math.log1p(rAu * 1.35) : 0;
}

export function solarScalePoint(
  x: number,
  y: number,
  z: number,
  physical: boolean,
  out: THREE.Vector3,
): THREE.Vector3 {
  const r = Math.hypot(x, y, z);
  if (r <= 1e-6) return out.set(0, 0, 0);
  const scale = solarScaleRadius(r, physical) / r;
  return out.set(x * scale, z * scale, -y * scale);
}

interface PlanetVisualConfig {
  radius: number;
  obliquityRad: number;
  texFile?: string;
  isGas?: boolean;
  roughness: number;
  atmo?: { radiusMult: number; rgb: [number, number, number]; intensity: number };
}

const DEG2RAD = Math.PI / 180;

const PLANET_VISUALS: Record<string, PlanetVisualConfig> = {
  sun: { radius: 0.78, obliquityRad: 7.25 * DEG2RAD, roughness: 1 },
  mercury: { radius: 0.09, obliquityRad: 0.03 * DEG2RAD, roughness: 0.86 },
  venus: {
    radius: 0.135,
    obliquityRad: 177.4 * DEG2RAD,
    texFile: "venus.jpg",
    roughness: 0.84,
    atmo: { radiusMult: 1.09, rgb: [0.95, 0.78, 0.45], intensity: 0.92 },
  },
  earth: {
    radius: 0.145,
    obliquityRad: 23.44 * DEG2RAD,
    texFile: "earth.png",
    roughness: 0.72,
    atmo: { radiusMult: 1.11, rgb: [0.35, 0.72, 1.35], intensity: 1.25 },
  },
  mars: {
    radius: 0.105,
    obliquityRad: 25.19 * DEG2RAD,
    texFile: "mars.jpg",
    roughness: 0.84,
    atmo: { radiusMult: 1.08, rgb: [0.92, 0.48, 0.28], intensity: 0.62 },
  },
  jupiter: { radius: 0.34, obliquityRad: 3.13 * DEG2RAD, texFile: "jupiter.jpg", isGas: true, roughness: 0.82 },
  saturn: { radius: 0.28, obliquityRad: 26.73 * DEG2RAD, texFile: "saturn.jpg", isGas: true, roughness: 0.82 },
  uranus: { radius: 0.20, obliquityRad: 97.77 * DEG2RAD, isGas: true, roughness: 0.84 },
  neptune: { radius: 0.20, obliquityRad: 28.32 * DEG2RAD, texFile: "neptune.jpg", isGas: true, roughness: 0.84 },
};

interface MoonVisualSpec {
  id: string;
  parentId: string;
  texFile: string;
  radius: number;
  orbitRadius: number;
  physicalAu: number;
  keplerSpec?: MoonKeplerSpec;
  hazeColor?: [number, number, number];
}

const MAJOR_MOONS: MoonVisualSpec[] = [
  { id: "moon", parentId: "earth", texFile: "moon.jpg", radius: 0.036, orbitRadius: 0.31, physicalAu: 0.00257 },
  { id: "phobos", parentId: "mars", texFile: "moon.jpg", radius: 0.015, orbitRadius: 0.19, physicalAu: 0.000063, keplerSpec: MAJOR_KEPLER_MOONS[0] },
  { id: "deimos", parentId: "mars", texFile: "moon.jpg", radius: 0.012, orbitRadius: 0.25, physicalAu: 0.000157, keplerSpec: MAJOR_KEPLER_MOONS[1] },
  { id: "io", parentId: "jupiter", texFile: "io.jpg", radius: 0.038, orbitRadius: 0.46, physicalAu: 0.00282 },
  { id: "europa", parentId: "jupiter", texFile: "europa.jpg", radius: 0.036, orbitRadius: 0.56, physicalAu: 0.00449 },
  { id: "ganymede", parentId: "jupiter", texFile: "ganymede.jpg", radius: 0.050, orbitRadius: 0.68, physicalAu: 0.00716 },
  { id: "callisto", parentId: "jupiter", texFile: "callisto.jpg", radius: 0.044, orbitRadius: 0.80, physicalAu: 0.01259 },
  { id: "enceladus", parentId: "saturn", texFile: "enceladus.jpg", radius: 0.025, orbitRadius: 0.72, physicalAu: 0.00159, keplerSpec: MAJOR_KEPLER_MOONS[2] },
  { id: "rhea", parentId: "saturn", texFile: "moon.jpg", radius: 0.031, orbitRadius: 0.82, physicalAu: 0.00352, keplerSpec: MAJOR_KEPLER_MOONS[3] },
  { id: "titan", parentId: "saturn", texFile: "titan.jpg", radius: 0.052, orbitRadius: 0.94, physicalAu: 0.00817, keplerSpec: MAJOR_KEPLER_MOONS[4], hazeColor: [0.95, 0.68, 0.28] },
  { id: "iapetus", parentId: "saturn", texFile: "callisto.jpg", radius: 0.029, orbitRadius: 1.07, physicalAu: 0.0238, keplerSpec: MAJOR_KEPLER_MOONS[5] },
  { id: "titania", parentId: "uranus", texFile: "europa.jpg", radius: 0.028, orbitRadius: 0.42, physicalAu: 0.00291, keplerSpec: MAJOR_KEPLER_MOONS[6] },
  { id: "oberon", parentId: "uranus", texFile: "callisto.jpg", radius: 0.026, orbitRadius: 0.52, physicalAu: 0.0039, keplerSpec: MAJOR_KEPLER_MOONS[7] },
  { id: "triton", parentId: "neptune", texFile: "enceladus.jpg", radius: 0.038, orbitRadius: 0.42, physicalAu: 0.00237, keplerSpec: MAJOR_KEPLER_MOONS[8] },
  { id: "charon", parentId: "pluto", texFile: "moon.jpg", radius: 0.036, orbitRadius: 0.22, physicalAu: 0.00013, keplerSpec: MAJOR_KEPLER_MOONS[9] },
];

interface TargetEntry {
  object: THREE.Object3D;
  flyDist: (physical: boolean) => number;
  bias: "bunker" | "pluto" | "default";
}

function isObjectTreeVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

export class SolarSystemScene implements ISceneController {
  readonly actId = "red-coast" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [0, 9.6, 17.8],
    target: [0, 0, 0],
    fov: 44,
    near: 0.05,
    far: 1800,
    minDistance: 0.14,
    maxDistance: 260,
  };

  private readonly ctx: EngineContext;
  private planetRoots = new Map<string, THREE.Group>();
  private planetSurfaces = new Map<string, THREE.Mesh>();
  private moonMeshes = new Map<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>();
  private targets = new Map<string, TargetEntry>();

  private earthSurfaceMat: THREE.ShaderMaterial | null = null;
  private earthCloudsMesh: THREE.Mesh | null = null;
  private saturnSurfaceMat: THREE.ShaderMaterial | null = null;
  private saturnRingMat: THREE.ShaderMaterial | null = null;
  private saturnRingMesh: THREE.Mesh | null = null;

  private plutoRoot = new THREE.Group();
  private plutoSurface: THREE.Mesh | null = null;
  private ceresMesh: THREE.Mesh | null = null;
  private asteroidBeltMesh: THREE.InstancedMesh | null = null;
  private kuiperBeltMesh: THREE.InstancedMesh | null = null;
  private asteroidSeeds: { aAu: number; angle: number; yOff: number; scale: number }[] = [];
  private kuiperSeeds: { aAu: number; angle: number; yOff: number; scale: number }[] = [];
  private solarOrbits = new Map<string, THREE.Line>();
  private spacecraftMarkers = new Map<string, THREE.Group>();
  private spacecraftStems = new Map<string, THREE.Line>();
  private lightPulseShell: THREE.Mesh;

  private lastPhysical = false;
  private lastSolarYears = Number.NaN;
  private lastSpacecraftYears = Number.NaN;
  private lastSpacecraftPhysical: boolean | null = null;
  private lastBeltUploadMs = 0;
  private lastOrbitalsUpdateMs = 0;

  private localSolarYears = useObservatoryStore.getState().solarYears;
  private localLightPulseHours = useObservatoryStore.getState().lightPulseHours;
  private lastSolarStoreYears = this.localSolarYears;
  private lastSolarStorePulse = this.localLightPulseHours;
  private lastSolarStoreSyncMs = 0;

  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpRingNorm = new THREE.Vector3();
  private tmpRingQuat = new THREE.Quaternion();
  private tmpKepler = { x: 0, y: 0, z: 0 };

  private earthInertialGroup = new THREE.Group();
  private earthRealOrbitGroup = new THREE.Group();
  private stationMeshes = new Map<string, THREE.Group>();
  private stationData = new Map<string, OrbitalElement>();
  private stationEpochOffsetDays = new Map<string, number>();
  private glonassMesh: THREE.InstancedMesh | null = null;
  private glonassData: OrbitalElement[] = [];
  private starlinkMesh: THREE.InstancedMesh | null = null;
  private starlinkData: OrbitalElement[] = [];
  private orbitalsBuilt = false;
  private deepSpaceGroup = new THREE.Group();
  private deepSpaceMarkers = new Map<string, THREE.Group>();
  private europaTransferArc: THREE.Line | null = null;

  private crisisEarthElevators: {
    group: THREE.Group;
    climbers: THREE.Mesh[];
    topRadius: number;
  } | null = null;
  private crisisGWArray: THREE.Group | null = null;
  private crisisSpaceGroup = new THREE.Group();
  private staircaseProbe: THREE.Group;
  private gravityBlueSpace: THREE.Group;

  private bunkerGroup = new THREE.Group();
  private bunkerJupiterRoot = new THREE.Group();
  private bunkerSaturnRoot = new THREE.Group();
  private bunkerUranusRoot = new THREE.Group();
  private bunkerNeptuneRoot = new THREE.Group();
  private umbraCones = new Map<string, THREE.Mesh>();
  private plutoVaultGroup: THREE.Group;

  constructor(ctx: EngineContext) {
    this.ctx = ctx;
    const { assets } = ctx;

    this.group.add(new THREE.PointLight("#fff2d6", 4.5, 0, 0.22));

    for (let idx = 0; idx < SYSTEM_BODIES.solar.length; idx++) {
      const body = SYSTEM_BODIES.solar[idx];
      const cfg = PLANET_VISUALS[body.id] ?? { radius: 0.14, obliquityRad: 0, roughness: 0.84 };
      const isStar = body.kind === "star";

      const root = new THREE.Group();
      root.userData = { bodyId: body.id, baseRadius: cfg.radius };
      this.group.add(root);
      this.planetRoots.set(body.id, root);

      let mat: THREE.Material;
      if (isStar) {
        mat = ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K);
      } else if (body.id === "earth") {
        const dayMap = assets.loadImageTexture("./textures/earth.png");
        this.earthSurfaceMat = new THREE.ShaderMaterial({
          vertexShader: EARTH_SURFACE_VERTEX,
          fragmentShader: EARTH_SURFACE_FRAGMENT,
          uniforms: {
            uDayMap: { value: dayMap },
            uCloudMap: { value: assets.earthCloudsTex },
            uCityLightsMap: { value: assets.earthCityLightsTex },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uCloudOffset: { value: 0 },
          },
        });
        mat = this.earthSurfaceMat;
      } else if (body.id === "saturn") {
        const satMap = assets.loadImageTexture("./textures/saturn.jpg");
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
      } else {
        const map = cfg.texFile
          ? assets.loadImageTexture(`./textures/${cfg.texFile}`)
          : body.id === "mercury"
            ? assets.mercuryTex
            : assets.uranusTex;
        mat = new THREE.MeshStandardMaterial({
          map,
          bumpMap: cfg.isGas ? assets.gasBandBumpTex : assets.rockyBumpTex,
          bumpScale: cfg.isGas ? 0.008 : 0.018,
          roughness: cfg.roughness,
          metalness: 0.04,
        });
      }

      const surfaceMesh = new THREE.Mesh(assets.sphereHigh, mat);
      surfaceMesh.scale.setScalar(cfg.radius);
      surfaceMesh.rotation.z = cfg.obliquityRad;
      surfaceMesh.userData = { bodyId: body.id, baseRadius: cfg.radius };
      root.add(surfaceMesh);
      this.planetSurfaces.set(body.id, surfaceMesh);

      if (isStar) {
        root.add(ctx.createCoronaShell(ASTRO.SOLAR_TEFF_K, cfg.radius * 1.38));
        root.add(ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, cfg.radius * 4.0, 0.42));
      } else if (cfg.atmo) {
        if (body.id === "earth") {
          this.earthCloudsMesh = new THREE.Mesh(
            assets.sphereMed,
            new THREE.ShaderMaterial({
              vertexShader: EARTH_CLOUDS_VERTEX,
              fragmentShader: EARTH_CLOUDS_FRAGMENT,
              uniforms: {
                uCloudMap: { value: assets.earthCloudsTex },
                uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
              },
              transparent: true,
              depthWrite: false,
            }),
          );
          this.earthCloudsMesh.scale.setScalar(cfg.radius * 1.03);
          this.earthCloudsMesh.rotation.z = cfg.obliquityRad;
          root.add(this.earthCloudsMesh);
        }
        root.add(
          this.createAtmoRim(
            cfg.radius * cfg.atmo.radiusMult,
            cfg.atmo.rgb,
            cfg.atmo.intensity,
          ),
        );
      }

      if (body.id === "saturn") {
        const ringGeo = new THREE.RingGeometry(
          cfg.radius * 1.38,
          cfg.radius * 2.34,
          96,
        );
        const pos = ringGeo.attributes.position as THREE.BufferAttribute;
        const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
        const rIn = cfg.radius * 1.38;
        const rOut = cfg.radius * 2.34;
        for (let k = 0; k < pos.count; k++) {
          const r = Math.hypot(pos.getX(k), pos.getY(k));
          uv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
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
        // Mounted on non-rotating root so rings hold Saturn's fixed 26.73 deg axial tilt without wobbling!
        this.saturnRingMesh.rotation.set(Math.PI / 2 - cfg.obliquityRad, 0, 0);
        root.add(this.saturnRingMesh);
      } else if (body.id === "uranus") {
        const uRing = new THREE.Mesh(
          new THREE.RingGeometry(cfg.radius * 1.48, cfg.radius * 1.64, 56),
          new THREE.MeshBasicMaterial({
            color: "#9bc6d6",
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.36,
          }),
        );
        uRing.rotation.set(0.18, Math.PI / 2 - cfg.obliquityRad, 0);
        root.add(uRing);
      }

      this.targets.set(body.id, {
        object: root,
        flyDist: (physical) => Math.max(0.28, cfg.radius * (physical ? 1.6 : 4.2)),
        bias: "default",
      });
    }

    // Pluto + Binary Heritage Citadel
    this.group.add(this.plutoRoot);
    this.plutoRoot.userData = { bodyId: "pluto", baseRadius: 0.08 };
    const plutoTex = assets.loadImageTexture("./textures/pluto.jpg");
    this.plutoSurface = new THREE.Mesh(
      assets.sphereMed,
      new THREE.MeshStandardMaterial({
        map: plutoTex,
        bumpMap: assets.rockyBumpTex,
        bumpScale: 0.015,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    this.plutoSurface.scale.setScalar(0.08);
    this.plutoSurface.userData = { bodyId: "pluto", baseRadius: 0.08 };
    this.plutoRoot.add(this.plutoSurface);
    this.targets.set("pluto", {
      object: this.plutoRoot,
      flyDist: (physical) => (physical ? 0.18 : 0.48),
      bias: "pluto",
    });

    // Attach all 15 major planetary moons onto non-rotating planet roots
    for (const ms of MAJOR_MOONS) {
      const parentRoot =
        ms.parentId === "pluto"
          ? this.plutoRoot
          : this.planetRoots.get(ms.parentId);
      if (!parentRoot) continue;
      const mTex = assets.loadImageTexture(`./textures/${ms.texFile}`);
      const moonMesh = new THREE.Mesh(
        assets.sphereLow,
        new THREE.MeshStandardMaterial({
          map: mTex,
          roughness: 0.88,
          metalness: 0.04,
        }),
      );
      moonMesh.scale.setScalar(ms.radius);
      moonMesh.userData = { bodyId: ms.id, baseRadius: ms.radius };
      if (ms.hazeColor) {
        moonMesh.add(this.createAtmoRim(1.14, ms.hazeColor, 0.92));
      }
      parentRoot.add(moonMesh);
      this.moonMeshes.set(ms.id, { mesh: moonMesh, spec: ms });
      this.targets.set(ms.id, {
        object: moonMesh,
        flyDist: (physical) => (physical ? 0.15 : 0.34),
        bias: "default",
      });

      // Faint analytical orbit track in ecliptic frame matching MoonKeplerSpec or horizontal
      const pts: THREE.Vector3[] = [];
      const deg2rad = Math.PI / 180;
      const inc = (ms.keplerSpec?.inclinationDeg ?? 3) * deg2rad;
      const om = (ms.keplerSpec?.raanDeg ?? 0) * deg2rad;
      for (let i = 0; i <= 56; i++) {
        const p = (i / 56) * Math.PI * 2;
        const xOrb = Math.cos(p) * ms.orbitRadius;
        const yOrb = Math.sin(p) * ms.orbitRadius;
        const xEcl = Math.cos(om) * xOrb - Math.sin(om) * Math.cos(inc) * yOrb;
        const yEcl = Math.sin(om) * xOrb + Math.cos(om) * Math.cos(inc) * yOrb;
        const zEcl = Math.sin(inc) * yOrb;
        pts.push(new THREE.Vector3(xEcl, zEcl, -yEcl));
      }
      parentRoot.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: "#8fa8c8",
            transparent: true,
            opacity: 0.16,
          }),
        ),
      );
    }

    // 1 Ceres (dwarf planet anchor in Main Belt)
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
      flyDist: (physical) => (physical ? 0.18 : 0.42),
      bias: "default",
    });

    // Asteroid & Kuiper instanced rocky belts
    const beltGeo = new THREE.DodecahedronGeometry(1, 0);
    const bPos = beltGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      const disp = 0.8 + 0.34 * Math.sin(vx * 5.2 + vy * 6.7) * Math.cos(vz * 4.9);
      bPos.setXYZ(i, vx * disp, vy * disp * 0.72, vz * disp);
    }
    beltGeo.computeVertexNormals();

    const mainCount = 900;
    this.asteroidBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0.08 }),
      mainCount,
    );
    const colTmp = new THREE.Color();
    for (let i = 0; i < mainCount; i++) {
      const h1 = hashIndex(i, 1);
      const h2 = hashIndex(i, 2);
      const h3 = hashIndex(i, 3);
      this.asteroidSeeds.push({
        aAu: 2.15 + h1 * 1.12,
        angle: h2 * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.22,
        scale: 0.011 + (i % 6) * 0.0035,
      });
      const sType = i % 3 === 0;
      colTmp.setRGB(
        sType ? 0.56 + h1 * 0.14 : 0.34 + h1 * 0.1,
        sType ? 0.5 + h1 * 0.12 : 0.35 + h1 * 0.1,
        sType ? 0.42 + h1 * 0.1 : 0.38 + h1 * 0.1,
      );
      this.asteroidBeltMesh.setColorAt(i, colTmp);
    }
    if (this.asteroidBeltMesh.instanceColor) {
      this.asteroidBeltMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.asteroidBeltMesh);

    const kuiperCount = 450;
    this.kuiperBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#8ab2d4", roughness: 0.65, metalness: 0.08 }),
      kuiperCount,
    );
    for (let i = 0; i < kuiperCount; i++) {
      const h1 = hashIndex(i, 11);
      const h2 = hashIndex(i, 12);
      const h3 = hashIndex(i, 13);
      this.kuiperSeeds.push({
        aAu: 30.8 + h1 * 15.2,
        angle: h2 * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.55,
        scale: 0.014 + (i % 5) * 0.004,
      });
    }
    this.group.add(this.kuiperBeltMesh);

    this.rebuildOrbits(false);

    // Earth orbital & Book Era sub-assemblies
    this.earthInertialGroup.add(this.earthRealOrbitGroup);
    this.group.add(this.earthInertialGroup, this.deepSpaceGroup);

    this.crisisEarthElevators = buildSpaceElevators(
      0.145,
      assets.metalNormalTex,
      "space-elevator",
    );
    this.crisisEarthElevators.group.visible = false;
    this.earthInertialGroup.add(this.crisisEarthElevators.group);
    this.targets.set("space-elevator", {
      object: this.earthInertialGroup,
      flyDist: () => 0.82,
      bias: "default",
    });

    this.crisisGWArray = buildGWTransmitter(
      assets.metalNormalTex,
      assets.envMap,
      "gw-earth",
    );
    this.crisisGWArray.scale.setScalar(0.18);
    this.crisisGWArray.position.set(0.24, 0.08, 0.1);
    this.crisisGWArray.visible = false;
    this.earthInertialGroup.add(this.crisisGWArray);
    this.targets.set("gw-earth", {
      object: this.crisisGWArray,
      flyDist: () => 0.58,
      bias: "default",
    });

    // Staircase Sail Probe (keeps authentic octagonal radiation sail — never overwritten by GLB!)
    this.staircaseProbe = buildStaircaseProbe(
      assets.metalNormalTex,
      assets.envMap,
      "staircase-probe",
    );
    this.staircaseProbe.userData.baseAu = { x: 1.85, y: 1.35, z: 0.22 };
    this.crisisSpaceGroup.add(this.staircaseProbe);

    // Gravity & Blue Space Deep-Space Exploration Pair (Book II-III)
    this.gravityBlueSpace = buildGravityBlueSpacePair(
      assets.metalNormalTex,
      assets.envMap,
      assets.hullPBR,
      "gravity-bluespace",
    );
    this.gravityBlueSpace.userData.baseAu = { x: -4.2, y: 5.8, z: -0.35 };
    this.crisisSpaceGroup.add(this.gravityBlueSpace);

    this.crisisSpaceGroup.visible = false;
    this.group.add(this.crisisSpaceGroup);
    this.targets.set("staircase-probe", {
      object: this.staircaseProbe,
      flyDist: (physical) => (physical ? 0.35 : 0.92),
      bias: "default",
    });
    this.targets.set("gravity-bluespace", {
      object: this.gravityBlueSpace,
      flyDist: (physical) => (physical ? 0.42 : 1.05),
      bias: "default",
    });

    // Bunker Era: 4 Giant Shadow Bunker Clusters + Anti-Solar Umbra Shadow Cones + Pluto Vault
    const jupOffsets: [number, number, number][] = [
      [0, 0.12, 0],
      [-0.24, -0.09, 0.18],
      [0.24, -0.08, -0.16],
    ];
    for (let i = 0; i < 3; i++) {
      const city = buildBunkerCity(
        assets.metalNormalTex,
        assets.envMap,
        "bunker-jupiter",
        i === 0 ? "#ffd480" : "#80d8f8",
      );
      city.scale.setScalar(0.82);
      city.position.set(...jupOffsets[i]);
      this.bunkerJupiterRoot.add(city);
    }

    const haloCity = buildBunkerCity(
      assets.metalNormalTex,
      assets.envMap,
      "halo-city",
      "#9ce4ff",
    );
    haloCity.scale.setScalar(0.82);
    this.bunkerSaturnRoot.add(haloCity);

    const uranusCity = buildBunkerCity(
      assets.metalNormalTex,
      assets.envMap,
      "bunker-uranus",
      "#8ce8d8",
    );
    uranusCity.scale.setScalar(0.75);
    this.bunkerUranusRoot.add(uranusCity);

    const neptuneCity = buildBunkerCity(
      assets.metalNormalTex,
      assets.envMap,
      "bunker-neptune",
      "#8eb8ff",
    );
    neptuneCity.scale.setScalar(0.75);
    this.bunkerNeptuneRoot.add(neptuneCity);

    for (const [id, rad] of [
      ["jupiter", 0.34],
      ["saturn", 0.28],
      ["uranus", 0.20],
      ["neptune", 0.20],
    ] as const) {
      const coneGeo = new THREE.ConeGeometry(rad * 1.15, 2.2, 24, 1, true);
      coneGeo.translate(0, -1.1, 0);
      coneGeo.rotateX(Math.PI / 2);
      const umbra = new THREE.Mesh(
        coneGeo,
        new THREE.MeshBasicMaterial({
          color: "#09182c",
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      this.umbraCones.set(id, umbra);
      this.bunkerGroup.add(umbra);
    }

    this.plutoVaultGroup = buildPlutoVaultBeacon(
      assets.metalNormalTex,
      assets.envMap,
      "pluto-vault",
    );
    this.plutoVaultGroup.position.set(0, 0.08, 0);
    this.plutoRoot.add(this.plutoVaultGroup);
    this.bunkerGroup.add(
      this.bunkerJupiterRoot,
      this.bunkerSaturnRoot,
      this.bunkerUranusRoot,
      this.bunkerNeptuneRoot,
    );
    this.bunkerGroup.visible = false;
    this.group.add(this.bunkerGroup);

    this.targets.set("bunker-jupiter", {
      object: this.bunkerJupiterRoot,
      flyDist: (physical) => (physical ? 0.35 : 0.95),
      bias: "bunker",
    });
    this.targets.set("halo-city", {
      object: this.bunkerSaturnRoot,
      flyDist: (physical) => (physical ? 0.35 : 0.95),
      bias: "bunker",
    });
    this.targets.set("bunker-uranus", {
      object: this.bunkerUranusRoot,
      flyDist: (physical) => (physical ? 0.35 : 0.85),
      bias: "bunker",
    });
    this.targets.set("bunker-neptune", {
      object: this.bunkerNeptuneRoot,
      flyDist: (physical) => (physical ? 0.35 : 0.85),
      bias: "bunker",
    });
    this.targets.set("pluto-vault", {
      object: this.plutoVaultGroup,
      flyDist: (physical) => (physical ? 0.25 : 0.5),
      bias: "pluto",
    });

    this.lightPulseShell = new THREE.Mesh(
      assets.sphereMed,
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(...kelvinToLinearRgb(9000)) },
          uOpacity: { value: 0.17 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.group.add(this.lightPulseShell);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: true,
      ambientIntensity: 0.22,
      keyIntensity: 0,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.28,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  private createAtmoRim(
    radius: number,
    rgb: [number, number, number],
    intensity: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(
      this.ctx.assets.sphereMed,
      new THREE.ShaderMaterial({
        vertexShader: ATMOSPHERE_RIM_VERTEX,
        fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(...rgb) },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
          uIntensity: { value: intensity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
      }),
    );
    mesh.scale.setScalar(radius);
    return mesh;
  }

  private rebuildOrbits(physical: boolean): void {
    this.lastPhysical = physical;
    for (const line of this.solarOrbits.values()) {
      this.group.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.solarOrbits.clear();

    const pTmp = new THREE.Vector3();
    for (const trail of systemTrails("solar")) {
      const pts = trail.points.map((p) =>
        solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
      );
      const body = SYSTEM_BODIES.solar.find((b) => b.id === trail.id);
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({
          color: body?.color ?? "#8ca4c8",
          transparent: true,
          opacity: trail.id === "earth" ? 0.42 : 0.18,
        }),
      );
      this.group.add(line);
      this.solarOrbits.set(trail.id, line);
    }

    // Pluto full 248-yr elliptical orbital path
    const plutoPts = plutoTrailAu().map((p) =>
      solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
    );
    const plutoLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(plutoPts),
      new THREE.LineBasicMaterial({
        color: "#c5a98b",
        transparent: true,
        opacity: 0.16,
      }),
    );
    this.group.add(plutoLine);
    this.solarOrbits.set("pluto", plutoLine);

    // Rescale planet & moon meshes cleanly across overview <-> physical cube-root proportional radii
    for (const body of SYSTEM_BODIES.solar) {
      const surface = this.planetSurfaces.get(body.id);
      const root = this.planetRoots.get(body.id);
      if (!surface || !root) continue;
      const baseR = (surface.userData.baseRadius as number) || 0.15;
      if (physical) {
        const sunPhys = 0.16;
        const propR =
          body.id === "sun"
            ? sunPhys
            : Math.max(0.011, sunPhys * Math.cbrt((body.radiusKm ?? 6371) / 695700) * 0.55);
        surface.scale.setScalar(propR);
        root.scale.setScalar(1);
        for (const ch of root.children) {
          if (ch !== surface && ch instanceof THREE.Mesh && ch.material instanceof THREE.ShaderMaterial) {
            if ("uIntensity" in ch.material.uniforms) {
              ch.scale.setScalar(propR * 1.1);
            } else if ("uPlanetRadius" in ch.material.uniforms) {
              ch.scale.setScalar(propR / baseR);
              ch.material.uniforms.uPlanetRadius.value = propR;
            } else if ("uCloudMap" in ch.material.uniforms) {
              ch.scale.setScalar(propR * 1.03);
            } else if ("uTime" in ch.material.uniforms) {
              // Corona shell/sprite
              ch.scale.setScalar(propR * 1.38);
            }
          }
          if (ch instanceof THREE.Sprite) {
            ch.scale.setScalar(propR * 4.0);
          }
        }
        if (this.saturnSurfaceMat) {
          this.saturnSurfaceMat.uniforms.uRingInnerR.value = propR * 1.38;
          this.saturnSurfaceMat.uniforms.uRingOuterR.value = propR * 2.34;
        }
      } else {
        surface.scale.setScalar(baseR);
        root.scale.setScalar(1);
        for (const ch of root.children) {
          if (ch !== surface && ch instanceof THREE.Mesh && ch.material instanceof THREE.ShaderMaterial) {
            if ("uIntensity" in ch.material.uniforms) {
              ch.scale.setScalar(baseR * 1.1);
            } else if ("uPlanetRadius" in ch.material.uniforms) {
              ch.scale.setScalar(1);
              ch.material.uniforms.uPlanetRadius.value = baseR;
            } else if ("uCloudMap" in ch.material.uniforms) {
              ch.scale.setScalar(baseR * 1.03);
            } else if ("uTime" in ch.material.uniforms) {
              ch.scale.setScalar(baseR * 1.38);
            }
          }
          if (ch instanceof THREE.Sprite) {
            ch.scale.setScalar(baseR * 4.0);
          }
        }
        if (this.saturnSurfaceMat) {
          this.saturnSurfaceMat.uniforms.uRingInnerR.value = baseR * 1.38;
          this.saturnSurfaceMat.uniforms.uRingOuterR.value = baseR * 2.34;
        }
      }
    }

    if (this.plutoSurface) {
      this.plutoSurface.scale.setScalar(physical ? 0.011 : 0.08);
    }
    if (this.ceresMesh) {
      this.ceresMesh.scale.setScalar(physical ? 0.009 : 0.052);
    }
    for (const { mesh, spec } of this.moonMeshes.values()) {
      mesh.scale.setScalar(physical ? Math.max(0.004, spec.radius * 0.25) : spec.radius);
    }

    this.layoutBeltInstances(this.asteroidBeltMesh, this.asteroidSeeds, physical, 0);
    this.layoutBeltInstances(this.kuiperBeltMesh, this.kuiperSeeds, physical, 0);
  }

  private layoutBeltInstances(
    mesh: THREE.InstancedMesh | null,
    seeds: { aAu: number; angle: number; yOff: number; scale: number }[],
    physical: boolean,
    spinRad: number,
  ): void {
    if (!mesh || seeds.length === 0) return;
    const d = this.dummy;
    const scaleFactor = physical ? 0.32 : 1.0;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const rVis = solarScaleRadius(s.aAu, physical);
      const a = s.angle + spinRad;
      d.position.set(Math.cos(a) * rVis, s.yOff * scaleFactor, Math.sin(a) * rVis);
      d.rotation.set(i * 0.5 + spinRad, a, i * 0.3);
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

  private syncSpacecraftMarkers(
    spacecraft: SpacecraftEntry[],
    physical: boolean,
    solarYears: number,
  ): void {
    const { assets } = this.ctx;
    for (const sc of spacecraft) {
      let group = this.spacecraftMarkers.get(sc.id);
      let stem = this.spacecraftStems.get(sc.id);
      if (!group) {
        group =
          sc.id === "new-horizons"
            ? buildNewHorizonsProbe(assets.metalNormalTex, assets.envMap, sc.id)
            : buildVoyagerProbe(assets.metalNormalTex, assets.envMap, sc.id);
        const glbUrl = sc.id === "new-horizons" ? "./models/cassini.glb" : "./models/voyager.glb";
        upgradeGroupWithNASA_GLB(group, glbUrl, 0.45, assets, sc.id);

        this.group.add(group);
        this.spacecraftMarkers.set(sc.id, group);
        this.targets.set(sc.id, {
          object: group,
          flyDist: (phys) => (phys ? 0.35 : 0.86),
          bias: "default",
        });

        stem = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(),
            new THREE.Vector3(),
          ]),
          new THREE.LineBasicMaterial({
            color: PALETTE.amber,
            transparent: true,
            opacity: 0.32,
          }),
        );
        this.group.add(stem);
        this.spacecraftStems.set(sc.id, stem);
      }

      const launchedYears = Math.max(0, sc.launchYear - 2000);
      if (solarYears < launchedYears) {
        group.visible = false;
        if (stem) stem.visible = false;
        continue;
      }
      group.visible = true;
      group.scale.setScalar(physical ? 0.25 : 1.0);

      const prop = propagateDeepSpaceProbe(sc, solarYears);
      solarScalePoint(
        prop.positionAu.x,
        prop.positionAu.y,
        prop.positionAu.z,
        physical,
        this.tmpPos,
      );
      group.position.copy(this.tmpPos);
      group.lookAt(0, 0, 0);
      if (stem) {
        stem.visible = true;
        const attr = stem.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.setXYZ(0, this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
        attr.setXYZ(1, this.tmpPos.x, 0, this.tmpPos.z);
        attr.needsUpdate = true;
      }
    }
  }

  private initOrbitals(orbitals: OrbitalCatalog): void {
    if (this.orbitalsBuilt) return;
    this.orbitalsBuilt = true;
    const { assets } = this.ctx;
    const catEpochMs = Date.parse(orbitals.epoch);

    const addLoop = (el: OrbitalElement, a: number, maxE: number, color: string, opacity: number) => {
      const clampedEl = { ...el, eccentricity: Math.min(maxE, el.eccentricity) };
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 72; k++) {
        evaluateKeplerPoint(clampedEl, a, (k / 72) * Math.PI * 2, this.tmpKepler);
        pts.push(new THREE.Vector3(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z));
      }
      this.earthRealOrbitGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
        ),
      );
    };

    for (const st of orbitals.stations) {
      this.stationData.set(st.id, st);
      const stEpochMs = Date.parse(st.epoch);
      const deltaDays =
        Number.isFinite(stEpochMs) && Number.isFinite(catEpochMs)
          ? (catEpochMs - stEpochMs) / ASTRO.MS_PER_DAY
          : 0;
      this.stationEpochOffsetDays.set(st.id, deltaDays);

      let mesh: THREE.Group;
      if (st.id === "iss") {
        // Real altitude order: Tiangong (390km -> 0.172) < ISS (420km -> 0.194), outside 0.161 atmo rim!
        mesh = buildISSStation(assets.metalNormalTex, assets.envMap, st.id);
        mesh.scale.setScalar(0.28);
        upgradeGroupWithNASA_GLB(mesh, "./models/iss.glb", 0.036, assets, st.id);
        addLoop(st, 0.194, 0.05, PALETTE.cyan, 0.56);
      } else if (st.id === "tiangong") {
        mesh = buildTiangongStation(assets.metalNormalTex, assets.envMap, st.id);
        mesh.scale.setScalar(0.25);
        addLoop(st, 0.172, 0.05, PALETTE.amber, 0.52);
      } else {
        mesh = buildArktikaSatellite(assets.metalNormalTex, assets.envMap, st.id);
        mesh.scale.setScalar(0.28);
        const clampedEl = { ...st, eccentricity: Math.min(0.24, st.eccentricity) };
        this.stationData.set(st.id, clampedEl);
        addLoop(clampedEl, 0.215, 0.24, "#988ef2", 0.45);
      }
      this.stationMeshes.set(st.id, mesh);
      this.earthRealOrbitGroup.add(mesh);
      this.targets.set(st.id, {
        object: mesh,
        flyDist: () => 0.24,
        bias: "default",
      });
    }

    this.glonassData = orbitals.glonass;
    if (this.glonassData.length > 0) {
      this.glonassMesh = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.005, 0),
        new THREE.MeshBasicMaterial({ color: "#dfa854" }),
        this.glonassData.length,
      );
      this.earthRealOrbitGroup.add(this.glonassMesh);
    }

    this.starlinkData = orbitals.starlinkSample;
    if (this.starlinkData.length > 0) {
      this.starlinkMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.004, 0.002, 0.004),
        new THREE.MeshBasicMaterial({ color: "#72d4f0" }),
        this.starlinkData.length,
      );
      this.earthRealOrbitGroup.add(this.starlinkMesh);
    }

    for (const p of orbitals.deepSpace) {
      const m =
        p.id === "jwst"
          ? buildJWSTObservatory(assets.metalNormalTex, assets.envMap, p.id)
          : p.id === "tesla-roadster"
            ? buildStarmanRoadster(assets.metalNormalTex, assets.envMap, p.id)
            : buildEuropaClipper(assets.metalNormalTex, assets.envMap, p.id);
      if (p.id === "jwst") {
        upgradeGroupWithNASA_GLB(m, "./models/jwst.glb", 0.24, assets, p.id);
      } else if (p.id === "europa-clipper") {
        upgradeGroupWithNASA_GLB(m, "./models/juno.glb", 0.22, assets, p.id);

        // Faint dashed outbound trajectory arc toward Jupiter (Dec 2026 Earth flyby -> Apr 2030 Jupiter)
        const arcPts: THREE.Vector3[] = [];
        const pTmp = new THREE.Vector3();
        for (let k = 0; k <= 40; k++) {
          const yr = ASTRO.SOLAR_DEFAULT_YEARS + (k / 40) * 3.35;
          const pr = propagateOsculatingHeliocentric(p, yr);
          arcPts.push(solarScalePoint(pr.positionAu.x, pr.positionAu.y, pr.positionAu.z, false, pTmp).clone());
        }
        this.europaTransferArc = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(arcPts),
          new THREE.LineBasicMaterial({ color: "#6ec4db", transparent: true, opacity: 0.26 }),
        );
        this.deepSpaceGroup.add(this.europaTransferArc);
      }
      this.deepSpaceMarkers.set(p.id, m);
      this.deepSpaceGroup.add(m);
      this.targets.set(p.id, {
        object: m,
        flyDist: (phys) => (phys ? 0.28 : 0.62),
        bias: "default",
      });
    }
  }

  getTrackedTargetPosition(
    targetId: string,
    _state: ObservatoryState,
    out: THREE.Vector3,
  ): boolean {
    const entry = this.targets.get(targetId);
    if (!entry) return false;
    entry.object.getWorldPosition(out);
    return true;
  }

  onFlyToSelected(state: ObservatoryState, ctx: EngineContext): void {
    const entry = this.targets.get(state.selectedSolarBody);
    if (!entry) return;
    entry.object.getWorldPosition(this.tmpPos);
    ctx.flyToSolarTarget?.(
      this.tmpPos,
      state.selectedSolarBody,
      entry.flyDist(state.solarPhysicalScale),
      entry.bias,
    );
  }

  onPick(
    raycaster: THREE.Raycaster,
    state: ObservatoryState,
    ctx: EngineContext,
  ): boolean {
    const rawCandidates: (THREE.Object3D | null | undefined)[] = [
      ...Array.from(this.planetSurfaces.values()),
      this.plutoSurface,
      this.ceresMesh,
      ...Array.from(this.spacecraftMarkers.values()),
      ...Array.from(this.stationMeshes.values()),
      ...Array.from(this.deepSpaceMarkers.values()),
      this.crisisGWArray,
      this.staircaseProbe,
      this.gravityBlueSpace,
      this.bunkerJupiterRoot,
      this.bunkerSaturnRoot,
      this.bunkerUranusRoot,
      this.bunkerNeptuneRoot,
      this.plutoVaultGroup,
    ];
    const candidates = rawCandidates.filter(
      (obj): obj is THREE.Object3D => obj != null && isObjectTreeVisible(obj),
    );

    const hits = raycaster.intersectObjects(candidates, true);
    const bodyId = hits[0]?.object.userData?.bodyId as string | undefined;
    if (!bodyId) return false;
    const entry = this.targets.get(bodyId);
    if (!entry) return false;
    state.patch({ selectedSolarBody: bodyId });
    entry.object.getWorldPosition(this.tmpPos);
    ctx.flyToSolarTarget?.(
      this.tmpPos,
      bodyId,
      entry.flyDist(state.solarPhysicalScale),
      entry.bias,
    );
    return true;
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    if (Math.abs(state.solarYears - this.lastSolarStoreYears) > 0.02) {
      this.localSolarYears = state.solarYears;
      this.lastSolarStoreYears = state.solarYears;
    }
    if (Math.abs(state.lightPulseHours - this.lastSolarStorePulse) > 0.05) {
      this.localLightPulseHours = state.lightPulseHours;
      this.lastSolarStorePulse = state.lightPulseHours;
    }

    if (state.solarPlaying) {
      this.localSolarYears =
        (this.localSolarYears + dt * state.solarSpeed) % SYSTEM_DURATION.solar;
      if (state.lightPulseActive) {
        this.localLightPulseHours = (this.localLightPulseHours + dt * 2.2) % 26;
      }
      const nowMs = performance.now();
      if (nowMs - this.lastSolarStoreSyncMs > 90) {
        this.lastSolarStoreSyncMs = nowMs;
        this.lastSolarStoreYears = this.localSolarYears;
        this.lastSolarStorePulse = this.localLightPulseHours;
        useObservatoryStore.setState({
          solarYears: this.localSolarYears,
          lightPulseHours: this.localLightPulseHours,
        });
      }
    }

    const solarYears = this.localSolarYears;
    const physical = state.solarPhysicalScale;
    const scaleChanged = physical !== this.lastPhysical;
    if (scaleChanged) {
      this.rebuildOrbits(physical);
    }
    if (state.orbitals && !this.orbitalsBuilt) {
      this.initOrbitals(state.orbitals);
    }

    const needSolarPosUpdate =
      !Number.isFinite(this.lastSolarYears) ||
      Math.abs(solarYears - this.lastSolarYears) > 1e-6 ||
      scaleChanged;

    if (needSolarPosUpdate) {
      this.lastSolarYears = solarYears;
      const snap = systemSnapshot("solar", solarYears);
      for (const b of snap.bodies) {
        const root = this.planetRoots.get(b.id);
        if (!root) continue;
        solarScalePoint(b.position.x, b.position.y, b.position.z, physical, root.position);
      }

      const pp = plutoPositionAu(solarYears);
      solarScalePoint(pp.x, pp.y, pp.z, physical, this.plutoRoot.position);

      if (this.ceresMesh) {
        const cp = ceresPositionAu(solarYears);
        solarScalePoint(cp.x, cp.y, cp.z, physical, this.ceresMesh.position);
      }

      // Real ephemeris-driven Moon & Galilean moons + J2000 Keplerian major moons
      const earthMoonAu = earthMoonPositionAu(solarYears);
      const gmAu = galileanMoonsAu(solarYears);
      for (const { mesh, spec } of this.moonMeshes.values()) {
        if (spec.id === "moon") {
          const r = physical ? Math.max(0.03, spec.physicalAu * 0.42 * 12) : spec.orbitRadius;
          const mLen = Math.hypot(earthMoonAu.x, earthMoonAu.y, earthMoonAu.z) || 1;
          mesh.position.set(
            (earthMoonAu.x / mLen) * r,
            (earthMoonAu.z / mLen) * r,
            (-earthMoonAu.y / mLen) * r,
          );
        } else if (spec.id === "io" || spec.id === "europa" || spec.id === "ganymede" || spec.id === "callisto") {
          const gv = gmAu[spec.id];
          const gLen = Math.hypot(gv.x, gv.y, gv.z) || 1;
          const r = physical ? Math.max(0.06, spec.physicalAu * 0.42 * 8) : spec.orbitRadius;
          mesh.position.set((gv.x / gLen) * r, (gv.z / gLen) * r, (-gv.y / gLen) * r);
        } else if (spec.keplerSpec) {
          const dir = majorMoonUnitDirectionEcl(spec.keplerSpec, solarYears);
          const r = physical ? Math.max(0.032, spec.physicalAu * 0.42 * 8) : spec.orbitRadius;
          mesh.position.set(dir.x * r, dir.z * r, -dir.y * r);
        }
      }
    }

    // Smooth diurnal planetary surface spin (completely decoupled from rings & moons!)
    for (const [id, surface] of this.planetSurfaces.entries()) {
      if (id !== "sun") {
        surface.rotation.y += dt * (id === "jupiter" || id === "saturn" ? 0.35 : 0.22);
      }
    }
    if (this.earthCloudsMesh) {
      this.earthCloudsMesh.rotation.y += dt * 0.085;
      if (this.earthSurfaceMat) {
        const surf = this.planetSurfaces.get("earth");
        this.earthSurfaceMat.uniforms.uCloudOffset.value =
          (this.earthCloudsMesh.rotation.y - (surf?.rotation.y ?? 0)) / (Math.PI * 2);
      }
    }
    if (this.plutoSurface) this.plutoSurface.rotation.y += dt * 0.14;

    // Update Saturn analytical ring/globe shadow uniforms
    const saturnRoot = this.planetRoots.get("saturn");
    if (saturnRoot && this.saturnSurfaceMat && this.saturnRingMat && this.saturnRingMesh) {
      saturnRoot.getWorldPosition(this.tmpPos);
      this.saturnSurfaceMat.uniforms.uPlanetCenter.value.copy(this.tmpPos);
      this.saturnRingMat.uniforms.uPlanetCenter.value.copy(this.tmpPos);
      this.saturnRingMesh.getWorldQuaternion(this.tmpRingQuat);
      this.tmpRingNorm.set(0, 0, 1).applyQuaternion(this.tmpRingQuat).normalize();
      this.saturnSurfaceMat.uniforms.uRingNormal.value.copy(this.tmpRingNorm);
    }

    const isReal = state.solarEra === "real-2026";
    const hasElevators =
      state.solarEra === "crisis-deterrence" || state.solarEra === "bunker-era";
    this.earthRealOrbitGroup.visible = isReal && !physical;
    this.deepSpaceGroup.visible = isReal;
    if (this.europaTransferArc) this.europaTransferArc.visible = isReal && !physical;
    if (this.crisisEarthElevators) {
      this.crisisEarthElevators.group.visible = hasElevators && !physical;
    }
    if (this.crisisGWArray) {
      this.crisisGWArray.visible = state.solarEra === "crisis-deterrence" && !physical;
      if (this.crisisGWArray.visible) {
        const rotor = this.crisisGWArray.userData.rotor as THREE.Group | undefined;
        const ring = this.crisisGWArray.userData.waveRing as THREE.Mesh | undefined;
        if (rotor) rotor.rotation.z += dt * 1.4;
        if (ring) {
          const pulse = 1 + 0.35 * ((elapsed * 0.9) % 1);
          ring.scale.setScalar(pulse);
          (ring.material as THREE.MeshBasicMaterial).opacity =
            0.72 * (1 - ((elapsed * 0.9) % 1));
        }
      }
    }
    this.crisisSpaceGroup.visible = state.solarEra === "crisis-deterrence";
    this.bunkerGroup.visible = state.solarEra === "bunker-era";
    this.plutoVaultGroup.visible = state.solarEra === "bunker-era";

    const earthRoot = this.planetRoots.get("earth");
    if (earthRoot) {
      this.earthInertialGroup.position.copy(earthRoot.position);
    }

    if (isReal && state.orbitals && this.earthRealOrbitGroup.visible && earthRoot) {
      const nowMs = performance.now();
      const camDistEarth = this.ctx.scene
        ? earthRoot.position.length() + 1
        : 5;
      const updateRateMs = camDistEarth > 3.5 ? 45 : 0;

      for (const [stId, mesh] of this.stationMeshes.entries()) {
        const el = this.stationData.get(stId);
        if (!el) continue;
        const a = stId === "iss" ? 0.194 : stId === "tiangong" ? 0.172 : 0.215;
        const epShiftDays = this.stationEpochOffsetDays.get(stId) ?? 0;
        const meanMotionRadPerDay = el.meanMotion * Math.PI * 2;
        const phase =
          epShiftDays * meanMotionRadPerDay + elapsed * el.meanMotion * 0.04;
        evaluateKeplerPoint(el, a, phase, this.tmpKepler);
        mesh.position.set(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z);
        mesh.lookAt(earthRoot.position);
      }

      if (nowMs - this.lastOrbitalsUpdateMs >= updateRateMs) {
        this.lastOrbitalsUpdateMs = nowMs;
        if (this.glonassMesh) {
          const d = this.dummy;
          for (let i = 0; i < this.glonassData.length; i++) {
            const el = this.glonassData[i];
            evaluateKeplerPoint(el, 0.22, elapsed * el.meanMotion * 0.04, this.tmpKepler);
            d.position.set(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z);
            d.rotation.set(elapsed + i, i, 0);
            d.scale.setScalar(1);
            d.updateMatrix();
            this.glonassMesh.setMatrixAt(i, d.matrix);
          }
          this.glonassMesh.instanceMatrix.needsUpdate = true;
        }

        if (this.starlinkMesh) {
          const d = this.dummy;
          for (let i = 0; i < this.starlinkData.length; i++) {
            const el = this.starlinkData[i];
            evaluateKeplerPoint(
              el,
              0.204 + (i % 4) * 0.0025,
              elapsed * el.meanMotion * 0.04,
              this.tmpKepler,
            );
            d.position.set(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z);
            d.rotation.set(0, elapsed + i, 0);
            d.scale.setScalar(1);
            d.updateMatrix();
            this.starlinkMesh.setMatrixAt(i, d.matrix);
          }
          this.starlinkMesh.instanceMatrix.needsUpdate = true;
        }
      }
    }

    if (isReal && state.orbitals && needSolarPosUpdate) {
      for (const p of state.orbitals.deepSpace) {
        const marker = this.deepSpaceMarkers.get(p.id);
        if (!marker) continue;
        marker.scale.setScalar(physical ? 0.35 : 1.0);
        if (p.id === "jwst" && earthRoot) {
          const earthDir = this.tmpDir.copy(earthRoot.position).normalize();
          const l2Offset = physical ? 0.015 : 0.355;
          marker.position
            .copy(earthRoot.position)
            .addScaledVector(earthDir, l2Offset);
          marker.position.y += physical ? 0.005 : 0.03;
          marker.lookAt(earthRoot.position);
        } else {
          const prop = propagateOsculatingHeliocentric(p, solarYears);
          solarScalePoint(
            prop.positionAu.x,
            prop.positionAu.y,
            prop.positionAu.z,
            physical,
            marker.position,
          );
          if (!physical && earthRoot && p.id === "europa-clipper") {
            if (marker.position.distanceTo(earthRoot.position) < 0.42) {
              const earthDir = this.tmpDir.copy(earthRoot.position).normalize();
              marker.position.x -= earthDir.z * 0.38;
              marker.position.z += earthDir.x * 0.38;
              marker.position.y += 0.06;
            }
          }
          marker.lookAt(0, 0, 0);
        }
      }
    }

    if (hasElevators && this.crisisEarthElevators) {
      const { climbers, topRadius } = this.crisisEarthElevators;
      for (let i = 0; i < climbers.length; i++) {
        const cyc = (elapsed * 0.28 + i * 0.33) % 1;
        const tri = 1 - Math.abs(cyc * 2 - 1);
        climbers[i].position.x = THREE.MathUtils.lerp(0.155, topRadius * 0.94, tri);
      }
    }

    if (state.solarEra === "crisis-deterrence") {
      const spAu = this.staircaseProbe.userData.baseAu as { x: number; y: number; z: number };
      solarScalePoint(spAu.x, spAu.y, spAu.z, physical, this.staircaseProbe.position);
      this.staircaseProbe.scale.setScalar(physical ? 0.32 : 1.0);
      this.staircaseProbe.lookAt(0, 0, 0);

      const gbAu = this.gravityBlueSpace.userData.baseAu as { x: number; y: number; z: number };
      solarScalePoint(gbAu.x, gbAu.y, gbAu.z, physical, this.gravityBlueSpace.position);
      this.gravityBlueSpace.scale.setScalar(physical ? 0.32 : 1.0);
      this.gravityBlueSpace.lookAt(0, 0, 0);
    }

    if (state.solarEra === "bunker-era") {
      const bunkerPlacements: [string, THREE.Group, number][] = [
        ["jupiter", this.bunkerJupiterRoot, physical ? 0.38 : 1.12],
        ["saturn", this.bunkerSaturnRoot, physical ? 0.38 : 1.28],
        ["uranus", this.bunkerUranusRoot, physical ? 0.32 : 0.82],
        ["neptune", this.bunkerNeptuneRoot, physical ? 0.32 : 0.78],
      ];
      for (const [id, root, offset] of bunkerPlacements) {
        const planet = this.planetRoots.get(id);
        if (!planet) continue;
        this.tmpDir.copy(planet.position).normalize();
        root.position.copy(planet.position).addScaledVector(this.tmpDir, offset);
        root.scale.setScalar(physical ? 0.32 : 1.0);
        root.lookAt(planet.position);
        for (const ch of root.children) {
          const sp = ch.userData.spinner as THREE.Group | undefined;
          if (sp) sp.rotation.z += dt * 0.45;
        }
        const cone = this.umbraCones.get(id);
        if (cone) {
          cone.position.copy(planet.position);
          cone.lookAt(this.tmpPos.copy(planet.position).add(this.tmpDir));
          cone.scale.setScalar(physical ? 0.28 : 1.0);
        }
      }
      this.plutoVaultGroup.scale.setScalar(physical ? 0.25 : 1.0);
    }

    // Throttle belt matrix updates when spinning slowly
    const nowBeltMs = performance.now();
    if (nowBeltMs - this.lastBeltUploadMs > 50) {
      this.lastBeltUploadMs = nowBeltMs;
      if (this.asteroidBeltMesh) this.asteroidBeltMesh.rotation.y = elapsed * 0.015;
      if (this.kuiperBeltMesh) this.kuiperBeltMesh.rotation.y = elapsed * 0.004;
    }

    if (
      this.lastSpacecraftPhysical !== physical ||
      !Number.isFinite(this.lastSpacecraftYears) ||
      Math.abs(solarYears - this.lastSpacecraftYears) > 0.02 ||
      this.spacecraftMarkers.size !== state.spacecraft.length
    ) {
      this.syncSpacecraftMarkers(state.spacecraft, physical, solarYears);
      this.lastSpacecraftPhysical = physical;
      this.lastSpacecraftYears = solarYears;
    }

    const ui = UI_STRINGS[state.locale];
    const selectedId = state.selectedSolarBody;

    if (state.lightPulseActive) {
      const cAu = this.localLightPulseHours * ASTRO.AU_PER_LIGHT_HOUR;
      const rVis = Math.max(physical ? 0.05 : 0.85, solarScaleRadius(cAu, physical));
      const fadeIn = THREE.MathUtils.smoothstep(this.localLightPulseHours, 0, 1.4);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(this.localLightPulseHours, 22.5, 26.0);
      this.lightPulseShell.visible = fadeOut > 0.01;
      this.lightPulseShell.scale.setScalar(rVis);
      const mat = this.lightPulseShell.material as THREE.ShaderMaterial;
      mat.uniforms.uOpacity.value = 0.24 * fadeIn * fadeOut;
      if (this.lightPulseShell.visible) {
        const scrWave = ctx.projectToScreen(this.tmpPos.set(rVis * 0.88, 0.35, 0));
        labelsOut.push({
          id: "solar-light-wave",
          text: ui.sceneLabels.lightWaveFront,
          subtext: `${this.localLightPulseHours.toFixed(1)} ${ui.units.h}`,
          x: scrWave.x,
          y: scrWave.y,
          visible: scrWave.visible,
          accent: true,
        });
      }
    } else {
      this.lightPulseShell.visible = false;
    }

    for (const id of ["earth", "mars", "jupiter", "saturn", "neptune"] as const) {
      const root = this.planetRoots.get(id);
      const surf = this.planetSurfaces.get(id);
      if (!root || !surf) continue;
      this.tmpPos.copy(root.position);
      this.tmpPos.y += surf.scale.y * 1.45;
      const scr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: `solar-${id}`,
        text: ui.solarBodyNames[id],
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === id,
      });
    }

    if (this.plutoSurface) {
      this.tmpPos.copy(this.plutoRoot.position);
      this.tmpPos.y += this.plutoSurface.scale.y * 1.8 + 0.08;
      const scr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "solar-pluto",
        text:
          state.solarEra === "bunker-era"
            ? ui.sceneLabels.plutoHeritage
            : ui.solarBodyNames.pluto,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === "pluto" || selectedId === "pluto-vault",
      });
    }

    if (isReal && state.orbitals) {
      for (const p of state.orbitals.deepSpace) {
        const m = this.deepSpaceMarkers.get(p.id);
        if (!m) continue;
        this.tmpPos.copy(m.position);
        this.tmpPos.y += 0.24 * m.scale.y;
        const scr = ctx.projectToScreen(this.tmpPos);
        labelsOut.push({
          id: `ds-${p.id}`,
          text:
            p.id === "jwst"
              ? ui.sceneLabels.jwstShort
              : p.id === "tesla-roadster"
                ? ui.sceneLabels.starmanShort
                : ui.sceneLabels.europaClipperShort,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: selectedId === p.id,
        });
      }
      if (
        (selectedId === "iss" || selectedId === "tiangong" || selectedId === "arktika-m1") &&
        this.stationMeshes.has(selectedId)
      ) {
        this.stationMeshes.get(selectedId)!.getWorldPosition(this.tmpPos);
        this.tmpPos.y += 0.09;
        const scr = ctx.projectToScreen(this.tmpPos);
        labelsOut.push({
          id: `orb-${selectedId}`,
          text:
            selectedId === "iss"
              ? ui.sceneLabels.issShort
              : selectedId === "tiangong"
                ? ui.sceneLabels.tiangongShort
                : ui.sceneLabels.arktikaShort,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: true,
        });
      }
    } else if (state.solarEra === "crisis-deterrence") {
      this.tmpPos.copy(this.staircaseProbe.position);
      this.tmpPos.y += 0.34;
      const scr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "era-staircase",
        text: ui.sceneLabels.staircaseProbe,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === "staircase-probe",
      });

      this.tmpPos.copy(this.gravityBlueSpace.position);
      this.tmpPos.y += 0.34;
      const scrGb = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "era-gravity-bluespace",
        text: ui.sceneLabels.gravityBluespaceShort,
        x: scrGb.x,
        y: scrGb.y,
        visible: scrGb.visible,
        accent: selectedId === "gravity-bluespace",
      });
    } else if (state.solarEra === "bunker-era") {
      for (const [id, root, lbl] of [
        ["bunker-jupiter", this.bunkerJupiterRoot, ui.sceneLabels.bunkerJupiter],
        ["halo-city", this.bunkerSaturnRoot, ui.sceneLabels.haloCity],
        ["bunker-uranus", this.bunkerUranusRoot, ui.sceneLabels.bunkerUranus],
        ["bunker-neptune", this.bunkerNeptuneRoot, ui.sceneLabels.bunkerNeptune],
      ] as const) {
        this.tmpPos.copy(root.position);
        this.tmpPos.y += 0.32;
        const scrB = ctx.projectToScreen(this.tmpPos);
        labelsOut.push({
          id: `era-${id}`,
          text: lbl,
          x: scrB.x,
          y: scrB.y,
          visible: scrB.visible,
          accent: selectedId === id,
        });
      }
    }

    for (const sc of state.spacecraft) {
      const marker = this.spacecraftMarkers.get(sc.id);
      if (!marker || !marker.visible) continue;
      const prop = propagateDeepSpaceProbe(sc, solarYears);
      this.tmpPos.copy(marker.position);
      this.tmpPos.y += 0.32 * marker.scale.y;
      const scr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: `sc-${sc.id}`,
        text: sc.name[state.locale],
        subtext: `${prop.distanceAu.toFixed(1)} ${ui.units.au}`,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === sc.id,
      });
    }
  }

  dispose(ctx: EngineContext): void {
    disposeObjectTree(
      this.group,
      ctx.assets.protectedTextures,
      ctx.assets.protectedGeometries,
      ctx.assets.protectedMaterials,
    );
  }
}
