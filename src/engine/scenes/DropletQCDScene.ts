/**
 * Act 04 — Strong-Interaction Droplet (analytical ray-traced liquid-chrome mirror shader),
 * Industrial PBR Stellar-Class Dreadnought Fleet, Doomsday Interceptors, and QCD Nuclear Pasta.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { hashIndex } from "../../domain/random";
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
    near: 0.15,
    far: 900,
    minDistance: 0.22,
    maxDistance: 60,
  };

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
  private wakeCapacity = 48;
  private wakeTrailPts: THREE.Vector3[] = [];
  private wakePosArr: Float32Array;
  private wakeColArr: Float32Array;
  private wakeGeo: THREE.BufferGeometry;
  private wakePoints: THREE.Points;
  private wakeWriteIdx = 0;
  private wakeCount = 0;
  private tmpWakeOrigin = new THREE.Vector3();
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
  private jupiterOrbitArc: THREE.Line;
  private swordMoonMesh: THREE.Mesh;
  private fleetGroup: THREE.Group;
  private fleetHandle: DoomsdayFleetHandle;
  private nearHitAt: Float32Array;
  private farHitAt: Float32Array;
  private heroHitAt: Float32Array;
  private breachSlots: { pos: THREE.Vector3; normal: THREE.Vector3; hitTime: number }[] = [];
  private breachWriteCursor = 0;
  private lastBreachSpawnTime = -1;
  private lastBattleSpeedNorm = -1;
  private battleSeconds = 0;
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
    shockRing: THREE.Mesh;
    shockRingMat: THREE.ShaderMaterial;
    sparks: THREE.Points;
    sparkMat: THREE.PointsMaterial;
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
  private tmpDir = new THREE.Vector3(1, 0, 0);
  private tmpQuat = new THREE.Quaternion();
  private tmpAxisX = new THREE.Vector3(1, 0, 0);
  private tmpAftVec = new THREE.Vector3();
  private tmpDummy = new THREE.Object3D();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    const canvas = ctx.renderer.domElement;
    this.canvasEl = canvas;
    if (canvas.clientWidth < canvas.clientHeight) this.camera.fov = 72;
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

    this.jupTex = assets.loadImageTexture("./textures/jupiter.jpg");
    this.earthTex = assets.loadImageTexture("./textures/earth.webp");

    this.dropletMat = new THREE.ShaderMaterial({
      vertexShader: DROPLET_MIRROR_VERTEX,
      fragmentShader: DROPLET_MIRROR_FRAGMENT,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(-60, 45, 35).normalize() },
        uPlanetPos: { value: new THREE.Vector3(5.8, -9.6, -19.2) },
        uPlanetRadius: { value: 10.5 },
        uPlanetMap: { value: this.jupTex },
        uHasPlanetMap: { value: 0 },
        uIsEarth: { value: 0 },
        uMilkyWayMap: { value: this.milkyWayTex },
        uHasMilkyWayMap: { value: this.milkyWayTex.image ? 1 : 0 },
        uIsBattle: { value: 1 },
        uBreachGlow: { value: 0 },
        uTime: ctx.uGlobalTime,
      },
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, this.dropletMat);

    // Tapered volumetric plasma wake snugged cleanly to the aft hull tip (DoubleSide = zero aft-angle clip)
    this.dropletTail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.003, 0.62, 24, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(0.48, 1.05, 1.45) },
          uOpacity: { value: 0.14 },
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
    for (let i = 0; i < this.wakeCapacity; i++) {
      this.wakeTrailPts.push(new THREE.Vector3());
    }
    this.wakePosArr = new Float32Array(this.wakeCapacity * 3);
    this.wakeColArr = new Float32Array(this.wakeCapacity * 3);
    this.wakeGeo = new THREE.BufferGeometry();
    this.wakeGeo.setAttribute("position", new THREE.BufferAttribute(this.wakePosArr, 3));
    this.wakeGeo.setAttribute("color", new THREE.BufferAttribute(this.wakeColArr, 3));
    this.wakeGeo.setDrawRange(0, 0);
    this.wakePoints = new THREE.Points(
      this.wakeGeo,
      new THREE.PointsMaterial({
        size: 0.088,
        map: assets.coronaTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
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
          uSunWorldPos: { value: new THREE.Vector3(-60, 45, 35) },
          uSunRadius: { value: 0 },
          uShadowMoonPos: { value: new THREE.Vector3() },
          uShadowMoonRadius: { value: 0 },
          uTime: ctx.uGlobalTime,
          uPlanetKind: { value: 2 },
        },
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

    // Removed miniature floating Saturn sticker above Jupiter so the Jovian limb horizon stays monumental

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

    const heroClasses: readonly { url: string; extent: number; plumeX: number; plumeY: number }[] = [
      { url: "./models/natural_selection_cruiser.glb", extent: 2.15, plumeX: -1.16, plumeY: 0.068 },
      { url: "./models/asian_fleet_ring_carrier.glb", extent: 2.25, plumeX: -1.18, plumeY: 0.092 },
      { url: "./models/gravity_gw_frigate.glb", extent: 1.92, plumeX: -0.96, plumeY: 0.055 },
      { url: "./models/dreadnought_hero.glb", extent: 2.05, plumeX: -1.285, plumeY: 0.101 },
    ];
    const heroExpectedCount = Math.min(builtFleet.heroGroups.length, heroClasses.length);
    for (let h = 0; h < heroExpectedCount; h++) {
      const cls = heroClasses[h];
      void assets.loadNormalizedGLB(cls.url, cls.extent).then((loaded) => {
        if (!loaded || this.disposed) return;
        const hg = builtFleet.heroGroups[h];
        const plumeSet = new Set<THREE.Object3D>(builtFleet.heroPlumes[h] ?? []);
        for (const ch of hg.children) {
          if (!plumeSet.has(ch)) {
            ch.visible = false;
          }
        }
        for (const plume of plumeSet) {
          plume.position.set(cls.plumeX, Math.sign(plume.position.y) * cls.plumeY, Math.sign(plume.position.z) * cls.plumeY);
        }
        const shipClone = loaded.clone();
        shipClone.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          const clampMat = (m: THREE.Material): THREE.Material => {
            if (m instanceof THREE.MeshStandardMaterial) {
              const cloned = m.clone();
              cloned.emissiveIntensity = Math.min(cloned.emissiveIntensity, 0.85);
              cloned.roughness = Math.max(cloned.roughness, 0.32);
              return cloned;
            }
            return m;
          };
          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(clampMat)
            : clampMat(mesh.material);
        });
        hg.add(shipClone);

        // Hot-swap the 180 near parade-matrix hulls with the real Cycles-baked Blender PBR dreadnought hull (0 KB extra bundle!)
        if (h === 3) {
          loaded.updateMatrixWorld(true);
          let bestMesh: THREE.Mesh | null = null;
          let bestVerts = 0;
          loaded.traverse((child) => {
            const m = child as THREE.Mesh;
            if (!m.isMesh) return;
            const cnt = m.geometry.attributes.position?.count ?? 0;
            if (cnt > bestVerts) {
              bestVerts = cnt;
              bestMesh = m;
            }
          });
          if (bestMesh) {
            const srcMesh = bestMesh as THREE.Mesh;
            const instGeo = srcMesh.geometry.clone();
            instGeo.applyMatrix4(srcMesh.matrixWorld);
            // Scale from hero extent (2.05) down to parade formation warship length (~0.66 units)
            instGeo.scale(0.32, 0.32, 0.32);
            instGeo.computeBoundingSphere();
            const rawMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
            let instMat: THREE.Material = rawMat;
            if (rawMat instanceof THREE.MeshStandardMaterial) {
              const clonedMat = rawMat.clone();
              clonedMat.emissiveIntensity = Math.min(clonedMat.emissiveIntensity, 0.65);
              clonedMat.roughness = Math.max(clonedMat.roughness, 0.36);
              clonedMat.envMapIntensity = Math.max(clonedMat.envMapIntensity, 0.95);
              instMat = clonedMat;
            }
            const oldGeo = builtFleet.fleetHulls.geometry;
            builtFleet.fleetHulls.geometry = instGeo;
            builtFleet.fleetHulls.material = instMat;
            builtFleet.fleetHulls.computeBoundingSphere();
            oldGeo.dispose();
          }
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
          uDayMap: { value: this.earthTex },
          uCloudMap: { value: assets.earthCloudsTex },
          uCityLightsMap: { value: assets.earthCityLightsTex },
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
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.35, 1.75, 1.05),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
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
    this.exteriorGroup.add(this.breachLight, this.breachLight2);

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
          uCoreColor: { value: new THREE.Color(0.85, 1.45, 1.95) },
          uOuterColor: { value: new THREE.Color(1.18, 0.54, 0.16) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const fireball = new THREE.Mesh(fireballGeo, fireballMat);

      const shockRingMat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_RING_VERTEX,
        fragmentShader: SHOCK_RING_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.72, 1.25, 1.65) },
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
          float axial = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.62, vUv.y);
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

    const sunRim = new THREE.DirectionalLight("#fff3dc", 2.35);
    sunRim.position.set(-60, 45, 35);
    const orbitStarFill = new THREE.DirectionalLight("#dce5f2", 1.12);
    orbitStarFill.position.set(45, -18, -35);
    const jupiterBounce = new THREE.PointLight("#d99a62", 3.1, 38);
    jupiterBounce.position.set(5.5, -6.8, -11.5);
    this.exteriorGroup.add(sunRim, orbitStarFill, jupiterBounce);

    this.pasta = createNuclearPastaModule(assets);
    this.group.add(this.exteriorGroup, this.pasta.group);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: true,
      ambientIntensity: 0.12,
      keyIntensity: 0,
      environmentIntensity: 0.60,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.18,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  private spawnBreachAt(pos: THREE.Vector3, elapsed: number, force = false): void {
    if (!force && elapsed - this.lastBreachSpawnTime < 0.18) return;
    if (force && elapsed - this.lastBreachSpawnTime < 0.09) return;
    this.lastBreachSpawnTime = elapsed;
    const slot = this.breachSlots[this.breachWriteCursor];
    this.breachWriteCursor = (this.breachWriteCursor + 1) % this.breachSlots.length;
    slot.pos.copy(pos);
    slot.normal.copy(this.tmpDir).normalize();
    slot.hitTime = elapsed;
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

  private resetFleetBattleState(): void {
    this.battleSeconds = 0;
    this.wakeCount = 0;
    this.wakeGeo.setDrawRange(0, 0);
    const f = this.fleetHandle;
    let hadNear = false;
    for (let i = 0; i < this.nearHitAt.length; i++) {
      if (this.nearHitAt[i] !== -1) {
        hadNear = true;
        this.nearHitAt[i] = -1;
        const pos = f.nearBasePositions[i];
        const sc = f.nearScales[i];
        this.tmpDummy.position.copy(pos);
        this.tmpDummy.rotation.copy(f.nearBaseRots[i] ?? f.shipEuler);
        this.tmpDummy.scale.setScalar(sc);
        this.tmpDummy.updateMatrix();
        f.fleetHulls.setMatrixAt(i, this.tmpDummy.matrix);
        this.tmpDummy.scale.setScalar(sc * 1.015);
        this.tmpDummy.updateMatrix();
        f.fleetRads.setMatrixAt(i, this.tmpDummy.matrix);

        const aft = this.tmpAftVec.set(-0.30, 0, 0).applyEuler(f.nearBaseRots[i] ?? f.shipEuler);
        this.tmpDummy.position.set(
          pos.x + aft.x * sc,
          pos.y + aft.y * sc,
          pos.z + aft.z * sc,
        );
        this.tmpDummy.rotation.copy(f.nearBaseRots[i] ?? f.shipEuler);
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
      if (this.farHitAt[j] !== -1) {
        hadFar = true;
        this.farHitAt[j] = -1;
        const bp = f.farBasePositions[j];
        const sc = f.farScales[j];
        const rot = f.farBaseRots[j] ?? f.shipEuler;
        this.tmpDummy.position.copy(bp);
        this.tmpDummy.rotation.copy(rot);
        this.tmpDummy.scale.setScalar(sc);
        this.tmpDummy.updateMatrix();
        f.farHulls.setMatrixAt(j, this.tmpDummy.matrix);

        const farAft = this.tmpAftVec.set(-0.15, 0, 0).applyEuler(rot);
        posArr[3 * j] = bp.x + farAft.x * sc;
        posArr[3 * j + 1] = bp.y + farAft.y * sc;
        posArr[3 * j + 2] = bp.z + farAft.z * sc;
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

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.lastScenario = state.dropletScenario;
    this.lastView = state.dropletView;
    this.wakeCount = 0;
    this.wakeGeo.setDrawRange(0, 0);
    this.resetFleetBattleState();
    if (state.dropletView === "pasta") {
      ctx.flyToPoint(new THREE.Vector3(0, 0, 0), 4.2);
    } else if (state.dropletView === "exterior" && state.dropletScenario === "inspect") {
      ctx.flyToPoint(new THREE.Vector3(0, 0, 0), 2.35);
    }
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

  private pushWakePoint(dropletPos: THREE.Vector3, dir: THREE.Vector3): void {
    const cap = this.wakeCapacity;
    const tailOffset = 0.775 * this.dropletGroup.scale.x + 0.02;
    this.tmpWakeOrigin.copy(dropletPos).addScaledVector(dir, -tailOffset);
    if (this.wakeCount === 0 || this.wakeTrailPts[(this.wakeWriteIdx - 1 + cap) % cap].distanceToSquared(this.tmpWakeOrigin) >= 0.003) {
      this.wakeTrailPts[this.wakeWriteIdx].copy(this.tmpWakeOrigin);
      this.wakeWriteIdx = (this.wakeWriteIdx + 1) % cap;
      if (this.wakeCount < cap) this.wakeCount++;
    }

    const oldest = (this.wakeWriteIdx - this.wakeCount + cap) % cap;
    for (let k = 0; k < this.wakeCount; k++) {
      const idx = (oldest + k) % cap;
      const p = this.wakeTrailPts[idx];
      this.wakePosArr[3 * k] = p.x;
      this.wakePosArr[3 * k + 1] = p.y;
      this.wakePosArr[3 * k + 2] = p.z;

      const distFade = Math.max(0, 1 - p.distanceTo(dropletPos) / 1.45);
      const ageFrac = (k + 1) / Math.max(1, this.wakeCount);
      const bright = distFade * ageFrac * ageFrac;
      this.wakeColArr[3 * k] = 0.35 * bright;
      this.wakeColArr[3 * k + 1] = 0.88 * bright;
      this.wakeColArr[3 * k + 2] = 1.35 * bright;
    }
    this.wakeGeo.attributes.position.needsUpdate = true;
    this.wakeGeo.attributes.color.needsUpdate = true;
    this.wakeGeo.setDrawRange(0, this.wakeCount);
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
      this.jupiterOrbitArc.visible = isBattle;
      for (const gm of this.jupiterMoonEntries) gm.mesh.visible = isBattle;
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
        // A slow broadside pass on entry, then accelerate through the phalanx.
        this.battleSeconds += dt;
        if (this.battleSeconds >= 14) this.resetFleetBattleState();
        const opening = this.attackCumDist[1] / this.attackTotalDist;
        const speedNorm = this.battleSeconds < 4
          ? opening * this.battleSeconds / 4
          : THREE.MathUtils.lerp(opening, 1, (this.battleSeconds - 4) / 10);
        this.dropletGroup.scale.setScalar(0.56 - 0.10 * THREE.MathUtils.smoothstep(this.battleSeconds, 4, 5));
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
        this.orientForwardX(this.tmpDir, this.tmpQuat);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.10;
        this.wakePoints.visible = true;
        this.pushWakePoint(this.tmpDropletPos, this.tmpDir);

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
            this.spawnBreachAt(base.pos, elapsed, true);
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
          if (this.nearHitAt[i] === -1) {
            const d2 = (bp.x - dxPos) ** 2 + (bp.y - dyPos) ** 2 + (bp.z - dzPos) ** 2;
            if (d2 < nearKillSq) {
              this.nearHitAt[i] = elapsed;
              this.spawnBreachAt(bp, elapsed, i % 9 === 0);
            }
          }
          if (this.nearHitAt[i] >= 0) {
            nearDirty = true;
            const rawAge = elapsed - this.nearHitAt[i];
            const age = Math.min(4.0, rawAge);
            const sc = fh.nearScales[i];
            const spinDir = i % 2 === 0 ? 1 : -1;
            const baseRot = fh.nearBaseRots[i] ?? fh.shipEuler;
            this.tmpDummy.position.set(
              bp.x + Math.sin(i * 1.7) * age * 0.08,
              bp.y - age * 0.06,
              bp.z - age * 0.07,
            );
            this.tmpDummy.rotation.set(
              baseRot.x + age * 0.55 * spinDir,
              baseRot.y + age * 0.35,
              baseRot.z - age * 0.48 * spinDir,
            );
            this.tmpDummy.scale.setScalar(sc);
            this.tmpDummy.updateMatrix();
            fh.fleetHulls.setMatrixAt(i, this.tmpDummy.matrix);
            this.tmpDummy.scale.setScalar(sc * 1.015);
            this.tmpDummy.updateMatrix();
            fh.fleetRads.setMatrixAt(i, this.tmpDummy.matrix);

            // Extinguish fusion drive plume on crippled hull
            this.tmpDummy.scale.setScalar(0.0001);
            this.tmpDummy.updateMatrix();
            fh.fleetPlumes.setMatrixAt(i, this.tmpDummy.matrix);
            if (rawAge >= 4.0) this.nearHitAt[i] = -2;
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
          if (this.farHitAt[j] === -1) {
            const d2 = (bp.x - dxPos) ** 2 + (bp.y - dyPos) ** 2 + (bp.z - dzPos) ** 2;
            if (d2 < farKillSq) {
              this.farHitAt[j] = elapsed;
              this.spawnBreachAt(bp, elapsed, j % 28 === 0);
            }
          }
          if (this.farHitAt[j] >= 0) {
            farDirty = true;
            const age = elapsed - this.farHitAt[j];
            const clampedAge = Math.min(4.0, age);
            const sc = fh.farScales[j];
            const spinDir = j % 2 === 0 ? 1 : -1;
            const baseRot = fh.farBaseRots[j] ?? fh.shipEuler;
            const driftX = bp.x + Math.sin(j * 2.1) * clampedAge * 0.06;
            const driftY = bp.y - clampedAge * 0.05;
            const driftZ = bp.z - clampedAge * 0.06;
            this.tmpDummy.position.set(driftX, driftY, driftZ);
            this.tmpDummy.rotation.set(
              baseRot.x + clampedAge * 0.72 * spinDir,
              baseRot.y + clampedAge * 0.44,
              baseRot.z - clampedAge * 0.62 * spinDir,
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
            if (age >= 4.0) this.farHitAt[j] = -2;
          }
        }
        if (farDirty) {
          fh.farHulls.instanceMatrix.needsUpdate = true;
          farPosAttr.needsUpdate = true;
          farColAttr.needsUpdate = true;
        }

        // Only intact/undestroyed warships fire interceptors and laser lances (zero zombie fire!)
        const activeFireSources = this.activeFireSources;
        activeFireSources.length = 0;
        for (let h = 0; h < fh.heroGroups.length; h++) {
          if (this.heroHitAt[h] < 0) activeFireSources.push(this.shipAnchors[h]);
        }
        for (let aIdx = 0; aIdx < this.shipAnchorNearIndices.length; aIdx++) {
          const nearIdx = this.shipAnchorNearIndices[aIdx];
          if (this.nearHitAt[nearIdx] !== -1) continue;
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
            det.flashMat.opacity = 0.38 * pinch;

            const fireRadius = 0.07 + p * 0.16;
            det.fireball.scale.setScalar(fireRadius);
            det.fireballMat.uniforms.uProgress.value = p;
            det.fireballMat.uniforms.uOpacity.value = 0.44 * Math.sin(Math.pow(p, 0.55) * Math.PI) * (1 - p * 0.45);
            // Brief sub-second ionization ring only at hull-breach onset (eliminates floating blue sticker discs)
            det.shockRing.visible = p < 0.34;
            if (det.shockRing.visible) {
              const rp = p / 0.34;
              det.shockRing.lookAt(this.tmpCamPos);
              det.shockRing.scale.setScalar(0.10 + rp * 0.24);
              det.shockRingMat.uniforms.uOpacity.value = 0.16 * (1 - rp) * (1 - rp);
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

        // Short pulsed close-range dreadnought laser lances (only within 8.5 units, zero per-frame array allocation)
        const beamPulse = Math.max(0, Math.sin(elapsed * 4.4));
        const inRangeSources = this.inRangeFireSources;
        inRangeSources.length = 0;
        for (let i = 0; i < activeFireSources.length; i++) {
          if (activeFireSources[i].distanceToSquared(this.tmpDropletPos) < 72.0) {
            inRangeSources.push(activeFireSources[i]);
          }
        }
        if (beamPulse > 0.38 && inRangeSources.length >= 1) {
          this.battleBeams.visible = true;
          this.battleBeamMat.uniforms.uOpacity.value = 0.13 * beamPulse;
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
        this.orientForwardX(this.tmpDir, this.tmpQuat);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.10;
        this.wakePoints.visible = true;
        this.pushWakePoint(this.tmpDropletPos, this.tmpDir);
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

              det.fireball.scale.setScalar(0.12 + p * 0.28);
              det.fireballMat.uniforms.uProgress.value = p;
              det.fireballMat.uniforms.uOpacity.value = 0.54 * Math.sin(Math.pow(p, 0.55) * Math.PI) * (1 - p * 0.35);
              // Compact sub-second ionization flash only at impact onset (matches battle mode, zero giant blue donut)
              det.shockRing.visible = p < 0.34;
              if (det.shockRing.visible) {
                const rp = p / 0.34;
                det.shockRing.lookAt(this.tmpCamPos);
                det.shockRing.scale.setScalar(0.12 + rp * 0.28);
                det.shockRingMat.uniforms.uOpacity.value = 0.18 * (1 - rp) * (1 - rp);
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
      } else {
        if (this.lastBattleSpeedNorm >= 0) this.resetFleetBattleState();
        this.dropletGroup.scale.setScalar(1.28);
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
      this.pasta.update(dt, elapsed, state.pastaLogDensity);
    }
  }

  onResize(): void {
    const isPortrait = this.canvasEl.clientWidth < this.canvasEl.clientHeight;
    this.camera.fov = isPortrait ? 72 : 40;
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    ctx.disposeTree(this.group);
  }
}
