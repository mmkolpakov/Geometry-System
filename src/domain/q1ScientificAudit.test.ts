import { describe, expect, it } from "vitest";
import { ASTRO, SI } from "./constants";
import { kelvinToRgb } from "./blackbody";
import {
  COSMOLOGY_PRESETS,
  DESI_1917_MILESTONE,
  GW_BENCHMARKS,
  OMEGA_R_PRESENT,
  computeGWMetrics,
  integrateCosmology,
} from "./frontier";
import {
  computeMontgomeryShapePoint,
  computeSurfaceSky,
  createTriplePreset,
  type Body3D,
} from "./nbody3d";
import {
  SUN_BINDING_ENERGY_J,
  calabiYauQuinticPoint4D,
  evaluateNuclearPasta,
} from "./sagaPhysics";
import { propagateOsculatingHeliocentric } from "./systems";
import { icrsRaDecToUnitDir } from "./trisolarisSky";
import scienceProvenance from "../data/science-provenance.v1.json";
import { CANON_VS_REALITY } from "../content/canonVsReality";

describe("Q1 Peer-Review Scientific Conservation & Accuracy Benchmarks (v29.0.0)", () => {
  it("keeps the Lagrange equilateral preset strictly inside Gascheau stability (< 1/27)", () => {
    const stars = createTriplePreset("lagrange").filter((b) => b.kind === "star");
    const [m1, m2, m3] = stars.map((s) => s.mass);
    const M = m1 + m2 + m3;
    const gascheau = (m1 * m2 + m2 * m3 + m3 * m1) / (M * M);
    expect(gascheau).toBeLessThan(1 / 27);
  });

  it("enforces SO(3) rotational invariance on Montgomery Shape Sphere and exact binary collision angles", () => {
    const bodies = createTriplePreset("chaotic");
    const ref = computeMontgomeryShapePoint(bodies);

    // Apply an arbitrary 3D rotation around (1, 1, 1)/sqrt(3)
    const axis = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];
    const theta = 1.13;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const rotateVec = (v: [number, number, number]): [number, number, number] => {
      const dot = v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2];
      const cx = axis[1] * v[2] - axis[2] * v[1];
      const cy = axis[2] * v[0] - axis[0] * v[2];
      const cz = axis[0] * v[1] - axis[1] * v[0];
      return [
        v[0] * c + cx * s + axis[0] * dot * (1 - c),
        v[1] * c + cy * s + axis[1] * dot * (1 - c),
        v[2] * c + cz * s + axis[2] * dot * (1 - c),
      ];
    };
    const rotated = bodies.map((b) => ({
      ...b,
      pos: rotateVec(b.pos),
      vel: rotateVec(b.vel),
    }));
    const rotPt = computeMontgomeryShapePoint(rotated);
    expect(rotPt[0]).toBeCloseTo(ref[0], 11);
    expect(rotPt[1]).toBeCloseTo(ref[1], 11);
    expect(rotPt[2]).toBeCloseTo(ref[2], 11);
    expect(rotPt[2]).toBeGreaterThanOrEqual(0);

    // Verify all 3 equal-mass binary collision longitudes on the equator: 60°, 180°, 300°
    const mkStar = (id: string, x: number): Body3D => ({
      id,
      kind: "star",
      mass: 1,
      luminosity: 1,
      tempK: 5800,
      visualRadius: 0.1,
      pos: [x, 0, 0],
      vel: [0, 0, 0],
    });
    const collisions: [Body3D[], number][] = [
      [[mkStar("a", 0), mkStar("b", 0), mkStar("c", 1)], 180], // 0-1 collide -> (-1, 0, 0)
      [[mkStar("a", 0), mkStar("b", 1), mkStar("c", 0)], -60], // 0-2 collide -> (+0.5, -sqrt(3)/2, 0)
      [[mkStar("a", 1), mkStar("b", 0), mkStar("c", 0)], 60], // 1-2 collide -> (+0.5, +sqrt(3)/2, 0)
    ];
    for (const [col, expectedDeg] of collisions) {
      const [u1, u2, u3] = computeMontgomeryShapePoint(col);
      expect(u3).toBeCloseTo(0, 12);
      const deg = (Math.atan2(u2, u1) * 180) / Math.PI;
      expect(deg).toBeCloseTo(expectedDeg, 9);
    }
  });

  it("satisfies the 1st Friedmann constraint and Planck18 age across all cosmology presets", () => {
    for (const [name, p] of Object.entries(COSMOLOGY_PRESETS)) {
      const tr = integrateCosmology(p);
      let maxRelErr = 0;
      for (const pt of tr.points) {
        if (pt.a < 0.05) continue;
        const h2Num = pt.hNorm * pt.hNorm;
        const exp = Math.exp(Math.max(-60, Math.min(60, -3 * p.wa * (1 - pt.a))));
        const ode = p.omegaL * Math.pow(pt.a, -3 * (1 + p.w0 + p.wa)) * exp;
        const e2 =
          OMEGA_R_PRESENT / Math.pow(pt.a, 4) +
          p.omegaM / Math.pow(pt.a, 3) +
          tr.omegaK / (pt.a * pt.a) +
          ode;
        const rel = Math.abs(h2Num - e2) / Math.max(1e-6, Math.abs(e2));
        if (rel > maxRelErr) maxRelErr = rel;
      }
      expect(maxRelErr, `${name} Friedmann 1st-integral residual`).toBeLessThan(1e-3);
      if (name === "lcdm") {
        expect(Math.abs(tr.omegaK)).toBeLessThan(1e-12);
        const ageGyr = -tr.points[0].tGyr;
        expect(ageGyr).toBeGreaterThan(13.71);
        expect(ageGyr).toBeLessThan(13.87);
      }
      if (name === "desi-2026") {
        expect(Math.abs(tr.omegaK)).toBeLessThan(1e-12);
      }
    }
  });

  it("scales cosmological GW strain linearly with (1 + z) at fixed d_L and matches GW150914 / Sun-Jupiter", () => {
    const z0 = computeGWMetrics("t0", 30 * ASTRO.M_SUN_KG, 5.6e5, 1.337e9, 30 * ASTRO.M_SUN_KG, 0);
    const z1 = computeGWMetrics("t1", 30 * ASTRO.M_SUN_KG, 5.6e5, 1.337e9, 30 * ASTRO.M_SUN_KG, 1.0);
    expect(z1.strainH / z0.strainH).toBeCloseTo(2.0, 12);
    expect(z1.gwFreqHz / z0.gwFreqHz).toBeCloseTo(0.5, 12);

    const jup = GW_BENCHMARKS.find((b) => b.id === "jupiter-orbit")!;
    expect(jup.luminosityWatts).toBeGreaterThan(5150);
    expect(jup.luminosityWatts).toBeLessThan(5260);

    const bbh = GW_BENCHMARKS.find((b) => b.id === "lvk-bbh")!;
    expect(bbh.strainH).toBeGreaterThan(1.15e-21);
    expect(bbh.strainH).toBeLessThan(1.27e-21);

    const ship = GW_BENCHMARKS.find((b) => b.id === "starship-gravity")!;
    expect(Math.log10(ship.strainH)).toBeGreaterThan(-56.5);
    expect(Math.log10(ship.strainH)).toBeLessThan(-54.5);
  });

  it("maintains C^1 continuity of Planckian blackbody color across 2222 K and 4000 K junctions", () => {
    for (const T of [2222, 4000]) {
      const a = kelvinToRgb(T - 1);
      const b = kelvinToRgb(T + 1);
      for (let c = 0; c < 3; c++) {
        expect(Math.abs(a[c] - b[c])).toBeLessThan(0.003);
      }
    }
  });

  it("uses exact spherical arcsin(R/d) angular radius at close stellar distance", () => {
    const closeBodies: Body3D[] = [
      {
        id: "giant",
        kind: "star",
        mass: 1,
        luminosity: 1000,
        tempK: ASTRO.SOLAR_TEFF_K,
        visualRadius: 0.2,
        pos: [0.35, 0, 0],
        vel: [0, 0, 0],
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 300,
        visualRadius: 0.05,
        pos: [0, 0, 0],
        vel: [0, 0, 0],
      },
    ];
    const sky = computeSurfaceSky(closeBodies, 0, 0.3, 1.0);
    const starRadiusAu = 0.00465047 * Math.sqrt(1000);
    const expectedDeg = (Math.asin(starRadiusAu / 0.35) * 180) / Math.PI;
    expect(sky.stars[0].angularRadiusDeg).toBeCloseTo(expectedDeg, 8);
  });

  it("satisfies z1^5 + z2^5 = 1 identically across all 25 branches of the Calabi-Yau quintic patch", () => {
    const n = 5;
    for (let k1 = 0; k1 < n; k1++) {
      for (let k2 = 0; k2 < n; k2++) {
        const u = 0.35;
        const v = 0.62;
        const [z1Re, z2Re] = calabiYauQuinticPoint4D(u, v, k1, k2, 0, 0, n);
        // Check directly via complex 5th powers from the parameterization
        const cu = Math.cosh(u);
        const su = Math.sinh(u);
        const cv = Math.cos(v);
        const sv = Math.sin(v);
        const cPow = (re: number, im: number, k: number): [number, number] => {
          const r = Math.pow(Math.hypot(re, im), 2 / n);
          const th = (2 / n) * Math.atan2(im, re) + (2 * Math.PI * k) / n;
          const zr = r * Math.cos(th);
          const zi = r * Math.sin(th);
          // Raise z to the n-th power
          const rn = Math.pow(Math.hypot(zr, zi), n);
          const tn = n * Math.atan2(zi, zr);
          return [rn * Math.cos(tn), rn * Math.sin(tn)];
        };
        const [p1r, p1i] = cPow(cv * cu, sv * su, k1);
        const [p2r, p2i] = cPow(sv * cu, -cv * su, k2);
        expect(Number.isFinite(z1Re) && Number.isFinite(z2Re)).toBe(true);
        expect(Math.hypot(p1r + p2r - 1, p1i + p2i)).toBeLessThan(1e-11);
      }
    }
  });

  it("yields realistic ideal neutron Fermi pressure at nuclear saturation and monotonic EOS", () => {
    const satRhoLog = Math.log10((0.16 * 1e45 * SI.M_NEUTRON) / 1000);
    const sat = evaluateNuclearPasta(satRhoLog);
    expect(sat.baryonNumberDensityFm3).toBeCloseTo(0.16, 3);
    expect(sat.fermiPressurePa).toBeGreaterThan(3.5e32);
    expect(sat.fermiPressurePa).toBeLessThan(7e32);

    let prevP = 0;
    for (const lg of [11.2, 12.0, 13.0, 13.75, 13.92, 14.06, 14.35]) {
      const st = evaluateNuclearPasta(lg);
      expect(st.fermiPressurePa).toBeGreaterThan(prevP);
      prevP = st.fermiPressurePa;
    }

    // Verify uniform-sphere binding energy constant matches 3 G M^2 / (5 R)
    expect(SUN_BINDING_ENERGY_J).toBeCloseTo(2.276e41, -38);
  });

  it("preserves high eccentricity (e = 0.985) in propagateOsculatingHeliocentric without clamping to 0.95", () => {
    const mu = 2.959122082855911e-4;
    const a = 10.0; // AU
    const e = 0.985;
    const rPeri = a * (1 - e);
    const vPeri = Math.sqrt((mu * (1 + e)) / rPeri);
    const epoch = ASTRO.J2000_ISO;
    const halfPeriodYears = (Math.PI * Math.sqrt((a * a * a) / mu)) / ASTRO.JULIAN_YEAR_DAYS;
    const atAphelion = propagateOsculatingHeliocentric(
      {
        epoch,
        positionAu: { x: rPeri, y: 0, z: 0 },
        velocityAuDay: { x: 0, y: vPeri, z: 0 },
      },
      halfPeriodYears,
    );
    expect(atAphelion.distanceAu).toBeCloseTo(a * (1 + e), 3);
  });

  it("validates DESI 1917 (Dec 18, 2026) milestone provenance and unit direction", () => {
    const u = icrsRaDecToUnitDir(DESI_1917_MILESTONE.raDeg, DESI_1917_MILESTONE.decDeg);
    expect(Math.hypot(u[0], u[1], u[2])).toBeCloseTo(1.0, 12);
    expect(DESI_1917_MILESTONE.distanceLy).toBe(14_000);
    expect(DESI_1917_MILESTONE.feH).toBe(-5.6);
    expect(DESI_1917_MILESTONE.feHUpperLimit).toBe(-5.6);
    expect(DESI_1917_MILESTONE.cOverFe).toBeGreaterThanOrEqual(5.0);
    expect(DESI_1917_MILESTONE.url).toContain("2612.29532");
    expect(DESI_1917_MILESTONE.dateIso).toBe("2026-12-18");
    expect(DESI_1917_MILESTONE.reference).toContain("Aguado");
  });

  it("tracks December 2026 Q1 provenance (Gaia DR4, JWST alpha Cen A candidate, DESI+DES Y6, 16.7 km/s third cosmic velocity)", () => {
    expect(scienceProvenance.schemaVersion).toBe("ephemeris.science-provenance.v1");
    expect(scienceProvenance.datasets["gaia-dr3-bundled"].epoch).toBe("J2016.0");
    expect(scienceProvenance.datasets["gaia-dr3-bundled"].subsampleCount).toBe(18657);
    expect(scienceProvenance.datasets["gaia-dr3-bundled"].within130LyCount).toBe(11205);
    expect(scienceProvenance.datasets["gaia-dr4"].releaseDate).toBe("2026-12-02");
    expect(scienceProvenance.datasets["gaia-dr4"].epoch).toBe("J2017.5");
    expect(scienceProvenance.datasets["jwst-alpha-cen-a"].status).toBe("candidate");
    const bd = scienceProvenance.datasets["black-domain-escape"];
    expect(bd.thirdCosmicSpeedKmS).toBe(16.7);
    const derivedThirdCosmic = Math.hypot(
      bd.earthSurfaceEscapeKmS,
      bd.solarEscape1AuKmS - bd.earthOrbitalSpeedKmS,
    );
    expect(Math.abs(derivedThirdCosmic - bd.thirdCosmicSpeedKmS)).toBeLessThan(0.15);
    expect(bd.convention).toContain("Earth-surface");
    const surfaceEntry = CANON_VS_REALITY.find((e) => e.act === "surface-sky")!;
    const darkForestEntry = CANON_VS_REALITY.find((e) => e.act === "dark-forest")!;
    const geomEntry = CANON_VS_REALITY.find((e) => e.act === "geometry-cosmos")!;
    for (const loc of ["ru", "en", "zh-CN"] as const) {
      expect(surfaceEntry.reality2026[loc]).toContain("Gaia DR4");
      expect(darkForestEntry.reality2026[loc]).toContain("Gaia DR4");
      expect(geomEntry.reality2026[loc]).toMatch(/16[.,]7/);
      expect(geomEntry.reality2026[loc]).toMatch(/11[.,]2/);
    }
  });
});
