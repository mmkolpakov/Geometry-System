/**
 * Pure zero-Three.js Hillaire (2020) Spherical-Shell Atmosphere LUT Integrator.
 *
 * Precomputes two compact linear lookup tables on CPU (< 2 ms, 0 bytes on disk):
 *  1. Transmittance LUT (64x32 RGBA8): Chapman spherical-shell optical depth through
 *     exponential Rayleigh (H=8.0 km), exponential Mie (H=1.2 km), and 25 km Chappuis-band
 *     Ozone absorption layers, parameterized by `(cosZenith in [-0.15, 1.0], altNorm in [0, 1])`.
 *  2. Isotropic Multi-Scattering LUT (32x32 RGBA8): Hillaire (2020) infinite-order bounce
 *     transfer factor `psi_ms = L_2nd / (1 - f_ms)` integrated over the unit sphere via
 *     16-direction Fibonacci quadrature with ground Lambertian albedo bounce.
 *
 * Reference: Sébastien Hillaire, "A Scalable and Production Ready Sky and Atmosphere
 * Rendering Technique", Computer Graphics Forum (EGSR 2020), 39(4), 13-22.
 */

export interface AtmosphereLutParams {
  planetRadiusKm: number;
  atmosphereHeightKm: number;
  rayleighScaleHeightKm: number;
  mieScaleHeightKm: number;
  /** Rayleigh scattering coefficients (km^-1) at sea level [R, G, B]. */
  rayleighScatterKm: readonly [number, number, number];
  /** Mie scattering coefficient (km^-1) at sea level (wavelength-neutral). */
  mieScatterKm: number;
  /** Mie extinction coefficient (km^-1) at sea level (scatter + absorption). */
  mieExtinctionKm: number;
  /** Ozone Chappuis absorption peak (km^-1) at 25 km altitude [R, G, B]. */
  ozoneAbsorptionKm: readonly [number, number, number];
  groundAlbedo: number;
}

export const EARTH_ATMO_PARAMS: AtmosphereLutParams = {
  planetRadiusKm: 6360.0,
  atmosphereHeightKm: 100.0,
  rayleighScaleHeightKm: 8.0,
  mieScaleHeightKm: 1.2,
  rayleighScatterKm: [0.005802, 0.013558, 0.0331],
  mieScatterKm: 0.003996,
  mieExtinctionKm: 0.00444,
  ozoneAbsorptionKm: [0.00065, 0.001881, 0.000085],
  groundAlbedo: 0.28,
};

export const ATMO_LUT_COS_MIN = -0.15;
export const ATMO_LUT_COS_MAX = 1.0;
export const ATMO_TRANS_WIDTH = 64;
export const ATMO_TRANS_HEIGHT = 32;
export const ATMO_MS_SIZE = 32;
/**
 * Multi-scattering LUT encodes sqrt-companded linear radiance:
 * `encoded = sqrt(clamp(psi / ATMO_MS_MAX_RADIANCE, 0, 1))`, decoded as `raw * raw * ATMO_MS_MAX_RADIANCE`.
 * With `ATMO_MS_MAX_RADIANCE = 0.12`, both midday (~0.035) and twilight (~0.0005..0.003) preserve smooth
 * multi-channel precision in 8-bit RGBA with zero twilight posterization.
 */
export const ATMO_MS_MAX_RADIANCE = 0.12;

export interface HillaireAtmosphereLuts {
  transWidth: number;
  transHeight: number;
  transmittanceRgba: Uint8Array;
  msSize: number;
  multiScatterRgba: Uint8Array;
}

/** Distance from radius `r` along ray with zenith cosine `mu` to outer sphere `R`, or 0 if no positive intersection. */
export function raySphereExitDistanceKm(r: number, mu: number, sphereRadius: number): number {
  const b = r * mu;
  const c = r * r - sphereRadius * sphereRadius;
  const disc = b * b - c;
  if (disc <= 0) return 0;
  return Math.max(0, -b + Math.sqrt(disc));
}

/** True if ray from radius `r` with zenith cosine `mu` hits the planet surface `R_p`. */
export function rayHitsPlanet(r: number, mu: number, planetRadius: number): boolean {
  if (mu >= 0) return false;
  const b = r * mu;
  const c = r * r - planetRadius * planetRadius;
  return b * b - c >= 0;
}

function ozoneDensity(altKm: number): number {
  return Math.max(0, 1 - Math.abs(altKm - 25.0) / 15.0);
}

