/**
 * Act 04 — Strong-Interaction Droplet (analytical ray-traced liquid-chrome mirror shader),
 * Industrial PBR Stellar-Class Dreadnought Fleet, Doomsday Interceptors, and QCD Nuclear Pasta.
 */

import * as THREE from "three";
import { createRadialPsfPointsMaterial, type RadialPsfPointsMaterial } from "../shaders/materialRegistry";
import { SceneLabels } from "../sceneLabels";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { hashIndex } from "../../domain/random";
import { syncDropletConsequence } from "../../state/liveConsequence";
import type { ObservatoryState } from "../../state/observatoryStore";
import {
  DROPLET_MIRROR_FRAGMENT,
  DROPLET_MIRROR_VERTEX,
  EARTH_CLOUDS_FRAGMENT,
  EARTH_CLOUDS_VERTEX,
  EARTH_SURFACE_FRAGMENT,
  EARTH_SURFACE_VERTEX,
  MACH_WAKE_FRAGMENT,
  MACH_WAKE_VERTEX,
  PLANET_BESPOKE_FRAGMENT,
  PLANET_BESPOKE_VERTEX,
  PLASMA_TRACER_FRAGMENT,
  PLASMA_TRACER_VERTEX,
  PLASMA_DETONATION_FRAGMENT,
  PLASMA_DETONATION_VERTEX,
  SHOCK_RING_FRAGMENT,
  SHOCK_RING_VERTEX,
  createAtmosphereRimMaterial,
} from "../shaders";
import { buildGWTransmitter } from "../orbitalModels";
import { buildDoomsdayFleet, type DoomsdayFleetHandle } from "../spacecraftModels";
import {
  createNuclearPastaModule,
  type NuclearPastaModule,
} from "./droplet/NuclearPastaModule";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";

const FIRST_STRIKE = 2;
const LAST_STRIKE = 21;
const BATTLE_PERIOD = 22;
const JUPITER_OCCLUSION_RADIUS = 10.5;
const BATTLE_SUN_POS = new THREE.Vector3(-72, 20, -58);

export class DropletQCDScene implements ISceneController {
  private readonly labels = new SceneLabels();
  readonly actId = "droplet-qcd" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("droplet-qcd");

  private exteriorGroup = new THREE.Group();
  private pasta: NuclearPastaModule;
  private swordholderGroup = new THREE.Group();
  private dropletGroup = new THREE.Group();
  private dropletMesh: THREE.Mesh;
  private dropletMat: THREE.ShaderMaterial;
  private dropletTail: THREE.Mesh;
  private jupTex: THREE.Texture;
  private earthTex: THREE.Texture;
  private earthLimb: THREE.Mesh;
  private milkyWayTex: THREE.Texture;
  private disposed = false;
  private canvasEl: HTMLCanvasElement;
  private wakeCapacity = 72;
  private wakePosArr: Float32Array;
  private wakeColArr: Float32Array;
  private wakeGeo: THREE.BufferGeometry;
  private wakePoints: THREE.Line;
  private jupiterLimb: THREE.Mesh;
  private jupiterMoonEntries: {
    id: "io" | "europa" | "ganymede" | "callisto";
    mesh: THREE.Mesh;
    radius: number;
    angle0: number;
    speed: number;
    inclination: number;
  }[] = [];
  private distantSun: THREE.Group;
  private swordMoonMesh: THREE.Mesh;
  private fleetGroup: THREE.Group;
  private fleetHandle: DoomsdayFleetHandle;
  private battlePools: {
    hulls: THREE.InstancedMesh;
    positions: THREE.Vector3[];
    quats: THREE.Quaternion[];
    hitAt: Float32Array;
    colors: Float32Array;
    staggerScales: Float32Array;
    staggerMatrices: Float32Array;
    driveOffset: number;
  }[] = [];
  private plumeMatrices: Float32Array;
  private heroHitAt: Float32Array;
  private breachSlots: { pos: THREE.Vector3; normal: THREE.Vector3; hitTime: number }[] = [];
  private breachWriteCursor = 0;
  private battleSeconds = -1;
  private battleStart = 0;
  private nextTarget = 0;
  private attackSegment = 0;
  private heroMaterials = new Map<THREE.Mesh, THREE.Mesh["material"]>();
  private charred = new THREE.MeshStandardMaterial({ color: 0x332422, roughness: 0.95 });
  private embers: THREE.Points<THREE.BufferGeometry, RadialPsfPointsMaterial>;
  private shipAnchors: THREE.Vector3[] = [];
  private shipAnchorNearIndices: number[] = [];
  private attackWaypoints: THREE.Vector3[] = [];
  private attackCumDist: number[] = [];
  private attackTotalDist = 1;
  private swordWaypoints: THREE.Vector3[] = [];
  private swordCumDist: number[] = [];
  private swordTotalDist = 1;
  private gwArrays: THREE.Group[] = [];
  private gwBeams: THREE.Mesh[] = [];
  private interceptorMesh: THREE.InstancedMesh;
  private battleBeams: THREE.InstancedMesh;
  private battleBeamMat: THREE.ShaderMaterial;
  private lastScenario = "";
  private lastView = "";
  private tmpBeamMid = new THREE.Vector3();
  private tmpAxisY = new THREE.Vector3(0, 1, 0);
  private tmpReflectPos = new THREE.Vector3();
  private detonations: {
    root: THREE.Group;
    flashCore: THREE.Mesh;
    flashMat: THREE.MeshBasicMaterial;
    fireball: THREE.Mesh;
    fireballMat: THREE.ShaderMaterial;
    fireballScale: THREE.Vector3;
    shockRing: THREE.Mesh;
    shockRingMat: THREE.ShaderMaterial;
    sparks: THREE.Points;
    sparkMat: RadialPsfPointsMaterial;
    sparkDirs: Float32Array;
    sparkPos: Float32Array;
  }[] = [];
  private breachLight: THREE.PointLight;
  private breachLight2: THREE.PointLight;
  private activeFireSources: THREE.Vector3[] = [];
  private inRangeFireSources: THREE.Vector3[] = [];
  private lastPeakBreachLight = 0;

  private tmpDropletPos = new THREE.Vector3();
  private tmpLeadPos = new THREE.Vector3();
  private tmpNextPos = new THREE.Vector3();
  private tmpCamPos = new THREE.Vector3();
  private tmpJupiterCenter = new THREE.Vector3();
  private tmpMoonWorldPos = new THREE.Vector3();
  private tmpRayToMoon = new THREE.Vector3();
  private tmpRayClosest = new THREE.Vector3();
  private tmpDir = new THREE.Vector3(1, 0, 0);
  private tmpQuat = new THREE.Quaternion();
  private tmpAxisX = new THREE.Vector3(1, 0, 0);
  private tmpHullColor = new THREE.Color();
  private tmpDummy = new THREE.Object3D();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    const canvas = ctx.renderer.domElement;
    this.canvasEl = canvas;
    this.onResize();
    this.milkyWayTex = assets.milkyWayTex;

