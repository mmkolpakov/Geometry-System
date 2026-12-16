/**
 * Procedural engineering CAD models for Kontur Observatory (v3.3).
 * Zero external GLTF/OBJ assets — builds multi-part spacecraft, warships, and
 * curvature vessels cleanly from brushed-metal/Kapton PBR materials and custom shaders.
 */

import * as THREE from "three";
import { hashIndex } from "../domain/random";
import { createMetalMaterial, tagObjectTree } from "./modelUtils";
import { PALETTE } from "./palette";
import type { HullTrimPBRTextures } from "./proceduralTextures";
import { WAVE_SHELL_FRAGMENT, WAVE_SHELL_VERTEX } from "./shaders";

/**
 * Voyager 1 / 2 scale CAD assembly:
 *  - 3.7 m curved parabolic High-Gain Antenna (Lathe profile) + Cassegrain sub-reflector & 3-strut tripod
 *  - 10-sided decagonal electronics bus + Golden Record plaque
 *  - 3-canister MHW-RTG nuclear boom + long triangulated magnetometer boom
 *  - Twin V-angled PRA/PWS whip antennas + articulated scan platform
 */
export function buildVoyagerProbe(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagBodyId?: string,
): THREE.Group {
  const root = new THREE.Group();
  const whitePaint = createMetalMaterial("#e2e8f0", 0.25, 0.42, metalNormalTex, envMap, { doubleSide: true });
  const darkCarbon = createMetalMaterial(PALETTE.darkCarbon, 0.55, 0.52, metalNormalTex, envMap);
  const goldKapton = createMetalMaterial(PALETTE.amberGold, 0.85, 0.26, metalNormalTex, envMap);
  const strutAlloy = createMetalMaterial("#9aa8b8", 0.8, 0.3, metalNormalTex, envMap);

  // Curved parabolic High-Gain Antenna facing +Z (looks toward Sun)
  const dishProfile: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = 0.002 + t * 0.22;
    const z = (t * t) * 0.062;
    dishProfile.push(new THREE.Vector2(r, z));
  }
  const dishGeo = new THREE.LatheGeometry(dishProfile, 28);
  dishGeo.rotateX(Math.PI / 2);
  const dish = new THREE.Mesh(dishGeo, whitePaint);
  root.add(dish);

  // Cassegrain sub-reflector + 3 feed tripod struts
  const subRef = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.044, 0.016, 16),
    strutAlloy,
  );
  subRef.rotation.x = Math.PI / 2;
  subRef.position.z = 0.145;
  root.add(subRef);

  const strutGeo = new THREE.CylinderGeometry(0.004, 0.004, 1, 6);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const start = new THREE.Vector3(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.032);
    const end = new THREE.Vector3(Math.cos(a) * 0.025, Math.sin(a) * 0.025, 0.142);
    const dir = end.clone().sub(start);
    const len = dir.length();
    const strut = new THREE.Mesh(strutGeo, strutAlloy);
    strut.scale.y = len;
    strut.position.copy(start).addScaledVector(dir, 0.5);
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    root.add(strut);
  }

  // Decagonal electronics bus flush to dish + Golden Record plaque on +X face
  const bus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10),
    darkCarbon,
  );
  bus.rotation.x = Math.PI / 2;
  bus.position.z = -0.045;
  root.add(bus);

  const goldenRecord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.008, 20),
    goldKapton,
  );
  goldenRecord.rotation.z = Math.PI / 2;
  goldenRecord.position.set(0.104, 0, -0.045);
  root.add(goldenRecord);

  // MHW-RTG nuclear boom (-X/-Y diagonal)
  const rtgBoom = new THREE.Group();
  rtgBoom.position.set(-0.08, -0.04, -0.06);
  rtgBoom.rotation.set(0, 0, 0.36);
  const rtgArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.01, 0.28, 8),
    strutAlloy,
  );
  rtgArm.rotation.z = Math.PI / 2;
  rtgArm.position.x = -0.14;
  rtgBoom.add(rtgArm);
  for (let c = 0; c < 3; c++) {
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.065, 10),
      darkCarbon,
    );
    can.rotation.z = Math.PI / 2;
    can.position.x = -0.17 - c * 0.072;
    rtgBoom.add(can);
  }
  root.add(rtgBoom);

  // Triangulated long magnetometer truss boom (+X/+Y)
  const magLen = 0.62;
  const magBoom = new THREE.Group();
  magBoom.position.set(0.08, 0.05, -0.06);
  magBoom.rotation.z = -0.45;
  for (let s = 0; s < 3; s++) {
    const a = (s / 3) * Math.PI * 2;
    const spar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.003, 0.003, magLen, 5),
      strutAlloy,
    );
    spar.rotation.z = -Math.PI / 2;
    spar.position.set(magLen * 0.5, Math.cos(a) * 0.014, Math.sin(a) * 0.014);
    magBoom.add(spar);
  }
  const magSensor = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.024, 0.024),
    goldKapton,
  );
  magSensor.position.set(magLen, 0, 0);
  magBoom.add(magSensor);
  root.add(magBoom);

  // Science scan platform (+Y boom)
  const scanArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.007, 0.2, 6),
    strutAlloy,
  );
  scanArm.position.set(0.03, 0.15, -0.05);
  const scanHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.044, 0.058),
    goldKapton,
  );
  scanHead.position.set(0.03, 0.25, -0.045);
  root.add(scanArm, scanHead);

  // Twin V-angled PRA/PWS whip antennas anchored into bus corners
  for (const side of [-1, 1]) {
    const whip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0022, 0.0035, 0.36, 5),
      strutAlloy,
    );
    whip.position.set(side * 0.125, -0.14, -0.065);
    whip.rotation.z = -side * 0.65;
    whip.rotation.x = -0.22;
    root.add(whip);
  }

  const locator = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.35, 36),
    new THREE.MeshBasicMaterial({
      color: PALETTE.amber,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    }),
  );
  locator.name = "probe-locator";
  root.add(locator);

  tagObjectTree(root, tagBodyId);
  return root;
}

