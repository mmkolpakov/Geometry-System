/**
 * Deterministic real-source astrophysics & 3D zero-overlap audit across all orbital,
 * star-system, Earth-satellite, and GLB asset configurations.
 *
 * Ground-truth references:
 *  - Solar System: NASA JPL DE440 / IAU 2015 nominal solar/planetary constants
 *  - Exoplanets: NASA Exoplanet Archive / Agol et al. (2021) [TRAPPIST-1] & Kervella et al. (2017) / Beichman & Sanghi (2025) [Alpha Cen AB]
 *  - Earth Satellites: CfA GCAT / CelesTrak NORAD GP (μ_Earth = 398600.4418 km³/s², μ_Moon = 4902.800066 km³/s²)
 */

// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { join } from "node:path";
// @ts-expect-error Vitest's Node runtime provides these modules while the app tsconfig omits Node types.
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import orbitalCatalogRaw from "../../public/data/orbitals.json?raw";
import spacecraftCatalogRaw from "../../public/data/spacecraft.json?raw";
import epochRegistry from "../data/epoch-lifecycle.v1.json";
import {
  ALPHA_CEN_AB_PRESET,
  SOLAR_SYSTEM_PRESET,
  TRAPPIST_1_PRESET,
  type StarSystemPresetV1,
} from "../data/starSystems";
import {
  getHistoricalOrbitalEntries,
  getSolarTimelineMilestones,
  isEpochObjectActive,
} from "../domain/epochLifecycle";
import { MAJOR_KEPLER_MOONS, majorMoonUnitDirectionEcl } from "../domain/systems";
import { useObservatoryStore, type ObservatoryState, type OrbitalCatalog } from "../state/observatoryStore";
import { makeTestContext } from "./sceneTestContext";
import { MAJOR_MOONS, solarScaleRadius } from "./scenes/solar/solarConfig";
import {
  earthAltitudeKmToVisRadius,
  evaluateEarthOrbitPoint,
  LEO_SHELL_OFFSETS,
  meanMotionToSemiMajorKm,
  SolarSatellitesController,
} from "./scenes/solar/SolarSatellitesController";

const SIDEREAL_YEAR_DAYS = 365.256363;
const EARTH_MEAN_RADIUS_KM = 6371.0084;
const MOON_MEAN_RADIUS_KM = 1737.4;
const EARTH_MU_KM3_S2 = 398600.4418;
const MOON_MU_KM3_S2 = 4902.800066;
const SECONDS_PER_DAY = 86400;

/** Authoritative IAU / JPL mean volumetric radii (km) for Solar System reference checks. */
const IAU_SOLAR_RADII_KM: Readonly<Record<string, number>> = {
  sun: 695700,
  mercury: 2439.7,
  venus: 6051.8,
  earth: 6371.0,
  mars: 3389.5,
  jupiter: 69911,
  saturn: 58232,
  uranus: 25362,
  neptune: 24622,
  pluto: 1188.3,
};

/** Authoritative IAU / JPL axial obliquities (deg) for major planets + Pluto. */
const IAU_OBLIQUITY_DEG: Readonly<Record<string, number>> = {
  mercury: 0.034,
  venus: 177.36,
  earth: 23.439,
  mars: 25.19,
  jupiter: 3.13,
  saturn: 26.73,
  uranus: 97.77,
  neptune: 28.32,
  pluto: 119.61,
};

const ORBITALS = JSON.parse(orbitalCatalogRaw) as OrbitalCatalog;

function collectTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) collectTsFiles(full, out);
    else if (/\.(?:ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) out.push(full);
  }
  return out;
}

