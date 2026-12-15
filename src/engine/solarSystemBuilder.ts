/**
 * Modular Act 01 Solar System Observatory Scene (Kontur v3.3):
 *  - Every planet mapped with official NASA imagery or high-detail procedural regolith/cloud textures
 *  - Major planetary moons orbiting cleanly in parent equatorial frames (Moon, Io, Europa, Ganymede, Callisto, Enceladus, Titan)
 *  - Uranus 97.7-deg tilted ring + Saturn Cassini/Encke rings + Earth cloud canopy & Rayleigh rims
 *  - 900-rock C/S-type Main Asteroid Belt + 450-body icy Kuiper Belt
 *  - Clickable & inspectable CAD Voyager 1, Voyager 2, and New Horizons probes (JPL Horizons ephemerides)
 */

import * as THREE from "three";
import { SYSTEM_BODIES, systemSnapshot, systemTrails } from "../domain/systems";
import { kelvinToLinearRgb } from "../domain/blackbody";
import type {
  Locale,
  OrbitalCatalog,
  OrbitalElement,
  SolarEra,
  SpacecraftEntry,
} from "../state/observatoryStore";
import {
  createEarthCloudsTexture,
  createMercuryTexture,
  createPlanetBumpTexture,
  createUranusTexture,
} from "./proceduralTextures";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
} from "./shaders";
import {
  buildNewHorizonsProbe,
  buildVoyagerProbe,
} from "./spacecraftModels";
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
} from "./orbitalModels";
import { disposeObjectTree } from "./sagaScenes";
import type { ScreenLabel } from "./types";

export type ScreenLabelItem = ScreenLabel;

export function solarScalePoint(
  x: number,
  y: number,
  z: number,
  physical: boolean,
  out: THREE.Vector3,
): THREE.Vector3 {
  const r = Math.hypot(x, y, z);
  const scale = physical
    ? 0.42
    : r > 1e-6
      ? (1.35 + 2.65 * Math.log1p(r)) / r
      : 1;
  return out.set(x * scale, z * scale, -y * scale);
}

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
  {
    id: "moon",
    parentId: "earth",
    texFile: "moon.jpg",
    radius: 0.068,
    orbitRadius: 0.72,
    speed: 2.2,
    phase: 0.7,
    inclination: 0.09,
  },
  {
    id: "io",
    parentId: "jupiter",
    texFile: "io.jpg",
    radius: 0.056,
    orbitRadius: 0.64,
    speed: 3.4,
    phase: 0.2,
    inclination: 0.02,
  },
  {
    id: "europa",
    parentId: "jupiter",
    texFile: "europa.jpg",
    radius: 0.052,
    orbitRadius: 0.82,
    speed: 2.1,
    phase: 1.9,
    inclination: 0.03,
  },
  {
    id: "ganymede",
    parentId: "jupiter",
    texFile: "ganymede.jpg",
    radius: 0.072,
    orbitRadius: 1.04,
    speed: 1.35,
    phase: 3.6,
    inclination: 0.02,
  },
  {
    id: "callisto",
    parentId: "jupiter",
    texFile: "callisto.jpg",
    radius: 0.064,
    orbitRadius: 1.28,
    speed: 0.85,
    phase: 5.1,
    inclination: 0.04,
  },
  {
    id: "enceladus",
    parentId: "saturn",
    texFile: "enceladus.jpg",
    radius: 0.038,
    orbitRadius: 0.96,
    speed: 2.6,
    phase: 1.1,
    inclination: 0.02,
  },
  {
    id: "titan",
    parentId: "saturn",
    texFile: "titan.jpg",
    radius: 0.076,
    orbitRadius: 1.28,
    speed: 1.05,
    phase: 3.9,
    inclination: 0.04,
    hazeColor: [0.95, 0.68, 0.28],
  },
];

export interface SolarDeps {
  createStarMaterial: (tempK: number) => THREE.ShaderMaterial;
  createCoronaSprite: (tempK: number, scale: number, opacity?: number) => THREE.Sprite;
  saturnRingTex: THREE.CanvasTexture;
  metalNormalTex: THREE.Texture | null;
  envMap: THREE.Texture | null;
  maxAnisotropy: number;
}

export class SolarSystemScene {
  readonly group = new THREE.Group();
  private deps: SolarDeps;
  private solarMeshes = new Map<string, THREE.Mesh>();
  private moonMeshes = new Map<string, { mesh: THREE.Mesh; spec: MoonSpec }>();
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
  private lastSpacecraftPhysical: boolean | null = null;
  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();

