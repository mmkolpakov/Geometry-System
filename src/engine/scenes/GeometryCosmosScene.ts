/**
 * Act 07 — Constant-Curvature Manifolds (Polar S^2 Sphere Closure),
 * Continuous Geodesic Triangles + Parallel-Transport Holonomy,
 * Spiral Gravitational Waves (synced at 4.8 rad/s) & Bobrick–Martire–Fuchs / Alcubierre Warp Vessel.
 */

import * as THREE from "three";
import { createRadialPsfPointsMaterial } from "../shaders/materialRegistry";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  computeGeodesicCircle,
  computeParallelPencil,
  computeParallelTransportLoop,
  signedAngleInTangentPlane,
  type Point3,
} from "../../domain/geometry";
import { warpExpansionField } from "../../domain/sagaPhysics";
import { blackDomainOptics, warpOpticalBeta } from "../../domain/relativisticOptics";
import { syncGeometryCosmosConsequence } from "../../state/liveConsequence";
import {
  useObservatoryStore,
  type GeometryProbeId,
  type ObservatoryState,
} from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  CURVATURE_SURFACE_FRAGMENT,
  CURVATURE_SURFACE_VERTEX,
  WARP_METRIC_FRAGMENT,
  WARP_METRIC_VERTEX,
  createWaveShellMaterial,
} from "../shaders";
import { buildCurvatureStarship } from "../spacecraftModels";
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

const CURVATURE_RAD_SEGS = 40;
const CURVATURE_ANG_SEGS = 64;
const SPHERICAL_OCTANT_R_NORM = Math.acos(1 / Math.sqrt(3)) / Math.PI;
const TMP_BASIS_RIGHT = new THREE.Vector3();
const TMP_BASIS_MAT = new THREE.Matrix4();

interface TangentArrowHandle {
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
  puckMaterial?: THREE.MeshBasicMaterial;
}

function createTangentArrow(
  colorHex: number,
  shaftLen: number,
  headLen: number,
  shaftRadius: number,
  headRadius: number,
  withPuck = false,
): TangentArrowHandle {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.3,
    transparent: withPuck,
    opacity: 1,
  });
  const baseGeo = new THREE.SphereGeometry(shaftRadius * 1.35, 10, 8);
  const base = new THREE.Mesh(baseGeo, material);
  const shaftGeo = new THREE.CylinderGeometry(shaftRadius, shaftRadius, shaftLen, 12);
  shaftGeo.translate(0, shaftLen * 0.5, 0);
  const shaft = new THREE.Mesh(shaftGeo, material);
  const headGeo = new THREE.ConeGeometry(headRadius, headLen, 14);
  headGeo.translate(0, shaftLen + headLen * 0.5, 0);
  const head = new THREE.Mesh(headGeo, material);
  group.add(base, shaft, head);

  if (withPuck) {
    const puckMaterial = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const puck = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), puckMaterial);
    puck.position.z = -0.008;
    group.add(puck);
    return { group, material, puckMaterial };
  }
  return { group, material };
}

/**
 * Aligns local +Y along unit tangent `dir` and local +Z along unit surface `normal`
 * (right-handed basis: right = dir x normal), locking roll flat against the curved surface.
 */
function orientArrowInTangentFrame(
  arrow: THREE.Group,
  dir: THREE.Vector3,
  normal: THREE.Vector3,
): void {
  TMP_BASIS_RIGHT.crossVectors(dir, normal);
  if (TMP_BASIS_RIGHT.lengthSq() < 1e-8) {
    TMP_BASIS_RIGHT.set(1, 0, 0);
  } else {
    TMP_BASIS_RIGHT.normalize();
  }
  TMP_BASIS_MAT.makeBasis(TMP_BASIS_RIGHT, dir, normal);
  arrow.quaternion.setFromRotationMatrix(TMP_BASIS_MAT);
}

class WarpMetricOverlay {
  readonly group = new THREE.Group();
  private solidMesh: THREE.Mesh;
  private shipGroup = new THREE.Group();
  private warpShellMat: THREE.ShaderMaterial;
  private warpPhase = 0;
  private necTorus: THREE.Mesh;
  private deathLineGroup: THREE.Group;
  private deathLineMat: THREE.ShaderMaterial;
  private fieldRingsMat: THREE.MeshBasicMaterial[];
  private drivePlumeMat: THREE.ShaderMaterial;
  private lastKey = "";
  private cContract = new THREE.Color(PALETTE.cyan);
  private cFlat = new THREE.Color("#1f2f47");
  private cExpand = new THREE.Color(PALETTE.amber);
  private cTmp = new THREE.Color();

