import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hashIndex } from "../../../domain/random";
import { GLSL_SAFE_MATH, GLSL_NOISE_3D } from "../../shaders/common";
import type { EngineContext } from "../../types";
import type { SurfaceSkyScene } from "../SurfaceSkyScene";

// Canonical Twin 5-Gate Ceremonial Colonnade (5 left x < 0 + 5 right x > 0 = 10 Foucault Pendulum Gates)
// symmetrically lining the flattened sanctuary plaza (world z = -20.0, local gz = +5.5 from pyrZ = -25.5).
const PENDULUM_APPROACH: readonly (readonly [number, number, number])[] = [
  [-11.6, 5.5, 1.0],
  [-15.0, 5.5, 1.0],
  [-18.4, 5.5, 1.0],
  [-21.8, 5.5, 1.0],
  [-25.2, 5.5, 1.0],
  [11.6, 5.5, 1.0],
  [15.0, 5.5, 1.0],
  [18.4, 5.5, 1.0],
  [21.8, 5.5, 1.0],
  [25.2, 5.5, 1.0],
];

function terrainHeightAt(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const basinBlend = THREE.MathUtils.smoothstep(dist, 9.5, 22.0);
  const micro =
    (Math.sin(x * 0.63 + 0.4) * Math.cos(z * 0.59 - 0.2) * 0.06 +
      Math.sin(x * 1.37 - z * 1.11) * 0.025) *
    THREE.MathUtils.smoothstep(dist, 7.5, 12.0);

  const oct1 = Math.sin(x * 0.085 + 0.7) * Math.cos(z * 0.075 - 0.4) * 2.4;
  const oct2 = Math.sin(x * 0.21 - z * 0.18 + 1.3) * 0.85;
  const oct3 = Math.cos(x * 0.47 + z * 0.41) * 0.32;
  const sandRipple =
    (Math.sin(x * 1.15 + z * 0.42) * 0.045 +
      Math.sin(x * 2.65 - z * 0.72 + 0.8) * 0.018) *
    (1 - THREE.MathUtils.smoothstep(dist, 20, 48));
  const ridgeCrease =
    (1 - Math.abs(Math.sin(x * 0.09 + Math.cos(z * 0.07) * 1.4))) * 2.1;
  const bowl = Math.max(0, dist - 14) * 0.055;
  // Keep the ceremonial colonnade & pyramid horizon open while sculpting sweeping wind-carved foreground dunes
  const zInCorridor =
    THREE.MathUtils.smoothstep(z, -78.0, -30.0) *
    (1 - THREE.MathUtils.smoothstep(z, -4.0, 6.0));
  const xInCorridor = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 26.0, 58.0);
  const corridorPlain = zInCorridor * xInCorridor;

  // Sculptural wind-swept S-curved desert dunes across foreground (z in [-15, +12]), smoothly flat at colonnade z = -20
  const fgDuneMask =
    THREE.MathUtils.smoothstep(z, -16.8, -11.2) *
    (1 - THREE.MathUtils.smoothstep(z, 9.5, 13.5)) *
    (1 - THREE.MathUtils.smoothstep(Math.abs(x), 26.0, 40.0));
  const dunePhaseA = x * 0.165 + z * 0.275 + Math.sin(z * 0.19 + 0.5) * 1.25;
  const dunePhaseB = x * 0.11 - z * 0.22 + Math.cos(x * 0.14 - 0.3) * 0.92;
  const fgRidge1 = Math.pow(0.5 + 0.5 * Math.sin(dunePhaseA), 1.35) * 1.18;
  const fgRidge2 = Math.pow(0.5 + 0.5 * Math.cos(dunePhaseB), 1.55) * 0.72;
  const fgSlipFace = (1 - Math.abs(Math.sin(dunePhaseA * 0.5 + 0.4))) * 0.50;
  const fineDuneBreak =
    (Math.sin(x * 3.8 + z * 2.1) * 0.035 +
      Math.cos(x * 6.1 - z * 3.4) * 0.018) *
    fgDuneMask;
  const fgDunes = (fgRidge1 + fgRidge2 + fgSlipFace - 0.78) * fgDuneMask + fineDuneBreak;
  const outerRelief =
    basinBlend * (oct1 + oct2 + oct3 + ridgeCrease + bowl) * (1 - corridorPlain * 0.92);
  let h = micro + sandRipple * 0.65 + fgDunes + outerRelief;

  const craters: [number, number, number, number][] = [
    [-16, -24, 5.2, 0.85],
    [22, -28, 6.5, 1.05],
    [-28, 12, 5.8, 0.9],
    [18, 19, 4.4, 0.7],
    [34, -10, 7.2, 1.15],
    [-8, -38, 6.0, 0.95],
  ];
  for (const [cx, cz, cr, depth] of craters) {
    const dc = Math.hypot(x - cx, z - cz) / cr;
    if (dc < 1.45) {
      const craterAmt = 1 - corridorPlain;
      if (dc < 0.82) {
        const bowlT = dc / 0.82;
        h -= depth * (1 - bowlT * bowlT) * craterAmt;
      } else {
        const rimT = (dc - 0.82) / 0.63;
        h += depth * 0.38 * Math.sin(rimT * Math.PI) * craterAmt;
      }
    }
  }
  // Narrow flattened sanctuary plaza strictly around the pyramid & straight colonnade (z in [-31, -17.5])
  const plazaBlend =
    (1 - THREE.MathUtils.smoothstep(Math.abs(x), 27.5, 31.0)) *
    (1 - THREE.MathUtils.smoothstep(Math.abs(z + 24.0), 6.0, 9.5));
  if (plazaBlend > 0.01) {
    h = THREE.MathUtils.lerp(h, -0.14, plazaBlend);
  }
  const pyrDist = Math.hypot(x, z + 25.5);
  if (pyrDist < 13.8) {
    const padBlend = THREE.MathUtils.smoothstep(pyrDist, 10.5, 13.8);
    h = THREE.MathUtils.lerp(-0.14, h, padBlend);
  }
  return h - 0.14;
}


