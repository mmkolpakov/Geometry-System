/**
 * Act 06 — Relativistic Photoid Strike, Escape Dynamics & Kip-Thorne Gargantua Dilation.
 */

import * as THREE from "three";
import { ASTRO } from "../../domain/constants";
import { hashIndex } from "../../domain/random";
import { computePhotoidImpact } from "../../domain/sagaPhysics";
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
  createAtmosphereRimMaterial,
} from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
} from "../types";

export class PhotoidTimeScene implements ISceneController {
  readonly actId = "photoid-time" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [-0.85, 3.2, 10.8],
    target: [-0.85, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.25,
    maxDistance: 65,
  };

  private starRoot = new THREE.Group();
  private starMesh: THREE.Mesh;
  private starCorona: THREE.Sprite;
  private starCoronaShell: THREE.Mesh;
  private photoidGroup = new THREE.Group();
  private wakeCone: THREE.Mesh;
  private shockShell: THREE.Mesh;
  private plasmaShell: THREE.Mesh;
  private plasmaMat: THREE.ShaderMaterial;
  private debrisStream: THREE.Points;
  private debrisMat: THREE.ShaderMaterial;
  private ejectaMesh: THREE.InstancedMesh;
  private ejectaDummy = new THREE.Object3D();
  private ejectaDirs: THREE.Vector3[] = [];
  private clockRoot!: THREE.Group;
  private systemPlanets: {
    mesh: THREE.Mesh;
    orbit: THREE.Line;
    radius: number;
    speed: number;
    phase: number;
  }[] = [];
  private clockOuterPivot = new THREE.Group();
  private clockInnerPivot = new THREE.Group();
  private innerClockAngle = 0;
  private gargantuaHandle: GargantuaHandle;
  private gargantuaGroup = new THREE.Group();
  private lastFocusCounter = 0;
  private lastReplayCounter = 0;
  private replayOffset = 0;
  private lastElapsed = 0;
  private cachedMassExp = Number.NaN;
  private cachedSpeedNines = Number.NaN;
  private cachedMetrics = computePhotoidImpact(Math.pow(10, 18), 10);

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    this.starRoot.position.set(-2.2, 0, 0);
    this.group.add(this.starRoot);

