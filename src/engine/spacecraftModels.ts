/**
 * Hard-sci-fi engineering assemblies for Ephemeris Observatory:
 *  - Stellar-Class D-He3 Fusion Dreadnoughts (Natural Selection / Blue Space / Gravity)
 *  - Doomsday Battle: four instanced warship classes and their vanguard
 *  - Curvature-Drive Starship ("Halo"), Voyager, and New Horizons probes
 */

import * as THREE from "three";
import { createRadialPsfPointsMaterial } from "./shaders/materialRegistry";
import { hashIndex, mulberry32 } from "../domain/random";
import type { EngineContext } from "./types";
import { createMetalMaterial, mergeParts, pushPart, tagObjectTree } from "./modelUtils";
import { PALETTE } from "./palette";
import type { HullTrimPBRTextures } from "./proceduralTextures";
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

/**
 * Hero Stellar-Class Dreadnought ("Natural Selection" / "Blue Space" Book II canon silhouette):
 *  - Broad faceted octagonal forward armored prow disc + tiered bridge superstructure + deck bays
 *  - Open axial space-frame truss spine, 6 clustered D-He3 cryo propellant spheres
 *  - Twin centrifugal habitation rings with lit equatorial city-strip viewports
 *  - X-angled (+/-35 deg) corrugated cherry-amber radiator wings (visible from every camera angle)
 *  - Heavy cylindrical aft engine bay with quad magnetic-mirror fusion bells & nav beacons
 */
