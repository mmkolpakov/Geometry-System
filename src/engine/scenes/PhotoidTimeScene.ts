/**
 * Act 06 — Relativistic Photoid Strike, Escape Dynamics & Kip-Thorne Gargantua Dilation.
 */

import * as THREE from "three";
import { ASTRO } from "../../domain/constants";
import { hashIndex } from "../../domain/random";
import { computePhotoidImpact } from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { createGargantuaBlackHole, type GargantuaHandle } from "../blackHoleShader";
import { disposeObjectTree } from "../modelUtils";
import { PALETTE } from "../palette";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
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
    pos: [0.4, 2.6, 6.4],
    target: [0, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.6,
    maxDistance: 85,
  };

  private starMesh: THREE.Mesh;
  private starCorona: THREE.Sprite;
  private photoidGroup = new THREE.Group();
  private wakeCone: THREE.Mesh;
  private shockShell: THREE.Mesh;
  private debrisStream: THREE.Points;
  private ejectaMesh: THREE.InstancedMesh;
  private ejectaDummy = new THREE.Object3D();
  private ejectaDirs: THREE.Vector3[] = [];
  private systemPlanets: {
    mesh: THREE.Mesh;
    orbit: THREE.Line;
    radius: number;
    speed: number;
    phase: number;
  }[] = [];
  private clockOuterPivot = new THREE.Group();
  private clockInnerPivot = new THREE.Group();
  private gargantuaHandle: GargantuaHandle;
  private gargantuaGroup = new THREE.Group();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    this.starCorona = ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 3.6);
    this.starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.84, 42, 26),
      ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K),
    );
    this.starMesh.add(this.starCorona);
    this.group.add(this.starMesh);

    this.group.add(new THREE.PointLight("#fff2d6", 3.8, 18, 0.35));

    const pSpecs = [
      { radius: 1.24, size: 0.072, tex: "mars.jpg", speed: 1.35, phase: 0.4, hasRing: false, hasAtmo: false },
      { radius: 1.72, size: 0.095, tex: "earth.png", speed: 0.88, phase: 2.2, hasRing: false, hasAtmo: true },
      { radius: 2.22, size: 0.115, tex: "saturn.jpg", speed: 0.54, phase: 4.5, hasRing: true, hasAtmo: false },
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
            new THREE.ShaderMaterial({
              vertexShader: ATMOSPHERE_RIM_VERTEX,
              fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
              uniforms: {
                uColor: { value: new THREE.Color(0.35, 0.72, 1.35) },
                uIntensity: { value: 1.25 },
              },
              transparent: true,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          ),
        );
      }
      if (ps.hasRing) {
        const sRing = new THREE.Mesh(
          new THREE.RingGeometry(ps.size * 1.35, ps.size * 2.15, 42),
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
      this.group.add(pMesh, pOrbit);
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
      new THREE.DodecahedronGeometry(0.065, 0),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.45, 0.76, 0.28),
        transparent: true,
        opacity: 0.88,
      }),
      ejCount,
    );
    this.ejectaMesh.visible = false;
    this.group.add(this.ejectaMesh);

    this.shockShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(1.4, 0.72, 0.3) },
          uOpacity: { value: 0.22 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shockShell.visible = false;
    this.group.add(this.shockShell);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.9, 2.4) }),
    );
    this.wakeCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 2.6, 32, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.55, 1.25, 1.65) },
          uOpacity: { value: 0.58 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.wakeCone.rotation.z = -Math.PI / 2;
    this.wakeCone.position.x = -1.32;
    this.photoidGroup.add(core, this.wakeCone);
    this.group.add(this.photoidGroup);

    const debCount = 120;
    const debGeo = new THREE.BufferGeometry();
    debGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(debCount * 3), 3));
    this.debrisStream = new THREE.Points(
      debGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(1.35, 0.82, 0.42),
        map: assets.coronaTex,
        size: 0.14,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.group.add(this.debrisStream);

    this.gargantuaHandle = createGargantuaBlackHole(2.55);
    this.gargantuaGroup.add(this.gargantuaHandle.mesh);
    this.gargantuaGroup.position.set(2.95, 0.15, -0.75);
    this.gargantuaGroup.rotation.z = -0.14;
    this.gargantuaGroup.scale.setScalar(0.84);
    this.group.add(this.gargantuaGroup);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.92, 0.01, 10, 96),
      new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.3 }),
    );
    outerRing.rotation.x = Math.PI / 2;
    this.group.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.009, 10, 96),
      new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.36 }),
    );
    innerRing.rotation.x = Math.PI / 2;
    this.group.add(innerRing);

    const tickPts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tickPts.push(
        Math.cos(a) * 1.82,
        0,
        Math.sin(a) * 1.82,
        Math.cos(a) * 2.02,
        0,
        Math.sin(a) * 2.02,
      );
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPts, 3));
    this.group.add(
      new THREE.LineSegments(
        tickGeo,
        new THREE.LineBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.28 }),
      ),
    );

    const outerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.078, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.05, 0.52) }),
    );
    outerHand.position.set(1.92, 0, 0);
    this.clockOuterPivot.add(outerHand);

    const innerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.58, 1.18, 1.42) }),
    );
    innerHand.position.set(1.48, 0, 0);
    this.clockInnerPivot.add(innerHand);

    this.group.add(this.clockOuterPivot, this.clockInnerPivot);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: false,
      ambientIntensity: 0.48,
      keyIntensity: 1.35,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.28,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  update(_dt: number, elapsed: number, state: ObservatoryState): void {
    const metrics = computePhotoidImpact(
      Math.pow(10, state.photoidMassExp),
      state.photoidSpeedNines,
    );
    const cycle = (elapsed / 4.8) % 1;
    const approachFrac = Math.min(1, cycle / 0.62);
    this.photoidGroup.visible = cycle < 0.64;
    this.photoidGroup.position.set(-5.2 + approachFrac * 5.2, 0, 0);

    const beamWidth = Math.max(
      0.14,
      1.15 / Math.pow(Math.log10(metrics.gamma + 1) + 1, 0.85),
    );
    this.wakeCone.scale.set(beamWidth, 1, beamWidth);

    const postCycle = (cycle - 0.58) / 0.4;
    const strength = Math.min(
      1,
      Math.log10(metrics.ratioToSunBinding * 100 + 1) / 3,
    );
    this.shockShell.visible = postCycle > 0 && postCycle < 1 && strength > 0.12;
    if (this.shockShell.visible) {
      this.shockShell.scale.setScalar(0.85 + postCycle * (1.1 + strength * 0.9));
      const sm = this.shockShell.material as THREE.ShaderMaterial;
      (sm.uniforms.uColor.value as THREE.Color).setRGB(
        metrics.canUnbindSun ? 1.55 : 1.15,
        metrics.canUnbindSun ? 0.65 : 0.88,
        0.28,
      );
      sm.uniforms.uOpacity.value = Math.sin(postCycle * Math.PI) * 0.24;
    }

    const unboundPhase =
      metrics.canUnbindSun && postCycle > 0
        ? THREE.MathUtils.smoothstep(postCycle, 0.0, 0.82) *
          (1 - THREE.MathUtils.smoothstep(postCycle, 0.82, 1.0))
        : 0;
    this.starMesh.scale.setScalar(1 + unboundPhase * 0.42);
    (this.starCorona.material as THREE.SpriteMaterial).opacity =
      0.56 * (1 - unboundPhase * 0.55);

    this.ejectaMesh.visible = unboundPhase > 0.02;
    if (this.ejectaMesh.visible) {
      const d = this.ejectaDummy;
      for (let i = 0; i < this.ejectaDirs.length; i++) {
        const dir = this.ejectaDirs[i];
        const dist = 0.72 + unboundPhase * (1.65 + (i % 7) * 0.35);
        d.position.set(dir.x * dist, dir.y * dist, dir.z * dist);
        d.rotation.set(elapsed + i, elapsed * 0.7 + i, 0);
        d.scale.setScalar(Math.max(0.15, 1 - unboundPhase * 0.65));
        d.updateMatrix();
        this.ejectaMesh.setMatrixAt(i, d.matrix);
      }
      this.ejectaMesh.instanceMatrix.needsUpdate = true;
      (this.ejectaMesh.material as THREE.MeshBasicMaterial).opacity =
        0.9 * (1 - unboundPhase * 0.4);
    }

    for (let i = 0; i < this.systemPlanets.length; i++) {
      const sp = this.systemPlanets[i];
      const ang = elapsed * sp.speed + sp.phase;
      const ox = Math.cos(ang) * sp.radius;
      const oz = Math.sin(ang) * sp.radius;
      const escapeDist = unboundPhase * (1.55 + i * 0.65);
      sp.mesh.position.set(ox + -Math.sin(ang) * escapeDist, 0, oz + Math.cos(ang) * escapeDist);
      (sp.orbit.material as THREE.LineBasicMaterial).opacity =
        0.24 * (1 - unboundPhase * 0.85);
    }

    const debAttr = this.debrisStream.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    for (let i = 0; i < debAttr.count; i++) {
      const ph = (i / debAttr.count + elapsed * 0.18) % 1;
      const a = ph * Math.PI * 2 + i * 0.31;
      const rad = 1.05 + ((i * 7) % 19) * 0.08 + Math.sin(ph * Math.PI) * 0.25;
      debAttr.setXYZ(
        i,
        Math.cos(a) * rad,
        Math.sin(i * 1.3 + elapsed * 0.6) * 0.14,
        Math.sin(a) * rad,
      );
    }
    debAttr.needsUpdate = true;

    const rs = state.dilationRsRatio;
    this.gargantuaGroup.visible = rs > 0.02;
    if (this.gargantuaGroup.visible) {
      this.gargantuaHandle.material.uniforms.uTime.value = elapsed;
      this.gargantuaHandle.material.uniforms.uBetaMax.value = 0.35 + rs * 0.55;
      this.gargantuaHandle.material.uniforms.uOpacity.value = Math.min(0.98, 0.55 + rs * 0.55);
      this.gargantuaGroup.scale.setScalar(0.58 + rs * 0.42);
    }

    const totalDilation =
      Math.min(24, Math.max(1, metrics.gamma)) /
      Math.sqrt(Math.max(0.02, 1 - rs));
    this.clockOuterPivot.rotation.y = -elapsed * 0.85;
    this.clockInnerPivot.rotation.y = -elapsed * (0.85 / totalDilation);
  }

  dispose(ctx: EngineContext): void {
    disposeObjectTree(
      this.group,
      ctx.assets.protectedTextures,
      ctx.assets.protectedGeometries,
    );
  }
}
