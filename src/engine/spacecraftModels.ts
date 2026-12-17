/**
 * Hard-sci-fi engineering assemblies for Ephemeris Observatory:
 *  - Stellar-Class D-He3 Fusion Dreadnoughts (Natural Selection / Blue Space / Gravity)
 *  - 2,000-Ship Solar System Doomsday Battle Phalanx (2-tier instanced fleet in 5 draw calls)
 *  - Curvature-Drive Starship ("Halo"), Voyager, and New Horizons probes
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hashIndex } from "../domain/random";
import { createMetalMaterial, tagObjectTree } from "./modelUtils";
import { PALETTE } from "./palette";
import type { HullTrimPBRTextures } from "./proceduralTextures";
import { FUSION_PLUME_FRAGMENT, FUSION_PLUME_VERTEX } from "./shaders";

function mergeNonIndexedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return g;
  });
  const merged = mergeGeometries(clean, false);
  for (const p of parts) p.dispose();
  for (const g of clean) g.dispose();
  return merged ?? new THREE.BoxGeometry(0.01, 0.01, 0.01);
}

function pushPart(
  dst: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  px: number,
  py: number,
  pz: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  g.applyMatrix4(m);
  dst.push(g);
}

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

  const dishProfile: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    dishProfile.push(new THREE.Vector2(0.002 + t * 0.22, t * t * 0.062));
  }
  const dishGeo = new THREE.LatheGeometry(dishProfile, 28);
  dishGeo.rotateX(Math.PI / 2);
  root.add(new THREE.Mesh(dishGeo, whitePaint));

  const subRef = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.016, 16), strutAlloy);
  subRef.rotation.x = Math.PI / 2;
  subRef.position.z = 0.145;
  root.add(subRef);

  const strutGeo = new THREE.CylinderGeometry(0.004, 0.004, 1, 6);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const start = new THREE.Vector3(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.032);
    const end = new THREE.Vector3(Math.cos(a) * 0.025, Math.sin(a) * 0.025, 0.142);
    const dir = end.clone().sub(start);
    const strut = new THREE.Mesh(strutGeo, strutAlloy);
    strut.scale.y = dir.length();
    strut.position.copy(start).addScaledVector(dir, 0.5);
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    root.add(strut);
  }

  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10), darkCarbon);
  bus.rotation.x = Math.PI / 2;
  bus.position.z = -0.045;
  root.add(bus);

  const goldenRecord = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.008, 20), goldKapton);
  goldenRecord.rotation.z = Math.PI / 2;
  goldenRecord.position.set(0.104, 0, -0.045);
  root.add(goldenRecord);

  const rtgBoom = new THREE.Group();
  rtgBoom.position.set(-0.08, -0.04, -0.06);
  rtgBoom.rotation.set(0, 0, 0.36);
  const rtgArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.28, 8), strutAlloy);
  rtgArm.rotation.z = Math.PI / 2;
  rtgArm.position.x = -0.14;
  rtgBoom.add(rtgArm);
  for (let c = 0; c < 3; c++) {
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.065, 10), darkCarbon);
    can.rotation.z = Math.PI / 2;
    can.position.x = -0.17 - c * 0.072;
    rtgBoom.add(can);
  }
  root.add(rtgBoom);

  const magLen = 0.62;
  const magBoom = new THREE.Group();
  magBoom.position.set(0.08, 0.05, -0.06);
  magBoom.rotation.z = -0.45;
  for (let s = 0; s < 3; s++) {
    const a = (s / 3) * Math.PI * 2;
    const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, magLen, 5), strutAlloy);
    spar.rotation.z = -Math.PI / 2;
    spar.position.set(magLen * 0.5, Math.cos(a) * 0.014, Math.sin(a) * 0.014);
    magBoom.add(spar);
  }
  const magSensor = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, 0.024), goldKapton);
  magSensor.position.set(magLen, 0, 0);
  magBoom.add(magSensor);
  root.add(magBoom);

  const scanArm = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.2, 6), strutAlloy);
  scanArm.position.set(0.03, 0.15, -0.05);
  const scanHead = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.044, 0.058), goldKapton);
  scanHead.position.set(0.03, 0.25, -0.045);
  root.add(scanArm, scanHead);

  for (const side of [-1, 1]) {
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0035, 0.36, 5), strutAlloy);
    whip.position.set(side * 0.125, -0.14, -0.065);
    whip.rotation.z = -side * 0.65;
    whip.rotation.x = -0.22;
    root.add(whip);
  }

  const locator = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.35, 36),
    new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
  );
  locator.name = "probe-locator";
  root.add(locator);

  tagObjectTree(root, tagBodyId);
  return root;
}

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
  root.add(new THREE.Mesh(triGeo, goldKapton));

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
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, d.length(), 5), alloy);
    leg.position.copy(s).addScaledVector(d, 0.5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    root.add(leg);
  }

  const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.16, 10), darkCarbon);
  rtg.rotation.z = -Math.PI / 2.6;
  rtg.position.set(0.15, -0.09, -0.05);
  root.add(rtg);

  const lorri = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.12, 12), alloy);
  lorri.position.set(-0.048, 0.068, -0.05);
  lorri.rotation.z = 0.52;
  root.add(lorri);

  const locator = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.31, 32),
    new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
  );
  locator.name = "probe-locator";
  root.add(locator);

  tagObjectTree(root, tagBodyId);
  return root;
}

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
 * Hard-sci-fi Stellar-Class D-He3 Fusion Dreadnought (Natural Selection / Blue Space / Gravity):
 *  - Multi-layer sloped Whipple bow shield, recessed CIC bridge & forward sensor arrays
 *  - Open axial space-frame truss spine, 6 clustered D-He3 cryo propellant spheres, centrifuge collar
 *  - Dedicated gunmetal electromagnetic railgun turrets (zero emissive window spill!)
 *  - Slatted corrugated blackbody radiator arrays (hot orange manifold -> cherry -> matte carbon)
 *  - Quad magnetic-mirror fusion nozzles with Mach shock-diamond exhaust plumes & nav strobes
 */
