/**
 * Modular CAD assemblies for Ephemeris Observatory:
 *  - Real 2026 Spacecraft & Stations: ISS (Zarya/Nauka), Tiangong (CSS), Arktika-M, JWST, Starman Roadster, Europa Clipper
 *  - Three-Body Crisis & Bunker Eras: Equatorial Space Elevators ("Flying Blade"), Staircase Sail, O'Neill Bunker Cities, Pluto Heritage Vault
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createMetalMaterial, tagObjectTree as tagTree } from "./modelUtils";
import { PALETTE } from "./palette";

function mergeStaticParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  const merged = mergeGeometries(nonIndexed, false);
  for (const p of parts) p.dispose();
  for (const n of nonIndexed) n.dispose();
  return merged ?? new THREE.BoxGeometry(0.01, 0.01, 0.01);
}

function addOrientedPart(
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

/**
 * International Space Station (ISS): Integrated truss + 4 paired solar wing arrays + pressurized Zarya/Zvezda/Nauka/Destiny core.
 */
export function buildISSStation(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const hull = createMetalMaterial(PALETTE.titanium, 0.65, 0.36, metalNormalTex, envMap);
  const solar = createMetalMaterial("#b67a26", 0.78, 0.28, metalNormalTex, envMap, { doubleSide: true });
  const radiator = createMetalMaterial("#e8edf4", 0.3, 0.45, metalNormalTex, envMap, { doubleSide: true });

  // Main ITS truss spine (along X)
  const truss = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.01, 0.01), hull);
  g.add(truss);

  // Pressurized module spine perpendicular along Z (Zvezda + Zarya + Destiny + Harmony + Nauka)
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.11, 10), hull);
  core.rotation.x = Math.PI / 2;
  g.add(core);

  const labCross = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.056, 10), hull);
  labCross.rotation.z = Math.PI / 2;
  labCross.position.z = 0.022;
  g.add(labCross);

  // 4 paired double solar wing arrays flush against the outer truss
  for (const xOff of [-0.056, -0.042, 0.042, 0.056]) {
    for (const zDir of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.002, 0.052), solar);
      wing.position.set(xOff, 0, zDir * 0.031);
      g.add(wing);
    }
  }

  // Thermal radiator panels with support masts mounted on the truss
  for (const xOff of [-0.022, 0.022]) {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.012, 0.003), hull);
    mast.position.set(xOff, 0.008, -0.004);
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.032, 0.002), radiator);
    rad.position.set(xOff, 0.024, -0.004);
    g.add(mast, rad);
  }

  tagTree(g, tagId);
  return g;
}

/**
 * China Space Station Tiangong (CSS): Tianhe core + perpendicular Wentian & Mengtian lab modules + twin wing arrays.
 */
export function buildTiangongStation(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const hull = createMetalMaterial("#eef3fa", 0.62, 0.34, metalNormalTex, envMap);
  const darkCollar = createMetalMaterial("#243042", 0.72, 0.38, metalNormalTex, envMap);
  const solar = createMetalMaterial("#1b4376", 0.68, 0.26, metalNormalTex, envMap, { doubleSide: true });
  const goldTrim = createMetalMaterial(PALETTE.amber, 0.85, 0.22, metalNormalTex, envMap);

  const hullParts: THREE.BufferGeometry[] = [];
  const collarParts: THREE.BufferGeometry[] = [];
  const coreGeo = new THREE.CylinderGeometry(0.01, 0.011, 0.088, 14);
  const labGeo = new THREE.CylinderGeometry(0.0095, 0.0095, 0.098, 14);
  const dockingCollar = new THREE.TorusGeometry(0.012, 0.0022, 8, 16);
  const radGeo = new THREE.BoxGeometry(0.024, 0.002, 0.034);
  const trussGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 0.074, 6);

  pushPartOr(hullParts, coreGeo, 0, 0, 0, Math.PI / 2);
  pushPartOr(hullParts, labGeo, 0, 0, 0.032, 0, 0, Math.PI / 2);
  pushPartOr(hullParts, radGeo, 0, 0.013, -0.018);
  pushPartOr(collarParts, dockingCollar, 0, 0, -0.042);
  pushPartOr(collarParts, dockingCollar, 0, 0, 0.048);
  for (const sx of [-0.05, 0.05]) {
    pushPartOr(collarParts, trussGeo, sx, 0.004, 0.032, Math.PI / 2);
    for (const sz of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.0018, 0.05), solar);
      wing.position.set(sx, 0.004, 0.032 + sz * 0.031);
      g.add(wing);
    }
  }
  for (const geo of [coreGeo, labGeo, dockingCollar, radGeo, trussGeo]) geo.dispose();

  const node = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 12), goldTrim);
  node.rotation.x = Math.PI / 2;
  node.position.z = 0.032;
  g.add(
    new THREE.Mesh(mergeStaticParts(hullParts), hull),
    new THREE.Mesh(mergeStaticParts(collarParts), darkCollar),
    node,
  );

  tagTree(g, tagId);
  return g;
}

function pushPartOr(
  dst: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  px: number,
  py: number,
  pz: number,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  addOrientedPart(dst, geo, px, py, pz, rx, ry, rz);
}