    this.starCorona = ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 3.6);
    this.starCoronaShell = ctx.createCoronaShell(ASTRO.SOLAR_TEFF_K, 1.42);
    const starFlare = ctx.createAnamorphicFlare(ASTRO.SOLAR_TEFF_K, 4.8, 1.1, 0.30);
    this.starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 42, 26),
      ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K),
    );
    this.starMesh.add(this.starCorona, this.starCoronaShell, starFlare);
    this.starRoot.add(this.starMesh);

    this.starRoot.add(new THREE.PointLight("#fff2d6", 3.8, 20, 0.35));

    const pSpecs = [
      { radius: 1.48, size: 0.026, tex: "mars.webp", speed: 1.18, phase: 0.4, hasRing: false, hasAtmo: false },
      { radius: 1.94, size: 0.036, tex: "earth.png", speed: 0.78, phase: 2.2, hasRing: false, hasAtmo: true },
      { radius: 2.48, size: 0.048, tex: "saturn.jpg", speed: 0.49, phase: 4.5, hasRing: true, hasAtmo: false },
    ];
    for (const ps of pSpecs) {
      const tex = assets.loadImageTexture(`./textures/${ps.tex}`);
      const pMesh = new THREE.Mesh(
        new THREE.SphereGeometry(ps.size, 24, 16),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.04 }),
      );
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
              new THREE.Vector3(-2.2, 0, 0),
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
        new THREE.LineBasicMaterial({ color: "#8ca4c8", transparent: true, opacity: 0.22 }),
      );
      this.starRoot.add(pMesh, pOrbit);
      this.systemPlanets.push({
        mesh: pMesh,
        orbit: pOrbit,
        radius: ps.radius,
        speed: ps.speed,
        phase: ps.phase,
      });
    }

    const ejCount = 48;
    for (let i = 0; i < ejCount; i++) {
      const u = hashIndex(i, 1);
      const v = hashIndex(i, 2);
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      this.ejectaDirs.push(
        new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) + 0.35,
          Math.cos(phi) * 0.55,
          Math.sin(phi) * Math.sin(theta),
        ).normalize(),
      );
    }
    this.ejectaMesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.028, 0.34, 8).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.45, 0.76, 0.28),
        transparent: true,
        opacity: 0.88,
      }),
      ejCount,
    );
    this.ejectaMesh.visible = false;
    this.starRoot.add(this.ejectaMesh);

    this.shockShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: PHOTOID_DEBRIS_VERTEX,
        fragmentShader: PHOTOID_DEBRIS_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uOpacity: { value: 0.48 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shockShell.visible = false;
    this.starRoot.add(this.shockShell);

    this.plasmaMat = new THREE.ShaderMaterial({
      vertexShader: PLASMA_DETONATION_VERTEX,
      fragmentShader: PLASMA_DETONATION_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uProgress: { value: 0 },
        uCoreColor: { value: new THREE.Color(1.9, 1.65, 1.05) },
        uOuterColor: { value: new THREE.Color(1.35, 0.42, 0.08) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.plasmaShell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 28, 18), this.plasmaMat);
    this.plasmaShell.visible = false;
    this.starRoot.add(this.plasmaShell);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.048, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 2.15, 2.65) }),
    );
    const photoidFlare = ctx.createAnamorphicFlare(11000, 1.15, 0.24, 0.38);
    this.wakeCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.22, 2.4, 28, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(0.55, 1.38, 2.05) },
          uOpacity: { value: 0.78 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.wakeCone.rotation.z = -Math.PI / 2;
    this.wakeCone.position.x = -1.2;
    this.photoidGroup.add(core, photoidFlare, this.wakeCone);
    this.starRoot.add(this.photoidGroup);

    const debCount = 120;
    const debSeeds = new Float32Array(debCount * 4);
    for (let i = 0; i < debCount; i++) {
      debSeeds[4 * i] = i / debCount;
      debSeeds[4 * i + 1] = ((i * 7) % 19) * 0.08;
      debSeeds[4 * i + 2] = i * 0.31;
      debSeeds[4 * i + 3] = i * 1.3;
    }
    const debGeo = new THREE.BufferGeometry();
    debGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(debCount * 3), 3));
    debGeo.setAttribute("aSeed", new THREE.BufferAttribute(debSeeds, 4));
    this.debrisMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime;
        uniform float uPostCycle;
        varying float vAlpha;
        void main() {
          float ph = fract(aSeed.x + uTime * 0.18);
          float a = ph * 6.2831853 + aSeed.z;
          float rad = 0.72 + aSeed.y + uPostCycle * 1.45 + sin(ph * 3.14159) * 0.22;
          vec3 pos = vec3(cos(a) * rad, sin(aSeed.w + uTime * 0.6) * 0.14, sin(a) * rad);
          vAlpha = smoothstep(0.0, 0.15, uPostCycle) * (1.0 - smoothstep(0.7, 1.0, uPostCycle));
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 2.0, 11.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv);
          if (r > 0.5 || vAlpha < 0.01) discard;
          float core = exp(-r * r * 20.0);
          gl_FragColor = vec4(1.35, 0.82, 0.42, core * vAlpha * 0.72);
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uPostCycle: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.debrisStream = new THREE.Points(debGeo, this.debrisMat);
    this.debrisStream.frustumCulled = false;
    this.starRoot.add(this.debrisStream);

    this.gargantuaHandle = createGargantuaBlackHole(
      2.95,
      ctx.isSoftwareRenderer,
      ctx.assets.milkyWayTex,
    );
    this.gargantuaGroup.add(this.gargantuaHandle.mesh);
    this.gargantuaGroup.position.set(3.8, 0.15, -0.5);
    this.gargantuaGroup.rotation.z = -0.14;
    this.gargantuaGroup.scale.setScalar(0.56);
    this.group.add(this.gargantuaGroup);

    const clockRoot = new THREE.Group();
    this.clockRoot = clockRoot;
    clockRoot.position.set(
      this.gargantuaGroup.position.x,
      this.gargantuaGroup.position.y + 0.14,
      this.gargantuaGroup.position.z,
    );
    this.group.add(clockRoot);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.74, 0.011, 10, 96),
      new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.28 }),
    );
    outerRing.rotation.x = Math.PI / 2;
    clockRoot.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.22, 0.011, 10, 96),
      new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.30 }),
    );
    innerRing.rotation.x = Math.PI / 2;
    clockRoot.add(innerRing);

    const tickPts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tickPts.push(
        Math.cos(a) * 2.64,
        0,
        Math.sin(a) * 2.64,
        Math.cos(a) * 2.86,
        0,
        Math.sin(a) * 2.86,
      );
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPts, 3));
    clockRoot.add(
      new THREE.LineSegments(
        tickGeo,
        new THREE.LineBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.22 }),
      ),
    );

    const outerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.084, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.05, 0.52) }),
    );
    outerHand.position.set(2.74, 0, 0);
    this.clockOuterPivot.add(outerHand);

    const innerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.072, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.58, 1.18, 1.42) }),
    );
    innerHand.position.set(2.22, 0, 0);
    this.clockInnerPivot.add(innerHand);

    clockRoot.add(this.clockOuterPivot, this.clockInnerPivot);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: true,
      ambientIntensity: 0.24,
      keyIntensity: 0,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.34,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  update(dt: number, elapsed: number, state: ObservatoryState, ctx: EngineContext): void {
    this.lastElapsed = elapsed;
    if (state.photoidReplayCounter !== this.lastReplayCounter) {
      this.lastReplayCounter = state.photoidReplayCounter;
      this.replayOffset = this.lastElapsed;
    }
    if (state.photoidFocusCounter !== this.lastFocusCounter) {
      this.lastFocusCounter = state.photoidFocusCounter;
      if (state.photoidFocus === "gargantua" && state.dilationRsRatio > 0.02) {
        ctx.flyToPoint(this.gargantuaGroup.position, 4.4);
      } else {
        ctx.flyToPoint(new THREE.Vector3(-1.8, 0, 0), 7.2);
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
    const period = 4.8;
    const cycle = (simElapsed / period) % 1;
    // Pinpoint Photoid pierces right into the core [0..0.44], triggering core tension delay [0.44..0.54] before disruption
    const approachFrac = Math.min(1, cycle / 0.44);
    this.photoidGroup.visible = cycle < 0.48;
    this.photoidGroup.position.set(-5.2 + approachFrac * 5.38, 0, 0);

    const beamWidth = Math.max(
      0.1,
      (0.56 / Math.pow(Math.log10(metrics.gamma + 1) + 1, 0.85)),
    );
    this.wakeCone.scale.set(beamWidth, 1, beamWidth);

    const penetrationDelay = cycle >= 0.44 && cycle < 0.54 ? (cycle - 0.44) / 0.1 : 0;
    const postCycle = Math.max(0, (cycle - 0.54) / 0.44);
    const strength = Math.min(
      1,
      Math.log10(metrics.ratioToSunBinding * 100 + 1) / 3,
    );
    this.shockShell.visible = postCycle > 0 && postCycle < 1 && strength > 0.12;
    if (this.shockShell.visible) {
      this.shockShell.scale.setScalar(0.65 + postCycle * (1.45 + strength * 1.15));
      const sm = this.shockShell.material as THREE.ShaderMaterial;
      sm.uniforms.uOpacity.value = Math.sin(postCycle * Math.PI) * 0.58;
    }

    this.plasmaShell.visible = postCycle > 0 && postCycle < 0.85 && metrics.canUnbindSun;
    if (this.plasmaShell.visible) {
      const pProg = postCycle / 0.85;
      // Cap plasma shell cleanly below innermost planet orbit (1.48) so unconsumed planets never render inside it
      this.plasmaShell.scale.setScalar(0.68 + pProg * 0.62);
      this.plasmaMat.uniforms.uProgress.value = pProg;
      this.plasmaMat.uniforms.uOpacity.value = Math.sin(pProg * Math.PI) * 0.86;
    }

    const unboundPhase =
      metrics.canUnbindSun && postCycle > 0
        ? Math.min(1, postCycle)
        : 0;
    const flash = unboundPhase > 0 ? Math.sin(Math.min(1, unboundPhase) * Math.PI) : 0;
    const corePulse = penetrationDelay > 0 ? 1 + Math.sin(penetrationDelay * 24) * 0.045 + penetrationDelay * 0.08 : 1;
    this.starMesh.scale.setScalar(corePulse + flash * 0.44);
    (this.starCorona.material as THREE.SpriteMaterial).opacity =
      0.56 * (1 - flash * 0.55);

    this.ejectaMesh.visible = unboundPhase > 0.02 && unboundPhase < 0.96;
    if (this.ejectaMesh.visible) {
      const d = this.ejectaDummy;
      for (let i = 0; i < this.ejectaDirs.length; i++) {
        const dir = this.ejectaDirs[i];
        const dist = 0.65 + unboundPhase * (1.85 + (i % 7) * 0.35);
        d.position.set(dir.x * dist, dir.y * dist, dir.z * dist);
        d.lookAt(dir.x * (dist + 1.0), dir.y * (dist + 1.0), dir.z * (dist + 1.0));
        const s = Math.max(0.18, 1 - unboundPhase * 0.65);
        d.scale.set(s, s, s * (1.1 + unboundPhase * 1.4));
        d.updateMatrix();
        this.ejectaMesh.setMatrixAt(i, d.matrix);
      }
      this.ejectaMesh.instanceMatrix.needsUpdate = true;
      (this.ejectaMesh.material as THREE.MeshBasicMaterial).opacity =
        0.9 * (1 - unboundPhase * 0.5);
    }

    const cycleIndex = Math.floor(simElapsed / period);
    const impactElapsed = (cycleIndex + 0.52) * period;
    for (let i = 0; i < this.systemPlanets.length; i++) {
      const sp = this.systemPlanets[i];
      if (metrics.canUnbindSun && cycle > 0.52) {
        const theta0 = impactElapsed * sp.speed + sp.phase;
        const ox = Math.cos(theta0) * sp.radius;
        const oz = Math.sin(theta0) * sp.radius;
        const vMag = Math.sqrt(1.65 / sp.radius) * 1.35;
        const escapeDist = (cycle - 0.52) * period * vMag;
        const resetFade = postCycle > 0.84 ? (1 - postCycle) / 0.16 : 1;
        sp.mesh.position.set(
          ox - Math.sin(theta0) * escapeDist,
          0,
          oz + Math.cos(theta0) * escapeDist,
        );
        sp.mesh.scale.setScalar(Math.max(0.05, resetFade));
        (sp.orbit.material as THREE.LineBasicMaterial).opacity = 0.06;
      } else {
        const ang = simElapsed * sp.speed + sp.phase;
        sp.mesh.position.set(Math.cos(ang) * sp.radius, 0, Math.sin(ang) * sp.radius);
        sp.mesh.scale.setScalar(1);
        (sp.orbit.material as THREE.LineBasicMaterial).opacity = 0.24;
      }
    }

    this.debrisStream.visible = postCycle > 0.01 && postCycle < 0.98;
    this.debrisMat.uniforms.uTime.value = simElapsed;
    this.debrisMat.uniforms.uPostCycle.value = postCycle;

    const rs = state.dilationRsRatio;
    this.gargantuaGroup.visible = rs > 0.02;
    this.clockRoot.visible = this.gargantuaGroup.visible;
    if (this.gargantuaGroup.visible) {
      this.gargantuaHandle.material.uniforms.uTime.value = elapsed;
      this.gargantuaHandle.material.uniforms.uBetaMax.value = 0.35 + rs * 0.55;
      this.gargantuaHandle.material.uniforms.uOpacity.value = Math.min(0.98, 0.55 + rs * 0.55);
      this.gargantuaHandle.material.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;
      this.gargantuaGroup.scale.setScalar(0.46 + rs * 0.28);
    }

    const totalDilation =
      Math.min(24, Math.max(1, metrics.gamma)) /
      Math.sqrt(Math.max(0.02, 1 - rs));
    this.clockOuterPivot.rotation.y = -elapsed * 0.85;
    this.innerClockAngle -= dt * (0.85 / totalDilation);
    this.clockInnerPivot.rotation.y = this.innerClockAngle;
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
