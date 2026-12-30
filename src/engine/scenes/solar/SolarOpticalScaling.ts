/**
 * Shared Three.js camera-optics scaling driver & magnitude-tinted planetary star-beacon layer
 * for both canonical Solar System (`SolarPlanetBuilder`) and exoplanet presets (`PresetStarSystemRenderer`).
 *
 * Zero per-frame heap allocations, single batched `THREE.Points` draw call per star system,
 * and strict adherence to `src/domain/opticalScale.ts` first-principles optics.
 */

import * as THREE from "three";
import { SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";
import { ASTRO } from "../../../domain/constants";
import {
  computeOpticalBodyScale,
  computeOpticalMoonScale,
  computeViewGatedCloseupBlend,
  type OpticalBodyKind,
} from "../../../domain/opticalScale";
import { SYSTEM_BODIES } from "../../../domain/systems";
import type { SolarFramePreset } from "../../../state/observatoryStore";
import { PLANET_BEACON_FRAGMENT, PLANET_BEACON_VERTEX } from "../../shaders/sky";
import type { EngineContext } from "../../types";
import { getPlanetVisualRadius, PLANET_VISUALS, type MoonVisualSpec } from "./solarConfig";

export interface AuVec3 {
  x: number;
  y: number;
  z: number;
}

/** Zero-GC helper recording a body's instantaneous heliocentric AU coordinates into a reusable Map. */
export function recordBodyAu(
  map: Map<string, AuVec3>,
  id: string,
  x: number,
  y: number,
  z: number,
): void {
  const slot = map.get(id);
  if (slot) {
    slot.x = x;
    slot.y = y;
    slot.z = z;
  } else {
    map.set(id, { x, y, z });
  }
}

const SOLAR_PLANET_ALBEDOS: Readonly<Record<string, number>> = {
  mercury: 0.14,
  venus: 0.76,
  earth: 0.37,
  mars: 0.17,
  jupiter: 0.54,
  saturn: 0.47,
  uranus: 0.49,
  neptune: 0.44,
  pluto: 0.52,
};

const SOLAR_BEACON_HEX: Readonly<Record<string, string>> = {
  mercury: "#d8cfc4",
  venus: "#fff9eb",
  earth: "#8ecaff",
  mars: "#ff9b6a",
  jupiter: "#ffedd2",
  saturn: "#ffe5ad",
  uranus: "#a8f0f2",
  neptune: "#7ca5ff",
  pluto: "#d8c2a8",
};

/** Real IAU/JPL mean volumetric radii (km) for the 15 canonical Solar System moons. */
const SOLAR_MOON_RADIUS_KM: Readonly<Record<string, number>> = {
  moon: 1737.4,
  phobos: 11.27,
  deimos: 6.2,
  io: 1821.6,
  europa: 1560.8,
  ganymede: 2634.1,
  callisto: 2410.3,
  enceladus: 252.1,
  rhea: 763.8,
  titan: 2574.7,
  iapetus: 734.5,
  titania: 788.4,
  oberon: 761.4,
  triton: 1353.4,
  charon: 606.0,
};

const MINOR_BODY_RADIUS_KM: Readonly<Record<string, number>> = {
  ceres: 469.7,
  vesta: 262.7,
  pallas: 256.0,
};

const PLUTO_PRESET_VISUAL = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")?.visual;
export const PLUTO_OVERVIEW_RADIUS = PLUTO_PRESET_VISUAL?.overviewRadius ?? 0.032;
export const PLUTO_PHYSICAL_RADIUS = PLUTO_PRESET_VISUAL?.physicalRadius ?? 0.0028;

const tmpWorldPos = new THREE.Vector3();
const tmpColor = new THREE.Color();
const tmpSunDir = new THREE.Vector3();
const tmpMoonPos = new THREE.Vector3();
const tmpMoonRel = new THREE.Vector3();
const tmpParentPos = new THREE.Vector3();
const tmpViewDir = new THREE.Vector3();
const tmpToBody = new THREE.Vector3();

function prepareViewDir(cameraViewDir?: THREE.Vector3 | null): boolean {
  if (
    !cameraViewDir ||
    !Number.isFinite(cameraViewDir.x) ||
    !Number.isFinite(cameraViewDir.y) ||
    !Number.isFinite(cameraViewDir.z)
  ) {
    return false;
  }
  const lenSq = cameraViewDir.lengthSq();
  if (!Number.isFinite(lenSq) || lenSq <= 1e-10) return false;
  tmpViewDir.copy(cameraViewDir).divideScalar(Math.sqrt(lenSq));
  return true;
}

function resolveViewportAspect(
  ctx: EngineContext,
  viewportHeightPx: number,
  viewportWidthPx?: number,
): number {
  const w =
    viewportWidthPx !== undefined && Number.isFinite(viewportWidthPx) && viewportWidthPx > 0
      ? viewportWidthPx
      : ctx.viewportW;
  const h =
    Number.isFinite(viewportHeightPx) && viewportHeightPx > 0
      ? viewportHeightPx
      : ctx.viewportH;
  return Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0 ? w / h : 16 / 9;
}

function computeCosAngleToBody(
  hasViewDir: boolean,
  cameraPos: THREE.Vector3,
  bodyWorldPos: THREE.Vector3,
): number | undefined {
  if (!hasViewDir) return undefined;
  tmpToBody.subVectors(bodyWorldPos, cameraPos);
  const rawDist = tmpToBody.length();
  if (!Number.isFinite(rawDist) || rawDist <= 1e-12) return 0;
  return tmpViewDir.dot(tmpToBody) / rawDist;
}

function applyEarthEclipseUniforms(
  mat: THREE.ShaderMaterial,
  sunPos: THREE.Vector3,
  sunR: number,
  moonPos: THREE.Vector3,
  effMoonR: number,
): void {
  mat.uniforms.uSunWorldPos.value.copy(sunPos);
  mat.uniforms.uSunRadius.value = sunR;
  mat.uniforms.uMoonWorldPos.value.copy(moonPos);
  mat.uniforms.uMoonRadius.value = effMoonR;
}

/** Syncs optically-scaled lunar eclipse & Earth-Moon shadow uniforms across all 15 major moons. */
export function syncSolarMoonEclipseUniforms(
  moonMeshes: ReadonlyMap<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>,
  moonMats: ReadonlyMap<string, THREE.ShaderMaterial>,
  planetRoots: ReadonlyMap<string, THREE.Group>,
  planetSurfaces: ReadonlyMap<string, THREE.Mesh>,
  plutoRoot: THREE.Group,
  plutoSurface: THREE.Mesh | null,
  earthSurfaceMat: THREE.ShaderMaterial | null,
  earthCloudsMat: THREE.ShaderMaterial | null,
  sunPos: THREE.Vector3,
  sunR: number,
  physNow: boolean,
): void {
  for (const [mId, { mesh, spec }] of moonMeshes.entries()) {
    const mMat = moonMats.get(mId);
    if (!mMat) continue;
    const parentObj = spec.parentId === "pluto" ? plutoRoot : planetRoots.get(spec.parentId);
    if (!parentObj) continue;
    parentObj.updateWorldMatrix(true, false);
    mesh.updateWorldMatrix(true, false);
    parentObj.getWorldPosition(tmpParentPos);
    const parentOptScale = parentObj.scale.x;
    const pSurf = spec.parentId === "pluto" ? plutoSurface : planetSurfaces.get(spec.parentId);
    const pRadius = (pSurf ? pSurf.scale.x : 0.14) * parentOptScale;
    mMat.uniforms.uSunWorldPos.value.copy(sunPos);
    mMat.uniforms.uSunRadius.value = sunR;
    mMat.uniforms.uOccluderPos.value.copy(tmpParentPos);
    mMat.uniforms.uOccluderRadius.value =
      mId === "moon" && !physNow
        ? Math.min(pRadius, spec.orbitRadius * 0.032 * parentOptScale)
        : pRadius;
    if (mId === "moon" && earthSurfaceMat) {
      mesh.getWorldPosition(tmpMoonPos);
      const effMoonR = mesh.visible ? mesh.scale.x * parentOptScale : 0;
      applyEarthEclipseUniforms(earthSurfaceMat, sunPos, sunR, tmpMoonPos, effMoonR);
      if (earthCloudsMat) {
        applyEarthEclipseUniforms(earthCloudsMat, sunPos, sunR, tmpMoonPos, effMoonR);
      }
    }
  }
}

/** Finds the closest sunlit Galilean moon casting a transit shadow on Jupiter (returns optically-scaled radius or 0). */
export function findSunlitGalileanTransitShadow(
  moonMeshes: ReadonlyMap<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>,
  jupPos: THREE.Vector3,
  jupOptScale: number,
  sunPos: THREE.Vector3,
  outShadowPos: THREE.Vector3,
): number {
  let bestCos = -1;
  let bestR = 0;
  tmpSunDir.copy(sunPos).sub(jupPos).normalize();
  for (const gId of ["io", "europa", "ganymede", "callisto"] as const) {
    const entry = moonMeshes.get(gId);
    if (!entry || !entry.mesh.visible) continue;
    entry.mesh.updateWorldMatrix(true, false);
    entry.mesh.getWorldPosition(tmpMoonPos);
    tmpMoonRel.copy(tmpMoonPos).sub(jupPos);
    const d = tmpMoonRel.length();
    if (d < 1e-5) continue;
    const c = tmpMoonRel.dot(tmpSunDir) / d;
    if (c > bestCos) {
      bestCos = c;
      bestR = entry.mesh.scale.x * jupOptScale;
      outShadowPos.copy(tmpMoonPos);
    }
  }
  return bestCos > 0.5 ? bestR : 0;
}

function distanceAu(a: AuVec3 | undefined, b: AuVec3 | undefined, fallbackAu: number): number {
  if (!a || !b) return Math.max(1e-4, fallbackAu);
  const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return Number.isFinite(d) && d > 1e-6 ? d : Math.max(1e-4, fallbackAu);
}

function helioAu(p: AuVec3 | undefined, fallbackAu: number): number {
  if (!p) return Math.max(1e-3, fallbackAu);
  const r = Math.hypot(p.x, p.y, p.z);
  return Number.isFinite(r) && r > 1e-6 ? r : Math.max(1e-3, fallbackAu);
}

/** Single-draw-call Moffat-Airy PSF star-beacon batch for distant sub-pixel planets/companions. */
export class PlanetBeaconLayer {
  readonly points: THREE.Points;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly biasAttr: THREE.BufferAttribute;
  private readonly mat: THREE.ShaderMaterial;
  private readonly capacity: number;
  private anyVisible = false;
  private wasVisible = false;

  constructor(parent: THREE.Group, capacity: number) {
    this.capacity = Math.max(1, capacity);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(this.capacity), 1);
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(this.capacity), 1);
    this.biasAttr = new THREE.BufferAttribute(new Float32Array(this.capacity), 1);
    geo.setAttribute("position", this.posAttr);
    geo.setAttribute("aColor", this.colAttr);
    geo.setAttribute("aSize", this.sizeAttr);
    geo.setAttribute("aAlpha", this.alphaAttr);
    geo.setAttribute("aDepthBias", this.biasAttr);

    this.mat = new THREE.ShaderMaterial({
      vertexShader: PLANET_BEACON_VERTEX,
      fragmentShader: PLANET_BEACON_FRAGMENT,
      uniforms: {
        uPixelRatio: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.name = "optical-planet-beacons";
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.visible = false;
    parent.add(this.points);
  }

  beginFrame(): void {
    this.anyVisible = false;
    const alphas = this.alphaAttr.array as Float32Array;
    for (let i = 0; i < this.capacity; i++) alphas[i] = 0;
  }

  setEntry(
    idx: number,
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number,
    sizePx: number,
    alpha: number,
    depthBias: number,
  ): void {
    if (idx < 0 || idx >= this.capacity) return;
    const p = this.posAttr.array as Float32Array;
    const c = this.colAttr.array as Float32Array;
    const s = this.sizeAttr.array as Float32Array;
    const a = this.alphaAttr.array as Float32Array;
    const db = this.biasAttr.array as Float32Array;
    const o = idx * 3;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    c[o] = r;
    c[o + 1] = g;
    c[o + 2] = b;
    s[idx] = sizePx;
    a[idx] = alpha;
    db[idx] = depthBias;
    if (alpha > 0.005) this.anyVisible = true;
  }

  commit(pixelRatio: number): void {
    this.mat.uniforms.uPixelRatio.value = Math.max(1, pixelRatio || 1);
    if (this.anyVisible || this.wasVisible) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
      this.sizeAttr.needsUpdate = true;
      this.alphaAttr.needsUpdate = true;
      this.biasAttr.needsUpdate = true;
    }
    this.points.visible = this.anyVisible;
    this.wasVisible = this.anyVisible;
  }
}

export interface SolarOpticalTarget {
  readonly planetRoots: Map<string, THREE.Group>;
  readonly planetSurfaces: Map<string, THREE.Mesh>;
  readonly moonMeshes: Map<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>;
  readonly plutoRoot: THREE.Group;
  readonly plutoSurface: THREE.Mesh | null;
  readonly ceresMesh: THREE.Mesh | null;
  readonly minorBodyMeshes: Map<string, THREE.Mesh>;
  readonly bodyPositionsAu: Map<string, AuVec3>;
  readonly planetBeacons: PlanetBeaconLayer | null;
  readonly ctx: EngineContext;
  syncSaturnRingOpticalUniforms(scaleFactor: number, propR: number): void;
  syncMoonOrbitBatchPublic(): void;
  markOpticalScalesDirty?(): void;
}

const SOLAR_HOST_IDS = new Set<string>([
  ...SYSTEM_BODIES.solar.map((b) => b.id),
  "pluto",
]);

/**
 * Applies first-principles camera-optics scaling across the canonical Solar System:
 * - Focused planet keeps 1.0 hero radius; distant planets collapse to true angular diameters + bright star-beacons.
 * - Sun caps toward 0.533 deg at 1 AU with compensating additive corona glare.
 * - Other planets' moons hide cleanly during planet close-up; focused planet's own moons stay readable without photobombing.
 */
export function applySolarOpticalScaling(
  builder: SolarOpticalTarget,
  cameraPos: THREE.Vector3,
  selectedBodyId: string,
  _solarFramePreset: SolarFramePreset | null,
  physical: boolean,
  fovDeg = 44,
  viewportHeightPx = 1080,
  cameraViewDir?: THREE.Vector3 | null,
  viewportWidthPx?: number,
): void {
  const hasViewDir = prepareViewDir(cameraViewDir);
  const aspect = resolveViewportAspect(builder.ctx, viewportHeightPx, viewportWidthPx);

  const getBaseRadius = (bodyId: string): number => {
    if (bodyId === "pluto") return physical ? PLUTO_PHYSICAL_RADIUS : PLUTO_OVERVIEW_RADIUS;
    const surf = builder.planetSurfaces.get(bodyId);
    const baseR = (surf?.userData.baseRadius as number) || PLANET_VISUALS[bodyId]?.radius || 0.14;
    const body = SYSTEM_BODIES.solar.find((b) => b.id === bodyId);
    return getPlanetVisualRadius(bodyId, body?.radiusKm, baseR, physical);
  };

  const getBodyRoot = (bodyId: string): THREE.Group | undefined =>
    bodyId === "pluto" ? builder.plutoRoot : builder.planetRoots.get(bodyId);

  // Pure camera-geometry proximity + C2 view-cone gating with continuous max-blend suppression:
  // maxBlend = max_j(p_j) is C0-continuous across every host crossover (zero step when argmax switches),
  // suppressBlend_i = max(0, maxBlend - p_i) guarantees the dominant host stays at exact 1.0,
  // off-screen / behind-camera worlds never suppress the Sun during overview,
  // clicking another body causes exact 0.000000 1-frame delta, and zoom-in is strictly monotonic.
  let bestId: string | null = null;
  let bestBlend = 0;
  let secondId: string | null = null;
  let secondBlend = 0;
  for (const id of SOLAR_HOST_IDS) {
    const root = getBodyRoot(id);
    if (!root) continue;
    root.getWorldPosition(tmpWorldPos);
    const d = Math.max(1e-5, cameraPos.distanceTo(tmpWorldPos));
    const cosAngle = computeCosAngleToBody(hasViewDir, cameraPos, tmpWorldPos);
    const b = computeViewGatedCloseupBlend(
      d,
      getBaseRadius(id),
      id === "sun",
      false,
      cosAngle,
      fovDeg,
      aspect,
    );
    if (b > bestBlend) {
      secondBlend = bestBlend;
      secondId = bestId;
      bestBlend = b;
      bestId = id;
    } else if (b > secondBlend) {
      secondBlend = b;
      secondId = id;
    }
  }

  const focusedHostId = bestBlend > 1e-5 ? bestId : null;
  const closeupBlend = bestBlend;
  const hostAu = focusedHostId ? builder.bodyPositionsAu.get(focusedHostId) : undefined;
  const secondHostAu = secondId ? builder.bodyPositionsAu.get(secondId) : undefined;
  const beacons = builder.planetBeacons;
  beacons?.beginFrame();
  let beaconIdx = 0;
  let parentScaleDirty = false;

  const processBody = (
    id: string,
    kind: OpticalBodyKind,
    root: THREE.Group,
    radiusKm: number,
    fallbackAu: number,
  ): void => {
    const baseR = getBaseRadius(id);
    root.getWorldPosition(tmpWorldPos);
    const camDist = Math.max(1e-5, cameraPos.distanceTo(tmpWorldPos));
    const bodyAu = builder.bodyPositionsAu.get(id);
    const cosAngle = computeCosAngleToBody(hasViewDir, cameraPos, tmpWorldPos);
    const ownBlend = computeViewGatedCloseupBlend(
      camDist,
      baseR,
      kind === "star",
      false,
      cosAngle,
      fovDeg,
      aspect,
    );
    const isPrimaryHost = id === bestId;
    const suppressBlend = Math.max(0, bestBlend - ownBlend);
    const otherHostId = isPrimaryHost ? (secondBlend > 1e-5 ? secondId : null) : focusedHostId;
    const otherAu = isPrimaryHost ? secondHostAu : hostAu;
    const realDistAu =
      suppressBlend <= 1e-5
        ? helioAu(bodyAu, fallbackAu)
        : otherAu
          ? distanceAu(bodyAu, otherAu, fallbackAu)
          : helioAu(bodyAu, fallbackAu);

    const res = computeOpticalBodyScale({
      bodyId: id,
      bodyKind: kind,
      focusedHostId: suppressBlend <= 1e-5 ? id : otherHostId,
      closeupBlend: suppressBlend,
      baseRadius: baseR,
      camToBodyDist: camDist,
      radiusKm,
      realDistanceAu: realDistAu,
      physicalScale: physical,
      fovDeg,
      viewportHeightPx,
      albedo: SOLAR_PLANET_ALBEDOS[id] ?? 0.35,
      bodyHelioAu: helioAu(bodyAu, fallbackAu),
    });

    if (Math.abs(root.scale.x - res.scaleFactor) > 1e-5) {
      root.scale.setScalar(res.scaleFactor);
      parentScaleDirty = true;
    }

    if (id === "sun") {
      const glare = res.coronaGlareScale;
      const streakGlare = Math.sqrt(glare);
      for (const ch of root.children) {
        if (ch instanceof THREE.Sprite) {
          if (ch.userData.isAnamorphicFlare) {
            ch.scale.set(baseR * 10.5 * streakGlare, baseR * 0.34 * streakGlare, 1);
          } else {
            ch.scale.setScalar(baseR * 3.1 * glare);
          }
        }
      }
    } else if (id === "saturn") {
      builder.syncSaturnRingOpticalUniforms(res.scaleFactor, baseR);
    }

    if (beacons && kind !== "star") {
      tmpColor.set(SOLAR_BEACON_HEX[id] ?? "#e8eef8");
      beacons.setEntry(
        beaconIdx++,
        root.position.x,
        root.position.y,
        root.position.z,
        tmpColor.r,
        tmpColor.g,
        tmpColor.b,
        res.beaconSizePx,
        res.beaconOpacity,
        res.effectiveRadius * 1.35,
      );
    }
  };

  for (const body of SYSTEM_BODIES.solar) {
    const root = builder.planetRoots.get(body.id);
    if (!root) continue;
    processBody(
      body.id,
      body.kind === "star" ? "star" : "planet",
      root,
      body.radiusKm ?? 6371,
      body.semimajorAu ?? 1.0,
    );
  }
  processBody("pluto", "dwarf", builder.plutoRoot, 1188.3, 39.48);

  // Minor bodies (Ceres, Vesta, Pallas) obey the same optical angular law in planet close-ups
  if (builder.ceresMesh) {
    const ceresBase = physical ? 0.0028 : 0.052;
    const ceresAu = builder.bodyPositionsAu.get("ceres");
    builder.ceresMesh.getWorldPosition(tmpWorldPos);
    const res = computeOpticalBodyScale({
      bodyId: "ceres",
      bodyKind: "dwarf",
      focusedHostId: selectedBodyId === "ceres" ? "ceres" : focusedHostId,
      closeupBlend,
      baseRadius: ceresBase,
      camToBodyDist: cameraPos.distanceTo(tmpWorldPos),
      radiusKm: MINOR_BODY_RADIUS_KM.ceres,
      realDistanceAu: hostAu ? distanceAu(ceresAu, hostAu, 1.77) : helioAu(ceresAu, 2.77),
      physicalScale: physical,
      fovDeg,
      viewportHeightPx,
      albedo: 0.09,
      bodyHelioAu: helioAu(ceresAu, 2.77),
    });
    builder.ceresMesh.scale.setScalar(res.effectiveRadius);
  }
  for (const [minorId, mesh] of builder.minorBodyMeshes.entries()) {
    const minorBase = physical ? 0.0022 : 0.035;
    const mAu = builder.bodyPositionsAu.get(minorId);
    mesh.getWorldPosition(tmpWorldPos);
    const res = computeOpticalBodyScale({
      bodyId: minorId,
      bodyKind: "dwarf",
      focusedHostId: selectedBodyId === minorId ? minorId : focusedHostId,
      closeupBlend,
      baseRadius: minorBase,
      camToBodyDist: cameraPos.distanceTo(tmpWorldPos),
      radiusKm: MINOR_BODY_RADIUS_KM[minorId] ?? 260,
      realDistanceAu: hostAu ? distanceAu(mAu, hostAu, 1.5) : helioAu(mAu, 2.5),
      physicalScale: physical,
      fovDeg,
      viewportHeightPx,
      albedo: 0.25,
      bodyHelioAu: helioAu(mAu, 2.5),
    });
    mesh.scale.setScalar(res.effectiveRadius);
  }

  // Moons: hide other planets' moons in close-up; keep focused planet's own moons readable without photobombing
  let moonScaleDirty = false;
  for (const [mId, { mesh, spec }] of builder.moonMeshes.entries()) {
    const baseMoonR = physical ? spec.physicalRadius : spec.radius;
    mesh.getWorldPosition(tmpWorldPos);
    const moonRes = computeOpticalMoonScale({
      moonId: mId,
      parentId: spec.parentId,
      selectedBodyId,
      focusedHostId,
      closeupBlend,
      baseMoonRadius: baseMoonR,
      camToMoonDist: cameraPos.distanceTo(tmpWorldPos),
      moonRadiusKm: SOLAR_MOON_RADIUS_KM[mId] ?? 1000,
      moonOrbitKm: Math.max(1000, spec.physicalAu * ASTRO.AU_KM),
    });
    if (mesh.visible !== moonRes.visible) {
      mesh.visible = moonRes.visible;
      moonScaleDirty = true;
    }
    if (moonRes.visible) {
      const nextMoonScale = baseMoonR * moonRes.scaleFactor;
      if (Math.abs(mesh.scale.x - nextMoonScale) > 1e-5) {
        mesh.scale.setScalar(nextMoonScale);
        moonScaleDirty = true;
      }
    }
  }

  if (parentScaleDirty) {
    builder.syncMoonOrbitBatchPublic();
  }
  if (parentScaleDirty || moonScaleDirty) {
    builder.markOpticalScalesDirty?.();
  }

  const dpr =
    typeof builder.ctx.renderer?.getPixelRatio === "function"
      ? builder.ctx.renderer.getPixelRatio()
      : 1;
  beacons?.commit(dpr);
}

export interface PresetOpticalStar {
  id: string;
  root: THREE.Group;
  coronaSprite: THREE.Object3D;
  overviewRadius: number;
  physicalRadius: number;
  radiusKm: number;
}

export interface PresetOpticalPlanet {
  id: string;
  color: string;
  root: THREE.Group;
  companionCoronaSprite: THREE.Object3D | null;
  isStellarCompanion: boolean;
  overviewRadius: number;
  physicalRadius: number;
  radiusKm: number;
  semimajorAu: number;
}

export interface PresetOpticalMoon {
  id: string;
  parentId: string;
  mesh: THREE.Mesh;
  overviewRadius: number;
  physicalRadius: number;
  physicalAu: number;
}

export interface PresetOpticalTarget {
  readonly stars: ReadonlyMap<string, PresetOpticalStar>;
  readonly planets: ReadonlyMap<string, PresetOpticalPlanet>;
  readonly moons: readonly PresetOpticalMoon[];
  readonly bodyPositionsAu: ReadonlyMap<string, AuVec3>;
  readonly planetBeacons: PlanetBeaconLayer | null;
  readonly ctx: EngineContext;
}

/**
 * Applies the exact same first-principles camera-optics scaling law to ANY declarative star system
 * (TRAPPIST-1, Alpha Centauri AB, or user-imported `StarSystemPresetV1` bundles).
 */
export function applyPresetOpticalScaling(
  target: PresetOpticalTarget,
  cameraPos: THREE.Vector3,
  selectedBodyId: string,
  _solarFramePreset: SolarFramePreset | null,
  physical: boolean,
  fovDeg = 44,
  viewportHeightPx = 1080,
  cameraViewDir?: THREE.Vector3 | null,
  viewportWidthPx?: number,
): void {
  const hasViewDir = prepareViewDir(cameraViewDir);
  const aspect = resolveViewportAspect(target.ctx, viewportHeightPx, viewportWidthPx);

  const getHostBaseRadius = (id: string): number => {
    const st = target.stars.get(id);
    if (st) return physical ? st.physicalRadius : st.overviewRadius;
    const pl = target.planets.get(id);
    if (pl) return physical ? pl.physicalRadius : pl.overviewRadius;
    return 0.1;
  };
  const getHostRoot = (id: string): THREE.Group | undefined =>
    target.stars.get(id)?.root ?? target.planets.get(id)?.root;

  // Pure camera-geometry proximity + C2 view-cone gating with continuous max-blend suppression:
  // maxBlend = max_j(p_j) is C0-continuous across every host crossover (zero step when argmax switches),
  // suppressBlend_i = max(0, maxBlend - p_i) guarantees the dominant host stays at exact 1.0,
  // and off-screen / behind-camera worlds never suppress the primary star during system overview.
  let bestId: string | null = null;
  let bestBlend = 0;
  let secondId: string | null = null;
  let secondBlend = 0;
  const evalHost = (id: string, isStar: boolean) => {
    const root = getHostRoot(id);
    if (!root) return;
    root.getWorldPosition(tmpWorldPos);
    const d = Math.max(1e-5, cameraPos.distanceTo(tmpWorldPos));
    const cosAngle = computeCosAngleToBody(hasViewDir, cameraPos, tmpWorldPos);
    const b = computeViewGatedCloseupBlend(
      d,
      getHostBaseRadius(id),
      isStar,
      false,
      cosAngle,
      fovDeg,
      aspect,
    );
    if (b > bestBlend) {
      secondBlend = bestBlend;
      secondId = bestId;
      bestBlend = b;
      bestId = id;
    } else if (b > secondBlend) {
      secondBlend = b;
      secondId = id;
    }
  };
  for (const id of target.stars.keys()) evalHost(id, true);
  for (const id of target.planets.keys()) evalHost(id, false);

  const focusedHostId = bestBlend > 1e-5 ? bestId : null;
  const closeupBlend = bestBlend;
  const hostAu = focusedHostId ? target.bodyPositionsAu.get(focusedHostId) : undefined;
  const secondHostAu = secondId ? target.bodyPositionsAu.get(secondId) : undefined;
  const beacons = target.planetBeacons;
  beacons?.beginFrame();
  let beaconIdx = 0;

  for (const st of target.stars.values()) {
    const baseR = physical ? st.physicalRadius : st.overviewRadius;
    st.root.getWorldPosition(tmpWorldPos);
    const camDist = Math.max(1e-5, cameraPos.distanceTo(tmpWorldPos));
    const stAu = target.bodyPositionsAu.get(st.id);
    const cosAngle = computeCosAngleToBody(hasViewDir, cameraPos, tmpWorldPos);
    const ownBlend = computeViewGatedCloseupBlend(
      camDist,
      baseR,
      true,
      false,
      cosAngle,
      fovDeg,
      aspect,
    );
    const isPrimary = st.id === bestId;
    const suppressBlend = Math.max(0, bestBlend - ownBlend);
    const otherHostId = isPrimary ? (secondBlend > 1e-5 ? secondId : null) : focusedHostId;
    const otherAu = isPrimary ? secondHostAu : hostAu;
    const realDistAu = otherAu ? distanceAu(stAu, otherAu, 1.0) : 1.0;

    const res = computeOpticalBodyScale({
      bodyId: st.id,
      bodyKind: "star",
      focusedHostId: suppressBlend <= 1e-5 ? st.id : otherHostId,
      closeupBlend: suppressBlend,
      baseRadius: baseR,
      camToBodyDist: camDist,
      radiusKm: st.radiusKm,
      realDistanceAu: realDistAu,
      physicalScale: physical,
      fovDeg,
      viewportHeightPx,
    });
    st.root.scale.setScalar(res.scaleFactor);
    st.coronaSprite.scale.setScalar(baseR * 2.65 * res.coronaGlareScale);
  }

  for (const pl of target.planets.values()) {
    const baseR = physical ? pl.physicalRadius : pl.overviewRadius;
    pl.root.getWorldPosition(tmpWorldPos);
    const camDist = Math.max(1e-5, cameraPos.distanceTo(tmpWorldPos));
    const plAu = target.bodyPositionsAu.get(pl.id);
    const cosAngle = computeCosAngleToBody(hasViewDir, cameraPos, tmpWorldPos);
    const ownBlend = computeViewGatedCloseupBlend(
      camDist,
      baseR,
      false,
      false,
      cosAngle,
      fovDeg,
      aspect,
    );
    const isPrimary = pl.id === bestId;
    const suppressBlend = Math.max(0, bestBlend - ownBlend);
    const otherHostId = isPrimary ? (secondBlend > 1e-5 ? secondId : null) : focusedHostId;
    const otherAu = isPrimary ? secondHostAu : hostAu;
    const realDistAu =
      suppressBlend <= 1e-5
        ? helioAu(plAu, pl.semimajorAu)
        : otherAu
          ? distanceAu(plAu, otherAu, pl.semimajorAu)
          : helioAu(plAu, pl.semimajorAu);

    const res = computeOpticalBodyScale({
      bodyId: pl.id,
      bodyKind: pl.isStellarCompanion ? "stellar-companion" : "planet",
      focusedHostId: suppressBlend <= 1e-5 ? pl.id : otherHostId,
      closeupBlend: suppressBlend,
      baseRadius: baseR,
      camToBodyDist: camDist,
      radiusKm: pl.radiusKm,
      realDistanceAu: realDistAu,
      physicalScale: physical,
      fovDeg,
      viewportHeightPx,
      albedo: pl.isStellarCompanion ? 1.0 : 0.38,
      bodyHelioAu: helioAu(plAu, pl.semimajorAu),
    });

    pl.root.scale.setScalar(res.scaleFactor);
    if (pl.companionCoronaSprite) {
      pl.companionCoronaSprite.scale.setScalar(baseR * 2.35 * res.coronaGlareScale);
    }
    if (beacons) {
      tmpColor.set(pl.color || "#e8eef8");
      beacons.setEntry(
        beaconIdx++,
        pl.root.position.x,
        pl.root.position.y,
        pl.root.position.z,
        tmpColor.r,
        tmpColor.g,
        tmpColor.b,
        res.beaconSizePx,
        res.beaconOpacity,
        res.effectiveRadius * 1.35,
      );
    }
  }

  for (const m of target.moons) {
    const baseMoonR = physical ? m.physicalRadius : m.overviewRadius;
    m.mesh.getWorldPosition(tmpWorldPos);
    const moonRes = computeOpticalMoonScale({
      moonId: m.id,
      parentId: m.parentId,
      selectedBodyId,
      focusedHostId,
      closeupBlend,
      baseMoonRadius: baseMoonR,
      camToMoonDist: cameraPos.distanceTo(tmpWorldPos),
      moonRadiusKm: 1500,
      moonOrbitKm: Math.max(1000, m.physicalAu * ASTRO.AU_KM),
    });
    m.mesh.visible = moonRes.visible;
    if (moonRes.visible) {
      m.mesh.scale.setScalar(baseMoonR * moonRes.scaleFactor);
    }
  }

  const dpr =
    typeof target.ctx.renderer?.getPixelRatio === "function"
      ? target.ctx.renderer.getPixelRatio()
      : 1;
  beacons?.commit(dpr);
}
