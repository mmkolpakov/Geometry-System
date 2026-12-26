/**
 * Non-heuristic real-vertex 3D Box3 collision oracle.
 *
 * Unlike config-constant or bounding-sphere checks, this oracle traverses EVERY visible
 * THREE.Mesh in the live scene graph, transforms EVERY vertex in `geometry.attributes.position`
 * by `mesh.matrixWorld`, and measures exact radial envelopes `(minR, maxR)`, exact 3D AABB
 * (`THREE.Box3`) gaps, exact vertex-to-vertex clearances, and real on-disk GLB normalized bounds.
 */

// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { readFileSync } from "node:fs";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { join } from "node:path";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import orbitalCatalogRaw from "../../public/data/orbitals.json?raw";
import spacecraftCatalogRaw from "../../public/data/spacecraft.json?raw";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import {
  getHistoricalOrbitalEntries,
  getSolarTimelineMilestones,
} from "../domain/epochLifecycle";
import {
  useObservatoryStore,
  type ObservatoryState,
  type OrbitalCatalog,
} from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { makeTestContext } from "./sceneTestContext";
import {
  MAJOR_MOONS,
  PLANET_VISUALS,
  solarScaleRadius,
  type TargetEntry,
} from "./scenes/solar/solarConfig";
import { SolarEraStructures } from "./scenes/solar/SolarEraStructures";
import { SolarSatellitesController } from "./scenes/solar/SolarSatellitesController";
import type { EngineContext } from "./types";

const EARTH_RADIUS = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.overviewRadius;
const EARTH_ATMO_RADIUS = EARTH_RADIUS * (SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.atmo?.radiusMult ?? 1.07);
const MOON_SPEC = MAJOR_MOONS.find((m) => m.id === "moon")!;
const MOON_INNER_EDGE = MOON_SPEC.orbitRadius - MOON_SPEC.radius;
const CHARON_SPEC = MAJOR_MOONS.find((m) => m.id === "charon")!;
const CHARON_INNER_EDGE = CHARON_SPEC.orbitRadius - CHARON_SPEC.radius;
const PLUTO_RADIUS = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")!.visual.overviewRadius;

const ORBITALS = JSON.parse(orbitalCatalogRaw) as OrbitalCatalog;
const SPACECRAFT = JSON.parse(spacecraftCatalogRaw).spacecraft;
const ORACLE_VERBOSE = Boolean(
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.ORACLE_VERBOSE,
);
function logOracle(line: string): void {
  if (ORACLE_VERBOSE) console.info(`[VERTEX-ORACLE] ${line}`);
}

interface VertexRadialBounds {
  minR: number;
  maxR: number;
  worldBox3: THREE.Box3;
  vertexCount: number;
  meshCount: number;
}

function isVisibleWithinSubtree(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    if (cur === root) return true;
    cur = cur.parent;
  }
  return true;
}

/**
 * Exact real-vertex radial & world-AABB oracle.
 * Transforms EVERY vertex of EVERY visible THREE.Mesh (and InstancedMesh instances) by `matrixWorld`.
 */
function measureMeshVertexRadialBounds(
  root: THREE.Object3D,
  origin: THREE.Vector3,
): VertexRadialBounds {
  root.updateWorldMatrix(true, true);
  let minR = Number.POSITIVE_INFINITY;
  let maxR = Number.NEGATIVE_INFINITY;
  let vertexCount = 0;
  let meshCount = 0;
  const worldBox3 = new THREE.Box3();
  const v = new THREE.Vector3();
  const instMat = new THREE.Matrix4();
  const combinedMat = new THREE.Matrix4();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (!isVisibleWithinSubtree(obj, root)) return;
    const pos = obj.geometry?.getAttribute("position");
    if (!pos || pos.count === 0) return;
    meshCount++;

    if (obj instanceof THREE.InstancedMesh) {
      for (let inst = 0; inst < obj.count; inst++) {
        obj.getMatrixAt(inst, instMat);
        combinedMat.multiplyMatrices(obj.matrixWorld, instMat);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(combinedMat);
          worldBox3.expandByPoint(v);
          const r = v.distanceTo(origin);
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          vertexCount++;
        }
      }
      return;
    }

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      worldBox3.expandByPoint(v);
      const r = v.distanceTo(origin);
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      vertexCount++;
    }
  });

  return { minR, maxR, worldBox3, vertexCount, meshCount };
}

/** Exact Euclidean gap between two 3D AABBs (returns 0 if intersecting or touching). */
function box3Distance(a: THREE.Box3, b: THREE.Box3): number {
  const dx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const dy = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  const dz = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return Math.hypot(dx, dy, dz);
}

