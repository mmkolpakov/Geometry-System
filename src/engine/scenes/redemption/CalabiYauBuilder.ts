import * as THREE from "three";
import { calabiYauQuinticPoint4D } from "../../../domain/sagaPhysics";
import { PALETTE } from "../../palette";
import { CALABI_YAU_VERTEX } from "../../shaders";
import { GLSL_SAFE_MATH } from "../../shaders/common";
import { SceneLabels } from "../../sceneLabels";
import type { EngineContext, ScreenLabel } from "../../types";
import type { Act10ViewId } from "../../../state/observatoryTypes";

const CY_N = 5;
const CY_U_STEPS = 40;
const CY_V_STEPS = 34;
export const PATCH_COUNT = CY_N * CY_N;
const PATCH_VERTS = (CY_U_STEPS + 1) * (CY_V_STEPS + 1);
export const SURF_VERT_COUNT = PATCH_COUNT * PATCH_VERTS;

export function sampleTrumpetRadius(y: number, yStart: number, yEnd: number, rMin: number, rMax: number): number {
  const t = THREE.MathUtils.clamp((y - yStart) / (yEnd - yStart), 0, 1);
  const smooth = t * t * (3 - 2 * t);
  return rMin + (rMax - rMin) * Math.pow(smooth, 0.82);
}

export function sampleAeonEpochRadius(y: number): number {
  if (y <= -0.10) return sampleTrumpetRadius(y, -2.45, -0.05, 0.24, 2.25);
  if (y >= 0.10) return sampleTrumpetRadius(y, 0.05, 2.45, 0.34, 2.25);
  const s = (y + 0.10) / 0.20;
  const smooth = s * s * (3 - 2 * s);
  const rPast = sampleTrumpetRadius(-0.10, -2.45, -0.05, 0.24, 2.25);
  const rNext = sampleTrumpetRadius(0.10, 0.05, 2.45, 0.34, 2.25);
  return THREE.MathUtils.lerp(rPast, rNext, smooth);
}

