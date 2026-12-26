/**
 * Exact ICRS J2000 -> Alpha Centauri (Trisolaris) Celestial Sphere Transformation.
 *
 * Uses the exact same right-handed Y-up coordinate frame as `public/data/stars.bin`
 * (`data-pipeline/bake_observatory_data.py`):
 *   x = d * cos(dec) * cos(ra)
 *   y = d * sin(dec)        (+Y = North Celestial Pole)
 *   z = -d * cos(dec) * sin(ra)
 */

import { kelvinToLinearRgb } from "./blackbody";
import { ASTRO } from "./constants";

const PC_TO_LY = 3.261563777;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export const ALPHA_CEN_ICRS = {
  raDeg: 219.9021,
  decDeg: -60.834,
  distLy: 4.344,
} as const;

/** Observer latitude (+32° N facing North -Z) makes Sol (Dec +60.83°) circumpolar above the Pyramid. */
export const TRISOLARIS_OBSERVER_LAT_DEG = 32;
/** Initial local sidereal time framing Sol + Cassiopeia "W" visibly above the Pyramid at nightfall. */
export const TRISOLARIS_INITIAL_LST_DEG = 295;

function icrsRaDecDistToXyz(
  raDeg: number,
  decDeg: number,
  distLy: number,
): [number, number, number] {
  const ra = raDeg * DEG2RAD;
  const dec = decDeg * DEG2RAD;
  const cosD = Math.cos(dec);
  return [
    distLy * cosD * Math.cos(ra),
    distLy * Math.sin(dec),
    -distLy * cosD * Math.sin(ra),
  ];
}

export function icrsRaDecToUnitDir(
  raDeg: number,
  decDeg: number,
): [number, number, number] {
  return icrsRaDecDistToXyz(raDeg, decDeg, 1);
}

export const ALPHA_CEN_XYZ: readonly [number, number, number] = icrsRaDecDistToXyz(
  ALPHA_CEN_ICRS.raDeg,
  ALPHA_CEN_ICRS.decDeg,
  ALPHA_CEN_ICRS.distLy,
);

/** IAU J2000 Galactic North Pole (RA 192.8595°, Dec +27.1283°) in ICRS Y-up frame. */
export const GALACTIC_NORTH_POLE_ICRS: readonly [number, number, number] =
  icrsRaDecToUnitDir(192.8595, 27.1283);

/** IAU J2000 Galactic Center / Sgr A* (RA 266.4051°, Dec -28.9362°) in ICRS Y-up frame. */
export const GALACTIC_CENTER_ICRS: readonly [number, number, number] =
  icrsRaDecToUnitDir(266.4051, -28.9362);

interface CuratedCatalogStar {
  id: string;
  label: string;
  raDeg: number;
  decDeg: number;
  distLy: number;
  absMag: number;
  tempK: number;
}

/**
 * Curated bright Hipparcos/SIMBAD stars + Sol + the 5 Cassiopeia "W" stars
 * (essential because Gaia saturates on G < 3 naked-eye stars).
 */