/**
 * New Horizons scale CAD assembly:
 *  - Triangular gold-Kapton spacecraft bus + 2.1 m curved dish + sub-reflector
 *  - Finned GPHS-RTG cylinder + LORRI telescope barrel
 */
export function buildNewHorizonsProbe(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagBodyId?: string,
): THREE.Group {
  const root = new THREE.Group();
  const whitePaint = createMetalMaterial("#e5ecf4", 0.28, 0.4, metalNormalTex, envMap, { doubleSide: true });
  const goldKapton = createMetalMaterial("#dfb04b", 0.86, 0.24, metalNormalTex, envMap);
  const darkCarbon = createMetalMaterial("#202630", 0.58, 0.5, metalNormalTex, envMap);
  const alloy = createMetalMaterial("#9fb0c4", 0.82, 0.28, metalNormalTex, envMap);

  const shape = new THREE.Shape();
  shape.moveTo(0, 0.15);
  shape.lineTo(-0.14, -0.1);
  shape.lineTo(0.14, -0.1);
  shape.closePath();
  const triGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  triGeo.translate(0, 0, -0.09);
  const bus = new THREE.Mesh(triGeo, goldKapton);
  root.add(bus);

  // Curved 2.1 m parabolic dish
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    profile.push(new THREE.Vector2(0.002 + t * 0.18, t * t * 0.052));
  }
  const dishGeo = new THREE.LatheGeometry(profile, 24);
  dishGeo.rotateX(Math.PI / 2);
  root.add(new THREE.Mesh(dishGeo, whitePaint));

  const sub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.014, 14), alloy);
  sub.rotation.x = Math.PI / 2;
  sub.position.z = 0.115;
  root.add(sub);

  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const s = new THREE.Vector3(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.025);
    const e = new THREE.Vector3(Math.cos(a) * 0.018, Math.sin(a) * 0.018, 0.112);
    const d = e.clone().sub(s);
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0035, 0.0035, d.length(), 5),
      alloy,
    );
    leg.position.copy(s).addScaledVector(d, 0.5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    root.add(leg);
  }

  // Finned RTG protruding from corner
  const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.16, 10), darkCarbon);
  rtg.rotation.z = -Math.PI / 2.6;
  rtg.position.set(0.15, -0.09, -0.05);
  root.add(rtg);

  // LORRI long-range telescope tube mounted onto triangular bus edge
  const lorri = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.12, 12), alloy);
  lorri.position.set(-0.048, 0.068, -0.05);
  lorri.rotation.z = 0.52;
  root.add(lorri);

  const locator = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.31, 32),
    new THREE.MeshBasicMaterial({
      color: PALETTE.cyan,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    }),
  );
  locator.name = "probe-locator";
  root.add(locator);

  tagObjectTree(root, tagBodyId);
  return root;
}

