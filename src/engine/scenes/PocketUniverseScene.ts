/**
 * Act 09 — Pocket Universe 647 & Morris–Thorne Wormhole:
 *  - `portal3d`: Canonical Death's End (Liu Cixin) enclosed 1 km² pastoral sanctuary
 *    (Blender 4.5 PBR GLB cottage, footbridge, pasture fence, branching deciduous orchard
 *    trees, obsidian Gate/Door, and human-scale plinth — seamlessly embedded inside a
 *    continuous sunlit rolling-hills landscape under a procedural Rayleigh/cumulus sky vault
 *    with subtle supermembrane zenith resonance, custom GLSL flowing brook, GPU-instanced
 *    wind-swaying wheat & meadow grass, drifting sunlit pollen & hearth smoke, orbiting
 *    miniature artificial sun with crisp shadows, refracting 5-kg sealed crystal ecosphere
 *    with oxygen bubbles & swimming goldfish, and an opaque relativistic Doorway looking OUT
 *    into the pitch-black dying Great Universe).
 *  - `embedding`: Analytical 2D radial Flamm Paraboloid metric cross-section diagram
 *    (seam-free analytical normals & mass-fate coupled sheet) + live mass-return stream +
 *    Universe 647 miniature nested below.
 */

import * as THREE from "three";
import { SceneLabels } from "../sceneLabels";
import { UI_STRINGS } from "../../content/uiStrings";
import { syncPocketConsequence } from "../../state/consequences/pocket";
import { computePocket647LayoutHash } from "../../data/layoutHash";
import { buildPastoralValley, buildPocketTerrain, islandGroundY, pastoralTerrainY, POCKET647_LAYOUT } from "./pocket/PocketTerrainBuilder";
import { buildPocketPortal, PocketStructuresBuilder } from "./pocket/PocketStructuresBuilder";
export { evaluatePastoralRidgeHeights } from "./pocket/PocketTerrainBuilder";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import {
  BILLION_POCKET_ECOSPHERE_DELTA_OMEGA,
  evaluatePocketMassLedger,
  formatDeltaOmegaScientific,
  morrisThorneEmbeddingZ,
  type PocketMassLedgerResult,
} from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { PALETTE } from "../palette";
import { createRadialPsfPointsMaterial } from "../shaders/materialRegistry";
import "../shaders/pocketUniverse";
export * from "../shaders/pocketUniverse";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";

const POCKET647_LAYOUT_HASH = computePocket647LayoutHash(POCKET647_LAYOUT);
export const POCKET647_SUN_DIRECTION = new THREE.Vector3(0.76, 0.36, -0.54).normalize();
export const POCKET647_SHADOW_FRUSTUM = 1.45;
export const POCKET647_MINI_SUN_CAST_SHADOW = true;
export const POCKET647_HORIZON_HAZE_WARM = [0.86, 0.46, 0.22] as const;
export const POCKET647_HORIZON_HAZE_COOL = [0.32, 0.21, 0.24] as const;

/** Minimum allowed camera Y in portal3d view so OrbitControls can never dip underground or flip the valley. */
export function computePocketCameraFloorY(x: number, z: number): number {
  const cx = Math.max(-1.24, Math.min(1.24, x));
  const cz = Math.max(-1.24, Math.min(1.24, z));
  const groundY =
    Math.hypot(x, z) <= 1.24
      ? islandGroundY(x, z)
      : Math.max(islandGroundY(cx, cz), pastoralTerrainY(x, z));
  return groundY + 0.16;
}

export function shouldRefreshPocketShadowMap(
  isPortal: boolean,
  lsx: number,
  lsy: number,
  lsz: number,
  lastShadowX: number,
  lastShadowY: number,
  lastShadowZ: number,
): boolean {
  if (!isPortal) return false;
  if (!Number.isFinite(lastShadowX)) return true;
  return (
    Math.hypot(lsx - lastShadowX, lsy - lastShadowY, lsz - lastShadowZ) > 0.04
  );
}

