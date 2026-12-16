/**
 * Modular CAD assemblies for Kontur v3.4:
 *  - Real 2026 Spacecraft & Stations: ISS (Zarya/Nauka), Tiangong (CSS), Arktika-M, JWST, Starman Roadster, Europa Clipper
 *  - Three-Body Crisis & Bunker Eras: Equatorial Space Elevators ("Flying Blade"), Staircase Sail, O'Neill Bunker Cities, Pluto Heritage Vault
 */

import * as THREE from "three";
import { createMetalMaterial, tagObjectTree as tagTree } from "./modelUtils";
import { PALETTE } from "./palette";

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
  const hull = createMetalMaterial("#eef3fa", 0.58, 0.34, metalNormalTex, envMap);
  const solar = createMetalMaterial("#284e7e", 0.65, 0.3, metalNormalTex, envMap, { doubleSide: true });
  const goldTrim = createMetalMaterial(PALETTE.amber, 0.8, 0.25, metalNormalTex, envMap);

  const tianhe = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.085, 12), hull);
  tianhe.rotation.x = Math.PI / 2;
  g.add(tianhe);

  const node = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 10), goldTrim);
  node.position.z = 0.032;
  g.add(node);

  // T-cross Wentian & Mengtian laboratories
  const labs = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.095, 12), hull);
  labs.rotation.z = Math.PI / 2;
  labs.position.z = 0.032;
  g.add(labs);

  // Twin flexible solar arrays at tips of Wentian & Mengtian
  for (const sx of [-0.05, 0.05]) {
    for (const sz of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.002, 0.044), solar);
      wing.position.set(sx, 0.004, 0.032 + sz * 0.028);
      g.add(wing);
    }
  }

  tagTree(g, tagId);
  return g;
}

/**
 * Roscosmos Arktika-M 1 (Molniya HEO meteorological satellite).
 */
export function buildArktikaSatellite(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = createMetalMaterial("#c7d4e6", 0.72, 0.32, metalNormalTex, envMap);
  const solar = createMetalMaterial("#264a78", 0.68, 0.3, metalNormalTex, envMap, { doubleSide: true });

  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.042, 8), bodyMat);
  g.add(bus);
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.018, 0.002), solar);
    wing.position.set(sx * 0.036, 0, 0);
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
  const crimson = createMetalMaterial("#d93b3b", 0.72, 0.22, metalNormalTex, envMap);
  const carbon = createMetalMaterial("#1c2026", 0.5, 0.5, metalNormalTex, envMap);

  const stage2 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.14, 16), stageWhite);
  stage2.rotation.z = Math.PI / 2;
  g.add(stage2);

  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.05, 14, 1, true), carbon);
  bell.rotation.z = -Math.PI / 2;
  bell.position.x = -0.095;
  g.add(bell);

  // Roadster chassis tilted on adapter
  const car = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.02, 0.034), crimson);
  car.position.set(0.1, 0.012, 0);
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
 * Crisis Era: 3 equatorial carbon-nanotube "Flying Blade" Space Elevators + GEO counterweight anchors + climbers.
 */
export function buildSpaceElevators(
  earthRadius: number,
  metalNormalTex: THREE.Texture | null,
  tagId?: string,
): { group: THREE.Group; climbers: THREE.Mesh[]; topRadius: number } {
  const group = new THREE.Group();
  const cableMat = new THREE.MeshBasicMaterial({
    color: "#7ad5f0",
    transparent: true,
    opacity: 0.72,
  });
  const anchorMat = createMetalMaterial(PALETTE.amber, 0.82, 0.26, metalNormalTex, null);
  const climberMat = new THREE.MeshBasicMaterial({ color: "#ffd98e" });

  const topRadius = earthRadius * 2.25;
  const len = topRadius - earthRadius * 0.98;
  const climbers: THREE.Mesh[] = [];

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.rotation.y = ang;

    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, len, 6),
      cableMat,
    );
    cable.rotation.z = Math.PI / 2;
    cable.position.x = earthRadius * 0.98 + len * 0.5;
    arm.add(cable);

    // GEO Counterweight Citadel Station
    const station = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.042, 0),
      anchorMat,
    );
    station.position.x = topRadius;
    arm.add(station);

    const climber = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), climberMat);
    climber.position.x = earthRadius * 1.4;
    arm.add(climber);
    climbers.push(climber);

    group.add(arm);
  }

  tagTree(group, tagId);
  return { group, climbers, topRadius };
}