// Paraboloid, rolled rim, feed tripod and a foil-wrapped instrument boom.
// Local +Z is the aperture normal; all dimensions are in dish radii.
function instrumentHead(radius: number, normal: THREE.Texture | null, env: THREE.Texture | null) {
  const alloy: THREE.BufferGeometry[] = [];
  const mli: THREE.BufferGeometry[] = [];
  const profile = Array.from({ length: 9 }, (_, i) => new THREE.Vector2(i / 8, 0.32 * (i / 8) ** 2));
  alloy.push(new THREE.LatheGeometry(profile, 24).rotateX(Math.PI / 2));
  alloy.push(new THREE.TorusGeometry(1, 0.032, 5, 24).translate(0, 0, 0.32));
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const base = new THREE.Vector3(0.88 * Math.cos(a), 0.88 * Math.sin(a), 0.25);
    const leg = new THREE.Vector3(0, 0, 0.78).sub(base);
    const strut = new THREE.CylinderGeometry(0.022, 0.022, leg.length(), 5);
    strut.translate(0, leg.length() / 2, 0);
    strut.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), leg.normalize()));
    alloy.push(strut.translate(base.x, base.y, base.z));
  }
  mli.push(new THREE.CylinderGeometry(0.09, 0.16, 0.21, 10).rotateX(Math.PI / 2).translate(0, 0, 0.78));
  mli.push(new THREE.CylinderGeometry(0.48, 0.52, 0.48, 10).rotateX(Math.PI / 2).translate(0, 0, -0.21));
  for (const x of [-0.048, 0.048]) {
    alloy.push(new THREE.CylinderGeometry(0.022, 0.033, 3.6, 6).translate(x, 1.8, -0.22));
  }
  for (const y of [2.45, 3.6]) mli.push(new THREE.BoxGeometry(0.21, 0.27, 0.2).translate(0, y, -0.22));
  const head = new THREE.Group();
  head.scale.setScalar(radius);
  head.add(
    new THREE.Mesh(mergeStaticParts(alloy), createMetalMaterial("#e7edf2", 0.52, 0.26, normal, env, { doubleSide: true })),
    new THREE.Mesh(mergeStaticParts(mli), createMetalMaterial("#efad3d", 0.83, 0.23, normal, env)),
  );
  return head;
}

export function buildGlonassConstellation(count: number, normal: THREE.Texture | null, env: THREE.Texture | null) {
  const head = instrumentHead(0.0015, normal, env);
  head.position.z = 0.0034;
  head.updateMatrix();
  const [dish, foil] = head.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
  const bus = new THREE.CylinderGeometry(0.002, 0.0023, 0.006, 10).rotateX(Math.PI / 2);
  const wings: THREE.BufferGeometry[] = [];
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      wings.push(new THREE.BoxGeometry(0.0023, 0.0032, 0.00025).translate(sign * (0.0033 + j * 0.00245), 0, 0));
    }
  }
  const batches = [dish.geometry.applyMatrix4(head.matrix), mergeStaticParts([foil.geometry.applyMatrix4(head.matrix), bus]), mergeStaticParts(wings)];
  const geo = mergeGeometries(batches, true);
  for (const part of batches) part.dispose();
  const cells = createMetalMaterial("#28528a", 0.56, 0.24, normal, env);
  return new THREE.InstancedMesh(geo, [dish.material, foil.material, cells], count);
}

/** Arktika-M meteorological satellite with nadir imager. */
export function buildArktikaSatellite(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = createMetalMaterial("#c7d4e6", 0.72, 0.32, metalNormalTex, envMap);
  const solar = createMetalMaterial("#264a78", 0.68, 0.3, metalNormalTex, envMap, { doubleSide: true });
  const gold = createMetalMaterial(PALETTE.amberGold, 0.88, 0.22, metalNormalTex, envMap, { doubleSide: true });

  const bodyParts: THREE.BufferGeometry[] = [];
  const busGeo = new THREE.CylinderGeometry(0.013, 0.015, 0.044, 8);
  addOrientedPart(bodyParts, busGeo, 0, 0, 0);
  const dish = instrumentHead(0.014, metalNormalTex, envMap);
  dish.position.set(0, 0.022, 0.009);
  dish.rotation.x = -0.55;
  g.add(dish, new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.017, 8), gold));
  busGeo.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(bodyParts), bodyMat));

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 10), gold);
  lens.position.set(0, -0.024, 0);
  g.add(lens);

  const panels: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) panels.push(new THREE.BoxGeometry(0.013, 0.02, 0.002).translate(sx * (0.022 + i * 0.014), 0, 0));
  }
  g.add(new THREE.Mesh(mergeStaticParts(panels), solar));
  tagTree(g, tagId);
  return g;
}

/**
 * James Webb Space Telescope (JWST) at L2: 5-layer Kapton sunshield + 7-hex golden beryllium mirror + secondary tripod.
 */
