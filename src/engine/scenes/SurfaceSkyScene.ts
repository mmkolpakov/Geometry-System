/**
 * Act 03 — Trisolaris Planetary Surface Sky, Multi-Sun Lighting & Giant Pendulum Ziggurat.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { hashIndex } from "../../domain/random";
import { UI_STRINGS } from "../../content/uiStrings";
import type { ObservatoryState } from "../../state/observatoryStore";
import {
  SURFACE_CLOUDS_FRAGMENT,
  SURFACE_CLOUDS_VERTEX,
  SURFACE_SKY_FRAGMENT,
  SURFACE_SKY_VERTEX,
  SURFACE_WATER_FRAGMENT,
  SURFACE_WATER_VERTEX,
} from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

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
  const ridgeCrease =
    (1 - Math.abs(Math.sin(x * 0.09 + Math.cos(z * 0.07) * 1.4))) * 2.1;
  const bowl = Math.max(0, dist - 14) * 0.055;
  const lakeBowl = 0.28 * (1 - THREE.MathUtils.smoothstep(dist, 6.2, 9.6));
  let h = micro + basinBlend * (oct1 + oct2 + oct3 + ridgeCrease + bowl) - lakeBowl;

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
      if (dc < 0.82) {
        const bowlT = dc / 0.82;
        h -= depth * (1 - bowlT * bowlT);
      } else {
        const rimT = (dc - 0.82) / 0.63;
        h += depth * 0.38 * Math.sin(rimT * Math.PI);
      }
    }
  }
  const ziggDist = Math.hypot(x, z + 13.2);
  if (ziggDist < 6.4) {
    const padBlend = THREE.MathUtils.smoothstep(ziggDist, 3.2, 6.4);
    h = THREE.MathUtils.lerp(-0.18, h, padBlend);
  }
  return h - 0.14;
}

export class SurfaceSkyScene implements ISceneController {
  readonly actId = "surface-sky" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [0, 1.82, 0.15],
    target: [0, 2.28, -0.74],
    fov: 68,
    near: 0.1,
    far: 420,
    minDistance: 0.15,
    maxDistance: 0.15,
    minPolarAngle: Math.PI * 0.18,
    maxPolarAngle: Math.PI * 0.97,
    enablePan: false,
    zoomMode: "fov",
    minFov: 14,
    maxFov: 80,
    rotateSpeed: 0.85,
  };

  private readonly fog = new THREE.FogExp2("#141c2a", 0.0115);
  private skyDomeMat: THREE.ShaderMaterial;
  private cloudDomeMat: THREE.ShaderMaterial;
  private eraParticleMat: THREE.ShaderMaterial;
  private surfaceWaterMat: THREE.ShaderMaterial;
  private basinMirror: THREE.Mesh;
  private surfacePendulumPivots: THREE.Group[] = [];
  private surfaceSunLights: THREE.DirectionalLight[] = [];
  private shadowKeyLight: THREE.DirectionalLight;
  private surfaceHemiLight: THREE.HemisphereLight;
  private surfaceTerrainMat: THREE.MeshPhysicalMaterial;
  private cachedStarTemps = [0, 0, 0];
  private cachedStarRgb: [number, number, number][] = [
    [1, 1, 1],
    [1, 1, 1],
    [1, 1, 1],
  ];
  private smoothSkyDirs: THREE.Vector3[] = [
    new THREE.Vector3(0.4, 0.3, -0.85),
    new THREE.Vector3(-0.35, 0.25, -0.9),
    new THREE.Vector3(0.1, 0.45, -0.88),
  ];
  private surfaceYawOffsetRad = 0;
  private surfaceYawInitialized = false;
  private surfaceLastPreset = "";
  private lastSimTime = 0;
  private lastAimCounter = 0;
  private lastShadowX = 0;
  private lastShadowY = 0;
  private lastShadowZ = 0;
  private lastShadowI = -1;

  private tmpDir = new THREE.Vector3();
  private tmpPos = new THREE.Vector3();
  private tmpColA = new THREE.Color();
  private tmpColB = new THREE.Color();
  private tmpColC = new THREE.Color();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;

    this.skyDomeMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_SKY_VERTEX,
      fragmentShader: SURFACE_SKY_FRAGMENT,
      uniforms: {
        uStarDirs: {
          value: [
            new THREE.Vector3(0.4, 0.35, -0.84),
            new THREE.Vector3(-0.35, 0.22, -0.91),
            new THREE.Vector3(0.12, 0.48, -0.87),
          ],
        },
        uStarColors: {
          value: [
            new THREE.Color(...kelvinToLinearRgb(5850)),
            new THREE.Color(...kelvinToLinearRgb(4300)),
            new THREE.Color(...kelvinToLinearRgb(7900)),
          ],
        },
        uStarFlux: { value: [0.6, 0.35, 0.8] },
        uStarAngRad: { value: [0.025, 0.018, 0.032] },
        uTempNorm: { value: 0.45 },
        uDaylight: { value: 0.7 },
        uTime: ctx.uGlobalTime,
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(140, 48, 28), this.skyDomeMat));

    this.cloudDomeMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_CLOUDS_VERTEX,
      fragmentShader: SURFACE_CLOUDS_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uCloudTex: { value: assets.earthCloudsTex },
        uStarDirs: this.skyDomeMat.uniforms.uStarDirs,
        uStarColors: this.skyDomeMat.uniforms.uStarColors,
        uStarFlux: this.skyDomeMat.uniforms.uStarFlux,
        uTempNorm: { value: 0.45 },
        uDaylight: { value: 0.7 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const cloudDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 40, 20),
      this.cloudDomeMat,
    );
    cloudDome.renderOrder = 4;
    this.group.add(cloudDome);

    const planeGeo = new THREE.PlaneGeometry(240, 240, 112, 112);
    planeGeo.rotateX(-Math.PI / 2);
    const posAttr = planeGeo.attributes.position as THREE.BufferAttribute;
    const uvAttr = planeGeo.attributes.uv as THREE.BufferAttribute;
    const colArr = new Float32Array(posAttr.count * 3);
    const cBasin = new THREE.Color("#525d6b");
    const cSlope = new THREE.Color("#717d8c");
    const cRidge = new THREE.Color("#98a2ae");
    const cTmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      let x = posAttr.getX(i);
      let z = posAttr.getZ(i);
      const lenXZ = Math.hypot(x, z);
      if (lenXZ > 1e-4) {
        const rMax = 120;
        const rNorm = Math.min(1, lenXZ / rMax);
        const rNew = Math.pow(rNorm, 1.55) * rMax;
        x *= rNew / lenXZ;
        z *= rNew / lenXZ;
        posAttr.setX(i, x);
        posAttr.setZ(i, z);
      }
      // Match planar UV to warped XZ so foreground basalt grains have uniform texel scale
      uvAttr.setXY(i, x / 11.0, z / 11.0);
      const h = terrainHeightAt(x, z);
      posAttr.setY(i, h);
      const t = THREE.MathUtils.clamp((h + 0.5) / 5.5, 0, 1);
      const strata = 0.90 + 0.14 * Math.sin(h * 6.0 + x * 0.25);
      if (t < 0.4) cTmp.copy(cBasin).lerp(cSlope, t / 0.4);
      else cTmp.copy(cSlope).lerp(cRidge, (t - 0.4) / 0.6);
      cTmp.multiplyScalar(strata);
      colArr[3 * i] = cTmp.r;
      colArr[3 * i + 1] = cTmp.g;
      colArr[3 * i + 2] = cTmp.b;
    }
    planeGeo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    planeGeo.computeVertexNormals();

    this.surfaceTerrainMat = new THREE.MeshPhysicalMaterial({
      color: "#d6dce6",
      map: assets.terrainPBR.map,
      normalMap: assets.terrainPBR.normalMap,
      normalScale: new THREE.Vector2(0.68, 0.68),
      roughnessMap: assets.terrainPBR.roughnessMap,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      specularIntensity: 0.24,
      ior: 1.40,
      envMapIntensity: 0.0,
    });
    const terrain = new THREE.Mesh(planeGeo, this.surfaceTerrainMat);
    terrain.receiveShadow = true;
    this.group.add(terrain);

    this.surfaceWaterMat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_WATER_VERTEX,
      fragmentShader: SURFACE_WATER_FRAGMENT,
      uniforms: {
        uNormalMap: { value: assets.waterNormalTex },
        uRippleOffset: { value: new THREE.Vector2() },
        uStarDirs: this.skyDomeMat.uniforms.uStarDirs,
        uStarColors: this.skyDomeMat.uniforms.uStarColors,
        uStarFlux: this.skyDomeMat.uniforms.uStarFlux,
        uHorizonColor: { value: new THREE.Color("#26384d") },
        uDaylight: { value: 0.7 },
        uOpacity: { value: 0.84 },
        uShoreRadius: { value: 9.0 },
      },
      transparent: true,
      depthWrite: false,
    });
    this.basinMirror = new THREE.Mesh(new THREE.CircleGeometry(9.2, 64), this.surfaceWaterMat);
    this.basinMirror.rotation.x = -Math.PI / 2;
    this.basinMirror.position.y = -0.21;
    this.group.add(this.basinMirror);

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
        color: "#808b9a",
        map: assets.terrainPBR.map,
        normalMap: assets.terrainPBR.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.95,
        metalness: 0.0,
        specularIntensity: 0.22,
        envMapIntensity: 0.0,
      }),
      84,
    );
    rocksInst.castShadow = true;
    rocksInst.receiveShadow = true;
    const rockDummy = new THREE.Object3D();
    const rockCol = new THREE.Color();
    for (let i = 0; i < 84; i++) {
      const u = hashIndex(i, 1);
      const v = hashIndex(i, 2);
      const dist = 10.6 + u * 22.0;
      const ang = v * Math.PI * 2;
      const rx = Math.cos(ang) * dist;
      const rz = Math.sin(ang) * dist;
      const gy = terrainHeightAt(rx, rz);
      const s = 0.45 + ((i * 19) % 11) * 0.14;
      rockDummy.position.set(rx, gy + s * 0.16, rz);
      rockDummy.rotation.set(u * 0.4, ang + v * 3.1, (u - 0.5) * 0.3);
      rockDummy.scale.set(s * 1.35, s * 0.68, s);
      rockDummy.updateMatrix();
      rocksInst.setMatrixAt(i, rockDummy.matrix);
      const shade = 0.78 + hashIndex(i, 9) * 0.42;
      rockCol.setRGB(shade, shade * 0.98, shade * 0.96);
      rocksInst.setColorAt(i, rockCol);
    }
    rocksInst.instanceMatrix.needsUpdate = true;
    if (rocksInst.instanceColor) rocksInst.instanceColor.needsUpdate = true;
    this.group.add(rocksInst);

    // 5-Tier Stepped Obsidian Giant Pendulum Ziggurat Pyramid + 4 Flanking Pendulums (merged static draw calls)
    const pyramidGroup = new THREE.Group();
    const pyrZ = -13.2;
    pyramidGroup.position.set(0, terrainHeightAt(0, pyrZ) - 0.15, pyrZ);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: "#2c3442",
      normalMap: assets.metalNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      metalness: 0.1,
      roughness: 0.9,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: "#c99a52",
      metalness: 0.78,
      roughness: 0.28,
    });

    const obsParts: THREE.BufferGeometry[] = [];
    const brzParts: THREE.BufferGeometry[] = [];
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

    // Deep obsidian anchor plinth so ziggurat bottom tier never clips on terrain slope
    const plinthGeo = new THREE.BoxGeometry(6.2, 1.1, 6.2);
    pushPart(obsParts, plinthGeo, 0, -0.55, 0);
    plinthGeo.dispose();

    const spireSpecs: [number, number, number][] = [
      [-18, -36, 4.2],
      [21, -38, 4.8],
      [-32, -26, 3.6],
      [34, -22, 3.9],
    ];
    for (let si = 0; si < spireSpecs.length; si++) {
      const [sx, sz, sh] = spireSpecs[si];
      const groundMin = Math.min(
        terrainHeightAt(sx, sz),
        terrainHeightAt(sx - 1.2, sz - 1.2),
        terrainHeightAt(sx + 1.2, sz + 1.2),
        terrainHeightAt(sx - 1.2, sz + 1.2),
        terrainHeightAt(sx + 1.2, sz - 1.2),
      );
      const embedDepth = 1.05;
      const totalH = sh + embedDepth;
      // Jagged displaced volcanic basalt monoliths sunk deeply into terrain slope
      const spireGeo = new THREE.DodecahedronGeometry(1.0, 1);
      const spPos = spireGeo.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < spPos.count; v++) {
        const vx = spPos.getX(v);
        const vy = spPos.getY(v);
        const vz = spPos.getZ(v);
        const taper = THREE.MathUtils.clamp(0.82 - vy * 0.48, 0.2, 1.3);
        const crag = 0.78 + 0.36 * Math.sin(vx * 4.7 + si * 2.1) * Math.cos(vz * 5.3 + vy * 3.2);
        spPos.setXYZ(v, vx * 0.9 * taper * crag, (vy + 1.0) * 0.5 * totalH, vz * 0.84 * taper * crag);
      }
      spireGeo.computeVertexNormals();
      pushPart(
        obsParts,
        spireGeo,
        sx,
        groundMin - embedDepth - pyramidGroup.position.y,
        sz - pyrZ,
        0.04 * (si % 2 === 0 ? 1 : -1),
        si * 1.2,
        0.06 * (si - 1.5),
      );
      spireGeo.dispose();
    }

    const tierWidths = [5.6, 4.5, 3.4, 2.35, 1.35];
    const tierHeights = [0.68, 0.66, 0.64, 0.62, 0.58];
    let curY = 0;
    for (let t = 0; t < tierWidths.length; t++) {
      const w = tierWidths[t];
      const h = tierHeights[t];
      const stepGeo = new THREE.CylinderGeometry(w * 0.66, w * 0.72, h, 4);
      pushPart(obsParts, stepGeo, 0, curY + h * 0.5, 0, 0, Math.PI / 4, 0);
      stepGeo.dispose();

      const trimGeo = new THREE.CylinderGeometry(w * 0.67, w * 0.67, 0.045, 4);
      pushPart(brzParts, trimGeo, 0, curY + h - 0.02, 0, 0, Math.PI / 4, 0);
      trimGeo.dispose();
      curY += h;
    }

    const compassGeo = new THREE.RingGeometry(0.42, 0.48, 36);
    pushPart(brzParts, compassGeo, 0, curY + 0.01, 0, -Math.PI / 2, 0, 0);
    compassGeo.dispose();

    const apexGeo = new THREE.ConeGeometry(0.24, 0.78, 4);
    pushPart(brzParts, apexGeo, 0, curY + 0.38, 0, 0, Math.PI / 4, 0);
    apexGeo.dispose();

    // Central Monumental Axial Foucault Gantry & Primary Brass Pendulum towering above Ziggurat sanctuary
    const mainPillarH = 6.2;
    const mainPillarGeo = new THREE.CylinderGeometry(0.11, 0.18, mainPillarH, 6);
    pushPart(obsParts, mainPillarGeo, -1.55, curY + mainPillarH * 0.46, 0, 0, 0, -0.18);
    pushPart(obsParts, mainPillarGeo, 1.55, curY + mainPillarH * 0.46, 0, 0, 0, 0.18);
    mainPillarGeo.dispose();

    const mainArchGeo = new THREE.BoxGeometry(2.35, 0.2, 0.32);
    pushPart(brzParts, mainArchGeo, 0, curY + mainPillarH * 0.92, 0);
    mainArchGeo.dispose();

    const axialPivot = new THREE.Group();
    axialPivot.position.set(0, curY + mainPillarH * 0.90, 0);
    const axialCable = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 4.35, 8), bronzeMat);
    axialCable.position.y = -2.175;
    const axialBob = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 2), bronzeMat);
    axialBob.position.y = -4.35;
    axialBob.castShadow = true;
    axialPivot.add(axialCable, axialBob);
    this.surfacePendulumPivots.push(axialPivot);
    pyramidGroup.add(axialPivot);

    const gantryDist = 3.25;
    const gantryHeight = 4.35;
    const pillarGeo = new THREE.CylinderGeometry(0.085, 0.14, gantryHeight, 6);
    const crownGeo = new THREE.BoxGeometry(2.15, 0.14, 0.24);
    const cableGeo = new THREE.CylinderGeometry(0.016, 0.016, 2.85, 8);
    const bobGeo = new THREE.OctahedronGeometry(0.24, 1);

    const rotMatY = new THREE.Matrix4();
    const bakeRotated = (
      dst: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      sideAngle: number,
      px: number,
      py: number,
      pz: number,
      rx = 0,
    ) => {
      const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
      tmpObj.position.set(px, py, pz);
      tmpObj.rotation.set(rx, 0, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      rotMatY.makeRotationY(sideAngle);
      nonIdx.applyMatrix4(tmpObj.matrix).applyMatrix4(rotMatY);
      dst.push(nonIdx);
    };

    for (let side = 0; side < 4; side++) {
      const sideAngle = (side * Math.PI) / 2;
      bakeRotated(obsParts, pillarGeo, sideAngle, -0.95, gantryHeight * 0.48, gantryDist, -0.14);
      bakeRotated(obsParts, pillarGeo, sideAngle, 0.95, gantryHeight * 0.48, gantryDist, -0.14);
      bakeRotated(brzParts, crownGeo, sideAngle, 0, gantryHeight * 0.94, gantryDist - 0.34);

      const flank = new THREE.Group();
      flank.rotation.y = sideAngle;
      const pivot = new THREE.Group();
      pivot.position.set(0, gantryHeight * 0.92, gantryDist - 0.28);
      const cable = new THREE.Mesh(cableGeo, bronzeMat);
      cable.position.y = -1.425;
      const bob = new THREE.Mesh(bobGeo, bronzeMat);
      bob.position.y = -2.85;
      bob.castShadow = true;
      pivot.add(cable, bob);

      this.surfacePendulumPivots.push(pivot);
      flank.add(pivot);
      pyramidGroup.add(flank);
    }
    pillarGeo.dispose();
    crownGeo.dispose();

    const mergedObsGeo = mergeGeometries(obsParts, false);
    for (const g of obsParts) g.dispose();
    if (mergedObsGeo) {
      const obsMesh = new THREE.Mesh(mergedObsGeo, obsidianMat);
      obsMesh.castShadow = true;
      obsMesh.receiveShadow = true;
      pyramidGroup.add(obsMesh);
    }
    const mergedBrzGeo = mergeGeometries(brzParts, false);
    for (const g of brzParts) g.dispose();
    if (mergedBrzGeo) {
      const brzMesh = new THREE.Mesh(mergedBrzGeo, bronzeMat);
      brzMesh.castShadow = true;
      brzMesh.receiveShadow = true;
      pyramidGroup.add(brzMesh);
    }

    this.group.add(pyramidGroup);

    this.surfaceHemiLight = new THREE.HemisphereLight("#6a8eb8", "#1f2630", 0.55);
    this.group.add(this.surfaceHemiLight);

    const temps = [5850, 4300, 7900];
    const shadowSize = ctx.isSoftwareRenderer ? 512 : 1024;

    this.shadowKeyLight = new THREE.DirectionalLight("#ffffff", 0);
    this.shadowKeyLight.castShadow = true;
    this.shadowKeyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.shadowKeyLight.shadow.camera.near = 1;
    this.shadowKeyLight.shadow.camera.far = 115;
    this.shadowKeyLight.shadow.camera.left = -28;
    this.shadowKeyLight.shadow.camera.right = 28;
    this.shadowKeyLight.shadow.camera.top = 28;
    this.shadowKeyLight.shadow.camera.bottom = -28;
    this.shadowKeyLight.shadow.bias = -0.0005;
    this.shadowKeyLight.shadow.normalBias = 0.05;
    this.shadowKeyLight.target.position.set(0, 0, pyrZ);
    this.group.add(this.shadowKeyLight, this.shadowKeyLight.target);

    for (let i = 0; i < 3; i++) {
      const [lr, lg, lb] = kelvinToLinearRgb(temps[i]);
      this.cachedStarTemps[i] = temps[i];
      this.cachedStarRgb[i] = [lr, lg, lb];
      const dLight = new THREE.DirectionalLight(new THREE.Color(lr, lg, lb), 1.4);
      dLight.castShadow = false;
      dLight.target.position.set(0, 0, pyrZ * 0.65);
      this.group.add(dLight, dLight.target);
      this.surfaceSunLights.push(dLight);
    }

    // GPU Era Atmosphere Particles: crystalline ice flakes in cold eras -> drifting embers in scorch eras
    const pCount = 180;
    const pPos = new Float32Array(pCount * 3);
    const pSeed = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const u = hashIndex(i, 21);
      const v = hashIndex(i, 22);
      const w = hashIndex(i, 23);
      pSeed[3 * i] = (u - 0.5) * 32;
      pSeed[3 * i + 1] = v * 12;
      pSeed[3 * i + 2] = (w - 0.5) * 32;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("aSeed", new THREE.BufferAttribute(pSeed, 3));
    this.eraParticleMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uTempNorm;
        varying float vAlpha;
        void main() {
          float dirY = uTempNorm > 0.55 ? 0.55 : -0.65;
          float py = mod(aSeed.y + uTime * dirY, 12.0);
          float px = aSeed.x + sin(uTime * 0.6 + aSeed.z) * 0.85;
          float pz = aSeed.z + cos(uTime * 0.5 + aSeed.x) * 0.85;
          vAlpha = smoothstep(0.0, 2.0, py) * (1.0 - smoothstep(9.5, 12.0, py));
          vec4 mv = modelViewMatrix * vec4(px, py, pz, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 1.5, 6.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTempNorm;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r = length(uv);
          if (r > 0.5) discard;
          float soft = exp(-r * r * 14.0);
          vec3 iceCol = vec3(0.75, 0.90, 1.15);
          vec3 emberCol = vec3(1.45, 0.58, 0.16);
          vec3 col = mix(iceCol, emberCol, smoothstep(0.32, 0.78, uTempNorm));
          float eraGate = abs(uTempNorm - 0.45) * 1.45;
          gl_FragColor = vec4(col, soft * vAlpha * clamp(eraGate, 0.18, 0.65));
        }
      `,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uTempNorm: { value: 0.45 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const eraParticles = new THREE.Points(pGeo, this.eraParticleMat);
    eraParticles.frustumCulled = false;
    this.group.add(eraParticles);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: true,
      ambientIntensity: 0.16,
      keyIntensity: 0,
      // Zero out cosmic space PMREM reflection leakage on planetary rock & lake
      environmentIntensity: 0.0,
      showAmbientStars: false,
      showMilkyWay: false,
      bloomStrength: 0.22,
      shadowMapEnabled: true,
      fog: this.fog,
    };
  }

    onEnter(ctx: EngineContext, _state: ObservatoryState): void {
      this.surfaceYawInitialized = false;
      this.lastShadowI = -1;
      ctx.renderer.shadowMap.autoUpdate = false;
    }

    onExit(ctx: EngineContext): void {
      ctx.renderer.shadowMap.autoUpdate = true;
      if (this.shadowKeyLight.shadow.map) {
        this.shadowKeyLight.shadow.map.dispose();
        this.shadowKeyLight.shadow.map = null;
      }
    }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const sky = state.sim.sky;
    const tempNorm = Math.max(0, Math.min(1, (sky.equilibriumTempK - 165) / 210));
    this.skyDomeMat.uniforms.uTempNorm.value = tempNorm;

    const simReset = state.sim.time < this.lastSimTime - 0.4;
    this.lastSimTime = state.sim.time;

    if (!this.surfaceYawInitialized || this.surfaceLastPreset !== state.triplePreset || simReset) {
      this.surfaceLastPreset = state.triplePreset;
      this.surfaceYawInitialized = true;
      let sumSin = 0;
      let sumCos = 0;
      let countAbove = 0;
      for (const s of sky.stars) {
        if (s.altitudeDeg > -5) {
          const r = THREE.MathUtils.degToRad(s.azimuthDeg);
          sumSin += Math.sin(r);
          sumCos += Math.cos(r);
          countAbove++;
        }
      }
      if (countAbove > 0 && Math.hypot(sumSin, sumCos) > 1e-4) {
        this.surfaceYawOffsetRad = Math.atan2(sumSin, sumCos);
      } else {
        let best = sky.stars[0];
        for (const s of sky.stars) {
          if (s.altitudeDeg > (best?.altitudeDeg ?? -90)) best = s;
        }
        this.surfaceYawOffsetRad = best
          ? THREE.MathUtils.degToRad(best.azimuthDeg)
          : 0;
      }
      for (let i = 0; i < 3; i++) {
        const s = sky.stars[i];
        if (!s) continue;
        const alt = THREE.MathUtils.degToRad(s.altitudeDeg);
        const az = THREE.MathUtils.degToRad(s.azimuthDeg) - this.surfaceYawOffsetRad;
        this.smoothSkyDirs[i]
          .set(
            Math.cos(alt) * Math.sin(az),
            Math.sin(alt),
            -Math.cos(alt) * Math.cos(az),
          )
          .normalize();
      }
    }

    const dirs = this.skyDomeMat.uniforms.uStarDirs.value as THREE.Vector3[];
    const cols = this.skyDomeMat.uniforms.uStarColors.value as THREE.Color[];
    const fluxes = this.skyDomeMat.uniforms.uStarFlux.value as number[];
    const angRads = this.skyDomeMat.uniforms.uStarAngRad.value as number[];

    let daylightAccum = 0;
    let dominantSunIdx = 0;
    let dominantWeight = -1;
    const dirAlpha = 1 - Math.exp(-dt * 9.0);
    const ui = UI_STRINGS[state.locale];

    for (let i = 0; i < 3; i++) {
      const s = sky.stars[i];
      const dLight = this.surfaceSunLights[i];
      if (!s) continue;

      const alt = THREE.MathUtils.degToRad(s.altitudeDeg);
      const az = THREE.MathUtils.degToRad(s.azimuthDeg) - this.surfaceYawOffsetRad;
      this.tmpDir
        .set(
          Math.cos(alt) * Math.sin(az),
          Math.sin(alt),
          -Math.cos(alt) * Math.cos(az),
        )
        .normalize();
      this.smoothSkyDirs[i].lerp(this.tmpDir, dirAlpha).normalize();
      const dir = this.smoothSkyDirs[i];

      dirs[i].copy(dir);
      if (this.cachedStarTemps[i] !== s.tempK) {
        this.cachedStarTemps[i] = s.tempK;
        this.cachedStarRgb[i] = kelvinToLinearRgb(s.tempK);
      }
      const [lr, lg, lb] = this.cachedStarRgb[i];
      cols[i].setRGB(lr, lg, lb);
      fluxes[i] = s.flux;

      // Logarithmic angular radius mapping across [0.06° .. 14°] so close suns tower realistically
      const clampedDeg = THREE.MathUtils.clamp(
        0.14 + Math.log1p(Math.max(0, s.angularRadiusDeg) * 3.8) * 1.95,
        0.06,
        14.0,
      );
      angRads[i] = THREE.MathUtils.degToRad(clampedDeg);

      const elev = Math.max(0, dir.y);
      const w = elev * Math.min(2.2, s.flux + 0.15);
      daylightAccum += w;
      if (w > dominantWeight) {
        dominantWeight = w;
        dominantSunIdx = i;
      }

      // Beer-Lambert atmospheric extinction warms only low-horizon suns naturally
      const airMass = 1 / (Math.max(0.018, dir.y) + 0.09);
      const excessAir = Math.max(0, airMass - 1.0);
      const extR = Math.exp(-(0.023 + 0.016) * excessAir);
      const extG = Math.exp(-(0.053 + 0.018) * excessAir);
      const extB = Math.exp(-(0.13 + 0.023) * excessAir);

      if (dLight) {
        dLight.position.set(dir.x * 45, Math.max(0.2, dir.y * 45), dir.z * 45);
        dLight.color.setRGB(lr * (0.35 + 0.65 * extR), lg * (0.35 + 0.65 * extG), lb * (0.35 + 0.65 * extB));
        dLight.intensity =
          dir.y > 0.005
            ? THREE.MathUtils.clamp(0.45 + Math.sqrt(s.flux) * 1.4, 0.4, 2.8) *
              THREE.MathUtils.smoothstep(dir.y, 0.0, 0.25)
            : 0;
      }

      if (dir.y > 0.02) {
        const domeR = 132;
        const discR = domeR * Math.sin(angRads[i]);
        this.tmpPos.set(dir.x * domeR, dir.y * domeR, dir.z * domeR);
        this.tmpPos.y = Math.max(1.5, this.tmpPos.y - discR * 1.15);
        const scr = ctx.projectToScreen(this.tmpPos);
        const sunLetter = String.fromCharCode(65 + i);
        labelsOut.push({
          id: `sky-sun-${i}`,
          text: `${ui.sunWord} ${sunLetter}`,
          subtext: `${s.tempK} K`,
          x: scr.x,
          y: scr.y,
          visible: scr.visible,
          accent: i === 0,
        });
      }
    }

    // Route the dominant sky sun through one constant shadow-casting DirectionalLight
    // to eliminate shader-recompilation flicker and avoid double-lighting.
    const domLight = this.surfaceSunLights[dominantSunIdx];
    if (domLight) {
      this.shadowKeyLight.position.set(
        domLight.position.x,
        Math.max(2.5, domLight.position.y),
        domLight.position.z,
      );
      this.shadowKeyLight.color.copy(domLight.color);
      this.shadowKeyLight.intensity = domLight.intensity;
      domLight.intensity = 0;
    } else {
      this.shadowKeyLight.intensity = 0;
    }

    const sk = this.shadowKeyLight;
    if (
      Math.abs(sk.position.x - this.lastShadowX) > 0.045 ||
      Math.abs(sk.position.y - this.lastShadowY) > 0.045 ||
      Math.abs(sk.position.z - this.lastShadowZ) > 0.045 ||
      Math.abs(sk.intensity - this.lastShadowI) > 0.02
    ) {
      this.lastShadowX = sk.position.x;
      this.lastShadowY = sk.position.y;
      this.lastShadowZ = sk.position.z;
      this.lastShadowI = sk.intensity;
      ctx.renderer.shadowMap.needsUpdate = true;
    }

    const daylight = THREE.MathUtils.clamp(daylightAccum * 1.1, 0.015, 1.0);
    this.skyDomeMat.uniforms.uDaylight.value = daylight;
    this.cloudDomeMat.uniforms.uTime.value = elapsed;
    this.cloudDomeMat.uniforms.uTempNorm.value = tempNorm;
    this.cloudDomeMat.uniforms.uDaylight.value = daylight;
    this.eraParticleMat.uniforms.uTempNorm.value = tempNorm;

    if (state.surfaceAimCounter !== this.lastAimCounter && state.surfaceAimTarget) {
      this.lastAimCounter = state.surfaceAimCounter;
      if (state.surfaceAimTarget === "ziggurat") {
        ctx.aimCameraAtDirection(this.tmpPos.set(0, 0.08, -1).normalize(), 58);
      } else {
        const sunIdx = state.surfaceAimTarget === "sun-0" ? 0 : state.surfaceAimTarget === "sun-1" ? 1 : 2;
        const targetDir = this.smoothSkyDirs[sunIdx];
        if (targetDir) {
          this.tmpPos.copy(targetDir);
          if (this.tmpPos.y < 0.04) {
            this.tmpPos.y = 0.04;
            this.tmpPos.normalize();
          }
          ctx.aimCameraAtDirection(this.tmpPos, 38);
        }
      }
    }

    this.tmpColA.setRGB(0.055, 0.095, 0.165);
    this.tmpColB.setRGB(0.11, 0.17, 0.26);
    this.tmpColC.setRGB(0.32, 0.14, 0.065);
    if (tempNorm < 0.5) {
      this.fog.color.copy(this.tmpColA).lerp(this.tmpColB, tempNorm * 2);
    } else {
      this.fog.color.copy(this.tmpColB).lerp(this.tmpColC, (tempNorm - 0.5) * 2);
    }
    this.fog.color.multiplyScalar(0.1 + 0.9 * daylight);
    this.surfaceHemiLight.intensity = 0.06 + 0.86 * daylight;
    this.surfaceHemiLight.color.copy(this.fog.color).lerp(this.tmpColB, 0.4);

    this.tmpColA.set("#cad8e8");
    this.tmpColB.set("#e2e7ee");
    this.tmpColC.set("#dfb49c");
    this.surfaceTerrainMat.color.copy(
      tempNorm < 0.5
        ? this.tmpColA.lerp(this.tmpColB, tempNorm * 2)
        : this.tmpColB.lerp(this.tmpColC, (tempNorm - 0.5) * 2),
    );
    // Keep mineral basalt strictly matte (never drop below 0.90)
    this.surfaceTerrainMat.roughness = tempNorm < 0.35 ? 0.92 + tempNorm * 0.14 : 0.98;

    const waterEvap = THREE.MathUtils.smoothstep(tempNorm, 0.42, 0.90);
    const wOpacity = tempNorm < 0.4 ? 0.86 : Math.max(0.0, 0.86 - waterEvap * 0.86);
    this.basinMirror.visible = wOpacity > 0.015;
    // Recede shoreline naturally along bowl depth rather than shrinking a hard flat disc
    this.basinMirror.position.y = THREE.MathUtils.lerp(-0.21, -0.52, waterEvap);
    this.surfaceWaterMat.uniforms.uDaylight.value = daylight;
    this.surfaceWaterMat.uniforms.uOpacity.value = wOpacity;
    this.surfaceWaterMat.uniforms.uShoreRadius.value = THREE.MathUtils.lerp(9.0, 5.4, waterEvap);
    (this.surfaceWaterMat.uniforms.uHorizonColor.value as THREE.Color).copy(this.fog.color);
    const ripple = this.surfaceWaterMat.uniforms.uRippleOffset.value as THREE.Vector2;
    ripple.x = (ripple.x + dt * 0.015) % 1;
    ripple.y = (ripple.y + dt * 0.01) % 1;

    for (let i = 0; i < this.surfacePendulumPivots.length; i++) {
      const p = this.surfacePendulumPivots[i];
      if (i === 0) {
        // Monumental axial Foucault pendulum slowly precessing in 2D plane above sanctuary compass
        p.rotation.z = Math.sin(elapsed * 0.62) * 0.34;
        p.rotation.x = Math.cos(elapsed * 0.62) * 0.08 * Math.sin(elapsed * 0.14);
      } else {
        p.rotation.z = Math.sin(elapsed * 0.82 + i * 0.65) * 0.28;
      }
    }
  }

  dispose(ctx: EngineContext): void {
    ctx.renderer.shadowMap.autoUpdate = true;
    if (this.shadowKeyLight.shadow.map) {
      this.shadowKeyLight.shadow.map.dispose();
      this.shadowKeyLight.shadow.map = null;
    }
    ctx.disposeTree(this.group);
  }
}