describe("1. Solar System (solar-j2000.v1.json) vs JPL / IAU physical ground truth", () => {
  it("satisfies Kepler's 3rd law (T²/a³ ≈ 1.00 ± 0.01) across all planets, dwarf/minor bodies, comets & Parker", () => {
    for (const p of SOLAR_SYSTEM_PRESET.planets) {
      const ratio = (p.periodYears ** 2) / (p.semimajorAu ** 3);
      expect(Math.abs(ratio - 1), `${p.id} Kepler T²/a³=${ratio}`).toBeLessThan(0.01);
    }
    for (const body of [
      ...SOLAR_SYSTEM_PRESET.minorBodies,
      ...SOLAR_SYSTEM_PRESET.comets,
      ...SOLAR_SYSTEM_PRESET.probes,
    ]) {
      const periodYears = body.periodDays / SIDEREAL_YEAR_DAYS;
      const ratio = (periodYears ** 2) / (body.aAu ** 3);
      expect(Math.abs(ratio - 1), `${body.id} Kepler T²/a³=${ratio}`).toBeLessThan(0.01);
      expect(body.e, `${body.id} eccentricity`).toBeGreaterThanOrEqual(0);
      expect(body.e, `${body.id} bound ellipse`).toBeLessThan(1);
      expect(body.iDeg, `${body.id} inclination`).toBeGreaterThanOrEqual(0);
      expect(body.iDeg, `${body.id} inclination`).toBeLessThanOrEqual(180);
    }
  });

  it("matches IAU / JPL physical radii, obliquities, eccentricities, and inclinations", () => {
    const sun = SOLAR_SYSTEM_PRESET.stars[0];
    expect(Math.abs(sun.radiusKm - IAU_SOLAR_RADII_KM.sun) / IAU_SOLAR_RADII_KM.sun).toBeLessThan(0.005);

    for (const p of SOLAR_SYSTEM_PRESET.planets) {
      const refR = IAU_SOLAR_RADII_KM[p.id];
      expect(refR, `missing IAU radius ref for ${p.id}`).toBeDefined();
      expect(Math.abs(p.radiusKm - refR) / refR, `${p.id} radiusKm`).toBeLessThan(0.01);

      const refObl = IAU_OBLIQUITY_DEG[p.id];
      expect(refObl, `missing IAU obliquity ref for ${p.id}`).toBeDefined();
      expect(Math.abs(p.visual.obliquityDeg - refObl), `${p.id} obliquityDeg`).toBeLessThan(0.5);

      expect(p.eccentricity, `${p.id} e`).toBeGreaterThanOrEqual(0);
      expect(p.eccentricity, `${p.id} e < 1`).toBeLessThan(1);
      expect(p.inclinationDeg, `${p.id} inc`).toBeGreaterThanOrEqual(0);
      expect(p.inclinationDeg, `${p.id} inc`).toBeLessThan(30);
    }

    // IAU 2015 Res. B3 nominal solar effective temperature & Pluto retrograde spin
    expect(sun.tempK).toBe(5772);
    const pluto = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")!;
    expect(pluto.spinRateEarth).toBeCloseTo(-0.1566, 4);

    // Triton true retrograde orbit in ecliptic coordinates: Lz = (r x v)_z < 0 (not double-negated prograde)
    const triton = MAJOR_KEPLER_MOONS.find((m) => m.id === "triton")!;
    expect(triton.periodDays).toBeGreaterThan(0);
    expect(triton.inclinationDeg).toBeGreaterThan(90);
    const dtYr = 0.01 / 365.25;
    for (const epochYr of [0, 10, 26.95]) {
      const r0 = majorMoonUnitDirectionEcl(triton, epochYr);
      const r1 = majorMoonUnitDirectionEcl(triton, epochYr + dtYr);
      const vx = (r1.x - r0.x) / dtYr;
      const vy = (r1.y - r0.y) / dtYr;
      const lz = r0.x * vy - r0.y * vx;
      expect(lz, `Triton ecliptic angular momentum Lz at yr=${epochYr}`).toBeLessThan(0);
    }
  });

  it("maintains zero planet-to-planet, ring-to-planet, and moon-to-planet/neighbor overlaps in logarithmic scale", () => {
    const sunR = SOLAR_SYSTEM_PRESET.stars[0].visual.overviewRadius;
    const majors = SOLAR_SYSTEM_PRESET.planets.filter((p) => p.category === "major");

    // Innermost planet clears the Sun at perihelion
    const mercury = majors[0];
    const mercuryPeriVis = solarScaleRadius(mercury.semimajorAu * (1 - mercury.eccentricity), false);
    expect(mercuryPeriVis - mercury.visual.overviewRadius).toBeGreaterThan(sunR);

    // Adjacent major planet envelopes (including Saturn 2.55R & Uranus 1.64R rings + planet atmospheres) never overlap
    const envelopeRadius = (p: StarSystemPresetV1["planets"][number]) => {
      if (p.id === "saturn") return p.visual.overviewRadius * 2.55;
      if (p.id === "uranus") return p.visual.overviewRadius * 1.64;
      return p.visual.overviewRadius * (p.visual.atmo?.radiusMult ?? 1.0);
    };
    for (let i = 0; i < majors.length - 1; i++) {
      const inner = majors[i];
      const outer = majors[i + 1];
      const innerAphelionVis = solarScaleRadius(inner.semimajorAu * (1 + inner.eccentricity), false);
      const outerPerihelionVis = solarScaleRadius(outer.semimajorAu * (1 - outer.eccentricity), false);
      expect(
        outerPerihelionVis - envelopeRadius(outer),
        `${inner.id} vs ${outer.id} radial clearance`,
      ).toBeGreaterThan(innerAphelionVis + envelopeRadius(inner));
    }

    // Moon clearances against parent surface/rings AND sibling moons around the same parent
    const planetById = new Map(SOLAR_SYSTEM_PRESET.planets.map((p) => [p.id, p]));
    const moonsByParent = new Map<string, typeof MAJOR_MOONS>();
    for (const m of MAJOR_MOONS) {
      const parent = planetById.get(m.parentId)!;
      expect(m.orbitRadius - m.radius, `${m.id} clears ${parent.id}`).toBeGreaterThan(envelopeRadius(parent));
      const list = moonsByParent.get(m.parentId) ?? [];
      list.push(m);
      moonsByParent.set(m.parentId, list);
    }
    for (const [parentId, siblings] of moonsByParent) {
      const sorted = [...siblings].sort((a, b) => a.orbitRadius - b.orbitRadius);
      for (let i = 0; i < sorted.length - 1; i++) {
        const inner = sorted[i];
        const outer = sorted[i + 1];
        expect(
          outer.orbitRadius - outer.radius,
          `${parentId} moons ${inner.id} vs ${outer.id}`,
        ).toBeGreaterThan(inner.orbitRadius + inner.radius);
      }
    }
  });
});

