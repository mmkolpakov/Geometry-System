import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { kelvinToRgb } from "../domain/blackbody";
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
  GAIA_STAR_FRAGMENT,
  GAIA_STAR_VERTEX,
  STAR_SURFACE_FRAGMENT,
  STAR_SURFACE_VERTEX,
  SURFACE_SKY_FRAGMENT,
  SURFACE_SKY_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
} from "./shaders";
import {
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
  "three-suns": { pos: [0, 4.4, 7.6], target: [0, 0, 0] },
  "surface-sky": { pos: [0, 1.15, 3.6], target: [0, 2.2, -6.0] },
  "droplet-qcd": { pos: [2.4, 1.8, 4.4], target: [0, 0, 0] },
  "dark-forest": { pos: [34, 42, 112], target: [0, 0, 0] },
  "photoid-time": { pos: [0.4, 2.5, 6.2], target: [0, 0, 0] },
  "geometry-cosmos": { pos: [0, 2.8, 5.2], target: [0, 0, 0] },
  dimensions: { pos: [3.2, 2.6, 5.6], target: [0, 0, 0] },
  "pocket-universe": { pos: [3.6, 2.3, 4.8], target: [0, -0.35, 0] },
  "redemption-time": { pos: [0.8, 2.6, 5.4], target: [0, 0, 0] },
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
  return new THREE.CanvasTexture(c);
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
): THREE.Vector3 {
  const r = Math.hypot(x, y, z);
  const scale = physical
    ? 0.42
    : r > 1e-6
      ? (1.35 + 2.65 * Math.log1p(r)) / r
      : 1;
  return new THREE.Vector3(x * scale, z * scale, -y * scale);
}

export class ObservatoryEngine {
  private container: HTMLElement;
  private onLabels: (labels: ScreenLabel[]) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private rafId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private coronaTex: THREE.CanvasTexture;
  private starShaders: THREE.ShaderMaterial[] = [];

