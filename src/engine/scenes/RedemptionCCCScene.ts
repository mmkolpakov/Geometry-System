/**
 * Act 10 — Redemption of Time:
 * Complete 25-Patch Fermat Quintic Calabi–Yau (z1^5 + z2^5 = 1),
 * M^4 x CY_6 Compactification Lattice & Penrose Conformal Cyclic Cosmology (CCC).
 */

import * as THREE from "three";
import { hashIndex } from "../../domain/random";
import { calabiYauQuinticPoint4D } from "../../domain/sagaPhysics";
import { UI_STRINGS } from "../../content/uiStrings";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  CALABI_YAU_FRAGMENT,
  CALABI_YAU_VERTEX,
  createAtmosphereRimMaterial,
} from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

const CY_N = 5;
const CY_U_STEPS = 26;
const CY_V_STEPS = 24;
const PATCH_COUNT = CY_N * CY_N; // All 25 Fermat quintic coordinate sheets
const PATCH_VERTS = (CY_U_STEPS + 1) * (CY_V_STEPS + 1);
const SURF_VERT_COUNT = PATCH_COUNT * PATCH_VERTS;

export class RedemptionCCCScene implements ISceneController {
  readonly actId = "redemption-time" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [1.2, 3.6, 8.2],
    target: [0, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.25,
    maxDistance: 85,
  };

  private cyGroup = new THREE.Group();
  private cyMesh: THREE.Mesh;
  private aeonPivots: THREE.Group[] = [];
  private compactGroup = new THREE.Group();
  private cccHourglassGroup = new THREE.Group();
  private cccHawkingRings: THREE.Mesh[] = [];
  private cosmicWebPoints: THREE.Points;
  private cosmicWebMat: THREE.ShaderMaterial;
  private planetBlueGroup = new THREE.Group();
  private cccUniformTime = { value: 0 };
  private lastAlpha = -1;
  private tmpPosA = new THREE.Vector3();
  private tmpPosB = new THREE.Vector3();
  private tmpPosC = new THREE.Vector3();
  private tmpCyPt: [number, number, number, number] = [0, 0, 0, 0];

  constructor(ctx: EngineContext) {
    const sGeo = new THREE.BufferGeometry();
    const surfPos = new Float32Array(SURF_VERT_COUNT * 3);
    const surfHiddenW = new Float32Array(SURF_VERT_COUNT);
    const surfPatchUv = new Float32Array(SURF_VERT_COUNT * 2);
    const surfIndices: number[] = [];

    let baseVertex = 0;
    const stride = CY_V_STEPS + 1;
    for (let k1 = 0; k1 < CY_N; k1++) {
      for (let k2 = 0; k2 < CY_N; k2++) {
        for (let iu = 0; iu <= CY_U_STEPS; iu++) {
          for (let iv = 0; iv <= CY_V_STEPS; iv++) {
            const vIdx = baseVertex + iu * stride + iv;
            surfPatchUv[vIdx * 2] = iu / CY_U_STEPS;
            surfPatchUv[vIdx * 2 + 1] = iv / CY_V_STEPS;
          }
        }
        for (let iu = 0; iu < CY_U_STEPS; iu++) {
          for (let iv = 0; iv < CY_V_STEPS; iv++) {
            const a = baseVertex + iu * stride + iv;
            const b = a + stride;
            surfIndices.push(a, b, a + 1, b, b + 1, a + 1);
          }
        }
        baseVertex += PATCH_VERTS;
      }
    }

    sGeo.setAttribute("position", new THREE.BufferAttribute(surfPos, 3));
    sGeo.setAttribute("aHiddenW", new THREE.BufferAttribute(surfHiddenW, 1));
    sGeo.setAttribute("aPatchUv", new THREE.BufferAttribute(surfPatchUv, 2));
    sGeo.setIndex(surfIndices);
    sGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);

