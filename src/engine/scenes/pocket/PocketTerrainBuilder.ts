import * as THREE from "three";
import type { EngineContext } from "../../types";
import rawPocket647Layout from "../../../data/layouts/pocket-647.v1.json";
import type { Pocket647LayoutV1 } from "../../../data/layoutHash";
import { createRegisteredShaderMaterial, createRadialPsfPointsMaterial } from "../../shaders/materialRegistry";
import "../../shaders/pocketUniverse";

export function createPocketShaderMaterial(id: string, config: THREE.ShaderMaterialParameters): THREE.ShaderMaterial {
  const { vertexShader: _vertexShader, fragmentShader: _fragmentShader, uniforms, ...params } = config;
  return createRegisteredShaderMaterial(id, uniforms, params);
}

export const POCKET647_LAYOUT = rawPocket647Layout as Pocket647LayoutV1;


/** Exact terrain height matching scripts/build-pocket647-blender.py in Three.js Y-up (y_b = -z_t). */
export function islandGroundY(x: number, z: number): number {
  const yb = -z;
  let hill =
    0.11 * Math.exp(-((x + 0.52) ** 2 + (yb - 0.52) ** 2) / 0.65) +
    0.06 * Math.exp(-((x - 0.62) ** 2 + (yb - 0.48) ** 2) / 0.55);
  const yardFlat = Math.exp(-((x + 0.45) ** 2 + (yb - 0.22) ** 2) / 0.22);
  const gateFlat = Math.exp(-(x ** 2 + (yb - 0.65) ** 2) / 0.18);
  let h = hill * (1.0 - 0.75 * yardFlat) * (1.0 - 0.85 * gateFlat);
  const brookCx = 0.18 * Math.sin(yb * 2.1 + 0.4) - 0.06;
  const distB = Math.abs(x - brookCx);
  if (distB < 0.2) {
    const t = distB / 0.2;
    h -= 0.082 * (1.0 - t * t);
  }
  const edge = Math.max(Math.abs(x), Math.abs(yb));
  if (edge > 1.05) {
    h -= (edge - 1.05) * 0.22;
  }
  return h;
}

export function pastoralTerrainY(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const blend = Math.min(1, Math.max(0, (r - 1.18) / (3.8 - 1.18)));
  const smoothBlend = blend * blend * (3 - 2 * blend);
  const baseH = islandGroundY(
    Math.max(-1.24, Math.min(1.24, x)),
    Math.max(-1.24, Math.min(1.24, z)),
  );
  const rolling =
    Math.sin(x * 0.24 + 0.5) * Math.cos(z * 0.21 - 0.3) * 0.28 +
    Math.sin(x * 0.10 - z * 0.13 + 1.4) * 0.42 +
    Math.max(0, (r - 12.0) * 0.022);
  const behindGateDip = Math.exp(-((x * 0.24) ** 2 + Math.max(0, -z - 0.4) ** 2 * 0.02));
  return baseH * (1 - smoothBlend) + (rolling * (1 - 0.60 * behindGateDip) - 0.03) * smoothBlend;
}

/** Integer-harmonic distant valley ridge heights (C^infinity periodic across +-pi azimuth). */
export function evaluatePastoralRidgeHeights(angleRad: number): {
  farHeight: number;
  nearHeight: number;
} {
  // Canonicalize the shared endpoint before evaluating floating-point sine.
  if (angleRad === -Math.PI) angleRad = Math.PI;
  const ridgeNoiseA =
    0.5 + 0.5 * Math.sin(angleRad * 3.0 + Math.sin(angleRad * 2.0) * 1.4);
  const ridgeNoiseB =
    0.5 + 0.5 * Math.sin(angleRad * 5.0 + 1.4 + Math.sin(angleRad * 3.0) * 1.1);
  return {
    farHeight: 0.048 + ridgeNoiseA * 0.064,
    nearHeight: 0.024 + ridgeNoiseB * 0.038,
  };
}

// Cross-toolchain SSOT loaded from `src/data/layouts/pocket-647.v1.json` (Blender Z-up -> Three.js Y-up: z = -y_b)
const OAK_TREES: readonly [number, number, number, number][] = POCKET647_LAYOUT.oaks.map(
  (o) => [o.x, o.y, o.height, o.variant] as const,
);

