/**
 * Non-Heuristic 3D Model Realism & Frame-by-Frame Animation Kinematics Oracle.
 *
 * Zero config-constant heuristics:
 *   A. Real-vertex anti-primitive, normal-length integrity, and non-degenerate 3D bounds across
 *      ALL 17 historical orbital craft and ALL 12 custom procedural assemblies.
 *   B. Real-vertex scientific & canon geometric differentiation (Buran vs Space Shuttle, Explorer 1,
 *      Mir vs Salyut, and binary glTF 2.0 on-disk bounds for droplet_strongforce.glb).
 *   C. Real frame-by-frame animation kinematics across 660 frames of Act 04 Doomsday Battle and
 *      120 frames of Act 01 Space Elevators + Doomsday Fleet reconnaissance & live lighting vectors.
 */

// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { readFileSync } from "node:fs";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { join } from "node:path";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import type { HistoricalModelKind } from "../domain/epochLifecycle";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { buildNewHorizonsProbe, buildVoyagerProbe } from "./deepSpaceProbeModels";
import { buildHistoricalOrbitalMesh } from "./historicalOrbitals";
import {
  buildArktikaSatellite,
  buildBunkerCity,
  buildEuropaClipper,
  buildGWTransmitter,
  buildISSStation,
  buildJWSTObservatory,
  buildSpaceElevators,
  buildStaircaseProbe,
  buildTiangongStation,
} from "./orbitalModels";
import { makeTestContext } from "./sceneTestContext";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import type { DropletFleetBuilder } from "./scenes/droplet/DropletFleetBuilder";
import { PLANET_VISUALS, solarScaleRadius, type TargetEntry } from "./scenes/solar/solarConfig";
import { SolarEraStructures } from "./scenes/solar/SolarEraStructures";
import { buildDoomsdayFleet } from "./spacecraftModels";
import type { EngineContext } from "./types";

const HISTORICAL_KIND_MAP: Record<HistoricalModelKind, true> = {
  sputnik: true,
  "sputnik-2": true,
  explorer: true,
  vanguard: true,
  vostok: true,
  mercury: true,
  salyut: true,
  skylab: true,
  mir: true,
  buran: true,
  shuttle: true,
  hubble: true,
  molniya: true,
  apollo: true,
  gateway: true,
  "lunar-city": true,
  "space-city": true,
};
const ALL_HISTORICAL_KINDS = Object.keys(HISTORICAL_KIND_MAP) as HistoricalModelKind[];

const ORACLE_VERBOSE = Boolean(
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ORACLE_VERBOSE,
);
function logOracle(line: string): void {
  if (ORACLE_VERBOSE) console.info(`[MODEL-ANIM-ORACLE] ${line}`);
}

interface MeshGeometryAudit {
  meshCount: number;
  vertexCount: number;
  totalTriangles: number;
  distinctMaterials: number;
  nonFiniteVertices: number;
  missingNormals: number;
  badNormalCount: number;
  minNormalLen: number;
  maxNormalLen: number;
  box: THREE.Box3;
  size: THREE.Vector3;
}

function auditObjectRealVertices(root: THREE.Object3D): MeshGeometryAudit {
  root.updateWorldMatrix(true, true);
  let meshCount = 0;
  let vertexCount = 0;
  let totalTriangles = 0;
  let nonFiniteVertices = 0;
  let missingNormals = 0;
  let badNormalCount = 0;
  let minNormalLen = Number.POSITIVE_INFINITY;
  let maxNormalLen = 0;
  const materials = new Set<THREE.Material>();
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const instMat = new THREE.Matrix4();
  const combinedMat = new THREE.Matrix4();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material)) {
      for (const m of obj.material) materials.add(m);
    } else if (obj.material) {
      materials.add(obj.material);
    }
    const geo = obj.geometry;
    const pos = geo?.getAttribute("position");
    if (!pos || pos.count === 0) return;

    meshCount++;
    const instances = obj instanceof THREE.InstancedMesh ? obj.count : 1;
    const baseTris = geo.index ? Math.floor(geo.index.count / 3) : Math.floor(pos.count / 3);
    totalTriangles += baseTris * instances;

    const norm = geo.getAttribute("normal");
    if (!norm || norm.count !== pos.count) {
      missingNormals++;
    } else {
      for (let i = 0; i < norm.count; i++) {
        const nx = norm.getX(i);
        const ny = norm.getY(i);
        const nz = norm.getZ(i);
        if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
          badNormalCount++;
          continue;
        }
        const len = Math.hypot(nx, ny, nz);
        if (len < minNormalLen) minNormalLen = len;
        if (len > maxNormalLen) maxNormalLen = len;
        if (len < 0.9 || len > 1.1) badNormalCount++;
      }
    }

    if (obj instanceof THREE.InstancedMesh) {
      for (let inst = 0; inst < obj.count; inst++) {
        obj.getMatrixAt(inst, instMat);
        combinedMat.multiplyMatrices(obj.matrixWorld, instMat);
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          const pz = pos.getZ(i);
          if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
            nonFiniteVertices++;
            continue;
          }
          v.set(px, py, pz).applyMatrix4(combinedMat);
          box.expandByPoint(v);
          vertexCount++;
        }
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
          nonFiniteVertices++;
          continue;
        }
        v.set(px, py, pz).applyMatrix4(obj.matrixWorld);
        box.expandByPoint(v);
        vertexCount++;
      }
    }
  });

  const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
  return {
    meshCount,
    vertexCount,
    totalTriangles,
    distinctMaterials: materials.size,
    nonFiniteVertices,
    missingNormals,
    badNormalCount,
    minNormalLen,
    maxNormalLen,
    box,
    size,
  };
}

