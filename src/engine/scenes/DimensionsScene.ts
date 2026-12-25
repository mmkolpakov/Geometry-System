/**
 * Act 08 — True 4D Hyperplane Slicing (Tesseract, 16-Cell, 24-Cell, Hopf Fibration,
 * Blue Space 3-Sphere Droplet Vault) and Unified y=0 Dual-Vector Foil 2D Collapse.
 */

import * as THREE from "three";
import { createRadialPsfPointsMaterial } from "../shaders/materialRegistry";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncDimensionsConsequence } from "../../state/liveConsequence";
import { ASTRO } from "../../domain/constants";
import {
  hypersphereSliceRadius,
  project4Dto3D,
  type Vec4,
} from "../../domain/frontier";
import {
  POLYTOPES_4D,
  rotate4DFull,
  slicePolytope4D,
  writeHopfFibrationSegments,
  type PolytopeId,
} from "../../domain/geometry4d";
import { SYSTEM_BODIES } from "../../domain/systems";
import {
  useObservatoryStore,
  type ObservatoryState,
} from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  DUAL_VECTOR_FOIL_FRAGMENT,
  DUAL_VECTOR_FOIL_VERTEX,
  POLYTOPE_STRUT_4D_FRAGMENT,
  POLYTOPE_STRUT_4D_VERTEX,
  SLICE_4D_STRUT_FRAGMENT,
  SLICE_4D_STRUT_VERTEX,
  SPHERE_VAULT_4D_FRAGMENT,
  SPHERE_VAULT_4D_VERTEX,
  UNFOLD_2D_FRAGMENT,
  UNFOLD_2D_VERTEX,
  createAtmosphereRimMaterial,
  createWaveShellMaterial,
} from "../shaders";
import { buildCurvatureStarship } from "../spacecraftModels";
import { DEG2RAD, PLANET_VISUALS, solarScaleRadius } from "./solar/solarConfig";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import {
  getPlanetCanonicalPhases,
  getPlanetInclinationsDeg,
  getPlanetSpinRates,
  SOLAR_SYSTEM_PRESET,
} from "../../data/starSystems";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";

const MAX_POLYTOPE_VERTS = 24;
const MAX_POLYTOPE_EDGES = 96;
const MAX_SLICE_VERTS = 1200;
const MAX_SLICE_EDGE_VERTS = 512;
const HOPF_LAT = 4;
const HOPF_PER = 8;
const HOPF_STEPS = 96;
const FLATTEN_PLANET_SPIN_RATES: Readonly<Record<string, number>> = getPlanetSpinRates(
  SOLAR_SYSTEM_PRESET,
  true,
);

export interface CanonicalFlattenPlanetSpec {
  id: string;
  r: number;
  size: number;
  color: string;
  texFile: string | null;
  useUranusTex?: boolean;
  hasClouds?: boolean;
  ringTilt?: number | undefined;
  ringOuterMult?: number | undefined;
  isPluto?: boolean;
  speed: number;
  incl: number;
  phase: number;
}

/** Shared Act-01 Solar System SSOT projected for Act 08 3D->2D collapse with guaranteed zero-overlap clearances at 1.72x 2D spread. */
export const FLATTEN_2D_SPREAD_MAX = 1.72;
export const FLATTEN_SUN_RADIUS = PLANET_VISUALS.sun.radius * 0.42;
export const FLATTEN_SUN_SPREAD_MAX = 1.48;
export const FLATTEN_ORBIT_SCALE = 0.42;
export const FLATTEN_BODY_SCALE = 0.35;

const J2000_INCLINATION_DEG: Readonly<Record<string, number>> =
  getPlanetInclinationsDeg(SOLAR_SYSTEM_PRESET);

const CANONICAL_PHASES: Readonly<Record<string, number>> =
  getPlanetCanonicalPhases(SOLAR_SYSTEM_PRESET);

export function buildCanonicalFlattenSolarSpec(): CanonicalFlattenPlanetSpec[] {
  const planets = SYSTEM_BODIES.solar.filter((b) => b.kind === "planet");
  const out: CanonicalFlattenPlanetSpec[] = planets.map((body) => {
    const vis = PLANET_VISUALS[body.id];
    const r = solarScaleRadius(body.semimajorAu ?? 1, false) * FLATTEN_ORBIT_SCALE;
    const size = (vis?.radius ?? 0.12) * FLATTEN_BODY_SCALE;
    const isSaturn = body.id === "saturn";
    const isUranus = body.id === "uranus";
    const period = Math.max(0.2, body.periodYears ?? 1);
    return {
      id: body.id,
      r,
      size,
      color: body.color,
      texFile: vis?.texFile ?? null,
      useUranusTex: isUranus,
      hasClouds: body.id === "earth",
      ringTilt: isSaturn ? vis.obliquityRad : isUranus ? 1.38 : undefined,
      ringOuterMult: isSaturn ? 2.25 : isUranus ? 1.85 : undefined,
      speed: Math.min(1.65, Math.max(0.11, 0.85 / Math.sqrt(period))),
      incl: (J2000_INCLINATION_DEG[body.id] ?? 0) * DEG2RAD,
      phase: CANONICAL_PHASES[body.id] ?? 0,
    };
  });
  // Pluto & Museum of Earth (39.48 AU canonical semi-major axis, scaled via shared solarScaleRadius)
  out.push({
    id: "pluto",
    r: solarScaleRadius(39.48, false) * FLATTEN_ORBIT_SCALE,
    size: 0.075 * FLATTEN_BODY_SCALE,
    color: "#c9b5a0",
    texFile: "pluto.jpg",
    isPluto: true,
    speed: 0.09,
    incl: J2000_INCLINATION_DEG.pluto * DEG2RAD,
    phase: CANONICAL_PHASES.pluto,
  });
  return out;
}

export class DimensionsScene implements ISceneController {
  readonly actId = "dimensions" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("dimensions");

  private slice4DGroup = new THREE.Group();
  private flatten2DGroup = new THREE.Group();

  // Polytope wireframe + exact hyperplane crystal slice
  private polytopeStruts: THREE.InstancedMesh;
  private polytopeBeads: THREE.InstancedMesh;
  private sliceSolidGeo: THREE.BufferGeometry;
  private sliceSolidMat: THREE.ShaderMaterial;
  private sliceSolidMesh: THREE.Mesh;
  private sliceEdgeGeo: THREE.BufferGeometry;
  private sliceEdgeLines: THREE.LineSegments;
  private sliceRefRing: THREE.Mesh;

  // Hopf fibration S^1 -> S^3 -> S^2 linked fibers (batched single draw call)
  private hopfGroup = new THREE.Group();
  private hopfSegments: THREE.LineSegments;
  private lastHopfAngles = { xw: NaN, yw: NaN, zw: NaN, xy: NaN, yz: NaN };

