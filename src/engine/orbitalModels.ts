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

/**
 * Roscosmos Arktika-M 1 (Molniya HEO meteorological satellite with nadir imager & HGA dish).
 */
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
  const dishGeo = new THREE.ConeGeometry(0.014, 0.007, 12, 1, true);
  addOrientedPart(bodyParts, busGeo, 0, 0, 0);
  addOrientedPart(bodyParts, dishGeo, 0, 0.026, 0.012, Math.PI * 0.35, 0, 0);
  busGeo.dispose();
  dishGeo.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(bodyParts), bodyMat));

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 10), gold);
  lens.position.set(0, -0.024, 0);
  g.add(lens);

  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.02, 0.002), solar);
    wing.position.set(sx * 0.04, 0, 0);
    g.add(wing);
  }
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

  const dish = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.025, 18, 1, true), body);
  dish.rotation.x = -Math.PI / 2;
  dish.position.z = 0.055;
  g.add(dish);

  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.004, 0.064), solar);
    wing.position.set(sx * 0.155, 0, 0);
    g.add(wing);
  }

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
): { group: THREE.Group; climbers: THREE.Mesh[]; topRadius: number } {
  const group = new THREE.Group();
  const carbonRibbon = createMetalMaterial("#74c8e6", 0.78, 0.26, metalNormalTex, envMap);
  carbonRibbon.emissive = new THREE.Color("#1c587a");
  carbonRibbon.emissiveIntensity = 0.45;
  const titaniumMat = createMetalMaterial("#c2cedd", 0.85, 0.26, metalNormalTex, envMap);
  const anchorGold = createMetalMaterial(PALETTE.amber, 0.88, 0.22, metalNormalTex, envMap);
  const climberMat = new THREE.MeshStandardMaterial({
    color: "#ffd98e",
    emissive: "#b87424",
    emissiveIntensity: 0.65,
    metalness: 0.76,
    roughness: 0.24,
    envMap,
  });

  const topRadius = earthRadius * 1.72;
  const anchorR = earthRadius * 0.992;
  const len = topRadius - anchorR;
  const climbers: THREE.Mesh[] = [];

  const structParts: THREE.BufferGeometry[] = [];
  const goldParts: THREE.BufferGeometry[] = [];
  const ribbonParts: THREE.BufferGeometry[] = [];

  const tetherGeo = new THREE.CylinderGeometry(0.0014, 0.0024, len, 8);
  const harborCollarGeo = new THREE.TorusGeometry(0.0095, 0.0022, 8, 16);
  const harborPylonGeo = new THREE.CylinderGeometry(0.0022, 0.0042, 0.014, 6);
  const geoSpineGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 0.042, 10);
  const geoHubGeo = new THREE.TorusGeometry(0.012, 0.0026, 8, 20);
  const geoBallastGeo = new THREE.CylinderGeometry(0.0065, 0.009, 0.014, 10);
  const geoRadGeo = new THREE.BoxGeometry(0.0015, 0.024, 0.018);

  const podGeo = new THREE.CylinderGeometry(0.0055, 0.009, 0.011, 10);
  podGeo.rotateZ(-Math.PI / 2);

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

    // Tapered CNT ribbon
    pushArm(ribbonParts, tetherGeo, anchorR + len * 0.5, 0, 0, 0, 0, -Math.PI / 2);
    // Equatorial sea-platform / harbor collar flush on surface
    pushArm(structParts, harborCollarGeo, anchorR, 0, 0, 0, Math.PI / 2, 0);
    pushArm(goldParts, harborPylonGeo, anchorR + 0.005, 0, 0, 0, 0, -Math.PI / 2);

    // Multi-tier GEO Counterweight Citadel Station (ring torus + core spine + ballast + twin radiators)
    pushArm(structParts, geoSpineGeo, topRadius + 0.012, 0, 0, 0, 0, -Math.PI / 2);
    pushArm(goldParts, geoHubGeo, topRadius, 0, 0, 0, Math.PI / 2, 0);
    pushArm(structParts, geoBallastGeo, topRadius + 0.026, 0, 0, 0, 0, -Math.PI / 2);
    pushArm(structParts, geoRadGeo, topRadius + 0.004, 0.016, 0);
    pushArm(structParts, geoRadGeo, topRadius + 0.004, -0.016, 0);

    // Climber arm with single movable beveled carriage pod
    const arm = new THREE.Group();
    arm.rotation.y = ang;
    const climber = new THREE.Mesh(podGeo, climberMat);
    climber.position.x = earthRadius * 1.15;
    arm.add(climber);
    climbers.push(climber);
    group.add(arm);
  }

  for (const g of [tetherGeo, harborCollarGeo, harborPylonGeo, geoSpineGeo, geoHubGeo, geoBallastGeo, geoRadGeo]) {
    g.dispose();
  }

  group.add(
    new THREE.Mesh(mergeStaticParts(ribbonParts), carbonRibbon),
    new THREE.Mesh(mergeStaticParts(structParts), titaniumMat),
    new THREE.Mesh(mergeStaticParts(goldParts), anchorGold),
  );

  tagTree(group, tagId);
  return { group, climbers, topRadius };
}