function collectLocalVertices(root: THREE.Object3D): THREE.Vector3[] {
  root.updateWorldMatrix(true, true);
  const out: THREE.Vector3[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const pos = obj.geometry?.getAttribute("position");
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      out.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(obj.matrixWorld));
    }
  });
  return out;
}

function box3Distance(a: THREE.Box3, b: THREE.Box3): number {
  const dx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const dy = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  const dz = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return Math.hypot(dx, dy, dz);
}

interface GltfAccessor {
  count?: number;
  min?: number[];
  max?: number[];
}

interface GltfChunk {
  scenes?: { nodes?: number[] }[];
  scene?: number;
  nodes?: {
    mesh?: number;
    children?: number[];
    matrix?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
  }[];
  meshes?: {
    primitives: {
      indices?: number;
      attributes?: { POSITION?: number; NORMAL?: number };
    }[];
  }[];
  accessors?: GltfAccessor[];
}

function parseGlbGeometry(glbFileName: string, targetExtent = 1): {
  rawSize: THREE.Vector3;
  normalizedSize: THREE.Vector3;
  tris: number;
  hasNormalOnAllPrimitives: boolean;
  primitiveCount: number;
} {
  const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
  const buf = readFileSync(join(repoRoot, "public", "models", glbFileName));
  expect(buf.subarray(0, 4).toString("ascii"), `${glbFileName} glTF magic`).toBe("glTF");
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as GltfChunk;

  const nodes = gltf.nodes ?? [];
  const meshes = gltf.meshes ?? [];
  const accessors = gltf.accessors ?? [];
  const rootNodes = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? nodes.map((_, i) => i);

  let tris = 0;
  let primitiveCount = 0;
  let hasNormalOnAllPrimitives = true;
  for (const m of meshes) {
    for (const p of m.primitives ?? []) {
      primitiveCount++;
      if (p.indices !== undefined) tris += Math.floor((accessors[p.indices]?.count ?? 0) / 3);
      const nIdx = p.attributes?.NORMAL;
      if (nIdx === undefined || !(accessors[nIdx]?.count && accessors[nIdx].count! > 0)) {
        hasNormalOnAllPrimitives = false;
      }
    }
  }

  const rawBox = new THREE.Box3();
  const corner = new THREE.Vector3();
  const visit = (idx: number, parentMat: THREE.Matrix4) => {
    const node = nodes[idx];
    if (!node) return;
    const localMat = new THREE.Matrix4();
    if (node.matrix && node.matrix.length === 16) {
      localMat.fromArray(node.matrix);
    } else {
      const p = node.translation ? new THREE.Vector3(...node.translation) : new THREE.Vector3();
      const q = node.rotation
        ? new THREE.Quaternion(node.rotation[0], node.rotation[1], node.rotation[2], node.rotation[3])
        : new THREE.Quaternion();
      const s = node.scale ? new THREE.Vector3(...node.scale) : new THREE.Vector3(1, 1, 1);
      localMat.compose(p, q, s);
    }
    const worldMat = new THREE.Matrix4().multiplyMatrices(parentMat, localMat);
    if (node.mesh !== undefined && meshes[node.mesh]) {
      for (const prim of meshes[node.mesh].primitives) {
        const posIdx = prim.attributes?.POSITION;
        if (posIdx === undefined) continue;
        const acc = accessors[posIdx];
        if (!acc?.min || !acc?.max) continue;
        for (const x of [acc.min[0], acc.max[0]]) {
          for (const y of [acc.min[1], acc.max[1]]) {
            for (const z of [acc.min[2], acc.max[2]]) {
              corner.set(x, y, z).applyMatrix4(worldMat);
              rawBox.expandByPoint(corner);
            }
          }
        }
      }
    }
    for (const ch of node.children ?? []) visit(ch, worldMat);
  };
  const identity = new THREE.Matrix4();
  for (const r of rootNodes) visit(r, identity);

  const rawSize = rawBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(1e-6, rawSize.x, rawSize.y, rawSize.z);
  const normalizedSize = rawSize.clone().multiplyScalar(targetExtent / maxDim);
  return { rawSize, normalizedSize, tris, hasNormalOnAllPrimitives, primitiveCount };
}

