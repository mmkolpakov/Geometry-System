/**
 * Act 07 — Constant-Curvature Manifolds (Polar S^2 Sphere Closure),
 * Continuous Geodesic Triangles + Parallel-Transport Holonomy,
 * Spiral Gravitational Waves (synced at 4.8 rad/s) & Bobrick–Martire–Fuchs / Alcubierre Warp Vessel.
 */

import * as THREE from "three";
import {
  GeometryManifoldBuilder,
  computeGwWaveCrestAngleRad,
  computeManifoldScale,
  computeManifoldTiltRad,
  computeManifoldYOffset,
  createTangentArrow,
  type TangentArrowHandle,
} from "./geometry/GeometryManifoldBuilder";
import { blackDomainOptics, warpOpticalBeta } from "../../domain/relativisticOptics";
import { createRadialPsfPointsMaterial } from "../shaders/materialRegistry";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  computeGeodesicCircle,
  computeParallelPencil,
} from "../../domain/geometry";
import { syncGeometryCosmosConsequence } from "../../state/consequences/geometryCosmos";
import {
  useObservatoryStore,
  type GeometryProbeId,
  type ObservatoryState,
} from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  CURVATURE_SURFACE_FRAGMENT,
  CURVATURE_SURFACE_VERTEX,
} from "../shaders";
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

import { WarpMetricOverlay } from "./geometry/GeometryWarpBuilder";
const CURVATURE_RAD_SEGS = 40;
const CURVATURE_ANG_SEGS = 64;
const GW_TIDAL_MASS_COUNT = 32;
const GW_TIDAL_LINE_SEGS = 64;
const GW_TIDAL_RADIUS = 1.50;
const GW_TIDAL_HEIGHT = 0.22;
const GW_TIDAL_STRAIN_AMP = 0.22;
const BREADCRUMB_PALETTE = [
  0x2ee4ff,
  0x54dcff,
  0x86ccff,
  0xb2b8ff,
  0xe88cb2,
  0xff6f8f,
] as const;

export class GeometryCosmosScene implements ISceneController {
  readonly actId = "geometry-cosmos" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("geometry-cosmos");