/**
 * Death's End Bunker Era: Rotating O'Neill dual-cylinder habitation torus behind Gas Giant shadow.
 * Oriented along +Z so `lookAt(planetPos)` aims the forward Whipple thermal shield directly toward the planet.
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

  const armor = createMetalMaterial("#74879f", 0.8, 0.3, metalNormalTex, envMap);
  const darkShield = createMetalMaterial(PALETTE.darkArmor, 0.72, 0.4, metalNormalTex, envMap);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.34, 12), darkShield);
  spine.rotation.x = Math.PI / 2;
  g.add(spine);

  // Dual coaxial O'Neill torus habitats around Z axis
  const spokeGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.17, 6);
  for (const zOff of [-0.075, 0.075]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.016, 10, 28), armor);
    rim.position.z = zOff;
    spinner.add(rim);

    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(0.082, 0.005, 8, 28),
      new THREE.MeshBasicMaterial({ color: accentHex }),
    );
    glow.position.z = zOff;
    spinner.add(glow);

    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, darkShield);
      spoke.position.z = zOff;
      spoke.rotation.z = (s * Math.PI) / 3;
      spinner.add(spoke);
    }
  }

  // Forward heavy Whipple/thermal shield cap pointing +Z toward parent giant planet
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.048, 16), darkShield);
  cap.rotation.x = Math.PI / 2;
  cap.position.z = 0.185;
  g.add(cap);

  tagTree(g, tagId);
  return g;
}

/**
 * Death's End Crisis/Deterrence Era: Swordholder Gravitational-Wave Transmitter Array.
 * Rotating high-mass quadrupole dumbbell arms + toroidal resonator + amber GW broadcast ring.
 */
export function buildGWTransmitter(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const hull = createMetalMaterial(PALETTE.titanium, 0.78, 0.3, metalNormalTex, envMap);
  const denseCore = createMetalMaterial(PALETTE.darkArmor, 0.85, 0.25, metalNormalTex, envMap);
  const gold = createMetalMaterial(PALETTE.amberGold, 0.9, 0.2, metalNormalTex, envMap);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 14), denseCore);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);

  const rotor = new THREE.Group();
  g.userData.rotor = rotor;
  g.add(rotor);

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.44, 8), hull);
  rotor.add(arm);

  for (const sy of [-0.22, 0.22]) {
    const massCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.08, 12), denseCore);
    massCyl.position.y = sy;
    massCyl.rotation.z = Math.PI / 2;
    rotor.add(massCyl);
  }

  for (const zOff of [-0.042, 0.042]) {
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 10, 28), gold);
    torus.position.z = zOff;
    g.add(torus);
  }

  const waveRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.26, 0.006, 8, 42),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 0.98, 0.38),
      transparent: true,
      opacity: 0.72,
    }),
  );
  waveRing.rotation.x = Math.PI / 2;
  g.userData.waveRing = waveRing;
  g.add(waveRing);

  tagTree(g, tagId);
  return g;
}

/**
 * Death's End: Pluto Earth Civilization Heritage Museum Vault (obsidian citadel + crystal dome + memorial beacon).
 */
export function buildPlutoVaultBeacon(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const obsidian = createMetalMaterial("#202733", 0.55, 0.45, metalNormalTex, envMap);
  const gold = createMetalMaterial(PALETTE.amber, 0.88, 0.22, metalNormalTex, envMap);

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.046, 0.028, 8), obsidian);
  plinth.position.y = 0.014;
  g.add(plinth);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshBasicMaterial({
      color: "#7dd6f2",
      transparent: true,
      opacity: 0.48,
      wireframe: false,
    }),
  );
  dome.position.y = 0.026;
  g.add(dome);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.008, 0.068, 8), gold);
  spire.position.y = 0.056;
  g.add(spire);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.011, 10, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, 0.52) }),
  );
  beacon.position.y = 0.092;
  g.add(beacon);

  tagTree(g, tagId);
  return g;
}

/**
 * Death's End Crisis/Deterrence Era: Yun Tianming's Staircase Probe (gossamer radiation sail facing +Z Sun + trailing capsule at -Z).
 */
export function buildStaircaseProbe(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  const g = new THREE.Group();
  const foil = createMetalMaterial("#e8c882", 0.92, 0.18, metalNormalTex, envMap, { doubleSide: true });
  const capsuleMat = createMetalMaterial("#ced8e6", 0.7, 0.32, metalNormalTex, envMap);

  // Broad concave octagonal radiation sail receiving +Z solar radiation / nuclear pulse push
  const sail = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.045, 8, 1, true), foil);
  sail.rotation.x = -Math.PI / 2;
  g.add(sail);

  // Shroud tethers converging aft (-Z) directly from the angled sail rim to the micro-capsule
  const wireGeo = new THREE.CylinderGeometry(0.002, 0.002, 1, 4);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const s = new THREE.Vector3(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.016);
    const e = new THREE.Vector3(0, 0, -0.26);
    const d = e.clone().sub(s);
    const len = d.length();
    const wire = new THREE.Mesh(wireGeo, capsuleMat);
    wire.scale.y = len;
    wire.position.copy(s).addScaledVector(d, 0.5);
    wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(wire);
  }

  const capsule = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), capsuleMat);
  capsule.position.z = -0.27;
  g.add(capsule);

  tagTree(g, tagId);
  return g;
}
