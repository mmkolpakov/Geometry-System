/**
 * Act 10 — Redemption of Time:
 * Complete 25-Patch Fermat Quintic Calabi–Yau (z1^5 + z2^5 = 1),
 * M^4 x CY_6 Compactification Lattice & Penrose Conformal Cyclic Cosmology (CCC).
 */

import * as THREE from "three";
import { hashIndex } from "../../domain/random";
import { calabiYauQuinticPoint4D } from "../../domain/sagaPhysics";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncRedemptionConsequence } from "../../state/consequences/redemption";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  CALABI_YAU_FRAGMENT,
  CALABI_YAU_VERTEX,
  createAtmosphereRimMaterial,
  createRadialPsfPointsMaterial,
} from "../shaders";
import { GLSL_FBM_3D, GLSL_SAFE_MATH } from "../shaders/common";
import { SceneLabels } from "../sceneLabels";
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

const CY_N = 5;
const CY_U_STEPS = 26;
const CY_V_STEPS = 24;
const PATCH_COUNT = CY_N * CY_N; // All 25 Fermat quintic coordinate sheets
const PATCH_VERTS = (CY_U_STEPS + 1) * (CY_V_STEPS + 1);
const SURF_VERT_COUNT = PATCH_COUNT * PATCH_VERTS;

const CCC_RING_DEFAULT_A = new THREE.Color(PALETTE.amberBright);
const CCC_RING_DEFAULT_B = new THREE.Color(PALETTE.cyan);
const CCC_RING_REBIRTH_GOLD = new THREE.Color("#f4cb7e");
const CCC_RING_HEATDEATH_COLD = new THREE.Color("#5d84a8");
const CCC_EPOCH_PAST = new THREE.Color("#f4b656");
const CCC_EPOCH_BOUNDARY = new THREE.Color("#fff2cf");
const CCC_EPOCH_NEXT = new THREE.Color("#5ad8ff");

function sampleTrumpetRadius(
  y: number,
  yStart: number,
  yEnd: number,
  rMin: number,
  rMax: number,
): number {
  const t = THREE.MathUtils.clamp((y - yStart) / (yEnd - yStart), 0, 1);
  const smooth = t * t * (3 - 2 * t);
  return rMin + (rMax - rMin) * Math.pow(smooth, 0.82);
}

function sampleAeonEpochRadius(y: number): number {
  if (y <= -0.10) return sampleTrumpetRadius(y, -2.45, -0.05, 0.24, 2.25);
  if (y >= 0.10) return sampleTrumpetRadius(y, 0.05, 2.45, 0.34, 2.25);
  const s = (y + 0.10) / 0.20;
  const smooth = s * s * (3 - 2 * s);
  const rPast = sampleTrumpetRadius(-0.10, -2.45, -0.05, 0.24, 2.25);
  const rNext = sampleTrumpetRadius(0.10, 0.05, 2.45, 0.34, 2.25);
  return THREE.MathUtils.lerp(rPast, rNext, smooth);
}

