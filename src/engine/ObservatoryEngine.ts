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
import { SYSTEM_BODIES, systemSnapshot, systemTrails } from "../domain/systems";
import {
  useObservatoryStore,
  type ActId,
  type LandmarkStar,
  type SpacecraftEntry,
} from "../state/observatoryStore";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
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
  disposeObjectTree,
  DropletQCDScene,
  PhotoidTimeScene,
  PocketUniverseScene,
  RedemptionCCCScene,
  WarpMetricOverlay,
} from "./sagaScenes";

export interface ScreenLabel {
  id: string;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  visible: boolean;
  accent?: boolean;
}

const CAMERA_PRESETS: Record<
  ActId,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  "red-coast": { pos: [0, 8.6, 15.8], target: [0, 0, 0] },
  "three-suns": { pos: [0, 5.4, 9.8], target: [0, -0.35, 0] },
  "surface-sky": { pos: [0, 1.85, 0.25], target: [0, 2.25, -4.5] },
  "droplet-qcd": { pos: [2.4, 1.8, 4.4], target: [0, 0, 0] },
  "dark-forest": { pos: [54, 64, 168], target: [0, 0, 0] },
  "photoid-time": { pos: [0.4, 2.6, 6.4], target: [0, 0, 0] },
  "geometry-cosmos": { pos: [0, 2.9, 5.4], target: [0, 0, 0] },
  dimensions: { pos: [3.2, 2.6, 5.6], target: [0, 0, 0] },
  "pocket-universe": { pos: [5.4, 3.0, 7.4], target: [0, -0.35, 0] },
  "redemption-time": { pos: [1.2, 3.6, 8.2], target: [0, 0, 0] },
};

const TRAIL_CAPACITY = 260;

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

