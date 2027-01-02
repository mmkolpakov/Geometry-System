import * as THREE from "three";
import { hashIndex, mulberry32 } from "../domain/random";
import type { EngineContext } from "./types";
import { buildCadAssembly, type CadAssemblyOptions } from "./cadAssemblyInterpreter";
import { createMetalMaterial, tagObjectTree } from "./modelUtils";
import { PALETTE } from "./palette";
import type { HullTrimPBRTextures } from "./proceduralTextures";
import { createRadialPsfPointsMaterial } from "./shaders/materialRegistry";
import { FUSION_PLUME_FRAGMENT, FUSION_PLUME_VERTEX } from "./shaders/sky";

function createFusionPlumeMaterial(
  coreRgb: [number, number, number] = [0.88, 1.72, 2.25],
  tailRgb: [number, number, number] = [0.22, 0.58, 1.45],
  opacity = 0.85,
  uTime: { value: number } = { value: 0 },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FUSION_PLUME_VERTEX,
    fragmentShader: FUSION_PLUME_FRAGMENT,
    uniforms: {
      uTime,
      uCoreColor: { value: new THREE.Color(...coreRgb) },
      uTailColor: { value: new THREE.Color(...tailRgb) },
      uOpacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function cadMesh(name: string, normal: THREE.Texture | null, env: THREE.Texture | null): THREE.Mesh {
  const group = buildCadAssembly(name, { metalNormalTex: normal, envMap: env });
  const mesh = group.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  if (!mesh) throw new Error(`${name} CAD assembly has no mesh`);
  return mesh;
}

interface SweepTarget {
  pool: number | "hero";
  index: number;
  waypoint: number;
}
interface HeroBaseTransform {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: number;
}

export interface DoomsdayFleetHandle {
  escapeHeading: THREE.Vector3;
  group: THREE.Group;
  shipAnchors: THREE.Vector3[];
  shipAnchorNearIndices: number[];
  heroGroups: THREE.Group[];
  heroPlumes: THREE.Mesh[][];
  heroBaseTransforms: HeroBaseTransform[];
  fleetHulls: THREE.InstancedMesh;
  farHulls: THREE.InstancedMesh;
  carrierHulls: THREE.InstancedMesh;
  frigateHulls: THREE.InstancedMesh;
  wedgeHulls: THREE.InstancedMesh;
  fleetPlumes: THREE.InstancedMesh;
  farDrives: THREE.Points;
  farDriveColors: Float32Array;
  nearBasePositions: THREE.Vector3[];
  farBasePositions: THREE.Vector3[];
  carrierBasePositions: THREE.Vector3[];
  frigateBasePositions: THREE.Vector3[];
  nearBaseQuats: THREE.Quaternion[];
  farBaseQuats: THREE.Quaternion[];
  carrierBaseQuats: THREE.Quaternion[];
  frigateBaseQuats: THREE.Quaternion[];
  sweepWaypoints: THREE.Vector3[];
  sweepTargets: SweepTarget[];
}

const files = 20;
const ranks = 26;

function orbitalPoint(file: number, rank: number): THREE.Vector3 {
  const fileT = (file - (files - 1) * 0.5) / ((files - 1) * 0.5);
  const tier = rank / (ranks - 1);
  const tierArch = Math.sin(tier * Math.PI);
  const crescentArch = 1 - fileT * fileT;
  const edgeWeight = Math.abs(fileT) * Math.abs(fileT);
  const slot = file + rank * files;
  const angle = hashIndex(slot, 72) * Math.PI * 2;
  const radius = (0.08 + 0.48 * edgeWeight) * (0.52 + hashIndex(slot, 71) * 0.48);
  return new THREE.Vector3(
    1.8 + file - (files - 1) * 0.5 + fileT * 0.48 * (0.35 + 0.65 * crescentArch) + Math.cos(angle) * radius,
    2.22 + rank * 0.31 * 1.22 + fileT * 2.18 + crescentArch * 0.65 + Math.sin(angle) * radius * 0.72 + tierArch * 0.22,
    -12 - rank * 1.22 + fileT * (0.58 + 0.95 * tierArch) + (tierArch - 0.5) * 0.42,
  );
}

export function computeFleetStaggerOffset(
  rank: number,
  rankCount: number,
  shipSlot: number,
): {
  dx: number;
  dy: number;
  dz: number;
} {
  const tier = rankCount > 1 ? rank / (rankCount - 1) : 0;
  return {
    dx: (hashIndex(shipSlot, 73) - 0.5) * (0.075 + tier * 0.12) + (rank % 6 === 2 ? 0.13 : rank % 6 === 5 ? -0.10 : 0) * (0.65 + tier * 0.35),
    dy: (hashIndex(shipSlot, 74) - 0.5) * (0.055 + tier * 0.10),
    dz: (hashIndex(shipSlot, 75) - 0.5) * (0.045 + tier * 0.09),
  };
}

function buildSweep(
  heroes: readonly THREE.Vector3[],
  pools: readonly THREE.Vector3[][],
  classes: readonly number[],
): { sweepWaypoints: THREE.Vector3[]; sweepTargets: SweepTarget[] } {
  const sweepWaypoints = [new THREE.Vector3(-4.1, 2.55, 1.2)];
  const sweepTargets: SweepTarget[] = [];
  const visit = (pool: SweepTarget["pool"], index: number, position: THREE.Vector3): void => {
    sweepTargets.push({ pool, index, waypoint: sweepWaypoints.length });
    sweepWaypoints.push(position);
  };
  for (let index = 1; index < heroes.length; index++) visit("hero", index, heroes[index]!);
  const next = pools.map(() => 0);
  for (let rank = 0; rank < ranks; rank++) {
    const row = classes.slice(rank * files, (rank + 1) * files).map((pool) => ({ pool, index: next[pool]!++ }));
    if (rank % 2) row.reverse();
    for (const entry of row) visit(entry.pool, entry.index, pools[entry.pool]![entry.index]!);
    if (rank + 1 < ranks) sweepWaypoints.push(orbitalPoint(rank % 2 ? -1.6 : files + 0.6, rank + 0.5));
  }
  return { sweepWaypoints, sweepTargets };
}

export function buildDoomsdayFleet(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  hullPBR?: HullTrimPBRTextures | null,
  uTime: { value: number } = { value: 0 },
  driveTex: THREE.Texture | null = null,
): DoomsdayFleetHandle {
  const group = new THREE.Group();
  const rng = mulberry32(20261222);
  const jitter = (amount: number) => (2 * rng() - 1) * amount;
  const escapeHeading = new THREE.Vector3(1, 0.68, -0.28).normalize();
  const heading = new THREE.Euler(0, -0.36, 0.19, "YXZ");
  const plumeMat = createFusionPlumeMaterial([0.75, 1.15, 1.45], [0.18, 0.45, 0.95], 0.52, uTime);
  const shipAnchors: THREE.Vector3[] = [];
  const shipAnchorNearIndices: number[] = [];
  const heroGroups: THREE.Group[] = [];
  const heroPlumes: THREE.Mesh[][] = [];
  const heroBaseTransforms: DoomsdayFleetHandle["heroBaseTransforms"] = [];
  const heroSpecs = [
    { pos: new THREE.Vector3(8.1, 4.9, -8.65), scale: 0.67 },
    { pos: new THREE.Vector3(3.4, 0.1, -5), scale: 0.70 },
    { pos: new THREE.Vector3(-3.4, -0.65, -7), scale: 0.62 },
    { pos: new THREE.Vector3(4.9, 1.8, -9), scale: 0.73 },
  ];
  const exhaust = new THREE.CylinderGeometry(0.034, 0.068, 0.56, 14, 1, true);
  exhaust.rotateZ(-Math.PI / 2);
  for (const [h, { pos, scale }] of heroSpecs.entries()) {
    const hero = new THREE.Group();
    hero.frustumCulled = false;
    const rot = h === 0
      ? new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), escapeHeading))
      : heading;
    hero.position.copy(pos);
    hero.rotation.copy(rot);
    hero.scale.setScalar(scale);
    hero.visible = false; // Reveal only with its Blender hull, never as loose engine flares.
    const plumes: THREE.Mesh[] = [];
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) {
        const plume = new THREE.Mesh(exhaust, plumeMat);
        plume.frustumCulled = false;
        plume.position.set(0, y, z);
        plumes.push(plume);
        hero.add(plume);
      }
    }
    group.add(hero);
    shipAnchors.push(pos);
    heroGroups.push(hero);
    heroPlumes.push(plumes);
    heroBaseTransforms.push({ pos, rot, scale });
  }

  // Keep the pools empty and hidden until their respective Blender LODs load.
  const hullGeo = cadMesh("fleet-wedge", metalNormalTex, envMap).geometry.clone();
  const plumeGeo = new THREE.CylinderGeometry(0.014, 0.032, 0.22, 8, 1, true);
  plumeGeo.rotateZ(-Math.PI / 2);
  const alloy = createMetalMaterial("#e0ecf8", 0.72, 0.24, hullPBR?.normalMap ?? metalNormalTex, envMap);
  alloy.emissive.set("#223248");
  alloy.emissiveIntensity = 0.28;
  const fleetHulls = new THREE.InstancedMesh(hullGeo, alloy, 140);
  const farHulls = new THREE.InstancedMesh(hullGeo, alloy, 180);
  const carrierHulls = new THREE.InstancedMesh(hullGeo, alloy, 90);
  const frigateHulls = new THREE.InstancedMesh(hullGeo, alloy, 110);
  // Deep-rear ultra-low-poly wedge hulls: one 6-triangle geometry instanced in a single draw call,
  // extending the 520 Blender-LOD slots into an authentic 2,000-ship formation.
  const WEDGE_HULL_COUNT = 1476;
  const wedgeHulls = new THREE.InstancedMesh(cadMesh("fleet-wedge", metalNormalTex, envMap).geometry.clone(), alloy, WEDGE_HULL_COUNT);
  wedgeHulls.frustumCulled = false;
  const fleetPlumes = new THREE.InstancedMesh(plumeGeo, plumeMat, fleetHulls.count);
  fleetPlumes.visible = false;
  fleetPlumes.frustumCulled = false;
  fleetPlumes.renderOrder = 3;
  const pools = [fleetHulls, farHulls, carrierHulls, frigateHulls];
  const positions: THREE.Vector3[][] = pools.map(() => []);
  const quats: THREE.Quaternion[][] = pools.map(() => []);
  const classes = pools.flatMap((mesh, i) => Array<number>(mesh.count).fill(i));
  // Shuffle without replacement: class counts are exact, even in the deep rear.
  for (let i = classes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [classes[i], classes[j]] = [classes[j], classes[i]];
  }
  const driveCount = WEDGE_HULL_COUNT + farHulls.count + carrierHulls.count + frigateHulls.count;
  const drivePos = new Float32Array(driveCount * 3);
  const farDriveColors = new Float32Array(driveCount * 3);
  const driveCol = new Float32Array(driveCount * 3);
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  const aft = new THREE.Vector3();
  let slot = 0;
  for (let rank = 0; rank < ranks; rank++) {
    for (let file = 0; file < files; file++) {
      const pos = orbitalPoint(file, rank);
      const shipHeading = new THREE.Euler(
        heading.x + jitter(0.055),
        heading.y + jitter(0.075),
        heading.z + jitter(0.06),
        heading.order,
      );
      const quat = new THREE.Quaternion().setFromEuler(shipHeading);
      const shipSlot = slot++;
      const kind = classes[shipSlot];
      const pool = pools[kind];
      const i = positions[kind].length;
      // Apply the same small seeded organic break to every rank, including
      // the near hulls. This softens oblique screen-space striping while the
      // underlying rectangular wedge and deterministic sweep remain intact.
      const stagger = computeFleetStaggerOffset(rank, ranks, shipSlot);
      const nearScale = kind === 0 ? 0.58 : 1;
      pos.x += stagger.dx * nearScale;
      pos.y += stagger.dy * nearScale;
      pos.z += stagger.dz * nearScale;
      positions[kind].push(pos);
      quats[kind].push(quat);
      dummy.position.copy(pos);
      dummy.quaternion.copy(quat);
      dummy.scale.setScalar(0.84 + rng() * 0.30);
      dummy.updateMatrix();
      pool.setMatrixAt(i, dummy.matrix);
      const shade = 0.95 + jitter(0.10);
      tmpCol.setRGB(shade * 1.04, shade * 1.01, shade * 0.96);
      if (pool === fleetHulls) {
        const nearIdx = i;
        fleetHulls.setColorAt(nearIdx, tmpCol);
        if (file % 3 === 0) {
          shipAnchors.push(pos);
          shipAnchorNearIndices.push(nearIdx);
        }
        dummy.position.add(aft.set(-0.435, 0, 0).applyQuaternion(quat));
        const plumeLength = 0.72 + rng() * 0.33;
        dummy.scale.set(plumeLength, 0.72, 0.72);
        dummy.rotateX((rng() - 0.5) * 0.08);
        dummy.rotateY((rng() - 0.5) * 0.08);
        dummy.rotateZ((rng() - 0.5) * 0.16);
        dummy.updateMatrix();
        fleetPlumes.setMatrixAt(i, dummy.matrix);
      } else {
        if (pool === farHulls) {
          const farIdx = i;
          farHulls.setColorAt(farIdx, tmpCol);
        } else {
          pool.setColorAt(i, tmpCol);
        }
        const offset = pool === farHulls ? 0 : farHulls.count + (pool === carrierHulls ? 0 : carrierHulls.count);
        const length = pool === farHulls ? 2.15 : pool === carrierHulls ? 2.25 : 1.92;
        aft.set(-length * 0.18, 0, 0).applyQuaternion(quat).add(pos).toArray(drivePos, 3 * (offset + i));
        tmpCol.setHSL(0.575 + jitter(0.015), 0.72, 0.7 + jitter(0.08));
        tmpCol.toArray(farDriveColors, 3 * (offset + i));
      }
    }
  }
  // Distant wedge hulls + their drive glints occupy the tail of the drive buffers,
  // so every Blender-LOD drive keeps its exact index for per-ship colour updates.
  const wedgeDriveBase = farHulls.count + carrierHulls.count + frigateHulls.count;
  for (let w = 0; w < WEDGE_HULL_COUNT; w++) {
    const pos = orbitalPoint(w % files, ranks + Math.floor(w / files) * 0.5);
    pos.x += jitter(0.05);
    pos.y += jitter(0.05);
    pos.z += jitter(0.05);
    dummy.position.copy(pos);
    dummy.quaternion.copy(quats[w % 3 + 1][w % quats[w % 3 + 1].length]);
    dummy.scale.setScalar(0.42 + rng() * 0.16);
    dummy.updateMatrix();
    wedgeHulls.setMatrixAt(w, dummy.matrix);
    tmpCol.setRGB(0.98, 0.99, 1.0);
    wedgeHulls.setColorAt(w, tmpCol);
    aft.set(-0.1, 0, 0).applyQuaternion(dummy.quaternion).add(pos).toArray(drivePos, 3 * (wedgeDriveBase + w));
    tmpCol.setHSL(0.575 + jitter(0.015), 0.72, 0.7 + jitter(0.08));
    tmpCol.toArray(farDriveColors, 3 * (wedgeDriveBase + w));
  }
  wedgeHulls.instanceMatrix.needsUpdate = true;
  if (wedgeHulls.instanceColor) wedgeHulls.instanceColor.needsUpdate = true;
  group.add(wedgeHulls);
  for (const pool of pools) {
    pool.visible = false;
    pool.frustumCulled = false;
    pool.instanceMatrix.needsUpdate = true;
  }
  if (fleetHulls.instanceColor) fleetHulls.instanceColor.needsUpdate = true;
  if (farHulls.instanceColor) farHulls.instanceColor.needsUpdate = true;
  if (carrierHulls.instanceColor) carrierHulls.instanceColor.needsUpdate = true;
  if (frigateHulls.instanceColor) frigateHulls.instanceColor.needsUpdate = true;
  fleetPlumes.instanceMatrix.needsUpdate = true;
  group.add(...pools, fleetPlumes);

  const driveGeo = new THREE.BufferGeometry();
  driveGeo.setAttribute("position", new THREE.BufferAttribute(drivePos, 3));
  driveGeo.setAttribute("color", new THREE.BufferAttribute(driveCol, 3));
  driveGeo.computeBoundingSphere();
  const farDrives = new THREE.Points(
    driveGeo,
    createRadialPsfPointsMaterial({
      size: driveTex ? 0.050 : 0.038,
      map: driveTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.42,
      alphaTest: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  farDrives.frustumCulled = false;
  group.add(farDrives);
  return {
    group, shipAnchors, shipAnchorNearIndices, heroGroups, heroPlumes, heroBaseTransforms,
    fleetHulls, farHulls, carrierHulls, frigateHulls, wedgeHulls, fleetPlumes, farDrives, farDriveColors,
    nearBasePositions: positions[0], farBasePositions: positions[1],
    carrierBasePositions: positions[2], frigateBasePositions: positions[3],
    nearBaseQuats: quats[0], farBaseQuats: quats[1],
    carrierBaseQuats: quats[2], frigateBaseQuats: quats[3],
    escapeHeading,
    ...buildSweep(heroBaseTransforms.map(({ pos }) => pos), positions, classes),
  };
}

export function buildGravityBlueSpacePair(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  _hullPBR?: HullTrimPBRTextures | null,
  tagId?: string,
): THREE.Group {
  const root = new THREE.Group();
  const options: CadAssemblyOptions = { metalNormalTex, envMap };
  if (tagId !== undefined) options.tagId = tagId;
  const gravity = buildCadAssembly("gravity-blue-space", options);
  gravity.scale.setScalar(0.32);
  gravity.position.set(0.38, 0.16, 0.28);
  const blue = buildCadAssembly("gravity-blue-space", { metalNormalTex, envMap });
  blue.scale.setScalar(0.28);
  blue.position.set(-0.38, -0.14, -0.28);
  blue.rotation.y = 0.16;
  const plumeMaterial = createFusionPlumeMaterial([0.85, 1.65, 2.2], [0.22, 0.58, 1.5], 0.82);
  const plumeGeometry = new THREE.CylinderGeometry(0.034, 0.068, 0.56, 14, 1, true);
  plumeGeometry.rotateZ(-Math.PI / 2);
  for (const target of [gravity, blue]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) {
        const plume = new THREE.Mesh(plumeGeometry.clone(), plumeMaterial);
        plume.position.set(-1.18, y * 0.072, z * 0.072);
        target.add(plume);
      }
    }
  }
  root.add(gravity, blue);
  tagObjectTree(root, tagId);
  return root;
}

