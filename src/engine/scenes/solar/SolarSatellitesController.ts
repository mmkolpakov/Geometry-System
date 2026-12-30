/**
 * Earth real-2026 LEO/MEO/HEO orbitals (ISS, Tiangong, Arktika-M1, GLONASS, Starlink),
 * heliocentric deep-space missions (JWST, Europa Clipper, Tesla Roadster) + transfer arc,
 * and Voyager-1 / Voyager-2 / New Horizons interstellar probes.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ASTRO } from "../../../domain/constants";
import {
  getEpochEntry,
  getHistoricalOrbitalEntries,
  isEpochObjectActive,
  solarYearsToCalendarYear,
} from "../../../domain/epochLifecycle";
import { buildHistoricalOrbitalMesh } from "../../historicalOrbitals";
import { evaluateKeplerPoint } from "../../../domain/kepler";
import {
  heliocentricKeplerPositionAu,
  PARKER_PROBE_SPEC,
  propagateDeepSpaceProbe,
  propagateOsculatingHeliocentric,
} from "../../../domain/systems";
import { SOLAR_SYSTEM_PRESET } from "../../../data/starSystems";
import { MAJOR_MOONS } from "./solarConfig";
import type {
  ObservatoryState,
  OrbitalCatalog,
  OrbitalElement,
  SpacecraftEntry,
} from "../../../state/observatoryStore";
import { tagObjectTree, upgradeGroupWithNASA_GLB } from "../../modelUtils";
import {
  buildArktikaSatellite,
  buildEuropaClipper,
  buildGlonassConstellation,
  buildISSStation,
  buildJWSTObservatory,
  buildStarmanRoadster,
  buildTiangongStation,
} from "../../orbitalModels";
import { PALETTE } from "../../palette";
import {
  buildNewHorizonsProbe,
  buildVoyagerProbe,
} from "../../deepSpaceProbeModels";
import type { EngineContext } from "../../types";
import { solarScalePoint, type TargetEntry } from "./solarConfig";

const EARTH_OVERVIEW_RADIUS =
  SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")?.visual.overviewRadius ?? 0.068;
const EARTH_MEAN_RADIUS_KM = 6371.0084;
const EARTH_MU_KM3_S2 = 398600.4418;
const SECONDS_PER_DAY = 86400;
const EARTH_LEO_MIN_ALT_KM = 120;
const EARTH_LOG_SCALE_KM = 180;
const EARTH_HEO_REF_ALT_KM = 42000;
const EARTH_LOG_DENOM = Math.log1p(EARTH_HEO_REF_ALT_KM / EARTH_LOG_SCALE_KM);

const ISS_GLB_SIZE = 0.011;
const TIANGONG_GLB_SIZE = 0.0070;
const ARKTIKA_SCALE = 0.06;
const HISTORICAL_ORBITAL_SCALE = 0.0070;
const HISTORICAL_ORBITAL_OVERVIEW_FLY_DIST = 0.058;
const HISTORICAL_ORBITAL_PHYSICAL_FLY_DIST = 0.009;

/**
 * Deterministic altitude-shell deconfliction offsets (scene units) applied ONLY to
 * co-orbiting circular LEO shells whose logarithmic radii sit within 0.006 of an active peer.
 * Preserves true physical altitude order within every era while guaranteeing disjoint 3D envelopes.
 */
export const LEO_SHELL_OFFSETS: Readonly<Record<string, number>> = {
  buran: -0.011,
  "space-shuttle": -0.004,
  mir: 0.001,
  "salyut-6-7": 0.0085,
  skylab: 0.0135,
  tiangong: -0.006,
  iss: 0.008,
  hubble: 0.0195,
};
const STARLINK_SHELL_OFFSET = 0.0132;
const STARLINK_MIN_SHELL_ALT_KM = 520;

/**
 * Monotonic logarithmic Earth-orbit radial compression mapping physical altitude (km)
 * strictly inside (earthAtmo, moonInnerEdge) so Earth < LEO < MEO < HEO < Moon holds everywhere.
 */
export function earthAltitudeKmToVisRadius(
  altitudeKm: number,
  earthRadius = EARTH_OVERVIEW_RADIUS,
  moonOrbitRadius = MAJOR_MOONS[0].orbitRadius,
): number {
  const leoFloor = earthRadius * 1.24;
  const heoCeiling = Math.max(leoFloor + 0.02, moonOrbitRadius - MAJOR_MOONS[0].radius - 0.014);
  const t = Math.min(
    1,
    Math.max(0, Math.log1p(Math.max(0, altitudeKm) / EARTH_LOG_SCALE_KM) / EARTH_LOG_DENOM),
  );
  return leoFloor + (heoCeiling - leoFloor) * t;
}

/** True Keplerian semi-major axis (km) from NORAD mean motion (rev/day), μ = 398600.4418 km³/s². */
export function meanMotionToSemiMajorKm(meanMotionRevPerDay: number): number {
  const periodSec = SECONDS_PER_DAY / Math.max(0.05, meanMotionRevPerDay);
  const invOmega = periodSec / (2 * Math.PI);
  return Math.cbrt(EARTH_MU_KM3_S2 * invOmega * invOmega);
}

