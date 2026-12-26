/**
 * Act 04 — Strong-Interaction Droplet (analytical ray-traced liquid-chrome mirror shader),
 * Industrial PBR Stellar-Class Dreadnought Fleet, Doomsday Interceptors, and QCD Nuclear Pasta.
 */

import * as THREE from "three";
import { SceneLabels } from "../sceneLabels";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncDropletConsequence } from "../../state/consequences/droplet";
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
  createAtmosphereRimMaterial,
} from "../shaders";
import { buildGWTransmitter } from "../orbitalModels";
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

import { DropletFleetBuilder, BATTLE_SUN_POS } from "./droplet/DropletFleetBuilder";
import { DropletImpactDynamics, buildBattleWake, FIRST_STRIKE, LAST_STRIKE, BATTLE_PERIOD } from "./droplet/DropletImpactDynamics";

const JUPITER_OCCLUSION_RADIUS = 10.5;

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
  private mantisShuttle = new THREE.Group();
  private jupTex: THREE.Texture;
  private earthTex: THREE.Texture;
  private earthLimb: THREE.Mesh;
  private milkyWayTex: THREE.Texture;
  private disposed = false;
  private canvasEl: HTMLCanvasElement;
  private swordMoonMesh: THREE.Mesh;
  private readonly fleet: DropletFleetBuilder;
  private readonly impact: DropletImpactDynamics;
  private readonly effects: ReturnType<DropletFleetBuilder["buildEffects"]>;
  private battleStart = 0;
  private swordWaypoints: THREE.Vector3[] = [];
  private swordCumDist: number[] = [];
  private swordTotalDist = 1;
  private gwArrays: THREE.Group[] = [];
  private gwBeams: THREE.Mesh[] = [];
  private lastScenario = "";
  private lastView = "";
  private tmpBeamMid = new THREE.Vector3();
  private tmpAxisY = new THREE.Vector3(0, 1, 0);
  private tmpReflectPos = new THREE.Vector3();
  private activeFireSources: THREE.Vector3[] = [];
  private inRangeFireSources: THREE.Vector3[] = [];
  private lastPeakBreachLight = 0;

  private tmpLeadPos = new THREE.Vector3();
  private tmpNextPos = new THREE.Vector3();
  private tmpCamPos = new THREE.Vector3();
  private tmpJupiterCenter = new THREE.Vector3();
  private tmpMoonWorldPos = new THREE.Vector3();
  private tmpRayToMoon = new THREE.Vector3();
  private tmpRayClosest = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpAxisX = new THREE.Vector3(1, 0, 0);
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

    // Ding Yi's Mantis capture shuttle (human-scale reference craft hovering beside Waterdrop in inspect mode)
    const mantisHullMat = new THREE.MeshStandardMaterial({
      color: "#b4c0cf",
      roughness: 0.34,
      metalness: 0.78,
      envMap: assets.envMap,
      envMapIntensity: 1.45,
    });
    const mantisDarkMat = new THREE.MeshStandardMaterial({
      color: "#2c3440",
      roughness: 0.56,
      metalness: 0.62,
      envMap: assets.envMap,
    });
    const mantisCockpitMat = new THREE.MeshStandardMaterial({
      color: "#ffd99a",
      emissive: "#ffaa44",
      emissiveIntensity: 1.45,
      roughness: 0.16,
      metalness: 0.2,
    });
    const mantisThrusterMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.35, 2.05) });
    const mantisBody = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.036, 0.14, 12), mantisHullMat);
    mantisBody.rotation.z = Math.PI / 2;
    const mantisPod = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.036, 0.056), mantisHullMat);
    mantisPod.position.set(0.01, 0.012, 0);
    const mantisCanopy = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), mantisCockpitMat);
    mantisCanopy.scale.set(1.3, 0.65, 0.95);
    mantisCanopy.position.set(-0.042, 0.022, 0);
    const mantisNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.019, 0.028, 10), mantisDarkMat);
    mantisNozzle.rotation.z = Math.PI / 2;
    mantisNozzle.position.set(0.082, 0, 0);
    const mantisGlow = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), mantisThrusterMat);
    mantisGlow.position.set(0.095, 0, 0);
    this.mantisShuttle.add(mantisBody, mantisPod, mantisCanopy, mantisNozzle, mantisGlow);
    // Iconic twin articulated Mantis grappling arms reaching toward the Waterdrop
    for (const side of [-1, 1] as const) {
      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.009, 0.010), mantisDarkMat);
      upperArm.position.set(-0.075, -0.004, side * 0.036);
      upperArm.rotation.y = side * 0.24;
      const foreArm = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.008, 0.009), mantisHullMat);
      foreArm.position.set(-0.128, -0.010, side * 0.028);
      foreArm.rotation.y = -side * 0.34;
      this.mantisShuttle.add(upperArm, foreArm);
    }
    this.mantisShuttle.position.set(0.76, 0.28, 0.62);
    this.mantisShuttle.rotation.set(0.12, -0.58, -0.16);
    this.mantisShuttle.visible = false;
    this.exteriorGroup.add(this.mantisShuttle);

    const wake = buildBattleWake(this.exteriorGroup);
    this.fleet = new DropletFleetBuilder(ctx, this.exteriorGroup, this.jupTex, () => this.disposed, this.tmpDummy);
    this.impact = new DropletImpactDynamics(this.fleet, this.dropletGroup, this.tmpDummy, this.tmpAxisX, wake);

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
    this.impact.buildArcDistances(this.swordWaypoints, this.swordCumDist, (t) => {
      this.swordTotalDist = t;
    });
    this.swordholderGroup.visible = false;
    this.exteriorGroup.add(this.swordholderGroup);

    this.effects = this.fleet.buildEffects(ctx, this.exteriorGroup);
    this.pasta = createNuclearPastaModule(assets);
    this.group.add(this.exteriorGroup, this.pasta.group);
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("droplet-qcd");
  }

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.lastScenario = state.dropletScenario;
    this.lastView = state.dropletView;
    this.impact.wakeGeo.setDrawRange(0, 0);
    this.impact.resetFleetBattleState();
    if (
      state.dropletView === "exterior" &&
      state.dropletScenario === "battle" &&
      this.impact.attackWaypoints.length > 0
    ) {
      this.dropletGroup.scale.setScalar(0.42);
      this.dropletGroup.position.copy(this.impact.attackWaypoints[0]);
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
    return this.impact.getTrackedTargetPosition(targetId, state, out);
  }

  getTrackedTargetOffset(
    targetId: string,
    state: ObservatoryState,
    _fallbackOffset: THREE.Vector3,
    out: THREE.Vector3,
  ): boolean {
    return this.impact.getTrackedTargetOffset(targetId, state, _fallbackOffset, out);
  }

  onExit(_ctx: EngineContext): void {
    // Analytical mirror shader requires no PMREM teardown.
  }

  private isJupiterOccluded(target: THREE.Vector3): boolean {
    this.fleet.jupiterLimb.getWorldPosition(this.tmpJupiterCenter);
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
        this.impact.resetFleetBattleState();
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
      this.fleet.fleetGroup.visible = isBattle;
      this.fleet.jupiterLimb.visible = !isSword;
      for (const gm of this.fleet.jupiterMoonEntries) gm.mesh.visible = isBattle;
      this.swordholderGroup.visible = isSword;
      this.mantisShuttle.visible = !isBattle && !isSword;
      if (this.mantisShuttle.visible) {
        this.mantisShuttle.position.set(
          0.74 + Math.cos(elapsed * 0.24) * 0.05,
          0.27 + Math.sin(elapsed * 0.72) * 0.025,
          0.62 + Math.sin(elapsed * 0.24) * 0.04,
        );
        this.mantisShuttle.lookAt(0.15, 0.0, 0.0);
        this.mantisShuttle.rotateY(-Math.PI / 2);
      }

      if (!isSword) {
        this.fleet.jupiterLimb.rotation.y = -0.92 + 0.10 * Math.sin(elapsed * 0.08);
        const jPos = this.fleet.jupiterLimb.position;
        for (const gm of this.fleet.jupiterMoonEntries) {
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

      if (isBattle && this.impact.attackWaypoints.length >= 2) {
        if (this.impact.battleSeconds < 0) this.battleStart = state.testMode ? 0 : elapsed - dt;
        const seconds = THREE.MathUtils.euclideanModulo(elapsed - this.battleStart, BATTLE_PERIOD);
        this.impact.advanceBattle(seconds);
        syncDropletConsequence(seconds, BATTLE_PERIOD, scenario, view, state.testMode);
        this.dropletGroup.scale.setScalar(0.42);
        this.dropletGroup.position.copy(this.impact.tmpDropletPos);
        this.impact.orientForwardX(this.impact.tmpDir, this.tmpQuat);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.03;
        this.impact.wakePoints.visible = false;
        const fh = this.fleet.fleetHandle;

        // Only intact/undestroyed warships fire interceptors and laser lances (zero zombie fire!)
        const activeFireSources = this.activeFireSources;
        activeFireSources.length = 0;
        for (let h = 1; h < fh.heroGroups.length; h++) {
          if (fh.heroGroups[h].visible && this.fleet.heroHitAt[h] < 0) activeFireSources.push(this.fleet.shipAnchors[h]);
        }
        for (let aIdx = 0; aIdx < this.fleet.shipAnchorNearIndices.length; aIdx++) {
          if (!fh.fleetHulls.visible || this.fleet.battlePools[0].hitAt[this.fleet.shipAnchorNearIndices[aIdx]] !== -1) continue;
          const srcPos = this.fleet.shipAnchors[fh.heroGroups.length + aIdx];
          if (srcPos && srcPos.distanceToSquared(this.impact.tmpDropletPos) > 2.2) {
            activeFireSources.push(srcPos);
          }
        }
        const liveAnchLen = activeFireSources.length;

        this.effects.interceptorMesh.visible = liveAnchLen > 0;
        // Lead target slightly ahead of droplet trajectory
        this.tmpLeadPos.copy(this.impact.tmpDropletPos).addScaledVector(this.impact.tmpDir, 0.36);
        for (let i = 0; i < 44; i++) {
          if (liveAnchLen === 0) {
            this.tmpDummy.scale.setScalar(0.0001);
            this.tmpDummy.updateMatrix();
            this.effects.interceptorMesh.setMatrixAt(i, this.tmpDummy.matrix);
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
          const nearHit = this.tmpDummy.position.distanceTo(this.impact.tmpDropletPos) < 0.22;
          this.tmpDummy.scale.setScalar(nearHit || phase > 0.94 ? 0.001 : 0.95);
          this.tmpDummy.updateMatrix();
          this.effects.interceptorMesh.setMatrixAt(i, this.tmpDummy.matrix);
        }
        this.effects.interceptorMesh.instanceMatrix.needsUpdate = true;

        let peakLightIntensity = 0;
        let peakLightIntensity2 = 0;
        for (let k = 0; k < this.fleet.detonations.length; k++) {
          const det = this.fleet.detonations[k];
          const slot = this.fleet.breachSlots[k];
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
              this.effects.breachLight2.position.copy(this.effects.breachLight.position);
              peakLightIntensity = flashLux;
              this.effects.breachLight.position.copy(slot.pos);
            } else if (flashLux > peakLightIntensity2) {
              peakLightIntensity2 = flashLux;
              this.effects.breachLight2.position.copy(slot.pos);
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
        this.effects.breachLight.intensity = peakLightIntensity;
        this.effects.breachLight2.intensity = Math.min(1.5, peakLightIntensity2 * 0.75);
        this.lastPeakBreachLight = peakLightIntensity;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          this.lastPeakBreachLight > 0.25 ? 0.24 : 0.03;

        // Short pulsed close-range dreadnought laser lances (only within 8.5 units, zero per-frame array allocation)
        const beamPulse = Math.max(0, Math.sin(elapsed * 4.4));
        const inRangeSources = this.inRangeFireSources;
        inRangeSources.length = 0;
        for (let i = 0; i < activeFireSources.length; i++) {
          if (activeFireSources[i].distanceToSquared(this.impact.tmpDropletPos) < 72.0) {
            inRangeSources.push(activeFireSources[i]);
          }
        }
        if (beamPulse > 0.62 && inRangeSources.length >= 1) {
          this.effects.battleBeams.visible = true;
          this.effects.battleBeamMat.uniforms.uOpacity.value =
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
              this.effects.battleBeams.setMatrixAt(b * 2, this.tmpDummy.matrix);
              this.effects.battleBeams.setMatrixAt(b * 2 + 1, this.tmpDummy.matrix);
              continue;
            }
            const shipIdx = (Math.floor(elapsed * 1.4) + b) % inRangeSources.length;
            const src = inRangeSources[shipIdx];
            // Incident beam: dreadnought -> exact ellipsoidal hull surface contact point
            this.tmpNextPos.copy(this.impact.tmpDropletPos).sub(src);
            const rawLen = Math.max(semiAxisA + 0.05, this.tmpNextPos.length());
            this.tmpNextPos.divideScalar(rawLen);
            const cosA = Math.abs(this.tmpNextPos.dot(this.impact.tmpDir));
            const sin2A = Math.max(0, 1 - cosA * cosA);
            const surfClear = 1 / Math.sqrt((cosA * cosA) / (semiAxisA * semiAxisA) + sin2A / (semiAxisB * semiAxisB));
            const incLen = Math.max(0.05, rawLen - surfClear);
            this.tmpBeamMid.copy(src).addScaledVector(this.tmpNextPos, incLen * 0.5);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisY, this.tmpNextPos);
            this.tmpDummy.position.copy(this.tmpBeamMid);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
            this.tmpDummy.scale.set(1, incLen, 1);
            this.tmpDummy.updateMatrix();
            this.effects.battleBeams.setMatrixAt(b * 2, this.tmpDummy.matrix);

            // True outward specular ricochet originating slightly outside exact outer hull surface
            // Guarantees laser ricochets NEVER pierce through the Droplet silhouette from any 360° angle
            const hitX = this.impact.tmpDropletPos.x - this.tmpNextPos.x * (surfClear + 0.03);
            const hitY = this.impact.tmpDropletPos.y - this.tmpNextPos.y * (surfClear + 0.03);
            const hitZ = this.impact.tmpDropletPos.z - this.tmpNextPos.z * (surfClear + 0.03);
            // Outward surface normal on the ellipsoidal Droplet hull at impact point
            const relX = hitX - this.impact.tmpDropletPos.x;
            const relY = hitY - this.impact.tmpDropletPos.y;
            const relZ = hitZ - this.impact.tmpDropletPos.z;
            const axialDot = relX * this.impact.tmpDir.x + relY * this.impact.tmpDir.y + relZ * this.impact.tmpDir.z;
            const invA2 = 1 / (semiAxisA * semiAxisA);
            const invB2 = 1 / (semiAxisB * semiAxisB);
            const nX = relX * invB2 + this.impact.tmpDir.x * axialDot * (invA2 - invB2);
            const nY = relY * invB2 + this.impact.tmpDir.y * axialDot * (invA2 - invB2);
            const nZ = relZ * invB2 + this.impact.tmpDir.z * axialDot * (invA2 - invB2);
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
            this.effects.battleBeams.setMatrixAt(b * 2 + 1, this.tmpDummy.matrix);
          }
          this.effects.battleBeams.instanceMatrix.needsUpdate = true;
        } else {
          this.effects.battleBeams.visible = false;
        }
      } else if (isSword && this.swordWaypoints.length >= 2) {
        if (this.impact.battleSeconds >= 0) this.impact.resetFleetBattleState();
        this.effects.battleBeams.visible = false;
        this.dropletGroup.scale.setScalar(0.58);
        const cycle = this.impact.sampleArcPath(
          this.swordWaypoints,
          this.swordCumDist,
          this.swordTotalDist,
          (elapsed * 0.18) % 1,
          this.impact.tmpDropletPos,
          this.impact.tmpDir,
        );
        this.dropletGroup.position.copy(this.impact.tmpDropletPos);
        this.impact.orientForwardX(this.impact.tmpDir, this.tmpQuat);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.03;
        this.impact.wakePoints.visible = false;
        this.effects.interceptorMesh.visible = false;

        const nSw = this.swordWaypoints.length;
        let swordLightIntensity = 0;
        for (let k = 0; k < this.fleet.detonations.length; k++) {
          const det = this.fleet.detonations[k];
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
                this.effects.breachLight.position.copy(wp);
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
        this.effects.breachLight.intensity = swordLightIntensity;
        this.effects.breachLight2.intensity = 0;
        this.lastPeakBreachLight = swordLightIntensity;
        (this.dropletTail.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          this.lastPeakBreachLight > 0.25 ? 0.24 : 0.03;
      } else {
        if (this.impact.battleSeconds >= 0) this.impact.resetFleetBattleState();
        this.dropletGroup.scale.setScalar(1.0);
        this.dropletGroup.position.set(0, Math.sin(elapsed * 1.1) * 0.03, 0);
        this.dropletGroup.rotation.set(0, elapsed * 0.28, 0);
        this.dropletTail.visible = false;
        this.impact.wakePoints.visible = false;
        this.effects.interceptorMesh.visible = false;
        this.effects.battleBeams.visible = false;
        this.effects.breachLight.intensity = 0;
        this.effects.breachLight2.intensity = 0;
        this.lastPeakBreachLight = 0;
        for (const det of this.fleet.detonations) det.root.visible = false;
      }

      // Update analytical liquid-chrome mirror uniforms (identical across HW & SW WebGL, zero bloom orbs)
      const u = this.dropletMat.uniforms;
      const activeTex = isSword ? this.earthTex : this.jupTex;
      const activeTexReady = Boolean((activeTex.image as { width?: number } | undefined)?.width);
      const mwReady = Boolean((this.milkyWayTex.image as { width?: number } | undefined)?.width);
      (u.uPlanetPos.value as THREE.Vector3).copy(
        isSword ? this.earthLimb.position : this.fleet.jupiterLimb.position,
      );
      u.uPlanetRadius.value = isSword ? 8.4 : 10.5;
      u.uPlanetMap.value = activeTex;
      u.uHasPlanetMap.value = activeTexReady ? 1 : 0;
      u.uIsEarth.value = isSword ? 1 : 0;
      u.uHasMilkyWayMap.value = mwReady ? 1 : 0;
      u.uIsBattle.value = isBattle ? 1 : 0;
      u.uBreachGlow.value = THREE.MathUtils.clamp(this.lastPeakBreachLight * 0.35, 0, 1);
      this.effects.breachLight.getWorldPosition(u.uBreachWorldPos.value as THREE.Vector3);
      this.effects.breachLight2.getWorldPosition(u.uBreachWorldPos2.value as THREE.Vector3);
      u.uBreachIntensity2.value = THREE.MathUtils.clamp(this.effects.breachLight2.intensity * 0.45, 0, 1);

      if (isBattle) {
        const camDist = this.tmpCamPos.distanceTo(this.impact.tmpDropletPos);
        const distScale = THREE.MathUtils.clamp(camDist / 12.0, 0.24, 1.15);
        this.tmpLeadPos.copy(this.impact.tmpDropletPos);
        this.tmpLeadPos.x -= 0.34 * distScale;
        this.tmpLeadPos.y += 0.48 * distScale;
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
          this.impact.battleSeconds > FIRST_STRIKE * 0.6 &&
          this.impact.battleSeconds < LAST_STRIKE &&
          this.fleet.fleetHandle.heroGroups[0]?.visible
        ) {
          this.tmpLeadPos.copy(this.fleet.fleetHandle.heroGroups[0].position);
          this.tmpLeadPos.y += 0.42;
          const nsScr = ctx.projectToScreen(this.tmpLeadPos);
          labelsOut.push(this.labels.project("droplet-natural-selection", ui.sceneLabels.naturalSelectionEscape, nsScr, true, undefined, 95));
        }
        // Keep the Jupiter label on the lower-right terminator rim (near-zero anti-solar
        // component + occlusion gate) so it never sits over bright clouds or behind the limb.
        this.fleet.jupiterLimb.getWorldPosition(this.tmpJupiterCenter);
        this.impact.tmpDir.copy(this.tmpJupiterCenter).sub(BATTLE_SUN_POS).normalize();
        this.tmpAxisY.set(0, 1, 0);
        this.tmpAxisX.crossVectors(this.impact.tmpDir, this.tmpAxisY);
        if (this.tmpAxisX.lengthSq() < 1e-8) this.tmpAxisX.set(1, 0, 0);
        else this.tmpAxisX.normalize();
        this.tmpLeadPos
          .copy(this.impact.tmpDir)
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
        for (const gm of this.fleet.jupiterMoonEntries) {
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
      const sunScr = ctx.projectToScreen(this.fleet.distantSun.position);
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
    const heroCount = this.fleet.fleetHandle.heroGroups.length;
    const poolHullCount = this.fleet.battlePools.reduce((sum, p) => sum + p.hulls.count, 0);
    const moonCount = this.fleet.jupiterMoonEntries.length;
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
        waypointCount: this.impact.attackWaypoints.length,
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
    this.impact.resetFleetBattleState();
    this.fleet.charred.dispose();
    ctx.disposeTree(this.group);
  }
}