/**
 * Death's End Bunker Era: O'Neill Dual-Cylinder Arcology + stepped parabolic thermal shields + radiators.
 * Oriented along +Z so `lookAt(planetPos)` aims the multi-layer shield directly toward the gas giant.
 */
export function buildBunkerCity(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
  accentHex = "#f5bd6e",
): THREE.Group {
  const g = new THREE.Group();
  const spinner = new THREE.Group();
  g.add(spinner);
  g.userData.spinner = spinner;

  const armor = createMetalMaterial("#8597ad", 0.82, 0.3, metalNormalTex, envMap);
  const darkShield = createMetalMaterial(PALETTE.darkArmor, 0.72, 0.42, metalNormalTex, envMap);

  const staticShieldParts: THREE.BufferGeometry[] = [];
  const spineGeo = new THREE.CylinderGeometry(0.02, 0.024, 0.36, 12);
  addOrientedPart(staticShieldParts, spineGeo, 0, 0, -0.01, Math.PI / 2, 0, 0);
  // 3-tier stepped parabolic Whipple thermal shield forward (+Z)
  for (let b = 0; b < 3; b++) {
    const r = 0.088 - b * 0.014;
    const shieldDisk = new THREE.CylinderGeometry(r * 0.82, r, 0.016, 12);
    addOrientedPart(staticShieldParts, shieldDisk, 0, 0, 0.145 + b * 0.024, Math.PI / 2, 0, 0);
    shieldDisk.dispose();
  }
  // 4 aft dark-carbon thermal radiator vanes radiating waste heat into deep shadow
  const radFin = new THREE.BoxGeometry(0.004, 0.075, 0.085);
  for (let rIdx = 0; rIdx < 4; rIdx++) {
    const a = (rIdx / 4) * Math.PI * 2;
    addOrientedPart(staticShieldParts, radFin, Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.15, 0, 0, a);
  }
  spineGeo.dispose();
  radFin.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(staticShieldParts), darkShield));

  // Coaxial O'Neill spinning cylinders + docking hub + lit habitation window bands
  const rimParts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];
  const spokeGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.18, 6);
  const torusGeo = new THREE.TorusGeometry(0.092, 0.015, 10, 28);
  const bandGeo = new THREE.CylinderGeometry(0.086, 0.086, 0.024, 20, 1, true);
  const windowGeo = new THREE.TorusGeometry(0.081, 0.0045, 8, 28);

  for (const zOff of [-0.072, 0.072]) {
    addOrientedPart(rimParts, torusGeo, 0, 0, zOff);
    addOrientedPart(rimParts, bandGeo, 0, 0, zOff, Math.PI / 2, 0, 0);
    addOrientedPart(glowParts, windowGeo, 0, 0, zOff);
    for (let s = 0; s < 3; s++) {
      addOrientedPart(rimParts, spokeGeo, 0, 0, zOff, 0, 0, (s * Math.PI) / 3);
    }
  }
  spokeGeo.dispose();
  torusGeo.dispose();
  bandGeo.dispose();
  windowGeo.dispose();

  spinner.add(
    new THREE.Mesh(mergeStaticParts(rimParts), armor),
    new THREE.Mesh(mergeStaticParts(glowParts), new THREE.MeshBasicMaterial({ color: accentHex })),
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
  const dishGeo = new THREE.ConeGeometry(0.036, 0.014, 14, 1, true);
  addOrientedPart(coreParts, hubGeo, 0, 0, 0, Math.PI / 2, 0, 0);
  addOrientedPart(coreParts, collarRing, 0, 0, -0.07);
  addOrientedPart(coreParts, collarRing, 0, 0, 0.07);
  addOrientedPart(coreParts, radWing, 0, 0, -0.075);
  addOrientedPart(coreParts, radWing, 0, 0, -0.075, 0, 0, Math.PI / 2);
  addOrientedPart(coreParts, dishGeo, 0, 0.075, 0.08, -Math.PI / 2, 0, 0);
  hubGeo.dispose();
  collarRing.dispose();
  radWing.dispose();
  dishGeo.dispose();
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
    new THREE.TorusGeometry(0.28, 0.006, 8, 48),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 0.98, 0.38),
      transparent: true,
      opacity: 0.65,
    }),
  );
  waveRing.rotation.x = Math.PI / 2;
  g.userData.waveRing = waveRing;
  g.add(waveRing);

  tagTree(g, tagId);
  return g;
}