export function buildJWSTObservatory(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const kapton = createMetalMaterial("#c5b6df", 0.85, 0.25, metalNormalTex, envMap, { doubleSide: true });
  const gold = createMetalMaterial("#ebb54b", 0.92, 0.16, metalNormalTex, envMap, { doubleSide: true });
  const carbon = createMetalMaterial(PALETTE.darkCarbon, 0.6, 0.45, metalNormalTex, envMap);

  // 5-layer kite-shaped sunshield
  const kite = new THREE.Shape();
  kite.moveTo(0, 0.16);
  kite.lineTo(0.11, 0.02);
  kite.lineTo(0, -0.18);
  kite.lineTo(-0.11, 0.02);
  kite.closePath();
  const shieldGeo = new THREE.ShapeGeometry(kite);
  shieldGeo.rotateX(Math.PI / 2);

  for (let l = 0; l < 5; l++) {
    const layer = new THREE.Mesh(shieldGeo, kapton);
    layer.position.y = -0.02 + l * 0.008;
    layer.scale.setScalar(1 - l * 0.035);
    g.add(layer);
  }

  // Deployable tower assembly uniting sunshield to Optical Telescope Element backplane
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.068, 8), carbon);
  tower.position.set(0, 0.042, -0.016);
  g.add(tower);

  // Segmented hexagonal golden primary mirror (central hex + 6 perimeter hexes)
  const hexGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.008, 6);
  hexGeo.rotateX(Math.PI / 2);
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(0, 0.075, -0.02);
  mirrorGroup.add(new THREE.Mesh(hexGeo, gold));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const tile = new THREE.Mesh(hexGeo, gold);
    tile.position.set(Math.cos(a) * 0.039, Math.sin(a) * 0.039, 0);
    mirrorGroup.add(tile);
  }

  // Secondary mirror & 3-strut tripod
  const sec = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 12), carbon);
  sec.rotation.x = Math.PI / 2;
  sec.position.z = 0.09;
  mirrorGroup.add(sec);

  const legGeo = new THREE.CylinderGeometry(0.0025, 0.0025, 0.11, 5);
  for (const ang of [Math.PI / 2, -Math.PI / 6, (-5 * Math.PI) / 6]) {
    const leg = new THREE.Mesh(legGeo, carbon);
    leg.position.set(Math.cos(ang) * 0.028, Math.sin(ang) * 0.028, 0.045);
    leg.lookAt(0, 0, 0.09);
    leg.rotateX(Math.PI / 2);
    mirrorGroup.add(leg);
  }
  g.add(mirrorGroup);

  const locator = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.245, 32),
    new THREE.MeshBasicMaterial({
      color: PALETTE.amber,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
    }),
  );
  locator.name = "probe-locator";
  locator.rotation.x = Math.PI / 2;
  g.add(locator);

  tagTree(g, tagId);
  return g;
}

/**
 * SpaceX Tesla Roadster ("Starman") mounted on Falcon Heavy Stage 2 payload adapter.
 */
export function buildStarmanRoadster(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const stageWhite = createMetalMaterial("#e6edf5", 0.35, 0.42, metalNormalTex, envMap);
  const crimson = createMetalMaterial("#d93b3b", 0.72, 0.18, metalNormalTex, envMap);
  const carbon = createMetalMaterial("#1c2026", 0.5, 0.5, metalNormalTex, envMap);

  const stageParts: THREE.BufferGeometry[] = [];
  const tankGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.13, 18);
  const collarGeo = new THREE.CylinderGeometry(0.028, 0.04, 0.024, 16);
  addOrientedPart(stageParts, tankGeo, 0, 0, 0, 0, 0, Math.PI / 2);
  addOrientedPart(stageParts, collarGeo, 0.076, 0, 0, 0, 0, -Math.PI / 2);
  tankGeo.dispose();
  collarGeo.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(stageParts), stageWhite));

  const darkParts: THREE.BufferGeometry[] = [];
  const bellGeo = new THREE.ConeGeometry(0.032, 0.052, 16, 1, true);
  const wheelGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.005, 10);
  addOrientedPart(darkParts, bellGeo, -0.092, 0, 0, 0, 0, -Math.PI / 2);
  for (const wx of [0.086, 0.122]) {
    for (const wz of [-0.015, 0.015]) {
      addOrientedPart(darkParts, wheelGeo, wx, 0.002 + (wx - 0.086) * 0.28, wz, Math.PI / 2, 0, 0);
    }
  }
  bellGeo.dispose();
  wheelGeo.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(darkParts), carbon));

  // Sculpted coupe silhouette tilted on payload adapter
  const coupe = new THREE.Shape();
  coupe.moveTo(-0.036, 0);
  coupe.lineTo(0.036, 0);
  coupe.lineTo(0.038, 0.009);
  coupe.lineTo(0.014, 0.014);
  coupe.lineTo(0.002, 0.023);
  coupe.lineTo(-0.018, 0.018);
  coupe.lineTo(-0.035, 0.013);
  coupe.closePath();
  const coupeGeo = new THREE.ExtrudeGeometry(coupe, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 2,
  });
  coupeGeo.translate(0, 0, -0.014);
  const car = new THREE.Mesh(coupeGeo, crimson);
  car.position.set(0.104, 0.005, 0);
  car.rotation.z = 0.28;
  g.add(car);

  tagTree(g, tagId);
  return g;
}

/**
 * Europa Clipper deep-space probe (huge twin 5-panel solar wings + HGA dish + REASON radar booms).
 */
export function buildEuropaClipper(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const body = createMetalMaterial("#d6dee8", 0.65, 0.35, metalNormalTex, envMap);
  const solar = createMetalMaterial("#20497d", 0.72, 0.28, metalNormalTex, envMap, { doubleSide: true });

  const vault = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.09, 10), body);
  vault.rotation.x = Math.PI / 2;
  g.add(vault);

  const dish = instrumentHead(0.036, metalNormalTex, envMap);
  dish.position.z = 0.055;
  g.add(dish);
  const panels: THREE.BufferGeometry[] = [];
  const rails: THREE.BufferGeometry[] = [];
  const foil = createMetalMaterial("#e3a843", 0.82, 0.24, metalNormalTex, envMap);
  rails.push(new THREE.CylinderGeometry(0.034, 0.035, 0.06, 10).rotateX(Math.PI / 2));
  for (const sx of [-1, 1]) {
    rails.push(new THREE.BoxGeometry(0.27, 0.004, 0.004).translate(sx * 0.135, 0, 0));
    for (const y of [-0.036, 0.036]) {
      rails.push(new THREE.BoxGeometry(0.277, 0.0015, 0.0015).translate(sx * 0.156, y, 0));
    }
    for (let i = 0; i < 5; i++) {
      const x = sx * (0.06 + i * 0.048);
      panels.push(new THREE.BoxGeometry(0.046, 0.062, 0.003).translate(x, 0, 0));
      rails.push(new THREE.BoxGeometry(0.003, 0.073, 0.004).translate(x - sx * 0.024, 0, 0));
    }
  }
  g.add(new THREE.Mesh(mergeStaticParts(panels), solar), new THREE.Mesh(mergeStaticParts(rails), foil));

  tagTree(g, tagId);
  return g;
}