/** Collects every transformed world-space vertex (as packed xyz Float64Array) from all visible meshes. */
function collectWorldVertices(root: THREE.Object3D): Float64Array {
  root.updateWorldMatrix(true, true);
  let total = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !isVisibleWithinSubtree(obj, root)) return;
    const pos = obj.geometry?.getAttribute("position");
    if (pos) total += pos.count;
  });
  const out = new Float64Array(total * 3);
  const v = new THREE.Vector3();
  let ptr = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !isVisibleWithinSubtree(obj, root)) return;
    const pos = obj.geometry?.getAttribute("position");
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      out[ptr++] = v.x;
      out[ptr++] = v.y;
      out[ptr++] = v.z;
    }
  });
  return out;
}

/** Exact minimum 3D Euclidean distance between EVERY pair of real vertices in two subtrees. */
function measureMinVertexDistance(rootA: THREE.Object3D, rootB: THREE.Object3D): number {
  const va = collectWorldVertices(rootA);
  const vb = collectWorldVertices(rootB);
  let minSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < va.length; i += 3) {
    const ax = va[i];
    const ay = va[i + 1];
    const az = va[i + 2];
    for (let j = 0; j < vb.length; j += 3) {
      const dx = ax - vb[j];
      const dy = ay - vb[j + 1];
      const dz = az - vb[j + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < minSq) minSq = d2;
    }
  }
  return Math.sqrt(minSq);
}

/** Measures real-vertex axial & perpendicular projection against a host planet's anti-solar umbra ray. */
function measureUmbraVertexEnvelope(
  root: THREE.Object3D,
  planetPos: THREE.Vector3,
  antiSolarDir: THREE.Vector3,
): { minAxial: number; maxAxial: number; maxPerp: number; vertexCount: number } {
  root.updateWorldMatrix(true, true);
  let minAxial = Number.POSITIVE_INFINITY;
  let maxAxial = Number.NEGATIVE_INFINITY;
  let maxPerp = 0;
  let vertexCount = 0;
  const v = new THREE.Vector3();
  const rel = new THREE.Vector3();
  const perpVec = new THREE.Vector3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !isVisibleWithinSubtree(obj, root)) return;
    const pos = obj.geometry?.getAttribute("position");
    if (!pos || pos.count === 0) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      rel.subVectors(v, planetPos);
      const axial = rel.dot(antiSolarDir);
      perpVec.copy(rel).addScaledVector(antiSolarDir, -axial);
      const perp = perpVec.length();
      if (axial < minAxial) minAxial = axial;
      if (axial > maxAxial) maxAxial = axial;
      if (perp > maxPerp) maxPerp = perp;
      vertexCount++;
    }
  });

  return { minAxial, maxAxial, maxPerp, vertexCount };
}

interface GltfJsonNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}

interface GltfJsonChunk {
  scenes?: { nodes?: number[] }[];
  scene?: number;
  nodes?: GltfJsonNode[];
  meshes?: { primitives: { attributes?: { POSITION?: number } }[] }[];
  accessors?: { min?: number[]; max?: number[] }[];
}

/**
 * Parses a real on-disk binary `.glb` glTF 2.0 JSON chunk, evaluates exact world-space AABB
 * corners from every mesh primitive's POSITION accessor `[min, max]` through the node hierarchy,
 * and normalizes identically to `EngineAssetRegistry.loadNormalizedGLB(url, targetExtent)`.
 */