export class SurfaceTerrainBuilder {
  static buildTerrain(host: SurfaceSkyScene, ctx: EngineContext): void {
    const { assets } = ctx;
    const planeGeo = new THREE.PlaneGeometry(240, 240, 112, 112);
    planeGeo.rotateX(-Math.PI / 2);
    const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
    const uvAttr = planeGeo.attributes.uv as THREE.BufferAttribute;
    const colArr = new Float32Array(posAttr.count * 3);
    const cBasin = new THREE.Color("#a47a3c");
    const cSlope = new THREE.Color("#d2a25c");
    const cRidge = new THREE.Color("#f2d492");
    const cTmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const gx = posAttr.getX(i);
      const gz = posAttr.getZ(i);
      // Injective elliptical square-to-disk mapping prevents 21.5% corner collapse at r = 120
      const uSq = THREE.MathUtils.clamp(gx / 120, -1, 1);
      const vSq = THREE.MathUtils.clamp(gz / 120, -1, 1);
      const rDisk = 136;
      let x = uSq * Math.sqrt(Math.max(0, 1 - 0.5 * vSq * vSq)) * rDisk;
      let z = vSq * Math.sqrt(Math.max(0, 1 - 0.5 * uSq * uSq)) * rDisk;
      const lenXZ = Math.hypot(x, z);
      if (lenXZ > 1e-4) {
        const rNorm = Math.min(1, lenXZ / rDisk);
        const rNew = Math.pow(rNorm, 1.55) * rDisk;
        x *= rNew / lenXZ;
        z *= rNew / lenXZ;
        posAttr.setX(i, x);
        posAttr.setZ(i, z);
      }
      // Organic non-repeating planar UV with slight rotational skew eliminates visible tiled desert stripes
      const uvU = (x * 0.92 + z * 0.39) / 18.0;
      const uvV = (-x * 0.39 + z * 0.92) / 18.0;
      uvAttr.setXY(i, uvU, uvV);
      const h = terrainHeightAt(x, z);
      posAttr.setY(i, h);
      const t = THREE.MathUtils.clamp((h + 0.55) / 3.8, 0, 1);
      const strata = 0.88 + 0.14 * Math.sin(h * 5.2 + x * 0.21 + Math.cos(z * 0.17));
      if (t < 0.4) cTmp.copy(cBasin).lerp(cSlope, t / 0.4);
      else cTmp.copy(cSlope).lerp(cRidge, (t - 0.4) / 0.6);
      cTmp.multiplyScalar(strata);
      colArr[3 * i] = cTmp.r;
      colArr[3 * i + 1] = cTmp.g;
      colArr[3 * i + 2] = cTmp.b;
    }
    planeGeo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    planeGeo.computeVertexNormals();