  // Real 2026 Orbital & Deep-Space Telemetry Layers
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

  // Three-Body Crisis & Bunker Solar System Epoch Layers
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

  constructor(deps: SolarDeps) {
    this.deps = deps;
    const loader = new THREE.TextureLoader();

    const sunLight = new THREE.PointLight("#fff2d6", 4.5, 0, 0.22);
    this.group.add(sunLight);

    const nasaFiles: Partial<Record<string, string>> = {
      venus: "venus.jpg",
      earth: "earth.png",
      mars: "mars.jpg",
      jupiter: "jupiter.jpg",
      saturn: "saturn.jpg",
      neptune: "neptune.jpg",
    };

    for (let idx = 0; idx < SYSTEM_BODIES.solar.length; idx++) {
      const body = SYSTEM_BODIES.solar[idx];
      const isStar = body.kind === "star";
      const radius = isStar
        ? 0.82
        : body.id === "jupiter"
          ? 0.44
          : body.id === "saturn"
            ? 0.37
            : ["uranus", "neptune"].includes(body.id)
              ? 0.28
              : body.id === "earth"
                ? 0.24
                : body.id === "venus"
                  ? 0.23
                  : 0.19;

      let mat: THREE.Material;
      if (isStar) {
        mat = deps.createStarMaterial(5778);
      } else {
        const file = nasaFiles[body.id];
        const map = file
          ? loader.load(`./textures/${file}`)
          : body.id === "mercury"
            ? createMercuryTexture(deps.maxAnisotropy)
            : createUranusTexture(deps.maxAnisotropy);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = deps.maxAnisotropy;

        const isGas = ["jupiter", "saturn", "uranus", "neptune"].includes(body.id);
        const bumpMap = createPlanetBumpTexture(
          101 + idx * 37,
          isGas,
          deps.maxAnisotropy,
        );
        mat = new THREE.MeshStandardMaterial({
          map,
          bumpMap,
          bumpScale: isGas ? 0.008 : 0.018,
          roughness: body.id === "earth" ? 0.72 : 0.84,
          metalness: 0.04,
        });
      }

      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 42, 26), mat);
      mesh.userData = { bodyId: body.id, baseRadius: radius };

