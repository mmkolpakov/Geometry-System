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
import type { Locale, SpacecraftEntry } from "../state/observatoryStore";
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
import { disposeObjectTree } from "./sagaScenes";

export interface ScreenLabelItem {
  id: string;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  visible: boolean;
  accent?: boolean;
}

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
    orbitRadius: 0.46,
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
  private asteroidBeltMesh: THREE.InstancedMesh | null = null;
  private kuiperBeltMesh: THREE.InstancedMesh | null = null;
  private asteroidSeeds: { aAu: number; angle: number; yOff: number; scale: number }[] = [];
  private kuiperSeeds: { aAu: number; angle: number; yOff: number; scale: number }[] = [];
  private solarOrbits = new Map<string, THREE.Line>();
  private spacecraftMarkers = new Map<string, THREE.Group>();
  private spacecraftStems = new Map<string, THREE.Line>();
  private lightPulseShell: THREE.Mesh;
  private lastPhysical = false;
  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();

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

    // Subtle zodiacal ecliptic band
    const zodiacal = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 14.8, 96),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.038,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    zodiacal.rotation.x = -Math.PI / 2;
    zodiacal.position.y = -0.025;
    this.group.add(zodiacal);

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
      ...Array.from(this.spacecraftMarkers.values()),
    ];
  }

  update(
    dt: number,
    elapsed: number,
    solarYears: number,
    physical: boolean,
    lightPulseActive: boolean,
    lightPulseHours: number,
    spacecraft: SpacecraftEntry[],
    locale: Locale,
    selectedId: string,
    projectToScreen: (v: THREE.Vector3) => { x: number; y: number; visible: boolean },
    labels: ScreenLabelItem[],
  ): void {
    if (physical !== this.lastPhysical) {
      this.rebuildOrbits(physical);
    }

    const snap = systemSnapshot("solar", solarYears);
    for (const b of snap.bodies) {
      const m = this.solarMeshes.get(b.id);
      if (!m) continue;
      solarScalePoint(b.position.x, b.position.y, b.position.z, physical, m.position);
      if (b.id !== "sun") {
        m.rotation.y += dt * (b.id === "jupiter" || b.id === "saturn" ? 0.35 : 0.22);
      }
    }
    if (this.earthCloudsMesh) {
      this.earthCloudsMesh.rotation.y += dt * 0.085;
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

    // Single-uniform GPU precession for asteroid & Kuiper belts (eliminates 1,350 CPU matrix updates/frame)
    if (this.asteroidBeltMesh) this.asteroidBeltMesh.rotation.y = elapsed * 0.015;
    if (this.kuiperBeltMesh) this.kuiperBeltMesh.rotation.y = elapsed * 0.004;

    this.syncSpacecraftMarkers(spacecraft, physical);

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
      mat.uniforms.uOpacity.value = 0.28 * fadeIn * fadeOut;
    } else {
      this.lightPulseShell.visible = false;
    }

    // Labels for key Solar planets, moons, and spacecraft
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