export function buildCurvatureStarship(
  assets: EngineContext["assets"],
): {
  ship: THREE.Group;
  coilMaterials: THREE.MeshBasicMaterial[];
  plumeMaterial: THREE.ShaderMaterial;
} {
  const ship = buildCadAssembly("curvature-starship", {
    metalNormalTex: assets.metalNormalTex,
    envMap: assets.envMap,
    mergeByMaterial: false,
  });
  const coilMaterials = [
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.58, 1.28, 1.65), transparent: true, opacity: 0.88 }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.58, 1.28, 1.65), transparent: true, opacity: 0.88 }),
  ];
  const coilMeshes = ship.children.filter(
    (child): child is THREE.Mesh => child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial,
  );
  if (coilMeshes[0]) coilMeshes[0].material = coilMaterials[0]!;
  if (coilMeshes[1]) coilMeshes[1].material = coilMaterials[1]!;
  const plumeMaterial = createFusionPlumeMaterial([0.62, 1.45, 2.05], [0.22, 0.65, 1.6], 0.86);
  const plumeGeometry = new THREE.CylinderGeometry(0.036, 0.068, 0.42, 16, 1, true);
  plumeGeometry.rotateZ(-Math.PI / 2);
  const plume = new THREE.Mesh(plumeGeometry, plumeMaterial);
  plume.position.x = -0.68;
  ship.add(plume);
  void assets.loadNormalizedGLB("./models/curvature_halo.glb", 1.46).then((hero) => {
    if (!hero || !ship.parent) return;
    for (const child of ship.children) child.visible = child === plume;
    hero.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || Array.isArray(part.material)) return;
      if (part.material.name === "flux" || part.material.name === "FusionThroat") part.material = coilMaterials[0]!;
    });
    plume.position.x = -0.91;
    ship.add(hero);
  });
  return { ship, coilMaterials, plumeMaterial };
}

export { PALETTE };