function buildStellarDreadnought(
  hullPbrMat: THREE.MeshStandardMaterial,
  cleanAlloyMat: THREE.MeshStandardMaterial,
  darkArmorMat: THREE.MeshStandardMaterial,
  radiatorMat: THREE.MeshStandardMaterial,
  plumeMat: THREE.ShaderMaterial,
): THREE.Group {
  const ship = new THREE.Group();

  const hullParts: THREE.BufferGeometry[] = [];
  const alloyParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  const radParts: THREE.BufferGeometry[] = [];
  const hotPipeParts: THREE.BufferGeometry[] = [];
  const bridgeGlowParts: THREE.BufferGeometry[] = [];

  // 1. Forward armored citadel + multi-layer Whipple beryllium erosion shield (+X forward)
  const citadelGeo = new THREE.CylinderGeometry(0.115, 0.148, 0.72, 12);
  pushPart(hullParts, citadelGeo, 0.42, 0, 0, 0, 0, Math.PI / 2);
  citadelGeo.dispose();

  const whippleCone = new THREE.ConeGeometry(0.175, 0.28, 12);
  pushPart(darkParts, whippleCone, 0.92, 0, 0, 0, 0, -Math.PI / 2, 1, 0.78, 1.05);
  whippleCone.dispose();

  const shieldBaffle = new THREE.CylinderGeometry(0.158, 0.158, 0.022, 12);
  for (const bx of [0.80, 0.73]) {
    pushPart(darkParts, shieldBaffle, bx, 0, 0, 0, 0, Math.PI / 2, 1, 0.84, 1.08);
  }
  shieldBaffle.dispose();

  const cheekBox = new THREE.BoxGeometry(0.62, 0.058, 0.068);
  for (const sgn of [-1, 1]) {
    pushPart(darkParts, cheekBox, 0.44, 0, sgn * 0.132);
  }
  cheekBox.dispose();

  // Recessed armored bridge superstructure & subtle warm CIC strip
  const bridgeBox = new THREE.BoxGeometry(0.24, 0.068, 0.125);
  pushPart(hullParts, bridgeBox, 0.34, 0.145, 0);
  bridgeBox.dispose();
  const slitBox = new THREE.BoxGeometry(0.014, 0.016, 0.092);
  pushPart(bridgeGlowParts, slitBox, 0.462, 0.155, 0);
  slitBox.dispose();

  // 2. Open axial space-frame truss spine + 6 spherical D-He3 cryogenic tanks (midship)
  const longeronGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.66, 6);
  const ringStrutGeo = new THREE.TorusGeometry(0.072, 0.007, 6, 12);
  const tankGeo = new THREE.SphereGeometry(0.068, 14, 10);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    pushPart(
      darkParts,
      longeronGeo,
      -0.25,
      Math.cos(a) * 0.074,
      Math.sin(a) * 0.074,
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
      pushPart(alloyParts, tankGeo, tx, Math.cos(a) * 0.078, Math.sin(a) * 0.078);
    }
  }
  longeronGeo.dispose();
  ringStrutGeo.dispose();
  tankGeo.dispose();

  // Midship armored centrifuge ring + hangar docking collar
  const centrifugeRing = new THREE.TorusGeometry(0.185, 0.026, 10, 28);
  pushPart(hullParts, centrifugeRing, 0.05, 0, 0, 0, Math.PI / 2, 0);
  centrifugeRing.dispose();

  // 3. Dorsal & Ventral electromagnetic railgun turrets (dedicated gunmetal alloyParts — NO glowing windows!)
  const tBaseGeo = new THREE.CylinderGeometry(0.028, 0.036, 0.028, 10);
  const tBarrelGeo = new THREE.CylinderGeometry(0.0055, 0.0068, 0.165, 6);
  for (const [tx, ty, sign] of [
    [0.52, 0.122, 1],
    [0.64, -0.118, -1],
  ] as const) {
    pushPart(darkParts, tBaseGeo, tx, ty, 0);
    for (const tz of [-0.013, 0.013]) {
      pushPart(alloyParts, tBarrelGeo, tx + 0.068, ty + sign * 0.016, tz, 0, 0, -Math.PI / 2 + sign * 0.08);
    }
  }
  tBaseGeo.dispose();
  tBarrelGeo.dispose();

  // Sensor radar dish & comms mast
  const dishGeo = new THREE.ConeGeometry(0.042, 0.016, 16, 1, true);
  const mastGeo = new THREE.CylinderGeometry(0.005, 0.008, 0.14, 6);
  pushPart(alloyParts, dishGeo, 0.25, 0.21, 0.055, 0, 0, -Math.PI * 0.35);
  pushPart(darkParts, mastGeo, 0.28, 0.20, 0);
  dishGeo.dispose();
  mastGeo.dispose();

  // 4. Corrugated thermal radiator wings on structural booms + glowing inner root manifold
  const boomGeo = new THREE.CylinderGeometry(0.01, 0.014, 0.62, 8);
  const panelSlatGeo = new THREE.BoxGeometry(0.11, 0.008, 0.54);
  const manifoldGeo = new THREE.BoxGeometry(0.50, 0.016, 0.022);
  for (const sgn of [-1, 1]) {
    pushPart(darkParts, boomGeo, -0.68, 0, sgn * 0.34, Math.PI / 2, 0, 0);
    for (let sl = 0; sl < 4; sl++) {
      pushPart(
        radParts,
        panelSlatGeo,
        -0.52 - sl * 0.12,
        sgn * 0.018,
        sgn * 0.36,
        sgn * 0.15,
        0,
        0,
      );
    }
    pushPart(hotPipeParts, manifoldGeo, -0.70, sgn * 0.01, sgn * 0.15);
  }
  boomGeo.dispose();
  panelSlatGeo.dispose();
  manifoldGeo.dispose();

  // 5. Aft Reactor Collar + Quad Magnetic-Pinch D-He3 Fusion Drive Bells + Throat Cores
  const aftCollar = new THREE.CylinderGeometry(0.142, 0.122, 0.22, 12);
  pushPart(darkParts, aftCollar, -0.68, 0, 0, 0, 0, Math.PI / 2);
  aftCollar.dispose();

  const bellGeo = new THREE.CylinderGeometry(0.036, 0.060, 0.14, 14, 1, true);
  const coilRingGeo = new THREE.TorusGeometry(0.056, 0.008, 8, 18);
  const throatGeo = new THREE.SphereGeometry(0.032, 10, 8);
  const plumeGeo = new THREE.CylinderGeometry(0.032, 0.062, 0.52, 14, 1, true);
  plumeGeo.rotateZ(-Math.PI / 2);

  for (const dy of [-0.062, 0.062]) {
    for (const dz of [-0.062, 0.062]) {
      pushPart(darkParts, bellGeo, -0.84, dy, dz, 0, 0, -Math.PI / 2);
      pushPart(alloyParts, coilRingGeo, -0.87, dy, dz, 0, Math.PI / 2, 0);
      pushPart(bridgeGlowParts, throatGeo, -0.79, dy, dz, 0, 0, 0, 0.65, 1, 1);

      const plume = new THREE.Mesh(plumeGeo, plumeMat);
      plume.position.set(-1.14, dy, dz);
      ship.add(plume);
    }
  }
  bellGeo.dispose();
  coilRingGeo.dispose();
  throatGeo.dispose();

  // Merge structural geometry layers into 6 tight GPU batches
  ship.add(
    new THREE.Mesh(mergeNonIndexedParts(hullParts), hullPbrMat),
    new THREE.Mesh(mergeNonIndexedParts(alloyParts), cleanAlloyMat),
    new THREE.Mesh(mergeNonIndexedParts(darkParts), darkArmorMat),
    new THREE.Mesh(mergeNonIndexedParts(radParts), radiatorMat),
    new THREE.Mesh(
      mergeNonIndexedParts(hotPipeParts),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 0.52, 0.14) }),
    ),
    new THREE.Mesh(
      mergeNonIndexedParts(bridgeGlowParts),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 1.35, 0.92) }),
    ),
  );

  // Port (red) and Starboard (emerald) micro navigation beacons
  const navGeo = new THREE.SphereGeometry(0.012, 8, 6);
  const portBeacon = new THREE.Mesh(navGeo, new THREE.MeshBasicMaterial({ color: "#ff4b3a" }));
  portBeacon.position.set(0.55, 0.02, -0.175);
  const stbdBeacon = new THREE.Mesh(navGeo, new THREE.MeshBasicMaterial({ color: "#32e8a0" }));
  stbdBeacon.position.set(0.55, 0.02, 0.175);
  ship.add(portBeacon, stbdBeacon);

  return ship;
}