const CURATED_TRISOLARIS_SKY_STARS: readonly CuratedCatalogStar[] = [
  // Our Sun (viewed from Alpha Centauri: antipode RA 39.90°, Dec +60.83°, m_V ≈ +0.45 in Cassiopeia!)
  { id: "sol", label: "Sol", raDeg: 0, decDeg: 0, distLy: 0, absMag: 4.83, tempK: ASTRO.SOLAR_TEFF_K },

  // Cassiopeia "W" asterism (extended into a 6-star zigzag by Sol!)
  { id: "caph", label: "Caph", raDeg: 2.2945, decDeg: 59.1498, distLy: 54.7, absMag: 1.15, tempK: 7079 },
  { id: "schedar", label: "Schedar", raDeg: 10.1268, decDeg: 56.5373, distLy: 228.0, absMag: -1.99, tempK: 4530 },
  { id: "gamma-cas", label: "Gamma Cas", raDeg: 14.1772, decDeg: 60.7167, distLy: 550.0, absMag: -4.22, tempK: 25000 },
  { id: "ruchbah", label: "Ruchbah", raDeg: 21.454, decDeg: 60.2353, distLy: 99.4, absMag: 0.24, tempK: 8400 },
  { id: "segin", label: "Segin", raDeg: 28.5989, decDeg: 63.6701, distLy: 440.0, absMag: -2.28, tempK: 15200 },

  // Top bright Hipparcos/SIMBAD stars (authentic parallax shifts from Alpha Centauri)
  { id: "sirius", label: "Sirius", raDeg: 101.2872, decDeg: -16.7161, distLy: 8.6, absMag: 1.42, tempK: 9940 },
  { id: "canopus", label: "Canopus", raDeg: 95.988, decDeg: -52.6957, distLy: 310.0, absMag: -5.53, tempK: 7400 },
  { id: "arcturus", label: "Arcturus", raDeg: 213.9153, decDeg: 19.1824, distLy: 36.7, absMag: -0.31, tempK: 4286 },
  { id: "vega", label: "Vega", raDeg: 279.2347, decDeg: 38.7837, distLy: 25.04, absMag: 0.58, tempK: 9602 },
  { id: "capella", label: "Capella", raDeg: 79.1723, decDeg: 45.998, distLy: 42.9, absMag: -0.51, tempK: 4970 },
  { id: "rigel", label: "Rigel", raDeg: 78.6345, decDeg: -8.2016, distLy: 863.0, absMag: -6.98, tempK: 12100 },
  { id: "procyon", label: "Procyon", raDeg: 114.8255, decDeg: 5.225, distLy: 11.46, absMag: 2.66, tempK: 6530 },
  { id: "achernar", label: "Achernar", raDeg: 24.4285, decDeg: -57.2368, distLy: 139.0, absMag: -2.7, tempK: 15000 },
  { id: "betelgeuse", label: "Betelgeuse", raDeg: 88.7929, decDeg: 7.4071, distLy: 548.0, absMag: -5.85, tempK: 3600 },
  { id: "altair", label: "Altair", raDeg: 297.6958, decDeg: 8.8683, distLy: 16.73, absMag: 2.21, tempK: 7550 },
  { id: "aldebaran", label: "Aldebaran", raDeg: 68.9802, decDeg: 16.5093, distLy: 65.3, absMag: -0.63, tempK: 3910 },
  { id: "antares", label: "Antares", raDeg: 247.3519, decDeg: -26.432, distLy: 550.0, absMag: -5.28, tempK: 3660 },
  { id: "spica", label: "Spica", raDeg: 201.2983, decDeg: -11.1613, distLy: 250.0, absMag: -3.55, tempK: 25300 },
  { id: "pollux", label: "Pollux", raDeg: 116.329, decDeg: 28.0262, distLy: 33.78, absMag: 1.09, tempK: 4666 },
  { id: "fomalhaut", label: "Fomalhaut", raDeg: 344.4127, decDeg: -29.6222, distLy: 25.13, absMag: 1.72, tempK: 8590 },
  { id: "deneb", label: "Deneb", raDeg: 310.358, decDeg: 45.2803, distLy: 2615.0, absMag: -8.38, tempK: 8525 },
  { id: "acrux", label: "Acrux", raDeg: 186.6496, decDeg: -63.0991, distLy: 320.0, absMag: -4.19, tempK: 28000 },
  { id: "mimosa", label: "Mimosa", raDeg: 191.9303, decDeg: -59.6888, distLy: 280.0, absMag: -3.41, tempK: 27000 },
  { id: "gacrux", label: "Gacrux", raDeg: 187.7915, decDeg: -57.1132, distLy: 88.6, absMag: -0.56, tempK: 3626 },
  { id: "polaris", label: "Polaris", raDeg: 37.9546, decDeg: 89.2641, distLy: 433.0, absMag: -3.6, tempK: 6015 },
  { id: "regulus", label: "Regulus", raDeg: 152.093, decDeg: 11.9672, distLy: 79.3, absMag: -0.52, tempK: 12460 },
  { id: "adhara", label: "Adhara", raDeg: 104.6565, decDeg: -28.9721, distLy: 430.0, absMag: -4.1, tempK: 22200 },
  { id: "shaula", label: "Shaula", raDeg: 263.4022, decDeg: -37.1038, distLy: 570.0, absMag: -5.05, tempK: 25000 },
  { id: "castor", label: "Castor", raDeg: 113.6494, decDeg: 31.8883, distLy: 51.0, absMag: 0.59, tempK: 10286 },
];

const CASSIOPEIA_SOL_CHAIN_IDS: readonly string[] = [
  "caph",
  "schedar",
  "gamma-cas",
  "ruchbah",
  "segin",
  "sol",
];