export function configurePocket647SunShadow(
  light: THREE.DirectionalLight,
  mapSize: number,
): void {
  light.castShadow = POCKET647_MINI_SUN_CAST_SHADOW;
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.camera.near = 0.4;
  light.shadow.camera.far = 9.5;
  light.shadow.camera.left = -POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.right = POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.top = POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.bottom = -POCKET647_SHADOW_FRUSTUM;
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.bias = -0.0002;
  light.shadow.normalBias = 0.004;
}

const RADIAL_SEGS = 28;
const ANGULAR_SEGS = 52;
const RINGS = RADIAL_SEGS * 2 + 1;
const VERT_COUNT = RINGS * (ANGULAR_SEGS + 1);

function buildOrganicFish(mat: THREE.Material): { group: THREE.Group; tail: THREE.Mesh } {
  const fish = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), mat);
  body.scale.set(1.65, 0.78, 0.48);
  const tailGeo = new THREE.BufferGeometry();
  tailGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [
        0.0, 0.0, 0.0, -0.038, 0.026, 0.0, -0.024, 0.0, 0.0,
        0.0, 0.0, 0.0, -0.024, 0.0, 0.0, -0.038, -0.026, 0.0,
      ],
      3,
    ),
  );
  tailGeo.computeVertexNormals();
  const tail = new THREE.Mesh(tailGeo, mat);
  tail.position.x = -0.032;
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
  return { group: fish, tail };
}

export class PocketUniverseScene implements ISceneController {
  private readonly labels = new SceneLabels();
  readonly actId = "pocket-universe" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("pocket-universe");

  private flammGroup = new THREE.Group();
  private throatSolid: THREE.Mesh;
  private throatWire: THREE.LineSegments;
  private einsteinRing: THREE.Mesh;
  private matterStream: THREE.Points;

  private sanctuaryGroup = new THREE.Group();
  private readonly structures = new PocketStructuresBuilder(this.sanctuaryGroup, () => this.disposed);
  private pastoralWorldGroup = new THREE.Group();
  private skyVaultMat: THREE.ShaderMaterial;
  private hillsMat: THREE.ShaderMaterial;
  private brookMat: THREE.ShaderMaterial;
  private sanctuaryGodRaysGroup = new THREE.Group();
  private godRaysMat: THREE.ShaderMaterial;
  private floraMat: THREE.ShaderMaterial;
  private oakFoliageMat: THREE.ShaderMaterial;
  private leafSprayTex: THREE.Texture;
  private oakFoliageInstanced: THREE.InstancedMesh;
  private oakFoliageSanctuaryCount = 0;
  private oakFoliageTotalCount = 0;
  private wheatInstanced: THREE.InstancedMesh;
  private grassInstanced: THREE.InstancedMesh;
  private pollenPoints: THREE.Points;
  private smokePoints: THREE.Points;
  private portalApertureMesh: THREE.Mesh;
  private portalMat: THREE.ShaderMaterial;
  private miniSunMesh: THREE.Mesh;
  private miniSunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ecoGroup = new THREE.Group();
  private ecoShellMat!: THREE.MeshPhysicalMaterial;
  private ecoWaterMat!: THREE.MeshPhysicalMaterial;
  private ecoMeniscusMat!: THREE.MeshPhysicalMaterial;
  private ecoFishPivot = new THREE.Group();
  private ecoFishTail: THREE.Mesh;
  private ecoBubbles: THREE.Points;
  private ecoWorldPos = new THREE.Vector3();
  private ecoPedPos = new THREE.Vector3();
  private gateWorldPos = new THREE.Vector3();
  private camPosTmp = new THREE.Vector3();
  private safeTargetTmp = new THREE.Vector3();
  private safeDirTmp = new THREE.Vector3();
  private readonly flammCamTarget = new THREE.Vector3(0, 0.25, 0);
  private readonly flammCamDir = new THREE.Vector3(2.8, 2.2, 4.0);
  private readonly portalCamTarget = new THREE.Vector3();
  private readonly portalCamDir = new THREE.Vector3();
  private floorRecoveryCooldown = 0;
  private sunDirVec = POCKET647_SUN_DIRECTION.clone();
  private readonly pastoralFog = new THREE.FogExp2("#34282b", 0.011);