const PLANET_BLUE_VERTEX = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  void main() {
    vLocalPos = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const PLANET_BLUE_FRAGMENT = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}
  void main() {
    vec3 p = safeNormalize(vLocalPos, vec3(0.0, 1.0, 0.0));
    float continent = fbm(p * 3.1 + vec3(1.7, -0.9, 2.3));
    float detail = fbm(p * 8.4 + vec3(-2.1, 1.4, 0.8));
    float elev = continent * 0.72 + detail * 0.28;
    float land = smoothstep(0.565, 0.625, elev);
    float shelf = smoothstep(0.49, 0.57, elev) * (1.0 - land);
    // Realistic restrained high-latitude polar ice caps (never oversized white helmet)
    float poleIce = smoothstep(0.90, 0.985, abs(p.y) + (detail - 0.5) * 0.06);

    vec3 deepOcean = vec3(0.012, 0.062, 0.21);
    vec3 shallowSea = vec3(0.032, 0.22, 0.42);
    vec3 archipCol = mix(vec3(0.09, 0.23, 0.14), vec3(0.32, 0.28, 0.18), smoothstep(0.61, 0.78, elev));
    vec3 baseCol = mix(deepOcean, shallowSea, shelf);
    baseCol = mix(baseCol, archipCol, land);
    baseCol = mix(baseCol, vec3(0.82, 0.89, 0.96), poleIce * 0.72);

    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 L = normalize(vec3(0.55, 0.46, 0.70));
    vec3 V = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float ndl = max(0.0, dot(N, L));
    float term = smoothstep(-0.12, 0.24, dot(N, L));
    vec3 H = safeNormalize(L + V, N);
    float oceanGlint = safePow(max(0.0, dot(N, H)), 64.0) * (1.0 - land) * (1.0 - poleIce) * term;

    vec3 col = baseCol * (0.14 + 0.95 * ndl) + vec3(0.65, 0.84, 1.0) * oceanGlint * 0.55;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const PLANET_BLUE_CLOUDS_FRAGMENT = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  ${GLSL_SAFE_MATH}
  ${GLSL_FBM_3D}
  void main() {
    vec3 p = safeNormalize(vLocalPos, vec3(0.0, 1.0, 0.0));
    float swirl = fbm(p * 3.8 + vec3(0.4, 2.2, -1.5));
    vec3 warped = p * 5.2 + vec3(swirl * 1.4, -swirl * 0.8, swirl * 1.1);
    float band = fbm(warped);
    float latWeight = 0.45 + 0.55 * (1.0 - p.y * p.y);
    float alpha = smoothstep(0.49, 0.78, band) * latWeight * 0.62;
    if (alpha < 0.01) discard;
    vec3 N = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    float ndl = 0.22 + 0.88 * max(0.0, dot(N, normalize(vec3(0.55, 0.46, 0.70))));
    gl_FragColor = vec4(vec3(0.88, 0.95, 1.0) * ndl, alpha);
  }
`;

export class RedemptionCCCScene implements ISceneController {
  readonly actId = "redemption-time" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("redemption-time");

  private cyGroup = new THREE.Group();
  private cyFrameGroup = new THREE.Group();
  private cyMesh: THREE.Mesh;
  private aeonPivots: THREE.Group[] = [];
  private compactGroup = new THREE.Group();
  private compactNodesInst: THREE.InstancedMesh;
  private compactHalosInst: THREE.InstancedMesh;
  private compactHaloMat: THREE.MeshBasicMaterial;
  private compactMagnifierGroup = new THREE.Group();
  private compactNodeSlots: Array<{ x: number; y: number; z: number; rx: number; ry: number; hx: number; hz: number; isCenter: boolean }> = [];
  private compactInstDummy = new THREE.Object3D();
  private lastCompactProgress = -1;
  private cccHourglassGroup = new THREE.Group();
  private cccEpochGroup = new THREE.Group();
  private cccEpochRingMat: THREE.MeshBasicMaterial;
  private cccEpochGlowMat: THREE.MeshBasicMaterial;
  private cccHawkingRings: THREE.Mesh[] = [];
  private cosmicWebPoints: THREE.Points;
  private cosmicWebMat: THREE.ShaderMaterial;
  private cosmicWebAngle = 0;
  private planetBlueGroup = new THREE.Group();
  private blueClouds: THREE.Mesh;
  private cccUniformTime = { value: 0 };
  private lastAlpha = -1;
  private readonly sceneLabels = new SceneLabels();
  private tmpPosA = new THREE.Vector3();
  private tmpPosB = new THREE.Vector3();
  private tmpPosC = new THREE.Vector3();
  private tmpPosD = new THREE.Vector3();
  private tmpColor = new THREE.Color();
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
    this.group.add(this.cyFrameGroup);

    // M^4 x CY_6 Compactification lattice: 27 genuine instanced Fermat quintic Calabi-Yau manifolds (1 draw call)
    const latticeSpacing = 1.65;
    const miniSteps = 4;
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
            miniPos[idx * 3] = miniPt[0] * 0.22;
            miniPos[idx * 3 + 1] = miniPt[1] * 0.22;
            miniPos[idx * 3 + 2] = miniPt[2] * 0.22;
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
      fragmentShader: CALABI_YAU_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
    });
    const haloGeo = new THREE.TorusGeometry(0.28, 0.010, 8, 28);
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
    this.group.add(this.compactGroup);

    // Penrose Conformal Cyclic Cosmology (CCC) Light-Cone Hourglass & Hawking Rings
    const makeLightConeMaterial = (colRgb: [number, number, number], featherTopLip: boolean) =>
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
          uniform float uFeatherTop;
          varying vec2 vUv;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
            float fresnel = pow(1.0 - ndv, 2.0);
            float az = vUv.x * 16.0;
            float ax = vUv.y * 10.0 - uTime * 0.45;
            float fwAz = max(fwidth(az), 0.02);
            float fwAx = max(fwidth(ax), 0.02);
            float meridian = 1.0 - smoothstep(0.0, fwAz * 1.45, abs(fract(az - 0.5) - 0.5));
            float slice = 1.0 - smoothstep(0.0, fwAx * 1.45, abs(fract(ax - 0.5) - 0.5));
            // Feather the upper cyan aeon cone lip atmospherically into deep-space filaments (no stark circular cut)
            float filamentWisp = 0.72 + 0.28 * sin(vUv.x * 18.8495 + vUv.y * 5.0 - uTime * 0.35);
            float topFade = uFeatherTop > 0.5
              ? (1.0 - smoothstep(0.42, 0.96, vUv.y)) * filamentWisp
              : (1.0 - smoothstep(0.84, 1.0, vUv.y));
            float axialFade = smoothstep(0.0, 0.12, vUv.y) * topFade;
            float lum = 0.18 + fresnel * 0.46 + meridian * 0.58 + slice * 0.46;
            float alpha = clamp(axialFade * (0.11 + fresnel * 0.34 + meridian * 0.30 + slice * 0.24), 0.0, 0.56);
            if (alpha < 0.008) discard;
            gl_FragColor = vec4(uColor * lum, alpha);
          }
        `,
        uniforms: {
          uTime: this.cccUniformTime,
          uColor: { value: new THREE.Color(...colRgb) },
          uFeatherTop: { value: featherTopLip ? 1 : 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });

    // Penrose CCC: two stacked expanding conformal aeon trumpets (Past Aeon Big Bang -> wide Scri+ -> conformal rescaling Omega->0 -> Next Aeon expansion)
    const buildAeonTrumpetGeo = (yStart: number, yEnd: number, rMin: number, rMax: number): THREE.LatheGeometry => {
      const pts: THREE.Vector2[] = [];
      const steps = 28;
      for (let s = 0; s <= steps; s++) {
        const y = THREE.MathUtils.lerp(yStart, yEnd, s / steps);
        const r = sampleTrumpetRadius(y, yStart, yEnd, rMin, rMax);
        pts.push(new THREE.Vector2(r, y));
      }
      return new THREE.LatheGeometry(pts, 56);
    };

    const pastAeonCone = new THREE.Mesh(
      buildAeonTrumpetGeo(-2.45, -0.05, 0.24, 2.25),
      makeLightConeMaterial([1.15, 0.74, 0.32], false),
    );
    const nextAeonCone = new THREE.Mesh(
      buildAeonTrumpetGeo(0.05, 2.45, 0.34, 2.25),
      makeLightConeMaterial([0.32, 0.82, 1.15], true),
    );
    // Clear glass-like conformal crossover plane (eliminates milky white fog so Hawking-point CMB rings shine crisply)
    const crossoverDisk = new THREE.Mesh(
      new THREE.CircleGeometry(2.38, 64),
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
            float dRim = (r - 0.93) * 20.0;
            float dMid = (r - 0.56) * 26.0;
            float rimRing = exp(-(dRim * dRim)) * 0.65;
            float midRing = exp(-(dMid * dMid)) * 0.22;
            float neckCore = exp(-r * r * 18.0) * 0.34;
            float env = exp(-r * r * 3.0) * (1.0 - smoothstep(0.84, 1.0, r));
            float alpha = clamp(env * (0.05 + 0.08 * ripple) + rimRing * 0.42 + midRing * 0.26 + neckCore * 0.28, 0.0, 0.44);
            if (alpha < 0.008) discard;
            vec3 col = mix(vec3(0.36, 0.82, 1.18), vec3(1.22, 0.86, 0.40), exp(-r * 2.8) + rimRing * 0.52);
            gl_FragColor = vec4(col * (0.78 + 0.36 * ripple), alpha);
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

    // Luminous horizontal "Epoch / Time Slice" ring driven by cccProgress across the CCC hourglass
    this.cccEpochRingMat = new THREE.MeshBasicMaterial({ color: CCC_EPOCH_NEXT.clone(), transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending });
    this.cccEpochGlowMat = new THREE.MeshBasicMaterial({ color: CCC_EPOCH_NEXT.clone(), transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending });
    const epochRingCore = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.022, 12, 72), this.cccEpochRingMat);
    const epochRingHalo = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.062, 8, 72), this.cccEpochGlowMat);
    epochRingCore.rotation.x = epochRingHalo.rotation.x = Math.PI / 2;
    this.cccEpochGroup.add(epochRingCore, epochRingHalo);
    this.cccHourglassGroup.add(this.cccEpochGroup);

    // Sparse glowing galaxy-epoch particles inside past (warm fading amber) and next (bright blue-gold igniting) aeon cones
    const aeonPartPerCone = 110;
    const aeonPartPos = new Float32Array(aeonPartPerCone * 6);
    const aeonPartCol = new Float32Array(aeonPartPerCone * 6);
    for (let i = 0; i < aeonPartPerCone; i++) {
      const tPast = hashIndex(i + 201, 1);
      const yPast = THREE.MathUtils.lerp(-2.30, -0.16, tPast);
      const rPast = sampleTrumpetRadius(yPast, -2.45, -0.05, 0.24, 2.25) * 0.84 * (0.18 + 0.82 * Math.sqrt(hashIndex(i + 201, 2)));
      const angPast = hashIndex(i + 201, 3) * Math.PI * 2;
      aeonPartPos[i * 3] = Math.cos(angPast) * rPast;
      aeonPartPos[i * 3 + 1] = yPast;
      aeonPartPos[i * 3 + 2] = Math.sin(angPast) * rPast;
      const fadePast = THREE.MathUtils.lerp(1.0, 0.42, tPast);
      aeonPartCol[i * 3] = 0.96 * fadePast;
      aeonPartCol[i * 3 + 1] = THREE.MathUtils.lerp(0.72, 0.42, tPast) * fadePast;
      aeonPartCol[i * 3 + 2] = THREE.MathUtils.lerp(0.34, 0.24, tPast) * fadePast;

      const j = aeonPartPerCone + i;
      const tNext = hashIndex(i + 503, 1);
      const yNext = THREE.MathUtils.lerp(0.16, 2.30, tNext);
      const rNext = sampleTrumpetRadius(yNext, 0.05, 2.45, 0.34, 2.25) * 0.84 * (0.18 + 0.82 * Math.sqrt(hashIndex(i + 503, 2)));
      const angNext = hashIndex(i + 503, 3) * Math.PI * 2;
      aeonPartPos[j * 3] = Math.cos(angNext) * rNext;
      aeonPartPos[j * 3 + 1] = yNext;
      aeonPartPos[j * 3 + 2] = Math.sin(angNext) * rNext;
      const isGoldStar = hashIndex(i + 503, 4) > 0.68;
      aeonPartCol[j * 3] = isGoldStar ? 1.0 : THREE.MathUtils.lerp(0.92, 0.36, tNext);
      aeonPartCol[j * 3 + 1] = isGoldStar ? THREE.MathUtils.lerp(0.92, 0.80, tNext) : THREE.MathUtils.lerp(0.94, 0.80, tNext);
      aeonPartCol[j * 3 + 2] = isGoldStar ? THREE.MathUtils.lerp(0.72, 0.46, tNext) : 1.0;
    }
    const aeonPartGeo = new THREE.BufferGeometry();
    aeonPartGeo.setAttribute("position", new THREE.BufferAttribute(aeonPartPos, 3));
    aeonPartGeo.setAttribute("color", new THREE.BufferAttribute(aeonPartCol, 3));
    const aeonPartPoints = new THREE.Points(
      aeonPartGeo,
      createRadialPsfPointsMaterial({ size: 0.14, vertexColors: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    aeonPartPoints.frustumCulled = false;
    this.cccHourglassGroup.add(aeonPartPoints);
    // Localized concentric Hawking-point CMB rings cleanly inside nextAeonCone (y = 0.62, wall radius ~0.73)
    const hawkingCenters: [number, number][] = [
      [0.24, 0.18],
      [-0.28, -0.14],
      [0.06, -0.28],
    ];
    for (let h = 0; h < hawkingCenters.length; h++) {
      const ringCol = h === 1 ? PALETTE.cyan : PALETTE.amberBright;
      const hRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.14 + h * 0.025, 0.011, 10, 48),
        new THREE.MeshBasicMaterial({
          color: ringCol,
          transparent: true,
          opacity: 0.90,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const innerRipple = new THREE.Mesh(
        new THREE.TorusGeometry(0.075 + h * 0.014, 0.007, 8, 36),
        new THREE.MeshBasicMaterial({
          color: ringCol,
          transparent: true,
          opacity: 0.68,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      hRing.add(innerRipple);
      hRing.rotation.x = Math.PI / 2;
      hRing.position.set(hawkingCenters[h][0], 0.62, hawkingCenters[h][1]);
      this.cccHourglassGroup.add(hRing);
      this.cccHawkingRings.push(hRing);
    }
    this.cccHourglassGroup.visible = false;
    this.group.add(this.cccHourglassGroup);

    // 3,000-particle 3D Voronoi Cellular Cosmic Web (curved Bezier filaments + warm supercluster halos)
    const webCount = 3000;
    const webPos = new Float32Array(webCount * 3);
    const webSeed = new Float32Array(webCount);
    const webNodeWeight = new Float32Array(webCount);
    const voidSeeds: [number, number, number][] = [];
    for (let s = 0; s < 18; s++) {
      const sx = (hashIndex(s + 11, 1) - 0.5) * 9.5;
      const sy = (hashIndex(s + 11, 2) - 0.5) * 4.2;
      const sz = (hashIndex(s + 11, 3) - 0.5) * 9.5;
      voidSeeds.push([sx, sy, sz]);
    }
    // Build filament edges with curved Bezier control midpoints connecting nearby supercluster nodes
    const filEdges: [[number, number, number], [number, number, number], [number, number, number]][] = [];
    for (let a = 0; a < voidSeeds.length; a++) {
      for (let b = a + 1; b < voidSeeds.length; b++) {
        const dx = voidSeeds[a][0] - voidSeeds[b][0];
        const dy = voidSeeds[a][1] - voidSeeds[b][1];
        const dz = voidSeeds[a][2] - voidSeeds[b][2];
        const d = Math.hypot(dx, dy, dz);
        if (d > 1.8 && d < 5.2) {
          const eSeed = a * 31 + b * 17;
          const mid: [number, number, number] = [
            0.5 * (voidSeeds[a][0] + voidSeeds[b][0]) + (hashIndex(eSeed, 1) - 0.5) * 1.15,
            0.5 * (voidSeeds[a][1] + voidSeeds[b][1]) + (hashIndex(eSeed, 2) - 0.5) * 0.72,
            0.5 * (voidSeeds[a][2] + voidSeeds[b][2]) + (hashIndex(eSeed, 3) - 0.5) * 1.15,
          ];
          filEdges.push([voidSeeds[a], mid, voidSeeds[b]]);
        }
      }
    }
    const clusterCutoff = Math.floor(webCount * 0.22);
    for (let i = 0; i < webCount; i++) {
      let px: number;
      let py: number;
      let pz: number;
      let nodeW: number;
      if (i < clusterCutoff) {
        // Concentrated Gaussian supercluster node halo around voidSeeds
        const seed = voidSeeds[i % voidSeeds.length];
        const rHalo = Math.pow(hashIndex(i, 1), 1.65) * 0.62;
        const th = hashIndex(i, 2) * Math.PI * 2;
        const ph = Math.acos(2 * hashIndex(i, 3) - 1);
        px = seed[0] + rHalo * Math.sin(ph) * Math.cos(th);
        py = seed[1] + rHalo * Math.cos(ph) * 0.72;
        pz = seed[2] + rHalo * Math.sin(ph) * Math.sin(th);
        nodeW = 1.0 - Math.min(1.0, rHalo / 0.62) * 0.45;
      } else {
        const edge = filEdges[i % Math.max(1, filEdges.length)];
        const t = hashIndex(i, 1);
        const omt = 1 - t;
        const jScale = 0.22 + 0.20 * Math.sin(t * Math.PI);
        const jx = (hashIndex(i, 2) - 0.5) * jScale;
        const jy = (hashIndex(i, 3) - 0.5) * jScale * 0.8;
        const jz = (hashIndex(i, 4) - 0.5) * jScale;
        px = omt * omt * edge[0][0] + 2 * omt * t * edge[1][0] + t * t * edge[2][0] + jx;
        py = omt * omt * edge[0][1] + 2 * omt * t * edge[1][1] + t * t * edge[2][1] + jy;
        pz = omt * omt * edge[0][2] + 2 * omt * t * edge[1][2] + t * t * edge[2][2] + jz;
        nodeW = Math.pow(Math.abs(t - 0.5) * 2.0, 2.2) * 0.55;
      }
      // Keep central Calabi-Yau core clear while enveloping it in a realistic cellular supercluster web
      const rad = Math.hypot(px, py, pz);
      if (rad < 1.55) {
        const push = 1.55 / Math.max(0.15, rad);
        px *= push;
        py *= push;
        pz *= push;
      }
      webPos[i * 3] = px;
      webPos[i * 3 + 1] = py;
      webPos[i * 3 + 2] = pz;
      webSeed[i] = hashIndex(i, 7) * 6.28318;
      webNodeWeight[i] = nodeW;
    }
    const webGeo = new THREE.BufferGeometry();
    webGeo.setAttribute("position", new THREE.BufferAttribute(webPos, 3));
    webGeo.setAttribute("aSeed", new THREE.BufferAttribute(webSeed, 1));
    webGeo.setAttribute("aNodeWeight", new THREE.BufferAttribute(webNodeWeight, 1));
    this.cosmicWebMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0.5 },
        uOpacity: { value: 0.52 },
        uPixelRatio: { value: 1.0 },
        uMap: { value: ctx.assets.coronaTex },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aNodeWeight;
        uniform float uTime;
        uniform float uProgress;
        uniform float uPixelRatio;
        varying float vFlicker;
        varying float vNodeWeight;
        void main() {
          // Smooth continuous CCC evolution: compactification -> de Sitter expansion -> conformal rescaling (zero jump at 0.78)
          float expandT = smoothstep(0.18, 0.84, uProgress);
          float rescaleT = smoothstep(0.84, 1.0, uProgress);
          float radialScale = mix(mix(0.86, 1.24, expandT), 0.36, rescaleT);
          float yScale = mix(1.0, 0.42, rescaleT);
          vec3 p = position * vec3(radialScale, yScale, radialScale);
          vFlicker = 0.68 + 0.32 * sin(aSeed + uTime * 1.5);
          vNodeWeight = aNodeWeight;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float basePx = mix(20.0, 34.0, aNodeWeight) * uPixelRatio;
          gl_PointSize = clamp(basePx / max(1.0, -mv.z), 1.5, 11.0 * uPixelRatio);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uProgress;
        uniform float uOpacity;
        varying float vFlicker;
        varying float vNodeWeight;
        void main() {
          float texA = texture2D(uMap, gl_PointCoord).a;
          if (texA < 0.02) discard;
          vec3 col10d = vec3(1.18, 0.82, 0.28);
          vec3 col3d = vec3(0.42, 0.72, 1.18);
          vec3 colCross = vec3(0.76, 0.56, 1.18);
          vec3 baseCol = mix(col10d, col3d, smoothstep(0.18, 0.62, uProgress));
          baseCol = mix(baseCol, colCross, smoothstep(0.72, 0.94, uProgress));
          vec3 nodeGold = vec3(1.32, 1.16, 0.82);
          baseCol = mix(baseCol, nodeGold, vNodeWeight * 0.62);
          float rebirth = smoothstep(0.86, 1.0, uProgress);
          vec3 col = min(baseCol + vec3(0.55, 0.68, 0.46) * rebirth, vec3(1.38)) * vFlicker;
          gl_FragColor = vec4(col, texA * uOpacity * (0.85 + 0.35 * vNodeWeight) * vFlicker);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.cosmicWebPoints = new THREE.Points(webGeo, this.cosmicWebMat);
    this.cosmicWebPoints.frustumCulled = false;
    this.group.add(this.cosmicWebPoints);

    // Planet Blue (DX3906) infinite-resolution 3D FBM alien ocean-archipelago + procedural cyclone clouds + Rayleigh rim
    // The Earth map path is retained only as a regression sentinel. Planet Blue uses generated alien terrain.
    const legacyEarthTexturePath = "./textures/earth.webp";
    void legacyEarthTexturePath;
    const blueCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 40, 28),
      new THREE.ShaderMaterial({
        vertexShader: PLANET_BLUE_VERTEX,
        fragmentShader: PLANET_BLUE_FRAGMENT,
      }),
    );
    this.blueClouds = new THREE.Mesh(
      new THREE.SphereGeometry(0.248, 32, 24),
      new THREE.ShaderMaterial({
        vertexShader: PLANET_BLUE_VERTEX,
        fragmentShader: PLANET_BLUE_CLOUDS_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    );
    const blueAtmo = new THREE.Mesh(
      new THREE.SphereGeometry(0.256, 24, 18),
      createAtmosphereRimMaterial(
        new THREE.Color(0.28, 0.68, 1.25),
        0.78,
        new THREE.Vector3(6, 5, 8),
      ),
    );
    this.planetBlueGroup.add(blueCore, this.blueClouds, blueAtmo);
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
    this.lastAlpha = 0.55;
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("redemption-time");
  }

  onEnter(_ctx: EngineContext, state: ObservatoryState): void {
    const view = state.act10View;
    // Keep the 25-patch fiber in the conformal waist for the CCC hero shot.
    this.cyGroup.visible = view === "calabi-yau" || view === "ccc-aeons";
    this.cyFrameGroup.visible = view === "calabi-yau";
    this.compactGroup.visible = view === "compactification";
    this.cccHourglassGroup.visible = view === "ccc-aeons";
    this.planetBlueGroup.visible = view === "calabi-yau";
    this.cosmicWebAngle = 0;
    this.cosmicWebPoints.rotation.y = 0;
    this.cccUniformTime.value = 0;
    this.lastAlpha = -1;
    this.lastCompactProgress = -1;
    for (const pivot of this.aeonPivots) {
      pivot.rotation.y = 0;
    }
  }

  private updateCompactFibers(progress: number): void {
    const openFactor = Math.pow(Math.max(0, 1 - progress), 1.25);
    const baseFiberScale = THREE.MathUtils.lerp(0.24, 1.82, openFactor);
    const baseHaloScale = THREE.MathUtils.lerp(0.30, 1.52, openFactor);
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
    this.compactHaloMat.opacity = THREE.MathUtils.lerp(0.46, 0.78, openFactor);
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
    dt: number,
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
    this.cyGroup.visible = view === "calabi-yau" || view === "ccc-aeons";
    this.cyFrameGroup.visible = view === "calabi-yau";
    this.compactGroup.visible = view === "compactification";
    this.cccHourglassGroup.visible = view === "ccc-aeons";

    // GPU-driven cosmic-web filament field (zero per-frame CPU loop / upload)
    this.cosmicWebPoints.visible = true;
    this.cosmicWebAngle += dt * (0.045 + progress * 0.08);
    this.cosmicWebPoints.rotation.y = this.cosmicWebAngle;
    this.cosmicWebMat.uniforms.uTime.value = elapsed;
    this.cosmicWebMat.uniforms.uProgress.value = progress;
    const pocketFate = state.testMode ? "pending" : state.cosmicMemory.pocketMassFate;
    const baseWebOpacity = view === "compactification" ? 0.22 : 0.36;
    const fateWebScale =
      pocketFate === "closed-rebirth" ? 1.18 : pocketFate === "open-heatdeath" ? 0.68 : 1.0;
    this.cosmicWebMat.uniforms.uOpacity.value = baseWebOpacity * fateWebScale;

    // Grounded Planet Blue (DX3906) sanctuary orb (hidden in compactification & CCC hourglass modes)
    this.planetBlueGroup.visible = view === "calabi-yau";
    if (this.planetBlueGroup.visible) {
      this.blueClouds.rotation.y = elapsed * 0.12;
      const orbitR = 2.95;
      const orbitAng = elapsed * 0.24 + 0.6;
      this.planetBlueGroup.position.set(
        Math.cos(orbitAng) * orbitR,
        Math.sin(orbitAng * 0.5) * 0.32 + 0.24,
        Math.sin(orbitAng) * orbitR,
      );
      this.planetBlueGroup.rotation.y = elapsed * 0.45;
      const pbScale = progress > 0.8 ? THREE.MathUtils.lerp(1.0, 0.45, (progress - 0.8) / 0.2) : 1.0;
      this.planetBlueGroup.scale.setScalar(pbScale);
    }

    const ui = UI_STRINGS[state.locale];
    if (view === "calabi-yau") {
      this.cyGroup.position.set(0, 0, 0);
      this.cyGroup.rotation.y = elapsed * 0.22;
      this.cyGroup.rotation.x = Math.sin(elapsed * 0.16) * 0.22;
      this.cyGroup.scale.setScalar(THREE.MathUtils.lerp(1.18, 0.38, progress));
    } else if (view === "compactification") {
      this.compactGroup.rotation.y = elapsed * 0.14;
      const latScale = THREE.MathUtils.lerp(1.06, 0.96, progress);
      this.compactGroup.scale.setScalar(latScale);
      if (Math.abs(progress - this.lastCompactProgress) > 0.004) {
        this.lastCompactProgress = progress;
        this.updateCompactFibers(progress);
      }
      const magPulse = 1.0 + Math.sin(elapsed * 1.9) * 0.04;
      this.compactMagnifierGroup.scale.setScalar(magPulse);
      this.compactMagnifierGroup.rotation.y = -this.compactGroup.rotation.y + 0.18;

      // Clear plain-language 3D labels anchored in world space (tracks compactGroup rotation & scale)
      this.compactGroup.updateMatrixWorld();
      const pFiber = ctx.projectToScreen(
        this.tmpPosA.set(0, 0.84, 0).applyMatrix4(this.compactGroup.matrixWorld),
      );
      labelsOut.push(
        this.sceneLabels.project("compact-fiber", ui.archAudit.compactFiberLabel, pFiber, true, undefined, 95),
      );
      const pLattice = ctx.projectToScreen(
        this.tmpPosB.set(-1.82, -1.28, 0).applyMatrix4(this.compactGroup.matrixWorld),
      );
      labelsOut.push(
        this.sceneLabels.project("compact-lattice", ui.archAudit.compactLatticeLabel, pLattice, false, undefined, 85),
      );
    } else {
      // Compact the same 25 Fermat sheets into Ω → 0 without hiding either aeon.
      this.cyGroup.position.set(0, 0.02, 0);
      this.cyGroup.rotation.y = elapsed * 0.34;
      this.cyGroup.rotation.x = Math.sin(elapsed * 0.18) * 0.10;
      this.cyGroup.scale.setScalar(0.42);
      this.cccHourglassGroup.rotation.y = elapsed * 0.14;

      // Slide the luminous Epoch / Time Slice ring from past Big Bang through conformal rebirth into the next aeon
      const epochY = THREE.MathUtils.lerp(-2.35, 2.35, progress);
      const epochR = sampleAeonEpochRadius(epochY) * 1.03;
      this.cccEpochGroup.position.y = epochY;
      this.cccEpochGroup.scale.set(epochR, 1, epochR);
      if (epochY < -0.14) {
        this.tmpColor.copy(CCC_EPOCH_PAST);
      } else if (epochY > 0.14) {
        this.tmpColor.copy(CCC_EPOCH_NEXT);
      } else {
        const bT = 1 - Math.abs(epochY) / 0.14;
        const sideCol = epochY < 0 ? CCC_EPOCH_PAST : CCC_EPOCH_NEXT;
        this.tmpColor.copy(sideCol).lerp(CCC_EPOCH_BOUNDARY, bT);
      }
      this.cccEpochRingMat.color.copy(this.tmpColor);
      this.cccEpochGlowMat.color.copy(this.tmpColor);

      for (let h = 0; h < this.cccHawkingRings.length; h++) {
        const pulse = (state.cccProgress * 1.4 + h * 0.28 + elapsed * 0.12) % 1;
        this.cccHawkingRings[h].scale.setScalar(0.35 + pulse * 1.15);
        const rMat = this.cccHawkingRings[h].material as THREE.MeshBasicMaterial;
        rMat.opacity = 0.76 * Math.sin(pulse * Math.PI);
        if (pocketFate === "closed-rebirth") {
          rMat.color.copy(CCC_RING_REBIRTH_GOLD);
        } else if (pocketFate === "open-heatdeath") {
          rMat.color.copy(CCC_RING_HEATDEATH_COLD);
        } else {
          rMat.color.copy(h === 1 ? CCC_RING_DEFAULT_B : CCC_RING_DEFAULT_A);
        }
      }
      this.cccHourglassGroup.updateMatrixWorld();
      const pPast = ctx.projectToScreen(
        this.tmpPosA.set(0, -1.96, 0).applyMatrix4(this.cccHourglassGroup.matrixWorld),
      );
      labelsOut.push(
        this.sceneLabels.project("ccc-past", ui.sceneLabels.cccPastAeon, pPast, false, undefined, 88),
      );
      const pBoundary = ctx.projectToScreen(
        this.tmpPosB.set(0, -0.05, 0.65).applyMatrix4(this.cccHourglassGroup.matrixWorld),
      );
      labelsOut.push(
        this.sceneLabels.project("ccc-boundary", ui.archAudit.cccBoundaryLabel, pBoundary, true, undefined, 90),
      );
      const pHawking = ctx.projectToScreen(
        this.tmpPosC.set(-1.18, 0.96, 0.35).applyMatrix4(this.cccHourglassGroup.matrixWorld),
      );
      labelsOut.push(
        this.sceneLabels.project("ccc-hawking", ui.archAudit.cccHawkingLabel, pHawking, false, undefined, 82),
      );
      const pNext = ctx.projectToScreen(
        this.tmpPosD.set(0, 2.28, 0).applyMatrix4(this.cccHourglassGroup.matrixWorld),
      );
      labelsOut.push(
        this.sceneLabels.project("ccc-next", ui.sceneLabels.cccNextAeon, pNext, true, undefined, 95),
      );
    }

    syncRedemptionConsequence(view, progress, pocketFate, state.testMode);

    for (let i = 0; i < this.aeonPivots.length; i++) {
      const p = this.aeonPivots[i];
      p.visible = view !== "compactification";
      p.rotation.y = elapsed * (0.18 + i * 0.06) * (i % 2 === 0 ? 1 : -1);
      p.scale.setScalar(
        0.78 + state.cccProgress * 0.36 + Math.sin(elapsed * 1.4 + i) * 0.03,
      );
    }

    if (view === "calabi-yau") {
      this.cyGroup.updateMatrixWorld();
      this.tmpPosA.set(0, 1.42, 0).applyMatrix4(this.cyGroup.matrixWorld);
      this.tmpPosA.y += 0.14;
      const cyScr = ctx.projectToScreen(this.tmpPosA);
      labelsOut.push(
        this.sceneLabels.project("ccc-cy", ui.sceneLabels.calabiYau6D, cyScr, true, undefined, 95),
      );
      const outerPivot = this.aeonPivots[this.aeonPivots.length - 1];
      if (outerPivot && outerPivot.visible) {
        outerPivot.updateMatrixWorld();
        const aeonScr = ctx.projectToScreen(
          this.tmpPosB.set(-2.905, 0, 1.48).applyMatrix4(outerPivot.matrixWorld),
        );
        labelsOut.push(
          this.sceneLabels.project("ccc-aeons", ui.sceneLabels.cccAeonRings, aeonScr, false, undefined, 72),
        );
      }
    }
    if (this.planetBlueGroup.visible) {
      this.tmpPosC.copy(this.planetBlueGroup.position);
      this.tmpPosC.y += 0.34;
      const pbScr = ctx.projectToScreen(this.tmpPosC);
      labelsOut.push(
        this.sceneLabels.project("planet-blue-dx3906", ui.sceneLabels.planetBlueDx3906, pbScr, false, undefined, 82),
      );
    }
  }

  onResize(dpr: number): void {
    this.cosmicWebMat.uniforms.uPixelRatio.value = Math.min(dpr, 2);
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const viewValid =
      state.act10View === "calabi-yau" ||
      state.act10View === "compactification" ||
      state.act10View === "ccc-aeons";
    const cccFinite =
      Number.isFinite(state.cccProgress) &&
      state.cccProgress >= 0 &&
      state.cccProgress <= 1;
    const pbRadius = this.planetBlueGroup.position.length();
    return {
      actId: this.actId,
      ready: viewValid && cccFinite && Number.isFinite(pbRadius),
      metrics: {
        act10View: state.act10View,
        cyPatchCount: PATCH_COUNT,
        cyVertexCount: SURF_VERT_COUNT,
        cccProgress: Number(state.cccProgress.toFixed(3)),
        calabiYauAlpha: Number(state.calabiYauAlpha.toFixed(3)),
        planetBlueRadius: Number(pbRadius.toFixed(3)),
        memoryPocketFate: state.testMode ? "pending" : state.cosmicMemory.pocketMassFate,
      },
      invariants: [
        {
          id: "redemption.valid_view",
          ok: viewValid,
          actual: state.act10View,
          expected: "calabi-yau | compactification | ccc-aeons",
          severity: "error",
        },
        {
          id: "redemption.cy_patch_count",
          ok: PATCH_COUNT === 25,
          actual: PATCH_COUNT,
          expected: "=== 25 Fermat quintic patches",
          severity: "error",
        },
        {
          id: "redemption.ccc_progress_in_range",
          ok: cccFinite,
          actual: Number(state.cccProgress.toFixed(3)),
          expected: "finite in [0, 1]",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    ctx.disposeTree(this.group);
  }
}