describe("2. Exoplanet Presets (TRAPPIST-1 & Alpha Centauri AB) vs NASA Exoplanet Archive / Agol 2021 / Kervella 2017", () => {
  it("satisfies stellar-mass-scaled Kepler's 3rd law (T²·M★/a³ ≈ 1.00 ± 0.05) for all 7 TRAPPIST-1 planets", () => {
    expect(TRAPPIST_1_PRESET.planets).toHaveLength(7);
    const mStar = TRAPPIST_1_PRESET.stars[0].massSolar;
    expect(mStar).toBeCloseTo(0.0898, 3);
    for (const p of TRAPPIST_1_PRESET.planets) {
      const ratio = (p.periodYears ** 2 * mStar) / (p.semimajorAu ** 3);
      expect(Math.abs(ratio - 1), `${p.id} Kepler T²·M/a³=${ratio}`).toBeLessThan(0.05);
      expect(p.eccentricity).toBeGreaterThanOrEqual(0);
      expect(p.eccentricity).toBeLessThan(0.05);
    }
  });

  it("satisfies Kepler's 3rd law for Alpha Centauri A C1 candidate and AB binary companion (Kervella 2017)", () => {
    const mA = ALPHA_CEN_AB_PRESET.stars[0].massSolar;
    expect(mA).toBeCloseTo(1.0788, 3);
    // Kervella et al. (2017) dynamical mass of Alpha Centauri B = 0.9092 M_sun
    const ALPHA_CEN_B_MASS_SOLAR = 0.9092;
    for (const p of ALPHA_CEN_AB_PRESET.planets) {
      const mEff = p.id === "alpha-cen-b-companion" ? mA + ALPHA_CEN_B_MASS_SOLAR : mA;
      const ratio = (p.periodYears ** 2 * mEff) / (p.semimajorAu ** 3);
      expect(Math.abs(ratio - 1), `${p.id} Kepler T²·M/a³=${ratio}`).toBeLessThan(0.05);
      expect(p.eccentricity).toBeGreaterThanOrEqual(0);
      expect(p.eccentricity).toBeLessThan(1);
    }
  });

  it("guarantees zero star-to-planet and planet-to-planet collisions in logarithmic overview scale", () => {
    for (const preset of [TRAPPIST_1_PRESET, ALPHA_CEN_AB_PRESET]) {
      const starR = preset.stars[0].visual.overviewRadius;
      const sorted = [...preset.planets].sort((a, b) => a.semimajorAu - b.semimajorAu);
      const firstPeri = solarScaleRadius(sorted[0].semimajorAu * (1 - sorted[0].eccentricity), false, preset);
      expect(firstPeri - sorted[0].visual.overviewRadius, `${preset.id} star clearance`).toBeGreaterThan(starR);

      for (let i = 0; i < sorted.length - 1; i++) {
        const inner = sorted[i];
        const outer = sorted[i + 1];
        const innerMax = solarScaleRadius(inner.semimajorAu * (1 + inner.eccentricity), false, preset) +
          inner.visual.overviewRadius * (inner.visual.atmo?.radiusMult ?? 1.0);
        const outerMin = solarScaleRadius(outer.semimajorAu * (1 - outer.eccentricity), false, preset) -
          outer.visual.overviewRadius * (outer.visual.atmo?.radiusMult ?? 1.0);
        expect(outerMin, `${preset.id}: ${inner.id} vs ${outer.id}`).toBeGreaterThan(innerMax);
      }
    }
  });
});

