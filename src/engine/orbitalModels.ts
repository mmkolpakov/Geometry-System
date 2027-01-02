import * as THREE from "three";
import { buildCadAssembly, CAD_GEOMETRY as CAD, type CadAssemblyOptions } from "./cadAssemblyInterpreter";
import { createMetalMaterial, mergeParts, pushPart, tagObjectTree as tagTree } from "./modelUtils";
import { PALETTE } from "./palette";

function assembly(
  name: string,
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
  accentHex?: string,
): THREE.Group {
  const options: CadAssemblyOptions = { metalNormalTex, envMap };
  if (tagId !== undefined) options.tagId = tagId;
  if (accentHex !== undefined) options.accentHex = accentHex;
  const root = buildCadAssembly(name, options);
  if (tagId) tagTree(root, tagId);
  return root;
}

function instrumentHead(radius: number, normal: THREE.Texture | null, env: THREE.Texture | null): THREE.Group {
  const alloy: THREE.BufferGeometry[] = [];
  const mli: THREE.BufferGeometry[] = [];
  const profile = Array.from({ length: 9 }, (_, index) => new THREE.Vector2(index / 8, 0.32 * (index / 8) ** 2));
  alloy.push(CAD.lathe(profile, 24).rotateX(Math.PI / 2));
  alloy.push(CAD.torus(1, 0.032, 5, 24).translate(0, 0, 0.32));
  for (let index = 0; index < 3; index++) {
    const angle = index * Math.PI * 2 / 3;
    const base = new THREE.Vector3(0.88 * Math.cos(angle), 0.88 * Math.sin(angle), 0.25);
    const leg = new THREE.Vector3(0, 0, 0.78).sub(base);
    const strut = CAD.cylinder(0.022, 0.022, leg.length(), 5);
    strut.translate(0, leg.length() / 2, 0);
    strut.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), leg.normalize()));
    alloy.push(strut.translate(base.x, base.y, base.z));
  }
  mli.push(CAD.cylinder(0.09, 0.16, 0.21, 10).rotateX(Math.PI / 2).translate(0, 0, 0.78));
  mli.push(CAD.cylinder(0.48, 0.52, 0.48, 10).rotateX(Math.PI / 2).translate(0, 0, -0.21));
  for (const x of [-0.048, 0.048]) alloy.push(CAD.cylinder(0.022, 0.033, 3.6, 6).translate(x, 1.8, -0.22));
  for (const y of [2.45, 3.6]) mli.push(CAD.box(0.21, 0.27, 0.2).translate(0, y, -0.22));
  const head = new THREE.Group();
  head.scale.setScalar(radius);
  head.add(
    new THREE.Mesh(mergeParts(alloy), createMetalMaterial("#e7edf2", 0.52, 0.26, normal, env, { doubleSide: true })),
    new THREE.Mesh(mergeParts(mli), createMetalMaterial("#efad3d", 0.83, 0.23, normal, env)),
  );
  return head;
}

export function buildISSStation(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("iss", metalNormalTex, envMap, tagId);
}

export function buildTiangongStation(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("tiangong", metalNormalTex, envMap, tagId);
}

export function buildGlonassConstellation(
  count: number,
  normal: THREE.Texture | null,
  env: THREE.Texture | null,
): THREE.InstancedMesh {
  const source = buildCadAssembly("glonass", { metalNormalTex: normal, envMap: env });
  const sourceMeshes = source.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  const sourceMesh = sourceMeshes[0];
  if (!sourceMesh) throw new Error("GLONASS CAD source has no mesh");
  const geometry = sourceMesh.geometry.clone();
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere && geometry.boundingSphere.radius > 0.012) {
    geometry.scale(0.009 / geometry.boundingSphere.radius, 0.009 / geometry.boundingSphere.radius, 0.009 / geometry.boundingSphere.radius);
  }
  const materials = [
    createMetalMaterial("#dce4ef", 0.88, 0.22, normal, env),
    createMetalMaterial("#d69a42", 0.78, 0.32, normal, env),
    createMetalMaterial("#28528a", 0.56, 0.24, normal, env),
  ];
  geometry.clearGroups();
  const groupCounts = [2196, 432, 216];
  let offset = 0;
  groupCounts.forEach((count, index) => {
    geometry.addGroup(offset, count, index);
    offset += count;
  });
  sourceMesh.geometry.dispose();
  const mesh = new THREE.InstancedMesh(geometry, materials, count);
  mesh.frustumCulled = false;
  return mesh;
}