/**
 * Crisis Era: 3 equatorial carbon-nanotube "Flying Blade" Space Elevators + harbor collars,
 * multi-tier GEO Counterweight Citadels + beveled laser-sail climber pods (merged PBR draw calls).
 */
export function buildSpaceElevators(
  earthRadius: number,
  metalNormalTex: THREE.Texture | null,
  tagId?: string,
  envMap: THREE.Texture | null = null,
) {
  const group = new THREE.Group();
  const carbonRibbon = createMetalMaterial("#5a6d82", 0.84, 0.28, metalNormalTex, envMap);
  carbonRibbon.emissive = new THREE.Color("#2a4258");
  carbonRibbon.emissiveIntensity = 0.10;
  const titaniumMat = createMetalMaterial("#cfdbe8", 0.86, 0.24, metalNormalTex, envMap);
  const anchorGold = createMetalMaterial(PALETTE.amberGold, 0.88, 0.22, metalNormalTex, envMap);
  const stationGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.84, 0.96, 1.12),
  });
  const climberMat = new THREE.MeshStandardMaterial({
    color: "#d9e1ea",
    emissive: "#283546",
    emissiveIntensity: 0.14,
    metalness: 0.68,
    roughness: 0.32,
    envMap,
  });
  const climberWindowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.25, 0.92, 0.48),
  });

  // GEO is compressed with the rest of the overview orbits.
  // Scale local structural details (originally authored for legacy 0.125 radius) proportionally
  // to the live Earth display radius (0.068 -> s=0.544, max vertex 0.1370 << Moon inner edge 0.1915).
  const s = earthRadius / 0.125;
  const topRadius = earthRadius * 1.62;
  const counterLen = earthRadius * 0.34;
  const ballastX = topRadius + counterLen;
  const anchorR = earthRadius;
  const len = topRadius - anchorR;
  const arms: { mount: THREE.Group; fallback: THREE.Mesh; climber: THREE.Group;
    jaws: THREE.Mesh[]; pulse: THREE.Mesh; rotors: THREE.Object3D[] }[] = [];

  const structParts: THREE.BufferGeometry[] = [];
  const goldParts: THREE.BufferGeometry[] = [];
  const ribbonParts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];

  const tetherGeo = new THREE.BoxGeometry(len, 0.00042 * s, 0.00072 * s);
  const spreaderGeo = new THREE.BoxGeometry(0.0014 * s, 0.0018 * s, 0.0062 * s);
  const counterCable = new THREE.CylinderGeometry(0.00055 * s, 0.00055 * s, counterLen, 6);
  const pontoon = new THREE.BoxGeometry(0.003 * s, 0.019 * s, 0.004 * s);
  const harborDeckGeo = new THREE.CylinderGeometry(0.007 * s, 0.009 * s, 0.0025 * s, 8);
  const harborCollarGeo = new THREE.TorusGeometry(0.007 * s, 0.0014 * s, 8, 16);
  const harborPylonGeo = new THREE.CylinderGeometry(0.0014 * s, 0.0028 * s, 0.011 * s, 6);
  const harborBeaconGeo = new THREE.TorusGeometry(0.0085 * s, 0.0008 * s, 6, 16);

  // Compact GEO Counterweight Dock anchor + multi-fin counterweight ballast assembly
  const geoHubGeo = new THREE.TorusGeometry(0.011 * s, 0.0020 * s, 8, 20).rotateY(Math.PI / 2);
  const geoBallastGeo = new THREE.CylinderGeometry(0.0052 * s, 0.0072 * s, 0.013 * s, 10);
  const ballastFinGeo = new THREE.BoxGeometry(0.0014 * s, 0.018 * s, 0.010 * s);
  const podGeo = mergeStaticParts([
    new THREE.CylinderGeometry(0.0036 * s, 0.0046 * s, 0.011 * s, 12).rotateZ(-Math.PI / 2),
    new THREE.TorusGeometry(0.0044 * s, 0.0007 * s, 6, 14).rotateY(Math.PI / 2).translate(0.0038 * s, 0, 0),
    new THREE.TorusGeometry(0.0048 * s, 0.0007 * s, 6, 14).rotateY(Math.PI / 2).translate(-0.0038 * s, 0, 0),
  ]);
  const podWinGeo = new THREE.TorusGeometry(0.0043 * s, 0.00055 * s, 6, 16).rotateY(Math.PI / 2);
  const pulseGeo = new THREE.TorusGeometry(0.0034 * s, 0.00055 * s, 5, 12).rotateY(Math.PI / 2);
  const jawGeo = mergeStaticParts([
    new THREE.BoxGeometry(0.016 * s, 0.0016 * s, 0.002 * s),
    ...[-1, 1].map(side => new THREE.CylinderGeometry(0.002 * s, 0.002 * s, 0.005 * s, 10)
      .rotateX(Math.PI / 2).translate(side * 0.007 * s, -0.002 * s, 0)),
  ]);
  const collector = new THREE.CylinderGeometry(0.007 * s, 0.009 * s, 0.0025 * s, 12).rotateZ(-Math.PI / 2);

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const armQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ang, 0));
    const pushArm = (
      dst: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      lx: number,
      ly: number,
      lz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      const localM = new THREE.Matrix4().compose(
        new THREE.Vector3(lx, ly, lz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
        new THREE.Vector3(1, 1, 1),
      );
      const worldM = new THREE.Matrix4().makeRotationFromQuaternion(armQuat).multiply(localM);
      g.applyMatrix4(worldM);
      dst.push(g);
    };

    for (const tz of [-0.0022 * s, 0, 0.0022 * s]) {
      pushArm(ribbonParts, tetherGeo, anchorR + len * 0.5, 0, tz);
    }
    for (let k = 1; k <= 4; k++) {
      pushArm(structParts, spreaderGeo, anchorR + len * (k / 5), 0, 0);
    }
    for (const side of [-1, 1]) {
      pushArm(structParts, pontoon, anchorR, 0, side * 0.007 * s);
      pushArm(goldParts, harborPylonGeo, anchorR + 0.006 * s, side * 0.005 * s, 0, 0, 0, -Math.PI / 2);
    }
    pushArm(structParts, harborDeckGeo, anchorR, 0, 0, 0, 0, -Math.PI / 2);
    pushArm(structParts, harborCollarGeo, anchorR + 0.002 * s, 0, 0, 0, Math.PI / 2, 0);
    pushArm(glowParts, harborBeaconGeo, anchorR + 0.003 * s, 0, 0, 0, Math.PI / 2, 0);

    pushArm(ribbonParts, counterCable, topRadius + counterLen * 0.5, 0, 0, 0, 0, -Math.PI / 2);
    pushArm(structParts, geoBallastGeo, ballastX, 0, 0, 0, 0, -Math.PI / 2);
    pushArm(structParts, ballastFinGeo, ballastX, 0, 0, 0, 0, 0);
    pushArm(structParts, ballastFinGeo, ballastX, 0, 0, Math.PI / 2, 0, 0);
    pushArm(goldParts, harborCollarGeo, ballastX - 0.005 * s, 0, 0, 0, Math.PI / 2, 0);
    pushArm(glowParts, harborBeaconGeo, ballastX + 0.006 * s, 0, 0, 0, Math.PI / 2, 0);

    const arm = new THREE.Group();
    arm.rotation.y = ang;
    const mount = new THREE.Group();
    mount.position.x = topRadius;
    const fallback = new THREE.Mesh(geoHubGeo, anchorGold);
    mount.add(fallback);
    const climber = new THREE.Group();
    const receiver = new THREE.Mesh(collector, anchorGold);
    receiver.position.x = -0.0075 * s;
    const cabinWin = new THREE.Mesh(podWinGeo, climberWindowMat);
    const jaws = [-1, 1].map(side => {
      const jaw = new THREE.Mesh(jawGeo, titaniumMat);
      jaw.position.y = side * 0.005 * s;
      if (side < 0) jaw.rotation.x = Math.PI;
      return jaw;
    });
    climber.add(new THREE.Mesh(podGeo, climberMat), cabinWin, receiver, ...jaws);
    const pulse = new THREE.Mesh(pulseGeo, stationGlowMat);
    arm.add(climber, mount, pulse);
    arms.push({ mount, fallback, climber, jaws, pulse, rotors: [] });
    group.add(arm);
  }

  for (const g of [
    tetherGeo,
    spreaderGeo,
    harborDeckGeo,
    harborCollarGeo,
    harborPylonGeo,
    harborBeaconGeo,
    counterCable,
    pontoon,
    geoBallastGeo,
    ballastFinGeo,
  ]) {
    g.dispose();
  }

  group.add(
    new THREE.Mesh(mergeStaticParts(ribbonParts), carbonRibbon),
    new THREE.Mesh(mergeStaticParts(structParts), titaniumMat),
    new THREE.Mesh(mergeStaticParts(goldParts), anchorGold),
    new THREE.Mesh(mergeStaticParts(glowParts), stationGlowMat),
  );

  tagTree(group, tagId);
  const climberMinX = anchorR + 0.16 * len;
  const climberMaxX = topRadius - 0.14 * len;
  function animate(phase: number, time: number) {
    arms.forEach(({ climber, jaws, pulse, rotors }, i) => {
      const travel = 0.5 - 0.5 * Math.cos((phase + i / 3) * Math.PI * 2);
      climber.position.x = THREE.MathUtils.lerp(climberMinX, climberMaxX, travel);
      const opening = 0.26 * (1 - THREE.MathUtils.smoothstep(Math.min(travel, 1 - travel), 0, 0.09));
      jaws[0].rotation.z = -opening;
      jaws[1].rotation.z = opening;
      const t = (time * 0.34 + i / 3) % 1;
      pulse.position.x = anchorR + len * t;
      pulse.scale.setScalar(Math.sin(Math.PI * t));
      for (const rotor of rotors) rotor.rotation.x = time * 0.52;
    });
  }
  animate(0, 0);
  return { group, arms, topRadius, animate };
}