  constructor(ctx: EngineContext) {
    const geo = new THREE.PlaneGeometry(6.4, 6.4, 112, 112);
    geo.rotateX(-Math.PI / 2);
    geo.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3),
    );

    // Unified single-pass warp metric sheet: slope shading + York heatmap + analytical grid + fwidth height contours (-25,088 tris, -1 DC)
    this.solidMesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vVertColor;
          void main() {
            vVertColor = color;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vVertColor;
          void main() {
            float r = length(vWorldPos.xz);
            float radialFade = 1.0 - smoothstep(2.05, 3.15, r);
            if (radialFade <= 0.004) discard;

            vec3 fN = cross(dFdx(vWorldPos), dFdy(vWorldPos));
            vec3 n = length(fN) > 1e-6 ? normalize(fN) : normalize(vWorldNormal);
            float ndl = 0.42 + 0.58 * abs(dot(n, normalize(vec3(0.45, 0.85, 0.35))));
            vec3 base = vVertColor * ndl;

            vec2 minorCoord = vWorldPos.xz * 2.5;
            vec2 majorCoord = vWorldPos.xz * 0.5;
            vec2 minorD = abs(fract(minorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(minorCoord));
            vec2 majorD = abs(fract(majorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(majorCoord));
            float minorLine = 1.0 - min(smoothstep(0.0, 1.25, minorD.x), smoothstep(0.0, 1.25, minorD.y));
            float majorLine = 1.0 - min(smoothstep(0.0, 1.35, majorD.x), smoothstep(0.0, 1.35, majorD.y));

            float hCoord = vWorldPos.y * 5.2 + 0.5;
            float hFw = max(0.0005, fwidth(hCoord));
            float hDist = abs(fract(hCoord - 0.5) - 0.5) / hFw;
            float contour = (1.0 - smoothstep(0.0, 1.3, hDist))
              * (1.0 - smoothstep(0.32, 0.72, hFw))
              * smoothstep(0.06, 0.22, abs(vWorldPos.y));

            vec3 gridTint = mix(vec3(0.45, 0.82, 1.15), vVertColor * 1.45 + vec3(0.20, 0.35, 0.52), 0.55);
            vec3 col = min(base + gridTint * (minorLine * 0.14 + majorLine * 0.36 + contour * 0.48), vec3(1.65));
            float alpha = clamp((0.68 + majorLine * 0.18 + contour * 0.22) * radialFade, 0.0, 0.90);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.group.add(this.solidMesh);

    const built = buildCurvatureStarship(ctx.assets);
    this.fieldRingsMat = built.coilMaterials;
    this.drivePlumeMat = built.plumeMaterial;
    this.shipGroup.add(built.ship);

    this.warpShellMat = new THREE.ShaderMaterial({
      vertexShader: WARP_METRIC_VERTEX,
      fragmentShader: WARP_METRIC_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uWarpPhase: { value: 0 },
        uBeta: { value: 0.65 },
        uFtlViolation: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    const warpShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.96, 96, 64),
      this.warpShellMat,
    );
    warpShell.scale.set(1.36, 0.88, 0.88);
    this.shipGroup.add(warpShell);

    // Alcubierre exotic negative-energy belt shown exclusively for superluminal v >= c
    this.necTorus = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.42, 0.34, 0.48),
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.necTorus.rotation.y = Math.PI / 2;
    this.shipGroup.add(this.necTorus);

    // Book III optical reduced-c Black Domain / Death Line TIR light-trap wake (n = c / 16.7 km/s)
    this.deathLineGroup = new THREE.Group();
    const voidGeo = new THREE.CylinderGeometry(0.012, 0.088, 1.0, 28, 1, true);
    voidGeo.rotateZ(Math.PI / 2);
    voidGeo.translate(-0.5, 0, 0);
    this.deathLineMat = new THREE.ShaderMaterial({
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
        uniform float uBeta;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          // Reduced-c Black Domain refractive shell: pitch-black light-trapping core + grazing TIR chromatic caustic
          float tirEdge = pow(1.0 - ndv, 3.2);
          float fresnelSkin = smoothstep(0.08, 0.42, 1.0 - ndv);
          float axial = smoothstep(0.0, 0.14, vUv.y) * (1.0 - smoothstep(0.22, 1.0, vUv.y));
          float ripple = 0.76 + 0.24 * sin(vUv.y * 30.0 - uTime * (4.4 + uBeta * 2.4) + vUv.x * 12.566);
          // Pitch-black reduced-c interior (escape cone ~ 1.55e-9 at c_local = 16.7 km/s)
          vec3 coreVoid = vec3(0.002, 0.003, 0.008);
          // Chromatic dispersion at critical TIR angle: violet -> cyan -> subtle amber fringe
          vec3 dispViolet = vec3(0.32, 0.18, 0.88);
          vec3 dispCyan = vec3(0.18, 0.86, 1.18);
          vec3 dispGold = vec3(1.12, 0.72, 0.28);
          vec3 causticEdge = mix(dispViolet, dispCyan, clamp(vUv.y * 1.15, 0.0, 1.0));
          causticEdge = mix(causticEdge, dispGold, smoothstep(0.68, 0.98, 1.0 - ndv) * 0.42);
          vec3 col = mix(coreVoid, causticEdge * ripple * (1.10 + 0.35 * clamp(uBeta, 0.0, 1.5)), tirEdge);
          float alpha = axial * (0.48 * (1.0 - fresnelSkin * 0.25) + 0.52 * tirEdge);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        }
      `,
      uniforms: { uTime: { value: 0 }, uBeta: { value: 0.65 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const voidWake = new THREE.Mesh(voidGeo, this.deathLineMat);
    const rimGeo = new THREE.CylinderGeometry(0.019, 0.105, 1.0, 24, 1, true);
    rimGeo.rotateZ(Math.PI / 2);
    rimGeo.translate(-0.5, 0, 0);
    const voidRim = new THREE.Mesh(
      rimGeo,
      createWaveShellMaterial(new THREE.Color(0.28, 0.58, 1.05), 0.18),
    );
    this.deathLineGroup.add(voidWake, voidRim);
    this.deathLineGroup.position.set(-1.16, 0, 0);
    this.shipGroup.add(this.deathLineGroup);

    const rimKey = new THREE.PointLight("#8ad8ff", 1.85, 5.5);
    rimKey.position.set(1.2, 1.4, 1.6);
    const sternBounce = new THREE.PointLight("#ffb86c", 1.1, 4.5);
    sternBounce.position.set(-1.4, 0.5, -1.2);
    this.shipGroup.add(rimKey, sternBounce);

    this.shipGroup.position.y = 0.65;
    this.group.add(this.shipGroup);
  }

  update(beta: number, elapsed: number, dt: number): void {
    this.shipGroup.position.y = 0.65 + Math.sin(elapsed * 2.0) * 0.035;
    const isFtl = Math.abs(beta) >= 1;
    this.warpPhase += dt * (0.4 + Math.abs(beta));
    this.warpShellMat.uniforms.uBeta.value = beta;
    this.warpShellMat.uniforms.uWarpPhase.value = this.warpPhase;
    this.warpShellMat.uniforms.uFtlViolation.value = isFtl ? 1.0 : 0.0;
    this.necTorus.visible = isFtl;
    this.deathLineGroup.visible = Math.abs(beta) > 0.12;
    if (this.deathLineGroup.visible) {
      this.deathLineGroup.scale.set(0.55 + Math.min(1.8, Math.abs(beta) * 1.45), 1, 1);
      this.deathLineMat.uniforms.uTime.value = elapsed;
      this.deathLineMat.uniforms.uBeta.value = Math.abs(beta);
    }
    this.drivePlumeMat.uniforms.uTime.value = elapsed;

    const key = beta.toFixed(2);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const geo = this.solidMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const theta = warpExpansionField(x, z, 1.15, 2.8, beta);
      const y = 1.25 * Math.tanh((theta * 0.42) / 1.25);
      pos.setY(i, y);
      if (y < 0) {
        this.cTmp.copy(this.cFlat).lerp(this.cContract, Math.min(1, -y * 1.35));
      } else {
        this.cTmp.copy(this.cFlat).lerp(this.cExpand, Math.min(1, y * 1.35));
      }
      col.setXYZ(i, this.cTmp.r, this.cTmp.g, this.cTmp.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    if (!isFtl) {
      (this.drivePlumeMat.uniforms.uCoreColor.value as THREE.Color).setRGB(0.55, 1.25, 1.75);
      for (const m of this.fieldRingsMat) m.color.setRGB(0.58, 1.18, 1.48);
    } else {
      (this.drivePlumeMat.uniforms.uCoreColor.value as THREE.Color).setRGB(1.65, 0.72, 0.32);
      for (const m of this.fieldRingsMat) m.color.setRGB(1.55, 0.68, 0.32);
    }
  }
}

export class GeometryCosmosScene implements ISceneController {
  readonly actId = "geometry-cosmos" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("geometry-cosmos");

  private curvatureMesh: THREE.Mesh;
  private curvatureMat: THREE.ShaderMaterial;
  private geodesicGroup = new THREE.Group();
  private geodesicEdges: THREE.Mesh[] = [];
  private geodesicFillMesh: THREE.Mesh | null = null;
  private geodesicFillMat: THREE.MeshBasicMaterial;
  private geodesicTubeMat: THREE.MeshStandardMaterial;
  private curvaturePins: THREE.Mesh[] = [];
  private holonomyGroup = new THREE.Group();
  private holonomyRefArrow: TangentArrowHandle;
  private holonomyRotArrow: TangentArrowHandle;
  private holonomySweepArrow: TangentArrowHandle;
  private holonomyBreadcrumbs: {
    handle: TangentArrowHandle;
    sampleIdx: number;
    uThreshold: number;
  }[] = [];
  private holonomyCycleTime = 0;
  private holonomyArcMesh: THREE.Mesh | null = null;
  private holonomyArcMat: THREE.MeshBasicMaterial;
  private measuredHolonomyDeg = 0;
  private holonomySamples: {
    pos: THREE.Vector3;
    normal: THREE.Vector3;
    dir: THREE.Vector3;
    quat: THREE.Quaternion;
  }[] = [];
  private gwRingPoints: THREE.Points;
  private gwBinaryGroup = new THREE.Group();
  private warpOverlay: WarpMetricOverlay;
  private circleProbeGroup = new THREE.Group();
  private circleLoopMesh: THREE.Mesh | null = null;
  private circleSpokeMesh: THREE.Mesh | null = null;
  private circleCenterPin: THREE.Mesh;
  private circleTubeMat: THREE.MeshStandardMaterial;
  private parallelsProbeGroup = new THREE.Group();
  private parallelMeshes: THREE.Mesh[] = [];
  private parallelCrossPins: THREE.Mesh[] = [];
  private parallelBaseMat: THREE.MeshStandardMaterial;
  private parallelBrightMat: THREE.MeshStandardMaterial;
  private parallelFaintMat: THREE.MeshBasicMaterial;
  private parallelCrossMat: THREE.MeshBasicMaterial;
  private parallelPinP: THREE.Mesh;
  private displayK = useObservatoryStore.getState().curvatureK;
  private lastCurvQuantized = { k: NaN, s: NaN, gw: false, probe: "triangle" as GeometryProbeId };
  private lastHolonomySyncMs = 0;
  private cachedCircleMetrics: ReturnType<typeof computeGeodesicCircle> | null = null;
  private cachedParallelMetrics: ReturnType<typeof computeParallelPencil> | null = null;
  private prefersReducedMotion = false;
  private reducedMotionMql: MediaQueryList | null = null;
  private readonly onReducedMotionChange = (e: MediaQueryListEvent) => {
    this.prefersReducedMotion = e.matches;
  };
  private tmpVec = new THREE.Vector3();
  private tmpLabelPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();

  constructor(ctx: EngineContext) {
    const radSegs = CURVATURE_RAD_SEGS;
    const angSegs = CURVATURE_ANG_SEGS;
    const vertCount = (radSegs + 1) * (angSegs + 1);
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    let vIdx = 0;
    for (let ir = 0; ir <= radSegs; ir++) {
      const rNorm = ir / radSegs;
      for (let ia = 0; ia <= angSegs; ia++) {
        uvs[vIdx * 2] = ia / angSegs;
        uvs[vIdx * 2 + 1] = rNorm;
        vIdx++;
      }
    }
    const stride = angSegs + 1;
    for (let ir = 0; ir < radSegs; ir++) {
      for (let ia = 0; ia < angSegs; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.curvatureMat = new THREE.ShaderMaterial({
      vertexShader: CURVATURE_SURFACE_VERTEX,
      fragmentShader: CURVATURE_SURFACE_FRAGMENT,
      uniforms: {
        uGwActive: { value: 0 },
        uCurvatureK: { value: 1.0 },
        uTime: { value: 0 },
      },
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    this.curvatureMesh = new THREE.Mesh(geo, this.curvatureMat);
    this.curvatureMesh.frustumCulled = false;
    this.curvatureMesh.renderOrder = 0;
    this.group.add(this.curvatureMesh);

    this.geodesicTubeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(1.25, 0.95, 0.38),
      emissive: PALETTE.amber,
      emissiveIntensity: 1.05,
      roughness: 0.28,
      metalness: 0.35,
    });
    this.geodesicFillMat = new THREE.MeshBasicMaterial({
      color: PALETTE.amber,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.group.add(this.geodesicGroup);

    const pinMat = new THREE.MeshStandardMaterial({
      color: PALETTE.amberBright,
      emissive: PALETTE.amber,
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.65,
    });
    const pinGeo = new THREE.SphereGeometry(0.04, 14, 10);
    for (let p = 0; p < 3; p++) {
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.renderOrder = 2;
      this.curvaturePins.push(pin);
      this.geodesicGroup.add(pin);
    }

    // Compact solid 3D tangent arrows raised cleanly above tubes & pins (zero burial, zero sort flip):
    // cyan reference V_0, coral-rose final V_N, opaque ice-white animated sweep + compass puck
    this.holonomyRefArrow = createTangentArrow(0x38bdf8, 0.24, 0.12, 0.015, 0.042, false);
    this.holonomyRotArrow = createTangentArrow(0xfb7185, 0.24, 0.12, 0.015, 0.042, false);
    this.holonomySweepArrow = createTangentArrow(0xf0fdff, 0.27, 0.13, 0.017, 0.046, true);
    this.holonomySweepArrow.material.transparent = false;
    this.holonomySweepArrow.material.depthWrite = true;
    this.holonomyGroup.renderOrder = 3;
    this.holonomySweepArrow.group.renderOrder = 4;
    this.holonomyArcMat = new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.holonomyGroup.add(this.holonomyRefArrow.group, this.holonomyRotArrow.group);
    this.geodesicGroup.add(this.holonomyGroup, this.holonomySweepArrow.group);

    // 9 translucent breadcrumb ghost arrows revealed progressively behind the sweep arrow
    for (let b = 0; b < 9; b++) {
      const handle = createTangentArrow(0xa8e0ff, 0.22, 0.09, 0.0085, 0.024, false);
      handle.material.transparent = true;
      handle.material.opacity = 0.42;
      handle.material.depthWrite = false;
      handle.group.visible = false;
      handle.group.renderOrder = 4;
      this.geodesicGroup.add(handle.group);
      this.holonomyBreadcrumbs.push({ handle, sampleIdx: 0, uThreshold: (b + 1) / 10 });
    }

    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(48 * 3), 3));
    this.gwRingPoints = new THREE.Points(
      ringGeo,
      createRadialPsfPointsMaterial({
        color: PALETTE.cyan,
        map: ctx.assets.coronaTex,
        size: 0.16,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.gwRingPoints.visible = false;
    this.gwRingPoints.frustumCulled = false;
    this.group.add(this.gwRingPoints);

    // Relativistic inspiraling black-hole binary with Doppler-beamed accretion discs & Fresnel photon rings
    const bhMat = new THREE.MeshBasicMaterial({ color: "#000000" });
    const photonRimMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.2);
          vec3 col = mix(vec3(1.15, 0.56, 0.16), vec3(1.65, 1.48, 1.12), rim);
          gl_FragColor = vec4(col * rim * 1.45, rim * 0.92);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const binaryDiskMat = new THREE.ShaderMaterial({
      uniforms: { uTime: ctx.uGlobalTime },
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
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r < 0.42 || r > 1.0) discard;
          float ang = atan(p.y, p.x);
          float doppler = 0.65 + 0.55 * cos(ang + uTime * 3.8);
          float streak = 0.68 + 0.32 * sin(ang * 5.0 - r * 14.0 + uTime * 5.2);
          float radial = smoothstep(0.42, 0.52, r) * (1.0 - smoothstep(0.70, 1.0, r));
          vec3 col = mix(vec3(1.25, 0.48, 0.12), vec3(1.70, 1.45, 1.15), clamp(doppler * 0.68, 0.0, 1.0));
          gl_FragColor = vec4(col * doppler * streak, radial * 0.88);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const bhGeo = new THREE.SphereGeometry(0.135, 24, 16);
    const haloGeo = new THREE.SphereGeometry(0.162, 24, 16);
    const diskGeo = new THREE.RingGeometry(0.15, 0.34, 48);
    for (const side of [-1, 1]) {
      const bh = new THREE.Mesh(bhGeo, bhMat);
      const halo = new THREE.Mesh(haloGeo, photonRimMat);
      const disk = new THREE.Mesh(diskGeo, binaryDiskMat);
      disk.rotation.x = Math.PI / 2;
      bh.add(halo, disk);
      bh.position.x = side * 0.44;
      this.gwBinaryGroup.add(bh);
    }
    this.gwBinaryGroup.position.y = 0.45;
    this.gwBinaryGroup.visible = false;
    this.group.add(this.gwBinaryGroup);

    this.warpOverlay = new WarpMetricOverlay(ctx);
    this.warpOverlay.group.visible = false;
    this.group.add(this.warpOverlay.group);

    // Geodesic Circle (L/R vs 2pi) & Euclid's 5th Postulate (Parallel Geodesic Pencil) probes
    this.circleTubeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.32, 0.88, 1.12),
      emissive: PALETTE.cyan,
      emissiveIntensity: 0.95,
      roughness: 0.28,
      metalness: 0.3,
    });
    this.circleCenterPin = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 14, 10),
      new THREE.MeshBasicMaterial({ color: PALETTE.amberBright }),
    );
    this.circleProbeGroup.add(this.circleCenterPin);
    this.circleProbeGroup.visible = false;
    this.group.add(this.circleProbeGroup);

    this.parallelBaseMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(1.3, 0.95, 0.35),
      emissive: PALETTE.amberBright,
      emissiveIntensity: 1.05,
      roughness: 0.28,
      metalness: 0.3,
    });
    this.parallelBrightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.32, 0.96, 1.15),
      emissive: PALETTE.cyanBright,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.25,
    });
    this.parallelFaintMat = new THREE.MeshBasicMaterial({
      color: "#94afd1",
      transparent: true,
      opacity: 0.42,
    });
    this.parallelCrossMat = new THREE.MeshBasicMaterial({
      color: "#ff9a62",
    });
    this.parallelPinP = new THREE.Mesh(
      new THREE.SphereGeometry(0.056, 14, 10),
      new THREE.MeshBasicMaterial({ color: PALETTE.amberBright }),
    );
    this.parallelsProbeGroup.add(this.parallelPinP);
    this.parallelsProbeGroup.visible = false;
    this.group.add(this.parallelsProbeGroup);

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.reducedMotionMql = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.prefersReducedMotion = this.reducedMotionMql.matches;
      this.reducedMotionMql.addEventListener?.("change", this.onReducedMotionChange);
    }
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("geometry-cosmos");
  }

  private mapPolarCurvature(
    rNorm: number,
    az: number,
    K: number,
    out: THREE.Vector3,
    surfaceLift = 0,
  ): THREE.Vector3 {
    const flatRadius = 2.05;
    if (K > 0.008) {
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(flatRadius / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const theta = kEff * Math.PI * rNorm;
      const rho = rCap * Math.sin(theta);
      const y = rCap * (Math.cos(theta) - 1) + kEff * rClosed;
      const x = rho * Math.cos(az);
      const z = rho * Math.sin(az);
      out.set(x, y, z);
      if (surfaceLift > 0) {
        const len = Math.max(1e-5, Math.hypot(x, y - (kEff * rClosed - rCap), z));
        out.x += (x / len) * surfaceLift;
        out.y += ((y - (kEff * rClosed - rCap)) / len) * surfaceLift;
        out.z += (z / len) * surfaceLift;
      }
      return out;
    }
    const px = flatRadius * rNorm * Math.cos(az);
    const pz = flatRadius * rNorm * Math.sin(az);
    const py = -K * 0.32 * (px * px - pz * pz);
    out.set(px, py, pz);
    if (surfaceLift !== 0) {
      const dHx = -K * 0.64 * px;
      const dHz = K * 0.64 * pz;
      const nLen = Math.max(1e-6, Math.hypot(-dHx, 1, -dHz));
      out.x += (-dHx / nLen) * surfaceLift;
      out.y += (1 / nLen) * surfaceLift;
      out.z += (-dHz / nLen) * surfaceLift;
    }
    return out;
  }

  private surfaceNormalAtPoint(
    pt: THREE.Vector3,
    K: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    if (K > 0.008) {
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const centerY = kEff * rClosed - rCap;
      return out.set(pt.x, pt.y - centerY, pt.z).normalize();
    }
    const dHx = -K * 0.64 * pt.x;
    const dHz = K * 0.64 * pt.z;
    return out.set(-dHx, 1, -dHz).normalize();
  }

  private projectToCurvedSurface(
    pt: THREE.Vector3,
    K: number,
    surfaceLift: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    if (K > 0.008) {
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const centerY = kEff * rClosed - rCap;
      out.set(pt.x, pt.y - centerY, pt.z).normalize();
      return out.multiplyScalar(rCap + surfaceLift).setY(centerY + out.y);
    }
    const py = -K * 0.32 * (pt.x * pt.x - pt.z * pt.z);
    out.set(pt.x, py, pt.z);
    if (surfaceLift !== 0) {
      const dHx = -K * 0.64 * pt.x;
      const dHz = K * 0.64 * pt.z;
      const nLen = Math.max(1e-6, Math.hypot(-dHx, 1, -dHz));
      out.x += (-dHx / nLen) * surfaceLift;
      out.y += (1 / nLen) * surfaceLift;
      out.z += (-dHz / nLen) * surfaceLift;
    }
    return out;
  }

  private buildContinuousEdgePoints(
    pA: THREE.Vector2,
    pB: THREE.Vector2,
    K: number,
    steps = 28,
  ): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    if (K > 0.008) {
      // Exact great-circle SLERP in intrinsic spherical polar space -> continuous across K in (0, 1]
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const toDir = (p: THREE.Vector2) => {
        const th = kEff * Math.PI * Math.min(0.95, p.length());
        const az = Math.atan2(p.y, p.x);
        return new THREE.Vector3(
          Math.sin(th) * Math.cos(az),
          Math.cos(th),
          Math.sin(th) * Math.sin(az),
        ).normalize();
      };
      const na = toDir(pA);
      const nb = toDir(pB);
      const omega = Math.acos(THREE.MathUtils.clamp(na.dot(nb), -1, 1));
      const sinO = Math.sin(omega);
      const centerY = kEff * rClosed - rCap;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const dir =
          sinO > 1e-5
            ? new THREE.Vector3()
                .addScaledVector(na, Math.sin((1 - t) * omega) / sinO)
                .addScaledVector(nb, Math.sin(t * omega) / sinO)
                .normalize()
            : na.clone().lerp(nb, t).normalize();
        pts.push(
          new THREE.Vector3(
            dir.x * (rCap + 0.022),
            centerY + dir.y * (rCap + 0.022),
            dir.z * (rCap + 0.022),
          ),
        );
      }
      return pts;
    }

    // K <= 0: smooth flat-to-hyperbolic inward Poincare geodesic bowing + saddle lift
    const negAbs = Math.max(0, -K);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = THREE.MathUtils.lerp(pA.x, pB.x, t);
      const py = THREE.MathUtils.lerp(pA.y, pB.y, t);
      const bow = 1 - negAbs * 0.42 * 4 * t * (1 - t);
      const bx = px * bow;
      const by = py * bow;
      pts.push(
        this.mapPolarCurvature(
          Math.min(0.95, Math.hypot(bx, by)),
          Math.atan2(by, bx),
          K,
          new THREE.Vector3(),
          0.022,
        ),
      );
    }
    return pts;
  }

  private rebuildCircleProbe(K: number, scale: number): void {
    if (this.circleLoopMesh) {
      this.circleLoopMesh.geometry.dispose();
      this.circleProbeGroup.remove(this.circleLoopMesh);
      this.circleLoopMesh = null;
    }
    if (this.circleSpokeMesh) {
      this.circleSpokeMesh.geometry.dispose();
      this.circleProbeGroup.remove(this.circleSpokeMesh);
      this.circleSpokeMesh = null;
    }
    const rNorm = THREE.MathUtils.clamp(0.56 * scale, 0.16, 0.72);
    const segs = 72;
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const az = (i / segs) * Math.PI * 2;
      ringPts.push(this.mapPolarCurvature(rNorm, az, K, new THREE.Vector3(), 0.024));
    }
    const ringPath = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < segs; i++) {
      ringPath.add(new THREE.LineCurve3(ringPts[i], ringPts[i + 1]));
    }
    this.circleLoopMesh = new THREE.Mesh(
      new THREE.TubeGeometry(ringPath, 80, 0.014, 8, true),
      this.circleTubeMat,
    );
    this.circleLoopMesh.renderOrder = 2;

    // Visible geodesic radius spoke from center to perimeter
    const spokePts: THREE.Vector3[] = [];
    const spokeSegs = 24;
    for (let i = 0; i <= spokeSegs; i++) {
      spokePts.push(
        this.mapPolarCurvature((rNorm * i) / spokeSegs, Math.PI * 0.25, K, new THREE.Vector3(), 0.026),
      );
    }
    const spokePath = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < spokeSegs; i++) {
      spokePath.add(new THREE.LineCurve3(spokePts[i], spokePts[i + 1]));
    }
    this.circleSpokeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(spokePath, 24, 0.012, 8, false),
      this.geodesicTubeMat,
    );
    this.circleSpokeMesh.renderOrder = 2;

    this.mapPolarCurvature(0, 0, K, this.circleCenterPin.position, 0.032);
    this.circleProbeGroup.add(this.circleLoopMesh, this.circleSpokeMesh);
  }

  private rebuildParallelsProbe(K: number, scale: number): void {
    for (const m of this.parallelMeshes) {
      m.geometry.dispose();
      this.parallelsProbeGroup.remove(m);
    }
    this.parallelMeshes = [];
    for (const pin of this.parallelCrossPins) {
      pin.geometry.dispose();
      this.parallelsProbeGroup.remove(pin);
    }
    this.parallelCrossPins = [];

    const makeTube = (pts: THREE.Vector3[], radius: number, mat: THREE.Material) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let k = 0; k < pts.length - 1; k++) {
        path.add(new THREE.LineCurve3(pts[k], pts[k + 1]));
      }
      const mesh = new THREE.Mesh(
        new THREE.TubeGeometry(path, Math.max(16, pts.length), radius, 6, false),
        mat,
      );
      mesh.renderOrder = 2;
      this.parallelsProbeGroup.add(mesh);
      this.parallelMeshes.push(mesh);
      return mesh;
    };

    const pencil = computeParallelPencil(K, 0.72 * scale, 9, 42);
    const midIdx = Math.floor(pencil.rays.length / 2);

    if (K > 0.008) {
      // Exact spherical great circles on S^2 positioned cleanly on the front (+Z) hemisphere
      const kEff = Math.min(1, K);
      const rClosed = THREE.MathUtils.lerp(2.05 / Math.PI, 1.42, kEff);
      const rCap = rClosed / kEff;
      const centerY = kEff * rClosed - rCap;
      const liftR = rCap + 0.024;
      const toSurface = (u: THREE.Vector3, extraLift = 0) =>
        new THREE.Vector3(
          u.x * (liftR + extraLift),
          centerY + u.y * (liftR + extraLift),
          u.z * (liftR + extraLift),
        );

      const sEff = THREE.MathUtils.clamp(scale, 0.55, 1.0);
      const halfArc = Math.min(Math.PI * 0.56, kEff * Math.PI * (0.58 * sEff + 0.14));
      const thBase = kEff * Math.PI * THREE.MathUtils.lerp(0.18, 0.46, kEff);
      const thP = kEff * Math.PI * THREE.MathUtils.lerp(0.06, 0.16, kEff);

      const baseCenter = new THREE.Vector3(0, Math.cos(thBase), Math.sin(thBase)).normalize();
      const east = new THREE.Vector3(1, 0, 0);
      const basePts: THREE.Vector3[] = [];
      for (let s = 0; s <= 40; s++) {
        const phi = THREE.MathUtils.lerp(-halfArc, halfArc, s / 40);
        const dir = baseCenter
          .clone()
          .multiplyScalar(Math.cos(phi))
          .addScaledVector(east, Math.sin(phi))
          .normalize();
        basePts.push(toSurface(dir));
      }
      makeTube(basePts, 0.017, this.parallelBaseMat);

      const pDir = new THREE.Vector3(0, Math.cos(thP), Math.sin(thP)).normalize();
      const southP = new THREE.Vector3(0, -Math.sin(thP), Math.cos(thP)).normalize();
      this.parallelPinP.position.copy(toSurface(pDir, 0.016));

      const nBase = new THREE.Vector3().crossVectors(baseCenter, east).normalize();
      const crossGeo = new THREE.SphereGeometry(0.036, 12, 8);

      for (let i = 0; i < pencil.rays.length; i++) {
        const ray = pencil.rays[i];
        const tDir = east
          .clone()
          .multiplyScalar(Math.cos(ray.angleFromBaseRad))
          .addScaledVector(southP, Math.sin(ray.angleFromBaseRad))
          .normalize();
        const rayPts: THREE.Vector3[] = [];
        for (let s = 0; s <= 40; s++) {
          const phi = THREE.MathUtils.lerp(-halfArc, halfArc, s / 40);
          const dir = pDir
            .clone()
            .multiplyScalar(Math.cos(phi))
            .addScaledVector(tDir, Math.sin(phi))
            .normalize();
          rayPts.push(toSurface(dir));
        }
        const isMid = i === midIdx;
        const mat = isMid ? this.parallelBaseMat : this.parallelFaintMat;
        const rTube = isMid ? 0.012 : 0.0075;
        makeTube(rayPts, rTube, mat);

        // Place exact great-circle intersection markers where rays cross the amber base geodesic
        if (K > 0.2 && (isMid || i === 1 || i === pencil.rays.length - 2)) {
          const nRay = new THREE.Vector3().crossVectors(pDir, tDir).normalize();
          const xVec = new THREE.Vector3().crossVectors(nBase, nRay);
          if (xVec.lengthSq() > 1e-6) {
            xVec.normalize();
            for (const sign of [-1, 1]) {
              const cand = xVec.clone().multiplyScalar(sign);
              const angFromBase = Math.acos(THREE.MathUtils.clamp(cand.dot(baseCenter), -1, 1));
              const angFromP = Math.acos(THREE.MathUtils.clamp(cand.dot(pDir), -1, 1));
              if (angFromBase <= halfArc + 0.04 && angFromP <= halfArc + 0.04 && cand.z > -0.18) {
                const pin = new THREE.Mesh(crossGeo.clone(), this.parallelCrossMat);
                pin.position.copy(toSurface(cand, 0.012));
                this.parallelsProbeGroup.add(pin);
                this.parallelCrossPins.push(pin);
              }
            }
          }
        }
      }
      crossGeo.dispose();
      return;
    }

    // K <= 0: Euclidean plane & hyperbolic saddle geodesic fan
    const sEff = THREE.MathUtils.clamp(scale, 0.45, 0.95);
    const offsetD = 0.24 * sEff;
    const span = 0.68 * Math.max(0.65, sEff);
    const baseA = new THREE.Vector2(-span, -offsetD * 0.7);
    const baseB = new THREE.Vector2(span, -offsetD * 0.7);
    const pPoint = new THREE.Vector2(0, offsetD * 0.95);

    const basePts = this.buildContinuousEdgePoints(baseA, baseB, K, 36);
    makeTube(basePts, 0.015, this.parallelBaseMat);

    this.mapPolarCurvature(
      Math.min(0.86, pPoint.length()),
      Math.atan2(pPoint.y, pPoint.x),
      K,
      this.parallelPinP.position,
      0.036,
    );

    for (let i = 0; i < pencil.rays.length; i++) {
      const ray = pencil.rays[i];
      const dx = Math.cos(ray.angleFromBaseRad) * span;
      const dy = Math.sin(ray.angleFromBaseRad) * span;
      const endA = new THREE.Vector2(pPoint.x - dx, pPoint.y - dy);
      const endB = new THREE.Vector2(pPoint.x + dx, pPoint.y + dy);
      if (endA.length() > 0.86) endA.setLength(0.86);
      if (endB.length() > 0.86) endB.setLength(0.86);

      const leftHalf = this.buildContinuousEdgePoints(endA, pPoint, K, 20);
      const rightHalf = this.buildContinuousEdgePoints(pPoint, endB, K, 20);
      const fullPts = leftHalf.concat(rightHalf.slice(1));

      const isMid = i === midIdx;
      const mat = isMid
        ? this.parallelBaseMat
        : ray.intersectsBase
          ? this.parallelFaintMat
          : this.parallelBrightMat;
      const rTube = isMid ? 0.011 : ray.intersectsBase ? 0.0055 : 0.0095;
      makeTube(fullPts, rTube, mat);
    }
  }

  private updateCurvatureGeometry(
    K: number,
    scale: number,
    gwActive: boolean,
    probe: GeometryProbeId,
  ): void {
    const kQ = Math.round(K * 100);
    const sQ = Math.round(scale * 100);
    const geo = this.curvatureMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;

    this.curvatureMat.uniforms.uGwActive.value = gwActive ? 1.0 : 0.0;
    this.curvatureMat.uniforms.uCurvatureK.value = K;

    const changed =
      kQ !== this.lastCurvQuantized.k ||
      sQ !== this.lastCurvQuantized.s ||
      gwActive !== this.lastCurvQuantized.gw ||
      probe !== this.lastCurvQuantized.probe;
    if (changed) {
      this.lastCurvQuantized.k = kQ;
      this.lastCurvQuantized.s = sQ;
      this.lastCurvQuantized.gw = gwActive;
      this.lastCurvQuantized.probe = probe;
      let idx = 0;
      for (let ir = 0; ir <= CURVATURE_RAD_SEGS; ir++) {
        const rNorm = ir / CURVATURE_RAD_SEGS;
        for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
          const az = (ia / CURVATURE_ANG_SEGS) * Math.PI * 2;
          if (gwActive) {
            const px = 2.05 * rNorm * Math.cos(az);
            const pz = 2.05 * rNorm * Math.sin(az);
            pos.setXYZ(idx, px, 0, pz);
          } else {
            this.mapPolarCurvature(rNorm, az, K, this.tmpVec, 0);
            pos.setXYZ(idx, this.tmpVec.x, this.tmpVec.y, this.tmpVec.z);
          }
          idx++;
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      const nrmAttr = geo.attributes.normal as THREE.BufferAttribute;
      for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
        nrmAttr.setXYZ(ia, 0, 1, 0);
      }
      if (!gwActive && K > 0.99) {
        const southOffset = CURVATURE_RAD_SEGS * (CURVATURE_ANG_SEGS + 1);
        for (let ia = 0; ia <= CURVATURE_ANG_SEGS; ia++) {
          nrmAttr.setXYZ(southOffset + ia, 0, -1, 0);
        }
      }
      nrmAttr.needsUpdate = true;
      geo.computeBoundingSphere();

      if (!gwActive && probe === "triangle") {
        for (const m of this.geodesicEdges) {
          m.geometry.dispose();
          this.geodesicGroup.remove(m);
        }
        this.geodesicEdges = [];
        if (this.geodesicFillMesh) {
          this.geodesicFillMesh.geometry.dispose();
          this.geodesicGroup.remove(this.geodesicFillMesh);
          this.geodesicFillMesh = null;
        }

        // Smoothly match the exact spherical octant circumradius (acos(1/sqrt(3))/pi) at K=1
        // so the triangle sits cleanly on the upper-front dome with vertex 0 facing +Z.
        const kBlend = THREE.MathUtils.clamp(K, 0, 1);
        const rVert = THREE.MathUtils.lerp(0.60, SPHERICAL_OCTANT_R_NORM, kBlend) * scale;
        const verts2D = [0, 1, 2].map((j) => {
          const ang = Math.PI / 2 - (j * Math.PI * 2) / 3;
          return new THREE.Vector2(Math.cos(ang) * rVert, Math.sin(ang) * rVert);
        });

        const perimeterPts: THREE.Vector3[] = [];
        const loopPts3D: Point3[] = [];
        const loopNormals3D: Point3[] = [];
        const nTmp = new THREE.Vector3();

        // Exact piecewise-linear path matches tube mesh 1:1 with parallel transport samples
        for (let e = 0; e < 3; e++) {
          const edgePts = this.buildContinuousEdgePoints(
            verts2D[e],
            verts2D[(e + 1) % 3],
            K,
            40,
          );
          const edgeCurvePath = new THREE.CurvePath<THREE.Vector3>();
          for (let k = 0; k < edgePts.length - 1; k++) {
            const p = edgePts[k];
            perimeterPts.push(p);
            loopPts3D.push({ x: p.x, y: p.y, z: p.z });
            this.surfaceNormalAtPoint(p, K, nTmp);
            loopNormals3D.push({ x: nTmp.x, y: nTmp.y, z: nTmp.z });
            edgeCurvePath.add(new THREE.LineCurve3(edgePts[k], edgePts[k + 1]));
          }
          const tubeGeo = new THREE.TubeGeometry(edgeCurvePath, 44, 0.014, 8, false);
          const tube = new THREE.Mesh(tubeGeo, this.geodesicTubeMat);
          tube.renderOrder = 2;
          this.geodesicGroup.add(tube);
          this.geodesicEdges.push(tube);

          const v = verts2D[e];
          this.mapPolarCurvature(
            Math.min(0.95, v.length()),
            Math.atan2(v.y, v.x),
            K,
            this.tmpVec,
            0.022,
          );
          this.curvaturePins[e].position.copy(this.tmpVec);
        }

        // Exact closing sample at vertex 0
        if (loopPts3D.length > 0) {
          loopPts3D.push({ ...loopPts3D[0] });
          loopNormals3D.push({ ...loopNormals3D[0] });
        }

        // Curved surface-conforming translucent fill mesh (6 radial rings, reusable material)
        if (perimeterPts.length >= 3) {
          this.geodesicFillMat.color.set(K >= 0 ? PALETTE.amber : PALETTE.cyan);
          const apex = this.mapPolarCurvature(0, 0, K, new THREE.Vector3(), 0.016);
          const rings = 6;
          const nPerim = perimeterPts.length;
          const fillPos: number[] = [];
          const pLerp = new THREE.Vector3();
          const q0 = new THREE.Vector3();
          const q1 = new THREE.Vector3();
          const q2 = new THREE.Vector3();
          const q3 = new THREE.Vector3();

          for (let r = 0; r < rings; r++) {
            const t0 = r / rings;
            const t1 = (r + 1) / rings;
            for (let i = 0; i < nPerim; i++) {
              const p1 = perimeterPts[i];
              const p2 = perimeterPts[(i + 1) % nPerim];
              pLerp.copy(apex).lerp(p1, t0);
              this.projectToCurvedSurface(pLerp, K, 0.016, q0);
              pLerp.copy(apex).lerp(p2, t0);
              this.projectToCurvedSurface(pLerp, K, 0.016, q1);
              pLerp.copy(apex).lerp(p1, t1);
              this.projectToCurvedSurface(pLerp, K, 0.016, q2);
              pLerp.copy(apex).lerp(p2, t1);
              this.projectToCurvedSurface(pLerp, K, 0.016, q3);

              if (r === 0) {
                fillPos.push(q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z);
              } else {
                fillPos.push(
                  q0.x, q0.y, q0.z, q2.x, q2.y, q2.z, q3.x, q3.y, q3.z,
                  q0.x, q0.y, q0.z, q3.x, q3.y, q3.z, q1.x, q1.y, q1.z,
                );
              }
            }
          }
          const fillGeo = new THREE.BufferGeometry();
          fillGeo.setAttribute("position", new THREE.Float32BufferAttribute(fillPos, 3));
          this.geodesicFillMesh = new THREE.Mesh(fillGeo, this.geodesicFillMat);
          this.geodesicFillMesh.renderOrder = 1;
          this.geodesicGroup.add(this.geodesicFillMesh);
        }

        // Exact discrete Levi-Civita parallel transport around the closed geodesic loop
        this.holonomyCycleTime = 0;
        if (this.holonomyArcMesh) {
          this.holonomyArcMesh.geometry.dispose();
          this.holonomyGroup.remove(this.holonomyArcMesh);
          this.holonomyArcMesh = null;
        }
        if (loopPts3D.length >= 4) {
          const initialDir: Point3 = {
            x: loopPts3D[1].x - loopPts3D[0].x,
            y: loopPts3D[1].y - loopPts3D[0].y,
            z: loopPts3D[1].z - loopPts3D[0].z,
          };
          const samples = computeParallelTransportLoop(loopPts3D, loopNormals3D, initialDir);
          const tmpObj = new THREE.Group();
          const liftExtra = 0.073; // tube at 0.022 + 0.073 = 0.095 above surface (clears 0.036 tube & 0.062 pin)
          this.holonomySamples = samples.map((s) => {
            const normal = new THREE.Vector3(s.normal.x, s.normal.y, s.normal.z).normalize();
            const dir = new THREE.Vector3(s.dir.x, s.dir.y, s.dir.z).normalize();
            const pos = new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z).addScaledVector(normal, liftExtra);
            orientArrowInTangentFrame(tmpObj, dir, normal);
            return { pos, normal, dir, quat: tmpObj.quaternion.clone() };
          });
          // Enforce hemisphere continuity for wobble-free quaternion SLERP
          for (let i = 1; i < this.holonomySamples.length; i++) {
            const pq = this.holonomySamples[i - 1].quat;
            const cq = this.holonomySamples[i].quat;
            if (pq.dot(cq) < 0) cq.set(-cq.x, -cq.y, -cq.z, -cq.w);
          }

          const first = this.holonomySamples[0];
          const last = this.holonomySamples[this.holonomySamples.length - 1];
          this.holonomyGroup.position.copy(first.pos);
          this.holonomyRefArrow.group.quaternion.copy(first.quat);
          this.holonomyRotArrow.group.quaternion.copy(last.quat);

          const deltaRad = signedAngleInTangentPlane(
            { x: first.dir.x, y: first.dir.y, z: first.dir.z },
            { x: last.dir.x, y: last.dir.y, z: last.dir.z },
            { x: first.normal.x, y: first.normal.y, z: first.normal.z },
          );
          this.measuredHolonomyDeg = THREE.MathUtils.radToDeg(deltaRad);
          const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
          if (nowMs - this.lastHolonomySyncMs >= 100 || Math.abs(this.displayK - useObservatoryStore.getState().curvatureK) < 0.003) {
            this.lastHolonomySyncMs = nowMs;
            useObservatoryStore.setState({ measuredHolonomyDeg: this.measuredHolonomyDeg });
          }
          // Avoid K = 0 coincident cyan/coral Z-fighting when angle defect vanishes
          this.holonomyRotArrow.group.visible = Math.abs(this.measuredHolonomyDeg) >= 1.0;

          // Map 9 breadcrumb ghost arrows evenly across the 3 edges (1/3, 2/3, corner)
          const nTotal = this.holonomySamples.length - 1;
          for (let b = 0; b < this.holonomyBreadcrumbs.length; b++) {
            const bc = this.holonomyBreadcrumbs[b];
            const uPos = (b + 1) / (this.holonomyBreadcrumbs.length + 1);
            const sIdx = Math.min(nTotal, Math.round(uPos * nTotal));
            const sample = this.holonomySamples[sIdx];
            bc.sampleIdx = sIdx;
            bc.uThreshold = uPos;
            bc.handle.group.position.copy(sample.pos);
            bc.handle.group.quaternion.copy(sample.quat);
            bc.handle.group.visible = false;
          }

          if (Math.abs(this.measuredHolonomyDeg) > 1.0) {
            const segs = 24;
            const arcR = 0.27;
            const arcPos: number[] = [];
            const p0 = new THREE.Vector3();
            const p1 = new THREE.Vector3();
            const lift = first.normal.clone().multiplyScalar(-0.008);
            for (let s = 0; s < segs; s++) {
              const a0 = (s / segs) * deltaRad;
              const a1 = ((s + 1) / segs) * deltaRad;
              p0.copy(first.dir).applyAxisAngle(first.normal, a0).multiplyScalar(arcR).add(lift);
              p1.copy(first.dir).applyAxisAngle(first.normal, a1).multiplyScalar(arcR).add(lift);
              arcPos.push(lift.x, lift.y, lift.z, p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
            }
            const arcGeo = new THREE.BufferGeometry();
            arcGeo.setAttribute("position", new THREE.Float32BufferAttribute(arcPos, 3));
            this.holonomyArcMesh = new THREE.Mesh(arcGeo, this.holonomyArcMat);
            this.holonomyArcMesh.renderOrder = 2;
            this.holonomyGroup.add(this.holonomyArcMesh);
          }
        } else {
          this.holonomySamples = [];
          this.measuredHolonomyDeg = 0;
          this.holonomyRotArrow.group.visible = false;
          for (const bc of this.holonomyBreadcrumbs) bc.handle.group.visible = false;
        }
      }
      if (!gwActive) {
        if (probe === "circle") {
          this.rebuildCircleProbe(K, scale);
          this.cachedCircleMetrics = computeGeodesicCircle(K, 1.05 * scale);
        } else if (probe === "parallels") {
          this.rebuildParallelsProbe(K, scale);
          this.cachedParallelMetrics = computeParallelPencil(K, 0.72 * scale, 9);
        }
      }
    }
  }

  onEnter(_ctx: EngineContext, state: ObservatoryState): void {
    this.displayK = state.curvatureK;
  }

  snapDisplayState(state: ObservatoryState): void {
    this.displayK = state.curvatureK;
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const ui = UI_STRINGS[state.locale];
    const probe = state.geometryProbe;
    const isCurv = !state.warpMode && !state.gwRipples;
    this.curvatureMesh.visible = !state.warpMode;
    this.geodesicGroup.visible = isCurv && probe === "triangle";
    this.circleProbeGroup.visible = isCurv && probe === "circle";
    this.parallelsProbeGroup.visible = isCurv && probe === "parallels";
    this.warpOverlay.group.visible = state.warpMode;

    if (this.prefersReducedMotion || Math.abs(this.displayK - state.curvatureK) < 0.002) {
      this.displayK = state.curvatureK;
    } else {
      this.displayK = THREE.MathUtils.lerp(
        this.displayK,
        state.curvatureK,
        1 - Math.exp(-dt * 6.5),
      );
    }

    this.curvatureMat.uniforms.uTime.value = elapsed;
    if (state.warpMode) {
      this.warpOverlay.update(state.warpBeta, elapsed, dt);
      const pCon = ctx.projectToScreen(this.tmpLabelPos.set(1.65, 0.95, 0));
      labelsOut.push({
        id: "warp-contract",
        text: ui.sceneLabels.warpContract,
        x: pCon.x,
        y: pCon.y,
        visible: pCon.visible,
        accent: true,
      });
      const pExp = ctx.projectToScreen(this.tmpLabelPos.set(-1.65, 0.95, 0));
      labelsOut.push({
        id: "warp-expand",
        text: ui.sceneLabels.warpExpand,
        x: pExp.x,
        y: pExp.y,
        visible: pExp.visible,
      });
      if (state.warpBeta > 0.12) {
        const pDeath = ctx.projectToScreen(this.tmpLabelPos.set(-2.1, -0.35, 0));
        labelsOut.push({
          id: "warp-deathline",
          text: ui.sceneLabels.deathLineWake,
          x: pDeath.x,
          y: pDeath.y,
          visible: pDeath.visible,
          accent: true,
        });
      }
    } else {
      this.updateCurvatureGeometry(
        this.displayK,
        state.triangleScale,
        state.gwRipples,
        probe,
      );
      // Keep curvature dome & geodesics stationary facing the viewer (no involuntary spin confusion)
      this.curvatureMesh.rotation.y = 0;
      this.geodesicGroup.rotation.y = 0;
      if (!state.gwRipples && probe === "triangle") {
        const samples = this.holonomySamples;
        if (samples.length >= 2) {
          // 11.1 s eased cycle with 0.55 s corner dwells at V1 & V2 and 1.8 s hold at V0
          // Edge0 [0.4..2.8] | Dwell1 [2.8..3.35] | Edge1 [3.35..5.75] | Dwell2 [5.75..6.3] | Edge2 [6.3..8.7] | Hold [8.7..10.5] | FadeOut [10.5..11.1]
          const CYCLE_LEN = 11.1;
          this.holonomyCycleTime = (this.holonomyCycleTime + dt) % CYCLE_LEN;
          const tC = this.holonomyCycleTime;
          const easeIO = (x: number) => x * x * (3 - 2 * x);
          let u = 0;
          let opacity = 1.0;
          if (tC < 0.4) {
            u = 0;
            opacity = tC / 0.4;
          } else if (tC < 2.8) {
            u = (1 / 3) * easeIO((tC - 0.4) / 2.4);
          } else if (tC < 3.35) {
            u = 1 / 3;
          } else if (tC < 5.75) {
            u = 1 / 3 + (1 / 3) * easeIO((tC - 3.35) / 2.4);
          } else if (tC < 6.3) {
            u = 2 / 3;
          } else if (tC < 8.7) {
            u = 2 / 3 + (1 / 3) * easeIO((tC - 6.3) / 2.4);
          } else if (tC < 10.5) {
            u = 1.0;
          } else {
            u = 1.0;
            opacity = Math.max(0, (CYCLE_LEN - tC) / 0.6);
          }

          this.holonomySweepArrow.group.visible = opacity > 0.02;
          if (this.holonomySweepArrow.puckMaterial) {
            this.holonomySweepArrow.puckMaterial.opacity = 0.28 * opacity;
          }

          const segF = u * (samples.length - 1);
          const idx0 = Math.min(samples.length - 2, Math.floor(segF));
          const alpha = segF - idx0;
          const s0 = samples[idx0];
          const s1 = samples[idx0 + 1];
          this.holonomySweepArrow.group.position.copy(s0.pos).lerp(s1.pos, alpha);
          this.tmpQuat.copy(s0.quat).slerp(s1.quat, alpha);
          this.holonomySweepArrow.group.quaternion.copy(this.tmpQuat);

          // Progressive breadcrumb ghost arrows reveal behind the live sweep arrow
          for (const bc of this.holonomyBreadcrumbs) {
            const passed = u >= bc.uThreshold;
            bc.handle.group.visible = passed && opacity > 0.08;
            if (bc.handle.group.visible) {
              bc.handle.material.opacity = 0.44 * opacity;
            }
          }
        }
        this.geodesicGroup.updateMatrixWorld();
        this.holonomyGroup.getWorldPosition(this.tmpLabelPos);
        // Anchor label cleanly below/in front of vertex 0 so cyan/coral arrows & sector arc remain unobstructed
        this.tmpLabelPos.y -= 0.28;
        this.tmpLabelPos.z += 0.14;
        const pHol = ctx.projectToScreen(this.tmpLabelPos);
        const sign = this.measuredHolonomyDeg >= 0 ? "+" : "−";
        const shortTitle = ui.sceneLabels.holonomyDefect.replace(/\s*\(.*\)$/, "");
        labelsOut.push({
          id: "geo-holonomy",
          text: shortTitle,
          subtext: `Δφ = ${sign}${Math.abs(this.measuredHolonomyDeg).toFixed(1)}°`,
          x: pHol.x,
          y: pHol.y,
          visible: pHol.visible,
          accent: true,
        });
      } else if (!state.gwRipples && probe === "circle") {
        const cm = this.cachedCircleMetrics ?? computeGeodesicCircle(this.displayK, 1.05 * state.triangleScale);
        this.circleProbeGroup.updateMatrixWorld();
        this.circleCenterPin.getWorldPosition(this.tmpLabelPos);
        this.tmpLabelPos.y += 0.24;
        const pCirc = ctx.projectToScreen(this.tmpLabelPos);
        labelsOut.push({
          id: "geo-circle",
          text: ui.geometryProbeLabels.circle,
          subtext: `L/R = ${cm.ratioLOverPiR.toFixed(2)}π`,
          x: pCirc.x,
          y: pCirc.y,
          visible: pCirc.visible,
          accent: true,
        });
      } else if (!state.gwRipples && probe === "parallels") {
        const pm = this.cachedParallelMetrics ?? computeParallelPencil(this.displayK, 0.72 * state.triangleScale, 9);
        this.parallelsProbeGroup.updateMatrixWorld();
        this.parallelPinP.getWorldPosition(this.tmpLabelPos);
        this.tmpLabelPos.y += 0.24;
        const pPar = ctx.projectToScreen(this.tmpLabelPos);
        labelsOut.push({
          id: "geo-parallels",
          text: "P",
          subtext:
            pm.kind === "sphere"
              ? "0 ∥"
              : pm.kind === "flat"
                ? "1 ∥"
                : `∞ ∥ · Π=${pm.angleOfParallelismDeg.toFixed(0)}°`,
          x: pPar.x,
          y: pPar.y,
          visible: pPar.visible,
          accent: true,
        });
      }
    }

    this.gwRingPoints.visible = state.gwRipples && !state.warpMode;
    this.gwBinaryGroup.visible = state.gwRipples && !state.warpMode;
    if (state.gwRipples && !state.warpMode) {
      // Binary orbit frequency = omega_gw / 2 = 2.4 rad/s (synced with 4.8 rad/s GW phase)
      this.gwBinaryGroup.rotation.y = elapsed * 2.4;
      const pts = this.gwRingPoints.geometry.attributes.position as THREE.BufferAttribute;
      const strain = 0.09 * Math.sin(elapsed * 4.8);
      for (let i = 0; i < pts.count; i++) {
        const a = (i / pts.count) * Math.PI * 2;
        const r0 = 2.35;
        pts.setXYZ(
          i,
          Math.cos(a) * r0 * (1 + strain),
          0.35,
          Math.sin(a) * r0 * (1 - strain),
        );
      }
      pts.needsUpdate = true;
    }

    syncGeometryCosmosConsequence(
      state.warpMode,
      state.warpBeta,
      state.gwRipples,
      state.curvatureK,
      state.testMode,
    );
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const kFinite = Number.isFinite(state.curvatureK) && Math.abs(state.curvatureK) <= 1.001;
    const warpBetaFinite = Number.isFinite(state.warpBeta) && state.warpBeta >= 0;
    const holonomyOk =
      this.measuredHolonomyDeg === null || Number.isFinite(this.measuredHolonomyDeg);
    return {
      actId: this.actId,
      ready: kFinite && warpBetaFinite && holonomyOk,
      metrics: {
        curvatureK: Number(state.curvatureK.toFixed(3)),
        geometryProbe: state.geometryProbe,
        warpMode: state.warpMode,
        warpBeta: Number(state.warpBeta.toFixed(3)),
        relBeta: Number(warpOpticalBeta(state.warpMode, state.warpBeta).toFixed(3)),
        blackDomainRefractiveN: Math.round(blackDomainOptics().refractiveIndexN),
        gwRipples: state.gwRipples,
        measuredHolonomyDeg:
          this.measuredHolonomyDeg !== null
            ? Number(this.measuredHolonomyDeg.toFixed(2))
            : "n/a",
        cosmologyPreset: state.cosmologyPreset,
      },
      invariants: [
        {
          id: "geometry.curvature_in_bounds",
          ok: kFinite,
          actual: Number(state.curvatureK.toFixed(3)),
          expected: "finite K in [-1, 1]",
          severity: "error",
        },
        {
          id: "geometry.holonomy_finite",
          ok: holonomyOk,
          actual: this.measuredHolonomyDeg ?? 0,
          expected: "null or finite holonomy deg",
          severity: "error",
        },
        {
          id: "geometry.warp_beta_finite",
          ok: warpBetaFinite,
          actual: Number(state.warpBeta.toFixed(3)),
          expected: "finite >= 0",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.reducedMotionMql?.removeEventListener?.("change", this.onReducedMotionChange);
    this.geodesicTubeMat.dispose();
    this.geodesicFillMat.dispose();
    this.holonomyArcMat.dispose();
    this.circleTubeMat.dispose();
    this.parallelBaseMat.dispose();
    this.parallelBrightMat.dispose();
    this.parallelFaintMat.dispose();
    this.parallelCrossMat.dispose();
    ctx.disposeTree(this.group);
  }
}