export function buildArktikaSatellite(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("arktika", metalNormalTex, envMap, tagId);
}

export function buildJWSTObservatory(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("jwst", metalNormalTex, envMap, tagId);
}

export function buildStarmanRoadster(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("starman-roadster", metalNormalTex, envMap, tagId);
}

export function buildEuropaClipper(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("europa-clipper", metalNormalTex, envMap, tagId);
}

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

  const tetherGeo = CAD.box(len, 0.00042 * s, 0.00072 * s);
  const spreaderGeo = CAD.box(0.0014 * s, 0.0018 * s, 0.0062 * s);
  const counterCable = CAD.cylinder(0.00055 * s, 0.00055 * s, counterLen, 6);
  const pontoon = CAD.box(0.003 * s, 0.019 * s, 0.004 * s);
  const harborDeckGeo = CAD.cylinder(0.007 * s, 0.009 * s, 0.0025 * s, 8);
  const harborCollarGeo = CAD.torus(0.007 * s, 0.0014 * s, 8, 16);
  const harborPylonGeo = CAD.cylinder(0.0014 * s, 0.0028 * s, 0.011 * s, 6);
  const harborBeaconGeo = CAD.torus(0.0085 * s, 0.0008 * s, 6, 16);

  // Compact GEO Counterweight Dock anchor + multi-fin counterweight ballast assembly
  const geoHubGeo = CAD.torus(0.011 * s, 0.0020 * s, 8, 20).rotateY(Math.PI / 2);
  const geoBallastGeo = CAD.cylinder(0.0052 * s, 0.0072 * s, 0.013 * s, 10);
  const ballastFinGeo = CAD.box(0.0014 * s, 0.018 * s, 0.010 * s);
  const podGeo = mergeParts([
    CAD.cylinder(0.0036 * s, 0.0046 * s, 0.011 * s, 12).rotateZ(-Math.PI / 2),
    CAD.torus(0.0044 * s, 0.0007 * s, 6, 14).rotateY(Math.PI / 2).translate(0.0038 * s, 0, 0),
    CAD.torus(0.0048 * s, 0.0007 * s, 6, 14).rotateY(Math.PI / 2).translate(-0.0038 * s, 0, 0),
  ]);
  const podWinGeo = CAD.torus(0.0043 * s, 0.00055 * s, 6, 16).rotateY(Math.PI / 2);
  const pulseGeo = CAD.torus(0.0034 * s, 0.00055 * s, 5, 12).rotateY(Math.PI / 2);
  const jawGeo = mergeParts([
    CAD.box(0.016 * s, 0.0016 * s, 0.002 * s),
    ...[-1, 1].map(side => CAD.cylinder(0.002 * s, 0.002 * s, 0.005 * s, 10)
      .rotateX(Math.PI / 2).translate(side * 0.007 * s, -0.002 * s, 0)),
  ]);
  const collector = CAD.cylinder(0.007 * s, 0.009 * s, 0.0025 * s, 12).rotateZ(-Math.PI / 2);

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
    const rotor = new THREE.Group();
    rotor.add(pulse);
    arm.add(climber, mount, rotor);
    arms.push({ mount, fallback, climber, jaws, pulse, rotors: [rotor] });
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
    new THREE.Mesh(mergeParts(ribbonParts), carbonRibbon),
    new THREE.Mesh(mergeParts(structParts), titaniumMat),
    new THREE.Mesh(mergeParts(goldParts), anchorGold),
    new THREE.Mesh(mergeParts(glowParts), stationGlowMat),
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

