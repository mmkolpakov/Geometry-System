import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type { HistoricalModelKind } from "../domain/epochLifecycle";
import { buildNewHorizonsProbe, buildVoyagerProbe } from "./deepSpaceProbeModels";
import { buildHistoricalOrbitalMesh } from "./historicalOrbitals";
import { makeTestContext } from "./sceneTestContext";
import {
  buildArktikaSatellite,
  buildBunkerCity,
  buildEuropaClipper,
  buildGlonassConstellation,
  buildGWTransmitter,
  buildISSStation,
  buildJWSTObservatory,
  buildPlutoVaultBeacon,
  buildSpaceElevators,
  buildStaircaseProbe,
  buildStarmanRoadster,
  buildTiangongStation,
} from "./orbitalModels";
import { buildCurvatureStarship, buildDoomsdayFleet, buildGravityBlueSpacePair } from "./spacecraftModels";
import { buildCadAssembly } from "./cadAssemblyInterpreter";

const BASELINE_COMMIT = "96008e3abe07b3949393edf57397201607070af1";

type ModelMetric = {
  triangles: number;
  meshes: number;
  size: [number, number, number];
};

type ModelEntry = {
  name: string;
  root: THREE.Object3D;
};

const BASELINE: Record<string, ModelMetric> = {
  "historical:sputnik": { triangles: 1504, meshes: 2, size: [0.90793, 1, 0.747496] },
  "historical:sputnik-2": { triangles: 1424, meshes: 3, size: [0.608882, 1, 0.608882] },
  "historical:explorer": { triangles: 704, meshes: 3, size: [0.532468, 1, 0.532468] },
  "historical:vanguard": { triangles: 984, meshes: 3, size: [1, 1, 1] },
  "historical:vostok": { triangles: 6496, meshes: 5, size: [0.860677, 1, 0.860677] },
  "historical:mercury": { triangles: 1236, meshes: 4, size: [0.694836, 1, 0.694836] },
  "historical:skylab": { triangles: 1056, meshes: 5, size: [1, 0.796558, 0.744343] },
  "historical:salyut": { triangles: 960, meshes: 6, size: [0.898551, 1, 0.255072] },
  "historical:mir": { triangles: 5296, meshes: 6, size: [1, 0.864551, 0.781356] },
  "historical:buran": { triangles: 5356, meshes: 3, size: [0.730769, 1, 0.35] },
  "historical:shuttle": { triangles: 6728, meshes: 3, size: [0.73501, 1, 0.352031] },
  "historical:apollo": { triangles: 564, meshes: 4, size: [0.394822, 1, 0.271845] },
  "historical:gateway": { triangles: 288, meshes: 3, size: [1, 0.364865, 0.183784] },
  "historical:lunar-city": { triangles: 1584, meshes: 3, size: [0.973684, 1, 0.631579] },
  "historical:space-city": { triangles: 928, meshes: 4, size: [1, 0.307692, 0.328205] },
  "historical:hubble": { triangles: 1056, meshes: 5, size: [1, 0.967973, 0.292023] },
  "historical:molniya": { triangles: 1728, meshes: 5, size: [1, 0.571888, 0.868601] },
  voyager: { triangles: 1188, meshes: 20, size: [1.069563, 0.7, 0.251179] },
  "new-horizons": { triangles: 684, meshes: 9, size: [0.62, 0.62, 0.224] },
  iss: { triangles: 236, meshes: 15, size: [0.14, 0.051, 0.114] },
  tiangong: { triangles: 780, meshes: 7, size: [0.116, 0.0284, 0.1322] },
  arktika: { triangles: 1036, meshes: 6, size: [0.141, 0.0937, 0.042723] },
  jwst: { triangles: 382, meshes: 18, size: [0.49, 0.153774, 0.49] },
  starman: { triangles: 392, meshes: 3, size: [0.259216, 0.08, 0.08] },
  clipper: { triangles: 1228, meshes: 5, size: [0.589, 0.171612, 0.13186] },
  elevator: { triangles: 7260, meshes: 25, size: [0.554755, 0.03744, 0.640576] },
  bunker: { triangles: 3580, meshes: 7, size: [0.2665, 0.348062, 0.471] },
  gw: { triangles: 5028, meshes: 7, size: [0.5664, 0.60439, 0.5664] },
  vault: { triangles: 2096, meshes: 4, size: [0.134, 0.04128, 0.134] },
  staircase: { triangles: 3684, meshes: 4, size: [0.6264, 0.6264, 0.50801] },
};

function metric(root: THREE.Object3D): ModelMetric {
  root.updateMatrixWorld(true);
  let triangles = 0;
  let meshes = 0;
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    meshes++;
    const positions = object.geometry.getAttribute("position");
    const index = object.geometry.getIndex();
    const triCount = (index ? index.count : positions.count) / 3;
    triangles += triCount * (object instanceof THREE.InstancedMesh ? object.count : 1);
  });
  const size = new THREE.Box3().setFromObject(root, true).getSize(new THREE.Vector3());
  return { triangles, meshes, size: [size.x, size.y, size.z] };
}