/**
 * Death's End Bunker Era (Book III canon):
 *  - Rotating O'Neill cylinder habitat (~30x7 km scale icon) with exposed HDR glowing longitudinal city strips,
 *    glowing axial linear artificial sun core, and external angled sunlight-reflector mirror wings
 *  - 3-tier golden-titanium parabolic Whipple radiation shield aimed toward the shielding gas giant
 */
export function buildBunkerCity(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
  accentHex = "#ffcf78",
): THREE.Group {
  const g = new THREE.Group();
  const spinner = new THREE.Group();
  g.add(spinner);
  g.userData.spinner = spinner;

  const armor = createMetalMaterial("#9cb0c9", 0.84, 0.26, metalNormalTex, envMap);
  const darkShield = createMetalMaterial("#2f3e52", 0.72, 0.36, metalNormalTex, envMap);
  const goldShield = createMetalMaterial(PALETTE.amberGold, 0.88, 0.22, metalNormalTex, envMap);
  const mirrorMat = createMetalMaterial("#dceeff", 0.94, 0.10, metalNormalTex, envMap);
  const accentColor = new THREE.Color(accentHex);

  const staticShieldParts: THREE.BufferGeometry[] = [];
  const goldParts: THREE.BufferGeometry[] = [];
  const mirrorParts: THREE.BufferGeometry[] = [];
  const axialGlowParts: THREE.BufferGeometry[] = [];

  const spineGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.44, 12);
  addOrientedPart(staticShieldParts, spineGeo, 0, 0, -0.01, Math.PI / 2, 0, 0);
  // 3-tier stepped Whipple thermal shield forward (+Z facing planet)
  for (let b = 0; b < 3; b++) {
    const r = 0.115 - b * 0.018;
    const shieldDisk = new THREE.CylinderGeometry(r * 0.84, r, 0.016, 14);
    addOrientedPart(b === 2 ? goldParts : staticShieldParts, shieldDisk, 0, 0, 0.175 + b * 0.024, Math.PI / 2, 0, 0);
    shieldDisk.dispose();
  }
  // 4 aft glowing amber radiator vanes
  const radFin = new THREE.BoxGeometry(0.005, 0.088, 0.10);
  for (let rIdx = 0; rIdx < 4; rIdx++) {
    const a = (rIdx / 4) * Math.PI * 2 + Math.PI / 4;
    addOrientedPart(staticShieldParts, radFin, Math.cos(a) * 0.064, Math.sin(a) * 0.064, -0.19, 0, 0, a);
  }
  // Glowing axial artificial linear sun core running through cylinder center
  const axialSunGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.24, 10);
  addOrientedPart(axialGlowParts, axialSunGeo, 0, 0, -0.01, Math.PI / 2, 0, 0);
  // 3 external angled mirror arrays collecting/redirecting light into longitudinal cylinder windows
  const mirrorGeo = new THREE.BoxGeometry(0.068, 0.004, 0.18);
  for (let m = 0; m < 3; m++) {
    const ang = (m / 3) * Math.PI * 2;
    addOrientedPart(mirrorParts, mirrorGeo, Math.cos(ang) * 0.145, Math.sin(ang) * 0.145, -0.09, 0.35, 0, ang + Math.PI / 2);
  }
  spineGeo.dispose();
  radFin.dispose();
  axialSunGeo.dispose();
  mirrorGeo.dispose();

  g.add(
    new THREE.Mesh(mergeStaticParts(staticShieldParts), darkShield),
    new THREE.Mesh(mergeStaticParts(goldParts), goldShield),
    new THREE.Mesh(mergeStaticParts(mirrorParts), mirrorMat),
    new THREE.Mesh(
      mergeStaticParts(axialGlowParts),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.95, 1.35) }),
    ),
  );

  // Rotating O'Neill cylinder body with 3 exterior HDR glowing longitudinal city-window strips + glowing docking rings
  const rimParts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];
  const glassParts: THREE.BufferGeometry[] = [];
  const torusGeo = new THREE.TorusGeometry(0.105, 0.014, 10, 28);
  const hullRibGeo = new THREE.CylinderGeometry(0.096, 0.096, 0.042, 18, 1, true);
  // Exposed exterior HDR city window rings (strictly OUTSIDE r=0.105 torus & r=0.096 cylinder so never buried!)
  const extWindowRing = new THREE.TorusGeometry(0.114, 0.0055, 8, 28);
  const cityStripGeo = new THREE.BoxGeometry(0.022, 0.008, 0.21);
  const glassStripGeo = new THREE.BoxGeometry(0.044, 0.004, 0.20);
  const spokeGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.21, 6);

  for (const zOff of [-0.09, 0.0, 0.09]) {
    addOrientedPart(rimParts, torusGeo, 0, 0, zOff);
    addOrientedPart(glowParts, extWindowRing, 0, 0, zOff);
  }
  for (const zOff of [-0.055, 0.055]) {
    addOrientedPart(rimParts, hullRibGeo, 0, 0, zOff, Math.PI / 2, 0, 0);
  }
  for (let s = 0; s < 3; s++) {
    const a = (s / 3) * Math.PI * 2;
    addOrientedPart(glowParts, cityStripGeo, Math.cos(a) * 0.102, Math.sin(a) * 0.102, 0, 0, 0, a + Math.PI / 2);
    addOrientedPart(glassParts, glassStripGeo, Math.cos(a + Math.PI / 3) * 0.098, Math.sin(a + Math.PI / 3) * 0.098, 0, 0, 0, a + Math.PI / 3 + Math.PI / 2);
    addOrientedPart(rimParts, spokeGeo, 0, 0, -0.09, 0, 0, (s * Math.PI) / 3);
  }
  torusGeo.dispose();
  hullRibGeo.dispose();
  extWindowRing.dispose();
  cityStripGeo.dispose();
  glassStripGeo.dispose();
  spokeGeo.dispose();

  spinner.add(
    new THREE.Mesh(mergeStaticParts(rimParts), armor),
    new THREE.Mesh(
      mergeStaticParts(glassParts),
      new THREE.MeshBasicMaterial({
        color: "#8cd8ff",
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
      }),
    ),
    new THREE.Mesh(
      mergeStaticParts(glowParts),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(
          accentColor.r * 1.95,
          accentColor.g * 1.95,
          accentColor.b * 1.95,
        ),
      }),
    ),
  );

  tagTree(g, tagId);
  return g;
}