/** Integrate spherical-shell RGB transmittance from radius `r` along direction `mu` to top of atmosphere. */
export function computeTransmittanceRgb(
  rKm: number,
  mu: number,
  params: AtmosphereLutParams = EARTH_ATMO_PARAMS,
  steps = 24,
): [number, number, number] {
  const topR = params.planetRadiusKm + params.atmosphereHeightKm;
  const clampedR = Math.max(params.planetRadiusKm + 0.001, Math.min(topR - 0.001, rKm));
  const clampedMu = Math.max(-1, Math.min(1, mu));
  const dist = raySphereExitDistanceKm(clampedR, clampedMu, topR);
  if (dist <= 0) return [1, 1, 1];

  const ds = dist / steps;
  let odR = 0;
  let odM = 0;
  let odO = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * ds;
    const sampleR = Math.sqrt(clampedR * clampedR + t * t + 2 * clampedR * t * clampedMu);
    const altKm = Math.max(0, sampleR - params.planetRadiusKm);
    odR += Math.exp(-altKm / params.rayleighScaleHeightKm) * ds;
    odM += Math.exp(-altKm / params.mieScaleHeightKm) * ds;
    odO += ozoneDensity(altKm) * ds;
  }

  const tauR =
    params.rayleighScatterKm[0] * odR +
    params.mieExtinctionKm * odM +
    params.ozoneAbsorptionKm[0] * odO;
  const tauG =
    params.rayleighScatterKm[1] * odR +
    params.mieExtinctionKm * odM +
    params.ozoneAbsorptionKm[1] * odO;
  const tauB =
    params.rayleighScatterKm[2] * odR +
    params.mieExtinctionKm * odM +
    params.ozoneAbsorptionKm[2] * odO;

  return [Math.exp(-tauR), Math.exp(-tauG), Math.exp(-tauB)];
}

/** Pre-compute deterministic 16-direction Fibonacci unit sphere quadrature directions. */
function buildFibonacciDirections(count: number): [number, number, number][] {
  const dirs: [number, number, number][] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    dirs.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
  }
  return dirs;
}

const FIB_DIRS_16 = buildFibonacciDirections(16);

function sampleTransTable(
  table: Float32Array,
  w: number,
  h: number,
  mu: number,
  altNorm: number,
): [number, number, number] {
  const u = Math.max(0, Math.min(1, (mu - ATMO_LUT_COS_MIN) / (ATMO_LUT_COS_MAX - ATMO_LUT_COS_MIN)));
  const v = Math.max(0, Math.min(1, altNorm));
  const fx = u * (w - 1);
  const fy = v * (h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const idx00 = (y0 * w + x0) * 3;
  const idx10 = (y0 * w + x1) * 3;
  const idx01 = (y1 * w + x0) * 3;
  const idx11 = (y1 * w + x1) * 3;

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const top = table[idx00 + c] * (1 - tx) + table[idx10 + c] * tx;
    const bot = table[idx01 + c] * (1 - tx) + table[idx11 + c] * tx;
    out[c] = top * (1 - ty) + bot * ty;
  }
  return out;
}

/**
 * Generate Hillaire (2020) Transmittance & Isotropic Multi-Scattering LUTs.
 * Deterministic, pure CPU, zero DOM/WebGL dependencies.
 */