const CY_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHiddenW;
  varying vec2 vPatchUv;
  ${GLSL_SAFE_MATH}
  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    if (!gl_FrontFacing) n = -n;
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.4);
    float w01 = clamp(vHiddenW * 0.48 + 0.5, 0.0, 1.0);
    vec3 glassDeep = vec3(0.018, 0.050, 0.150);
    vec3 glassCyan = vec3(0.045, 0.28, 0.60);
    vec3 moltenGold = vec3(1.00, 0.58, 0.15);
    vec3 body = w01 < 0.5 ? mix(glassDeep, glassCyan, w01 * 2.0) : mix(glassCyan, moltenGold, (w01 - 0.5) * 1.55);
    float key = 0.28 + 0.72 * safePow(max(0.0, dot(n, safeNormalize(vec3(0.45, 0.85, 0.4), vec3(0.0, 1.0, 0.0)))), 1.5);
    float backLit = safePow(max(0.0, dot(-v, safeNormalize(vec3(0.45, 0.85, 0.4), vec3(0.0, 1.0, 0.0)))), 2.6) * (0.22 + 0.78 * fresnel);
    float patchEdge = min(min(vPatchUv.x, 1.0 - vPatchUv.x), min(vPatchUv.y, 1.0 - vPatchUv.y));
    float seamSoft = smoothstep(0.0, 0.16, patchEdge);
    float pinchFade = 1.0 - smoothstep(0.10, 0.55, clamp(fwidth(ndv) * 5.0, 0.0, 1.0));
    vec2 gCoord = vPatchUv * 4.0;
    vec2 gridFw = clamp(fwidth(gCoord), vec2(0.004), vec2(0.25));
    vec2 gridDist = abs(fract(gCoord - 0.5) - 0.5) / gridFw;
    float gridLine = (1.0 - min(min(gridDist.x, gridDist.y), 1.0)) * seamSoft * pinchFade;
    float fiberGlow = pow(gridLine, 1.6) * (0.60 + 0.40 * sin(vPatchUv.x * 44.0 + vPatchUv.y * 37.0 + vHiddenW * 6.0));
    vec3 fiberCol = mix(vec3(0.28, 0.78, 1.30), vec3(1.22, 0.74, 0.26), w01);
    vec3 rimCol = mix(vec3(0.30, 0.80, 1.32), vec3(1.28, 0.78, 0.28), w01);
    vec3 col = body * (0.30 + 0.85 * key) * (0.55 + 0.45 * seamSoft) + fiberCol * fiberGlow * 1.20 + rimCol * fresnel * 0.90 * seamSoft + vec3(0.30, 0.52, 0.78) * backLit * 0.38;
    col = min(col / (vec3(1.0) + col * 0.38), vec3(1.42));
    float alpha = clamp(0.60 + fresnel * 0.36 + fiberGlow * 0.10, 0.0, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

type CompactNodeSlot = { x: number; y: number; z: number; rx: number; ry: number; hx: number; hz: number; isCenter: boolean };

export class CalabiYauBuilder {
  readonly cyGroup = new THREE.Group();
  readonly cyFrameGroup = new THREE.Group();
  readonly compactGroup = new THREE.Group();
  readonly compactMagnifierGroup = new THREE.Group();
  readonly cyMesh!: THREE.Mesh;
  private compactNodesInst!: THREE.InstancedMesh;
  private compactHalosInst!: THREE.InstancedMesh;
  private compactHaloMat!: THREE.MeshBasicMaterial;
  private readonly compactNodeSlots: CompactNodeSlot[] = [];
  private readonly compactInstDummy = new THREE.Object3D();
  private readonly tmpCyPt: [number, number, number, number] = [0, 0, 0, 0];
  lastCompactProgress = -1;
  private readonly sceneLabels = new SceneLabels();
  private readonly tmpLabelA = new THREE.Vector3();
  private readonly tmpLabelB = new THREE.Vector3();

  constructor(_ctx: EngineContext) {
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
        fragmentShader: CY_FRAGMENT,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    this.cyGroup.add(this.cyMesh);
    

    // Delicate graduated antique-brass astrolabe arcs framing the Calabi-Yau quintic (zero harsh bisecting 1px CAD axes)
    const astroR = 1.78;
    const astroBrassMat = new THREE.MeshBasicMaterial({
      color: "#d4a85e",
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const astroSubMat = new THREE.MeshBasicMaterial({
      color: "#76b8d8",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const astroEqRing = new THREE.Mesh(new THREE.TorusGeometry(astroR, 0.008, 10, 96), astroBrassMat);
    astroEqRing.rotation.x = Math.PI / 2;
    const astroMeridianA = new THREE.Mesh(
      new THREE.TorusGeometry(astroR * 0.96, 0.0065, 8, 84, Math.PI * 1.35),
      astroBrassMat,
    );
    astroMeridianA.rotation.set(0.24, 0.42, -0.32);
    const astroMeridianB = new THREE.Mesh(
      new THREE.TorusGeometry(astroR * 0.92, 0.0055, 8, 72, Math.PI * 1.15),
      astroSubMat,
    );
    astroMeridianB.rotation.set(-0.52, -0.78, 0.46);
    // Fine radial astrolabe graduation ticks strictly outside the manifold perimeter
    const tickPts: number[] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const major = i % 3 === 0;
      const r0 = astroR - (major ? 0.065 : 0.032);
      const r1 = astroR + (major ? 0.065 : 0.032);
      tickPts.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, 0, Math.sin(a) * r1);
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPts, 3));
    const astroTicks = new THREE.LineSegments(
      tickGeo,
      new THREE.LineBasicMaterial({ color: "#e8c074", transparent: true, opacity: 0.42, depthWrite: false }),
    );
    this.cyFrameGroup.add(astroEqRing, astroMeridianA, astroMeridianB, astroTicks);
    

    // M^4 x CY_6 Compactification lattice: 27 genuine instanced Fermat quintic Calabi-Yau manifolds (1 draw call)
    const latticeSpacing = 1.65;
    const miniSteps = 5;
    const miniStride = miniSteps + 1;
    const miniPatchVerts = miniStride * miniStride;
    const miniTotalVerts = PATCH_COUNT * miniPatchVerts;
    const miniPos = new Float32Array(miniTotalVerts * 3);
    const miniW = new Float32Array(miniTotalVerts);
    const miniUv = new Float32Array(miniTotalVerts * 2);
    const miniIndices: number[] = [];
    const miniPt: [number, number, number, number] = [0, 0, 0, 0];
    let miniBase = 0;
    for (let k1 = 0; k1 < CY_N; k1++) {
      for (let k2 = 0; k2 < CY_N; k2++) {
        for (let iu = 0; iu <= miniSteps; iu++) {
          const u = -0.80 + (iu / miniSteps) * 1.60;
          for (let iv = 0; iv <= miniSteps; iv++) {
            const tv = iv / miniSteps;
            const v = (Math.PI / 2) * (0.5 - 0.5 * Math.cos(tv * Math.PI));
            calabiYauQuinticPoint4D(u, v, k1, k2, 0.55, 0.22, CY_N, miniPt);
            const idx = miniBase + iu * miniStride + iv;
            miniPos[idx * 3] = miniPt[0] * 0.15;
            miniPos[idx * 3 + 1] = miniPt[1] * 0.15;
            miniPos[idx * 3 + 2] = miniPt[2] * 0.15;
            miniW[idx] = miniPt[3];
            miniUv[idx * 2] = iu / miniSteps;
            miniUv[idx * 2 + 1] = iv / miniSteps;
          }
        }
        for (let iu = 0; iu < miniSteps; iu++) {
          for (let iv = 0; iv < miniSteps; iv++) {
            const a = miniBase + iu * miniStride + iv;
            const b = a + miniStride;
            miniIndices.push(a, b, a + 1, b, b + 1, a + 1);
          }
        }
        miniBase += miniPatchVerts;
      }
    }
    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute("position", new THREE.BufferAttribute(miniPos, 3));
    nodeGeo.setAttribute("aHiddenW", new THREE.BufferAttribute(miniW, 1));
    nodeGeo.setAttribute("aPatchUv", new THREE.BufferAttribute(miniUv, 2));
    nodeGeo.setIndex(miniIndices);
    nodeGeo.computeVertexNormals();
    const nodeMat = new THREE.ShaderMaterial({
      vertexShader: CALABI_YAU_VERTEX,
      fragmentShader: CY_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const haloGeo = new THREE.TorusGeometry(0.20, 0.008, 8, 28);
    this.compactHaloMat = new THREE.MeshBasicMaterial({
      color: PALETTE.amber,
      transparent: true,
      opacity: 0.58,
    });
    this.compactNodesInst = new THREE.InstancedMesh(nodeGeo, nodeMat, 27);
    this.compactHalosInst = new THREE.InstancedMesh(haloGeo, this.compactHaloMat, 27);
    this.compactNodesInst.frustumCulled = false;
    this.compactHalosInst.frustumCulled = false;
    const gridPos: number[] = [];
    for (let ix = -1; ix <= 1; ix++) {
      for (let iy = -1; iy <= 1; iy++) {
        for (let iz = -1; iz <= 1; iz++) {
          const x = ix * latticeSpacing;
          const y = iy * latticeSpacing * 0.72;
          const z = iz * latticeSpacing;
          this.compactNodeSlots.push({ x, y, z, rx: ix * 0.35, ry: (iy + iz) * 0.45, hx: ix * 0.5, hz: iz * 0.5, isCenter: ix === 0 && iy === 0 && iz === 0 });
          if (ix < 1) gridPos.push(x, y, z, x + latticeSpacing, y, z);
          if (iy < 1) gridPos.push(x, y, z, x, y + latticeSpacing * 0.72, z);
          if (iz < 1) gridPos.push(x, y, z, x, y, z + latticeSpacing);
        }
      }
    }
    this.updateCompactFibers(0.5);
    this.compactGroup.add(this.compactNodesInst, this.compactHalosInst);
    // Golden magnifier reticle around the center node (0, 0, 0): 1 point of 3D space = 1 curled 6D fiber
    this.compactMagnifierGroup.add(
      new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.017, 12, 64), new THREE.MeshBasicMaterial({ color: PALETTE.amberBright, transparent: true, opacity: 0.88, depthWrite: false })),
      new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.008, 8, 64), new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.42, depthWrite: false })),
    );
    this.compactMagnifierGroup.rotation.set(0.28, 0.18, 0);
    this.compactGroup.add(this.compactMagnifierGroup);
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridPos, 3));
    this.compactGroup.add(
      new THREE.LineSegments(
        gridGeo,
        new THREE.LineBasicMaterial({ color: "#4ebde0", transparent: true, opacity: 0.36 }),
      ),
    );
    this.compactGroup.visible = false;
    
    this.cyGroup.visible = true;
    this.compactGroup.visible = false;
  }

  syncView(view: Act10ViewId): void {
    this.cyGroup.visible = view === "calabi-yau" || view === "ccc-aeons";
    this.cyMesh.visible = view === "calabi-yau";
    this.cyFrameGroup.visible = view === "calabi-yau";
    this.compactGroup.visible = view === "compactification";
  }

  resetForEnter(): void {
    this.syncView("calabi-yau");
    this.cyGroup.visible = false;
    this.cyMesh.visible = false;
    this.cyFrameGroup.visible = false;
    this.compactGroup.visible = false;
    this.lastCompactProgress = -1;
    this.updateCalabiYauInPlace(0.55);
  }

  updateCalabiYauView(elapsed: number, progress: number): void {
    this.cyGroup.position.set(0, 0, 0);
    this.cyGroup.rotation.y = elapsed * 0.22;
    this.cyGroup.rotation.x = Math.sin(elapsed * 0.16) * 0.22;
    this.cyGroup.scale.setScalar(THREE.MathUtils.lerp(1.18, 0.38, progress));
  }

  updateCompactView(elapsed: number, progress: number): void {
    this.compactGroup.rotation.y = elapsed * 0.14;
    this.compactGroup.scale.setScalar(THREE.MathUtils.lerp(1.06, 0.96, progress));
    if (Math.abs(progress - this.lastCompactProgress) > 0.004) {
      this.lastCompactProgress = progress;
      this.updateCompactFibers(progress);
    }
    const magPulse = 1.0 + Math.sin(elapsed * 1.9) * 0.04;
    this.compactMagnifierGroup.scale.setScalar(magPulse);
    this.compactMagnifierGroup.rotation.y = -this.compactGroup.rotation.y + 0.18;
  }

  projectCompactLabels(
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
    fiberLabel: string,
    latticeLabel: string,
  ): void {
    this.compactGroup.updateMatrixWorld();
    const pFiber = ctx.projectToScreen(this.tmpLabelA.set(0, 0.84, 0).applyMatrix4(this.compactGroup.matrixWorld));
    labelsOut.push(this.sceneLabels.project("compact-fiber", fiberLabel, pFiber, true, undefined, 95));
    const pLattice = ctx.projectToScreen(this.tmpLabelB.set(-1.82, -1.28, 0).applyMatrix4(this.compactGroup.matrixWorld));
    labelsOut.push(this.sceneLabels.project("compact-lattice", latticeLabel, pLattice, false, undefined, 85));
  }

  projectCalabiYauLabel(ctx: EngineContext, labelsOut: ScreenLabel[], label: string): void {
    this.cyGroup.updateMatrixWorld();
    const point = this.tmpLabelA.set(0, 1.42, 0).applyMatrix4(this.cyGroup.matrixWorld);
    point.y += 0.14;
    labelsOut.push(this.sceneLabels.project("ccc-cy", label, ctx.projectToScreen(point), true, undefined, 95));
  }

  updateCompactFibers(progress: number): void {
    const unfold = 1 - THREE.MathUtils.smoothstep(progress, 0.02, 0.30);
    const unfoldE = Math.pow(unfold, 0.85);
    const baseFiberScale = THREE.MathUtils.lerp(0.14, 1.55, unfoldE);
    const baseHaloScale = THREE.MathUtils.lerp(0.20, 1.30, unfoldE);
    for (let i = 0; i < this.compactNodeSlots.length; i++) {
      const slot = this.compactNodeSlots[i];
      const centerBoost = slot.isCenter ? 1.22 : 1.0;
      this.compactInstDummy.position.set(slot.x, slot.y, slot.z);
      this.compactInstDummy.rotation.set(slot.rx, slot.ry, 0);
      this.compactInstDummy.scale.setScalar(baseFiberScale * centerBoost);
      this.compactInstDummy.updateMatrix();
      this.compactNodesInst.setMatrixAt(i, this.compactInstDummy.matrix);
      this.compactInstDummy.rotation.set(slot.hx, slot.hz, 0);
      this.compactInstDummy.scale.setScalar(baseHaloScale * centerBoost);
      this.compactInstDummy.updateMatrix();
      this.compactHalosInst.setMatrixAt(i, this.compactInstDummy.matrix);
    }
    this.compactNodesInst.instanceMatrix.needsUpdate = true;
    this.compactHalosInst.instanceMatrix.needsUpdate = true;
    this.compactHaloMat.opacity = THREE.MathUtils.lerp(0.40, 0.78, unfoldE);
  }

  updateCalabiYauInPlace(alpha: number): void {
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
            const pt = calabiYauQuinticPoint4D(u, v, k1, k2, alpha, alpha * 0.4, CY_N, this.tmpCyPt);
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
}
