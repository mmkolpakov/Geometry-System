/**
 * Procedural engineering CAD models for Kontur Observatory (v3.3).
 * Zero external GLTF/OBJ assets — builds multi-part spacecraft, warships, and
 * curvature vessels cleanly from brushed-metal/Kapton PBR materials and custom shaders.
 */

import * as THREE from "three";
import { WAVE_SHELL_FRAGMENT, WAVE_SHELL_VERTEX } from "./shaders";

function makeStandardMat(
  color: string,
  metalness: number,
  roughness: number,
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  doubleSide = false,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    normalMap: metalNormalTex,
    normalScale: new THREE.Vector2(0.35, 0.35),
    envMap,
    envMapIntensity: 1.25,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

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
  const whitePaint = makeStandardMat("#e2e8f0", 0.25, 0.42, metalNormalTex, envMap, true);
  const darkCarbon = makeStandardMat("#1e242d", 0.55, 0.52, metalNormalTex, envMap);
  const goldKapton = makeStandardMat("#d9a441", 0.85, 0.26, metalNormalTex, envMap);
  const strutAlloy = makeStandardMat("#9aa8b8", 0.8, 0.3, metalNormalTex, envMap);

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

  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const start = new THREE.Vector3(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.032);
    const end = new THREE.Vector3(Math.cos(a) * 0.025, Math.sin(a) * 0.025, 0.142);
    const dir = end.clone().sub(start);
    const strut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, dir.length(), 6),
      strutAlloy,
    );
    strut.position.copy(start).addScaledVector(dir, 0.5);
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    root.add(strut);
  }

  // Decagonal electronics bus + bay trim + Golden Record plaque on +X bay
  const bus = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10),
    darkCarbon,
  );
  bus.rotation.x = Math.PI / 2;
  bus.position.z = -0.055;
  root.add(bus);

  const goldenRecord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.008, 20),
    goldKapton,
  );
  goldenRecord.rotation.z = Math.PI / 2;
  goldenRecord.position.set(0.113, 0, -0.055);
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

  // Twin V-angled PRA/PWS whip antennas
  for (const side of [-1, 1]) {
    const whip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0022, 0.0035, 0.42, 5),
      strutAlloy,
    );
    whip.position.set(side * 0.14, -0.17, -0.08);
    whip.rotation.z = side * 0.72;
    whip.rotation.x = -0.25;
    root.add(whip);
  }

  // Subtle golden locator halo for solar-overview readability
  const locator = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.35, 36),
    new THREE.MeshBasicMaterial({
      color: "#e3b469",
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    }),
  );
  root.add(locator);

  if (tagBodyId) {
    root.userData = { bodyId: tagBodyId };
    root.traverse((obj) => {
      obj.userData = { bodyId: tagBodyId };
    });
  }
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
  const whitePaint = makeStandardMat("#e5ecf4", 0.28, 0.4, metalNormalTex, envMap, true);
  const goldKapton = makeStandardMat("#dfb04b", 0.86, 0.24, metalNormalTex, envMap);
  const darkCarbon = makeStandardMat("#202630", 0.58, 0.5, metalNormalTex, envMap);
  const alloy = makeStandardMat("#9fb0c4", 0.82, 0.28, metalNormalTex, envMap);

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

  // LORRI long-range telescope tube
  const lorri = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.12, 12), alloy);
  lorri.position.set(-0.08, 0.09, -0.05);
  lorri.rotation.z = 0.55;
  root.add(lorri);

  const locator = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.31, 32),
    new THREE.MeshBasicMaterial({
      color: "#6ec4db",
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    }),
  );
  root.add(locator);

  if (tagBodyId) {
    root.userData = { bodyId: tagBodyId };
    root.traverse((obj) => {
      obj.userData = { bodyId: tagBodyId };
    });
  }
  return root;
}

/**
 * The Dark Forest Doomsday-Battle Solar System Fleet:
 *  - Detailed foreground/midrange Hero Dreadnought ("Natural Selection" / "Blue Space" class)
 *    with armor spine ribs, railgun prow, centrifugal habitation torus + spokes, radiator wings, and fusion bell plume
 *  - 180 distant batched warship silhouettes + centrifugal rings + stern fusion-torch plumes distributed in 3D perspective depth
 */