function createProceduralPlanetTexture(
  baseHex: string,
  accentHex: string,
  banded = false,
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 128);
  if (banded) {
    for (let y = 0; y < 128; y += 6) {
      ctx.fillStyle = accentHex;
      ctx.globalAlpha = 0.08 + 0.1 * Math.sin(y * 0.25);
      ctx.fillRect(0, y, 256, 3);
    }
  } else {
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.18;
    for (let i = 0; i < 55; i++) {
      ctx.beginPath();
      ctx.arc((i * 73) % 256, (i * 41) % 128, 2 + (i % 6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function solarScalePoint(
  x: number,
  y: number,
  z: number,
  physical: boolean,
  out: THREE.Vector3,
): THREE.Vector3 {
  const r = Math.hypot(x, y, z);
  const scale = physical
    ? 0.42
    : r > 1e-6
      ? (1.35 + 2.65 * Math.log1p(r)) / r
      : 1;
  return out.set(x * scale, z * scale, -y * scale);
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
  private targetCamPos = new THREE.Vector3(...CAMERA_PRESETS["red-coast"].pos);
  private targetCamLook = new THREE.Vector3(
    ...CAMERA_PRESETS["red-coast"].target,
  );
  private lastAct: ActId;
  private lastCamReset = 0;
  private lastFlyTo = 0;
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };

  // Throttled store sync for Act 01 (eliminates 120 Hz Zustand churn)
  private localSolarYears = useObservatoryStore.getState().solarYears;
  private localLightPulseHours = useObservatoryStore.getState().lightPulseHours;
  private lastSolarStoreYears = this.localSolarYears;
  private lastSolarStorePulse = this.localLightPulseHours;
  private lastSolarStoreSyncMs = 0;

  // Root groups per act
  private ambientStars: THREE.Points | null = null;
  private solarGroup = new THREE.Group();
  private tripleGroup = new THREE.Group();
  private surfaceGroup = new THREE.Group();
  private darkForestGroup = new THREE.Group();
  private geometryGroup = new THREE.Group();
  private dimensionsGroup = new THREE.Group();
  private dropletScene!: DropletQCDScene;
  private photoidScene!: PhotoidTimeScene;
  private warpOverlay!: WarpMetricOverlay;
  private pocketScene!: PocketUniverseScene;
  private redemptionScene!: RedemptionCCCScene;

  // Act 1 refs
  private solarMeshes = new Map<string, THREE.Mesh>();
  private solarOrbits = new Map<string, THREE.Line>();
  private spacecraftMarkers = new Map<string, THREE.Mesh>();
  private spacecraftStems = new Map<string, THREE.Line>();
  private lightPulseShell!: THREE.Mesh;
  private lastSolarPhysical = false;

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
  private skyDomeMat!: THREE.ShaderMaterial;
  private cloudDomeMat!: THREE.ShaderMaterial;
  private surfaceBasinMat!: THREE.MeshStandardMaterial;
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
  private geodesicTriangleLine!: THREE.Line;
  private gwRingPoints!: THREE.Points;
  private gwBinaryGroup = new THREE.Group();
  private lastCurvKey = "";

  // Act 8 refs (Dimensions 4D <-> 2D)
  private slice4DGroup = new THREE.Group();
  private flatten2DGroup = new THREE.Group();
  private tesseractLines!: THREE.LineSegments;
  private vaultOuterShell!: THREE.Mesh;
  private vaultCore!: THREE.Mesh;
  private vaultSliceRing!: THREE.Mesh;
  private flatSunMesh!: THREE.Mesh;
  private flattenPlane!: THREE.Mesh;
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

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor("#05070c", 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "block w-full h-full";
    this.container.appendChild(this.renderer.domElement);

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
    });

    this.coronaTex = createCoronaTexture();
    this.saturnRingTex = createSaturnRingTexture();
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
    this.buildSolarAct();
    this.buildTripleAct();
    this.buildSurfaceAct();
    this.buildDarkForestAct();
    this.buildGeometryAct();
    this.buildDimensionsAct();

    this.dropletScene = new DropletQCDScene(this.envMap);
    this.photoidScene = new PhotoidTimeScene(
      this.createStarMaterial(5778),
      this.createCoronaSprite(5778, 3.6),
    );
    this.warpOverlay = new WarpMetricOverlay();
    this.warpOverlay.group.visible = false;
    this.geometryGroup.add(this.warpOverlay.group);
    this.pocketScene = new PocketUniverseScene(this.coronaTex);
    this.redemptionScene = new RedemptionCCCScene();

    this.scene.add(
      this.solarGroup,
      this.tripleGroup,
      this.surfaceGroup,
      this.darkForestGroup,
      this.geometryGroup,
      this.dimensionsGroup,
      this.dropletScene.group,
      this.photoidScene.group,
      this.pocketScene.group,
      this.redemptionScene.group,
    );

    // HDR Optical Bloom Post-Processing Pipeline (HalfFloat -> RenderPass -> UnrealBloomPass -> OutputPass)
    try {
      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.composerTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      this.composer = new EffectComposer(this.renderer, this.composerTarget);
      this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(w, h),
        0.52,
        0.62,
        0.84,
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
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.loadRealGaiaStarfield();
    this.animate();
  }

  private buildCosmicEnvMap(): void {
    // Rich HDR cosmic starfield + glowing Milky Way band for mirror chrome reflections & frozen basin glints
    try {
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color("#070e1c");

      const nebula = new THREE.Mesh(
        new THREE.SphereGeometry(18, 24, 16),
        new THREE.MeshBasicMaterial({
          color: "#1a385c",
          side: THREE.BackSide,
          transparent: true,
          opacity: 0.78,
        }),
      );
      envScene.add(nebula);

      const starGeo = new THREE.SphereGeometry(0.22, 8, 6);
      for (let i = 0; i < 85; i++) {
        const u = ((i * 2654435761) >>> 0) / 4294967296;
        const v = ((i * 2246822519) >>> 0) / 4294967296;
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const rad = 11 + (i % 4);
        const [r, g, b] = kelvinToLinearRgb(3400 + ((i * 199) % 9000));
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(r * 3.0, g * 3.0, b * 3.0),
        });
        const st = new THREE.Mesh(starGeo, mat);
        st.position.set(
          rad * Math.sin(phi) * Math.cos(theta),
          rad * Math.cos(phi),
          rad * Math.sin(phi) * Math.sin(theta),
        );
        st.scale.setScalar(0.8 + (i % 3) * 0.65);
        envScene.add(st);
      }

      // Luminous golden-sapphire Milky Way reflection ribbons for liquid-metal Droplet glints
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(13, 1.35, 10, 64),
        new THREE.MeshBasicMaterial({ color: "#5886ba" }),
      );
      band.rotation.x = 0.62;
      band.rotation.y = 0.42;
      envScene.add(band);

      const warmArc = new THREE.Mesh(
        new THREE.TorusGeometry(12.2, 0.55, 8, 64),
        new THREE.MeshBasicMaterial({ color: "#eab86d" }),
      );
      warmArc.rotation.x = -0.5;
      warmArc.rotation.y = 0.85;
      envScene.add(warmArc);

      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      this.envRenderTarget = pmrem.fromScene(envScene, 0.02);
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
    const loader = new THREE.TextureLoader();
    const texFiles: Partial<Record<string, string>> = {
      earth: "earth.png",
      mars: "mars.jpg",
      jupiter: "jupiter.jpg",
      saturn: "saturn.jpg",
    };

    // High-range radial sunlight so planets carry authentic Sun-lit day/night terminators
    const sunLight = new THREE.PointLight("#fff2d6", 4.2, 0, 0.25);
    this.solarGroup.add(sunLight);

    for (const body of SYSTEM_BODIES.solar) {
      const isStar = body.kind === "star";
      const radius = isStar
        ? 0.82
        : body.id === "jupiter"
          ? 0.44
          : body.id === "saturn"
            ? 0.37
            : ["uranus", "neptune"].includes(body.id)
              ? 0.28
              : body.id === "earth"
                ? 0.24
                : 0.19;

      let mat: THREE.Material;
      if (isStar) {
        mat = this.createStarMaterial(5778);
      } else {
        const file = texFiles[body.id];
        const map = file
          ? loader.load(`./textures/${file}`)
          : createProceduralPlanetTexture(
              body.color,
              body.id === "venus" ? "#f4dfc2" : "#7892b0",
              body.id === "uranus" || body.id === "neptune",
            );
        map.colorSpace = THREE.SRGBColorSpace;
        mat = new THREE.MeshStandardMaterial({
          map,
          roughness: 0.85,
          metalness: 0.05,
        });
      }

      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 24), mat);
      mesh.userData = { bodyId: body.id, baseRadius: radius };
      if (isStar) {
        mesh.add(this.createCoronaSprite(5778, radius * 4.4, 0.56));
      } else if (body.id === "earth") {
        // Rayleigh scattering blue atmosphere limb around Earth
        const atmo = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.11, 32, 20),
          new THREE.ShaderMaterial({
            vertexShader: ATMOSPHERE_RIM_VERTEX,
            fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
            uniforms: {
              uColor: { value: new THREE.Color(0.35, 0.72, 1.35) },
              uIntensity: { value: 1.45 },
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.FrontSide,
          }),
        );
        mesh.add(atmo);
      } else if (body.id === "saturn") {
        const ringGeo = new THREE.RingGeometry(radius * 1.38, radius * 2.32, 64);
        // Remap UV radially so radial texture draws Cassini & Encke gaps cleanly
        const pos = ringGeo.attributes.position as THREE.BufferAttribute;
        const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
        const rIn = radius * 1.38;
        const rOut = radius * 2.32;
        for (let k = 0; k < pos.count; k++) {
          const r = Math.hypot(pos.getX(k), pos.getY(k));
          uv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        const ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshStandardMaterial({
            map: this.saturnRingTex,
            side: THREE.DoubleSide,
            transparent: true,
            roughness: 0.8,
          }),
        );
        ring.rotation.x = Math.PI / 2 - 0.44;
        mesh.add(ring);
      }
      this.solarGroup.add(mesh);
      this.solarMeshes.set(body.id, mesh);
    }

    // Subtle warm zodiacal / ecliptic dust disc for depth anchoring
    const zodiacal = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 14.2, 96),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.045,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    zodiacal.rotation.x = -Math.PI / 2;
    zodiacal.position.y = -0.02;
    this.solarGroup.add(zodiacal);

    this.rebuildSolarOrbits(false);

    this.lightPulseShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(...kelvinToLinearRgb(9000)) },
          uOpacity: { value: 0.17 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.solarGroup.add(this.lightPulseShell);
  }

  private rebuildSolarOrbits(physical: boolean): void {
    for (const line of this.solarOrbits.values()) {
      this.solarGroup.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.solarOrbits.clear();

    const pTmp = new THREE.Vector3();
    for (const trail of systemTrails("solar")) {
      const pts = trail.points.map((p) =>
        solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
      );
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const body = SYSTEM_BODIES.solar.find((b) => b.id === trail.id);
      const mat = new THREE.LineBasicMaterial({
        color: body?.color ?? "#8ca4c8",
        transparent: true,
        opacity: trail.id === "earth" ? 0.42 : 0.18,
      });
      const line = new THREE.Line(geo, mat);
      this.solarGroup.add(line);
      this.solarOrbits.set(trail.id, line);
    }

    for (const body of SYSTEM_BODIES.solar) {
      const mesh = this.solarMeshes.get(body.id);
      if (!mesh) continue;
      if (physical) {
        const physR = Math.max(
          0.025,
          ((body.radiusKm ?? 6371) / 149597870.7) * 0.42 * 24,
        );
        mesh.scale.setScalar(physR / (mesh.userData.baseRadius as number));
      } else {
        mesh.scale.setScalar(1);
      }
    }
    this.controls.minDistance = physical ? 0.15 : 0.6;
  }

  private syncSpacecraftMarkers(
    spacecraft: SpacecraftEntry[],
    physical: boolean,
  ): void {
    const pTmp = new THREE.Vector3();
    for (const sc of spacecraft) {
      let mesh = this.spacecraftMarkers.get(sc.id);
      let stem = this.spacecraftStems.get(sc.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.11, 0),
          new THREE.MeshBasicMaterial({ color: "#e3b469" }),
        );
        this.solarGroup.add(mesh);
        this.spacecraftMarkers.set(sc.id, mesh);

        const sGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(),
          new THREE.Vector3(),
        ]);
        stem = new THREE.Line(
          sGeo,
          new THREE.LineBasicMaterial({
            color: "#e3b469",
            transparent: true,
            opacity: 0.35,
          }),
        );
        this.solarGroup.add(stem);
        this.spacecraftStems.set(sc.id, stem);
      }
      solarScalePoint(
        sc.positionAu.x,
        sc.positionAu.y,
        sc.positionAu.z,
        physical,
        pTmp,
      );
      mesh.position.copy(pTmp);
      if (stem) {
        const attr = stem.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.setXYZ(0, pTmp.x, pTmp.y, pTmp.z);
        attr.setXYZ(1, pTmp.x, 0, pTmp.z);
        attr.needsUpdate = true;
      }
    }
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
            map: createProceduralPlanetTexture("#3b6d8c", "#588c6f", false),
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

    // Equatorial orbital reference circle (r = 5.0 at y = 0)
    const eqPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      eqPts.push(new THREE.Vector3(Math.cos(a) * 5.0, 0, Math.sin(a) * 5.0));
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

    // Correlated 3D Gravitational Potential Surface Phi(x, y_ref, z) with equipotential contours & depth color
    const potGeo = new THREE.PlaneGeometry(18, 18, 68, 68);
    potGeo.rotateX(-Math.PI / 2);
    this.potentialMesh = new THREE.Mesh(
      potGeo,
      new THREE.ShaderMaterial({
        vertexShader: POTENTIAL_WELL_VERTEX,
        fragmentShader: POTENTIAL_WELL_FRAGMENT,
        uniforms: {
          uMaxRadius: { value: 9.0 },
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
      for (let i = 0; i < n; i++) {
        // Taper gracefully from faint tail (0.08) to bright HDR head (1.15)
        const fade = 0.08 + 1.07 * Math.pow((i + 1) / Math.max(1, n), 1.8);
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

    this.surfaceTerrainMat = new THREE.MeshStandardMaterial({
      color: "#c8d2de",
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.08,
    });
    const terrain = new THREE.Mesh(planeGeo, this.surfaceTerrainMat);
    terrain.receiveShadow = true;
    this.surfaceGroup.add(terrain);

    // Miller/Mann-inspired glacial salt-pan basin mirror surface catching the 3 suns' reflections
    this.surfaceBasinMat = new THREE.MeshStandardMaterial({
      color: "#384b61",
      roughness: 0.14,
      metalness: 0.48,
      envMap: this.envMap,
      envMapIntensity: 1.15,
      transparent: true,
      opacity: 0.72,
    });
    const basinMirror = new THREE.Mesh(
      new THREE.CircleGeometry(9.0, 64),
      this.surfaceBasinMat,
    );
    basinMirror.rotation.x = -Math.PI / 2;
    basinMirror.position.y = -0.22;
    basinMirror.receiveShadow = true;
    this.surfaceGroup.add(basinMirror);

    // Foreground basalt rock outcrops scattered across the basin rim for crisp shadows & parallax
    const rockMat = new THREE.MeshStandardMaterial({
      color: "#434c59",
      roughness: 0.92,
      metalness: 0.06,
      flatShading: true,
    });
    const rockCoords: [number, number, number, number][] = [
      [-6.8, -8.5, 0.55, 0.4],
      [7.4, -10.2, 0.72, 1.2],
      [-10.5, -14.0, 0.95, 2.1],
      [11.2, -16.5, 0.85, 0.8],
      [-4.2, -6.2, 0.34, 1.9],
      [5.1, -6.9, 0.38, 2.7],
      [-13.0, -4.5, 0.78, 0.3],
      [13.8, -5.2, 0.82, 1.6],
    ];
    for (const [rx, rz, rScale, rotY] of rockCoords) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rScale, 1), rockMat);
      const gy = terrainHeightAt(rx, rz);
      rock.position.set(rx, gy + rScale * 0.25, rz);
      rock.scale.set(1.25, 0.68, 1.0);
      rock.rotation.y = rotY;
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.surfaceGroup.add(rock);
    }

    // Monumental Trisolaris Observatory Meridian Arch & Giant Pendulum Silhouette on basin edge
    const archGroup = new THREE.Group();
    const archX = 0;
    const archZ = -11.5;
    const baseH = terrainHeightAt(archX, archZ);
    archGroup.position.set(archX, baseH, archZ);

    const monoMat = new THREE.MeshStandardMaterial({
      color: "#6b798c",
      metalness: 0.55,
      roughness: 0.42,
    });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 0.24, 32), monoMat);
    plinth.position.y = 0.12;
    plinth.receiveShadow = true;

    const pillarGeo = new THREE.BoxGeometry(0.16, 2.6, 0.22);
    const leftP = new THREE.Mesh(pillarGeo, monoMat);
    leftP.position.set(-0.95, 1.35, 0);
    leftP.rotation.z = -0.14;
    leftP.castShadow = true;
    const rightP = new THREE.Mesh(pillarGeo, monoMat);
    rightP.position.set(0.95, 1.35, 0);
    rightP.rotation.z = 0.14;
    rightP.castShadow = true;

    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.2), monoMat);
    beam.position.set(0, 2.55, 0);
    beam.castShadow = true;

    const bob = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 20, 14),
      new THREE.MeshStandardMaterial({
        color: "#e3b469",
        metalness: 0.78,
        roughness: 0.22,
      }),
    );
    bob.position.set(0, 1.1, 0);
    bob.castShadow = true;
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.45, 8), monoMat);
    cable.position.set(0, 1.82, 0);

    archGroup.add(plinth, leftP, rightP, beam, cable, bob);
    this.surfaceGroup.add(archGroup);

    // Hemisphere atmospheric bounce light + 3 real-time DirectionalLights synced to the 3 Suns
    this.surfaceHemiLight = new THREE.HemisphereLight("#6a8eb8", "#1f2630", 0.55);
    this.surfaceGroup.add(this.surfaceHemiLight);

    const temps = [5850, 4300, 7900];
    for (let i = 0; i < 3; i++) {
      const [lr, lg, lb] = kelvinToLinearRgb(temps[i]);
      const dLight = new THREE.DirectionalLight(new THREE.Color(lr, lg, lb), 1.4);
      if (i === 0) {
        dLight.castShadow = true;
        dLight.shadow.mapSize.set(512, 512);
        dLight.shadow.camera.near = 1;
        dLight.shadow.camera.far = 90;
        dLight.shadow.camera.left = -28;
        dLight.shadow.camera.right = 28;
        dLight.shadow.camera.top = 28;
        dLight.shadow.camera.bottom = -28;
        dLight.shadow.bias = -0.0008;
      }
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
    const geo = new THREE.PlaneGeometry(3.4, 3.4, 48, 48);
    this.curvatureMesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: "#1b2b42",
        emissive: "#0d1a2e",
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.curvatureMesh.frustumCulled = false;
    this.geometryGroup.add(this.curvatureMesh);

    this.geodesicTriangleLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: "#e3b469",
      }),
    );
    this.geometryGroup.add(this.geodesicTriangleLine);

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

  private mapDiskPointToCurvatureSurface(
    x: number,
    y: number,
    K: number,
  ): THREE.Vector3 {
    // Map normalized planar coordinate (x, y) smoothly using the exact same parameterization as curvatureMesh
    const R = 1.65;
    const px = x * 1.65;
    const pz = y * 1.65;
    if (K >= 0) {
      // Polar disk -> sphere cap projection
      const u = THREE.MathUtils.clamp(px / 3.6 + 0.5, 0, 1);
      const v = THREE.MathUtils.clamp(pz / 3.6 + 0.5, 0, 1);
      const phi = (u - 0.5) * Math.PI * 1.95;
      const theta = (0.08 + v * 0.84) * Math.PI;
      const sx = (R + 0.03) * Math.sin(theta) * Math.sin(phi);
      const sy = (R + 0.03) * Math.cos(theta);
      const sz = (R + 0.03) * Math.sin(theta) * Math.cos(phi);
      return new THREE.Vector3(
        THREE.MathUtils.lerp(px, sx, K),
        THREE.MathUtils.lerp(0.04, sy, K),
        THREE.MathUtils.lerp(pz, sz, K),
      );
    } else {
      const t = -K;
      const sy = t * 0.36 * (px * px - pz * pz) * 0.42 + 0.04;
      return new THREE.Vector3(px, sy, pz);
    }
  }

  private updateCurvatureGeometry(K: number, scale: number, elapsed: number, gwActive: boolean): void {
    const key = `${K.toFixed(2)}:${scale.toFixed(2)}:${gwActive ? 1 : 0}`;
    const geo = this.curvatureMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const segs = 48;
    const R = 1.65;

    if (gwActive || key !== this.lastCurvKey) {
      this.lastCurvKey = key;
      let idx = 0;
      for (let iy = 0; iy <= segs; iy++) {
        const v = iy / segs;
        for (let ix = 0; ix <= segs; ix++) {
          const u = ix / segs;
          const px = (u - 0.5) * 3.6;
          const pz = (v - 0.5) * 3.6;
          if (gwActive) {
            // Live quadrupole gravitational-wave strain ripple across spacetime sheet
            const r = Math.hypot(px, pz);
            const phi = Math.atan2(pz, px);
            const ripple =
              0.22 *
              Math.cos(2 * phi) *
              Math.sin(r * 5.2 - elapsed * 6.0) /
              (1 + r * 0.45);
            pos.setXYZ(idx, px, ripple, pz);
          } else if (K >= 0) {
            const phi = (u - 0.5) * Math.PI * 1.95;
            const theta = (0.08 + v * 0.84) * Math.PI;
            const sx = R * Math.sin(theta) * Math.sin(phi);
            const sy = R * Math.cos(theta);
            const sz = R * Math.sin(theta) * Math.cos(phi);
            pos.setXYZ(
              idx,
              THREE.MathUtils.lerp(px, sx, K),
              THREE.MathUtils.lerp(0, sy, K),
              THREE.MathUtils.lerp(pz, sz, K),
            );
          } else {
            const t = -K;
            const sy = t * 0.36 * (px * px - pz * pz) * 0.42;
            pos.setXYZ(idx, px, sy, pz);
          }
          idx++;
        }
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();

      // Build continuous K-matched geodesic triangle directly anchored on the morphed surface
      const kind = K > 0.25 ? "sphere" : K < -0.25 ? "hyperbolic" : "flat";
      const tri = createTriangle(kind, scale);
      const triPts: THREE.Vector3[] = [];
      for (const edge of tri.paths) {
        for (const p of edge) {
          triPts.push(this.mapDiskPointToCurvatureSurface(p.x, p.y, K));
        }
      }
      if (triPts.length > 0) triPts.push(triPts[0].clone());
      this.geodesicTriangleLine.geometry.dispose();
      this.geodesicTriangleLine.geometry = new THREE.BufferGeometry().setFromPoints(
        triPts,
      );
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

    this.vaultOuterShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshStandardMaterial({
        color: "#33587a",
        transparent: true,
        opacity: 0.24,
        roughness: 0.35,
        metalness: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.slice4DGroup.add(this.vaultOuterShell);

    this.vaultSliceRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.018, 12, 64),
      new THREE.MeshBasicMaterial({ color: "#e3b469" }),
    );
    this.vaultSliceRing.rotation.x = Math.PI / 2;
    this.slice4DGroup.add(this.vaultSliceRing);

    this.vaultCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 1),
      new THREE.MeshStandardMaterial({
        color: "#e3b469",
        emissive: "#8a5a18",
        roughness: 0.25,
        metalness: 0.65,
      }),
    );
    this.slice4DGroup.add(this.vaultCore);

    // 2) 2D Projection Collapse group
    this.flatSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 32, 20),
      this.createStarMaterial(5778),
    );
    this.flatten2DGroup.add(this.flatSunMesh);

    const spec = [
      { r: 1.05, size: 0.12, color: "#b8b0a3", speed: 1.8, incl: 0.28, phase: 0.2 },
      { r: 1.55, size: 0.16, color: "#62a7e8", speed: 1.15, incl: -0.22, phase: 1.4 },
      { r: 2.15, size: 0.14, color: "#da7956", speed: 0.78, incl: 0.34, phase: 2.7 },
      { r: 2.85, size: 0.28, color: "#d6b592", speed: 0.45, incl: -0.18, phase: 4.1 },
      { r: 3.55, size: 0.23, color: "#edce8f", speed: 0.29, incl: 0.25, phase: 5.2 },
    ];
    for (const s of spec) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(s.size, 24, 16),
        new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.7 }),
      );
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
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

    this.flattenPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(8.8, 8.8, 24, 24),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        wireframe: true,
        transparent: true,
        opacity: 0.18,
      }),
    );
    this.flattenPlane.rotation.x = -Math.PI / 2;
    this.flattenPlane.position.y = -0.03;
    this.flatten2DGroup.add(this.flattenPlane);

    this.dimensionsGroup.add(this.slice4DGroup, this.flatten2DGroup);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (moved > 6) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const state = useObservatoryStore.getState();

    if (state.act === "red-coast") {
      const targets = Array.from(this.solarMeshes.values());
      const hits = this.raycaster.intersectObjects(targets, false);
      const bodyId = hits[0]?.object.userData?.bodyId as string | undefined;
      if (bodyId) {
        state.patch({ selectedSolarBody: bodyId });
        this.flyToPoint(hits[0].object.position, bodyId === "sun" ? 4.5 : 2.6);
      }
    } else if (state.act === "dark-forest") {
      const targets = Array.from(this.landmarkMarkers.values());
      const hits = this.raycaster.intersectObjects(targets, false);
      const lmId = hits[0]?.object.userData?.landmarkId as string | undefined;
      if (lmId) {
        state.patch({ selectedLandmarkId: lmId });
        this.flyToPoint(hits[0].object.position, 14.0);
      }
    }
  };

  private flyToPoint(worldPos: THREE.Vector3, offsetDist: number): void {
    this.targetCamLook.copy(worldPos);
    const dir = this.camera.position.clone().sub(worldPos);
    if (dir.lengthSq() < 0.01) dir.set(0.4, 0.35, 0.85);
    dir.normalize().multiplyScalar(offsetDist);
    this.targetCamPos.copy(worldPos).add(dir);
    this.transitioningCamera = true;
  }

  private applyActVisibility(act: ActId, instantCamera = false): void {
    this.solarGroup.visible = act === "red-coast";
    this.tripleGroup.visible = act === "three-suns";
    this.surfaceGroup.visible = act === "surface-sky";
    this.dropletScene.group.visible = act === "droplet-qcd";
    this.darkForestGroup.visible = act === "dark-forest";
    this.photoidScene.group.visible = act === "photoid-time";
    this.geometryGroup.visible = act === "geometry-cosmos";
    this.dimensionsGroup.visible = act === "dimensions";
    this.pocketScene.group.visible = act === "pocket-universe";
    this.redemptionScene.group.visible = act === "redemption-time";

    if (this.ambientStars) {
      this.ambientStars.visible = act !== "dark-forest" && act !== "surface-sky";
    }
    if (this.milkyWayDome) {
      this.milkyWayDome.visible = act !== "surface-sky";
    }
    if (this.bloomPass) {
      this.bloomPass.strength = act === "surface-sky" ? 0.38 : 0.54;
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

    // Per-act tight frustum planes maximize 24-bit Z-buffer precision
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

    this.controls.maxPolarAngle =
      act === "surface-sky" ? Math.PI * 0.495 : Math.PI * 0.96;
    this.controls.minDistance =
      act === "surface-sky"
        ? 0.8
        : act === "red-coast" && useObservatoryStore.getState().solarPhysicalScale
          ? 0.15
          : 0.6;
    this.controls.maxDistance =
      act === "dark-forest" ? 360 : act === "surface-sky" ? 12 : 85;
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
  ): number {
    const yRef = -0.35;
    let phi = 0;
    for (let i = 0; i < 3; i++) {
      const b = bodies[i];
      if (!b || b.mass <= 0) continue;
      const dx = x - b.pos[0];
      const dz = z - b.pos[2];
      const dy = b.pos[1] - yRef;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.35 + 0.24);
      phi -= b.mass / d;
    }
    return Math.max(-2.35, phi * 0.62);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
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
      if (state.act === "red-coast") {
        const m = this.solarMeshes.get(state.selectedSolarBody);
        if (m)
          this.flyToPoint(
            m.position,
            state.selectedSolarBody === "sun" ? 4.5 : 2.6,
          );
      } else if (state.act === "dark-forest") {
        const m = this.landmarkMarkers.get(state.selectedLandmarkId);
        if (m) this.flyToPoint(m.position, 14.0);
      }
    }

    if (this.transitioningCamera) {
      const alpha = 1 - Math.exp(-dt * 4.5);
      this.camera.position.lerp(this.targetCamPos, alpha);
      this.controls.target.lerp(this.targetCamLook, alpha);
      if (
        this.camera.position.distanceTo(this.targetCamPos) < 0.04 &&
        this.controls.target.distanceTo(this.targetCamLook) < 0.04
      ) {
        this.transitioningCamera = false;
      }
    }
    this.controls.update();

    const labels: ScreenLabel[] = [];

    // --- ACT 1: SOLAR SYSTEM & RED COAST ---
    if (state.act === "red-coast") {
      if (state.solarPhysicalScale !== this.lastSolarPhysical) {
        this.lastSolarPhysical = state.solarPhysicalScale;
        this.rebuildSolarOrbits(state.solarPhysicalScale);
      }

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

      const snap = systemSnapshot("solar", this.localSolarYears);
      for (const b of snap.bodies) {
        const mesh = this.solarMeshes.get(b.id);
        if (!mesh) continue;
        solarScalePoint(
          b.position.x,
          b.position.y,
          b.position.z,
          state.solarPhysicalScale,
          this.tmpVec2,
        );
        mesh.position.copy(this.tmpVec2);
        mesh.rotation.y += dt * 0.25;

        if (
          b.id === state.selectedSolarBody ||
          b.id === "earth" ||
          b.id === "jupiter" ||
          b.id === "neptune"
        ) {
          this.tmpVec2.y += 0.45;
          const scr = this.projectToScreen(this.tmpVec2);
          labels.push({
            id: `solar-${b.id}`,
            text:
              state.locale === "zh-CN"
                ? ({
                    sun: "太阳",
                    mercury: "水星",
                    venus: "金星",
                    earth: "地球",
                    mars: "火星",
                    jupiter: "木星",
                    saturn: "土星",
                    uranus: "天王星",
                    neptune: "海王星",
                  }[b.id] ?? b.name)
                : state.locale === "en"
                  ? b.id[0].toUpperCase() + b.id.slice(1)
                  : b.name,
            x: scr.x,
            y: scr.y,
            visible: scr.visible,
            accent: b.id === state.selectedSolarBody,
          });
        }
      }

      this.syncSpacecraftMarkers(state.spacecraft, state.solarPhysicalScale);
      const unitAu =
        state.locale === "ru" ? "а.е." : state.locale === "zh-CN" ? "天文单位" : "AU";
      for (const sc of state.spacecraft) {
        const m = this.spacecraftMarkers.get(sc.id);
        if (!m) continue;
        this.tmpVec2.copy(m.position);
        this.tmpVec2.y += 0.35;
        const scr = this.projectToScreen(this.tmpVec2);
        labels.push({
          id: `sc-${sc.id}`,
          text: sc.name[state.locale],
          subtext: `${sc.distanceAu.toFixed(1)} ${unitAu}`,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: true,
        });
      }

      const pulseAu = this.localLightPulseHours * 7.21436;
      const visualPulseR = state.solarPhysicalScale
        ? pulseAu * 0.42
        : 1.35 + 2.65 * Math.log1p(pulseAu);
      this.lightPulseShell.visible = state.lightPulseActive;
      this.lightPulseShell.scale.setScalar(Math.max(0.2, visualPulseR));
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
      const stemAttr = this.potentialDropStems.geometry.getAttribute(
        "position",
      ) as THREE.BufferAttribute;
      const stemColAttr = this.potentialDropStems.geometry.getAttribute(
        "color",
      ) as THREE.BufferAttribute;

      for (let i = 0; i < Math.min(bodies.length, this.tripleMeshes.length); i++) {
        const b = bodies[i];
        const mesh = this.tripleMeshes[i];
        mesh.position.set(b.pos[0], b.pos[1], b.pos[2]);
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
            b.pos[0],
            b.pos[1],
            b.pos[2],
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
              b.pos[0] + this.tmpVec2.x * (b.visualRadius + 0.04),
              b.pos[1] + this.tmpVec2.y * (b.visualRadius + 0.04),
              b.pos[2] + this.tmpVec2.z * (b.visualRadius + 0.04),
            );
            arrow.setDirection(this.tmpVec2);
            arrow.setLength(Math.min(1.65, speed * 0.75), 0.16, 0.08);
          }
        }

        const gMesh = this.tripleGhostMeshes[i];
        const gTrail = this.tripleGhostTrails[i];
        if (ghosts && ghosts[i] && state.perturbationVx > 0) {
          gMesh.visible = true;
          gTrail.line.visible = true;
          gMesh.scale.setScalar(b.visualRadius);
          gMesh.position.set(
            ghosts[i].pos[0],
            ghosts[i].pos[1],
            ghosts[i].pos[2],
          );
          if (advanced) {
            this.appendTrailPoint(
              gTrail,
              ghosts[i].pos[0],
              ghosts[i].pos[1],
              ghosts[i].pos[2],
            );
          }
        } else {
          gMesh.visible = false;
          gTrail.line.visible = false;
        }

        // Update correlated potential drop-stems & footprint rings directly beneath every 3D body
        const wellWorldY =
          this.potentialMesh.position.y +
          this.evaluatePotentialY(b.pos[0], b.pos[2], bodies);
        stemAttr.setXYZ(2 * i, b.pos[0], b.pos[1], b.pos[2]);
        stemAttr.setXYZ(2 * i + 1, b.pos[0], wellWorldY, b.pos[2]);
        stemColAttr.setXYZ(2 * i, lr, lg, lb);
        stemColAttr.setXYZ(2 * i + 1, lr * 0.85, lg * 0.85, lb * 0.85);

        const fp = this.potentialFootprints[i];
        if (fp) {
          fp.visible = state.showPotentialGrid;
          fp.position.set(b.pos[0], wellWorldY + 0.025, b.pos[2]);
          (fp.material as THREE.MeshBasicMaterial).color.setRGB(lr, lg, lb);
        }
      }

      stemAttr.needsUpdate = true;
      stemColAttr.needsUpdate = true;
      this.potentialDropStems.visible = state.showPotentialGrid;

      this.potentialMesh.visible = state.showPotentialGrid;
      if (state.showPotentialGrid) {
        const potMat = this.potentialMesh.material as THREE.ShaderMaterial;
        const uStars = potMat.uniforms.uWellStars.value as THREE.Vector4[];
        for (let i = 0; i < 3; i++) {
          const b = bodies[i];
          if (b && b.kind === "star") {
            uStars[i].set(b.pos[0], b.pos[1], b.pos[2], b.mass);
          } else {
            uStars[i].set(0, 0, 0, 0);
          }
        }
        const potGeo = this.potentialMesh.geometry;
        const pos = potGeo.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const x = pos.getX(k);
          const z = pos.getZ(k);
          pos.setY(k, this.evaluatePotentialY(x, z, bodies));
        }
        pos.needsUpdate = true;
        potGeo.computeVertexNormals();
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

      // On first entry into surface-sky or preset change, smoothly align the initial horizon yaw ONCE
      // so the dominant sun starts facing the viewer cleanly — then keep azimuth frame strictly locked!
      if (!this.surfaceYawInitialized || this.surfaceLastPreset !== state.triplePreset) {
        this.surfaceLastPreset = state.triplePreset;
        this.surfaceYawInitialized = true;
        let best = sky.stars[0];
        for (const s of sky.stars) {
          if (s.altitudeDeg > (best?.altitudeDeg ?? -90)) best = s;
        }
        this.surfaceYawOffsetRad = best
          ? THREE.MathUtils.degToRad(best.azimuthDeg)
          : 0;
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
        daylightAccum += elev * Math.min(2.2, s.flux + 0.15);

        const domeR = 78;
        mesh.position.set(dir.x * domeR, dir.y * domeR, dir.z * domeR);
        // True spherical angular radius clamped gently for sharp readable discs
        const clampedDeg = THREE.MathUtils.clamp(s.angularRadiusDeg * 1.15, 1.1, 4.6);
        const discR = domeR * Math.sin(THREE.MathUtils.degToRad(clampedDeg));
        mesh.scale.setScalar(discR);
        // Suns genuinely rise and set behind distant mountain ridge (~ +1.5 deg horizon)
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
      }

      const daylight = THREE.MathUtils.clamp(daylightAccum * 1.1, 0.05, 1.0);
      this.skyDomeMat.uniforms.uDaylight.value = daylight;
      this.cloudDomeMat.uniforms.uTime.value = elapsed;
      this.cloudDomeMat.uniforms.uTempNorm.value = tempNorm;
      this.cloudDomeMat.uniforms.uDaylight.value = daylight;

      // Sync atmospheric haze fog & Era terrain / reflective basin shading smoothly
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
      this.surfaceFog.color.multiplyScalar(0.28 + 0.72 * daylight);
      this.surfaceHemiLight.intensity = 0.28 + 0.62 * daylight;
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
    }

    // --- ACT 4: STRONG FORCE, DROPLET & NUCLEAR PASTA ---
    if (state.act === "droplet-qcd") {
      this.dropletScene.update(
        dt,
        elapsed,
        state.dropletView,
        state.pastaLogDensity,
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
        if (!lm.highlight && lm.id !== state.selectedLandmarkId) continue;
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
    if (state.act === "photoid-time") {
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
      this.warpOverlay.group.visible = state.warpMode;

      const curMat = this.curvatureMesh.material as THREE.MeshStandardMaterial;
      curMat.opacity = state.gwRipples ? 0.36 : 0.58;

      if (state.warpMode) {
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
        const rot4 = TESSERACT_VERTS.map((v) =>
          rotate4D(v, state.rotXW + autoRot, state.rotYW + autoRot * 0.6, 0.35),
        );
        const proj3 = rot4.map((v) => project4Dto3D(v, 3.3));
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
        (this.flattenPlane.material as THREE.MeshBasicMaterial).opacity =
          0.12 + 0.32 * f;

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
    if (state.act === "pocket-universe") {
      this.pocketScene.update(
        elapsed,
        state.wormholeThroat,
        state.pocketMassWithdrawnPct,
      );
    }

    // --- ACT 10: REDEMPTION OF TIME — CALABI-YAU & PENROSE CCC ---
    if (state.act === "redemption-time") {
      this.redemptionScene.update(
        elapsed,
        state.cccProgress,
        state.calabiYauAlpha,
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
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();

    this.dropletScene.dispose();
    this.photoidScene.dispose();
    this.warpOverlay.dispose();
    this.pocketScene.dispose();
    this.redemptionScene.dispose();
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