/**
 * Industrial Stellar-Class Dreadnought ("Natural Selection" / "Blue Space" class):
 *  - Sci-fi armor trim-sheet PBR hull + sculpted beveled prow wedge + twin railgun turrets
 *  - Structural dorsal keel truss, recessed lit bridge citadel windows, quad magnetic fusion bells
 *  - Radiating dark-carbon thermal fins with faint glowing heat-pipe edge strips
 */
function buildStellarDreadnought(
  hullMat: THREE.MeshStandardMaterial,
  darkArmor: THREE.MeshStandardMaterial,
  radiatorMat: THREE.MeshStandardMaterial,
  plumeMat: THREE.ShaderMaterial,
): THREE.Group {
  const ship = new THREE.Group();
  const heatPipeMat = new THREE.MeshBasicMaterial({ color: "#c85224" });
  const bridgeGlow = new THREE.MeshBasicMaterial({ color: PALETTE.amberBright });

  // Tapered octagonal primary engineering hull
  const mainHull = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.145, 1.55, 8),
    hullMat,
  );
  mainHull.rotation.z = Math.PI / 2;
  ship.add(mainHull);

  // Beveled industrial prow ram / armored bow wedge
  const prowShape = new THREE.Shape();
  prowShape.moveTo(0, -0.09);
  prowShape.lineTo(0.46, -0.025);
  prowShape.lineTo(0.52, 0.015);
  prowShape.lineTo(0, 0.09);
  prowShape.closePath();
  const bowGeo = new THREE.ExtrudeGeometry(prowShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  bowGeo.translate(0.75, 0, -0.08);
  ship.add(new THREE.Mesh(bowGeo, darkArmor));

  for (const sgn of [-1, 1]) {
    const cheekArmor = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.065, 0.085),
      darkArmor,
    );
    cheekArmor.position.set(0.24, 0, sgn * 0.125);
    ship.add(cheekArmor);
  }

  // Heavy structural frame rings + equipment trench spine
  const collarGeo = new THREE.CylinderGeometry(0.156, 0.156, 0.055, 8);
  collarGeo.rotateZ(Math.PI / 2);
  for (const rx of [-0.56, -0.22, 0.14, 0.52]) {
    const collar = new THREE.Mesh(collarGeo, darkArmor);
    collar.position.x = rx;
    ship.add(collar);
  }

  // Elevated command bridge citadel + illuminated command viewport slit + sensor mast
  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.09, 0.14),
    hullMat,
  );
  bridge.position.set(-0.18, 0.155, 0);
  ship.add(bridge);
  const slit = new THREE.Mesh(
    new THREE.BoxGeometry(0.015, 0.018, 0.105),
    bridgeGlow,
  );
  slit.position.set(-0.02, 0.165, 0);
  ship.add(slit);
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.005, 0.009, 0.16, 6),
    darkArmor,
  );
  mast.position.set(-0.24, 0.25, 0);
  ship.add(mast);

  // Twin dorsal electromagnetic railgun turrets
  const turretBaseGeo = new THREE.CylinderGeometry(0.036, 0.046, 0.032, 8);
  const barrelGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.16, 6);
  for (const tx of [0.36, 0.58]) {
    const turretBase = new THREE.Mesh(turretBaseGeo, darkArmor);
    turretBase.position.set(tx, 0.13, 0);
    ship.add(turretBase);
    for (const tz of [-0.014, 0.014]) {
      const barrel = new THREE.Mesh(barrelGeo, hullMat);
      barrel.rotation.z = -Math.PI / 2 + 0.12;
      barrel.position.set(tx + 0.07, 0.145, tz);
      ship.add(barrel);
    }
  }

  // Dual lateral heat-rejection radiator arrays + cherry-orange heat-pipe edge strips
  const finGeo = new THREE.BoxGeometry(0.48, 0.01, 0.52);
  const pipeGeo = new THREE.BoxGeometry(0.46, 0.012, 0.014);
  for (const sgn of [-1, 1]) {
    const fin = new THREE.Mesh(finGeo, radiatorMat);
    fin.position.set(-0.46, 0, sgn * 0.34);
    fin.rotation.x = sgn * 0.16;
    ship.add(fin);

    const pipeEdge = new THREE.Mesh(pipeGeo, heatPipeMat);
    pipeEdge.position.set(-0.46, -0.041, sgn * 0.597);
    ship.add(pipeEdge);
  }

  // Aft quad magnetic fusion bell cluster (2x2 recessed nozzles + 4 plasma plumes)
  const aftBlock = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.125, 0.18, 8),
    darkArmor,
  );
  aftBlock.rotation.z = Math.PI / 2;
  aftBlock.position.x = -0.82;
  ship.add(aftBlock);

  const bellGeo = new THREE.CylinderGeometry(0.032, 0.052, 0.11, 10, 1, true);
  bellGeo.rotateZ(-Math.PI / 2);
  const plumeGeo = new THREE.ConeGeometry(0.042, 0.36, 12, 1, true);
  plumeGeo.rotateZ(-Math.PI / 2);

  for (const dy of [-0.055, 0.055]) {
    for (const dz of [-0.055, 0.055]) {
      const bell = new THREE.Mesh(bellGeo, darkArmor);
      bell.position.set(-0.94, dy, dz);
      ship.add(bell);

      const plume = new THREE.Mesh(plumeGeo, plumeMat);
      plume.position.set(-1.14, dy, dz);
      ship.add(plume);
    }
  }

  return ship;
}

