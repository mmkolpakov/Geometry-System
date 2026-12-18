/**
 * Act 04 — Strong-Interaction Droplet (with throttled live CubeCamera mirror reflections),
 * Industrial PBR Stellar-Class Dreadnought Fleet, Doomsday Interceptors, and QCD Nuclear Pasta.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { hashIndex } from "../../domain/random";
import {
  evaluateNuclearPasta,
  type NuclearPastaPhase,
} from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import {
  DROPLET_RIM_FRAGMENT,
  DROPLET_RIM_VERTEX,
  EARTH_CLOUDS_FRAGMENT,
  EARTH_CLOUDS_VERTEX,
  EARTH_SURFACE_FRAGMENT,
  EARTH_SURFACE_VERTEX,
  MACH_WAKE_FRAGMENT,
  MACH_WAKE_VERTEX,
  NUCLEAR_PASTA_FRAGMENT,
  NUCLEAR_PASTA_VERTEX,
  VACUUM_JET_FRAGMENT,
  VACUUM_JET_VERTEX,
  createAtmosphereRimMaterial,
} from "../shaders";
import { buildGWTransmitter } from "../orbitalModels";
import { buildDoomsdayFleet, type DoomsdayFleetHandle } from "../spacecraftModels";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

export class DropletQCDScene implements ISceneController {
  readonly actId = "droplet-qcd" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [2.5, 1.35, 5.4],
    target: [-0.15, 0.15, -2.5],
    fov: 40,
    near: 0.05,
    far: 1400,
    minDistance: 0.22,
    maxDistance: 60,
  };

  private exteriorGroup = new THREE.Group();
  private pastaGroup = new THREE.Group();
  private swordholderGroup = new THREE.Group();
  private dropletGroup = new THREE.Group();
  private dropletMesh: THREE.Mesh;
  private dropletHeroRoot: THREE.Object3D | null = null;
  private dropletRimHeroRoot: THREE.Object3D | null = null;
  private dropletRimMesh: THREE.Mesh;
  private dropletMat: THREE.MeshPhysicalMaterial;
  private dropletTail: THREE.Mesh;
  private disposed = false;
  private ribbonCapacity = 56;
  private ribbonTrailPts: THREE.Vector3[] = [];
  private ribbonPosArr: Float32Array;
  private ribbonColArr: Float32Array;
  private ribbonGeo: THREE.BufferGeometry;
  private ribbonMesh: THREE.Mesh;
  private ribbonWriteIdx = 0;
  private ribbonCount = 0;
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
  private distantSaturn: THREE.Group;
  private jupiterOrbitArc: THREE.Line;
  private swordMoonMesh: THREE.Mesh;
  private fleetGroup: THREE.Group;
  private fleetHandle: DoomsdayFleetHandle;
  private nearHitAt: Float32Array;
  private farHitAt: Float32Array;
  private heroHitAt: Float32Array;
  private breachSlots: { pos: THREE.Vector3; hitTime: number }[] = [];
  private breachWriteCursor = 0;
  private lastBreachSpawnTime = -1;
  private lastBattleSpeedNorm = -1;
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
  private battleBeamMat: THREE.MeshBasicMaterial;
  private tmpBeamMid = new THREE.Vector3();
  private tmpAxisY = new THREE.Vector3(0, 1, 0);
  private tmpReflectPos = new THREE.Vector3();
  private detonations: {
    root: THREE.Group;
    flashCore: THREE.Mesh;
    flashMat: THREE.MeshBasicMaterial;
    jetA: THREE.Mesh;
    jetB: THREE.Mesh;
    jetMat: THREE.ShaderMaterial;
    sparks: THREE.Points;
    sparkMat: THREE.PointsMaterial;
    sparkDirs: Float32Array;
    sparkPos: Float32Array;
  }[] = [];
  private breachLight: THREE.PointLight;
  private breachLight2: THREE.PointLight;
  private pastaMeshes: Record<NuclearPastaPhase, THREE.Group>;
  private pastaShaders: THREE.ShaderMaterial[] = [];
  private neutronGas: THREE.Points;
  private lastPhase: NuclearPastaPhase | "" = "";

  // Live PMREM reflection probe updated periodically during battle for crisp liquid-chrome reflections
  private cubeRenderTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private cubePmremGen: THREE.PMREMGenerator | null = null;
  private cubePmremTarget: THREE.WebGLRenderTarget | null = null;
  private cubeFrameCounter = 0;
  private capturedScenarioKey: string | null = null;
  private isSoftware = false;

  private tmpDropletPos = new THREE.Vector3();
  private tmpLeadPos = new THREE.Vector3();
  private tmpNextPos = new THREE.Vector3();
  private tmpCamPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3(1, 0, 0);
  private tmpQuat = new THREE.Quaternion();
  private tmpAxisX = new THREE.Vector3(1, 0, 0);
  private tmpDummy = new THREE.Object3D();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    this.isSoftware = ctx.isSoftwareRenderer;
    this.ensureCubeProbe(ctx.renderer);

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

    this.dropletMat = new THREE.MeshPhysicalMaterial({
      color: "#f4f8ff",
      metalness: 1.0,
      roughness: 0.045,
      clearcoat: 1.0,
      clearcoatRoughness: 0.032,
      iridescence: 0.16,
      iridescenceIOR: 1.45,
      envMap: this.cubePmremTarget?.texture ?? assets.envMap,
      envMapIntensity: 2.25,
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, this.dropletMat);

    // Conforming razor-sharp grazing silhouette contour so pure chrome mirror pops against deep space
    this.dropletRimMesh = new THREE.Mesh(
      dropGeo,
      new THREE.ShaderMaterial({
        vertexShader: DROPLET_RIM_VERTEX,
        fragmentShader: DROPLET_RIM_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.38, 0.82, 1.18) },
          uOpacity: { value: 0.42 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.dropletRimMesh.scale.setScalar(1.028);

    // Oriented with -PI/2 so vUv.y = 1 nose collar hugs the Droplet (+X) and tapers downstream aft (-X)
    this.dropletTail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.032, 1.05, 24, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(0.48, 1.05, 1.45) },
          uOpacity: { value: 0.56 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.dropletTail.rotation.z = -Math.PI / 2;
    this.dropletTail.position.x = -0.78;
    this.dropletGroup.add(this.dropletMesh, this.dropletRimMesh, this.dropletTail);
    void assets.loadNormalizedGLB("./models/droplet_strongforce.glb", 1.55).then((loaded) => {
      if (!loaded || this.disposed) return;
      const hero = loaded.clone();
      hero.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).material = this.dropletMat;
        }
      });
      const rimHero = loaded.clone();
      rimHero.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).material = this.dropletRimMesh.material;
        }
      });
      rimHero.scale.multiplyScalar(1.022);
      this.dropletHeroRoot = hero;
      this.dropletRimHeroRoot = rimHero;
      this.dropletMesh.visible = false;
      this.dropletRimMesh.visible = false;
      this.dropletGroup.add(hero, rimHero);
    });
    this.exteriorGroup.add(this.dropletGroup);

    // Persistent dynamic hairpin plasma ribbon tracing the Droplet's sharp 100g turns
    for (let i = 0; i < this.ribbonCapacity; i++) {
      this.ribbonTrailPts.push(new THREE.Vector3());
    }
    this.ribbonPosArr = new Float32Array(this.ribbonCapacity * 2 * 3);
    this.ribbonColArr = new Float32Array(this.ribbonCapacity * 2 * 3);
    const ribbonIndices: number[] = [];
    for (let i = 0; i < this.ribbonCapacity - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      ribbonIndices.push(a, b, c, b, d, c);
    }
    this.ribbonGeo = new THREE.BufferGeometry();
    this.ribbonGeo.setAttribute("position", new THREE.BufferAttribute(this.ribbonPosArr, 3));
    this.ribbonGeo.setAttribute("color", new THREE.BufferAttribute(this.ribbonColArr, 3));
    this.ribbonGeo.setIndex(ribbonIndices);
    this.ribbonGeo.setDrawRange(0, 0);
    this.ribbonMesh = new THREE.Mesh(
      this.ribbonGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.ribbonMesh.frustumCulled = false;
    this.ribbonMesh.visible = false;
    this.exteriorGroup.add(this.ribbonMesh);

    const jupTex = assets.loadImageTexture("./textures/jupiter.jpg");
    this.jupiterLimb = new THREE.Mesh(
      new THREE.SphereGeometry(10.5, 56, 36),
      new THREE.MeshStandardMaterial({
        map: jupTex,
        roughness: 0.84,
        metalness: 0.02,
      }),
    );
    this.jupiterLimb.position.set(5.8, -9.6, -19.2);
    this.jupiterLimb.rotation.z = 0.22;
    this.jupiterLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(10.8, 48, 32),
        createAtmosphereRimMaterial(
          new THREE.Color(0.88, 0.72, 0.52),
          0.85,
          new THREE.Vector3(-60, 45, 35),
        ),
      ),
    );
    this.exteriorGroup.add(this.jupiterLimb);

    // Solar System Continuity Backdrop: Sun along key light, 4 Galilean Moons, distant Saturn & faint ecliptic arc
    const sunDir = new THREE.Vector3(-60, 45, 35).normalize();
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
          roughness: 0.86,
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

    this.distantSaturn = new THREE.Group();
    this.distantSaturn.position.set(-72, 14, -155);
    this.distantSaturn.rotation.z = 0.46;
    const satBall = new THREE.Mesh(
      assets.sphereMed,
      new THREE.MeshStandardMaterial({
        map: assets.loadImageTexture("./textures/saturn.jpg"),
        roughness: 0.84,
      }),
    );
    satBall.scale.set(2.4, 2.18, 2.4);
    const satRing = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 5.5, 48),
      new THREE.MeshBasicMaterial({
        color: "#d4c2a2",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      }),
    );
    satRing.rotation.x = Math.PI / 2;
    this.distantSaturn.add(satBall, satRing);
    this.exteriorGroup.add(this.distantSaturn);

    const eclPts: THREE.Vector3[] = [];
    for (let i = -20; i <= 20; i++) {
      const a = i * 0.03;
      eclPts.push(
        new THREE.Vector3(
          7.5 + Math.sin(a) * 95,
          -11.5 + Math.sin(a * 0.5) * 2.5,
          -20.5 - (1 - Math.cos(a)) * 85,
        ),
      );
    }
    this.jupiterOrbitArc = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(eclPts),
      new THREE.LineBasicMaterial({ color: "#79a8d8", transparent: true, opacity: 0.14 }),
    );
    this.exteriorGroup.add(this.jupiterOrbitArc);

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
    this.nearHitAt = new Float32Array(builtFleet.nearBasePositions.length).fill(-1);
    this.farHitAt = new Float32Array(builtFleet.farBasePositions.length).fill(-1);
    this.heroHitAt = new Float32Array(builtFleet.heroBaseTransforms.length).fill(-1);
    this.attackWaypoints = builtFleet.sweepWaypoints;
    this.buildArcDistances(this.attackWaypoints, this.attackCumDist, (t) => {
      this.attackTotalDist = t;
    });
    this.exteriorGroup.add(this.fleetGroup);

    void assets.loadNormalizedGLB("./models/dreadnought_hero.glb", 2.05).then((loaded) => {
      if (!loaded || this.disposed) return;
      for (let h = 0; h < builtFleet.heroGroups.length; h++) {
        const hg = builtFleet.heroGroups[h];
        const plumeSet = new Set<THREE.Object3D>(builtFleet.heroPlumes[h] ?? []);
        for (const ch of hg.children) {
          if (!plumeSet.has(ch)) {
            ch.visible = false;
          }
        }
        hg.add(loaded.clone());
      }
    });

    // Swordholder Handover Scenario: Earth limb + atmosphere + clouds + 3 orbital GW-Antenna Transmitters
    const earthTex = assets.loadImageTexture("./textures/earth.png");
    const swordSunPos = new THREE.Vector3(-60, 45, 35);
    const earthLimb = new THREE.Mesh(
      new THREE.SphereGeometry(8.4, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: EARTH_SURFACE_VERTEX,
        fragmentShader: EARTH_SURFACE_FRAGMENT,
        uniforms: {
          uDayMap: { value: earthTex },
          uCloudMap: { value: assets.earthCloudsTex },
          uCityLightsMap: { value: assets.earthCityLightsTex },
          uSunWorldPos: { value: swordSunPos },
          uCloudOffset: { value: 0 },
          uTime: ctx.uGlobalTime,
        },
      }),
    );
    earthLimb.position.set(1.2, -9.8, -5.8);
    earthLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(8.62, 40, 28),
        new THREE.ShaderMaterial({
          vertexShader: EARTH_CLOUDS_VERTEX,
          fragmentShader: EARTH_CLOUDS_FRAGMENT,
          uniforms: {
            uCloudMap: { value: assets.earthCloudsTex },
            uSunWorldPos: { value: swordSunPos },
          },
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    earthLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(8.88, 40, 28),
        createAtmosphereRimMaterial(
          new THREE.Color(0.35, 0.72, 1.35),
          1.15,
          swordSunPos,
        ),
      ),
    );
    this.swordholderGroup.add(earthLimb);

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
      [-1.85, 0.45, -1.6],
      [0.15, 0.95, -2.4],
      [2.15, 0.35, -1.5],
    ];
    for (let i = 0; i < gwPositions.length; i++) {
      const gw = buildGWTransmitter(assets.metalNormalTex, assets.envMap, `gw-relay-${i}`);
      gw.position.set(...gwPositions[i]);
      gw.scale.setScalar(1.35);
      this.gwArrays.push(gw);
      this.swordholderGroup.add(gw);

      const beamGeo = new THREE.CylinderGeometry(0.42, 0.04, 3.2, 20, 1, true);
      beamGeo.translate(0, 1.6, 0);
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
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewDir;
            void main() {
              float axial = smoothstep(0.0, 0.14, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.65);
              float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
              float pulse = 0.85 + 0.15 * sin(vUv.y * 12.0 - uTime * 3.5);
              vec3 col = vec3(0.42, 0.86, 1.05) * pulse;
              gl_FragColor = vec4(col, axial * edge * 0.28);
            }
          `,
          uniforms: { uTime: ctx.uGlobalTime },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.set(gwPositions[i][0], gwPositions[i][1] + 0.08, gwPositions[i][2]);
      beam.rotation.x = -0.32;
      this.gwBeams.push(beam);
      this.swordholderGroup.add(beam);
    }
    this.swordWaypoints = [
      new THREE.Vector3(-3.4, 1.35, 1.1),
      new THREE.Vector3(-1.85, 0.45, -1.6),
      new THREE.Vector3(0.15, 0.95, -2.4),
      new THREE.Vector3(2.15, 0.35, -1.5),
      new THREE.Vector3(3.8, -0.6, 1.2),
    ];
    this.buildArcDistances(this.swordWaypoints, this.swordCumDist, (t) => {
      this.swordTotalDist = t;
    });
    this.swordholderGroup.visible = false;
    this.exteriorGroup.add(this.swordholderGroup);

    const mGeo = new THREE.CylinderGeometry(0.014, 0.022, 0.28, 6);
    mGeo.rotateZ(-Math.PI / 2);
    this.interceptorMesh = new THREE.InstancedMesh(
      mGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.65, 1.05, 0.52) }),
      44,
    );
    this.interceptorMesh.frustumCulled = false;
    this.exteriorGroup.add(this.interceptorMesh);

    const flashGeo = new THREE.SphereGeometry(0.16, 14, 10);
    // Open conical nozzle (narrow throat at y=0, flared plasma vacuum exhaust at y=1)
    const jetGeo = new THREE.CylinderGeometry(0.24, 0.025, 1.0, 18, 1, true);
    jetGeo.translate(0, 0.5, 0);
    const sparkCount = 64;

    this.breachLight = new THREE.PointLight("#bfe8ff", 0, 22, 2);
    this.breachLight2 = new THREE.PointLight("#ffad64", 0, 18, 2);
    this.exteriorGroup.add(this.breachLight, this.breachLight2);

    for (let k = 0; k < 8; k++) {
      this.breachSlots.push({ pos: new THREE.Vector3(), hitTime: -1 });
      const root = new THREE.Group();
      root.visible = false;
      // Deterministic ruptured bulkhead venting orientation per ship breach
      root.rotation.set(0.35 + k * 0.48, k * 0.85, 0.28 * (k % 2 === 0 ? 1 : -1));

      const flashMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.35, 1.45, 1.58),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flashCore = new THREE.Mesh(flashGeo, flashMat);

      const jetMat = new THREE.ShaderMaterial({
        vertexShader: VACUUM_JET_VERTEX,
        fragmentShader: VACUUM_JET_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uProgress: { value: 0 },
          uCoreColor: { value: new THREE.Color(1.28, 1.38, 1.55) },
          uOuterColor: { value: new THREE.Color(1.15, 0.58, 0.24) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const jetA = new THREE.Mesh(jetGeo, jetMat);
      const jetB = new THREE.Mesh(jetGeo, jetMat);
      jetB.rotation.z = Math.PI;
      jetB.rotation.x = 0.22;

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
      const sparkMat = new THREE.PointsMaterial({
        color: new THREE.Color(1.35, 0.92, 0.48),
        map: assets.coronaTex,
        size: 0.075,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sparks = new THREE.Points(sparkGeo, sparkMat);

      root.add(flashCore, jetA, jetB, sparks);
      this.exteriorGroup.add(root);
      this.detonations.push({
        root,
        flashCore,
        flashMat,
        jetA,
        jetB,
        jetMat,
        sparks,
        sparkMat,
        sparkDirs,
        sparkPos,
      });
    }

    this.battleBeamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.62, 1.25, 1.58),
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.battleBeams = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.013, 0.018, 1.0, 8, 1, true),
      this.battleBeamMat,
      8,
    );
    this.battleBeams.frustumCulled = false;
    this.battleBeams.visible = false;
    this.exteriorGroup.add(this.battleBeams);

    const sunRim = new THREE.DirectionalLight("#fff3dc", 3.4);
    sunRim.position.set(-60, 45, 35);
    const jupiterBounce = new THREE.PointLight("#d99a62", 2.1, 32);
    jupiterBounce.position.set(5.5, -6.8, -11.5);
    this.exteriorGroup.add(sunRim, jupiterBounce);

    this.pastaMeshes = {
      gnocchi: this.buildGnocchi(),
      spaghetti: this.buildSpaghetti(),
      lasagna: this.buildLasagna(),
      "anti-lasagna": this.buildAntiLasagna(),
      "uniform-core": this.buildUniformCore(),
    };
    for (const g of Object.values(this.pastaMeshes)) {
      g.visible = false;
      this.pastaGroup.add(g);
    }

    const gasCount = 320;
    const gasPos = new Float32Array(gasCount * 3);
    for (let i = 0; i < gasCount; i++) {
      gasPos[3 * i] = (hashIndex(i, 1) - 0.5) * 2.5;
      gasPos[3 * i + 1] = (hashIndex(i, 2) - 0.5) * 2.5;
      gasPos[3 * i + 2] = (hashIndex(i, 3) - 0.5) * 2.5;
    }
    const gasGeo = new THREE.BufferGeometry();
    gasGeo.setAttribute("position", new THREE.BufferAttribute(gasPos, 3));
    this.neutronGas = new THREE.Points(
      gasGeo,
      new THREE.PointsMaterial({
        color: "#7ec6e6",
        map: assets.coronaTex,
        size: 0.14,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.pastaGroup.add(this.neutronGas);

    // Femtometer 10 fm laboratory void chamber: occludes distant macro stars & Milky Way behind QCD nuclear pasta
    const pastaVoidSphere = new THREE.Mesh(
      new THREE.SphereGeometry(18, 24, 16),
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            float elev = clamp(1.0 - abs(vDir.y), 0.0, 1.0);
            vec3 zenith = vec3(0.0235, 0.0353, 0.0706); // #060912
            vec3 equator = vec3(0.0510, 0.0784, 0.1412); // #0d1424
            vec3 col = mix(zenith, equator, pow(elev, 1.6));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
        side: THREE.BackSide,
        depthWrite: true,
      }),
    );
    const pastaCellFrame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.75, 2.75, 2.75)),
      new THREE.LineBasicMaterial({ color: "#4f7fa8", transparent: true, opacity: 0.22 }),
    );
    this.pastaGroup.scale.setScalar(0.76);
    this.pastaGroup.add(pastaVoidSphere, pastaCellFrame);

    this.group.add(this.exteriorGroup, this.pastaGroup);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: true,
      ambientIntensity: 0.08,
      keyIntensity: 0,
      environmentIntensity: 0.44,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.18,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  private createPastaShader(coreHex: string, edgeHex: string): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      vertexShader: NUCLEAR_PASTA_VERTEX,
      fragmentShader: NUCLEAR_PASTA_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(coreHex) },
        uEdgeColor: { value: new THREE.Color(edgeHex) },
        uTime: { value: 0 },
      },
    });
    this.pastaShaders.push(mat);
    return mat;
  }

  private buildGnocchi(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(0.24, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const warp = 1 + 0.08 * Math.sin(x * 16 + y * 11) * Math.cos(z * 14);
      pos.setXYZ(i, x * warp, y * warp, z * warp);
    }
    geo.computeVertexNormals();

    const mat = this.createPastaShader("#d69a4b", "#ffd79c");
    const inst = new THREE.InstancedMesh(geo, mat, 27);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const x of [-0.84, 0, 0.84]) {
      for (const y of [-0.84, 0, 0.84]) {
        for (const z of [-0.84, 0, 0.84]) {
          dummy.position.set(
            x + Math.sin(idx * 2.1) * 0.06,
            y + Math.cos(idx * 1.7) * 0.06,
            z + Math.sin(idx * 3.3) * 0.06,
          );
          dummy.rotation.set(idx * 0.5, idx * 0.8, 0);
          dummy.scale.set(1 + (idx % 3) * 0.06, 0.94 + ((idx + 1) % 3) * 0.06, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(idx++, dummy.matrix);
        }
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
    return g;
  }

  private buildSpaghetti(): THREE.Group {
    const g = new THREE.Group();
    const mat = this.createPastaShader("#c87c45", "#f6bd7c");
    const capGeo = new THREE.SphereGeometry(0.175, 12, 10);
    for (const x of [-0.82, 0, 0.82]) {
      for (const z of [-0.82, 0, 0.82]) {
        const pts: THREE.Vector3[] = [];
        const phase = x * 1.9 + z * 2.7;
        for (let k = 0; k <= 12; k++) {
          const y = -1.14 + (k / 12) * 2.28;
          pts.push(
            new THREE.Vector3(
              x + Math.sin(y * 2.3 + phase) * 0.09,
              y,
              z + Math.cos(y * 2.1 - phase) * 0.09,
            ),
          );
        }
        g.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.175, 14, false),
            mat,
          ),
        );
        const capBot = new THREE.Mesh(capGeo, mat);
        capBot.position.copy(pts[0]);
        const capTop = new THREE.Mesh(capGeo, mat);
        capTop.position.copy(pts[pts.length - 1]);
        g.add(capBot, capTop);
      }
    }
    return g;
  }

  private buildLasagna(): THREE.Group {
    const g = new THREE.Group();
    const mat = this.createPastaShader("#4695b8", "#9ce3f7");
    for (let idx = 0; idx < 4; idx++) {
      const yBase = [-0.95, -0.32, 0.32, 0.95][idx];
      const geo = new THREE.BoxGeometry(2.55, 0.16, 2.55, 18, 2, 18);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        pos.setY(i, y + Math.sin(x * 2.4 + idx) * Math.cos(z * 2.2 - idx) * 0.055);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.position.y = yBase;
      g.add(m);
    }
    return g;
  }

  private buildAntiLasagna(): THREE.Group {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    const half = 1.12;
    shape.moveTo(-half, -half);
    shape.lineTo(half, -half);
    shape.lineTo(half, half);
    shape.lineTo(-half, half);
    shape.closePath();

    for (const hx of [-0.56, 0.56]) {
      for (const hy of [-0.56, 0.56]) {
        const hole = new THREE.Path();
        hole.absarc(hx, hy, 0.31, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }

    const slabGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 16,
    });
    slabGeo.rotateX(Math.PI / 2);
    slabGeo.translate(0, 0.08, 0);

    const mat = this.createPastaShader("#5b84c7", "#a5c8ff");
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(slabGeo, mat);
      m.position.y = [-0.74, 0, 0.74][i];
      m.rotation.y = i * 0.22;
      g.add(m);
    }
    return g;
  }

  private buildUniformCore(): THREE.Group {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.BoxGeometry(2.44, 2.44, 2.44),
      new THREE.MeshStandardMaterial({
        color: "#6ea4e0",
        emissive: "#234a82",
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        roughness: 0.18,
      }),
    );
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.95, 3),
      this.createPastaShader("#8ec0f7", "#d8ecff"),
    );
    g.add(inner, outer);
    return g;
  }

  private ensureCubeProbe(renderer: THREE.WebGLRenderer): void {
    if (!this.cubeRenderTarget || !this.cubeCamera) {
      const res = this.isSoftware ? 64 : 128;
      this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(res, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        type: THREE.HalfFloatType,
      });
      this.cubeCamera = new THREE.CubeCamera(0.15, 2500, this.cubeRenderTarget);
    }
    if (!this.cubePmremGen) {
      this.cubePmremGen = new THREE.PMREMGenerator(renderer);
      this.cubePmremGen.compileCubemapShader();
    }
  }

  private buildArcDistances(
    pts: readonly THREE.Vector3[],
    outCum: number[],
    setTotal: (tot: number) => void,
  ): void {
    outCum.length = 0;
    let total = 0;
    outCum.push(0);
    for (let i = 0; i < pts.length; i++) {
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
    for (let i = 0; i < n; i++) {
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

  invalidateCubeProbe(): void {
    this.capturedScenarioKey = null;
  }

  private resetFleetBattleState(): void {
    const f = this.fleetHandle;
    let hadNear = false;
    for (let i = 0; i < this.nearHitAt.length; i++) {
      if (this.nearHitAt[i] >= 0) {
        hadNear = true;
        this.nearHitAt[i] = -1;
        const pos = f.nearBasePositions[i];
        const sc = f.nearScales[i];
        this.tmpDummy.position.copy(pos);
        this.tmpDummy.rotation.copy(f.shipEuler);
        this.tmpDummy.scale.setScalar(sc);
        this.tmpDummy.updateMatrix();
        f.fleetHulls.setMatrixAt(i, this.tmpDummy.matrix);
        f.fleetRads.setMatrixAt(i, this.tmpDummy.matrix);

        this.tmpDummy.position.set(
          pos.x + f.aftOffset.x * sc,
          pos.y + f.aftOffset.y * sc,
          pos.z + f.aftOffset.z * sc,
        );
        this.tmpDummy.rotation.copy(f.shipEuler);
        this.tmpDummy.scale.setScalar(sc);
        this.tmpDummy.updateMatrix();
        f.fleetPlumes.setMatrixAt(i, this.tmpDummy.matrix);
      }
    }
    if (hadNear) {
      f.fleetHulls.instanceMatrix.needsUpdate = true;
      f.fleetRads.instanceMatrix.needsUpdate = true;
      f.fleetPlumes.instanceMatrix.needsUpdate = true;
    }

    let hadFar = false;
    const posAttr = f.farDrives.geometry.getAttribute("position") as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colAttr = f.farDrives.geometry.getAttribute("color") as THREE.BufferAttribute;
    const colArr = colAttr.array as Float32Array;
    for (let j = 0; j < this.farHitAt.length; j++) {
      if (this.farHitAt[j] >= 0) {
        hadFar = true;
        this.farHitAt[j] = -1;
        const bp = f.farBasePositions[j];
        const sc = f.farScales[j];
        this.tmpDummy.position.copy(bp);
        this.tmpDummy.rotation.copy(f.shipEuler);
        this.tmpDummy.scale.setScalar(sc);
        this.tmpDummy.updateMatrix();
        f.farHulls.setMatrixAt(j, this.tmpDummy.matrix);

        posArr[3 * j] = bp.x + f.farAftOffset.x * sc;
        posArr[3 * j + 1] = bp.y + f.farAftOffset.y * sc;
        posArr[3 * j + 2] = bp.z + f.farAftOffset.z * sc;
        colArr[3 * j] = f.farBaseColors[3 * j];
        colArr[3 * j + 1] = f.farBaseColors[3 * j + 1];
        colArr[3 * j + 2] = f.farBaseColors[3 * j + 2];
      }
    }
    if (hadFar) {
      f.farHulls.instanceMatrix.needsUpdate = true;
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    for (let h = 0; h < f.heroGroups.length; h++) {
      this.heroHitAt[h] = -1;
      const base = f.heroBaseTransforms[h];
      f.heroGroups[h].position.copy(base.pos);
      f.heroGroups[h].rotation.copy(base.rot);
      for (const plume of f.heroPlumes[h] ?? []) {
        plume.visible = true;
      }
    }
    for (const bs of this.breachSlots) bs.hitTime = -1;
    this.breachWriteCursor = 0;
    this.lastBreachSpawnTime = -1;
    this.lastBattleSpeedNorm = -1;
  }

  onEnter(ctx: EngineContext, _state: ObservatoryState): void {
    this.ensureCubeProbe(ctx.renderer);
    this.capturedScenarioKey = null;
    this.cubeFrameCounter = 0;
    this.ribbonCount = 0;
    this.ribbonGeo.setDrawRange(0, 0);
    this.resetFleetBattleState();
  }

  onExit(_ctx: EngineContext): void {
    // Keep cubeRenderTarget allocated across act exits to avoid WebGLCubeUVMaps PMREM leaks
    this.capturedScenarioKey = null;
  }

  private pushRibbonPoint(pos: THREE.Vector3, camPos: THREE.Vector3, width = 0.088): void {
    const cap = this.ribbonCapacity;
    if (this.ribbonCount > 0) {
      const prevIdx = (this.ribbonWriteIdx - 1 + cap) % cap;
      if (this.ribbonTrailPts[prevIdx].distanceToSquared(pos) < 0.008) return;
    }
    this.ribbonTrailPts[this.ribbonWriteIdx].copy(pos);
    this.ribbonWriteIdx = (this.ribbonWriteIdx + 1) % cap;
    if (this.ribbonCount < cap) this.ribbonCount++;

    if (this.ribbonCount < 2) {
      this.ribbonGeo.setDrawRange(0, 0);
      return;
    }
    const oldest = (this.ribbonWriteIdx - this.ribbonCount + cap) % cap;
    for (let k = 0; k < this.ribbonCount; k++) {
      const idx = (oldest + k) % cap;
      const nextIdx = (oldest + Math.min(this.ribbonCount - 1, k + 1)) % cap;
      const prevIdx = (oldest + Math.max(0, k - 1)) % cap;
      const p = this.ribbonTrailPts[idx];
      this.tmpNextPos.copy(this.ribbonTrailPts[nextIdx]).sub(this.ribbonTrailPts[prevIdx]);
      if (this.tmpNextPos.lengthSq() < 1e-6) this.tmpNextPos.set(1, 0, 0);
      this.tmpNextPos.normalize();
      // Camera-facing ribbon cross product so ionized contrail never goes edge-on
      this.tmpReflectPos.copy(camPos).sub(p);
      this.tmpReflectPos.cross(this.tmpNextPos);
      if (this.tmpReflectPos.lengthSq() < 1e-6) {
        this.tmpReflectPos.set(-this.tmpNextPos.z, 0.25, this.tmpNextPos.x);
      }
      this.tmpReflectPos.normalize();

      const ageFrac = k / Math.max(1, this.ribbonCount - 1);
      const halfW = width * (0.22 + 0.78 * ageFrac);
      const vBase = k * 6;
      this.ribbonPosArr[vBase] = p.x + this.tmpReflectPos.x * halfW;
      this.ribbonPosArr[vBase + 1] = p.y + this.tmpReflectPos.y * halfW;
      this.ribbonPosArr[vBase + 2] = p.z + this.tmpReflectPos.z * halfW;
      this.ribbonPosArr[vBase + 3] = p.x - this.tmpReflectPos.x * halfW;
      this.ribbonPosArr[vBase + 4] = p.y - this.tmpReflectPos.y * halfW;
      this.ribbonPosArr[vBase + 5] = p.z - this.tmpReflectPos.z * halfW;

      const bright = ageFrac * ageFrac;
      this.ribbonColArr[vBase] = 0.32 * bright;
      this.ribbonColArr[vBase + 1] = 0.85 * bright;
      this.ribbonColArr[vBase + 2] = 1.32 * bright;
      this.ribbonColArr[vBase + 3] = 0.32 * bright;
      this.ribbonColArr[vBase + 4] = 0.85 * bright;
      this.ribbonColArr[vBase + 5] = 1.32 * bright;
    }
    this.ribbonGeo.attributes.position.needsUpdate = true;
    this.ribbonGeo.attributes.color.needsUpdate = true;
    this.ribbonGeo.setDrawRange(0, (this.ribbonCount - 1) * 6);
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

    this.exteriorGroup.visible = view === "exterior";
    this.pastaGroup.visible = view === "pasta";
    for (const sm of this.pastaShaders) {
      sm.uniforms.uTime.value = elapsed;
    }

    if (view === "exterior") {
      const isSword = scenario === "swordholder";
      const isBattle = scenario === "battle";
      this.fleetGroup.visible = !isSword;
      this.jupiterLimb.visible = !isSword;
      this.distantSaturn.visible = !isSword;
      this.jupiterOrbitArc.visible = !isSword;
      for (const gm of this.jupiterMoonEntries) gm.mesh.visible = !isSword;
      this.swordholderGroup.visible = isSword;

      if (!isSword) {
        this.jupiterLimb.rotation.y += dt * 0.015;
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
        // Prominent hero strong-interaction probe tearing across the entire 100×20 Doomsday fleet wall
        this.dropletGroup.scale.setScalar(0.86);
        const speedNorm = (elapsed * 0.11 + 0.035) % 1;
        if (this.lastBattleSpeedNorm > 0.7 && speedNorm < 0.25) {
          this.resetFleetBattleState();
        }
        this.lastBattleSpeedNorm = speedNorm;

        this.sampleArcPath(
          this.attackWaypoints,
          this.attackCumDist,
          this.attackTotalDist,
          speedNorm,
          this.tmpDropletPos,
          this.tmpDir,
        );
        this.dropletGroup.position.copy(this.tmpDropletPos);
        this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpDir);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        this.ribbonMesh.visible = true;
        this.pushRibbonPoint(this.tmpDropletPos, this.tmpCamPos, 0.088);

        const spawnBreachAt = (pos: THREE.Vector3, force = false) => {
          if (!force && elapsed - this.lastBreachSpawnTime < 0.18) return;
          if (force && elapsed - this.lastBreachSpawnTime < 0.09) return;
          this.lastBreachSpawnTime = elapsed;
          const slot = this.breachSlots[this.breachWriteCursor];
          this.breachWriteCursor = (this.breachWriteCursor + 1) % this.breachSlots.length;
          slot.pos.copy(pos);
          slot.hitTime = elapsed;
        };

        // Sweep proximity kill zone (destroys hero dreadnoughts, showcase dreadnoughts & 100×20 wall cells)
        const fh = this.fleetHandle;
        const dxPos = this.tmpDropletPos.x;
        const dyPos = this.tmpDropletPos.y;
        const dzPos = this.tmpDropletPos.z;
        const heroKillSq = 1.65;
        for (let h = 0; h < fh.heroGroups.length; h++) {
          const base = fh.heroBaseTransforms[h];
          const d2 =
            (base.pos.x - dxPos) ** 2 + (base.pos.y - dyPos) ** 2 + (base.pos.z - dzPos) ** 2;
          if (this.heroHitAt[h] < 0 && d2 < heroKillSq) {
            this.heroHitAt[h] = elapsed;
            spawnBreachAt(base.pos, true);
            for (const plume of fh.heroPlumes[h] ?? []) {
              plume.visible = false;
            }
          }
          const hAge = this.heroHitAt[h] >= 0 ? elapsed - this.heroHitAt[h] : -1;
          if (hAge >= 0) {
            const drift = Math.min(2.2, hAge * 0.16);
            const sign = h === 0 ? 1 : -1;
            fh.heroGroups[h].position.set(
              base.pos.x + sign * drift * 0.45,
              base.pos.y - drift * 0.25,
              base.pos.z - drift * 0.35,
            );
            fh.heroGroups[h].rotation.set(
              base.rot.x + drift * 0.38 * sign,
              base.rot.y + drift * 0.22,
              base.rot.z - drift * 0.42 * sign,
            );
          }
        }

        const nearKillSq = 1.35;
        let nearDirty = false;
        for (let i = 0; i < fh.nearBasePositions.length; i++) {
          const bp = fh.nearBasePositions[i];
          if (this.nearHitAt[i] < 0) {
            const d2 = (bp.x - dxPos) ** 2 + (bp.y - dyPos) ** 2 + (bp.z - dzPos) ** 2;
            if (d2 < nearKillSq) {
              this.nearHitAt[i] = elapsed;
              spawnBreachAt(bp, i % 9 === 0);
            }
          }
          if (this.nearHitAt[i] >= 0) {
            nearDirty = true;
            const age = Math.min(4.0, elapsed - this.nearHitAt[i]);
            const sc = fh.nearScales[i];
            const spinDir = i % 2 === 0 ? 1 : -1;
            this.tmpDummy.position.set(
              bp.x + Math.sin(i * 1.7) * age * 0.08,
              bp.y - age * 0.06,
              bp.z - age * 0.07,
            );
            this.tmpDummy.rotation.set(
              fh.shipEuler.x + age * 0.55 * spinDir,
              fh.shipEuler.y + age * 0.35,
              fh.shipEuler.z - age * 0.48 * spinDir,
            );
            this.tmpDummy.scale.setScalar(sc);
            this.tmpDummy.updateMatrix();
            fh.fleetHulls.setMatrixAt(i, this.tmpDummy.matrix);
            fh.fleetRads.setMatrixAt(i, this.tmpDummy.matrix);

            // Extinguish fusion drive plume on crippled hull
            this.tmpDummy.scale.setScalar(0.0001);
            this.tmpDummy.updateMatrix();
            fh.fleetPlumes.setMatrixAt(i, this.tmpDummy.matrix);
          }
        }
        if (nearDirty) {
          fh.fleetHulls.instanceMatrix.needsUpdate = true;
          fh.fleetRads.instanceMatrix.needsUpdate = true;
          fh.fleetPlumes.instanceMatrix.needsUpdate = true;
        }

        const farKillSq = 2.56;
        let farDirty = false;
        const farPosAttr = fh.farDrives.geometry.getAttribute("position") as THREE.BufferAttribute;
        const farPosArr = farPosAttr.array as Float32Array;
        const farColAttr = fh.farDrives.geometry.getAttribute("color") as THREE.BufferAttribute;
        const farColArr = farColAttr.array as Float32Array;
        for (let j = 0; j < fh.farBasePositions.length; j++) {
          const bp = fh.farBasePositions[j];
          if (this.farHitAt[j] < 0) {
            const d2 = (bp.x - dxPos) ** 2 + (bp.y - dyPos) ** 2 + (bp.z - dzPos) ** 2;
            if (d2 < farKillSq) {
              this.farHitAt[j] = elapsed;
              spawnBreachAt(bp, j % 28 === 0);
            }
          }
          if (this.farHitAt[j] >= 0) {
            farDirty = true;
            const age = elapsed - this.farHitAt[j];
            const clampedAge = Math.min(4.0, age);
            const sc = fh.farScales[j];
            const spinDir = j % 2 === 0 ? 1 : -1;
            const driftX = bp.x + Math.sin(j * 2.1) * clampedAge * 0.06;
            const driftY = bp.y - clampedAge * 0.05;
            const driftZ = bp.z - clampedAge * 0.06;
            this.tmpDummy.position.set(driftX, driftY, driftZ);
            this.tmpDummy.rotation.set(
              fh.shipEuler.x + clampedAge * 0.72 * spinDir,
              fh.shipEuler.y + clampedAge * 0.44,
              fh.shipEuler.z - clampedAge * 0.62 * spinDir,
            );
            this.tmpDummy.scale.setScalar(sc * 0.92);
            this.tmpDummy.updateMatrix();
            fh.farHulls.setMatrixAt(j, this.tmpDummy.matrix);

            farPosArr[3 * j] = driftX;
            farPosArr[3 * j + 1] = driftY;
            farPosArr[3 * j + 2] = driftZ;

            // Flash hot amber breach -> extinguish dead engine
            if (age < 0.7) {
              const hot = 1 - age / 0.7;
              farColArr[3 * j] = 2.0 * hot;
              farColArr[3 * j + 1] = 0.85 * hot;
              farColArr[3 * j + 2] = 0.22 * hot;
            } else {
              farColArr[3 * j] = 0;
              farColArr[3 * j + 1] = 0;
              farColArr[3 * j + 2] = 0;
            }
          }
        }
        if (farDirty) {
          fh.farHulls.instanceMatrix.needsUpdate = true;
          farPosAttr.needsUpdate = true;
          farColAttr.needsUpdate = true;
        }

        // Only intact/undestroyed warships fire interceptors and laser lances (zero zombie fire!)
        const activeFireSources: THREE.Vector3[] = [];
        for (let h = 0; h < fh.heroGroups.length; h++) {
          if (this.heroHitAt[h] < 0) activeFireSources.push(this.shipAnchors[h]);
        }
        for (let aIdx = 0; aIdx < this.shipAnchorNearIndices.length; aIdx++) {
          const nearIdx = this.shipAnchorNearIndices[aIdx];
          if (this.nearHitAt[nearIdx] >= 0) continue;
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
          const age = slot && slot.hitTime >= 0 ? elapsed - slot.hitTime : 99;
          if (age >= 0 && age < 1.65) {
            const p = age / 1.65;
            det.root.visible = true;
            det.root.position.copy(slot.pos);

            const pinch = Math.exp(-p * 8.5);
            det.flashCore.visible = p < 0.30;
            det.flashCore.scale.setScalar(0.08 + p * 0.24);
            det.flashMat.opacity = 0.34 * pinch;

            const jetLen = 0.34 + p * 1.95;
            const jetRad = 0.38 + p * 0.54;
            det.jetA.scale.set(jetRad, jetLen, jetRad);
            det.jetB.scale.set(jetRad * 0.85, jetLen * 0.82, jetRad * 0.85);
            det.jetMat.uniforms.uProgress.value = p;
            det.jetMat.uniforms.uOpacity.value = 0.48 * Math.sin(Math.pow(p, 0.55) * Math.PI);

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

            for (let s = 0; s < det.sparkDirs.length / 3; s++) {
              det.sparkPos[3 * s] = det.sparkDirs[3 * s] * p;
              det.sparkPos[3 * s + 1] = det.sparkDirs[3 * s + 1] * p;
              det.sparkPos[3 * s + 2] = det.sparkDirs[3 * s + 2] * p;
            }
            det.sparks.geometry.attributes.position.needsUpdate = true;
            det.sparkMat.opacity = 0.78 * (1 - p * 0.82);
          } else {
            det.root.visible = false;
          }
        }
        this.breachLight.intensity = peakLightIntensity;
        this.breachLight2.intensity = Math.min(1.5, peakLightIntensity2 * 0.75);

        // Pulsed HDR dreadnought laser lances + 4 deflected specular ricochets off Droplet mirror
        const beamPulse = Math.max(0, Math.sin(elapsed * 4.4));
        if (beamPulse > 0.22 && liveAnchLen >= 2) {
          this.battleBeams.visible = true;
          this.battleBeamMat.opacity = 0.28 + 0.30 * beamPulse;
          for (let b = 0; b < 4; b++) {
            const shipIdx = (Math.floor(elapsed * 1.8) + b * 3) % liveAnchLen;
            const src = activeFireSources[shipIdx];
            // Incident beam: dreadnought -> droplet nose
            this.tmpNextPos.copy(this.tmpDropletPos).sub(src);
            const incLen = Math.max(0.05, this.tmpNextPos.length());
            this.tmpNextPos.divideScalar(incLen);
            this.tmpBeamMid.copy(src).lerp(this.tmpDropletPos, 0.5);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisY, this.tmpNextPos);
            this.tmpDummy.position.copy(this.tmpBeamMid);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
            this.tmpDummy.scale.set(1, incLen, 1);
            this.tmpDummy.updateMatrix();
            this.battleBeams.setMatrixAt(b * 2, this.tmpDummy.matrix);

            // Specular ricochet beam glancing off droplet curvature
            this.tmpReflectPos
              .copy(this.tmpNextPos)
              .addScaledVector(this.tmpDir, -1.35)
              .setY(this.tmpNextPos.y + (b % 2 === 0 ? 0.55 : -0.48))
              .normalize();
            const ricLen = 2.6;
            this.tmpBeamMid
              .copy(this.tmpDropletPos)
              .addScaledVector(this.tmpReflectPos, ricLen * 0.5);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisY, this.tmpReflectPos);
            this.tmpDummy.position.copy(this.tmpBeamMid);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
            this.tmpDummy.scale.set(0.75, ricLen, 0.75);
            this.tmpDummy.updateMatrix();
            this.battleBeams.setMatrixAt(b * 2 + 1, this.tmpDummy.matrix);
          }
          this.battleBeams.instanceMatrix.needsUpdate = true;
        } else {
          this.battleBeams.visible = false;
        }
      } else if (isSword && this.swordWaypoints.length >= 2) {
        if (this.lastBattleSpeedNorm >= 0) this.resetFleetBattleState();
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
        this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpDir);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        this.ribbonMesh.visible = true;
        this.pushRibbonPoint(this.tmpDropletPos, this.tmpCamPos, 0.075);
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
              det.flashCore.scale.setScalar(0.12 + p * 0.38);
              det.flashMat.opacity = 0.34 * Math.exp(-p * 9.5);

              const jetLen = 0.32 + p * 2.0;
              const jetRad = 0.46 + p * 0.65;
              det.jetA.scale.set(jetRad, jetLen, jetRad);
              det.jetB.scale.set(jetRad * 0.85, jetLen * 0.8, jetRad * 0.85);
              det.jetMat.uniforms.uProgress.value = p;
              det.jetMat.uniforms.uOpacity.value = 0.48 * Math.sin(Math.pow(p, 0.55) * Math.PI);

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
      } else {
        if (this.lastBattleSpeedNorm >= 0) this.resetFleetBattleState();
        this.dropletGroup.scale.setScalar(1.0);
        this.dropletGroup.position.set(0, Math.sin(elapsed * 1.1) * 0.04, 0);
        this.dropletGroup.rotation.set(0, elapsed * 0.28, 0);
        this.dropletTail.visible = false;
        this.ribbonMesh.visible = false;
        this.interceptorMesh.visible = false;
        this.battleBeams.visible = false;
        this.breachLight.intensity = 0;
        this.breachLight2.intensity = 0;
        for (const det of this.detonations) det.root.visible = false;
      }

      // Live PMREM chrome reflection update (on scenario entry + periodically during live explosions)
      this.cubeFrameCounter++;
      const refreshStride = this.isSoftware ? 28 : 8;
      const shouldCapture =
        this.capturedScenarioKey !== scenario ||
        (isBattle && this.cubeFrameCounter % refreshStride === 0);
      if (shouldCapture && this.cubeCamera && this.cubeRenderTarget && this.cubePmremGen) {
        this.capturedScenarioKey = scenario;
        const wasTailVisible = this.dropletTail.visible;
        const wasRibbonVisible = this.ribbonMesh.visible;
        this.dropletMesh.visible = false;
        if (this.dropletHeroRoot) this.dropletHeroRoot.visible = false;
        if (this.dropletRimHeroRoot) this.dropletRimHeroRoot.visible = false;
        this.dropletRimMesh.visible = false;
        this.dropletTail.visible = false;
        this.ribbonMesh.visible = false;
        this.cubeCamera.position.copy(this.dropletGroup.position);
        this.cubeCamera.update(ctx.renderer, ctx.scene);
        const nextPmrem = this.cubePmremGen.fromCubemap(this.cubeRenderTarget.texture);
        this.cubePmremTarget?.dispose();
        this.cubePmremTarget = nextPmrem;
        this.dropletMat.envMap = nextPmrem.texture;
        if (this.dropletHeroRoot) {
          this.dropletHeroRoot.visible = true;
          this.dropletMesh.visible = false;
        } else {
          this.dropletMesh.visible = true;
        }
        if (this.dropletRimHeroRoot) {
          this.dropletRimHeroRoot.visible = true;
          this.dropletRimMesh.visible = false;
        } else {
          this.dropletRimMesh.visible = true;
        }
        this.dropletTail.visible = wasTailVisible;
        this.ribbonMesh.visible = wasRibbonVisible;
      }

      if (isBattle) {
        const fleetScr = ctx.projectToScreen(this.tmpLeadPos.set(0.6, 1.35, -3.9));
        labelsOut.push({
          id: "droplet-fleet",
          text: ui.sceneLabels.doomsdayFleet,
          x: fleetScr.x,
          y: fleetScr.y,
          visible: fleetScr.visible,
          accent: true,
        });
        const jupScr = ctx.projectToScreen(this.tmpLeadPos.set(7.5, -0.4, -19.0));
        labelsOut.push({
          id: "droplet-jupiter",
          text: ui.solarBodyNames.jupiter,
          x: jupScr.x,
          y: jupScr.y,
          visible: jupScr.visible,
        });
        const satScr = ctx.projectToScreen(this.distantSaturn.position);
        labelsOut.push({
          id: "droplet-saturn",
          text: ui.solarBodyNames.saturn,
          x: satScr.x,
          y: satScr.y,
          visible: satScr.visible,
        });
        for (const gm of this.jupiterMoonEntries) {
          if (gm.id === "io" || gm.id === "europa") {
            const scrM = ctx.projectToScreen(gm.mesh.position);
            labelsOut.push({
              id: `droplet-${gm.id}`,
              text: ui.solarBodyNames[gm.id],
              x: scrM.x,
              y: scrM.y,
              visible: scrM.visible,
            });
          }
        }
      } else if (isSword) {
        const earthScr = ctx.projectToScreen(this.tmpLeadPos.set(1.2, -1.0, -5.8));
        labelsOut.push({
          id: "droplet-earth",
          text: ui.solarBodyNames.earth,
          x: earthScr.x,
          y: earthScr.y,
          visible: earthScr.visible,
        });
        const moonScr = ctx.projectToScreen(this.swordMoonMesh.position);
        labelsOut.push({
          id: "droplet-moon",
          text: ui.solarBodyNames.moon,
          x: moonScr.x,
          y: moonScr.y,
          visible: moonScr.visible,
        });
      }
      const sunScr = ctx.projectToScreen(this.distantSun.position);
      labelsOut.push({
        id: "droplet-sun",
        text: ui.solarBodyNames.sun,
        x: sunScr.x,
        y: sunScr.y,
        visible: sunScr.visible,
      });
    } else {
      const st = evaluateNuclearPasta(state.pastaLogDensity);
      if (st.phase !== this.lastPhase) {
        for (const [k, g] of Object.entries(this.pastaMeshes)) {
          g.visible = k === st.phase;
        }
        this.lastPhase = st.phase;
      }
      this.pastaGroup.rotation.y += dt * 0.2;
      this.pastaGroup.rotation.x = 0.22;
      this.neutronGas.rotation.y = -elapsed * 0.12;
    }
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    this.cubePmremTarget?.dispose();
    this.cubePmremTarget = null;
    this.cubePmremGen?.dispose();
    this.cubePmremGen = null;
    this.cubeRenderTarget?.dispose();
    this.cubeRenderTarget = null;
    ctx.disposeTree(this.group);
  }
}