function buildCompactDreadnoughtGeo(): {
  hullGeo: THREE.BufferGeometry;
  radGeo: THREE.BufferGeometry;
  plumeGeo: THREE.BufferGeometry;
} {
  const hullParts: THREE.BufferGeometry[] = [];
  const spineGeo = new THREE.CylinderGeometry(0.028, 0.042, 0.42, 8);
  const prowGeo = new THREE.ConeGeometry(0.048, 0.12, 8);
  const tankCollar = new THREE.TorusGeometry(0.048, 0.009, 6, 12);
  pushPart(hullParts, spineGeo, 0, 0, 0, 0, 0, Math.PI / 2);
  pushPart(hullParts, prowGeo, 0.25, 0, 0, 0, 0, -Math.PI / 2, 1, 0.85, 1.1);
  pushPart(hullParts, tankCollar, -0.04, 0, 0, 0, Math.PI / 2, 0);
  spineGeo.dispose();
  prowGeo.dispose();
  tankCollar.dispose();

  const radParts: THREE.BufferGeometry[] = [];
  const radGeoPart = new THREE.BoxGeometry(0.15, 0.006, 0.17);
  pushPart(radParts, radGeoPart, -0.12, 0, 0);
  radGeoPart.dispose();

  const plumeGeo = new THREE.CylinderGeometry(0.012, 0.028, 0.19, 8, 1, true);
  plumeGeo.rotateZ(-Math.PI / 2);

  return {
    hullGeo: mergeNonIndexedParts(hullParts),
    radGeo: mergeNonIndexedParts(radParts),
    plumeGeo,
  };
}