      if (isStar) {
        mesh.add(deps.createCoronaSprite(5778, radius * 4.0, 0.44));
      } else if (body.id === "venus") {
        mesh.add(this.createAtmoRim(radius * 1.09, [0.95, 0.78, 0.45], 0.95));
      } else if (body.id === "earth") {
        const cloudTex = createEarthCloudsTexture(deps.maxAnisotropy);
        this.earthCloudsMesh = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.032, 34, 22),
          new THREE.MeshStandardMaterial({
            map: cloudTex,
            transparent: true,
            depthWrite: false,
            roughness: 0.92,
          }),
        );
        mesh.add(this.earthCloudsMesh);
        mesh.add(this.createAtmoRim(radius * 1.11, [0.35, 0.72, 1.35], 1.35));
      } else if (body.id === "mars") {
        mesh.add(this.createAtmoRim(radius * 1.08, [0.92, 0.48, 0.28], 0.65));
      } else if (body.id === "saturn") {
        const ringGeo = new THREE.RingGeometry(radius * 1.38, radius * 2.34, 72);
        const pos = ringGeo.attributes.position as THREE.BufferAttribute;
        const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
        const rIn = radius * 1.38;
        const rOut = radius * 2.34;
        for (let k = 0; k < pos.count; k++) {
          const r = Math.hypot(pos.getX(k), pos.getY(k));
          uv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        const ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshStandardMaterial({
            map: deps.saturnRingTex,
            side: THREE.DoubleSide,
            transparent: true,
            roughness: 0.78,
          }),
        );
        ring.rotation.x = Math.PI / 2 - 0.44;
        mesh.add(ring);
      } else if (body.id === "uranus") {
        // Uranus iconic ~97.7-deg axial tilt with narrow icy epsilon ring
        const uRing = new THREE.Mesh(
          new THREE.RingGeometry(radius * 1.48, radius * 1.62, 56),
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
    }

    // Major planetary moons parented cleanly onto parent planet group frame
    for (const ms of MAJOR_MOONS) {
      const parent = this.solarMeshes.get(ms.parentId);
      if (!parent) continue;
      const mTex = loader.load(`./textures/${ms.texFile}`);
      mTex.colorSpace = THREE.SRGBColorSpace;
      mTex.anisotropy = deps.maxAnisotropy;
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

      // Subtle moon orbit ring in parent equatorial plane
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
      const mOrbit = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({
          color: "#8fa8c8",
          transparent: true,
          opacity: 0.18,
        }),
      );
      parent.add(mOrbit);
    }

    // Main Asteroid Belt: 900 irregular C/S-type faceted rock bodies between Mars (2.15 AU) & Jupiter (3.25 AU)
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
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        roughness: 0.92,
        metalness: 0.08,
      }),
      mainCount,
    );
    const colTmp = new THREE.Color();
    for (let i = 0; i < mainCount; i++) {
      const h1 = ((i * 2654435761) >>> 0) / 4294967296;
      const h2 = ((i * 2246822519) >>> 0) / 4294967296;
      const h3 = ((i * 3266489917) >>> 0) / 4294967296;
      this.asteroidSeeds.push({
        aAu: 2.15 + h1 * 1.12,
        angle: h2 * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.24,
        scale: 0.014 + (i % 6) * 0.0045,
      });
      // Realistic C-type (dark grey-brown) to S-type (warm silicate) mix
      const sType = (i % 3) === 0;
      colTmp.setRGB(
        sType ? 0.56 + h1 * 0.14 : 0.34 + h1 * 0.1,
        sType ? 0.50 + h1 * 0.12 : 0.35 + h1 * 0.1,
        sType ? 0.42 + h1 * 0.1 : 0.38 + h1 * 0.1,
      );
      this.asteroidBeltMesh.setColorAt(i, colTmp);
    }
    if (this.asteroidBeltMesh.instanceColor) {
      this.asteroidBeltMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.asteroidBeltMesh);

    // Kuiper Belt: 450 icy trans-Neptunian bodies beyond Neptune (30.5 - 46 AU)
    const kuiperCount = 450;
    this.kuiperBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({
        color: "#8ab2d4",
        roughness: 0.65,
        metalness: 0.08,
      }),
      kuiperCount,
    );
    for (let i = 0; i < kuiperCount; i++) {
      const h1 = ((i * 1597334677) >>> 0) / 4294967296;
      const h2 = ((i * 3812015801) >>> 0) / 4294967296;
      const h3 = ((i * 2912349123) >>> 0) / 4294967296;
      this.kuiperSeeds.push({
        aAu: 30.8 + h1 * 15.2,
        angle: h2 * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.65,
        scale: 0.018 + (i % 5) * 0.0055,
      });
    }
    this.group.add(this.kuiperBeltMesh);

    this.rebuildOrbits(false);

    // Textured Pluto in Kuiper region (positioned via JPL Horizons on catalog load)
    const plutoTex = loader.load("./textures/pluto.jpg");
    plutoTex.colorSpace = THREE.SRGBColorSpace;
    this.plutoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 28, 18),
      new THREE.MeshStandardMaterial({
        map: plutoTex,
        bumpMap: createPlanetBumpTexture(999, false, deps.maxAnisotropy),
        bumpScale: 0.015,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    this.plutoMesh.userData = { bodyId: "pluto", baseRadius: 0.15 };
    this.plutoMesh.position.set(11.2, -0.8, 7.6);
    this.group.add(this.plutoMesh);

    // Earth inertial orbital anchor (follows Earth translation, holds ISS/Tiangong/GLONASS/Starlink planes)
    this.earthInertialGroup.add(this.earthRealOrbitGroup);
    this.group.add(this.earthInertialGroup, this.deepSpaceGroup);

    // Crisis & Deterrence Era assemblies: Equatorial Space Elevators on Earth + Staircase Probe
    const earthMesh = this.solarMeshes.get("earth");
    if (earthMesh) {
      this.crisisEarthElevators = buildSpaceElevators(
        0.24,
        deps.metalNormalTex,
        "space-elevator",
      );
      this.crisisEarthElevators.group.visible = false;
      earthMesh.add(this.crisisEarthElevators.group);
    }
    this.staircaseProbe = buildStaircaseProbe(
      deps.metalNormalTex,
      deps.envMap,
      "staircase-probe",
    );
    this.staircaseProbe.position.set(4.8, 0.28, -4.4);
    this.crisisSpaceGroup.add(this.staircaseProbe);
    this.crisisSpaceGroup.visible = false;
    this.group.add(this.crisisSpaceGroup);

    // Bunker Era assemblies: 3 O'Neill Bunker Cities behind Jupiter, Halo City behind Saturn, Heritage Vault on Pluto
    const jupOffsets: [number, number, number][] = [
      [0, 0.14, 0],
      [-0.28, -0.1, 0.24],
      [0.28, -0.08, -0.22],
    ];
    for (let i = 0; i < 3; i++) {
      const city = buildBunkerCity(
        deps.metalNormalTex,
        deps.envMap,
        "bunker-jupiter",
        i === 0 ? "#ffd480" : "#80d8f8",
      );
      city.position.set(...jupOffsets[i]);
      this.bunkerJupiterRoot.add(city);
    }
    this.bunkerSaturnHalo = buildBunkerCity(
      deps.metalNormalTex,
      deps.envMap,
      "halo-city",
      "#9ce4ff",
    );
    this.plutoVaultGroup = buildPlutoVaultBeacon(
      deps.metalNormalTex,
      deps.envMap,
      "pluto-vault",
    );
    this.plutoVaultGroup.position.set(0, 0.145, 0);
    this.plutoMesh.add(this.plutoVaultGroup);
    this.bunkerGroup.add(this.bunkerJupiterRoot, this.bunkerSaturnHalo);
    this.bunkerGroup.visible = false;
    this.group.add(this.bunkerGroup);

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

  rebuildOrbits(physical: boolean): void {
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
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const body = SYSTEM_BODIES.solar.find((b) => b.id === trail.id);
      const mat = new THREE.LineBasicMaterial({
        color: body?.color ?? "#8ca4c8",
        transparent: true,
        opacity: trail.id === "earth" ? 0.42 : 0.18,
      });
      const line = new THREE.Line(geo, mat);
      this.group.add(line);
      this.solarOrbits.set(trail.id, line);
    }

    for (const body of SYSTEM_BODIES.solar) {
      const mesh = this.solarMeshes.get(body.id);
      if (!mesh) continue;
      if (physical) {
        const physR = Math.max(
          0.025,
          ((body.radiusKm ?? 6371) / 149597870.7) * 0.42 * 24,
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
      const rVis = physical ? s.aAu * 0.42 : 1.35 + 2.65 * Math.log1p(s.aAu);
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
  ): void {
    for (const sc of spacecraft) {
      let group = this.spacecraftMarkers.get(sc.id);
      let stem = this.spacecraftStems.get(sc.id);
      if (!group) {
        group =
          sc.id === "new-horizons"
            ? buildNewHorizonsProbe(this.deps.metalNormalTex, this.deps.envMap, sc.id)
            : buildVoyagerProbe(this.deps.metalNormalTex, this.deps.envMap, sc.id);
        this.group.add(group);
        this.spacecraftMarkers.set(sc.id, group);

        const sGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(),
          new THREE.Vector3(),
        ]);
        stem = new THREE.Line(
          sGeo,
          new THREE.LineBasicMaterial({
            color: "#e3b469",
            transparent: true,
            opacity: 0.32,
          }),
        );
        this.group.add(stem);
        this.spacecraftStems.set(sc.id, stem);
      }
      solarScalePoint(
        sc.positionAu.x,
        sc.positionAu.y,
        sc.positionAu.z,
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

  getTargetWorldPosition(id: string, out: THREE.Vector3): boolean {
    const st = this.stationMeshes.get(id);
    if (st) {
      st.getWorldPosition(out);
      return true;
    }
    const ds = this.deepSpaceMarkers.get(id);
    if (ds) {
      ds.getWorldPosition(out);
      return true;
    }
    if (id === "space-elevator" && this.crisisEarthElevators) {
      const e = this.solarMeshes.get("earth");
      if (e) {
        e.getWorldPosition(out);
        return true;
      }
    }
    if (id === "staircase-probe") {
      this.staircaseProbe.getWorldPosition(out);
      return true;
    }
    if (id === "bunker-jupiter") {
      this.bunkerJupiterRoot.getWorldPosition(out);
      return true;
    }
    if (id === "halo-city") {
      this.bunkerSaturnHalo.getWorldPosition(out);
      return true;
    }
    if (id === "pluto-vault") {
      this.plutoVaultGroup.getWorldPosition(out);
      return true;
    }
    if (id === "pluto" && this.plutoMesh) {
      this.plutoMesh.getWorldPosition(out);
      return true;
    }
    const sc = this.spacecraftMarkers.get(id);
    if (sc) {
      sc.getWorldPosition(out);
      return true;
    }
    const moon = this.moonMeshes.get(id);
    if (moon) {
      moon.mesh.getWorldPosition(out);
      return true;
    }
    const planet = this.solarMeshes.get(id);
    if (planet) {
      planet.getWorldPosition(out);
      return true;
    }
    return false;
  }

  getTargetFlyDistance(id: string, physical: boolean): number {
    if (this.stationMeshes.has(id)) return 0.48;
    if (this.deepSpaceMarkers.has(id)) return 0.68;
    if (id === "space-elevator") return 1.15;
    if (id === "bunker-jupiter" || id === "halo-city" || id === "staircase-probe") return 1.28;
    if (id === "pluto-vault") return 0.62;
    if (id === "pluto") return physical ? 0.25 : 0.65;
    if (this.spacecraftMarkers.has(id)) return 0.92;
    if (this.moonMeshes.has(id)) return physical ? 0.25 : 0.42;
    const planet = this.solarMeshes.get(id);
    const radius = (planet?.userData.baseRadius as number) ?? 0.25;
    return Math.max(0.5, radius * (physical ? 1.8 : 4.2));
  }

  getPlanetMesh(id: string): THREE.Mesh | undefined {
    return this.solarMeshes.get(id);
  }

  getRaycastTargets(): THREE.Object3D[] {
    return [
      ...Array.from(this.solarMeshes.values()),
      ...(this.plutoMesh ? [this.plutoMesh] : []),
      ...Array.from(this.spacecraftMarkers.values()),
      ...Array.from(this.stationMeshes.values()),
      ...Array.from(this.deepSpaceMarkers.values()),
      this.bunkerJupiterRoot,
      this.bunkerSaturnHalo,
      this.staircaseProbe,
    ];
  }

  private evaluateKeplerPoint(
    el: OrbitalElement,
    semiMajor: number,
    phaseShiftRad: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    const deg2rad = Math.PI / 180;
    const i = el.inclinationDeg * deg2rad;
    const om = el.raanDeg * deg2rad;
    const w = el.argPericenterDeg * deg2rad;
    const m0 = el.meanAnomalyDeg * deg2rad + phaseShiftRad;
    const e = Math.min(0.76, Math.max(0, el.eccentricity));
    // 2 Newton iterations for Kepler's equation E - e sin E = M
    let E = m0 + e * Math.sin(m0);
    E -= (E - e * Math.sin(E) - m0) / (1 - e * Math.cos(E));

    const xp = semiMajor * (Math.cos(E) - e);
    const yp = semiMajor * Math.sqrt(1 - e * e) * Math.sin(E);

    const cosO = Math.cos(om);
    const sinO = Math.sin(om);
    const cosW = Math.cos(w);
    const sinW = Math.sin(w);
    const cosI = Math.cos(i);
    const sinI = Math.sin(i);

    const px =
      (cosO * cosW - sinO * sinW * cosI) * xp +
      (-cosO * sinW - sinO * cosW * cosI) * yp;
    const py =
      (sinO * cosW + cosO * sinW * cosI) * xp +
      (-sinO * sinW + cosO * cosW * cosI) * yp;
    const pz = sinW * sinI * xp + cosW * sinI * yp;

    return out.set(px, pz, -py);
  }

  private initOrbitals(orbitals: OrbitalCatalog): void {
    if (this.orbitalsBuilt) return;
    this.orbitalsBuilt = true;

    const addLoop = (el: OrbitalElement, a: number, color: string, opacity: number) => {
      const pts: THREE.Vector3[] = [];
      const v = new THREE.Vector3();
      for (let k = 0; k <= 72; k++) {
        this.evaluateKeplerPoint(el, a, (k / 72) * Math.PI * 2, v);
        pts.push(v.clone());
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
        mesh = buildISSStation(this.deps.metalNormalTex, this.deps.envMap, st.id);
        addLoop(st, 0.34, "#6ec4db", 0.58);
      } else if (st.id === "tiangong") {
        mesh = buildTiangongStation(this.deps.metalNormalTex, this.deps.envMap, st.id);
        addLoop(st, 0.355, "#e3b469", 0.55);
      } else {
        mesh = buildArktikaSatellite(this.deps.metalNormalTex, this.deps.envMap, st.id);
        const aMolniya = 0.31 / (1 - Math.min(0.75, st.eccentricity));
        addLoop(st, aMolniya, "#988ef2", 0.45);
      }
      this.stationMeshes.set(st.id, mesh);
      this.earthRealOrbitGroup.add(mesh);
    }

    // Roscosmos GLONASS MEO constellation (gold-teal diamonds at ~0.52 radius)
    this.glonassData = orbitals.glonass;
    if (this.glonassData.length > 0) {
      this.glonassMesh = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.011, 0),
        new THREE.MeshBasicMaterial({ color: "#dfa854" }),
        this.glonassData.length,
      );
      this.earthRealOrbitGroup.add(this.glonassMesh);
    }

    // SpaceX Starlink LEO shells (200 real GP points in crisp cyan)
    this.starlinkData = orbitals.starlinkSample;
    if (this.starlinkData.length > 0) {
      this.starlinkMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.009, 0.004, 0.009),
        new THREE.MeshBasicMaterial({ color: "#72d4f0" }),
        this.starlinkData.length,
      );
      this.earthRealOrbitGroup.add(this.starlinkMesh);
    }

    // Deep-space real 2026 heliocentric craft (JWST, Tesla Roadster / Starman, Europa Clipper)
    for (const p of orbitals.deepSpace) {
      const m =
        p.id === "jwst"
          ? buildJWSTObservatory(this.deps.metalNormalTex, this.deps.envMap, p.id)
          : p.id === "tesla-roadster"
            ? buildStarmanRoadster(this.deps.metalNormalTex, this.deps.envMap, p.id)
            : buildEuropaClipper(this.deps.metalNormalTex, this.deps.envMap, p.id);
      this.deepSpaceMarkers.set(p.id, m);
      this.deepSpaceGroup.add(m);
    }
  }

  update(
    dt: number,
    elapsed: number,
    solarYears: number,
    physical: boolean,
    lightPulseActive: boolean,
    lightPulseHours: number,
    spacecraft: SpacecraftEntry[],
    orbitals: OrbitalCatalog | null,
    solarEra: SolarEra,
    locale: Locale,
    selectedId: string,
    projectToScreen: (v: THREE.Vector3) => { x: number; y: number; visible: boolean },
    labels: ScreenLabelItem[],
  ): void {
    if (physical !== this.lastPhysical) {
      this.rebuildOrbits(physical);
    }
    if (orbitals && !this.orbitalsBuilt) {
      this.initOrbitals(orbitals);
    }

    const needSolarPosUpdate =
      !Number.isFinite(this.lastSolarYears) ||
      Math.abs(solarYears - this.lastSolarYears) > 1e-6 ||
      physical !== this.lastPhysical;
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
    if (this.plutoMesh && orbitals?.pluto) {
      if (needSolarPosUpdate) {
        const pp = orbitals.pluto.positionAu;
        solarScalePoint(pp.x, pp.y, pp.z, physical, this.plutoMesh.position);
      }
      this.plutoMesh.rotation.y += dt * 0.14;
    }

    // Orbit planetary moons around their parents
    for (const { mesh, spec } of this.moonMeshes.values()) {
      const a = elapsed * spec.speed * 0.35 + spec.phase;
      mesh.position.set(
        Math.cos(a) * spec.orbitRadius,
        Math.sin(a) * spec.orbitRadius * Math.sin(spec.inclination),
        Math.sin(a) * spec.orbitRadius * Math.cos(spec.inclination),
      );
      mesh.rotation.y = -a;
    }

    // Toggle Solar System Epoch visibility cleanly
    const isReal = solarEra === "real-2026";
    const hasElevators = solarEra === "crisis-deterrence" || solarEra === "bunker-era";
    this.earthRealOrbitGroup.visible = isReal && !physical;
    this.deepSpaceGroup.visible = isReal;
    if (this.crisisEarthElevators) {
      this.crisisEarthElevators.group.visible = hasElevators && !physical;
    }
    this.crisisSpaceGroup.visible = solarEra === "crisis-deterrence";
    this.bunkerGroup.visible = solarEra === "bunker-era";
    this.plutoVaultGroup.visible = solarEra === "bunker-era";

    const earthMesh = this.solarMeshes.get("earth");
    if (earthMesh) {
      this.earthInertialGroup.position.copy(earthMesh.position);
    }

    // Real 2026 Earth-orbiting propagation (ISS, Tiangong, Arktika-M, GLONASS, Starlink)
    if (isReal && orbitals && this.earthRealOrbitGroup.visible) {
      for (const [stId, mesh] of this.stationMeshes.entries()) {
        const el = this.stationData.get(stId);
        if (!el) continue;
        const a =
          stId === "iss"
            ? 0.34
            : stId === "tiangong"
              ? 0.355
              : 0.31 / (1 - Math.min(0.75, el.eccentricity));
        const speed = el.meanMotion * 0.04;
        this.evaluateKeplerPoint(el, a, elapsed * speed, mesh.position);
        mesh.lookAt(0, 0, 0);
      }

      if (this.glonassMesh) {
        const d = this.dummy;
        for (let i = 0; i < this.glonassData.length; i++) {
          const el = this.glonassData[i];
          this.evaluateKeplerPoint(el, 0.52, elapsed * 0.14, d.position);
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
          this.evaluateKeplerPoint(
            el,
            0.375 + (i % 4) * 0.008,
            elapsed * 0.38,
            d.position,
          );
          d.rotation.set(0, elapsed + i, 0);
          d.scale.setScalar(1);
          d.updateMatrix();
          this.starlinkMesh.setMatrixAt(i, d.matrix);
        }
        this.starlinkMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (isReal && orbitals) {
      for (const p of orbitals.deepSpace) {
        const marker = this.deepSpaceMarkers.get(p.id);
        if (!marker) continue;
        solarScalePoint(
          p.positionAu.x,
          p.positionAu.y,
          p.positionAu.z,
          physical,
          marker.position,
        );
        // Prevent logarithmic-overview overlap with Earth globe and between JWST / Europa Clipper
        if (!physical && earthMesh) {
          const earthDir = this.tmpDir.copy(earthMesh.position).normalize();
          if (p.id === "jwst") {
            marker.position.copy(earthMesh.position).addScaledVector(earthDir, 0.90);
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
              marker.position
                .copy(earthMesh.position)
                .addScaledVector(earthDir, 0.15);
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

    // Crisis Era climbers along equatorial nanofilament tethers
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

    // Bunker Era dynamic shadow alignment behind Jupiter & Saturn (always shields from photoids!)
    if (solarEra === "bunker-era") {
      const jup = this.solarMeshes.get("jupiter");
      if (jup) {
        this.tmpDir.copy(jup.position).normalize();
        this.bunkerJupiterRoot.position
          .copy(jup.position)
          .addScaledVector(this.tmpDir, 0.96);
        this.bunkerJupiterRoot.lookAt(jup.position);
        for (const c of this.bunkerJupiterRoot.children) {
          c.rotation.x += dt * 0.45;
        }
      }
      const sat = this.solarMeshes.get("saturn");
      if (sat) {
        this.tmpDir.copy(sat.position).normalize();
        this.bunkerSaturnHalo.position
          .copy(sat.position)
          .addScaledVector(this.tmpDir, 1.22);
        this.bunkerSaturnHalo.lookAt(sat.position);
        this.bunkerSaturnHalo.rotation.x += dt * 0.4;
      }
    }

    // Single-uniform GPU precession for asteroid & Kuiper belts (eliminates 1,350 CPU matrix updates/frame)
    if (this.asteroidBeltMesh) this.asteroidBeltMesh.rotation.y = elapsed * 0.015;
    if (this.kuiperBeltMesh) this.kuiperBeltMesh.rotation.y = elapsed * 0.004;

    if (this.lastSpacecraftPhysical !== physical || this.spacecraftMarkers.size !== spacecraft.length) {
      this.syncSpacecraftMarkers(spacecraft, physical);
      this.lastSpacecraftPhysical = physical;
    }

    if (lightPulseActive) {
      const cAu = lightPulseHours * 7.214;
      const rVis = physical
        ? Math.max(0.85, cAu * 0.42)
        : 1.35 + 2.65 * Math.log1p(cAu);
      const fadeIn = THREE.MathUtils.smoothstep(lightPulseHours, 0, 1.4);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(lightPulseHours, 22.5, 26.0);
      this.lightPulseShell.visible = fadeOut > 0.01;
      this.lightPulseShell.scale.setScalar(rVis);
      const mat = this.lightPulseShell.material as THREE.ShaderMaterial;
      mat.uniforms.uOpacity.value = 0.24 * fadeIn * fadeOut;

      if (this.lightPulseShell.visible) {
        this.tmpPos.set(rVis * 0.88, 0.35, 0);
        const scrWave = projectToScreen(this.tmpPos);
        const hUnit = locale === "ru" ? "ч" : locale === "zh-CN" ? "小时" : "h";
        const waveTxt =
          locale === "ru"
            ? "Фронт света c"
            : locale === "zh-CN"
              ? "光速波前 c"
              : "Light front c";
        labels.push({
          id: "solar-light-wave",
          text: waveTxt,
          subtext: `${lightPulseHours.toFixed(1)} ${hUnit}`,
          x: scrWave.x,
          y: scrWave.y,
          visible: scrWave.visible,
          accent: true,
        });
      }
    } else {
      this.lightPulseShell.visible = false;
    }

    // Labels for key Solar planets, stations & book-epoch targets
    for (const id of ["earth", "mars", "jupiter", "saturn", "neptune"]) {
      const m = this.solarMeshes.get(id);
      if (!m) continue;
      this.tmpPos.copy(m.position);
      this.tmpPos.y += ((m.userData.baseRadius as number) || 0.25) * 1.45;
      const scr = projectToScreen(this.tmpPos);
      const labelName =
        locale === "ru"
          ? { earth: "Земля", mars: "Марс", jupiter: "Юпитер", saturn: "Сатурн", neptune: "Нептун" }[id]!
          : locale === "zh-CN"
            ? { earth: "地球", mars: "火星", jupiter: "木星", saturn: "土星", neptune: "海王星" }[id]!
            : id[0].toUpperCase() + id.slice(1);
      labels.push({
        id: `solar-${id}`,
        text: labelName,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === id,
      });
    }

    if (this.plutoMesh) {
      this.tmpPos.copy(this.plutoMesh.position);
      this.tmpPos.y += 0.28;
      const scr = projectToScreen(this.tmpPos);
      labels.push({
        id: "solar-pluto",
        text:
          solarEra === "bunker-era"
            ? locale === "ru"
              ? "Плутон · Музей Земли"
              : locale === "zh-CN"
                ? "冥王星 · 人类博物馆"
                : "Pluto · Heritage Vault"
            : locale === "ru"
              ? "Плутон"
              : locale === "zh-CN"
                ? "冥王星"
                : "Pluto",
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === "pluto" || selectedId === "pluto-vault",
      });
    }

    if (isReal && orbitals) {
      for (const p of orbitals.deepSpace) {
        const m = this.deepSpaceMarkers.get(p.id);
        if (!m) continue;
        this.tmpPos.copy(m.position);
        this.tmpPos.y += 0.28;
        const scr = projectToScreen(this.tmpPos);
        labels.push({
          id: `ds-${p.id}`,
          text:
            p.id === "jwst"
              ? "JWST (L2)"
              : p.id === "tesla-roadster"
                ? "Starman"
                : "Europa Clipper",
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
        const scr = projectToScreen(this.tmpPos);
        labels.push({
          id: `orb-${selectedId}`,
          text:
            selectedId === "iss"
              ? locale === "ru"
                ? "МКС"
                : "ISS"
              : selectedId === "tiangong"
                ? locale === "ru"
                  ? "Тяньгун"
                  : locale === "zh-CN"
                    ? "天宫空间站"
                    : "Tiangong CSS"
                : "Arktika-M 1",
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: true,
        });
      }
    } else if (solarEra === "crisis-deterrence") {
      this.tmpPos.copy(this.staircaseProbe.position);
      this.tmpPos.y += 0.36;
      const scr = projectToScreen(this.tmpPos);
      labels.push({
        id: "era-staircase",
        text:
          locale === "ru"
            ? "Зонд «Лестница»"
            : locale === "zh-CN"
              ? "阶梯计划探测器"
              : "Staircase Probe",
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === "staircase-probe",
      });
    } else if (solarEra === "bunker-era") {
      this.tmpPos.copy(this.bunkerJupiterRoot.position);
      this.tmpPos.y += 0.36;
      const scr = projectToScreen(this.tmpPos);
      labels.push({
        id: "era-bunker-jup",
        text:
          locale === "ru"
            ? "Бункер-сити (Юпитер)"
            : locale === "zh-CN"
              ? "木星掩体城"
              : "Jupiter Bunker Cities",
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === "bunker-jupiter",
      });
      this.tmpPos.copy(this.bunkerSaturnHalo.position);
      this.tmpPos.y += 0.3;
      const scrS = projectToScreen(this.tmpPos);
      labels.push({
        id: "era-halo",
        text:
          locale === "ru"
            ? "«Звёздное кольцо»"
            : locale === "zh-CN"
              ? "星环城（土星）"
              : "Halo City (Saturn)",
        x: scrS.x,
        y: scrS.y,
        visible: scrS.visible,
        accent: selectedId === "halo-city",
      });
    }

    const unitAu =
      locale === "ru" ? "а.е." : locale === "zh-CN" ? "天文单位" : "AU";
    for (const sc of spacecraft) {
      const marker = this.spacecraftMarkers.get(sc.id);
      if (!marker) continue;
      this.tmpPos.copy(marker.position);
      this.tmpPos.y += 0.35;
      const scr = projectToScreen(this.tmpPos);
      labels.push({
        id: `sc-${sc.id}`,
        text: sc.name[locale],
        subtext: `${sc.distanceAu.toFixed(1)} ${unitAu}`,
        x: scr.x,
        y: scr.y,
        visible: scr.visible,
        accent: selectedId === sc.id,
      });
    }
  }

  dispose(): void {
    disposeObjectTree(this.group);
  }
}