function buildStellarDreadnought(
  hullPbrMat: THREE.MeshStandardMaterial,
  cleanAlloyMat: THREE.MeshStandardMaterial,
  darkArmorMat: THREE.MeshStandardMaterial,
  radiatorMat: THREE.MeshStandardMaterial,
  plumeMat: THREE.ShaderMaterial,
): THREE.Group {
  const ship = new THREE.Group();
  const plumes: THREE.Mesh[] = [];

  const hullParts: THREE.BufferGeometry[] = [];
  const alloyParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const radParts: THREE.BufferGeometry[] = [];
  const hotPipeParts: THREE.BufferGeometry[] = [];
  const bridgeGlowParts: THREE.BufferGeometry[] = [];

  // 1. Broad octagonal/disc forward armored prow + recessed bridge fortress (+X forward)
  const prowDisc = new THREE.CylinderGeometry(0.24, 0.27, 0.14, 8);
  pushPart(hullParts, prowDisc, 0.62, 0, 0, 0, 0, Math.PI / 2, 1.24, 0.44, 1.38);
  prowDisc.dispose();

  const innerCoreCitadel = new THREE.BoxGeometry(0.54, 0.19, 0.26);
  pushPart(hullParts, innerCoreCitadel, 0.42, 0, 0);
  innerCoreCitadel.dispose();

  const whippleCone = new THREE.ConeGeometry(0.22, 0.30, 8);
  pushPart(darkParts, whippleCone, 0.94, 0, 0, 0, 0, -Math.PI / 2, 1, 0.56, 1.28);
  whippleCone.dispose();

  const prowStem = new THREE.CylinderGeometry(0.024, 0.034, 0.36, 8);
  pushPart(darkParts, prowStem, 0.78, 0, 0, 0, 0, Math.PI / 2);
  prowStem.dispose();

  const shieldBaffle = new THREE.CylinderGeometry(0.18, 0.18, 0.024, 8);
  for (const bx of [0.80, 0.72]) {
    pushPart(darkParts, shieldBaffle, bx, 0, 0, 0, 0, Math.PI / 2, 1, 0.58, 1.34);
  }
  shieldBaffle.dispose();

  // Port & Starboard armored weapon sponsons breaking the silhouette horizontally
  const sponsonGeo = new THREE.BoxGeometry(0.44, 0.11, 0.11);
  const sponsonCap = new THREE.ConeGeometry(0.068, 0.14, 4);
  for (const sgn of [-1, 1]) {
    pushPart(darkParts, sponsonGeo, 0.42, 0, sgn * 0.21);
    pushPart(alloyParts, sponsonCap, 0.68, 0, sgn * 0.21, 0, 0, -Math.PI / 2);
  }
  sponsonGeo.dispose();
  sponsonCap.dispose();

  // Command superstructure island & warm CIC/deck viewport strips
  const bridgeBox = new THREE.BoxGeometry(0.26, 0.095, 0.16);
  pushPart(hullParts, bridgeBox, 0.36, 0.155, 0);
  bridgeBox.dispose();
  const slitBox = new THREE.BoxGeometry(0.018, 0.022, 0.125);
  pushPart(bridgeGlowParts, slitBox, 0.495, 0.168, 0);
  slitBox.dispose();
  const hangarBayGlow = new THREE.BoxGeometry(0.18, 0.026, 0.29);
  pushPart(bridgeGlowParts, hangarBayGlow, 0.54, -0.04, 0);
  hangarBayGlow.dispose();

  // 2. Open axial space-frame truss spine + 6 spherical D-He3 cryo propellant tanks (midship)
  const longeronGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.68, 6);
  const ringStrutGeo = new THREE.TorusGeometry(0.082, 0.008, 6, 12);
  const tankGeo = new THREE.SphereGeometry(0.072, 14, 10);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    pushPart(
      darkParts,
      longeronGeo,
      -0.25,
      Math.cos(a) * 0.084,
      Math.sin(a) * 0.084,
      0,
      0,
      Math.PI / 2,
    );
  }
  for (const rx of [-0.50, -0.34, -0.18, -0.02]) {
    pushPart(darkParts, ringStrutGeo, rx, 0, 0, 0, Math.PI / 2, 0);
  }
  for (const tx of [-0.36, -0.12]) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + (tx > -0.2 ? 0.5 : 0);
      pushPart(alloyParts, tankGeo, tx, Math.cos(a) * 0.086, Math.sin(a) * 0.086);
    }
  }
  longeronGeo.dispose();
  ringStrutGeo.dispose();
  tankGeo.dispose();

  // Twin broad centrifugal habitation rings + radial spokes + lit deck window bands
  const centrifugeRing = new THREE.TorusGeometry(0.225, 0.028, 10, 28);
  const habLightBand = new THREE.TorusGeometry(0.244, 0.007, 6, 28);
  const spokeGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.165, 6);
  for (const [hx, sc] of [[0.06, 1.0], [-0.14, 0.88]] as const) {
    pushPart(hullParts, centrifugeRing, hx, 0, 0, 0, Math.PI / 2, 0, sc, sc, sc);
    pushPart(bridgeGlowParts, habLightBand, hx, 0, 0, 0, Math.PI / 2, 0, sc, sc, sc);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      pushPart(darkParts, spokeGeo, hx, Math.cos(a) * 0.14 * sc, Math.sin(a) * 0.14 * sc, a, 0, 0, 1, sc, 1);
    }
  }
  centrifugeRing.dispose();
  habLightBand.dispose();
  spokeGeo.dispose();

  // 3. Dorsal & Ventral electromagnetic railgun turrets (dedicated gunmetal alloyParts)
  const tBaseGeo = new THREE.CylinderGeometry(0.032, 0.042, 0.034, 10);
  const tBarrelGeo = new THREE.CylinderGeometry(0.007, 0.009, 0.19, 6);
  for (const [tx, ty, sign] of [
    [0.52, 0.135, 1],
    [0.64, -0.115, -1],
  ] as const) {
    pushPart(darkParts, tBaseGeo, tx, ty, 0);
    for (const tz of [-0.016, 0.016]) {
      pushPart(alloyParts, tBarrelGeo, tx + 0.078, ty + sign * 0.018, tz, 0, 0, -Math.PI / 2 + sign * 0.08);
    }
  }
  tBaseGeo.dispose();
  tBarrelGeo.dispose();

  // Sensor radar dish & comms mast
  const dishGeo = new THREE.ConeGeometry(0.048, 0.018, 16, 1, true);
  const mastGeo = new THREE.CylinderGeometry(0.006, 0.009, 0.16, 6);
  pushPart(alloyParts, dishGeo, 0.25, 0.24, 0.065, 0, 0, -Math.PI * 0.35);
  pushPart(darkParts, mastGeo, 0.28, 0.22, 0);
  dishGeo.dispose();
  mastGeo.dispose();

  // 4. X-angled (+/-35 deg) corrugated thermal radiator wings + cherry-orange manifold cooling loops
  const boomGeo = new THREE.CylinderGeometry(0.012, 0.016, 0.64, 8);
  const panelSlatGeo = new THREE.BoxGeometry(0.11, 0.010, 0.56);
  const manifoldGeo = new THREE.BoxGeometry(0.50, 0.018, 0.026);
  for (const wingAngle of [0.62, -0.62, Math.PI - 0.62, -Math.PI + 0.62]) {
    const cy = Math.sin(wingAngle);
    const cz = Math.cos(wingAngle);
    pushPart(darkParts, boomGeo, -0.68, cy * 0.34, cz * 0.34, Math.PI / 2 - wingAngle, 0, 0);
    for (let sl = 0; sl < 3; sl++) {
      pushPart(
        radParts,
        panelSlatGeo,
        -0.54 - sl * 0.125,
        cy * 0.36,
        cz * 0.36,
        -wingAngle,
        0,
        0,
      );
    }
    pushPart(hotPipeParts, manifoldGeo, -0.67, cy * 0.21, cz * 0.21, -wingAngle, 0, 0);
  }
  boomGeo.dispose();
  panelSlatGeo.dispose();
  manifoldGeo.dispose();

  // 5. Aft Cylindrical Engine Bay + Quad Magnetic-Pinch D-He3 Fusion Drive Bells + Throat Cores
  const aftCollar = new THREE.CylinderGeometry(0.165, 0.145, 0.26, 12);
  pushPart(hullParts, aftCollar, -0.68, 0, 0, 0, 0, Math.PI / 2);
  aftCollar.dispose();

  const bellGeo = new THREE.CylinderGeometry(0.042, 0.068, 0.16, 14, 1, true);
  const coilRingGeo = new THREE.TorusGeometry(0.064, 0.009, 8, 18);
  const throatGeo = new THREE.SphereGeometry(0.036, 10, 8);
  const plumeGeo = new THREE.CylinderGeometry(0.034, 0.068, 0.56, 14, 1, true);
  plumeGeo.rotateZ(-Math.PI / 2);

  for (const dy of [-0.072, 0.072]) {
    for (const dz of [-0.072, 0.072]) {
      pushPart(darkParts, bellGeo, -0.86, dy, dz, 0, 0, -Math.PI / 2);
      pushPart(alloyParts, coilRingGeo, -0.89, dy, dz, 0, Math.PI / 2, 0);
      pushPart(bridgeGlowParts, throatGeo, -0.80, dy, dz, 0, 0, 0, 0.65, 1, 1);

      const plume = new THREE.Mesh(plumeGeo, plumeMat);
      plume.position.set(-1.18, dy, dz);
      plumes.push(plume);
      ship.add(plume);
    }
  }
  bellGeo.dispose();
  coilRingGeo.dispose();
  throatGeo.dispose();

  ship.add(
    new THREE.Mesh(mergeParts(hullParts), hullPbrMat),
    new THREE.Mesh(mergeParts(alloyParts), cleanAlloyMat),
    new THREE.Mesh(mergeParts(darkParts), darkArmorMat),
    new THREE.Mesh(mergeParts(radParts), radiatorMat),
    new THREE.Mesh(
      mergeParts(hotPipeParts),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.18, 0.19, 0.025) }),
    ),
    new THREE.Mesh(
      mergeParts(bridgeGlowParts),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 1.48, 0.96) }),
    ),
  );

  const navGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const portBeacon = new THREE.Mesh(navGeo, new THREE.MeshBasicMaterial({ color: "#ff4b3a" }));
  portBeacon.position.set(0.62, 0.04, -0.27);
  const stbdBeacon = new THREE.Mesh(navGeo, new THREE.MeshBasicMaterial({ color: "#32e8a0" }));
  stbdBeacon.position.set(0.62, 0.04, 0.27);
  ship.add(portBeacon, stbdBeacon);
  ship.userData.plumes = plumes;

  return ship;
}