export interface TranslatedStar {
  dir: [number, number, number];
  distLyFromAlphaCen: number;
  apparentMag: number;
}

/** Translates a star at ICRS Y-up `xyzLy` to the sky centered on Alpha Centauri. */
export function translateStarToAlphaCen(
  xyzLy: readonly [number, number, number],
  absMag: number,
): TranslatedStar {
  const dx = xyzLy[0] - ALPHA_CEN_XYZ[0];
  const dy = xyzLy[1] - ALPHA_CEN_XYZ[1];
  const dz = xyzLy[2] - ALPHA_CEN_XYZ[2];
  const d = Math.hypot(dx, dy, dz) || 1e-6;
  const apparentMag = absMag + 5 * Math.log10(d / (10 * PC_TO_LY));
  return {
    dir: [dx / d, dy / d, dz / d],
    distLyFromAlphaCen: d,
    apparentMag,
  };
}

/** Returns exact unit direction of a curated star as seen from Alpha Centauri. */
export function getCuratedStarDirFromAlphaCen(id: string): [number, number, number] | null {
  const star = CURATED_TRISOLARIS_SKY_STARS.find((s) => s.id === id);
  if (!star) return null;
  const xyz = star.distLy === 0 ? ([0, 0, 0] as const) : icrsRaDecDistToXyz(star.raDeg, star.decDeg, star.distLy);
  return translateStarToAlphaCen(xyz, star.absMag).dir;
}

/**
 * Right-handed orthonormal 3×3 row-major matrix mapping ICRS Y-up unit vectors
 * to local Trisolaris horizon coordinates: X = East, Y = Up (Zenith), Z = South (-North).
 * Determinant = +1.0 exact.
 */
type HorizonBasis = [number, number, number, number, number, number, number, number, number];
export function icrsToHorizonBasis(
  latDeg: number,
  lstRad: number,
  out: HorizonBasis = [0,0,0,0,0,0,0,0,0],
): HorizonBasis {
  const phi = latDeg * DEG2RAD;
  const sL = Math.sin(phi);
  const cL = Math.cos(phi);
  const sT = Math.sin(lstRad);
  const cT = Math.cos(lstRad);
  out[0] = -sT; out[1] = 0; out[2] = -cT;
  out[3] = cL * cT; out[4] = sL; out[5] = -cL * sT;
  out[6] = sL * cT; out[7] = -cL; out[8] = -sL * sT;
  return out;
}

export function transformIcrsDirToHorizon(
  dir: readonly [number, number, number],
  latDeg: number,
  lstRad: number,
  out: [number, number, number] = [0, 0, 0],
  m = icrsToHorizonBasis(latDeg, lstRad),
): [number, number, number] {
  const x = dir[0];
  const y = dir[1];
  const z = dir[2];
  out[0] = m[0] * x + m[1] * y + m[2] * z;
  out[1] = m[3] * x + m[4] * y + m[5] * z;
  out[2] = m[6] * x + m[7] * y + m[8] * z;
  return out;
}

export interface TrisolarisSkyBuffers {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  count: number;
  solDir: [number, number, number];
  cassiopeiaChainPositions: Float32Array;
}

const COS_DEDUP_THRESHOLD = Math.cos(0.12 * DEG2RAD);
const SKY_RADIUS = 136;

/**
 * Builds celestial-sphere point buffers centered on Alpha Centauri from the curated bright
 * Hipparcos stars (incl. Sol + Cassiopeia "W") plus the nearest/brightest Gaia DR3 stars.
 */