function parseNormalizedGlbBounds(glbFileName: string, targetExtent: number): {
  box: THREE.Box3;
  size: THREE.Vector3;
  meshCount: number;
} {
  const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
  const fullPath = join(repoRoot, "public", "models", glbFileName);
  const buf = readFileSync(fullPath);
  expect(buf.subarray(0, 4).toString("ascii"), `${glbFileName} glTF magic`).toBe("glTF");
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as GltfJsonChunk;

  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const accessors = json.accessors ?? [];
  const rootNodes = json.scenes?.[json.scene ?? 0]?.nodes ?? nodes.map((_, idx) => idx);

  const rawBox = new THREE.Box3();
  const corner = new THREE.Vector3();
  let meshCount = 0;

  const visit = (nodeIdx: number, parentMat: THREE.Matrix4) => {
    const node = nodes[nodeIdx];
    if (!node) return;
    const localMat = new THREE.Matrix4();
    if (node.matrix && node.matrix.length === 16) {
      localMat.fromArray(node.matrix);
    } else {
      const pos = node.translation ? new THREE.Vector3(...node.translation) : new THREE.Vector3();
      const quat = node.rotation
        ? new THREE.Quaternion(node.rotation[0], node.rotation[1], node.rotation[2], node.rotation[3])
        : new THREE.Quaternion();
      const scl = node.scale ? new THREE.Vector3(...node.scale) : new THREE.Vector3(1, 1, 1);
      localMat.compose(pos, quat, scl);
    }
    const worldMat = new THREE.Matrix4().multiplyMatrices(parentMat, localMat);

    if (node.mesh !== undefined && meshes[node.mesh]) {
      meshCount++;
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
    for (const childIdx of node.children ?? []) {
      visit(childIdx, worldMat);
    }
  };

  const identity = new THREE.Matrix4();
  for (const rootIdx of rootNodes) visit(rootIdx, identity);

  const rawSize = rawBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(0.001, rawSize.x, rawSize.y, rawSize.z);
  const scale = targetExtent / maxDim;
  const half = rawSize.clone().multiplyScalar(scale * 0.5);
  const box = new THREE.Box3(half.clone().negate(), half.clone());
  return { box, size: box.getSize(new THREE.Vector3()), meshCount };
}

/** Builds an isolated EngineContext whose GLB loader returns null so live fallback meshes stay intact. */
function makeVertexOracleContext(): EngineContext {
  const ctx = makeTestContext();
  const texture = new THREE.Texture();
  const assets = {
    ...ctx.assets,
    hullPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    loadNormalizedGLB: async () => null,
  } as unknown as EngineAssetRegistry;
  return { ...ctx, assets };
}

function createSolarRig() {
  const ctx = makeVertexOracleContext();
  const root = new THREE.Group();
  const earthInertialGroup = new THREE.Group();
  const plutoRoot = new THREE.Group();
  root.add(earthInertialGroup, plutoRoot);
  const targets = new Map<string, TargetEntry>();
  const eras = new SolarEraStructures(root, earthInertialGroup, plutoRoot, ctx, targets);

  const planetRoots = new Map<string, THREE.Group>();
  const planetSurfaces = new Map<string, THREE.Mesh>();
  const orbitRadii = new Map<string, number>();

  for (const p of SOLAR_SYSTEM_PRESET.planets) {
    const pRoot = p.id === "pluto" ? plutoRoot : new THREE.Group();
    const surf = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4));
    surf.scale.setScalar(p.visual.overviewRadius);
    pRoot.add(surf);
    if (pRoot.parent !== root) root.add(pRoot);
    planetRoots.set(p.id, pRoot);
    planetSurfaces.set(p.id, surf);
    orbitRadii.set(p.id, solarScaleRadius(p.semimajorAu, false));
  }

  return { ctx, root, earthInertialGroup, plutoRoot, targets, eras, planetRoots, planetSurfaces, orbitRadii };
}

