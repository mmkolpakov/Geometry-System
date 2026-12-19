/**
 * Act 09 — Pocket Universe 647 & Morris–Thorne Wormhole:
 *  - `portal3d`: Canonical Death's End (Liu Cixin) 1 km² pastoral sanctuary diorama
 *    (Blender 4.5 PBR GLB: meadow, tilled dark soil, golden wheat, winding brook,
 *    whitewashed European cottage, wooden footbridge, orchard trees, sleek matte-black
 *    Gate/Door framing the live Morris–Thorne wormhole aperture, orbiting miniature
 *    artificial sun with warm golden shadows, and the fixed 5-kg crystal ecosphere
 *    with organic swimming goldfish resting on its pedestal).
 *  - `embedding`: Analytical Flamm Paraboloid (seam-free analytical normals & mass-fate
 *    coupled sheet) + live mass-return stream + Universe 647 miniature nested below.
 */

import * as THREE from "three";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  evaluatePocketMassLedger,
  morrisThorneEmbeddingZ,
} from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import {
  createWaveShellMaterial,
  WORMHOLE_PORTAL_FRAGMENT,
  WORMHOLE_PORTAL_VERTEX,
} from "../shaders";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "../types";

const RADIAL_SEGS = 28;
const ANGULAR_SEGS = 52;
const RINGS = RADIAL_SEGS * 2 + 1;
const VERT_COUNT = RINGS * (ANGULAR_SEGS + 1);

/** Exact terrain height matching scripts/build-pocket647-blender.py in Three.js Y-up (y_b = -z_t). */
function islandGroundY(x: number, z: number): number {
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

function buildOrganicFish(mat: THREE.Material): THREE.Group {
  const fish = new THREE.Group();
  // Streamlined ellipsoid body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), mat);
  body.scale.set(1.65, 0.78, 0.48);
  // Forked tail fin
  const tailGeo = new THREE.BufferGeometry();
  tailGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        -0.032, 0.0, 0.0, -0.068, 0.026, 0.0, -0.056, 0.0, 0.0,
        -0.032, 0.0, 0.0, -0.056, 0.0, 0.0, -0.068, -0.026, 0.0,
      ],
      3,
    ),
  );
  tailGeo.computeVertexNormals();
  const tail = new THREE.Mesh(tailGeo, mat);
  // Dorsal fin
  const dorsalGeo = new THREE.BufferGeometry();
  dorsalGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-0.012, 0.015, 0.0, 0.012, 0.014, 0.0, -0.008, 0.032, 0.0],
      3,
    ),
  );
  dorsalGeo.computeVertexNormals();
  const dorsal = new THREE.Mesh(dorsalGeo, mat);
  fish.add(body, tail, dorsal);
  return fish;
}