interface SweepTarget {
  pool: number | "hero";
  index: number;
  waypoint: number;
}

const files = 20;
const ranks = 26;

/** 6-triangle arrowhead wedge (top/bottom/left/right facets + 2-triangle rear face). */
function buildWedgeHullGeometry(): THREE.BufferGeometry {
  const nose = [0.5, 0, 0];
  const tl = [-0.5, 0.07, -0.12];
  const tr = [-0.5, 0.07, 0.12];
  const bl = [-0.5, -0.05, -0.12];
  const br = [-0.5, -0.05, 0.12];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([
    ...nose, ...tl, ...tr,
    ...nose, ...bl, ...tl,
    ...nose, ...tr, ...br,
    ...nose, ...br, ...bl,
    ...tl, ...bl, ...br,
    ...tl, ...br, ...tr,
  ], 3));
  geo.computeVertexNormals();
  return geo;
}

function orbitalPoint(file: number, rank: number): THREE.Vector3 {
  const fileT = (file - (files - 1) * 0.5) / ((files - 1) * 0.5);
  const tier = ranks > 1 ? rank / (ranks - 1) : 0;
  const tierArch = Math.sin(tier * Math.PI);
  const crescentArch = 1.0 - fileT * fileT;
  const edgeWeight = Math.abs(fileT) * Math.abs(fileT);
  const slot = file + rank * files;
  const featherAngle = hashIndex(slot, 72) * Math.PI * 2;
  const featherRadius = hashIndex(slot, 71);
  const feather = (0.08 + 0.48 * edgeWeight) * (0.52 + featherRadius * 0.48);
  const radialX = Math.cos(featherAngle) * feather;
  const radialY = Math.sin(featherAngle) * feather * 0.72;
  const rankStep = rank * 0.31 * 1.22;
  const baseX = 1.8 + file - (files - 1) * 0.5;
  const baseY = 2.22 + rankStep + fileT * 2.18;
  const baseZ = -12 - rank * 1.22;

  return new THREE.Vector3(
    baseX + fileT * 0.48 * (0.35 + 0.65 * crescentArch) + radialX,
    baseY + crescentArch * 0.65 + radialY + tierArch * 0.22,
    baseZ + fileT * (0.58 + 0.95 * tierArch) + (tierArch - 0.5) * 0.42,
  );
}