describe("Real-Vertex 3D Box3 Collision Oracle (Zero Heuristics)", { timeout: 20_000 }, () => {
  it("a) keeps EVERY real Space Elevator vertex <= 0.140 (>= 0.051 clear of Moon 0.1915) and >= 0.062 across 360 deg spin & climber travel", () => {
    const { root, earthInertialGroup, eras, planetRoots, planetSurfaces, orbitRadii } = createSolarRig();
    const earthOrb = orbitRadii.get("earth")!;
    planetRoots.get("earth")!.position.set(earthOrb, 0, 0);
    earthInertialGroup.position.copy(planetRoots.get("earth")!.position);

    const crisisState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      solarEra: "crisis-deterrence",
      solarYears: 225.5,
      solarPlaying: false,
      solarPhysicalScale: false,
    };
    eras.update(0, 0, 225.5, false, planetRoots, planetSurfaces, crisisState);

    const elevatorsGroup = eras.getPickCandidates()[0];
    expect(elevatorsGroup).toBeDefined();
    expect(elevatorsGroup.visible).toBe(true);

    const earthSurf = planetSurfaces.get("earth")!;
    const earthOrigin = earthInertialGroup.getWorldPosition(new THREE.Vector3());
    const rigInternal = (eras as unknown as {
      crisisEarthElevators: { animate: (phase: number, time: number) => void; topRadius: number };
    }).crisisEarthElevators;

    let globalMinR = Number.POSITIVE_INFINITY;
    let globalMaxR = Number.NEGATIVE_INFINITY;
    let totalVerticesChecked = 0;

    for (let deg = 0; deg < 360; deg += 10) {
      earthSurf.rotation.y = THREE.MathUtils.degToRad(deg);
      for (const phase of [0, 0.25, 0.5, 0.75]) {
        eras.update(0, 0, 225.5, false, planetRoots, planetSurfaces, crisisState);
        rigInternal.animate(phase, phase * 2.5);
        root.updateMatrixWorld(true);
        const bounds = measureMeshVertexRadialBounds(elevatorsGroup, earthOrigin);
        expect(bounds.vertexCount).toBeGreaterThan(500);
        if (bounds.minR < globalMinR) globalMinR = bounds.minR;
        if (bounds.maxR > globalMaxR) globalMaxR = bounds.maxR;
        totalVerticesChecked += bounds.vertexCount;
      }
    }

    logOracle(
      `space-elevator: minR=${globalMinR.toFixed(5)} maxR=${globalMaxR.toFixed(5)} moonInner=${MOON_INNER_EDGE.toFixed(4)} clearance=${(MOON_INNER_EDGE - globalMaxR).toFixed(5)} verts=${totalVerticesChecked}`,
    );
    expect(totalVerticesChecked).toBeGreaterThan(50_000);
    expect(globalMinR, `Space Elevators minVertexR=${globalMinR.toFixed(5)} >= 0.062`).toBeGreaterThanOrEqual(0.062);
    expect(globalMaxR, `Space Elevators maxVertexR=${globalMaxR.toFixed(5)} <= 0.140`).toBeLessThanOrEqual(0.140);
    expect(MOON_INNER_EDGE - globalMaxR, "Vacuum clearance to Moon inner edge (0.1915)").toBeGreaterThanOrEqual(0.051);
  });

  it("b) keeps EVERY real GW-Earth vertex <= 0.175 (< Moon 0.1915) and strictly disjoint from Space Elevators across 360 deg spin", () => {
    const { root, earthInertialGroup, targets, eras, planetRoots, planetSurfaces, orbitRadii } = createSolarRig();
    const earthOrb = orbitRadii.get("earth")!;
    planetRoots.get("earth")!.position.set(earthOrb, 0, 0);
    earthInertialGroup.position.copy(planetRoots.get("earth")!.position);

    const crisisState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      solarEra: "crisis-deterrence",
      solarYears: 225.5,
      solarPlaying: false,
      solarPhysicalScale: false,
    };
    eras.update(0, 0, 225.5, false, planetRoots, planetSurfaces, crisisState);

    const elevatorsGroup = eras.getPickCandidates()[0];
    const gwObj = targets.get("gw-earth")!.object;
    expect(gwObj.visible).toBe(true);

    const earthOrigin = earthInertialGroup.getWorldPosition(new THREE.Vector3());
    const earthSurf = planetSurfaces.get("earth")!;
    const rotor = gwObj.userData.rotor as THREE.Object3D | undefined;
    const waveRing = gwObj.userData.waveRing as THREE.Mesh | undefined;

    let gwMinR = Number.POSITIVE_INFINITY;
    let gwMaxR = Number.NEGATIVE_INFINITY;
    let minBoxGap = Number.POSITIVE_INFINITY;
    let minVertexGap = Number.POSITIVE_INFINITY;

    for (let deg = 0; deg < 360; deg += 10) {
      earthSurf.rotation.y = THREE.MathUtils.degToRad(deg);
      if (rotor) rotor.rotation.z = THREE.MathUtils.degToRad(deg * 2);
      // Evaluate peak waveRing expansion (1.35x max pulse scale in SolarEraStructures.update)
      if (waveRing) waveRing.scale.setScalar(1.35);
      eras.update(0, 0, 225.5, false, planetRoots, planetSurfaces, crisisState);
      root.updateMatrixWorld(true);

      const gwBounds = measureMeshVertexRadialBounds(gwObj, earthOrigin);
      const elevBounds = measureMeshVertexRadialBounds(elevatorsGroup, earthOrigin);

      expect(gwBounds.vertexCount).toBeGreaterThan(200);
      if (gwBounds.minR < gwMinR) gwMinR = gwBounds.minR;
      if (gwBounds.maxR > gwMaxR) gwMaxR = gwBounds.maxR;

      expect(
        gwBounds.worldBox3.intersectsBox(elevBounds.worldBox3),
        `GW-Earth Box3 intersects Space Elevators at Earth spin ${deg} deg`,
      ).toBe(false);

      const boxGap = box3Distance(gwBounds.worldBox3, elevBounds.worldBox3);
      if (boxGap < minBoxGap) minBoxGap = boxGap;

      // Exact all-pairs real vertex distance at 6 cardinal/oblique angles
      if (deg % 60 === 0) {
        const vGap = measureMinVertexDistance(gwObj, elevatorsGroup);
        if (vGap < minVertexGap) minVertexGap = vGap;
      }
    }

    logOracle(
      `gw-earth: minR=${gwMinR.toFixed(5)} maxR=${gwMaxR.toFixed(5)} moonInner=${MOON_INNER_EDGE.toFixed(4)} moonClear=${(MOON_INNER_EDGE - gwMaxR).toFixed(5)} minBoxGap=${minBoxGap.toFixed(5)} minVertGap=${minVertexGap.toFixed(5)}`,
    );
    expect(gwMinR, `GW-Earth minVertexR=${gwMinR.toFixed(5)} > Earth atmo`).toBeGreaterThan(EARTH_ATMO_RADIUS);
    expect(gwMaxR, `GW-Earth maxVertexR=${gwMaxR.toFixed(5)} <= 0.175`).toBeLessThanOrEqual(0.175);
    expect(MOON_INNER_EDGE - gwMaxR, "GW-Earth clearance to Moon inner edge (0.1915)").toBeGreaterThanOrEqual(0.016);
    expect(minBoxGap, `GW-Earth vs Elevators min Box3 gap=${minBoxGap.toFixed(5)}`).toBeGreaterThan(0.010);
    expect(minVertexGap, `GW-Earth vs Elevators min real-vertex distance=${minVertexGap.toFixed(5)}`).toBeGreaterThanOrEqual(0.020);
  });

  it("c) verifies EVERY real vertex of all Bunker Cities & Halo City clears outer moons, stays inside umbra cones, and has 0 Box3 overlap", () => {
    const { root, eras, planetRoots, planetSurfaces, orbitRadii } = createSolarRig();
    const bunkerState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      solarEra: "bunker-era",
      solarYears: 343.5,
      solarPlaying: false,
      solarPhysicalScale: false,
    };

    const outerMoonEdge = (planetId: string) =>
      Math.max(
        0,
        ...MAJOR_MOONS.filter((m) => m.parentId === planetId).map((m) => m.orbitRadius + m.radius),
      );

    const cities = [
      { id: "bunker-jupiter", planetId: "jupiter", obj: eras.bunkerJupiterRoot, umbraLen: 1.52 },
      { id: "halo-city", planetId: "jupiter", obj: eras.haloCityRoot, umbraLen: 1.52 },
      { id: "bunker-saturn", planetId: "saturn", obj: eras.bunkerSaturnRoot, umbraLen: 1.28 },
      { id: "bunker-uranus", planetId: "uranus", obj: eras.bunkerUranusRoot, umbraLen: 0.66 },
      { id: "bunker-neptune", planetId: "neptune", obj: eras.bunkerNeptuneRoot, umbraLen: 0.60 },
    ] as const;

    const citySummary = new Map<string, { minR: number; maxR: number; maxPerp: number; moonOuter: number; farR: number }>();
    let minJupPairBoxGap = Number.POSITIVE_INFINITY;

    for (let deg = 0; deg < 360; deg += 45) {
      const theta = THREE.MathUtils.degToRad(deg);
      for (const p of SOLAR_SYSTEM_PRESET.planets) {
        const r = orbitRadii.get(p.id)!;
        planetRoots.get(p.id)!.position.set(Math.cos(theta) * r, 0, Math.sin(theta) * r);
      }
      eras.update(0, 0, 343.5, false, planetRoots, planetSurfaces, bunkerState);
      root.updateMatrixWorld(true);

      for (const city of cities) {
        const planetPos = planetRoots.get(city.planetId)!.getWorldPosition(new THREE.Vector3());
        const antiSolarDir = planetPos.clone().normalize();
        const bounds = measureMeshVertexRadialBounds(city.obj, planetPos);
        const umbra = measureUmbraVertexEnvelope(city.obj, planetPos, antiSolarDir);

        expect(bounds.vertexCount, `${city.id} has real vertices`).toBeGreaterThan(200);
        const moonOuter = outerMoonEdge(city.planetId);
        expect(
          bounds.minR,
          `${city.id} real minVertexR=${bounds.minR.toFixed(4)} > ${city.planetId} outer moon ${moonOuter.toFixed(4)} at ${deg} deg`,
        ).toBeGreaterThan(moonOuter);

        const baseR = PLANET_VISUALS[city.planetId].radius;
        const farR = baseR * 0.72;
        const prev = citySummary.get(city.id);
        if (!prev) {
          citySummary.set(city.id, { minR: bounds.minR, maxR: bounds.maxR, maxPerp: umbra.maxPerp, moonOuter, farR });
        } else {
          prev.minR = Math.min(prev.minR, bounds.minR);
          prev.maxR = Math.max(prev.maxR, bounds.maxR);
          prev.maxPerp = Math.max(prev.maxPerp, umbra.maxPerp);
        }
        const coneAtMaxAxial = THREE.MathUtils.lerp(
          baseR,
          farR,
          THREE.MathUtils.clamp(umbra.maxAxial / city.umbraLen, 0, 1),
        );
        expect(
          umbra.maxPerp,
          `${city.id} maxPerp=${umbra.maxPerp.toFixed(4)} inside umbra cone (${coneAtMaxAxial.toFixed(4)}) at ${deg} deg`,
        ).toBeLessThan(coneAtMaxAxial);
        expect(
          umbra.maxPerp,
          `${city.id} maxPerp=${umbra.maxPerp.toFixed(4)} inside strict far-taper umbra (${farR.toFixed(4)}) at ${deg} deg`,
        ).toBeLessThan(farR);
      }

      // Pairwise disjoint Box3 across all 3 Jupiter bunker cylinders AND Halo City
      const jupParts = [
        ...eras.bunkerJupiterRoot.children.filter((c) => c.visible),
        eras.haloCityRoot,
      ];
      expect(jupParts.length).toBe(4);
      const jupOrigin = planetRoots.get("jupiter")!.getWorldPosition(new THREE.Vector3());
      const boxes = jupParts.map((part) => measureMeshVertexRadialBounds(part, jupOrigin).worldBox3);

      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          expect(
            boxes[i].intersectsBox(boxes[j]),
            `Jupiter bunker/halo pair (${i},${j}) Box3 overlap at ${deg} deg`,
          ).toBe(false);
          const gap = box3Distance(boxes[i], boxes[j]);
          if (gap < minJupPairBoxGap) minJupPairBoxGap = gap;
          expect(
            gap,
            `Jupiter bunker/halo pair (${i},${j}) Box3 gap > 0 at ${deg} deg`,
          ).toBeGreaterThan(0.05);
        }
      }
    }
    for (const [id, s] of citySummary) {
      logOracle(
        `${id}: minR=${s.minR.toFixed(5)} maxR=${s.maxR.toFixed(5)} outerMoon=${s.moonOuter.toFixed(4)} maxPerp=${s.maxPerp.toFixed(5)} farUmbraR=${s.farR.toFixed(4)}`,
      );
    }
    logOracle(`jupiter-bunkers+halo minPairBoxGap=${minJupPairBoxGap.toFixed(5)}`);
  });

  it("d) seats EVERY real Pluto Vault vertex cleanly on Pluto's crust (0.032) and strictly inside Charon's inner edge", () => {
    const { root, plutoRoot, targets, eras, planetRoots, planetSurfaces, orbitRadii } = createSolarRig();
    const plutoOrb = orbitRadii.get("pluto")!;
    plutoRoot.position.set(plutoOrb, 0, 0);

    const bunkerState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      solarEra: "bunker-era",
      solarYears: 368.5,
      solarPlaying: false,
      solarPhysicalScale: false,
    };
    eras.update(0, 0, 368.5, false, planetRoots, planetSurfaces, bunkerState);

    const vaultObj = targets.get("pluto-vault")!.object;
    expect(vaultObj.visible).toBe(true);
    const plutoSurf = planetSurfaces.get("pluto")!;
    const plutoOrigin = plutoRoot.getWorldPosition(new THREE.Vector3());

    let minR = Number.POSITIVE_INFINITY;
    let maxR = Number.NEGATIVE_INFINITY;
    for (let deg = 0; deg < 360; deg += 30) {
      plutoSurf.rotation.y = THREE.MathUtils.degToRad(deg);
      eras.update(0, 0, 368.5, false, planetRoots, planetSurfaces, bunkerState);
      root.updateMatrixWorld(true);
      const bounds = measureMeshVertexRadialBounds(vaultObj, plutoOrigin);
      expect(bounds.vertexCount).toBeGreaterThan(200);
      if (bounds.minR < minR) minR = bounds.minR;
      if (bounds.maxR > maxR) maxR = bounds.maxR;
    }

    logOracle(
      `pluto-vault: minR=${minR.toFixed(5)} maxR=${maxR.toFixed(5)} plutoR=${PLUTO_RADIUS.toFixed(4)} charonInner=${CHARON_INNER_EDGE.toFixed(4)}`,
    );
    // Recessed flush into Pluto surface (0.032): base sits slightly below 0.032, dome crowns cleanly above 0.032
    expect(minR, `Pluto vault minVertexR=${minR.toFixed(5)} seated in crust`).toBeGreaterThanOrEqual(PLUTO_RADIUS * 0.90);
    expect(minR, `Pluto vault minVertexR=${minR.toFixed(5)} <= Pluto radius ${PLUTO_RADIUS}`).toBeLessThanOrEqual(PLUTO_RADIUS);
    expect(maxR, `Pluto vault maxVertexR=${maxR.toFixed(5)} crowns Pluto crust`).toBeGreaterThanOrEqual(PLUTO_RADIUS);
    expect(maxR, `Pluto vault maxVertexR=${maxR.toFixed(5)} strictly inside Charon inner edge ${CHARON_INNER_EDGE.toFixed(4)}`).toBeLessThan(CHARON_INNER_EDGE);
    expect(maxR, `Pluto vault maxVertexR=${maxR.toFixed(5)} < 0.075`).toBeLessThan(0.075);
  });

  it("e) keeps EVERY real vertex of ALL 18 rendered Earth satellites (ISS, Tiangong, Arktika-M1 + 15 historical) inside (earthAtmo, moonInnerEdge)", () => {
    const root = new THREE.Group();
    const earth = new THREE.Group();
    earth.position.set(1.5, 0, 0);
    root.add(earth);
    const targets: ConstructorParameters<typeof SolarSatellitesController>[3] = new Map();
    const controller = new SolarSatellitesController(root, earth, makeVertexOracleContext(), targets);

    const state: ObservatoryState = {
      ...useObservatoryStore.getState(),
      orbitals: ORBITALS,
      spacecraft: SPACECRAFT,
      solarPlaying: true,
      solarSpeed: 12,
      solarPhysicalScale: false,
      selectedSolarBody: "earth",
    };
    controller.setOrbitsVisible(true);
    controller.setConstellationsVisible(true);
    controller.setDeepSpaceVisible(true);

    const expectedEarthIds = new Set<string>([
      "iss",
      "tiangong",
      "arktika-m1",
      ...getHistoricalOrbitalEntries()
        .filter((e) => !e.historicalOrbital?.center)
        .map((e) => e.id),
    ]);
    expect(expectedEarthIds.size).toBe(18);

    const measuredBounds = new Map<string, { minR: number; maxR: number }>();
    const earthOrigin = earth.getWorldPosition(new THREE.Vector3());

    // Sample all real-2026 milestones + dense 1957..2026 years so every historical craft is active,
    // advancing orbital phase at each active epoch to verify perigee and apogee vertex envelopes.
    const sampleYears = new Set<number>(
      getSolarTimelineMilestones()
        .filter((m) => m.era === "real-2026")
        .map((m) => m.solarYears),
    );
    for (const entry of getHistoricalOrbitalEntries()) {
      if (entry.historicalOrbital?.center) continue;
      // Midpoint of each craft's operational span (calendarYear = 2000 + solarYears)
      const launch = entry.startYear;
      const end = entry.endYear ?? 2027;
      const midYear = (launch + Math.min(end, 2027)) * 0.5;
      sampleYears.add(midYear - 2000);
    }

    for (const solarYears of sampleYears) {
      state.solarYears = solarYears;
      state.solarEra = "real-2026";
      for (let step = 0; step < 6; step++) {
        controller.update(0.35, solarYears, false, false, step === 0, earth, EARTH_RADIUS, state);
        root.updateMatrixWorld(true);

        for (const [id, mesh] of [...controller.historicalMeshes, ...controller.stationMeshes]) {
          if (!mesh.visible || mesh.parent !== controller.earthRealOrbitGroup) continue;
          const bounds = measureMeshVertexRadialBounds(mesh, earthOrigin);
          expect(bounds.vertexCount, `${id} has real mesh vertices`).toBeGreaterThan(0);
          expect(
            bounds.minR,
            `${id} real minVertexR=${bounds.minR.toFixed(5)} > earthAtmo (${EARTH_ATMO_RADIUS.toFixed(5)})`,
          ).toBeGreaterThan(EARTH_ATMO_RADIUS);
          expect(
            bounds.maxR,
            `${id} real maxVertexR=${bounds.maxR.toFixed(5)} < moonInnerEdge (${MOON_INNER_EDGE.toFixed(5)})`,
          ).toBeLessThan(MOON_INNER_EDGE);

          const prev = measuredBounds.get(id);
          if (!prev) {
            measuredBounds.set(id, { minR: bounds.minR, maxR: bounds.maxR });
          } else {
            prev.minR = Math.min(prev.minR, bounds.minR);
            prev.maxR = Math.max(prev.maxR, bounds.maxR);
          }
        }
      }
    }

    // Ensure EVERY SINGLE ONE of the 18 Earth satellites was verified with real vertices (zero silent skips)
    expect([...measuredBounds.keys()].sort()).toEqual([...expectedEarthIds].sort());
    let satGlobalMin = Number.POSITIVE_INFINITY;
    let satGlobalMax = Number.NEGATIVE_INFINITY;
    for (const [id, b] of [...measuredBounds.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      satGlobalMin = Math.min(satGlobalMin, b.minR);
      satGlobalMax = Math.max(satGlobalMax, b.maxR);
      logOracle(`earth-sat[${id}]: minR=${b.minR.toFixed(5)} maxR=${b.maxR.toFixed(5)}`);
    }
    logOracle(
      `earth-sat-all(18): minR=${satGlobalMin.toFixed(5)} maxR=${satGlobalMax.toFixed(5)} earthAtmo=${EARTH_ATMO_RADIUS.toFixed(5)} moonInner=${MOON_INNER_EDGE.toFixed(4)}`,
    );
  });

  it("f) verifies real on-disk GLB normalized bounds for space_elevator_terminal.glb (0.018) and gw_relay_antenna.glb (0.85 * 0.024)", () => {
    const terminalGlb = parseNormalizedGlbBounds("space_elevator_terminal.glb", 0.018);
    expect(terminalGlb.meshCount).toBeGreaterThanOrEqual(1);
    const maxTerminalDim = Math.max(terminalGlb.size.x, terminalGlb.size.y, terminalGlb.size.z);
    expect(maxTerminalDim).toBeCloseTo(0.018, 5);

    // Mount real normalized terminal GLB box at topRadius = EARTH_RADIUS * 1.62 across 360 deg spin
    const topRadius = EARTH_RADIUS * 1.62;
    const { root, earthInertialGroup, eras, planetRoots, planetSurfaces, orbitRadii } = createSolarRig();
    const earthOrb = orbitRadii.get("earth")!;
    planetRoots.get("earth")!.position.set(earthOrb, 0, 0);
    earthInertialGroup.position.copy(planetRoots.get("earth")!.position);

    const crisisState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      solarEra: "crisis-deterrence",
      solarYears: 225.5,
      solarPlaying: false,
      solarPhysicalScale: false,
    };
    eras.update(0, 0, 225.5, false, planetRoots, planetSurfaces, crisisState);

    const rigInternal = (eras as unknown as {
      crisisEarthElevators: { arms: { mount: THREE.Group; fallback: THREE.Mesh }[]; topRadius: number };
    }).crisisEarthElevators;
    expect(rigInternal.topRadius).toBeCloseTo(topRadius, 6);

    // Replace fallback hub on all 3 arms with exact GLB bounding-box solid mesh
    const termGeo = new THREE.BoxGeometry(terminalGlb.size.x, terminalGlb.size.y, terminalGlb.size.z);
    for (const arm of rigInternal.arms) {
      arm.fallback.visible = false;
      arm.mount.add(new THREE.Mesh(termGeo));
    }

    const gwGlb = parseNormalizedGlbBounds("gw_relay_antenna.glb", 0.85 * 0.024);
    expect(gwGlb.meshCount).toBeGreaterThanOrEqual(1);
    const gwOriginPos = new THREE.Vector3(0.048, 0.148, -0.040);
    const gwProxy = new THREE.Mesh(new THREE.BoxGeometry(gwGlb.size.x, gwGlb.size.y, gwGlb.size.z));
    gwProxy.position.copy(gwOriginPos);
    earthInertialGroup.add(gwProxy);

    const earthOrigin = earthInertialGroup.getWorldPosition(new THREE.Vector3());
    const earthSurf = planetSurfaces.get("earth")!;
    let maxTerminalR = 0;
    let maxGwGlbR = 0;
    let minGlbBoxGap = Number.POSITIVE_INFINITY;

    for (let deg = 0; deg < 360; deg += 15) {
      earthSurf.rotation.y = THREE.MathUtils.degToRad(deg);
      eras.update(0, 0, 225.5, false, planetRoots, planetSurfaces, crisisState);
      root.updateMatrixWorld(true);

      const gwBounds = measureMeshVertexRadialBounds(gwProxy, earthOrigin);
      maxGwGlbR = Math.max(maxGwGlbR, gwBounds.maxR);

      for (const arm of rigInternal.arms) {
        const termBounds = measureMeshVertexRadialBounds(arm.mount, earthOrigin);
        maxTerminalR = Math.max(maxTerminalR, termBounds.maxR);
        expect(termBounds.worldBox3.intersectsBox(gwBounds.worldBox3)).toBe(false);
        minGlbBoxGap = Math.min(minGlbBoxGap, box3Distance(termBounds.worldBox3, gwBounds.worldBox3));
      }
    }

    logOracle(
      `glb: space_elevator_terminal(0.018) maxR=${maxTerminalR.toFixed(5)} (<0.125), gw_relay_antenna(0.85*0.024) maxR=${maxGwGlbR.toFixed(5)} (<=0.175), minBoxGap=${minGlbBoxGap.toFixed(5)}`,
    );
    expect(maxTerminalR, `space_elevator_terminal.glb max radial reach=${maxTerminalR.toFixed(5)} < 0.125`).toBeLessThan(0.125);
    expect(maxGwGlbR, `gw_relay_antenna.glb max radial reach=${maxGwGlbR.toFixed(5)} <= 0.175`).toBeLessThanOrEqual(0.175);
    expect(MOON_INNER_EDGE - maxGwGlbR, "gw_relay_antenna.glb clearance to Moon (0.1915)").toBeGreaterThanOrEqual(0.016);
    expect(minGlbBoxGap, `GLB terminal vs GW-Earth min Box3 gap=${minGlbBoxGap.toFixed(5)}`).toBeGreaterThan(0.020);
  });
});