  private disposed = false;
  private lastThroat = -1;
  private lastWithdrawnPct = -1;
  private lastMassLocale: ObservatoryState["locale"] | undefined;
  private ecoSubtext = "";
  private throatSubtext = "";
  private returnerPulse = 0;
  private cachedRecollapse = true;
  private cachedLedger: PocketMassLedgerResult = evaluatePocketMassLedger(0);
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
      createRadialPsfPointsMaterial({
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
    this.flammGroup.scale.setScalar(0.48);
    this.flammGroup.position.set(0, 0.46, 0);
    this.group.add(this.flammGroup);

    ({
      skyVaultMat: this.skyVaultMat, hillsMat: this.hillsMat,
    } = buildPastoralValley(ctx, this.group, this.pastoralWorldGroup, this.sunDirVec));

    // 3. Canonical Universe 647 Pastoral Sanctuary (Blender 4.5 PBR GLB)
    this.group.add(this.sanctuaryGroup);
    this.structures.build(ctx);

    ({
      brookMat: this.brookMat, godRaysMat: this.godRaysMat, floraMat: this.floraMat, wheatInstanced:
      this.wheatInstanced, grassInstanced: this.grassInstanced, leafSprayTex: this.leafSprayTex,
      oakFoliageMat: this.oakFoliageMat, oakFoliageInstanced: this.oakFoliageInstanced,
      oakFoliageSanctuaryCount: this.oakFoliageSanctuaryCount, oakFoliageTotalCount:
      this.oakFoliageTotalCount, pollenPoints: this.pollenPoints,
    } = buildPocketTerrain(ctx, this.sanctuaryGroup, this.sanctuaryGodRaysGroup, this.sunDirVec));

    ({
      smokePoints: this.smokePoints, portalMat: this.portalMat, portalApertureMesh:
      this.portalApertureMesh,
    } = buildPocketPortal(ctx, this.sanctuaryGroup));

    // 6. Orbiting miniature artificial sun casting warm golden-hour shadows across cottage & furrows
    this.miniSunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.054, 20, 14),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.95, 0.96, 0.24),
        fog: false,
      }),
    );
    // Pure additive warm-gold radial glare (depthWrite:false, fog:false inside
    // createCoronaSprite) — zero opaque/alpha grey mud can ever smear the canopy.
    const sunHalo = ctx.createCoronaSprite(2900, 1.12, 0.76);
    sunHalo.renderOrder = 6;
    this.miniSunMesh.add(sunHalo);
    this.sanctuaryGroup.add(this.miniSunMesh);

    this.miniSunLight = new THREE.DirectionalLight("#ffba6b", 4.35);
    const shSize = ctx.isSoftwareRenderer ? 1024 : 2048;
    configurePocket647SunShadow(this.miniSunLight, shSize);
    this.sanctuaryGroup.add(this.miniSunLight, this.miniSunLight.target);

    // Deep twilight fill balanced against the warm grazing key for crisp chiaroscuro.
    this.hemiLight = new THREE.HemisphereLight("#182246", "#1d2612", 0.15);
    this.sanctuaryGroup.add(this.hemiLight);

    // Warm golden porch lantern glow illuminating the recessed cottage veranda & oak doorway
    const porchLight = new THREE.PointLight("#ffad48", 0.38, 1.05, 2.0);
    porchLight.position.set(-0.56, islandGroundY(-0.56, -0.04) + 0.19, -0.02);
    this.sanctuaryGroup.add(porchLight);

    // Subtle cool-champagne Einstein-rim illumination near the sanctuary gate (zero reddish halo glare)
    const portalLight = new THREE.PointLight("#e8e4d8", 0.42, 2.15, 2.0);
    portalLight.position.set(0.0, 0.36, -0.44);
    this.sanctuaryGroup.add(portalLight);

    // 7. Human-tabletop-scale 5-kg sealed crystal aquatic ecosphere resting on its obsidian/brass plinth beside the Gate
    // (Scale is CONSTANT — proportionate to the cottage doorway, never inflated by macro-universe mass withdrawal!)
    const pedX = 0.44;
    const pedZ = -0.40;
    const pedTopY = islandGroundY(pedX, pedZ) - 0.01 + 0.118;
    this.ecoPedPos.set(pedX, pedTopY + 0.058, pedZ);
    this.ecoGroup.position.copy(this.ecoPedPos);
    this.ecoGroup.scale.setScalar(0.22);

    this.ecoShellMat = new THREE.MeshPhysicalMaterial({
      color: "#eefaff",
      emissive: "#4cc9d9",
      emissiveIntensity: 0.12,
      transparent: true,
      opacity: 0.28,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.5,
      metalness: 0.04,
      depthWrite: false,
    });
    const ecoShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 28, 18),
      this.ecoShellMat,
    );
    this.ecoWaterMat = new THREE.MeshPhysicalMaterial({
      color: "#43b5da",
      emissive: "#0b5d7a",
      emissiveIntensity: 0.32,
      transparent: true,
      opacity: 0.32,
      roughness: 0.06,
      depthWrite: false,
    });
    const waterBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.236, 24, 16, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.66),
      this.ecoWaterMat,
    );
    const waterTopY = 0.236 * Math.cos(Math.PI * 0.34);
    const waterTopR = 0.236 * Math.sin(Math.PI * 0.34);
    this.ecoMeniscusMat = new THREE.MeshPhysicalMaterial({
      color: "#9ae8ff",
      emissive: "#ffd28a",
      emissiveIntensity: 0.22,
      transparent: true,
      opacity: 0.44,
      roughness: 0.04,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const meniscus = new THREE.Mesh(
      new THREE.CircleGeometry(waterTopR, 28),
      this.ecoMeniscusMat,
    );
    meniscus.rotation.x = -Math.PI / 2;
    meniscus.position.y = waterTopY;

    const fishMat = new THREE.MeshStandardMaterial({
      color: "#ffb347",
      emissive: "#ff9933",
      emissiveIntensity: 0.9,
      roughness: 0.28,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    const builtFish = buildOrganicFish(fishMat);
    builtFish.group.scale.setScalar(1.35);
    builtFish.group.position.set(0.095, -0.02, 0);
    builtFish.group.rotation.y = Math.PI / 2;
    this.ecoFishTail = builtFish.tail;
    this.ecoFishPivot.add(builtFish.group);

    // Rising micro oxygen bubbles produced by photosynthetic Vallisneria inside the sealed glass orb
    const bubGeo = new THREE.BufferGeometry();
    bubGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    this.ecoBubbles = new THREE.Points(
      bubGeo,
      createRadialPsfPointsMaterial({
        color: "#e8fbff",
        map: ctx.assets.coronaTex,
        size: 0.016,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );

    this.ecoGroup.add(
      waterBody,
      meniscus,
      this.ecoFishPivot,
      this.ecoBubbles,
      ecoShell,
    );
    this.group.add(this.ecoGroup);

    this.updateSheetColors(true);
    this.updateThroatInPlace(0.55);
  }

  clampCameraPose(
    camera: THREE.PerspectiveCamera,
    target: THREE.Vector3,
    state: ObservatoryState,
  ): void {
    if (state.wormholeView !== "portal3d") return;
    const minTargetY = computePocketCameraFloorY(target.x, target.z) - 0.12;
    if (target.y < minTargetY) {
      target.y = minTargetY;
    }
    const minCamY = computePocketCameraFloorY(camera.position.x, camera.position.z);
    if (camera.position.y < minCamY) {
      camera.position.y = minCamY;
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  }

  getEnvironment(state: ObservatoryState): ActEnvironmentConfig {
    const isPortal = state.wormholeView === "portal3d";
    if (isPortal) {
      return {
        ...getActEnvironmentBase("pocket-universe"),
        fog: this.pastoralFog,
      };
    }
    return getActEnvironmentBase("pocket-universe", "embedding");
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
    this.sanctuaryGroup.visible = isPortal;
    this.pastoralWorldGroup.visible = isPortal;
    this.oakFoliageInstanced.visible = isPortal;
    this.oakFoliageInstanced.count = isPortal
      ? this.oakFoliageTotalCount
      : this.oakFoliageSanctuaryCount;
    this.wheatInstanced.visible = isPortal;
    this.grassInstanced.visible = isPortal;
    this.pollenPoints.visible = isPortal;
    this.smokePoints.visible = isPortal;

    if (this.lastViewIsPortal !== isPortal) {
      const wasInitialized = this.lastViewIsPortal !== null;
      this.lastViewIsPortal = isPortal;
      this.lastThroat = -1;
      ctx.refreshEnvironment?.();
      ctx.renderer.shadowMap.needsUpdate = true;
      if (!isPortal) {
        ctx.flyToPoint(this.flammCamTarget, 5.4, this.flammCamDir);
      } else if (wasInitialized) {
        this.portalCamTarget.set(...this.camera.target);
        this.portalCamDir.set(...this.camera.pos).sub(this.portalCamTarget);
        ctx.flyToPoint(this.portalCamTarget, this.portalCamDir.length(), this.portalCamDir);
      }
    }

    if (Math.abs(b0 - this.lastThroat) > 0.01) {
      this.lastThroat = b0;
      this.updateThroatInPlace(b0);
    }

    if (state.pocketMassWithdrawnPct !== this.lastWithdrawnPct) {
      if (this.lastWithdrawnPct >= 0) {
        this.returnerPulse = 1.0;
      }
      this.lastWithdrawnPct = state.pocketMassWithdrawnPct;
      this.cachedLedger = evaluatePocketMassLedger(
        state.pocketMassWithdrawnPct,
      );
      this.cachedRecollapse = this.cachedLedger.recollapsePreserved;
      this.lastMassLocale = undefined;
    }
    this.returnerPulse = Math.max(0, this.returnerPulse - dt * 0.45);
    const recollapsePreserved = this.cachedRecollapse;
    syncPocketConsequence(
      state.pocketMassWithdrawnPct,
      this.cachedLedger.effectiveOmegaM,
      recollapsePreserved,
      state.testMode,
    );
    if (recollapsePreserved !== this.lastFateRecollapse) {
      this.lastFateRecollapse = recollapsePreserved;
      this.updateSheetColors(recollapsePreserved);
    }

    // Orbiting miniature artificial sun casting warm golden-hour shadows across cottage, orchard & wheat
    const sx = POCKET647_SUN_DIRECTION.x;
    const sy = POCKET647_SUN_DIRECTION.y;
    const sz = POCKET647_SUN_DIRECTION.z;
    this.miniSunMesh.visible = isPortal;
    this.sunDirVec.set(sx, sy, sz);
    // Placed cleanly in the upper-right golden sky horizon band above the distant hillside.
    const mSunLift = 1.92;
    this.miniSunMesh.position.set(sx * mSunLift, sy * mSunLift + 0.50, sz * mSunLift);
    this.miniSunLight.position.copy(this.sunDirVec).multiplyScalar(3.6);
    this.miniSunLight.castShadow = isPortal;
    this.miniSunLight.intensity = recollapsePreserved ? 4.35 : 2.04;
    this.hemiLight.intensity = recollapsePreserved ? 0.15 : 0.13;
    // Cool the sealed 5-kg ecosphere glow when withdrawn mass pushes the cosmos toward heat death
    this.ecoShellMat.emissiveIntensity = recollapsePreserved ? 0.12 : 0.03;
    this.ecoWaterMat.emissiveIntensity = recollapsePreserved ? 0.32 : 0.08;
    this.ecoMeniscusMat.emissiveIntensity = recollapsePreserved ? 0.22 : 0.04;

    const lsx = this.miniSunLight.position.x;
    const lsy = this.miniSunLight.position.y;
    const lsz = this.miniSunLight.position.z;
    if (!isPortal) {
      this.lastShadowX = Number.NaN;
    } else if (
      shouldRefreshPocketShadowMap(
        isPortal,
        lsx,
        lsy,
        lsz,
        this.lastShadowX,
        this.lastShadowY,
        this.lastShadowZ,
      )
    ) {
      this.lastShadowX = lsx;
      this.lastShadowY = lsy;
      this.lastShadowZ = lsz;
      ctx.renderer.shadowMap.needsUpdate = true;
    }

    // Update pastoral world, brook water & wind-swaying wheat uniforms
    this.skyVaultMat.uniforms.uTime.value = elapsed;
    this.skyVaultMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.skyVaultMat.uniforms.uRecollapse.value = recollapsePreserved ? 1.0 : 0.0;
    this.skyVaultMat.uniforms.uReturnerPulse.value = this.returnerPulse;
    this.hillsMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.hillsMat.uniforms.uTime.value = elapsed;
    this.hillsMat.uniforms.uRecollapse.value = recollapsePreserved ? 1.0 : 0.0;
    this.brookMat.uniforms.uTime.value = elapsed;
    this.brookMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.sanctuaryGodRaysGroup.visible =
      isPortal && !ctx.isSoftwareRenderer && state.performanceMode !== "eco";
    if (this.sanctuaryGodRaysGroup.visible) {
      this.godRaysMat.uniforms.uTime.value = elapsed;
      this.godRaysMat.uniforms.uSunDir.value.copy(this.sunDirVec);
      this.godRaysMat.uniforms.uStrength.value = recollapsePreserved ? 0.095 : 0.062;
    }
    this.floraMat.uniforms.uTime.value = elapsed;
    this.floraMat.uniforms.uSunDir.value.copy(this.sunDirVec);
    this.oakFoliageMat.uniforms.uTime.value = elapsed;
    this.oakFoliageMat.uniforms.uSunDir.value.copy(this.sunDirVec);

    // Living goldfish with organic tail-wag + rising photosynthetic oxygen micro-bubbles (portal3d only)
    if (isPortal) {
      this.ecoFishPivot.rotation.y = elapsed * 0.88;
      this.ecoFishPivot.position.y = Math.sin(elapsed * 1.55) * 0.016;
      this.ecoFishTail.rotation.y = Math.sin(elapsed * 9.2) * 0.36;
      const bubAttr = this.ecoBubbles.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < bubAttr.count; i++) {
        const ph = (elapsed * 0.24 + i * 0.173) % 1;
        const ang = i * 2.1 + elapsed * 0.4;
        const rad = 0.03 + (i % 4) * 0.022 + Math.sin(ph * 6.0 + i) * 0.01;
        bubAttr.setXYZ(i, Math.cos(ang) * rad, -0.15 + ph * 0.24, Math.sin(ang) * rad);
      }
      bubAttr.needsUpdate = true;
    }

    // Sunlit pollen drift (portal3d only; hearth chimney smoke is advected purely on GPU via uTime)
    if (isPortal) {
      this.pollenPoints.rotation.y = elapsed * 0.03;
      this.pollenPoints.position.y = Math.sin(elapsed * 0.45) * 0.025;
    }

    // Grounded sanctuary in portal3d (ZERO toy turntable wobble or underground flip!);
    // in Flamm embedding mode hide sanctuaryGroup cleanly so the doorway never bleeds behind the sheet,
    // and float only the sealed 5-kg crystal ecosphere beneath the lower throat mouth.
    if (isPortal) {
      this.sanctuaryGroup.position.set(0, 0, 0);
      this.sanctuaryGroup.scale.setScalar(1.0);
      this.sanctuaryGroup.rotation.set(0, 0, 0);
      this.pastoralWorldGroup.rotation.set(0, 0, 0);
      this.ecoGroup.position.copy(this.ecoPedPos);
      this.ecoGroup.scale.setScalar(0.22);
      this.ecoGroup.rotation.set(0, 0, 0);
      this.floorRecoveryCooldown = Math.max(0, this.floorRecoveryCooldown - dt);
      ctx.getCameraPosition(this.camPosTmp);
      const minCamY = computePocketCameraFloorY(this.camPosTmp.x, this.camPosTmp.z);
      if (
        this.floorRecoveryCooldown <= 0 &&
        Number.isFinite(this.camPosTmp.y) &&
        this.camPosTmp.y < minCamY - 0.02
      ) {
        this.safeTargetTmp.set(...this.camera.target);
        this.safeDirTmp.set(
          this.camPosTmp.x - this.safeTargetTmp.x,
          Math.max(minCamY - this.safeTargetTmp.y, 0.35),
          this.camPosTmp.z - this.safeTargetTmp.z,
        );
        this.floorRecoveryCooldown = 0.85;
        ctx.flyToPoint(
          this.safeTargetTmp,
          Math.max(0.65, this.safeDirTmp.length()),
          this.safeDirTmp,
        );
      }
    } else {
      const lowerZ = morrisThorneEmbeddingZ(this.rMax, b0);
      const flammScale = this.flammGroup.scale.y;
      const flammY = this.flammGroup.position.y;
      this.ecoGroup.position.set(0, flammY - (lowerZ + 0.34) * flammScale, 0);
      this.ecoGroup.scale.setScalar(0.56);
      this.ecoGroup.rotation.set(0, elapsed * 0.24, 0);
    }
    this.sanctuaryGroup.updateMatrixWorld();
    this.ecoGroup.updateMatrixWorld();

    // Update Morris–Thorne portal aperture shader & mirror portal position onto brook water
    this.portalApertureMesh.getWorldPosition(this.gateWorldPos);
    (this.brookMat.uniforms.uPortalPos.value as THREE.Vector3).copy(this.gateWorldPos);
    this.portalMat.uniforms.uTime.value = elapsed;
    this.portalMat.uniforms.uThroatB0.value = b0;
    this.portalMat.uniforms.uPortalScale.value = isPortal ? 1.0 : 0.38;
    this.portalMat.uniforms.uRecollapse.value = recollapsePreserved ? 1.0 : 0.0;
    this.portalMat.uniforms.uPortalCenter.value.copy(this.gateWorldPos);
    this.portalMat.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;

    if (isPortal) {
      this.ecoGroup.getWorldPosition(this.ecoWorldPos);
      this.ecoWorldPos.x += 0.06;
      this.ecoWorldPos.y += 0.19;
      const ptEco = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push(this.labels.project("pocket-eco-sphere", UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere, ptEco, true, undefined, 100));

      this.portalApertureMesh.getWorldPosition(this.gateWorldPos);
      this.gateWorldPos.y += 0.38;
      const ptGate = ctx.projectToScreen(this.gateWorldPos);
      labelsOut.push(this.labels.project("pocket-throat", UI_STRINGS[state.locale].sceneLabels.wormholeThroat, ptGate, false, undefined, 92));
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
      this.ecoWorldPos.y += 0.16;
      const ptEco = ctx.projectToScreen(this.ecoWorldPos);
      if (this.lastMassLocale !== state.locale) {
        const delta = formatDeltaOmegaScientific(this.cachedLedger.ecosphereDeltaOmega, 2);
        const billion = formatDeltaOmegaScientific(BILLION_POCKET_ECOSPHERE_DELTA_OMEGA);
        this.ecoSubtext = `ΔΩ ≈ ${delta} / ${UI_STRINGS[state.locale].pocketBillionPockets}: ${billion}`;
        this.throatSubtext = `Ωₘ = ${this.cachedLedger.effectiveOmegaM.toFixed(2)}`;
        this.lastMassLocale = state.locale;
      }
      labelsOut.push(this.labels.project("pocket-eco-sphere", UI_STRINGS[state.locale].sceneLabels.pocketEcoSphere, ptEco, true, this.ecoSubtext, 100));

      const flammScale = this.flammGroup.scale.y;
      const flammY = this.flammGroup.position.y;
      this.ecoWorldPos.set((b0 + 0.72) * flammScale, flammY + 0.22 * flammScale, 0.15 * flammScale);
      const ptThroat = ctx.projectToScreen(this.ecoWorldPos);
      labelsOut.push(this.labels.project("pocket-throat", UI_STRINGS[state.locale].sceneLabels.wormholeThroat, ptThroat, true, this.throatSubtext, 95));
    }
  }

  getClarityObservable(): number { return this.sanctuaryGroup.visible ? this.pollenPoints.position.y : this.throatSolid.rotation.y; }

  onEnter(ctx: EngineContext): void {
    this.lastShadowX = Number.NaN;
    this.lastViewIsPortal = null;
    this.floorRecoveryCooldown = 0;
    ctx.renderer.shadowMap.autoUpdate = false;
    ctx.renderer.shadowMap.needsUpdate = true;
    this.structures.ensureSanctuaryGlbLoaded(ctx);
  }

  onExit(ctx: EngineContext): void {
    ctx.renderer.shadowMap.autoUpdate = true;
    if (this.miniSunLight.shadow.map) {
      this.miniSunLight.shadow.map.dispose();
      this.miniSunLight.shadow.map = null;
    }
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const isPortal = state.wormholeView === "portal3d";
    const oakCount = POCKET647_LAYOUT.oaks.length;
    const fallbackActive = !this.structures.sanctuaryGlbLoaded && this.structures.sanctuaryFallback.visible;
    const ready = !this.disposed && (!isPortal || this.structures.sanctuaryGlbLoaded);
    return {
      actId: this.actId,
      ready,
      layoutHash: POCKET647_LAYOUT_HASH,
      assets: {
        required: ["./models/pocket_universe_647.glb"],
        loaded: this.structures.sanctuaryGlbLoaded ? ["./models/pocket_universe_647.glb"] : [],
        fallbackActive,
      },
      metrics: {
        wormholeView: state.wormholeView,
        glbLoaded: this.structures.sanctuaryGlbLoaded,
        fallbackActive,
        oakCount,
        layoutHash: POCKET647_LAYOUT_HASH,
        withdrawnPct: state.pocketMassWithdrawnPct,
        effectiveOmegaM: Number(this.cachedLedger.effectiveOmegaM.toFixed(3)),
        ecosphereMassKg: this.cachedLedger.ecosphereMassKg,
        ecosphereDeltaOmega: this.cachedLedger.ecosphereDeltaOmega,
      },
      invariants: [
        {
          id: "pocket.glb_loaded",
          ok: !isPortal || this.structures.sanctuaryGlbLoaded,
          actual: this.structures.sanctuaryGlbLoaded,
          expected: "true in portal3d view",
          severity: "error",
        },
        {
          id: "pocket.no_sticky_fallback",
          ok: !isPortal || !fallbackActive,
          actual: fallbackActive,
          expected: "false after GLB loads",
          severity: "error",
        },
        {
          id: "pocket.oak_count_ssot",
          ok: oakCount === 7,
          actual: oakCount,
          expected: "=== 7 SSOT oaks",
          severity: "error",
        },
        {
          id: "pocket.layout_hash_present",
          ok: POCKET647_LAYOUT_HASH.length === 8,
          actual: POCKET647_LAYOUT_HASH,
          expected: "8-char deterministic FNV-1a layout hash",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    if (this.miniSunLight.shadow.map) {
      this.miniSunLight.shadow.map.dispose();
      this.miniSunLight.shadow.map = null;
    }
    this.leafSprayTex.dispose();
    ctx.disposeTree(this.group);
  }
}
