import { describe, expect, it } from "vitest";
import {
  ALPHA_CEN_ICRS,
  ALPHA_CEN_XYZ,
  buildTrisolarisGaiaBuffers,
  getCuratedStarDirFromAlphaCen,
  icrsRaDecToUnitDir,
  icrsToHorizonBasis,
  transformIcrsDirToHorizon,
  translateStarToAlphaCen,
  TRISOLARIS_OBSERVER_LAT_DEG,
  xyzToRaDecDeg,
} from "./trisolarisSky";

describe("Trisolaris / Alpha Centauri celestial transformation", () => {
  it("places Sol at the exact antipode of Alpha Centauri at m_V ≈ +0.45 in Cassiopeia", () => {
    const sol = translateStarToAlphaCen([0, 0, 0], 4.83);
    const acDir = icrsRaDecToUnitDir(ALPHA_CEN_ICRS.raDeg, ALPHA_CEN_ICRS.decDeg);
    const dot = sol.dir[0] * acDir[0] + sol.dir[1] * acDir[1] + sol.dir[2] * acDir[2];
    expect(dot).toBeCloseTo(-1.0, 5);
    expect(sol.distLyFromAlphaCen).toBeCloseTo(ALPHA_CEN_ICRS.distLy, 3);
    expect(sol.apparentMag).toBeGreaterThan(0.40);
    expect(sol.apparentMag).toBeLessThan(0.50);

    const eq = xyzToRaDecDeg(sol.dir);
    expect(eq.raDeg).toBeCloseTo(39.9021, 2);
    expect(eq.decDeg).toBeCloseTo(60.834, 2);
  });

  it("shifts Sirius by ~27 deg parallax into Orion and dims it to m_V ≈ -1.25 from Alpha Centauri", () => {
    const siriusEarthDir = icrsRaDecToUnitDir(101.2872, -16.7161);
    const siriusAc = translateStarToAlphaCen(
      [siriusEarthDir[0] * 8.6, siriusEarthDir[1] * 8.6, siriusEarthDir[2] * 8.6],
      1.42,
    );
    const dot =
      siriusEarthDir[0] * siriusAc.dir[0] +
      siriusEarthDir[1] * siriusAc.dir[1] +
      siriusEarthDir[2] * siriusAc.dir[2];
    const shiftDeg = (Math.acos(Math.min(1, Math.max(-1, dot))) * 180) / Math.PI;
    // Alpha Cen (4.34 ly) and Sirius (8.60 ly) sit ~78 deg apart -> huge ~27.1 deg baseline shift!
    expect(shiftDeg).toBeGreaterThan(26.5);
    expect(shiftDeg).toBeLessThan(28.0);
    expect(siriusAc.distLyFromAlphaCen).toBeGreaterThan(9.3);
    expect(siriusAc.distLyFromAlphaCen).toBeLessThan(9.9);
    expect(siriusAc.apparentMag).toBeGreaterThan(-1.35);
    expect(siriusAc.apparentMag).toBeLessThan(-1.15);
  });

  it("builds a right-handed orthonormal icrsToHorizonBasis keeping Sol circumpolar at +32° N", () => {
    const m = icrsToHorizonBasis(TRISOLARIS_OBSERVER_LAT_DEG, 1.23);
    // Row orthonormality
    const r0 = m.slice(0, 3);
    const r1 = m.slice(3, 6);
    const r2 = m.slice(6, 9);
    expect(r0[0] ** 2 + r0[1] ** 2 + r0[2] ** 2).toBeCloseTo(1, 6);
    expect(r1[0] ** 2 + r1[1] ** 2 + r1[2] ** 2).toBeCloseTo(1, 6);
    expect(r2[0] ** 2 + r2[1] ** 2 + r2[2] ** 2).toBeCloseTo(1, 6);
    expect(r0[0] * r1[0] + r0[1] * r1[1] + r0[2] * r1[2]).toBeCloseTo(0, 6);
    // det = r0 . (r1 x r2) = +1
    const det =
      r0[0] * (r1[1] * r2[2] - r1[2] * r2[1]) +
      r0[1] * (r1[2] * r2[0] - r1[0] * r2[2]) +
      r0[2] * (r1[0] * r2[1] - r1[1] * r2[0]);
    expect(det).toBeCloseTo(1.0, 6);

    // North Celestial Pole (0,1,0) maps to (0, sin(lat), -cos(lat))
    const ncp = transformIcrsDirToHorizon([0, 1, 0], TRISOLARIS_OBSERVER_LAT_DEG, 1.23);
    expect(ncp[0]).toBeCloseTo(0, 6);
    expect(ncp[1]).toBeCloseTo(Math.sin((TRISOLARIS_OBSERVER_LAT_DEG * Math.PI) / 180), 6);
    expect(ncp[2]).toBeCloseTo(-Math.cos((TRISOLARIS_OBSERVER_LAT_DEG * Math.PI) / 180), 6);

    // Sol stays above horizon across all 24 hours of LST at +32° N
    const solDir = getCuratedStarDirFromAlphaCen("sol")!;
    for (let h = 0; h < 24; h++) {
      const lst = (h / 24) * Math.PI * 2;
      const horiz = transformIcrsDirToHorizon(solDir, TRISOLARIS_OBSERVER_LAT_DEG, lst);
      expect(horiz[1]).toBeGreaterThan(0.04);
    }
  });

  it("excludes Alpha Centauri itself from Gaia buffers and preserves the 6-star Cassiopeia+Sol chain", () => {
    // Feed 1 fake Alpha Cen star + 1 real distant star
    const gaia = new Float32Array([
      ALPHA_CEN_XYZ[0] + 0.01, ALPHA_CEN_XYZ[1], ALPHA_CEN_XYZ[2], 5790, 2.0, 4.344,
      30.0, 12.0, -18.0, 6800, 1.2, 36.8,
    ]);
    const buf = buildTrisolarisGaiaBuffers(gaia, 100);
    // 30 curated + 1 surviving distant star = 31 (Alpha Cen excluded!)
    expect(buf.count).toBe(31);
    expect(buf.cassiopeiaChainPositions.length).toBe(6 * 3);
  });
});