    this.cyMesh = new THREE.Mesh(
      sGeo,
      new THREE.ShaderMaterial({
        vertexShader: CALABI_YAU_VERTEX,
        fragmentShader: CALABI_YAU_FRAGMENT,
        side: THREE.DoubleSide,
        transparent: false,
        depthWrite: true,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );

    this.cyGroup.add(this.cyMesh);
    this.group.add(this.cyGroup);

    // M^4 x CY_6 Compactification lattice (instanced 27 Minkowski grid nodes + halos in 2 draw calls)
    const latticeSpacing = 1.65;
    const nodeGeo = new THREE.TorusKnotGeometry(0.135, 0.032, 48, 8, 2, 3);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: "#5fd0f0",
      emissive: "#1b5e7a",
      emissiveIntensity: 0.62,
      roughness: 0.24,
      metalness: 0.68,
    });
    const haloGeo = new THREE.TorusGeometry(0.26, 0.012, 8, 28);
    const haloMat = new THREE.MeshBasicMaterial({
      color: PALETTE.amber,
      transparent: true,
      opacity: 0.7,
    });
    const compactNodesInst = new THREE.InstancedMesh(nodeGeo, nodeMat, 27);
    const compactHalosInst = new THREE.InstancedMesh(haloGeo, haloMat, 27);
    const instDummy = new THREE.Object3D();
    let instIdx = 0;
    const gridPos: number[] = [];
    for (let ix = -1; ix <= 1; ix++) {
      for (let iy = -1; iy <= 1; iy++) {
        for (let iz = -1; iz <= 1; iz++) {
          const x = ix * latticeSpacing;
          const y = iy * latticeSpacing * 0.72;
          const z = iz * latticeSpacing;
          instDummy.position.set(x, y, z);
          instDummy.rotation.set(0, 0, 0);
          instDummy.updateMatrix();
          compactNodesInst.setMatrixAt(instIdx, instDummy.matrix);
          instDummy.rotation.set(ix * 0.5, iz * 0.5, 0);
          instDummy.updateMatrix();
          compactHalosInst.setMatrixAt(instIdx, instDummy.matrix);
          instIdx++;

          if (ix < 1) gridPos.push(x, y, z, x + latticeSpacing, y, z);
          if (iy < 1) gridPos.push(x, y, z, x, y + latticeSpacing * 0.72, z);
          if (iz < 1) gridPos.push(x, y, z, x, y, z + latticeSpacing);
        }
      }
    }
    compactNodesInst.instanceMatrix.needsUpdate = true;
    compactHalosInst.instanceMatrix.needsUpdate = true;
    this.compactGroup.add(compactNodesInst, compactHalosInst);
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPos, 3));
    this.compactGroup.add(
      new THREE.LineSegments(
        gridGeo,
        new THREE.LineBasicMaterial({ color: "#4ebde0", transparent: true, opacity: 0.36 }),
      ),
    );
    this.compactGroup.visible = false;
    this.group.add(this.compactGroup);

    // Penrose Conformal Cyclic Cosmology (CCC) Light-Cone Hourglass & Hawking Rings
    const makeLightConeMaterial = (colRgb: [number, number, number]) =>
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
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
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
            float fresnel = pow(1.0 - ndv, 1.85);
            float az = vUv.x * 16.0;
            float ax = vUv.y * 10.0 - uTime * 0.45;
            float fwAz = max(fwidth(az), 0.02);
            float fwAx = max(fwidth(ax), 0.02);
            float meridian = 1.0 - smoothstep(0.0, fwAz * 1.45, abs(fract(az - 0.5) - 0.5));
            float slice = 1.0 - smoothstep(0.0, fwAx * 1.45, abs(fract(ax - 0.5) - 0.5));
            float axialFade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
            float lum = 0.20 + fresnel * 0.52 + meridian * 0.62 + slice * 0.52;
            float alpha = clamp(axialFade * (0.14 + fresnel * 0.38 + meridian * 0.32 + slice * 0.26), 0.0, 0.62);
            if (alpha < 0.008) discard;
            gl_FragColor = vec4(uColor * lum, alpha);
          }
        `,
        uniforms: {
          uTime: this.cccUniformTime,
          uColor: { value: new THREE.Color(...colRgb) },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });

    const pastAeonCone = new THREE.Mesh(
      new THREE.ConeGeometry(2.4, 2.3, 48, 1, true),
      makeLightConeMaterial([1.15, 0.74, 0.32]),
    );
    pastAeonCone.position.y = -1.18;
    const nextAeonCone = new THREE.Mesh(
      new THREE.ConeGeometry(2.4, 2.3, 48, 1, true),
      makeLightConeMaterial([0.32, 0.82, 1.15]),
    );
    nextAeonCone.rotation.x = Math.PI;
    nextAeonCone.position.y = 1.18;
    const crossoverDisk = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 64),
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float r = length(vUv - 0.5) * 2.0;
            float ripple = 0.5 + 0.5 * sin(r * 26.0 - uTime * 2.2);
            float env = exp(-r * r * 3.2) * (1.0 - smoothstep(0.72, 1.0, r));
            float alpha = clamp(env * (0.34 + 0.48 * ripple), 0.0, 0.75);
            if (alpha < 0.008) discard;
            vec3 col = mix(vec3(0.45, 0.88, 1.18), vec3(1.18, 0.86, 0.48), exp(-r * 3.0));
            gl_FragColor = vec4(col * (0.75 + 0.55 * ripple), alpha);
          }
        `,
        uniforms: { uTime: this.cccUniformTime },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    crossoverDisk.rotation.x = Math.PI / 2;
    this.cccHourglassGroup.add(pastAeonCone, nextAeonCone, crossoverDisk);
    for (let h = 0; h < 3; h++) {
      const hRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.65 + h * 0.62, 0.014, 10, 64),
        new THREE.MeshBasicMaterial({
          color: h === 1 ? PALETTE.cyan : PALETTE.amberBright,
          transparent: true,
          opacity: 0.72,
        }),
      );
      hRing.rotation.x = Math.PI / 2;
      this.cccHourglassGroup.add(hRing);
      this.cccHawkingRings.push(hRing);
    }
    this.cccHourglassGroup.visible = false;
    this.group.add(this.cccHourglassGroup);

    // 3,000-particle GPU Cosmic Web filament field (zero per-frame CPU loop or buffer uploads!)
    const webCount = 3000;
    const webPos = new Float32Array(webCount * 3);
    const webSeed = new Float32Array(webCount);
    for (let i = 0; i < webCount; i++) {
      const arm = i % 5;
      const t = hashIndex(i, 1);
      const u = hashIndex(i, 2);
      const v = hashIndex(i, 3);
      const r = 0.85 + Math.pow(t, 0.72) * 5.2;
      const theta = arm * ((Math.PI * 2) / 5) + r * 0.62 + (u - 0.5) * 1.15;
      const y = (v - 0.5) * 2.8 * (0.45 + 0.55 * (1 - Math.min(1, r / 6.0)));
      webPos[i * 3] = Math.cos(theta) * r;
      webPos[i * 3 + 1] = y;
      webPos[i * 3 + 2] = Math.sin(theta) * r;
      webSeed[i] = hashIndex(i, 7) * 6.28318;
    }
    const webGeo = new THREE.BufferGeometry();
    webGeo.setAttribute("position", new THREE.BufferAttribute(webPos, 3));
    webGeo.setAttribute("aSeed", new THREE.BufferAttribute(webSeed, 1));
    this.cosmicWebMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0.5 },
        uOpacity: { value: 0.52 },
        uMap: { value: ctx.assets.coronaTex },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uProgress;
        varying float vFlicker;
        void main() {
          float contraction = uProgress > 0.78
            ? mix(1.0, 0.24, (uProgress - 0.78) / 0.22)
            : mix(1.16, 0.92, uProgress / 0.78);
          vec3 p = position * vec3(contraction, uProgress > 0.78 ? contraction : 1.0, contraction);
          vFlicker = 0.68 + 0.32 * sin(aSeed + uTime * 1.5);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 1.5, 9.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uProgress;
        uniform float uOpacity;
        varying float vFlicker;
        void main() {
          float texA = texture2D(uMap, gl_PointCoord).a;
          if (texA < 0.02) discard;
          vec3 col10d = vec3(1.18, 0.82, 0.28);
          vec3 col3d = vec3(0.48, 0.78, 1.18);
          vec3 col0d = vec3(0.84, 0.38, 1.24);
          vec3 baseCol = uProgress < 0.28
            ? col10d
            : uProgress > 0.78
              ? col0d
              : mix(col10d, col3d, (uProgress - 0.28) / 0.5);
          float rebirth = uProgress > 0.86 ? (uProgress - 0.86) / 0.14 : 0.0;
          vec3 col = min(baseCol + vec3(0.65, 0.78, 0.52) * rebirth, vec3(1.35)) * vFlicker;
          gl_FragColor = vec4(col, texA * uOpacity * vFlicker);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.cosmicWebPoints = new THREE.Points(webGeo, this.cosmicWebMat);
    this.cosmicWebPoints.frustumCulled = false;
    this.group.add(this.cosmicWebPoints);

    // Planet Blue (DX3906) alien ocean-archipelago sanctuary orb (no Earth continents)
    const blueCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 24, 18),
      new THREE.MeshStandardMaterial({
        map: ctx.assets.terrainPBR.map,
        bumpMap: ctx.assets.rockyBumpTex,
        bumpScale: 0.014,
        color: "#4ea6e8",
        roughness: 0.55,
        metalness: 0.08,
        emissive: "#164878",
        emissiveIntensity: 0.35,
      }),
    );
    const blueAtmo = new THREE.Mesh(
      new THREE.SphereGeometry(0.285, 24, 18),
      createAtmosphereRimMaterial(
        new THREE.Color(0.32, 0.76, 1.35),
        1.15,
        new THREE.Vector3(6, 5, 8),
      ),
    );
    this.planetBlueGroup.add(blueCore, blueAtmo);
    this.group.add(this.planetBlueGroup);

    // Outer Aeon Rings shared across views
    const ringColors: [number, number, number][] = [
      [1.2, 0.85, 0.4],
      [0.45, 0.95, 1.18],
      [0.75, 0.65, 1.18],
      [1.2, 0.85, 0.4],
    ];
    const beadGeo = new THREE.SphereGeometry(0.042, 12, 10);
    for (let i = 0; i < 4; i++) {
      const radius = 1.88 + i * 0.46;
      const pivot = new THREE.Group();
      pivot.rotation.x = 0.28 + (i - 1.5) * 0.16;
      const hdrCol = new THREE.Color(...ringColors[i]);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius, 0.015, 12, 112),
        new THREE.MeshBasicMaterial({
          color: hdrCol,
          transparent: true,
          opacity: 0.18,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      pivot.add(ring);

      const beadMat = new THREE.MeshBasicMaterial({ color: hdrCol });
      for (const side of [-1, 1]) {
        const bead = new THREE.Mesh(beadGeo, beadMat);
        bead.position.set(side * radius, 0, 0);
        pivot.add(bead);
      }
      this.group.add(pivot);
      this.aeonPivots.push(pivot);
    }

    this.updateCalabiYauInPlace(0.55);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: false,
      ambientIntensity: 0.12,
      keyIntensity: 0.95,
      environmentIntensity: 0.28,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.34,
      bloomThreshold: 1.16,
      toneMappingExposure: 0.90,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  private updateCalabiYauInPlace(alpha: number): void {
    const sGeo = this.cyMesh.geometry;
    const sPos = sGeo.attributes.position as THREE.BufferAttribute;
    const sW = sGeo.attributes.aHiddenW as THREE.BufferAttribute;

    let baseVertex = 0;
    const stride = CY_V_STEPS + 1;

    for (let k1 = 0; k1 < CY_N; k1++) {
      for (let k2 = 0; k2 < CY_N; k2++) {
        for (let iu = 0; iu <= CY_U_STEPS; iu++) {
          const u = -0.82 + (iu / CY_U_STEPS) * 1.64;
          for (let iv = 0; iv <= CY_V_STEPS; iv++) {
            const tv = iv / CY_V_STEPS;
            const v = (Math.PI / 2) * (0.5 - 0.5 * Math.cos(tv * Math.PI));
            const pt = calabiYauQuinticPoint4D(
              u,
              v,
              k1,
              k2,
              alpha,
              alpha * 0.4,
              CY_N,
              this.tmpCyPt,
            );
            const idx = baseVertex + iu * stride + iv;
            sPos.setXYZ(idx, pt[0] * 1.12, pt[1] * 1.12, pt[2] * 1.12);
            sW.setX(idx, pt[3]);
          }
        }
        baseVertex += PATCH_VERTS;
      }
    }

    sPos.needsUpdate = true;
    sW.needsUpdate = true;
    sGeo.computeVertexNormals();
  }

  update(
    _dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const alpha = state.calabiYauAlpha;
    if (Math.abs(alpha - this.lastAlpha) > 0.025) {
      this.lastAlpha = alpha;
      this.updateCalabiYauInPlace(alpha);
    }

    const view = state.act10View;
    const progress = state.cccProgress;
    this.cccUniformTime.value = elapsed;
    this.cyGroup.visible = view === "calabi-yau";
    this.compactGroup.visible = view === "compactification";
    this.cccHourglassGroup.visible = view === "ccc-aeons";

    // GPU-driven cosmic-web filament field (zero per-frame CPU loop / upload)
    this.cosmicWebPoints.visible = true;
    this.cosmicWebPoints.rotation.y = elapsed * (0.045 + progress * 0.08);
    this.cosmicWebMat.uniforms.uTime.value = elapsed;
    this.cosmicWebMat.uniforms.uProgress.value = progress;
    this.cosmicWebMat.uniforms.uOpacity.value = view === "compactification" ? 0.22 : 0.36;

    // Grounded Planet Blue (DX3906) sanctuary orb (hidden in compactification & CCC hourglass modes)
    this.planetBlueGroup.visible = view === "calabi-yau";
    if (this.planetBlueGroup.visible) {
      const orbitR = 2.34;
      const orbitAng = elapsed * 0.26 + 0.6;
      this.planetBlueGroup.position.set(
        Math.cos(orbitAng) * orbitR,
        Math.sin(orbitAng * 0.5) * 0.35 + 0.18,
        Math.sin(orbitAng) * orbitR,
      );
      this.planetBlueGroup.rotation.y = elapsed * 0.45;
      const pbScale = progress > 0.8 ? THREE.MathUtils.lerp(1.0, 0.45, (progress - 0.8) / 0.2) : 1.0;
      this.planetBlueGroup.scale.setScalar(pbScale);
    }

    if (view === "calabi-yau") {
      this.cyGroup.rotation.y = elapsed * 0.22;
      this.cyGroup.rotation.x = Math.sin(elapsed * 0.16) * 0.22;
      this.cyGroup.scale.setScalar(Math.max(0.35, 1.12 - state.cccProgress * 0.65));
    } else if (view === "compactification") {
      this.compactGroup.rotation.y = elapsed * 0.16;
      const latScale = THREE.MathUtils.lerp(1.18, 0.72, state.cccProgress);
      this.compactGroup.scale.setScalar(latScale);
    } else {
      this.cccHourglassGroup.rotation.y = elapsed * 0.14;
      for (let h = 0; h < this.cccHawkingRings.length; h++) {
        const pulse = (state.cccProgress * 1.4 + h * 0.28 + elapsed * 0.12) % 1;
        this.cccHawkingRings[h].scale.setScalar(0.35 + pulse * 1.15);
        (this.cccHawkingRings[h].material as THREE.MeshBasicMaterial).opacity =
          0.76 * Math.sin(pulse * Math.PI);
      }
      const pPast = ctx.projectToScreen(this.tmpPosA.set(0, -2.05, 0));
      labelsOut.push({
        id: "ccc-past",
        text: UI_STRINGS[state.locale].sceneLabels.cccPastAeon,
        x: pPast.x,
        y: pPast.y,
        visible: pPast.visible,
      });
      const pNext = ctx.projectToScreen(this.tmpPosB.set(0, 2.05, 0));
      labelsOut.push({
        id: "ccc-next",
        text: UI_STRINGS[state.locale].sceneLabels.cccNextAeon,
        x: pNext.x,
        y: pNext.y,
        visible: pNext.visible,
        accent: true,
      });
    }

    for (let i = 0; i < this.aeonPivots.length; i++) {
      const p = this.aeonPivots[i];
      p.visible = view !== "compactification";
      p.rotation.y = elapsed * (0.18 + i * 0.06) * (i % 2 === 0 ? 1 : -1);
      p.scale.setScalar(
        0.78 + state.cccProgress * 0.36 + Math.sin(elapsed * 1.4 + i) * 0.03,
      );
    }

    const ui = UI_STRINGS[state.locale];
    if (view === "calabi-yau") {
      const cyTop = this.tmpPosA
        .set(0, 1.48 * this.cyGroup.scale.y, 0)
        .applyQuaternion(this.cyGroup.quaternion);
      const cyScr = ctx.projectToScreen(cyTop);
      labelsOut.push({
        id: "ccc-cy",
        text: ui.sceneLabels.calabiYau6D,
        x: cyScr.x,
        y: cyScr.y,
        visible: cyScr.visible,
        accent: true,
      });
    }
    const outerPivot = this.aeonPivots[this.aeonPivots.length - 1];
    if (outerPivot && outerPivot.visible) {
      outerPivot.updateMatrixWorld();
      this.tmpPosB.set(3.26, 0, 0).applyMatrix4(outerPivot.matrixWorld);
      const aeonScr = ctx.projectToScreen(this.tmpPosB);
      labelsOut.push({
        id: "ccc-aeons",
        text: ui.sceneLabels.cccAeonRings,
        x: aeonScr.x,
        y: aeonScr.y,
        visible: aeonScr.visible,
      });
    }
    if (this.planetBlueGroup.visible) {
      this.tmpPosC.copy(this.planetBlueGroup.position);
      this.tmpPosC.y += 0.28;
      const pbScr = ctx.projectToScreen(this.tmpPosC);
      labelsOut.push({
        id: "planet-blue-dx3906",
        text: ui.sceneLabels.planetBlueDx3906,
        x: pbScr.x,
        y: pbScr.y,
        visible: pbScr.visible,
      });
    }
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
