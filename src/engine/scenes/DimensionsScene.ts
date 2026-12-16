/**
 * Act 08 — 4D Hyperslice Ring/Tomb (Volumetric Instanced Tesseract Struts)
 * and Dual-Vector Foil 2D Dimensional Collapse.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import {
  hypersphereSliceRadius,
  project4Dto3D,
  rotate4D,
  type Vec4,
} from "../../domain/frontier";
import {
  useObservatoryStore,
  type ObservatoryState,
} from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  DUAL_VECTOR_FOIL_FRAGMENT,
  DUAL_VECTOR_FOIL_VERTEX,
  MACH_WAKE_FRAGMENT,
  MACH_WAKE_VERTEX,
  SOAP_FILM_4D_FRAGMENT,
  SOAP_FILM_4D_VERTEX,
  createWaveShellMaterial,
} from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

const TESSERACT_VERTS: Vec4[] = Array.from({ length: 16 }, (_, i) => [
  i & 1 ? 1 : -1,
  i & 2 ? 1 : -1,
  i & 4 ? 1 : -1,
  i & 8 ? 1 : -1,
]);

const TESSERACT_EDGES: [number, number][] = [];
for (let i = 0; i < 16; i++) {
  for (let bit = 0; bit < 4; bit++) {
    const j = i | (1 << bit);
    if (j > i) TESSERACT_EDGES.push([i, j]);
  }
}

export class DimensionsScene implements ISceneController {
  readonly actId = "dimensions" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [3.2, 2.6, 5.6],
    target: [0, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.25,
    maxDistance: 55,
  };

  private slice4DGroup = new THREE.Group();
  private flatten2DGroup = new THREE.Group();
  private tesseractStruts: THREE.InstancedMesh;
  private tesseractBeads: THREE.InstancedMesh;
  private vaultOuterShell: THREE.Mesh;
  private droplet4DHull: THREE.Mesh;
  private vaultCore = new THREE.Group();
  private vaultSliceRing: THREE.Mesh;
  private sliceMotes: THREE.Points;
  private flatSunMesh: THREE.Mesh;
  private haloEscapeShip = new THREE.Group();
  private flattenPlane: THREE.Mesh;
  private flattenPlaneMat: THREE.ShaderMaterial;
  private localFlatten = useObservatoryStore.getState().flattenProgress;
  private lastStoreFlatten = this.localFlatten;
  private lastFlattenSyncMs = 0;
  private flattenPlanets: {
    mesh: THREE.Mesh;
    orbit: THREE.Line;
    radius: number;
    speed: number;
    incl: number;
    phase: number;
  }[] = [];

  private tmpRot4: Vec4[] = Array.from({ length: 16 }, () => [0, 0, 0, 0]);
  private tmpProj3: [number, number, number][] = Array.from({ length: 16 }, () => [0, 0, 0]);
  private dummy = new THREE.Object3D();
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpUp = new THREE.Vector3(0, 1, 0);
  private tmpColA = new THREE.Color("#4ebde0");
  private tmpColB = new THREE.Color("#f2be6b");
  private tmpColC = new THREE.Color();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;

    // 1) Volumetric Instanced Metallic Struts + glowing vertices for 4D Tesseract
    const strutGeo = new THREE.CylinderGeometry(0.014, 0.014, 1, 8);
    this.tesseractStruts = new THREE.InstancedMesh(
      strutGeo,
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        roughness: 0.25,
        metalness: 0.72,
        envMap: assets.envMap,
      }),
      TESSERACT_EDGES.length,
    );
    this.slice4DGroup.add(this.tesseractStruts);

    this.tesseractBeads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.044, 14, 10),
      new THREE.MeshBasicMaterial({ color: "#ffffff" }),
      16,
    );
    this.slice4DGroup.add(this.tesseractBeads);

    this.vaultOuterShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 24),
      new THREE.ShaderMaterial({
        vertexShader: SOAP_FILM_4D_VERTEX,
        fragmentShader: SOAP_FILM_4D_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uOpacity: { value: 0.85 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.slice4DGroup.add(this.vaultOuterShell);

    const mCount = 96;
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      const a = (i / mCount) * Math.PI * 2;
      const r = 0.88 + (i % 5) * 0.06;
      mPos[3 * i] = Math.cos(a) * r;
      mPos[3 * i + 1] = ((i % 7) - 3) * 0.06;
      mPos[3 * i + 2] = Math.sin(a) * r;
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    this.sliceMotes = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        color: "#8ce2ff",
        map: assets.coronaTex,
        size: 0.09,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.slice4DGroup.add(this.sliceMotes);

    // Blue Space 4D Droplet Ambush cutaway chrome-mirror hull exposing the strong-force interior core
    const dropPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI;
      const r =
        i === 0 || i === 40
          ? 0
          : Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.72) * 0.56;
      const y = -Math.cos(t) * 0.84 + 0.08;
      dropPts.push(new THREE.Vector2(r, y));
    }
    const dropCutGeo = new THREE.LatheGeometry(dropPts, 48, 0, Math.PI * 1.42);
    dropCutGeo.rotateZ(-Math.PI / 2);
    this.droplet4DHull = new THREE.Mesh(
      dropCutGeo,
      new THREE.MeshPhysicalMaterial({
        color: "#e6f2ff",
        metalness: 1.0,
        roughness: 0.04,
        clearcoat: 1.0,
        envMap: assets.envMap,
        envMapIntensity: 1.45,
        side: THREE.DoubleSide,
      }),
    );
    this.slice4DGroup.add(this.droplet4DHull);

    this.vaultSliceRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({ color: PALETTE.amber }),
    );
    this.vaultSliceRing.rotation.x = Math.PI / 2;
    this.slice4DGroup.add(this.vaultSliceRing);

    const ringMat = new THREE.MeshStandardMaterial({
      color: "#d9a650",
      normalMap: assets.metalNormalTex,
      roughness: 0.26,
      metalness: 0.85,
      envMap: assets.envMap,
    });
    for (let i = 0; i < 3; i++) {
      const mRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.24 - i * 0.045, 0.012, 12, 48),
        ringMat,
      );
      mRing.rotation.set(i * 0.85, i * 0.65, 0);
      this.vaultCore.add(mRing);
    }
    this.vaultCore.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.115, 24, 18),
        createWaveShellMaterial(new THREE.Color(0.55, 1.25, 1.65), 0.85),
      ),
    );
    this.slice4DGroup.add(this.vaultCore);

    // 2) 2D Projection Collapse group with shared NASA / procedural maps
    this.flatSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 32, 20),
      ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K),
    );
    const flatSunLight = new THREE.PointLight("#fff2d6", 3.6, 18, 0.3);
    this.flatten2DGroup.add(this.flatSunMesh, flatSunLight);

    const spec = [
      { r: 1.05, size: 0.12, color: "#b8b0a3", texFile: null, speed: 1.8, incl: 0.28, phase: 0.2 },
      { r: 1.55, size: 0.16, color: "#62a7e8", texFile: "earth.png", speed: 1.15, incl: -0.22, phase: 1.4 },
      { r: 2.15, size: 0.14, color: "#da7956", texFile: "mars.webp", speed: 0.78, incl: 0.34, phase: 2.7 },
      { r: 2.85, size: 0.28, color: "#d6b592", texFile: "jupiter.jpg", speed: 0.45, incl: -0.18, phase: 4.1 },
      { r: 3.55, size: 0.23, color: "#edce8f", texFile: "saturn.jpg", speed: 0.29, incl: 0.25, phase: 5.2 },
    ];
    for (let i = 0; i < spec.length; i++) {
      const s = spec[i];
      const map = s.texFile
        ? assets.loadImageTexture(`./textures/${s.texFile}`)
        : assets.mercuryTex;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(s.size, 28, 18),
        new THREE.MeshStandardMaterial({ map, roughness: 0.78, metalness: 0.05 }),
      );
      if (i === 1) {
        mesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(s.size * 1.03, 22, 14),
            new THREE.MeshStandardMaterial({
              map: assets.earthCloudsTex,
              transparent: true,
              depthWrite: false,
            }),
          ),
        );
      }
      if (i === 4) {
        const sRing = new THREE.Mesh(
          new THREE.RingGeometry(s.size * 1.4, s.size * 2.25, 48),
          new THREE.MeshStandardMaterial({
            map: assets.saturnRingTex,
            side: THREE.DoubleSide,
            transparent: true,
            roughness: 0.8,
          }),
        );
        sRing.rotation.x = Math.PI / 2 - 0.32;
        mesh.add(sRing);
      }
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 96; k++) {
        const a = (k / 96) * Math.PI * 2;
        pts.push(
          new THREE.Vector3(
            Math.cos(a) * s.r,
            Math.sin(a) * s.r * Math.sin(s.incl),
            Math.sin(a) * s.r * Math.cos(s.incl),
          ),
        );
      }
      const orbit = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: s.color, transparent: true, opacity: 0.45 }),
      );
      this.flatten2DGroup.add(mesh, orbit);
      this.flattenPlanets.push({
        mesh,
        orbit,
        radius: s.r,
        speed: s.speed,
        incl: s.incl,
        phase: s.phase,
      });
    }

    this.flattenPlaneMat = new THREE.ShaderMaterial({
      vertexShader: DUAL_VECTOR_FOIL_VERTEX,
      fragmentShader: DUAL_VECTOR_FOIL_FRAGMENT,
      uniforms: { uProgress: { value: 0 }, uTime: { value: 0 } },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.flattenPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(9.6, 9.6),
      this.flattenPlaneMat,
    );
    this.flattenPlane.rotation.x = -Math.PI / 2;
    this.flattenPlane.position.set(3.6, 0.14, 0);
    this.flatten2DGroup.add(this.flattenPlane);

    // Miniature Halo curvature-drive escape ship departing the collapsing 2D painting
    const haloHull = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.26, 12),
      new THREE.MeshStandardMaterial({
        color: "#dce8f5",
        metalness: 0.85,
        roughness: 0.22,
        envMap: assets.envMap,
      }),
    );
    haloHull.rotation.z = -Math.PI / 2;
    const haloWarpRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.095, 0.012, 8, 28),
      new THREE.MeshBasicMaterial({ color: PALETTE.cyan }),
    );
    haloWarpRing.rotation.y = Math.PI / 2;
    haloWarpRing.position.x = -0.04;
    const haloWake = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.092, 0.68, 16, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(0.45, 1.25, 1.85) },
          uOpacity: { value: 0.72 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    haloWake.rotation.z = Math.PI / 2;
    haloWake.position.x = -0.39;
    this.haloEscapeShip.add(haloHull, haloWarpRing, haloWake);
    this.haloEscapeShip.position.set(2.1, 0.45, 1.35);
    this.haloEscapeShip.rotation.y = -0.45;
    this.flatten2DGroup.add(this.haloEscapeShip);

    this.group.add(this.slice4DGroup, this.flatten2DGroup);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: true,
      ambientIntensity: 0.36,
      keyIntensity: 0,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.32,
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
    const ui = UI_STRINGS[state.locale];
    this.slice4DGroup.visible = state.dimMode === "slice4d";
    this.flatten2DGroup.visible = state.dimMode === "flatten2d";

    if (Math.abs(state.flattenProgress - this.lastStoreFlatten) > 0.015) {
      this.localFlatten = state.flattenProgress;
      this.lastStoreFlatten = state.flattenProgress;
    }
    if (state.dimMode === "flatten2d" && state.flattenAnimating) {
      this.localFlatten = (this.localFlatten + dt * 0.12) % 1;
      const nowMs = performance.now();
      if (nowMs - this.lastFlattenSyncMs > 90) {
        this.lastFlattenSyncMs = nowMs;
        this.lastStoreFlatten = this.localFlatten;
        useObservatoryStore.setState({ flattenProgress: this.localFlatten });
      }
    }

    if (state.dimMode === "slice4d") {
      const autoRot = elapsed * 0.28;
      for (let i = 0; i < 16; i++) {
        rotate4D(
          TESSERACT_VERTS[i],
          state.rotXW + autoRot,
          state.rotYW + autoRot * 0.6,
          0.35,
          this.tmpRot4[i],
        );
        project4Dto3D(this.tmpRot4[i], 3.3, this.tmpProj3[i]);
      }

      for (let eIdx = 0; eIdx < TESSERACT_EDGES.length; eIdx++) {
        const [i, j] = TESSERACT_EDGES[eIdx];
        const wi = THREE.MathUtils.clamp((this.tmpRot4[i][3] + 1.5) / 3.0, 0, 1);
        const wj = THREE.MathUtils.clamp((this.tmpRot4[j][3] + 1.5) / 3.0, 0, 1);
        const wMid = (wi + wj) * 0.5;
        this.tmpA.set(this.tmpProj3[i][0], this.tmpProj3[i][1], this.tmpProj3[i][2]);
        this.tmpB.set(this.tmpProj3[j][0], this.tmpProj3[j][1], this.tmpProj3[j][2]);
        this.tmpDir.copy(this.tmpB).sub(this.tmpA);
        const len = Math.max(0.001, this.tmpDir.length());
        this.dummy.position.copy(this.tmpA).addScaledVector(this.tmpDir, 0.5);
        this.dummy.quaternion.setFromUnitVectors(this.tmpUp, this.tmpDir.divideScalar(len));
        this.dummy.scale.set(0.85 + wMid * 0.45, len, 0.85 + wMid * 0.45);
        this.dummy.updateMatrix();
        this.tesseractStruts.setMatrixAt(eIdx, this.dummy.matrix);
        this.tmpColC.copy(this.tmpColA).lerp(this.tmpColB, wMid);
        this.tesseractStruts.setColorAt(eIdx, this.tmpColC);
      }
      this.tesseractStruts.instanceMatrix.needsUpdate = true;
      if (this.tesseractStruts.instanceColor) {
        this.tesseractStruts.instanceColor.needsUpdate = true;
      }

      for (let i = 0; i < 16; i++) {
        const wi = THREE.MathUtils.clamp((this.tmpRot4[i][3] + 1.5) / 3.0, 0, 1);
        this.tmpColC.copy(this.tmpColA).lerp(this.tmpColB, wi);
        this.dummy.position.set(this.tmpProj3[i][0], this.tmpProj3[i][1], this.tmpProj3[i][2]);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(0.85 + wi * 0.45);
        this.dummy.updateMatrix();
        this.tesseractBeads.setMatrixAt(i, this.dummy.matrix);
        this.tesseractBeads.setColorAt(i, this.tmpColC);
      }
      this.tesseractBeads.instanceMatrix.needsUpdate = true;
      if (this.tesseractBeads.instanceColor) {
        this.tesseractBeads.instanceColor.needsUpdate = true;
      }

      const sliceR = hypersphereSliceRadius(1.05, state.sliceW);
      this.vaultOuterShell.visible = sliceR > 0.02;
      this.vaultSliceRing.visible = sliceR > 0.02;
      this.sliceMotes.visible = sliceR > 0.02;
      this.droplet4DHull.visible = sliceR > 0.12;
      if (sliceR > 0.02) {
        this.vaultOuterShell.scale.setScalar(sliceR);
        this.vaultSliceRing.scale.setScalar(sliceR);
        this.sliceMotes.scale.setScalar(sliceR);
        this.sliceMotes.rotation.y = -elapsed * 0.25;
        this.droplet4DHull.scale.setScalar(0.75 + sliceR * 0.28);
        this.droplet4DHull.rotation.y = elapsed * 0.35;
        this.droplet4DHull.rotation.x = 0.25 + state.sliceW * 0.6;
      }
      this.vaultCore.rotation.y = elapsed * 0.7;
      this.vaultCore.rotation.x = elapsed * 0.45;
      if (this.droplet4DHull.visible) {
        const pt = ctx.projectToScreen(this.vaultCore.position);
        labelsOut.push({
          id: "dim-droplet-4d",
          text: ui.sceneLabels.droplet4DInterior,
          x: pt.x,
          y: pt.y,
          visible: pt.visible,
          accent: true,
        });
      }
    } else {
      const f = this.localFlatten;
      this.flattenPlane.position.set(
        THREE.MathUtils.lerp(3.6, 0.2, f),
        -0.02,
        0,
      );
      this.flattenPlaneMat.uniforms.uProgress.value = f;
      this.flattenPlaneMat.uniforms.uTime.value = elapsed;

      const waveWorldR = (0.06 + f * 0.96) * 4.8;
      const distSun = this.flattenPlane.position.length();
      const sunCollapse = THREE.MathUtils.smoothstep(waveWorldR - distSun, -0.35, 0.55);
      const sunSpread = 1 + sunCollapse * 1.4;
      this.flatSunMesh.scale.set(
        sunSpread,
        Math.max(0.004, 1 - sunCollapse * 0.996),
        sunSpread,
      );

      for (const p of this.flattenPlanets) {
        const angle = elapsed * p.speed + p.phase;
        const x = Math.cos(angle) * p.radius;
        const y3d = Math.sin(angle) * p.radius * Math.sin(p.incl);
        const z = Math.sin(angle) * p.radius * Math.cos(p.incl);
        const dWave = Math.hypot(
          x - this.flattenPlane.position.x,
          z - this.flattenPlane.position.z,
        );
        const collapse = THREE.MathUtils.smoothstep(waveWorldR - dWave, -0.35, 0.45);
        const spread = 1 + collapse * 1.4;
        p.mesh.position.set(x, y3d * (1 - collapse), z);
        p.mesh.scale.set(
          spread,
          Math.max(0.004, 1 - collapse * 0.996),
          spread,
        );
        p.orbit.scale.set(1, Math.max(0.001, 1 - collapse), 1);
      }

      const escapeShift = Math.max(0, f - 0.18) * 2.8;
      this.haloEscapeShip.visible = f > 0.12;
      this.haloEscapeShip.position.set(
        2.0 + escapeShift * 0.85,
        0.42 + escapeShift * 0.32,
        1.25 + escapeShift * 0.65,
      );
      if (this.haloEscapeShip.visible) {
        const pt = ctx.projectToScreen(this.haloEscapeShip.position);
        labelsOut.push({
          id: "dim-halo-ship",
          text: ui.sceneLabels.haloEscapeShip,
          x: pt.x,
          y: pt.y,
          visible: pt.visible,
          accent: true,
        });
      }
    }
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
