/**
 * Act 01 — Solar System, Real 2026 Spacecraft GLBs, Orbits & Book Epochs.
 */

import * as THREE from "three";
import { ASTRO } from "../../domain/constants";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { evaluateKeplerPoint } from "../../domain/kepler";
import { hashIndex } from "../../domain/random";
import {
  propagateDeepSpaceProbe,
  SYSTEM_BODIES,
  systemSnapshot,
  systemTrails,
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
  buildISSStation,
  buildJWSTObservatory,
  buildPlutoVaultBeacon,
  buildSpaceElevators,
  buildStaircaseProbe,
  buildStarmanRoadster,
  buildTiangongStation,
} from "../orbitalModels";
import { PALETTE } from "../palette";
import { createPlanetBumpTexture } from "../proceduralTextures";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
} from "../shaders";
import { buildNewHorizonsProbe, buildVoyagerProbe } from "../spacecraftModels";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

export function solarScaleRadius(rAu: number, physical: boolean): number {
  if (physical) return rAu * 0.42;
  return rAu > 1e-6 ? 1.35 + 2.65 * Math.log1p(rAu) : 0;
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
  texFile?: string;
  isGas?: boolean;
  roughness: number;
  atmo?: { radiusMult: number; rgb: [number, number, number]; intensity: number };
}

const PLANET_VISUALS: Record<string, PlanetVisualConfig> = {
  sun: { radius: 0.82, roughness: 1 },
  mercury: { radius: 0.19, roughness: 0.84 },
  venus: {
    radius: 0.23,
    texFile: "venus.jpg",
    roughness: 0.84,
    atmo: { radiusMult: 1.09, rgb: [0.95, 0.78, 0.45], intensity: 0.95 },
  },
  earth: {
    radius: 0.24,
    texFile: "earth.png",
    roughness: 0.72,
    atmo: { radiusMult: 1.11, rgb: [0.35, 0.72, 1.35], intensity: 1.35 },
  },
  mars: {
    radius: 0.19,
    texFile: "mars.jpg",
    roughness: 0.84,
    atmo: { radiusMult: 1.08, rgb: [0.92, 0.48, 0.28], intensity: 0.65 },
  },
  jupiter: { radius: 0.44, texFile: "jupiter.jpg", isGas: true, roughness: 0.84 },
  saturn: { radius: 0.37, texFile: "saturn.jpg", isGas: true, roughness: 0.84 },
  uranus: { radius: 0.28, isGas: true, roughness: 0.84 },
  neptune: { radius: 0.28, texFile: "neptune.jpg", isGas: true, roughness: 0.84 },
};

interface MoonSpec {
  id: string;
  parentId: string;
  texFile: string;
  radius: number;
  orbitRadius: number;
  speed: number;
  phase: number;
  inclination: number;
  hazeColor?: [number, number, number];
}

const MAJOR_MOONS: MoonSpec[] = [
  { id: "moon", parentId: "earth", texFile: "moon.jpg", radius: 0.068, orbitRadius: 0.72, speed: 2.2, phase: 0.7, inclination: 0.09 },
  { id: "io", parentId: "jupiter", texFile: "io.jpg", radius: 0.056, orbitRadius: 0.64, speed: 3.4, phase: 0.2, inclination: 0.02 },
  { id: "europa", parentId: "jupiter", texFile: "europa.jpg", radius: 0.052, orbitRadius: 0.82, speed: 2.1, phase: 1.9, inclination: 0.03 },
  { id: "ganymede", parentId: "jupiter", texFile: "ganymede.jpg", radius: 0.072, orbitRadius: 1.04, speed: 1.35, phase: 3.6, inclination: 0.02 },
  { id: "callisto", parentId: "jupiter", texFile: "callisto.jpg", radius: 0.064, orbitRadius: 1.28, speed: 0.85, phase: 5.1, inclination: 0.04 },
  { id: "enceladus", parentId: "saturn", texFile: "enceladus.jpg", radius: 0.038, orbitRadius: 0.96, speed: 2.6, phase: 1.1, inclination: 0.02 },
  { id: "titan", parentId: "saturn", texFile: "titan.jpg", radius: 0.076, orbitRadius: 1.28, speed: 1.05, phase: 3.9, inclination: 0.04, hazeColor: [0.95, 0.68, 0.28] },
];

