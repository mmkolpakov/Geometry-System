/**
 * Act 06 — Decoupled Mode A (Relativistic Photoid Core-Outward Stellar Disruption)
 * and Mode B (Schwarzschild Geodesic Black Hole + Special Relativity Proper-Time Dilation).
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { hashIndex } from "../../domain/random";
import { computePhotoidImpact, computeTimeDilation } from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { createGargantuaBlackHole, type GargantuaHandle } from "../shaders/blackHole";
import { PALETTE } from "../palette";
import {
  MACH_WAKE_FRAGMENT,
  MACH_WAKE_VERTEX,
  PHOTOID_DEBRIS_FRAGMENT,
  PHOTOID_DEBRIS_VERTEX,
  PLASMA_DETONATION_FRAGMENT,
  PLASMA_DETONATION_VERTEX,
  SHOCK_RING_FRAGMENT,
  SHOCK_RING_VERTEX,
  VACUUM_JET_FRAGMENT,
  VACUUM_JET_VERTEX,
  createAtmosphereRimMaterial,
  createSolarProminenceLoops,
} from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

export class PhotoidTimeScene implements ISceneController {
  readonly actId = "photoid-time" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [0, 3.1, 9.4],
    target: [0, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.25,
    maxDistance: 65,
  };

  private starRoot = new THREE.Group();
  private starMesh: THREE.Mesh;
  private starMat: THREE.ShaderMaterial;
  private starCorona: THREE.Sprite;
  private starCoronaShell: THREE.Mesh;
  private remnantCore: THREE.Mesh;
  private exitJetMesh: THREE.Mesh;
  private exitJetMat: THREE.ShaderMaterial;
  private photoidGroup = new THREE.Group();
  private wakeCone: THREE.Mesh;
  private shockShell: THREE.Mesh;
  private equatorialShockRing: THREE.Mesh;
  private equatorialShockMat: THREE.ShaderMaterial;
  private plasmaShell: THREE.Mesh;
  private plasmaMat: THREE.ShaderMaterial;
  private debrisStream: THREE.Points;
  private debrisMat: THREE.ShaderMaterial;
  private systemPlanets: {
    mesh: THREE.Mesh;
    orbit: THREE.Line;
    radius: number;
    speed: number;
    phase: number;
    flashMat: THREE.MeshStandardMaterial;
  }[] = [];

  private dilationRoot = new THREE.Group();
  private clockRoot!: THREE.Group;
  private innerRing!: THREE.Mesh;
  private innerHand!: THREE.Mesh;
  private innerBar!: THREE.Mesh;
  private clockOuterPivot = new THREE.Group();
  private clockInnerPivot = new THREE.Group();
  private innerClockAngle = 0;
  private gargantuaHandle: GargantuaHandle;
  private gargantuaGroup = new THREE.Group();
  private tmpClockPosA = new THREE.Vector3();
  private tmpClockPosB = new THREE.Vector3();

  private lastMode: "strike" | "dilation" = "strike";
  private lastFocusCounter = 0;
  private lastReplayCounter = 0;
  private replayOffset = 0;
  private lastElapsed = 0;
  private cachedMassExp = Number.NaN;
  private cachedSpeedNines = Number.NaN;
  private cachedMetrics = computePhotoidImpact(Math.pow(10, 18), 10);

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    this.starRoot.position.set(0, 0, 0);
    this.group.add(this.starRoot);

    this.starCorona = ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 4.2, 0.56);
    this.starCoronaShell = ctx.createCoronaShell(ASTRO.SOLAR_TEFF_K, 1.52);
    this.starMat = ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K);
    this.starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 48, 30),
      this.starMat,
    );
    this.starMesh.add(
      this.starCorona,
      this.starCoronaShell,
      createSolarProminenceLoops(ASTRO.SOLAR_TEFF_K, ctx.uGlobalTime, 6),
    );
    this.starRoot.add(this.starMesh);

    // Stripped white-blue degenerate core remnant revealed briefly when outer solar envelope unbinds
    this.remnantCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 24, 16),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.4, 3.2, 4.6),
        transparent: true,
        opacity: 0,
      }),
    );
    this.remnantCore.visible = false;
    this.starRoot.add(this.remnantCore);

    // Antipodal relativistic exit jet breaking out the +X stellar hemisphere
    const jetGeo = new THREE.CylinderGeometry(0.38, 0.045, 2.2, 20, 1, true);
    jetGeo.translate(0, 1.1, 0);
    jetGeo.rotateZ(-Math.PI / 2);
    this.exitJetMat = new THREE.ShaderMaterial({
      vertexShader: VACUUM_JET_VERTEX,
      fragmentShader: VACUUM_JET_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uProgress: { value: 0 },
        uCoreColor: { value: new THREE.Color(2.2, 2.8, 4.2) },
        uOuterColor: { value: new THREE.Color(1.4, 1.1, 2.2) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.exitJetMesh = new THREE.Mesh(jetGeo, this.exitJetMat);
    this.exitJetMesh.position.set(0.55, 0, 0);
    this.exitJetMesh.visible = false;
    this.starRoot.add(this.exitJetMesh);

    this.starRoot.add(new THREE.PointLight("#fff8ee", 2.8, 24, 0.35));

    const pSpecs = [
      { radius: 1.48, size: 0.032, tex: "mars.webp", speed: 1.12, phase: 0.4, hasRing: false, hasAtmo: false },
      { radius: 2.02, size: 0.042, tex: "earth.webp", speed: 0.74, phase: 2.2, hasRing: false, hasAtmo: true },
      { radius: 2.68, size: 0.056, tex: "saturn.jpg", speed: 0.46, phase: 4.5, hasRing: true, hasAtmo: false },
    ];
    for (const ps of pSpecs) {
      const tex = assets.loadImageTexture(`./textures/${ps.tex}`);
      const pMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.78,
        metalness: 0.04,
        emissive: "#000000",
        emissiveIntensity: 0,
      });
      const pMesh = new THREE.Mesh(new THREE.SphereGeometry(ps.size, 24, 16), pMat);
      if (ps.hasAtmo) {
        pMesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(ps.size * 1.035, 20, 14),
            new THREE.MeshStandardMaterial({
              map: assets.earthCloudsTex,
              transparent: true,
              depthWrite: false,
            }),
          ),
        );
        pMesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(ps.size * 1.12, 20, 14),
            createAtmosphereRimMaterial(
              new THREE.Color(0.35, 0.72, 1.35),
              1.25,
              new THREE.Vector3(0, 0, 0),
            ),
          ),
        );
      }
      if (ps.hasRing) {
        const rIn = ps.size * 1.35;
        const rOut = ps.size * 2.15;
        const ringGeo = new THREE.RingGeometry(rIn, rOut, 42);
        const rPos = ringGeo.attributes.position as THREE.BufferAttribute;
        const rUv = ringGeo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < rPos.count; k++) {
          const r = Math.hypot(rPos.getX(k), rPos.getY(k));
          rUv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        rUv.needsUpdate = true;
        const sRing = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({
            map: assets.saturnRingTex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.72,
          }),
        );
        sRing.rotation.x = Math.PI / 2 - 0.42;
        pMesh.add(sRing);
      }
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * ps.radius, 0, Math.sin(a) * ps.radius));
      }
      const pOrbit = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: "#8ca4c8", transparent: true, opacity: 0.24 }),
      );
      this.starRoot.add(pMesh, pOrbit);
      this.systemPlanets.push({
        mesh: pMesh,
        orbit: pOrbit,
        radius: ps.radius,
        speed: ps.speed,
        phase: ps.phase,
        flashMat: pMat,
      });
    }

    this.shockShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 24),
      new THREE.ShaderMaterial({
        vertexShader: PHOTOID_DEBRIS_VERTEX,
        fragmentShader: PHOTOID_DEBRIS_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uOpacity: { value: 0.62 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shockShell.visible = false;
    this.starRoot.add(this.shockShell);

    // Expanding equatorial shockwave plasma ring during unbinding photoid breakout
    this.equatorialShockMat = new THREE.ShaderMaterial({
      vertexShader: SHOCK_RING_VERTEX,
      fragmentShader: SHOCK_RING_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(1.45, 0.92, 0.44) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.equatorialShockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 1.0, 48),
      this.equatorialShockMat,
    );
    this.equatorialShockRing.rotation.x = Math.PI / 2;
    this.equatorialShockRing.visible = false;
    this.starRoot.add(this.equatorialShockRing);

    this.plasmaMat = new THREE.ShaderMaterial({
      vertexShader: PLASMA_DETONATION_VERTEX,
      fragmentShader: PLASMA_DETONATION_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uProgress: { value: 0 },
        uCoreColor: { value: new THREE.Color(2.4, 2.9, 3.8) },
        uOuterColor: { value: new THREE.Color(1.75, 0.68, 0.22) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.plasmaShell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 36, 24), this.plasmaMat);
    this.plasmaShell.visible = false;
    this.starRoot.add(this.plasmaShell);

    // Relativistic photoid projectile + bright Cherenkov bow shock wake
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 6.2, 9.0) }),
    );
    core.scale.set(2.1, 0.65, 0.65);
    this.wakeCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.018, 2.8, 24, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(1.4, 3.6, 8.2) },
          uOpacity: { value: 0.96 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.wakeCone.rotation.z = -Math.PI / 2;
    this.wakeCone.position.x = -1.4;
    this.photoidGroup.add(core, this.wakeCone);
    this.starRoot.add(this.photoidGroup);

    // 520 soft-glow plasma filament & unbinding envelope particles expanding radially from core
    const debCount = 520;
    const debSeeds = new Float32Array(debCount * 4);
    for (let i = 0; i < debCount; i++) {
      debSeeds[4 * i] = hashIndex(i, 1);
      debSeeds[4 * i + 1] = hashIndex(i, 2);
      debSeeds[4 * i + 2] = hashIndex(i, 3);
      debSeeds[4 * i + 3] = hashIndex(i, 4);
    }
    const debGeo = new THREE.BufferGeometry();
    debGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(debCount * 3), 3));
    debGeo.setAttribute("aSeed", new THREE.BufferAttribute(debSeeds, 4));
    this.debrisMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uPostCycle;
        varying float vAlpha;
        varying float vHeat;
        void main() {
          float theta = aSeed.x * 6.2831853;
          float phi = acos(2.0 * aSeed.y - 1.0);
          float speed = 0.85 + aSeed.z * 2.65;
          // Bias subtle relativistic jet anisotropy along +X impact axis
          vec3 dir = normalize(vec3(sin(phi) * cos(theta) + 0.42, cos(phi) * 0.78, sin(phi) * sin(theta)));
          float r = 0.25 + uPostCycle * speed * 1.45;
          vec3 pos = dir * r;
          vHeat = clamp(1.0 - uPostCycle * (0.45 + 0.45 * aSeed.w), 0.0, 1.0);
          vAlpha = smoothstep(0.02, 0.14, uPostCycle) * (1.0 - smoothstep(0.68, 1.0, uPostCycle));
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp((36.0 * (0.5 + 0.7 * aSeed.z)) / max(1.0, -mv.z), 2.5, 16.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vHeat;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv);
          if (r > 0.5 || vAlpha < 0.01) discard;
          float core = exp(-r * r * 18.0);
          vec3 hot = vec3(1.62, 1.54, 1.45);
          vec3 ember = vec3(1.35, 0.54, 0.16);
          vec3 col = mix(ember, hot, vHeat);
          gl_FragColor = vec4(col, core * vAlpha * 0.85);
        }
      `,
      uniforms: {
        uPostCycle: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.debrisStream = new THREE.Points(debGeo, this.debrisMat);
    this.debrisStream.frustumCulled = false;
    this.starRoot.add(this.debrisStream);

    // Mode B: Centered Schwarzschild Black Hole & Always-Visible Proper-Time Clocks
    this.group.add(this.dilationRoot);
    this.gargantuaHandle = createGargantuaBlackHole(
      3.15,
      ctx.isSoftwareRenderer,
      ctx.assets.milkyWayTex,
    );
    this.gargantuaGroup.add(this.gargantuaHandle.mesh);
    this.gargantuaGroup.position.set(0, 0, 0);
    this.gargantuaGroup.rotation.z = -0.14;
    this.gargantuaGroup.scale.setScalar(0.72);
    this.dilationRoot.add(this.gargantuaGroup);

    const clockRoot = new THREE.Group();
    this.clockRoot = clockRoot;
    clockRoot.position.set(0, 0.12, 0);
    this.dilationRoot.add(clockRoot);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.46, 0.0045, 10, 96),
      new THREE.MeshBasicMaterial({
        color: PALETTE.amber,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    outerRing.rotation.x = Math.PI / 2;
    clockRoot.add(outerRing);

    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.0035, 10, 96),
      new THREE.MeshBasicMaterial({
        color: PALETTE.cyan,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.innerRing.rotation.x = Math.PI / 2;
    this.innerRing.scale.set(2.05, 2.05, 1);
    clockRoot.add(this.innerRing);

    const tickPts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tickPts.push(
        Math.cos(a) * 2.36,
        0,
        Math.sin(a) * 2.36,
        Math.cos(a) * 2.56,
        0,
        Math.sin(a) * 2.56,
      );
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPts, 3));
    clockRoot.add(
      new THREE.LineSegments(
        tickGeo,
        new THREE.LineBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.28 }),
      ),
    );

    const outerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.12, 0.56) }),
    );
    outerHand.position.set(2.46, 0, 0);
    const outerBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.88, 8),
      new THREE.MeshBasicMaterial({
        color: PALETTE.amber,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    outerBar.rotation.z = -Math.PI / 2;
    outerBar.position.set(2.02, 0, 0);
    this.clockOuterPivot.add(outerHand, outerBar);

    this.innerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.082, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.65, 1.32, 1.62) }),
    );
    this.innerHand.position.set(2.05, 0, 0);
    this.innerBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 1.0, 8),
      new THREE.MeshBasicMaterial({
        color: PALETTE.cyan,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.innerBar.rotation.z = -Math.PI / 2;
    this.innerBar.scale.set(1, 0.72, 1);
    this.innerBar.position.set(1.69, 0, 0);
    this.clockInnerPivot.add(this.innerHand, this.innerBar);

    clockRoot.add(this.clockOuterPivot, this.clockInnerPivot);
    this.dilationRoot.visible = false;
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: true,
      ambientIntensity: 0.16,
      keyIntensity: 0,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.24,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    this.lastElapsed = elapsed;
    if (state.photoidReplayCounter !== this.lastReplayCounter) {
      this.lastReplayCounter = state.photoidReplayCounter;
      this.replayOffset = this.lastElapsed;
    }

    const isStrike = state.photoidMode === "strike";
    this.starRoot.visible = isStrike;
    this.dilationRoot.visible = !isStrike;

    const aspect = ctx.renderer.domElement.clientWidth / Math.max(1, ctx.renderer.domElement.clientHeight);
    const portraitClockScale = aspect < 0.85 ? THREE.MathUtils.clamp(aspect * 1.36, 0.62, 1.0) : 1.0;
    this.clockRoot.scale.setScalar(portraitClockScale);

    if (state.photoidMode !== this.lastMode || state.photoidFocusCounter !== this.lastFocusCounter) {
      this.lastMode = state.photoidMode;
      this.lastFocusCounter = state.photoidFocusCounter;
      if (isStrike) {
        ctx.flyToPoint(new THREE.Vector3(0, 0, 0), aspect < 0.85 ? 9.6 : 7.6);
      } else {
        ctx.flyToPoint(new THREE.Vector3(0, 0.1, 0), aspect < 0.85 ? 8.8 : 5.6);
      }
    }

    const simElapsed = Math.max(0, elapsed - this.replayOffset);
    if (
      state.photoidMassExp !== this.cachedMassExp ||
      state.photoidSpeedNines !== this.cachedSpeedNines
    ) {
      this.cachedMassExp = state.photoidMassExp;
      this.cachedSpeedNines = state.photoidSpeedNines;
      this.cachedMetrics = computePhotoidImpact(
        Math.pow(10, state.photoidMassExp),
        state.photoidSpeedNines,
      );
    }
    const metrics = this.cachedMetrics;

    if (isStrike) {
      // 10.5s multi-stage core-outward disruption cycle
      const period = 10.5;
      const cycle = (simElapsed / period) % 1;
      const approachFrac = Math.min(1, cycle / 0.18);
      this.photoidGroup.visible = cycle < 0.21;
      this.photoidGroup.position.set(-5.6 + approachFrac * 5.65, 0, 0);

      const beamWidth = Math.max(
        0.12,
        0.58 / Math.pow(Math.log10(metrics.gamma + 1) + 1, 0.85),
      );
      this.wakeCone.scale.set(beamWidth, 1, beamWidth);

      const energyStrength = Math.min(1, Math.log10(metrics.ratioToSunBinding * 100 + 1) / 3);
      const penetration = cycle >= 0.17 && cycle < 0.27 ? (cycle - 0.17) / 0.10 : 0;
      const rupturePhase = metrics.canUnbindSun
        ? THREE.MathUtils.clamp((cycle - 0.24) / 0.24, 0, 1)
        : energyStrength > 0.35
          ? THREE.MathUtils.clamp((cycle - 0.22) / 0.16, 0, 0.12 * energyStrength)
          : 0;
      const breakoutPhase = THREE.MathUtils.clamp((cycle - 0.45) / 0.50, 0, 1);

      // Stage 2: Antipodal +X breakout jet exiting stellar hemisphere ONLY on star-unbinding strikes
      this.exitJetMesh.visible = metrics.canUnbindSun && cycle >= 0.21 && cycle < 0.48;
      if (this.exitJetMesh.visible) {
        const jp = (cycle - 0.21) / 0.27;
        this.exitJetMat.uniforms.uProgress.value = jp;
        this.exitJetMat.uniforms.uOpacity.value = Math.sin(jp * Math.PI) * 0.95;
        this.exitJetMesh.scale.set(0.6 + jp * 1.45, 0.55 + jp * 0.65, 0.55 + jp * 0.65);
      }

      // Stage 3 & 4: Core-outward swelling & >50,000 K UV cracks proportional to impact energy
      this.starMat.uniforms.uRupture.value = rupturePhase;
      this.starMat.uniforms.uCoreHeat.value =
        penetration > 0
          ? penetration * (metrics.canUnbindSun ? 0.85 : 0.22 * energyStrength)
          : metrics.canUnbindSun
            ? Math.max(0, 1 - breakoutPhase * 1.2) * rupturePhase
            : 0;

      const starDissolved = metrics.canUnbindSun && breakoutPhase > 0.22;
      this.starMesh.visible = !starDissolved;
      if (this.starMesh.visible) {
        const pulseAmt = metrics.canUnbindSun ? 0.05 : 0.012 * energyStrength;
        const pulse =
          penetration > 0 ? 1 + Math.sin(penetration * 28) * pulseAmt + penetration * pulseAmt * 1.4 : 1;
        const shatterSwell = metrics.canUnbindSun ? breakoutPhase * 1.15 : rupturePhase * 0.08;
        this.starMesh.scale.setScalar(pulse + shatterSwell);
      }
      this.remnantCore.visible = metrics.canUnbindSun && breakoutPhase > 0.08;
      if (this.remnantCore.visible) {
        const remFade = 1 - THREE.MathUtils.smoothstep(breakoutPhase, 0.65, 1.0);
        this.remnantCore.scale.setScalar(1.0 + breakoutPhase * 1.8);
        (this.remnantCore.material as THREE.MeshBasicMaterial).opacity = 0.92 * remFade;
      }

      (this.starCorona.material as THREE.SpriteMaterial).opacity =
        0.42 * (starDissolved ? 0.12 : 1.0);

      // Volumetric exploding solar fireball + expanding blast shock ring
      const strength = energyStrength;
      this.plasmaShell.visible = metrics.canUnbindSun && breakoutPhase > 0.01 && breakoutPhase < 0.94;
      if (this.plasmaShell.visible) {
        const pp = breakoutPhase / 0.94;
        this.plasmaShell.scale.setScalar(0.68 + pp * 2.85);
        this.plasmaMat.uniforms.uProgress.value = pp;
        this.plasmaMat.uniforms.uOpacity.value = Math.sin(pp * Math.PI) * 0.92;
      }

      this.shockShell.visible = metrics.canUnbindSun && cycle > 0.42 && breakoutPhase < 0.98 && strength > 0.1;
      const shockMaxSpan = 2.65 + strength * 1.1;
      const shockRadius = 0.65 + breakoutPhase * shockMaxSpan;
      if (this.shockShell.visible) {
        this.shockShell.scale.setScalar(shockRadius);
        (this.shockShell.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          Math.sin(breakoutPhase * Math.PI) * 0.64;
      }

      this.equatorialShockRing.visible = metrics.canUnbindSun && cycle >= 0.24 && cycle < 0.88;
      if (this.equatorialShockRing.visible) {
        const ringT = (cycle - 0.24) / 0.64;
        const ringRadius = 0.72 + ringT * (2.9 + strength * 1.25);
        this.equatorialShockRing.scale.setScalar(ringRadius);
        this.equatorialShockMat.uniforms.uOpacity.value =
          Math.sin(ringT * Math.PI) * (0.48 * (1 - ringT * 0.35));
      }

      this.debrisStream.visible = metrics.canUnbindSun && breakoutPhase > 0.02 && breakoutPhase < 0.98;
      this.debrisMat.uniforms.uPostCycle.value = breakoutPhase;

      // Stage 5: Each planet stays bound on orbit until the expanding blast wave crosses its orbital radius sp.radius
      const cycleIndex = Math.floor(simElapsed / period);
      for (let i = 0; i < this.systemPlanets.length; i++) {
        const sp = this.systemPlanets[i];
        sp.orbit.visible = !state.presentationMode;
        const hitBreakout = Math.max(0.01, (sp.radius - 0.65) / shockMaxSpan);
        const hitCycle = 0.45 + hitBreakout * 0.50;
        if (metrics.canUnbindSun && cycle > hitCycle) {
          const hitElapsed = (cycleIndex + hitCycle) * period;
          const theta0 = hitElapsed * sp.speed + sp.phase;
          const ox = Math.cos(theta0) * sp.radius;
          const oz = Math.sin(theta0) * sp.radius;
          const vMag = Math.sqrt(1.65 / sp.radius) * 0.95;
          const escapeDist = (cycle - hitCycle) * period * vMag;
          const hitFront = Math.max(0, 1 - Math.abs(shockRadius - sp.radius) / 0.45);
          sp.flashMat.emissive.setRGB(1.9, 0.85, 0.25);
          sp.flashMat.emissiveIntensity = hitFront * 2.2;
          const resetFade = breakoutPhase > 0.84 ? (1 - breakoutPhase) / 0.16 : 1;
          sp.mesh.position.set(
            ox - Math.sin(theta0) * escapeDist,
            0,
            oz + Math.cos(theta0) * escapeDist,
          );
          sp.mesh.scale.setScalar(Math.max(0.08, resetFade));
          (sp.orbit.material as THREE.LineBasicMaterial).opacity = 0.06;
        } else {
          sp.flashMat.emissiveIntensity = 0;
          const ang = simElapsed * sp.speed + sp.phase;
          sp.mesh.position.set(Math.cos(ang) * sp.radius, 0, Math.sin(ang) * sp.radius);
          sp.mesh.scale.setScalar(1);
          (sp.orbit.material as THREE.LineBasicMaterial).opacity = 0.24;
        }
      }
    } else {
      // Mode B: Relativistic Time Dilation (SR velocity + Schwarzschild gravity well, clocks always visible)
      const rs = state.dilationRsRatio;
      this.gargantuaGroup.visible = rs > 0.02;
      this.clockRoot.visible = true;
      if (this.gargantuaGroup.visible) {
        this.gargantuaHandle.material.uniforms.uTime.value = elapsed;
        this.gargantuaHandle.material.uniforms.uBetaMax.value = 0.35 + rs * 0.55;
        this.gargantuaHandle.material.uniforms.uOpacity.value =
          rs > 0.08 ? 1.0 : THREE.MathUtils.clamp((rs - 0.02) / 0.06, 0, 1);
        this.gargantuaHandle.material.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;
        this.gargantuaGroup.scale.setScalar(0.56 + rs * 0.32);
      }

      // Dynamic Schwarzschild test clock orbit shrinks as r_s / r approaches the horizon
      const innerR = THREE.MathUtils.lerp(2.14, 1.18, THREE.MathUtils.clamp(rs / 0.98, 0, 1));
      this.innerRing.scale.set(innerR, innerR, 1);
      this.innerHand.position.set(innerR, 0, 0);
      const barStart = innerR * 0.58;
      const barLen = Math.max(0.18, innerR - barStart);
      this.innerBar.scale.set(1, barLen, 1);
      this.innerBar.position.set(barStart + barLen * 0.5, 0, 0);

      const dil = computeTimeDilation(state.dilationSpeedNines, rs);
      // Logarithmic dial scaling so differences between high 9s remain clearly perceptible on screen
      const visualRateDiv = Math.max(1, 1 + Math.log10(Math.max(1, 1 / Math.max(1e-12, dil.properTimeRate))) * 2.4);
      this.clockOuterPivot.rotation.y = -elapsed * 0.92;
      this.innerClockAngle -= dt * (0.92 / visualRateDiv);
      this.clockInnerPivot.rotation.y = this.innerClockAngle;

      const ui = UI_STRINGS[state.locale];
      const cs = portraitClockScale;
      const farCos = Math.cos(this.clockOuterPivot.rotation.y);
      const farSin = Math.sin(this.clockOuterPivot.rotation.y);
      this.tmpClockPosA.set(2.56 * cs * farCos, 0.32, -2.56 * cs * farSin);
      const farScr = ctx.projectToScreen(this.tmpClockPosA);
      labelsOut.push({
        id: "photoid-clock-far",
        text: ui.sceneLabels.clockFar,
        subtext: "1.00×",
        x: farScr.x,
        y: farScr.y,
        visible: farScr.visible,
      });

      const horCos = Math.cos(this.clockInnerPivot.rotation.y);
      const horSin = Math.sin(this.clockInnerPivot.rotation.y);
      this.tmpClockPosB.set(innerR * 1.06 * cs * horCos, -0.18, -innerR * 1.06 * cs * horSin);
      const horScr = ctx.projectToScreen(this.tmpClockPosB);
      const rateSub =
        dil.properTimeRate < 0.01
          ? `${dil.properTimeRate.toExponential(1)}×`
          : `${dil.properTimeRate.toFixed(2)}×`;
      labelsOut.push({
        id: "photoid-clock-horizon",
        text: ui.sceneLabels.clockHorizon,
        subtext: rateSub,
        x: horScr.x,
        y: horScr.y,
        visible: horScr.visible,
        accent: true,
      });
    }
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