export function buildBunkerCity(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
  accentHex = "#ffcf78",
): THREE.Group {
  const root = new THREE.Group();
  const spinner = new THREE.Group();
  spinner.name = "bunker_oneill_root";
  spinner.add(assembly("bunker-city", metalNormalTex, envMap, tagId, accentHex));
  root.add(spinner);
  root.userData.spinner = spinner;
  tagTree(root, tagId);
  return root;
}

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
  const hubGeo = CAD.cylinder(0.056, 0.062, 0.19, 10);
  const collarRing = CAD.torus(0.078, 0.01, 8, 20);
  const radWing = CAD.box(0.32, 0.005, 0.085);
  pushPart(coreParts, hubGeo, 0, 0, 0, Math.PI / 2, 0, 0);
  pushPart(coreParts, collarRing, 0, 0, -0.07);
  pushPart(coreParts, collarRing, 0, 0, 0.07);
  pushPart(coreParts, radWing, 0, 0, -0.075);
  pushPart(coreParts, radWing, 0, 0, -0.075, 0, 0, Math.PI / 2);
  const head = instrumentHead(0.041, metalNormalTex, envMap);
  head.position.set(0, 0, 0.11);
  g.add(head);
  hubGeo.dispose();
  collarRing.dispose();
  radWing.dispose();
  g.add(new THREE.Mesh(mergeParts(coreParts), denseCore));

  const goldParts: THREE.BufferGeometry[] = [];
  const torusGeo = CAD.torus(0.145, 0.013, 10, 32);
  for (const zOff of [-0.055, 0.055]) {
    pushPart(goldParts, torusGeo, 0, 0, zOff);
  }
  torusGeo.dispose();
  g.add(new THREE.Mesh(mergeParts(goldParts), gold));

  const rotor = new THREE.Group();
  g.userData.rotor = rotor;
  g.add(rotor);

  const rotorArmParts: THREE.BufferGeometry[] = [];
  const strutGeo = CAD.cylinder(0.0085, 0.0085, 0.50, 8);
  const crossBrace = CAD.cylinder(0.005, 0.005, 0.045, 6);
  for (const offsetX of [-0.016, 0.016]) {
    pushPart(rotorArmParts, strutGeo, offsetX, 0, 0);
  }
  for (const cy of [-0.14, -0.06, 0.06, 0.14]) {
    pushPart(rotorArmParts, crossBrace, 0, cy, 0, 0, 0, Math.PI / 2);
  }
  strutGeo.dispose();
  crossBrace.dispose();
  rotor.add(new THREE.Mesh(mergeParts(rotorArmParts), hull));

  const massParts: THREE.BufferGeometry[] = [];
  const drumGeo = CAD.cylinder(0.044, 0.044, 0.105, 16);
  const capRing = CAD.torus(0.046, 0.007, 8, 18);
  for (const sy of [-0.25, 0.25]) {
    pushPart(massParts, drumGeo, 0, sy, 0, 0, 0, Math.PI / 2);
    pushPart(massParts, capRing, -0.045, sy, 0, 0, Math.PI / 2, 0);
    pushPart(massParts, capRing, 0.045, sy, 0, 0, Math.PI / 2, 0);
  }
  drumGeo.dispose();
  capRing.dispose();
  rotor.add(new THREE.Mesh(mergeParts(massParts), denseCore));

  const waveRing = new THREE.Mesh(
    CAD.torus(0.28, 0.0032, 8, 48),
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

export function buildPlutoVaultBeacon(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("pluto-vault", metalNormalTex, envMap, tagId);
}

export function buildStaircaseProbe(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("staircase-probe", metalNormalTex, envMap, tagId);
}

export function buildGravityBlueSpaceFallback(
  metalNormalTex: THREE.Texture | null,
  envMap: THREE.Texture | null,
  tagId?: string,
): THREE.Group {
  return assembly("gravity-blue-space", metalNormalTex, envMap, tagId);
}

export { PALETTE };
