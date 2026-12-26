/**
 * Book II-III Crisis/Deterrence Era (Space Elevators, GW Transmitter Array, Staircase Probe,
 * Gravity & Blue Space) and Bunker Era (4 Shadow Bunker City clusters + soft volumetric umbra cones
 * + Pluto Heritage Vault). Built lazily on first non-real era entry so startup skips unused Sobel PBRs.
 */

import * as THREE from "three";
import { SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";
import { createRadialPsfPointsMaterial } from "../../shaders/materialRegistry";
import { isEpochObjectActive, solarYearsToCalendarYear } from "../../../domain/epochLifecycle";
import { SYSTEM_BODIES } from "../../../domain/systems";
import type { ObservatoryState } from "../../../state/observatoryStore";
import { createMetalMaterial, tagObjectTree, upgradeGroupWithNASA_GLB } from "../../modelUtils";
import {
  buildBunkerCity,
  buildGWTransmitter,
  buildPlutoVaultBeacon,
  buildSpaceElevators,
  buildStaircaseProbe,
} from "../../orbitalModels";
import { UMBRA_CONE_FRAGMENT, UMBRA_CONE_VERTEX } from "../../shaders/sky";
import { DROPLET_MIRROR_FRAGMENT, DROPLET_MIRROR_VERTEX } from "../../shaders";
import { buildGravityBlueSpacePair } from "../../spacecraftModels";
import type { EngineContext } from "../../types";
import {
  getPlanetVisualRadius,
  getPlanetPoleDirectionScene,
  MAJOR_MOONS,
  PLANET_VISUALS,
  solarScalePoint,
  type TargetEntry,
} from "./solarConfig";

const SOLAR_BODY_RADIUS_KM = new Map(
  SYSTEM_BODIES.solar.map((b) => [b.id, b.radiusKm] as const),
);

const PLUTO_PRESET_VISUAL = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")?.visual;
const PLUTO_OVERVIEW_RADIUS = PLUTO_PRESET_VISUAL?.overviewRadius ?? 0.032;
const PLUTO_PHYSICAL_RADIUS = PLUTO_PRESET_VISUAL?.physicalRadius ?? 0.0028;

const BUNKER_EXTENTS = {
  "bunker-jupiter": 0.072,
  "halo-city": 0.084,
  "bunker-saturn": 0.068,
  "bunker-uranus": 0.050,
  "bunker-neptune": 0.050,
} as const;

const BUNKER_OVERVIEW_MARGIN: Record<string, number> = {
  jupiter: 0.256, // Callisto 0.664 + 0.256 = 0.920
  saturn: 0.178, // Iapetus 0.862 + 0.178 = 1.040
  uranus: 0.178, // Oberon 0.312 + 0.178 = 0.490
  neptune: 0.183, // Triton 0.247 + 0.183 = 0.430
};
const HALO_JUPITER_OVERVIEW_MARGIN = 0.616; // Callisto 0.664 + 0.616 = 1.280
const HALO_OVERVIEW_Y_OFFSET = 0.045;

const UMBRA_OVERVIEW_LENGTHS: Record<string, number> = {
  jupiter: 1.52,
  saturn: 1.28,
  uranus: 0.66,
  neptune: 0.60,
};
const UMBRA_FAR_TAPER = 0.72;

function getPlanetOuterClearance(planetId: string, physical: boolean): number {
  let maxOuter = 0;
  for (const moon of MAJOR_MOONS) {
    if (moon.parentId !== planetId) continue;
    const outer = physical
      ? moon.physicalOrbitRadius + moon.physicalRadius
      : moon.orbitRadius + moon.radius;
    if (outer > maxOuter) maxOuter = outer;
  }
  const baseR = PLANET_VISUALS[planetId]?.radius ?? 0.1;
  const bodyR = getPlanetVisualRadius(
    planetId,
    SOLAR_BODY_RADIUS_KM.get(planetId),
    baseR,
    physical,
  );
  const ringMult = planetId === "saturn" ? 2.55 : planetId === "uranus" ? 1.64 : 1.0;
  return Math.max(maxOuter, bodyR * ringMult);
}

function hasRenderableMesh(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) found = true;
  });
  return found;
}

function buildHaloRingFallback(
  extent: number,
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId: string,
  accentHex: string,
): THREE.Group {
  const g = new THREE.Group();
  const spinner = new THREE.Group();
  spinner.name = "halo_ring_spinner";
  g.add(spinner);
  g.userData.spinner = spinner;

  const hullMat = createMetalMaterial("#b9cde2", 0.78, 0.30, metalNormalTex, envMap);
  const darkMat = createMetalMaterial("#56697d", 0.76, 0.36, metalNormalTex, envMap);
  const cityMat = new THREE.MeshStandardMaterial({
    color: "#ffd990",
    emissive: new THREE.Color("#ffb852"),
    emissiveIntensity: 1.2,
    roughness: 0.3,
    metalness: 0.2,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(accentHex).multiplyScalar(1.35),
  });
  const ringR = extent * 0.43;
  const tubeR = extent * 0.048;
  const upperRing = new THREE.Mesh(new THREE.TorusGeometry(ringR, tubeR, 14, 48), hullMat);
  upperRing.position.z = tubeR * 0.75;
  const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(ringR, tubeR, 14, 48), hullMat);
  lowerRing.position.z = -tubeR * 0.75;
  const cityStrip = new THREE.Mesh(new THREE.TorusGeometry(ringR * 0.94, tubeR * 0.48, 12, 48), cityMat);
  spinner.add(upperRing, lowerRing, cityStrip);

  const spokeGeo = new THREE.CylinderGeometry(tubeR * 0.28, tubeR * 0.28, ringR * 1.92, 8);
  for (let i = 0; i < 2; i++) {
    const spoke = new THREE.Mesh(spokeGeo, hullMat);
    spoke.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
    spinner.add(spoke);
  }

  // Stationary central zero-G shipyard hub & curvature containment rings
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(tubeR * 1.45, tubeR * 1.45, extent * 0.26, 20), darkMat);
  hub.rotation.x = Math.PI / 2;
  const accelRingA = new THREE.Mesh(new THREE.TorusGeometry(ringR * 0.30, tubeR * 0.14, 10, 32), coreMat);
  accelRingA.position.z = extent * 0.075;
  const accelRingB = accelRingA.clone();
  accelRingB.position.z = -extent * 0.075;
  g.add(hub, accelRingA, accelRingB);
  tagObjectTree(g, tagId);
  return g;
}