interface TargetEntry {
  object: THREE.Object3D;
  flyDist: (physical: boolean) => number;
  bias: "bunker" | "pluto" | "default";
}

export class SolarSystemScene implements ISceneController {
  readonly actId = "red-coast" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [0, 8.6, 15.8],
    target: [0, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.22,
    maxDistance: 85,
  };

  private readonly ctx: EngineContext;
  private solarMeshes = new Map<string, THREE.Mesh>();
  private moonMeshes = new Map<string, { mesh: THREE.Mesh; spec: MoonSpec }>();
  private targets = new Map<string, TargetEntry>();
  private earthCloudsMesh: THREE.Mesh | null = null;
  private plutoMesh: THREE.Mesh | null = null;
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
  private localSolarYears = useObservatoryStore.getState().solarYears;
  private localLightPulseHours = useObservatoryStore.getState().lightPulseHours;
  private lastSolarStoreYears = this.localSolarYears;
  private lastSolarStorePulse = this.localLightPulseHours;
  private lastSolarStoreSyncMs = 0;

  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpKepler = { x: 0, y: 0, z: 0 };

  private earthInertialGroup = new THREE.Group();
  private earthRealOrbitGroup = new THREE.Group();
  private stationMeshes = new Map<string, THREE.Group>();
  private stationData = new Map<string, OrbitalElement>();
  private glonassMesh: THREE.InstancedMesh | null = null;
  private glonassData: OrbitalElement[] = [];
  private starlinkMesh: THREE.InstancedMesh | null = null;
  private starlinkData: OrbitalElement[] = [];
  private orbitalsBuilt = false;
  private deepSpaceGroup = new THREE.Group();
  private deepSpaceMarkers = new Map<string, THREE.Group>();

  private crisisEarthElevators: {
    group: THREE.Group;
    climbers: THREE.Mesh[];
    topRadius: number;
  } | null = null;
  private crisisSpaceGroup = new THREE.Group();
  private staircaseProbe: THREE.Group;
  private bunkerGroup = new THREE.Group();
  private bunkerJupiterRoot = new THREE.Group();
  private bunkerSaturnHalo: THREE.Group;
  private plutoVaultGroup: THREE.Group;

  constructor(ctx: EngineContext) {
    this.ctx = ctx;
    const { assets } = ctx;

    this.group.add(new THREE.PointLight("#fff2d6", 4.5, 0, 0.22));

    for (let idx = 0; idx < SYSTEM_BODIES.solar.length; idx++) {
      const body = SYSTEM_BODIES.solar[idx];
      const cfg = PLANET_VISUALS[body.id] ?? { radius: 0.19, roughness: 0.84 };
      const isStar = body.kind === "star";

      let mat: THREE.Material;
      if (isStar) {
        mat = ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K);
      } else {
        const map = cfg.texFile
          ? assets.loadImageTexture(`./textures/${cfg.texFile}`)
          : body.id === "mercury"
            ? assets.mercuryTex
            : assets.uranusTex;
        const bumpMap = createPlanetBumpTexture(
          101 + idx * 37,
          Boolean(cfg.isGas),
          assets.maxAnisotropy,
        );
        mat = new THREE.MeshStandardMaterial({
          map,
          bumpMap,
          bumpScale: cfg.isGas ? 0.008 : 0.018,
          roughness: cfg.roughness,
          metalness: 0.04,
        });
      }

      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(cfg.radius, 42, 26),
        mat,
      );
      mesh.userData = { bodyId: body.id, baseRadius: cfg.radius };