function makeOracleContext(): EngineContext {
  const ctx = makeTestContext();
  const texture = new THREE.Texture();
  const assets = {
    ...ctx.assets,
    sphereHigh: new THREE.SphereGeometry(1, 8, 6),
    sphereMed: new THREE.SphereGeometry(1, 8, 6),
    sphereLow: new THREE.SphereGeometry(1, 8, 6),
    rockyBumpTex: texture,
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    hullPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    earthCloudsTex: texture,
    earthCityLightsTex: texture,
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => null,
  } as unknown as EngineAssetRegistry;
  return {
    ...ctx,
    assets,
    createStarMaterial: () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(1, 1, 1) },
          uTime: { value: 0 },
        },
      }),
    createCoronaSprite: (_k: number, size: number, opacity = 1) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ opacity }));
      s.scale.set(size, size, 1);
      return s;
    },
  } as unknown as EngineContext;
}

describe("Non-Heuristic 3D Model Realism & Animation Kinematics Oracle", () => {
  it("A) enforces real-vertex anti-primitive complexity, unit normals, and 3D bounds on ALL 17 historical craft and ALL 12 custom procedural assemblies", () => {
    const models: { name: string; root: THREE.Object3D }[] = [
      ...ALL_HISTORICAL_KINDS.map((kind) => ({
        name: `historical:${kind}`,
        root: buildHistoricalOrbitalMesh(kind, null, null, kind),
      })),
      { name: "custom:space-elevators", root: buildSpaceElevators(PLANET_VISUALS.earth.radius, null, "space-elevator", null).group },
      { name: "custom:gw-transmitter", root: buildGWTransmitter(null, null, "gw-earth") },
      { name: "custom:bunker-city", root: buildBunkerCity(null, null, "bunker-jupiter") },
      { name: "custom:iss", root: buildISSStation(null, null, "iss") },
      { name: "custom:tiangong", root: buildTiangongStation(null, null, "tiangong") },
      { name: "custom:arktika", root: buildArktikaSatellite(null, null, "arktika-m1") },
      { name: "custom:jwst", root: buildJWSTObservatory(null, null, "jwst") },
      { name: "custom:europa-clipper", root: buildEuropaClipper(null, null, "europa-clipper") },
      { name: "custom:voyager", root: buildVoyagerProbe(null, null, "voyager-1") },
      { name: "custom:new-horizons", root: buildNewHorizonsProbe(null, null, "new-horizons") },
      { name: "custom:staircase", root: buildStaircaseProbe(null, null, "staircase-probe") },
      { name: "custom:doomsday-fleet", root: buildDoomsdayFleet(null, null).group },
    ];

    expect(ALL_HISTORICAL_KINDS).toHaveLength(17);
    expect(models).toHaveLength(29);

    let minTris = Number.POSITIVE_INFINITY;
    let totalVerticesAudited = 0;
    let totalTrianglesAudited = 0;

    for (const { name, root } of models) {
      const audit = auditObjectRealVertices(root);
      minTris = Math.min(minTris, audit.totalTriangles);
      totalVerticesAudited += audit.vertexCount;
      totalTrianglesAudited += audit.totalTriangles;

      logOracle(
        `${name}: meshes=${audit.meshCount} tris=${audit.totalTriangles} mats=${audit.distinctMaterials} normLen=[${audit.minNormalLen.toFixed(4)},${audit.maxNormalLen.toFixed(4)}] size=(${audit.size.x.toFixed(3)},${audit.size.y.toFixed(3)},${audit.size.z.toFixed(3)})`,
      );

      expect(audit.meshCount, `${name} must contain real meshes`).toBeGreaterThan(0);
      expect(audit.nonFiniteVertices, `${name} must have 0 NaN/Infinity vertices`).toBe(0);
      expect(audit.missingNormals, `${name} must have normals on every populated mesh`).toBe(0);
      expect(audit.badNormalCount, `${name} must have 0 degenerate/non-unit normals`).toBe(0);
      expect(audit.minNormalLen, `${name} min normal length >= 0.9`).toBeGreaterThanOrEqual(0.9);
      expect(audit.maxNormalLen, `${name} max normal length <= 1.1`).toBeLessThanOrEqual(1.1);
      expect(audit.size.x, `${name} size.x > 0`).toBeGreaterThan(0);
      expect(audit.size.y, `${name} size.y > 0`).toBeGreaterThan(0);
      expect(audit.size.z, `${name} size.z > 0`).toBeGreaterThan(0);
      expect(audit.totalTriangles, `${name} anti-primitive tris >= 120`).toBeGreaterThanOrEqual(120);
      expect(audit.distinctMaterials, `${name} distinctMaterials >= 2`).toBeGreaterThanOrEqual(2);
    }

    logOracle(
      `ALL-29-SUMMARY: minTris=${minTris} totalTris=${totalTrianglesAudited} totalVerts=${totalVerticesAudited}`,
    );
  });

  it("B) proves real-vertex scientific & canon differentiation (Buran vs Shuttle, Explorer 1, Mir vs Salyut, Droplet GLB)", () => {
    // 1. Buran vs NASA Space Shuttle: measure real dorsal payload-bay and aft engine-bay vertices
    // Note: buildHistoricalOrbitalMesh centers each craft by its full bounding box (including the vertical tail fin
    // at y < -0.26), so the mid-fuselage dorsal payload bay sits at (z > -0.06, -0.26 < y < 0.25) and the aft
    // thrust structure sits at y < -0.35.
    const buran = buildHistoricalOrbitalMesh("buran", null, null, "buran");
    const shuttle = buildHistoricalOrbitalMesh("shuttle", null, null, "shuttle");
    const buranVerts = collectLocalVertices(buran);
    const shuttleVerts = collectLocalVertices(shuttle);

    const dorsalPayloadMetrics = (verts: THREE.Vector3[]) => {
      let minX = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      let count = 0;
      for (const p of verts) {
        if (p.z > -0.06 && p.y > -0.26 && p.y < 0.25) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.z > maxZ) maxZ = p.z;
          count++;
        }
      }
      return { spanX: count > 0 ? maxX - minX : 0, maxZ, count };
    };
    const buranDorsal = dorsalPayloadMetrics(buranVerts);
    const shuttleDorsal = dorsalPayloadMetrics(shuttleVerts);
    expect(shuttleDorsal.count, "Shuttle open payload bay + RMS has dorsal vertices").toBeGreaterThan(200);
    expect(buranDorsal.count, "Buran closed ribbed dorsal bay has dorsal vertices").toBeGreaterThan(200);
    expect(
      shuttleDorsal.spanX,
      `Shuttle open dorsal radiator span (${shuttleDorsal.spanX.toFixed(4)}) > Buran closed bay (${buranDorsal.spanX.toFixed(4)})`,
    ).toBeGreaterThan(buranDorsal.spanX + 0.15);
    expect(
      shuttleDorsal.maxZ,
      `Shuttle open dorsal bay + RMS maxZ (${shuttleDorsal.maxZ.toFixed(4)}) > Buran closed bay (${buranDorsal.maxZ.toFixed(4)})`,
    ).toBeGreaterThan(buranDorsal.maxZ + 0.04);

    // Aft engine bay (y < -0.35): Shuttle carries 3 central SSME bells on the aft thrust structure (|x| < 0.07, z < -0.08)
    // whereas Buran has a flush rear bulkhead (Energia carried the launch engines).
    const countCentralAftNozzleVerts = (verts: THREE.Vector3[]) =>
      verts.filter((p) => p.y < -0.35 && Math.abs(p.x) < 0.07 && p.z < -0.08 && p.z > -0.14).length;
    const shuttleAftCenter = countCentralAftNozzleVerts(shuttleVerts);
    const buranAftCenter = countCentralAftNozzleVerts(buranVerts);
    expect(
      shuttleAftCenter,
      `Shuttle aft SSME vertices (${shuttleAftCenter}) > Buran flush aft (${buranAftCenter})`,
    ).toBeGreaterThan(buranAftCenter + 150);

    // 2. Explorer 1: slender pencil rocket body (maxAxis / midAxis >= 1.8)
    const explorerAudit = auditObjectRealVertices(buildHistoricalOrbitalMesh("explorer", null, null, "explorer"));
    const expAxes = [explorerAudit.size.x, explorerAudit.size.y, explorerAudit.size.z].sort((a, b) => b - a);
    const explorerAspect = expAxes[0] / expAxes[1];
    expect(explorerAspect, `Explorer 1 aspect ${explorerAspect.toFixed(3)} >= 1.8`).toBeGreaterThanOrEqual(1.8);

    // 3. Mir vs Salyut: Mir has wider radial multi-module geometry & higher triangle complexity
    const salyutAudit = auditObjectRealVertices(buildHistoricalOrbitalMesh("salyut", null, null, "salyut"));
    const mirAudit = auditObjectRealVertices(buildHistoricalOrbitalMesh("mir", null, null, "mir"));
    const salyutRadialRatio =
      Math.min(salyutAudit.size.x, salyutAudit.size.z) / Math.max(salyutAudit.size.x, salyutAudit.size.y, salyutAudit.size.z);
    const mirRadialRatio =
      Math.min(mirAudit.size.x, mirAudit.size.z) / Math.max(mirAudit.size.x, mirAudit.size.y, mirAudit.size.z);
    expect(
      mirRadialRatio,
      `Mir radial ratio (${mirRadialRatio.toFixed(3)}) > Salyut (${salyutRadialRatio.toFixed(3)})`,
    ).toBeGreaterThan(salyutRadialRatio * 1.8);
    expect(mirAudit.totalTriangles, "Mir triangle complexity > Salyut").toBeGreaterThan(salyutAudit.totalTriangles * 2);

    // 4. On-disk binary glTF 2.0 droplet_strongforce.glb teardrop proportion & normal gate
    const dropletGlb = parseGlbGeometry("droplet_strongforce.glb");
    const dropAxes = [dropletGlb.rawSize.x, dropletGlb.rawSize.y, dropletGlb.rawSize.z].sort((a, b) => b - a);
    const dropletAspect = dropAxes[0] / dropAxes[1];
    const dropletAxisym = Math.abs(dropAxes[1] - dropAxes[2]) / Math.max(dropAxes[1], dropAxes[2]);
    expect(dropletGlb.hasNormalOnAllPrimitives, "droplet_strongforce.glb has NORMAL accessor").toBe(true);
    expect(dropletGlb.tris, `droplet_strongforce.glb tris=${dropletGlb.tris} >= 4000`).toBeGreaterThanOrEqual(4000);
    expect(dropletAspect, `droplet L/D=${dropletAspect.toFixed(3)} in [1.8, 3.2]`).toBeGreaterThanOrEqual(1.8);
    expect(dropletAspect, `droplet L/D=${dropletAspect.toFixed(3)} in [1.8, 3.2]`).toBeLessThanOrEqual(3.2);
    expect(dropletAxisym, `droplet axisymmetry=${dropletAxisym.toFixed(5)} < 0.08`).toBeLessThan(0.08);

    logOracle(
      `DIFF: shuttleDorsalX=${shuttleDorsal.spanX.toFixed(3)} vs buran=${buranDorsal.spanX.toFixed(3)} | shuttleAftSSME=${shuttleAftCenter} vs buran=${buranAftCenter} | explorerAspect=${explorerAspect.toFixed(3)} | mirRadial=${mirRadialRatio.toFixed(3)} (${mirAudit.totalTriangles}t) vs salyut=${salyutRadialRatio.toFixed(3)} (${salyutAudit.totalTriangles}t) | dropletGLB L/D=${dropletAspect.toFixed(3)} axisym=${dropletAxisym.toFixed(5)} tris=${dropletGlb.tris}`,
    );
  });

  it("C1) verifies 660 frames of Act 04 Doomsday Battle kinematics (continuity, +X alignment, breach-to-ship lock, Natural Selection escape, 0 hero Box3 overlap)", () => {
    const ctx = makeOracleContext();
    const scene = new DropletQCDScene(ctx);
    const battleState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "droplet-qcd",
      dropletView: "exterior",
      dropletScenario: "battle",
      testMode: true,
    };
    scene.onEnter(ctx, battleState);

    const internal = scene as unknown as {
      dropletGroup: THREE.Group;
      fleet: DropletFleetBuilder;
      impact: {
        battleSeconds: number;
        attackCumDist: number[];
        attackTotalDist: number;
        attackSegment: number;
      };
    };
    const { dropletGroup, fleet, impact } = internal;
    const fh = fleet.fleetHandle;

    // 1. Verify 0 pairwise Box3 intersections among the 4 intact hero warships at t = 0 using real GLB dimensions
    const heroGlbSpecs = [
      { file: "natural_selection_cruiser.glb", extent: 2.15 },
      { file: "asian_fleet_ring_carrier.glb", extent: 2.25 },
      { file: "gravity_gw_frigate.glb", extent: 1.92 },
      { file: "dreadnought_hero.glb", extent: 2.05 },
    ] as const;
    scene.group.updateMatrixWorld(true);
    const heroBoxes: THREE.Box3[] = [];
    for (let h = 0; h < 4; h++) {
      const dims = parseGlbGeometry(heroGlbSpecs[h].file, heroGlbSpecs[h].extent).normalizedSize;
      const half = dims.clone().multiplyScalar(0.5);
      const localBox = new THREE.Box3(half.clone().negate(), half.clone());
      fh.heroGroups[h].updateWorldMatrix(true, false);
      localBox.applyMatrix4(fh.heroGroups[h].matrixWorld);
      heroBoxes.push(localBox);
    }
    let minHeroPairGap = Number.POSITIVE_INFINITY;
    for (let i = 0; i < heroBoxes.length; i++) {
      for (let j = i + 1; j < heroBoxes.length; j++) {
        expect(heroBoxes[i].intersectsBox(heroBoxes[j]), `Act 04 hero pair (${i},${j}) Box3 overlap at t=0`).toBe(false);
        minHeroPairGap = Math.min(minHeroPairGap, box3Distance(heroBoxes[i], heroBoxes[j]));
      }
    }
    expect(minHeroPairGap, "Act 04 hero warships have clear vacuum gap at t=0").toBeGreaterThan(2.0);

    // 2. Compute exact analytical max segment speed
    const opening = impact.attackCumDist[1];
    const vOpen = opening / 2.0;
    const vSweep = (impact.attackTotalDist - opening) / (21.0 - 2.0);
    const maxSegSpeed = Math.max(vOpen, vSweep);

    // 3. Step 660 frames across t in [0, 22s) at dt = 1/30
    const dt = 1 / 30;
    const prevPos = new THREE.Vector3();
    const curPos = new THREE.Vector3();
    const stepVec = new THREE.Vector3();
    const forwardVec = new THREE.Vector3();
    const targetWaypoints = fh.sweepTargets.map((t) => fh.sweepWaypoints[t.waypoint]);
    let prevSeg = -1;
    let prevSeconds = -1;
    let maxFrameDispRatio = 0;
    let straightSegmentsChecked = 0;
    let minStraightAlignDot = 1.0;
    let maxBreachWaypointDist = 0;
    let breachesVerified = 0;
    let prevEscapeProj = Number.NEGATIVE_INFINITY;
    let escapeFramesChecked = 0;

    for (let frame = 0; frame < 660; frame++) {
      const elapsed = frame * dt;
      scene.update(dt, elapsed, battleState, ctx, []);
      dropletGroup.updateWorldMatrix(true, false);
      dropletGroup.getWorldPosition(curPos);

      expect(Number.isFinite(curPos.x) && Number.isFinite(curPos.y) && Number.isFinite(curPos.z)).toBe(true);

      const seconds = impact.battleSeconds;
      const curSeg = impact.attackSegment;

      if (frame > 0 && seconds >= prevSeconds) {
        stepVec.subVectors(curPos, prevPos);
        const disp = stepVec.length();
        const maxAllowed = maxSegSpeed * dt * 1.45;
        maxFrameDispRatio = Math.max(maxFrameDispRatio, disp / (maxSegSpeed * dt));
        expect(
          disp,
          `Frame ${frame} (t=${seconds.toFixed(3)}s) displacement ${disp.toFixed(4)} <= ${maxAllowed.toFixed(4)}`,
        ).toBeLessThanOrEqual(maxAllowed);

        // Straight segment +X orientation alignment check
        if (curSeg === prevSeg && disp > 1e-4) {
          const velDir = stepVec.clone().divideScalar(disp);
          forwardVec.set(1, 0, 0).applyQuaternion(dropletGroup.quaternion).normalize();
          const dot = forwardVec.dot(velDir);
          straightSegmentsChecked++;
          if (dot < minStraightAlignDot) minStraightAlignDot = dot;
          expect(
            dot,
            `Frame ${frame} (seg ${curSeg}) droplet +X alignment dot=${dot.toFixed(5)} >= 0.985`,
          ).toBeGreaterThanOrEqual(0.985);
        }
      }

      // Every triggered breachSlot.pos must sit < 0.35 units from a real sweepTargets waypoint ship center
      for (const slot of fleet.breachSlots) {
        if (slot.hitTime < 0) continue;
        let nearest = Number.POSITIVE_INFINITY;
        for (const wp of targetWaypoints) {
          const d = slot.pos.distanceTo(wp);
          if (d < nearest) nearest = d;
        }
        breachesVerified++;
        if (nearest > maxBreachWaypointDist) maxBreachWaypointDist = nearest;
        expect(
          nearest,
          `Frame ${frame} breachSlot.pos nearest ship center dist=${nearest.toFixed(4)} < 0.35`,
        ).toBeLessThan(0.35);
      }

      // Natural Selection (heroGroups[0]) monotonic escape along escapeHeading across t in [1, 20s]
      // (strictly increasing up to the 22.0-unit escape ceiling reached at t ~= 19.07s, non-decreasing through 20s)
      if (seconds >= 1.0 && seconds <= 20.0) {
        const escapeProj = fh.heroGroups[0].position
          .clone()
          .sub(fh.heroBaseTransforms[0].pos)
          .dot(fh.escapeHeading);
        if (escapeFramesChecked > 0) {
          if (seconds <= 19.0) {
            expect(
              escapeProj,
              `Frame ${frame} (t=${seconds.toFixed(3)}s) Natural Selection escapeProj strictly increasing`,
            ).toBeGreaterThan(prevEscapeProj);
          } else {
            expect(
              escapeProj,
              `Frame ${frame} (t=${seconds.toFixed(3)}s) Natural Selection escapeProj monotonic non-decreasing`,
            ).toBeGreaterThanOrEqual(prevEscapeProj - 1e-9);
          }
        }
        prevEscapeProj = escapeProj;
        escapeFramesChecked++;
      }

      prevPos.copy(curPos);
      prevSeg = curSeg;
      prevSeconds = seconds;
    }

    expect(straightSegmentsChecked).toBeGreaterThan(50);
    expect(breachesVerified).toBeGreaterThan(100);
    expect(escapeFramesChecked).toBeGreaterThan(500);
    expect(prevEscapeProj).toBeGreaterThan(15.0);

    logOracle(
      `ACT04-660F: maxDispRatio=${maxFrameDispRatio.toFixed(4)} straightChecked=${straightSegmentsChecked} minAlignDot=${minStraightAlignDot.toFixed(6)} breachesVerified=${breachesVerified} maxBreachDist=${maxBreachWaypointDist.toFixed(6)} escapeEnd=${prevEscapeProj.toFixed(3)} minHeroGap=${minHeroPairGap.toFixed(3)}`,
    );
    scene.dispose(ctx);
  });

  it("C2) verifies 120 frames of Act 01 Space Elevators, Doomsday Fleet Droplet motion, live uSunDir/uPlanetPos, and disjoint hero warship Box3 bounds", () => {
    const ctx = makeOracleContext();
    const root = new THREE.Group();
    const earthInertialGroup = new THREE.Group();
    const plutoRoot = new THREE.Group();
    root.add(earthInertialGroup, plutoRoot);
    const targets = new Map<string, TargetEntry>();
    const eras = new SolarEraStructures(root, earthInertialGroup, plutoRoot, ctx, targets);

    const planetRoots = new Map<string, THREE.Group>();
    const planetSurfaces = new Map<string, THREE.Mesh>();
    for (const p of SOLAR_SYSTEM_PRESET.planets) {
      const pRoot = p.id === "pluto" ? plutoRoot : new THREE.Group();
      const surf = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4));
      surf.scale.setScalar(p.visual.overviewRadius);
      pRoot.add(surf);
      if (pRoot.parent !== root) root.add(pRoot);
      const r = solarScaleRadius(p.semimajorAu, false);
      const ang = p.id === "jupiter" ? 0.85 : 0.25;
      pRoot.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      planetRoots.set(p.id, pRoot);
      planetSurfaces.set(p.id, surf);
    }
    earthInertialGroup.position.copy(planetRoots.get("earth")!.position);

    const crisisState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      solarEra: "crisis-deterrence",
      solarYears: 208.5,
      solarPlaying: true,
      solarSpeed: 6,
      solarPhysicalScale: false,
    };

    const dt = 1 / 60;
    eras.update(0, 0, 208.5, false, planetRoots, planetSurfaces, crisisState);

    const internal = eras as unknown as {
      crisisEarthElevators: {
        arms: { climber: THREE.Group }[];
        topRadius: number;
      };
      crisisDropletHolder: THREE.Group | null;
      crisisDropletMat: THREE.ShaderMaterial | null;
    };

    const elevators = internal.crisisEarthElevators;
    const dropletHolder = internal.crisisDropletHolder!;
    const dropletMat = internal.crisisDropletMat!;
    const fleet = eras.crisisDoomsdayFleet!;
    expect(elevators.arms).toHaveLength(3);
    expect(dropletHolder).toBeTruthy();
    expect(dropletMat).toBeTruthy();

    const anchorR = PLANET_VISUALS.earth.radius;
    const topRadius = elevators.topRadius;
    const prevClimberX = elevators.arms.map((a) => a.climber.position.x);
    const climberTotalTravel = [0, 0, 0];
    let maxClimberStep = 0;

    const prevDropPos = dropletHolder.position.clone();
    let dropletTotalTravel = 0;
    let maxDropletStep = 0;
    let minSunDot = 1.0;
    let maxPlanetPosErr = 0;

    const jupRoot = planetRoots.get("jupiter")!;
    const fleetWorld = new THREE.Vector3();
    const expectedSunDir = new THREE.Vector3();
    const expectedJupWorld = new THREE.Vector3();

    for (let frame = 1; frame <= 120; frame++) {
      // Gently orbit Jupiter across frames to confirm uSunDir & uPlanetPos update dynamically
      const jupR = solarScaleRadius(
        SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "jupiter")!.semimajorAu,
        false,
      );
      const jupAng = 0.85 + frame * 0.004;
      jupRoot.position.set(Math.cos(jupAng) * jupR, 0, Math.sin(jupAng) * jupR);

      eras.update(dt, frame * dt, 208.5, false, planetRoots, planetSurfaces, crisisState);
      root.updateMatrixWorld(true);

      // 1. All 3 elevator climbers move smoothly within [anchorR, topRadius]
      for (let i = 0; i < 3; i++) {
        const cx = elevators.arms[i].climber.position.x;
        expect(cx, `Frame ${frame} climber[${i}] >= anchorR`).toBeGreaterThanOrEqual(anchorR);
        expect(cx, `Frame ${frame} climber[${i}] <= topRadius`).toBeLessThanOrEqual(topRadius);
        const step = Math.abs(cx - prevClimberX[i]);
        expect(step, `Frame ${frame} climber[${i}] smooth step`).toBeLessThan(0.01);
        maxClimberStep = Math.max(maxClimberStep, step);
        climberTotalTravel[i] += step;
        prevClimberX[i] = cx;
      }

      // 2. Act 01 Droplet moves smoothly (never frozen)
      const dStep = dropletHolder.position.distanceTo(prevDropPos);
      expect(dStep, `Frame ${frame} Act 01 droplet smooth step`).toBeGreaterThan(0);
      expect(dStep, `Frame ${frame} Act 01 droplet no jump`).toBeLessThan(0.02);
      maxDropletStep = Math.max(maxDropletStep, dStep);
      dropletTotalTravel += dStep;
      prevDropPos.copy(dropletHolder.position);

      // 3. Dynamic uSunDir (unit vector pointing from fleet world pos to Sun (0,0,0)) & uPlanetPos (Jupiter world pos)
      const uSunDir = dropletMat.uniforms.uSunDir.value as THREE.Vector3;
      const uPlanetPos = dropletMat.uniforms.uPlanetPos.value as THREE.Vector3;
      expect(uSunDir.length(), `Frame ${frame} uSunDir unit-normalized`).toBeCloseTo(1.0, 4);
      fleet.getWorldPosition(fleetWorld);
      expectedSunDir.copy(fleetWorld).negate().normalize();
      const sunDot = uSunDir.dot(expectedSunDir);
      minSunDot = Math.min(minSunDot, sunDot);
      expect(sunDot, `Frame ${frame} uSunDir points to Sun`).toBeGreaterThan(0.9999);

      jupRoot.getWorldPosition(expectedJupWorld);
      const jupErr = uPlanetPos.distanceTo(expectedJupWorld);
      maxPlanetPosErr = Math.max(maxPlanetPosErr, jupErr);
      expect(jupErr, `Frame ${frame} uPlanetPos tracks Jupiter`).toBeLessThan(1e-5);
    }

    for (let i = 0; i < 3; i++) {
      expect(climberTotalTravel[i], `Climber[${i}] moved across 120 frames`).toBeGreaterThan(0.005);
    }
    expect(dropletTotalTravel, "Act 01 Droplet moved smoothly across 120 frames").toBeGreaterThan(0.08);

    // 4. Verify Act 01 hero warship mounts (natural_selection vs dreadnought) have strictly disjoint Box3 bounds (minGap > 0.10)
    const nsMount = fleet.getObjectByName("hero-natural-selection");
    const dnMount = fleet.getObjectByName("hero-dreadnought");
    expect(nsMount).toBeDefined();
    expect(dnMount).toBeDefined();
    const nsExtent = (nsMount!.userData.extent as number) ?? 0.28;
    const dnExtent = (dnMount!.userData.extent as number) ?? 0.26;
    const nsDims = parseGlbGeometry("natural_selection_cruiser.glb", nsExtent).normalizedSize;
    const dnDims = parseGlbGeometry("dreadnought_hero.glb", dnExtent).normalizedSize;

    // Build exact local-to-fleet rotated Box3 for each hero warship mount
    const buildLocalFleetBox = (mount: THREE.Object3D, dims: THREE.Vector3): THREE.Box3 => {
      mount.updateMatrix();
      const half = dims.clone().multiplyScalar(0.5);
      return new THREE.Box3(half.clone().negate(), half.clone()).applyMatrix4(mount.matrix);
    };
    const nsBoxLocal = buildLocalFleetBox(nsMount!, nsDims);
    const dnBoxLocal = buildLocalFleetBox(dnMount!, dnDims);
    expect(nsBoxLocal.intersectsBox(dnBoxLocal), "Act 01 hero warships must NOT overlap in fleet space").toBe(false);
    const localHeroGap = box3Distance(nsBoxLocal, dnBoxLocal);
    expect(localHeroGap, `Act 01 hero warships fleet-space Box3 gap=${localHeroGap.toFixed(4)} > 0.10`).toBeGreaterThan(0.10);

    // Also verify world-space Box3 disjointness and true scaled physical gap (> 0.10) after fleet.scale (0.28)
    fleet.updateWorldMatrix(true, true);
    const nsBoxWorld = new THREE.Box3(
      nsDims.clone().multiplyScalar(-0.5),
      nsDims.clone().multiplyScalar(0.5),
    ).applyMatrix4(nsMount!.matrixWorld);
    const dnBoxWorld = new THREE.Box3(
      dnDims.clone().multiplyScalar(-0.5),
      dnDims.clone().multiplyScalar(0.5),
    ).applyMatrix4(dnMount!.matrixWorld);
    expect(nsBoxWorld.intersectsBox(dnBoxWorld), "Act 01 hero warships must NOT overlap in world space").toBe(false);
    const worldAabbGap = box3Distance(nsBoxWorld, dnBoxWorld);
    const worldTrueGap = localHeroGap * fleet.scale.x;
    expect(worldAabbGap, `Act 01 hero warships world AABB gap=${worldAabbGap.toFixed(4)} > 0`).toBeGreaterThan(0.05);
    expect(worldTrueGap, `Act 01 hero warships world physical gap=${worldTrueGap.toFixed(4)} > 0.10`).toBeGreaterThan(0.10);

    logOracle(
      `ACT01-120F: climberTravel=[${climberTotalTravel.map((v) => v.toFixed(4)).join(",")}] maxClimberStep=${maxClimberStep.toFixed(5)} dropletTravel=${dropletTotalTravel.toFixed(4)} maxDropletStep=${maxDropletStep.toFixed(5)} minSunDot=${minSunDot.toFixed(6)} maxJupErr=${maxPlanetPosErr.toFixed(6)} heroGapLocal=${localHeroGap.toFixed(4)} heroGapWorldTrue=${worldTrueGap.toFixed(4)} heroGapWorldAABB=${worldAabbGap.toFixed(4)}`,
    );
  });
});