describe("3. Earth Satellites (GCAT + NORAD GP) physics, monotonic radial ordering & ZERO Moon crossing", () => {
  const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.overviewRadius;
  const earthAtmo = earthR * 1.07;
  const moonSpec = MAJOR_MOONS[0];
  const moonInnerEdge = moonSpec.orbitRadius - moonSpec.radius;

  it("validates GCAT Kepler elements and launch/end provenance on every historical orbital entry", () => {
    const entries = getHistoricalOrbitalEntries();
    expect(entries.length).toBeGreaterThanOrEqual(15);

    for (const entry of entries) {
      const orb = entry.historicalOrbital!;
      expect(orb.perigeeKm, `${entry.id} perigeeKm`).toBeGreaterThan(0);
      expect(orb.apogeeKm, `${entry.id} apogeeKm >= perigeeKm`).toBeGreaterThanOrEqual(orb.perigeeKm);
      expect(orb.eccentricity, `${entry.id} e`).toBeGreaterThanOrEqual(0);
      expect(orb.eccentricity, `${entry.id} e < 1`).toBeLessThan(1);
      expect(orb.inclinationDeg, `${entry.id} inc`).toBeGreaterThanOrEqual(0);
      expect(orb.inclinationDeg, `${entry.id} inc`).toBeLessThanOrEqual(180);

      const refRadius = orb.center === "moon" ? MOON_MEAN_RADIUS_KM : EARTH_MEAN_RADIUS_KM;
      const mu = orb.center === "moon" ? MOON_MU_KM3_S2 : EARTH_MU_KM3_S2;
      const aKm = refRadius + (orb.perigeeKm + orb.apogeeKm) * 0.5;
      const expectedE = (orb.apogeeKm - orb.perigeeKm) / (2 * aKm);
      const expectedN = SECONDS_PER_DAY / (2 * Math.PI * Math.sqrt((aKm ** 3) / mu));

      expect(Math.abs(orb.eccentricity - expectedE), `${entry.id} eccentricity vs apsides`).toBeLessThan(1e-3);
      if (entry.accuracy === "real") {
        expect(
          Math.abs(orb.meanMotionRevPerDay - expectedN) / expectedN,
          `${entry.id} Kepler meanMotion vs μ`,
        ).toBeLessThan(1e-3);

        const prov = entry.provenance;
        expect(prov, `${entry.id} provenance`).toBeDefined();
        expect(prov!.cosparId.trim().length, `${entry.id} cosparId`).toBeGreaterThan(0);
        expect(prov!.noradId ?? 0, `${entry.id} noradId`).toBeGreaterThan(0);
        expect(prov!.launchSite.latDeg).toBeGreaterThanOrEqual(-90);
        expect(prov!.launchSite.latDeg).toBeLessThanOrEqual(90);
        expect(prov!.launchSite.lonDeg).toBeGreaterThanOrEqual(-180);
        expect(prov!.launchSite.lonDeg).toBeLessThanOrEqual(180);
        if (prov!.endSite) {
          expect(prov!.endSite.latDeg).toBeGreaterThanOrEqual(-90);
          expect(prov!.endSite.latDeg).toBeLessThanOrEqual(90);
          expect(prov!.endSite.lonDeg).toBeGreaterThanOrEqual(-180);
          expect(prov!.endSite.lonDeg).toBeLessThanOrEqual(180);
        }
      }
    }

    // Verify all real non-orbital epoch entries also carry valid provenance coordinates
    for (const raw of epochRegistry.entries) {
      if (raw.accuracy === "real" && "provenance" in raw && raw.provenance) {
        expect(raw.provenance.cosparId.trim().length, `${raw.id} cosparId`).toBeGreaterThan(0);
        expect(raw.provenance.launchSite.latDeg).toBeGreaterThanOrEqual(-90);
        expect(raw.provenance.launchSite.latDeg).toBeLessThanOrEqual(90);
        expect(raw.provenance.launchSite.lonDeg).toBeGreaterThanOrEqual(-180);
        expect(raw.provenance.launchSite.lonDeg).toBeLessThanOrEqual(180);
      }
    }
  });

  it("enforces strict monotonicity on earthAltitudeKmToVisRadius across [0, 42000] km inside (earthAtmo, moonInnerEdge)", () => {
    const altitudes = [0, 120, 149, 168, 250, 340, 415, 550, 615, 1659, 3935, 10000, 19137, 35786, 39956, 42000];
    let prev = -Infinity;
    for (const alt of altitudes) {
      const r = earthAltitudeKmToVisRadius(alt);
      expect(r, `alt=${alt} km > earthAtmo`).toBeGreaterThan(earthAtmo);
      expect(r, `alt=${alt} km < moonInnerEdge`).toBeLessThan(moonInnerEdge);
      expect(r, `strict monotonicity at alt=${alt} km`).toBeGreaterThan(prev);
      prev = r;
    }
  });

  it("keeps EVERY Earth satellite (15 historical + ISS/Tiangong/Arktika + GLONASS + Starlink) strictly inside (earthAtmo, moonInnerEdge)", () => {
    const earthHistoricalIds = [
      "sputnik-1", "sputnik-2", "explorer-1", "vanguard-1", "korabl-sputnik-2",
      "vostok-1", "mercury-ma6", "molniya-1", "salyut-1", "skylab",
      "salyut-6-7", "space-shuttle", "mir", "buran", "hubble",
    ];
    const earthEntries = getHistoricalOrbitalEntries().filter((e) => !e.historicalOrbital?.center);
    expect(earthEntries.map((e) => e.id).sort()).toEqual([...earthHistoricalIds].sort());

    const sampleOrbitRange = (
      el: Parameters<typeof evaluateEarthOrbitPoint>[0],
      aKm: number,
      offset: number,
    ) => {
      let minR = Infinity;
      let maxR = -Infinity;
      const pt = { x: 0, y: 0, z: 0 };
      const e = el.eccentricity;
      for (let k = 0; k < 192; k++) {
        const E = (k / 192) * Math.PI * 2;
        const M = E - e * Math.sin(E);
        evaluateEarthOrbitPoint(el, aKm, M - (el.meanAnomalyDeg * Math.PI) / 180, pt, offset);
        const r = Math.hypot(pt.x, pt.y, pt.z);
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
      return { minR, maxR };
    };

    const bounds = new Map<string, { minR: number; maxR: number; halfSpan: number }>();

    for (const entry of earthEntries) {
      const orb = entry.historicalOrbital!;
      const aKm = EARTH_MEAN_RADIUS_KM + (orb.perigeeKm + orb.apogeeKm) * 0.5;
      const offset = LEO_SHELL_OFFSETS[entry.id] ?? 0;
      const el = { ...orb, meanAnomalyDeg: 0 };
      const { minR, maxR } = sampleOrbitRange(el, aKm, offset);
      const halfSpan = 0.0035;
      expect(minR - halfSpan, `${entry.id} perigee clears Earth atmo`).toBeGreaterThan(earthAtmo);
      expect(maxR + halfSpan, `${entry.id} apogee strictly inside Moon`).toBeLessThan(moonInnerEdge);
      bounds.set(entry.id, { minR, maxR, halfSpan });
    }

    // Live NORAD stations: ISS, Tiangong, Arktika-M1
    for (const st of ORBITALS.stations) {
      const aKm = meanMotionToSemiMajorKm(st.meanMotion);
      const offset = LEO_SHELL_OFFSETS[st.id] ?? 0;
      const halfSpan = st.id === "iss" ? 0.0055 : st.id === "tiangong" ? 0.0035 : 0.0043;
      const { minR, maxR } = sampleOrbitRange(st, aKm, offset);
      expect(minR - halfSpan, `${st.id} perigee clears Earth atmo`).toBeGreaterThan(earthAtmo);
      expect(maxR + halfSpan, `${st.id} apogee strictly inside Moon`).toBeLessThan(moonInnerEdge);
      bounds.set(st.id, { minR, maxR, halfSpan });
    }

    // GLONASS MEO constellation
    for (const gl of ORBITALS.glonass) {
      const aKm = meanMotionToSemiMajorKm(gl.meanMotion);
      const { minR, maxR } = sampleOrbitRange(gl, aKm, 0);
      expect(minR - 0.0052, `GLONASS ${gl.id} clears Earth atmo`).toBeGreaterThan(earthAtmo);
      expect(maxR + 0.0052, `GLONASS ${gl.id} strictly inside Moon`).toBeLessThan(moonInnerEdge);
    }

    // Starlink LEO constellation
    for (const sl of ORBITALS.starlinkSample) {
      const aKm = Math.max(EARTH_MEAN_RADIUS_KM + 520, meanMotionToSemiMajorKm(sl.meanMotion));
      const { minR, maxR } = sampleOrbitRange(sl, aKm, 0.0132);
      expect(minR - 0.0016, `Starlink ${sl.id} clears Earth atmo`).toBeGreaterThan(earthAtmo);
      expect(maxR + 0.0016, `Starlink ${sl.id} strictly inside Moon`).toBeLessThan(moonInnerEdge);
    }

    // Verify canonical radial ordering: Earth < LEO (ISS/Tiangong) < MEO (GLONASS) < HEO apogee (Molniya/Arktika) < Moon
    const glonassR = earthAltitudeKmToVisRadius(
      meanMotionToSemiMajorKm(ORBITALS.glonass[0].meanMotion) - EARTH_MEAN_RADIUS_KM,
    );
    expect(earthAtmo).toBeLessThan(bounds.get("tiangong")!.minR);
    expect(bounds.get("tiangong")!.maxR + bounds.get("tiangong")!.halfSpan)
      .toBeLessThan(bounds.get("iss")!.minR - bounds.get("iss")!.halfSpan);
    expect(bounds.get("iss")!.maxR).toBeLessThan(glonassR);
    expect(glonassR).toBeLessThan(bounds.get("molniya-1")!.maxR);
    expect(glonassR).toBeLessThan(bounds.get("arktika-m1")!.maxR);
    expect(bounds.get("molniya-1")!.maxR).toBeLessThan(moonInnerEdge);
    expect(bounds.get("arktika-m1")!.maxR).toBeLessThan(moonInnerEdge);

    // Co-active circular LEO clusters have strictly disjoint radial envelopes (zero grazing/overlap)
    const circularLeoCliques: [number, string[]][] = [
      [1978.5, ["salyut-6-7", "skylab"]],
      [1988.87, ["buran", "space-shuttle", "mir", "salyut-6-7"]],
      [1990.5, ["space-shuttle", "mir", "salyut-6-7", "hubble"]],
      [2001.1, ["space-shuttle", "mir", "iss", "hubble"]],
      [2026.95, ["tiangong", "iss", "hubble"]],
    ];
    for (const [year, ids] of circularLeoCliques) {
      for (const id of ids) {
        expect(isEpochObjectActive(id, year, "real-2026"), `${id} active at ${year}`).toBe(true);
      }
      for (let i = 0; i < ids.length - 1; i++) {
        const inner = bounds.get(ids[i])!;
        const outer = bounds.get(ids[i + 1])!;
        expect(
          outer.minR - outer.halfSpan,
          `year ${year}: ${ids[i]} vs ${ids[i + 1]} disjoint shells`,
        ).toBeGreaterThan(inner.maxR + inner.halfSpan);
      }
    }
  });

  it("verifies live SolarSatellitesController 3D orbit rings and spacecraft meshes stay inside (earthAtmo, moonInnerEdge)", () => {
    const root = new THREE.Group();
    const earth = new THREE.Group();
    root.add(earth);
    const targets: ConstructorParameters<typeof SolarSatellitesController>[3] = new Map();
    const controller = new SolarSatellitesController(root, earth, makeTestContext(), targets);
    const state: ObservatoryState = {
      ...useObservatoryStore.getState(),
      orbitals: ORBITALS,
      spacecraft: JSON.parse(spacecraftCatalogRaw).spacecraft,
      solarPlaying: false,
      solarSpeed: 1,
    };
    controller.setOrbitsVisible(true);
    controller.setConstellationsVisible(true);
    controller.setDeepSpaceVisible(true);

    for (const milestone of getSolarTimelineMilestones().filter((m) => m.era === "real-2026")) {
      state.solarYears = milestone.solarYears;
      state.solarEra = milestone.era;
      controller.update(1 / 60, state.solarYears, false, false, true, earth, 0.068, state);

      for (const child of controller.earthRealOrbitGroup.children) {
        if (child instanceof THREE.Line && child.visible) {
          const pos = child.geometry.getAttribute("position");
          for (let k = 0; k < pos.count; k++) {
            const r = Math.hypot(pos.getX(k), pos.getY(k), pos.getZ(k));
            expect(r, `${milestone.id} ring ${child.name} pt ${k} > earthAtmo`).toBeGreaterThan(earthAtmo);
            expect(r, `${milestone.id} ring ${child.name} pt ${k} < moonInnerEdge`).toBeLessThan(moonInnerEdge);
          }
        }
      }

      for (const [id, mesh] of [...controller.historicalMeshes, ...controller.stationMeshes]) {
        if (!mesh.visible || mesh.parent !== controller.earthRealOrbitGroup) continue;
        const r = mesh.position.length();
        expect(r, `${milestone.id} mesh ${id} > earthAtmo`).toBeGreaterThan(earthAtmo);
        expect(r, `${milestone.id} mesh ${id} < moonInnerEdge`).toBeLessThan(moonInnerEdge);
      }
    }
  });
});

describe("4. 3D GLB Asset Manifest Integrity (public/models/*.glb)", () => {
  it("verifies every ./models/*.glb referenced in src/engine/ exists on disk, is non-empty, and has a valid glTF header", () => {
    const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
    const engineDir = join(repoRoot, "src", "engine");
    const modelsDir = join(repoRoot, "public", "models");
    const tsFiles = collectTsFiles(engineDir);
    const referenced = new Set<string>();
    const glbRegex = /\.\/models\/([A-Za-z0-9._-]+\.glb)/g;

    for (const file of tsFiles) {
      const src = readFileSync(file, "utf8");
      for (const match of src.matchAll(glbRegex)) {
        referenced.add(match[1]);
      }
    }

    expect(referenced.size).toBeGreaterThanOrEqual(15);

    for (const fileName of [...referenced].sort()) {
      const fullPath = join(modelsDir, fileName);
      expect(existsSync(fullPath), `missing GLB asset: public/models/${fileName}`).toBe(true);
      const size = statSync(fullPath).size;
      expect(size, `empty GLB asset: public/models/${fileName}`).toBeGreaterThan(1024);
      const header = readFileSync(fullPath).subarray(0, 4).toString("ascii");
      expect(header, `invalid glTF magic header in public/models/${fileName}`).toBe("glTF");
    }
  });
});