    const pts: THREE.Vector2[] = [];
    const segs = 72;
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) * Math.PI;
      const r =
        i === 0 || i === segs
          ? 0
          : Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.72) * 0.86;
      const y = -Math.cos(t) * 1.28 + 0.15;
      pts.push(new THREE.Vector2(r, y));
    }
    const dropGeo = new THREE.LatheGeometry(pts, 84);
    dropGeo.rotateZ(-Math.PI / 2);
    dropGeo.scale(0.54, 0.54, 0.54);

    this.jupTex = assets.loadImageTexture("./textures/jupiter.webp");
    this.earthTex = assets.loadImageTexture("./textures/earth.webp");

    this.dropletMat = new THREE.ShaderMaterial({
      vertexShader: DROPLET_MIRROR_VERTEX,
      fragmentShader: DROPLET_MIRROR_FRAGMENT,
      uniforms: {
        uSunDir: { value: BATTLE_SUN_POS.clone().normalize() },
        uPlanetPos: { value: new THREE.Vector3(6.4, -9.8, -19.5) },
        uPlanetRadius: { value: 10.5 },
        uPlanetMap: { value: this.jupTex },
        uHasPlanetMap: { value: 0 },
        uIsEarth: { value: 0 },
        uMilkyWayMap: { value: this.milkyWayTex },
        uHasMilkyWayMap: { value: this.milkyWayTex.image ? 1 : 0 },
        uIsBattle: { value: 1 },
        uBreachGlow: { value: 0 },
        uBreachWorldPos: { value: new THREE.Vector3(0, 0, -6) },
        uBreachWorldPos2: { value: new THREE.Vector3(2, 0, -8) },
        uBreachIntensity2: { value: 0 },
        uTime: ctx.uGlobalTime,
      },
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, this.dropletMat);

    // Tapered volumetric plasma wake snugged cleanly to the aft hull tip (DoubleSide = zero aft-angle clip)
    this.dropletTail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.004, 0.78, 24, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(0.55, 1.08, 1.48) },
          uOpacity: { value: 0.03 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.dropletTail.rotation.z = -Math.PI / 2;
    this.dropletTail.position.x = -1.06;
    this.dropletGroup.add(this.dropletMesh, this.dropletTail);
    void assets.loadNormalizedGLB("./models/droplet_strongforce.glb", 1.55).then((loaded) => {
      if (!loaded || this.disposed) return;
      const hero = loaded.clone();
      hero.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).material = this.dropletMat;
        }
      });
      this.dropletMesh.visible = false;
      this.dropletGroup.add(hero);
    });
    this.exteriorGroup.add(this.dropletGroup);

    // Camera-angle-independent short ionized plasma wake behind the Droplet tail
    this.wakePosArr = new Float32Array(this.wakeCapacity * 3);
    this.wakeColArr = new Float32Array(this.wakeCapacity * 3);
    this.wakeGeo = new THREE.BufferGeometry();
    this.wakeGeo.setAttribute("position", new THREE.BufferAttribute(this.wakePosArr, 3));
    this.wakeGeo.setAttribute("color", new THREE.BufferAttribute(this.wakeColArr, 3));
    this.wakeGeo.setDrawRange(0, 0);
    this.wakePoints = new THREE.Line(
      this.wakeGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.wakePoints.frustumCulled = false;
    this.wakePoints.visible = false;
    this.exteriorGroup.add(this.wakePoints);

    this.jupiterLimb = new THREE.Mesh(
      new THREE.SphereGeometry(10.5, 56, 36),
      new THREE.ShaderMaterial({
        vertexShader: PLANET_BESPOKE_VERTEX,
        fragmentShader: PLANET_BESPOKE_FRAGMENT,
        uniforms: {
          uMap: { value: this.jupTex },
          uSunWorldPos: { value: BATTLE_SUN_POS.clone() },
          uSunRadius: { value: 0 },
          uShadowMoonPos: { value: new THREE.Vector3() },
          uShadowMoonRadius: { value: 0 },
          uTime: ctx.uGlobalTime,
          uPlanetKind: { value: 2 },
        },
      }),
    );
    this.jupiterLimb.position.set(6.4, -9.8, -19.5);
    // jupiter.jpg: the storm is at (0.364, 0.386) in sphere UVs. Tip the
    // southern belt toward the camera, above the bottom of the battle frame.
    this.jupiterLimb.rotation.set(-0.85, -0.92, 0.16);
    this.jupiterLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(10.8, 48, 32),
        createAtmosphereRimMaterial(
          new THREE.Color(0.86, 0.78, 0.66),
          0.36,
          BATTLE_SUN_POS.clone(),
        ),
      ),
      new THREE.Mesh(
        new THREE.SphereGeometry(10.92, 48, 32),
        createAtmosphereRimMaterial(
          new THREE.Color(0.58, 0.72, 0.86),
          0.12,
          BATTLE_SUN_POS.clone(),
        ),
      ),
    );
    this.exteriorGroup.add(this.jupiterLimb);

    // Solar System Continuity Backdrop: Sun along key light, 4 Galilean Moons, distant Saturn & faint ecliptic arc
    const sunDir = BATTLE_SUN_POS.clone().normalize();
    this.distantSun = new THREE.Group();
    this.distantSun.position.copy(sunDir).multiplyScalar(320);
    const sunCore = new THREE.Mesh(assets.sphereMed, ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K));
    sunCore.scale.setScalar(5.8);
    this.distantSun.add(
      sunCore,
      ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 26, 0.52),
    );
    this.exteriorGroup.add(this.distantSun);

    const galileanSpecs: {
      id: "io" | "europa" | "ganymede" | "callisto";
      tex: string;
      size: number;
      orbitR: number;
      angle0: number;
      speed: number;
      inclination: number;
    }[] = [
      { id: "io", tex: "./textures/io.jpg", size: 0.42, orbitR: 15.2, angle0: -0.45, speed: 0.045, inclination: 0.06 },
      { id: "europa", tex: "./textures/europa.jpg", size: 0.38, orbitR: 18.8, angle0: 0.35, speed: 0.032, inclination: -0.05 },
      { id: "ganymede", tex: "./textures/ganymede.jpg", size: 0.58, orbitR: 23.6, angle0: 2.35, speed: 0.022, inclination: 0.04 },
      { id: "callisto", tex: "./textures/callisto.jpg", size: 0.52, orbitR: 28.4, angle0: 3.1, speed: 0.015, inclination: -0.03 },
    ];
    for (const gm of galileanSpecs) {
      const mesh = new THREE.Mesh(
        assets.sphereLow,
        new THREE.MeshStandardMaterial({
          map: assets.loadImageTexture(gm.tex),
          bumpMap: assets.rockyBumpTex,
          bumpScale: gm.id === "io" ? 0.032 : 0.018,
          roughness: 0.88,
          metalness: 0.04,
        }),
      );
      mesh.scale.setScalar(gm.size);
      this.exteriorGroup.add(mesh);
      this.jupiterMoonEntries.push({
        id: gm.id,
        mesh,
        radius: gm.orbitR,
        angle0: gm.angle0,
        speed: gm.speed,
        inclination: gm.inclination,
      });
    }

    // Removed miniature floating Saturn sticker & disembodied ecliptic orbit stub behind Jupiter

    const builtFleet = buildDoomsdayFleet(
      assets.metalNormalTex,
      assets.envMap,
      assets.hullPBR,
      ctx.uGlobalTime,
      assets.coronaTex,
    );
    this.fleetHandle = builtFleet;
    this.fleetGroup = builtFleet.group;
    this.shipAnchors = builtFleet.shipAnchors;
    this.shipAnchorNearIndices = builtFleet.shipAnchorNearIndices;
    this.plumeMatrices = new Float32Array(builtFleet.fleetPlumes.instanceMatrix.array);
    this.heroHitAt = new Float32Array(builtFleet.heroBaseTransforms.length).fill(-1);
    const addPool = (hulls: THREE.InstancedMesh, positions: THREE.Vector3[], quats: THREE.Quaternion[], driveOffset: number) => {
      this.battlePools.push({
        hulls, positions, quats, driveOffset,
        hitAt: new Float32Array(hulls.count).fill(-1),
        colors: new Float32Array(hulls.instanceColor!.array),
        staggerScales: new Float32Array(hulls.count).fill(1),
        staggerMatrices: new Float32Array(hulls.count * 16),
      });
    };
    addPool(builtFleet.fleetHulls, builtFleet.nearBasePositions, builtFleet.nearBaseQuats, -1);
    addPool(builtFleet.farHulls, builtFleet.farBasePositions, builtFleet.farBaseQuats, 0);
    addPool(builtFleet.carrierHulls, builtFleet.carrierBasePositions, builtFleet.carrierBaseQuats, builtFleet.farHulls.count);
    addPool(builtFleet.frigateHulls, builtFleet.frigateBasePositions, builtFleet.frigateBaseQuats,
      builtFleet.farHulls.count + builtFleet.carrierHulls.count);
    this.applyFleetDepthStagger();
    this.attackWaypoints = builtFleet.sweepWaypoints;
    this.buildArcDistances(this.attackWaypoints, this.attackCumDist, (t) => {
      this.attackTotalDist = t;
    }, false);
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(builtFleet.sweepTargets.length * 3), 3));
    emberGeo.setDrawRange(0, 0);
    this.embers = new THREE.Points(emberGeo, createRadialPsfPointsMaterial({
      color: 0xff6b24, map: assets.coronaTex, size: 0.44, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.92,
    }));
    this.embers.frustumCulled = false;
    this.fleetGroup.add(this.embers);
    this.exteriorGroup.add(this.fleetGroup);

    const heroClasses: readonly { url: string; extent: number; plumeX: number; plumeY: number }[] = [
      { url: "./models/natural_selection_cruiser.glb", extent: 2.15, plumeX: -1.16, plumeY: 0.068 },
      { url: "./models/asian_fleet_ring_carrier.glb", extent: 2.25, plumeX: -1.18, plumeY: 0.092 },
      { url: "./models/gravity_gw_frigate.glb", extent: 1.92, plumeX: -0.96, plumeY: 0.055 },
      { url: "./models/dreadnought_hero.glb", extent: 2.05, plumeX: -1.285, plumeY: 0.101 },
    ];
    const frameZeroGeo = builtFleet.fleetHulls.geometry;
    for (const [h, cls] of heroClasses.entries()) {
      void assets.loadNormalizedGLB(cls.url, cls.extent).then((loaded) => {
        if (!loaded || this.disposed) return;
        const shipClone = loaded.clone();
        const meshes: THREE.Mesh[] = [];
        shipClone.traverse((child) => {
          child.frustumCulled = false;
          if (!(child instanceof THREE.Mesh)) return;
          if (child.userData?.fleetLod || child.name.includes("fleet_lod")) {
            child.visible = false;
            // The shared GLB keeps this node collapsed outside Act 04.
            if (child.scale.lengthSq() === 0) child.scale.setScalar(1);
          }
          meshes.push(child);
        });
        // Older GLBs still supply a real Blender hull, never a proxy ship.
        const srcMesh = meshes.find((mesh) => mesh.userData.fleetLod || mesh.name.includes("fleet_lod"))
          ?? meshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
        if (!srcMesh) return;
        shipClone.updateMatrixWorld(true);
        const instGeo = srcMesh.geometry.clone().applyMatrix4(srcMesh.matrixWorld);
        instGeo.scale(0.36, 0.36, 0.36);
        instGeo.computeBoundingSphere();
        const pool = this.battlePools[(h + 1) % 4];
        if (h === 3) builtFleet.fleetHulls.geometry = instGeo;
        else pool.hulls.geometry = instGeo;
        // The atlas has emissive windows independent of instanceColor. Use the
        // separate drive layer for LOD lighting so a dead hull stays dark.
        const lodMaterial = (source: THREE.Material) => {
          const material = source.clone();
          if (material instanceof THREE.MeshStandardMaterial) {
            material.emissiveIntensity = 0;
            if (pool.driveOffset >= 0) {
              material.roughness = Math.max(0.48, material.roughness);
              material.color.multiplyScalar(0.76);
            }
          }
          return material;
        };
        pool.hulls.material = Array.isArray(srcMesh.material)
          ? srcMesh.material.map(lodMaterial) : lodMaterial(srcMesh.material);
        pool.hulls.computeBoundingSphere();
        pool.hulls.visible = true;
        if (this.battlePools.every(({ hulls }) => hulls.geometry !== frameZeroGeo)) frameZeroGeo.dispose();

        const hg = builtFleet.heroGroups[h];
        for (const plume of builtFleet.heroPlumes[h]) {
          plume.position.set(cls.plumeX, Math.sign(plume.position.y) * cls.plumeY, Math.sign(plume.position.z) * cls.plumeY);
        }
        hg.add(shipClone);
        hg.visible = true;
        if (this.heroHitAt[h] >= 0) this.charHero(h);
        if (h === 3) {
          builtFleet.fleetPlumes.visible = true;
        } else {
          const colors = builtFleet.farDrives.geometry.getAttribute("color");
          for (let i = 0; i < pool.hulls.count; i++) {
            if (pool.hitAt[i] >= 0) continue;
            const start = (pool.driveOffset + i) * 3;
            colors.array.set(builtFleet.farDriveColors.subarray(start, start + 3), start);
          }
          colors.needsUpdate = true;
        }
      });
    }

    // Swordholder Handover Scenario: Earth limb + atmosphere + clouds + 3 orbital GW-Antenna Transmitters
    const swordSunPos = new THREE.Vector3(-60, 45, 35);
    this.earthLimb = new THREE.Mesh(
      new THREE.SphereGeometry(8.4, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: EARTH_SURFACE_VERTEX,
        fragmentShader: EARTH_SURFACE_FRAGMENT,
        uniforms: {
          uCityLightsGain: { value: 1.0 },
          uDayMap: { value: this.earthTex },
          uCloudMap: { value: assets.earthCloudsTex },
          uCityLightsMap: { value: assets.earthCityLightsTex },
          uAtmoTransLut: { value: assets.atmoLuts.transmittanceTex },
          uAtmoMsLut: { value: assets.atmoLuts.multiScatterTex },
          uSunWorldPos: { value: swordSunPos },
          uSunRadius: { value: 0 },
          uMoonWorldPos: { value: new THREE.Vector3() },
          uMoonRadius: { value: 0 },
          uCloudOffset: { value: 0 },
          uTime: ctx.uGlobalTime,
        },
      }),
    );
    this.earthLimb.position.set(1.8, -8.8, -5.8);
    this.earthLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(8.62, 40, 28),
        new THREE.ShaderMaterial({
          vertexShader: EARTH_CLOUDS_VERTEX,
          fragmentShader: EARTH_CLOUDS_FRAGMENT,
          uniforms: {
            uCloudMap: { value: assets.earthCloudsTex },
            uSunWorldPos: { value: swordSunPos },
            uSunRadius: { value: 0 },
            uMoonWorldPos: { value: new THREE.Vector3() },
            uMoonRadius: { value: 0 },
          },
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    this.earthLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(8.88, 40, 28),
        createAtmosphereRimMaterial(
          new THREE.Color(0.35, 0.72, 1.35),
          1.15,
          swordSunPos,
        ),
      ),
    );
    this.swordholderGroup.add(this.earthLimb);

    this.swordMoonMesh = new THREE.Mesh(
      assets.sphereLow,
      new THREE.MeshStandardMaterial({
        map: assets.loadImageTexture("./textures/moon.webp"),
        normalMap: assets.loadImageTexture("./textures/moon-normal.webp", false),
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.9,
      }),
    );
    this.swordMoonMesh.scale.setScalar(0.82);
    this.swordMoonMesh.position.set(-13.5, 4.2, -23.0);
    this.swordholderGroup.add(this.swordMoonMesh);

    const gwPositions: [number, number, number][] = [
      [-0.85, 0.72, -1.6],
      [0.85, 1.18, -2.3],
      [2.55, 0.62, -1.5],
    ];
    for (let i = 0; i < gwPositions.length; i++) {
      const gw = buildGWTransmitter(assets.metalNormalTex, assets.envMap, `gw-relay-${i}`);
      gw.position.set(...gwPositions[i]);
      gw.scale.setScalar(1.35);
      this.gwArrays.push(gw);
      this.swordholderGroup.add(gw);
      void assets.loadNormalizedGLB("./models/gw_relay_antenna.glb", 1.15).then((loaded) => {
        if (!loaded || this.disposed) return;
        for (const ch of gw.children) ch.visible = false;
        gw.add(loaded.clone());
      });

      const beamGeo = new THREE.CylinderGeometry(0.14, 0.025, 2.6, 20, 1, true);
      beamGeo.translate(0, 1.3, 0);
      const beam = new THREE.Mesh(
        beamGeo,
        new THREE.ShaderMaterial({
          vertexShader: `
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewDir;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vNormal = normalize(normalMatrix * normal);
              vViewDir = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform float uPhase;
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewDir;
            void main() {
              float axial = smoothstep(0.0, 0.16, vUv.y) * (1.0 - vUv.y > 1e-4 ? pow(1.0 - vUv.y, 2.1) : 0.0);
              float ndvBeam = abs(dot(normalize(vNormal), normalize(vViewDir)));
              float edge = ndvBeam > 1e-4 ? pow(ndvBeam, 2.2) : 0.0;
              float pulse = 0.78 + 0.22 * sin(vUv.y * 14.0 - uTime * 3.2 + uPhase);
              vec3 col = vec3(0.48, 0.84, 1.02) * pulse;
              gl_FragColor = vec4(col, axial * edge * 0.13);
            }
          `,
          uniforms: { uTime: ctx.uGlobalTime, uPhase: { value: i * 1.4 } },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.set(gwPositions[i][0], gwPositions[i][1] + 0.08, gwPositions[i][2]);
      beam.rotation.set(-0.22, 0, -0.18 + (i - 1) * 0.14);
      this.gwBeams.push(beam);
      this.swordholderGroup.add(beam);
    }
    this.swordWaypoints = [
      new THREE.Vector3(-1.8, 1.45, 0.6),
      new THREE.Vector3(-0.85, 0.72, -1.6),
      new THREE.Vector3(0.85, 1.18, -2.3),
      new THREE.Vector3(2.55, 0.62, -1.5),
      new THREE.Vector3(4.1, -0.25, 0.8),
    ];
    this.buildArcDistances(this.swordWaypoints, this.swordCumDist, (t) => {
      this.swordTotalDist = t;
    });
    this.swordholderGroup.visible = false;
    this.exteriorGroup.add(this.swordholderGroup);

    // High-velocity hyper-kinetic railgun tracers (white-hot HDR streak core + additive trail)
    const mGeo = new THREE.CylinderGeometry(0.005, 0.011, 0.44, 6);
    mGeo.rotateZ(-Math.PI / 2);
    this.interceptorMesh = new THREE.InstancedMesh(
      mGeo,
      new THREE.ShaderMaterial({
        vertexShader: PLASMA_TRACER_VERTEX,
        fragmentShader: PLASMA_TRACER_FRAGMENT,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      44,
    );
    this.interceptorMesh.frustumCulled = false;
    this.exteriorGroup.add(this.interceptorMesh);

    const flashGeo = new THREE.SphereGeometry(0.16, 14, 10);
    const fireballGeo = new THREE.SphereGeometry(1.0, 22, 16);
    const shockRingGeo = new THREE.RingGeometry(0.68, 1.0, 32);
    const sparkCount = 64;

    this.breachLight = new THREE.PointLight("#bfe8ff", 0, 22, 2);
    this.breachLight2 = new THREE.PointLight("#ffad64", 0, 18, 2);
    // Physically motivated warm Jovian cloud-top albedo bounce illuminating hero flagship undersides
    const jovianBounceLight = new THREE.PointLight("#e8c8a2", 1.35, 36, 1.1);
    jovianBounceLight.position.set(4.5, -4.6, -10.5);
    this.exteriorGroup.add(this.breachLight, this.breachLight2, jovianBounceLight);

    for (let k = 0; k < 8; k++) {
      this.breachSlots.push({ pos: new THREE.Vector3(), normal: new THREE.Vector3(1, 0, 0), hitTime: -1 });
      const root = new THREE.Group();
      root.visible = false;

      const flashMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.35, 1.45, 1.58),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flashCore = new THREE.Mesh(flashGeo, flashMat);

      const fireballMat = new THREE.ShaderMaterial({
        vertexShader: PLASMA_DETONATION_VERTEX,
        fragmentShader: PLASMA_DETONATION_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uProgress: { value: 0 },
          uCoreColor: { value: new THREE.Color(1.48, 1.08, 0.56) },
          uOuterColor: { value: new THREE.Color(1.12, 0.34, 0.08) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const fireball = new THREE.Mesh(fireballGeo, fireballMat);
      const fireballScale = new THREE.Vector3(
        0.86 + hashIndex(k, 11) * 0.32,
        0.86 + hashIndex(k, 17) * 0.32,
        0.86 + hashIndex(k, 23) * 0.32,
      );
      fireball.rotation.set(
        hashIndex(k, 11) * Math.PI * 2,
        hashIndex(k, 17) * Math.PI * 2,
        hashIndex(k, 23) * Math.PI * 2,
      );

      const shockRingMat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_RING_VERTEX,
        fragmentShader: SHOCK_RING_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.58, 1.02, 1.28) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const shockRing = new THREE.Mesh(shockRingGeo, shockRingMat);

      // Ballistic incandescent hull shards & soft-glow molten slag spray (no square pixels)
      const sparkPos = new Float32Array(sparkCount * 3);
      const sparkDirs = new Float32Array(sparkCount * 3);
      for (let s = 0; s < sparkCount; s++) {
        const theta = hashIndex(s + k * 61, 1) * Math.PI * 2;
        const phi = Math.acos(2 * hashIndex(s + k * 61, 2) - 1);
        const speed = 1.05 + hashIndex(s + k * 61, 3) * 2.35;
        sparkDirs[3 * s] = Math.sin(phi) * Math.cos(theta) * speed;
        sparkDirs[3 * s + 1] = Math.sin(phi) * Math.sin(theta) * speed;
        sparkDirs[3 * s + 2] = Math.cos(phi) * speed;
      }
      const sparkGeo = new THREE.BufferGeometry();
      sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
      const sparkMat = createRadialPsfPointsMaterial({
        color: new THREE.Color(1.35, 0.92, 0.48),
        map: assets.coronaTex,
        size: 0.075,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sparks = new THREE.Points(sparkGeo, sparkMat);
      sparks.frustumCulled = false;

      root.renderOrder = 4;
      root.add(flashCore, fireball, shockRing, sparks);
      this.exteriorGroup.add(root);
      this.detonations.push({
        root,
        flashCore,
        flashMat,
        fireball,
        fireballMat,
        fireballScale,
        shockRing,
        shockRingMat,
        sparks,
        sparkMat,
        sparkDirs,
        sparkPos,
      });
    }

    this.battleBeamMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 localPos = vec4(position, 1.0);
          vec3 localNorm = normal;
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNorm = mat3(instanceMatrix) * localNorm;
          #endif
          vec4 mv = modelViewMatrix * localPos;
          vNormal = normalize(normalMatrix * localNorm);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float axial = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float core = ndv > 1e-4 ? pow(ndv, 1.8) : 0.0;
          float alpha = axial * core * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor * (0.82 + 0.45 * core), alpha);
        }
      `,
      uniforms: {
        uColor: { value: new THREE.Color(0.58, 1.12, 1.45) },
        uOpacity: { value: 0.14 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.battleBeams = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.0055, 0.0075, 1.0, 8, 1, true),
      this.battleBeamMat,
      8,
    );
    this.battleBeams.frustumCulled = false;
    this.battleBeams.visible = false;
    this.battleBeams.renderOrder = 6;
    this.exteriorGroup.add(this.battleBeams);

    const sunRim = new THREE.DirectionalLight("#ffdcaa", 2.95);
    sunRim.position.copy(BATTLE_SUN_POS.clone().normalize().multiplyScalar(60));
    const orbitStarFill = new THREE.DirectionalLight("#b9d4ff", 0.78);
    orbitStarFill.position.set(45, -18, -35);
    const jupiterBounceRim = new THREE.DirectionalLight("#efae68", 1.32);
    jupiterBounceRim.position.copy(this.jupiterLimb.position);
    jupiterBounceRim.target.position.copy(this.attackWaypoints[3]);
    const jupiterBounce = new THREE.PointLight("#e4a672", 2.85, 48);
    jupiterBounce.position.set(5.5, -6.2, -11.0);
    this.exteriorGroup.add(sunRim, orbitStarFill, jupiterBounceRim, jupiterBounceRim.target, jupiterBounce);

    this.pasta = createNuclearPastaModule(assets);
    this.group.add(this.exteriorGroup, this.pasta.group);
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("droplet-qcd");
  }

  private charHero(h: number): void {
    this.fleetHandle.heroGroups[h].traverseVisible((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!this.heroMaterials.has(child)) {
        this.heroMaterials.set(child, child.material);
      }
      child.material = this.charred;
    });
  }

  private buildArcDistances(
    pts: readonly THREE.Vector3[],
    outCum: number[],
    setTotal: (tot: number) => void,
    closed = true,
  ): void {
    outCum.length = 0;
    let total = 0;
    outCum.push(0);
    for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      total += Math.max(0.05, a.distanceTo(b));
      outCum.push(total);
    }
    setTotal(total);
  }

  private sampleArcPath(
    pts: readonly THREE.Vector3[],
    cumDist: readonly number[],
    totalDist: number,
    sNormalized: number,
    outPos: THREE.Vector3,
    outDir: THREE.Vector3,
  ): number {
    const targetDist = (((sNormalized % 1) + 1) % 1) * totalDist;
    const n = pts.length;
    let segIdx = 0;
    for (let i = 0; i + 1 < cumDist.length; i++) {
      if (targetDist >= cumDist[i] && targetDist <= cumDist[i + 1]) {
        segIdx = i;
        break;
      }
    }
    const segLen = Math.max(0.05, cumDist[segIdx + 1] - cumDist[segIdx]);
    const frac = (targetDist - cumDist[segIdx]) / segLen;
    const a = pts[segIdx];
    const b = pts[(segIdx + 1) % n];
    outPos.copy(a).lerp(b, frac);
    outDir.copy(b).sub(a);
    if (outDir.lengthSq() > 1e-6) outDir.normalize();
    return segIdx + frac;
  }

  /**
   * Break up the exact phalanx grid with deterministic organic pose variation.
   * The depth fade keeps the upper-left rear armada readable as a volume while
   * preserving stable transforms for battle replay and deterministic tests.
   */
  private applyFleetDepthStagger(): void {
    for (const [poolIndex, pool] of this.battlePools.entries()) {
      for (let i = 0; i < pool.positions.length; i++) {
        const seed = hashIndex(i, 41 + poolIndex * 17);
        const rollSeed = hashIndex(i, 97 + poolIndex * 23);
        const pitchSeed = hashIndex(i, 151 + poolIndex * 29);
        const position = pool.positions[i];
        const rankBend = Math.max(0, -position.z - 12);
        position.x += (seed - 0.5) * 0.085 + rankBend * (rollSeed - 0.5) * 0.006;
        position.y += (rollSeed - 0.5) * 0.075 + rankBend * (pitchSeed - 0.5) * 0.012;
        position.z += (pitchSeed - 0.5) * 0.12;

        const jitterRotation = new THREE.Euler(
          (pitchSeed - 0.5) * 0.045,
          (seed - 0.5) * 0.035,
          (rollSeed - 0.5) * 0.075,
          "YXZ",
        );
        pool.quats[i].multiply(new THREE.Quaternion().setFromEuler(jitterRotation));

        const depthFade = THREE.MathUtils.clamp(1.0 - rankBend * 0.017, 0.50, 1.0);
        const color = this.tmpHullColor.fromArray(pool.colors, i * 3).multiplyScalar(depthFade);
        pool.colors[i * 3] = color.r;
        pool.colors[i * 3 + 1] = color.g;
        pool.colors[i * 3 + 2] = color.b;
        pool.hulls.setColorAt(i, color);

        this.tmpDummy.position.copy(position);
        this.tmpDummy.quaternion.copy(pool.quats[i]);
        const scaleJitter = 0.975 + seed * 0.05;
        pool.staggerScales[i] = scaleJitter;
        this.tmpDummy.scale.set(scaleJitter, scaleJitter, scaleJitter);
        this.tmpDummy.updateMatrix();
        pool.hulls.setMatrixAt(i, this.tmpDummy.matrix);
      }
      pool.hulls.instanceMatrix.needsUpdate = true;
      if (pool.hulls.instanceColor) pool.hulls.instanceColor.needsUpdate = true;
      pool.staggerMatrices.set(pool.hulls.instanceMatrix.array);
    }
  }

  private resetFleetBattleState(): void {
    this.battleSeconds = -1;
    this.nextTarget = this.attackSegment = 0;
    this.embers.geometry.setDrawRange(0, 0);
    this.embers.material.opacity = 0.92;
    for (const [mesh, original] of this.heroMaterials) mesh.material = original;
    this.heroMaterials.clear();
    this.wakeGeo.setDrawRange(0, 0);
    const f = this.fleetHandle;
    const drives = f.farDrives.geometry.getAttribute("color");
    for (const { hulls, hitAt, colors, staggerMatrices, driveOffset } of this.battlePools) {
      for (let i = 0; i < hitAt.length; i++) {
        if (hitAt[i] === -1) continue;
        this.tmpDummy.matrix.fromArray(staggerMatrices, i * 16);
        hulls.setMatrixAt(i, this.tmpDummy.matrix);
        hitAt[i] = -1;
      }
      hulls.instanceMatrix.needsUpdate = true;
      hulls.instanceColor!.array.set(colors);
      hulls.instanceColor!.needsUpdate = true;
      if (driveOffset >= 0 && hulls.visible) {
        const start = driveOffset * 3;
        drives.array.set(f.farDriveColors.subarray(start, start + hulls.count * 3), start);
        drives.needsUpdate = true;
      }
    }
    f.fleetPlumes.instanceMatrix.array.set(this.plumeMatrices);
    f.fleetPlumes.instanceMatrix.needsUpdate = true;

    for (let h = 0; h < f.heroGroups.length; h++) {
      this.heroHitAt[h] = -1;
      const base = f.heroBaseTransforms[h];
      f.heroGroups[h].position.copy(base.pos);
      f.heroGroups[h].rotation.copy(base.rot);
      for (const plume of f.heroPlumes[h] ?? []) {
        plume.visible = true;
        plume.scale.set(1, 1, 1);
      }
    }
    for (const bs of this.breachSlots) bs.hitTime = -1;
    this.breachWriteCursor = 0;
  }

  private advanceBattle(seconds: number): void {
    if (seconds < this.battleSeconds) this.resetFleetBattleState();
    this.battleSeconds = seconds;
    const f = this.fleetHandle;
    const opening = this.attackCumDist[1];
    const speed = (this.attackTotalDist - opening) / (LAST_STRIKE - FIRST_STRIKE);
    // Continue straight out past the last rank until the loop resets.
    let arc = opening + speed * (seconds - FIRST_STRIKE);
    if (seconds < FIRST_STRIKE) arc = opening * seconds / FIRST_STRIKE;
    if (seconds >= LAST_STRIKE) arc = this.attackTotalDist + speed * (seconds - LAST_STRIKE);
    this.sweepContacts(arc, opening, speed);
    const loopFade = seconds > 21.3 ? Math.max(0, (22.0 - seconds) / 0.7) : 1.0;
    this.updateBattleWake(arc, loopFade);
    const escapeDist = Math.min(22.0, 0.24 * seconds + 0.048 * seconds ** 2);
    f.heroGroups[0].position.copy(f.heroBaseTransforms[0].pos)
      .addScaledVector(f.escapeHeading, escapeDist);
    const burnStretch = 1.0 + Math.min(2.4, seconds * 0.14);
    for (const plume of f.heroPlumes[0] ?? []) {
      plume.scale.set(1.0 + (burnStretch - 1.0) * 0.25, 1.0, burnStretch);
    }
    this.embers.material.opacity = 0.92 * loopFade;
    this.updateWrecks(seconds);
  }

  private sweepContacts(arc: number, opening: number, speed: number): void {
    const f = this.fleetHandle;
    const points = f.sweepWaypoints;
    const drives = f.farDrives.geometry.getAttribute("color");
    // nextTarget is the first vertex beyond the previously swept arc. Consume
    // every center crossing in order, even across multiple turns in one frame.
    while (this.nextTarget < f.sweepTargets.length) {
      const { pool, index, waypoint } = f.sweepTargets[this.nextTarget];
      const distance = this.attackCumDist[waypoint];
      if (distance > arc) break;
      this.nextTarget++;
      const slot = this.breachSlots[this.breachWriteCursor];
      this.breachWriteCursor = (this.breachWriteCursor + 1) % this.breachSlots.length;
      slot.hitTime = FIRST_STRIKE + (distance - opening) / speed;
      slot.pos.copy(points[waypoint]);
      slot.normal.subVectors(slot.pos, points[waypoint - 1]).normalize();
      if (pool === "hero") {
        this.heroHitAt[index] = slot.hitTime;
        for (const plume of f.heroPlumes[index]) plume.visible = false;
        this.charHero(index);
      } else {
        const { hitAt, hulls, driveOffset } = this.battlePools[pool];
        hitAt[index] = slot.hitTime;
        const emberTone = 0.86 + (index % 5) * 0.08;
        this.tmpHullColor.setRGB(0.30 * emberTone, 0.14 * emberTone, 0.07 * emberTone);
        hulls.setColorAt(index, this.tmpHullColor);
        hulls.instanceColor!.needsUpdate = true;
        if (driveOffset < 0) {
          f.fleetPlumes.setMatrixAt(index, this.tmpDummy.matrix.makeScale(0, 0, 0));
          f.fleetPlumes.instanceMatrix.needsUpdate = true;
        } else {
          drives.setXYZ(driveOffset + index, 0, 0, 0);
          drives.needsUpdate = true;
        }
      }
    }
  }

  private updateBattleWake(arc: number, fade = 1.0): void {
    const points = this.attackWaypoints;
    while (this.attackSegment < points.length - 2 && this.attackCumDist[this.attackSegment + 1] <= arc) {
      this.attackSegment++;
    }
    const seg = this.attackSegment;
    this.tmpDir.subVectors(points[seg + 1], points[seg]).normalize();
    this.tmpDropletPos.copy(points[seg]).addScaledVector(this.tmpDir, arc - this.attackCumDist[seg]);
    // Reconstruct from actual vertices, preserving every corner even after a seek.
    const count = Math.min(this.wakeCapacity, seg + 2);
    for (let i = 0; i < count; i++) {
      const p = i === count - 1 ? this.tmpDropletPos : points[seg + 2 - count + i];
      p.toArray(this.wakePosArr, 3 * i);
      const glow = (i / (count - 1)) * fade;
      this.wakeColArr[3 * i] = 0.9 * glow;
      this.wakeColArr[3 * i + 1] = 2.6 * glow;
      this.wakeColArr[3 * i + 2] = 4.2 * glow;
    }
    this.wakeGeo.attributes.position.needsUpdate = true;
    this.wakeGeo.attributes.color.needsUpdate = true;
    this.wakeGeo.setDrawRange(0, count);
  }

  private updateWrecks(seconds: number): void {
    const f = this.fleetHandle;
    const embers = this.embers.geometry.getAttribute("position");
    let dirtyPools = 0; // One bit per instanced fleet class.
    for (let n = 0; n < this.nextTarget; n++) {
      const { pool, index, waypoint } = f.sweepTargets[n];
      const batch = pool === "hero" ? null : this.battlePools[pool];
      const wreck = batch ? this.tmpDummy : f.heroGroups[index];
      const age = seconds - (batch ? batch.hitAt[index] : this.heroHitAt[index]);
      const spin = age * (n % 2 ? -1 : 1);
      wreck.position.copy(f.sweepWaypoints[waypoint]);
      wreck.position.x += 0.012 * spin;
      wreck.position.y += 0.013 * age;
      wreck.position.z += 0.01 * age * (n % 3 - 1);
      if (batch) {
        wreck.quaternion.copy(batch.quats[index]);
        wreck.scale.setScalar(1);
      } else {
        wreck.rotation.copy(f.heroBaseTransforms[index].rot);
      }
      wreck.rotateX(0.26 * spin);
      wreck.rotateZ(0.18 * spin);
      if (batch) {
        wreck.updateMatrix();
        batch.hulls.setMatrixAt(index, wreck.matrix);
        dirtyPools |= 1 << (pool as number);
      }
      embers.setXYZ(n, wreck.position.x, wreck.position.y + 0.05, wreck.position.z);
    }
    if (this.nextTarget > 0) {
      for (let p = 0; p < this.battlePools.length; p++) {
        if (dirtyPools & (1 << p)) this.battlePools[p].hulls.instanceMatrix.needsUpdate = true;
      }
      embers.needsUpdate = true;
      this.embers.geometry.setDrawRange(0, this.nextTarget);
    }
  }

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.lastScenario = state.dropletScenario;
    this.lastView = state.dropletView;
    this.wakeGeo.setDrawRange(0, 0);
    this.resetFleetBattleState();
    if (
      state.dropletView === "exterior" &&
      state.dropletScenario === "battle" &&
      this.attackWaypoints.length > 0
    ) {
      this.dropletGroup.scale.setScalar(0.42);
      this.dropletGroup.position.copy(this.attackWaypoints[0]);
    } else if (state.dropletView === "exterior" && state.dropletScenario === "swordholder") {
      this.dropletGroup.scale.setScalar(0.42);
      this.dropletGroup.position.set(0, 0, 0);
    } else if (state.dropletView === "exterior" && state.dropletScenario === "inspect") {
      this.dropletGroup.scale.setScalar(1.0);
      this.dropletGroup.position.set(0, 0, 0);
    }
    if (state.dropletView === "pasta") {
      ctx.flyToPoint(new THREE.Vector3(0, 0, 0), 4.2);
    } else if (state.dropletView === "exterior" && state.dropletScenario === "inspect") {
      ctx.flyToPoint(new THREE.Vector3(0, 0, 0), 2.35);
    }
  }

  getTrackedTargetPosition(
    targetId: string,
    state: ObservatoryState,
    out: THREE.Vector3,
  ): boolean {
    if (targetId !== "droplet" || state.dropletView !== "exterior") return false;
    this.dropletGroup.updateWorldMatrix(true, false);
    this.dropletGroup.getWorldPosition(out);
    return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.z);
  }

  getTrackedTargetOffset(
    targetId: string,
    state: ObservatoryState,
    _fallbackOffset: THREE.Vector3,
    out: THREE.Vector3,
  ): boolean {
    if (targetId !== "droplet" || state.dropletView !== "exterior") return false;
    if (state.dropletScenario === "inspect") {
      out.set(-1.28, 0.48, 2.65);
    } else if (state.dropletScenario === "swordholder") {
      out.set(-0.96, 0.36, 1.96);
    } else {
      out.set(-0.88, 0.32, 1.78);
    }
    return true;
  }

  onExit(_ctx: EngineContext): void {
    // Analytical mirror shader requires no PMREM teardown.
  }

  private tmpOrientUp = new THREE.Vector3(0, 1, 0);
  private tmpOrientSide = new THREE.Vector3();
  private tmpOrientTrueUp = new THREE.Vector3();
  private tmpOrientMat = new THREE.Matrix4();

  /** Roll-stabilized forward +X orientation preventing 180° flip when dir nears (-1, 0, 0). */
  private orientForwardX(dir: THREE.Vector3, out: THREE.Quaternion): void {
    const upRef = Math.abs(dir.y) > 0.92 ? this.tmpAxisX : this.tmpOrientUp;
    this.tmpOrientSide.crossVectors(dir, upRef).normalize();
    this.tmpOrientTrueUp.crossVectors(this.tmpOrientSide, dir).normalize();
    this.tmpOrientMat.makeBasis(dir, this.tmpOrientTrueUp, this.tmpOrientSide);
    out.setFromRotationMatrix(this.tmpOrientMat);
  }

  private isJupiterOccluded(target: THREE.Vector3): boolean {
    this.jupiterLimb.getWorldPosition(this.tmpJupiterCenter);
    this.tmpRayToMoon.copy(target).sub(this.tmpCamPos);
    const segmentLengthSq = this.tmpRayToMoon.lengthSq();
    if (segmentLengthSq <= 1e-8) return false;

    this.tmpRayClosest.copy(this.tmpJupiterCenter).sub(this.tmpCamPos);
    const closestT = THREE.MathUtils.clamp(
      this.tmpRayClosest.dot(this.tmpRayToMoon) / segmentLengthSq,
      0,
      1,
    );
    this.tmpRayClosest.copy(this.tmpCamPos).addScaledVector(this.tmpRayToMoon, closestT);
    return (
      closestT < 0.999 &&
      this.tmpRayClosest.distanceToSquared(this.tmpJupiterCenter) <
        JUPITER_OCCLUSION_RADIUS * JUPITER_OCCLUSION_RADIUS
    );
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const ui = UI_STRINGS[state.locale];
    const view = state.dropletView;
    const scenario = view === "exterior" ? state.dropletScenario : "inspect";

    if (view !== this.lastView) {
      this.lastView = view;
      ctx.setCameraLimits(0.22, view === "pasta" ? 10.5 : 60);
      if (view === "pasta") {
        this.resetFleetBattleState();
        ctx.flyToPoint(new THREE.Vector3(0, 0, 0), 4.2);
      } else if (scenario === "inspect") {
        ctx.flyToPoint(new THREE.Vector3(0, 0, 0), 2.35);
      } else {
        const t = new THREE.Vector3(...this.camera.target);
        const dir = new THREE.Vector3(...this.camera.pos).sub(t);
        ctx.flyToPoint(t, dir.length(), dir);
      }
    }

    this.exteriorGroup.visible = view === "exterior";
    this.pasta.group.visible = view === "pasta";
    if (view !== "exterior" || scenario !== "battle") {
      syncDropletConsequence(0, BATTLE_PERIOD, scenario, view, state.testMode);
    }

    if (view === "exterior") {
      const isSword = scenario === "swordholder";
      const isBattle = scenario === "battle";
      if (scenario !== this.lastScenario) {
        const prev = this.lastScenario;
        this.lastScenario = scenario;
        if (scenario === "inspect") {
          ctx.flyToPoint(new THREE.Vector3(0, 0, 0), 2.35);
        } else if (prev === "inspect") {
          const t = new THREE.Vector3(...this.camera.target);
          const dir = new THREE.Vector3(...this.camera.pos).sub(t);
          ctx.flyToPoint(t, dir.length(), dir);
        }
      }
      this.fleetGroup.visible = isBattle;
      this.jupiterLimb.visible = !isSword;
      for (const gm of this.jupiterMoonEntries) gm.mesh.visible = isBattle;
      this.swordholderGroup.visible = isSword;

      if (!isSword) {
        this.jupiterLimb.rotation.y = -0.92 + 0.10 * Math.sin(elapsed * 0.08);
        const jPos = this.jupiterLimb.position;
        for (const gm of this.jupiterMoonEntries) {
          const ang = gm.angle0 + elapsed * gm.speed;
          gm.mesh.position.set(
            jPos.x + Math.cos(ang) * gm.radius,
            jPos.y + Math.sin(ang) * gm.radius * gm.inclination,
            jPos.z + Math.sin(ang) * gm.radius,
          );
          gm.mesh.rotation.y = -ang;
        }
      }

      ctx.getCameraPosition(this.tmpCamPos);

      if (isBattle && this.attackWaypoints.length >= 2) {
        if (this.battleSeconds < 0) this.battleStart = state.testMode ? 0 : elapsed - dt;
        const seconds = THREE.MathUtils.euclideanModulo(elapsed - this.battleStart, BATTLE_PERIOD);
        this.advanceBattle(seconds);
        syncDropletConsequence(seconds, BATTLE_PERIOD, scenario, view, state.testMode);
        this.dropletGroup.scale.setScalar(0.42);
        this.dropletGroup.position.copy(this.tmpDropletPos);
        this.orientForwardX(this.tmpDir, this.tmpQuat);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.03;
        this.wakePoints.visible = false;
        const fh = this.fleetHandle;

        // Only intact/undestroyed warships fire interceptors and laser lances (zero zombie fire!)
        const activeFireSources = this.activeFireSources;
        activeFireSources.length = 0;
        for (let h = 1; h < fh.heroGroups.length; h++) {
          if (fh.heroGroups[h].visible && this.heroHitAt[h] < 0) activeFireSources.push(this.shipAnchors[h]);
        }
        for (let aIdx = 0; aIdx < this.shipAnchorNearIndices.length; aIdx++) {
          if (!fh.fleetHulls.visible || this.battlePools[0].hitAt[this.shipAnchorNearIndices[aIdx]] !== -1) continue;
          const srcPos = this.shipAnchors[fh.heroGroups.length + aIdx];
          if (srcPos && srcPos.distanceToSquared(this.tmpDropletPos) > 2.2) {
            activeFireSources.push(srcPos);
          }
        }
        const liveAnchLen = activeFireSources.length;

        this.interceptorMesh.visible = liveAnchLen > 0;
        // Lead target slightly ahead of droplet trajectory
        this.tmpLeadPos.copy(this.tmpDropletPos).addScaledVector(this.tmpDir, 0.36);
        for (let i = 0; i < 44; i++) {
          if (liveAnchLen === 0) {
            this.tmpDummy.scale.setScalar(0.0001);
            this.tmpDummy.updateMatrix();
            this.interceptorMesh.setMatrixAt(i, this.tmpDummy.matrix);
            continue;
          }
          const origin = activeFireSources[i % liveAnchLen];
          const phase = (elapsed * 1.18 + i * 0.085) % 1;
          this.tmpDummy.position.copy(origin).lerp(this.tmpLeadPos, phase);
          this.tmpNextPos.copy(this.tmpLeadPos).sub(origin);
          const distToAim = this.tmpNextPos.length();
          if (distToAim > 1e-4) {
            this.tmpNextPos.divideScalar(distToAim);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpNextPos);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
          }
          const nearHit = this.tmpDummy.position.distanceTo(this.tmpDropletPos) < 0.22;
          this.tmpDummy.scale.setScalar(nearHit || phase > 0.94 ? 0.001 : 0.95);
          this.tmpDummy.updateMatrix();
          this.interceptorMesh.setMatrixAt(i, this.tmpDummy.matrix);
        }
        this.interceptorMesh.instanceMatrix.needsUpdate = true;

        let peakLightIntensity = 0;
        let peakLightIntensity2 = 0;
        for (let k = 0; k < this.detonations.length; k++) {
          const det = this.detonations[k];
          const slot = this.breachSlots[k];
          const age = slot.hitTime >= 0 ? seconds - slot.hitTime : 99;
          if (age >= 0 && age < 0.48) {
            const p = age / 0.48;
            det.root.visible = true;
            det.root.position.copy(slot.pos);

            const pinch = Math.exp(-p * 10.0);
            const burstScale = 0.78 + (k % 3) * 0.22;
            det.flashCore.visible = p < 0.22;
            det.flashCore.scale.setScalar((0.24 + p * 0.36) * burstScale);
            det.flashMat.opacity = 0.92 * pinch;

            const fireRadius = (0.20 + p * 0.56) * burstScale;
            det.fireball.scale.set(
              fireRadius * det.fireballScale.x,
              fireRadius * det.fireballScale.y,
              fireRadius * det.fireballScale.z,
            );
            det.fireballMat.uniforms.uProgress.value = p;
            det.fireballMat.uniforms.uOpacity.value = 0.94 * Math.sin(Math.pow(p, 0.52) * Math.PI) * (1 - p * 0.42);
            // Brief sub-second ionization ring only at hull-breach onset (eliminates floating blue sticker discs).
            det.shockRing.visible = p < 0.34;
            if (det.shockRing.visible) {
              const rp = p / 0.34;
              det.shockRing.lookAt(this.tmpCamPos);
              det.shockRing.scale.setScalar(0.08 + rp * 0.18);
              det.shockRingMat.uniforms.uOpacity.value = 0.09 * (1 - rp) * (1 - rp);
            }

            const flashLux = 2.2 * Math.exp(-p * 6.0);
            if (flashLux > peakLightIntensity) {
              peakLightIntensity2 = peakLightIntensity;
              this.breachLight2.position.copy(this.breachLight.position);
              peakLightIntensity = flashLux;
              this.breachLight.position.copy(slot.pos);
            } else if (flashLux > peakLightIntensity2) {
              peakLightIntensity2 = flashLux;
              this.breachLight2.position.copy(slot.pos);
            }

            const nx = slot.normal.x;
            const ny = slot.normal.y;
            const nz = slot.normal.z;
            for (let s = 0; s < det.sparkDirs.length / 3; s++) {
              // Oriented hull-breach debris cone jetting along impact normal + lateral radial bloom
              const jetBias = 1.65 * p;
              det.sparkPos[3 * s] = (det.sparkDirs[3 * s] * 0.58 + nx * jetBias) * p;
              det.sparkPos[3 * s + 1] = (det.sparkDirs[3 * s + 1] * 0.58 + ny * jetBias) * p;
              det.sparkPos[3 * s + 2] = (det.sparkDirs[3 * s + 2] * 0.58 + nz * jetBias) * p;
            }
            det.sparks.geometry.attributes.position.needsUpdate = true;
            det.sparkMat.opacity = 0.88 * (1 - p * 0.78);
          } else {
            det.root.visible = false;
          }
        }
        this.breachLight.intensity = peakLightIntensity;
        this.breachLight2.intensity = Math.min(1.5, peakLightIntensity2 * 0.75);
        this.lastPeakBreachLight = peakLightIntensity;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          this.lastPeakBreachLight > 0.25 ? 0.24 : 0.03;

        // Short pulsed close-range dreadnought laser lances (only within 8.5 units, zero per-frame array allocation)
        const beamPulse = Math.max(0, Math.sin(elapsed * 4.4));
        const inRangeSources = this.inRangeFireSources;
        inRangeSources.length = 0;
        for (let i = 0; i < activeFireSources.length; i++) {
          if (activeFireSources[i].distanceToSquared(this.tmpDropletPos) < 72.0) {
            inRangeSources.push(activeFireSources[i]);
          }
        }
        if (beamPulse > 0.62 && inRangeSources.length >= 1) {
          this.battleBeams.visible = true;
          this.battleBeamMat.uniforms.uOpacity.value =
            0.20 * THREE.MathUtils.smoothstep(beamPulse, 0.62, 1.0);
          const hullClear = 0.28;
          const dropScale = this.dropletGroup.scale.x;
          const semiAxisA = Math.max(hullClear * 0.85, 0.76 * dropScale);
          const semiAxisB = Math.max(0.11, 0.265 * dropScale);
          const activePairs = Math.min(2, inRangeSources.length);
          for (let b = 0; b < 4; b++) {
            if (b >= activePairs) {
              this.tmpDummy.scale.setScalar(0.0001);
              this.tmpDummy.updateMatrix();
              this.battleBeams.setMatrixAt(b * 2, this.tmpDummy.matrix);
              this.battleBeams.setMatrixAt(b * 2 + 1, this.tmpDummy.matrix);
              continue;
            }
            const shipIdx = (Math.floor(elapsed * 1.4) + b) % inRangeSources.length;
            const src = inRangeSources[shipIdx];
            // Incident beam: dreadnought -> exact ellipsoidal hull surface contact point
            this.tmpNextPos.copy(this.tmpDropletPos).sub(src);
            const rawLen = Math.max(semiAxisA + 0.05, this.tmpNextPos.length());
            this.tmpNextPos.divideScalar(rawLen);
            const cosA = Math.abs(this.tmpNextPos.dot(this.tmpDir));
            const sin2A = Math.max(0, 1 - cosA * cosA);
            const surfClear = 1 / Math.sqrt((cosA * cosA) / (semiAxisA * semiAxisA) + sin2A / (semiAxisB * semiAxisB));
            const incLen = Math.max(0.05, rawLen - surfClear);
            this.tmpBeamMid.copy(src).addScaledVector(this.tmpNextPos, incLen * 0.5);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisY, this.tmpNextPos);
            this.tmpDummy.position.copy(this.tmpBeamMid);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
            this.tmpDummy.scale.set(1, incLen, 1);
            this.tmpDummy.updateMatrix();
            this.battleBeams.setMatrixAt(b * 2, this.tmpDummy.matrix);

            // True outward specular ricochet originating slightly outside exact outer hull surface
            // Guarantees laser ricochets NEVER pierce through the Droplet silhouette from any 360° angle
            const hitX = this.tmpDropletPos.x - this.tmpNextPos.x * (surfClear + 0.03);
            const hitY = this.tmpDropletPos.y - this.tmpNextPos.y * (surfClear + 0.03);
            const hitZ = this.tmpDropletPos.z - this.tmpNextPos.z * (surfClear + 0.03);
            // Outward surface normal on the ellipsoidal Droplet hull at impact point
            const relX = hitX - this.tmpDropletPos.x;
            const relY = hitY - this.tmpDropletPos.y;
            const relZ = hitZ - this.tmpDropletPos.z;
            const axialDot = relX * this.tmpDir.x + relY * this.tmpDir.y + relZ * this.tmpDir.z;
            const invA2 = 1 / (semiAxisA * semiAxisA);
            const invB2 = 1 / (semiAxisB * semiAxisB);
            const nX = relX * invB2 + this.tmpDir.x * axialDot * (invA2 - invB2);
            const nY = relY * invB2 + this.tmpDir.y * axialDot * (invA2 - invB2);
            const nZ = relZ * invB2 + this.tmpDir.z * axialDot * (invA2 - invB2);
            const nLen = Math.max(1e-4, Math.hypot(nX, nY, nZ));
            const snX = nX / nLen;
            const snY = nY / nLen;
            const snZ = nZ / nLen;
            const incDotN = Math.min(-0.15, this.tmpNextPos.x * snX + this.tmpNextPos.y * snY + this.tmpNextPos.z * snZ);
            this.tmpReflectPos
              .set(
                this.tmpNextPos.x - 2 * incDotN * snX,
                this.tmpNextPos.y - 2 * incDotN * snY,
                this.tmpNextPos.z - 2 * incDotN * snZ,
              )
              .normalize();
            const ricLen = 0.42;
            this.tmpBeamMid.set(
              hitX + this.tmpReflectPos.x * ricLen * 0.5,
              hitY + this.tmpReflectPos.y * ricLen * 0.5,
              hitZ + this.tmpReflectPos.z * ricLen * 0.5,
            );
            this.tmpQuat.setFromUnitVectors(this.tmpAxisY, this.tmpReflectPos);
            this.tmpDummy.position.copy(this.tmpBeamMid);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
            this.tmpDummy.scale.set(0.62, ricLen, 0.62);
            this.tmpDummy.updateMatrix();
            this.battleBeams.setMatrixAt(b * 2 + 1, this.tmpDummy.matrix);
          }
          this.battleBeams.instanceMatrix.needsUpdate = true;
        } else {
          this.battleBeams.visible = false;
        }
      } else if (isSword && this.swordWaypoints.length >= 2) {
        if (this.battleSeconds >= 0) this.resetFleetBattleState();
        this.battleBeams.visible = false;
        this.dropletGroup.scale.setScalar(0.58);
        const cycle = this.sampleArcPath(
          this.swordWaypoints,
          this.swordCumDist,
          this.swordTotalDist,
          (elapsed * 0.18) % 1,
          this.tmpDropletPos,
          this.tmpDir,
        );
        this.dropletGroup.position.copy(this.tmpDropletPos);
        this.orientForwardX(this.tmpDir, this.tmpQuat);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.03;
        this.wakePoints.visible = false;
        this.interceptorMesh.visible = false;

        const nSw = this.swordWaypoints.length;
        let swordLightIntensity = 0;
        for (let k = 0; k < this.detonations.length; k++) {
          const det = this.detonations[k];
          if (k >= 1 && k <= 3) {
            const wp = this.swordWaypoints[k];
            const age = ((cycle - k) % nSw + nSw) % nSw;
            const gw = this.gwArrays[k - 1];
            const beam = this.gwBeams[k - 1];
            const intact = age >= 0.15 && age <= nSw - 0.15 ? age > 1.8 : true;
            if (gw) {
              gw.visible = intact;
              gw.rotation.y = elapsed * 0.4 + k;
              const rotor = gw.userData.rotor as THREE.Group | undefined;
              if (rotor) rotor.rotation.z += dt * 1.4;
            }
            if (beam) beam.visible = intact;
            if (age < 1.2) {
              const p = age / 1.2;
              det.root.visible = true;
              det.root.position.copy(wp);

              det.flashCore.visible = p < 0.30;
              det.flashCore.scale.setScalar(0.10 + p * 0.28);
              det.flashMat.opacity = 0.38 * Math.exp(-p * 9.5);

              const fireRadius = 0.12 + p * 0.28;
              det.fireball.scale.set(
                fireRadius * det.fireballScale.x,
                fireRadius * det.fireballScale.y,
                fireRadius * det.fireballScale.z,
              );
              det.fireballMat.uniforms.uProgress.value = p;
              det.fireballMat.uniforms.uOpacity.value = 0.54 * Math.sin(Math.pow(p, 0.55) * Math.PI) * (1 - p * 0.35);
              // Compact sub-second ionization flash only at impact onset (matches battle mode, zero giant blue donut)
              det.shockRing.visible = p < 0.28;
              if (det.shockRing.visible) {
                const rp = p / 0.28;
                det.shockRing.lookAt(this.tmpCamPos);
                det.shockRing.scale.setScalar(0.10 + rp * 0.20);
                det.shockRingMat.uniforms.uOpacity.value = 0.10 * (1 - rp) * (1 - rp);
              }

              const flashLux = 2.2 * Math.exp(-p * 6.5);
              if (flashLux > swordLightIntensity) {
                swordLightIntensity = flashLux;
                this.breachLight.position.copy(wp);
              }

              for (let s = 0; s < det.sparkDirs.length / 3; s++) {
                det.sparkPos[3 * s] = det.sparkDirs[3 * s] * p * 0.85;
                det.sparkPos[3 * s + 1] = det.sparkDirs[3 * s + 1] * p * 0.85;
                det.sparkPos[3 * s + 2] = det.sparkDirs[3 * s + 2] * p * 0.85;
              }
              det.sparks.geometry.attributes.position.needsUpdate = true;
              det.sparkMat.opacity = 0.78 * (1 - p * 0.82);
            } else {
              det.root.visible = false;
            }
          } else {
            det.root.visible = false;
          }
        }
        this.breachLight.intensity = swordLightIntensity;
        this.breachLight2.intensity = 0;
        this.lastPeakBreachLight = swordLightIntensity;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          this.lastPeakBreachLight > 0.25 ? 0.24 : 0.03;
      } else {
        if (this.battleSeconds >= 0) this.resetFleetBattleState();
        this.dropletGroup.scale.setScalar(1.0);
        this.dropletGroup.position.set(0, Math.sin(elapsed * 1.1) * 0.03, 0);
        this.dropletGroup.rotation.set(0, elapsed * 0.28, 0);
        this.dropletTail.visible = false;
        this.wakePoints.visible = false;
        this.interceptorMesh.visible = false;
        this.battleBeams.visible = false;
        this.breachLight.intensity = 0;
        this.breachLight2.intensity = 0;
        this.lastPeakBreachLight = 0;
        for (const det of this.detonations) det.root.visible = false;
      }

      // Update analytical liquid-chrome mirror uniforms (identical across HW & SW WebGL, zero bloom orbs)
      const u = this.dropletMat.uniforms;
      const activeTex = isSword ? this.earthTex : this.jupTex;
      const activeTexReady = Boolean((activeTex.image as { width?: number } | undefined)?.width);
      const mwReady = Boolean((this.milkyWayTex.image as { width?: number } | undefined)?.width);
      (u.uPlanetPos.value as THREE.Vector3).copy(
        isSword ? this.earthLimb.position : this.jupiterLimb.position,
      );
      u.uPlanetRadius.value = isSword ? 8.4 : 10.5;
      u.uPlanetMap.value = activeTex;
      u.uHasPlanetMap.value = activeTexReady ? 1 : 0;
      u.uIsEarth.value = isSword ? 1 : 0;
      u.uHasMilkyWayMap.value = mwReady ? 1 : 0;
      u.uIsBattle.value = isBattle ? 1 : 0;
      u.uBreachGlow.value = THREE.MathUtils.clamp(this.lastPeakBreachLight * 0.35, 0, 1);
      this.breachLight.getWorldPosition(u.uBreachWorldPos.value as THREE.Vector3);
      this.breachLight2.getWorldPosition(u.uBreachWorldPos2.value as THREE.Vector3);
      u.uBreachIntensity2.value = THREE.MathUtils.clamp(this.breachLight2.intensity * 0.45, 0, 1);

      if (isBattle) {
        this.tmpLeadPos.copy(this.tmpDropletPos);
        this.tmpLeadPos.x -= 0.34;
        this.tmpLeadPos.y += 0.48;
        if (!this.isJupiterOccluded(this.tmpLeadPos)) {
          const probeScr = ctx.projectToScreen(this.tmpLeadPos);
          labelsOut.push(this.labels.project("droplet-probe", ui.sceneLabels.dropletProbe, probeScr, true, undefined, 100));
        }
        // Keep the armada chip on the upper-left fleet centroid, clear of the
        // Waterdrop probe chip and stable across the battle camera framing.
        this.tmpLeadPos.set(-5.2, 2.55, -8.8);
        const fleetScr = ctx.projectToScreen(this.tmpLeadPos);
        labelsOut.push(this.labels.project("droplet-fleet", ui.sceneLabels.doomsdayFleet, fleetScr, true, undefined, 92));
        // Diegetic continuity anchor: Natural Selection (heroGroups[0] escape flagship) breaking free during battle
        if (
          this.battleSeconds > FIRST_STRIKE * 0.6 &&
          this.battleSeconds < LAST_STRIKE &&
          this.fleetHandle.heroGroups[0]?.visible
        ) {
          this.tmpLeadPos.copy(this.fleetHandle.heroGroups[0].position);
          this.tmpLeadPos.y += 0.42;
          const nsScr = ctx.projectToScreen(this.tmpLeadPos);
          labelsOut.push(this.labels.project("droplet-natural-selection", ui.sceneLabels.naturalSelectionEscape, nsScr, true, undefined, 95));
        }
        // Keep the Jupiter label on the lower-right terminator rim (near-zero anti-solar
        // component + occlusion gate) so it never sits over bright clouds or behind the limb.
        this.jupiterLimb.getWorldPosition(this.tmpJupiterCenter);
        this.tmpDir.copy(this.tmpJupiterCenter).sub(BATTLE_SUN_POS).normalize();
        this.tmpAxisY.set(0, 1, 0);
        this.tmpAxisX.crossVectors(this.tmpDir, this.tmpAxisY);
        if (this.tmpAxisX.lengthSq() < 1e-8) this.tmpAxisX.set(1, 0, 0);
        else this.tmpAxisX.normalize();
        this.tmpLeadPos
          .copy(this.tmpDir)
          .multiplyScalar(0.08)
          .addScaledVector(this.tmpAxisX, 0.90)
          .addScaledVector(this.tmpAxisY, -0.42)
          .normalize()
          .multiplyScalar(JUPITER_OCCLUSION_RADIUS * 1.04)
          .add(this.tmpJupiterCenter);
        if (!this.isJupiterOccluded(this.tmpLeadPos)) {
          const jupScr = ctx.projectToScreen(this.tmpLeadPos);
          labelsOut.push(this.labels.project("droplet-jupiter", ui.solarBodyNames.jupiter, jupScr, false, undefined, 88));
        }
        for (const gm of this.jupiterMoonEntries) {
          if (gm.id === "io" || gm.id === "europa") {
            gm.mesh.getWorldPosition(this.tmpMoonWorldPos);
            if (this.isJupiterOccluded(this.tmpMoonWorldPos)) continue;
            const scrM = ctx.projectToScreen(this.tmpMoonWorldPos);
            labelsOut.push(this.labels.project(gm.id === "io" ? "droplet-io" : "droplet-europa", ui.solarBodyNames[gm.id], scrM, false, undefined, 74));
          }
        }
      } else if (isSword) {
        const earthScr = ctx.projectToScreen(this.tmpLeadPos.set(1.2, -1.0, -5.8));
        labelsOut.push(this.labels.project("droplet-earth", ui.solarBodyNames.earth, earthScr, false, undefined, 88));
        const moonScr = ctx.projectToScreen(this.swordMoonMesh.position);
        labelsOut.push(this.labels.project("droplet-moon", ui.solarBodyNames.moon, moonScr, false, undefined, 74));
      }
      const sunScr = ctx.projectToScreen(this.distantSun.position);
      labelsOut.push(this.labels.project("droplet-sun", ui.solarBodyNames.sun, sunScr, false, undefined, 88));
    } else {
      this.pasta.update(dt, elapsed, state.pastaLogDensity);
    }
  }

  onResize(): void {
    const aspect = this.canvasEl.clientWidth / Math.max(1, this.canvasEl.clientHeight);
    this.camera.fov = Math.max(43, THREE.MathUtils.radToDeg(2 * Math.atan(0.51 / Math.max(0.35, aspect))));
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const heroCount = this.fleetHandle.heroGroups.length;
    const poolHullCount = this.battlePools.reduce((sum, p) => sum + p.hulls.count, 0);
    const moonCount = this.jupiterMoonEntries.length;
    const validScenario =
      state.dropletScenario === "battle" ||
      state.dropletScenario === "swordholder" ||
      state.dropletScenario === "inspect";
    return {
      actId: this.actId,
      ready: !this.disposed && heroCount >= 4 && poolHullCount >= 400,
      metrics: {
        view: state.dropletView,
        scenario: state.dropletScenario,
        heroCount,
        poolHullCount,
        moonCount,
        waypointCount: this.attackWaypoints.length,
        pastaLogDensity: Number(state.pastaLogDensity.toFixed(2)),
        dropletX: Number(this.dropletGroup.position.x.toFixed(3)),
        dropletY: Number(this.dropletGroup.position.y.toFixed(3)),
        dropletZ: Number(this.dropletGroup.position.z.toFixed(3)),
      },
      invariants: [
        {
          id: "droplet.hero_fleet_count",
          ok: heroCount === 4,
          actual: heroCount,
          expected: "=== 4 flagship hulls",
          severity: "error",
        },
        {
          id: "droplet.pool_hull_count",
          ok: poolHullCount >= 400,
          actual: poolHullCount,
          expected: ">= 400 instanced warship hulls",
          severity: "error",
        },
        {
          id: "droplet.galilean_moons",
          ok: moonCount === 4,
          actual: moonCount,
          expected: "=== 4 Galilean moons",
          severity: "error",
        },
        {
          id: "droplet.valid_scenario",
          ok: validScenario,
          actual: state.dropletScenario,
          expected: "battle | swordholder | inspect",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    this.resetFleetBattleState();
    this.charred.dispose();
    ctx.disposeTree(this.group);
  }
}