/**
 * The Dark Forest Doomsday-Battle Solar System Fleet:
 *  - Two detailed foreground/midrange Stellar-Class Dreadnoughts flanking the Droplet attack corridor
 *  - 180 distant multi-part warship hulls + thruster plumes arranged in the iconic rectangular 3D grid wall
 *    returning live world hull anchor coordinates so interceptors & explosions synchronize with the battle!
 */
export function buildDoomsdayFleet(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  hullPBR?: HullTrimPBRTextures | null,
): { group: THREE.Group; shipAnchors: THREE.Vector3[] } {
  const group = new THREE.Group();
  const hullMat = createMetalMaterial(
    hullPBR ? "#cdd8e8" : PALETTE.hullAlloy,
    0.82,
    0.34,
    hullPBR ? hullPBR.normalMap : metalNormalTex,
    envMap,
    {
      map: hullPBR?.map ?? null,
      roughnessMap: hullPBR?.roughnessMap ?? null,
      ...(hullPBR
        ? {
            emissive: "#ffcf85",
            emissiveMap: hullPBR.emissiveMap,
            emissiveIntensity: 1.15,
          }
        : {}),
      normalScale: hullPBR ? 0.85 : 0.35,
    },
  );
  const darkArmor = createMetalMaterial(PALETTE.darkArmor, 0.72, 0.42, metalNormalTex, envMap);
  const radiatorMat = createMetalMaterial(PALETTE.radiator, 0.55, 0.48, metalNormalTex, envMap, {
    doubleSide: true,
  });
  const plumeMat = new THREE.ShaderMaterial({
    vertexShader: WAVE_SHELL_VERTEX,
    fragmentShader: WAVE_SHELL_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(0.65, 1.35, 1.95) },
      uOpacity: { value: 0.65 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const shipAnchors: THREE.Vector3[] = [];

  // 1) Two Hero Mid-Distance Stellar Dreadnoughts (Natural Selection / Blue Space class)
  const heroA = buildStellarDreadnought(hullMat, darkArmor, radiatorMat, plumeMat);
  heroA.position.set(1.75, 0.62, -3.55);
  heroA.rotation.set(0.06, 0.28, -0.04);
  heroA.scale.setScalar(1.05);
  group.add(heroA);
  shipAnchors.push(heroA.position.clone());

  const heroB = buildStellarDreadnought(hullMat, darkArmor, radiatorMat, plumeMat);
  heroB.position.set(-1.15, -0.58, -4.45);
  heroB.rotation.set(-0.04, 0.16, 0.05);
  heroB.scale.setScalar(0.88);
  group.add(heroB);
  shipAnchors.push(heroB.position.clone());

  // 2) 180 Distant Batched Fleet Warships (tapered needle hulls + dual stabilizer wings + thruster torches)
  const count = 180;
  const hullGeo = new THREE.CylinderGeometry(0.016, 0.034, 0.34, 6);
  hullGeo.rotateZ(-Math.PI / 2);
  const superstructureGeo = new THREE.BoxGeometry(0.11, 0.026, 0.11);
  superstructureGeo.translate(-0.04, 0.012, 0);
  const torchGeo = new THREE.ConeGeometry(0.022, 0.14, 8);
  torchGeo.rotateZ(-Math.PI / 2);

  const fleetHulls = new THREE.InstancedMesh(hullGeo, hullMat, count);
  const fleetSuper = new THREE.InstancedMesh(superstructureGeo, darkArmor, count);
  const fleetTorches = new THREE.InstancedMesh(
    torchGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.75, 1.38, 1.95),
      transparent: true,
      opacity: 0.78,
    }),
    count,
  );

  const shipEuler = new THREE.Euler(0.04, 0.22, -0.03);
  const aftUnitOffset = new THREE.Vector3(-0.205, 0, 0).applyEuler(shipEuler);
  const dummy = new THREE.Object3D();
  const torchDummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const layer = Math.floor(i / 60);
    const idx = i % 60;
    const col = idx % 10;
    const row = Math.floor(idx / 10);
    const h1 = hashIndex(i, 1);
    const h2 = hashIndex(i, 2);

    const depthFactor = 1 + layer * 0.42;
    const sx = -1.65 + col * 0.62 * depthFactor + (h1 - 0.5) * 0.22;
    const sy = -0.95 + row * 0.42 * depthFactor + (h2 - 0.5) * 0.18 + layer * 0.15;
    const sz = -6.0 - layer * 2.6 - (col % 3) * 0.42 - h1 * 0.4;
    const sc = (0.98 + (i % 3) * 0.18) / (1 + layer * 0.18);

    dummy.position.set(sx, sy, sz);
    dummy.rotation.copy(shipEuler);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    fleetHulls.setMatrixAt(i, dummy.matrix);
    fleetSuper.setMatrixAt(i, dummy.matrix);

    if (layer === 0 && i % 2 === 0) {
      shipAnchors.push(new THREE.Vector3(sx, sy, sz));
    }

    torchDummy.position.set(
      sx + aftUnitOffset.x * sc,
      sy + aftUnitOffset.y * sc,
      sz + aftUnitOffset.z * sc,
    );
    torchDummy.rotation.copy(shipEuler);
    torchDummy.scale.setScalar(sc);
    torchDummy.updateMatrix();
    fleetTorches.setMatrixAt(i, torchDummy.matrix);
  }
  fleetHulls.instanceMatrix.needsUpdate = true;
  fleetSuper.instanceMatrix.needsUpdate = true;
  fleetTorches.instanceMatrix.needsUpdate = true;
  group.add(fleetHulls, fleetSuper, fleetTorches);

  return { group, shipAnchors };
}