/**
 * Death's End Crisis/Deterrence Era: Swordholder Gravitational-Wave Superconducting Quadrupole Array.
 */
export function buildGWTransmitter(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const hull = createMetalMaterial(PALETTE.titanium, 0.82, 0.28, metalNormalTex, envMap);
  const denseCore = createMetalMaterial(PALETTE.darkArmor, 0.84, 0.28, metalNormalTex, envMap);
  const gold = createMetalMaterial(PALETTE.amberGold, 0.9, 0.2, metalNormalTex, envMap);

  const coreParts: THREE.BufferGeometry[] = [];
  const hubGeo = new THREE.CylinderGeometry(0.056, 0.062, 0.19, 10);
  const collarRing = new THREE.TorusGeometry(0.078, 0.01, 8, 20);
  const radWing = new THREE.BoxGeometry(0.32, 0.005, 0.085);
  addOrientedPart(coreParts, hubGeo, 0, 0, 0, Math.PI / 2, 0, 0);
  addOrientedPart(coreParts, collarRing, 0, 0, -0.07);
  addOrientedPart(coreParts, collarRing, 0, 0, 0.07);
  addOrientedPart(coreParts, radWing, 0, 0, -0.075);
  addOrientedPart(coreParts, radWing, 0, 0, -0.075, 0, 0, Math.PI / 2);
  const head = instrumentHead(0.041, metalNormalTex, envMap);
  head.position.set(0, 0, 0.11);
  g.add(head);
  hubGeo.dispose();
  collarRing.dispose();
  radWing.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(coreParts), denseCore));

  const goldParts: THREE.BufferGeometry[] = [];
  const torusGeo = new THREE.TorusGeometry(0.145, 0.013, 10, 32);
  for (const zOff of [-0.055, 0.055]) {
    addOrientedPart(goldParts, torusGeo, 0, 0, zOff);
  }
  torusGeo.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(goldParts), gold));

  const rotor = new THREE.Group();
  g.userData.rotor = rotor;
  g.add(rotor);

  const rotorArmParts: THREE.BufferGeometry[] = [];
  const strutGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.50, 8);
  const crossBrace = new THREE.CylinderGeometry(0.005, 0.005, 0.045, 6);
  for (const offsetX of [-0.016, 0.016]) {
    addOrientedPart(rotorArmParts, strutGeo, offsetX, 0, 0);
  }
  for (const cy of [-0.14, -0.06, 0.06, 0.14]) {
    addOrientedPart(rotorArmParts, crossBrace, 0, cy, 0, 0, 0, Math.PI / 2);
  }
  strutGeo.dispose();
  crossBrace.dispose();
  rotor.add(new THREE.Mesh(mergeStaticParts(rotorArmParts), hull));

  const massParts: THREE.BufferGeometry[] = [];
  const drumGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.105, 16);
  const capRing = new THREE.TorusGeometry(0.046, 0.007, 8, 18);
  for (const sy of [-0.25, 0.25]) {
    addOrientedPart(massParts, drumGeo, 0, sy, 0, 0, 0, Math.PI / 2);
    addOrientedPart(massParts, capRing, -0.045, sy, 0, 0, Math.PI / 2, 0);
    addOrientedPart(massParts, capRing, 0.045, sy, 0, 0, Math.PI / 2, 0);
  }
  drumGeo.dispose();
  capRing.dispose();
  rotor.add(new THREE.Mesh(mergeStaticParts(massParts), denseCore));

  const waveRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.0032, 8, 48),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.15, 0.85, 0.42),
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  waveRing.rotation.x = Math.PI / 2;
  g.userData.waveRing = waveRing;
  g.add(waveRing);

  tagTree(g, tagId);
  return g;
}