/**
 * Evaluates an Earth-centered Keplerian orbit point in km and applies per-point monotonic
 * logarithmic radial compression so every vertex lies strictly between Earth's atmosphere and the Moon.
 */
export function evaluateEarthOrbitPoint(
  el: Parameters<typeof evaluateKeplerPoint>[0],
  semiMajorKm: number,
  phaseShiftRad: number,
  out: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 },
  shellOffsetVis = 0,
): { x: number; y: number; z: number } {
  evaluateKeplerPoint(el, semiMajorKm, phaseShiftRad, out);
  const rKm = Math.hypot(out.x, out.y, out.z);
  if (rKm <= 1e-6) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return out;
  }
  const altKm = Math.max(EARTH_LEO_MIN_ALT_KM, rKm - EARTH_MEAN_RADIUS_KM);
  const earthAtmo = EARTH_OVERVIEW_RADIUS * 1.07;
  const moonInner = MAJOR_MOONS[0].orbitRadius - MAJOR_MOONS[0].radius;
  const minVis = earthAtmo + 0.009;
  const maxVis = moonInner - 0.010;
  const rVis = Math.min(maxVis, Math.max(minVis, earthAltitudeKmToVisRadius(altKm) + shellOffsetVis));
  const scale = rVis / rKm;
  out.x *= scale;
  out.y *= scale;
  out.z *= scale;
  return out;
}

const STARLINK_END_YEAR = getEpochEntry("starlink")?.endYear ?? 2065;

export function starlinkSampleCount(year: number, capacity: number): number {
  if (!Number.isFinite(year) || capacity <= 0 || !isEpochObjectActive("starlink", year, "real-2026")) {
    return 0;
  }
  const fraction =
    year < 2021
      ? 0.08
      : year < 2023
        ? 0.28
        : year < 2025
          ? 0.62
          : year < 2046
            ? 1
            : (STARLINK_END_YEAR - year) / (STARLINK_END_YEAR - 2046);
  return Math.min(capacity, Math.max(0, Math.round(capacity * fraction)));
}

export class SolarSatellitesController {
  readonly earthRealOrbitGroup = new THREE.Group();
  private readonly lunarFrame = new THREE.Group();
  private readonly cislunarFrame = new THREE.Group();
  readonly deepSpaceGroup = new THREE.Group();
  readonly stationMeshes = new Map<string, THREE.Group>();
  readonly historicalMeshes = new Map<string, THREE.Group>();
  readonly deepSpaceMarkers = new Map<string, THREE.Group>();
  readonly spacecraftMarkers = new Map<string, THREE.Group>();

  private readonly group: THREE.Group;
  private readonly ctx: EngineContext;
  private readonly targets: Map<string, TargetEntry>;
  private readonly stationEpochOffsetDays = new Map<string, number>();
  private readonly deepSpaceSpecs = new Map<string, OrbitalCatalog["deepSpace"][number]>();
  private readonly spacecraftStems = new Map<string, THREE.Line>();

  private glonassMesh: THREE.InstancedMesh | null = null;
  private glonassData: OrbitalElement[] = [];
  private starlinkMesh: THREE.InstancedMesh | null = null;
  private starlinkData: OrbitalElement[] = [];
  private europaTransferArc: THREE.Line | null = null;
  private parkerGroup: THREE.Group | null = null;
  private parkerOrbitLine: THREE.Line | null = null;
  private readonly earthTracks: {
    id: string;
    mesh: THREE.Group;
    line: THREE.Line;
    el: Parameters<typeof evaluateKeplerPoint>[0];
    radius: number;
    earthLog: boolean;
    shellOffsetVis: number;
    motion: number;
    initialPhase: number;
    custom: boolean;
  }[] = [];
  private orbitsVisible = true;
  private constellationsVisible = false;
  private deepSpaceVisible = false;
  private orbitalsBuilt = false;

  private lastDeepSpacePhysical: boolean | null = null;
  private lastStationsYears = Number.NaN;
  private lastStationsPhysical: boolean | null = null;
  private simElapsedSec = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpKepler = { x: 0, y: 0, z: 0 };
  private readonly tmpProbe = { positionAu: this.tmpKepler, distanceAu: 0, lightHours: 0 };

