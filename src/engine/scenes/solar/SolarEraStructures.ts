/**
 * Book II-III Crisis/Deterrence Era (Space Elevators, GW Transmitter Array, Staircase Probe,
 * Gravity & Blue Space) and Bunker Era (4 Shadow Bunker City clusters + soft volumetric umbra cones
 * + Pluto Heritage Vault). Built lazily on first non-real era entry so startup skips unused Sobel PBRs.
 */

import * as THREE from "three";
import { createRadialPsfPointsMaterial } from "../../shaders/materialRegistry";
import { isEpochObjectActive, solarYearsToCalendarYear } from "../../../domain/epochLifecycle";
import { SYSTEM_BODIES } from "../../../domain/systems";
import type { ObservatoryState } from "../../../state/observatoryStore";
import { tagObjectTree, upgradeGroupWithNASA_GLB } from "../../modelUtils";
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
  PLANET_VISUALS,
  solarScalePoint,
  type TargetEntry,
} from "./solarConfig";

const SOLAR_BODY_RADIUS_KM = new Map(
  SYSTEM_BODIES.solar.map((b) => [b.id, b.radiusKm] as const),
);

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
  private readonly umbraCones = new Map<string, { mesh: THREE.Mesh; baseRadius: number }>();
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
        .loadNormalizedGLB("./models/space_elevator_terminal.glb", 0.072)
        .then((term) => {
          if (!term) return;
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
      flyDist: (physical) => (physical ? 0.015 : 0.25),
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
    this.crisisGWArray.scale.setScalar(0.10);
    // Inclined polar/high offset outside equatorial space-elevator sweep (topRadius = 0.249)
    this.crisisGWArray.position.set(0.17, 0.24, -0.15);
    this.crisisGWArray.visible = false;
    this.earthInertialGroup.add(this.crisisGWArray);
    this.targets.set("gw-earth", {
      object: this.crisisGWArray,
      flyDist: (physical) => (physical ? 0.032 : 0.58),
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
      const sz = -0.22 - (col % 3) * 0.045;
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
      drivePos[3 * i + 2] = sz - 0.085 * sc;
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

    void assets.loadNormalizedGLB("./models/natural_selection_cruiser.glb", 0.34).then((ship) => {
      if (!ship) return;
      const hero = ship.clone();
      clampHeroMaterial(hero);
      hero.position.set(-0.14, 0.04, 0.08);
      hero.rotation.y = -Math.PI / 2;
      tagObjectTree(hero, "doomsday-fleet");
      dfGroup.add(hero);
    });
    void assets.loadNormalizedGLB("./models/dreadnought_hero.glb", 0.32).then((ship) => {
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
      hero.position.set(0.15, -0.03, 0.04);
      hero.rotation.y = -Math.PI / 2;
      tagObjectTree(hero, "doomsday-fleet");
      dfGroup.add(hero);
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
    dropletHolder.position.set(0, 0.02, 0.44);
    const aftGlint = new THREE.Sprite(new THREE.SpriteMaterial({
      map: assets.coronaTex,
      color: "#d9f3ff",
      transparent: true,
      opacity: 0.20,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    aftGlint.scale.setScalar(0.042);
    aftGlint.position.set(0, 0, -0.055);
    aftGlint.visible = false;
    dropletHolder.add(aftGlint);

    void assets.loadNormalizedGLB("./models/droplet_strongforce.glb", 0.12).then((dropGlb) => {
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
      flyDist: (physical) => (physical ? 0.045 : 0.72),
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
    parentRoot.add(fallback);

    void assets.loadNormalizedGLB("./models/bunker_oneill.glb", extent).then((hero) => {
      if (!hero) return;
      // Local architectural IBL & habitat-window readability inside gas-giant umbra (zero global PointLights)
      const tint = new THREE.Color(accentHex);
      hero.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const tune = (m: THREE.Material): THREE.Material => {
          const c = m.clone();
          if (c instanceof THREE.MeshStandardMaterial) {
            c.envMapIntensity = Math.max(c.envMapIntensity, 1.35);
            c.roughness = Math.max(c.roughness, 0.34);
            if (c.emissiveIntensity <= 0.02) {
              c.emissive.copy(tint);
              c.emissiveIntensity = 0.055;
            } else {
              c.emissiveIntensity = Math.min(Math.max(c.emissiveIntensity, 0.95), 1.15);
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
      tagObjectTree(hero, tagId);
      fallback.visible = false;
      parentRoot.add(hero);
    });
  }

  private ensureBunkerBuilt(): void {
    this.ensureElevatorsBuilt();
    if (this.bunkerBuilt) return;
    this.bunkerBuilt = true;
    const { assets } = this.ctx;

    const jupSpecs: { pos: [number, number, number]; rot: [number, number, number]; accent: string }[] = [
      { pos: [0, 0.165, 0], rot: [0.16, 0.38, 0.08], accent: "#ffd98c" },
      { pos: [-0.31, -0.105, 0.23], rot: [-0.22, 1.18, 0.34], accent: "#8ce2ff" },
      { pos: [0.31, -0.095, -0.21], rot: [0.28, -0.72, -0.22], accent: "#ffd98c" },
    ];
    for (const spec of jupSpecs) {
      this.mountBunkerHero(this.bunkerJupiterRoot, spec.pos, spec.rot, 0.25, "bunker-jupiter", spec.accent);
    }

    // Book III Canon: Halo City sits in Jupiter's shadow/L2 cluster
    this.mountBunkerHero(this.haloCityRoot, [0, 0, 0], [0.2, 0.6, 0], 0.27, "halo-city", "#9ce4ff");

    // Saturn, Uranus & Neptune Shadow Bunker Ring Cities (zero extra PointLights -> zero shader-recompile hitch)
    this.mountBunkerHero(this.bunkerSaturnRoot, [0, 0, 0], [-0.15, 0.5, 0.2], 0.24, "bunker-saturn", "#ffd480");
    this.mountBunkerHero(this.bunkerUranusRoot, [0, 0, 0], [0.22, -0.3, 0.15], 0.21, "bunker-uranus", "#8ce8d8");
    this.mountBunkerHero(this.bunkerNeptuneRoot, [0, 0, 0], [-0.2, 0.35, -0.15], 0.21, "bunker-neptune", "#8eb8ff");

    for (const [id, rad] of [
      ["jupiter", 0.34],
      ["saturn", 0.28],
      ["uranus", 0.20],
      ["neptune", 0.20],
    ] as const) {
      const coneGeo = new THREE.CylinderGeometry(0.14 * rad, rad * 1.0, 2.2, 24, 1, true);
      // Anchor cone base cleanly at planet terminator (z = 0) instead of detaching beyond far pole
      coneGeo.translate(0, 1.1, 0);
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
      this.umbraCones.set(id, { mesh: umbra, baseRadius: rad });
      this.bunkerGroup.add(umbra);
    }

    this.plutoVaultGroup = buildPlutoVaultBeacon(
      assets.metalNormalTex,
      assets.envMap,
      "pluto-vault",
    );
    // Anchor recessed into Tombaugh Regio mid-latitude crust (no North-Pole cap silhouette)
    this.plutoVaultGroup.position.copy(this.plutoVaultNormal).multiplyScalar(0.08 * 0.965);
    this.plutoVaultGroup.quaternion.setFromUnitVectors(this.upAxis, this.plutoVaultNormal);
    this.plutoVaultGroup.scale.setScalar(0.11);
    this.plutoVaultGroup.visible = false;
    this.plutoVaultPivot.add(this.plutoVaultGroup);
    this.plutoRoot.add(this.plutoVaultPivot);
    const vaultGroup = this.plutoVaultGroup;
    void assets.loadNormalizedGLB("./models/pluto_vault_memorial.glb", 0.095 / 0.11).then((vault) => {
      if (!vault) return;
      const hero = vault.clone();
      tagObjectTree(hero, "pluto-vault");
      for (const ch of vaultGroup.children) ch.visible = false;
      vaultGroup.add(hero);
    });
    this.bunkerGroup.add(
      this.bunkerJupiterRoot,
      this.haloCityRoot,
      this.bunkerSaturnRoot,
      this.bunkerUranusRoot,
      this.bunkerNeptuneRoot,
    );

    this.targets.set("bunker-jupiter", {
      object: this.bunkerJupiterRoot,
      flyDist: (physical) => (physical ? 0.085 : 0.95),
      bias: "bunker",
    });
    this.targets.set("halo-city", {
      object: this.haloCityRoot,
      flyDist: (physical) => (physical ? 0.042 : 0.44),
      bias: "bunker",
    });
    this.targets.set("bunker-saturn", {
      object: this.bunkerSaturnRoot,
      flyDist: (physical) => (physical ? 0.058 : 0.88),
      bias: "bunker",
    });
    this.targets.set("bunker-uranus", {
      object: this.bunkerUranusRoot,
      flyDist: (physical) => (physical ? 0.055 : 0.85),
      bias: "bunker",
    });
    this.targets.set("bunker-neptune", {
      object: this.bunkerNeptuneRoot,
      flyDist: (physical) => (physical ? 0.055 : 0.85),
      bias: "bunker",
    });
    this.targets.set("pluto-vault", {
      object: this.plutoVaultGroup,
      flyDist: (physical) => (physical ? 0.032 : 0.5),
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
        if (state.solarPlaying) {
          this.playElapsed += dt;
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
    if (this.plutoVaultGroup) this.plutoVaultGroup.visible = isBunker;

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
          const jupKm = SOLAR_BODY_RADIUS_KM.get("jupiter");
          const jupR = getPlanetVisualRadius("jupiter", jupKm, PLANET_VISUALS.jupiter.radius, physical);
          this.tmpDir.copy(jupRoot.position).normalize();
          // Keep fleet cleanly outside Callisto's orbit (physical 0.088, overview 1.02)
          const standoff = physical ? jupR * 4.6 : 1.14;
          this.crisisDoomsdayFleet.position
            .copy(jupRoot.position)
            .addScaledVector(this.tmpDir, -standoff);
          this.crisisDoomsdayFleet.position.y += physical ? 0.014 : 0.16;
          this.crisisDoomsdayFleet.scale.setScalar(physical ? 0.055 : 0.48);
          this.crisisDoomsdayFleet.lookAt(0, 0, 0);

          if (this.crisisDropletMat) {
            const u = this.crisisDropletMat.uniforms;
            u.uHasPlanetMap.value = this.crisisDropletJupiterTex?.image ? 1 : 0;
            u.uHasMilkyWayMap.value = this.ctx.assets.milkyWayTex.image ? 1 : 0;
            (u.uPlanetPos.value as THREE.Vector3).copy(jupRoot.position);
            u.uPlanetRadius.value = Math.max(0.05, jupSurf.scale.x);
            (u.uSunDir.value as THREE.Vector3).copy(this.crisisDoomsdayFleet.position).negate();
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
        const radiusKm = SOLAR_BODY_RADIUS_KM.get(id);
        const baseR = PLANET_VISUALS[id]?.radius ?? 0.25;
        const propR = getPlanetVisualRadius(id, radiusKm, baseR, physical);
        const relScale = propR / baseR;
        // Keep Saturn bunker cities cleanly outside Iapetus's orbit (physical 0.125, overview 1.28)
        const overviewOffset =
          id === "saturn" ? 1.44 : id === "jupiter" ? 1.22 : id === "uranus" ? 0.84 : 0.78;
        const offset = physical
          ? id === "saturn"
            ? propR * 6.8
            : propR * 4.4
          : overviewOffset;

        this.tmpDir.copy(planet.position).normalize();
        root.position.copy(planet.position).addScaledVector(this.tmpDir, offset);
        root.scale.setScalar(physical ? relScale : 1.0);
        root.lookAt(planet.position);
        if (id === "jupiter") {
          this.haloCityRoot.position
            .copy(planet.position)
            .addScaledVector(this.tmpDir, offset * 1.16);
          this.haloCityRoot.position.y += physical ? propR * 0.85 : 0.24;
          this.haloCityRoot.scale.setScalar(physical ? relScale : 1.0);
          this.haloCityRoot.lookAt(planet.position);
          for (const city of this.haloCityRoot.children) {
            const sp = city.userData.spinner as THREE.Group | undefined;
            if (state.solarPlaying && city.visible && sp) sp.rotation.z += dt * 0.45;
          }
        }
        for (const ch of root.children) {
          const sp = ch.userData.spinner as THREE.Group | undefined;
          if (state.solarPlaying && ch.visible && sp) sp.rotation.z += dt * 0.45;
        }

        const coneEntry = this.umbraCones.get(id);
        if (coneEntry) {
          coneEntry.mesh.position.copy(planet.position);
          coneEntry.mesh.lookAt(this.tmpPos.copy(planet.position).add(this.tmpDir));
          coneEntry.mesh.scale.set(
            relScale,
            relScale,
            physical ? relScale * 2.2 : 1.0,
          );
        }
      }

      if (this.plutoVaultGroup) {
        const plutoVisualRadius = physical ? 0.0028 : 0.08;
        this.plutoVaultGroup.position
          .copy(this.plutoVaultNormal)
          .multiplyScalar(plutoVisualRadius * 0.965);
        this.plutoVaultGroup.quaternion.setFromUnitVectors(this.upAxis, this.plutoVaultNormal);
        this.plutoVaultGroup.scale.setScalar(physical ? 0.0045 : 0.11);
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