export function buildTrisolarisGaiaBuffers(
  gaiaF32: Float32Array | null,
  maxExtraStars = 4500,
): TrisolarisSkyBuffers {
  const curatedDirs: [number, number, number][] = [];
  const entries: { dir: [number, number, number]; tempK: number; size: number; weight: number }[] = [];
  const dirById = new Map<string, [number, number, number]>();

  let solDir: [number, number, number] = [0, 1, 0];
  for (const star of CURATED_TRISOLARIS_SKY_STARS) {
    const xyz = star.distLy === 0 ? ([0, 0, 0] as const) : icrsRaDecDistToXyz(star.raDeg, star.decDeg, star.distLy);
    const tr = translateStarToAlphaCen(xyz, star.absMag);
    curatedDirs.push(tr.dir);
    dirById.set(star.id, tr.dir);
    if (star.id === "sol") solDir = tr.dir;
    // Map apparent magnitude [-1.6 .. +4.5] to crisp pinpoint PSF size [3.8 .. 1.1]
    const size = Math.max(1.05, Math.min(4.1, 3.05 - tr.apparentMag * 0.48));
    entries.push({ dir: tr.dir, tempK: star.tempK, size, weight: 100 - tr.apparentMag });
  }

  if (gaiaF32 && gaiaF32.length >= 6) {
    const stride = 6;
    const total = Math.floor(gaiaF32.length / stride);
    const extras: { dir: [number, number, number]; tempK: number; size: number; weight: number }[] = [];

    for (let i = 0; i < total; i++) {
      const b = i * stride;
      const sx = gaiaF32[b];
      const sy = gaiaF32[b + 1];
      const sz = gaiaF32[b + 2];
      const tempK = gaiaF32[b + 3];
      const lumScale = gaiaF32[b + 4];

      const dx = sx - ALPHA_CEN_XYZ[0];
      const dy = sy - ALPHA_CEN_XYZ[1];
      const dz = sz - ALPHA_CEN_XYZ[2];
      const dAlpha = Math.hypot(dx, dy, dz);
      // Exclude Alpha Centauri A/B/Proxima themselves
      if (!Number.isFinite(dAlpha) || dAlpha < 0.35) continue;

      const ux = dx / dAlpha;
      const uy = dy / dAlpha;
      const uz = dz / dAlpha;

      // Skip near-duplicates of curated Hipparcos stars (< 0.12° apart)
      let dup = false;
      for (let k = 0; k < curatedDirs.length; k++) {
        const cd = curatedDirs[k];
        if (ux * cd[0] + uy * cd[1] + uz * cd[2] > COS_DEDUP_THRESHOLD) {
          dup = true;
          break;
        }
      }
      if (dup) continue;

      // Reconstruct M_G from baked lumScale = (13.0 - absMag) / 4.2 and apply true inverse-square distance modulus
      const estAbsMag = 13.0 - 4.2 * lumScale;
      const appMagAlpha = estAbsMag + 5 * Math.log10(dAlpha / (10 * PC_TO_LY));
      const apparentWeight = 10 - appMagAlpha;
      const size = Math.max(0.55, Math.min(2.6, 2.35 - appMagAlpha * 0.24));
      extras.push({ dir: [ux, uy, uz], tempK, size, weight: apparentWeight });
    }

    extras.sort((a, b) => b.weight - a.weight);
    const keep = Math.min(maxExtraStars, extras.length);
    for (let i = 0; i < keep; i++) {
      entries.push(extras[i]);
    }
  }

  const count = entries.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const e = entries[i];
    positions[3 * i] = e.dir[0] * SKY_RADIUS;
    positions[3 * i + 1] = e.dir[1] * SKY_RADIUS;
    positions[3 * i + 2] = e.dir[2] * SKY_RADIUS;
    const [r, g, b] = kelvinToLinearRgb(e.tempK);
    colors[3 * i] = r;
    colors[3 * i + 1] = g;
    colors[3 * i + 2] = b;
    sizes[i] = e.size;
  }

  const cassiopeiaChainPositions = new Float32Array(CASSIOPEIA_SOL_CHAIN_IDS.length * 3);
  for (let i = 0; i < CASSIOPEIA_SOL_CHAIN_IDS.length; i++) {
    const d = dirById.get(CASSIOPEIA_SOL_CHAIN_IDS[i]) ?? solDir;
    cassiopeiaChainPositions[3 * i] = d[0] * SKY_RADIUS;
    cassiopeiaChainPositions[3 * i + 1] = d[1] * SKY_RADIUS;
    cassiopeiaChainPositions[3 * i + 2] = d[2] * SKY_RADIUS;
  }

  return { positions, colors, sizes, count, solDir, cassiopeiaChainPositions };
}

/** Convenience helper converting ICRS RA/Dec (deg) to unit direction via RAD2DEG check. */
export function xyzToRaDecDeg(dir: readonly [number, number, number]): { raDeg: number; decDeg: number } {
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const x = dir[0] / len;
  const y = dir[1] / len;
  const z = dir[2] / len;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, y))) * RAD2DEG;
  let raDeg = Math.atan2(-z, x) * RAD2DEG;
  if (raDeg < 0) raDeg += 360;
  return { raDeg, decDeg };
}