/**
 * Gravity & Blue Space Deep-Space Expedition Pair (Book II-III Crisis/Deterrence Era, Act 01).
 */
export function buildGravityBlueSpacePair(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  hullPBR?: HullTrimPBRTextures | null,
  tagId?: string,
): THREE.Group {
  const root = new THREE.Group();
  const hullMat = createMetalMaterial(
    hullPBR ? "#cfd9e8" : PALETTE.hullAlloy,
    0.82,
    0.34,
    hullPBR ? hullPBR.normalMap : metalNormalTex,
    envMap,
    {
      map: hullPBR?.map ?? null,
      roughnessMap: hullPBR?.roughnessMap ?? null,
      normalScale: hullPBR ? 0.85 : 0.35,
    },
  );
  const darkArmor = createMetalMaterial(PALETTE.darkArmor, 0.72, 0.42, metalNormalTex, envMap);
  const radiatorMat = createMetalMaterial(PALETTE.radiator, 0.55, 0.48, metalNormalTex, envMap, {
    doubleSide: true,
  });
  const plumeMat = new THREE.ShaderMaterial({
    vertexShader: WAVE_SHELL_VERTEX,
    fragmentShader: WAVE_SHELL_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(0.55, 1.35, 1.95) },
      uOpacity: { value: 0.72 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  // Lead ship: Gravity (with structural pylon + dorsal quadrupole GW transmitter dish)
  const gravity = buildStellarDreadnought(hullMat, darkArmor, radiatorMat, plumeMat);
  gravity.scale.setScalar(0.32);
  gravity.position.set(0, 0.08, 0.22);
  const gwPylon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.022, 0.14, 6),
    darkArmor,
  );
  gwPylon.position.set(-0.08, 0.16, 0);
  const gwBeacon = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.014, 8, 28),
    new THREE.MeshBasicMaterial({ color: "#f0b458", transparent: true, opacity: 0.78 }),
  );
  gwBeacon.rotation.x = Math.PI / 2;
  gwBeacon.position.set(-0.08, 0.23, 0);
  gravity.add(gwPylon, gwBeacon);
  root.add(gravity);

  // Consort ship: Blue Space (with faint 4D fragment refraction halo)
  const blueSpace = buildStellarDreadnought(hullMat, darkArmor, radiatorMat, plumeMat);
  blueSpace.scale.setScalar(0.28);
  blueSpace.position.set(-0.22, -0.09, -0.24);
  blueSpace.rotation.y = 0.14;
  const halo4D = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.01, 8, 28),
    new THREE.MeshBasicMaterial({ color: "#6ec4db", transparent: true, opacity: 0.55 }),
  );
  blueSpace.add(halo4D);
  root.add(blueSpace);

  tagObjectTree(root, tagId);
  return root;
}

