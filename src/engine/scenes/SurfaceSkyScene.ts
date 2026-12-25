import { GLSL_SAFE_MATH, GLSL_NOISE_3D } from "../shaders/common";
/**
 * Act 03 — Trisolaris Planetary Surface Sky, Multi-Sun Lighting & Giant Pendulum Ziggurat.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { hashIndex } from "../../domain/random";
import {
  buildTrisolarisGaiaBuffers,
  GALACTIC_CENTER_ICRS,
  GALACTIC_NORTH_POLE_ICRS,
  icrsToHorizonBasis,
  transformIcrsDirToHorizon,
  TRISOLARIS_INITIAL_LST_DEG,
  TRISOLARIS_OBSERVER_LAT_DEG,
} from "../../domain/trisolarisSky";
import { SceneLabels } from "../sceneLabels";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncSurfaceSkyConsequence } from "../../state/liveConsequence";
import { getLiveSimFrame } from "../../state/liveSimBridge";
import { useObservatoryStore, type ObservatoryState } from "../../state/observatoryStore";
import { getCachedGaiaCatalog, subscribeGaiaCatalog } from "../starfieldLoader";
import {
  SURFACE_CLOUDS_FRAGMENT,
  SURFACE_CLOUDS_VERTEX,
  SURFACE_SKY_FRAGMENT,
  SURFACE_SKY_VERTEX,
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

function terrainHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const basinBlend = THREE.MathUtils.smoothstep(dist, 9.5, 22.0);
  const micro =
    (Math.sin(x * 0.63 + 0.4) * Math.cos(z * 0.59 - 0.2) * 0.06 +
      Math.sin(x * 1.37 - z * 1.11) * 0.025) *
    THREE.MathUtils.smoothstep(dist, 7.5, 12.0);

  const oct1 = Math.sin(x * 0.085 + 0.7) * Math.cos(z * 0.075 - 0.4) * 2.4;
  const oct2 = Math.sin(x * 0.21 - z * 0.18 + 1.3) * 0.85;
  const oct3 = Math.cos(x * 0.47 + z * 0.41) * 0.32;
  const sandRipple =
    (Math.sin(x * 1.15 + z * 0.42) * 0.045 +
      Math.sin(x * 2.65 - z * 0.72 + 0.8) * 0.018) *
    (1 - THREE.MathUtils.smoothstep(dist, 20, 48));
  const ridgeCrease =
    (1 - Math.abs(Math.sin(x * 0.09 + Math.cos(z * 0.07) * 1.4))) * 2.1;
  const bowl = Math.max(0, dist - 14) * 0.055;
  // Keep the ceremonial colonnade & pyramid horizon open while sculpting sweeping wind-carved foreground dunes
  const zInCorridor =
    THREE.MathUtils.smoothstep(z, -78.0, -30.0) *
    (1 - THREE.MathUtils.smoothstep(z, -4.0, 6.0));
  const xInCorridor = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 26.0, 58.0);
  const corridorPlain = zInCorridor * xInCorridor;

  // Sculptural wind-swept S-curved desert dunes across foreground (z in [-15, +12]), smoothly flat at colonnade z = -20
  const fgDuneMask =
    THREE.MathUtils.smoothstep(z, -16.8, -11.2) *
    (1 - THREE.MathUtils.smoothstep(z, 9.5, 13.5)) *
    (1 - THREE.MathUtils.smoothstep(Math.abs(x), 26.0, 40.0));
  const dunePhaseA = x * 0.165 + z * 0.275 + Math.sin(z * 0.19 + 0.5) * 1.25;
  const dunePhaseB = x * 0.11 - z * 0.22 + Math.cos(x * 0.14 - 0.3) * 0.92;
  const fgRidge1 = Math.pow(0.5 + 0.5 * Math.sin(dunePhaseA), 1.35) * 1.18;
  const fgRidge2 = Math.pow(0.5 + 0.5 * Math.cos(dunePhaseB), 1.55) * 0.72;
  const fgSlipFace = (1 - Math.abs(Math.sin(dunePhaseA * 0.5 + 0.4))) * 0.50;
  const fineDuneBreak =
    (Math.sin(x * 3.8 + z * 2.1) * 0.035 +
      Math.cos(x * 6.1 - z * 3.4) * 0.018) *
    fgDuneMask;
  const fgDunes = (fgRidge1 + fgRidge2 + fgSlipFace - 0.78) * fgDuneMask + fineDuneBreak;
  const outerRelief =
    basinBlend * (oct1 + oct2 + oct3 + ridgeCrease + bowl) * (1 - corridorPlain * 0.92);
  let h = micro + sandRipple * 0.65 + fgDunes + outerRelief;

  const craters: [number, number, number, number][] = [
    [-16, -24, 5.2, 0.85],
    [22, -28, 6.5, 1.05],
    [-28, 12, 5.8, 0.9],
    [18, 19, 4.4, 0.7],
    [34, -10, 7.2, 1.15],
    [-8, -38, 6.0, 0.95],
  ];
  for (const [cx, cz, cr, depth] of craters) {
    const dc = Math.hypot(x - cx, z - cz) / cr;
    if (dc < 1.45) {
      const craterAmt = 1 - corridorPlain;
      if (dc < 0.82) {
        const bowlT = dc / 0.82;
        h -= depth * (1 - bowlT * bowlT) * craterAmt;
      } else {
        const rimT = (dc - 0.82) / 0.63;
        h += depth * 0.38 * Math.sin(rimT * Math.PI) * craterAmt;
      }
    }
  }
  // Narrow flattened sanctuary plaza strictly around the pyramid & straight colonnade (z in [-31, -17.5])
  const plazaBlend =
    (1 - THREE.MathUtils.smoothstep(Math.abs(x), 27.5, 31.0)) *
    (1 - THREE.MathUtils.smoothstep(Math.abs(z + 24.0), 6.0, 9.5));
  if (plazaBlend > 0.01) {
    h = THREE.MathUtils.lerp(h, -0.14, plazaBlend);
  }
  const pyrDist = Math.hypot(x, z + 25.5);
  if (pyrDist < 13.8) {
    const padBlend = THREE.MathUtils.smoothstep(pyrDist, 10.5, 13.8);
    h = THREE.MathUtils.lerp(-0.14, h, padBlend);
  }
  return h - 0.14;
}

// Camera-space slopes keep each limb clear of the 12.2 m apex and portrait frame.
// Establishing shot only. Blend back to the live observer without altering the integrator.
export const SYZYGY = [
  { direction: new THREE.Vector3(0.21, 0.40, -1).normalize(), radius: 0.054, temp: 5790, flux: 1.3 },
  { direction: new THREE.Vector3(0, 0.33, -1).normalize(), radius: 0.038, temp: 5260, flux: 0.77 },
  { direction: new THREE.Vector3(-0.21, 0.26, -1).normalize(), radius: 0.025, temp: 3050, flux: 0.38 },
] as const;

// Local z measured toward the viewer from the pyramid centre.
export const PENDULUM_APPROACH = [[-15, 7, 1.45], [10, 17, 1.22], [-8, 24, 1.14]] as const;

export function isDiscreteSkyRotationJump(prevRotations: number, nextRotations: number): boolean {
  return Number.isFinite(prevRotations) && Math.abs(nextRotations - prevRotations) > 0.05;
}

export class SurfaceSkyScene implements ISceneController {
  readonly actId = "surface-sky" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("surface-sky");

  private readonly fog = new THREE.FogExp2("#bda26c", 0.0092);
  private landingSeconds = 0;
  private surfaceLocalTime = 0;
  private skyDomeMat: THREE.ShaderMaterial;
  private cloudDomeMat: THREE.ShaderMaterial;
  private eraParticleMat: THREE.ShaderMaterial;
  private dustShaftMat: THREE.ShaderMaterial;
  private dustMoteMat: THREE.ShaderMaterial;
  private dustVeilGroup: THREE.Group;
  private celestialDomeGroup = new THREE.Group();
  private trisolarisStarsMesh: THREE.Points;
  private trisolarisStarsMat: THREE.ShaderMaterial;
  private cassiopeiaSolLine: THREE.Line;
  private cassiopeiaSolMat: THREE.LineBasicMaterial;
  private solDirIcrs: [number, number, number] = [0, 1, 0];
  private unsubGaia: (() => void) | null = null;
  private readonly labels = new SceneLabels();
  private readonly basis = icrsToHorizonBasis(TRISOLARIS_OBSERVER_LAT_DEG, 0);
  private readonly sunLabels = SYZYGY.map((_, i) => ({
    id: `sky-sun-${i}`,
    ru: `${UI_STRINGS.ru.sunWord} ${String.fromCharCode(65+i)}`,
    en: `${UI_STRINGS.en.sunWord} ${String.fromCharCode(65+i)}`,
    "zh-CN": `${UI_STRINGS["zh-CN"].sunWord} ${String.fromCharCode(65+i)}`,
  }));
  private tmpHorizonBasis = new THREE.Matrix4();
  private tmpGalN: [number, number, number] = [0, 1, 0];
  private tmpGalC: [number, number, number] = [0, 0, -1];
  private tmpSolHoriz: [number, number, number] = [0, 1, 0];
  private pendulumGates: { x: number; y: number; z: number; scale: number }[] = [];
  private pendulumWiresInstanced!: THREE.InstancedMesh;
  private pendulumBobsInstanced!: THREE.InstancedMesh;
  private pendulumsInitialized = false;
  private readonly tmpPendulumDummy = new THREE.Object3D();
  private pendulumDustSprites: THREE.Sprite[] = [];
  private surfaceSunLights: THREE.DirectionalLight[] = [];
  private desertFillLight: THREE.DirectionalLight;
  private shadowKeyLight: THREE.DirectionalLight;
  private surfaceHemiLight: THREE.HemisphereLight;
  private surfaceTerrainMat: THREE.MeshPhysicalMaterial;
  private syzygyStarRgb: [number, number, number][] = SYZYGY.map(({ temp }) => kelvinToLinearRgb(temp));
  private cachedLiveTemps = [Number.NaN, Number.NaN, Number.NaN];
  private cachedLiveRgb: [number, number, number][] = [
    [1, 1, 1],
    [1, 1, 1],
    [1, 1, 1],
  ];
  private cachedDisplayTemps = [Number.NaN, Number.NaN, Number.NaN];
  private cachedTempSubtexts = ["", "", ""];
  private smoothSkyDirs: THREE.Vector3[] = [
    new THREE.Vector3(0.4, 0.3, -0.85),
    new THREE.Vector3(-0.35, 0.25, -0.9),
    new THREE.Vector3(0.1, 0.45, -0.88),
  ];
  private surfaceYawOffsetRad = 0;
  private surfaceAltOffsetDeg = 0;
  private surfaceYawInitialized = false;
  private lastSkyRotations = Number.NaN;
  private disposed = false;
  private surfaceLastPreset = "";
  private lastSimTime = 0;
  private lastAimCounter = -1;
  private lastShadowX = 0;
  private shadowPendulumAcc = 0;
  private lastShadowY = 0;
  private lastShadowZ = 0;
  private lastShadowI = -1;

  private tmpDir = new THREE.Vector3();
  private tmpPos = new THREE.Vector3();
  private tmpColA = new THREE.Color();
  private tmpColB = new THREE.Color();
  private tmpColC = new THREE.Color();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    const canvas = ctx.renderer.domElement;
    if (canvas.clientWidth < canvas.clientHeight) {
      this.camera.pos = [0, 2.55, 16.5];
      this.camera.target = [0, 2.59, 16.25];
      this.camera.fov = 76;
    }

    this.skyDomeMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_SKY_VERTEX,
      fragmentShader: SURFACE_SKY_FRAGMENT,
      uniforms: {
        uStarDirs: {
          value: [
            new THREE.Vector3(0.4, 0.35, -0.84),
            new THREE.Vector3(-0.35, 0.22, -0.91),
            new THREE.Vector3(0.12, 0.48, -0.87),
          ],
        },
        uStarColors: {
          value: [
            new THREE.Color(...kelvinToLinearRgb(5850)),
            new THREE.Color(...kelvinToLinearRgb(4300)),
            new THREE.Color(...kelvinToLinearRgb(7900)),
          ],
        },
        uStarFlux: { value: [0.6, 0.35, 0.8] },
        uStarAngRad: { value: [0.025, 0.018, 0.032] },
        uTempNorm: { value: 0.45 },
        uDaylight: { value: 0.7 },
        uTime: { value: 0 },
        uGalacticNorth: { value: new THREE.Vector3(0, 1, 0) },
        uGalacticCenter: { value: new THREE.Vector3(0, 0, -1) },
        uAtmoTransLut: { value: assets.atmoLuts.transmittanceTex },
        uAtmoMsLut: { value: assets.atmoLuts.multiScatterTex },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(140, 48, 28), this.skyDomeMat));

    // Real Alpha Centauri (Trisolaris) night sky: Gaia DR3 + Hipparcos + Sol in Cassiopeia
    const initSky = buildTrisolarisGaiaBuffers(getCachedGaiaCatalog());
    this.solDirIcrs = initSky.solDir;
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(initSky.positions, 3));
    starGeo.setAttribute("aColor", new THREE.BufferAttribute(initSky.colors, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(initSky.sizes, 1));
    this.trisolarisStarsMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uPixelRatio;
        uniform float uDaylight;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float elev = normalize(wp.xyz).y;
          float horExtinct = smoothstep(0.015, 0.18, elev);
          float nightFade = 1.0 - smoothstep(0.03, 0.11, uDaylight);
          vAlpha = horExtinct * nightFade;
          vec4 mv = viewMatrix * wp;
          float px = max(1.0, uPixelRatio);
          gl_PointSize = clamp(aSize * px * 1.45, 1.0 * px, 6.2 * px);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.008) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv);
          if (r > 0.5) discard;
          float core = exp(-r * r * 28.0);
          float halo = exp(-r * 6.5) * 0.22;
          float i = core + halo;
          vec3 col = mix(vColor, vec3(1.0), core * 0.45) * i * 1.35;
          gl_FragColor = vec4(col, i * vAlpha);
        }
      `,
      uniforms: {
        uPixelRatio: { value: Math.min(globalThis.devicePixelRatio || 1, 2) },
        uDaylight: { value: 0.7 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.trisolarisStarsMesh = new THREE.Points(starGeo, this.trisolarisStarsMat);
    this.trisolarisStarsMesh.frustumCulled = false;
    this.trisolarisStarsMesh.renderOrder = 1;
    this.celestialDomeGroup.add(this.trisolarisStarsMesh);

    const casGeo = new THREE.BufferGeometry();
    casGeo.setAttribute("position", new THREE.BufferAttribute(initSky.cassiopeiaChainPositions, 3));
    this.cassiopeiaSolMat = new THREE.LineBasicMaterial({
      color: "#8dc6e8",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.cassiopeiaSolLine = new THREE.Line(casGeo, this.cassiopeiaSolMat);
    this.cassiopeiaSolLine.frustumCulled = false;
    this.cassiopeiaSolLine.renderOrder = 2;
    this.celestialDomeGroup.add(this.cassiopeiaSolLine);
    this.group.add(this.celestialDomeGroup);

    this.unsubGaia = subscribeGaiaCatalog((f32) => {
      if (this.disposed) return;
      const upgraded = buildTrisolarisGaiaBuffers(f32);
      this.solDirIcrs = upgraded.solDir;
      const newGeo = new THREE.BufferGeometry();
      newGeo.setAttribute("position", new THREE.BufferAttribute(upgraded.positions, 3));
      newGeo.setAttribute("aColor", new THREE.BufferAttribute(upgraded.colors, 3));
      newGeo.setAttribute("aSize", new THREE.BufferAttribute(upgraded.sizes, 1));
      this.trisolarisStarsMesh.geometry.dispose();
      this.trisolarisStarsMesh.geometry = newGeo;
      const newCasGeo = new THREE.BufferGeometry();
      newCasGeo.setAttribute("position", new THREE.BufferAttribute(upgraded.cassiopeiaChainPositions, 3));
      this.cassiopeiaSolLine.geometry.dispose();
      this.cassiopeiaSolLine.geometry = newCasGeo;
    });

    this.cloudDomeMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_CLOUDS_VERTEX,
      fragmentShader: SURFACE_CLOUDS_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uCloudTex: { value: assets.earthCloudsTex },
        uStarDirs: this.skyDomeMat.uniforms.uStarDirs,
        uStarColors: this.skyDomeMat.uniforms.uStarColors,
        uStarFlux: this.skyDomeMat.uniforms.uStarFlux,
        uTempNorm: { value: 0.45 },
        uDaylight: { value: 0.7 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const cloudDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 40, 20),
      this.cloudDomeMat,
    );
    cloudDome.renderOrder = 4;
    this.group.add(cloudDome);

    const planeGeo = new THREE.PlaneGeometry(240, 240, 112, 112);
    planeGeo.rotateX(-Math.PI / 2);
    const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
    const uvAttr = planeGeo.attributes.uv as THREE.BufferAttribute;
    const colArr = new Float32Array(posAttr.count * 3);
    const cBasin = new THREE.Color("#a47a3c");
    const cSlope = new THREE.Color("#d2a25c");
    const cRidge = new THREE.Color("#f2d492");
    const cTmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const gx = posAttr.getX(i);
      const gz = posAttr.getZ(i);
      // Injective elliptical square-to-disk mapping prevents 21.5% corner collapse at r = 120
      const uSq = THREE.MathUtils.clamp(gx / 120, -1, 1);
      const vSq = THREE.MathUtils.clamp(gz / 120, -1, 1);
      const rDisk = 136;
      let x = uSq * Math.sqrt(Math.max(0, 1 - 0.5 * vSq * vSq)) * rDisk;
      let z = vSq * Math.sqrt(Math.max(0, 1 - 0.5 * uSq * uSq)) * rDisk;
      const lenXZ = Math.hypot(x, z);
      if (lenXZ > 1e-4) {
        const rNorm = Math.min(1, lenXZ / rDisk);
        const rNew = Math.pow(rNorm, 1.55) * rDisk;
        x *= rNew / lenXZ;
        z *= rNew / lenXZ;
        posAttr.setX(i, x);
        posAttr.setZ(i, z);
      }
      // Organic non-repeating planar UV with slight rotational skew eliminates visible tiled desert stripes
      const uvU = (x * 0.92 + z * 0.39) / 18.0;
      const uvV = (-x * 0.39 + z * 0.92) / 18.0;
      uvAttr.setXY(i, uvU, uvV);
      const h = terrainHeightAt(x, z);
      posAttr.setY(i, h);
      const t = THREE.MathUtils.clamp((h + 0.55) / 3.8, 0, 1);
      const strata = 0.88 + 0.14 * Math.sin(h * 5.2 + x * 0.21 + Math.cos(z * 0.17));
      if (t < 0.4) cTmp.copy(cBasin).lerp(cSlope, t / 0.4);
      else cTmp.copy(cSlope).lerp(cRidge, (t - 0.4) / 0.6);
      cTmp.multiplyScalar(strata);
      colArr[3 * i] = cTmp.r;
      colArr[3 * i + 1] = cTmp.g;
      colArr[3 * i + 2] = cTmp.b;
    }
    planeGeo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    planeGeo.computeVertexNormals();

    this.surfaceTerrainMat = new THREE.MeshPhysicalMaterial({
      color: "#f2dba6",
      map: assets.terrainPBR.map,
      normalMap: assets.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(2.05, 2.05),
      roughnessMap: assets.terrainPBR.roughnessMap,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      specularIntensity: 0.24,
      ior: 1.44,
      envMapIntensity: 0.10,
    });
    const terrain = new THREE.Mesh(planeGeo, this.surfaceTerrainMat);
    terrain.receiveShadow = true;
    this.group.add(terrain);

    // Backlit golden desert crepuscular dust shafts (Mie forward-scattered & view-grazing faded)
    this.dustShaftMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform vec3 uSunDir;
        uniform float uStrength;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          float yFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          float dy = (vUv.y - 0.26) * 2.2;
          float hor = exp(-(dy * dy)) * yFade;
          float xFade = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 S = normalize(uSunDir);
          float grazingFade = smoothstep(0.08, 0.45, abs(dot(normalize(vWorldNormal), V)));
          float cosTheta = clamp(dot(-V, S), -1.0, 1.0);
          float g = 0.72;
          float miePhase = (1.0 - g * g) / pow(max(0.12, 1.0 + g * g - 2.0 * g * cosTheta), 1.5);
          float sunBoost = clamp(0.55 + 0.30 * miePhase, 0.55, 1.85);
          float ray = 0.68 + 0.32 * sin(vUv.x * 16.0 - vUv.y * 5.0 + uTime * 0.22);
          float wisp = 0.74 + 0.26 * sin(vUv.x * 7.5 + uTime * 0.14);
          float alpha = hor * xFade * grazingFade * ray * wisp * uStrength * sunBoost;
          gl_FragColor = vec4(uColor * (0.9 + 0.5 * ray), clamp(alpha, 0.0, 0.38));
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#ecd090") },
        uSunDir: { value: new THREE.Vector3(0.3, 0.4, -0.85).normalize() },
        uStrength: { value: 0.19 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.dustVeilGroup = new THREE.Group();
    const veilSpecs: [number, number, number, number, number, number][] = [
      [0, 5.4, -36.0, 62, 17, 0.0],
      [-18, 4.6, -29.0, 44, 14, 0.18],
      [18, 4.8, -29.5, 46, 14, -0.16],
      [-7, 3.8, -24.0, 46, 11, 0.08],
      [9, 4.0, -23.0, 46, 11, -0.09],
    ];
    for (const [vx, vy, vz, vw, vh, ry] of veilSpecs) {
      const veil = new THREE.Mesh(new THREE.PlaneGeometry(vw, vh), this.dustShaftMat);
      veil.position.set(vx, vy, vz);
      veil.rotation.y = ry;
      veil.renderOrder = 3;
      this.dustVeilGroup.add(veil);
    }
    this.group.add(this.dustVeilGroup);

    const dustCount = 420;
    const dustSeeds = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const u = hashIndex(i, 61);
      const v = hashIndex(i, 62);
      const w = hashIndex(i, 63);
      dustSeeds[3 * i] = (u - 0.5) * 58;
      dustSeeds[3 * i + 1] = 0.6 + v * 12.0;
      dustSeeds[3 * i + 2] = -38.0 + (w - 0.5) * 32;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3));
    dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(dustSeeds, 3));
    this.dustMoteMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float drift = aSeed.y * 0.018;
          float px = aSeed.x + sin(uTime * 0.13 + aSeed.z * 0.17) * drift;
          float py = aSeed.y + mod(uTime * (0.10 + drift) + aSeed.x * 0.03, 2.4) - 1.2;
          float pz = aSeed.z + cos(uTime * 0.11 + aSeed.x * 0.12) * 0.55;
          vec4 mv = modelViewMatrix * vec4(px, py, pz, 1.0);
          float distanceFade = smoothstep(1.5, 10.0, -mv.z) * (1.0 - smoothstep(45.0, 86.0, -mv.z));
          vAlpha = distanceFade * (0.22 + 0.78 * smoothstep(0.0, 12.0, py));
          gl_PointSize = clamp((1.3 + 2.2 * fract(aSeed.x * 4.7 + aSeed.z)) * (22.0 / max(2.0, -mv.z)), 1.0, 4.8);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uStrength;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = dot(p, p);
          if (r > 0.25) discard;
          float soft = exp(-r * 28.0);
          gl_FragColor = vec4(uColor * (0.72 + soft * 0.6), soft * vAlpha * uStrength);
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#f0bf72") },
        uStrength: { value: 0.22 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustMotes = new THREE.Points(dustGeo, this.dustMoteMat);
    dustMotes.frustumCulled = false;
    dustMotes.renderOrder = 3;
    this.group.add(dustMotes);

    const rockGeo = new THREE.DodecahedronGeometry(0.45, 1);
    const rockPos = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rockPos.count; i++) {
      const rx = rockPos.getX(i);
      const ry = rockPos.getY(i);
      const rz = rockPos.getZ(i);
      const disp = 0.82 + 0.32 * Math.sin(rx * 5.7 + ry * 7.1) * Math.cos(rz * 6.3);
      rockPos.setXYZ(i, rx * disp, ry * disp * 0.72, rz * disp);
    }
    rockGeo.computeVertexNormals();

    const rocksInst = new THREE.InstancedMesh(
      rockGeo,
      new THREE.MeshPhysicalMaterial({
        color: "#a5845c",
        map: assets.terrainPBR.map,
        normalMap: assets.terrainPBR.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.95,
        metalness: 0.0,
        specularIntensity: 0.18,
        envMapIntensity: 0.0,
      }),
      84,
    );
    rocksInst.castShadow = true;
    rocksInst.receiveShadow = true;
    const rockDummy = new THREE.Object3D();
    const rockCol = new THREE.Color();
    let rockIdx = 0;
    for (let i = 0; i < 84; i++) {
      const u = hashIndex(i, 1);
      const v = hashIndex(i, 2);
      const dist = 16.5 + u * 24.0;
      const ang = v * Math.PI * 2;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      // Keep ceremonial Pyramid vista, dunes & colonnade corridors clear of loose boulders
      if (Math.abs(rx) < 22.0 && rz < 7.0 && rz > -34.0) continue;
      const gy = terrainHeightAt(rx, rz);
      const s = 0.45 + ((i * 19) % 11) * 0.14;
      rockDummy.position.set(rx, gy + s * 0.16, rz);
      rockDummy.rotation.set(u * 0.4, ang + v * 3.1, (u - 0.5) * 0.3);
      rockDummy.scale.set(s * 1.35, s * 0.68, s);
      rockDummy.updateMatrix();
      rocksInst.setMatrixAt(rockIdx, rockDummy.matrix);
      const shade = 0.78 + hashIndex(i, 9) * 0.42;
      rockCol.setRGB(shade, shade * 0.98, shade * 0.96);
      rocksInst.setColorAt(rockIdx, rockCol);
      rockIdx++;
    }
    rocksInst.count = rockIdx;
    rocksInst.instanceMatrix.needsUpdate = true;
    if (rocksInst.instanceColor) rocksInst.instanceColor.needsUpdate = true;
    this.group.add(rocksInst);

    // Monumental Unobstructed Central Sandstone Pyramid + Flanking Twin-Pillar Pendulum Colonnades
    const monumentGroup = new THREE.Group();
    const masonry = new THREE.Group();
    const pyrZ = -25.5;
    const baseGroundY = terrainHeightAt(0, pyrZ);
    monumentGroup.position.set(0, baseGroundY, pyrZ);
    monumentGroup.add(masonry);
    // The legacy baked mesh includes ten fixed gates. Build masonry and rig together.
    const sandstoneMat = new THREE.MeshStandardMaterial({
      color: "#d9b98b",
      map: assets.terrainPBR.map,
      normalMap: assets.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.32,
    });
    const monolithMat = new THREE.MeshStandardMaterial({
      color: "#685b50",
      map: assets.terrainPBR.map,
      normalMap: assets.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.90,
      metalness: 0.03,
      envMapIntensity: 0.35,
    });
    const ironBronzeMat = new THREE.MeshStandardMaterial({
      color: "#97603b",
      metalness: 0.72,
      roughness: 0.32,
      emissive: "#1a1106",
      emissiveIntensity: 0.08,
      envMapIntensity: 0.55,
    });

    for (const mat of [sandstoneMat, monolithMat, ironBronzeMat]) {
      mat.onBeforeCompile = (shader) => {
        const varying = "varying vec3 vStone;\n";
        shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nvStone = position;");
        shader.fragmentShader = varying + GLSL_SAFE_MATH + GLSL_NOISE_3D + shader.fragmentShader.replace(
          "#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float pits = noise(vStone * 8.0);
          float vein = noise(vStone * 1.8 + pits * 0.3);
          vec2 block = vec2((vStone.x + vStone.z) / 1.7, vStone.y / 0.68);
          block.x += 0.5 * mod(floor(block.y), 2.0);
          vec2 edge = abs(fract(block) - 0.5);
          float seam = smoothstep(0.43, 0.5, max(edge.x, edge.y) + 0.035 * (pits - 0.5));
          float relief = vein + 0.45 * pits - 0.6 * seam;
          roughnessFactor = clamp(roughnessFactor + 0.3 * (pits - 0.4), 0.2, 1.0);
          diffuseColor.rgb *= 0.65 + 0.55 * relief;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06,0.21,0.16), metalnessFactor * smoothstep(0.54,0.8,vein));
          normal = safeNormalize(normal - vec3(dFdx(relief), dFdy(relief), 0.0), normal);`);
      };
    }
    const sandParts: THREE.BufferGeometry[] = [];
    const stoneParts: THREE.BufferGeometry[] = [];
    const ironParts: THREE.BufferGeometry[] = [];
    // Persistent terrain features (horizon crags, Rehydration Basin steps, Dehydration Vaults)
    const envStoneParts: THREE.BufferGeometry[] = [];
    const envIronParts: THREE.BufferGeometry[] = [];
    const tmpObj = new THREE.Object3D();
    const pushPart = (
      dst: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
      tmpObj.position.set(px, py, pz);
      tmpObj.rotation.set(rx, ry, rz);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      nonIdx.applyMatrix4(tmpObj.matrix);
      dst.push(nonIdx);
    };

    // Distant volcanic crags framing horizon perimeter (outside central pyramid vista)
    const spireSpecs: [number, number, number][] = [
      [-28, -42, 4.8],
      [30, -44, 5.2],
      [-36, -24, 4.1],
      [36, -22, 4.4],
    ];
    for (let si = 0; si < spireSpecs.length; si++) {
      const [sx, sz, sh] = spireSpecs[si];
      const groundMin = terrainHeightAt(sx, sz);
      const embedDepth = 1.1;
      const totalH = sh + embedDepth;
      const spireGeo = new THREE.DodecahedronGeometry(1.0, 1);
      const spPos = spireGeo.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < spPos.count; v++) {
        const vx = spPos.getX(v);
        const vy = spPos.getY(v);
        const vz = spPos.getZ(v);
        const taper = THREE.MathUtils.clamp(0.84 - vy * 0.46, 0.2, 1.3);
        const crag = 0.78 + 0.36 * Math.sin(vx * 4.7 + si * 2.1) * Math.cos(vz * 5.3 + vy * 3.2);
        spPos.setXYZ(v, vx * 1.1 * taper * crag, (vy + 1.0) * 0.5 * totalH, vz * 0.9 * taper * crag);
      }
      spireGeo.computeVertexNormals();
      pushPart(
        envStoneParts,
        spireGeo,
        sx,
        groundMin - embedDepth - baseGroundY,
        sz - pyrZ,
        0.04 * (si % 2 === 0 ? 1 : -1),
        si * 1.2,
        0.06 * (si - 1.5),
      );
      spireGeo.dispose();
    }

    // 1. Monumental Smooth-Sloped Great Pyramid of Khufu (36 fine weathered ashlar courses)
    const pyrPlinth = new THREE.BoxGeometry(19.6, 0.28, 19.6);
    pushPart(stoneParts, pyrPlinth, 0, -0.22, 0);
    pyrPlinth.dispose();

    const pyrTiers = 36;
    const pyrTotalH = 12.2;
    const tierH = pyrTotalH / pyrTiers;
    const pyrCore = new THREE.CylinderGeometry(0.15, 13.7, pyrTotalH - 0.04, 4, 1);
    pushPart(stoneParts, pyrCore, 0, pyrTotalH * 0.5 - 0.10, 0, 0, Math.PI / 4, 0);
    pyrCore.dispose();
    for (let k = 0; k < pyrTiers; k++) {
      const r0 = THREE.MathUtils.lerp(13.8, 0.16, k / pyrTiers);
      const r1 = THREE.MathUtils.lerp(13.8, 0.16, (k + 1) / pyrTiers);
      const micro = 0.015 + 0.012 * (0.5 + 0.5 * Math.sin(k * 2.31));
      const tierGeo = new THREE.CylinderGeometry(r1 + micro * 0.65, r0 + micro, tierH * 0.88, 4, 1);
      pushPart(
        k % 4 === 2 ? stoneParts : sandParts,
        tierGeo,
        0,
        k * tierH + tierH * 0.5 - 0.10,
        0,
        0,
        Math.PI / 4,
        0,
      );
      tierGeo.dispose();
    }

    // Terraced stone steps framing Rehydration Basin rim (sunk cleanly behind observer plaza, outside frontal dune vista)
    const lakeStep = new THREE.RingGeometry(6.3, 7.6, 36, 1, Math.PI * 0.75, Math.PI * 1.5);
    lakeStep.rotateX(-Math.PI / 2);
    pushPart(envStoneParts, lakeStep, 0, -0.32, 34.0);
    lakeStep.dispose();

    // Dehydration Scroll Storage Vaults recessed into distant outer flank ridges (well outside colonnade vista)
    const vaultBody = new THREE.BoxGeometry(5.2, 2.4, 3.8);
    const vaultSlit = new THREE.BoxGeometry(1.6, 1.2, 0.28);
    for (const vx of [-34.5, 34.5]) {
      const vgY = terrainHeightAt(vx, pyrZ - 11.0) - baseGroundY;
      pushPart(envStoneParts, vaultBody, vx, vgY + 1.0, -11.0, 0, vx < 0 ? 0.42 : -0.42, 0);
      pushPart(envIronParts, vaultSlit, vx + (vx < 0 ? 0.65 : -0.65), vgY + 0.85, -9.2, 0, vx < 0 ? 0.42 : -0.42, 0);
    }
    vaultBody.dispose();
    vaultSlit.dispose();

    // 2. Straight Ceremonial Flanking Colonnades (5 Left + 5 Right = 10 tall rough-hewn stone monolith portals)
    const blk0Geo = new THREE.BoxGeometry(0.58, 1.18, 0.64);
    const blk1Geo = new THREE.BoxGeometry(0.56, 1.24, 0.62);
    const blk2Geo = new THREE.BoxGeometry(0.55, 1.16, 0.60);
    const blk3Geo = new THREE.BoxGeometry(0.54, 1.14, 0.59);
    const mountGeo = new THREE.BoxGeometry(0.12, 0.24, 0.20);
    const pulleyGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.06, 12);
    pulleyGeo.rotateZ(Math.PI / 2);
    const plinthPadGeo = new THREE.BoxGeometry(2.68, 0.22, 0.92);
    const crossbarGeo = new THREE.CylinderGeometry(0.042, 0.042, 2.65, 10);
    crossbarGeo.rotateZ(Math.PI / 2);
    const wireGeo = new THREE.CylinderGeometry(0.015, 0.015, 3.15, 6);
    const bobGeo = new THREE.SphereGeometry(0.42, 18, 14);
    const dustPuffMat = new THREE.SpriteMaterial({
      map: assets.coronaTex,
      color: "#c9a368",
      transparent: true,
      opacity: 0.20,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const wingPosMatrix = new THREE.Matrix4();

    for (const [gx, gz, scale] of PENDULUM_APPROACH) {
      const gy = terrainHeightAt(gx, pyrZ + gz) - baseGroundY;

      const pushGatePart = (dst: THREE.BufferGeometry[], geo: THREE.BufferGeometry, lx: number, ly: number, lz: number) => {
        const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
        tmpObj.position.set(lx * scale, ly * scale, lz * scale);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.setScalar(scale);
        tmpObj.updateMatrix();
        wingPosMatrix.makeTranslation(gx, gy, gz);
        nonIdx.applyMatrix4(tmpObj.matrix).applyMatrix4(wingPosMatrix);
        dst.push(nonIdx);
      };

      pushGatePart(stoneParts, plinthPadGeo, 0, -0.10, 0);
      for (const pxSign of [-1, 1] as const) {
        const px = pxSign * 0.96;
        pushGatePart(stoneParts, blk0Geo, px, 0.52, 0);
        pushGatePart(stoneParts, blk1Geo, px, 1.72, 0);
        pushGatePart(stoneParts, blk2Geo, px, 2.91, 0);
        pushGatePart(stoneParts, blk3Geo, px, 4.06, 0);
        pushGatePart(ironParts, mountGeo, px - pxSign * 0.28, 4.15, 0);
        pushGatePart(ironParts, pulleyGeo, px - pxSign * 0.30, 1.65, 0.16);
        pushGatePart(ironParts, pulleyGeo, px - pxSign * 0.30, 1.65, -0.16);
      }
      pushGatePart(ironParts, crossbarGeo, 0, 4.15, 0);

      this.pendulumGates.push({ x: gx, y: gy + 4.15 * scale, z: gz, scale });

      const dustPuff = new THREE.Sprite(dustPuffMat.clone());
      dustPuff.position.set(gx, gy + 0.62, gz);
      dustPuff.scale.set(1.85, 0.95, 1);
      this.pendulumDustSprites.push(dustPuff);
      monumentGroup.add(dustPuff);
    }
    dustPuffMat.dispose();

    // Batch the cables and bobs separately.
    this.pendulumWiresInstanced = new THREE.InstancedMesh(wireGeo, ironBronzeMat, this.pendulumGates.length * 2);
    this.pendulumWiresInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pendulumWiresInstanced.frustumCulled = false;
    this.pendulumBobsInstanced = new THREE.InstancedMesh(bobGeo, ironBronzeMat, this.pendulumGates.length);
    this.pendulumBobsInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pendulumBobsInstanced.castShadow = true;
    this.pendulumBobsInstanced.frustumCulled = false;
    monumentGroup.add(this.pendulumWiresInstanced, this.pendulumBobsInstanced);
    blk0Geo.dispose();
    blk1Geo.dispose();
    blk2Geo.dispose();
    blk3Geo.dispose();
    mountGeo.dispose();
    pulleyGeo.dispose();
    plinthPadGeo.dispose();
    crossbarGeo.dispose();

    const mergedSand = mergeGeometries(sandParts, false);
    for (const g of sandParts) g.dispose();
    if (mergedSand) {
      const m = new THREE.Mesh(mergedSand, sandstoneMat);
      m.castShadow = true;
      m.receiveShadow = true;
      masonry.add(m);
    }
    const mergedStone = mergeGeometries(stoneParts, false);
    for (const g of stoneParts) g.dispose();
    if (mergedStone) {
      const m = new THREE.Mesh(mergedStone, monolithMat);
      m.castShadow = true;
      m.receiveShadow = true;
      masonry.add(m);
    }
    const mergedIron = mergeGeometries(ironParts, false);
    for (const g of ironParts) g.dispose();
    if (mergedIron) {
      const m = new THREE.Mesh(mergedIron, ironBronzeMat);
      m.castShadow = true;
      m.receiveShadow = true;
      masonry.add(m);
    }

    const mergedEnvStone = mergeGeometries(envStoneParts, false);
    for (const g of envStoneParts) g.dispose();
    if (mergedEnvStone) {
      const m = new THREE.Mesh(mergedEnvStone, monolithMat);
      m.castShadow = true;
      m.receiveShadow = true;
      monumentGroup.add(m);
    }
    const mergedEnvIron = mergeGeometries(envIronParts, false);
    for (const g of envIronParts) g.dispose();
    if (mergedEnvIron) {
      const m = new THREE.Mesh(mergedEnvIron, ironBronzeMat);
      m.castShadow = true;
      m.receiveShadow = true;
      monumentGroup.add(m);
    }

    this.group.add(monumentGroup);

    this.surfaceHemiLight = new THREE.HemisphereLight("#f0cf8c", "#6a4a24", 0.52);
    this.group.add(this.surfaceHemiLight);

    this.desertFillLight = new THREE.DirectionalLight("#f3c984", 0);
    this.desertFillLight.castShadow = false;
    this.desertFillLight.position.set(24, 20, 18);
    this.desertFillLight.target.position.set(0, 0, pyrZ - 4.0);
    this.group.add(this.desertFillLight, this.desertFillLight.target);

    const temps = SYZYGY.map((star) => star.temp);
    const shadowSize = ctx.isSoftwareRenderer ? 1024 : 2048;

    this.shadowKeyLight = new THREE.DirectionalLight("#ffffff", 0);
    this.shadowKeyLight.castShadow = true;
    this.shadowKeyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.shadowKeyLight.shadow.radius = 1.4;
    this.shadowKeyLight.shadow.camera.near = 2;
    this.shadowKeyLight.shadow.camera.far = 115;
    this.shadowKeyLight.shadow.camera.left = -38;
    this.shadowKeyLight.shadow.camera.right = 38;
    this.shadowKeyLight.shadow.camera.top = 24;
    this.shadowKeyLight.shadow.camera.bottom = -26;
    this.shadowKeyLight.shadow.bias = 0.00035;
    this.shadowKeyLight.shadow.normalBias = 0.055;
    const sk = this.shadowKeyLight;
    sk.shadow.camera.updateProjectionMatrix();
    this.shadowKeyLight.target.position.set(0, 0, pyrZ);
    this.group.add(this.shadowKeyLight, this.shadowKeyLight.target);

    for (let i = 0; i < 3; i++) {
      const [lr, lg, lb] = this.syzygyStarRgb[i];
      this.cachedLiveTemps[i] = temps[i];
      this.cachedLiveRgb[i][0] = lr;
      this.cachedLiveRgb[i][1] = lg;
      this.cachedLiveRgb[i][2] = lb;
      const dLight = new THREE.DirectionalLight(new THREE.Color(lr, lg, lb), 1.4);
      dLight.castShadow = i > 0;
      if (dLight.castShadow) {
        dLight.shadow.copy(sk.shadow);
        dLight.shadow.mapSize.set(512, 512);
      }
      dLight.target.position.set(0, 0, pyrZ * 0.65);
      this.group.add(dLight, dLight.target);
      this.surfaceSunLights.push(dLight);
    }

    // GPU Era Atmosphere Particles: crystalline ice flakes in cold eras -> drifting embers in scorch eras
    const pCount = 180;
    const pPos = new Float32Array(pCount * 3);
    const pSeed = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const u = hashIndex(i, 21);
      const v = hashIndex(i, 22);
      const w = hashIndex(i, 23);
      pSeed[3 * i] = (u - 0.5) * 32;
      pSeed[3 * i + 1] = v * 12;
      pSeed[3 * i + 2] = (w - 0.5) * 32;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("aSeed", new THREE.BufferAttribute(pSeed, 3));
    this.eraParticleMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uTempNorm;
        varying float vAlpha;
        void main() {
          float dirY = uTempNorm > 0.55 ? 0.55 : -0.65;
          float py = mod(aSeed.y + uTime * dirY, 12.0);
          float px = aSeed.x + sin(uTime * 0.6 + aSeed.z) * 0.85;
          float pz = aSeed.z + cos(uTime * 0.5 + aSeed.x) * 0.85;
          vAlpha = smoothstep(0.0, 2.0, py) * (1.0 - smoothstep(9.5, 12.0, py));
          vec4 mv = modelViewMatrix * vec4(px, py, pz, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 1.5, 6.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTempNorm;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv);
          if (r > 0.5) discard;
          float soft = exp(-r * r * 14.0);
          vec3 iceCol = vec3(0.75, 0.90, 1.15);
          vec3 emberCol = vec3(1.45, 0.58, 0.16);
          vec3 col = mix(iceCol, emberCol, smoothstep(0.32, 0.78, uTempNorm));
          float coldGate = 1.0 - smoothstep(0.10, 0.26, uTempNorm);
          float hotGate = smoothstep(0.66, 0.85, uTempNorm);
          float eraGate = max(coldGate, hotGate) * 0.55;
          if (eraGate < 0.005) discard;
          gl_FragColor = vec4(col, soft * vAlpha * eraGate);
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uTempNorm: { value: 0.45 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const eraParticles = new THREE.Points(pGeo, this.eraParticleMat);
    eraParticles.frustumCulled = false;
    this.group.add(eraParticles);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      ...getActEnvironmentBase("surface-sky"),
      fog: this.fog,
    };
  }

    onEnter(ctx: EngineContext, _state: ObservatoryState): void {
      this.landingSeconds = 0;
      this.surfaceYawInitialized = false;
      this.lastSkyRotations = Number.NaN;
      this.lastShadowI = -1;
      this.shadowPendulumAcc = 0;
      ctx.renderer.shadowMap.autoUpdate = false;
    }

    onExit(ctx: EngineContext): void {
      ctx.renderer.shadowMap.autoUpdate = true;
      for (const light of this.surfaceSunLights) {
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
      if (this.shadowKeyLight.shadow.map) {
        this.shadowKeyLight.shadow.map.dispose();
        this.shadowKeyLight.shadow.map = null;
      }
    }

  update(
    dt: number,
    _elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const stepDt = state.triplePlaying ? dt * state.tripleSpeed : 0;
    this.surfaceLocalTime += stepDt;
    const opening = 1 - THREE.MathUtils.smoothstep(this.landingSeconds, 6, 12);
    if (state.triplePlaying) this.landingSeconds += dt;
    const sim = getLiveSimFrame(state.sim);
    const sky = sim.sky;
    const tempNorm = Math.max(0, Math.min(1, (sky.equilibriumTempK - 165) / 210));
    this.skyDomeMat.uniforms.uTempNorm.value = tempNorm;

    const simReset = sim.time < this.lastSimTime - 0.4;
    this.lastSimTime = sim.time;

    const skyRotationJumped = isDiscreteSkyRotationJump(this.lastSkyRotations, sky.elapsedRotations);
    this.lastSkyRotations = sky.elapsedRotations;
    if (
      !this.surfaceYawInitialized ||
      this.surfaceLastPreset !== state.triplePreset ||
      simReset ||
      skyRotationJumped
    ) {
      this.surfaceLastPreset = state.triplePreset;
      this.surfaceYawInitialized = true;
      // Aim observatory azimuth & realistic observer latitude so the dominant sun frames above-right of the Pyramid apex
      let bestIdx = 0;
      let bestScore = -1e9;
      for (let idx = 0; idx < sky.stars.length; idx++) {
        const s = sky.stars[idx];
        if (!s) continue;
        const score = s.flux * (s.altitudeDeg > -10 ? 1.0 : 0.2) + s.altitudeDeg * 0.02;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
      const best = sky.stars[bestIdx];
      this.surfaceYawOffsetRad = best
        ? THREE.MathUtils.degToRad(best.azimuthDeg - 20.5)
        : 0;
      const altDeg = best?.altitudeDeg ?? 10.5;
      this.surfaceAltOffsetDeg = THREE.MathUtils.clamp(altDeg, 9.2, 11.4) - altDeg;
      if (Math.abs(state.surfaceSkyAltOffsetDeg - this.surfaceAltOffsetDeg) > 1e-4) {
        useObservatoryStore.getState().patch({
          surfaceSkyAltOffsetDeg: this.surfaceAltOffsetDeg,
        });
      }

      for (let i = 0; i < 3; i++) {
        const s = sky.stars[i];
        if (!s) continue;
        const alt = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(s.altitudeDeg + this.surfaceAltOffsetDeg, -85, 85));
        const az = THREE.MathUtils.degToRad(s.azimuthDeg) - this.surfaceYawOffsetRad;
        this.smoothSkyDirs[i]
          .set(
            Math.cos(alt) * Math.sin(az),
            Math.sin(alt),
            -Math.cos(alt) * Math.cos(az),
          )
          .normalize();
      }
    }

    const dirs = this.skyDomeMat.uniforms.uStarDirs.value as THREE.Vector3[];
    const cols = this.skyDomeMat.uniforms.uStarColors.value as THREE.Color[];
    const fluxes = this.skyDomeMat.uniforms.uStarFlux.value as number[];
    const angRads = this.skyDomeMat.uniforms.uStarAngRad.value as number[];

    let daylightAccum = 0;
    let dominantSunIdx = 0;
    let dominantWeight = -1;
    const dirAlpha = 1 - Math.exp(-dt * 9.0);

    for (let i = 0; i < 3; i++) {
      const s = sky.stars[i];
      const dLight = this.surfaceSunLights[i];
      if (!s) continue;

      const alt = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(s.altitudeDeg + this.surfaceAltOffsetDeg, -85, 85));
      const az = THREE.MathUtils.degToRad(s.azimuthDeg) - this.surfaceYawOffsetRad;
      this.tmpDir
        .set(
          Math.cos(alt) * Math.sin(az),
          Math.sin(alt),
          -Math.cos(alt) * Math.cos(az),
        )
        .normalize();
      this.smoothSkyDirs[i].lerp(this.tmpDir, dirAlpha).normalize();
      const shot = SYZYGY[i];
      const dir = dirs[i].copy(this.smoothSkyDirs[i]).lerp(shot.direction, opening).normalize();
      if (this.cachedLiveTemps[i] !== s.tempK) {
        this.cachedLiveTemps[i] = s.tempK;
        const liveRgb = kelvinToLinearRgb(s.tempK);
        this.cachedLiveRgb[i][0] = liveRgb[0];
        this.cachedLiveRgb[i][1] = liveRgb[1];
        this.cachedLiveRgb[i][2] = liveRgb[2];
      }
      const liveRgb = this.cachedLiveRgb[i];
      const syzRgb = this.syzygyStarRgb[i];
      const lr = THREE.MathUtils.lerp(liveRgb[0], syzRgb[0], opening);
      const lg = THREE.MathUtils.lerp(liveRgb[1], syzRgb[1], opening);
      const lb = THREE.MathUtils.lerp(liveRgb[2], syzRgb[2], opening);
      cols[i].setRGB(lr, lg, lb);
      fluxes[i] = THREE.MathUtils.lerp(s.flux, shot.flux, opening);

      // Logarithmic angular radius mapping across [0.06° .. 14°] so close suns tower realistically
      const clampedDeg = THREE.MathUtils.clamp(
        0.14 + Math.log1p(Math.max(0, s.angularRadiusDeg) * 3.8) * 1.95,
        0.06,
        14.0,
      );
      angRads[i] = THREE.MathUtils.lerp(THREE.MathUtils.degToRad(clampedDeg), shot.radius, opening);

      const elev = Math.max(0, dir.y);
      const w = elev * Math.min(2.2, fluxes[i] + 0.15);
      daylightAccum += w;
      if (w > dominantWeight) {
        dominantWeight = w;
        dominantSunIdx = i;
      }

      if (dLight) {
        const target = dLight.target.position;
        dLight.position.set(
          target.x + dir.x * 45,
          Math.max(0.2, target.y + dir.y * 45),
          target.z + dir.z * 45,
        );
        dLight.color.setRGB(lr, lg, lb);
        dLight.intensity =
          dir.y > 0.005
            ? THREE.MathUtils.clamp(0.75 + Math.sqrt(fluxes[i]) * 1.95, 0.55, 3.4) *
              THREE.MathUtils.smoothstep(dir.y, 0.0, 0.22)
            : 0;
      }

      if (dir.y > 0.02) {
        const domeR = 132;
        const discR = domeR * Math.sin(angRads[i]);
        this.tmpPos.set(dir.x * domeR, dir.y * domeR, dir.z * domeR);
        this.tmpPos.y += Math.max(discR * 2.35, 9.5);
        const scr = ctx.projectToScreen(this.tmpPos);
        const label = this.sunLabels[i];
        const displayTemp = Math.round(THREE.MathUtils.lerp(s.tempK, SYZYGY[i].temp, opening));
        if (displayTemp !== this.cachedDisplayTemps[i]) {
          this.cachedDisplayTemps[i] = displayTemp;
          this.cachedTempSubtexts[i] = `${displayTemp} K`;
        }
        labelsOut.push(this.labels.project(label.id, label[state.locale], scr, i === 0, this.cachedTempSubtexts[i]));
      }
    }

    // Route the dominant sky sun through one constant shadow-casting DirectionalLight
    // to eliminate shader-recompilation flicker and avoid double-lighting.
    const domLight = this.surfaceSunLights[dominantSunIdx];
    if (domLight) {
      const domDir = dirs[dominantSunIdx];
      const target = this.shadowKeyLight.target.position;
      this.shadowKeyLight.position.set(
        target.x + domDir.x * 45,
        Math.max(2.5, target.y + domDir.y * 45),
        target.z + domDir.z * 45,
      );
      this.shadowKeyLight.color.copy(domLight.color);
      this.shadowKeyLight.intensity = domLight.intensity;
      domLight.intensity = 0;
    } else {
      this.shadowKeyLight.intensity = 0;
    }

    const sk = this.shadowKeyLight;
    if (
      Math.abs(sk.position.x - this.lastShadowX) > 0.045 ||
      Math.abs(sk.position.y - this.lastShadowY) > 0.045 ||
      Math.abs(sk.position.z - this.lastShadowZ) > 0.045 ||
      Math.abs(sk.intensity - this.lastShadowI) > 0.02
    ) {
      this.lastShadowX = sk.position.x;
      this.lastShadowY = sk.position.y;
      this.lastShadowZ = sk.position.z;
      this.lastShadowI = sk.intensity;
      ctx.renderer.shadowMap.needsUpdate = true;
    }
    if (state.triplePlaying && this.shadowKeyLight.intensity > 0.02) {
      this.shadowPendulumAcc += dt;
      if (this.shadowPendulumAcc >= 0.085) {
        this.shadowPendulumAcc = 0;
        ctx.renderer.shadowMap.needsUpdate = true;
      }
    }

    const daylight = THREE.MathUtils.clamp(daylightAccum * 1.1, 0.015, 1.0);
    const sTime = this.surfaceLocalTime;
    const lstRad =
      THREE.MathUtils.degToRad(TRISOLARIS_INITIAL_LST_DEG) +
      sky.elapsedRotations * Math.PI * 2;
    const m = icrsToHorizonBasis(TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.basis);
    this.tmpHorizonBasis.set(
      m[0], m[1], m[2], 0,
      m[3], m[4], m[5], 0,
      m[6], m[7], m[8], 0,
      0, 0, 0, 1,
    );
    this.celestialDomeGroup.quaternion.setFromRotationMatrix(this.tmpHorizonBasis);
    transformIcrsDirToHorizon(GALACTIC_NORTH_POLE_ICRS, TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.tmpGalN, m);
    transformIcrsDirToHorizon(GALACTIC_CENTER_ICRS, TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.tmpGalC, m);
    transformIcrsDirToHorizon(this.solDirIcrs, TRISOLARIS_OBSERVER_LAT_DEG, lstRad, this.tmpSolHoriz, m);
    (this.skyDomeMat.uniforms.uGalacticNorth.value as THREE.Vector3).set(...this.tmpGalN);
    (this.skyDomeMat.uniforms.uGalacticCenter.value as THREE.Vector3).set(...this.tmpGalC);
    this.trisolarisStarsMat.uniforms.uDaylight.value = daylight;
    const nightFade = 1.0 - THREE.MathUtils.smoothstep(daylight, 0.03, 0.11);
    this.cassiopeiaSolMat.opacity = 0.22 * nightFade;
    this.cassiopeiaSolLine.visible = nightFade > 0.02;
    this.trisolarisStarsMesh.visible = nightFade > 0.01;
    if (nightFade > 0.05 && this.tmpSolHoriz[1] > 0.06) {
      this.tmpPos.set(
        this.tmpSolHoriz[0] * 134,
        this.tmpSolHoriz[1] * 134 + 6.5,
        this.tmpSolHoriz[2] * 134,
      );
      const solScr = ctx.projectToScreen(this.tmpPos);
      labelsOut.push(this.labels.project("sky-sol-cassiopeia",
        UI_STRINGS[state.locale].sceneLabels.solInCassiopeia, solScr, true, "m = +0.45"));
    }

    this.skyDomeMat.uniforms.uTime.value = sTime;
    this.skyDomeMat.uniforms.uDaylight.value = daylight;
    this.cloudDomeMat.uniforms.uTime.value = sTime;
    this.cloudDomeMat.uniforms.uTempNorm.value = tempNorm;
    this.cloudDomeMat.uniforms.uDaylight.value = daylight;
    this.eraParticleMat.uniforms.uTime.value = sTime;
    this.eraParticleMat.uniforms.uTempNorm.value = tempNorm;

    if (state.surfaceAimCounter !== this.lastAimCounter && state.surfaceAimTarget) {
      this.lastAimCounter = state.surfaceAimCounter;
      if (state.surfaceAimTarget === "ziggurat") {
        const obsPos = new THREE.Vector3(...this.camera.pos);
        ctx.aimCameraAtDirection(this.tmpPos.set(0, 0.035, -1).normalize(), 54, obsPos);
      } else if (state.surfaceAimTarget === "colonnade") {
        // Dramatic oblique perspective looking down the right weathered stone pendulum colonnade toward the Great Pyramid
        const alleyPos = new THREE.Vector3(30.4, 2.15, -14.4);
        const lookAtPyr = this.tmpPos.set(2.0, 3.05, -24.2).sub(alleyPos).normalize();
        ctx.aimCameraAtDirection(lookAtPyr, 44, alleyPos);
      } else {
        const sunIdx = state.surfaceAimTarget === "sun-0" ? 0 : state.surfaceAimTarget === "sun-1" ? 1 : 2;
        const targetDir = dirs[sunIdx];
        if (targetDir) {
          this.tmpPos.copy(targetDir);
          if (this.tmpPos.y < 0.04) {
            this.tmpPos.y = 0.04;
            this.tmpPos.normalize();
          }
          ctx.aimCameraAtDirection(this.tmpPos, 38);
        }
      }
    }

    this.tmpColA.setRGB(0.26, 0.25, 0.21);
    this.tmpColB.setRGB(0.72, 0.61, 0.40);
    this.tmpColC.setRGB(0.78, 0.54, 0.26);
    if (tempNorm < 0.5) {
      this.fog.color.copy(this.tmpColA).lerp(this.tmpColB, tempNorm * 2);
    } else {
      this.fog.color.copy(this.tmpColB).lerp(this.tmpColC, (tempNorm - 0.5) * 2);
    }
    this.fog.color.lerp(this.tmpColA.setHex(0xe88a54), opening).multiplyScalar(0.18 + 0.82 * daylight);
    // Warm desert sand light with cool slate shadow bounce for cinematic chiaroscuro on the Pyramid.
    const pyramidRimContrast = 0.86 + daylight * 0.44;
    this.surfaceHemiLight.intensity = 0.34 + 0.36 * daylight;
    this.surfaceHemiLight.color.copy(this.fog.color).lerp(this.tmpColB, 0.52);
    this.surfaceHemiLight.groundColor.setRGB(0.20 + 0.08 * daylight, 0.26 + 0.10 * daylight, 0.38 + 0.14 * daylight);
    this.desertFillLight.intensity = 0.62 * daylight * pyramidRimContrast;
    this.surfaceTerrainMat.specularIntensity = 0.24 + 0.12 * pyramidRimContrast;
    // Sun A crown and crisp Sun B disc are carried by the shader, while this warm key gives the stepped sandstone and pendulums a readable rim.

    this.tmpColA.setHex(0xd8b67a);
    this.tmpColB.setHex(0xeed096);
    this.tmpColC.setHex(0xe6bc78);
    this.surfaceTerrainMat.color.copy(
      tempNorm < 0.5
        ? this.tmpColA.lerp(this.tmpColB, tempNorm * 2)
        : this.tmpColB.lerp(this.tmpColC, (tempNorm - 0.5) * 2),
    );
    this.surfaceTerrainMat.roughness = tempNorm < 0.35 ? 0.84 + tempNorm * 0.14 : 0.90;

    this.dustVeilGroup.visible = state.performanceMode !== "eco";
    this.dustShaftMat.uniforms.uTime.value = sTime;
    this.dustShaftMat.uniforms.uStrength.value = 0.13 * THREE.MathUtils.smoothstep(daylight, 0.08, 0.55);
    if (dirs[dominantSunIdx]) {
      (this.dustShaftMat.uniforms.uSunDir.value as THREE.Vector3).copy(dirs[dominantSunIdx]).normalize();
    }
    const domColor = cols[dominantSunIdx] ?? this.tmpColB;
    (this.dustShaftMat.uniforms.uColor.value as THREE.Color)
      .copy(domColor)
      .lerp(this.tmpColB, 0.58);
    this.dustMoteMat.uniforms.uTime.value = sTime;
    this.dustMoteMat.uniforms.uStrength.value = 0.10 + 0.18 * daylight;
    (this.dustMoteMat.uniforms.uColor.value as THREE.Color)
      .copy(domColor)
      .lerp(this.tmpColC.setHex(0xe2b878), 0.62);

    // Dual-cable heavy iron pendulums swing cleanly perpendicular to the crossbar around local X,
    // batched into 2 InstancedMeshes (wires + bobs) with amplitude driven by multi-sun tidal flux.
    if (stepDt > 0 || !this.pendulumsInitialized) {
      this.pendulumsInitialized = true;
      const tidalAmp = 0.25 + Math.min(0.24, Math.sqrt(Math.max(0, sky.totalFluxSolar)) * 0.09);
      const tidalFreq = 0.92 + Math.min(0.36, sky.totalFluxSolar * 0.04);
      const dummy = this.tmpPendulumDummy;
      for (let i = 0; i < this.pendulumGates.length; i++) {
        const g = this.pendulumGates[i];
        const swing = Math.sin(sTime * tidalFreq + i * 0.62) * tidalAmp;
        const sinS = Math.sin(swing);
        const cosS = Math.cos(swing);

        // Two suspension cables (left/right at +/-0.11 X, center -1.575 along hanging vector)
        dummy.rotation.set(swing, 0, 0);
        dummy.scale.setScalar(g.scale);
        const wireY = g.y - 1.575 * g.scale * cosS;
        const wireZ = g.z - 1.575 * g.scale * sinS;
        dummy.position.set(g.x - 0.11 * g.scale, wireY, wireZ);
        dummy.updateMatrix();
        this.pendulumWiresInstanced.setMatrixAt(i * 2, dummy.matrix);
        dummy.position.set(g.x + 0.11 * g.scale, wireY, wireZ);
        dummy.updateMatrix();
        this.pendulumWiresInstanced.setMatrixAt(i * 2 + 1, dummy.matrix);

        // Heavy bronze bob at -3.15 along hanging vector
        dummy.position.set(g.x, g.y - 3.15 * g.scale * cosS, g.z - 3.15 * g.scale * sinS);
        dummy.updateMatrix();
        this.pendulumBobsInstanced.setMatrixAt(i, dummy.matrix);

        const dust = this.pendulumDustSprites[i];
        if (dust) {
          const centerLift = 1.0 - Math.min(1.0, Math.abs(swing) / Math.max(0.1, tidalAmp));
          dust.position.set(g.x + 0.6 * centerLift, g.y - 4.15 * g.scale + 0.42 + centerLift * 0.18, g.z + sinS * 0.28);
          dust.scale.set(1.15 + centerLift * 1.05, 0.50 + centerLift * 0.40, 1);
          (dust.material as THREE.SpriteMaterial).opacity = 0.20 * centerLift;
        }
      }
      this.pendulumWiresInstanced.instanceMatrix.needsUpdate = true;
      this.pendulumBobsInstanced.instanceMatrix.needsUpdate = true;
    }

    let visibleSunCount = 0;
    for (let i = 0; i < sky.stars.length; i++) {
      const s = sky.stars[i];
      if (s && dirs[i].y > 0) {
        visibleSunCount++;
      }
    }
    syncSurfaceSkyConsequence(
      sky.equilibriumTempK,
      visibleSunCount,
      state.triplePlaying,
      state.testMode,
    );
  }

  onResize(dpr: number): void {
    this.trisolarisStarsMat.uniforms.uPixelRatio.value = Math.min(dpr, 2);
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const sky = getLiveSimFrame(state.sim).sky;
    const sunCount = sky.stars.length;
    const eqTempK = sky.equilibriumTempK;
    const validEra =
      sky.era === "stable" ||
      sky.era === "scorching" ||
      sky.era === "frozen";
    const pendulumCount = this.pendulumGates.length;
    return {
      actId: this.actId,
      ready: !this.disposed && sunCount >= 2 && Number.isFinite(eqTempK),
      metrics: {
        era: sky.era,
        sunCount,
        equilibriumTempK: Number.isFinite(eqTempK) ? Math.round(eqTempK) : -1,
        pendulumCount,
        gaiaSkyLoaded: Boolean(this.trisolarisStarsMesh),
      },
      invariants: [
        {
          id: "surface.valid_era",
          ok: validEra,
          actual: sky.era,
          expected: "stable | scorching | frozen",
          severity: "error",
        },
        {
          id: "surface.sun_count",
          ok: sunCount >= 2,
          actual: sunCount,
          expected: ">= 2 visible suns tracked",
          severity: "error",
        },
        {
          id: "surface.finite_temp",
          ok: Number.isFinite(eqTempK) && eqTempK > 0,
          actual: Number.isFinite(eqTempK) ? Math.round(eqTempK) : -1,
          expected: "> 0 K",
          severity: "error",
        },
        {
          id: "surface.pendulums_present",
          ok: pendulumCount > 0,
          actual: pendulumCount,
          expected: "> 0 giant pendulums",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    this.unsubGaia?.();
    this.unsubGaia = null;
    ctx.renderer.shadowMap.autoUpdate = true;
    if (this.shadowKeyLight.shadow.map) {
      this.shadowKeyLight.shadow.map.dispose();
      this.shadowKeyLight.shadow.map = null;
    }
    for (const light of this.surfaceSunLights) light.shadow.dispose();
    ctx.disposeTree(this.group);
  }
}