export interface DoomsdayFleetHandle {
  group: THREE.Group;
  shipAnchors: THREE.Vector3[];
  heroGroups: THREE.Group[];
  heroBaseTransforms: { pos: THREE.Vector3; rot: THREE.Euler; scale: number }[];
  fleetHulls: THREE.InstancedMesh;
  fleetRads: THREE.InstancedMesh;
  fleetPlumes: THREE.InstancedMesh;
  nearBasePositions: THREE.Vector3[];
  nearScales: number[];
  farHulls: THREE.InstancedMesh;
  farDrives: THREE.Points;
  farBasePositions: THREE.Vector3[];
  farScales: number[];
  farBaseColors: Float32Array;
  shipEuler: THREE.Euler;
  aftOffset: THREE.Vector3;
  farAftOffset: THREE.Vector3;
  sweepWaypoints: THREE.Vector3[];
}

/**
 * The Dark Forest Doomsday-Battle Solar System Fleet:
 *  - Two detailed foreground Stellar Dreadnoughts flanking the Droplet corridor (5.5x larger than Droplet)
 *  - 2,000-ship Solar Fleet Rectangular Phalanx across Jupiter's limb in only 5 instanced draw calls:
 *    180 mid-range detailed multi-part dreadnoughts + plumes + 1,820 distant wedge ships + 1 GPU fusion-drive matrix
 */
