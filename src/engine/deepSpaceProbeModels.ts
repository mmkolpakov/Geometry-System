/**
 * Lightweight procedural fallback builders for interstellar deep-space probes
 * (Voyager 1/2 and New Horizons) used by SolarSatellitesController until GLBs load.
 * Separated from spacecraftModels.ts so Act 01 startup never pulls in the Doomsday Fleet.
 */

import * as THREE from "three";
import { createMetalMaterial, tagObjectTree } from "./modelUtils";
import { PALETTE } from "./palette";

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