export class PocketUniverseScene implements ISceneController {
  readonly actId = "pocket-universe" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [2.75, 1.95, 3.65],
    target: [0, 0.22, -0.08],
    fov: 42,
    near: 0.1,
    far: 1400,
    minDistance: 0.25,
    maxDistance: 85,
  };

  private flammGroup = new THREE.Group();
  private throatSolid: THREE.Mesh;
  private throatWire: THREE.LineSegments;
  private einsteinRing: THREE.Mesh;
  private matterStream: THREE.Points;

  private sanctuaryGroup = new THREE.Group();
  private sanctuaryFallback = new THREE.Group();
  private portalApertureMesh: THREE.Mesh;
  private portalMat: THREE.ShaderMaterial;
  private miniSunMesh: THREE.Mesh;
  private miniSunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private supermembraneDome: THREE.Mesh;
  private ecoGroup = new THREE.Group();
  private ecoFishPivot = new THREE.Group();
  private ecoWorldPos = new THREE.Vector3();
  private gateWorldPos = new THREE.Vector3();
  private brookMat: THREE.MeshPhysicalMaterial;

  private disposed = false;
  private lastThroat = -1;
  private lastWithdrawnPct = -1;
  private cachedRecollapse = true;
  private lastFateRecollapse: boolean | null = null;
  private lastViewIsPortal: boolean | null = null;
  private lastShadowX = Number.NaN;
  private lastShadowY = Number.NaN;
  private lastShadowZ = Number.NaN;
  private streamPhase = 0;
  private readonly rMax = 2.75;

  constructor(ctx: EngineContext) {
    // 1. Morris–Thorne Flamm Paraboloid embedding sheet (shown in `embedding` mode)
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(VERT_COUNT * 3);
    const norm = new Float32Array(VERT_COUNT * 3);
    const cols = new Float32Array(VERT_COUNT * 3);
    const indices: number[] = [];

    const stride = ANGULAR_SEGS + 1;
    for (let ir = 0; ir < RINGS - 1; ir++) {
      for (let ia = 0; ia < ANGULAR_SEGS; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.setIndex(indices);

    this.throatSolid = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.48,
        metalness: 0.22,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const wireVertCount = ((RINGS - 1) * ANGULAR_SEGS + RINGS * ANGULAR_SEGS) * 2;
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(wireVertCount * 3), 3),
    );
    this.throatWire = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({
        color: "#8bc9e0",
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      }),
    );
    this.einsteinRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.018, 12, 72),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.05, 0.48) }),
    );
    this.einsteinRing.rotation.x = Math.PI / 2;

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(240 * 3), 3));
    this.matterStream = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(1.55, 1.18, 0.62),
        map: ctx.assets.coronaTex,
        size: 0.14,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.matterStream.frustumCulled = false;
    this.flammGroup.add(this.throatSolid, this.throatWire, this.einsteinRing, this.matterStream);
    this.flammGroup.scale.setScalar(0.56);
    this.flammGroup.position.set(0, 0.42, 0);
    this.group.add(this.flammGroup);

    // 2. Canonical Universe 647 Pastoral Sanctuary Diorama (Blender 4.5 PBR GLB)
    this.group.add(this.sanctuaryGroup);
    this.sanctuaryGroup.add(this.sanctuaryFallback);
    // Clean non-spiral fallback island while GLB decodes
    const fallbackSlab = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 0.92, 0.24, 16),
      new THREE.MeshStandardMaterial({ color: "#3b6b33", roughness: 0.92 }),
    );
    fallbackSlab.position.y = -0.12;
    fallbackSlab.receiveShadow = true;
    this.sanctuaryFallback.add(fallbackSlab);

    void ctx.assets
      .loadNormalizedGLB("./models/pocket_universe_647.glb", 1, {
        preserveScale: true,
        castShadow: true,
        receiveShadow: true,
      })
      .then((diorama) => {
        if (!diorama || this.disposed) return;
        this.sanctuaryFallback.visible = false;
        this.sanctuaryGroup.add(diorama);
        ctx.renderer.shadowMap.needsUpdate = true;
      });

    // Winding shimmering brook surface ribbon matching Blender channel x = 0.18 * sin(yb * 2.1 + 0.4) - 0.06
    const brookPts: number[] = [];
    const brookSegs = 28;
    const hw = 0.115;
    for (let i = 0; i < brookSegs; i++) {
      const z0 = -1.02 + (2.04 * i) / brookSegs;
      const z1 = -1.02 + (2.04 * (i + 1)) / brookSegs;
      const x0 = 0.18 * Math.sin(-z0 * 2.1 + 0.4) - 0.06;
      const x1 = 0.18 * Math.sin(-z1 * 2.1 + 0.4) - 0.06;
      const y = -0.022;
      brookPts.push(
        x0 - hw, y, z0, x0 + hw, y, z0, x1 + hw, y, z1,
        x0 - hw, y, z0, x1 + hw, y, z1, x1 - hw, y, z1,
      );
    }
    const brookGeo = new THREE.BufferGeometry();
    brookGeo.setAttribute("position", new THREE.Float32BufferAttribute(brookPts, 3));
    brookGeo.computeVertexNormals();
    this.brookMat = new THREE.MeshPhysicalMaterial({
      color: "#43a8c9",
      roughness: 0.1,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
      envMap: ctx.assets.envMap,
    });
    const brookMesh = new THREE.Mesh(brookGeo, this.brookMat);
    brookMesh.receiveShadow = true;
    this.sanctuaryGroup.add(brookMesh);

    // Subtle translucent supermembrane sky vault enclosing Universe 647
    this.supermembraneDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.42, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.56),
      createWaveShellMaterial(new THREE.Color(0.36, 0.72, 1.05), 0.1),
    );
    this.supermembraneDome.position.y = -0.06;
    this.sanctuaryGroup.add(this.supermembraneDome);

    // Morris–Thorne 3D portal aperture nestled inside the matte-black monolithic Gate/Door
    this.portalMat = new THREE.ShaderMaterial({
      vertexShader: WORMHOLE_PORTAL_VERTEX,
      fragmentShader: WORMHOLE_PORTAL_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uThroatB0: { value: 0.55 },
        uRecollapse: { value: 1.0 },
        uPortalCenter: { value: new THREE.Vector3(0, 0, 0) },
        uPortalScale: { value: 1.0 },
        uStarEnvMap: { value: ctx.assets.milkyWayTex },
        uHasStarEnv: { value: ctx.assets.milkyWayTex.image ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const gateY = islandGroundY(0, -0.64) - 0.01;
    this.portalApertureMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.365, 0.575),
      this.portalMat,
    );
    this.portalApertureMesh.position.set(0, gateY + 0.365, -0.64);
    this.sanctuaryGroup.add(this.portalApertureMesh);

    // Orbiting miniature artificial sun casting warm golden-hour shadows across cottage & furrows
    this.miniSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 20, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 1.48, 0.85) }),
    );
    const sunHalo = ctx.createCoronaSprite(5400, 0.75, 0.65);
    this.miniSunMesh.add(sunHalo);
    this.sanctuaryGroup.add(this.miniSunMesh);

    this.miniSunLight = new THREE.DirectionalLight("#ffe2b0", 2.35);
    this.miniSunLight.castShadow = true;
    const shSize = ctx.isSoftwareRenderer ? 1024 : 2048;
    this.miniSunLight.shadow.mapSize.set(shSize, shSize);
    this.miniSunLight.shadow.camera.near = 0.5;
    this.miniSunLight.shadow.camera.far = 14;
    this.miniSunLight.shadow.camera.left = -2.2;
    this.miniSunLight.shadow.camera.right = 2.2;
    this.miniSunLight.shadow.camera.top = 2.2;
    this.miniSunLight.shadow.camera.bottom = -2.2;
    this.miniSunLight.shadow.bias = -0.0004;
    this.miniSunLight.shadow.normalBias = 0.02;
    this.sanctuaryGroup.add(this.miniSunLight, this.miniSunLight.target);

    this.hemiLight = new THREE.HemisphereLight("#b8ddf7", "#486832", 0.78);
    this.sanctuaryGroup.add(this.hemiLight);

    // 3. Fixed 5-kg sealed crystal aquatic ecosphere resting on its obsidian/brass pedestal beside the Gate
    // (Scale is CONSTANT — never inflated or shrunk by macro-universe mass withdrawal!)
    const pedX = 0.58;
    const pedZ = -0.34;
    const pedTopY = islandGroundY(pedX, pedZ) - 0.01 + 0.22;
    this.ecoGroup.position.set(pedX, pedTopY + 0.142, pedZ);
    this.ecoGroup.scale.setScalar(0.54);

    const ecoShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 28, 18),
      new THREE.MeshPhysicalMaterial({
        color: "#e6f8ff",
        transparent: true,
        opacity: 0.26,
        roughness: 0.04,
        clearcoat: 1.0,
        ior: 1.48,
        metalness: 0.06,
        depthWrite: false,
        envMap: ctx.assets.envMap,
      }),
    );
    const waterBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.236, 24, 16, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.66),
      new THREE.MeshPhysicalMaterial({
        color: "#43b5da",
        transparent: true,
        opacity: 0.34,
        roughness: 0.08,
        depthWrite: false,
      }),
    );
    // Flat meniscus water surface cap closing the top of the aquatic volume
    const waterTopY = 0.236 * Math.cos(Math.PI * 0.34);
    const waterTopR = 0.236 * Math.sin(Math.PI * 0.34);
    const meniscus = new THREE.Mesh(
      new THREE.CircleGeometry(waterTopR, 28),
      new THREE.MeshPhysicalMaterial({
        color: "#8ce2fa",
        transparent: true,
        opacity: 0.44,
        roughness: 0.06,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    meniscus.rotation.x = -Math.PI / 2;
    meniscus.position.y = waterTopY;

    const fishMat = new THREE.MeshStandardMaterial({
      color: "#ffbe44",
      emissive: "#c96210",
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    const fish = buildOrganicFish(fishMat);
    fish.position.set(0.095, -0.02, 0);
    fish.rotation.y = Math.PI / 2;
    this.ecoFishPivot.add(fish);

    this.ecoGroup.add(waterBody, meniscus, this.ecoFishPivot, ecoShell);
    this.sanctuaryGroup.add(this.ecoGroup);

    this.updateSheetColors(true);
    this.updateThroatInPlace(0.55);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: false,
      ambientIntensity: 0.16,
      keyIntensity: 0.65,
      environmentIntensity: 0.38,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.28,
      bloomThreshold: 1.2,
      toneMappingExposure: 0.94,
      shadowMapEnabled: true,
      fog: null,
    };
  }

  private updateSheetColors(recollapsePreserved: boolean): void {
    const colAttr = this.throatSolid.geometry.attributes.color as THREE.BufferAttribute;
    const cUpper = new THREE.Color(recollapsePreserved ? "#56d4ef" : "#3a6592");
    const cThroat = new THREE.Color("#d0eaf5");
    const cLower = new THREE.Color(PALETTE.amber);
    const cTmp = new THREE.Color();

    let vIdx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const signed = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(signed);
      cTmp.copy(cThroat).lerp(signed >= 0 ? cUpper : cLower, t);
      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        colAttr.setXYZ(vIdx++, cTmp.r, cTmp.g, cTmp.b);
      }
    }
    colAttr.needsUpdate = true;
    (this.throatWire.material as THREE.LineBasicMaterial).color.set(
      recollapsePreserved ? "#8bc9e0" : "#5a7fa8",
    );
  }

  private updateThroatInPlace(b0: number): void {
    const geo = this.throatSolid.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const drCoeff = 2 * (this.rMax - b0);
    const dyCoeff = 2 * Math.sqrt(Math.max(1e-5, b0 * (this.rMax - b0)));

    let idx = 0;
    for (let ir = 0; ir < RINGS; ir++) {
      const s = (ir - RADIAL_SEGS) / RADIAL_SEGS;
      const t = Math.abs(s);
      const r = b0 + (this.rMax - b0) * t * t;
      const y = (s >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);

      // Exact C-infinity signed Flamm paraboloid meridian normal across the throat (s = 0)
      const drDs = drCoeff * s;
      const dyDs = dyCoeff;
      const nLen = Math.max(1e-6, Math.hypot(dyDs, drDs));
      const nr = -dyDs / nLen;
      const ny = drDs / nLen;

      for (let ia = 0; ia <= ANGULAR_SEGS; ia++) {
        const a = (ia / ANGULAR_SEGS) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        pos.setXYZ(idx, ca * r, y, sa * r);
        norm.setXYZ(idx, ca * nr, ny, sa * nr);
        idx++;
      }
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
    geo.computeBoundingSphere();

    const wirePos = this.throatWire.geometry.attributes.position as THREE.BufferAttribute;
    const stride = ANGULAR_SEGS + 1;
    let wIdx = 0;
    const pushSeg = (ia: number, ib: number) => {
      wirePos.setXYZ(wIdx++, pos.getX(ia), pos.getY(ia), pos.getZ(ia));
      wirePos.setXYZ(wIdx++, pos.getX(ib), pos.getY(ib), pos.getZ(ib));
    };
    for (let ir = 0; ir < RINGS; ir++) {
      for (let ia = 0; ia < ANGULAR_SEGS; ia++) {
        const a = ir * stride + ia;
        pushSeg(a, a + 1);
        if (ir < RINGS - 1) pushSeg(a, a + stride);
      }
    }
    wirePos.needsUpdate = true;
    this.throatWire.geometry.computeBoundingSphere();

    this.einsteinRing.position.y = 0.04;
    this.einsteinRing.scale.setScalar(b0 * 1.04);
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const b0 = state.wormholeThroat;
    const isPortal = state.wormholeView === "portal3d";

    this.flammGroup.visible = !isPortal;

    if (this.lastViewIsPortal !== isPortal) {
      this.lastViewIsPortal = isPortal;
      this.lastThroat = -1;
    }

    if (Math.abs(b0 - this.lastThroat) > 0.01) {
      this.lastThroat = b0;
      this.updateThroatInPlace(b0);
    }

    if (state.pocketMassWithdrawnPct !== this.lastWithdrawnPct) {
      this.lastWithdrawnPct = state.pocketMassWithdrawnPct;
      this.cachedRecollapse = evaluatePocketMassLedger(
        state.pocketMassWithdrawnPct,
      ).recollapsePreserved;
    }
    const recollapsePreserved = this.cachedRecollapse;
    if (recollapsePreserved !== this.lastFateRecollapse) {
      this.lastFateRecollapse = recollapsePreserved;
      this.updateSheetColors(recollapsePreserved);
    }

    // Update orbiting miniature artificial sun across warm pastoral sky arc
    const sunArc = 0.55 + Math.sin(elapsed * 0.14) * 0.52;
    const sx = Math.cos(sunArc) * 1.15;
    const sy = 0.85 + Math.sin(sunArc) * 0.42;
    const sz = Math.sin(sunArc) * 0.55 - 0.18;
    this.miniSunMesh.position.set(sx, sy, sz);
    this.miniSunLight.position.set(sx * 2.1, sy * 2.4, sz * 2.1 + 0.8);
    this.miniSunLight.intensity = recollapsePreserved ? 2.35 : 1.75;
    this.hemiLight.intensity = recollapsePreserved ? 0.78 : 0.52;
    const lsx = this.miniSunLight.position.x;
    const lsy = this.miniSunLight.position.y;
    const lsz = this.miniSunLight.position.z;
    if (
      !Number.isFinite(this.lastShadowX) ||
      Math.hypot(lsx - this.lastShadowX, lsy - this.lastShadowY, lsz - this.lastShadowZ) > 0.04
    ) {
      this.lastShadowX = lsx;
      this.lastShadowY = lsy;
      this.lastShadowZ = lsz;
      ctx.renderer.shadowMap.needsUpdate = true;
    }

    // Gentle living aquatic fish motion inside the constant 5-kg crystal ecosphere
    this.ecoFishPivot.rotation.y = elapsed * 0.95;
    this.ecoFishPivot.position.y = Math.sin(elapsed * 1.6) * 0.018;
    this.brookMat.roughness = 0.09 + 0.025 * Math.sin(elapsed * 2.2);

    // Update sanctuary transform BEFORE reading portal world position (eliminates 1-frame stale uPortalCenter)
    if (isPortal) {
      // Full-scale canonical Universe 647 pastoral sanctuary diorama
      this.sanctuaryGroup.position.set(0, 0, 0);
      this.sanctuaryGroup.scale.setScalar(1.0);
      this.sanctuaryGroup.rotation.y = Math.sin(elapsed * 0.08) * 0.14;
      this.supermembraneDome.visible = true;
    } else {
      // Flamm paraboloid embedding mode: sanctuary miniature nested cleanly beneath lower sheet
      const lowerZ = morrisThorneEmbeddingZ(this.rMax, b0);
      const flammScale = this.flammGroup.scale.y;
      const flammY = this.flammGroup.position.y;
      this.sanctuaryGroup.position.set(0, flammY - (lowerZ + 0.42) * flammScale, 0);
      this.sanctuaryGroup.scale.setScalar(0.42);
      this.sanctuaryGroup.rotation.y = elapsed * 0.18;
      this.supermembraneDome.visible = false;
    }
    this.sanctuaryGroup.updateMatrixWorld();

    // Update Morris–Thorne portal aperture shader
    this.portalApertureMesh.getWorldPosition(this.gateWorldPos);
    this.portalMat.uniforms.uTime.value = elapsed;
    this.portalMat.uniforms.uThroatB0.value = b0;
    this.portalMat.uniforms.uPortalScale.value = isPortal ? 1.0 : 0.42;
    this.portalMat.uniforms.uRecollapse.value = recollapsePreserved ? 1.0 : 0.0;
    this.portalMat.uniforms.uPortalCenter.value.copy(this.gateWorldPos);
    this.portalMat.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;

    if (isPortal) {
      this.ecoGroup.getWorldPosition(this.ecoWorldPos);
      this.ecoWorldPos.y += 0.24;
      const ptEco = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push({
        id: "pocket-eco-sphere",
        text: UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere,
        x: ptEco.x,
        y: ptEco.y,
        visible: ptEco.visible,
        accent: true,
      });

      this.portalApertureMesh.getWorldPosition(this.gateWorldPos);
      this.gateWorldPos.x -= 0.16;
      this.gateWorldPos.y += 0.48;
      const ptGate = ctx.projectToScreen(this.gateWorldPos);
      labelsOut.push({
        id: "pocket-throat",
        text: UI_STRINGS[state.locale].sceneLabels.wormholeThroat,
        x: ptGate.x,
        y: ptGate.y,
        visible: ptGate.visible,
      });
    } else {
      this.throatSolid.rotation.y = elapsed * 0.08;
      this.throatWire.rotation.y = elapsed * 0.08;

      const withdrawnPct = state.pocketMassWithdrawnPct;
      this.streamPhase = (this.streamPhase + dt * (0.075 + withdrawnPct * 0.0035)) % 1;
      const attr = this.matterStream.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        const phase = (i / attr.count + this.streamPhase) % 1;
        const signed = 1 - phase * 2;
        const t = Math.abs(signed);
        const r = b0 + (this.rMax - b0) * t * t;
        const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);
        const angle = i * 2.39996 + elapsed * 0.55 + phase * 3.0;
        attr.setXYZ(i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      }
      attr.needsUpdate = true;

      this.ecoGroup.getWorldPosition(this.ecoWorldPos);
      this.ecoWorldPos.y += 0.22;
      const ptEco = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push({
        id: "pocket-eco-sphere",
        text: UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere,
        x: ptEco.x,
        y: ptEco.y,
        visible: ptEco.visible,
        accent: true,
      });

      const flammScale = this.flammGroup.scale.y;
      const flammY = this.flammGroup.position.y;
      this.ecoWorldPos.set((b0 + 0.72) * flammScale, flammY + 0.22 * flammScale, 0.15 * flammScale);
      const ptThroat = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push({
        id: "pocket-throat",
        text: UI_STRINGS[state.locale].sceneLabels.wormholeThroat,
        x: ptThroat.x,
        y: ptThroat.y,
        visible: ptThroat.visible,
        accent: true,
      });
    }
  }

  onEnter(ctx: EngineContext): void {
    this.lastShadowX = Number.NaN;
    ctx.renderer.shadowMap.autoUpdate = false;
    ctx.renderer.shadowMap.needsUpdate = true;
  }

  onExit(ctx: EngineContext): void {
    ctx.renderer.shadowMap.autoUpdate = true;
    if (this.miniSunLight.shadow.map) {
      this.miniSunLight.shadow.map.dispose();
      this.miniSunLight.shadow.map = null;
    }
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    ctx.renderer.shadowMap.autoUpdate = true;
    ctx.disposeTree(this.group);
  }
}