export class SolarEraStructures {
  private readonly group: THREE.Group;
  private readonly earthInertialGroup: THREE.Group;
  private readonly plutoRoot: THREE.Group;
  private readonly ctx: EngineContext;
  private readonly targets: Map<string, TargetEntry>;

  private readonly earthElevatorTiltPivot = new THREE.Group();
  private climberPhase = 0;
  private crisisEarthElevators: ReturnType<typeof buildSpaceElevators> | null = null;
  private crisisGWArray: THREE.Group | null = null;
  crisisDoomsdayFleet: THREE.Group | null = null;
  private crisisDropletHolder: THREE.Group | null = null;
  private crisisDropletMat: THREE.ShaderMaterial | null = null;
  private crisisDropletJupiterTex: THREE.Texture | null = null;
  private readonly crisisSpaceGroup = new THREE.Group();
  staircaseProbe: THREE.Group | null = null;
  gravityBlueSpace: THREE.Group | null = null;

  private readonly bunkerGroup = new THREE.Group();
  readonly bunkerJupiterRoot = new THREE.Group();
  readonly haloCityRoot = new THREE.Group();
  readonly bunkerSaturnRoot = new THREE.Group();
  readonly bunkerUranusRoot = new THREE.Group();
  readonly bunkerNeptuneRoot = new THREE.Group();
  private bunkerJupiterLight: THREE.PointLight | null = null;
  private haloCityLight: THREE.PointLight | null = null;
  private bunkerSaturnLight: THREE.PointLight | null = null;
  private plutoVaultGroup: THREE.Group | null = null;
  private readonly plutoVaultPivot = new THREE.Group();

  private crisisBuilt = false;
  private bunkerBuilt = false;
  private playElapsed = 0;

  private readonly plutoVaultNormal = new THREE.Vector3(
    Math.cos(THREE.MathUtils.degToRad(28)) * Math.cos(THREE.MathUtils.degToRad(35)),
    Math.sin(THREE.MathUtils.degToRad(28)),
    Math.cos(THREE.MathUtils.degToRad(28)) * Math.sin(THREE.MathUtils.degToRad(35)),
  ).normalize();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly umbraCones = new Map<string, { mesh: THREE.Mesh; baseRadius: number; length: number }>();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly bunkerPlacements: readonly [string, THREE.Group][];

  constructor(
    group: THREE.Group,
    earthInertialGroup: THREE.Group,
    plutoRoot: THREE.Group,
    ctx: EngineContext,
    targets: Map<string, TargetEntry>,
  ) {
    this.group = group;
    this.earthInertialGroup = earthInertialGroup;
    this.plutoRoot = plutoRoot;
    this.ctx = ctx;
    this.targets = targets;
    this.crisisSpaceGroup.visible = false;
    this.bunkerGroup.visible = false;
    this.earthElevatorTiltPivot.quaternion.setFromUnitVectors(
      this.upAxis,
      getPlanetPoleDirectionScene("earth"),
    );
    this.earthInertialGroup.add(this.earthElevatorTiltPivot);
    this.group.add(this.crisisSpaceGroup, this.bunkerGroup);
    this.bunkerPlacements = [
      ["jupiter", this.bunkerJupiterRoot],
      ["saturn", this.bunkerSaturnRoot],
      ["uranus", this.bunkerUranusRoot],
      ["neptune", this.bunkerNeptuneRoot],
    ];
  }

  private ensureElevatorsBuilt(): void {
    if (this.crisisEarthElevators) return;
    const { assets } = this.ctx;
    this.crisisEarthElevators = buildSpaceElevators(
      PLANET_VISUALS.earth.radius,
      assets.metalNormalTex,
      "space-elevator",
      assets.envMap,
    );
    this.crisisEarthElevators.group.visible = false;
    this.earthElevatorTiltPivot.add(this.crisisEarthElevators.group);
    for (const arm of this.crisisEarthElevators.arms) {
      void assets
        .loadNormalizedGLB("./models/space_elevator_terminal.glb", 0.018)
        .then((term) => {
          if (!term || !hasRenderableMesh(term)) return;
          term.traverse((part) => {
            if (/_(centrifuge|rotor_ports)$/.test(part.name)) arm.rotors.push(part);
            const mesh = part as THREE.Mesh;
            if (!mesh.isMesh) return;
            const clampMat = (m: THREE.Material): THREE.Material => {
              const c = m.clone();
              if (c instanceof THREE.MeshStandardMaterial) {
                c.roughness = Math.max(c.roughness, 0.36);
                c.emissiveIntensity = Math.min(c.emissiveIntensity, 0.42);
              }
              return c;
            };
            mesh.material = Array.isArray(mesh.material)
              ? mesh.material.map(clampMat)
              : clampMat(mesh.material);
          });
          arm.fallback.visible = false;
          tagObjectTree(term, "space-elevator");
          arm.mount.add(term);
        });
    }
    this.targets.set("space-elevator", {
      object: this.crisisEarthElevators.arms[0]?.mount ?? this.earthInertialGroup,
      trackAnchor: this.earthInertialGroup,
      flyDist: (physical) => (physical ? 0.022 : 0.34),
      bias: "default",
    });
  }

