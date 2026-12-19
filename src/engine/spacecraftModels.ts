/**
 * Hard-sci-fi engineering assemblies for Ephemeris Observatory:
 *  - Stellar-Class D-He3 Fusion Dreadnoughts (Natural Selection / Blue Space / Gravity)
 *  - 2,000-Ship Solar System Doomsday Battle Phalanx (2-tier instanced fleet in 5 draw calls)
 *  - Curvature-Drive Starship ("Halo"), Voyager, and New Horizons probes
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hashIndex } from "../domain/random";
import type { EngineContext } from "./types";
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

  // Twin broad centrifugal habitation rings + lit deck window bands
  const centrifugeRing = new THREE.TorusGeometry(0.225, 0.028, 10, 28);
  const habLightBand = new THREE.TorusGeometry(0.244, 0.007, 6, 28);
  for (const [hx, sc] of [[0.06, 1.0], [-0.14, 0.88]] as const) {
    pushPart(hullParts, centrifugeRing, hx, 0, 0, 0, Math.PI / 2, 0, sc, sc, sc);
    pushPart(bridgeGlowParts, habLightBand, hx, 0, 0, 0, Math.PI / 2, 0, sc, sc, sc);
  }
  centrifugeRing.dispose();
  habLightBand.dispose();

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
    new THREE.Mesh(mergeNonIndexedParts(hullParts), hullPbrMat),
    new THREE.Mesh(mergeNonIndexedParts(alloyParts), cleanAlloyMat),
    new THREE.Mesh(mergeNonIndexedParts(darkParts), darkArmorMat),
    new THREE.Mesh(mergeNonIndexedParts(radParts), radiatorMat),
    new THREE.Mesh(
      mergeNonIndexedParts(hotPipeParts),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.75, 0.56, 0.16) }),
    ),
    new THREE.Mesh(
      mergeNonIndexedParts(bridgeGlowParts),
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

function buildCompactDreadnoughtGeo(): {
  hullGeo: THREE.BufferGeometry;
  radGeo: THREE.BufferGeometry;
  plumeGeo: THREE.BufferGeometry;
} {
  const hullParts: THREE.BufferGeometry[] = [];
  const spineGeo = new THREE.CylinderGeometry(0.028, 0.040, 0.36, 8);
  const prowDisc = new THREE.CylinderGeometry(0.088, 0.094, 0.055, 8);
  const tipCone = new THREE.ConeGeometry(0.068, 0.09, 8);
  const habCollar = new THREE.TorusGeometry(0.082, 0.012, 6, 14);
  const engineBlock = new THREE.CylinderGeometry(0.052, 0.048, 0.11, 8);
  pushPart(hullParts, spineGeo, -0.02, 0, 0, 0, 0, Math.PI / 2);
  pushPart(hullParts, prowDisc, 0.17, 0, 0, 0, 0, Math.PI / 2, 1.15, 0.48, 1.32);
  pushPart(hullParts, tipCone, 0.25, 0, 0, 0, 0, -Math.PI / 2, 1, 0.56, 1.18);
  pushPart(hullParts, habCollar, 0.01, 0, 0, 0, Math.PI / 2, 0);
  pushPart(hullParts, engineBlock, -0.19, 0, 0, 0, 0, Math.PI / 2);
  spineGeo.dispose();
  prowDisc.dispose();
  tipCone.dispose();
  habCollar.dispose();
  engineBlock.dispose();

  const radParts: THREE.BufferGeometry[] = [];
  const radWing = new THREE.BoxGeometry(0.16, 0.008, 0.22);
  pushPart(radParts, radWing, -0.12, 0, 0, 0.58, 0, 0);
  pushPart(radParts, radWing, -0.12, 0, 0, -0.58, 0, 0);
  radWing.dispose();

  const plumeGeo = new THREE.CylinderGeometry(0.014, 0.032, 0.22, 8, 1, true);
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
  shipAnchorNearIndices: number[];
  heroGroups: THREE.Group[];
  heroPlumes: THREE.Mesh[][];
  heroBaseTransforms: { pos: THREE.Vector3; rot: THREE.Euler; scale: number }[];
  fleetHulls: THREE.InstancedMesh;
  fleetRads: THREE.InstancedMesh;
  fleetPlumes: THREE.InstancedMesh;
  nearBasePositions: THREE.Vector3[];
  nearBaseRots: THREE.Euler[];
  nearScales: number[];
  farHulls: THREE.InstancedMesh;
  farDrives: THREE.Points;
  farBasePositions: THREE.Vector3[];
  farBaseRots: THREE.Euler[];
  farScales: number[];
  farBaseColors: Float32Array;
  shipEuler: THREE.Euler;
  aftOffset: THREE.Vector3;
  farAftOffset: THREE.Vector3;
  sweepWaypoints: THREE.Vector3[];
}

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
            emissiveIntensity: 1.15,
          }
        : {}),
      normalScale: hullPBR ? 0.95 : 0.38,
      envMapIntensity: 0.95,
    },
  );
  const cleanAlloyMat = createMetalMaterial("#a4b4c8", 0.86, 0.26, metalNormalTex, envMap, {
    envMapIntensity: 1.0,
  });
  const darkArmor = createMetalMaterial("#253447", 0.72, 0.44, metalNormalTex, envMap, {
    envMapIntensity: 0.72,
  });
  const radiatorMat = createMetalMaterial("#4e2420", 0.42, 0.50, metalNormalTex, envMap, {
    doubleSide: true,
    envMapIntensity: 0.65,
  });
  const plumeMat = createFusionPlumeMaterial([0.75, 1.15, 1.45], [0.18, 0.45, 0.95], 0.52, uTime);

  const shipAnchors: THREE.Vector3[] = [];
  const shipAnchorNearIndices: number[] = [];
  const heroGroups: THREE.Group[] = [];
  const heroPlumes: THREE.Mesh[][] = [];

  // 1) Four Multi-Class Hero Flagships staggered in 3D echelon (Natural Selection, Asian Ring Carrier, Gravity Frigate, Dreadnought)
  const heroSpecs: { pos: [number, number, number]; rot: [number, number, number]; scale: number }[] = [
    { pos: [1.92, 0.82, -3.45], rot: [0.19, -0.48, -0.14], scale: 1.08 },
    { pos: [-2.85, -0.52, -3.15], rot: [-0.14, 0.84, 0.22], scale: 1.14 },
    { pos: [0.68, -1.48, -5.25], rot: [0.24, -0.26, 0.34], scale: 0.94 },
    { pos: [-1.52, 1.72, -6.15], rot: [-0.18, 0.38, -0.28], scale: 1.02 },
  ];
  const heroBaseTransforms: { pos: THREE.Vector3; rot: THREE.Euler; scale: number }[] = [];
  for (const spec of heroSpecs) {
    const hero = buildStellarDreadnought(hullPbrMat, cleanAlloyMat, darkArmor, radiatorMat, plumeMat);
    hero.position.set(...spec.pos);
    hero.rotation.set(...spec.rot);
    hero.scale.setScalar(spec.scale);
    group.add(hero);
    shipAnchors.push(hero.position.clone());
    heroGroups.push(hero);
    heroPlumes.push((hero.userData.plumes as THREE.Mesh[] | undefined) ?? []);
    heroBaseTransforms.push({
      pos: hero.position.clone(),
      rot: hero.rotation.clone(),
      scale: hero.scale.x,
    });
  }

  // 2) 3D Multi-Echelon Tactical Wedge & Crescent Fleet (zero orthogonal barcode grid)
  const cols = 100;
  const rows = 20;
  const nearCount = 180;
  const farCount = cols * rows - nearCount;

  const rankedCells: { idx: number; dist2: number }[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const rx = (col - (cols - 1) * 0.5) / 14.0;
      const ry = (row - (rows - 1) * 0.5) / 6.0;
      rankedCells.push({ idx: row * cols + col, dist2: rx * rx + ry * ry });
    }
  }
  rankedCells.sort((a, b) => a.dist2 - b.dist2);
  const nearIndexSet = new Set(rankedCells.slice(0, nearCount).map((c) => c.idx));

  const { hullGeo, radGeo, plumeGeo } = buildCompactDreadnoughtGeo();
  const fleetHulls = new THREE.InstancedMesh(hullGeo, cleanAlloyMat, nearCount);
  const fleetRads = new THREE.InstancedMesh(radGeo, radiatorMat, nearCount);
  const fleetPlumes = new THREE.InstancedMesh(plumeGeo, plumeMat, nearCount);
  fleetHulls.frustumCulled = false;
  fleetRads.frustumCulled = false;
  fleetPlumes.frustumCulled = false;
  fleetHulls.renderOrder = 1;
  fleetRads.renderOrder = 2;
  fleetPlumes.renderOrder = 3;

  const farParts: THREE.BufferGeometry[] = [];
  const fSpine = new THREE.BoxGeometry(0.24, 0.032, 0.042);
  const fProw = new THREE.CylinderGeometry(0.058, 0.062, 0.032, 8);
  const fWings = new THREE.BoxGeometry(0.10, 0.010, 0.17);
  pushPart(farParts, fSpine, 0, 0, 0);
  pushPart(farParts, fProw, 0.11, 0, 0, 0, 0, Math.PI / 2, 1.15, 0.48, 1.28);
  pushPart(farParts, fWings, -0.07, 0, 0, 0.55, 0, 0);
  pushPart(farParts, fWings, -0.07, 0, 0, -0.55, 0, 0);
  fSpine.dispose();
  fProw.dispose();
  fWings.dispose();
  const farShipGeo = mergeNonIndexedParts(farParts);

  const farHullMat = createMetalMaterial("#8fa4be", 0.80, 0.34, metalNormalTex, envMap, {
    envMapIntensity: 0.95,
  });
  const farHulls = new THREE.InstancedMesh(farShipGeo, farHullMat, farCount);
  farHulls.frustumCulled = false;
  const drivePos = new Float32Array(farCount * 3);
  const driveCol = new Float32Array(farCount * 3);

  const wallQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08, 0.24, -0.04));
  const shipEuler = new THREE.Euler(0.08, 0.24, -0.04);
  const aftOffset = new THREE.Vector3(-0.30, 0, 0).applyEuler(shipEuler);
  const farAftOffset = new THREE.Vector3(-0.15, 0, 0).applyEuler(shipEuler);
  const wallCenter = new THREE.Vector3(-0.35, 1.35, -14.8);
  const cellPos = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  const plumeDummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  const tmpAftVec = new THREE.Vector3();

  const nearBasePositions: THREE.Vector3[] = [];
  const nearBaseRots: THREE.Euler[] = [];
  const nearScales: number[] = [];
  const farBasePositions: THREE.Vector3[] = [];
  const farBaseRots: THREE.Euler[] = [];
  const farScales: number[] = [];

  const sampleEchelonPoint = (row: number, col: number, idxSeed = 0): { pos: THREE.Vector3; rot: THREE.Euler } => {
    const h1 = hashIndex(idxSeed + 17, 1);
    const h2 = hashIndex(idxSeed + 17, 2);
    const h3 = hashIndex(idxSeed + 17, 3);
    const u = (col - (cols - 1) * 0.5) / (cols * 0.5); // -1..1 across wings
    const v = (row - (rows - 1) * 0.5) / (rows * 0.5); // -1..1 dorsal/ventral
    const wingWave = Math.floor(col / 20);
    const sweptZ = -Math.abs(u) * 5.8 - (wingWave % 3) * 1.45 - Math.abs(v) * 1.8;
    const crescentCurveY = v * 2.15 + Math.sin(u * Math.PI * 0.85) * 0.42 + (h2 - 0.5) * 0.24;
    const spanX = u * 10.6 + (h1 - 0.5) * 0.28;
    const zDepth = sweptZ + (h3 - 0.5) * 0.55;
    const pos = new THREE.Vector3(spanX, crescentCurveY, zDepth).applyQuaternion(wallQuat).add(wallCenter);
    const sideBank = Math.sign(u || 1) * THREE.MathUtils.lerp(0.24, 0.54, Math.abs(u)) + (h3 - 0.5) * 0.14;
    const yawLead = -u * 0.22 + (h1 - 0.5) * 0.10;
    const pitchTrim = -v * 0.14 + (h2 - 0.5) * 0.08;
    const rot = new THREE.Euler(shipEuler.x + sideBank, shipEuler.y + yawLead, shipEuler.z + pitchTrim);
    return { pos, rot };
  };

  let nearIdx = 0;
  let farIdx = 0;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const h1 = hashIndex(idx + 17, 1);
      const h2 = hashIndex(idx + 17, 2);
      const { pos: echelonPos, rot: echelonRot } = sampleEchelonPoint(row, col, idx);
      cellPos.copy(echelonPos);

      const radDist2 =
        ((col - (cols - 1) * 0.5) / 28.0) ** 2 + ((row - (rows - 1) * 0.5) / 9.0) ** 2;

      if (nearIndexSet.has(idx) && nearIdx < nearCount) {
        const sc = Math.max(0.76, 0.98 - radDist2 * 0.20 + ((col + row) % 3) * 0.03);
        nearBasePositions.push(cellPos.clone());
        nearBaseRots.push(echelonRot);
        nearScales.push(sc);
        dummy.position.copy(cellPos);
        dummy.rotation.copy(echelonRot);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        fleetHulls.setMatrixAt(nearIdx, dummy.matrix);
        // Seeded hull alloy tint variation (gunmetal steel / warm floodlit titanium / bronze-oxide)
        const hTint = hashIndex(idx + 31, 4);
        if (hTint < 0.34) {
          tmpCol.setRGB(0.72 + h1 * 0.14, 0.78 + h1 * 0.14, 0.88 + h1 * 0.14);
        } else if (hTint < 0.72) {
          tmpCol.setRGB(0.92 + h2 * 0.16, 0.94 + h2 * 0.14, 0.98 + h2 * 0.16);
        } else {
          tmpCol.setRGB(0.96 + h1 * 0.16, 0.86 + h2 * 0.14, 0.74 + h1 * 0.12);
        }
        fleetHulls.setColorAt(nearIdx, tmpCol);
        dummy.scale.setScalar(sc * 1.015);
        dummy.updateMatrix();
        fleetRads.setMatrixAt(nearIdx, dummy.matrix);

        if (col % 4 === 1 && row % 3 === 1) {
          shipAnchors.push(cellPos.clone());
          shipAnchorNearIndices.push(nearIdx);
        }

        tmpAftVec.set(-0.30, 0, 0).applyEuler(echelonRot);
        plumeDummy.position.set(
          cellPos.x + tmpAftVec.x * sc,
          cellPos.y + tmpAftVec.y * sc,
          cellPos.z + tmpAftVec.z * sc,
        );
        plumeDummy.rotation.copy(echelonRot);
        plumeDummy.scale.setScalar(sc);
        plumeDummy.updateMatrix();
        fleetPlumes.setMatrixAt(nearIdx, plumeDummy.matrix);
        nearIdx++;
      } else if (farIdx < farCount) {
        const sc = Math.max(0.54, 0.78 - radDist2 * 0.08 + h1 * 0.08);
        farBasePositions.push(cellPos.clone());
        farBaseRots.push(echelonRot);
        farScales.push(sc);
        dummy.position.copy(cellPos);
        dummy.rotation.copy(echelonRot);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        farHulls.setMatrixAt(farIdx, dummy.matrix);
        const fTint = hashIndex(idx + 53, 5);
        tmpCol.setRGB(
          0.74 + fTint * 0.34,
          0.78 + hashIndex(idx + 71, 6) * 0.30,
          0.82 + h2 * 0.30,
        );
        farHulls.setColorAt(farIdx, tmpCol);

        tmpAftVec.set(-0.15, 0, 0).applyEuler(echelonRot);
        drivePos[3 * farIdx] = cellPos.x + tmpAftVec.x * sc;
        drivePos[3 * farIdx + 1] = cellPos.y + tmpAftVec.y * sc;
        drivePos[3 * farIdx + 2] = cellPos.z + tmpAftVec.z * sc;
        tmpCol.setHSL(0.56 + h2 * 0.04, 0.78, 0.65 + h1 * 0.18);
        driveCol[3 * farIdx] = tmpCol.r * 0.78;
        driveCol[3 * farIdx + 1] = tmpCol.g * 0.88;
        driveCol[3 * farIdx + 2] = tmpCol.b * 1.05;
        farIdx++;
      }
    }
  }
  const farBaseColors = new Float32Array(driveCol);
  fleetHulls.instanceMatrix.needsUpdate = true;
  if (fleetHulls.instanceColor) fleetHulls.instanceColor.needsUpdate = true;
  fleetRads.instanceMatrix.needsUpdate = true;
  fleetPlumes.instanceMatrix.needsUpdate = true;
  farHulls.instanceMatrix.needsUpdate = true;
  if (farHulls.instanceColor) farHulls.instanceColor.needsUpdate = true;
  fleetHulls.computeBoundingSphere();
  fleetRads.computeBoundingSphere();
  fleetPlumes.computeBoundingSphere();
  farHulls.computeBoundingSphere();
  group.add(fleetHulls, fleetRads, fleetPlumes);

  const driveGeo = new THREE.BufferGeometry();
  driveGeo.setAttribute("position", new THREE.BufferAttribute(drivePos, 3));
  driveGeo.setAttribute("color", new THREE.BufferAttribute(driveCol, 3));
  driveGeo.computeBoundingSphere();
  const farDrives = new THREE.Points(
    driveGeo,
    new THREE.PointsMaterial({
      size: driveTex ? 0.062 : 0.042,
      map: driveTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.56,
      alphaTest: 0.04,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  farDrives.frustumCulled = false;
  group.add(farHulls, farDrives);

  const sweepWaypoints: THREE.Vector3[] = [
    new THREE.Vector3(0.04, 0.34, -0.82),
    new THREE.Vector3(0.96, 0.49, -1.11),
    heroGroups[1].position.clone().add(new THREE.Vector3(-0.35, -0.25, 0.92)),
    heroGroups[0].position.clone().add(new THREE.Vector3(0.25, 0.28, 0.95)),
    heroGroups[2].position.clone().add(new THREE.Vector3(0.15, -0.20, 0.85)),
    heroGroups[3].position.clone().add(new THREE.Vector3(-0.22, 0.24, 0.85)),
    sampleEchelonPoint(9, 49).pos,
    sampleEchelonPoint(3, 24).pos,
    sampleEchelonPoint(2, 4).pos,
    sampleEchelonPoint(17, 4).pos,
    sampleEchelonPoint(17, 34).pos,
    sampleEchelonPoint(3, 48).pos,
    sampleEchelonPoint(17, 68).pos,
    sampleEchelonPoint(17, 94).pos,
    sampleEchelonPoint(2, 94).pos,
    sampleEchelonPoint(11, 50).pos,
  ];

  return {
    group,
    shipAnchors,
    shipAnchorNearIndices,
    heroGroups,
    heroPlumes,
    heroBaseTransforms,
    fleetHulls,
    fleetRads,
    fleetPlumes,
    nearBasePositions,
    nearBaseRots,
    nearScales,
    farHulls,
    farDrives,
    farBasePositions,
    farBaseRots,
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
  const fourDAura = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 24, 16),
    new THREE.MeshBasicMaterial({
      color: "#52d4f5",
      wireframe: true,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  fourDAura.scale.set(1.25, 0.52, 0.52);
  blueSpace.add(sensorMast, fourDAura);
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
  const hWing = new THREE.BoxGeometry(0.24, 0.008, 0.48);
  const vFin = new THREE.BoxGeometry(0.18, 0.24, 0.008);
  pushPart(radParts, hWing, -0.24, 0, 0, 0.56, 0, 0);
  pushPart(radParts, hWing, -0.24, 0, 0, -0.56, 0, 0);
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

  // Share the flight effects, but never mutate the registry's cached flux material.
  void assets.loadNormalizedGLB("./models/curvature_halo.glb", 1.46).then((hero) => {
    if (!hero || !ship.parent) return;
    for (const child of ship.children) child.visible = child === plume;
    hero.traverse((part) => {
      if (part instanceof THREE.Mesh && part.material.name === "flux") {
        part.material = coilMaterials[0];
      }
    });
    plume.position.x = -0.91;
    ship.add(hero);
  });

  return { ship, coilMaterials, plumeMaterial };
}