/** Each target is an exact arc vertex, including collinear interior hulls. */
function buildDoomsdaySweep(
  heroes: readonly THREE.Vector3[],
  pools: readonly THREE.Vector3[][],
  classes: readonly number[],
) {
  // Establish the Waterdrop in open black sky above Jupiter's projected limb.
  // The path remains clear of the planet while preserving the exact fleet sweep.
  const sweepWaypoints = [new THREE.Vector3(-4.1, 2.55, 1.2)];
  const sweepTargets: SweepTarget[] = [];
  function visit(pool: SweepTarget["pool"], index: number, pos: THREE.Vector3) {
    sweepTargets.push({ pool, index, waypoint: sweepWaypoints.length });
    sweepWaypoints.push(pos);
  }
  // Zhang Beihai has already taken Natural Selection out of formation.
  for (let h = 1; h < heroes.length; h++) visit("hero", h, heroes[h]);
  const next = pools.map(() => 0);
  for (let rank = 0; rank < ranks; rank++) {
    const row = classes.slice(rank * files, (rank + 1) * files).map((pool) => ({ pool, index: next[pool]++ }));
    if (rank % 2) row.reverse();
    for (const { pool, index } of row) visit(pool, index, pools[pool][index]);
    if (rank + 1 < ranks) {
      // A single sharp reversal beyond the edge between consecutive ranks.
      sweepWaypoints.push(orbitalPoint(rank % 2 ? -1.6 : files + 0.6, rank + 0.5));
    }
  }
  return { sweepWaypoints, sweepTargets };
}