export function generateHillaireAtmosphereLuts(
  params: AtmosphereLutParams = EARTH_ATMO_PARAMS,
  transWidth = ATMO_TRANS_WIDTH,
  transHeight = ATMO_TRANS_HEIGHT,
  msSize = ATMO_MS_SIZE,
): HillaireAtmosphereLuts {
  const transFloat = new Float32Array(transWidth * transHeight * 3);
  const transmittanceRgba = new Uint8Array(transWidth * transHeight * 4);

  for (let y = 0; y < transHeight; y++) {
    const altNorm = y / Math.max(1, transHeight - 1);
    const rKm = params.planetRadiusKm + altNorm * params.atmosphereHeightKm;
    for (let x = 0; x < transWidth; x++) {
      const u = x / Math.max(1, transWidth - 1);
      const mu = ATMO_LUT_COS_MIN + u * (ATMO_LUT_COS_MAX - ATMO_LUT_COS_MIN);
      const [tr, tg, tb] = computeTransmittanceRgb(rKm, mu, params, 24);
      const fIdx = (y * transWidth + x) * 3;
      transFloat[fIdx] = tr;
      transFloat[fIdx + 1] = tg;
      transFloat[fIdx + 2] = tb;

      const bIdx = (y * transWidth + x) * 4;
      transmittanceRgba[bIdx] = Math.round(Math.max(0, Math.min(1, tr)) * 255);
      transmittanceRgba[bIdx + 1] = Math.round(Math.max(0, Math.min(1, tg)) * 255);
      transmittanceRgba[bIdx + 2] = Math.round(Math.max(0, Math.min(1, tb)) * 255);
      transmittanceRgba[bIdx + 3] = 255;
    }
  }

  const multiScatterRgba = new Uint8Array(msSize * msSize * 4);
  const topR = params.planetRadiusKm + params.atmosphereHeightKm;
  const isoPhase = 1 / (4 * Math.PI);
  const dOmega = (4 * Math.PI) / FIB_DIRS_16.length;
  const marchSteps = 12;

  for (let y = 0; y < msSize; y++) {
    const altNorm = y / Math.max(1, msSize - 1);
    const r0 = params.planetRadiusKm + Math.max(0.05, altNorm * params.atmosphereHeightKm);
    for (let x = 0; x < msSize; x++) {
      const u = x / Math.max(1, msSize - 1);
      const muSun = ATMO_LUT_COS_MIN + u * (ATMO_LUT_COS_MAX - ATMO_LUT_COS_MIN);
      const sinSun = Math.sqrt(Math.max(0, 1 - muSun * muSun));
      const sunX = sinSun;
      const sunY = muSun;

      let l2R = 0;
      let l2G = 0;
      let l2B = 0;
      let fmsR = 0;
      let fmsG = 0;
      let fmsB = 0;

      for (let d = 0; d < FIB_DIRS_16.length; d++) {
        const [dx, dy, dz] = FIB_DIRS_16[d];
        const hitsGround = rayHitsPlanet(r0, dy, params.planetRadiusKm);
        let maxDist = raySphereExitDistanceKm(r0, dy, topR);
        if (hitsGround) {
          const b = r0 * dy;
          const c = r0 * r0 - params.planetRadiusKm * params.planetRadiusKm;
          const disc = Math.max(0, b * b - c);
          maxDist = Math.max(0.01, -b - Math.sqrt(disc));
        }
        const ds = maxDist / marchSteps;
        let throughputR = 1;
        let throughputG = 1;
        let throughputB = 1;
        let segLR = 0;
        let segLG = 0;
        let segLB = 0;
        let segFR = 0;
        let segFG = 0;
        let segFB = 0;

        for (let s = 0; s < marchSteps; s++) {
          const t = (s + 0.5) * ds;
          const px = dx * t;
          const py = r0 + dy * t;
          const pz = dz * t;
          const sampleR = Math.hypot(px, py, pz);
          const sampleAlt = Math.max(0, sampleR - params.planetRadiusKm);
          const sampleAltNorm = sampleAlt / params.atmosphereHeightKm;

          const rhoR = Math.exp(-sampleAlt / params.rayleighScaleHeightKm);
          const rhoM = Math.exp(-sampleAlt / params.mieScaleHeightKm);
          const rhoO = ozoneDensity(sampleAlt);

          const scR = params.rayleighScatterKm[0] * rhoR + params.mieScatterKm * rhoM;
          const scG = params.rayleighScatterKm[1] * rhoR + params.mieScatterKm * rhoM;
          const scB = params.rayleighScatterKm[2] * rhoR + params.mieScatterKm * rhoM;

          const exR = scR + (params.mieExtinctionKm - params.mieScatterKm) * rhoM + params.ozoneAbsorptionKm[0] * rhoO;
          const exG = scG + (params.mieExtinctionKm - params.mieScatterKm) * rhoM + params.ozoneAbsorptionKm[1] * rhoO;
          const exB = scB + (params.mieExtinctionKm - params.mieScatterKm) * rhoM + params.ozoneAbsorptionKm[2] * rhoO;

          const stepTrR = Math.exp(-exR * ds);
          const stepTrG = Math.exp(-exG * ds);
          const stepTrB = Math.exp(-exB * ds);

          // Analytical energy-conserving step integral (Hillaire eq. 5)
          const intR = exR > 1e-7 ? (1 - stepTrR) / exR : ds;
          const intG = exG > 1e-7 ? (1 - stepTrG) / exG : ds;
          const intB = exB > 1e-7 ? (1 - stepTrB) / exB : ds;

          const localMuSun = (px * sunX + py * sunY) / Math.max(1e-4, sampleR);
          const sunBlocked = rayHitsPlanet(sampleR, localMuSun, params.planetRadiusKm);
          if (!sunBlocked) {
            const [sTrR, sTrG, sTrB] = sampleTransTable(
              transFloat,
              transWidth,
              transHeight,
              localMuSun,
              sampleAltNorm,
            );
            segLR += throughputR * scR * isoPhase * sTrR * intR;
            segLG += throughputG * scG * isoPhase * sTrG * intG;
            segLB += throughputB * scB * isoPhase * sTrB * intB;
          }

          segFR += throughputR * scR * intR;
          segFG += throughputG * scG * intG;
          segFB += throughputB * scB * intB;

          throughputR *= stepTrR;
          throughputG *= stepTrG;
          throughputB *= stepTrB;
        }

        if (hitsGround) {
          const gx = dx * maxDist;
          const gy = r0 + dy * maxDist;
          const gz = dz * maxDist;
          const gLen = Math.max(1e-4, Math.hypot(gx, gy, gz));
          const groundMuSun = (gx * sunX + gy * sunY) / gLen;
          if (groundMuSun > -0.02) {
            const [gTrR, gTrG, gTrB] = sampleTransTable(
              transFloat,
              transWidth,
              transHeight,
              groundMuSun,
              0,
            );
            const ndl = Math.max(0, groundMuSun);
            const gFactor = (params.groundAlbedo / Math.PI) * ndl;
            segLR += throughputR * gTrR * gFactor;
            segLG += throughputG * gTrG * gFactor;
            segLB += throughputB * gTrB * gFactor;
          }
          // Lambertian ground bounce contribution to isotropic multi-scattering transfer f_ms (Hillaire 2020 §5.5.2)
          segFR += throughputR * params.groundAlbedo;
          segFG += throughputG * params.groundAlbedo;
          segFB += throughputB * params.groundAlbedo;
        }

        l2R += segLR * isoPhase * dOmega;
        l2G += segLG * isoPhase * dOmega;
        l2B += segLB * isoPhase * dOmega;
        fmsR += segFR * isoPhase * dOmega;
        fmsG += segFG * isoPhase * dOmega;
        fmsB += segFB * isoPhase * dOmega;
      }

      // Geometric series sum: psi_ms = L_2nd / (1 - f_ms), sqrt-companded into RGBA8 for full twilight precision
      const psiR = l2R / Math.max(0.15, 1 - Math.min(0.85, fmsR));
      const psiG = l2G / Math.max(0.15, 1 - Math.min(0.85, fmsG));
      const psiB = l2B / Math.max(0.15, 1 - Math.min(0.85, fmsB));

      const o = (y * msSize + x) * 4;
      multiScatterRgba[o] = Math.round(Math.sqrt(Math.max(0, Math.min(1, psiR / ATMO_MS_MAX_RADIANCE))) * 255);
      multiScatterRgba[o + 1] = Math.round(Math.sqrt(Math.max(0, Math.min(1, psiG / ATMO_MS_MAX_RADIANCE))) * 255);
      multiScatterRgba[o + 2] = Math.round(Math.sqrt(Math.max(0, Math.min(1, psiB / ATMO_MS_MAX_RADIANCE))) * 255);
      multiScatterRgba[o + 3] = 255;
    }
  }

  return {
    transWidth,
    transHeight,
    transmittanceRgba,
    msSize,
    multiScatterRgba,
  };
}

/** Pure CPU bilinear sampler for LUT verification & diagnostics (supports sqrt-companded MS decode). */
export function sampleAtmoLutRgba(
  rgba: Uint8Array,
  width: number,
  height: number,
  cosZenith: number,
  altNorm: number,
  scale = 1.0,
  sqrtCompanded = false,
): [number, number, number] {
  const u = Math.max(0, Math.min(1, (cosZenith - ATMO_LUT_COS_MIN) / (ATMO_LUT_COS_MAX - ATMO_LUT_COS_MIN)));
  const v = Math.max(0, Math.min(1, altNorm));
  const fx = u * (width - 1);
  const fy = v * (height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = (y0 * width + x0) * 4;
  const i10 = (y0 * width + x1) * 4;
  const i01 = (y1 * width + x0) * 4;
  const i11 = (y1 * width + x1) * 4;

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const top = rgba[i00 + c] * (1 - tx) + rgba[i10 + c] * tx;
    const bot = rgba[i01 + c] * (1 - tx) + rgba[i11 + c] * tx;
    const norm = (top * (1 - ty) + bot * ty) / 255;
    out[c] = (sqrtCompanded ? norm * norm : norm) * scale;
  }
  return out;
}