export function buildDoomsdayFleet(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  hullPBR?: HullTrimPBRTextures | null,
  uTime: { value: number } = { value: 0 },
  driveTex: THREE.Texture | null = null,
): DoomsdayFleetHandle {
  const group = new THREE.Group();
  const hullPbrMat = createMetalMaterial(
    hullPBR ? "#b9c7da" : PALETTE.hullAlloy,
    0.84,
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
            emissiveIntensity: 0.95,
          }
        : {}),
      normalScale: hullPBR ? 0.95 : 0.38,
      envMapIntensity: 0.85,
    },
  );
  const cleanAlloyMat = createMetalMaterial("#9aa9bc", 0.86, 0.26, metalNormalTex, envMap, {
    envMapIntensity: 0.9,
  });
  const darkArmor = createMetalMaterial("#1b2432", 0.72, 0.42, metalNormalTex, envMap, {
    envMapIntensity: 0.72,
  });
  const radiatorMat = createMetalMaterial("#281a1c", 0.42, 0.56, metalNormalTex, envMap, {
    doubleSide: true,
    envMapIntensity: 0.5,
  });
  const plumeMat = createFusionPlumeMaterial([0.92, 1.75, 2.3], [0.22, 0.62, 1.55], 0.86, uTime);

  const shipAnchors: THREE.Vector3[] = [];
  const heroGroups: THREE.Group[] = [];

  // 1) Two Hero Foreground/Midground Stellar Dreadnoughts (Natural Selection / Quantum)
  const heroA = buildStellarDreadnought(hullPbrMat, cleanAlloyMat, darkArmor, radiatorMat, plumeMat);
  heroA.position.set(2.05, 0.72, -2.95);
  heroA.rotation.set(0.05, 0.28, -0.04);
  heroA.scale.setScalar(1.45);
  group.add(heroA);
  shipAnchors.push(heroA.position.clone());
  heroGroups.push(heroA);

  const heroB = buildStellarDreadnought(hullPbrMat, cleanAlloyMat, darkArmor, radiatorMat, plumeMat);
  heroB.position.set(-1.55, -0.58, -3.85);
  heroB.rotation.set(-0.03, 0.22, 0.04);
  heroB.scale.setScalar(1.25);
  group.add(heroB);
  shipAnchors.push(heroB.position.clone());
  heroGroups.push(heroB);

  // 2) Book II Canon 100 × 20 Rectangular Parade Wall anchored near Jupiter's limb:
  //    Center showcase 15 × 12 = 180 detailed multi-part dreadnoughts + 1,820 remaining matrix slots
  const cols = 100;
  const rows = 20;
  const showcaseColStart = 42;
  const showcaseColEnd = 56; // 15 cols wide
  const showcaseRowStart = 4;
  const showcaseRowEnd = 15; // 12 rows tall -> 15 * 12 = 180 ships
  const nearCount = 180;
  const farCount = cols * rows - nearCount; // 1,820

  const { hullGeo, radGeo, plumeGeo } = buildCompactDreadnoughtGeo();
  const fleetHulls = new THREE.InstancedMesh(hullGeo, cleanAlloyMat, nearCount);
  const fleetRads = new THREE.InstancedMesh(radGeo, radiatorMat, nearCount);
  const fleetPlumes = new THREE.InstancedMesh(plumeGeo, plumeMat, nearCount);

  const farWedge = new THREE.ConeGeometry(0.032, 0.28, 5);
  farWedge.rotateZ(-Math.PI / 2);
  farWedge.scale(1, 0.56, 1.32);
  const farHulls = new THREE.InstancedMesh(farWedge, darkArmor, farCount);
  const drivePos = new Float32Array(farCount * 3);
  const driveCol = new Float32Array(farCount * 3);

  const wallQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, 0.26, -0.02));
  const shipEuler = new THREE.Euler(0.05, 0.26, -0.02);
  const aftOffset = new THREE.Vector3(-0.29, 0, 0).applyEuler(shipEuler);
  const farAftOffset = new THREE.Vector3(-0.15, 0, 0).applyEuler(shipEuler);
  const wallCenter = new THREE.Vector3(-1.15, 1.42, -10.8);
  const cellPos = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  const plumeDummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  const nearBasePositions: THREE.Vector3[] = [];
  const nearScales: number[] = [];
  const farBasePositions: THREE.Vector3[] = [];
  const farScales: number[] = [];
  const heroBaseTransforms = [
    { pos: heroA.position.clone(), rot: heroA.rotation.clone(), scale: heroA.scale.x },
    { pos: heroB.position.clone(), rot: heroB.rotation.clone(), scale: heroB.scale.x },
  ];

  const sampleWallPoint = (row: number, col: number): THREE.Vector3 => {
    const lx = (col - (cols - 1) * 0.5) * 0.24;
    const ly = (row - (rows - 1) * 0.5) * 0.20;
    const lz = -Math.abs(col - (cols - 1) * 0.5) * 0.035;
    return new THREE.Vector3(lx, ly, lz).applyQuaternion(wallQuat).add(wallCenter);
  };

  let nearIdx = 0;
  let farIdx = 0;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const h1 = hashIndex(idx + 17, 1);
      const h2 = hashIndex(idx + 17, 2);
      // Crisp Book II geometric parade coordinates perched cleanly above Jupiter's sunlit limb
      const localX = (col - (cols - 1) * 0.5) * 0.24 + (h1 - 0.5) * 0.01;
      const localY = (row - (rows - 1) * 0.5) * 0.20 + (h2 - 0.5) * 0.01;
      const localZ = -Math.abs(col - (cols - 1) * 0.5) * 0.035;
      cellPos.set(localX, localY, localZ).applyQuaternion(wallQuat).add(wallCenter);

      const inShowcase =
        col >= showcaseColStart &&
        col <= showcaseColEnd &&
        row >= showcaseRowStart &&
        row <= showcaseRowEnd &&
        nearIdx < nearCount;

      if (inShowcase) {
        const sc = 0.88 + ((col + row) % 3) * 0.06;
        nearBasePositions.push(cellPos.clone());
        nearScales.push(sc);
        dummy.position.copy(cellPos);
        dummy.rotation.copy(shipEuler);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        fleetHulls.setMatrixAt(nearIdx, dummy.matrix);
        fleetRads.setMatrixAt(nearIdx, dummy.matrix);

        if ((col - showcaseColStart) % 4 === 1 && (row - showcaseRowStart) % 3 === 1) {
          shipAnchors.push(cellPos.clone());
        }

        plumeDummy.position.set(
          cellPos.x + aftOffset.x * sc,
          cellPos.y + aftOffset.y * sc,
          cellPos.z + aftOffset.z * sc,
        );
        plumeDummy.rotation.copy(shipEuler);
        plumeDummy.scale.setScalar(sc);
        plumeDummy.updateMatrix();
        fleetPlumes.setMatrixAt(nearIdx, plumeDummy.matrix);
        nearIdx++;
      } else if (farIdx < farCount) {
        const sc = 0.84 + h1 * 0.14;
        farBasePositions.push(cellPos.clone());
        farScales.push(sc);
        dummy.position.copy(cellPos);
        dummy.rotation.copy(shipEuler);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        farHulls.setMatrixAt(farIdx, dummy.matrix);

        drivePos[3 * farIdx] = cellPos.x + farAftOffset.x * sc;
        drivePos[3 * farIdx + 1] = cellPos.y + farAftOffset.y * sc;
        drivePos[3 * farIdx + 2] = cellPos.z + farAftOffset.z * sc;
        tmpCol.setHSL(0.55 + h2 * 0.04, 0.86, 0.72 + h1 * 0.22);
        driveCol[3 * farIdx] = tmpCol.r * 1.45;
        driveCol[3 * farIdx + 1] = tmpCol.g * 1.55;
        driveCol[3 * farIdx + 2] = tmpCol.b * 1.95;
        farIdx++;
      }
    }
  }
  const farBaseColors = new Float32Array(driveCol);
  fleetHulls.instanceMatrix.needsUpdate = true;
  fleetRads.instanceMatrix.needsUpdate = true;
  fleetPlumes.instanceMatrix.needsUpdate = true;
  farHulls.instanceMatrix.needsUpdate = true;
  group.add(fleetHulls, fleetRads, fleetPlumes);

  const driveGeo = new THREE.BufferGeometry();
  driveGeo.setAttribute("position", new THREE.BufferAttribute(drivePos, 3));
  driveGeo.setAttribute("color", new THREE.BufferAttribute(driveCol, 3));
  const farDrives = new THREE.Points(
    driveGeo,
    new THREE.PointsMaterial({
      size: driveTex ? 0.24 : 0.14,
      map: driveTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  group.add(farHulls, farDrives);

  // Full 100×20 outer-edge serpentine annihilation sweep reaching all columns (0..99) and rows (0..19)
  const sweepWaypoints: THREE.Vector3[] = [
    new THREE.Vector3(-2.6, -0.8, 0.6),
    heroB.position.clone(),
    heroA.position.clone(),
    sampleWallPoint(9, 49),
    sampleWallPoint(3, 24),
    sampleWallPoint(2, 2),
    sampleWallPoint(17, 2),
    sampleWallPoint(17, 32),
    sampleWallPoint(3, 48),
    sampleWallPoint(17, 68),
    sampleWallPoint(17, 97),
    sampleWallPoint(2, 97),
    sampleWallPoint(2, 68),
    sampleWallPoint(11, 50),
  ];

  return {
    group,
    shipAnchors,
    heroGroups,
    heroBaseTransforms,
    fleetHulls,
    fleetRads,
    fleetPlumes,
    nearBasePositions,
    nearScales,
    farHulls,
    farDrives,
    farBasePositions,
    farScales,
    farBaseColors,
    shipEuler,
    aftOffset,
    farAftOffset,
    sweepWaypoints,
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
  const radiatorMat = createMetalMaterial("#281a1c", 0.45, 0.56, metalNormalTex, envMap, {
    doubleSide: true,
  });
  const plumeMat = createFusionPlumeMaterial([0.85, 1.65, 2.2], [0.22, 0.58, 1.5], 0.82);

  // Gravity: dorsal superconducting GW array resonator boom with quadrupole rings
  const gravity = buildStellarDreadnought(hullMat, alloyMat, darkArmor, radiatorMat, plumeMat);
  gravity.scale.setScalar(0.32);
  gravity.position.set(0, 0.08, 0.22);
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
  blueSpace.position.set(-0.22, -0.09, -0.24);
  blueSpace.rotation.y = 0.14;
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
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  hullPBR?: HullTrimPBRTextures | null,
): {
  ship: THREE.Group;
  coilMaterials: THREE.MeshBasicMaterial[];
  plumeMaterial: THREE.ShaderMaterial;
} {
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
  const radiator = createMetalMaterial("#2c3442", 0.56, 0.48, metalNormalTex, envMap, {
    doubleSide: true,
    envMapIntensity: 0.65,
  });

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
  ship.add(new THREE.Mesh(mergeNonIndexedParts(hullParts), titanium));

  const spineParts: THREE.BufferGeometry[] = [];
  const trussBar = new THREE.CylinderGeometry(0.007, 0.007, 0.68, 6);
  for (const dz of [-0.022, 0.022]) {
    pushPart(spineParts, trussBar, -0.02, 0.098, dz, 0, 0, Math.PI / 2);
  }
  const ablativeNose = new THREE.ConeGeometry(0.048, 0.14, 12);
  pushPart(spineParts, ablativeNose, 0.54, 0, 0, 0, 0, -Math.PI / 2);
  trussBar.dispose();
  ablativeNose.dispose();

  const radParts: THREE.BufferGeometry[] = [];
  const hWing = new THREE.BoxGeometry(0.24, 0.007, 0.46);
  const vFin = new THREE.BoxGeometry(0.18, 0.22, 0.007);
  pushPart(radParts, hWing, -0.24, 0, 0);
  pushPart(radParts, vFin, -0.26, 0.08, 0);
  hWing.dispose();
  vFin.dispose();
  ship.add(new THREE.Mesh(mergeNonIndexedParts(radParts), radiator));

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
  ship.add(new THREE.Mesh(mergeNonIndexedParts(spineParts), darkSpine));

  const plumeMaterial = createFusionPlumeMaterial([0.62, 1.45, 2.05], [0.22, 0.65, 1.6], 0.86);
  const plume = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.068, 0.42, 16, 1, true),
    plumeMaterial,
  );
  plume.rotation.z = -Math.PI / 2;
  plume.position.x = -0.68;
  ship.add(plume);

  return { ship, coilMaterials, plumeMaterial };
}