  // Blue Space 4D Droplet Ambush 3-sphere vault
  private vaultGroup = new THREE.Group();
  private vaultOuterShell: THREE.Mesh;
  private vaultMat: THREE.ShaderMaterial;
  private droplet4DHull: THREE.Mesh;
  private vaultCore = new THREE.Group();
  private vaultSliceRing: THREE.Mesh;
  private tombRing: THREE.Mesh;
  private tombEvapRing: THREE.Mesh;
  private tombEvapMat: THREE.MeshBasicMaterial;
  private blueSpaceMount = new THREE.Group();
  private singerTrailLine: THREE.Line;
  private singerTrailMat: THREE.LineBasicMaterial;
  private singerOriginLocal = new THREE.Vector3(10.8, 2.45, -2.85);
  private sliceMotes: THREE.Points;
  private beltPts: THREE.Points;
  private vaultPhase = 0;
  private disposed = false;

  // Unified y=0 Dual-Vector Foil 2D projection collapse
  private flatSunMesh: THREE.Mesh;
  private haloEscapeShip = new THREE.Group();
  private haloCoils: THREE.MeshBasicMaterial[] = [];
  private haloPlumeMat: THREE.ShaderMaterial | null = null;
  private flattenPlane: THREE.Mesh;
  private infallCurtain: THREE.Mesh;
  private infallCurtainMat: THREE.ShaderMaterial;
  private foilCard: THREE.Mesh;
  private flattenPlaneMat: THREE.ShaderMaterial;
  private haloWakeMat: THREE.ShaderMaterial;
  private localFlatten = useObservatoryStore.getState().flattenProgress;
  private flattenOrbitTime = 0;
  private lastStoreFlatten = this.localFlatten;
  private lastFlattenSyncMs = 0;
  private autoRotPhase = 0;
  private lastSliceCacheKey = "";
  private flattenPlanets: {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    clouds: THREE.Mesh | null;
    atmoShell: THREE.Mesh | null;
    atmoMat: THREE.ShaderMaterial | null;
    atmoRadiusMult: number;
    atmoBaseIntensity: number;
    museumHalo: THREE.Mesh | null;
    vault: THREE.Group | null;
    ring: THREE.Mesh | null;
    ringTilt: number;
    orbit: THREE.Line;
    radius: number;
    speed: number;
    spinRate: number;
    incl: number;
    phase: number;
  }[] = [];

  private tmpRot4: Vec4[] = Array.from({ length: MAX_POLYTOPE_VERTS }, () => [0, 0, 0, 0]);
  private tmpProj3: [number, number, number][] = Array.from(
    { length: MAX_POLYTOPE_VERTS },
    () => [0, 0, 0],
  );
  private dummy = new THREE.Object3D();
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpUp = new THREE.Vector3(0, 1, 0);
  private tmpColA = new THREE.Color("#4ebde0");
  private tmpColB = new THREE.Color("#f2be6b");
  private tmpColC = new THREE.Color();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;