function createOakLeafSprayTexture(): THREE.Texture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([63, 82, 43, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return fallback;
  }
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext("2d");
  if (!c) {
    const data = new Uint8Array([63, 82, 43, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return fallback;
  }
  c.clearRect(0, 0, size, size);

  let s = 647901;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  c.scale(size / 256, size / 256);
  // Fine branching woody twigs radiating from the base of the sprig
  c.lineCap = "round";
  c.strokeStyle = "rgba(68, 52, 34, 0.92)";
  const twigs = [
    [128, 224, 128, 68],
    [128, 198, 68, 128],
    [128, 194, 188, 124],
    [128, 152, 62, 76],
    [128, 148, 194, 72],
    [128, 112, 92, 46],
    [128, 110, 164, 48],
  ];
  for (const [x0, y0, x1, y1] of twigs) {
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo((x0 + x1) * 0.5 + (rand() - 0.5) * 14, (y0 + y1) * 0.5, x1, y1);
    c.stroke();
  }

  // Paint 68 overlapping botanical lobed oak/orchard leaves for crisp silhouette & depth
  const drawLeaf = (cx: number, cy: number, ang: number, len: number, wid: number, lightBoost: number) => {
    c.save();
    c.translate(cx, cy);
    c.rotate(ang);
    const hue = 76 + rand() * 28;
    const sat = 34 + rand() * 18;
    const baseL = 13 + lightBoost * 10 + rand() * 5;
    const grad = c.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, `hsl(${hue - 4}, ${sat}%, ${Math.max(14, baseL - 7)}%)`);
    grad.addColorStop(0.55, `hsl(${hue}, ${sat + 4}%, ${baseL + 4}%)`);
    grad.addColorStop(1, `hsl(${hue - 12}, ${sat + 12}%, ${Math.min(44, baseL + 11)}%)`);
    c.fillStyle = grad;

    // Lobed deciduous leaf silhouette (smooth natural serrations)
    c.beginPath();
    c.moveTo(0, 0);
    for (let i = 1; i <= 24; i++) {
      const t = i <= 12 ? i / 12 : (24 - i) / 12;
      const lobe = i % 2 === 0 ? 0.67 : 0.96;
      c.lineTo(len * t, (i <= 12 ? -wid : wid) * Math.sin(Math.PI * t) * lobe);
    }
    c.closePath();
    c.fill();

    // Subtle midrib vein
    c.strokeStyle = `hsla(${hue + 8}, ${sat}%, ${Math.min(72, baseL + 18)}%, 0.42)`;
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(len * 0.08, 0);
    c.lineTo(len * 0.86, 0);
    c.stroke();
    c.restore();
  };

  for (let i = 0; i < 68; i++) {
    const r = Math.sqrt(rand()) * 72;
    const th = rand() * Math.PI * 2;
    const cx = 128 + Math.cos(th) * r * 0.96;
    const cy = 124 + Math.sin(th) * r * 0.94;
    const outAng = Math.atan2(cy - 134, cx - 128) + (rand() - 0.5) * 1.15;
    const len = 30 + rand() * 24;
    const wid = len * (0.34 + rand() * 0.14);
    drawLeaf(cx, cy, outAng, len, wid, r / 72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildLeafClusterGeometry(radius: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const tilts = [0.24, -0.22, 0.18];
  let vBase = 0;

  for (let k = 0; k < angles.length; k++) {
    const ca = Math.cos(angles[k]);
    const sa = Math.sin(angles[k]);
    const ct = Math.cos(tilts[k]);
    const st = Math.sin(tilts[k]);
    const corners: [number, number][] = [
      [-radius, -radius],
      [radius, -radius],
      [radius, radius],
      [-radius, radius],
    ];
    for (const [lx, ly] of corners) {
      // Tilt slightly around local X so top-down cameras never see edge-on paper strips
      const ry = ly * ct;
      const rz = ly * st;
      const wx = lx * ca - rz * sa;
      const wz = lx * sa + rz * ca;
      positions.push(wx, ry, wz);
    }
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
    vBase += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildRollingHillsSkirtGeometry(): THREE.BufferGeometry {
  const radSegs = 40;
  const angSegs = 96;
  // Overlap the central 1.22 half-width mesh under its edge, then lift the
  // skirt smoothly to the shared height so axes have no hole or z-fighting seam.
  const rInner = 1.16;
  const rOuter = 38.0;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= radSegs; ir++) {
    const t = ir / radSegs;
    const r = rInner + (rOuter - rInner) * Math.pow(t, 2.35);
    for (let ia = 0; ia <= angSegs; ia++) {
      const a = (ia / angSegs) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // Keep the overlap below the central mesh and reach the hill height at its edge.
      const overlap = THREE.MathUtils.clamp((1.22 - r) / (1.22 - rInner), 0, 1);
      const y = pastoralTerrainY(x, z) - overlap * 0.025;
      positions.push(x, y, z);
    }
  }

  const stride = angSegs + 1;
  for (let ir = 0; ir < radSegs; ir++) {
    for (let ia = 0; ia < angSegs; ia++) {
      const a = ir * stride + ia;
      const b = a + stride;
      // Upward-facing (+Y) normals in Three.js XZ plane
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCrossBladeGeometry(height: number, width: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  // Soft 3-blade arching organic meadow tuft (replaces wide boxy paper crosses with fine tapered blades)
  for (let b = 0; b < 3; b++) {
    const base = positions.length / 3;
    const ang = (b / 3) * Math.PI * 2 + 0.35;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const tx = -sa;
    const tz = ca;
    const hScale = 0.86 + (b % 2) * 0.22;
    const bh = height * hScale;
    const steps: readonly [number, number, number][] = [
      [0.0, 0.0, 1.0],
      [0.36, 0.045, 0.72],
      [0.72, 0.155, 0.36],
    ];
    for (const [rise, arch, taper] of steps) {
      const cx = ca * bh * arch;
      const cz = sa * bh * arch;
      const hw = width * taper * 0.5;
      positions.push(cx - tx * hw, bh * rise, cz - tz * hw);
      positions.push(cx + tx * hw, bh * rise, cz + tz * hw);
    }
    positions.push(ca * bh * 0.30, bh * 0.98, sa * bh * 0.30);
    for (const i of [base, base + 2]) indices.push(i, i + 1, i + 3, i, i + 3, i + 2);
    indices.push(base + 4, base + 5, base + 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildPastoralValley(
  ctx: EngineContext,
  group: THREE.Group,
  pastoralWorldGroup: THREE.Group,
  sunDirVec: THREE.Vector3,
) {
  // 2. Enclosed 1 km² Pastoral World Enclosure (Sky Vault + Seamless Rolling Hills — portal3d only)
  const skyVaultMat = createPocketShaderMaterial("pocket.skyVault", {
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDirVec.clone() },
      uRecollapse: { value: 1.0 },
      uReturnerPulse: { value: 0.0 },
      uAtmoTransLut: { value: ctx.assets.atmoLuts.transmittanceTex },
      uAtmoMsLut: { value: ctx.assets.atmoLuts.multiScatterTex },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyVault = new THREE.Mesh(new THREE.SphereGeometry(48, 44, 24), skyVaultMat);
  pastoralWorldGroup.add(skyVault);

  const hillsMat = createPocketShaderMaterial("pocket.hills", {
    uniforms: {
      uSunDir: { value: sunDirVec.clone() },
      uFogColor: { value: new THREE.Color("#8c5236") },
      uFogDensity: { value: 0.011 },
      uRecollapse: { value: 1.0 },
      uTime: { value: 0 },
      uAtmoTransLut: { value: ctx.assets.atmoLuts.transmittanceTex },
      uAtmoMsLut: { value: ctx.assets.atmoLuts.multiScatterTex },
    },
    side: THREE.DoubleSide,
    fog: false,
  });
  const hillsSkirt = new THREE.Mesh(buildRollingHillsSkirtGeometry(), hillsMat);
  pastoralWorldGroup.add(hillsSkirt);
  group.add(pastoralWorldGroup);
  return {
    skyVaultMat, hillsMat,
  };
}

export function buildPocketTerrain(
  ctx: EngineContext,
  sanctuaryGroup: THREE.Group,
  sanctuaryGodRaysGroup: THREE.Group,
  sunDirVec: THREE.Vector3,
) {
  // Winding animated GLSL brook surface ribbon with smooth 72-step banks
  const brookPts: number[] = [];
  const brookUvs: number[] = [];
  const brookSegs = 72;
  const hw = 0.132;
  for (let i = 0; i < brookSegs; i++) {
    const t0 = i / brookSegs;
    const t1 = (i + 1) / brookSegs;
    const z0 = -1.04 + 2.08 * t0;
    const z1 = -1.04 + 2.08 * t1;
    const x0 = 0.18 * Math.sin(-z0 * 2.1 + 0.4) - 0.06;
    const x1 = 0.18 * Math.sin(-z1 * 2.1 + 0.4) - 0.06;
    const y = -0.026;
    brookPts.push(
      x0 - hw, y, z0, x0 + hw, y, z0, x1 + hw, y, z1,
      x0 - hw, y, z0, x1 + hw, y, z1, x1 - hw, y, z1,
    );
    brookUvs.push(
      0, t0, 1, t0, 1, t1,
      0, t0, 1, t1, 0, t1,
    );
  }
  const brookGeo = new THREE.BufferGeometry();
  brookGeo.setAttribute("position", new THREE.Float32BufferAttribute(brookPts, 3));
  brookGeo.setAttribute("uv", new THREE.Float32BufferAttribute(brookUvs, 2));
  brookGeo.computeVertexNormals();
  const brookMat = createPocketShaderMaterial("pocket.brook", {
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDirVec.clone() },
      uPortalPos: { value: new THREE.Vector3(0, 0.34, -0.64) },
      uAtmoTransLut: { value: ctx.assets.atmoLuts.transmittanceTex },
      uAtmoMsLut: { value: ctx.assets.atmoLuts.multiScatterTex },
    },
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const brookMesh = new THREE.Mesh(brookGeo, brookMat);
  brookMesh.name = "pocket-brook-water";
  brookMesh.renderOrder = 1;
  sanctuaryGroup.add(brookMesh);

  // Sun-aligned crepuscular golden-hour shafts filtering past the oak canopy (gated off in eco & SwiftShader CI)
  const godRaysMat = createPocketShaderMaterial("pocket.godRays", {
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDirVec.clone() },
      uStrength: { value: 0.095 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const rayGeo = new THREE.PlaneGeometry(0.48, 1.85);
  for (const [rx, ry, rz, rotY] of [
    [-0.42, 0.62, -0.18, 0.28],
    [0.34, 0.68, -0.12, -0.22],
    [-0.08, 0.64, 0.24, 0.08],
  ] as const) {
    const shaft = new THREE.Mesh(rayGeo, godRaysMat);
    shaft.position.set(rx, ry, rz);
    shaft.rotation.set(0.18, rotY, -0.34);
    shaft.renderOrder = 4;
    sanctuaryGodRaysGroup.add(shaft);
  }
  sanctuaryGodRaysGroup.visible = !ctx.isSoftwareRenderer;
  sanctuaryGroup.add(sanctuaryGodRaysGroup);

  // 4. Live GTA-6 GPU Wind-Swaying Wheat Field & Meadow Grass Tufts (0 KB GLB cost!)
  const floraMat = createPocketShaderMaterial("pocket.flora", {
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: sunDirVec.clone() },
    },
    side: THREE.DoubleSide,
  });

  const wheatCount = ctx.isSoftwareRenderer ? 420 : 1150;
  const wheatGeo = buildCrossBladeGeometry(0.092, 0.0075);
  const wheatInstanced = new THREE.InstancedMesh(wheatGeo, floraMat, wheatCount);
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  let seed = 647101;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < wheatCount; i++) {
    // Exact wheat field bounds in Three.js Y-up (Blender yb in [-0.82,-0.18] => z in [0.18,0.82])
    const wx = 0.28 + nextRand() * 0.64;
    const wz = 0.19 + nextRand() * 0.62;
    const wy = islandGroundY(wx, wz) - 0.008;
    dummy.position.set(wx, wy, wz);
    dummy.rotation.set(
      (nextRand() - 0.5) * 0.16,
      nextRand() * Math.PI * 2,
      (nextRand() - 0.5) * 0.16,
    );
    const s = 0.78 + nextRand() * 0.48;
    dummy.scale.set(s, s * (0.85 + nextRand() * 0.35), s);
    dummy.updateMatrix();
    wheatInstanced.setMatrixAt(i, dummy.matrix);
    tmpCol.setHSL(0.095 + nextRand() * 0.024, 0.72, 0.30 + nextRand() * 0.12);
    wheatInstanced.setColorAt(i, tmpCol);
  }
  wheatInstanced.instanceMatrix.needsUpdate = true;
  if (wheatInstanced.instanceColor) wheatInstanced.instanceColor.needsUpdate = true;
  sanctuaryGroup.add(wheatInstanced);

  const grassCount = ctx.isSoftwareRenderer ? 1480 : 4800;
  const grassGeo = buildCrossBladeGeometry(0.044, 0.0042);
  const grassInstanced = new THREE.InstancedMesh(grassGeo, floraMat, grassCount);
  let placedGrass = 0;
  let attempts = 0;
  while (placedGrass < grassCount && attempts < grassCount * 6) {
    attempts++;
    // Feather meadow tufts cleanly right up to the 1.24 sanctuary perimeter envelope.
    const gx = (nextRand() * 2 - 1) * 1.20;
    const gz = (nextRand() * 2 - 1) * 1.20;
    if (Math.hypot(gx, gz) > 1.24) continue;
    // Avoid cottage footprint, tilled soil, wheat patch, brook bed & Gate terrace
    const brookCx = 0.18 * Math.sin(-gz * 2.1 + 0.4) - 0.06;
    if (Math.abs(gx - brookCx) < 0.145) continue;
    if (gx > 0.24 && gx < 0.96 && gz > 0.14 && gz < 0.86) continue;
    if (gx > -0.96 && gx < -0.24 && gz > 0.18 && gz < 0.86) continue;
    if (gx > -0.82 && gx < -0.22 && gz > -0.45 && gz < 0.06) continue;
    if (Math.abs(gx) < 0.42 && gz < -0.40 && gz > -0.88) continue;
    const gy = pastoralTerrainY(gx, gz) - 0.010;
    dummy.position.set(gx, gy, gz);
    dummy.rotation.set((nextRand() - 0.5) * 0.20, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.20);
    const edgeFade = Math.max(0.35, 1.0 - Math.max(0, Math.hypot(gx, gz) - 1.02) * 1.8);
    const gs = (0.68 + nextRand() * 0.78) * edgeFade;
    dummy.scale.set(gs, gs * (0.82 + nextRand() * 0.34), gs);
    dummy.updateMatrix();
    grassInstanced.setMatrixAt(placedGrass, dummy.matrix);
    // Subtle warm buttercup/cream wildflowers woven naturally through deep olive-emerald turf (zero silvery glare)
    const flowerRoll = nextRand();
    if (flowerRoll > 0.972) {
      tmpCol.setHSL(0.125 + nextRand() * 0.02, 0.68, 0.54); // warm buttercup
    } else if (flowerRoll > 0.952) {
      tmpCol.setHSL(0.14, 0.28, 0.54); // warm cream chamomile
    } else if (flowerRoll < 0.20) {
      tmpCol.setHSL(0.11 + nextRand() * 0.032, 0.56, 0.24 + nextRand() * 0.10);
    } else {
      tmpCol.setHSL(0.22 + nextRand() * 0.070, 0.42 + nextRand() * 0.14, 0.15 + nextRand() * 0.11);
    }
    grassInstanced.setColorAt(placedGrass, tmpCol);
    placedGrass++;
  }
  grassInstanced.count = placedGrass;
  grassInstanced.instanceMatrix.needsUpdate = true;
  if (grassInstanced.instanceColor) grassInstanced.instanceColor.needsUpdate = true;
  sanctuaryGroup.add(grassInstanced);

  // 4b. Photorealistic GPU-Instanced Backlit Botanical Oak-Leaf Canopy, Orchard Boughs & Kitchen Garden Foliage (0 KB GLB!)
  const leafSprayTex = createOakLeafSprayTexture();
  const oakFoliageMat = createPocketShaderMaterial("pocket.oakFoliage", {
    uniforms: {
      uLeafMap: { value: leafSprayTex },
      uTime: { value: 0 },
      uSunDir: { value: sunDirVec.clone() },
      uFogColor: { value: new THREE.Color("#34282b") },
      uFogDensity: { value: 0.011 },
    },
    side: THREE.DoubleSide,
  });

  const oakTrees = OAK_TREES;
  const perLobe = ctx.isSoftwareRenderer ? 22 : 38;
  const gardenHerbCount = 64;
  const hedgeBushCount = 144;
  const valleyGroves = 14;
  const valleyTreesPerGrove = 4;
  const valleyCrownTiers = 3;
  const totalCanopyClusters =
    valleyGroves * valleyTreesPerGrove * valleyCrownTiers +
    oakTrees.length * 5 * perLobe +
    gardenHerbCount +
    hedgeBushCount;
  const leafClusterGeo = buildLeafClusterGeometry(0.068);
  const crownNormArr = new Float32Array(totalCanopyClusters * 3);
  const canopyAoArr = new Float32Array(totalCanopyClusters);
  const oakFoliageInstanced = new THREE.InstancedMesh(
    leafClusterGeo,
    oakFoliageMat,
    totalCanopyClusters,
  );

  let fIdx = 0;
  const normTmp = new THREE.Vector3();
  for (let ti = 0; ti < oakTrees.length; ti++) {
    const [tx, tyB, h, variant] = oakTrees[ti];
    const gz = islandGroundY(tx, -tyB) - 0.015;
    const leanX = 0.024 * Math.sin(ti * 2.1);
    const leanYB = 0.020 * Math.cos(ti * 1.7);
    const crownCenterX = tx + leanX;
    const crownCenterY = gz + h * 0.78;
    const crownCenterZ = -(tyB + leanYB);

    // 4 primary forked bough lobes + 1 sunlit apex lobe matching Blender's connected add_bm_limb tips
    const lobes: [number, number, number, number][] = [
      [tx + leanX * 1.2, gz + h * 0.88, -(tyB + leanYB * 1.2), h * 0.19],
    ];
    for (let bi = 0; bi < 4; bi++) {
      const ba = ti * 1.35 + bi * (Math.PI * 0.5) + 0.28 * Math.sin(bi + ti);
      const blen = h * (0.34 + 0.06 * (bi % 2));
      const btx = tx + leanX + Math.cos(ba) * blen * 0.86;
      const btyB = tyB + leanYB + Math.sin(ba) * blen * 0.86;
      const btz = gz + h * 0.54 + blen * 0.54;
      lobes.push([btx, btz, -btyB, h * 0.18]);
    }

    for (const [lx, ly, lz, lRad] of lobes) {
      for (let k = 0; k < perLobe; k++) {
        // Volumetric shell distribution biased slightly toward outer sunlit twigs
        const u = nextRand() * 2 - 1;
        const phi = nextRand() * Math.PI * 2;
        const rShell = Math.pow(0.25 + 0.75 * nextRand(), 0.58) * lRad;
        const sinT = Math.sqrt(Math.max(0, 1 - u * u));
        const px = lx + sinT * Math.cos(phi) * rShell * 1.15;
        const py = ly + u * rShell * 0.78;
        const pz = lz + sinT * Math.sin(phi) * rShell * 1.15;

        dummy.position.set(px, py, pz);
        dummy.rotation.set(
          (nextRand() - 0.5) * 0.85,
          nextRand() * Math.PI * 2,
          (nextRand() - 0.5) * 0.85,
        );
        const sc = (0.58 + nextRand() * 0.34) * (h / 0.52);
        dummy.scale.set(sc, sc * (0.85 + nextRand() * 0.3), sc);
        dummy.updateMatrix();
        oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);

        // Spherical foliage-proxy normal from whole tree crown center for smooth cinema lighting
        normTmp.set(px - crownCenterX, (py - crownCenterY) * 1.25 + 0.04, pz - crownCenterZ);
        const distFromCenter = normTmp.length();
        if (distFromCenter > 1e-4) normTmp.divideScalar(distFromCenter);
        else normTmp.set(0, 1, 0);
        crownNormArr[fIdx * 3] = normTmp.x;
        crownNormArr[fIdx * 3 + 1] = normTmp.y;
        crownNormArr[fIdx * 3 + 2] = normTmp.z;

        const radialAo = Math.min(1, Math.max(0.08, distFromCenter / (h * 0.44)));
        const heightAo = Math.min(1, Math.max(0.12, (py - (gz + h * 0.46)) / (h * 0.62)));
        canopyAoArr[fIdx] = Math.min(1, radialAo * 0.55 + heightAo * 0.45);

        // Rich natural deciduous palette: deep moss-olive shadows -> warm golden-green sunlit crown tips
        const hueBase = variant === 0 ? 0.255 : 0.215;
        const hueShift = (nextRand() - 0.5) * 0.045 - canopyAoArr[fIdx] * 0.025;
        const sat = 0.25 + nextRand() * 0.12;
        const lum = 0.30 + canopyAoArr[fIdx] * 0.26 + (nextRand() - 0.5) * 0.08;
        tmpCol.setHSL(hueBase + hueShift, sat, Math.min(0.64, Math.max(0.20, lum)));
        oakFoliageInstanced.setColorAt(fIdx, tmpCol);
        fIdx++;
      }
    }
  }

  // Cultivated leafy vegetable/herb rows growing inside the raised timber kitchen garden bed (x=-0.60, z=+0.52)
  for (let r = 0; r < 4; r++) {
    const rz = 0.52 + 0.135 - r * 0.090;
    for (let c = 0; c < 16; c++) {
      const rx = -0.60 - 0.165 + (c / 15) * 0.33 + (nextRand() - 0.5) * 0.014;
      const ry = islandGroundY(rx, rz) + 0.048;
      dummy.position.set(rx, ry, rz);
      dummy.rotation.set((nextRand() - 0.5) * 0.35, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.35);
      const sc = 0.34 + nextRand() * 0.14;
      dummy.scale.set(sc, sc * 0.72, sc);
      dummy.updateMatrix();
      oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);
      crownNormArr[fIdx * 3] = 0;
      crownNormArr[fIdx * 3 + 1] = 1;
      crownNormArr[fIdx * 3 + 2] = 0;
      canopyAoArr[fIdx] = 0.78;
      tmpCol.setHSL(0.28 + (r % 2) * 0.03 + (nextRand() - 0.5) * 0.02, 0.52, 0.56 + nextRand() * 0.16);
      oakFoliageInstanced.setColorAt(fIdx, tmpCol);
      fIdx++;
    }
  }

  // Soft pastoral shrubs & ferns tucking the cottage plinth, bridge abutments & square island perimeter into the hills
  const bushCenters: [number, number, number][] = [
    [-1.08, -0.48, 0.10],
    [-1.08, 0.68, 0.10],
    [1.02, 0.58, 0.10],
    [1.08, -0.18, 0.09],
    [1.02, -0.76, 0.10],
    [0.72, -0.78, 0.09],
    [-0.98, 1.04, 0.11],
    [0.12, 1.08, 0.11],
    [0.98, 0.98, 0.11],
  ];
  const perBush = Math.floor(hedgeBushCount / bushCenters.length);
  for (const [bx, bz, brad] of bushCenters) {
    const by = pastoralTerrainY(bx, bz) + 0.028;
    for (let k = 0; k < perBush && fIdx < totalCanopyClusters; k++) {
      const ang = nextRand() * Math.PI * 2;
      const rr = Math.sqrt(nextRand()) * brad;
      const px = bx + Math.cos(ang) * rr;
      const pz = bz + Math.sin(ang) * rr;
      const py = by + nextRand() * brad * 0.55;
      dummy.position.set(px, py, pz);
      dummy.rotation.set((nextRand() - 0.5) * 0.5, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.5);
      const sc = 0.44 + nextRand() * 0.24;
      dummy.scale.set(sc, sc * 0.85, sc);
      dummy.updateMatrix();
      oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);
      normTmp.set(px - bx, 0.12, pz - bz).normalize();
      crownNormArr[fIdx * 3] = normTmp.x;
      crownNormArr[fIdx * 3 + 1] = normTmp.y;
      crownNormArr[fIdx * 3 + 2] = normTmp.z;
      canopyAoArr[fIdx] = 0.45 + nextRand() * 0.45;
      tmpCol.setHSL(0.24 + nextRand() * 0.06, 0.44, 0.44 + nextRand() * 0.24);
      oakFoliageInstanced.setColorAt(fIdx, tmpCol);
      fIdx++;
    }
  }

  const oakFoliageSanctuaryCount = fIdx;

  // Grounded distant woodland copses: short tapered trunks anchored into terrain + dark ground shadows + lush broad 3-tier crowns
  const totalValleyTrees = valleyGroves * valleyTreesPerGrove;
  const trunkGeo = new THREE.CylinderGeometry(0.008, 0.020, 0.16, 7);
  trunkGeo.translate(0, 0.055, 0);
  const trunkMat = new THREE.MeshStandardMaterial({
    color: "#2b1f14",
    roughness: 0.96,
    metalness: 0.0,
  });
  const valleyTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, totalValleyTrees);
  const shadowGeo = new THREE.CircleGeometry(0.24, 14);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: "#111a0a",
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const valleyShadows = new THREE.InstancedMesh(shadowGeo, shadowMat, totalValleyTrees);
  let tIdx = 0;

  for (let grove = 0; grove < valleyGroves; grove++) {
    const bearing = -1.14 + (grove % 7) * 0.30;
    const radius = 4.8 + nextRand() * 1.0;
    for (let tree = 0; tree < valleyTreesPerGrove; tree++) {
      const angle = bearing + (tree - 1.5) * 0.020;
      const r = Math.min(6.05, radius + (tree % 2 === 0 ? -0.15 : 0.15) + (nextRand() - 0.5) * 0.18);
      const x = (grove < 7 ? -1 : 1) * Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const groundY = pastoralTerrainY(x, z);
      const scale = 1.05 + nextRand() * 0.55;

      // Short tapered trunk anchored -0.04 below pastoralTerrainY beneath the broad overhanging oak canopy
      dummy.position.set(x, groundY - 0.04, z);
      dummy.rotation.set((nextRand() - 0.5) * 0.08, angle + tree * 1.1, (nextRand() - 0.5) * 0.08);
      dummy.scale.set(scale, scale * (0.90 + nextRand() * 0.28), scale);
      dummy.updateMatrix();
      valleyTrunks.setMatrixAt(tIdx, dummy.matrix);

      // Grounded dark contact shadow disc hugging terrain slope under each woodland tree
      const gxPlus = pastoralTerrainY(x + 0.15, z) - groundY;
      const gzPlus = pastoralTerrainY(x, z + 0.15) - groundY;
      dummy.position.set(x - 0.05 * scale, groundY + 0.008, z + 0.04 * scale);
      dummy.rotation.set(Math.atan2(gzPlus, 0.15), angle, -Math.atan2(gxPlus, 0.15));
      dummy.scale.set(scale * 1.28, 1.0, scale * 1.28);
      dummy.updateMatrix();
      valleyShadows.setMatrixAt(tIdx, dummy.matrix);
      tIdx++;

      // Broad overlapping 3-tier deciduous oak copse silhouette (dense shaded base -> wide mid canopy -> sunlit dome)
      const tierSpecs: readonly [number, number, number, number, number][] = [
        [0.095, 2.20, 1.48, 0.26, 0.22],
        [0.155, 1.88, 1.38, 0.56, 0.29],
        [0.210, 1.32, 1.12, 0.86, 0.37],
      ];
      for (const [yOff, wMul, hMul, aoVal, lumBase] of tierSpecs) {
        dummy.position.set(
          x + (nextRand() - 0.5) * 0.09 * scale,
          groundY + yOff * scale,
          z + (nextRand() - 0.5) * 0.09 * scale,
        );
        dummy.rotation.set((nextRand() - 0.5) * 0.24, angle + tree * 0.9 + yOff * 9.0, (nextRand() - 0.5) * 0.24);
        dummy.scale.set(scale * wMul, scale * hMul, scale * wMul);
        dummy.updateMatrix();
        oakFoliageInstanced.setMatrixAt(fIdx, dummy.matrix);
        tmpCol.setHSL(0.245 + (nextRand() - 0.5) * 0.038, 0.32, lumBase + nextRand() * 0.07);
        oakFoliageInstanced.setColorAt(fIdx, tmpCol);
        crownNormArr[fIdx * 3] = (nextRand() - 0.5) * 0.30;
        crownNormArr[fIdx * 3 + 1] = 0.82 + yOff * 0.45;
        crownNormArr[fIdx * 3 + 2] = (nextRand() - 0.5) * 0.30;
        canopyAoArr[fIdx++] = aoVal;
      }
    }
  }
  valleyTrunks.instanceMatrix.needsUpdate = true;
  valleyShadows.instanceMatrix.needsUpdate = true;
  valleyTrunks.frustumCulled = false;
  valleyShadows.frustumCulled = false;
  sanctuaryGroup.add(valleyShadows, valleyTrunks);

  leafClusterGeo.setAttribute("aCrownNorm", new THREE.InstancedBufferAttribute(crownNormArr, 3));
  leafClusterGeo.setAttribute("aCanopyAo", new THREE.InstancedBufferAttribute(canopyAoArr, 1));
  const oakFoliageTotalCount = fIdx;
  oakFoliageInstanced.count = fIdx;
  oakFoliageInstanced.frustumCulled = false;
  oakFoliageInstanced.instanceMatrix.needsUpdate = true;
  if (oakFoliageInstanced.instanceColor) oakFoliageInstanced.instanceColor.needsUpdate = true;
  sanctuaryGroup.add(oakFoliageInstanced);

  // Sunlit drifting pollen / blossom motes & gentle curling cottage hearth smoke
  const pollenN = 72;
  const pollenPos = new Float32Array(pollenN * 3);
  for (let i = 0; i < pollenN; i++) {
    let px = (nextRand() * 2 - 1) * 1.15;
    pollenPos[i * 3 + 1] = 0.12 + nextRand() * 0.75;
    const pz = (nextRand() * 2 - 1) * 1.15;
    // Keep motes out of the obsidian Gate aperture corridor so no bright speck floats in front of it.
    if (Math.abs(px) < 0.36 && pz < -0.35 && pz > -0.88) {
      px = (px < 0 ? -1 : 1) * (0.36 + 0.04 + Math.abs(px) * 0.5);
    }
    pollenPos[i * 3] = px;
    pollenPos[i * 3 + 2] = pz;
  }
  const pollenGeo = new THREE.BufferGeometry();
  pollenGeo.setAttribute("position", new THREE.BufferAttribute(pollenPos, 3));
  const pollenPoints = new THREE.Points(
    pollenGeo,
    createRadialPsfPointsMaterial({
      color: "#ffe69a",
      map: ctx.assets.coronaTex,
      size: 0.012,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  sanctuaryGroup.add(pollenPoints);
  return {
    brookMat, godRaysMat, floraMat, wheatInstanced, grassInstanced, leafSprayTex, oakFoliageMat,
    oakFoliageInstanced, oakFoliageSanctuaryCount, oakFoliageTotalCount, pollenPoints,
  };
}