      if (isStar) {
        mesh.add(ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, cfg.radius * 4.0, 0.44));
      } else if (cfg.atmo) {
        if (body.id === "earth") {
          this.earthCloudsMesh = new THREE.Mesh(
            new THREE.SphereGeometry(cfg.radius * 1.032, 34, 22),
            new THREE.MeshStandardMaterial({
              map: assets.earthCloudsTex,
              transparent: true,
              depthWrite: false,
              roughness: 0.92,
            }),
          );
          mesh.add(this.earthCloudsMesh);
        }
        mesh.add(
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
          72,
        );
        const pos = ringGeo.attributes.position as THREE.BufferAttribute;
        const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
        const rIn = cfg.radius * 1.38;
        const rOut = cfg.radius * 2.34;
        for (let k = 0; k < pos.count; k++) {
          const r = Math.hypot(pos.getX(k), pos.getY(k));
          uv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        const ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshStandardMaterial({
            map: assets.saturnRingTex,
            side: THREE.DoubleSide,
            transparent: true,
            roughness: 0.78,
          }),
        );
        ring.rotation.x = Math.PI / 2 - 0.44;
        mesh.add(ring);
      } else if (body.id === "uranus") {
        const uRing = new THREE.Mesh(
          new THREE.RingGeometry(cfg.radius * 1.48, cfg.radius * 1.62, 56),
          new THREE.MeshBasicMaterial({
            color: "#9bc6d6",
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.36,
          }),
        );
        uRing.rotation.y = 0.2;
        mesh.add(uRing);
      }

      this.group.add(mesh);
      this.solarMeshes.set(body.id, mesh);
      this.targets.set(body.id, {
        object: mesh,
        flyDist: (physical) => Math.max(0.5, cfg.radius * (physical ? 1.8 : 4.2)),
        bias: "default",
      });
    }

    for (const ms of MAJOR_MOONS) {
      const parent = this.solarMeshes.get(ms.parentId);
      if (!parent) continue;
      const mTex = assets.loadImageTexture(`./textures/${ms.texFile}`);
      const moonMesh = new THREE.Mesh(
        new THREE.SphereGeometry(ms.radius, 24, 16),
        new THREE.MeshStandardMaterial({
          map: mTex,
          roughness: 0.88,
          metalness: 0.04,
        }),
      );
      moonMesh.userData = { bodyId: ms.id, baseRadius: ms.radius };
      if (ms.hazeColor) {
        moonMesh.add(this.createAtmoRim(ms.radius * 1.14, ms.hazeColor, 0.95));
      }
      parent.add(moonMesh);
      this.moonMeshes.set(ms.id, { mesh: moonMesh, spec: ms });
      this.targets.set(ms.id, {
        object: moonMesh,
        flyDist: (physical) => (physical ? 0.25 : 0.42),
        bias: "default",
      });

      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 56; i++) {
        const a = (i / 56) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            Math.cos(a) * ms.orbitRadius,
            Math.sin(a) * ms.orbitRadius * Math.sin(ms.inclination),
            Math.sin(a) * ms.orbitRadius * Math.cos(ms.inclination),
          ),
        );
      }
      parent.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({
            color: "#8fa8c8",
            transparent: true,
            opacity: 0.18,
          }),
        ),
      );
    }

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
        yOff: (h3 - 0.5) * 0.24,
        scale: 0.014 + (i % 6) * 0.0045,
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
        yOff: (h3 - 0.5) * 0.65,
        scale: 0.018 + (i % 5) * 0.0055,
      });
    }
    this.group.add(this.kuiperBeltMesh);

    this.rebuildOrbits(false);

    const plutoTex = assets.loadImageTexture("./textures/pluto.jpg");
    this.plutoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 28, 18),
      new THREE.MeshStandardMaterial({
        map: plutoTex,
        bumpMap: createPlanetBumpTexture(999, false, assets.maxAnisotropy),
        bumpScale: 0.015,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    this.plutoMesh.userData = { bodyId: "pluto", baseRadius: 0.15 };
    this.plutoMesh.position.set(11.2, -0.8, 7.6);
    this.group.add(this.plutoMesh);
    this.targets.set("pluto", {
      object: this.plutoMesh,
      flyDist: (physical) => (physical ? 0.25 : 0.65),
      bias: "pluto",
    });

    this.earthInertialGroup.add(this.earthRealOrbitGroup);
    this.group.add(this.earthInertialGroup, this.deepSpaceGroup);

    const earthMesh = this.solarMeshes.get("earth");
    if (earthMesh) {
      this.crisisEarthElevators = buildSpaceElevators(
        0.24,
        assets.metalNormalTex,
        "space-elevator",
      );
      this.crisisEarthElevators.group.visible = false;
      earthMesh.add(this.crisisEarthElevators.group);
      this.targets.set("space-elevator", {
        object: earthMesh,
        flyDist: () => 1.15,
        bias: "default",
      });
    }

    this.staircaseProbe = buildStaircaseProbe(
      assets.metalNormalTex,
      assets.envMap,
      "staircase-probe",
    );
    this.staircaseProbe.position.set(4.8, 0.28, -4.4);
    upgradeGroupWithNASA_GLB(
      this.staircaseProbe,
      "./models/parker.glb",
      0.56,
      assets,
      "staircase-probe",
    );
    this.crisisSpaceGroup.add(this.staircaseProbe);
    this.crisisSpaceGroup.visible = false;
    this.group.add(this.crisisSpaceGroup);
    this.targets.set("staircase-probe", {
      object: this.staircaseProbe,
      flyDist: () => 1.28,
      bias: "default",
    });

    const jupOffsets: [number, number, number][] = [
      [0, 0.14, 0],
      [-0.28, -0.1, 0.24],
      [0.28, -0.08, -0.22],
    ];
    for (let i = 0; i < 3; i++) {
      const city = buildBunkerCity(
        assets.metalNormalTex,
        assets.envMap,
        "bunker-jupiter",
        i === 0 ? "#ffd480" : "#80d8f8",
      );
      city.position.set(...jupOffsets[i]);
      this.bunkerJupiterRoot.add(city);
    }
    this.bunkerSaturnHalo = buildBunkerCity(
      assets.metalNormalTex,
      assets.envMap,
      "halo-city",
      "#9ce4ff",
    );
    this.plutoVaultGroup = buildPlutoVaultBeacon(
      assets.metalNormalTex,
      assets.envMap,
      "pluto-vault",
    );
    this.plutoVaultGroup.position.set(0, 0.145, 0);
    this.plutoMesh.add(this.plutoVaultGroup);
    this.bunkerGroup.add(this.bunkerJupiterRoot, this.bunkerSaturnHalo);
    this.bunkerGroup.visible = false;
    this.group.add(this.bunkerGroup);

    this.targets.set("bunker-jupiter", {
      object: this.bunkerJupiterRoot,
      flyDist: () => 1.28,
      bias: "bunker",
    });
    this.targets.set("halo-city", {
      object: this.bunkerSaturnHalo,
      flyDist: () => 1.28,
      bias: "bunker",
    });
    this.targets.set("pluto-vault", {
      object: this.plutoVaultGroup,
      flyDist: () => 0.62,
      bias: "pluto",
    });

    this.lightPulseShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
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
      ambientIntensity: 0.24,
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
    return new THREE.Mesh(
      new THREE.SphereGeometry(radius, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: ATMOSPHERE_RIM_VERTEX,
        fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(...rgb) },
          uIntensity: { value: intensity },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
      }),
    );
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

    for (const body of SYSTEM_BODIES.solar) {
      const mesh = this.solarMeshes.get(body.id);
      if (!mesh) continue;
      if (physical) {
        const physR = Math.max(
          0.025,
          ((body.radiusKm ?? 6371) / ASTRO.AU_KM) * 0.42 * 24,
        );
        mesh.scale.setScalar(physR / (mesh.userData.baseRadius as number));
      } else {
        mesh.scale.setScalar(1);
      }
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
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const rVis = solarScaleRadius(s.aAu, physical);
      const a = s.angle + spinRad;
      d.position.set(Math.cos(a) * rVis, s.yOff, Math.sin(a) * rVis);
      d.rotation.set(i * 0.5 + spinRad, a, i * 0.3);
      d.scale.set(s.scale, s.scale * 0.72, s.scale * 1.15);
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
        upgradeGroupWithNASA_GLB(group, glbUrl, 0.55, assets, sc.id);

        this.group.add(group);
        this.spacecraftMarkers.set(sc.id, group);
        this.targets.set(sc.id, {
          object: group,
          flyDist: () => 0.92,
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

    const addLoop = (el: OrbitalElement, a: number, color: string, opacity: number) => {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 72; k++) {
        evaluateKeplerPoint(el, a, (k / 72) * Math.PI * 2, this.tmpKepler);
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
      let mesh: THREE.Group;
      if (st.id === "iss") {
        mesh = buildISSStation(assets.metalNormalTex, assets.envMap, st.id);
        upgradeGroupWithNASA_GLB(mesh, "./models/iss.glb", 0.16, assets, st.id);
        addLoop(st, 0.34, PALETTE.cyan, 0.58);
      } else if (st.id === "tiangong") {
        mesh = buildTiangongStation(assets.metalNormalTex, assets.envMap, st.id);
        addLoop(st, 0.355, PALETTE.amber, 0.55);
      } else {
        mesh = buildArktikaSatellite(assets.metalNormalTex, assets.envMap, st.id);
        const aMolniya = 0.31 / (1 - Math.min(0.75, st.eccentricity));
        addLoop(st, aMolniya, "#988ef2", 0.45);
      }
      this.stationMeshes.set(st.id, mesh);
      this.earthRealOrbitGroup.add(mesh);
      this.targets.set(st.id, {
        object: mesh,
        flyDist: () => 0.48,
        bias: "default",
      });
    }

    this.glonassData = orbitals.glonass;
    if (this.glonassData.length > 0) {
      this.glonassMesh = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.011, 0),
        new THREE.MeshBasicMaterial({ color: "#dfa854" }),
        this.glonassData.length,
      );
      this.earthRealOrbitGroup.add(this.glonassMesh);
    }

    this.starlinkData = orbitals.starlinkSample;
    if (this.starlinkData.length > 0) {
      this.starlinkMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.009, 0.004, 0.009),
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
        upgradeGroupWithNASA_GLB(m, "./models/jwst.glb", 0.34, assets, p.id);
      } else if (p.id === "europa-clipper") {
        upgradeGroupWithNASA_GLB(m, "./models/juno.glb", 0.3, assets, p.id);
      }
      this.deepSpaceMarkers.set(p.id, m);
      this.deepSpaceGroup.add(m);
      this.targets.set(p.id, {
        object: m,
        flyDist: () => 0.68,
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
    const pickTargets: THREE.Object3D[] = [
      ...Array.from(this.solarMeshes.values()),
      ...(this.plutoMesh ? [this.plutoMesh] : []),
      ...Array.from(this.spacecraftMarkers.values()),
      ...Array.from(this.stationMeshes.values()),
      ...Array.from(this.deepSpaceMarkers.values()),
      this.bunkerJupiterRoot,
      this.bunkerSaturnHalo,
      this.staircaseProbe,
    ];
    const hits = raycaster.intersectObjects(pickTargets, true);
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
      this.localSolarYears = (this.localSolarYears + dt * state.solarSpeed) % 100;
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
        const m = this.solarMeshes.get(b.id);
        if (!m) continue;
        solarScalePoint(b.position.x, b.position.y, b.position.z, physical, m.position);
      }
    }

    for (const [id, m] of this.solarMeshes.entries()) {
      if (id !== "sun") {
        m.rotation.y += dt * (id === "jupiter" || id === "saturn" ? 0.35 : 0.22);
      }
    }
    if (this.earthCloudsMesh) {
      this.earthCloudsMesh.rotation.y += dt * 0.085;
    }
    if (this.plutoMesh && state.orbitals?.pluto) {
      if (needSolarPosUpdate) {
        const pp = propagateDeepSpaceProbe(state.orbitals.pluto, solarYears);
        solarScalePoint(
          pp.positionAu.x,
          pp.positionAu.y,
          pp.positionAu.z,
          physical,
          this.plutoMesh.position,
        );
      }
      this.plutoMesh.rotation.y += dt * 0.14;
    }

    for (const { mesh, spec } of this.moonMeshes.values()) {
      const a = elapsed * spec.speed * 0.35 + spec.phase;
      mesh.position.set(
        Math.cos(a) * spec.orbitRadius,
        Math.sin(a) * spec.orbitRadius * Math.sin(spec.inclination),
        Math.sin(a) * spec.orbitRadius * Math.cos(spec.inclination),
      );
      mesh.rotation.y = -a;
    }

    const isReal = state.solarEra === "real-2026";
    const hasElevators =
      state.solarEra === "crisis-deterrence" || state.solarEra === "bunker-era";
    this.earthRealOrbitGroup.visible = isReal && !physical;
    this.deepSpaceGroup.visible = isReal;
    if (this.crisisEarthElevators) {
      this.crisisEarthElevators.group.visible = hasElevators && !physical;
    }
    this.crisisSpaceGroup.visible = state.solarEra === "crisis-deterrence";
    this.bunkerGroup.visible = state.solarEra === "bunker-era";
    this.plutoVaultGroup.visible = state.solarEra === "bunker-era";

    const earthMesh = this.solarMeshes.get("earth");
    if (earthMesh) {
      this.earthInertialGroup.position.copy(earthMesh.position);
    }

    if (isReal && state.orbitals && this.earthRealOrbitGroup.visible) {
      for (const [stId, mesh] of this.stationMeshes.entries()) {
        const el = this.stationData.get(stId);
        if (!el) continue;
        const a =
          stId === "iss"
            ? 0.34
            : stId === "tiangong"
              ? 0.355
              : 0.31 / (1 - Math.min(0.75, el.eccentricity));
        evaluateKeplerPoint(el, a, elapsed * el.meanMotion * 0.04, this.tmpKepler);
        mesh.position.set(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z);
        mesh.lookAt(0, 0, 0);
      }

      if (this.glonassMesh) {
        const d = this.dummy;
        for (let i = 0; i < this.glonassData.length; i++) {
          evaluateKeplerPoint(this.glonassData[i], 0.52, elapsed * 0.14, this.tmpKepler);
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
          evaluateKeplerPoint(
            this.starlinkData[i],
            0.375 + (i % 4) * 0.008,
            elapsed * 0.38,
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

    if (isReal && state.orbitals) {
      for (const p of state.orbitals.deepSpace) {
        const marker = this.deepSpaceMarkers.get(p.id);
        if (!marker) continue;
        solarScalePoint(
          p.positionAu.x,
          p.positionAu.y,
          p.positionAu.z,
          physical,
          marker.position,
        );
        if (!physical && earthMesh) {
          const earthDir = this.tmpDir.copy(earthMesh.position).normalize();
          if (p.id === "jwst") {
            marker.position.copy(earthMesh.position).addScaledVector(earthDir, 0.9);
            marker.position.y += 0.05;
          } else if (p.id === "europa-clipper") {
            const jwstMarker = this.deepSpaceMarkers.get("jwst");
            const tooCloseEarth = marker.position.distanceTo(earthMesh.position) < 0.85;
            const tooCloseJwst = jwstMarker
              ? marker.position.distanceTo(jwstMarker.position) < 0.55
              : false;
            if (tooCloseEarth || tooCloseJwst) {
              const tx = -earthDir.z;
              const tz = earthDir.x;
              const tLen = Math.hypot(tx, tz) || 1;
              marker.position.copy(earthMesh.position).addScaledVector(earthDir, 0.15);
              marker.position.x += (tx / tLen) * 1.25;
              marker.position.z += (tz / tLen) * 1.25;
              marker.position.y += 0.12;
            }
          } else if (marker.position.distanceTo(earthMesh.position) < 0.56) {
            marker.position.copy(earthMesh.position).addScaledVector(earthDir, 0.72);
          }
        }
        marker.lookAt(0, 0, 0);
      }
    }

    if (hasElevators && this.crisisEarthElevators) {
      const { climbers, topRadius } = this.crisisEarthElevators;
      for (let i = 0; i < climbers.length; i++) {
        const cyc = (elapsed * 0.28 + i * 0.33) % 1;
        const tri = 1 - Math.abs(cyc * 2 - 1);
        climbers[i].position.x = THREE.MathUtils.lerp(0.255, topRadius * 0.94, tri);
      }
      if (this.staircaseProbe.visible) {
        this.staircaseProbe.lookAt(0, 0, 0);
      }
    }

    if (state.solarEra === "bunker-era") {
      const jup = this.solarMeshes.get("jupiter");
      if (jup) {
        this.tmpDir.copy(jup.position).normalize();
        this.bunkerJupiterRoot.position.copy(jup.position).addScaledVector(this.tmpDir, 0.96);
        this.bunkerJupiterRoot.lookAt(jup.position);
        for (const c of this.bunkerJupiterRoot.children) c.rotation.x += dt * 0.45;
      }
      const sat = this.solarMeshes.get("saturn");
      if (sat) {
        this.tmpDir.copy(sat.position).normalize();
        this.bunkerSaturnHalo.position.copy(sat.position).addScaledVector(this.tmpDir, 1.22);
        this.bunkerSaturnHalo.lookAt(sat.position);
        this.bunkerSaturnHalo.rotation.x += dt * 0.4;
      }
    }

    if (this.asteroidBeltMesh) this.asteroidBeltMesh.rotation.y = elapsed * 0.015;
    if (this.kuiperBeltMesh) this.kuiperBeltMesh.rotation.y = elapsed * 0.004;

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
      const rVis = Math.max(0.85, solarScaleRadius(cAu, physical));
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
      const m = this.solarMeshes.get(id);
      if (!m) continue;
      this.tmpPos.copy(m.position);
      this.tmpPos.y += ((m.userData.baseRadius as number) || 0.25) * 1.45;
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

    if (this.plutoMesh) {
      this.tmpPos.copy(this.plutoMesh.position);
      this.tmpPos.y += 0.28;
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
        this.tmpPos.y += 0.28;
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
        this.tmpPos.y += 0.14;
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
      this.tmpPos.y += 0.36;
      const scr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "era-staircase",
        text: ui.sceneLabels.staircaseProbe,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === "staircase-probe",
      });
    } else if (state.solarEra === "bunker-era") {
      this.tmpPos.copy(this.bunkerJupiterRoot.position);
      this.tmpPos.y += 0.36;
      const scr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "era-bunker-jup",
        text: ui.sceneLabels.bunkerJupiter,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === "bunker-jupiter",
      });
      this.tmpPos.copy(this.bunkerSaturnHalo.position);
      this.tmpPos.y += 0.3;
      const scrS = ctx.projectToScreen(this.tmpPos);
      labelsOut.push({
        id: "era-halo",
        text: ui.sceneLabels.haloCity,
        x: scrS.x,
        y: scrS.y,
        visible: scrS.visible,
        accent: selectedId === "halo-city",
      });
    }

    for (const sc of state.spacecraft) {
      const marker = this.spacecraftMarkers.get(sc.id);
      if (!marker) continue;
      const prop = propagateDeepSpaceProbe(sc, solarYears);
      this.tmpPos.copy(marker.position);
      this.tmpPos.y += 0.35;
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
    );
  }
}
