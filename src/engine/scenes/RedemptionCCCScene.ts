/**
 * Act 10 — Redemption of Time: Calabi-Yau Quintic Projection & Penrose CCC Aeon Rings
 * (zero-alloc in-place manifold deformation + localized scene labels).
 */

import * as THREE from "three";
import { calabiYauQuinticPoint } from "../../domain/sagaPhysics";
import { UI_STRINGS } from "../../content/uiStrings";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import { CALABI_YAU_FRAGMENT, CALABI_YAU_VERTEX } from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

const CY_N = 5;
const CY_U_STEPS = 18;
const CY_V_STEPS = 18;
const PATCH_COUNT = CY_N * 2;
const PATCH_VERTS = (CY_U_STEPS + 1) * (CY_V_STEPS + 1);
const SURF_VERT_COUNT = PATCH_COUNT * PATCH_VERTS;
const LINE_SEGMENTS_PER_PATCH =
  CY_U_STEPS * CY_V_STEPS * 2 + CY_V_STEPS + CY_U_STEPS;
const LINE_VERT_COUNT = PATCH_COUNT * LINE_SEGMENTS_PER_PATCH * 2;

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
  private cyLines: THREE.LineSegments;
  private aeonPivots: THREE.Group[] = [];
  private lastAlpha = -1;
  private tmpPosA = new THREE.Vector3();
  private tmpPosB = new THREE.Vector3();

  constructor() {
    const sGeo = new THREE.BufferGeometry();
    const surfPos = new Float32Array(SURF_VERT_COUNT * 3);
    const surfCols = new Float32Array(SURF_VERT_COUNT * 3);
    const surfIndices: number[] = [];

    const cA = new THREE.Color(PALETTE.cyan);
    const cB = new THREE.Color(PALETTE.amber);
    const cC = new THREE.Color("#9b8cf0");
    const cTmp = new THREE.Color();

    let baseVertex = 0;
    for (let k1 = 0; k1 < CY_N; k1++) {
      for (let k2 = 0; k2 < 2; k2++) {
        for (let iu = 0; iu <= CY_U_STEPS; iu++) {
          for (let iv = 0; iv <= CY_V_STEPS; iv++) {
            const vIdx = baseVertex + iu * (CY_V_STEPS + 1) + iv;
            const mixT = (iu / CY_U_STEPS + iv / CY_V_STEPS) * 0.5;
            cTmp.copy(k2 === 0 ? cA : cC).lerp(cB, mixT * 0.72);
            surfCols[vIdx * 3] = cTmp.r;
            surfCols[vIdx * 3 + 1] = cTmp.g;
            surfCols[vIdx * 3 + 2] = cTmp.b;
          }
        }
        const stride = CY_V_STEPS + 1;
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
    sGeo.setAttribute("color", new THREE.BufferAttribute(surfCols, 3));
    sGeo.setIndex(surfIndices);
    sGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);

    this.cyMesh = new THREE.Mesh(
      sGeo,
      new THREE.ShaderMaterial({
        vertexShader: CALABI_YAU_VERTEX,
        fragmentShader: CALABI_YAU_FRAGMENT,
        vertexColors: true,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );

    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(LINE_VERT_COUNT * 3), 3),
    );
    lGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3.2);
    this.cyLines = new THREE.LineSegments(
      lGeo,
      new THREE.LineBasicMaterial({
        color: new THREE.Color(0.55, 0.98, 1.25),
        transparent: true,
        opacity: 0.22,
      }),
    );

    this.cyGroup.add(this.cyMesh, this.cyLines);
    this.group.add(this.cyGroup);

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
        new THREE.TorusGeometry(radius, 0.008, 10, 96),
        new THREE.MeshBasicMaterial({ color: hdrCol, transparent: true, opacity: 0.28 }),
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
      ambientIntensity: 0.48,
      keyIntensity: 1.35,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.28,
      shadowMapEnabled: false,
      fog: null,
    };
  }

  private updateCalabiYauInPlace(alpha: number): void {
    const sGeo = this.cyMesh.geometry;
    const sPos = sGeo.attributes.position as THREE.BufferAttribute;
    const lGeo = this.cyLines.geometry;
    const lPos = lGeo.attributes.position as THREE.BufferAttribute;

    let baseVertex = 0;
    let lIdx = 0;
    const stride = CY_V_STEPS + 1;

    for (let k1 = 0; k1 < CY_N; k1++) {
      for (let k2 = 0; k2 < 2; k2++) {
        for (let iu = 0; iu <= CY_U_STEPS; iu++) {
          const u = -0.82 + (iu / CY_U_STEPS) * 1.64;
          for (let iv = 0; iv <= CY_V_STEPS; iv++) {
            const v = 0.05 + (iv / CY_V_STEPS) * (Math.PI / 2 - 0.1);
            const pt = calabiYauQuinticPoint(u, v, k1, (k1 + k2) % CY_N, alpha, CY_N);
            sPos.setXYZ(
              baseVertex + iu * stride + iv,
              pt[0] * 1.12,
              pt[1] * 1.12,
              pt[2] * 1.12,
            );
          }
        }

        const copyVertexToLine = (idxA: number, idxB: number) => {
          lPos.setXYZ(lIdx++, sPos.getX(idxA), sPos.getY(idxA), sPos.getZ(idxA));
          lPos.setXYZ(lIdx++, sPos.getX(idxB), sPos.getY(idxB), sPos.getZ(idxB));
        };

        for (let iu = 0; iu < CY_U_STEPS; iu++) {
          for (let iv = 0; iv < CY_V_STEPS; iv++) {
            const a = baseVertex + iu * stride + iv;
            copyVertexToLine(a, a + stride);
            copyVertexToLine(a, a + 1);
          }
        }
        for (let iv = 0; iv < CY_V_STEPS; iv++) {
          const a = baseVertex + CY_U_STEPS * stride + iv;
          copyVertexToLine(a, a + 1);
        }
        for (let iu = 0; iu < CY_U_STEPS; iu++) {
          const a = baseVertex + iu * stride + CY_V_STEPS;
          copyVertexToLine(a, a + stride);
        }

        baseVertex += PATCH_VERTS;
      }
    }

    sPos.needsUpdate = true;
    sGeo.computeVertexNormals();

    lPos.needsUpdate = true;
  }

  update(
    _dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const alpha = state.calabiYauAlpha;
    if (Math.abs(alpha - this.lastAlpha) > 0.03) {
      this.lastAlpha = alpha;
      this.updateCalabiYauInPlace(alpha);
    }
    this.cyGroup.rotation.y = elapsed * 0.22;
    this.cyGroup.rotation.x = Math.sin(elapsed * 0.16) * 0.22;
    this.cyGroup.scale.setScalar(Math.max(0.35, 1.12 - state.cccProgress * 0.65));

    for (let i = 0; i < this.aeonPivots.length; i++) {
      const p = this.aeonPivots[i];
      p.rotation.y = elapsed * (0.18 + i * 0.06) * (i % 2 === 0 ? 1 : -1);
      p.scale.setScalar(
        0.78 + state.cccProgress * 0.36 + Math.sin(elapsed * 1.4 + i) * 0.03,
      );
    }

    const ui = UI_STRINGS[state.locale];
    const cyTop = this.tmpPosA
      .set(0, 1.48 * this.cyGroup.scale.y, 0)
      .applyQuaternion(this.cyGroup.quaternion);
    const cyScr = ctx.projectToScreen(cyTop);
    const outerPivot = this.aeonPivots[this.aeonPivots.length - 1];
    if (outerPivot) {
      outerPivot.updateMatrixWorld();
      this.tmpPosB.set(3.26, 0, 0).applyMatrix4(outerPivot.matrixWorld);
    } else {
      this.tmpPosB.set(2.35, -1.1, 0);
    }
    const aeonScr = ctx.projectToScreen(this.tmpPosB);
    labelsOut.push(
      {
        id: "ccc-cy",
        text: ui.sceneLabels.calabiYau6D,
        x: cyScr.x,
        y: cyScr.y,
        visible: cyScr.visible,
        accent: true,
      },
      {
        id: "ccc-aeons",
        text: ui.sceneLabels.cccAeonRings,
        x: aeonScr.x,
        y: aeonScr.y,
        visible: aeonScr.visible,
      },
    );
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