export interface DoomsdayFleetHandle extends ReturnType<typeof buildDoomsdaySweep> {
  escapeHeading: THREE.Vector3;
  group: THREE.Group;
  shipAnchors: THREE.Vector3[];
  shipAnchorNearIndices: number[];
  heroGroups: THREE.Group[];
  heroPlumes: THREE.Mesh[][];
  heroBaseTransforms: { pos: THREE.Vector3; rot: THREE.Euler; scale: number }[];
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
}

export function computeFleetStaggerOffset(
  rank: number,
  ranks: number,
  shipSlot: number,
): { dx: number; dy: number; dz: number } {
  const tier = ranks > 1 ? rank / (ranks - 1) : 0;
  const longitudinalStagger = (hashIndex(shipSlot, 73) - 0.5) * (0.075 + tier * 0.12);
  const verticalStagger = (hashIndex(shipSlot, 74) - 0.5) * (0.055 + tier * 0.10);
  const corridorBreak =
    (rank % 6 === 2 ? 0.13 : rank % 6 === 5 ? -0.10 : 0) * (0.65 + tier * 0.35);
  return {
    dx: longitudinalStagger + corridorBreak,
    dy: verticalStagger,
    dz: (hashIndex(shipSlot, 75) - 0.5) * (0.045 + tier * 0.09),
  };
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
  const hullGeo = new THREE.BufferGeometry();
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
  const wedgeHulls = new THREE.InstancedMesh(buildWedgeHullGeometry(), alloy, WEDGE_HULL_COUNT);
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
    ...buildDoomsdaySweep(heroBaseTransforms.map(({ pos }) => pos), positions, classes),
  };
}

/**
 * Gravity & Blue Space Deep-Space Pair (Act 01):
 *  - Gravity: integrated axial superconducting GW quadrupole antenna resonator boom
 *  - Blue Space: sleek forward sensor mast + subtle 4D refraction field aura
 */
export function buildGravityBlueSpacePair(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  hullPBR?: HullTrimPBRTextures | null,
  tagId?: string,
): THREE.Group {
  const root = new THREE.Group();
  const hullMat = createMetalMaterial(
    hullPBR ? "#b9c7da" : PALETTE.hullAlloy,
    0.84,
    0.34,
    hullPBR ? hullPBR.normalMap : metalNormalTex,
    envMap,
    {
      map: hullPBR?.map ?? null,
      roughnessMap: hullPBR?.roughnessMap ?? null,
      normalScale: hullPBR ? 0.9 : 0.35,
    },
  );
  const alloyMat = createMetalMaterial("#9aa9bc", 0.86, 0.28, metalNormalTex, envMap);
  const darkArmor = createMetalMaterial("#1b2432", 0.72, 0.42, metalNormalTex, envMap);
  const radiatorMat = createMetalMaterial("#1c212a", 0.36, 0.74, metalNormalTex, envMap, {
    doubleSide: true,
  });
  radiatorMat.emissive.set("#260502");
  radiatorMat.emissiveIntensity = 0.45;
  const plumeMat = createFusionPlumeMaterial([0.85, 1.65, 2.2], [0.22, 0.58, 1.5], 0.82);

  // Gravity: dorsal superconducting GW array resonator boom with quadrupole rings
  const gravity = buildStellarDreadnought(hullMat, alloyMat, darkArmor, radiatorMat, plumeMat);
  gravity.scale.setScalar(0.32);
  gravity.position.set(0.38, 0.16, 0.28);
  const gwBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.36, 8), alloyMat);
  gwBoom.rotation.z = Math.PI / 2;
  gwBoom.position.set(-0.08, 0.19, 0);
  gravity.add(gwBoom);
  for (const gx of [-0.20, -0.08, 0.04]) {
    const coil = new THREE.Mesh(
      new THREE.TorusGeometry(0.09, 0.009, 8, 24),
      new THREE.MeshBasicMaterial({ color: "#f0b458" }),
    );
    coil.rotation.y = Math.PI / 2;
    coil.position.set(gx, 0.19, 0);
    gravity.add(coil);
  }
  root.add(gravity);

  // Blue Space: forward sensor mast + faint translucent 4D refraction shell
  const blueSpace = buildStellarDreadnought(hullMat, alloyMat, darkArmor, radiatorMat, plumeMat);
  blueSpace.scale.setScalar(0.28);
  blueSpace.position.set(-0.38, -0.14, -0.28);
  blueSpace.rotation.y = 0.16;
  const sensorMast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.32, 6), alloyMat);
  sensorMast.rotation.z = -Math.PI / 2;
  sensorMast.position.set(1.06, 0.02, 0);
  blueSpace.add(sensorMast);
  root.add(blueSpace);

  tagObjectTree(root, tagId);
  return root;
}

