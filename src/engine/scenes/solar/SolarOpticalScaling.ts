import { createShaderMaterial } from "../../shaders/factories";
/** Fixed-radius solar rendering and screen-space beacons.
 *
 * Geometry is deliberately rigid in both scale modes. Camera motion, selection and
 * fly-to state affect perspective only. The beacon pass may use camera distance to
 * decide when a sub-pixel body needs an icon, but it never changes body geometry.
 */
import * as THREE from "three";
import { SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";
import { ASTRO } from "../../../domain/constants";
import { angularDiameterToPixels } from "../../../domain/opticalScale";
import { SYSTEM_BODIES } from "../../../domain/systems";
import type { SolarFramePreset } from "../../../state/observatoryStore";
import { PLANET_BEACON_FRAGMENT, PLANET_BEACON_VERTEX } from "../../shaders/sky";
import type { EngineContext } from "../../types";
import { PLANET_VISUALS, type MoonVisualSpec } from "./solarConfig";

export interface AuVec3 { x: number; y: number; z: number }

export function recordBodyAu(map: Map<string, AuVec3>, id: string, x: number, y: number, z: number): void {
  const slot = map.get(id);
  if (slot) { slot.x = x; slot.y = y; slot.z = z; }
  else map.set(id, { x, y, z });
}

const BEACON_COLORS: Readonly<Record<string, string>> = {
  mercury: "#d8cfc4", venus: "#fff9eb", earth: "#8ecaff", mars: "#ff9b6a",
  jupiter: "#ffedd2", saturn: "#ffe5ad", uranus: "#a8f0f2", neptune: "#7ca5ff", pluto: "#d8c2a8",
};
const MINOR_RADIUS_KM: Readonly<Record<string, number>> = { ceres: 469.7, vesta: 262.7, pallas: 256 };
const PLUTO_RADIUS_KM = 1188.3;
export const PLUTO_OVERVIEW_RADIUS = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")?.visual.overviewRadius ?? 0.032;
export const PLUTO_PHYSICAL_RADIUS = PLUTO_RADIUS_KM / ASTRO.AU_KM * SOLAR_SYSTEM_PRESET.scaleLaw.physicalAuScale;

const tmp = new THREE.Vector3();
const tmpColor = new THREE.Color();
const tmpSun = new THREE.Vector3();
const tmpMoon = new THREE.Vector3();
const tmpParent = new THREE.Vector3();

function syncEclipse(mat: THREE.ShaderMaterial, sun: THREE.Vector3, sunR: number, moon: THREE.Vector3, moonR: number): void {
  mat.uniforms.uSunWorldPos.value.copy(sun); mat.uniforms.uSunRadius.value = sunR;
  mat.uniforms.uMoonWorldPos.value.copy(moon); mat.uniforms.uMoonRadius.value = moonR;
}

export function syncSolarMoonEclipseUniforms(
  moonMeshes: ReadonlyMap<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>,
  moonMats: ReadonlyMap<string, THREE.ShaderMaterial>,
  planetRoots: ReadonlyMap<string, THREE.Group>, planetSurfaces: ReadonlyMap<string, THREE.Mesh>,
  plutoRoot: THREE.Group, plutoSurface: THREE.Mesh | null,
  earthSurfaceMat: THREE.ShaderMaterial | null, earthCloudsMat: THREE.ShaderMaterial | null,
  sunPos: THREE.Vector3, sunR: number, _physical: boolean,
): void {
  for (const [id, entry] of moonMeshes) {
    const mat = moonMats.get(id); if (!mat) continue;
    const parent = entry.spec.parentId === "pluto" ? plutoRoot : planetRoots.get(entry.spec.parentId);
    if (!parent) continue;
    parent.updateWorldMatrix(true, false); entry.mesh.updateWorldMatrix(true, false);
    parent.getWorldPosition(tmpParent);
    const surface = entry.spec.parentId === "pluto" ? plutoSurface : planetSurfaces.get(entry.spec.parentId);
    const parentRadius = surface ? surface.scale.x : 0;
    mat.uniforms.uSunWorldPos.value.copy(sunPos); mat.uniforms.uSunRadius.value = sunR;
    mat.uniforms.uOccluderPos.value.copy(tmpParent); mat.uniforms.uOccluderRadius.value = parentRadius;
    if (id === "moon" && earthSurfaceMat) {
      entry.mesh.getWorldPosition(tmpMoon); const moonR = entry.mesh.visible ? entry.mesh.scale.x : 0;
      syncEclipse(earthSurfaceMat, sunPos, sunR, tmpMoon, moonR);
      if (earthCloudsMat) syncEclipse(earthCloudsMat, sunPos, sunR, tmpMoon, moonR);
    }
  }
}

export function findSunlitGalileanTransitShadow(
  moonMeshes: ReadonlyMap<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>,
  jupPos: THREE.Vector3, _jupRadius: number, sunPos: THREE.Vector3, out: THREE.Vector3,
): number {
  tmpSun.copy(sunPos).sub(jupPos).normalize(); let best = -1; let radius = 0;
  for (const id of ["io", "europa", "ganymede", "callisto"]) {
    const entry = moonMeshes.get(id); if (!entry || !entry.mesh.visible) continue;
    entry.mesh.getWorldPosition(tmpMoon); const rel = tmpMoon.sub(jupPos); const d = rel.length();
    if (d <= 1e-9) continue; const c = rel.dot(tmpSun) / d;
    if (c > best) { best = c; radius = entry.mesh.scale.x; entry.mesh.getWorldPosition(out); }
  }
  return best > 0.5 ? radius : 0;
}

export class PlanetBeaconLayer {
  readonly points: THREE.Points;
  private readonly pos: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;
  private readonly size: THREE.BufferAttribute;
  private readonly alpha: THREE.BufferAttribute;
  private readonly bias: THREE.BufferAttribute;
  private readonly mat: THREE.ShaderMaterial;
  private readonly capacity: number;
  private any = false;
  private was = false;
  constructor(parent: THREE.Group, capacity: number) {
    this.capacity = Math.max(1, capacity);
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.col = new THREE.BufferAttribute(new Float32Array(this.capacity * 3), 3);
    this.size = new THREE.BufferAttribute(new Float32Array(this.capacity), 1);
    this.alpha = new THREE.BufferAttribute(new Float32Array(this.capacity), 1);
    this.bias = new THREE.BufferAttribute(new Float32Array(this.capacity), 1);
    geo.setAttribute("position", this.pos);
    geo.setAttribute("aColor", this.col);
    geo.setAttribute("aSize", this.size);
    geo.setAttribute("aAlpha", this.alpha); geo.setAttribute("aDepthBias", this.bias);
    this.mat = createShaderMaterial({
      vertexShader: PLANET_BEACON_VERTEX, fragmentShader: PLANET_BEACON_FRAGMENT,
      uniforms: { uPixelRatio: { value: 1 } }, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(geo, this.mat);
    this.points.name = "optical-planet-beacons";
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.visible = false;
    parent.add(this.points);
  }
  beginFrame(): void { this.any = false; (this.alpha.array as Float32Array).fill(0); }
  setEntry(i: number, x: number, y: number, z: number, r: number, g: number, b: number, px: number, opacity: number, depth: number): void {
    if (i < 0 || i >= this.capacity) return;
    const p = i * 3;
    const pos = this.pos.array as Float32Array;
    const col = this.col.array as Float32Array;
    pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
    col[p] = r; col[p + 1] = g; col[p + 2] = b;
    (this.size.array as Float32Array)[i] = px;
    (this.alpha.array as Float32Array)[i] = opacity;
    (this.bias.array as Float32Array)[i] = depth;
    this.any ||= opacity > 0.005;
  }
  commit(pixelRatio: number): void {
    this.mat.uniforms.uPixelRatio.value = Math.max(1, pixelRatio || 1);
    if (this.any || this.was) {
      for (const attr of [this.pos, this.col, this.size, this.alpha, this.bias]) attr.needsUpdate = true;
    }
    this.points.visible = this.any;
    this.was = this.any;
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
  readonly bodyPositionsAu: Map<string, AuVec3>; readonly planetBeacons: PlanetBeaconLayer | null; readonly ctx: EngineContext;
  syncSaturnRingOpticalUniforms(scaleFactor: number, propR: number): void; syncMoonOrbitBatchPublic(): void; markOpticalScalesDirty?(): void;
}
export interface PresetOpticalStar { id: string; root: THREE.Group; coronaSprite: THREE.Object3D; overviewRadius: number; physicalRadius: number; radiusKm: number }
export interface PresetOpticalPlanet { id: string; color: string; root: THREE.Group; companionCoronaSprite: THREE.Object3D | null; isStellarCompanion: boolean; overviewRadius: number; physicalRadius: number; radiusKm: number; semimajorAu: number }
export interface PresetOpticalMoon { id: string; parentId: string; mesh: THREE.Mesh; overviewRadius: number; physicalRadius: number; physicalAu: number }
export interface PresetOpticalTarget { readonly stars: ReadonlyMap<string, PresetOpticalStar>; readonly planets: ReadonlyMap<string, PresetOpticalPlanet>; readonly moons: readonly PresetOpticalMoon[]; readonly bodyPositionsAu: ReadonlyMap<string, AuVec3>; readonly physicalAuScale: number; readonly planetBeacons: PlanetBeaconLayer | null; readonly ctx: EngineContext }

function beacon(bodyId: string, radiusKm: number, distanceAu: number, camDist: number, baseRadius: number, bodyHelioAu: number, fov: number, height: number): { size: number; opacity: number } {
  void bodyId;
  const px = angularDiameterToPixels(2 * Math.atan(baseRadius / Math.max(1e-6, camDist)), fov, height);
  const sub = 1 - Math.max(0, Math.min(1, (px - 1.6) / 4.2));
  if (sub <= 0.004) return { size: 0, opacity: 0 };
  const earthR = Math.max(0.01, radiusKm / 6371.0084); const flux = earthR * earthR / (Math.max(0.001, distanceAu) ** 2 * Math.max(0.005, bodyHelioAu) ** 2);
  const score = Math.max(0, Math.min(1, (Math.log10(Math.max(1e-12, flux)) + 5.5) / 6));
  return { size: 3.2 + 4.4 * score, opacity: sub * (0.42 + 0.56 * score) };
}

function applyFixedSolar(builder: SolarOpticalTarget, camera: THREE.Vector3, physical: boolean, fov: number, height: number): void {
  const beacons = builder.planetBeacons; beacons?.beginFrame(); let index = 0;
  const add = (id: string, root: THREE.Group, radiusKm: number, fallbackAu: number): void => {
    root.scale.setScalar(1);
    const surface = builder.planetSurfaces.get(id);
    const base = physical
      ? (surface?.scale.x ?? 0)
      : (surface?.userData.baseRadius as number ?? PLANET_VISUALS[id]?.radius ?? 0.14);
    if (id === "saturn") builder.syncSaturnRingOpticalUniforms(1, base);
    if (!beacons || id === "sun") return;
    root.getWorldPosition(tmp);
    const distanceAu = physical
      ? camera.distanceTo(tmp) / SOLAR_SYSTEM_PRESET.scaleLaw.physicalAuScale
      : fallbackAu;
    const b = beacon(id, radiusKm, distanceAu, camera.distanceTo(tmp), base, fallbackAu, fov, height);
    tmpColor.set(BEACON_COLORS[id] ?? "#e8eef8");
    beacons.setEntry(index++, root.position.x, root.position.y, root.position.z, tmpColor.r, tmpColor.g, tmpColor.b, b.size, b.opacity, base * 1.35);
  };
  for (const body of SYSTEM_BODIES.solar) {
    const root = builder.planetRoots.get(body.id);
    if (root) add(body.id, root, body.radiusKm ?? 6371, body.semimajorAu ?? 1);
  }
  add("pluto", builder.plutoRoot, PLUTO_RADIUS_KM, 39.48);
  if (builder.ceresMesh) builder.ceresMesh.scale.setScalar(physical ? MINOR_RADIUS_KM.ceres / ASTRO.AU_KM * SOLAR_SYSTEM_PRESET.scaleLaw.physicalAuScale : 0.052);
  for (const [id, mesh] of builder.minorBodyMeshes) {
    mesh.scale.setScalar(physical ? (MINOR_RADIUS_KM[id] ?? 260) / ASTRO.AU_KM * SOLAR_SYSTEM_PRESET.scaleLaw.physicalAuScale : 0.035);
  }
  for (const { mesh } of builder.moonMeshes.values()) mesh.visible = true;
  beacons?.commit(typeof builder.ctx.renderer?.getPixelRatio === "function" ? builder.ctx.renderer.getPixelRatio() : 1);
}

export function applySolarOpticalScaling(builder: SolarOpticalTarget, cameraPos: THREE.Vector3, _selected: string, _preset: SolarFramePreset | null, physical: boolean, fov = 44, height = 1080, ..._ignored: unknown[]): void {
  applyFixedSolar(builder, cameraPos, physical, fov, height);
}

export function applyPresetOpticalScaling(target: PresetOpticalTarget, cameraPos: THREE.Vector3, _selected: string, _preset: SolarFramePreset | null, physical: boolean, fov = 44, height = 1080, ..._ignored: unknown[]): void {
  const beacons = target.planetBeacons;
  beacons?.beginFrame();
  let index = 0;
  for (const star of target.stars.values()) {
    const r = physical ? star.physicalRadius : star.overviewRadius;
    star.root.scale.setScalar(1);
    star.coronaSprite.scale.setScalar(r * 2.65);
  }
  for (const pl of target.planets.values()) {
    const r = physical ? pl.physicalRadius : pl.overviewRadius;
    pl.root.scale.setScalar(1);
    pl.companionCoronaSprite?.scale.setScalar(r * 2.35);
    if (beacons) {
      pl.root.getWorldPosition(tmp);
      const pos = target.bodyPositionsAu.get(pl.id);
      const distanceAu = pos ? Math.hypot(pos.x, pos.y, pos.z) : pl.semimajorAu;
      const observedDistanceAu = physical
        ? cameraPos.distanceTo(tmp) / target.physicalAuScale
        : distanceAu;
      const b = beacon(pl.id, pl.radiusKm, observedDistanceAu, cameraPos.distanceTo(tmp), r, pl.semimajorAu, fov, height);
      tmpColor.set(pl.color || "#e8eef8");
      beacons.setEntry(index++, tmp.x, tmp.y, tmp.z, tmpColor.r, tmpColor.g, tmpColor.b, b.size, b.opacity, r * 1.35);
    }
  }
  for (const moon of target.moons) { moon.mesh.visible = true; moon.mesh.scale.setScalar(physical ? moon.physicalRadius : moon.overviewRadius); }
  beacons?.commit(typeof target.ctx.renderer?.getPixelRatio === "function" ? target.ctx.renderer.getPixelRatio() : 1);
}