  private ensureCrisisBuilt(): void {
    this.ensureElevatorsBuilt();
    if (this.crisisBuilt) return;
    this.crisisBuilt = true;
    const { assets } = this.ctx;

    this.crisisGWArray = buildGWTransmitter(
      assets.metalNormalTex,
      assets.envMap,
      "gw-earth",
    );
    upgradeGroupWithNASA_GLB(
      this.crisisGWArray,
      "./models/gw_relay_antenna.glb",
      0.85,
      assets,
      "gw-earth",
      [0, 0, 0],
    );
    this.crisisGWArray.scale.setScalar(0.024);
    // High-inclination polar standoff (r = 0.1606): strictly outside equatorial elevators & strictly inside Moon inner edge (0.1915)
    this.crisisGWArray.position.set(0.048, 0.148, -0.040);
    this.crisisGWArray.visible = false;
    this.earthInertialGroup.add(this.crisisGWArray);
    this.targets.set("gw-earth", {
      object: this.crisisGWArray,
      flyDist: (physical) => (physical ? 0.022 : 0.22),
      bias: "default",
    });

    this.staircaseProbe = buildStaircaseProbe(
      assets.metalNormalTex,
      assets.envMap,
      "staircase-probe",
    );
    upgradeGroupWithNASA_GLB(
      this.staircaseProbe,
      "./models/staircase_sail_probe.glb",
      0.56,
      assets,
      "staircase-probe",
      [0, -Math.PI / 2, 0],
    );
    this.staircaseProbe.userData.baseAu = { x: 1.85, y: 1.35, z: 0.22 };
    this.crisisSpaceGroup.add(this.staircaseProbe);

    this.gravityBlueSpace = buildGravityBlueSpacePair(
      assets.metalNormalTex,
      assets.envMap,
      assets.hullPBR,
      "gravity-bluespace",
    );
    const gbFallbackChildren = [...this.gravityBlueSpace.children];
    const gbClamp = (root: THREE.Object3D): void => {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const fix = (m: THREE.Material): THREE.Material => {
          const c = m.clone();
          if (c instanceof THREE.MeshStandardMaterial) {
            c.envMapIntensity = Math.max(c.envMapIntensity, 1.35);
            c.roughness = Math.max(c.roughness, 0.36);
            c.emissiveIntensity = Math.min(c.emissiveIntensity, 0.85);
          }
          return c;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(fix) : fix(mesh.material);
      });
    };
    void Promise.all([
      assets.loadNormalizedGLB("./models/gravity_gw_frigate.glb", 0.42),
      assets.loadNormalizedGLB("./models/natural_selection_cruiser.glb", 0.44),
    ]).then(([frigate, cruiser]) => {
      if (!frigate || !cruiser || !this.gravityBlueSpace) return;
      const gShip = frigate.clone();
      gbClamp(gShip);
      gShip.position.set(-0.14, 0.03, 0);
      tagObjectTree(gShip, "gravity-bluespace");
      const bShip = cruiser.clone();
      gbClamp(bShip);
      bShip.position.set(0.16, -0.04, 0.08);
      bShip.rotation.y = 0.14;
      tagObjectTree(bShip, "gravity-bluespace");
      for (const ch of gbFallbackChildren) ch.visible = false;
      this.gravityBlueSpace.add(gShip, bShip);
    });
    this.gravityBlueSpace.userData.baseAu = { x: -4.2, y: 5.8, z: -0.35 };
    this.crisisSpaceGroup.add(this.gravityBlueSpace);

    this.targets.set("staircase-probe", {
      object: this.staircaseProbe,
      flyDist: (physical) => (physical ? 0.055 : 0.72),
      bias: "default",
    });
    this.targets.set("gravity-bluespace", {
      object: this.gravityBlueSpace,
      flyDist: (physical) => (physical ? 0.065 : 0.78),
      bias: "default",
    });