/**
 * Hard-sci-fi Curvature-Drive Starship ("Halo", Act 07 / Act 08):
 *  - Ribbed titanium needle fuselage with faceted beryllium Whipple cone
 *  - Exposed truss spine + centrifuge ring + corrugated carbon radiator fins
 *  - Dual segmented superconducting Alcubierre/curvature nacelles + FUSION_PLUME exhaust
 */
export function buildCurvatureStarship(
  assets: EngineContext["assets"],
): {
  ship: THREE.Group;
  coilMaterials: THREE.MeshBasicMaterial[];
  plumeMaterial: THREE.ShaderMaterial;
} {
  const { metalNormalTex, envMap, hullPBR } = assets;
  const ship = new THREE.Group();
  const titanium = createMetalMaterial(
    hullPBR ? "#cdd8e8" : PALETTE.titanium,
    0.84,
    0.26,
    hullPBR ? hullPBR.normalMap : metalNormalTex,
    envMap,
    {
      map: hullPBR?.map ?? null,
      roughnessMap: hullPBR?.roughnessMap ?? null,
      normalScale: hullPBR ? 0.72 : 0.32,
      envMapIntensity: 0.9,
    },
  );
  const darkSpine = createMetalMaterial("#1d2635", 0.74, 0.38, metalNormalTex, envMap, {
    envMapIntensity: 0.75,
  });
  const radiator = createMetalMaterial("#1c212a", 0.36, 0.74, metalNormalTex, envMap, {
    doubleSide: true,
    envMapIntensity: 0.65,
  });
  radiator.emissive.set("#260502");
  radiator.emissiveIntensity = 0.45;

  const hullParts: THREE.BufferGeometry[] = [];
  const pts = [
    new THREE.Vector2(0.001, -0.48),
    new THREE.Vector2(0.054, -0.44),
    new THREE.Vector2(0.082, -0.24),
    new THREE.Vector2(0.094, 0.04),
    new THREE.Vector2(0.068, 0.28),
    new THREE.Vector2(0.022, 0.46),
    new THREE.Vector2(0.001, 0.58),
  ];
  const fuselageGeo = new THREE.LatheGeometry(pts, 18);
  fuselageGeo.rotateZ(-Math.PI / 2);
  pushPart(hullParts, fuselageGeo, 0, 0, 0);
  fuselageGeo.dispose();

  // Midship structural collar & Whipple shield rim
  const collar = new THREE.TorusGeometry(0.108, 0.012, 8, 24);
  pushPart(hullParts, collar, 0.02, 0, 0, 0, Math.PI / 2, 0);
  pushPart(hullParts, collar, 0.28, 0, 0, 0, Math.PI / 2, 0, 0.72, 0.72, 0.72);
  collar.dispose();
  ship.add(new THREE.Mesh(mergeParts(hullParts), titanium));

  const spineParts: THREE.BufferGeometry[] = [];
  const trussBar = new THREE.CylinderGeometry(0.007, 0.007, 0.68, 6);
  for (const dz of [-0.022, 0.022]) {
    pushPart(spineParts, trussBar, -0.02, 0.098, dz, 0, 0, Math.PI / 2);
  }
  const ablativeNose = new THREE.ConeGeometry(0.056, 0.14, 12);
  pushPart(spineParts, ablativeNose, 0.54, 0, 0, 0, 0, -Math.PI / 2);
  const primaryWhipple = new THREE.CylinderGeometry(0.062, 0.088, 0.032, 12);
  pushPart(spineParts, primaryWhipple, 0.41, 0, 0, 0, 0, -Math.PI / 2);
  const bowBrace = new THREE.CylinderGeometry(0.005, 0.006, 0.15, 6);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    pushPart(
      spineParts,
      bowBrace,
      0.34,
      Math.cos(a) * 0.068,
      Math.sin(a) * 0.068,
      a,
      0,
      Math.PI / 2 - 0.18,
    );
  }
  trussBar.dispose();
  ablativeNose.dispose();
  primaryWhipple.dispose();
  bowBrace.dispose();

  const radParts: THREE.BufferGeometry[] = [];
  const hWing = new THREE.BoxGeometry(0.24, 0.008, 0.48);
  const vFin = new THREE.BoxGeometry(0.18, 0.24, 0.008);
  pushPart(radParts, hWing, -0.24, 0, 0, 0.56, 0, 0);
  pushPart(radParts, hWing, -0.24, 0, 0, -0.56, 0, 0);
  pushPart(radParts, vFin, -0.26, 0.08, 0);
  hWing.dispose();
  vFin.dispose();
  ship.add(new THREE.Mesh(mergeParts(radParts), radiator));

  const coilMaterials: THREE.MeshBasicMaterial[] = [];
  const ringCase = new THREE.TorusGeometry(0.23, 0.016, 10, 40);
  const ringPlasma = new THREE.TorusGeometry(0.214, 0.0085, 8, 40);
  const pylonGeo = new THREE.CylinderGeometry(0.007, 0.009, 0.145, 6);
  const strutClamp = new THREE.BoxGeometry(0.042, 0.024, 0.028);

  for (const cx of [-0.15, 0.15]) {
    pushPart(spineParts, ringCase, cx, 0, 0, 0, Math.PI / 2, 0);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      pushPart(spineParts, pylonGeo, cx, Math.cos(a) * 0.148, Math.sin(a) * 0.148, a, 0, 0);
      pushPart(spineParts, strutClamp, cx, Math.cos(a) * 0.23, Math.sin(a) * 0.23, a, 0, 0);
    }

    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.58, 1.28, 1.65),
      transparent: true,
      opacity: 0.88,
    });
    coilMaterials.push(coreMat);
    const plasmaCore = new THREE.Mesh(ringPlasma, coreMat);
    plasmaCore.rotation.y = Math.PI / 2;
    plasmaCore.position.x = cx;
    ship.add(plasmaCore);
  }
  ringCase.dispose();
  pylonGeo.dispose();
  strutClamp.dispose();

  const nozzleGeo = new THREE.CylinderGeometry(0.044, 0.072, 0.095, 16, 1, true);
  pushPart(spineParts, nozzleGeo, -0.49, 0, 0, 0, 0, -Math.PI / 2);
  nozzleGeo.dispose();
  ship.add(new THREE.Mesh(mergeParts(spineParts), darkSpine));

  const plumeMaterial = createFusionPlumeMaterial([0.62, 1.45, 2.05], [0.22, 0.65, 1.6], 0.86);
  const plume = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.068, 0.42, 16, 1, true),
    plumeMaterial,
  );
  plume.rotation.z = -Math.PI / 2;
  plume.position.x = -0.68;
  ship.add(plume);

  // Share the flight effects, but never mutate the registry's cached flux material.
  void assets.loadNormalizedGLB("./models/curvature_halo.glb", 1.46).then((hero) => {
    if (!hero || !ship.parent) return;
    for (const child of ship.children) child.visible = child === plume;
    hero.traverse((part) => {
      if (
        part instanceof THREE.Mesh &&
        !Array.isArray(part.material) &&
        (part.material.name === "flux" || part.material.name === "FusionThroat")
      ) {
        part.material = coilMaterials[0];
      }
    });
    plume.position.x = -0.91;
    ship.add(hero);
  });

  return { ship, coilMaterials, plumeMaterial };
}