    // 1) Volumetric Instanced Luminous 4D Struts + Vertices for 4D Polytopes (HDR w-depth glow)
    const strutGeo = new THREE.CylinderGeometry(0.017, 0.017, 1, 8);
    this.polytopeStruts = new THREE.InstancedMesh(
      strutGeo,
      new THREE.ShaderMaterial({
        vertexShader: POLYTOPE_STRUT_4D_VERTEX,
        fragmentShader: POLYTOPE_STRUT_4D_FRAGMENT,
        uniforms: { uTime: ctx.uGlobalTime },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      MAX_POLYTOPE_EDGES,
    );
    this.polytopeStruts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.polytopeStruts.frustumCulled = false;
    this.slice4DGroup.add(this.polytopeStruts);

    this.polytopeBeads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.044, 12, 10),
      new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.92 }),
      MAX_POLYTOPE_VERTS,
    );
    this.polytopeBeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.polytopeBeads.frustumCulled = false;
    this.slice4DGroup.add(this.polytopeBeads);

    // Exact solid hyperplane cross-section (Tessellated Polyhedron + Crisp Edges)
    this.sliceSolidGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(MAX_SLICE_VERTS * 3), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = new THREE.BufferAttribute(new Float32Array(MAX_SLICE_VERTS * 3), 3);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    this.sliceSolidGeo.setAttribute("position", posAttr);
    this.sliceSolidGeo.setAttribute("normal", normAttr);
    this.sliceSolidGeo.setDrawRange(0, 0);

    this.sliceSolidMat = new THREE.ShaderMaterial({
      vertexShader: SLICE_4D_STRUT_VERTEX,
      fragmentShader: SLICE_4D_STRUT_FRAGMENT,
      uniforms: {
        uSliceW: { value: 0 },
        uOpacity: { value: 0.9 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.sliceSolidMesh = new THREE.Mesh(this.sliceSolidGeo, this.sliceSolidMat);
    this.sliceSolidMesh.frustumCulled = false;
    this.slice4DGroup.add(this.sliceSolidMesh);

    this.sliceEdgeGeo = new THREE.BufferGeometry();
    const edgeAttr = new THREE.BufferAttribute(new Float32Array(MAX_SLICE_EDGE_VERTS * 3), 3);
    edgeAttr.setUsage(THREE.DynamicDrawUsage);
    this.sliceEdgeGeo.setAttribute("position", edgeAttr);
    this.sliceEdgeGeo.setDrawRange(0, 0);
    this.sliceEdgeLines = new THREE.LineSegments(
      this.sliceEdgeGeo,
      new THREE.LineBasicMaterial({ color: "#dff7ff", transparent: true, opacity: 0.92 }),
    );
    this.sliceEdgeLines.frustumCulled = false;
    this.slice4DGroup.add(this.sliceEdgeLines);

    this.sliceRefRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.008, 8, 72),
      new THREE.MeshBasicMaterial({ color: "#4ebde0", transparent: true, opacity: 0.28 }),
    );
    this.sliceRefRing.rotation.x = Math.PI / 2;
    this.slice4DGroup.add(this.sliceRefRing);

    // 2) Pre-allocated Linked Hopf Fibration Fibers S^1 -> S^3 -> S^2 (1 batched draw call)
    const hopfSegCount = HOPF_LAT * HOPF_PER * HOPF_STEPS;
    const hopfPos = new Float32Array(hopfSegCount * 2 * 3);
    const hopfCol = new Float32Array(hopfSegCount * 2 * 3);
    const hopfColor = new THREE.Color();
    let cPtr = 0;
    for (let li = 0; li < HOPF_LAT; li++) {
      hopfColor.lerpColors(this.tmpColA, this.tmpColB, (li + 0.5) / HOPF_LAT);
      const vertsInLat = HOPF_PER * HOPF_STEPS * 2;
      for (let v = 0; v < vertsInLat; v++) {
        hopfCol[cPtr++] = hopfColor.r;
        hopfCol[cPtr++] = hopfColor.g;
        hopfCol[cPtr++] = hopfColor.b;
      }
    }
    const hopfGeo = new THREE.BufferGeometry();
    const hopfPosAttr = new THREE.BufferAttribute(hopfPos, 3);
    hopfPosAttr.setUsage(THREE.DynamicDrawUsage);
    hopfGeo.setAttribute("position", hopfPosAttr);
    hopfGeo.setAttribute("color", new THREE.BufferAttribute(hopfCol, 3));
    this.hopfSegments = new THREE.LineSegments(
      hopfGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }),
    );
    this.hopfSegments.frustumCulled = false;
    this.hopfGroup.add(this.hopfSegments);
    this.slice4DGroup.add(this.hopfGroup);

    // 3) Blue Space 4D Droplet Ambush Vault (S^3 w-sliced sphere + cutaway strong-force core)
    this.vaultMat = new THREE.ShaderMaterial({
      vertexShader: SPHERE_VAULT_4D_VERTEX,
      fragmentShader: SPHERE_VAULT_4D_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uSliceW: { value: 0 },
        uOpacity: { value: 0.88 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.vaultOuterShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 40, 28),
      this.vaultMat,
    );
    this.vaultGroup.add(this.vaultOuterShell);

    const mCount = 96;
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      const a = (i / mCount) * Math.PI * 2;
      const r = 0.88 + (i % 5) * 0.06;
      mPos[3 * i] = Math.cos(a) * r;
      mPos[3 * i + 1] = ((i % 7) - 3) * 0.06;
      mPos[3 * i + 2] = Math.sin(a) * r;
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    this.sliceMotes = new THREE.Points(
      mGeo,
      createRadialPsfPointsMaterial({
        color: "#8ce2ff",
        map: assets.coronaTex,
        size: 0.09,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.vaultGroup.add(this.sliceMotes);

    const dropPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI;
      const r =
        i === 0 || i === 40
          ? 0
          : Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.72) * 0.56;
      const y = -Math.cos(t) * 0.84 + 0.08;
      dropPts.push(new THREE.Vector2(r, y));
    }
    const dropCutGeo = new THREE.LatheGeometry(dropPts, 48, 0, Math.PI * 1.42);
    dropCutGeo.rotateZ(-Math.PI / 2);
    this.droplet4DHull = new THREE.Mesh(
      dropCutGeo,
      new THREE.MeshPhysicalMaterial({
        color: "#e6f2ff",
        metalness: 1.0,
        roughness: 0.04,
        clearcoat: 1.0,
        envMap: assets.envMap,
        envMapIntensity: 1.45,
        side: THREE.DoubleSide,
      }),
    );
    this.vaultGroup.add(this.droplet4DHull);

    this.vaultSliceRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({ color: PALETTE.amber }),
    );
    this.vaultSliceRing.rotation.x = Math.PI / 2;
    this.vaultGroup.add(this.vaultSliceRing);

    const ringMat = new THREE.MeshStandardMaterial({
      color: "#d9a650",
      normalMap: assets.metalNormalTex,
      roughness: 0.26,
      metalness: 0.85,
      envMap: assets.envMap,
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
        createWaveShellMaterial(new THREE.Color(0.55, 1.25, 1.65), 0.85),
      ),
    );
    this.vaultGroup.add(this.vaultCore);

    // Book III 4D Tomb megastructure: 3 nested, fractured ancient bronze/obsidian ring arcs + Blue Space cruiser
    const tombMat = new THREE.MeshStandardMaterial({
      color: "#c8a464",
      metalness: 0.88,
      roughness: 0.28,
      emissive: "#523a12",
      emissiveIntensity: 0.42,
      envMap: assets.envMap,
    });
    const tombObsidianMat = new THREE.MeshStandardMaterial({
      color: "#2b3240",
      metalness: 0.78,
      roughness: 0.34,
      emissive: "#16243a",
      emissiveIntensity: 0.32,
      envMap: assets.envMap,
    });
    this.tombRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.032, 12, 72, Math.PI * 1.62),
      tombMat,
    );
    this.tombRing.rotation.set(0.38, -0.45, 0.18);
    const tombMidArc = new THREE.Mesh(
      new THREE.TorusGeometry(1.78, 0.024, 10, 64, Math.PI * 1.38),
      tombObsidianMat,
    );
    tombMidArc.rotation.set(-0.62, 0.54, 1.15);
    const tombInnerArc = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.018, 10, 56, Math.PI * 1.18),
      tombMat,
    );
    tombInnerArc.rotation.set(0.84, 0.78, -0.48);
    this.tombRing.add(tombMidArc, tombInnerArc);
    this.vaultGroup.add(this.tombRing);

    // Book III 4D Tomb "drying puddle" evaporating 4D-bubble horizon ring
    this.tombEvapMat = new THREE.MeshBasicMaterial({
      color: "#d99b4e",
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.tombEvapRing = new THREE.Mesh(
      new THREE.RingGeometry(2.18, 2.34, 72),
      this.tombEvapMat,
    );
    this.tombEvapRing.rotation.set(0.38, -0.45, 0.18);
    this.vaultGroup.add(this.tombEvapRing);

    this.blueSpaceMount.position.set(-1.72, 0.42, 0.78);
    this.blueSpaceMount.rotation.set(0.08, -0.34, -0.06);
    const vaultKeyLight = new THREE.PointLight("#d8eeff", 3.4, 12, 1.2);
    vaultKeyLight.position.set(-1.2, 1.4, 2.2);
    this.vaultGroup.add(this.blueSpaceMount, vaultKeyLight);
    void assets.loadNormalizedGLB("./models/natural_selection_cruiser.glb", 0.78).then((cruiser) => {
      if (!cruiser || this.disposed) return;
      this.blueSpaceMount.add(cruiser);
    });

    this.slice4DGroup.add(this.vaultGroup);

    // 4) Unified y=0 Dual-Vector Foil 2D Collapse group
    this.flatSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(FLATTEN_SUN_RADIUS, 36, 24),
      ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K),
    );
    const flatSunLight = new THREE.PointLight("#fff2d6", 3.6, 24, 0.25);
    this.flatten2DGroup.add(this.flatSunMesh, flatSunLight);

    // Subtle Main Asteroid Belt matching Act 01 (2.2..3.2 AU mapped through shared solarScaleRadius)
    const beltCount = ctx.isSoftwareRenderer ? 180 : 420;
    const beltPos = new Float32Array(beltCount * 3);
    for (let i = 0; i < beltCount; i++) {
      const u = ((i * 2654435761) >>> 0) / 4294967296;
      const v = (((i + 7919) * 1597334677) >>> 0) / 4294967296;
      const aAu = 2.2 + u * 1.02;
      const rBelt = solarScaleRadius(aAu, false) * FLATTEN_ORBIT_SCALE;
      const ang = (i / beltCount) * Math.PI * 2 + v * 0.28;
      beltPos[i * 3] = Math.cos(ang) * rBelt;
      beltPos[i * 3 + 1] = (v - 0.5) * 0.06;
      beltPos[i * 3 + 2] = Math.sin(ang) * rBelt;
    }
    const beltGeo = new THREE.BufferGeometry();
    beltGeo.setAttribute("position", new THREE.BufferAttribute(beltPos, 3));
    this.beltPts = new THREE.Points(
      beltGeo,
      createRadialPsfPointsMaterial({
        color: "#8f8578",
        size: 0.022,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    this.flatten2DGroup.add(this.beltPts);

    // Full canonical Solar System reused directly from Act 01 SSOT (zero duplicated planet tables, zero 2D overlaps)
    const spec = buildCanonicalFlattenSolarSpec();
    for (let i = 0; i < spec.length; i++) {
      const s = spec[i];
      const map = s.texFile
        ? assets.loadImageTexture(`./textures/${s.texFile}`)
        : s.useUranusTex
          ? assets.uranusTex
          : assets.mercuryTex;
      const mat = new THREE.ShaderMaterial({
        vertexShader: UNFOLD_2D_VERTEX,
        fragmentShader: UNFOLD_2D_FRAGMENT,
        uniforms: {
          uMap: { value: map },
          uTime: ctx.uGlobalTime,
          uCollapse: { value: 0 },
          uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
        },
      });
      const mesh = new THREE.Mesh(assets.sphereMed, mat);
      mesh.scale.setScalar(s.size);
      const visCfg = PLANET_VISUALS[s.id];
      let atmoShell: THREE.Mesh | null = null;
      let atmoMat: THREE.ShaderMaterial | null = null;
      let atmoRadiusMult = 1;
      let atmoBaseIntensity = 0;
      if (visCfg?.atmo) {
        atmoRadiusMult = visCfg.atmo.radiusMult;
        atmoBaseIntensity = visCfg.atmo.intensity * 0.55;
        atmoMat = createAtmosphereRimMaterial(
          new THREE.Color(...visCfg.atmo.rgb),
          atmoBaseIntensity,
          new THREE.Vector3(0, 0, 0),
        );
        atmoShell = new THREE.Mesh(assets.sphereLow, atmoMat);
        atmoShell.scale.setScalar(visCfg.atmo.radiusMult);
        mesh.add(atmoShell);
      }
      let clouds: THREE.Mesh | null = null;
      if (s.hasClouds) {
        clouds = new THREE.Mesh(
          assets.sphereLow,
          new THREE.MeshStandardMaterial({
            map: assets.earthCloudsTex,
            transparent: true,
            depthWrite: false,
          }),
        );
        clouds.scale.setScalar(1.03);
        mesh.add(clouds);
      }
      let ring: THREE.Mesh | null = null;
      if (s.ringTilt !== undefined) {
        const rIn = s.useUranusTex ? 1.45 : 1.4;
        const rOut = s.ringOuterMult ?? (s.useUranusTex ? 1.85 : 2.25);
        const ringGeo = new THREE.RingGeometry(rIn, rOut, 48);
        const rPos = ringGeo.attributes.position as THREE.BufferAttribute;
        const rUv = ringGeo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < rPos.count; k++) {
          const r = Math.hypot(rPos.getX(k), rPos.getY(k));
          rUv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        rUv.needsUpdate = true;
        ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshStandardMaterial({
            map: s.useUranusTex ? null : assets.saturnRingTex,
            color: s.useUranusTex ? "#98d8e6" : "#ffffff",
            opacity: s.useUranusTex ? 0.36 : 1.0,
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false,
            alphaTest: 0.04,
            roughness: 0.8,
          }),
        );
        ring.renderOrder = 4;
        ring.rotation.x = Math.PI / 2 - s.ringTilt;
        mesh.add(ring);
      }
      let museumHalo: THREE.Mesh | null = null;
      let vault: THREE.Group | null = null;
      if (s.isPluto) {
        // Mount canonical Museum of Earth / Tomb of Humanity memorial vault on Pluto
        museumHalo = new THREE.Mesh(
          new THREE.RingGeometry(1.45, 1.72, 32),
          new THREE.MeshBasicMaterial({
            color: PALETTE.amberBright,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        museumHalo.rotation.x = Math.PI / 2;
        mesh.add(museumHalo);
        void assets
          .loadNormalizedGLB("./models/pluto_vault_memorial.glb", 0.52)
          .then((loadedVault) => {
            if (!loadedVault || this.disposed) return;
            vault = loadedVault;
            const planetEntry = this.flattenPlanets.find((p) => p.mesh === mesh);
            if (planetEntry) planetEntry.vault = loadedVault;
            loadedVault.position.set(0, 0.96, 0);
            mesh.add(loadedVault);
          });
      }
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 112; k++) {
        const a = (k / 112) * Math.PI * 2;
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
        new THREE.LineBasicMaterial({ color: s.color, transparent: true, opacity: 0.36 }),
      );
      this.flatten2DGroup.add(mesh, orbit);
      this.flattenPlanets.push({
        mesh,
        mat,
        clouds,
        atmoShell,
        atmoMat,
        atmoRadiusMult,
        atmoBaseIntensity,
        museumHalo,
        vault,
        ring,
        ringTilt: s.ringTilt ?? 0.32,
        orbit,
        radius: s.r,
        speed: s.speed,
        spinRate: FLATTEN_PLANET_SPIN_RATES[s.id] ?? 1,
        incl: s.incl,
        phase: s.phase,
      });
    }

    this.flattenPlaneMat = new THREE.ShaderMaterial({
      vertexShader: DUAL_VECTOR_FOIL_VERTEX,
      fragmentShader: DUAL_VECTOR_FOIL_FRAGMENT,
      uniforms: {
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uSunWorld: { value: new THREE.Vector2(0, 0) },
        uFoilOrigin: { value: new THREE.Vector2(6.2, 0) },
        uWaveRadius: { value: 12.6 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const foilCircleGeo = new THREE.CircleGeometry(13.2, 96);
    foilCircleGeo.rotateX(-Math.PI / 2);
    this.flattenPlane = new THREE.Mesh(foilCircleGeo, this.flattenPlaneMat);
    this.flattenPlane.position.set(6.2, 0.0, 0);
    this.flatten2DGroup.add(this.flattenPlane);

    // Vertical 3D -> 2D matter/plasma infall veil draining smoothly into the expanding Dual-Vector Foil horizon (seam-free domain-warped noise, zero diagonal sine checkerboard!)
    this.infallCurtainMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;

        float h21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
            mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        float veilFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = p * 2.07 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float y = clamp(vUv.y, 0.0, 1.0);
          float ang = vUv.x * 6.2831853;
          // Periodic cylindrical embedding (cos/sin) so there is zero seam and zero diagonal checkerboard interference
          vec2 ringCoord = vec2(cos(ang), sin(ang)) * 2.6;
          float warp = veilFbm(ringCoord * 1.4 + vec2(0.0, y * 1.8 + uTime * 0.45));
          float wisps = veilFbm(ringCoord * 2.4 + vec2(warp * 1.6, y * 2.6 + uTime * 0.85));
          float fineMist = smoothstep(0.32, 0.82, wisps);

          // Grazing-angle Fresnel softens the cylinder silhouette instead of showing hard vertical walls
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndv = abs(dot(normalize(vWorldNorm), V));
          float softEdge = smoothstep(0.04, 0.52, ndv);

          // Bright white-gold dimensional collapse seam right at y = 0, softly dissolving upward into sapphire mist
          float baseSeam = exp(-y * 8.5);
          float midGlow = exp(-y * 3.1) * (0.35 + 0.65 * fineMist);
          float topFade = 1.0 - smoothstep(0.35, 0.96, y);

          vec3 col = mix(vec3(0.26, 0.68, 1.12), vec3(1.55, 1.24, 0.72), clamp(baseSeam * 0.88 + warp * 0.18, 0.0, 1.0));
          float alpha = clamp((baseSeam * 0.52 + midGlow * 0.28) * topFade * (0.45 + 0.55 * softEdge) * uOpacity, 0.0, 0.68);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uOpacity: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const curtainGeo = new THREE.CylinderGeometry(1.03, 1.0, 0.72, 96, 1, true);
    curtainGeo.translate(0, 0.36, 0);
    this.infallCurtain = new THREE.Mesh(curtainGeo, this.infallCurtainMat);
    this.infallCurtain.position.set(6.2, 0.0, 0);
    this.flatten2DGroup.add(this.infallCurtain);

    // Canonical credit-card-sized milky-white Dual-Vector Foil slip (no oversized billboard)
    this.foilCard = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.17), new THREE.ShaderMaterial({
      vertexShader: DUAL_VECTOR_FOIL_VERTEX,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vec2 d = (abs(vUv - 0.5) - 0.36) * vec2(1.62, 1.0);
          float edge = max(d.x, d.y);
          float aa = max(fwidth(edge), 0.002);
          float face = 1.0 - smoothstep(-aa, aa, edge);
          float rim = 1.0 - smoothstep(0.0, 1.5 * aa, abs(edge));
          float glow = exp(-abs(edge) * 30.0);
          float sheen = 0.5 + 0.5 * sin(9.0 * vUv.x + 4.0 * vUv.y - uTime * 1.7);
          vec3 tint = mix(vec3(0.86, 0.92, 0.98), vec3(1.0, 0.96, 0.88), sheen);
          vec3 color = mix(vec3(0.75, 0.90, 1.05), tint, face) + rim * vec3(0.75, 0.92, 1.05);
          gl_FragColor = vec4(color, min(0.88, 0.72 * face + 0.32 * glow + 0.28 * rim));
        }`,
      uniforms: { uTime: ctx.uGlobalTime },
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
    }));
    this.foilCard.rotation.set(-0.52, 0.24, -0.24);
    this.foilCard.renderOrder = 2;
    this.flatten2DGroup.add(this.foilCard);

    // Singer's incoming ballistic trajectory arc arriving from outer deep space toward the Dual-Vector Foil
    const singerCurvePts: THREE.Vector3[] = [];
    const singerCtrl = new THREE.Vector3(8.7, 1.55, -1.35);
    const singerEnd = new THREE.Vector3(6.2, 0.18, 0);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const omt = 1 - t;
      singerCurvePts.push(
        new THREE.Vector3(
          omt * omt * this.singerOriginLocal.x + 2 * omt * t * singerCtrl.x + t * t * singerEnd.x,
          omt * omt * this.singerOriginLocal.y + 2 * omt * t * singerCtrl.y + t * t * singerEnd.y,
          omt * omt * this.singerOriginLocal.z + 2 * omt * t * singerCtrl.z + t * t * singerEnd.z,
        ),
      );
    }
    const singerGeo = new THREE.BufferGeometry().setFromPoints(singerCurvePts);
    this.singerTrailMat = new THREE.LineBasicMaterial({
      color: "#9b87ff",
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.singerTrailLine = new THREE.Line(singerGeo, this.singerTrailMat);
    this.flatten2DGroup.add(this.singerTrailLine);
    // Frame the outgoing ship as well as the Sun; wave distances stay in system units.

    // Hard-sci-fi Halo curvature-drive ship escaping at v = c
    const {
      ship: haloCraft,
      coilMaterials,
      plumeMaterial,
    } = buildCurvatureStarship(assets);
    haloCraft.scale.setScalar(0.54);
    this.haloCoils = coilMaterials;
    this.haloPlumeMat = plumeMaterial;
    this.haloEscapeShip.add(haloCraft);
    // Relativistic Death-Line reduced-c curvature wake trailing aft (-X) behind Halo as it escapes the 2D Foil
    const escapeWakeGeo = new THREE.CylinderGeometry(0.155, 0.018, 1.12, 20, 1, true);
    escapeWakeGeo.rotateZ(Math.PI / 2);
    this.haloWakeMat = new THREE.ShaderMaterial({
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
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float axial = vUv.y;
          float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
          float rim = pow(1.0 - ndv, 2.2);
          float ripple = 0.65 + 0.35 * sin(axial * 28.0 - uTime * 9.0);
          // Dark reduced-c curvature core framed by razor-thin cyan-violet Cherenkov boundary
          vec3 coreDark = vec3(0.015, 0.025, 0.06);
          vec3 cherenkov = mix(vec3(0.32, 0.84, 1.35), vec3(0.68, 0.42, 1.25), axial) * ripple;
          vec3 col = mix(coreDark, cherenkov, clamp(rim * 1.45, 0.0, 1.0));
          float fade = smoothstep(0.0, 0.14, axial) * (1.0 - smoothstep(0.55, 1.0, axial));
          float alpha = clamp((0.26 * (1.0 - rim) + 0.58 * rim) * fade, 0.0, 0.72);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      uniforms: { uTime: ctx.uGlobalTime },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const escapeWake = new THREE.Mesh(escapeWakeGeo, this.haloWakeMat);
    escapeWake.position.set(-0.84, 0, 0);
    this.haloEscapeShip.add(escapeWake);
    const haloFill = new THREE.PointLight("#c7e4ff", 2.4, 9.5, 1.5);
    haloFill.position.set(0.8, 0.9, 1.2);
    this.haloEscapeShip.add(haloFill);
    this.haloEscapeShip.position.set(2.1, 0.45, 1.35);
    this.haloEscapeShip.rotation.y = -0.45;
    this.flatten2DGroup.add(this.haloEscapeShip);

    this.group.add(this.slice4DGroup, this.flatten2DGroup);
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("dimensions");
  }

  onEnter(_ctx: EngineContext, state: ObservatoryState): void {
    this.slice4DGroup.visible = state.dimMode === "slice4d";
    this.flatten2DGroup.visible = state.dimMode === "flatten2d";
    this.autoRotPhase = 0;
    this.localFlatten = state.flattenProgress;
    this.lastStoreFlatten = state.flattenProgress;
    this.lastSliceCacheKey = "";
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const ui = UI_STRINGS[state.locale];
    this.slice4DGroup.visible = state.dimMode === "slice4d";
    this.flatten2DGroup.visible = state.dimMode === "flatten2d";

    if (!state.flattenAnimating || Math.abs(state.flattenProgress - this.lastStoreFlatten) > 0.015) {
      this.localFlatten = state.flattenProgress;
      this.lastStoreFlatten = state.flattenProgress;
    }
    if (state.dimMode === "flatten2d" && state.flattenAnimating) {
      if (this.localFlatten >= 0.999) this.localFlatten = 0;
      const next = Math.min(1, this.localFlatten + dt * 0.12);
      this.localFlatten = next;
      const finished = next >= 0.999;
      const nowMs = performance.now();
      if (finished || nowMs - this.lastFlattenSyncMs > 90) {
        this.lastFlattenSyncMs = nowMs;
        this.lastStoreFlatten = this.localFlatten;
        useObservatoryStore.setState({
          flattenProgress: this.localFlatten,
          ...(finished ? { flattenAnimating: false } : {}),
        });
      }
    }
    syncDimensionsConsequence(this.localFlatten, state.dimMode, state.testMode);

    if (state.dimMode === "slice4d") {
      if (state.dimPlaying && state.dimObject !== "vault4d") {
        this.autoRotPhase += dt * 0.28;
      }
      const baseXW = state.rotXW + this.autoRotPhase;
      const angles = state.dimIsoclinic
        ? {
            // Exact left-isoclinic Clifford rotation in SO(4): equal angles in orthogonal commuting planes
            xw: baseXW,
            yz: baseXW,
            yw: 0,
            zw: 0,
            xy: 0,
            xz: 0,
          }
        : {
            xw: baseXW,
            yw: state.rotYW + this.autoRotPhase * 0.6,
            zw: state.rotZW,
            xy: 0,
            xz: 0,
            yz: 0,
          };

      const isPolytope =
        state.dimObject === "tesseract" ||
        state.dimObject === "cell16" ||
        state.dimObject === "cell24";
      this.polytopeStruts.visible = isPolytope;
      this.polytopeBeads.visible = isPolytope;
      this.sliceSolidMesh.visible = isPolytope;
      this.sliceEdgeLines.visible = isPolytope;
      this.sliceRefRing.visible = isPolytope || state.dimObject === "hopf";
      this.hopfGroup.visible = state.dimObject === "hopf";
      this.vaultGroup.visible = state.dimObject === "vault4d";

      if (isPolytope) {
        const poly = POLYTOPES_4D[state.dimObject as PolytopeId];
        const sliceKey = `${state.dimObject}:${Math.round(angles.xw * 10000)}:${Math.round(angles.yw * 10000)}:${Math.round(angles.zw * 10000)}:${Math.round(angles.yz * 10000)}:${Math.round(state.sliceW * 10000)}`;
        if (sliceKey !== this.lastSliceCacheKey) {
          this.lastSliceCacheKey = sliceKey;
          const vCount = poly.vertices.length;
          const eCount = poly.edges.length;

          for (let i = 0; i < vCount; i++) {
            rotate4DFull(poly.vertices[i], angles, this.tmpRot4[i]);
            project4Dto3D(this.tmpRot4[i], 3.3, this.tmpProj3[i]);
          }

          this.polytopeStruts.count = eCount;
          for (let eIdx = 0; eIdx < eCount; eIdx++) {
            const [i, j] = poly.edges[eIdx];
            const wi = THREE.MathUtils.clamp((this.tmpRot4[i][3] + 1.5) / 3.0, 0, 1);
            const wj = THREE.MathUtils.clamp((this.tmpRot4[j][3] + 1.5) / 3.0, 0, 1);
            const wMid = (wi + wj) * 0.5;
            this.tmpA.set(this.tmpProj3[i][0], this.tmpProj3[i][1], this.tmpProj3[i][2]);
            this.tmpB.set(this.tmpProj3[j][0], this.tmpProj3[j][1], this.tmpProj3[j][2]);
            this.tmpDir.copy(this.tmpB).sub(this.tmpA);
            const len = Math.max(0.001, this.tmpDir.length());
            this.dummy.position.copy(this.tmpA).addScaledVector(this.tmpDir, 0.5);
            this.tmpDir.divideScalar(len);
            if (this.tmpUp.dot(this.tmpDir) < -0.999) {
              this.dummy.quaternion.set(1, 0, 0, 0);
            } else {
              this.dummy.quaternion.setFromUnitVectors(this.tmpUp, this.tmpDir);
            }
            this.dummy.scale.set(0.48 + wMid * 1.15, len, 0.48 + wMid * 1.15);
            this.dummy.updateMatrix();
            this.polytopeStruts.setMatrixAt(eIdx, this.dummy.matrix);
            this.tmpColC.copy(this.tmpColA).lerp(this.tmpColB, wMid).multiplyScalar(0.40 + wMid * 1.38);
            this.polytopeStruts.setColorAt(eIdx, this.tmpColC);
          }
          this.polytopeStruts.instanceMatrix.needsUpdate = true;
          if (this.polytopeStruts.instanceColor) {
            this.polytopeStruts.instanceColor.needsUpdate = true;
          }

          this.polytopeBeads.count = vCount;
          for (let i = 0; i < vCount; i++) {
            const wi = THREE.MathUtils.clamp((this.tmpRot4[i][3] + 1.5) / 3.0, 0, 1);
            this.tmpColC.copy(this.tmpColA).lerp(this.tmpColB, wi).multiplyScalar(0.45 + wi * 1.42);
            this.dummy.position.set(this.tmpProj3[i][0], this.tmpProj3[i][1], this.tmpProj3[i][2]);
            this.dummy.rotation.set(0, 0, 0);
            this.dummy.scale.setScalar(0.55 + wi * 1.05);
            this.dummy.updateMatrix();
            this.polytopeBeads.setMatrixAt(i, this.dummy.matrix);
            this.polytopeBeads.setColorAt(i, this.tmpColC);
          }
          this.polytopeBeads.instanceMatrix.needsUpdate = true;
          if (this.polytopeBeads.instanceColor) {
            this.polytopeBeads.instanceColor.needsUpdate = true;
          }

          const slice = slicePolytope4D(poly, angles, state.sliceW, 0.72);
          const prevStats = state.dimSliceStats;
          if (
            !prevStats ||
            prevStats.vCount !== slice.vCount ||
            prevStats.eCount !== slice.eCount ||
            prevStats.fCount !== slice.fCount ||
            prevStats.euler3D !== slice.euler3D
          ) {
            useObservatoryStore.getState().patch({
              dimSliceStats: {
                vCount: slice.vCount,
                eCount: slice.eCount,
                fCount: slice.fCount,
                euler3D: slice.euler3D,
              },
            });
          }
          this.sliceSolidMat.uniforms.uSliceW.value = state.sliceW;
          const triVerts = Math.min(MAX_SLICE_VERTS, Math.floor(slice.positions.length / 3));
          if (triVerts >= 3) {
            const posAttr = this.sliceSolidGeo.getAttribute("position") as THREE.BufferAttribute;
            const normAttr = this.sliceSolidGeo.getAttribute("normal") as THREE.BufferAttribute;
            (posAttr.array as Float32Array).set(slice.positions.subarray(0, triVerts * 3));
            (normAttr.array as Float32Array).set(slice.normals.subarray(0, triVerts * 3));
            posAttr.needsUpdate = true;
            normAttr.needsUpdate = true;
          }
          this.sliceSolidGeo.setDrawRange(0, triVerts);

          const edgeVerts = Math.min(
            MAX_SLICE_EDGE_VERTS,
            Math.floor(slice.edgePositions.length / 3),
          );
          if (edgeVerts >= 2) {
            const eAttr = this.sliceEdgeGeo.getAttribute("position") as THREE.BufferAttribute;
            (eAttr.array as Float32Array).set(slice.edgePositions.subarray(0, edgeVerts * 3));
            eAttr.needsUpdate = true;
          }
          this.sliceEdgeGeo.setDrawRange(0, edgeVerts);
        }
      } else if (state.dimObject === "hopf") {
        // Cache Hopf fibers when 4D rotation angles are unchanged (zero redundant CPU recomputation while paused)
        if (
          !Number.isFinite(this.lastHopfAngles.xw) ||
          Math.abs(angles.xw - this.lastHopfAngles.xw) > 1e-4 ||
          Math.abs(angles.yw - this.lastHopfAngles.yw) > 1e-4 ||
          Math.abs(angles.zw - this.lastHopfAngles.zw) > 1e-4 ||
          Math.abs(angles.xy - this.lastHopfAngles.xy) > 1e-4 ||
          Math.abs(angles.yz - this.lastHopfAngles.yz) > 1e-4
        ) {
          this.lastHopfAngles = {
            xw: angles.xw,
            yw: angles.yw,
            zw: angles.zw,
            xy: angles.xy,
            yz: angles.yz,
          };
          const posAttr = this.hopfSegments.geometry.getAttribute(
            "position",
          ) as THREE.BufferAttribute;
          writeHopfFibrationSegments(
            angles,
            posAttr.array as Float32Array,
            HOPF_LAT,
            HOPF_PER,
            HOPF_STEPS,
            0.92,
            1.45,
          );
          posAttr.needsUpdate = true;
        }
      } else {
        // Blue Space 4D Droplet Ambush Vault
        if (state.dimPlaying) this.vaultPhase += dt;
        this.vaultMat.uniforms.uSliceW.value = state.sliceW;
        const sliceR = hypersphereSliceRadius(1.05, state.sliceW);
        this.vaultOuterShell.visible = sliceR > 0.02;
        this.vaultSliceRing.visible = sliceR > 0.02;
        this.sliceMotes.visible = sliceR > 0.02;
        this.droplet4DHull.visible = sliceR > 0.12;
        this.vaultCore.visible = sliceR > 0.12;
        if (sliceR > 0.02) {
          this.vaultOuterShell.scale.setScalar(sliceR);
          this.vaultSliceRing.scale.setScalar(sliceR);
          this.sliceMotes.scale.setScalar(sliceR);
          this.sliceMotes.rotation.y = -this.vaultPhase * 0.25;
          // Bound 4D droplet strictly inside shrinking S^3 vault slice so hull never pokes through
          this.droplet4DHull.scale.setScalar(Math.min(0.75 + sliceR * 0.28, sliceR * 0.62));
          this.droplet4DHull.rotation.y = this.vaultPhase * 0.35;
          this.droplet4DHull.rotation.x = 0.25 + state.sliceW * 0.6;
        }
        this.vaultCore.rotation.y = this.vaultPhase * 0.7;
        this.vaultCore.rotation.x = this.vaultPhase * 0.45;
        this.vaultCore.scale.setScalar(Math.min(1.0, sliceR * 0.62));
        this.tombRing.rotation.z = this.vaultPhase * 0.08;
        // 4D Tomb evaporating puddle horizon contracts smoothly as |w| approaches the 3D boundary
        const puddleScale = 1.0 - Math.min(0.46, Math.abs(state.sliceW) * 0.44);
        this.tombEvapRing.scale.setScalar(puddleScale);
        this.tombEvapRing.rotation.z = -this.vaultPhase * 0.12;
        this.tombEvapMat.opacity = 0.22 + 0.18 * (0.5 + 0.5 * Math.sin(this.vaultPhase * 1.4)) * puddleScale;
        this.blueSpaceMount.position.y = 0.42 + Math.sin(this.vaultPhase * 0.8) * 0.04;
        if (this.droplet4DHull.visible) {
          const pt = ctx.projectToScreen(this.vaultCore.position);
          labelsOut.push({
            id: "dim-droplet-4d",
            text: ui.sceneLabels.droplet4DInterior,
            x: pt.x,
            y: pt.y,
            visible: pt.visible,
            accent: true,
            priority: 100,
          });
        }
        if (this.vaultGroup.visible && this.blueSpaceMount.visible) {
          this.blueSpaceMount.getWorldPosition(this.tmpA);
          this.tmpA.y += 0.34;
          const bsPt = ctx.projectToScreen(this.tmpA);
          labelsOut.push({
            id: "dim-blue-space-tomb",
            text: ui.sceneLabels.blueSpaceTomb,
            x: bsPt.x,
            y: bsPt.y,
            visible: bsPt.visible,
            priority: 86,
          });
        }
      }
    } else {
      // Unified y = 0 Dual-Vector Foil 2D dimensional collapse (canonical Act-01 Solar System scale)
      const aspect = ctx.viewportW / Math.max(1, ctx.viewportH);
      const scale = THREE.MathUtils.clamp(aspect * 0.49, 0.21, 0.47);
      this.flatten2DGroup.scale.setScalar(scale);
      this.flatten2DGroup.position.x = -scale * 0.95;
      const f = this.localFlatten;
      // Anchor dual-vector foil slip outside Pluto while the 2D collapse horizon sweeps cleanly across all orbits
      const foilX = 6.2;
      this.flattenPlane.position.set(foilX, 0.0, 0);
      this.foilCard.position.set(foilX, 0.18, 0);
      this.foilCard.rotation.z = -0.24 + 0.045 * Math.sin(elapsed);
      this.flattenPlaneMat.uniforms.uProgress.value = f;
      this.flattenPlaneMat.uniforms.uTime.value = elapsed;
      this.flattenPlaneMat.uniforms.uFoilOrigin.value.set(foilX, 0);

      const waveWorldR = (0.06 + f * 0.96) * 12.6;
      this.infallCurtain.position.set(foilX, 0.0, 0);
      this.infallCurtain.scale.set(waveWorldR, 0.72 + 0.36 * Math.sin(f * Math.PI), waveWorldR);
      this.infallCurtainMat.uniforms.uOpacity.value =
        f < 0.02 || f > 0.99 ? 0 : Math.sin(f * Math.PI) * 0.78;
      this.infallCurtain.visible = f >= 0.02 && f <= 0.99;

      const distSun = Math.hypot(foilX, 0);
      const sunCollapse = THREE.MathUtils.smoothstep(waveWorldR - distSun, -0.35, 0.55);
      const sunSpread = 1 + sunCollapse * (FLATTEN_SUN_SPREAD_MAX - 1);
      this.flatSunMesh.position.y = 0;
      this.flatSunMesh.scale.set(
        sunSpread,
        Math.max(0.015, 1 - sunCollapse * 0.985),
        sunSpread,
      );
      this.flatSunMesh.getWorldPosition(this.tmpB);

      const orbitDt = state.flattenAnimating ? dt : 0;
      const memorialDt = state.dimPlaying ? dt : 0;
      this.flattenOrbitTime += orbitDt;
      for (const p of this.flattenPlanets) {
        const angle = this.flattenOrbitTime * p.speed + p.phase;
        const x = Math.cos(angle) * p.radius;
        const y3d = Math.sin(angle) * p.radius * Math.sin(p.incl);
        const z = Math.sin(angle) * p.radius * Math.cos(p.incl);
        const dWave = Math.hypot(x - foilX, z);
        const collapse =
          f < 0.005 ? 0 : THREE.MathUtils.smoothstep(waveWorldR - dWave, -0.35, 0.45);
        p.mesh.position.set(x, y3d * (1 - collapse), z);
        p.mesh.rotation.y += orbitDt * p.spinRate * (1 - collapse);
        p.mat.uniforms.uCollapse.value = collapse;
        p.mat.uniforms.uSunWorldPos.value.copy(this.tmpB);
        if (p.atmoShell && p.atmoMat) {
          const atmoSpread = 1 + collapse * 0.72;
          p.atmoShell.scale.set(
            p.atmoRadiusMult * atmoSpread,
            p.atmoRadiusMult * Math.max(0.015, 1 - collapse * 0.985),
            p.atmoRadiusMult * atmoSpread,
          );
          p.atmoMat.uniforms.uSunWorldPos.value.copy(this.tmpB);
          p.atmoMat.uniforms.uIntensity.value = p.atmoBaseIntensity * (1 - collapse);
        }
        if (p.clouds) {
          const cSpread = 1.03 * (1 + collapse * 0.72);
          p.clouds.scale.set(cSpread, Math.max(0.022, 1.03 * (1 - collapse * 0.985)), cSpread);
          p.clouds.rotation.y += orbitDt * p.spinRate * 1.06 * (1 - collapse);
        }
        if (p.vault) {
          const vaultY = Math.max(0.015, 1 - collapse * 0.985);
          p.vault.position.y = 0.96 * vaultY;
          p.vault.rotation.y = THREE.MathUtils.euclideanModulo(
            p.vault.rotation.y + memorialDt * 0.45 * (1 - collapse * 0.55),
            Math.PI * 2,
          );
          p.vault.scale.set(
            0.52 * (1 + collapse * 0.72),
            0.52 * vaultY,
            0.52 * (1 + collapse * 0.72),
          );
        }
        if (p.museumHalo) {
          p.museumHalo.rotation.y = THREE.MathUtils.euclideanModulo(
            p.museumHalo.rotation.y + memorialDt * 0.45 * (1 - collapse * 0.55),
            Math.PI * 2,
          );
          p.museumHalo.scale.setScalar(1 + collapse * 0.72);
        }
        if (p.ring) {
          p.ring.rotation.x = THREE.MathUtils.lerp(Math.PI / 2 - p.ringTilt, Math.PI / 2, collapse);
        }
        p.orbit.scale.set(1, Math.max(0.0005, 1 - collapse), 1);
      }
      const beltCollapse = THREE.MathUtils.smoothstep(waveWorldR - 2.8, -0.35, 0.45);
      this.beltPts.rotation.y += orbitDt * 0.055 * (1 - beltCollapse);
      this.beltPts.scale.y = Math.max(0.0005, 1 - beltCollapse);

      const escapeShift = Math.max(0, f - 0.14) * 3.1;
      this.haloEscapeShip.visible = f > 0.06;
      const leadX = Math.max(2.35 + escapeShift * 1.15, foilX + waveWorldR + 0.75);
      this.haloEscapeShip.position.set(
        leadX,
        0.52 + escapeShift * 0.34,
        1.15 + escapeShift * 0.58,
      );
      for (let i = 0; i < this.haloCoils.length; i++) {
        this.haloCoils[i].color.setHSL(0.55 + Math.sin(elapsed * 5 + i) * 0.04, 0.85, 0.68);
      }
      if (this.haloPlumeMat) {
        this.haloPlumeMat.uniforms.uTime.value = elapsed;
        this.haloPlumeMat.uniforms.uOpacity.value = 0.88;
      }
      if (this.haloEscapeShip.visible) {
        const pt = ctx.projectToScreen(this.haloEscapeShip.getWorldPosition(this.tmpA));
        labelsOut.push({
          id: "dim-halo-ship",
          text: ui.sceneLabels.haloEscapeShip,
          x: pt.x,
          y: pt.y,
          visible: pt.visible,
          accent: true,
          priority: 92,
        });
      }
      if (this.foilCard.visible) {
        const foilPt = ctx.projectToScreen(this.foilCard.getWorldPosition(this.tmpA));
        labelsOut.push({
          id: "dim-foil-card",
          text: ui.sceneLabels.dualVectorFoil,
          x: foilPt.x,
          y: foilPt.y,
          visible: foilPt.visible,
          accent: true,
          priority: 100,
        });
      }
      const singerFade = 1 - THREE.MathUtils.smoothstep(f, 0.08, 0.44);
      this.singerTrailLine.visible = singerFade > 0.02;
      if (this.singerTrailLine.visible) {
        this.singerTrailMat.opacity = 0.52 * singerFade;
        if (f < 0.30) {
          this.flatten2DGroup.updateMatrixWorld();
          this.tmpA.copy(this.singerOriginLocal).applyMatrix4(this.flatten2DGroup.matrixWorld);
          const sPt = ctx.projectToScreen(this.tmpA);
          labelsOut.push({
            id: "dim-singer-vector",
            text: ui.sceneLabels.singerFoilVector,
            x: sPt.x,
            y: sPt.y,
            visible: sPt.visible,
            priority: 78,
          });
        }
      }
    }
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const modeValid = state.dimMode === "slice4d" || state.dimMode === "flatten2d";
    const exclusiveMode = this.slice4DGroup.visible !== this.flatten2DGroup.visible;
    const flattenPlanetCount = this.flattenPlanets.length;
    let minOrbitGap = Number.POSITIVE_INFINITY;
    for (let i = 1; i < this.flattenPlanets.length; i++) {
      const prev = this.flattenPlanets[i - 1];
      const cur = this.flattenPlanets[i];
      const gap =
        cur.radius -
        prev.radius -
        (Math.abs(cur.mesh.scale.x) + Math.abs(prev.mesh.scale.x));
      if (gap < minOrbitGap) minOrbitGap = gap;
    }
    const safeGap = Number.isFinite(minOrbitGap) ? Number(minOrbitGap.toFixed(4)) : 0;
    return {
      actId: this.actId,
      ready: !this.disposed && modeValid && exclusiveMode,
      metrics: {
        dimMode: state.dimMode,
        dimObject: state.dimObject,
        sliceW: Number(state.sliceW.toFixed(3)),
        flattenProgress: Number(this.localFlatten.toFixed(3)),
        flattenPlanetCount,
        minOrbitClearance: safeGap,
        sliceVertices: state.dimSliceStats?.vCount ?? 0,
      },
      invariants: [
        {
          id: "dimensions.valid_mode",
          ok: modeValid,
          actual: state.dimMode,
          expected: "slice4d | flatten2d",
          severity: "error",
        },
        {
          id: "dimensions.exclusive_mode_groups",
          ok: exclusiveMode,
          actual: `${this.slice4DGroup.visible}/${this.flatten2DGroup.visible}`,
          expected: "exactly one of slice4D/flatten2D visible",
          severity: "error",
        },
        {
          id: "dimensions.flatten_non_overlap",
          ok: flattenPlanetCount >= 8 && safeGap > 0,
          actual: safeGap,
          expected: "> 0 orbit gap across >= 8 planets",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    ctx.disposeTree(this.group);
  }
}