  constructor(
    group: THREE.Group,
    earthInertialGroup: THREE.Group,
    ctx: EngineContext,
    targets: Map<string, TargetEntry>,
  ) {
    this.group = group;
    this.ctx = ctx;
    this.targets = targets;
    earthInertialGroup.add(this.earthRealOrbitGroup);
    this.group.add(this.deepSpaceGroup, this.lunarFrame, this.cislunarFrame);
    const historical = getHistoricalOrbitalEntries();
    for (const [index, entry] of historical.entries()) {
      const { id } = entry;
      const orbit = entry.historicalOrbital!;
      const mesh = buildHistoricalOrbitalMesh(orbit.modelKind, ctx.assets.metalNormalTex, ctx.assets.envMap, id);
      mesh.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
      });
      mesh.scale.multiplyScalar(HISTORICAL_ORBITAL_SCALE);
      mesh.visible = false;
      this.historicalMeshes.set(id, mesh);
      const frame = orbit.center === "moon" ? this.lunarFrame :
        orbit.center === "earth-moon" ? this.cislunarFrame : this.earthRealOrbitGroup;
      frame.add(mesh);
      this.targets.set(id, {
        object: mesh,
        flyDist: phys => phys ? HISTORICAL_ORBITAL_PHYSICAL_FLY_DIST : HISTORICAL_ORBITAL_OVERVIEW_FLY_DIST,
        bias: "default",
      });
      // The registry has no measured launch phases. Separate co-orbiting models for picking.
      const el = { ...orbit, id, name: entry.name.en, noradId: 0, epoch: "", meanMotion: orbit.meanMotionRevPerDay, meanAnomalyDeg: 360 * index / historical.length };
      // Schematic tracks share the same local frame as their rings. Compress the
      // Gateway ellipse to fit between the lunar surface and the Earth neighborhood.
      const lunar = MAJOR_MOONS[0];
      const earthLog = !orbit.center;
      const radius = orbit.center === "moon" ? lunar.radius * (1.5 + orbit.perigeeKm / 1737.4) :
        orbit.center === "earth-moon" ? lunar.orbitRadius * (EARTH_MEAN_RADIUS_KM + (orbit.perigeeKm + orbit.apogeeKm) / 2) / 384400 :
        EARTH_MEAN_RADIUS_KM + (orbit.perigeeKm + orbit.apogeeKm) * 0.5;
      if (orbit.center === "moon") {
        el.eccentricity = Math.min(el.eccentricity, 1 - (lunar.radius + HISTORICAL_ORBITAL_SCALE / 2) / radius);
      }
      const shellOffsetVis = earthLog ? (LEO_SHELL_OFFSETS[id] ?? 0) : 0;
      this.addTrack(id, mesh, el, radius, orbit.meanMotionRevPerDay, PALETTE.amber, 0.24, false, earthLog, shellOffsetVis);
    }
  }

  private addTrack(id: string, mesh: THREE.Group, el: Parameters<typeof evaluateKeplerPoint>[0],
    radius: number, motion: number, color: string, opacity: number, custom = false,
    earthLog = false, shellOffsetVis = 0): void {
    const e = el.eccentricity;
    const pts: THREE.Vector3[] = [];
    // Uniform eccentric-anomaly sampling (192 steps) eliminates polygonal corners at perigee on high-e Molniya orbits (e=0.72+)
    const segs = e > 0.25 ? 192 : 128;
    const m0Rad = (el.meanAnomalyDeg * Math.PI) / 180;
    for (let k = 0; k < segs; k++) {
      const eccAnom = (k / segs) * Math.PI * 2;
      const meanAnom = eccAnom - e * Math.sin(eccAnom);
      if (earthLog) {
        evaluateEarthOrbitPoint(el, radius, meanAnom - m0Rad, this.tmpKepler, shellOffsetVis);
      } else {
        evaluateKeplerPoint(el, radius, meanAnom - m0Rad, this.tmpKepler);
      }
      pts.push(new THREE.Vector3(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z));
    }
    if (pts.length > 0) pts.push(pts[0].clone());
    const l = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
    );
    l.frustumCulled = false;
    l.visible = false;
    l.name = id;
    (mesh.parent ?? this.earthRealOrbitGroup).add(l);
    const initialPhase = (this.stationEpochOffsetDays.get(id) ?? 0) * motion * Math.PI * 2;
    this.earthTracks.push({ id, mesh, line: l, el, radius, earthLog, shellOffsetVis, motion, initialPhase, custom });
  }

  ensureOrbitalsBuilt(orbitals: OrbitalCatalog | null, physical: boolean): void {
    if (!orbitals || this.orbitalsBuilt) return;
    this.orbitalsBuilt = true;
    const { assets } = this.ctx;
    const catEpochMs = Date.parse(orbitals.epoch);

    for (const st of orbitals.stations) {
      const stEpochMs = Date.parse(st.epoch);
      const deltaDays =
        Number.isFinite(stEpochMs) && Number.isFinite(catEpochMs)
          ? (catEpochMs - stEpochMs) / ASTRO.MS_PER_DAY
          : 0;
      this.stationEpochOffsetDays.set(st.id, deltaDays);

      let mesh: THREE.Group;
      const semiMajorKm = meanMotionToSemiMajorKm(st.meanMotion);
      if (st.id === "iss") {
        mesh = buildISSStation(assets.metalNormalTex, assets.envMap, st.id);
        for (const ch of mesh.children) {
          ch.scale.multiplyScalar(ISS_GLB_SIZE / 0.14);
          ch.position.multiplyScalar(ISS_GLB_SIZE / 0.14);
        }
        upgradeGroupWithNASA_GLB(mesh, "./models/iss.glb", ISS_GLB_SIZE, assets, st.id);
        const clampedIss = { ...st, eccentricity: Math.min(0.02, st.eccentricity) };
        this.addTrack(st.id, mesh, clampedIss, semiMajorKm, st.meanMotion, PALETTE.cyan, 0.56, false, true, LEO_SHELL_OFFSETS.iss);
      } else if (st.id === "tiangong") {
        mesh = buildTiangongStation(assets.metalNormalTex, assets.envMap, st.id);
        for (const ch of mesh.children) {
          ch.scale.multiplyScalar(TIANGONG_GLB_SIZE / 0.116);
          ch.position.multiplyScalar(TIANGONG_GLB_SIZE / 0.116);
        }
        upgradeGroupWithNASA_GLB(mesh, "./models/tiangong_css.glb", TIANGONG_GLB_SIZE, assets, st.id, [0.55, 0, 0]);
        const clampedTg = { ...st, eccentricity: Math.min(0.02, st.eccentricity) };
        this.addTrack(st.id, mesh, clampedTg, semiMajorKm, st.meanMotion, PALETTE.amber, 0.52, false, true, LEO_SHELL_OFFSETS.tiangong);
      } else {
        mesh = buildArktikaSatellite(assets.metalNormalTex, assets.envMap, st.id);
        mesh.scale.setScalar(ARKTIKA_SCALE);
        // Authentic high-eccentricity Molniya orbit (~0.735) compressed per-point strictly inside Moon
        const arktikaEl = { ...st, eccentricity: Math.min(0.95, st.eccentricity) };
        this.addTrack(st.id, mesh, arktikaEl, semiMajorKm, st.meanMotion, "#988ef2", 0.45, false, true, 0);
      }
      mesh.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
      });
      this.stationMeshes.set(st.id, mesh);
      this.earthRealOrbitGroup.add(mesh);
      this.targets.set(st.id, {
        object: mesh,
        flyDist: (phys) => (phys ? 0.007 : 0.062),
        bias: "default",
      });
    }

    this.glonassData = orbitals.glonass;
    if (this.glonassData.length > 0) {
      this.glonassMesh = buildGlonassConstellation(this.glonassData.length, assets.metalNormalTex, assets.envMap);
      this.glonassMesh.frustumCulled = false;
      this.glonassMesh.visible = this.constellationsVisible;
      this.earthRealOrbitGroup.add(this.glonassMesh);
    }

    this.starlinkData = orbitals.starlinkSample;
    if (this.starlinkData.length > 0) {
      const bus = new THREE.BoxGeometry(0.0016, 0.00036, 0.0011).toNonIndexed();
      const antenna = new THREE.CylinderGeometry(0.00035, 0.00035, 0.00025, 8)
        .translate(0, -0.00025, 0)
        .toNonIndexed();
      const solarMast = new THREE.BoxGeometry(0.0002, 0.0002, 0.0034)
        .translate(0, 0.00015, 0.0018)
        .toNonIndexed();
      const solarWing = new THREE.BoxGeometry(0.0012, 0.00012, 0.0032)
        .rotateX(0.18)
        .translate(0, 0.00055, 0.0023)
        .toNonIndexed();
      const mergedStarlink = mergeGeometries([bus, antenna, solarMast, solarWing], false);
      bus.dispose();
      antenna.dispose();
      solarMast.dispose();
      solarWing.dispose();
      this.starlinkMesh = new THREE.InstancedMesh(
        mergedStarlink ?? new THREE.BoxGeometry(0.0016, 0.00035, 0.0028),
        new THREE.MeshStandardMaterial({
          color: "#9bc8e4",
          emissive: "#163b52",
          emissiveIntensity: 0.28,
          metalness: 0.84,
          roughness: 0.24,
          envMap: assets.envMap,
        }),
        this.starlinkData.length,
      );
      this.starlinkMesh.frustumCulled = false;
      this.starlinkMesh.visible = this.constellationsVisible;
      this.earthRealOrbitGroup.add(this.starlinkMesh);
    }

    for (const p of orbitals.deepSpace) {
      this.deepSpaceSpecs.set(p.id, p);
      const m =
        p.id === "jwst"
          ? buildJWSTObservatory(assets.metalNormalTex, assets.envMap, p.id)
          : p.id === "tesla-roadster"
            ? buildStarmanRoadster(assets.metalNormalTex, assets.envMap, p.id)
            : buildEuropaClipper(assets.metalNormalTex, assets.envMap, p.id);
      if (p.id === "jwst") {
        // Restrained local fill so gold beryllium mirrors stay legible without triggering rectangular HDR bloom artifacts
        const jwstKey = new THREE.PointLight("#fff2d6", 0.28, 0.55, 1.4);
        jwstKey.position.set(0.18, 0.14, 0.22);
        const jwstRim = new THREE.PointLight("#9cc4ff", 0.16, 0.55, 1.4);
        jwstRim.position.set(-0.20, -0.08, -0.18);
        m.add(jwstKey, jwstRim);
        void assets.loadNormalizedGLB("./models/jwst.glb", 0.052).then((loaded) => {
          if (!loaded) return;
          const hero = loaded.clone();
          hero.rotation.set(Math.PI / 2, Math.PI, 0);
          hero.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            const fixMat = (mat: THREE.Material): THREE.Material => {
              if (mat instanceof THREE.MeshStandardMaterial) {
                const c = mat.clone();
                c.envMapIntensity = Math.max(c.envMapIntensity, 1.25);
                if (c.metalness > 0.35) {
                  c.roughness = Math.min(c.roughness, 0.48);
                }
                if (c.color.r > 0.45 && c.color.g > 0.35 && c.color.b < 0.28) {
                  c.emissive.set("#6a4a12");
                  c.emissiveIntensity = 0.08;
                }
                return c;
              }
              return mat;
            };
            mesh.frustumCulled = false;
            mesh.material = Array.isArray(mesh.material)
              ? mesh.material.map(fixMat)
              : fixMat(mesh.material);
          });
          tagObjectTree(hero, p.id);
          for (const ch of m.children) {
            if (ch !== jwstKey && ch !== jwstRim) ch.visible = false;
          }
          m.add(hero);
        });
      } else if (p.id === "europa-clipper") {
        for (const part of m.children) {
          part.scale.multiplyScalar(0.33);
          part.position.multiplyScalar(0.33);
        }
        upgradeGroupWithNASA_GLB(m, "./models/juno.glb", 0.085, assets, p.id);
      }
      m.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
      });
      this.deepSpaceMarkers.set(p.id, m);
      this.deepSpaceGroup.add(m);
      this.targets.set(p.id, {
        object: m,
        flyDist: (phys) => (phys ? 0.010 : p.id === "jwst" ? 0.14 : 0.42),
        bias: "default",
      });
    }

    // Wire NASA Parker Solar Probe (parker.glb) on its close-perihelion heliocentric ellipse
    this.parkerGroup = buildEuropaClipper(assets.metalNormalTex, assets.envMap, "parker");
    upgradeGroupWithNASA_GLB(
      this.parkerGroup,
      "./models/parker.glb",
      0.14,
      assets,
      "parker",
      [0, Math.PI, 0],
    );
    this.parkerGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
    });
    this.deepSpaceGroup.add(this.parkerGroup);
    this.targets.set("parker", {
      object: this.parkerGroup,
      flyDist: (phys) => (phys ? 0.026 : 0.42),
      bias: "default",
    });
    this.parkerOrbitLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: "#ffb86c", transparent: true, opacity: 0.30 }),
    );
    this.parkerOrbitLine.frustumCulled = false;
    this.deepSpaceGroup.add(this.parkerOrbitLine);

    this.rebuildEuropaTransferArc(physical);
    this.rebuildParkerOrbitLine(physical);
  }

  private rebuildParkerOrbitLine(physical: boolean): void {
    if (!this.parkerOrbitLine) return;
    const pts: THREE.Vector3[] = [];
    const pYr = PARKER_PROBE_SPEC.periodDays / ASTRO.JULIAN_YEAR_DAYS;
    const e = Math.min(0.99, Math.max(0, PARKER_PROBE_SPEC.e));
    const m0Rad = (PARKER_PROBE_SPEC.m0Deg * Math.PI) / 180;
    const sqrtOneMinusE = Math.sqrt(1 - e);
    const sqrtOnePlusE = Math.sqrt(1 + e);
    // Uniform true-anomaly sampling (240 steps) offset by m0Rad keeps BOTH perihelion (0.046 AU) and aphelion razor-smooth
    for (let i = 0; i <= 240; i++) {
      const nu = (i / 240) * Math.PI * 2;
      const eccAnom = 2 * Math.atan2(sqrtOneMinusE * Math.sin(nu * 0.5), sqrtOnePlusE * Math.cos(nu * 0.5));
      const meanAnom = eccAnom - e * Math.sin(eccAnom);
      const pk = heliocentricKeplerPositionAu(
        PARKER_PROBE_SPEC,
        ((meanAnom - m0Rad) / (Math.PI * 2)) * pYr,
      );
      pts.push(solarScalePoint(pk.x, pk.y, pk.z, physical, this.tmpPos).clone());
    }
    if (pts.length > 1) pts[pts.length - 1].copy(pts[0]);
    this.parkerOrbitLine.geometry.dispose();
    this.parkerOrbitLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    this.parkerOrbitLine.visible = this.orbitsVisible;
  }

  setOrbitsVisible(visible: boolean): void {
    this.orbitsVisible = visible;
  }

  /** Hides dense LEO/MEO satellite swarms (GLONASS/Starlink) on clean hero cinema entry; shows them when Console is active. */
  setConstellationsVisible(visible: boolean): void {
    this.constellationsVisible = visible;
  }

  /** Suppresses heliocentric probe markers during Quiet 0s pure cinema entry so distant spacecraft never distract from the hero globe. */
  setDeepSpaceVisible(visible: boolean): void {
    this.deepSpaceVisible = visible;
    this.deepSpaceGroup.visible = visible;
  }

  rebuildEuropaTransferArc(physical: boolean): void {
    const clipper = this.deepSpaceSpecs.get("europa-clipper");
    if (!clipper) return;
    if (this.europaTransferArc) {
      this.deepSpaceGroup.remove(this.europaTransferArc);
      this.europaTransferArc.geometry.dispose();
      (this.europaTransferArc.material as THREE.Material).dispose();
      this.europaTransferArc = null;
    }
    const arcPts: THREE.Vector3[] = [];
    const arcCols: number[] = [];
    const pTmp = new THREE.Vector3();
    const baseCol = new THREE.Color("#6ec4db");
    for (let k = 0; k <= 180; k++) {
      const t = k / 180;
      const yr = ASTRO.SOLAR_DEFAULT_YEARS + t * 3.35;
      const pr = propagateOsculatingHeliocentric(clipper, yr);
      arcPts.push(solarScalePoint(pr.positionAu.x, pr.positionAu.y, pr.positionAu.z, physical, pTmp).clone());
      // Smooth sine taper fades both endpoints cleanly to 0 (eliminates abrupt floating orbit stubs)
      const fade = Math.pow(Math.sin(t * Math.PI), 0.75);
      arcCols.push(baseCol.r * fade, baseCol.g * fade, baseCol.b * fade);
    }
    const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
    arcGeo.setAttribute("color", new THREE.Float32BufferAttribute(arcCols, 3));
    this.europaTransferArc = new THREE.Line(
      arcGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.europaTransferArc.frustumCulled = false;
    this.europaTransferArc.visible = this.orbitsVisible;
    this.deepSpaceGroup.add(this.europaTransferArc);
  }

  update(
    dt: number,
    solarYears: number,
    physical: boolean,
    scaleChanged: boolean,
    needSolarPosUpdate: boolean,
    earthRoot: THREE.Group | undefined,
    earthPhysRadius: number,
    state: ObservatoryState,
  ): void {
    const calYear = solarYearsToCalendarYear(solarYears);
    const era = state.solarEra;
    this.ensureOrbitalsBuilt(state.orbitals, physical);
    const customOrbitalsChanged = this.syncCustomOrbitals(
      state.customOrbitals,
      state.orbitals?.epoch ?? "",
    );
    if (state.solarPlaying) {
      const baseSimRate = Math.min(2.4, Math.max(0.12, state.solarSpeed * 0.08));
      const inspectedTrack = this.earthTracks.find(
        (track) => track.id === state.selectedSolarBody,
      );
      const simRate = inspectedTrack
        ? Math.min(baseSimRate, 0.12 / Math.max(0.5, inspectedTrack.motion * 0.16))
        : baseSimRate;
      this.simElapsedSec += dt * simRate;
    }
    const satSimSec = this.simElapsedSec;
    if (scaleChanged && this.orbitalsBuilt) {
      this.rebuildEuropaTransferArc(physical);
    }

    const isReal = state.solarEra === "real-2026";
    if (!isReal) this.lastDeepSpacePhysical = null;
    const deepSpaceScaleChanged = isReal && this.lastDeepSpacePhysical !== physical;
    // Stay visible across Overview AND 1:1 Physical scale (parent earthInertialGroup scales cleanly!)
    this.earthRealOrbitGroup.visible = isReal;
    const moon = this.targets.get("moon")?.object;
    const spec = MAJOR_MOONS[0];
    this.lunarFrame.visible = !!moon;
    this.cislunarFrame.visible = !!earthRoot;
    if (moon) {
      moon.updateWorldMatrix(true, false);
      moon.getWorldPosition(this.lunarFrame.position);
      this.group.worldToLocal(this.lunarFrame.position);
      const earthScale = this.group.getWorldScale(this.tmpScale).x || 1;
      const lunarScale = physical ? spec.physicalOrbitRadius / spec.orbitRadius : 1;
      // Track the Moon's optical shrink so lunar craft & rings never dwarf the optically scaled Moon
      const baseMoonR = Math.max(1e-6, physical ? spec.physicalRadius : spec.radius);
      const moonOptical = Math.min(1, Math.max(0.02, moon.scale.x / baseMoonR));
      this.lunarFrame.scale.setScalar((lunarScale * moonOptical) / earthScale);
      // Apollo/Artemis craft never render larger than 28% of the Moon's current optical radius
      const craftScaleCap = 0.28 * moon.scale.x;
      for (const mesh of this.historicalMeshes.values()) {
        if (mesh.parent !== this.lunarFrame) continue;
        const capped = Math.min(HISTORICAL_ORBITAL_SCALE, craftScaleCap);
        if (Math.abs(mesh.scale.x - capped) > 1e-9) mesh.scale.setScalar(capped);
      }
    }
    if (earthRoot) {
      earthRoot.getWorldPosition(this.cislunarFrame.position);
      this.group.worldToLocal(this.cislunarFrame.position);
      const earthScale = this.group.getWorldScale(this.tmpScale).x || 1;
      const lunarScale = physical ? spec.physicalOrbitRadius / spec.orbitRadius : 1;
      this.cislunarFrame.scale.setScalar(lunarScale / earthScale);
    }
    this.deepSpaceGroup.visible = isReal && this.deepSpaceVisible;
    if (this.europaTransferArc) this.europaTransferArc.visible = this.orbitsVisible && isEpochObjectActive("europa-clipper", calYear, era);
    if (this.glonassMesh) this.glonassMesh.visible = this.constellationsVisible && isEpochObjectActive("glonass", calYear, era);
    if (this.starlinkMesh) {
      const starlinkActive = isEpochObjectActive("starlink", calYear, era);
      this.starlinkMesh.count = starlinkActive ? starlinkSampleCount(calYear, this.starlinkData.length) : 0;
      this.starlinkMesh.visible = this.constellationsVisible && this.starlinkMesh.count > 0;
    }
    if (this.parkerGroup) this.parkerGroup.visible = isEpochObjectActive("parker", calYear, era);
    for (let i = 0; i < this.earthTracks.length; i++) {
      const track = this.earthTracks[i];
      track.mesh.visible = track.custom ? isReal : isEpochObjectActive(track.id, calYear, era);
      track.line.visible = track.mesh.visible && this.orbitsVisible;
      if (!track.mesh.visible || !earthRoot) continue;
      const phase = track.initialPhase + satSimSec * track.motion * 0.16;
      if (track.earthLog) {
        evaluateEarthOrbitPoint(track.el, track.radius, phase, this.tmpKepler, track.shellOffsetVis);
      } else {
        evaluateKeplerPoint(track.el, track.radius, phase, this.tmpKepler);
      }
      // lunarFrame / cislunarFrame / earthRealOrbitGroup already carry the parent body's position;
      // child meshes stay strictly in parent-frame local Kepler coordinates matching their orbit ring.
      track.mesh.position.copy(this.tmpKepler);
      track.mesh.lookAt(track.mesh.parent!.getWorldPosition(this.tmpPos));
    }

    const needKeplerSatellites =
      state.solarPlaying ||
      scaleChanged ||
      customOrbitalsChanged ||
      !Number.isFinite(this.lastStationsYears) ||
      Math.abs(solarYears - this.lastStationsYears) > 1e-9 ||
      this.lastStationsPhysical !== physical;

    if (
      isReal &&
      state.orbitals &&
      this.earthRealOrbitGroup.visible &&
      earthRoot &&
      needKeplerSatellites
    ) {
      this.lastStationsYears = solarYears;
      this.lastStationsPhysical = physical;
      if (this.glonassMesh) {
        const d = this.dummy;
        for (let i = 0; i < this.glonassData.length; i++) {
          const el = this.glonassData[i];
          evaluateEarthOrbitPoint(
            el,
            meanMotionToSemiMajorKm(el.meanMotion),
            satSimSec * el.meanMotion * 0.16,
            this.tmpKepler,
            0,
          );
          d.position.set(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z);
          d.lookAt(0, 0, 0);
          d.scale.setScalar(0.55);
          d.updateMatrix();
          this.glonassMesh.setMatrixAt(i, d.matrix);
        }
        this.glonassMesh.instanceMatrix.needsUpdate = true;
      }

      if (this.starlinkMesh) {
        const d = this.dummy;
        for (let i = 0; i < this.starlinkMesh.count; i++) {
          const el = this.starlinkData[i];
          const semiMajorKm = Math.max(
            EARTH_MEAN_RADIUS_KM + STARLINK_MIN_SHELL_ALT_KM,
            meanMotionToSemiMajorKm(el.meanMotion),
          );
          evaluateEarthOrbitPoint(
            el,
            semiMajorKm,
            satSimSec * el.meanMotion * 0.16,
            this.tmpKepler,
            STARLINK_SHELL_OFFSET + (i % 7) * 0.0003,
          );
          d.position.set(this.tmpKepler.x, this.tmpKepler.y, this.tmpKepler.z);
          d.lookAt(0, 0, 0);
          d.scale.setScalar(0.42);
          d.updateMatrix();
          this.starlinkMesh.setMatrixAt(i, d.matrix);
        }
        this.starlinkMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (state.orbitals) {
      const moonSpec = MAJOR_MOONS[0];
      const moonOrbitR = physical ? moonSpec.physicalOrbitRadius : moonSpec.orbitRadius;
      for (let i = 0; i < state.orbitals.deepSpace.length; i++) {
        const p = state.orbitals.deepSpace[i];
        const marker = this.deepSpaceMarkers.get(p.id);
        if (!marker) continue;
        marker.visible = isEpochObjectActive(p.id, calYear, era);
        if (!marker.visible || !(needSolarPosUpdate || scaleChanged || deepSpaceScaleChanged)) continue;
        if (p.id === "jwst" && earthRoot) {
          marker.scale.setScalar(physical ? 0.05 : 0.56);
          const earthDir = this.tmpDir.copy(earthRoot.position).normalize();
          // True Sun-Earth L2 lies strictly BEYOND the Moon's orbit (~1.42 x lunar distance in observatory scaling)
          const l2Offset = moonOrbitR * 1.42;
          marker.position
            .copy(earthRoot.position)
            .addScaledVector(earthDir, l2Offset);
          marker.position.y += physical ? 0.004 : 0.04;
          marker.lookAt(earthRoot.position);
        } else {
          marker.scale.setScalar(physical ? 0.035 : 0.72);
          const prop = propagateOsculatingHeliocentric(p, solarYears, this.tmpProbe);
          solarScalePoint(
            prop.positionAu.x,
            prop.positionAu.y,
            prop.positionAu.z,
            physical,
            marker.position,
          );
          if (earthRoot && p.id === "europa-clipper") {
            const minSep = physical ? earthPhysRadius * 3.0 : 0.36;
            const sep = marker.position.distanceTo(earthRoot.position);
            if (sep < minSep) {
              const earthDir = this.tmpDir.copy(earthRoot.position).normalize();
              const nudge = physical ? 0.032 : 0.32;
              marker.position.x -= earthDir.z * nudge;
              marker.position.z += earthDir.x * nudge;
              marker.position.y += physical ? 0.006 : 0.045;
            }
          }
          marker.lookAt(0, 0, 0);
        }
      }
      if (this.parkerGroup?.visible) {
        const pk = heliocentricKeplerPositionAu(PARKER_PROBE_SPEC, solarYears, this.tmpKepler);
        solarScalePoint(pk.x, pk.y, pk.z, physical, this.parkerGroup.position);
        this.parkerGroup.scale.setScalar(physical ? 0.055 : 0.78);
        this.parkerGroup.lookAt(0, 0, 0);
      }
      if (isReal && (scaleChanged || deepSpaceScaleChanged) && this.parkerOrbitLine) {
        this.rebuildParkerOrbitLine(physical);
      }
      if (this.parkerOrbitLine) this.parkerOrbitLine.visible = this.orbitsVisible && !!this.parkerGroup?.visible;
      if (isReal) this.lastDeepSpacePhysical = physical;
    }

    this.syncSpacecraftMarkers(state.spacecraft, physical, solarYears, calYear, era);
  }

  private syncSpacecraftMarkers(
    spacecraft: SpacecraftEntry[],
    physical: boolean,
    solarYears: number,
    calYear: number,
    era: ObservatoryState["solarEra"],
  ): void {
    const { assets } = this.ctx;
    for (let i = 0; i < spacecraft.length; i++) {
      const sc = spacecraft[i];
      let markerGroup = this.spacecraftMarkers.get(sc.id);
      let stem = this.spacecraftStems.get(sc.id);
      if (!markerGroup) {
        markerGroup =
          sc.id === "new-horizons"
            ? buildNewHorizonsProbe(assets.metalNormalTex, assets.envMap, sc.id)
            : buildVoyagerProbe(assets.metalNormalTex, assets.envMap, sc.id);
        const glbUrl = sc.id === "new-horizons" ? "./models/cassini.glb" : "./models/voyager.glb";
        const rotOffset: [number, number, number] =
          sc.id === "new-horizons" ? [0, 0, 0] : [-Math.PI / 2, 0, 0];
        upgradeGroupWithNASA_GLB(markerGroup, glbUrl, 0.45, assets, sc.id, rotOffset);

        this.group.add(markerGroup);
        this.spacecraftMarkers.set(sc.id, markerGroup);
        this.targets.set(sc.id, {
          object: markerGroup,
          flyDist: (phys) => (phys ? 0.25 : 0.86),
          bias: "default",
        });

        stem = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(),
            new THREE.Vector3(),
          ]),
          new THREE.LineBasicMaterial({
            color: PALETTE.amber,
            transparent: true,
            opacity: 0.32,
          }),
        );
        stem.frustumCulled = false;
        stem.visible = this.orbitsVisible;
        this.group.add(stem);
        this.spacecraftStems.set(sc.id, stem);
      }

      if (!isEpochObjectActive(sc.id, calYear, era)) {
        markerGroup.visible = false;
        if (stem) stem.visible = false;
        continue;
      }
      markerGroup.visible = true;
      markerGroup.scale.setScalar(physical ? 0.10 : 0.90);

      const prop = propagateDeepSpaceProbe(sc, solarYears, this.tmpProbe);
      solarScalePoint(
        prop.positionAu.x,
        prop.positionAu.y,
        prop.positionAu.z,
        physical,
        this.tmpPos,
      );
      markerGroup.position.copy(this.tmpPos);
      markerGroup.lookAt(0, 0, 0);
      if (stem) {
        stem.visible = this.orbitsVisible;
        const attr = stem.geometry.getAttribute("position") as THREE.BufferAttribute;
        attr.setXYZ(0, this.tmpPos.x, this.tmpPos.y, this.tmpPos.z);
        attr.setXYZ(1, this.tmpPos.x, 0, this.tmpPos.z);
        attr.needsUpdate = true;
      }
    }
  }

  private syncCustomOrbitals(customOrbitals: OrbitalElement[], catEpoch: string): boolean {
    if (!this.orbitalsBuilt || customOrbitals.length === 0) return false;
    const { assets } = this.ctx;
    const catEpochMs = Date.parse(catEpoch);
    let added = false;
    for (const st of customOrbitals) {
      if (this.stationMeshes.has(st.id)) continue;
      added = true;
      const e = Math.min(0.95, st.eccentricity);
      const clampedEl = { ...st, eccentricity: e };
      const semiMajorKm = meanMotionToSemiMajorKm(st.meanMotion);
      const stEpochMs = Date.parse(st.epoch);
      this.stationEpochOffsetDays.set(
        st.id,
        Number.isFinite(stEpochMs) && Number.isFinite(catEpochMs)
          ? (catEpochMs - stEpochMs) / ASTRO.MS_PER_DAY
          : 0,
      );
      const mesh = buildArktikaSatellite(assets.metalNormalTex, assets.envMap, st.id);
      this.addTrack(st.id, mesh, clampedEl, semiMajorKm, st.meanMotion, "#4de2c5", 0.62, true, true, 0);
      mesh.scale.setScalar(ARKTIKA_SCALE);
      mesh.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) obj.frustumCulled = false;
      });
      this.stationMeshes.set(st.id, mesh);
      this.earthRealOrbitGroup.add(mesh);
      this.targets.set(st.id, {
        object: mesh,
        flyDist: (phys) => (phys ? 0.007 : 0.062),
        bias: "default",
      });
    }
    return added;
  }

  getParkerGroup(): THREE.Group | null {
    return this.parkerGroup;
  }

  getPickCandidates(): THREE.Object3D[] {
    return [
      ...Array.from(this.spacecraftMarkers.values()),
      ...Array.from(this.stationMeshes.values()),
      ...this.historicalMeshes.values(),
      ...Array.from(this.deepSpaceMarkers.values()),
      ...(this.parkerGroup ? [this.parkerGroup] : []),
    ];
  }
}