  // Camera transition state
  private transitioningCamera = false;
  private targetCamPos = new THREE.Vector3(...CAMERA_PRESETS["red-coast"].pos);
  private targetCamLook = new THREE.Vector3(
    ...CAMERA_PRESETS["red-coast"].target,
  );
  private lastAct: ActId = "red-coast";
  private lastCamReset = 0;
  private lastFlyTo = 0;
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };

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
  private lightPulseShell!: THREE.Mesh;
  private lastSolarPhysical = false;

  // Act 2 refs
  private tripleMeshes: THREE.Mesh[] = [];
  private tripleGhostMeshes: THREE.Mesh[] = [];
  private tripleTrails: { line: THREE.Line; ring: Float32Array; count: number }[] =
    [];
  private tripleGhostTrails: {
    line: THREE.Line;
    ring: Float32Array;
    count: number;
  }[] = [];
  private potentialMesh!: THREE.Mesh;
  private velocityArrows: THREE.ArrowHelper[] = [];
  private lastTriplePreset = "";
  private lastTripleSimTime = -1;

  // Act 3 refs
  private skyDomeMat!: THREE.ShaderMaterial;
  private surfaceStarMeshes: THREE.Mesh[] = [];
  private surfaceTerrainMat!: THREE.MeshStandardMaterial;

  // Act 4 refs
  private gaiaField: THREE.Points | null = null;
  private radioSphereMesh!: THREE.Mesh;
  private landmarkMarkers = new Map<string, THREE.Mesh>();
  private exoplanetPoints: THREE.Points | null = null;
  private landmarksBuilt = false;

  // Act 5 refs
  private curvatureMesh!: THREE.Mesh;
  private geodesicTriangleLine!: THREE.Line;
  private gwRingPoints!: THREE.Points;
  private gwBinaryGroup = new THREE.Group();
  private lastCurvKey = "";

  // Act 6 refs
  private slice4DGroup = new THREE.Group();
  private flatten2DGroup = new THREE.Group();
  private tesseractLines!: THREE.LineSegments;
  private vaultOuterShell!: THREE.Mesh;
  private vaultCore!: THREE.Mesh;
  private vaultSliceRing!: THREE.Mesh;
  private flattenPlane!: THREE.Mesh;
  private flattenPlanets: { mesh: THREE.Mesh; orbit: THREE.Line; radius: number; speed: number; incl: number; phase: number }[] = [];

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
    this.renderer.domElement.className = "block w-full h-full";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.05, 4500);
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

    // Subtle scientific lighting
    this.scene.add(new THREE.AmbientLight("#8ca4c8", 0.52));
    const keyLight = new THREE.DirectionalLight("#fff5e6", 1.35);
    keyLight.position.set(12, 16, 10);
    this.scene.add(keyLight);

    this.buildAmbientFallbackStars();
    this.buildSolarAct();
    this.buildTripleAct();
    this.buildSurfaceAct();
    this.buildDarkForestAct();
    this.buildGeometryAct();
    this.buildDimensionsAct();

    this.dropletScene = new DropletQCDScene();
    this.photoidScene = new PhotoidTimeScene(
      this.createStarMaterial(5778),
      this.createCoronaSprite(5778, 5.0),
    );
    this.warpOverlay = new WarpMetricOverlay();
    this.warpOverlay.group.visible = false;
    this.geometryGroup.add(this.warpOverlay.group);
    this.pocketScene = new PocketUniverseScene();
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

    const initialAct = useObservatoryStore.getState().act;
    this.applyActVisibility(initialAct, true);

    this.handleResize();
    window.addEventListener("resize", this.handleResize);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.loadRealGaiaStarfield();
    this.animate();
  }

  private createStarMaterial(tempK: number): THREE.ShaderMaterial {
    const [r, g, b] = kelvinToRgb(tempK);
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

  private createCoronaSprite(tempK: number, scale: number): THREE.Sprite {
    const [r, g, b] = kelvinToRgb(tempK);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.coronaTex,
        color: new THREE.Color(r, g, b),
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    sp.scale.setScalar(scale);
    return sp;
  }

  private buildAmbientFallbackStars(): void {
    // Immediate subtle 3D star shell so frame 0 is never empty while stars.bin streams in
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
      const [r, g, b] = kelvinToRgb(temp);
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
      const stride = 6; // [x_ly, y_ly, z_ly, tempK, lumScale, distLy]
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
        const [r, g, b] = kelvinToRgb(f32[base + 3]);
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

      // Extract ~1200 representative real stars for the linked 2D Hertzsprung-Russell diagram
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

      // Also use real celestial directions on a distant sky sphere for all other acts!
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

    const sunLight = new THREE.PointLight("#fff2d6", 3.2, 80, 0.4);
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
        mesh.add(this.createCoronaSprite(5778, radius * 5.4));
      } else if (body.id === "saturn") {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(radius * 1.38, radius * 2.28, 64),
          new THREE.MeshBasicMaterial({
            color: "#d9c39b",
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.62,
          }),
        );
        ring.rotation.x = Math.PI / 2 - 0.44;
        mesh.add(ring);
      }
      this.solarGroup.add(mesh);
      this.solarMeshes.set(body.id, mesh);
    }

    // Orbit lines (updated on scale toggle)
    this.rebuildSolarOrbits(false);

    // Expanding relativistic light pulse sphere (Red Coast c-front)
    this.lightPulseShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color("#6ec4db") },
          uOpacity: { value: 0.36 },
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
    }
    this.solarOrbits.clear();

    for (const trail of systemTrails("solar")) {
      const pts = trail.points.map((p) =>
        solarScalePoint(p.x, p.y, p.z, physical),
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

    // Update planet visual radii for 1:1 physical vs overview
    for (const body of SYSTEM_BODIES.solar) {
      const mesh = this.solarMeshes.get(body.id);
      if (!mesh) continue;
      if (physical) {
        const physR = Math.max(
          0.025,
          ((body.radiusKm ?? 6371) / 149597870.7) * 0.42 * 24,
        );
        const s = physR / (mesh.userData.baseRadius as number);
        mesh.scale.setScalar(s);
      } else {
        mesh.scale.setScalar(1);
      }
    }
  }

  private syncSpacecraftMarkers(
    spacecraft: SpacecraftEntry[],
    physical: boolean,
  ): void {
    for (const sc of spacecraft) {
      let mesh = this.spacecraftMarkers.get(sc.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.11, 0),
          new THREE.MeshBasicMaterial({ color: "#e3b469" }),
        );
        this.solarGroup.add(mesh);
        this.spacecraftMarkers.set(sc.id, mesh);
      }
      const p = solarScalePoint(
        sc.positionAu.x,
        sc.positionAu.y,
        sc.positionAu.z,
        physical,
      );
      mesh.position.copy(p);
    }
  }

  private buildTripleAct(): void {
    const bodies = useObservatoryStore.getState().sim.bodies;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const isStar = b.kind === "star";
      const mat = isStar
        ? this.createStarMaterial(b.tempK)
        : new THREE.MeshStandardMaterial({
            map: createProceduralPlanetTexture("#3b6d8c", "#588c6f", false),
            roughness: 0.78,
            metalness: 0.08,
          });
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(b.visualRadius, 36, 22),
        mat,
      );
      if (isStar) {
        mesh.add(this.createCoronaSprite(b.tempK, b.visualRadius * 5.5));
        const ptLight = new THREE.PointLight(
          new THREE.Color(...kelvinToRgb(b.tempK)),
          1.4,
          28,
          0.6,
        );
        mesh.add(ptLight);
      }
      this.tripleGroup.add(mesh);
      this.tripleMeshes.push(mesh);

      // Ghost twin mesh (for butterfly effect Δv comparison)
      const ghost = new THREE.Mesh(
        new THREE.SphereGeometry(b.visualRadius * 0.92, 16, 12),
        new THREE.MeshBasicMaterial({
          color: "#6ec4db",
          wireframe: true,
          transparent: true,
          opacity: 0.55,
        }),
      );
      ghost.visible = false;
      this.tripleGroup.add(ghost);
      this.tripleGhostMeshes.push(ghost);

      // Primary trail
      const [r, g, bl] = isStar ? kelvinToRgb(b.tempK) : [0.43, 0.77, 0.86];
      const ring = new Float32Array(TRAIL_CAPACITY * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(ring, 3));
      geo.setDrawRange(0, 0);
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: new THREE.Color(r, g, bl),
          transparent: true,
          opacity: isStar ? 0.58 : 0.78,
        }),
      );
      this.tripleGroup.add(line);
      this.tripleTrails.push({ line, ring, count: 0 });

      // Ghost trail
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

      // Velocity arrow (L2/L3 toggle)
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
    }

    // Newtonian effective gravitational potential grid Φ(x, z)
    const potGeo = new THREE.PlaneGeometry(14, 14, 52, 52);
    potGeo.rotateX(-Math.PI / 2);
    this.potentialMesh = new THREE.Mesh(
      potGeo,
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        wireframe: true,
        transparent: true,
        opacity: 0.14,
      }),
    );
    this.potentialMesh.position.y = -1.65;
    this.tripleGroup.add(this.potentialMesh);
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
    trail: { line: THREE.Line; ring: Float32Array; count: number },
    x: number,
    y: number,
    z: number,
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
    const attr = trail.line.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    attr.needsUpdate = true;
    trail.line.geometry.setDrawRange(0, trail.count);
  }

  private buildSurfaceAct(): void {
    // Atmospheric scattering sky dome
    this.skyDomeMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_SKY_VERTEX,
      fragmentShader: SURFACE_SKY_FRAGMENT,
      uniforms: {
        uStarDirs: {
          value: [
            new THREE.Vector3(0.4, 0.5, -0.7),
            new THREE.Vector3(-0.3, 0.3, -0.9),
            new THREE.Vector3(0.1, 0.7, -0.6),
          ],
        },
        uStarColors: {
          value: [
            new THREE.Color("#fff0d4"),
            new THREE.Color("#ffb67d"),
            new THREE.Color("#cce0ff"),
          ],
        },
        uStarFlux: { value: [0.6, 0.4, 0.7] },
        uTempNorm: { value: 0.5 },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(95, 40, 24),
      this.skyDomeMat,
    );
    this.surfaceGroup.add(skyDome);

    // Rocky planetary horizon with subtle procedural ridge topography
    const terrainGeo = new THREE.CircleGeometry(62, 96);
    terrainGeo.rotateX(-Math.PI / 2);
    // Use PlaneGeometry for richer vertex relief
    const planeGeo = new THREE.PlaneGeometry(110, 110, 84, 84);
    planeGeo.rotateX(-Math.PI / 2);
    const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const dist = Math.hypot(x, z);
      const ridge =
        Math.sin(x * 0.14) * Math.cos(z * 0.12) * 1.1 +
        Math.sin(x * 0.37 + z * 0.29) * 0.35;
      const bowl = Math.max(0, (dist - 8) * 0.045);
      posAttr.setY(i, Math.max(-0.2, ridge * Math.min(1, dist / 10) + bowl) - 0.5);
    }
    planeGeo.computeVertexNormals();
    terrainGeo.dispose();

    this.surfaceTerrainMat = new THREE.MeshStandardMaterial({
      color: "#222936",
      roughness: 0.94,
      metalness: 0.06,
      flatShading: true,
    });
    const terrain = new THREE.Mesh(planeGeo, this.surfaceTerrainMat);
    this.surfaceGroup.add(terrain);

    // Subtle scientific azimuth ring at horizon
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * 16, 0.06, Math.sin(a) * 16));
    }
    const azRing = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.24,
      }),
    );
    this.surfaceGroup.add(azRing);

    // Three suns positioned dynamically on the sky dome
    const temps = [5900, 4250, 8200];
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 32, 20),
        this.createStarMaterial(temps[i]),
      );
      mesh.renderOrder = 3;
      mesh.add(this.createCoronaSprite(temps[i], 7.2));
      this.surfaceGroup.add(mesh);
      this.surfaceStarMeshes.push(mesh);
    }
  }

  private buildDarkForestAct(): void {
    // Sun origin beacon
    const sunBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 24, 16),
      this.createStarMaterial(5778),
    );
    sunBeacon.add(this.createCoronaSprite(5778, 3.6));
    this.darkForestGroup.add(sunBeacon);

    // Concentric galactic neighborhood scale rings (10, 25, 50, 100 light-years)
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
          opacity: r === 50 ? 0.28 : 0.13,
        }),
      );
      this.darkForestGroup.add(line);
    }

    // Expanding Earth Radio Broadcast Sphere (r = radioYear - 1936 light-years)
    this.radioSphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color("#6ec4db") },
          uOpacity: { value: 0.65 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.darkForestGroup.add(this.radioSphereMesh);
  }

  private syncDarkForestLandmarks(landmarks: LandmarkStar[]): void {
    if (this.landmarksBuilt || landmarks.length === 0) return;
    this.landmarksBuilt = true;
    const exoPts: number[] = [];

    for (const lm of landmarks) {
      const [r, g, b] = kelvinToRgb(lm.tempK);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(lm.fictionalMarker ? 0.42 : 0.36, 18, 12),
        new THREE.MeshBasicMaterial({
          color: lm.fictionalMarker ? "#e3b469" : new THREE.Color(r, g, b),
        }),
      );
      mesh.position.set(lm.position[0], lm.position[1], lm.position[2]);
      mesh.userData = { landmarkId: lm.id };
      if (!lm.fictionalMarker) {
        mesh.add(this.createCoronaSprite(lm.tempK, 2.5));
      }
      this.darkForestGroup.add(mesh);
      this.landmarkMarkers.set(lm.id, mesh);
      exoPts.push(lm.position[0], lm.position[1], lm.position[2]);
    }

    if (exoPts.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(exoPts, 3),
      );
      this.exoplanetPoints = new THREE.Points(
        geo,
        new THREE.PointsMaterial({
          color: "#6ec4db",
          size: 0.65,
          transparent: true,
          opacity: 0.85,
        }),
      );
      this.darkForestGroup.add(this.exoplanetPoints);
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
    this.geometryGroup.add(this.curvatureMesh);

    this.geodesicTriangleLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: "#e3b469",
        linewidth: 2,
      }),
    );
    this.geometryGroup.add(this.geodesicTriangleLine);

    // Quadrupole GW test-particle ring (h+ polarization)
    const ringCount = 48;
    const pts = new Float32Array(ringCount * 3);
    const ringGeo = new THREE.BufferGeometry();
    ringGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    this.gwRingPoints = new THREE.Points(
      ringGeo,
      new THREE.PointsMaterial({
        color: "#6ec4db",
        size: 0.09,
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.gwRingPoints.visible = false;
    this.geometryGroup.add(this.gwRingPoints);

    // Binary black hole pair at center when GW mode is enabled
    const bhMat = new THREE.MeshBasicMaterial({ color: "#020308" });
    const rimMat = new THREE.MeshBasicMaterial({
      color: "#e3b469",
      wireframe: true,
      transparent: true,
      opacity: 0.6,
    });
    for (const side of [-1, 1]) {
      const bh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 20, 14), bhMat);
      bh.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 10), rimMat));
      bh.position.x = side * 0.42;
      this.gwBinaryGroup.add(bh);
    }
    this.gwBinaryGroup.visible = false;
    this.geometryGroup.add(this.gwBinaryGroup);
  }

  private updateCurvatureGeometry(K: number, scale: number): void {
    const key = `${K.toFixed(2)}:${scale.toFixed(2)}`;
    if (key === this.lastCurvKey) return;
    this.lastCurvKey = key;

    // Morph surface mesh smoothly from Hyperbolic saddle (K=-1) -> Flat plane (K=0) -> Sphere (K=+1)
    const geo = this.curvatureMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const segs = 48;
    const R = 1.65;
    let idx = 0;
    for (let iy = 0; iy <= segs; iy++) {
      const v = iy / segs; // 0..1
      for (let ix = 0; ix <= segs; ix++) {
        const u = ix / segs; // 0..1
        const px = (u - 0.5) * 3.6;
        const pz = (v - 0.5) * 3.6;
        if (K >= 0) {
          // Interpolate flat disk to true sphere of radius R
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
          // Hyperbolic saddle (negative Gaussian curvature)
          const t = -K;
          const sy = t * 0.36 * (px * px - pz * pz) * 0.42;
          pos.setXYZ(idx, px, sy, pz);
        }
        idx++;
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();

    // Update exact geodesic triangle from src/domain/geometry.ts
    const kind = K > 0.35 ? "sphere" : K < -0.35 ? "hyperbolic" : "flat";
    const tri = createTriangle(kind, scale);
    const triPts: THREE.Vector3[] = [];
    for (const edge of tri.paths) {
      for (const p of edge) {
        if (kind === "sphere") {
          const r2 = p.x * p.x + p.y * p.y;
          const z = Math.sqrt(Math.max(0, 1 - r2));
          triPts.push(new THREE.Vector3(p.x * (R + 0.03), -p.y * (R + 0.03), z * (R + 0.03)));
        } else if (kind === "hyperbolic") {
          const x = p.x * 1.7;
          const z = p.y * 1.7;
          const y = 0.36 * (x * x - z * z) * 0.42 + 0.05;
          triPts.push(new THREE.Vector3(x, y, z));
        } else {
          triPts.push(new THREE.Vector3(p.x * 1.65, 0.05, p.y * 1.65));
        }
      }
    }
    if (triPts.length > 0) triPts.push(triPts[0].clone());
    this.geodesicTriangleLine.geometry.dispose();
    this.geodesicTriangleLine.geometry = new THREE.BufferGeometry().setFromPoints(
      triPts,
    );
  }

  private buildDimensionsAct(): void {
    // 1) 4D Hyperslice group: Tesseract + Nested 4D Vault
    const edgeVerts = new Float32Array(TESSERACT_EDGES.length * 2 * 3);
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute("position", new THREE.BufferAttribute(edgeVerts, 3));
    this.tesseractLines = new THREE.LineSegments(
      tGeo,
      new THREE.LineBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.72,
      }),
    );
    this.slice4DGroup.add(this.tesseractLines);

    // Outer 3D vault shell (cross-section of 4-sphere at hyperplane w = sliceW)
    this.vaultOuterShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshStandardMaterial({
        color: "#33587a",
        transparent: true,
        opacity: 0.28,
        roughness: 0.35,
        metalness: 0.25,
        wireframe: false,
        side: THREE.DoubleSide,
      }),
    );
    this.slice4DGroup.add(this.vaultOuterShell);

    this.vaultSliceRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.018, 12, 64),
      new THREE.MeshBasicMaterial({ color: "#e3b469" }),
    );
    this.vaultSliceRing.rotation.x = Math.PI / 2;
    this.slice4DGroup.add(this.vaultSliceRing);

    // Inner core (stays at w=0 while 3D shell moves away along w -> escapes without crossing boundary!)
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

    // 2) 2D Projection Collapse group (Solar System swept by projection plane π: R³ -> R²)
    const flatSun = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 32, 20),
      this.createStarMaterial(5778),
    );
    this.flatten2DGroup.add(flatSun);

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

    // Iridescent projection plane π(x, y, z) = (x, 0, z)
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
    this.flatten2DGroup.add(this.flattenPlane);

    this.dimensionsGroup.add(this.slice4DGroup, this.flatten2DGroup);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent): void => {
    // Only treat short clicks (not camera orbit drags) as 3D raycast selection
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

    // Clamp polar angle cleanly on planetary surface so user doesn't clip under ground
    this.controls.maxPolarAngle =
      act === "surface-sky" ? Math.PI * 0.52 : Math.PI * 0.96;
    this.controls.minDistance = act === "surface-sky" ? 1.5 : 0.6;
    this.controls.maxDistance = act === "dark-forest" ? 360 : 85;
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private projectToScreen(pos: THREE.Vector3): {
    x: number;
    y: number;
    visible: boolean;
  } {
    const v = pos.clone().project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: v.z > -1 && v.z < 1 && v.x > -1.05 && v.x < 1.05 && v.y > -1.05 && v.y < 1.05,
    };
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    const state = useObservatoryStore.getState();

    // Update animated stellar photosphere shaders
    for (const sh of this.starShaders) {
      sh.uniforms.uTime.value = elapsed;
    }

    // Act transition / camera reset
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
        if (m) this.flyToPoint(m.position, state.selectedSolarBody === "sun" ? 4.5 : 2.6);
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
      if (state.solarPlaying) {
        const nextY = (state.solarYears + dt * state.solarSpeed) % 165;
        useObservatoryStore.setState({ solarYears: nextY });
      }
      if (state.lightPulseActive) {
        const nextH = (state.lightPulseHours + dt * 2.2) % 26;
        useObservatoryStore.setState({ lightPulseHours: nextH });
      }

      const snap = systemSnapshot("solar", useObservatoryStore.getState().solarYears);
      for (const b of snap.bodies) {
        const mesh = this.solarMeshes.get(b.id);
        if (!mesh) continue;
        const p = solarScalePoint(
          b.position.x,
          b.position.y,
          b.position.z,
          state.solarPhysicalScale,
        );
        mesh.position.copy(p);
        mesh.rotation.y += dt * 0.25;

        if (
          b.id === state.selectedSolarBody ||
          b.id === "earth" ||
          b.id === "jupiter" ||
          b.id === "neptune"
        ) {
          const scr = this.projectToScreen(p.clone().add(new THREE.Vector3(0, 0.45, 0)));
          labels.push({
            id: `solar-${b.id}`,
            text:
              state.locale === "zh-CN"
                ? ({ sun: "太阳", mercury: "水星", venus: "金星", earth: "地球", mars: "火星", jupiter: "木星", saturn: "土星", uranus: "天王星", neptune: "海王星" }[b.id] ?? b.name)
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

      // Real JPL Horizons Voyager 1 / 2 / New Horizons
      this.syncSpacecraftMarkers(state.spacecraft, state.solarPhysicalScale);
      for (const sc of state.spacecraft) {
        const m = this.spacecraftMarkers.get(sc.id);
        if (!m) continue;
        const scr = this.projectToScreen(
          m.position.clone().add(new THREE.Vector3(0, 0.35, 0)),
        );
        labels.push({
          id: `sc-${sc.id}`,
          text: sc.name[state.locale],
          subtext: `${sc.distanceAu.toFixed(1)} AU`,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: true,
        });
      }

      // Light-speed spherical wave front (1 light-hour = 7.21436 AU)
      const pulseHours = useObservatoryStore.getState().lightPulseHours;
      const pulseAu = pulseHours * 7.21436;
      const visualPulseR = state.solarPhysicalScale
        ? pulseAu * 0.42
        : 1.35 + 2.65 * Math.log1p(pulseAu);
      this.lightPulseShell.visible = state.lightPulseActive;
      this.lightPulseShell.scale.setScalar(Math.max(0.2, visualPulseR));
    }

    // --- ACT 2: THREE SUNS 3D N-BODY ---
    if (state.act === "three-suns") {
      if (
        state.triplePreset !== this.lastTriplePreset ||
        state.sim.time < this.lastTripleSimTime
      ) {
        this.lastTriplePreset = state.triplePreset;
        this.resetTripleTrails();
      }
      const advanced = state.sim.time > this.lastTripleSimTime + 1e-6;
      this.lastTripleSimTime = state.sim.time;

      const bodies = state.sim.bodies;
      const ghosts = state.sim.ghostBodies;

      for (let i = 0; i < Math.min(bodies.length, this.tripleMeshes.length); i++) {
        const b = bodies[i];
        const mesh = this.tripleMeshes[i];
        mesh.position.set(b.pos[0], b.pos[1], b.pos[2]);

        // Update star color dynamically if preset changed
        if (b.kind === "star" && mesh.material instanceof THREE.ShaderMaterial) {
          const [r, g, bl] = kelvinToRgb(b.tempK);
          (mesh.material.uniforms.uColor.value as THREE.Color).setRGB(r, g, bl);
        }

        if (advanced) {
          this.appendTrailPoint(this.tripleTrails[i], b.pos[0], b.pos[1], b.pos[2]);
        }

        // Velocity vector arrows (L2/L3)
        const arrow = this.velocityArrows[i];
        arrow.visible = state.showVectors || state.depth !== "L1";
        if (arrow.visible) {
          const speed = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
          if (speed > 1e-4) {
            arrow.position.set(b.pos[0], b.pos[1], b.pos[2]);
            arrow.setDirection(
              new THREE.Vector3(b.vel[0], b.vel[1], b.vel[2]).normalize(),
            );
            arrow.setLength(Math.min(1.6, speed * 0.7), 0.16, 0.08);
          }
        }

        // Twin ghost bodies (butterfly effect Δv)
        const gMesh = this.tripleGhostMeshes[i];
        const gTrail = this.tripleGhostTrails[i];
        if (ghosts && ghosts[i] && state.perturbationVx > 0) {
          gMesh.visible = true;
          gTrail.line.visible = true;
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
      }

      // Newtonian effective potential grid Φ_eff(x, z)
      this.potentialMesh.visible = state.showPotentialGrid;
      if (state.showPotentialGrid) {
        const pos = this.potentialMesh.geometry.attributes
          .position as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const x = pos.getX(k);
          const z = pos.getZ(k);
          let phi = 0;
          for (let i = 0; i < 3; i++) {
            const b = bodies[i];
            if (!b || b.mass <= 0) continue;
            const d = Math.hypot(x - b.pos[0], z - b.pos[2]) + 0.55;
            phi -= b.mass / d;
          }
          pos.setY(k, Math.max(-2.1, phi * 0.65));
        }
        pos.needsUpdate = true;
      }
    }

    // --- ACT 3: PLANETARY SURFACE SKY ---
    if (state.act === "surface-sky") {
      const sky = state.sim.sky;
      const tempNorm = Math.max(
        0,
        Math.min(1, (sky.equilibriumTempK - 160) / 300),
      );
      this.skyDomeMat.uniforms.uTempNorm.value = tempNorm;

      const dirs = this.skyDomeMat.uniforms.uStarDirs.value as THREE.Vector3[];
      const cols = this.skyDomeMat.uniforms.uStarColors.value as THREE.Color[];
      const fluxes = this.skyDomeMat.uniforms.uStarFlux.value as number[];

      // Center azimuth around the brightest sun so the 3 suns frame cleanly over the horizon
      let anchorAzDeg = 0;
      let bestFlux = -1;
      for (const s of sky.stars) {
        if (s.altitudeDeg > -5 && s.flux > bestFlux) {
          bestFlux = s.flux;
          anchorAzDeg = s.azimuthDeg;
        }
      }

      for (let i = 0; i < 3; i++) {
        const s = sky.stars[i];
        const mesh = this.surfaceStarMeshes[i];
        if (!s || !mesh) continue;
        // Map live altitudes cleanly into the observable horizon band (7°..27°) above the mountain ridge
        const altDeg = 7 + Math.max(0, Math.min(1, (s.altitudeDeg + 15) / 90)) * 20;
        const alt = THREE.MathUtils.degToRad(altDeg);
        const relAz =
          THREE.MathUtils.degToRad(
            ((s.azimuthDeg - anchorAzDeg + 540) % 360) - 180,
          ) *
            0.22 +
          (i - 1) * 0.28 +
          0.14;
        const dx = Math.cos(alt) * Math.sin(relAz);
        const dy = Math.sin(alt);
        const dz = -Math.cos(alt) * Math.cos(relAz);
        dirs[i].set(dx, dy, dz).normalize();
        const [r, g, b] = kelvinToRgb(s.tempK);
        cols[i].setRGB(r, g, b);
        fluxes[i] = s.flux;

        const domeR = 52;
        mesh.position.set(dx * domeR, dy * domeR, dz * domeR);
        const visualR = Math.max(1.15, Math.min(3.6, s.angularRadiusDeg * 0.34));
        mesh.scale.setScalar(visualR);
        mesh.visible = true;
      }

      // Shift terrain tint subtly with Era temperature (icy blue-slate -> warm basalt -> glowing ember)
      const colCold = new THREE.Color("#1a2434");
      const colStable = new THREE.Color("#2b323b");
      const colHot = new THREE.Color("#4a2920");
      this.surfaceTerrainMat.color.copy(
        tempNorm < 0.5
          ? colCold.clone().lerp(colStable, tempNorm * 2)
          : colStable.clone().lerp(colHot, (tempNorm - 0.5) * 2),
      );
    }

    // --- ACT 4: DARK FOREST & GAIA NEIGHBORHOOD ---
    if (state.act === "dark-forest") {
      this.syncDarkForestLandmarks(state.landmarks);
      const radioRadius = Math.max(0.5, state.radioYear - 1936);
      this.radioSphereMesh.scale.setScalar(radioRadius);

      for (const lm of state.landmarks) {
        if (!lm.highlight && lm.id !== state.selectedLandmarkId) continue;
        const p = new THREE.Vector3(lm.position[0], lm.position[1], lm.position[2]);
        const scr = this.projectToScreen(p.clone().add(new THREE.Vector3(0, 1.1, 0)));
        labels.push({
          id: `lm-${lm.id}`,
          text: lm.name[state.locale],
          subtext: `${lm.distLy.toFixed(1)} ly`,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: lm.id === state.selectedLandmarkId || Boolean(lm.fictionalMarker),
        });
      }
    }

    // --- ACT 4: STRONG FORCE, DROPLET & NUCLEAR PASTA ---
    if (state.act === "droplet-qcd") {
      this.dropletScene.update(dt, elapsed, state.dropletView, state.pastaLogDensity);
    }

    // --- ACT 6: RELATIVISTIC PHOTOID & TIME DILATION ---
    if (state.act === "photoid-time") {
      this.photoidScene.update(elapsed, state.photoidMassExp, state.photoidSpeedNines);
    }

    // --- ACT 7: CURVATURE, WARP DRIVE, GW & COSMOLOGY ---
    if (state.act === "geometry-cosmos") {
      this.curvatureMesh.visible = !state.warpMode;
      this.geodesicTriangleLine.visible = !state.warpMode;
      this.warpOverlay.group.visible = state.warpMode;

      if (state.warpMode) {
        this.warpOverlay.update(state.warpBeta, elapsed);
      } else {
        this.updateCurvatureGeometry(state.curvatureK, state.triangleScale);
        this.curvatureMesh.rotation.y += dt * 0.08;
        this.geodesicTriangleLine.rotation.y = this.curvatureMesh.rotation.y;
      }

      this.gwRingPoints.visible = state.gwRipples && !state.warpMode;
      this.gwBinaryGroup.visible = state.gwRipples && !state.warpMode;
      if (state.gwRipples && !state.warpMode) {
        this.gwBinaryGroup.rotation.z = elapsed * 2.4;
        const pts = this.gwRingPoints.geometry.attributes
          .position as THREE.BufferAttribute;
        const strain = 0.24 * Math.sin(elapsed * 4.8);
        for (let i = 0; i < pts.count; i++) {
          const a = (i / pts.count) * Math.PI * 2;
          const r0 = 2.35;
          pts.setXYZ(
            i,
            Math.cos(a) * r0 * (1 + strain),
            Math.sin(a) * r0 * (1 - strain),
            0,
          );
        }
        pts.needsUpdate = true;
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
      this.redemptionScene.update(elapsed, state.cccProgress, state.calabiYauAlpha);
    }

    // --- ACT 6: 4D HYPERSLICE & 2D PROJECTION ---
    if (state.act === "dimensions") {
      this.slice4DGroup.visible = state.dimMode === "slice4d";
      this.flatten2DGroup.visible = state.dimMode === "flatten2d";

      if (state.dimMode === "slice4d") {
        const autoRot = elapsed * 0.28;
        const proj3 = TESSERACT_VERTS.map((v) =>
          project4Dto3D(
            rotate4D(v, state.rotXW + autoRot, state.rotYW + autoRot * 0.6, 0.35),
            3.3,
          ),
        );
        const attr = this.tesseractLines.geometry.attributes
          .position as THREE.BufferAttribute;
        let k = 0;
        for (const [i, j] of TESSERACT_EDGES) {
          attr.setXYZ(k++, proj3[i][0], proj3[i][1], proj3[i][2]);
          attr.setXYZ(k++, proj3[j][0], proj3[j][1], proj3[j][2]);
        }
        attr.needsUpdate = true;

        // 4-Sphere Vault Slice at hyperplane w = sliceW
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
        // 2D Projection collapse sweep π(x, y, z) = (x, 0, z)
        const f = state.flattenProgress;
        this.flattenPlane.position.y = 0;
        (this.flattenPlane.material as THREE.MeshBasicMaterial).opacity =
          0.12 + 0.32 * f;

        for (const p of this.flattenPlanets) {
          const angle = elapsed * p.speed + p.phase;
          const x = Math.cos(angle) * p.radius;
          const y3d = Math.sin(angle) * p.radius * Math.sin(p.incl);
          const z = Math.sin(angle) * p.radius * Math.cos(p.incl);
          // Smooth collapse into the 2D projection plane
          const collapse = Math.min(1, Math.max(0, f * 1.35 - (p.radius - 1) * 0.08));
          p.mesh.position.set(x, y3d * (1 - collapse), z);
          p.mesh.scale.set(1 + collapse * 0.35, Math.max(0.03, 1 - collapse * 0.96), 1 + collapse * 0.35);
          p.orbit.scale.set(1, Math.max(0.001, 1 - collapse), 1);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.onLabels(labels);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();
    this.coronaTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