/**
 * Death's End: Pluto Earth Civilization Heritage Museum Vault (skirted obsidian terrace + geodesic frame + glass dome + internal stele).
 */
export function buildPlutoVaultBeacon(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const obsidian = createMetalMaterial("#222a38", 0.58, 0.44, metalNormalTex, envMap);
  const gold = createMetalMaterial(PALETTE.amber, 0.88, 0.22, metalNormalTex, envMap);

  const obsParts: THREE.BufferGeometry[] = [];
  // Subterranean basalt skirt (-0.012) prevents polar floating gap against Pluto limb
  const plinthA = new THREE.CylinderGeometry(0.042, 0.056, 0.026, 8);
  const plinthB = new THREE.CylinderGeometry(0.033, 0.04, 0.014, 8);
  addOrientedPart(obsParts, plinthA, 0, 0.001, 0);
  addOrientedPart(obsParts, plinthB, 0, 0.02, 0);
  plinthA.dispose();
  plinthB.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(obsParts), obsidian));

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.031, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    new THREE.MeshPhysicalMaterial({
      color: "#8de0f8",
      metalness: 0.1,
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.44,
      envMap,
    }),
  );
  dome.position.y = 0.025;
  g.add(dome);

  const goldParts: THREE.BufferGeometry[] = [];
  const arcGeo = new THREE.TorusGeometry(0.0315, 0.0014, 6, 20, Math.PI);
  for (let r = 0; r < 3; r++) {
    addOrientedPart(goldParts, arcGeo, 0, 0.025, 0, 0, (r * Math.PI) / 3, 0);
  }
  const steleGeo = new THREE.BoxGeometry(0.009, 0.024, 0.004);
  const spireGeo = new THREE.CylinderGeometry(0.0022, 0.006, 0.056, 8);
  addOrientedPart(goldParts, steleGeo, 0, 0.034, 0);
  addOrientedPart(goldParts, spireGeo, 0, 0.068, 0);
  arcGeo.dispose();
  steleGeo.dispose();
  spireGeo.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(goldParts), gold));

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.0085, 10, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, 0.52) }),
  );
  beacon.position.y = 0.098;
  g.add(beacon);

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
  const foil = new THREE.MeshPhysicalMaterial({
    color: "#ebb868",
    metalness: 0.92,
    roughness: 0.22,
    clearcoat: 0.45,
    normalMap: metalNormalTex,
    normalScale: new THREE.Vector2(0.35, 0.35),
    envMap,
    side: THREE.DoubleSide,
  });
  const capsuleMat = createMetalMaterial("#d2dce8", 0.72, 0.3, metalNormalTex, envMap);

  // Broad multi-rib concave parabolic Kapton radiation sail facing +Z Sun
  const sailGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.02, 0.045),
      new THREE.Vector2(0.11, 0.024),
      new THREE.Vector2(0.22, -0.006),
      new THREE.Vector2(0.31, -0.045),
    ],
    12,
  );
  sailGeo.rotateX(Math.PI / 2);
  g.add(new THREE.Mesh(sailGeo, foil));

  // Merged 12 carbon-nanotube shroud lines + ablative pusher plate + brain-cryo capsule + radiator fins
  const shroudParts: THREE.BufferGeometry[] = [];
  const wireGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 1, 4);
  const up = new THREE.Vector3(0, 1, 0);
  const end = new THREE.Vector3(0, 0, -0.27);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const s = new THREE.Vector3(Math.cos(a) * 0.295, Math.sin(a) * 0.295, -0.042);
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
  const ringRib = new THREE.TorusGeometry(0.19, 0.0022, 5, 12);
  addOrientedPart(shroudParts, ringRib, 0, 0, 0);
  const pusherGeo = new THREE.CylinderGeometry(0.036, 0.018, 0.022, 12);
  addOrientedPart(shroudParts, pusherGeo, 0, 0, -0.255, Math.PI / 2, 0, 0);
  const podBody = new THREE.CylinderGeometry(0.018, 0.015, 0.056, 12);
  addOrientedPart(shroudParts, podBody, 0, 0, -0.288, Math.PI / 2, 0, 0);
  wireGeo.dispose();
  ringRib.dispose();
  pusherGeo.dispose();
  podBody.dispose();
  g.add(new THREE.Mesh(mergeStaticParts(shroudParts), capsuleMat));

  tagTree(g, tagId);
  return g;
}