    host.surfaceTerrainMat = new THREE.MeshPhysicalMaterial({
      color: "#f2dba6",
      map: assets.terrainPBR.map,
      normalMap: assets.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(2.05, 2.05),
      roughnessMap: assets.terrainPBR.roughnessMap,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      specularIntensity: 0.24,
      ior: 1.44,
      envMapIntensity: 0.10,
    });
    const terrain = new THREE.Mesh(planeGeo, host.surfaceTerrainMat);
    terrain.receiveShadow = true;
    host.group.add(terrain);

  }
  static buildGroundEffects(host: SurfaceSkyScene, ctx: EngineContext): void {
    const { assets } = ctx;
    // Backlit golden desert crepuscular dust shafts (Mie forward-scattered & view-grazing faded)
    host.dustShaftMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform vec3 uSunDir;
        uniform float uStrength;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          float yFade = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          float dy = (vUv.y - 0.26) * 2.2;
          float hor = exp(-(dy * dy)) * yFade;
          float xFade = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 S = normalize(uSunDir);
          float grazingFade = smoothstep(0.08, 0.45, abs(dot(normalize(vWorldNormal), V)));
          float cosTheta = clamp(dot(-V, S), -1.0, 1.0);
          float g = 0.72;
          float miePhase = (1.0 - g * g) / pow(max(0.12, 1.0 + g * g - 2.0 * g * cosTheta), 1.5);
          float sunBoost = clamp(0.55 + 0.30 * miePhase, 0.55, 1.85);
          float ray = 0.68 + 0.32 * sin(vUv.x * 16.0 - vUv.y * 5.0 + uTime * 0.22);
          float wisp = 0.74 + 0.26 * sin(vUv.x * 7.5 + uTime * 0.14);
          float alpha = hor * xFade * grazingFade * ray * wisp * uStrength * sunBoost;
          gl_FragColor = vec4(uColor * (0.9 + 0.5 * ray), clamp(alpha, 0.0, 0.38));
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#ecd090") },
        uSunDir: { value: new THREE.Vector3(0.3, 0.4, -0.85).normalize() },
        uStrength: { value: 0.19 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    host.dustVeilGroup = new THREE.Group();
    const veilSpecs: [number, number, number, number, number, number][] = [
      [0, 5.4, -36.0, 62, 17, 0.0],
      [-18, 4.6, -29.0, 44, 14, 0.18],
      [18, 4.8, -29.5, 46, 14, -0.16],
      [-7, 3.8, -24.0, 46, 11, 0.08],
      [9, 4.0, -23.0, 46, 11, -0.09],
    ];
    for (const [vx, vy, vz, vw, vh, ry] of veilSpecs) {
      const veil = new THREE.Mesh(new THREE.PlaneGeometry(vw, vh), host.dustShaftMat);
      veil.position.set(vx, vy, vz);
      veil.rotation.y = ry;
      veil.renderOrder = 3;
      host.dustVeilGroup.add(veil);
    }
    host.group.add(host.dustVeilGroup);

    const dustCount = 420;
    const dustSeeds = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      const u = hashIndex(i, 61);
      const v = hashIndex(i, 62);
      const w = hashIndex(i, 63);
      dustSeeds[3 * i] = (u - 0.5) * 58;
      dustSeeds[3 * i + 1] = 0.6 + v * 12.0;
      dustSeeds[3 * i + 2] = -38.0 + (w - 0.5) * 32;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dustCount * 3), 3));
    dustGeo.setAttribute("aSeed", new THREE.BufferAttribute(dustSeeds, 3));
    host.dustMoteMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          float drift = aSeed.y * 0.018;
          float px = aSeed.x + sin(uTime * 0.13 + aSeed.z * 0.17) * drift;
          float py = aSeed.y + mod(uTime * (0.10 + drift) + aSeed.x * 0.03, 2.4) - 1.2;
          float pz = aSeed.z + cos(uTime * 0.11 + aSeed.x * 0.12) * 0.55;
          vec4 mv = modelViewMatrix * vec4(px, py, pz, 1.0);
          float distanceFade = smoothstep(1.5, 10.0, -mv.z) * (1.0 - smoothstep(45.0, 86.0, -mv.z));
          vAlpha = distanceFade * (0.22 + 0.78 * smoothstep(0.0, 12.0, py));
          gl_PointSize = clamp((1.3 + 2.2 * fract(aSeed.x * 4.7 + aSeed.z)) * (22.0 / max(2.0, -mv.z)), 1.0, 4.8);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uStrength;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float r = dot(p, p);
          if (r > 0.25) discard;
          float soft = exp(-r * 28.0);
          gl_FragColor = vec4(uColor * (0.72 + soft * 0.6), soft * vAlpha * uStrength);
        }
      `,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#f0bf72") },
        uStrength: { value: 0.22 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustMotes = new THREE.Points(dustGeo, host.dustMoteMat);
    dustMotes.frustumCulled = false;
    dustMotes.renderOrder = 3;
    host.group.add(dustMotes);

    const rockGeo = new THREE.DodecahedronGeometry(0.45, 1);
    const rockPos = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rockPos.count; i++) {
      const rx = rockPos.getX(i);
      const ry = rockPos.getY(i);
      const rz = rockPos.getZ(i);
      const disp = 0.82 + 0.32 * Math.sin(rx * 5.7 + ry * 7.1) * Math.cos(rz * 6.3);
      rockPos.setXYZ(i, rx * disp, ry * disp * 0.72, rz * disp);
    }
    rockGeo.computeVertexNormals();

    const rocksInst = new THREE.InstancedMesh(
      rockGeo,
      new THREE.MeshPhysicalMaterial({
        color: "#a5845c",
        map: assets.terrainPBR.map,
        normalMap: assets.terrainPBR.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.95,
        metalness: 0.0,
        specularIntensity: 0.18,
        envMapIntensity: 0.0,
      }),
      84,
    );
    rocksInst.castShadow = true;
    rocksInst.receiveShadow = true;
    const rockDummy = new THREE.Object3D();
    const rockCol = new THREE.Color();
    let rockIdx = 0;
    for (let i = 0; i < 84; i++) {
      const u = hashIndex(i, 1);
      const v = hashIndex(i, 2);
      const dist = 16.5 + u * 24.0;
      const ang = v * Math.PI * 2;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      // Keep ceremonial Pyramid vista, dunes & 10-gate colonnade corridors clear of loose boulders
      if (Math.abs(rx) < 29.0 && rz < 7.0 && rz > -34.0) continue;
      const gy = terrainHeightAt(rx, rz);
      const s = 0.45 + ((i * 19) % 11) * 0.14;
      rockDummy.position.set(rx, gy + s * 0.16, rz);
      rockDummy.rotation.set(u * 0.4, ang + v * 3.1, (u - 0.5) * 0.3);
      rockDummy.scale.set(s * 1.35, s * 0.68, s);
      rockDummy.updateMatrix();
      rocksInst.setMatrixAt(rockIdx, rockDummy.matrix);
      const shade = 0.78 + hashIndex(i, 9) * 0.42;
      rockCol.setRGB(shade, shade * 0.98, shade * 0.96);
      rocksInst.setColorAt(rockIdx, rockCol);
      rockIdx++;
    }
    rocksInst.count = rockIdx;
    rocksInst.instanceMatrix.needsUpdate = true;
    if (rocksInst.instanceColor) rocksInst.instanceColor.needsUpdate = true;
    host.group.add(rocksInst);

  }
  static buildMonuments(host: SurfaceSkyScene, ctx: EngineContext): void {
    const { assets } = ctx;
    // Monumental Unobstructed Central Sandstone Pyramid + Flanking Twin-Pillar Pendulum Colonnades
    const monumentGroup = new THREE.Group();
    const masonry = new THREE.Group();
    const pyrZ = -25.5;
    const baseGroundY = terrainHeightAt(0, pyrZ);
    monumentGroup.position.set(0, baseGroundY, pyrZ);
    monumentGroup.add(masonry);
    // The legacy baked mesh includes ten fixed gates. Build masonry and rig together.
    const sandstoneMat = new THREE.MeshStandardMaterial({
      color: "#d9b98b",
      map: assets.terrainPBR.map,
      normalMap: assets.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.32,
    });
    const monolithMat = new THREE.MeshStandardMaterial({
      color: "#685b50",
      map: assets.terrainPBR.map,
      normalMap: assets.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.90,
      metalness: 0.03,
      envMapIntensity: 0.35,
    });
    const ironBronzeMat = new THREE.MeshStandardMaterial({
      color: "#97603b",
      metalness: 0.72,
      roughness: 0.32,
      emissive: "#1a1106",
      emissiveIntensity: 0.08,
      envMapIntensity: 0.55,
    });

    for (const mat of [sandstoneMat, monolithMat, ironBronzeMat]) {
      mat.onBeforeCompile = (shader) => {
        const varying = "varying vec3 vStone;\n";
        shader.vertexShader = varying + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nvStone = position;");
        shader.fragmentShader = varying + GLSL_SAFE_MATH + GLSL_NOISE_3D + shader.fragmentShader.replace(
          "#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float pits = noise(vStone * 8.0);
          float vein = noise(vStone * 1.8 + pits * 0.3);
          vec2 block = vec2((vStone.x + vStone.z) / 1.7, vStone.y / 0.68);
          block.x += 0.5 * mod(floor(block.y), 2.0);
          vec2 blockId = floor(block);
          float blockTone = fract(sin(dot(blockId, vec2(127.1, 311.7))) * 43758.5453);
          vec2 edge = abs(fract(block) - 0.5);
          float seam = smoothstep(0.43, 0.5, max(edge.x, edge.y) + 0.035 * (pits - 0.5));
          float relief = vein + 0.45 * pits - 0.6 * seam;
          float sandDrift = (1.0 - smoothstep(-0.1, 2.1, vStone.y)) * (1.0 - metalnessFactor);
          roughnessFactor = clamp(roughnessFactor + 0.3 * (pits - 0.4), 0.2, 1.0);
          diffuseColor.rgb *= (0.72 + 0.46 * relief) * mix(0.88, 1.10, blockTone);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.58, 0.36), sandDrift * 0.32);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06,0.21,0.16), metalnessFactor * smoothstep(0.54,0.8,vein));
          normal = safeNormalize(normal - vec3(dFdx(relief), dFdy(relief), 0.0), normal);`);
      };
    }
    const sandParts: THREE.BufferGeometry[] = [];
    const stoneParts: THREE.BufferGeometry[] = [];
    const ironParts: THREE.BufferGeometry[] = [];
    // Persistent terrain features (horizon crags, Rehydration Basin steps, Dehydration Vaults)
    const envStoneParts: THREE.BufferGeometry[] = [];
    const envIronParts: THREE.BufferGeometry[] = [];
    const tmpObj = new THREE.Object3D();
    const pushPart = (
      dst: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ) => {
      const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
      tmpObj.position.set(px, py, pz);
      tmpObj.rotation.set(rx, ry, rz);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      nonIdx.applyMatrix4(tmpObj.matrix);
      dst.push(nonIdx);
    };

    // Distant volcanic crags framing horizon perimeter (outside central pyramid vista)
    const spireSpecs: [number, number, number][] = [
      [-28, -42, 4.8],
      [30, -44, 5.2],
      [-36, -24, 4.1],
      [36, -22, 4.4],
    ];
    for (let si = 0; si < spireSpecs.length; si++) {
      const [sx, sz, sh] = spireSpecs[si];
      const groundMin = terrainHeightAt(sx, sz);
      const embedDepth = 1.1;
      const totalH = sh + embedDepth;
      const spireGeo = new THREE.DodecahedronGeometry(1.0, 1);
      const spPos = spireGeo.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < spPos.count; v++) {
        const vx = spPos.getX(v);
        const vy = spPos.getY(v);
        const vz = spPos.getZ(v);
        const taper = THREE.MathUtils.clamp(0.84 - vy * 0.46, 0.2, 1.3);
        const crag = 0.78 + 0.36 * Math.sin(vx * 4.7 + si * 2.1) * Math.cos(vz * 5.3 + vy * 3.2);
        spPos.setXYZ(v, vx * 1.1 * taper * crag, (vy + 1.0) * 0.5 * totalH, vz * 0.9 * taper * crag);
      }
      spireGeo.computeVertexNormals();
      pushPart(
        envStoneParts,
        spireGeo,
        sx,
        groundMin - embedDepth - baseGroundY,
        sz - pyrZ,
        0.04 * (si % 2 === 0 ? 1 : -1),
        si * 1.2,
        0.06 * (si - 1.5),
      );
      spireGeo.dispose();
    }

    // 1. Monumental Smooth-Sloped Great Pyramid (36 continuous weathered sandstone ashlar courses + ceremonial portal)
    const pyrPlinth = new THREE.BoxGeometry(20.2, 0.34, 20.2);
    pushPart(stoneParts, pyrPlinth, 0, -0.22, 0);
    pyrPlinth.dispose();

    const pyrTiers = 36;
    const pyrTotalH = 12.2;
    const tierH = pyrTotalH / pyrTiers;
    const pyrCore = new THREE.CylinderGeometry(0.14, 13.72, pyrTotalH - 0.02, 4, 1);
    pushPart(sandParts, pyrCore, 0, pyrTotalH * 0.5 - 0.10, 0, 0, Math.PI / 4, 0);
    pyrCore.dispose();
    for (let k = 0; k < pyrTiers; k++) {
      const r0 = THREE.MathUtils.lerp(13.84, 0.15, k / pyrTiers);
      const r1 = THREE.MathUtils.lerp(13.84, 0.15, (k + 1) / pyrTiers);
      const micro = 0.014 + 0.010 * (0.5 + 0.5 * Math.sin(k * 2.31));
      const tierGeo = new THREE.CylinderGeometry(r1 + micro * 0.55, r0 + micro, tierH * 0.94, 4, 1);
      // Continuous weathered sandstone ashlar (zero zebra barcode stripes), with dark weathered basalt plinth course at k===0
      pushPart(
        k === 0 ? stoneParts : sandParts,
        tierGeo,
        0,
        k * tierH + tierH * 0.5 - 0.10,
        0,
        0,
        Math.PI / 4,
        0,
      );
      tierGeo.dispose();
    }
    // Weathered limestone/bronze pyramidion cap at apex
    const capGeo = new THREE.CylinderGeometry(0.03, 0.52, 0.44, 4, 1);
    pushPart(ironParts, capGeo, 0, pyrTotalH - 0.06, 0, 0, Math.PI / 4, 0);
    capGeo.dispose();
    const pyramid = new THREE.Box3();
    for (const part of [...sandParts, ...stoneParts, ...ironParts]) {
      part.computeBoundingBox();
      pyramid.union(part.boundingBox!);
    }
    monumentGroup.localToWorld(pyramid.getCenter(host.heroAnchor));

    // Indented ceremonial sanctuary portal & stepped desert causeway facing the observer plaza (+Z)
    const portalPylonGeo = new THREE.CylinderGeometry(0.56, 0.82, 3.15, 4, 1);
    for (const side of [-1, 1] as const) {
      pushPart(sandParts, portalPylonGeo, side * 1.48, 1.42, 9.85, 0, Math.PI / 4, 0);
    }
    portalPylonGeo.dispose();
    const portalLintelGeo = new THREE.BoxGeometry(4.15, 0.62, 1.35);
    pushPart(sandParts, portalLintelGeo, 0, 3.12, 9.75);
    portalLintelGeo.dispose();
    const portalRecessGeo = new THREE.BoxGeometry(1.75, 2.65, 1.05);
    pushPart(stoneParts, portalRecessGeo, 0, 1.32, 9.48);
    portalRecessGeo.dispose();
    const portalBronzeTrim = new THREE.BoxGeometry(1.92, 0.16, 0.24);
    pushPart(ironParts, portalBronzeTrim, 0, 2.74, 10.18);
    portalBronzeTrim.dispose();
    const causewayPad = new THREE.BoxGeometry(4.2, 0.26, 3.6);
    pushPart(sandParts, causewayPad, 0, -0.02, 11.4);
    causewayPad.dispose();
    const causewayWall = new THREE.BoxGeometry(0.42, 0.58, 3.4);
    for (const side of [-1, 1] as const) {
      pushPart(stoneParts, causewayWall, side * 2.12, 0.16, 11.45);
    }
    causewayWall.dispose();

    // Foreground Rehydration Basin seated cleanly on the left sanctuary terrace (visible above dune foreground)
    const basinX = -6.2;
    const basinZ = 15.6;
    const basinGroundY = terrainHeightAt(basinX, pyrZ + basinZ) - baseGroundY;
    const basinRing = new THREE.CylinderGeometry(3.15, 3.55, 0.72, 16);
    const basinInner = new THREE.CylinderGeometry(2.55, 2.75, 0.24, 16);
    const basinWater = new THREE.CircleGeometry(2.42, 40);
    basinWater.rotateX(-Math.PI / 2);
    pushPart(envStoneParts, basinRing, basinX, basinGroundY + 0.16, basinZ);
    pushPart(envStoneParts, basinInner, basinX, basinGroundY + 0.42, basinZ);
    const basinGroup = new THREE.Group();
    basinGroup.position.set(basinX, basinGroundY + 0.28, basinZ);
    const water = new THREE.Mesh(basinWater, new THREE.MeshPhysicalMaterial({
      color: "#39d9df", emissive: "#0b6670", emissiveIntensity: 0.45,
      transparent: true, opacity: 0.82, roughness: 0.12, metalness: 0.08,
      transmission: 0.25, thickness: 0.12,
    }));
    water.position.set(0, 0.26, 0);
    water.rotation.x = 0;
    host.basinWaterMesh = water;
    basinGroup.add(water);
    const lava = new THREE.Mesh(new THREE.RingGeometry(0.25, 2.35, 16, 3), new THREE.MeshStandardMaterial({
      color: "#ff451d", emissive: "#e52d0a", emissiveIntensity: 2.2,
      transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending,
    }));
    lava.position.set(0, 0.30, 0);
    lava.rotation.x = -Math.PI / 2;
    host.basinLavaMesh = lava;
    basinGroup.add(lava);
    const ice = new THREE.Mesh(new THREE.CircleGeometry(2.44, 40), new THREE.MeshPhysicalMaterial({
      color: "#c9f4ff", emissive: "#4b9fc5", emissiveIntensity: 0.22,
      transparent: true, opacity: 0.82, roughness: 0.06, metalness: 0.05,
    }));
    ice.position.set(0, 0.31, 0);
    ice.rotation.x = -Math.PI / 2;
    host.basinIceMesh = ice;
    basinGroup.add(ice);
    const steam = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.8, 24), new THREE.MeshBasicMaterial({
      color: "#f7d8ae", transparent: true, opacity: 0.35, side: THREE.DoubleSide,
    }));
    steam.position.set(0, 1.1, 0);
    steam.rotation.x = -Math.PI / 2;
    host.basinSteamMesh = steam;
    basinGroup.add(steam);
    monumentGroup.add(basinGroup);

    // Low weathered basalt Dehydration Scroll Granary plinths with neatly stacked parchment rolls (no tall cross shapes)
    const rackGeo = new THREE.BoxGeometry(1.85, 0.46, 0.78);
    const scrollGeo = new THREE.CylinderGeometry(0.10, 0.10, 1.38, 10);
    for (const [rx, rz] of [[-10.4, basinZ + 0.8], [6.2, basinZ - 1.2]] as const) {
      const rY = terrainHeightAt(rx, pyrZ + rz) - baseGroundY;
      pushPart(envStoneParts, rackGeo, rx, rY + 0.20, rz);
      for (const dz of [-0.18, 0.0, 0.18]) {
        pushPart(envIronParts, scrollGeo, rx, rY + 0.52, rz + dz, 0, 0, Math.PI / 2);
      }
    }
    rackGeo.dispose();
    scrollGeo.dispose();

    const torchGeo = new THREE.CylinderGeometry(0.12, 0.18, 0.75, 8);
    for (const [x, z] of [[-2.7, 10.0], [2.7, 10.0], [-2.7, 13.0], [2.7, 13.0]] as const) {
      const torch = new THREE.Mesh(torchGeo, ironBronzeMat);
      torch.position.set(x, 0.5, z);
      torch.scale.y = 0.95;
      host.basinBraziers.push(torch);
      monumentGroup.add(torch);
      const light = new THREE.PointLight("#ff9a43", 1.4, 8, 2);
      light.position.set(x, 1.1, z);
      host.basinTorchLights.push(light);
      monumentGroup.add(light);
    }
    torchGeo.dispose();

    // Angular faceted desert basalt/sandstone rock crags grounded on outer dunes (zero smooth black spheres in front of portal)
    const boulderGeo = new THREE.DodecahedronGeometry(0.40, 0);
    const boulderMat = new THREE.MeshPhysicalMaterial({
      color: "#8b7358", roughness: 0.92, metalness: 0.02,
    });
    host.syzygyBoulders = new THREE.InstancedMesh(boulderGeo, boulderMat, 36);
    host.syzygyBoulders.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    host.syzygyBoulders.castShadow = true;
    host.syzygyBoulders.receiveShadow = true;
    const boulderDummy = new THREE.Object3D();
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (7.5 + hashIndex(i, 81) * 18.0);
      const z = 8.0 + hashIndex(i, 82) * 17.0;
      const scale = 0.42 + hashIndex(i, 83) * 0.65;
      const y = terrainHeightAt(x, pyrZ + z) - baseGroundY + scale * 0.16;
      host.syzygyBoulderBases.push({ x, y, z, scale, phase: hashIndex(i, 84) * Math.PI * 2 });
      boulderDummy.position.set(x, y, z);
      boulderDummy.rotation.set(hashIndex(i, 85) * 0.4, hashIndex(i, 86) * Math.PI * 2, hashIndex(i, 87) * 0.4);
      boulderDummy.scale.set(scale * 1.32, scale * 0.52, scale * 0.94);
      boulderDummy.updateMatrix();
      host.syzygyBoulders.setMatrixAt(i, boulderDummy.matrix);
    }
    host.syzygyBoulders.frustumCulled = false;
    monumentGroup.add(host.syzygyBoulders);
    boulderGeo.dispose();

    // Dehydration Scroll Storage Vaults recessed into distant outer flank ridges (well outside colonnade vista)
    const vaultBody = new THREE.BoxGeometry(5.2, 2.4, 3.8);
    const vaultSlit = new THREE.BoxGeometry(1.6, 1.2, 0.28);
    for (const vx of [-34.5, 34.5]) {
      const vgY = terrainHeightAt(vx, pyrZ - 11.0) - baseGroundY;
      pushPart(envStoneParts, vaultBody, vx, vgY + 1.0, -11.0, 0, vx < 0 ? 0.42 : -0.42, 0);
      pushPart(envIronParts, vaultSlit, vx + (vx < 0 ? 0.65 : -0.65), vgY + 0.85, -9.2, 0, vx < 0 ? 0.42 : -0.42, 0);
    }
    vaultBody.dispose();
    vaultSlit.dispose();

    // 2. Ceremonial Flanking Colonnades (10 tapered beveled megalithic pylons with sand collars, capitals & bronze gimbal yokes)
    const sandCollarGeo = new THREE.CylinderGeometry(0.48, 0.72, 0.42, 4, 1);
    sandCollarGeo.rotateY(Math.PI / 4);
    const basePlinthGeo = new THREE.CylinderGeometry(0.44, 0.50, 0.32, 4, 1);
    basePlinthGeo.rotateY(Math.PI / 4);
    const shaftGeo = new THREE.CylinderGeometry(0.32, 0.44, 3.56, 4, 1);
    shaftGeo.rotateY(Math.PI / 4);
    const fluteSpineGeo = new THREE.BoxGeometry(0.14, 3.35, 0.56);
    const capitalFlareGeo = new THREE.CylinderGeometry(0.50, 0.34, 0.34, 4, 1);
    capitalFlareGeo.rotateY(Math.PI / 4);
    const capitalAbacusGeo = new THREE.BoxGeometry(0.76, 0.16, 0.82);
    const corbelGeo = new THREE.BoxGeometry(0.24, 0.28, 0.26);
    const pulleyGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.08, 16);
    pulleyGeo.rotateZ(Math.PI / 2);
    const plinthPadGeo = new THREE.BoxGeometry(2.92, 0.24, 1.06);
    const gimbalBeamGeo = new THREE.BoxGeometry(2.14, 0.13, 0.15);
    const gimbalSaddleGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.34, 12);
    gimbalSaddleGeo.rotateZ(Math.PI / 2);
    const wireGeo = new THREE.CylinderGeometry(0.015, 0.015, 3.15, 6);
    const bobGeo = new THREE.SphereGeometry(0.42, 20, 14);
    const dustPuffMat = new THREE.SpriteMaterial({
      map: assets.coronaTex,
      color: "#c9a368",
      transparent: true,
      opacity: 0.20,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const wingPosMatrix = new THREE.Matrix4();

    for (let gIdx = 0; gIdx < PENDULUM_APPROACH.length; gIdx++) {
      const [gx, gz, scale] = PENDULUM_APPROACH[gIdx];
      const gy = terrainHeightAt(gx, pyrZ + gz) - baseGroundY;

      const pushGatePart = (dst: THREE.BufferGeometry[], geo: THREE.BufferGeometry, lx: number, ly: number, lz: number) => {
        const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
        tmpObj.position.set(lx * scale, ly * scale, lz * scale);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.setScalar(scale);
        tmpObj.updateMatrix();
        wingPosMatrix.makeTranslation(gx, gy, gz);
        nonIdx.applyMatrix4(tmpObj.matrix).applyMatrix4(wingPosMatrix);
        dst.push(nonIdx);
      };

      pushGatePart(stoneParts, plinthPadGeo, 0, -0.10, 0);
      for (const pxSign of [-1, 1] as const) {
        const px = pxSign * 0.98;
        // Wind-drifted sand base collar + dark basalt step plinth + continuous tapered sandstone pylon + stone capital
        pushGatePart(sandParts, sandCollarGeo, px, 0.10, 0);
        pushGatePart(stoneParts, basePlinthGeo, px, 0.38, 0);
        pushGatePart(sandParts, shaftGeo, px, 2.26, 0);
        pushGatePart(stoneParts, fluteSpineGeo, px, 2.24, 0);
        pushGatePart(stoneParts, capitalFlareGeo, px, 4.18, 0);
        pushGatePart(sandParts, capitalAbacusGeo, px, 4.42, 0);
        // Heavy cast-bronze gimbal bracket corbel & mechanical anchor sheaves
        pushGatePart(ironParts, corbelGeo, px - pxSign * 0.26, 4.15, 0);
        pushGatePart(ironParts, pulleyGeo, px - pxSign * 0.28, 1.65, 0.15);
        pushGatePart(ironParts, pulleyGeo, px - pxSign * 0.28, 1.65, -0.15);
      }
      pushGatePart(ironParts, gimbalBeamGeo, 0, 4.15, 0);
      pushGatePart(ironParts, gimbalSaddleGeo, 0, 4.15, 0);

      host.pendulumGates.push({ x: gx, y: gy + 4.15 * scale, z: gz, scale });

      const dustPuff = new THREE.Sprite(dustPuffMat.clone());
      dustPuff.position.set(gx, gy + 0.62, gz);
      dustPuff.scale.set(1.85, 0.95, 1);
      host.pendulumDustSprites.push(dustPuff);
      monumentGroup.add(dustPuff);
    }
    dustPuffMat.dispose();

    // Batch the cables and bobs separately.
    host.pendulumWiresInstanced = new THREE.InstancedMesh(wireGeo, ironBronzeMat, host.pendulumGates.length * 2);
    host.pendulumWiresInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    host.pendulumWiresInstanced.frustumCulled = false;
    host.pendulumBobsInstanced = new THREE.InstancedMesh(bobGeo, ironBronzeMat, host.pendulumGates.length);
    host.pendulumBobsInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    host.pendulumBobsInstanced.castShadow = true;
    host.pendulumBobsInstanced.frustumCulled = false;
    // Subtle cast-bronze wear patina per bob so the colonnade gates do not read as clones
    const bobWear = new THREE.Color();
    for (let i = 0; i < host.pendulumGates.length; i++) {
      const w = 0.86 + hashIndex(i, 71) * 0.26;
      bobWear.setRGB(
        w,
        w * (0.95 + hashIndex(i, 72) * 0.08),
        w * (0.88 + hashIndex(i, 73) * 0.14),
      );
      host.pendulumBobsInstanced.setColorAt(i, bobWear);
    }
    if (host.pendulumBobsInstanced.instanceColor) {
      host.pendulumBobsInstanced.instanceColor.needsUpdate = true;
    }
    monumentGroup.add(host.pendulumWiresInstanced, host.pendulumBobsInstanced);
    sandCollarGeo.dispose();
    basePlinthGeo.dispose();
    shaftGeo.dispose();
    fluteSpineGeo.dispose();
    capitalFlareGeo.dispose();
    capitalAbacusGeo.dispose();
    corbelGeo.dispose();
    pulleyGeo.dispose();
    plinthPadGeo.dispose();
    gimbalBeamGeo.dispose();
    gimbalSaddleGeo.dispose();

    const mergedSand = mergeGeometries(sandParts, false);
    for (const g of sandParts) g.dispose();
    if (mergedSand) {
      const m = new THREE.Mesh(mergedSand, sandstoneMat);
      m.castShadow = true;
      m.receiveShadow = true;
      masonry.add(m);
    }
    const mergedStone = mergeGeometries(stoneParts, false);
    for (const g of stoneParts) g.dispose();
    if (mergedStone) {
      const m = new THREE.Mesh(mergedStone, monolithMat);
      m.castShadow = true;
      m.receiveShadow = true;
      masonry.add(m);
    }
    const mergedIron = mergeGeometries(ironParts, false);
    for (const g of ironParts) g.dispose();
    if (mergedIron) {
      const m = new THREE.Mesh(mergedIron, ironBronzeMat);
      m.castShadow = true;
      m.receiveShadow = true;
      masonry.add(m);
    }

    const mergedEnvStone = mergeGeometries(envStoneParts, false);
    for (const g of envStoneParts) g.dispose();
    if (mergedEnvStone) {
      const m = new THREE.Mesh(mergedEnvStone, monolithMat);
      m.castShadow = true;
      m.receiveShadow = true;
      monumentGroup.add(m);
    }
    const mergedEnvIron = mergeGeometries(envIronParts, false);
    for (const g of envIronParts) g.dispose();
    if (mergedEnvIron) {
      const m = new THREE.Mesh(mergedEnvIron, ironBronzeMat);
      m.castShadow = true;
      m.receiveShadow = true;
      monumentGroup.add(m);
    }

    host.group.add(monumentGroup);

  }
}