/**
 * Death's End: Pluto Earth Civilization Heritage Museum Vault — recessed crater-rim excavation,
 * sunken obsidian memorial terrace, low-profile cryogenic preservation dome & flush golden monolith.
 */
export function buildPlutoVaultBeacon(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const cryoSlate = createMetalMaterial("#1e2531", 0.38, 0.72, metalNormalTex, envMap);
  const obsidian = createMetalMaterial("#11161f", 0.62, 0.38, metalNormalTex, envMap);
  const gold = new THREE.MeshStandardMaterial({
    color: PALETTE.amber,
    metalness: 0.88,
    roughness: 0.24,
    emissive: "#d8a848",
    emissiveIntensity: 0.35,
    normalMap: metalNormalTex,
    envMap,
  });

  // Carved circular basalt/ice crater-rim excavation ring embedded flush into surface
  const craterRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.056, 0.011, 12, 32),
    cryoSlate,
  );
  craterRim.rotation.x = Math.PI / 2;
  craterRim.position.y = 0.002;
  g.add(craterRim);

  // Sunken dark-obsidian memorial terrace disc inside the excavation rim
  const terrace = new THREE.Mesh(
    new THREE.CylinderGeometry(0.051, 0.055, 0.014, 28),
    obsidian,
  );
  terrace.position.y = -0.004;
  g.add(terrace);

  // Low-profile flattened hemispherical cryogenic preservation dome (no tall spire/cap)
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
    new THREE.MeshPhysicalMaterial({
      color: "#a8e0f8",
      metalness: 0.08,
      roughness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.30,
      depthWrite: false,
      envMap,
    }),
  );
  dome.scale.set(1.0, 0.62, 1.0);
  dome.position.y = 0.003;
  g.add(dome);

  // Subtle recessed metallic dome collar & flush engraved golden-titanium archive monolith
  const goldParts: THREE.BufferGeometry[] = [];
  const collar = new THREE.TorusGeometry(0.042, 0.0018, 6, 28);
  addOrientedPart(goldParts, collar, 0, 0.006, 0, Math.PI / 2, 0, 0);
  const monolith = new THREE.BoxGeometry(0.012, 0.016, 0.005);
  addOrientedPart(goldParts, monolith, 0, 0.011, 0);
  collar.dispose();
  monolith.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(goldParts), gold));

  tagTree(g, tagId);
  return g;
}