  curvatureMesh: THREE.Mesh;
  curvatureMat: THREE.ShaderMaterial;
  geodesicGroup = new THREE.Group();
  geodesicEdges: THREE.Mesh[] = [];
  interiorAngleMeshes: THREE.Mesh[] = [];
  interiorAngleFillMat: THREE.MeshBasicMaterial;
  interiorAngleRimMat: THREE.MeshBasicMaterial;
  geodesicFillMesh: THREE.Mesh | null = null;
  geodesicFillMat: THREE.MeshBasicMaterial;
  geodesicTubeMat: THREE.MeshStandardMaterial;
  curvaturePins: THREE.Mesh[] = [];
  curvatureCompassRings: THREE.Mesh[] = [];
  vertexCompassMat: THREE.MeshBasicMaterial;
  holonomyGroup = new THREE.Group();
  holonomyRefArrow: TangentArrowHandle;
  holonomyRotArrow: TangentArrowHandle;
  holonomySweepArrow: TangentArrowHandle;
  holonomyPivotPin: THREE.Mesh;
  holonomyBreadcrumbs: {
    handle: TangentArrowHandle;
    sampleIdx: number;
    uThreshold: number;
  }[] = [];
  holonomyCycleTime = 1.4;
  holonomyArcMesh: THREE.Mesh | null = null;
  holonomyArcRimMesh: THREE.Mesh | null = null;
  holonomyArcMat: THREE.MeshBasicMaterial;
  holonomyArcRimMat: THREE.MeshBasicMaterial;
  measuredHolonomyDeg = 0;
  measuredVertexAnglesDeg: number[] = [];
  holonomySamples: {
    pos: THREE.Vector3;
    normal: THREE.Vector3;
    dir: THREE.Vector3;
    quat: THREE.Quaternion;
  }[] = [];
  gwRingPoints: THREE.Points;
  gwTidalGroup = new THREE.Group();
  gwTidalMasses: THREE.InstancedMesh;
  gwTidalRingLine: THREE.LineLoop;
  gwTidalRefRing: THREE.Mesh;
  gwTidalAxisLines: THREE.LineSegments;
  gwTidalMat: THREE.MeshStandardMaterial;
  gwTidalLineMat: THREE.LineBasicMaterial;
  gwTidalRefMat: THREE.MeshBasicMaterial;
  gwTidalAxisMat: THREE.LineBasicMaterial;
  gwBinaryGroup = new THREE.Group();
  warpOverlay: WarpMetricOverlay;
  circleProbeGroup = new THREE.Group();
  circleLoopMesh: THREE.Mesh | null = null;
  circleSpokeMesh: THREE.Mesh | null = null;
  circleCenterPin: THREE.Mesh;
  circleTubeMat: THREE.MeshStandardMaterial;
  parallelsProbeGroup = new THREE.Group();
  parallelMeshes: THREE.Mesh[] = [];
  parallelCrossPins: THREE.Mesh[] = [];
  parallelBaseMat: THREE.MeshStandardMaterial;
  parallelBrightMat: THREE.MeshStandardMaterial;
  parallelFaintMat: THREE.MeshBasicMaterial;
  parallelCrossMat: THREE.MeshBasicMaterial;
  parallelPinP: THREE.Mesh;
  displayK = useObservatoryStore.getState().curvatureK;
  lastCurvQuantized = { k: NaN, s: NaN, gw: false, probe: "triangle" as GeometryProbeId };
  lastHolonomySyncMs = 0;
  cachedCircleMetrics: ReturnType<typeof computeGeodesicCircle> | null = null;
  cachedParallelMetrics: ReturnType<typeof computeParallelPencil> | null = null;
  prefersReducedMotion = false;
  reducedMotionMql: MediaQueryList | null = null;
  readonly onReducedMotionChange = (e: MediaQueryListEvent) => {
    this.prefersReducedMotion = e.matches;
  };
  tmpVec = new THREE.Vector3();
  tmpNormal = new THREE.Vector3();
  tmpLabelPos = new THREE.Vector3();
  tmpQuat = new THREE.Quaternion();
  tmpMatrix = new THREE.Matrix4();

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
      color: new THREE.Color(1.22, 0.94, 0.42),
      emissive: PALETTE.amber,
      emissiveIntensity: 0.95,
      roughness: 0.28,
      metalness: 0.42,
    });
    this.geodesicFillMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.24, 0.78, 0.92),
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.interiorAngleFillMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.interiorAngleRimMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.vertexCompassMat = new THREE.MeshBasicMaterial({
      color: 0xfcd34d,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.group.add(this.geodesicGroup);

    const pinMat = new THREE.MeshStandardMaterial({
      color: PALETTE.amberBright,
      emissive: PALETTE.amber,
      emissiveIntensity: 1.05,
      roughness: 0.25,
      metalness: 0.65,
    });
    const pinGeo = new THREE.SphereGeometry(0.036, 14, 10);
    const compassGeo = new THREE.RingGeometry(0.056, 0.072, 28);
    const originCompassGeo = new THREE.RingGeometry(0.072, 0.092, 32);
    for (let p = 0; p < 3; p++) {
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.renderOrder = 2;
      this.curvaturePins.push(pin);
      this.geodesicGroup.add(pin);

      const compass = new THREE.Mesh(p === 0 ? originCompassGeo : compassGeo, this.vertexCompassMat);
      compass.renderOrder = 2;
      this.curvatureCompassRings.push(compass);
      this.geodesicGroup.add(compass);
    }

    // Solid 3D tangent arrows raised cleanly above tubes & pins (zero burial, zero lateral detachment):
    // cyan reference V_0, coral-rose returned V_end, luminous pearl-white sweep + brass compass ring
    this.holonomyRefArrow = createTangentArrow(0x22e2ff, 0.29, 0.13, 0.014, 0.038, false);
    this.holonomyRotArrow = createTangentArrow(0xff5777, 0.29, 0.13, 0.014, 0.038, false);
    this.holonomySweepArrow = createTangentArrow(0xf5fdff, 0.31, 0.14, 0.015, 0.042, true);
    this.holonomySweepArrow.material.transparent = false;
    this.holonomySweepArrow.material.depthWrite = true;
    this.holonomyPivotPin = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff7d6 }),
    );
    this.holonomyPivotPin.renderOrder = 5;
    this.holonomyGroup.renderOrder = 3;
    this.holonomySweepArrow.group.renderOrder = 5;
    this.holonomyArcMat = new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.holonomyArcRimMat = new THREE.MeshBasicMaterial({
      color: 0xff92a8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.holonomyGroup.add(
      this.holonomyRefArrow.group,
      this.holonomyRotArrow.group,
      this.holonomyPivotPin,
    );
    this.geodesicGroup.add(this.holonomyGroup, this.holonomySweepArrow.group);

    // 6 stepped parallel-transport tangent arrows (2 per geodesic edge at 1/3 & 2/3),
    // color-graded from cyan V_0 to rose V_end so transport direction reads instantly on still frames.
    for (let b = 0; b < 6; b++) {
      const handle = createTangentArrow(BREADCRUMB_PALETTE[b], 0.24, 0.11, 0.011, 0.030, false);
      handle.material.transparent = true;
      handle.material.opacity = 0.86;
      handle.material.emissiveIntensity = 0.72;
      handle.material.depthWrite = false;
      handle.group.visible = false;
      handle.group.renderOrder = 4;
      this.geodesicGroup.add(handle.group);
      this.holonomyBreadcrumbs.push({ handle, sampleIdx: 0, uThreshold: [1, 2, 4, 5, 7, 8][b] / 9 });
    }

    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(GW_TIDAL_MASS_COUNT * 3), 3));
    this.gwRingPoints = new THREE.Points(
      ringGeo,
      createRadialPsfPointsMaterial({
        color: 0x67e8f9,
        map: ctx.assets.coronaTex,
        size: 0.18,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.gwRingPoints.visible = false;
    this.gwRingPoints.frustumCulled = false;
    this.group.add(this.gwRingPoints);

    // Free-falling LIGO tidal test-particle ring (GW150914 h_+ quadrupole stretch/squeeze)
    this.gwTidalRefMat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.gwTidalRefRing = new THREE.Mesh(
      new THREE.RingGeometry(GW_TIDAL_RADIUS - 0.012, GW_TIDAL_RADIUS + 0.012, 96),
      this.gwTidalRefMat,
    );
    this.gwTidalRefRing.rotation.x = -Math.PI / 2;
    this.gwTidalRefRing.position.y = GW_TIDAL_HEIGHT - 0.01;
    this.gwTidalRefRing.renderOrder = 2;

    this.gwTidalLineMat = new THREE.LineBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.88,
    });
    const tidalLineGeo = new THREE.BufferGeometry();
    tidalLineGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(GW_TIDAL_LINE_SEGS * 3), 3),
    );
    this.gwTidalRingLine = new THREE.LineLoop(tidalLineGeo, this.gwTidalLineMat);
    this.gwTidalRingLine.frustumCulled = false;
    this.gwTidalRingLine.renderOrder = 3;

    this.gwTidalAxisMat = new THREE.LineBasicMaterial({
      color: 0xfcd34d,
      transparent: true,
      opacity: 0.82,
    });
    const axisGeo = new THREE.BufferGeometry();
    axisGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(4 * 2 * 3), 3));
    this.gwTidalAxisLines = new THREE.LineSegments(axisGeo, this.gwTidalAxisMat);
    this.gwTidalAxisLines.frustumCulled = false;
    this.gwTidalAxisLines.renderOrder = 3;

    this.gwTidalMat = new THREE.MeshStandardMaterial({
      color: 0xe0faff,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.88,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.gwTidalMasses = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.044, 14, 10),
      this.gwTidalMat,
      GW_TIDAL_MASS_COUNT,
    );
    this.gwTidalMasses.frustumCulled = false;
    this.gwTidalMasses.renderOrder = 4;

    this.gwTidalGroup.add(
      this.gwTidalRefRing,
      this.gwTidalRingLine,
      this.gwTidalAxisLines,
      this.gwTidalMasses,
    );
    this.gwTidalGroup.visible = false;
    this.group.add(this.gwTidalGroup);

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
    const orbitTrack = new THREE.Mesh(
      new THREE.RingGeometry(0.412, 0.432, 64),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    orbitTrack.rotation.x = -Math.PI / 2;
    this.gwBinaryGroup.add(orbitTrack);
    for (const side of [-1, 1]) {
      const bh = new THREE.Mesh(bhGeo, bhMat);
      const halo = new THREE.Mesh(haloGeo, photonRimMat);
      const disk = new THREE.Mesh(diskGeo, binaryDiskMat);
      disk.rotation.x = Math.PI / 2;
      bh.add(halo, disk);
      bh.position.x = side * 0.42;
      this.gwBinaryGroup.add(bh);
    }
    this.gwBinaryGroup.position.y = 0.08;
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
    this.manifoldBuilder = new GeometryManifoldBuilder(this);
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("geometry-cosmos");
  }

  manifoldBuilder!: GeometryManifoldBuilder;

  mapPolarCurvature(
    ...args: Parameters<GeometryManifoldBuilder["mapPolarCurvature"]>
  ): ReturnType<GeometryManifoldBuilder["mapPolarCurvature"]> {
    return this.manifoldBuilder.mapPolarCurvature(...args);
  }

  surfaceNormalAtPoint(
    ...args: Parameters<GeometryManifoldBuilder["surfaceNormalAtPoint"]>
  ): ReturnType<GeometryManifoldBuilder["surfaceNormalAtPoint"]> {
    return this.manifoldBuilder.surfaceNormalAtPoint(...args);
  }

  projectToCurvedSurface(
    ...args: Parameters<GeometryManifoldBuilder["projectToCurvedSurface"]>
  ): ReturnType<GeometryManifoldBuilder["projectToCurvedSurface"]> {
    return this.manifoldBuilder.projectToCurvedSurface(...args);
  }

  buildContinuousEdgePoints(
    ...args: Parameters<GeometryManifoldBuilder["buildContinuousEdgePoints"]>
  ): ReturnType<GeometryManifoldBuilder["buildContinuousEdgePoints"]> {
    return this.manifoldBuilder.buildContinuousEdgePoints(...args);
  }

  rebuildCircleProbe(
    ...args: Parameters<GeometryManifoldBuilder["rebuildCircleProbe"]>
  ): ReturnType<GeometryManifoldBuilder["rebuildCircleProbe"]> {
    return this.manifoldBuilder.rebuildCircleProbe(...args);
  }

  rebuildParallelsProbe(
    ...args: Parameters<GeometryManifoldBuilder["rebuildParallelsProbe"]>
  ): ReturnType<GeometryManifoldBuilder["rebuildParallelsProbe"]> {
    return this.manifoldBuilder.rebuildParallelsProbe(...args);
  }

  updateCurvatureGeometry(
    ...args: Parameters<GeometryManifoldBuilder["updateCurvatureGeometry"]>
  ): ReturnType<GeometryManifoldBuilder["updateCurvatureGeometry"]> {
    return this.manifoldBuilder.updateCurvatureGeometry(...args);
  }

  onEnter(_ctx: EngineContext, state: ObservatoryState): void {
    this.displayK = state.curvatureK;
  }

  snapDisplayState(state: ObservatoryState): void {
    this.displayK = state.curvatureK;
  }

  getClarityObservable(): number {
    const p = this.holonomySweepArrow.group.position;
    return p.x + p.y * 2 + p.z * 3;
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
      // Shared tilt, vertical offset & similarity scale across manifold surface & all probes (strictly horizontal 0 rad in GW mode)
      const manifoldTilt = computeManifoldTiltRad(this.displayK, state.gwRipples);
      const manifoldY = computeManifoldYOffset(this.displayK, state.gwRipples);
      const manifoldScale = computeManifoldScale(this.displayK, state.gwRipples);
      for (const obj of [
        this.curvatureMesh,
        this.geodesicGroup,
        this.circleProbeGroup,
        this.parallelsProbeGroup,
      ]) {
        obj.rotation.set(manifoldTilt, 0, 0);
        obj.position.y = manifoldY;
        obj.scale.setScalar(manifoldScale);
      }
      if (!state.gwRipples && probe === "triangle") {
        const samples = this.holonomySamples;
        if (samples.length >= 2) {
          // 11.1 s eased cycle with 0.55 s corner dwells at V1 & V2 and 1.8 s hold at V0
          // Edge0 [0.4..2.8] | Dwell1 [2.8..3.35] | Edge1 [3.35..5.75] | Dwell2 [5.75..6.3] | Edge2 [6.3..8.7] | Hold [8.7..10.5] | FadeOut [10.5..11.1]
          const CYCLE_LEN = 11.1;
          if (!state.testMode) {
            this.holonomyCycleTime = (this.holonomyCycleTime + dt) % CYCLE_LEN;
          }
          // In deterministic testMode, park cleanly at tC = 4.55 (u = 0.50, exact midpoint of Edge 1
          // centered between breadcrumbs 4/9 & 5/9, strictly inside both sphere & saddle silhouettes).
          const tC = state.testMode && state.clarityTimeSec !== null
            ? 3.55 + Math.min(5, Math.max(0, state.clarityTimeSec)) * 0.4
            : state.testMode ? 4.55 : this.holonomyCycleTime;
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
            this.holonomySweepArrow.puckMaterial.opacity = 0.34 * opacity;
          }

          const segF = u * (samples.length - 1);
          const idx0 = Math.min(samples.length - 2, Math.floor(segF));
          const alpha = segF - idx0;
          const s0 = samples[idx0];
          const s1 = samples[idx0 + 1];
          this.tmpNormal.copy(s0.normal).lerp(s1.normal, alpha).normalize();
          this.holonomySweepArrow.group.position
            .copy(s0.pos)
            .lerp(s1.pos, alpha)
            .addScaledVector(this.tmpNormal, 0.016);
          this.tmpQuat.copy(s0.quat).slerp(s1.quat, alpha);
          this.holonomySweepArrow.group.quaternion.copy(this.tmpQuat);

          // All 6 intermediate tangent breadcrumbs remain cleanly visible throughout the cycle & stop-frames
          for (const bc of this.holonomyBreadcrumbs) {
            bc.handle.group.visible = true;
            bc.handle.material.opacity = 0.86;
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

    const gwVisible = state.gwRipples && !state.warpMode;
    this.gwRingPoints.visible = gwVisible;
    this.gwTidalGroup.visible = gwVisible;
    this.gwBinaryGroup.visible = gwVisible;
    if (gwVisible) {
      // Binary orbit frequency = omega_gw / 2 = 2.4 rad/s (strictly in phase with 4.8 rad/s quadrupole wave)
      this.gwBinaryGroup.rotation.y = elapsed * 2.4;
      // Circularly polarized face-on quadrupole tidal deformation locked to passing spiral wave crest at r_ring:
      // r(θ) = r0 * (1 + amp * cos(2 * (θ - θ_crest))), where sin(-2θ_crest + 4*r0 - 4.8*t) = +1.
      const thetaCrest = computeGwWaveCrestAngleRad(GW_TIDAL_RADIUS, elapsed);
      const wavePhaseAtRing = 2 * thetaCrest;

      const pts = this.gwRingPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < GW_TIDAL_MASS_COUNT; i++) {
        const theta = (i / GW_TIDAL_MASS_COUNT) * Math.PI * 2;
        const rMod = GW_TIDAL_RADIUS * (1 + GW_TIDAL_STRAIN_AMP * Math.cos(2 * theta - wavePhaseAtRing));
        const px = Math.cos(theta) * rMod;
        const pz = Math.sin(theta) * rMod;
        pts.setXYZ(i, px, GW_TIDAL_HEIGHT, pz);
        this.tmpMatrix.makeTranslation(px, GW_TIDAL_HEIGHT, pz);
        this.gwTidalMasses.setMatrixAt(i, this.tmpMatrix);
      }
      pts.needsUpdate = true;
      this.gwTidalMasses.instanceMatrix.needsUpdate = true;

      const linePos = this.gwTidalRingLine.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < GW_TIDAL_LINE_SEGS; i++) {
        const theta = (i / GW_TIDAL_LINE_SEGS) * Math.PI * 2;
        const rMod = GW_TIDAL_RADIUS * (1 + GW_TIDAL_STRAIN_AMP * Math.cos(2 * theta - wavePhaseAtRing));
        linePos.setXYZ(i, Math.cos(theta) * rMod, GW_TIDAL_HEIGHT, Math.sin(theta) * rMod);
      }
      linePos.needsUpdate = true;

      // 4 rotating quadrupole principal-axis strain ticks: outward on wave crests, inward on troughs
      const axisPos = this.gwTidalAxisLines.geometry.attributes.position as THREE.BufferAttribute;
      const rStretch = GW_TIDAL_RADIUS * (1 + GW_TIDAL_STRAIN_AMP);
      const rSqueeze = GW_TIDAL_RADIUS * (1 - GW_TIDAL_STRAIN_AMP);
      for (let k = 0; k < 4; k++) {
        const a = thetaCrest + k * (Math.PI * 0.5);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const rEnd = k % 2 === 0 ? rStretch : rSqueeze;
        axisPos.setXYZ(k * 2, ca * GW_TIDAL_RADIUS, GW_TIDAL_HEIGHT, sa * GW_TIDAL_RADIUS);
        axisPos.setXYZ(k * 2 + 1, ca * rEnd, GW_TIDAL_HEIGHT, sa * rEnd);
      }
      axisPos.needsUpdate = true;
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
    this.interiorAngleFillMat.dispose();
    this.interiorAngleRimMat.dispose();
    this.vertexCompassMat.dispose();
    this.holonomyArcMat.dispose();
    this.holonomyArcRimMat.dispose();
    this.gwTidalMat.dispose();
    this.gwTidalLineMat.dispose();
    this.gwTidalRefMat.dispose();
    this.gwTidalAxisMat.dispose();
    this.circleTubeMat.dispose();
    this.parallelBaseMat.dispose();
    this.parallelBrightMat.dispose();
    this.parallelFaintMat.dispose();
    this.parallelCrossMat.dispose();
    ctx.disposeTree(this.group);
  }
}