/**
 * Hard-sci-fi Death's End Curvature-Drive Starship (Act 07):
 *  - Paneled titanium core hull, needle sensor bow, dorsal truss spine, angled thermal radiator wings
 *  - Dual superconducting warp field coils anchored via 4 structural pylons each (no detached parts!)
 *  - Volumetric Fresnel ion/metric drive plume seated inside aft engine bell
 */
export function buildCurvatureStarship(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
): {
  ship: THREE.Group;
  coilMaterials: THREE.MeshBasicMaterial[];
  plumeMaterial: THREE.ShaderMaterial;
} {
  const ship = new THREE.Group();
  const titanium = createMetalMaterial(PALETTE.titanium, 0.84, 0.22, metalNormalTex, envMap);
  const darkSpine = createMetalMaterial("#2b3646", 0.72, 0.36, metalNormalTex, envMap);
  const radiator = createMetalMaterial("#4e5e75", 0.6, 0.4, metalNormalTex, envMap, { doubleSide: true });

  // Main multi-stage profiled fuselage (aligned along +X forward)
  const pts = [
    new THREE.Vector2(0.001, -0.46),
    new THREE.Vector2(0.056, -0.43),
    new THREE.Vector2(0.088, -0.22),
    new THREE.Vector2(0.098, 0.05),
    new THREE.Vector2(0.072, 0.28),
    new THREE.Vector2(0.025, 0.45),
    new THREE.Vector2(0.001, 0.56),
  ];
  const fuselageGeo = new THREE.LatheGeometry(pts, 24);
  fuselageGeo.rotateZ(-Math.PI / 2);
  ship.add(new THREE.Mesh(fuselageGeo, titanium));

  // Dorsal structural truss spine
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.032, 0.036), darkSpine);
  spine.position.set(0.02, 0.096, 0);
  ship.add(spine);

  // Swept horizontal & vertical thermal radiator wings anchored into aft fuselage
  const hWing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.01, 0.48), radiator);
  hWing.position.set(-0.22, 0, 0);
  ship.add(hWing);

  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.01), radiator);
  vFin.position.set(-0.24, 0.08, 0);
  ship.add(vFin);

  // Dual sculpted superconducting toroidal warp coils + 4 mounting pylons each
  const coilMaterials: THREE.MeshBasicMaterial[] = [];
  for (const cx of [-0.14, 0.14]) {
    const casing = new THREE.Mesh(
      new THREE.TorusGeometry(0.225, 0.016, 12, 48),
      darkSpine,
    );
    casing.rotation.y = Math.PI / 2;
    casing.position.x = cx;
    ship.add(casing);

    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.58, 1.18, 1.48),
      transparent: true,
      opacity: 0.85,
    });
    coilMaterials.push(coreMat);
    const plasmaCore = new THREE.Mesh(
      new THREE.TorusGeometry(0.21, 0.008, 10, 48),
      coreMat,
    );
    plasmaCore.rotation.y = Math.PI / 2;
    plasmaCore.position.x = cx;
    ship.add(plasmaCore);

    // 4 structural radial pylons uniting hull to warp coil casing
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const pylon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.01, 0.145, 6),
        darkSpine,
      );
      pylon.position.set(cx, Math.cos(a) * 0.145, Math.sin(a) * 0.145);
      pylon.rotation.x = a;
      ship.add(pylon);
    }
  }

  // Recessed engine nozzle (narrow throat forward, wide flared bell aft) + smoothly blended Fresnel exhaust plume
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.072, 0.09, 16, 1, true),
    darkSpine,
  );
  nozzle.rotation.z = -Math.PI / 2;
  nozzle.position.x = -0.47;
  ship.add(nozzle);

  const plumeMaterial = new THREE.ShaderMaterial({
    vertexShader: WAVE_SHELL_VERTEX,
    fragmentShader: WAVE_SHELL_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(0.55, 1.25, 1.75) },
      uOpacity: { value: 0.72 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const plume = new THREE.Mesh(
    new THREE.ConeGeometry(0.044, 0.34, 18, 1, true),
    plumeMaterial,
  );
  // Tip expands aft (-0.64) while narrow origin seats cleanly inside the nozzle bell (-0.47)
  plume.rotation.z = -Math.PI / 2;
  plume.position.x = -0.63;
  ship.add(plume);

  return { ship, coilMaterials, plumeMaterial };
}