function models(): ModelEntry[] {
  const historicalKinds: HistoricalModelKind[] = [
    "sputnik", "sputnik-2", "explorer", "vanguard", "vostok", "mercury", "skylab",
    "salyut", "mir", "buran", "shuttle", "apollo", "gateway", "lunar-city",
    "space-city", "hubble", "molniya",
  ];
  return [
    ...historicalKinds.map((kind) => ({
      name: `historical:${kind}`,
      root: buildHistoricalOrbitalMesh(kind, null, null, kind),
    })),
    { name: "voyager", root: buildVoyagerProbe(null, null, "voyager-1") },
    { name: "new-horizons", root: buildNewHorizonsProbe(null, null, "new-horizons") },
    { name: "iss", root: buildISSStation(null, null, "iss") },
    { name: "tiangong", root: buildTiangongStation(null, null, "tiangong") },
    { name: "arktika", root: buildArktikaSatellite(null, null, "arktika") },
    { name: "jwst", root: buildJWSTObservatory(null, null, "jwst") },
    { name: "starman", root: buildStarmanRoadster(null, null, "starman") },
    { name: "clipper", root: buildEuropaClipper(null, null, "clipper") },
    { name: "elevator", root: buildSpaceElevators(0.18, null, "elevator").group },
    { name: "bunker", root: buildBunkerCity(null, null, "bunker") },
    { name: "gw", root: buildGWTransmitter(null, null, "gw") },
    { name: "vault", root: buildPlutoVaultBeacon(null, null, "vault") },
    { name: "staircase", root: buildStaircaseProbe(null, null, "staircase") },
  ];
}

describe("S3 CAD equivalence against the 96008e3 baseline", () => {
  it(`keeps recorded triangles, draw-calls and Box3 sizes from ${BASELINE_COMMIT}`, () => {
    for (const entry of models()) {
      const expected = BASELINE[entry.name];
      const actual = metric(entry.root);
      expect(expected, `${entry.name} has a baseline record`).toBeDefined();
      expect(actual.triangles, `${entry.name} triangle count does not regress`).toBeGreaterThanOrEqual(expected.triangles * 0.99);
      expect(actual.triangles, `${entry.name} triangle count remains bounded`).toBeLessThanOrEqual(expected.triangles * 1.15);
      expect(actual.meshes, `${entry.name} does not add draw-calls`).toBeLessThanOrEqual(expected.meshes);
      for (let axis = 0; axis < 3; axis++) {
        expect(actual.size[axis], `${entry.name} Box3 axis ${axis}`).toBeCloseTo(expected.size[axis], 3);
      }
    }
  });

  it("keeps parametric and batching contracts from the original runtime", () => {
    const elevator = buildSpaceElevators(0.18, null, "elevator");
    const elevatorBox = new THREE.Box3().setFromObject(elevator.group, true).getSize(new THREE.Vector3());
    expect(elevatorBox.x).toBeCloseTo(0.554755, 5);
    expect(elevatorBox.y).toBeCloseTo(0.03744, 5);
    expect(elevatorBox.z).toBeCloseTo(0.640576, 5);
    const largeElevator = buildSpaceElevators(0.35, null, "large-elevator");
    expect(Math.abs(largeElevator.arms[0]!.jaws[0]!.position.y)).toBeCloseTo(0.014, 6);
    expect(largeElevator.arms[0]!.rotors[0]!.children.length).toBeGreaterThan(0);

    const glonass = buildGlonassConstellation(24, null, null);
    expect(glonass.geometry.groups).toEqual([
      { start: 0, count: 2196, materialIndex: 0 },
      { start: 2196, count: 432, materialIndex: 1 },
      { start: 2628, count: 216, materialIndex: 2 },
    ]);

    const fleet = buildDoomsdayFleet(null, null);
    expect(fleet.shipAnchors).toHaveLength(52);
    expect(fleet.shipAnchorNearIndices).toHaveLength(48);
    const drives = fleet.farDrives.geometry.getAttribute("position").array as Float32Array;
    expect(Array.from(drives).some((value) => Math.abs(value) > 1e-8)).toBe(true);
    expect(drives[1]).toBeCloseTo(1.89582, 4);

    const pair = buildGravityBlueSpacePair(null, null, null, "gravity-blue-space");
    let plumeMaterials = 0;
    const plumeXs: number[] = [];
    pair.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.ShaderMaterial) {
        plumeMaterials++;
        plumeXs.push(object.position.x);
      }
    });
    expect(plumeMaterials).toBe(8);
    expect(plumeXs.every((x) => x === -1.18)).toBe(true);

    const curvatureAssets = makeTestContext().assets;
    curvatureAssets.loadNormalizedGLB = async () => null;
    const curvature = buildCurvatureStarship(curvatureAssets);
    expect(curvature.coilMaterials.length).toBe(2);
    expect(curvature.coilMaterials.map((material) => {
      let count = 0;
      curvature.ship.traverse((object) => {
        if (object instanceof THREE.Mesh && object.material === material) count++;
      });
      return count;
    })).toEqual([1, 1]);
    const plume = curvature.ship.children.find((object) => object instanceof THREE.Mesh && object.material === curvature.plumeMaterial);
    expect(plume).toBeInstanceOf(THREE.Mesh);
    expect((plume as THREE.Mesh).geometry.getAttribute("position").count).toBeLessThanOrEqual(64);

    const disposeSpy = vi.spyOn(THREE.BufferGeometry.prototype, "dispose");
    buildCadAssembly("hist-sputnik", { mergeByMaterial: true });
    expect(disposeSpy).toHaveBeenCalled();
    disposeSpy.mockRestore();

    const vostok = buildHistoricalOrbitalMesh("vostok", null, null, "vostok");
    let vostokSilverY = 0;
    vostok.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
      if (object.material.color.getHexString() !== "dce4ef") return;
      vostokSilverY = new THREE.Box3().setFromObject(object, true).getSize(new THREE.Vector3()).y;
    });
    expect(vostokSilverY).toBeCloseTo(0.884085, 3);
    const curvatureBox = new THREE.Box3().setFromObject(curvature.ship, true).getSize(new THREE.Vector3());
    expect(curvatureBox.x).toBeCloseTo(1.5, 3);
  });
});
