import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { kelvinToLinearRgb } from "../domain/blackbody";
import { createTriangle } from "../domain/geometry";
import {
  hypersphereSliceRadius,
  project4Dto3D,
  rotate4D,
  type Vec4,
} from "../domain/frontier";
import {
  useObservatoryStore,
  type ActId,
  type LandmarkStar,
} from "../state/observatoryStore";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
  CURVATURE_SURFACE_FRAGMENT,
  CURVATURE_SURFACE_VERTEX,
  DUAL_VECTOR_FOIL_FRAGMENT,
  DUAL_VECTOR_FOIL_VERTEX,
  GAIA_STAR_FRAGMENT,
  GAIA_STAR_VERTEX,
  MILKY_WAY_FRAGMENT,
  MILKY_WAY_VERTEX,
  POTENTIAL_WELL_FRAGMENT,
  POTENTIAL_WELL_VERTEX,
  STAR_SURFACE_FRAGMENT,
  STAR_SURFACE_VERTEX,
  SURFACE_CLOUDS_FRAGMENT,
  SURFACE_CLOUDS_VERTEX,
  SURFACE_SKY_FRAGMENT,
  SURFACE_SKY_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
} from "./shaders";
import {
  createEarthCloudsTexture,
  createMercuryTexture,
  createMetalNormalTexture,
  createPlanetBumpTexture,
  createTerrainPBRTextures,
  createWaterNormalTexture,
  type TerrainPBRTextures,
} from "./proceduralTextures";
import {
  disposeObjectTree,
  DropletQCDScene,
  PhotoidTimeScene,
  PocketUniverseScene,
  RedemptionCCCScene,
  WarpMetricOverlay,
} from "./sagaScenes";
import { SolarSystemScene } from "./solarSystemBuilder";
import type { ScreenLabel } from "./types";

export type { ScreenLabel };

const CAMERA_PRESETS: Record<
  ActId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  "red-coast": { pos: [0, 8.6, 15.8], target: [0, 0, 0] },
  "three-suns": { pos: [0, 6.2, 11.4], target: [0, -0.35, 0] },
  "surface-sky": { pos: [0, 1.855, 0.15], target: [0, 1.9, 0] },
  "droplet-qcd": { pos: [2.4, 1.8, 4.4], target: [0, 0, 0] },
  "dark-forest": { pos: [54, 64, 168], target: [0, 0, 0] },
  "photoid-time": { pos: [0.4, 2.6, 6.4], target: [0, 0, 0] },
  "geometry-cosmos": { pos: [0, 2.9, 5.4], target: [0, 0, 0] },
  dimensions: { pos: [3.2, 2.6, 5.6], target: [0, 0, 0] },
  "pocket-universe": { pos: [5.4, 3.0, 7.4], target: [0, -0.35, 0] },
  "redemption-time": { pos: [1.2, 3.6, 8.2], target: [0, 0, 0] },
};

const TRAIL_CAPACITY = 260;
const TRAIL_FADE_FULL = Float32Array.from(
  { length: TRAIL_CAPACITY },
  (_, i) => 0.08 + 1.07 * Math.pow((i + 1) / TRAIL_CAPACITY, 1.8),
);
const L1_CORE_LANDMARK_IDS = new Set([
  "alpha-cen-a",
  "sirius",
  "vega",
  "star-187j3x1",
]);
const CURVATURE_RAD_SEGS = 40;
const CURVATURE_ANG_SEGS = 64;

// Tesseract 16 vertices & 32 edges in R^4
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

function createCoronaTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(255,244,214,0.62)");
  g.addColorStop(0.45, "rgba(255,210,150,0.16)");
  g.addColorStop(1, "rgba(255,180,100,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSaturnRingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 256; x++) {
    const t = x / 255; // inner 0 -> outer 1
    // Cassini division near t = 0.64..0.71, Encke gap near 0.88
    let alpha = 0.78 * Math.sin(t * Math.PI);
    if (t > 0.63 && t < 0.7) alpha *= 0.08;
    if (t > 0.87 && t < 0.9) alpha *= 0.2;
    const tone = 195 + Math.round(40 * Math.sin(t * 28));
    ctx.fillStyle = `rgba(${tone}, ${Math.round(tone * 0.88)}, ${Math.round(tone * 0.68)}, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Deterministic fBM height helper for Trisolaris terrain & craters */
function terrainHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  // Smooth central observatory salt-pan basin (flat within r < 11, rising gradually into ridges)
  const basinBlend = THREE.MathUtils.smoothstep(dist, 9.5, 22.0);
  const micro =
    (Math.sin(x * 0.63 + 0.4) * Math.cos(z * 0.59 - 0.2) * 0.06 +
      Math.sin(x * 1.37 - z * 1.11) * 0.025) *
    THREE.MathUtils.smoothstep(dist, 7.5, 12.0);

  // Multi-octave layered ridge relief outside the basin
  const oct1 = Math.sin(x * 0.085 + 0.7) * Math.cos(z * 0.075 - 0.4) * 2.4;
  const oct2 = Math.sin(x * 0.21 - z * 0.18 + 1.3) * 0.85;
  const oct3 = Math.cos(x * 0.47 + z * 0.41) * 0.32;
  // Ridge creases (absolute value produces sharp geological escarpments)
  const ridgeCrease =
    (1 - Math.abs(Math.sin(x * 0.09 + Math.cos(z * 0.07) * 1.4))) * 2.1;
  const bowl = Math.max(0, dist - 14) * 0.055;
  const lakeBowl = 0.28 * (1 - THREE.MathUtils.smoothstep(dist, 6.2, 9.6));
  let h = micro + basinBlend * (oct1 + oct2 + oct3 + ridgeCrease + bowl) - lakeBowl;

  // 6 sculpted procedural impact craters around the basin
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
      if (dc < 0.82) {
        const bowlT = dc / 0.82;
        h -= depth * (1 - bowlT * bowlT);
      } else {
        const rimT = (dc - 0.82) / 0.63;
        h += depth * 0.38 * Math.sin(rimT * Math.PI);
      }
    }
  }

  return h - 0.14;
}

export class ObservatoryEngine {
  private container: HTMLElement;
  private onLabels: (labels: ScreenLabel[]) => void;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private rafId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private coronaTex: THREE.CanvasTexture;
  private saturnRingTex: THREE.CanvasTexture;
  private envMap: THREE.Texture | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private starShaders: THREE.ShaderMaterial[] = [];

  private ambientLight!: THREE.AmbientLight;
  private keyLight!: THREE.DirectionalLight;
  private surfaceFog = new THREE.FogExp2("#141c2a", 0.0115);
  private milkyWayDome!: THREE.Mesh;

  // Scratch vectors/colors to keep render loop allocation-free
  private tmpVec = new THREE.Vector3();
  private tmpVec2 = new THREE.Vector3();
  private tmpColA = new THREE.Color();
  private tmpColB = new THREE.Color();
  private tmpColC = new THREE.Color();

  // Camera transition state
  private transitioningCamera = false;
  private flyToSolarBodyId: string | null = null;
  private flyToOffsetDir = new THREE.Vector3(0.45, 0.35, 0.82).normalize();
  private flyToOffsetDist = 1.0;
  private targetCamPos = new THREE.Vector3(...CAMERA_PRESETS["red-coast"].pos);
  private targetCamLook = new THREE.Vector3(
    ...CAMERA_PRESETS["red-coast"].target,
  );
  private lastAct: ActId;
  private lastCamReset = 0;
  private lastFlyTo = 0;
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownTime = 0;
  private pointerDownButton = 0;

  // Throttled store sync for Act 01 (eliminates 120 Hz Zustand churn)
  private localSolarYears = useObservatoryStore.getState().solarYears;
  private localLightPulseHours = useObservatoryStore.getState().lightPulseHours;
  private lastSolarStoreYears = this.localSolarYears;
  private lastSolarStorePulse = this.localLightPulseHours;
  private lastSolarStoreSyncMs = 0;

  // Root groups per act
  private ambientStars: THREE.Points | null = null;
  private builtActs = new Set<ActId>();
  private maxAnisotropy = 4;
  private contextLost = false;
  private solarGroup = new THREE.Group();
  private tripleGroup = new THREE.Group();
  private surfaceGroup = new THREE.Group();
  private darkForestGroup = new THREE.Group();
  private geometryGroup = new THREE.Group();
  private dimensionsGroup = new THREE.Group();
  private dropletScene: DropletQCDScene | null = null;
  private photoidScene: PhotoidTimeScene | null = null;
  private warpOverlay: WarpMetricOverlay | null = null;
  private pocketScene: PocketUniverseScene | null = null;
  private redemptionScene: RedemptionCCCScene | null = null;

  // Act 1 modular builder
  private solarScene: SolarSystemScene | null = null;

  // Act 2 refs (Three Suns + correlated 3D gravitational well)
  private tripleMeshes: THREE.Mesh[] = [];
  private tripleCoronas: (THREE.Sprite | null)[] = [];
  private tripleLights: (THREE.PointLight | null)[] = [];
  private tripleGhostMeshes: THREE.Mesh[] = [];
  private tripleTrails: {
    line: THREE.Line;
    ring: Float32Array;
    cols: Float32Array;
    count: number;
  }[] = [];
  private tripleGhostTrails: {
    line: THREE.Line;
    ring: Float32Array;
    count: number;
  }[] = [];
  private potentialMesh!: THREE.Mesh;
  private potentialDropStems!: THREE.LineSegments;
  private potentialFootprints: THREE.Mesh[] = [];
  private velocityArrows: THREE.ArrowHelper[] = [];
  private lastTriplePreset = "";
  private lastTriplePerturbation = 0;
  private lastTripleSimTime = -1;

  // Act 3 refs (Surface Sky + directional 3-sun lit rocky terrain + clouds + reflective basin)
  private terrainPBR: TerrainPBRTextures | null = null;
  private waterNormalTex: THREE.DataTexture | null = null;
  private metalNormalTex: THREE.DataTexture | null = null;
  private skyDomeMat!: THREE.ShaderMaterial;
  private cloudDomeMat!: THREE.ShaderMaterial;
  private surfaceBasinMat!: THREE.MeshStandardMaterial;
  private surfacePendulumPivots: THREE.Group[] = [];
  private tmpCurvVec = new THREE.Vector3();
  private tmpRot4: Vec4[] = Array.from({ length: 16 }, () => [0, 0, 0, 0]);
  private tmpProj3: [number, number, number][] = Array.from({ length: 16 }, () => [0, 0, 0]);
  private surfaceStarMeshes: THREE.Mesh[] = [];
  private surfaceStarCoronas: THREE.Sprite[] = [];
  private surfaceSunLights: THREE.DirectionalLight[] = [];
  private surfaceHemiLight!: THREE.HemisphereLight;
  private surfaceTerrainMat!: THREE.MeshStandardMaterial;
  private smoothSkyDirs: THREE.Vector3[] = [
    new THREE.Vector3(0.4, 0.3, -0.85),
    new THREE.Vector3(-0.35, 0.25, -0.9),
    new THREE.Vector3(0.1, 0.45, -0.88),
  ];
  private surfaceYawOffsetRad = 0;
  private surfaceYawInitialized = false;
  private surfaceLastPreset = "";

  // Act 5 refs (Dark Forest + Gaia)
  private gaiaField: THREE.Points | null = null;
  private radioSphereMesh!: THREE.Mesh;
  private radioEquatorRing!: THREE.Mesh;
  private landmarkMarkers = new Map<string, THREE.Mesh>();
  private landmarkStems: THREE.LineSegments | null = null;
  private landmarksBuilt = false;

  // Act 7 refs (Geometry & Cosmology)
  private curvatureMesh!: THREE.Mesh;
  private curvatureMat!: THREE.ShaderMaterial;
  private geodesicTriangleLine!: THREE.Line;
  private curvaturePins: THREE.Mesh[] = [];
  private gwRingPoints!: THREE.Points;
  private gwBinaryGroup = new THREE.Group();
  private lastCurvKey = "";

  // Act 8 refs (Dimensions 4D <-> 2D)
  private slice4DGroup = new THREE.Group();
  private flatten2DGroup = new THREE.Group();
  private tesseractLines!: THREE.LineSegments;
  private tesseractBeads!: THREE.InstancedMesh;
  private beadDummy = new THREE.Object3D();
  private vaultOuterShell!: THREE.Mesh;
  private vaultCore!: THREE.Group;
  private vaultSliceRing!: THREE.Mesh;
  private flatSunMesh!: THREE.Mesh;
  private flattenPlane!: THREE.Mesh;
  private flattenPlaneMat!: THREE.ShaderMaterial;
  private flattenPlanets: {
    mesh: THREE.Mesh;
    orbit: THREE.Line;
    radius: number;
    speed: number;
    incl: number;
    phase: number;
  }[] = [];

  constructor(
    container: HTMLElement,
    onLabels: (labels: ScreenLabel[]) => void,
    onUnavailable: () => void,
  ) {
    this.container = container;
    this.onLabels = onLabels;

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      onUnavailable();
      throw new Error("WebGL unavailable");
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setClearColor("#0a0c10", 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "block w-full h-full";
    this.container.appendChild(this.renderer.domElement);
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1600);
    this.camera.position.set(...CAMERA_PRESETS["red-coast"].pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 420;
    this.controls.addEventListener("start", () => {
      this.transitioningCamera = false;
      this.flyToSolarBodyId = null;
    });

    this.coronaTex = createCoronaTexture();
    this.saturnRingTex = createSaturnRingTexture();
    this.metalNormalTex = createMetalNormalTexture(this.maxAnisotropy);
    this.buildCosmicEnvMap();

    // Global studio lighting (automatically attenuated in astronomical acts)
    this.ambientLight = new THREE.AmbientLight("#8ca4c8", 0.34);
    this.scene.add(this.ambientLight);
    this.keyLight = new THREE.DirectionalLight("#fff5e6", 1.35);
    this.keyLight.position.set(12, 16, 10);
    this.scene.add(this.keyLight);

    // Deep-space Milky Way dust-lane skybox backdrop
    this.milkyWayDome = new THREE.Mesh(
      new THREE.SphereGeometry(1150, 36, 24),
      new THREE.ShaderMaterial({
        vertexShader: MILKY_WAY_VERTEX,
        fragmentShader: MILKY_WAY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.scene.add(this.milkyWayDome);

    this.buildAmbientFallbackStars();
    this.loadRealGaiaStarfield();
    this.scene.add(
      this.solarGroup,
      this.tripleGroup,
      this.surfaceGroup,
      this.darkForestGroup,
      this.geometryGroup,
      this.dimensionsGroup,
    );

    // HDR Optical Bloom Post-Processing Pipeline with WebGL2 hardware MSAA (zero edge shimmer!)
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
      const isSw = /swiftshader|llvmpipe|software/i.test(gpuName);
      const samples = this.renderer.capabilities.isWebGL2 && !isSw ? 4 : 0;

      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.composerTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples,
      });
      this.composer = new EffectComposer(this.renderer, this.composerTarget);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      // Threshold 1.02 ensures only true linear HDR cores bloom — lines & UI edges stay razor sharp
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(w, h),
        0.28,
        0.46,
        1.02,
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } catch {
      this.composer = null;
      this.bloomPass = null;
    }

    const initialState = useObservatoryStore.getState();
    this.lastAct = initialState.act;
    this.applyActVisibility(initialState.act, true);

    this.handleResize();
    window.addEventListener("resize", this.handleResize);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.addEventListener(
      "webglcontextrestored",
      this.onContextRestored,
    );
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.animate();
  }

  private buildCosmicEnvMap(): void {
    // Authentic deep-space IBL: real Milky Way dust lane + pinpoint HDR starfield + distant Jupiter + warm solar limb
    // (zero fake studio neon rings — mirror Droplet reflects genuine cosmos!)
    try {
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color("#02050b");

      const sky = new THREE.Mesh(
        new THREE.SphereGeometry(28, 32, 20),
        new THREE.ShaderMaterial({
          vertexShader: MILKY_WAY_VERTEX,
          fragmentShader: MILKY_WAY_FRAGMENT,
          side: THREE.BackSide,
          depthWrite: false,
        }),
      );
      envScene.add(sky);

      // Uncorrelated mulberry32 PRNG stars (eliminates LCG lattice stripes on liquid-metal Droplet reflections)
      const sCount = 650;
      const sPos = new Float32Array(sCount * 3);
      const sCol = new Float32Array(sCount * 3);
      const sSizes = new Float32Array(sCount);
      let seed = 0x9e3779b9;
      const rand = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      for (let i = 0; i < sCount; i++) {
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        const rad = 22;
        sPos[3 * i] = rad * Math.sin(phi) * Math.cos(theta);
        sPos[3 * i + 1] = rad * Math.cos(phi);
        sPos[3 * i + 2] = rad * Math.sin(phi) * Math.sin(theta);
        const [r, g, b] = kelvinToLinearRgb(3400 + rand() * 8800);
        const boost = rand() > 0.92 ? 2.1 : 0.95;
        sCol[3 * i] = r * boost;
        sCol[3 * i + 1] = g * boost;
        sCol[3 * i + 2] = b * boost;
        sSizes[i] = 0.28 + rand() * 0.42;
      }
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
      sGeo.setAttribute("aColor", new THREE.BufferAttribute(sCol, 3));
      sGeo.setAttribute("aSize", new THREE.BufferAttribute(sSizes, 1));
      envScene.add(
        new THREE.Points(
          sGeo,
          new THREE.ShaderMaterial({
            vertexShader: GAIA_STAR_VERTEX,
            fragmentShader: GAIA_STAR_FRAGMENT,
            uniforms: { uPixelRatio: { value: 1 }, uScale: { value: 0.72 } },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        ),
      );

      // Soft warm solar point & amber-ochre Jupiter crescent for natural orbital reflection
      const sunGlint = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 16, 12),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.85, 1.3) }),
      );
      sunGlint.position.set(-15, 8, 9);
      envScene.add(sunGlint);

      const jupReflect = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 24, 16),
        new THREE.MeshBasicMaterial({ color: "#9b7854" }),
      );
      jupReflect.position.set(11, -7, -11);
      envScene.add(jupReflect);

      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      this.envRenderTarget = pmrem.fromScene(envScene, 0.015);
      this.envMap = this.envRenderTarget.texture;
      pmrem.dispose();
      disposeObjectTree(envScene);
    } catch {
      this.envMap = null;
    }
  }

  private createStarMaterial(tempK: number): THREE.ShaderMaterial {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const mat = new THREE.ShaderMaterial({
      vertexShader: STAR_SURFACE_VERTEX,
      fragmentShader: STAR_SURFACE_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(r, g, b) },
        uTime: { value: 0 },
      },
    });
    this.starShaders.push(mat);
    return mat;
  }

  private createCoronaSprite(
    tempK: number,
    scale: number,
    opacity = 0.58,
  ): THREE.Sprite {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.coronaTex,
        color: new THREE.Color(r, g, b),
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sp.scale.setScalar(scale);
    return sp;
  }

  private buildAmbientFallbackStars(): void {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const u = ((i * 2654435761) >>> 0) / 4294967296;
      const v = ((i * 2246822519) >>> 0) / 4294967296;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const rad = 750 + (i % 7) * 60;
      positions[3 * i] = rad * Math.sin(phi) * Math.cos(theta);
      positions[3 * i + 1] = rad * Math.cos(phi);
      positions[3 * i + 2] = rad * Math.sin(phi) * Math.sin(theta);
      const temp = 3400 + ((i * 97) % 8500);
      const [r, g, b] = kelvinToLinearRgb(temp);
      colors[3 * i] = r;
      colors[3 * i + 1] = g;
      colors[3 * i + 2] = b;
      sizes[i] = 0.65 + (i % 5) * 0.25;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: GAIA_STAR_VERTEX,
      fragmentShader: GAIA_STAR_FRAGMENT,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uScale: { value: 1.8 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ambientStars = new THREE.Points(geo, mat);
    this.scene.add(this.ambientStars);
  }

  private async loadRealGaiaStarfield(): Promise<void> {
    try {
      const resp = await fetch("./data/stars.bin");
      if (!resp.ok) return;
      const buf = await resp.arrayBuffer();
      if (this.disposed) return;
      const f32 = new Float32Array(buf);
      const stride = 6;
      const count = Math.floor(f32.length / stride);
      if (count < 100) return;

      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const base = i * stride;
        positions[3 * i] = f32[base];
        positions[3 * i + 1] = f32[base + 1];
        positions[3 * i + 2] = f32[base + 2];
        const [r, g, b] = kelvinToLinearRgb(f32[base + 3]);
        colors[3 * i] = r;
        colors[3 * i + 1] = g;
        colors[3 * i + 2] = b;
        sizes[i] = Math.max(0.45, Math.min(3.2, f32[base + 4]));
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
      geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

      const mat = new THREE.ShaderMaterial({
        vertexShader: GAIA_STAR_VERTEX,
        fragmentShader: GAIA_STAR_FRAGMENT,
        uniforms: {
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
          uScale: { value: 1.55 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      this.gaiaField = new THREE.Points(geo, mat);
      this.darkForestGroup.add(this.gaiaField);

      const hrSamples: { tempK: number; lumScale: number; distLy: number }[] = [];
      const step = Math.max(1, Math.floor(count / 1200));
      for (let i = 0; i < count; i += step) {
        const base = i * stride;
        hrSamples.push({
          tempK: f32[base + 3],
          lumScale: f32[base + 4],
          distLy: f32[base + 5],
        });
      }
      useObservatoryStore.getState().setHrStars(hrSamples);

      const skyPos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const x = positions[3 * i];
        const y = positions[3 * i + 1];
        const z = positions[3 * i + 2];
        const d = Math.hypot(x, y, z) || 1;
        const shell = 900;
        skyPos[3 * i] = (x / d) * shell;
        skyPos[3 * i + 1] = (y / d) * shell;
        skyPos[3 * i + 2] = (z / d) * shell;
      }
      if (this.ambientStars) {
        this.ambientStars.geometry.setAttribute(
          "position",
          new THREE.BufferAttribute(skyPos, 3),
        );
        this.ambientStars.geometry.setAttribute(
          "aColor",
          new THREE.BufferAttribute(colors.slice(), 3),
        );
        this.ambientStars.geometry.setAttribute(
          "aSize",
          new THREE.BufferAttribute(sizes.slice(), 1),
        );
        this.ambientStars.geometry.computeBoundingSphere();
      }
    } catch {
      // Fallback ambient starfield remains active cleanly
    }
  }

  private buildSolarAct(): void {
    this.solarScene = new SolarSystemScene({
      createStarMaterial: (tempK) => this.createStarMaterial(tempK),
      createCoronaSprite: (tempK, scale, opacity) =>
        this.createCoronaSprite(tempK, scale, opacity),
      saturnRingTex: this.saturnRingTex,
      metalNormalTex: this.metalNormalTex,
      envMap: this.envMap,
      maxAnisotropy: this.maxAnisotropy,
    });
    this.solarGroup.add(this.solarScene.group);
  }

  private buildTripleAct(): void {
    const bodies = useObservatoryStore.getState().sim.bodies;
    // Unit sphere geometry scaled dynamically per body/preset -> guarantees zero radius mismatch
    const unitSphere = new THREE.SphereGeometry(1, 36, 22);
    const ghostSphere = new THREE.SphereGeometry(0.92, 16, 12);

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const isStar = b.kind === "star";
      const [lr, lg, lb] = isStar ? kelvinToLinearRgb(b.tempK) : [0.18, 0.44, 0.62];

      const mat = isStar
        ? this.createStarMaterial(b.tempK)
        : new THREE.MeshStandardMaterial({
            map: new THREE.TextureLoader().load("./textures/earth.png"),
            bumpMap: createPlanetBumpTexture(701, false, this.maxAnisotropy),
            bumpScale: 0.015,
            roughness: 0.78,
            metalness: 0.08,
          });
      const mesh = new THREE.Mesh(unitSphere, mat);
      mesh.scale.setScalar(b.visualRadius);

      let corona: THREE.Sprite | null = null;
      let ptLight: THREE.PointLight | null = null;
      if (isStar) {
        // Parented to unit-scaled star mesh -> corona stays proportional at 3.2x visualRadius
        corona = this.createCoronaSprite(b.tempK, 3.2, 0.56);
        mesh.add(corona);
        ptLight = new THREE.PointLight(
          new THREE.Color(lr, lg, lb),
          2.1,
          36,
          0.45,
        );
        mesh.add(ptLight);
      } else {
        // Rayleigh blue atmosphere limb shell for Trisolaris planet
        mesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(1.18, 24, 16),
            new THREE.ShaderMaterial({
              vertexShader: ATMOSPHERE_RIM_VERTEX,
              fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
              uniforms: {
                uColor: { value: new THREE.Color(0.38, 0.78, 1.35) },
                uIntensity: { value: 1.35 },
              },
              transparent: true,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          ),
        );
      }
      this.tripleGroup.add(mesh);
      this.tripleMeshes.push(mesh);
      this.tripleCoronas.push(corona);
      this.tripleLights.push(ptLight);

      const ghost = new THREE.Mesh(
        ghostSphere,
        new THREE.MeshBasicMaterial({
          color: "#6ec4db",
          wireframe: true,
          transparent: true,
          opacity: 0.52,
        }),
      );
      ghost.scale.setScalar(b.visualRadius);
      ghost.visible = false;
      this.tripleGroup.add(ghost);
      this.tripleGhostMeshes.push(ghost);

      const ring = new Float32Array(TRAIL_CAPACITY * 3);
      const cols = new Float32Array(TRAIL_CAPACITY * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(ring, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      geo.setDrawRange(0, 0);
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: isStar ? 0.78 : 0.92,
        }),
      );
      this.tripleGroup.add(line);
      this.tripleTrails.push({ line, ring, cols, count: 0 });

      const gRing = new Float32Array(TRAIL_CAPACITY * 3);
      const gGeo = new THREE.BufferGeometry();
      gGeo.setAttribute("position", new THREE.BufferAttribute(gRing, 3));
      gGeo.setDrawRange(0, 0);
      const gLine = new THREE.Line(
        gGeo,
        new THREE.LineBasicMaterial({
          color: "#6ec4db",
          transparent: true,
          opacity: 0.36,
        }),
      );
      gLine.visible = false;
      this.tripleGroup.add(gLine);
      this.tripleGhostTrails.push({ line: gLine, ring: gRing, count: 0 });

      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(),
        0.8,
        isStar ? 0xe3b469 : 0x6ec4db,
        0.16,
        0.09,
      );
      arrow.visible = false;
      this.tripleGroup.add(arrow);
      this.velocityArrows.push(arrow);

      // Luminous footprint ring right on the potential well directly below each body
      const fp = new THREE.Mesh(
        new THREE.RingGeometry(isStar ? 0.14 : 0.08, isStar ? 0.22 : 0.13, 32),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(lr, lg, lb),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        }),
      );
      fp.rotation.x = -Math.PI / 2;
      this.tripleGroup.add(fp);
      this.potentialFootprints.push(fp);
    }

    // Equatorial orbital reference circle (r = 6.5 at y = 0)
    const eqPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      eqPts.push(new THREE.Vector3(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5));
    }
    this.tripleGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(eqPts),
        new THREE.LineBasicMaterial({
          color: "#6ec4db",
          transparent: true,
          opacity: 0.14,
        }),
      ),
    );

    // Correlated 3D Gravitational Potential Surface Phi(x, y_ref, z) displaced on GPU
    const potGeo = new THREE.PlaneGeometry(28, 28, 72, 72);
    potGeo.rotateX(-Math.PI / 2);
    this.potentialMesh = new THREE.Mesh(
      potGeo,
      new THREE.ShaderMaterial({
        vertexShader: POTENTIAL_WELL_VERTEX,
        fragmentShader: POTENTIAL_WELL_FRAGMENT,
        uniforms: {
          uMaxRadius: { value: 13.8 },
          uWellStars: {
            value: [
              new THREE.Vector4(-1.75, 0.28, -0.35, 1.08),
              new THREE.Vector4(1.65, -0.24, 0.42, 0.94),
              new THREE.Vector4(0.15, -0.1, 2.25, 0.98),
            ],
          },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.potentialMesh.position.y = -1.25;
    this.potentialMesh.frustumCulled = false;
    this.tripleGroup.add(this.potentialMesh);

    // Vertical drop-stems connecting every 3D body directly to its potential well coordinate
    const stemPos = new Float32Array(bodies.length * 2 * 3);
    const stemCol = new Float32Array(bodies.length * 2 * 3);
    const stemGeo = new THREE.BufferGeometry();
    stemGeo.setAttribute("position", new THREE.BufferAttribute(stemPos, 3));
    stemGeo.setAttribute("color", new THREE.BufferAttribute(stemCol, 3));
    this.potentialDropStems = new THREE.LineSegments(
      stemGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.65,
      }),
    );
    this.potentialDropStems.frustumCulled = false;
    this.tripleGroup.add(this.potentialDropStems);
  }

  private resetTripleTrails(): void {
    for (const t of this.tripleTrails) {
      t.count = 0;
      t.line.geometry.setDrawRange(0, 0);
    }
    for (const t of this.tripleGhostTrails) {
      t.count = 0;
      t.line.geometry.setDrawRange(0, 0);
    }
  }

  private appendTrailPoint(
    trail: {
      line: THREE.Line;
      ring: Float32Array;
      cols?: Float32Array;
      count: number;
    },
    x: number,
    y: number,
    z: number,
    r = 1,
    g = 1,
    b = 1,
  ): void {
    if (trail.count < TRAIL_CAPACITY) {
      const idx = trail.count * 3;
      trail.ring[idx] = x;
      trail.ring[idx + 1] = y;
      trail.ring[idx + 2] = z;
      trail.count++;
    } else {
      trail.ring.copyWithin(0, 3);
      const idx = (TRAIL_CAPACITY - 1) * 3;
      trail.ring[idx] = x;
      trail.ring[idx + 1] = y;
      trail.ring[idx + 2] = z;
    }
    if (trail.cols) {
      const n = trail.count;
      const isFull = n === TRAIL_CAPACITY;
      for (let i = 0; i < n; i++) {
        const fade = isFull
          ? TRAIL_FADE_FULL[i]
          : 0.08 + 1.07 * Math.pow((i + 1) / Math.max(1, n), 1.8);
        const ci = i * 3;
        trail.cols[ci] = r * fade;
        trail.cols[ci + 1] = g * fade;
        trail.cols[ci + 2] = b * fade;
      }
      (trail.line.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate =
        true;
    }
    const attr = trail.line.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    attr.needsUpdate = true;
    trail.line.geometry.setDrawRange(0, trail.count);
  }

  private buildSurfaceAct(): void {
    // Physical atmospheric scattering sky dome (Rayleigh + Mie + twilight/night starfield)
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
        uTempNorm: { value: 0.45 },
        uDaylight: { value: 0.7 },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(140, 48, 28),
      this.skyDomeMat,
    );
    this.surfaceGroup.add(skyDome);

    // High-altitude animated cloud canopy illuminated by all 3 suns
    this.cloudDomeMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_CLOUDS_VERTEX,
      fragmentShader: SURFACE_CLOUDS_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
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
      new THREE.SphereGeometry(126, 40, 20),
      this.cloudDomeMat,
    );
    this.surfaceGroup.add(cloudDome);

    // High-resolution geological planetary terrain (140x140 units, 88x88 grid) with vertex coloring
    const planeGeo = new THREE.PlaneGeometry(140, 140, 88, 88);
    planeGeo.rotateX(-Math.PI / 2);
    const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
    const colArr = new Float32Array(posAttr.count * 3);
    const cBasin = new THREE.Color("#26303d");
    const cSlope = new THREE.Color("#3b4452");
    const cRidge = new THREE.Color("#5c6370");
    const cTmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const h = terrainHeightAt(x, z);
      posAttr.setY(i, h);
      const t = THREE.MathUtils.clamp((h + 0.5) / 5.5, 0, 1);
      if (t < 0.4) cTmp.copy(cBasin).lerp(cSlope, t / 0.4);
      else cTmp.copy(cSlope).lerp(cRidge, (t - 0.4) / 0.6);
      colArr[3 * i] = cTmp.r;
      colArr[3 * i + 1] = cTmp.g;
      colArr[3 * i + 2] = cTmp.b;
    }
    planeGeo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    planeGeo.computeVertexNormals();

    this.terrainPBR = createTerrainPBRTextures(this.maxAnisotropy);
    this.waterNormalTex = createWaterNormalTexture(this.maxAnisotropy);

    this.surfaceTerrainMat = new THREE.MeshStandardMaterial({
      color: "#c8d2de",
      map: this.terrainPBR.map,
      normalMap: this.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.terrainPBR.roughnessMap,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.06,
    });
    const terrain = new THREE.Mesh(planeGeo, this.surfaceTerrainMat);
    terrain.receiveShadow = true;
    this.surfaceGroup.add(terrain);

    // Glacial salt-pan basin lake catching wind-rippled reflections of the 3 suns
    this.surfaceBasinMat = new THREE.MeshStandardMaterial({
      color: "#2b3c4f",
      normalMap: this.waterNormalTex,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.1,
      metalness: 0.56,
      envMap: this.envMap,
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 0.78,
    });
    const basinMirror = new THREE.Mesh(
      new THREE.CircleGeometry(9.0, 64),
      this.surfaceBasinMat,
    );
    basinMirror.rotation.x = -Math.PI / 2;
    basinMirror.position.y = -0.22;
    basinMirror.receiveShadow = true;
    this.surfaceGroup.add(basinMirror);

    // Instanced fractured basalt boulder field across the basin shore & ridges (84 rocks, 1 draw call)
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
    const rockMat = new THREE.MeshStandardMaterial({
      color: "#434c59",
      normalMap: this.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.92,
      metalness: 0.06,
    });
    const rockCount = 84;
    const rocksInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    rocksInst.castShadow = true;
    rocksInst.receiveShadow = true;
    const rockDummy = new THREE.Object3D();
    for (let i = 0; i < rockCount; i++) {
      const u = ((i * 2654435761) >>> 0) / 4294967296;
      const v = ((i * 2246822519) >>> 0) / 4294967296;
      const dist = 10.6 + u * 22.0;
      const ang = v * Math.PI * 2;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const gy = terrainHeightAt(rx, rz);
      const s = 0.45 + ((i * 19) % 11) * 0.14;
      rockDummy.position.set(rx, gy + s * 0.16, rz);
      rockDummy.rotation.set(u * 0.4, ang + v * 3.1, (u - 0.5) * 0.3);
      rockDummy.scale.set(s * 1.35, s * 0.68, s);
      rockDummy.updateMatrix();
      rocksInst.setMatrixAt(i, rockDummy.matrix);
    }
    rocksInst.instanceMatrix.needsUpdate = true;
    this.surfaceGroup.add(rocksInst);

    // Distant ridge monolith spires framing scale depth on the far mountain horizon
    const spireMat = new THREE.MeshStandardMaterial({
      color: "#222934",
      normalMap: this.metalNormalTex,
      roughness: 0.68,
      metalness: 0.25,
    });
    const spireSpecs: [number, number, number][] = [
      [-18, -36, 4.2],
      [21, -38, 4.8],
      [-32, -26, 3.6],
      [34, -22, 3.9],
    ];
    for (const [sx, sz, sh] of spireSpecs) {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.58, sh, 6), spireMat);
      spire.position.set(sx, terrainHeightAt(sx, sz) + sh * 0.44, sz);
      this.surfaceGroup.add(spire);
    }

    // Architectural Trisolaris Ziggurat Pendulum Pyramid (Tencent / Three-Body Canon):
    // 5-tier stepped obsidian pyramid + 4 monumental side-flank pendulum gantries swinging across terraces
    const pyramidGroup = new THREE.Group();
    const pyrX = 0;
    const pyrZ = -13.2;
    const baseH = terrainHeightAt(pyrX, pyrZ);
    pyramidGroup.position.set(pyrX, baseH - 0.15, pyrZ);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: "#222934",
      normalMap: this.metalNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      metalness: 0.12,
      roughness: 0.88,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: "#c99a52",
      metalness: 0.78,
      roughness: 0.28,
    });

    // 5-tier stepped obsidian ziggurat pyramid + bronze trim cornices
    const tierWidths = [5.6, 4.5, 3.4, 2.35, 1.35];
    const tierHeights = [0.68, 0.66, 0.64, 0.62, 0.58];
    let curY = 0;
    for (let t = 0; t < tierWidths.length; t++) {
      const w = tierWidths[t];
      const h = tierHeights[t];
      const stepMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.66, w * 0.72, h, 4),
        obsidianMat,
      );
      stepMesh.rotation.y = Math.PI / 4;
      stepMesh.position.y = curY + h * 0.5;
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      pyramidGroup.add(stepMesh);

      const trim = new THREE.Mesh(
        new THREE.CylinderGeometry(w * 0.67, w * 0.67, 0.045, 4),
        bronzeMat,
      );
      trim.rotation.y = Math.PI / 4;
      trim.position.y = curY + h - 0.02;
      pyramidGroup.add(trim);
      curY += h;
    }

    // Summit bronze sun-compass dais + ceremonial obelisk apex
    const compassInlay = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.48, 36),
      bronzeMat,
    );
    compassInlay.rotation.x = -Math.PI / 2;
    compassInlay.position.y = curY + 0.01;
    const apexSpire = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.78, 4),
      bronzeMat,
    );
    apexSpire.rotation.y = Math.PI / 4;
    apexSpire.position.y = curY + 0.38;
    apexSpire.castShadow = true;
    pyramidGroup.add(compassInlay, apexSpire);

    // 4 Giant flanking pendulum frames leaning along each face of the stepped pyramid (front, left, right, back)
    this.surfacePendulumPivots = [];
    for (let side = 0; side < 4; side++) {
      const flank = new THREE.Group();
      flank.rotation.y = (side * Math.PI) / 2;

      const gantryDist = 2.05;
      const gantryHeight = 3.85;
      const pillarGeo = new THREE.CylinderGeometry(0.085, 0.14, gantryHeight, 6);
      const pL = new THREE.Mesh(pillarGeo, obsidianMat);
      pL.position.set(-0.92, gantryHeight * 0.48, gantryDist);
      pL.rotation.x = -0.18;
      pL.castShadow = true;
      const pR = new THREE.Mesh(pillarGeo, obsidianMat);
      pR.position.set(0.92, gantryHeight * 0.48, gantryDist);
      pR.rotation.x = -0.18;
      pR.castShadow = true;

      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(2.05, 0.14, 0.24),
        bronzeMat,
      );
      crown.position.set(0, gantryHeight * 0.94, gantryDist - 0.34);
      crown.castShadow = true;

      const pivot = new THREE.Group();
      pivot.position.set(0, gantryHeight * 0.92, gantryDist - 0.28);
      const cable = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.016, 2.55, 8),
        bronzeMat,
      );
      cable.position.y = -1.275;
      const bob = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 1),
        bronzeMat,
      );
      bob.position.y = -2.55;
      bob.castShadow = true;
      pivot.add(cable, bob);

      this.surfacePendulumPivots.push(pivot);
      flank.add(pL, pR, crown, pivot);
      pyramidGroup.add(flank);
    }

    this.surfaceGroup.add(pyramidGroup);

    // Hemisphere atmospheric bounce light + 3 real-time DirectionalLights synced to the 3 Suns (active shadow shifts dynamically)
    this.surfaceHemiLight = new THREE.HemisphereLight("#6a8eb8", "#1f2630", 0.55);
    this.surfaceGroup.add(this.surfaceHemiLight);

    const temps = [5850, 4300, 7900];
    for (let i = 0; i < 3; i++) {
      const [lr, lg, lb] = kelvinToLinearRgb(temps[i]);
      const dLight = new THREE.DirectionalLight(new THREE.Color(lr, lg, lb), 1.4);
      dLight.castShadow = i === 0;
      dLight.shadow.mapSize.set(512, 512);
      dLight.shadow.camera.near = 1;
      dLight.shadow.camera.far = 90;
      dLight.shadow.camera.left = -28;
      dLight.shadow.camera.right = 28;
      dLight.shadow.camera.top = 28;
      dLight.shadow.camera.bottom = -28;
      dLight.shadow.bias = -0.0004;
      dLight.shadow.normalBias = 0.05;
      this.surfaceGroup.add(dLight);
      this.surfaceSunLights.push(dLight);

      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 32, 20),
        this.createStarMaterial(temps[i]),
      );
      mesh.renderOrder = 3;
      const corona = this.createCoronaSprite(temps[i], 3.2, 0.46);
      mesh.add(corona);
      this.surfaceGroup.add(mesh);
      this.surfaceStarMeshes.push(mesh);
      this.surfaceStarCoronas.push(corona);
    }
  }

  private buildDarkForestAct(): void {
    const sunBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 24, 16),
      this.createStarMaterial(5778),
    );
    sunBeacon.add(this.createCoronaSprite(5778, 3.4, 0.56));
    this.darkForestGroup.add(sunBeacon);

    for (const r of [10, 25, 50, 100]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({
          color: r === 50 ? "#e3b469" : "#6ec4db",
          transparent: true,
          opacity: r === 50 ? 0.3 : 0.14,
        }),
      );
      this.darkForestGroup.add(line);
    }

    // Expanding Earth Radio Broadcast Sphere (r = radioYear - 1936 light-years) + crisp equatorial ring
    this.radioSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(...kelvinToLinearRgb(9200)) },
          uOpacity: { value: 0.58 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.darkForestGroup.add(this.radioSphereMesh);

    this.radioEquatorRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.007, 8, 128),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.42,
      }),
    );
    this.radioEquatorRing.rotation.x = Math.PI / 2;
    this.darkForestGroup.add(this.radioEquatorRing);
  }

  private syncDarkForestLandmarks(landmarks: LandmarkStar[]): void {
    if (this.landmarksBuilt || landmarks.length === 0) return;
    this.landmarksBuilt = true;
    const stemVerts: number[] = [];

    for (const lm of landmarks) {
      const [r, g, b] = kelvinToLinearRgb(lm.tempK);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(lm.fictionalMarker ? 0.46 : 0.38, 18, 12),
        new THREE.MeshBasicMaterial({
          color: lm.fictionalMarker ? "#e3b469" : new THREE.Color(r, g, b),
        }),
      );
      mesh.position.set(lm.position[0], lm.position[1], lm.position[2]);
      mesh.userData = { landmarkId: lm.id };
      if (!lm.fictionalMarker) {
        mesh.add(this.createCoronaSprite(lm.tempK, 2.6, 0.52));
      }
      this.darkForestGroup.add(mesh);
      this.landmarkMarkers.set(lm.id, mesh);

      if (lm.highlight) {
        stemVerts.push(
          lm.position[0],
          lm.position[1],
          lm.position[2],
          lm.position[0],
          0,
          lm.position[2],
        );
      }
    }

    if (stemVerts.length > 0) {
      const sGeo = new THREE.BufferGeometry();
      sGeo.setAttribute("position", new THREE.Float32BufferAttribute(stemVerts, 3));
      this.landmarkStems = new THREE.LineSegments(
        sGeo,
        new THREE.LineBasicMaterial({
          color: "#6ec4db",
          transparent: true,
          opacity: 0.25,
        }),
      );
      this.darkForestGroup.add(this.landmarkStems);
    }
  }

  private buildGeometryAct(): void {
    // Polar azimuthal mesh (40 radial rings x 64 angular segments) that folds seamlessly into closed S^2 at K = +1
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
        const u = ia / angSegs;
        uvs[vIdx * 2] = u;
        uvs[vIdx * 2 + 1] = rNorm;
        vIdx++;
      }
    }
    const stride = angSegs + 1;
    for (let ir = 0; ir < radSegs; ir++) {
      for (let ia = 0; ia < angSegs; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        indices.push(a, b, d, b, c, d);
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
        uCurvatureK: { value: 0 },
        uGwActive: { value: 0 },
      },
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.curvatureMesh = new THREE.Mesh(geo, this.curvatureMat);
    this.curvatureMesh.frustumCulled = false;
    this.geometryGroup.add(this.curvatureMesh);

    const triBuf = new Float32Array(256 * 3);
    const triGeo = new THREE.BufferGeometry();
    triGeo.setAttribute("position", new THREE.BufferAttribute(triBuf, 3));
    triGeo.setDrawRange(0, 0);
    this.geodesicTriangleLine = new THREE.Line(
      triGeo,
      new THREE.LineBasicMaterial({ color: "#e3b469" }),
    );
    this.geodesicTriangleLine.frustumCulled = false;
    this.geometryGroup.add(this.geodesicTriangleLine);

    const pinMat = new THREE.MeshBasicMaterial({ color: "#f3c778" });
    for (let p = 0; p < 3; p++) {
      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), pinMat);
      this.curvaturePins.push(pin);
      this.geodesicTriangleLine.add(pin);
    }

    const ringCount = 48;
    const pts = new Float32Array(ringCount * 3);
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    this.gwRingPoints = new THREE.Points(
      ringGeo,
      new THREE.PointsMaterial({
        color: "#6ec4db",
        map: this.coronaTex,
        size: 0.16,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.gwRingPoints.visible = false;
    this.geometryGroup.add(this.gwRingPoints);

    const bhMat = new THREE.MeshBasicMaterial({ color: "#000000" });
    const rimMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.75, 1.15, 0.42),
    });
    for (const side of [-1, 1]) {
      const bh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), bhMat);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.175, 0.012, 10, 48),
        rimMat,
      );
      ring.rotation.x = Math.PI / 2;
      bh.add(ring);
      bh.position.x = side * 0.42;
      this.gwBinaryGroup.add(bh);
    }
    this.gwBinaryGroup.position.y = 0.45;
    this.gwBinaryGroup.visible = false;
    this.geometryGroup.add(this.gwBinaryGroup);
  }

  private mapPolarCurvature(
    rNorm: number,
    az: number,
    K: number,
    out: THREE.Vector3,
    surfaceLift = 0,
  ): THREE.Vector3 {
    const flatRadius = 2.05;
    if (K > 1e-4) {
      // Smooth family of spherical caps closing at K = +1 into exact closed sphere S^2 (R = 1.42)
      const rClosed = THREE.MathUtils.lerp(flatRadius / Math.PI, 1.42, K);
      const rCap = rClosed / K;
      const theta = K * Math.PI * rNorm;
      const rho = rCap * Math.sin(theta);
      const y = rCap * (Math.cos(theta) - 1) + K * rClosed;
      const x = rho * Math.cos(az);
      const z = rho * Math.sin(az);
      out.set(x, y, z);
      if (surfaceLift > 0) {
        const len = Math.max(1e-5, Math.hypot(x, y - (K * rClosed - rCap), z));
        out.x += (x / len) * surfaceLift;
        out.y += ((y - (K * rClosed - rCap)) / len) * surfaceLift;
        out.z += (z / len) * surfaceLift;
      }
      return out;
    }
    const px = flatRadius * rNorm * Math.cos(az);
    const pz = flatRadius * rNorm * Math.sin(az);
    const py = (-K) * 0.32 * (px * px - pz * pz) + surfaceLift;
    return out.set(px, py, pz);
  }

  private mapDiskPointToCurvatureSurface(
    x: number,
    y: number,
    K: number,
    out = new THREE.Vector3(),
  ): THREE.Vector3 {
    const rNorm = Math.min(0.95, Math.hypot(x, y));
    const az = Math.atan2(y, x);
    return this.mapPolarCurvature(rNorm, az, K, out, 0.028);
  }

  private updateCurvatureGeometry(K: number, scale: number, elapsed: number, gwActive: boolean): void {
    const key = `${K.toFixed(2)}:${scale.toFixed(2)}:${gwActive ? 1 : 0}`;
    const geo = this.curvatureMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const radSegs = CURVATURE_RAD_SEGS;
    const angSegs = CURVATURE_ANG_SEGS;

    this.curvatureMat.uniforms.uCurvatureK.value = K;
    this.curvatureMat.uniforms.uGwActive.value = gwActive ? 1.0 : 0.0;

    if (gwActive || key !== this.lastCurvKey) {
      this.lastCurvKey = key;
      let idx = 0;
      for (let ir = 0; ir <= radSegs; ir++) {
        const rNorm = ir / radSegs;
        for (let ia = 0; ia <= angSegs; ia++) {
          const az = (ia / angSegs) * Math.PI * 2;
          if (gwActive) {
            const px = 2.05 * rNorm * Math.cos(az);
            const pz = 2.05 * rNorm * Math.sin(az);
            const r = Math.hypot(px, pz);
            const ripple =
              (0.22 * Math.cos(2 * az) * Math.sin(r * 5.2 - elapsed * 6.0)) /
              (1 + r * 0.45);
            pos.setXYZ(idx, px, ripple, pz);
          } else {
            this.mapPolarCurvature(rNorm, az, K, this.tmpCurvVec, 0);
            pos.setXYZ(idx, this.tmpCurvVec.x, this.tmpCurvVec.y, this.tmpCurvVec.z);
          }
          idx++;
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();

      // Update geodesic triangle buffer & corner vertex pins only when not in GW mode
      if (!gwActive) {
        const kind = K > 0.25 ? "sphere" : K < -0.25 ? "hyperbolic" : "flat";
        const tri = createTriangle(kind, scale);
        const lineGeo = this.geodesicTriangleLine.geometry;
        const lineAttr = lineGeo.getAttribute("position") as THREE.BufferAttribute;
        let count = 0;
        let firstX = 0;
        let firstY = 0;
        let hasFirst = false;
        for (const edge of tri.paths) {
          for (const p of edge) {
            if (count >= lineAttr.count - 1) break;
            if (!hasFirst) {
              firstX = p.x;
              firstY = p.y;
              hasFirst = true;
            }
            this.mapDiskPointToCurvatureSurface(p.x, p.y, K, this.tmpCurvVec);
            lineAttr.setXYZ(count++, this.tmpCurvVec.x, this.tmpCurvVec.y, this.tmpCurvVec.z);
          }
        }
        if (hasFirst && count < lineAttr.count) {
          this.mapDiskPointToCurvatureSurface(firstX, firstY, K, this.tmpCurvVec);
          lineAttr.setXYZ(count++, this.tmpCurvVec.x, this.tmpCurvVec.y, this.tmpCurvVec.z);
        }
        lineAttr.needsUpdate = true;
        lineGeo.setDrawRange(0, count);

        for (let c = 0; c < 3; c++) {
          const edgeStart = tri.paths[c]?.[0];
          if (edgeStart && this.curvaturePins[c]) {
            this.mapDiskPointToCurvatureSurface(edgeStart.x, edgeStart.y, K, this.tmpCurvVec);
            this.curvaturePins[c].position.copy(this.tmpCurvVec);
          }
        }
      }
    }
  }

  private buildDimensionsAct(): void {
    // 1) 4D Hyperslice group: w-colored Tesseract + Nested 4D Vault
    const edgeVerts = new Float32Array(TESSERACT_EDGES.length * 2 * 3);
    const edgeCols = new Float32Array(TESSERACT_EDGES.length * 2 * 3);
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute("position", new THREE.BufferAttribute(edgeVerts, 3));
    tGeo.setAttribute("color", new THREE.BufferAttribute(edgeCols, 3));
    this.tesseractLines = new THREE.LineSegments(
      tGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.84,
      }),
    );
    this.slice4DGroup.add(this.tesseractLines);

    this.tesseractBeads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.032, 12, 10),
      new THREE.MeshBasicMaterial({ color: "#ffffff" }),
      16,
    );
    this.slice4DGroup.add(this.tesseractBeads);

    this.vaultOuterShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 24),
      new THREE.MeshStandardMaterial({
        color: "#33587a",
        transparent: true,
        opacity: 0.22,
        roughness: 0.35,
        metalness: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.slice4DGroup.add(this.vaultOuterShell);

    this.vaultSliceRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({ color: "#e3b469" }),
    );
    this.vaultSliceRing.rotation.x = Math.PI / 2;
    this.slice4DGroup.add(this.vaultSliceRing);

    // Book III 4D "Ring / Tomb" crystalline artifact: nested counter-rotating meridian rings + Fresnel core
    this.vaultCore = new THREE.Group();
    const ringMat = new THREE.MeshStandardMaterial({
      color: "#d9a650",
      normalMap: this.metalNormalTex,
      roughness: 0.26,
      metalness: 0.85,
      envMap: this.envMap,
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
        new THREE.ShaderMaterial({
          vertexShader: WAVE_SHELL_VERTEX,
          fragmentShader: WAVE_SHELL_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color(0.55, 1.25, 1.65) },
            uOpacity: { value: 0.85 },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    this.slice4DGroup.add(this.vaultCore);

    // 2) 2D Projection Collapse group with real NASA / procedural planet maps
    this.flatSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 32, 20),
      this.createStarMaterial(5778),
    );
    this.flatten2DGroup.add(this.flatSunMesh);

    const flatLoader = new THREE.TextureLoader();
    const earthCloudTex = createEarthCloudsTexture(this.maxAnisotropy);
    const spec = [
      { r: 1.05, size: 0.12, color: "#b8b0a3", texFile: null, speed: 1.8, incl: 0.28, phase: 0.2 },
      { r: 1.55, size: 0.16, color: "#62a7e8", texFile: "earth.png", speed: 1.15, incl: -0.22, phase: 1.4 },
      { r: 2.15, size: 0.14, color: "#da7956", texFile: "mars.jpg", speed: 0.78, incl: 0.34, phase: 2.7 },
      { r: 2.85, size: 0.28, color: "#d6b592", texFile: "jupiter.jpg", speed: 0.45, incl: -0.18, phase: 4.1 },
      { r: 3.55, size: 0.23, color: "#edce8f", texFile: "saturn.jpg", speed: 0.29, incl: 0.25, phase: 5.2 },
    ];
    for (let i = 0; i < spec.length; i++) {
      const s = spec[i];
      const map = s.texFile
        ? flatLoader.load(`./textures/${s.texFile}`)
        : createMercuryTexture(this.maxAnisotropy);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = this.maxAnisotropy;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(s.size, 28, 18),
        new THREE.MeshStandardMaterial({ map, roughness: 0.78, metalness: 0.05 }),
      );
      if (i === 1) {
        mesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(s.size * 1.03, 22, 14),
            new THREE.MeshStandardMaterial({ map: earthCloudTex, transparent: true, depthWrite: false }),
          ),
        );
      }
      if (i === 4) {
        const sRing = new THREE.Mesh(
          new THREE.RingGeometry(s.size * 1.4, s.size * 2.25, 48),
          new THREE.MeshStandardMaterial({
            map: this.saturnRingTex,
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
        new THREE.LineBasicMaterial({
          color: s.color,
          transparent: true,
          opacity: 0.45,
        }),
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
      uniforms: {
        uProgress: { value: 0.5 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flattenPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(8.8, 8.8, 1, 1),
      this.flattenPlaneMat,
    );
    this.flattenPlane.rotation.x = -Math.PI / 2;
    this.flattenPlane.position.y = -0.03;
    this.flatten2DGroup.add(this.flattenPlane);

    this.dimensionsGroup.add(this.slice4DGroup, this.flatten2DGroup);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.pointerDownTime = performance.now();
    this.pointerDownButton = e.button;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.pointerDownButton !== 0) return;
    const moved = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    const heldMs = performance.now() - this.pointerDownTime;
    if (moved > 6 || heldMs > 340) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const state = useObservatoryStore.getState();
    let hit3DTarget = false;

    if (state.act === "red-coast" && this.solarScene) {
      const hits = this.raycaster.intersectObjects(
        this.solarScene.getRaycastTargets(),
        true,
      );
      const bodyId = hits[0]?.object.userData?.bodyId as string | undefined;
      if (bodyId && this.solarScene.getTargetWorldPosition(bodyId, this.tmpVec2)) {
        hit3DTarget = true;
        state.patch({ selectedSolarBody: bodyId });
        this.flyToSolarBody(bodyId, state.solarPhysicalScale);
      }
    } else if (state.act === "dark-forest") {
      const targets = Array.from(this.landmarkMarkers.values());
      const hits = this.raycaster.intersectObjects(targets, false);
      const lmId = hits[0]?.object.userData?.landmarkId as string | undefined;
      if (lmId) {
        hit3DTarget = true;
        state.patch({ selectedLandmarkId: lmId });
        this.flyToPoint(hits[0].object.position, 14.0);
      }
    }

    // Quick click on empty 3D space collapses the theory card across ALL 10 acts
    if (
      !hit3DTarget &&
      !state.hudCollapsed &&
      !state.presentationMode &&
      !state.sagaMapOpen
    ) {
      state.patch({ hudCollapsed: true });
    }
  };

  private flyToPoint(worldPos: THREE.Vector3, offsetDist: number): void {
    this.flyToSolarBodyId = null;
    this.targetCamLook.copy(worldPos);
    const dir = this.camera.position.clone().sub(worldPos);
    if (dir.lengthSq() < 0.01) dir.set(0.4, 0.35, 0.85);
    dir.normalize().multiplyScalar(offsetDist);
    this.targetCamPos.copy(worldPos).add(dir);
    this.transitioningCamera = true;
  }

  private flyToSolarBody(bodyId: string, physical: boolean): void {
    if (
      !this.solarScene ||
      !this.solarScene.getTargetWorldPosition(bodyId, this.tmpVec2)
    ) {
      return;
    }
    const offsetDist = this.solarScene.getTargetFlyDistance(bodyId, physical);
    const sunDir = this.tmpVec2.clone().negate();
    if (sunDir.lengthSq() < 0.01) {
      sunDir.set(0.4, 0.35, 0.85);
    }
    sunDir.normalize();

    const side = new THREE.Vector3(-sunDir.z, 0, sunDir.x);
    if (side.lengthSq() < 1e-4) {
      side.set(1, 0, 0);
    } else {
      side.normalize();
    }
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();

    if (bodyId === "bunker-jupiter" || bodyId === "halo-city") {
      dir
        .copy(side)
        .multiplyScalar(0.82)
        .addScaledVector(up, 0.34)
        .addScaledVector(sunDir, -0.42);
    } else if (bodyId === "pluto" || bodyId === "pluto-vault") {
      dir
        .copy(sunDir)
        .multiplyScalar(0.65)
        .addScaledVector(side, 0.55)
        .addScaledVector(up, 0.45);
    } else {
      dir
        .copy(sunDir)
        .multiplyScalar(0.55)
        .addScaledVector(side, 0.58)
        .addScaledVector(up, 0.45);
    }
    dir.normalize();

    this.flyToSolarBodyId = bodyId;
    this.flyToOffsetDir.copy(dir);
    this.flyToOffsetDist = offsetDist;
    this.targetCamLook.copy(this.tmpVec2);
    this.targetCamPos.copy(this.tmpVec2).addScaledVector(dir, offsetDist);
    this.transitioningCamera = true;
  }

  private onVisibilityChange = (): void => {
    if (!document.hidden) {
      // Avoid large delta jump when tab returns to foreground
      this.clock.getDelta();
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.clock.getDelta();
  };

  private ensureActBuilt(act: ActId): void {
    if (this.builtActs.has(act)) return;
    this.builtActs.add(act);

    if (act === "red-coast") {
      this.buildSolarAct();
    } else if (act === "three-suns") {
      this.buildTripleAct();
    } else if (act === "surface-sky") {
      this.buildSurfaceAct();
    } else if (act === "droplet-qcd") {
      this.dropletScene = new DropletQCDScene(
        this.envMap,
        this.coronaTex,
        this.metalNormalTex,
      );
      this.scene.add(this.dropletScene.group);
    } else if (act === "dark-forest") {
      this.buildDarkForestAct();
    } else if (act === "photoid-time") {
      this.photoidScene = new PhotoidTimeScene(
        this.createStarMaterial(5778),
        this.createCoronaSprite(5778, 3.6),
        this.coronaTex,
      );
      this.scene.add(this.photoidScene.group);
    } else if (act === "geometry-cosmos") {
      this.buildGeometryAct();
      this.warpOverlay = new WarpMetricOverlay(this.metalNormalTex, this.envMap);
      this.warpOverlay.group.visible = false;
      this.geometryGroup.add(this.warpOverlay.group);
    } else if (act === "dimensions") {
      this.buildDimensionsAct();
    } else if (act === "pocket-universe") {
      this.pocketScene = new PocketUniverseScene(this.coronaTex);
      this.scene.add(this.pocketScene.group);
    } else if (act === "redemption-time") {
      this.redemptionScene = new RedemptionCCCScene();
      this.scene.add(this.redemptionScene.group);
    }
  }

  private applyActVisibility(act: ActId, instantCamera = false): void {
    this.ensureActBuilt(act);

    this.solarGroup.visible = act === "red-coast";
    this.tripleGroup.visible = act === "three-suns";
    this.surfaceGroup.visible = act === "surface-sky";
    if (this.dropletScene) this.dropletScene.group.visible = act === "droplet-qcd";
    this.darkForestGroup.visible = act === "dark-forest";
    if (this.photoidScene) this.photoidScene.group.visible = act === "photoid-time";
    this.geometryGroup.visible = act === "geometry-cosmos";
    this.dimensionsGroup.visible = act === "dimensions";
    if (this.pocketScene) this.pocketScene.group.visible = act === "pocket-universe";
    if (this.redemptionScene)
      this.redemptionScene.group.visible = act === "redemption-time";

    if (this.ambientStars) {
      this.ambientStars.visible = act !== "dark-forest" && act !== "surface-sky";
    }
    if (this.milkyWayDome) {
      this.milkyWayDome.visible = act !== "surface-sky";
    }
    if (this.bloomPass) {
      this.bloomPass.strength = act === "surface-sky" ? 0.22 : 0.28;
    }

    // Attenuate studio directional keyLight in self-lit astronomical acts so real stars govern shading
    const isSelfLit =
      act === "red-coast" || act === "three-suns" || act === "surface-sky";
    this.keyLight.intensity = isSelfLit ? 0.0 : 1.35;
    this.ambientLight.intensity =
      act === "surface-sky" ? 0.16 : isSelfLit ? 0.24 : 0.48;
    this.scene.fog = act === "surface-sky" ? this.surfaceFog : null;

    if (act === "surface-sky") {
      this.surfaceYawInitialized = false;
    }

    // Per-act tight frustum planes & FOV maximize sky visibility + 24-bit Z-buffer precision
    this.camera.fov = act === "surface-sky" ? 58 : 44;
    if (act === "dark-forest") {
      this.camera.near = 0.5;
      this.camera.far = 3000;
    } else if (act === "surface-sky") {
      this.camera.near = 0.1;
      this.camera.far = 420;
    } else {
      this.camera.near = 0.1;
      this.camera.far = 1400;
    }
    this.camera.updateProjectionMatrix();

    const preset = CAMERA_PRESETS[act];
    this.flyToSolarBodyId = null;
    this.targetCamPos.set(...preset.pos);
    this.targetCamLook.set(...preset.target);
    if (instantCamera) {
      this.camera.position.copy(this.targetCamPos);
      this.controls.target.copy(this.targetCamLook);
      this.controls.update();
      this.transitioningCamera = false;
    } else {
      this.transitioningCamera = true;
    }

    // In OrbitControls: polar = 0 looks straight down, pi/2 is level, pi looks straight up to zenith
    this.controls.enablePan = act !== "surface-sky";
    this.controls.minPolarAngle =
      act === "surface-sky" ? Math.PI * 0.42 : 0.05;
    this.controls.maxPolarAngle = Math.PI * 0.96;
    this.controls.minDistance =
      act === "surface-sky"
        ? 0.12
        : act === "red-coast"
          ? 0.22
          : 0.6;
    this.controls.maxDistance =
      act === "dark-forest" ? 360 : act === "surface-sky" ? 1.2 : 85;
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(dpr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(dpr);
    this.composer?.setSize(w, h);
    this.bloomPass?.setSize(w, h);

    if (this.ambientStars) {
      (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value =
        dpr;
    }
    if (this.gaiaField) {
      (this.gaiaField.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value =
        dpr;
    }
  };

  private projectToScreen(pos: THREE.Vector3): {
    x: number;
    y: number;
    visible: boolean;
  } {
    this.tmpVec.copy(pos).project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (this.tmpVec.x * 0.5 + 0.5) * w,
      y: (-this.tmpVec.y * 0.5 + 0.5) * h,
      visible:
        this.tmpVec.z > -1 &&
        this.tmpVec.z < 1 &&
        this.tmpVec.x > -0.98 &&
        this.tmpVec.x < 0.98 &&
        this.tmpVec.y > -0.98 &&
        this.tmpVec.y < 0.98,
    };
  }

  private evaluatePotentialY(
    x: number,
    z: number,
    bodies: readonly { mass: number; pos: [number, number, number] }[],
    comX = 0,
    comY = 0,
    comZ = 0,
  ): number {
    const yRef = -0.35;
    let phi = 0;
    for (let i = 0; i < 3; i++) {
      const b = bodies[i];
      if (!b || b.mass <= 0) continue;
      const dx = x - (b.pos[0] - comX);
      const dz = z - (b.pos[2] - comZ);
      const dy = b.pos[1] - comY - yRef;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.35 + 0.24);
      phi -= b.mass / d;
    }
    return Math.max(-2.35, phi * 0.62);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    if (document.hidden || this.contextLost) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const camDt = Math.min(rawDt, 0.35);
    const elapsed = this.clock.elapsedTime;
    const state = useObservatoryStore.getState();

    for (const sh of this.starShaders) {
      sh.uniforms.uTime.value = elapsed;
    }

    if (state.act !== this.lastAct) {
      this.lastAct = state.act;
      this.applyActVisibility(state.act, false);
    }
    if (state.cameraResetCounter !== this.lastCamReset) {
      this.lastCamReset = state.cameraResetCounter;
      this.applyActVisibility(state.act, false);
    }
    if (state.flyToCounter !== this.lastFlyTo) {
      this.lastFlyTo = state.flyToCounter;
      if (
        state.act === "red-coast" &&
        this.solarScene &&
        this.solarScene.getTargetWorldPosition(state.selectedSolarBody, this.tmpVec2)
      ) {
        this.flyToSolarBody(
          state.selectedSolarBody,
          state.solarPhysicalScale,
        );
      } else if (state.act === "dark-forest") {
        const m = this.landmarkMarkers.get(state.selectedLandmarkId);
        if (m) this.flyToPoint(m.position, 14.0);
      }
    }

    if (this.transitioningCamera) {
      if (
        this.flyToSolarBodyId &&
        state.act === "red-coast" &&
        this.solarScene &&
        this.solarScene.getTargetWorldPosition(this.flyToSolarBodyId, this.tmpVec2)
      ) {
        this.targetCamLook.copy(this.tmpVec2);
        this.targetCamPos
          .copy(this.tmpVec2)
          .addScaledVector(this.flyToOffsetDir, this.flyToOffsetDist);
      }
      const alpha = 1 - Math.exp(-camDt * 6.5);
      this.camera.position.lerp(this.targetCamPos, alpha);
      this.controls.target.lerp(this.targetCamLook, alpha);
      if (
        this.camera.position.distanceTo(this.targetCamPos) < 0.04 &&
        this.controls.target.distanceTo(this.targetCamLook) < 0.04
      ) {
        this.transitioningCamera = false;
        this.flyToSolarBodyId = null;
      }
    }
    this.controls.update();

    const labels: ScreenLabel[] = [];

    // --- ACT 1: SOLAR SYSTEM & RED COAST ---
    if (state.act === "red-coast" && this.solarScene) {
      // Detect external slider scrub cleanly while keeping local 60fps progress without spamming Zustand
      if (Math.abs(state.solarYears - this.lastSolarStoreYears) > 0.02) {
        this.localSolarYears = state.solarYears;
        this.lastSolarStoreYears = state.solarYears;
      }
      if (Math.abs(state.lightPulseHours - this.lastSolarStorePulse) > 0.05) {
        this.localLightPulseHours = state.lightPulseHours;
        this.lastSolarStorePulse = state.lightPulseHours;
      }

      if (state.solarPlaying) {
        this.localSolarYears =
          (this.localSolarYears + dt * state.solarSpeed) % 100;
        if (state.lightPulseActive) {
          this.localLightPulseHours =
            (this.localLightPulseHours + dt * 2.2) % 26;
        }
        const nowMs = performance.now();
        if (nowMs - this.lastSolarStoreSyncMs > 90) {
          this.lastSolarStoreSyncMs = nowMs;
          this.lastSolarStoreYears = this.localSolarYears;
          this.lastSolarStorePulse = this.localLightPulseHours;
          useObservatoryStore.setState({
            solarYears: this.localSolarYears,
            lightPulseHours: this.localLightPulseHours,
          });
        }
      }

      this.solarScene.update(
        dt,
        elapsed,
        this.localSolarYears,
        state.solarPhysicalScale,
        state.lightPulseActive,
        this.localLightPulseHours,
        state.spacecraft,
        state.orbitals,
        state.solarEra,
        state.locale,
        state.selectedSolarBody,
        (v) => this.projectToScreen(v),
        labels,
      );
    }

    // --- ACT 2: THREE SUNS 3D N-BODY ---
    if (state.act === "three-suns") {
      const timeJumped =
        state.sim.time < this.lastTripleSimTime ||
        Math.abs(state.sim.time - this.lastTripleSimTime) > 0.6;
      if (
        state.triplePreset !== this.lastTriplePreset ||
        state.perturbationVx !== this.lastTriplePerturbation ||
        timeJumped
      ) {
        this.lastTriplePreset = state.triplePreset;
        this.lastTriplePerturbation = state.perturbationVx;
        this.resetTripleTrails();
      }
      const advanced = state.sim.time > this.lastTripleSimTime + 1e-6;
      this.lastTripleSimTime = state.sim.time;

      const bodies = state.sim.bodies;
      const ghosts = state.sim.ghostBodies;
      // Render in instantaneous 3-star barycenter frame so chaos/kicks NEVER drift off the potential grid
      let mSum = 0;
      let comX = 0;
      let comY = 0;
      let comZ = 0;
      for (const b of bodies) {
        if (b.mass <= 0) continue;
        mSum += b.mass;
        comX += b.mass * b.pos[0];
        comY += b.mass * b.pos[1];
        comZ += b.mass * b.pos[2];
      }
      if (mSum > 0) {
        comX /= mSum;
        comY /= mSum;
        comZ /= mSum;
      }

      const stemAttr = this.potentialDropStems.geometry.getAttribute(
        "position",
      ) as THREE.BufferAttribute;
      const stemColAttr = this.potentialDropStems.geometry.getAttribute(
        "color",
      ) as THREE.BufferAttribute;

      for (let i = 0; i < Math.min(bodies.length, this.tripleMeshes.length); i++) {
        const b = bodies[i];
        const rx = b.pos[0] - comX;
        const ry = b.pos[1] - comY;
        const rz = b.pos[2] - comZ;
        const mesh = this.tripleMeshes[i];
        mesh.position.set(rx, ry, rz);
        mesh.scale.setScalar(b.visualRadius);

        const [lr, lg, lb] =
          b.kind === "star" ? kelvinToLinearRgb(b.tempK) : [0.3, 0.72, 0.9];

        if (b.kind === "star") {
          if (mesh.material instanceof THREE.ShaderMaterial) {
            (mesh.material.uniforms.uColor.value as THREE.Color).setRGB(lr, lg, lb);
          }
          const corona = this.tripleCoronas[i];
          if (corona) {
            (corona.material as THREE.SpriteMaterial).color.setRGB(lr, lg, lb);
          }
          const ptLight = this.tripleLights[i];
          if (ptLight) {
            ptLight.color.setRGB(lr, lg, lb);
          }
        }
        (this.tripleTrails[i].line.material as THREE.LineBasicMaterial).color.setRGB(
          lr,
          lg,
          lb,
        );

        if (advanced) {
          this.appendTrailPoint(
            this.tripleTrails[i],
            rx,
            ry,
            rz,
            lr,
            lg,
            lb,
          );
        }

        // Fixed Velocity Vectors checkbox: obeys state.showVectors strictly, starts cleanly outside radius
        const arrow = this.velocityArrows[i];
        arrow.visible = state.showVectors;
        if (arrow.visible) {
          const speed = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
          if (speed > 1e-4) {
            this.tmpVec2.set(b.vel[0], b.vel[1], b.vel[2]).normalize();
            arrow.position.set(
              rx + this.tmpVec2.x * (b.visualRadius + 0.04),
              ry + this.tmpVec2.y * (b.visualRadius + 0.04),
              rz + this.tmpVec2.z * (b.visualRadius + 0.04),
            );
            arrow.setDirection(this.tmpVec2);
            arrow.setLength(Math.min(1.65, speed * 0.75), 0.16, 0.08);
          }
        }

        const gMesh = this.tripleGhostMeshes[i];
        const gTrail = this.tripleGhostTrails[i];
        if (ghosts && ghosts[i] && state.perturbationVx > 0) {
          const grx = ghosts[i].pos[0] - comX;
          const gry = ghosts[i].pos[1] - comY;
          const grz = ghosts[i].pos[2] - comZ;
          gMesh.visible = true;
          gTrail.line.visible = true;
          gMesh.scale.setScalar(b.visualRadius);
          gMesh.position.set(grx, gry, grz);
          if (advanced) {
            this.appendTrailPoint(gTrail, grx, gry, grz);
          }
        } else {
          gMesh.visible = false;
          gTrail.line.visible = false;
        }

        // Update correlated potential drop-stems & footprint rings directly beneath every 3D body
        const wellWorldY =
          this.potentialMesh.position.y +
          this.evaluatePotentialY(rx, rz, bodies, comX, comY, comZ);
        stemAttr.setXYZ(2 * i, rx, ry, rz);
        stemAttr.setXYZ(2 * i + 1, rx, wellWorldY, rz);
        stemColAttr.setXYZ(2 * i, lr, lg, lb);
        stemColAttr.setXYZ(2 * i + 1, lr * 0.85, lg * 0.85, lb * 0.85);

        const fp = this.potentialFootprints[i];
        if (fp) {
          fp.visible = state.showPotentialGrid;
          fp.position.set(rx, wellWorldY + 0.025, rz);
          (fp.material as THREE.MeshBasicMaterial).color.setRGB(lr, lg, lb);
        }
      }

      stemAttr.needsUpdate = true;
      stemColAttr.needsUpdate = true;
      this.potentialDropStems.visible = state.showPotentialGrid;

      this.potentialMesh.visible = state.showPotentialGrid;
      if (state.showPotentialGrid) {
        // Potential surface vertex displacement & analytic normals run 100% on GPU via uWellStars
        const potMat = this.potentialMesh.material as THREE.ShaderMaterial;
        const uStars = potMat.uniforms.uWellStars.value as THREE.Vector4[];
        for (let i = 0; i < 3; i++) {
          const b = bodies[i];
          if (b && b.kind === "star") {
            uStars[i].set(
              b.pos[0] - comX,
              b.pos[1] - comY,
              b.pos[2] - comZ,
              b.mass,
            );
          } else {
            uStars[i].set(0, 0, 0, 0);
          }
        }
      }
    }

    // --- ACT 3: PLANETARY SURFACE SKY (True smooth sky + 3 directional sun lights) ---
    if (state.act === "surface-sky") {
      const sky = state.sim.sky;
      const tempNorm = Math.max(
        0,
        Math.min(1, (sky.equilibriumTempK - 165) / 210),
      );
      this.skyDomeMat.uniforms.uTempNorm.value = tempNorm;

      // On first entry into surface-sky or preset change, center azimuth on mean direction of suns ONCE
      // so all visible suns start framed right over the monument and ridges
      if (!this.surfaceYawInitialized || this.surfaceLastPreset !== state.triplePreset) {
        this.surfaceLastPreset = state.triplePreset;
        this.surfaceYawInitialized = true;
        let sumSin = 0;
        let sumCos = 0;
        let countAbove = 0;
        for (const s of sky.stars) {
          if (s.altitudeDeg > -5) {
            const r = THREE.MathUtils.degToRad(s.azimuthDeg);
            sumSin += Math.sin(r);
            sumCos += Math.cos(r);
            countAbove++;
          }
        }
        if (countAbove > 0 && Math.hypot(sumSin, sumCos) > 1e-4) {
          this.surfaceYawOffsetRad = Math.atan2(sumSin, sumCos);
        } else {
          let best = sky.stars[0];
          for (const s of sky.stars) {
            if (s.altitudeDeg > (best?.altitudeDeg ?? -90)) best = s;
          }
          this.surfaceYawOffsetRad = best
            ? THREE.MathUtils.degToRad(best.azimuthDeg)
            : 0;
        }
        // Initialize smooth vectors immediately on entry so there is no sweep from stale preset
        for (let i = 0; i < 3; i++) {
          const s = sky.stars[i];
          if (!s) continue;
          const alt = THREE.MathUtils.degToRad(s.altitudeDeg);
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

      let daylightAccum = 0;
      let dominantSunIdx = 0;
      let dominantWeight = -1;
      const dirAlpha = 1 - Math.exp(-dt * 9.0);

      for (let i = 0; i < 3; i++) {
        const s = sky.stars[i];
        const mesh = this.surfaceStarMeshes[i];
        const corona = this.surfaceStarCoronas[i];
        const dLight = this.surfaceSunLights[i];
        if (!s || !mesh) continue;

        const alt = THREE.MathUtils.degToRad(s.altitudeDeg);
        const az = THREE.MathUtils.degToRad(s.azimuthDeg) - this.surfaceYawOffsetRad;
        this.tmpVec
          .set(
            Math.cos(alt) * Math.sin(az),
            Math.sin(alt),
            -Math.cos(alt) * Math.cos(az),
          )
          .normalize();
        this.smoothSkyDirs[i].lerp(this.tmpVec, dirAlpha).normalize();
        const dir = this.smoothSkyDirs[i];

        dirs[i].copy(dir);
        const [lr, lg, lb] = kelvinToLinearRgb(s.tempK);
        cols[i].setRGB(lr, lg, lb);
        fluxes[i] = s.flux;

        const elev = Math.max(0, dir.y);
        const w = elev * Math.min(2.2, s.flux + 0.15);
        daylightAccum += w;
        if (w > dominantWeight) {
          dominantWeight = w;
          dominantSunIdx = i;
        }

        const domeR = 78;
        mesh.position.set(dir.x * domeR, dir.y * domeR, dir.z * domeR);
        const clampedDeg = THREE.MathUtils.clamp(s.angularRadiusDeg * 1.15, 1.1, 4.6);
        const discR = domeR * Math.sin(THREE.MathUtils.degToRad(clampedDeg));
        mesh.scale.setScalar(discR);
        const horizonFade = THREE.MathUtils.smoothstep(dir.y, -0.04, 0.08);
        mesh.visible = horizonFade > 0.01;
        if (mesh.material instanceof THREE.ShaderMaterial) {
          (mesh.material.uniforms.uColor.value as THREE.Color).setRGB(lr, lg, lb);
        }
        if (corona) {
          (corona.material as THREE.SpriteMaterial).color.setRGB(lr, lg, lb);
          (corona.material as THREE.SpriteMaterial).opacity = 0.44 * horizonFade;
        }

        if (dLight) {
          dLight.position.set(dir.x * 45, Math.max(2, dir.y * 45), dir.z * 45);
          dLight.color.setRGB(lr, lg, lb);
          dLight.intensity =
            elev > 0.01
              ? THREE.MathUtils.clamp(0.45 + Math.sqrt(s.flux) * 1.4, 0.4, 2.8) *
                THREE.MathUtils.smoothstep(dir.y, 0.0, 0.25)
              : 0;
        }

        if (mesh.visible && dir.y > 0.03) {
          this.tmpVec2.copy(mesh.position);
          this.tmpVec2.y -= discR * 1.15;
          const scr = this.projectToScreen(this.tmpVec2);
          const sunLetter = String.fromCharCode(65 + i);
          const sunLabel =
            state.locale === "ru"
              ? `Солнце ${sunLetter}`
              : state.locale === "zh-CN"
                ? `恒星 ${sunLetter}`
                : `Sun ${sunLetter}`;
          labels.push({
            id: `sky-sun-${i}`,
            text: sunLabel,
            subtext: `${s.tempK} K`,
            x: scr.x,
            y: scr.y,
            visible: scr.visible,
            accent: i === 0,
          });
        }
      }
      for (let i = 0; i < this.surfaceSunLights.length; i++) {
        this.surfaceSunLights[i].castShadow =
          i === dominantSunIdx && this.surfaceSunLights[i].intensity > 0.06;
      }

      const daylight = THREE.MathUtils.clamp(daylightAccum * 1.1, 0.015, 1.0);
      this.skyDomeMat.uniforms.uDaylight.value = daylight;
      this.cloudDomeMat.uniforms.uTime.value = elapsed;
      this.cloudDomeMat.uniforms.uTempNorm.value = tempNorm;
      this.cloudDomeMat.uniforms.uDaylight.value = daylight;

      // Authentic day/night transition: true deep night when all 3 suns dip below the mountain horizon
      this.tmpColA.setRGB(0.055, 0.095, 0.165);
      this.tmpColB.setRGB(0.11, 0.17, 0.26);
      this.tmpColC.setRGB(0.32, 0.14, 0.065);
      if (tempNorm < 0.5) {
        this.surfaceFog.color.copy(this.tmpColA).lerp(this.tmpColB, tempNorm * 2);
      } else {
        this.surfaceFog.color
          .copy(this.tmpColB)
          .lerp(this.tmpColC, (tempNorm - 0.5) * 2);
      }
      this.surfaceFog.color.multiplyScalar(0.10 + 0.90 * daylight);
      this.surfaceHemiLight.intensity = 0.06 + 0.86 * daylight;
      this.surfaceHemiLight.color.copy(this.surfaceFog.color).lerp(this.tmpColB, 0.4);

      this.tmpColA.set("#7b9ec4");
      this.tmpColB.set("#8f9aa8");
      this.tmpColC.set("#c77858");
      this.surfaceTerrainMat.color.copy(
        tempNorm < 0.5
          ? this.tmpColA.lerp(this.tmpColB, tempNorm * 2)
          : this.tmpColB.lerp(this.tmpColC, (tempNorm - 0.5) * 2),
      );
      this.surfaceTerrainMat.roughness =
        tempNorm < 0.35 ? 0.55 + tempNorm * 0.9 : 0.88;
      this.surfaceBasinMat.opacity =
        tempNorm < 0.4 ? 0.85 : Math.max(0.15, 0.78 - (tempNorm - 0.4) * 1.1);
      this.surfaceBasinMat.color.copy(this.surfaceFog.color).lerp(this.tmpColB, 0.35);
      if (this.waterNormalTex) {
        this.waterNormalTex.offset.x = (this.waterNormalTex.offset.x + dt * 0.015) % 1;
        this.waterNormalTex.offset.y = (this.waterNormalTex.offset.y + dt * 0.01) % 1;
      }
      for (let i = 0; i < this.surfacePendulumPivots.length; i++) {
        this.surfacePendulumPivots[i].rotation.z =
          Math.sin(elapsed * 0.82 + i * 0.65) * 0.28;
      }
    }

    // --- ACT 4: STRONG FORCE, DROPLET & NUCLEAR PASTA ---
    if (state.act === "droplet-qcd" && this.dropletScene) {
      this.dropletScene.update(
        dt,
        elapsed,
        state.dropletView,
        state.pastaLogDensity,
        state.dropletBattleActive,
      );
    }

    // --- ACT 5: DARK FOREST & GAIA NEIGHBORHOOD ---
    if (state.act === "dark-forest") {
      this.syncDarkForestLandmarks(state.landmarks);
      const radioRadius = Math.max(0.5, state.radioYear - 1936);
      this.radioSphereMesh.scale.setScalar(radioRadius);
      this.radioEquatorRing.scale.setScalar(radioRadius);
      const unitLy =
        state.locale === "ru"
          ? "св. л."
          : state.locale === "zh-CN"
            ? "光年"
            : "ly";

      for (const lm of state.landmarks) {
        if (state.depth === "L1") {
          if (!L1_CORE_LANDMARK_IDS.has(lm.id) && lm.id !== state.selectedLandmarkId) {
            continue;
          }
        } else if (!lm.highlight && lm.id !== state.selectedLandmarkId) {
          continue;
        }
        this.tmpVec2.set(lm.position[0], lm.position[1] + 1.15, lm.position[2]);
        const scr = this.projectToScreen(this.tmpVec2);
        labels.push({
          id: `lm-${lm.id}`,
          text: lm.name[state.locale],
          subtext: `${lm.distLy.toFixed(1)} ${unitLy}`,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent:
            lm.id === state.selectedLandmarkId || Boolean(lm.fictionalMarker),
        });
      }
    }

    // --- ACT 6: RELATIVISTIC PHOTOID & TIME DILATION ---
    if (state.act === "photoid-time" && this.photoidScene) {
      this.photoidScene.update(
        elapsed,
        state.photoidMassExp,
        state.photoidSpeedNines,
        state.dilationRsRatio,
      );
    }

    // --- ACT 7: CURVATURE, WARP DRIVE, GW & COSMOLOGY ---
    if (state.act === "geometry-cosmos") {
      this.curvatureMesh.visible = !state.warpMode;
      this.geodesicTriangleLine.visible = !state.warpMode && !state.gwRipples;
      if (this.warpOverlay) this.warpOverlay.group.visible = state.warpMode;

      if (state.warpMode && this.warpOverlay) {
        this.warpOverlay.update(state.warpBeta, elapsed);
      } else {
        this.updateCurvatureGeometry(
          state.curvatureK,
          state.triangleScale,
          elapsed,
          state.gwRipples,
        );
        this.curvatureMesh.rotation.y += dt * 0.08;
        this.geodesicTriangleLine.rotation.y = this.curvatureMesh.rotation.y;
      }

      this.gwRingPoints.visible = state.gwRipples && !state.warpMode;
      this.gwBinaryGroup.visible = state.gwRipples && !state.warpMode;
      if (state.gwRipples && !state.warpMode) {
        this.gwBinaryGroup.rotation.y = elapsed * 2.4;
        const pts = this.gwRingPoints.geometry.attributes
          .position as THREE.BufferAttribute;
        const strain = 0.24 * Math.sin(elapsed * 4.8);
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
    }

    // --- ACT 8: 4D HYPERSLICE & 2D PROJECTION ---
    if (state.act === "dimensions") {
      this.slice4DGroup.visible = state.dimMode === "slice4d";
      this.flatten2DGroup.visible = state.dimMode === "flatten2d";

      if (state.dimMode === "slice4d") {
        const autoRot = elapsed * 0.28;
        const rot4 = this.tmpRot4;
        const proj3 = this.tmpProj3;
        for (let i = 0; i < 16; i++) {
          rot4[i] = rotate4D(
            TESSERACT_VERTS[i],
            state.rotXW + autoRot,
            state.rotYW + autoRot * 0.6,
            0.35,
          );
          proj3[i] = project4Dto3D(rot4[i], 3.3);
        }
        const posAttr = this.tesseractLines.geometry.attributes
          .position as THREE.BufferAttribute;
        const colAttr = this.tesseractLines.geometry.attributes
          .color as THREE.BufferAttribute;
        this.tmpColA.set("#4ebde0"); // negative w (far along 4th axis)
        this.tmpColB.set("#f2be6b"); // positive w (near along 4th axis)
        let k = 0;
        for (const [i, j] of TESSERACT_EDGES) {
          const wi = THREE.MathUtils.clamp((rot4[i][3] + 1.5) / 3.0, 0, 1);
          const wj = THREE.MathUtils.clamp((rot4[j][3] + 1.5) / 3.0, 0, 1);
          this.tmpColC.copy(this.tmpColA).lerp(this.tmpColB, wi);
          colAttr.setXYZ(k, this.tmpColC.r, this.tmpColC.g, this.tmpColC.b);
          posAttr.setXYZ(k++, proj3[i][0], proj3[i][1], proj3[i][2]);

          this.tmpColC.copy(this.tmpColA).lerp(this.tmpColB, wj);
          colAttr.setXYZ(k, this.tmpColC.r, this.tmpColC.g, this.tmpColC.b);
          posAttr.setXYZ(k++, proj3[j][0], proj3[j][1], proj3[j][2]);
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;

        for (let i = 0; i < 16; i++) {
          const wi = THREE.MathUtils.clamp((rot4[i][3] + 1.5) / 3.0, 0, 1);
          this.tmpColC.copy(this.tmpColA).lerp(this.tmpColB, wi);
          this.beadDummy.position.set(proj3[i][0], proj3[i][1], proj3[i][2]);
          this.beadDummy.rotation.set(0, 0, 0);
          this.beadDummy.scale.setScalar(0.85 + wi * 0.45);
          this.beadDummy.updateMatrix();
          this.tesseractBeads.setMatrixAt(i, this.beadDummy.matrix);
          this.tesseractBeads.setColorAt(i, this.tmpColC);
        }
        this.tesseractBeads.instanceMatrix.needsUpdate = true;
        if (this.tesseractBeads.instanceColor) {
          this.tesseractBeads.instanceColor.needsUpdate = true;
        }

        const sliceR = hypersphereSliceRadius(1.05, state.sliceW);
        this.vaultOuterShell.visible = sliceR > 0.02;
        this.vaultSliceRing.visible = sliceR > 0.02;
        if (sliceR > 0.02) {
          this.vaultOuterShell.scale.setScalar(sliceR);
          this.vaultSliceRing.scale.setScalar(sliceR);
        }
        this.vaultCore.rotation.y = elapsed * 0.7;
        this.vaultCore.rotation.x = elapsed * 0.45;
      } else {
        const f = state.flattenProgress;
        this.flattenPlane.position.y = -0.03;
        this.flattenPlaneMat.uniforms.uProgress.value = f;
        this.flattenPlaneMat.uniforms.uTime.value = elapsed;

        // Smoothly flatten the central Sun into a 2D luminous disk alongside the planets
        this.flatSunMesh.scale.set(
          1 + f * 0.32,
          Math.max(0.04, 1 - f * 0.96),
          1 + f * 0.32,
        );

        for (const p of this.flattenPlanets) {
          const angle = elapsed * p.speed + p.phase;
          const x = Math.cos(angle) * p.radius;
          const y3d = Math.sin(angle) * p.radius * Math.sin(p.incl);
          const z = Math.sin(angle) * p.radius * Math.cos(p.incl);
          const collapse = Math.min(
            1,
            Math.max(0, f * 1.35 - (p.radius - 1) * 0.08),
          );
          p.mesh.position.set(x, y3d * (1 - collapse), z);
          p.mesh.scale.set(
            1 + collapse * 0.35,
            Math.max(0.03, 1 - collapse * 0.96),
            1 + collapse * 0.35,
          );
          p.orbit.scale.set(1, Math.max(0.001, 1 - collapse), 1);
        }
      }
    }

    // --- ACT 9: POCKET UNIVERSE 647 & WORMHOLE ---
    if (state.act === "pocket-universe" && this.pocketScene) {
      this.pocketScene.update(
        elapsed,
        state.wormholeThroat,
        state.pocketMassWithdrawnPct,
      );
    }

    // --- ACT 10: REDEMPTION OF TIME — CALABI-YAU & PENROSE CCC ---
    if (state.act === "redemption-time" && this.redemptionScene) {
      this.redemptionScene.update(
        elapsed,
        state.cccProgress,
        state.calabiYauAlpha,
      );
      const cyScr = this.projectToScreen(this.tmpVec2.set(0, 1.38, 0));
      const aeonScr = this.projectToScreen(this.tmpVec.set(2.35, -1.1, 0));
      labels.push(
        {
          id: "ccc-cy",
          text:
            state.locale === "ru"
              ? "6 скрытых измерений (Калаби–Яу)"
              : state.locale === "zh-CN"
                ? "六个隐藏维度（卡拉比-丘）"
                : "6 Curled Dimensions (Calabi–Yau)",
          x: cyScr.x,
          y: cyScr.y,
          visible: cyScr.visible,
          accent: true,
        },
        {
          id: "ccc-aeons",
          text:
            state.locale === "ru"
              ? "Кольца циклов Вселенной (эоны)"
              : state.locale === "zh-CN"
                ? "宇宙世代循环环（CCC）"
                : "Cosmic Aeon Cycle Rings",
          x: aeonScr.x,
          y: aeonScr.y,
          visible: aeonScr.visible,
        },
      );
    }

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.onLabels(labels);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.removeEventListener(
      "webglcontextrestored",
      this.onContextRestored,
    );
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();

    this.solarScene?.dispose();
    this.dropletScene?.dispose();
    this.photoidScene?.dispose();
    this.warpOverlay?.dispose();
    this.pocketScene?.dispose();
    this.redemptionScene?.dispose();
    this.terrainPBR?.dispose();
    this.waterNormalTex?.dispose();
    this.metalNormalTex?.dispose();
    disposeObjectTree(this.scene);

    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.envRenderTarget?.dispose();
    this.coronaTex.dispose();
    this.saturnRingTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