/**
 * Death's End Crisis/Deterrence Era: Yun Tianming's Staircase Probe (12-rib concave gold Kapton sail + 12 shroud lines + cryo-pod).
 */
export function buildStaircaseProbe(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const foil = new THREE.MeshStandardMaterial({
    color: "#cfa058",
    metalness: 0.56,
    roughness: 0.44,
    normalMap: metalNormalTex,
    normalScale: new THREE.Vector2(0.28, 0.28),
    envMap,
    envMapIntensity: 0.72,
    side: THREE.DoubleSide,
  });
  const capsuleMat = createMetalMaterial("#d2dce8", 0.76, 0.28, metalNormalTex, envMap);

  // Smooth 48-seg concave hyperbolic catenary radiation sail facing +Z Sun
  const sailProfile: THREE.Vector2[] = [];
  const pCount = 10;
  for (let i = 0; i <= pCount; i++) {
    const t = i / pCount;
    const r = 0.015 + t * 0.295;
    const y = 0.048 * Math.cos(t * Math.PI * 0.92);
    sailProfile.push(new THREE.Vector2(r, y));
  }
  const sailGeo = new THREE.LatheGeometry(sailProfile, 48);
  sailGeo.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(sailGeo, foil));

  const rimPt = sailProfile[sailProfile.length - 1];
  const rimR = rimPt.x;
  const rimZ = -rimPt.y; // after rotateX(PI/2), Lathe y maps to world +z or -z; wait: (x, y, 0) rotated +90 deg X -> (x, 0, y)
  const attachZ = rimPt.y;

  // Merged 12 carbon-nanotube shroud lines anchored cleanly to exact rim coordinates + cryo brain-capsule
  const shroudParts: THREE.BufferGeometry[] = [];
  const wireGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 1, 6);
  const up = new THREE.Vector3(0, 1, 0);
  const end = new THREE.Vector3(0, 0, -0.26);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const s = new THREE.Vector3(Math.cos(a) * rimR, Math.sin(a) * rimR, attachZ);
    const d = end.clone().sub(s);
    const len = d.length();
    const w = wireGeo.toNonIndexed();
    const q = new THREE.Quaternion().setFromUnitVectors(up, d.normalize());
    w.applyMatrix4(
      new THREE.Matrix4().compose(
        s.clone().lerp(end, 0.5),
        q,
        new THREE.Vector3(1, len, 1),
      ),
    );
    shroudParts.push(w);
  }
  // Reverse fore-mast stays + outer carbon perimeter hoop so tension rigging is visible from both sides
  const foreEnd = new THREE.Vector3(0, 0, 0.14);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const s = new THREE.Vector3(Math.cos(a) * rimR, Math.sin(a) * rimR, attachZ);
    const d = foreEnd.clone().sub(s);
    const w = wireGeo.toNonIndexed();
    const q = new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize());
    w.applyMatrix4(
      new THREE.Matrix4().compose(
        s.clone().lerp(foreEnd, 0.5),
        q,
        new THREE.Vector3(1, d.length(), 1),
      ),
    );
    shroudParts.push(w);
  }
  const rimHoop = new THREE.TorusGeometry(rimR, 0.0032, 6, 48);
  addOrientedPart(shroudParts, rimHoop, 0, 0, attachZ);
  const ringRib = new THREE.TorusGeometry(0.18, 0.0028, 6, 36);
  addOrientedPart(shroudParts, ringRib, 0, 0, 0.02);
  const foreMast = new THREE.CylinderGeometry(0.004, 0.008, 0.42, 8);
  addOrientedPart(shroudParts, foreMast, 0, 0, -0.06, Math.PI / 2, 0, 0);
  const pusherGeo = new THREE.CylinderGeometry(0.044, 0.024, 0.028, 16);
  addOrientedPart(shroudParts, pusherGeo, 0, 0, -0.255, Math.PI / 2, 0, 0);
  const podBody = new THREE.SphereGeometry(0.028, 16, 12);
  addOrientedPart(shroudParts, podBody, 0, 0, -0.295);
  wireGeo.dispose();
  rimHoop.dispose();
  ringRib.dispose();
  foreMast.dispose();
  pusherGeo.dispose();
  podBody.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(shroudParts), capsuleMat));
  void rimZ;
  const telemetry = instrumentHead(0.026, metalNormalTex, envMap);
  telemetry.position.z = -0.335;
  telemetry.rotation.y = Math.PI;
  g.add(telemetry);

  tagTree(g, tagId);
  return g;
}