export function buildDoomsdayFleet(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
): THREE.Group {
  const group = new THREE.Group();
  const hullMat = makeStandardMat("#899db5", 0.78, 0.32, metalNormalTex, envMap);
  const darkArmor = makeStandardMat("#293444", 0.7, 0.42, metalNormalTex, envMap);
  const radiatorMat = makeStandardMat("#3f4e63", 0.55, 0.48, metalNormalTex, envMap, true);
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

  // 1) Hero Mid-Distance Dreadnought oriented heading slightly forward-left in background
  const hero = new THREE.Group();
  hero.position.set(1.85, 0.58, -3.95);
  hero.rotation.set(0.08, 0.24, -0.04);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 1.15, 12), hullMat);
  spine.rotation.z = Math.PI / 2;
  hero.add(spine);

  const prow = new THREE.Mesh(new THREE.ConeGeometry(0.078, 0.32, 10), darkArmor);
  prow.rotation.z = -Math.PI / 2;
  prow.position.x = 0.72;
  hero.add(prow);

  // Armored structural hull ribs
  for (const rx of [-0.36, -0.1, 0.24, 0.46]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.014, 8, 20), darkArmor);
    rib.rotation.y = Math.PI / 2;
    rib.position.x = rx;
    hero.add(rib);
  }

  // Centrifugal habitation torus + 4 spokes
  const habRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 10, 28), hullMat);
  habRing.rotation.y = Math.PI / 2;
  habRing.position.x = 0.06;
  hero.add(habRing);
  for (let s = 0; s < 4; s++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.42, 6), darkArmor);
    spoke.position.x = 0.06;
    spoke.rotation.x = (s * Math.PI) / 4;
    hero.add(spoke);
  }

  // Aft heat-rejection radiator fins + recessed magnetic fusion bell + glowing torch plume
  for (const sgn of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.008, 0.38), radiatorMat);
    wing.position.set(-0.34, 0, sgn * 0.22);
    wing.rotation.x = sgn * 0.18;
    hero.add(wing);
  }
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.125, 0.16, 12, 1, true), darkArmor);
  bell.rotation.z = Math.PI / 2;
  bell.position.x = -0.62;
  hero.add(bell);

  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.56, 16, 1, true), plumeMat);
  plume.rotation.z = Math.PI / 2;
  plume.position.x = -0.94;
  hero.add(plume);
  group.add(hero);

  // 2) 180 Distant Batched Fleet Warships arranged in genuine 3D perspective formation
  const count = 180;
  const hullGeo = new THREE.CylinderGeometry(0.016, 0.024, 0.24, 8);
  hullGeo.rotateZ(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.038, 0.005, 6, 14);
  ringGeo.rotateY(Math.PI / 2);
  const torchGeo = new THREE.ConeGeometry(0.018, 0.11, 8);
  torchGeo.rotateZ(Math.PI / 2);

  const fleetHulls = new THREE.InstancedMesh(hullGeo, hullMat, count);
  const fleetRings = new THREE.InstancedMesh(ringGeo, darkArmor, count);
  const fleetTorches = new THREE.InstancedMesh(
    torchGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.75, 1.38, 1.95),
      transparent: true,
      opacity: 0.78,
    }),
    count,
  );

  const dummy = new THREE.Object3D();
  const torchDummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    // 3D wedge converging slightly into deep background near Jupiter's limb
    const layer = Math.floor(i / 60); // 0, 1, 2
    const idx = i % 60;
    const col = idx % 10;
    const row = Math.floor(idx / 10);
    const h1 = ((i * 2654435761) >>> 0) / 4294967296;
    const h2 = ((i * 2246822519) >>> 0) / 4294967296;

    const depthFactor = 1 + layer * 0.45;
    const sx = 0.45 + col * 0.52 * depthFactor + (h1 - 0.5) * 0.35;
    const sy = -0.35 + row * 0.38 * depthFactor + (h2 - 0.5) * 0.24 + layer * 0.12;
    const sz = -6.2 - layer * 2.8 - (col % 3) * 0.48 - h1 * 0.6;
    const sc = (0.72 + (i % 4) * 0.14) / (1 + layer * 0.22);

    dummy.position.set(sx, sy, sz);
    dummy.rotation.set(0.04, 0.22, -0.03);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    fleetHulls.setMatrixAt(i, dummy.matrix);
    fleetRings.setMatrixAt(i, dummy.matrix);

    // Exhaust plume anchored cleanly behind each hull stern (-X in hull frame)
    torchDummy.position.set(sx - 0.15 * sc, sy - 0.005 * sc, sz + 0.035 * sc);
    torchDummy.rotation.set(0.04, 0.22, -0.03);
    torchDummy.scale.setScalar(sc);
    torchDummy.updateMatrix();
    fleetTorches.setMatrixAt(i, torchDummy.matrix);
  }
  fleetHulls.instanceMatrix.needsUpdate = true;
  fleetRings.instanceMatrix.needsUpdate = true;
  fleetTorches.instanceMatrix.needsUpdate = true;
  group.add(fleetHulls, fleetRings, fleetTorches);

  return group;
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
  const titanium = makeStandardMat("#dce4f0", 0.84, 0.22, metalNormalTex, envMap);
  const darkSpine = makeStandardMat("#2b3646", 0.72, 0.36, metalNormalTex, envMap);
  const radiator = makeStandardMat("#4e5e75", 0.6, 0.4, metalNormalTex, envMap, true);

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

  // Recessed engine nozzle + smoothly blended Fresnel exhaust plume (seated directly in bell!)
  const nozzle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.072, 0.09, 16, 1, true),
    darkSpine,
  );
  nozzle.rotation.z = Math.PI / 2;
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
    new THREE.ConeGeometry(0.068, 0.34, 18, 1, true),
    plumeMaterial,
  );
  // Tip at aft end (-0.64), wide mouth seated inside engine bell (-0.47)
  plume.rotation.z = Math.PI / 2;
  plume.position.x = -0.63;
  ship.add(plume);

  return { ship, coilMaterials, plumeMaterial };
}