    // Combined Earth-Jupiter Doomsday Fleet: Blender hero flagships + staggered 3D wedge echelon + real Droplet
    const dfGroup = new THREE.Group();
    const clampHeroMaterial = (root: THREE.Object3D): void => {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const apply = (m: THREE.Material): THREE.Material => {
          const cloned = m.clone();
          if (cloned instanceof THREE.MeshStandardMaterial) {
            cloned.roughness = Math.max(cloned.roughness, 0.36);
            cloned.emissiveIntensity = Math.min(cloned.emissiveIntensity, 0.75);
          }
          return cloned;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(apply)
          : apply(mesh.material);
      });
    };

    // Keep the fleet absent until the real Blender hull is available.
    const placeholderGeo = new THREE.BufferGeometry();
    const hullMat = new THREE.MeshStandardMaterial({
      color: "#7f92aa",
      metalness: 0.72,
      roughness: 0.42,
      emissive: "#162638",
      emissiveIntensity: 0.06,
      normalMap: assets.metalNormalTex,
    });
    const escortCount = 36;
    const fleetInst = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(
      placeholderGeo,
      hullMat,
      escortCount,
    );
    fleetInst.visible = false;
    const drivePos = new Float32Array(escortCount * 3);
    const dummy = new THREE.Object3D();
    const alloyColor = new THREE.Color();
    for (let i = 0; i < escortCount; i++) {
      // Canonical 9x4 rectangular parade matrix matching Act 04 Doomsday Battle formation (parallel forward heading)
      const col = i % 9;
      const row = Math.floor(i / 9);
      const sx = (col - 4) * 0.145;
      const sy = (row - 1.5) * 0.095;
      const sz = -0.26 - (col % 3) * 0.05;
      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(0, -Math.PI / 2, 0);
      const sc = 0.78 + ((i * 13) % 5) * 0.04;
      dummy.scale.set(sc, sc * 0.85, sc);
      dummy.updateMatrix();
      fleetInst.setMatrixAt(i, dummy.matrix);
      const shade = 0.78 + ((i * 17) % 11) * 0.022;
      alloyColor.setRGB(shade * 0.90, shade * 0.95, shade * 1.02);
      fleetInst.setColorAt(i, alloyColor);
      drivePos[3 * i] = sx;
      drivePos[3 * i + 1] = sy;
      drivePos[3 * i + 2] = sz - 0.068 * sc;
    }
    fleetInst.instanceMatrix.needsUpdate = true;
    if (fleetInst.instanceColor) fleetInst.instanceColor.needsUpdate = true;
    const driveGeo = new THREE.BufferGeometry();
    driveGeo.setAttribute("position", new THREE.BufferAttribute(drivePos, 3));
    const drivesPts = new THREE.Points(
      driveGeo,
      createRadialPsfPointsMaterial({
        color: "#6ad8ff",
        map: assets.coronaTex,
        size: 0.055,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    drivesPts.visible = false;

    const naturalSelectionMount = new THREE.Group();
    naturalSelectionMount.name = "hero-natural-selection";
    naturalSelectionMount.position.set(-0.26, 0.05, 0.08);
    naturalSelectionMount.rotation.y = -Math.PI / 2;
    naturalSelectionMount.userData.extent = 0.28;
    const dreadnoughtMount = new THREE.Group();
    dreadnoughtMount.name = "hero-dreadnought";
    dreadnoughtMount.position.set(0.26, -0.04, 0.04);
    dreadnoughtMount.rotation.y = -Math.PI / 2;
    dreadnoughtMount.userData.extent = 0.26;
    dfGroup.add(naturalSelectionMount, dreadnoughtMount);

    void assets.loadNormalizedGLB("./models/natural_selection_cruiser.glb", 0.28).then((ship) => {
      if (!ship) return;
      const hero = ship.clone();
      clampHeroMaterial(hero);
      tagObjectTree(hero, "doomsday-fleet");
      naturalSelectionMount.add(hero);
    });
    void assets.loadNormalizedGLB("./models/dreadnought_hero.glb", 0.26).then((ship) => {
      if (!ship) return;
      const lodMeshes: THREE.Mesh[] = [];
      ship.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
        if (mesh.userData?.fleetLod || mesh.name.includes("fleet_lod")) {
          if (mesh.scale.lengthSq() === 0) mesh.scale.setScalar(1);
          lodMeshes.push(mesh);
        }
      });
      const srcMesh = lodMeshes[0];
      if (srcMesh) {
        ship.updateMatrixWorld(true);
        const instGeo = srcMesh.geometry.clone().applyMatrix4(srcMesh.matrixWorld);
        instGeo.scale(0.42, 0.42, 0.42);
        instGeo.computeBoundingSphere();
        const lodMaterial = (source: THREE.Material): THREE.Material => {
          const material = source.clone();
          if (material instanceof THREE.MeshStandardMaterial) {
            material.emissiveIntensity = 0;
            material.roughness = Math.max(0.42, material.roughness);
          }
          return material;
        };
        fleetInst.geometry = instGeo;
        fleetInst.material = Array.isArray(srcMesh.material)
          ? srcMesh.material.map(lodMaterial)
          : lodMaterial(srcMesh.material);
        srcMesh.visible = false;
        fleetInst.visible = true;
        drivesPts.visible = true;
        placeholderGeo.dispose();
        hullMat.dispose();
      }
      const hero = ship.clone();
      clampHeroMaterial(hero);
      tagObjectTree(hero, "doomsday-fleet");
      dreadnoughtMount.add(hero);
    });

    this.crisisDropletJupiterTex = assets.loadImageTexture("./textures/jupiter.webp");
    const dropletMat = new THREE.ShaderMaterial({
      vertexShader: DROPLET_MIRROR_VERTEX,
      fragmentShader: DROPLET_MIRROR_FRAGMENT,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(-0.65, 0.32, 0.68).normalize() },
        uPlanetPos: { value: new THREE.Vector3(6.4, -9.8, -19.5) },
        uPlanetRadius: { value: 10.5 },
        uPlanetMap: { value: this.crisisDropletJupiterTex },
        uHasPlanetMap: { value: this.crisisDropletJupiterTex.image ? 1 : 0 },
        uIsEarth: { value: 0 },
        uMilkyWayMap: { value: assets.milkyWayTex },
        uHasMilkyWayMap: { value: assets.milkyWayTex.image ? 1 : 0 },
        uIsBattle: { value: 0 },
        uBreachGlow: { value: 0 },
        uBreachWorldPos: { value: new THREE.Vector3(0, 0, 0) },
        uBreachWorldPos2: { value: new THREE.Vector3(0, 0, 0) },
        uBreachIntensity2: { value: 0 },
        uTime: this.ctx.uGlobalTime,
      },
    });
    this.crisisDropletMat = dropletMat;
    const dropletHolder = new THREE.Group();
    dropletHolder.name = "crisis-droplet-holder";
    dropletHolder.position.set(0, 0.02, 0.44);
    this.crisisDropletHolder = dropletHolder;
    const aftGlint = new THREE.Sprite(new THREE.SpriteMaterial({
      map: assets.coronaTex,
      color: "#d9f3ff",
      transparent: true,
      opacity: 0.20,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    aftGlint.scale.setScalar(0.017);
    aftGlint.position.set(0, 0, -0.024);
    aftGlint.visible = false;
    dropletHolder.add(aftGlint);

    void assets.loadNormalizedGLB("./models/droplet_strongforce.glb", 0.048).then((dropGlb) => {
      if (!dropGlb) return;
      const heroDrop = dropGlb.clone();
      heroDrop.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).material = dropletMat;
        }
      });
      heroDrop.rotation.y = Math.PI / 2;
      tagObjectTree(heroDrop, "doomsday-fleet");
      aftGlint.visible = true;
      dropletHolder.add(heroDrop);
    });

    dfGroup.add(fleetInst, drivesPts, dropletHolder);
    dfGroup.traverse((o) => {
      o.userData.bodyId = "doomsday-fleet";
    });
    this.crisisDoomsdayFleet = dfGroup;
    this.crisisSpaceGroup.add(dfGroup);
    this.targets.set("doomsday-fleet", {
      object: dfGroup,
      flyDist: (physical) => (physical ? 0.036 : 0.46),
      bias: "default",
    });
  }

  private mountBunkerHero(
    parentRoot: THREE.Group,
    pos: [number, number, number],
    rotEuler: [number, number, number],
    extent: number,
    tagId: string,
    accentHex: string,
  ): void {
    const { assets } = this.ctx;
    const fallback = buildBunkerCity(assets.metalNormalTex, assets.envMap, tagId, accentHex);
    fallback.scale.setScalar(extent * 1.45);
    fallback.position.set(...pos);
    fallback.rotation.set(...rotEuler);
    fallback.userData.bunkerExtent = extent;
    parentRoot.add(fallback);

    void assets.loadNormalizedGLB("./models/bunker_oneill.glb", extent).then((hero) => {
      if (!hero || !hasRenderableMesh(hero)) return;
      // Warm Jupiter-albedo bounce readability & habitat-window glow inside gas-giant umbra
      const tint = new THREE.Color(accentHex);
      const hullLift = new THREE.Color("#9ab0c8");
      const hullEmissiveTint = tint.clone().lerp(hullLift, 0.45);
      hero.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const tune = (m: THREE.Material): THREE.Material => {
          const c = m.clone();
          if (c instanceof THREE.MeshStandardMaterial) {
            c.color.lerp(hullLift, 0.30);
            c.metalness = Math.min(c.metalness, 0.72);
            c.envMapIntensity = Math.max(c.envMapIntensity, 1.85);
            c.roughness = THREE.MathUtils.clamp(c.roughness, 0.34, 0.58);
            if (c.emissiveIntensity <= 0.02) {
              c.emissive.copy(hullEmissiveTint);
              c.emissiveIntensity = 0.20;
            } else {
              c.emissiveIntensity = Math.min(Math.max(c.emissiveIntensity, 1.40), 1.80);
            }
          }
          return c;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(tune)
          : tune(mesh.material);
      });
      hero.position.set(...pos);
      hero.rotation.set(...rotEuler);
      hero.userData.spinner = hero.getObjectByName("bunker_oneill_root");
      hero.userData.bunkerExtent = extent;
      tagObjectTree(hero, tagId);
      fallback.visible = false;
      parentRoot.add(hero);
    });
  }

  private mountHaloCityHero(
    parentRoot: THREE.Group,
    rotEuler: [number, number, number],
    extent: number,
    accentHex: string,
  ): void {
    const { assets } = this.ctx;
    const fallback = buildHaloRingFallback(extent, assets.metalNormalTex, assets.envMap, "halo-city", accentHex);
    fallback.rotation.set(...rotEuler);
    fallback.userData.bunkerExtent = extent;
    parentRoot.add(fallback);

    void assets.loadNormalizedGLB("./models/halo_city_ring.glb", extent).then((hero) => {
      if (!hero || !hasRenderableMesh(hero)) return;
      const tint = new THREE.Color(accentHex);
      const hullLift = new THREE.Color("#a8c2dc");
      const hullEmissiveTint = tint.clone().lerp(hullLift, 0.42);
      hero.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const tune = (m: THREE.Material): THREE.Material => {
          const c = m.clone();
          if (c instanceof THREE.MeshStandardMaterial) {
            c.color.lerp(hullLift, 0.18);
            c.metalness = Math.min(c.metalness, 0.74);
            c.envMapIntensity = Math.max(c.envMapIntensity, 1.85);
            c.roughness = THREE.MathUtils.clamp(c.roughness, 0.26, 0.56);
            if (c.emissiveIntensity <= 0.02) {
              c.emissive.copy(hullEmissiveTint);
              c.emissiveIntensity = 0.12;
            } else {
              c.emissiveIntensity = Math.min(Math.max(c.emissiveIntensity, 1.15), 1.55);
            }
          }
          return c;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(tune)
          : tune(mesh.material);
      });
      hero.rotation.set(...rotEuler);
      hero.userData.spinner = hero.getObjectByName("halo_ring_spinner") ?? hero;
      hero.userData.bunkerExtent = extent;
      tagObjectTree(hero, "halo-city");
      fallback.visible = false;
      parentRoot.add(hero);
    });
  }

  private ensureBunkerBuilt(): void {
    this.ensureElevatorsBuilt();
    if (this.bunkerBuilt) return;
    this.bunkerBuilt = true;
    const { assets } = this.ctx;

    // Book III Canon: Asia I, North America I, Europe I in Jupiter's anti-solar umbra cone (R = 0.245, tapered far R = 0.176).
    // Radial distance <= 0.114 (+0.036 = 0.150 < 0.176) and pairwise center separation >= 0.175 (> 2.4x extent = 0.072).
    const jupSpecs: { pos: [number, number, number]; rot: [number, number, number]; accent: string }[] = [
      { pos: [0, 0.082, 0], rot: [0.06, 0.14, 0.04], accent: "#ffd98c" },
      { pos: [-0.098, -0.058, 0.04], rot: [-0.08, 0.22, 0.12], accent: "#8ce2ff" },
      { pos: [0.098, -0.058, -0.04], rot: [0.08, -0.18, -0.10], accent: "#ffd98c" },
    ];
    for (const spec of jupSpecs) {
      this.mountBunkerHero(
        this.bunkerJupiterRoot,
        spec.pos,
        spec.rot,
        BUNKER_EXTENTS["bunker-jupiter"],
        "bunker-jupiter",
        spec.accent,
      );
    }

    // Book III Canon: Thomas Wade's Halo City (toroidal ring city / curvature accelerator in Jupiter's outer shadow L2 zone)
    this.mountHaloCityHero(this.haloCityRoot, [0.36, 0.52, 0.14], BUNKER_EXTENTS["halo-city"], "#9ce4ff");

    // Saturn, Uranus & Neptune Shadow Bunker Cities (proportional to host gas giants, strictly inside umbra cones)
    this.mountBunkerHero(
      this.bunkerSaturnRoot,
      [0, 0, 0],
      [-0.08, 0.18, 0.08],
      BUNKER_EXTENTS["bunker-saturn"],
      "bunker-saturn",
      "#ffd480",
    );
    this.mountBunkerHero(
      this.bunkerUranusRoot,
      [0, 0, 0],
      [0.10, -0.14, 0.08],
      BUNKER_EXTENTS["bunker-uranus"],
      "bunker-uranus",
      "#8ce8d8",
    );
    this.mountBunkerHero(
      this.bunkerNeptuneRoot,
      [0, 0, 0],
      [-0.10, 0.16, -0.08],
      BUNKER_EXTENTS["bunker-neptune"],
      "bunker-neptune",
      "#8eb8ff",
    );

    for (const id of ["jupiter", "saturn", "uranus", "neptune"] as const) {
      const baseRadius = PLANET_VISUALS[id]?.radius ?? 0.12;
      const farRadius = baseRadius * UMBRA_FAR_TAPER;
      const length = UMBRA_OVERVIEW_LENGTHS[id];
      const coneGeo = new THREE.CylinderGeometry(farRadius, baseRadius, length, 28, 1, true);
      // Anchor cone base cleanly at planet terminator (z = 0) extending leeward to z = +length
      coneGeo.translate(0, length * 0.5, 0);
      coneGeo.rotateX(Math.PI / 2);
      const umbra = new THREE.Mesh(
        coneGeo,
        new THREE.ShaderMaterial({
          vertexShader: UMBRA_CONE_VERTEX,
          fragmentShader: UMBRA_CONE_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color("#142236") },
            uOpacity: { value: 0.16 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      this.umbraCones.set(id, { mesh: umbra, baseRadius, length });
      this.bunkerGroup.add(umbra);
    }

    this.plutoVaultGroup = buildPlutoVaultBeacon(
      assets.metalNormalTex,
      assets.envMap,
      "pluto-vault",
    );
    // Anchor recessed flush into Tombaugh Regio mid-latitude crust using authoritative preset overview radius (0.032)
    this.plutoVaultGroup.position.copy(this.plutoVaultNormal).multiplyScalar(PLUTO_OVERVIEW_RADIUS * 0.965);
    this.plutoVaultGroup.quaternion.setFromUnitVectors(this.upAxis, this.plutoVaultNormal);
    this.plutoVaultGroup.scale.setScalar(0.042);
    this.plutoVaultGroup.visible = false;
    this.plutoVaultPivot.add(this.plutoVaultGroup);
    this.plutoRoot.add(this.plutoVaultPivot);
    const vaultGroup = this.plutoVaultGroup;
    void assets.loadNormalizedGLB("./models/pluto_vault_memorial.glb", 0.48).then((vault) => {
      if (!vault || !hasRenderableMesh(vault)) return;
      const hero = vault.clone();
      tagObjectTree(hero, "pluto-vault");
      for (const ch of vaultGroup.children) ch.visible = false;
      vaultGroup.add(hero);
    });
    // Local planetary-albedo bounce fill lights mounted on bunkerGroup (siblings of bunker roots so city child counts stay exact)
    this.bunkerJupiterLight = new THREE.PointLight("#f0c890", 2.8, 0.95, 1.3);
    this.haloCityLight = new THREE.PointLight("#cde2f8", 2.8, 0.85, 1.3);
    this.bunkerSaturnLight = new THREE.PointLight("#ebd2a4", 2.1, 0.75, 1.35);
    this.bunkerGroup.add(
      this.bunkerJupiterRoot,
      this.haloCityRoot,
      this.bunkerSaturnRoot,
      this.bunkerUranusRoot,
      this.bunkerNeptuneRoot,
      this.bunkerJupiterLight,
      this.haloCityLight,
      this.bunkerSaturnLight,
    );

    this.targets.set("bunker-jupiter", {
      object: this.bunkerJupiterRoot,
      flyDist: (physical) => (physical ? 0.055 : 0.44),
      bias: "bunker",
    });
    this.targets.set("halo-city", {
      object: this.haloCityRoot,
      flyDist: (physical) => (physical ? 0.032 : 0.28),
      bias: "bunker",
    });
    this.targets.set("bunker-saturn", {
      object: this.bunkerSaturnRoot,
      flyDist: (physical) => (physical ? 0.042 : 0.34),
      bias: "bunker",
    });
    this.targets.set("bunker-uranus", {
      object: this.bunkerUranusRoot,
      flyDist: (physical) => (physical ? 0.032 : 0.26),
      bias: "bunker",
    });
    this.targets.set("bunker-neptune", {
      object: this.bunkerNeptuneRoot,
      flyDist: (physical) => (physical ? 0.032 : 0.26),
      bias: "bunker",
    });
    this.targets.set("pluto-vault", {
      object: this.plutoVaultGroup,
      trackAnchor: this.plutoRoot,
      flyDist: (physical) => (physical ? 0.024 : 0.18),
      bias: "pluto",
    });
  }

  ensureForEra(era: ObservatoryState["solarEra"]): void {
    if (era === "crisis-deterrence") this.ensureCrisisBuilt();
    else if (era === "bunker-era") this.ensureBunkerBuilt();
  }

  update(
    dt: number,
    _elapsed: number,
    solarYears: number,
    physical: boolean,
    planetRoots: Map<string, THREE.Group>,
    planetSurfaces: Map<string, THREE.Mesh>,
    state: ObservatoryState,
  ): void {
    const isCrisis = state.solarEra === "crisis-deterrence";
    const isBunker = state.solarEra === "bunker-era";
    const calYear = solarYearsToCalendarYear(solarYears);
    const hasElevators = isEpochObjectActive("space-elevator", calYear, state.solarEra);

    if (isCrisis) this.ensureCrisisBuilt();
    else if (isBunker) this.ensureBunkerBuilt();

    if (state.solarPlaying) {
      this.playElapsed += dt;
    }

    if (this.crisisEarthElevators) {
      this.crisisEarthElevators.group.visible = hasElevators;
      if (hasElevators) {
        const earthSurf = planetSurfaces.get("earth");
        if (earthSurf) {
          // Exact R_z(obliquity) * R_y(earthSpin) lock to equatorial anchor points
          this.crisisEarthElevators.group.rotation.y = earthSurf.rotation.y;
        }
        if (state.solarPlaying) {
          this.climberPhase =
            (this.climberPhase + dt * Math.min(2.4, Math.max(0.12, state.solarSpeed * 0.08)) * 0.22) % 1;
        }
        this.crisisEarthElevators.animate(this.climberPhase, this.playElapsed);
      }
    }

    if (this.crisisGWArray) {
      this.crisisGWArray.visible = isEpochObjectActive("gw-earth", calYear, state.solarEra);
      if (isCrisis) {
        const ring = this.crisisGWArray.userData.waveRing as THREE.Mesh | undefined;
        const loadedRotor = this.crisisGWArray.children.find(
          (child) => child.userData.bodyId === "gw-earth",
        );
        if (loadedRotor && this.crisisGWArray.userData.rotor !== loadedRotor) {
          this.crisisGWArray.userData.rotor = loadedRotor;
          if (ring && ring.parent !== this.crisisGWArray) this.crisisGWArray.add(ring);
        }
        const rotor = this.crisisGWArray.userData.rotor as THREE.Group | undefined;
        if (state.solarPlaying) {
          if (rotor && rotor.visible && rotor.parent) rotor.rotation.z += dt * 1.4;
          if (ring && ring.visible && ring.parent) {
            const pulse = 1 + 0.35 * ((this.playElapsed * 0.9) % 1);
            ring.scale.setScalar(pulse);
            (ring.material as THREE.MeshBasicMaterial).opacity =
              0.72 * (1 - ((this.playElapsed * 0.9) % 1));
          }
        }
      }
    }

    this.crisisSpaceGroup.visible = isCrisis;
    if (this.staircaseProbe) this.staircaseProbe.visible = isEpochObjectActive("staircase-probe", calYear, state.solarEra);
    if (this.gravityBlueSpace) this.gravityBlueSpace.visible = isEpochObjectActive("gravity-bluespace", calYear, state.solarEra);
    if (this.crisisDoomsdayFleet) this.crisisDoomsdayFleet.visible = isEpochObjectActive("doomsday-fleet", calYear, state.solarEra);

    this.bunkerGroup.visible = isBunker;
    const bunkerJupiterActive = isEpochObjectActive("bunker-jupiter", calYear, state.solarEra);
    const haloCityActive = isEpochObjectActive("halo-city", calYear, state.solarEra);
    const bunkerSaturnActive = isEpochObjectActive("bunker-saturn", calYear, state.solarEra);
    const bunkerUranusActive = isEpochObjectActive("bunker-uranus", calYear, state.solarEra);
    const bunkerNeptuneActive = isEpochObjectActive("bunker-neptune", calYear, state.solarEra);
    const plutoVaultActive = isEpochObjectActive("pluto-vault", calYear, state.solarEra);

    this.bunkerJupiterRoot.visible = bunkerJupiterActive;
    this.haloCityRoot.visible = haloCityActive;
    this.bunkerSaturnRoot.visible = bunkerSaturnActive;
    this.bunkerUranusRoot.visible = bunkerUranusActive;
    this.bunkerNeptuneRoot.visible = bunkerNeptuneActive;
    if (this.bunkerJupiterLight) this.bunkerJupiterLight.visible = bunkerJupiterActive;
    if (this.haloCityLight) this.haloCityLight.visible = haloCityActive;
    if (this.bunkerSaturnLight) this.bunkerSaturnLight.visible = bunkerSaturnActive;
    if (this.plutoVaultGroup) this.plutoVaultGroup.visible = plutoVaultActive;

    if (isCrisis && this.staircaseProbe && this.gravityBlueSpace) {
      const crisisDtYr = Math.max(-40, Math.min(180, solarYears - 208.5));
      const spAu = this.staircaseProbe.userData.baseAu as { x: number; y: number; z: number };
      // Outbound Staircase cruise toward Alpha Centauri direction (visualized gently across book decades)
      const spScale = Math.max(0.45, 1 + crisisDtYr * 0.018);
      solarScalePoint(spAu.x * spScale, spAu.y * spScale, spAu.z * spScale, physical, this.staircaseProbe.position);
      this.staircaseProbe.scale.setScalar(physical ? 0.08 : 1.0);
      this.staircaseProbe.lookAt(0, 0, 0);

      const gbAu = this.gravityBlueSpace.userData.baseAu as { x: number; y: number; z: number };
      const gbScale = Math.max(0.55, 1 + crisisDtYr * 0.014);
      solarScalePoint(gbAu.x * gbScale, gbAu.y * gbScale, gbAu.z * gbScale, physical, this.gravityBlueSpace.position);
      this.gravityBlueSpace.scale.setScalar(physical ? 0.08 : 1.0);
      this.gravityBlueSpace.lookAt(0, 0, 0);

      if (this.crisisDoomsdayFleet) {
        const jupRoot = planetRoots.get("jupiter");
        const jupSurf = planetSurfaces.get("jupiter");
        if (jupRoot && jupSurf) {
          const jupOptScale = Math.max(1e-5, jupRoot.scale.x);
          const jupKm = SOLAR_BODY_RADIUS_KM.get("jupiter");
          const jupR = getPlanetVisualRadius("jupiter", jupKm, PLANET_VISUALS.jupiter.radius, physical);
          this.tmpDir.copy(jupRoot.position).normalize();
          // Keep fleet strictly sunward of Jupiter and clear of Callisto's orbit across 360 deg
          const outerMoon = getPlanetOuterClearance("jupiter", physical);
          const standoff = (physical ? outerMoon + jupR * 1.4 : outerMoon + 0.216) * jupOptScale;
          this.crisisDoomsdayFleet.position
            .copy(jupRoot.position)
            .addScaledVector(this.tmpDir, -standoff);
          this.crisisDoomsdayFleet.position.y += (physical ? 0.014 : 0.10) * jupOptScale;
          this.crisisDoomsdayFleet.scale.setScalar((physical ? 0.042 : 0.28) * jupOptScale);
          this.crisisDoomsdayFleet.lookAt(0, 0, 0);

          if (this.crisisDropletHolder) {
            const t = this.playElapsed;
            const sweepX = Math.sin(t * 0.55) * 0.12;
            const sweepY = 0.02 + Math.sin(t * 0.85) * 0.018;
            const sweepZ = 0.44 - (0.5 - 0.5 * Math.cos(t * 0.38)) * 0.09;
            this.crisisDropletHolder.position.set(sweepX, sweepY, sweepZ);
            const vx = Math.cos(t * 0.55) * 0.12 * 0.55;
            const vz = -0.5 * Math.sin(t * 0.38) * 0.38 * 0.09;
            this.crisisDropletHolder.rotation.y = Math.atan2(vx, 0.35 - vz) * 0.28;
          }

          if (this.crisisDropletMat) {
            const u = this.crisisDropletMat.uniforms;
            u.uHasPlanetMap.value = this.crisisDropletJupiterTex?.image ? 1 : 0;
            u.uHasMilkyWayMap.value = this.ctx.assets.milkyWayTex.image ? 1 : 0;
            this.crisisDoomsdayFleet.updateWorldMatrix(true, false);
            jupRoot.updateWorldMatrix(true, false);
            jupRoot.getWorldPosition(u.uPlanetPos.value as THREE.Vector3);
            u.uPlanetRadius.value = Math.max(1e-4, jupSurf.scale.x * jupOptScale);
            this.crisisDoomsdayFleet.getWorldPosition(this.tmpPos);
            (u.uSunDir.value as THREE.Vector3).copy(this.tmpPos).negate();
            if (u.uSunDir.value.lengthSq() > 1e-6) {
              u.uSunDir.value.normalize();
            } else {
              u.uSunDir.value.set(-0.65, 0.32, 0.68).normalize();
            }
          }
        }
      }
    }

    if (isBunker) {
      for (const [id, root] of this.bunkerPlacements) {
        const planet = planetRoots.get(id);
        if (!planet) continue;
        const optScale = Math.max(1e-5, planet.scale.x);
        const radiusKm = SOLAR_BODY_RADIUS_KM.get(id);
        const baseR = PLANET_VISUALS[id]?.radius ?? 0.12;
        const propR = getPlanetVisualRadius(id, radiusKm, baseR, physical);
        const relScale = propR / baseR;
        const outerClearance = getPlanetOuterClearance(id, physical);
        const overviewMargin = BUNKER_OVERVIEW_MARGIN[id] ?? 0.18;
        const offset = physical ? outerClearance + propR * 1.1 : outerClearance + overviewMargin;
        const haloOffset =
          id === "jupiter"
            ? physical
              ? outerClearance + propR * 2.6
              : outerClearance + HALO_JUPITER_OVERVIEW_MARGIN
            : offset;
        const effScale = (physical ? relScale : 1.0) * optScale;

        this.tmpDir.copy(planet.position).normalize();
        root.position.copy(planet.position).addScaledVector(this.tmpDir, offset * optScale);
        root.scale.setScalar(effScale);
        root.lookAt(planet.position);
        if (id === "jupiter") {
          this.haloCityRoot.position
            .copy(planet.position)
            .addScaledVector(this.tmpDir, haloOffset * optScale);
          this.haloCityRoot.position.y += (physical ? propR * 0.18 : HALO_OVERVIEW_Y_OFFSET) * optScale;
          this.haloCityRoot.scale.setScalar(effScale);
          this.haloCityRoot.lookAt(planet.position);
          for (const city of this.haloCityRoot.children) {
            const sp = city.userData.spinner as THREE.Object3D | undefined;
            if (state.solarPlaying && city.visible && sp) sp.rotation.z += dt * 0.35;
          }
          // Position warm Jupiter-albedo bounce lights on the camera-facing 3/4 terminator side of the bunker cluster & Halo City
          const lightScale = effScale;
          const sideLen = Math.hypot(this.tmpDir.z, -this.tmpDir.x);
          const sx = sideLen > 1e-4 ? this.tmpDir.z / sideLen : 1;
          const sz = sideLen > 1e-4 ? -this.tmpDir.x / sideLen : 0;
          if (this.bunkerJupiterLight) {
            this.bunkerJupiterLight.visible = bunkerJupiterActive && optScale > 0.05;
            this.bunkerJupiterLight.position.set(
              root.position.x + (-this.tmpDir.x * 0.14 - sx * 0.16) * lightScale,
              root.position.y + 0.12 * lightScale,
              root.position.z + (-this.tmpDir.z * 0.14 - sz * 0.16) * lightScale,
            );
            this.bunkerJupiterLight.distance = 0.95 * lightScale;
          }
          if (this.haloCityLight) {
            this.haloCityLight.visible = haloCityActive && optScale > 0.05;
            this.haloCityLight.position.set(
              this.haloCityRoot.position.x + (-this.tmpDir.x * 0.12 - sx * 0.14) * lightScale,
              this.haloCityRoot.position.y + 0.10 * lightScale,
              this.haloCityRoot.position.z + (-this.tmpDir.z * 0.12 - sz * 0.14) * lightScale,
            );
            this.haloCityLight.distance = 0.85 * lightScale;
          }
        } else if (id === "saturn" && this.bunkerSaturnLight) {
          this.bunkerSaturnLight.visible = bunkerSaturnActive && optScale > 0.05;
          const lightScale = effScale;
          const sideLen = Math.hypot(this.tmpDir.z, -this.tmpDir.x);
          const sx = sideLen > 1e-4 ? this.tmpDir.z / sideLen : 1;
          const sz = sideLen > 1e-4 ? -this.tmpDir.x / sideLen : 0;
          this.bunkerSaturnLight.position.set(
            root.position.x + (-this.tmpDir.x * 0.12 - sx * 0.13) * lightScale,
            root.position.y + 0.09 * lightScale,
            root.position.z + (-this.tmpDir.z * 0.12 - sz * 0.13) * lightScale,
          );
          this.bunkerSaturnLight.distance = 0.75 * lightScale;
        }
        for (const ch of root.children) {
          const sp = ch.userData.spinner as THREE.Object3D | undefined;
          if (state.solarPlaying && ch.visible && sp) sp.rotation.z += dt * 0.45;
        }

        const coneEntry = this.umbraCones.get(id);
        if (coneEntry) {
          const physLen = (id === "jupiter" ? haloOffset : offset) + propR * 1.4;
          coneEntry.mesh.visible = optScale > 0.02;
          coneEntry.mesh.position.copy(planet.position);
          coneEntry.mesh.lookAt(this.tmpPos.copy(planet.position).add(this.tmpDir));
          coneEntry.mesh.scale.set(
            relScale * optScale,
            relScale * optScale,
            (physical ? physLen / coneEntry.length : 1.0) * optScale,
          );
        }
      }

      const plutoSurface = planetSurfaces.get("pluto");
      if (this.plutoVaultGroup) {
        const basePlutoR = physical ? PLUTO_PHYSICAL_RADIUS : PLUTO_OVERVIEW_RADIUS;
        const livePlutoR =
          plutoSurface && plutoSurface.scale.x > 0 ? plutoSurface.scale.x : basePlutoR;
        const scaleRatio = livePlutoR / PLUTO_OVERVIEW_RADIUS;
        this.plutoVaultGroup.position
          .copy(this.plutoVaultNormal)
          .multiplyScalar(livePlutoR * 0.965);
        this.plutoVaultGroup.quaternion.setFromUnitVectors(this.upAxis, this.plutoVaultNormal);
        this.plutoVaultGroup.scale.setScalar(0.042 * scaleRatio);
      }
    }
    const plutoSurface = planetSurfaces.get("pluto");
    if (plutoSurface) this.plutoVaultPivot.rotation.y = plutoSurface.rotation.y;
  }

  getPickCandidates(): THREE.Object3D[] {
    const list: THREE.Object3D[] = [];
    if (this.crisisEarthElevators) list.push(this.crisisEarthElevators.group);
    if (this.crisisGWArray) list.push(this.crisisGWArray);
    if (this.staircaseProbe) list.push(this.staircaseProbe);
    if (this.gravityBlueSpace) list.push(this.gravityBlueSpace);
    if (this.crisisDoomsdayFleet) list.push(this.crisisDoomsdayFleet);
    if (this.bunkerBuilt) {
      list.push(
        this.bunkerJupiterRoot,
        this.haloCityRoot,
        this.bunkerSaturnRoot,
        this.bunkerUranusRoot,
        this.bunkerNeptuneRoot,
      );
      if (this.plutoVaultGroup) list.push(this.plutoVaultGroup);
    }
    return list;
  }
}
