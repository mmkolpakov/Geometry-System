/**
 * Frontier 2026 physics domain models for Ephemeris Observatory:
 *  1. Cosmological expansion & curvature integrator with CPL evolving dark energy (w0, wa)
 *     using true 4th-order Runge-Kutta on the 2nd-order Friedmann acceleration ODE.
 *     Aligned with DESI (2025-2026) and Euclid DR1-Foundation (late 2026).
 *  2. Gravitational-wave quadrupole luminosity & strain calculator (LVK GWTC-5.0 / LISA).
 *  3. Exact 4D rotations, hypersphere slicing & 4D->3D projection (Jordan-Brouwer vault intuition).
 *  4. Quantum No-Communication Theorem (exact 2-qubit singlet partial trace, Schatten-1 trace
 *     distance, and explicitly evaluated Bell-CHSH correlators).
 *  5. Relativistic Dark Forest Bayesian Game Theory latency breakdown model.
 */

export interface CosmologyParams {
  omegaM: number; // Matter density parameter (~0.315)
  omegaL: number; // Dark energy density parameter (~0.685)
  w0: number; // Present dark energy EoS (-1 for LCDM; ~-0.75 DESI+CMB+SNe)
  wa: number; // Evolution parameter (0 for LCDM; ~-0.85 DESI+CMB+SNe)
  h0KmSMpc: number; // Hubble constant (~67.4 .. 73 km/s/Mpc)
}

export interface CosmologyTrack {
  points: { tGyr: number; a: number; hNorm: number }[];
  omegaK: number;
  fate: "accelerating" | "coasting" | "recollapsing";
}

export const OMEGA_R_PRESENT = 9.2e-5; // Present photon + neutrino radiation density

export interface FrontierMilestone {
  id: string;
  title: string;
  dateIso: string;
  reference: string;
  url: string;
  raDeg: number;
  decDeg: number;
  distanceLy: number;
  constellation: string;
  feH: number;
  feHUpperLimit: number;
  cOverFe: number;
  highlights: readonly string[];
}

/**
 * Verified December 18, 2026 discovery: DESI 1917 (Aguado, Allende Prieto, Koposov, Rebolo et al., ApJL).
 * Distant Galactic halo fossil star (~14,000 ly in Pisces), distinct from the <130 ly local Gaia DR3 volume.
 */
export const DESI_1917_MILESTONE: FrontierMilestone = {
  id: "desi-1917",
  title: "DESI 1917",
  dateIso: "2026-12-18",
  reference: "Aguado, Allende Prieto, Koposov, Rebolo et al. (ApJL, Dec 18, 2026; arXiv:2612.29532; ESO eso2616; DESI / VLT UVES / GTC)",
  url: "https://arxiv.org/abs/2612.29532",
  raDeg: 29.01375, // 01h 56m 03.3s
  decDeg: 7.28056, // +07° 16' 50''
  distanceLy: 14_000,
  constellation: "Pisces",
  feH: -5.6,
  feHUpperLimit: -5.6,
  cOverFe: 5.0,
  highlights: [
    "[Fe/H] < -5.6 (iron upper limit)",
    "C/N/O enhanced ([C/Fe] > +5.00 lower limit)",
    "anomalous Sr & Ba enrichment ([Sr/Fe] > +2.56, [Ba/Fe] > +3.21)",
    "age > 13 Gyr",
  ],
};

export const COSMOLOGY_PRESETS: Record<
  "lcdm" | "desi-2026" | "closed-recollapse",
  CosmologyParams
> = {
  // Strictly spatially flat (omegaK === 0) including present radiation omegaR = 9.2e-5.
  lcdm: {
    omegaM: 0.315,
    omegaL: 1 - 0.315 - OMEGA_R_PRESENT,
    w0: -1.0,
    wa: 0.0,
    h0KmSMpc: 67.4,
  },
  // DESI DR2 + CMB + DESY5 central values (arXiv:2503.14738, 2.8–4.2 sigma); independent DES-Y6 (Jan 2026) + DESI (+ CMB)
  // reports 2.3–3.2 sigma in the same (w0 > -1, wa < 0) quadrant. CPL w(a)=w0+wa(1-a) is a low-z fit, not an a>>1 law.
  "desi-2026": {
    omegaM: 0.3191,
    omegaL: 1 - 0.3191 - OMEGA_R_PRESENT,
    w0: -0.752,
    wa: -0.86,
    h0KmSMpc: 66.74,
  },
  "closed-recollapse": {
    omegaM: 1.65,
    omegaL: 0.15,
    w0: -0.4,
    wa: -0.8,
    h0KmSMpc: 67.4,
  },
};

/**
 * Integrate the 2nd-order Friedmann acceleration ODE in cosmic time (Gyr) using RK4
 * with adaptive refinement near the Big Bang (a < 0.35) so the 1st Friedmann constraint
 *   H^2/H0^2 = Omega_r a^-4 + Omega_m a^-3 + Omega_k a^-2 + Omega_DE(a)
 * is preserved to < 5e-4 across flat, dynamical-DE, and closed recollapsing universes:
 *   da/dt = v
 *   dv/dt = -(H0^2 / 2) * a * [2*Omega_r * a^-4 + Omega_m * a^-3 + Omega_DE(a) * (1 + 3*w(a))]
 * with CPL dark energy w(a) = w0 + wa*(1 - a) and
 *   Omega_DE(a) = Omega_L * a^(-3*(1 + w0 + wa)) * exp(-3 * wa * (1 - a)).
 * Note: CPL is an observational low-redshift parameterization; extrapolation to a >> 1 is illustrative.
 */
export function integrateCosmology(params: CosmologyParams): CosmologyTrack {
  const { omegaM, omegaL, w0, wa, h0KmSMpc } = params;
  const omegaR = OMEGA_R_PRESENT;
  const omegaK = 1 - omegaM - omegaL - omegaR;
  // 1 / H0 in Gyr: 977.792 / H0
  const h0Gyr = h0KmSMpc / 977.792;
  const h0Sq = h0Gyr * h0Gyr;

  const omegaDeOfA = (a: number): number => {
    const ac = Math.max(0.015, a);
    const exponent = -3 * wa * (1 - ac);
    // Clamp exponent cleanly to prevent float overflow at extreme a
    const safeExp = Math.exp(Math.max(-60, Math.min(60, exponent)));
    return omegaL * Math.pow(ac, -3 * (1 + w0 + wa)) * safeExp;
  };

  const wOfA = (a: number): number => w0 + wa * (1 - a);

  const accel = (a: number): number => {
    const ac = Math.max(0.015, a);
    const radTerm = (2 * omegaR) / (ac * ac * ac * ac); // (1 + 3*w_r) = 2
    const matTerm = omegaM / (ac * ac * ac);
    const deTerm = omegaDeOfA(ac) * (1 + 3 * wOfA(ac));
    return -0.5 * h0Sq * ac * (radTerm + matTerm + deTerm);
  };

  const rk4Step = (a: number, v: number, dtStep: number): [number, number] => {
    const k1a = v;
    const k1v = accel(a);

    const a2 = Math.max(0.015, a + 0.5 * dtStep * k1a);
    const v2 = v + 0.5 * dtStep * k1v;
    const k2a = v2;
    const k2v = accel(a2);

    const a3 = Math.max(0.015, a + 0.5 * dtStep * k2a);
    const v3 = v + 0.5 * dtStep * k2v;
    const k3a = v3;
    const k3v = accel(a3);

    const a4 = Math.max(0.015, a + dtStep * k3a);
    const v4 = v + dtStep * k3v;
    const k4a = v4;
    const k4v = accel(a4);

    return [
      a + (dtStep / 6) * (k1a + 2 * k2a + 2 * k3a + k4a),
      v + (dtStep / 6) * (k1v + 2 * k2v + 2 * k3v + k4v),
    ];
  };

  const dt = 0.08;
  const sampleInterval = 0.24; // record every ~0.24 Gyr for crisp curves

  // Backward integration to Big Bang (t < 0) with adaptive step refinement for a < 0.35
  const past: { tGyr: number; a: number; hNorm: number }[] = [];
  let a = 1;
  let v = h0Gyr; // da/dt at t = 0 is a(0)*H0 = H0
  let t = 0;
  let sinceSample = 0;
  for (let i = 1; i <= 1200; i++) {
    const stepDt =
      a < 0.35
        ? Math.min(dt, Math.max(0.004, (0.025 * a) / Math.max(0.15, Math.abs(v))))
        : dt;
    const [aNext, vNext] = rk4Step(a, v, -stepDt);
    t -= stepDt;
    sinceSample += stepDt;
    if (aNext <= 0.015 || !Number.isFinite(aNext)) {
      past.push({
        tGyr: t,
        a: Math.max(0.015, aNext),
        hNorm: v / (Math.max(0.015, a) * h0Gyr),
      });
      break;
    }
    a = aNext;
    v = vNext;
    if (sinceSample >= sampleInterval) {
      past.push({ tGyr: t, a, hNorm: v / (a * h0Gyr) });
      sinceSample = 0;
    }
  }
  past.reverse();

  // Forward integration (+55 Gyr) with adaptive refinement near turnaround / small a
  const future: { tGyr: number; a: number; hNorm: number }[] = [
    { tGyr: 0, a: 1, hNorm: 1 },
  ];
  a = 1;
  v = h0Gyr;
  t = 0;
  sinceSample = 0;
  let turnedAround = false;
  let finalAccel = accel(1);
  const maxT = 55;

  for (let i = 1; i <= 2500 && t < maxT; i++) {
    const stepDt =
      a < 0.35
        ? Math.min(dt, Math.max(0.004, (0.025 * a) / Math.max(0.15, Math.abs(v))))
        : Math.min(dt, maxT - t);
    const [aNext, vNext] = rk4Step(a, v, stepDt);
    t += stepDt;
    sinceSample += stepDt;
    if (vNext < 0) turnedAround = true;
    a = aNext;
    v = vNext;
    finalAccel = accel(Math.max(0.015, a));

    if (a <= 0.03) {
      future.push({ tGyr: t, a, hNorm: v / (Math.max(0.015, a) * h0Gyr) });
      turnedAround = true;
      break;
    }
    if (a >= 12) {
      future.push({ tGyr: t, a, hNorm: v / (a * h0Gyr) });
      break;
    }
    if (sinceSample >= sampleInterval || t >= maxT - 1e-9) {
      future.push({ tGyr: t, a, hNorm: v / (a * h0Gyr) });
      sinceSample = 0;
    }
  }

  let willRecollapse = turnedAround || v < 0;
  if (!willRecollapse) {
    // Analytic Friedmann E^2(a) <= 0 root check across a in [1, 10^4] prevents 55 Gyr horizon false-negatives
    for (let k = 1; k <= 120; k++) {
      const aProbe = Math.pow(10, (4 * k) / 120);
      const invA = 1 / aProbe;
      const invA2 = invA * invA;
      const e2 =
        omegaR * invA2 * invA2 +
        omegaM * invA2 * invA +
        omegaK * invA2 +
        omegaDeOfA(aProbe);
      if (e2 <= 0) {
        willRecollapse = true;
        break;
      }
    }
  }

  const fate: CosmologyTrack["fate"] = willRecollapse
    ? "recollapsing"
    : finalAccel > 1e-6
      ? "accelerating"
      : "coasting";

  return { points: [...past, ...future], omegaK, fate };
}

/**
 * Quadrupole gravitational-wave emission calculator (Einstein 1918 / Peters-Mathews circular binary).
 * Supports distinct masses (m1, m2) and cosmological redshift (1 + z) for LVK / LISA benchmarks.
 */
export interface GWSourceMetrics {
  id: string;
  massKg: number;
  mass2Kg: number;
  separationM: number;
  distanceLy: number;
  redshiftZ: number;
  gwFreqHz: number;
  luminosityWatts: number;
  strainH: number;
  detectableBy: "lvk" | "lisa" | "undetectable";
}

import { ASTRO, SI } from "./constants";

const G_SI = SI.G;
const C_SI = SI.C;
const LY_M = ASTRO.LY_M;
const MSUN_KG = ASTRO.M_SUN_KG;
const MJUP_KG = ASTRO.M_JUP_KG;

/**
 * Leading-order Newtonian quadrupole gravitational-wave emission calculator
 * (Einstein 1918 / Peters-Mathews circular binary, Maggiore Vol. 1 Eq. 4.189).
 *
 * `distanceLy` is strictly the **luminosity distance** d_L in light-years.
 * Near-ISCO benchmarks (v/c ~ 0.4) are order-of-magnitude estimates outside the
 * weak-field post-Newtonian regime. `detectableBy` classifies the illustrative
 * frequency/characteristic-strain band regime (full detection requires detector PSD
 * S_n(f), sky/inclination averaging, and matched-filter SNR integration).
 */
export function computeGWMetrics(
  id: string,
  mass1Kg: number,
  separationM: number,
  distanceLy: number,
  mass2Kg: number = mass1Kg,
  redshiftZ = 0,
): GWSourceMetrics {
  const m1 = Math.max(1, mass1Kg);
  const m2 = Math.max(1, mass2Kg);
  const M = m1 + m2;
  const a = Math.max(1, separationM);
  const z = Math.max(0, redshiftZ);
  const dL = Math.max(1e-3, distanceLy) * LY_M;

  const omegaSrc = Math.sqrt((G_SI * M) / (a * a * a));
  const gwFreqHz = omegaSrc / (Math.PI * (1 + z)); // f_obs = 2 f_orb / (1 + z)
  const luminosityWatts =
    (32 / 5) *
    (Math.pow(G_SI, 4) / Math.pow(C_SI, 5)) *
    ((m1 * m1 * m2 * m2 * M) / Math.pow(a, 5));
  // Face-on quadrupole strain h_0 at luminosity distance d_L with redshifted chirp-mass factor (1 + z)
  const strainH =
    ((4 * G_SI * G_SI * m1 * m2) / (Math.pow(C_SI, 4) * dL * a)) * (1 + z);

  // Illustrative band-regime classification (not a full PSD matched-filter SNR calculation)
  const detectableBy: GWSourceMetrics["detectableBy"] =
    gwFreqHz >= 10 && gwFreqHz <= 2000 && strainH >= 1e-23
      ? "lvk"
      : gwFreqHz >= 1e-4 && gwFreqHz < 1 && strainH >= 1e-22
        ? "lisa"
        : "undetectable";

  return {
    id,
    massKg: m1,
    mass2Kg: m2,
    separationM: a,
    distanceLy,
    redshiftZ: z,
    gwFreqHz,
    luminosityWatts,
    strainH,
    detectableBy,
  };
}

export const GW_BENCHMARKS: readonly GWSourceMetrics[] = [
  // 1M-ton starship quadrupole pair oscillating at 1 km, Alpha Cen luminosity distance (4.344 ly)
  computeGWMetrics("starship-gravity", 1e9, 1000, ASTRO.ALPHA_CEN_DISTANCE_LY, 1e9, 0),
  // Real Sun–Jupiter orbital quadrupole emission (~5.20 kW) observed from 4.344 ly
  computeGWMetrics("jupiter-orbit", MSUN_KG, 7.78479e11, ASTRO.ALPHA_CEN_DISTANCE_LY, MJUP_KG, 0),
  // GW150914-class 30+30 Msun BBH just outside r_ISCO = 531.6 km (a = 560 km) at d_L = 410 Mpc (z = 0.09)
  computeGWMetrics("lvk-bbh", 30 * MSUN_KG, 5.6e5, 1.337e9, 30 * MSUN_KG, 0.09),
  // 10^6 + 10^6 Msun SMBH inspiral outside ISCO (a = 3e10 m) at Planck18 d_L = 6.79 Gpc (z = 1.0) for LISA
  computeGWMetrics("lisa-smbh", 1e6 * MSUN_KG, 3e10, 2.215e10, 1e6 * MSUN_KG, 1.0),
];

/**
 * Exact 4D vector rotation & perspective projection R^4 -> R^3.
 */
export type Vec4 = [number, number, number, number];

export function rotate4D(
  v: Vec4,
  xw: number,
  yw: number,
  zw: number,
  out: Vec4 = [0, 0, 0, 0],
): Vec4 {
  let [x, y, z, w] = v;
  const cx = Math.cos(xw),
    sx = Math.sin(xw);
  [x, w] = [x * cx - w * sx, x * sx + w * cx];

  const cy = Math.cos(yw),
    sy = Math.sin(yw);
  [y, w] = [y * cy - w * sy, y * sy + w * cy];

  const cz = Math.cos(zw),
    sz = Math.sin(zw);
  [z, w] = [z * cz - w * sz, z * sz + w * cz];

  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
}

export function project4Dto3D(
  v: Vec4,
  cameraW = 3.2,
  out: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  const denom = Math.max(0.45, cameraW - v[3]);
  const scale = cameraW / denom;
  out[0] = v[0] * scale;
  out[1] = v[1] * scale;
  out[2] = v[2] * scale;
  return out;
}

/**
 * 3D slice radius of a 4-sphere of radius R at hyperplane coordinate wSlice.
 */
export function hypersphereSliceRadius(R: number, wSlice: number): number {
  const d = R * R - wSlice * wSlice;
  return d > 0 ? Math.sqrt(d) : 0;
}

/**
 * Quantum No-Communication Theorem verification on a 2-qubit Bell singlet |Psi->.
 * Alice applies local unitary R_y(theta_A), Bob measures along R_y(theta_B).
 * Explicitly evaluates:
 *   1. Reduced density matrix rho_B = Tr_A[(U_A x I) rho_AB (U_A^dagger x I)] = (1/2) I
 *   2. Exact Schatten-1 trace distance D(rho_B, I/2) = (1/2)||rho_B - I/2||_1 = sqrt(delta^2 + |off|^2)
 *   3. Exact expectation E(a, b) = <psi'| (sigma_z x sigma_z) |psi'> after U_A(a) x U_B(b)
 *   4. Explicitly computed CHSH parameter S = |E(0, pi/4) - E(0, 3pi/4) + E(pi/2, pi/4) + E(pi/2, 3pi/4)|.
 */
export interface QuantumCheckResult {
  aliceAngleRad: number;
  bobProbUp: number;
  bobProbDown: number;
  traceDistanceFromMaximallyMixed: number;
  chshMax: number;
  correlationAtAngle: number;
}

function singletExpectationZZ(aRad: number, bRad: number): number {
  // Apply R_y(a) on qubit A and R_y(b) on qubit B to |Psi-> = (|01> - |10>)/sqrt(2)
  const ca = Math.cos(aRad / 2),
    sa = Math.sin(aRad / 2);
  const cb = Math.cos(bRad / 2),
    sb = Math.sin(bRad / 2);

  // |01> -> (ca|0> + sa|1>) x (-sb|0> + cb|1>)
  // |10> -> (-sa|0> + ca|1>) x (cb|0> + sb|1>)
  const c00 = (-ca * sb + sa * cb) / Math.SQRT2;
  const c01 = (ca * cb + sa * sb) / Math.SQRT2;
  const c10 = (-sa * sb - ca * cb) / Math.SQRT2;
  const c11 = (sa * cb - ca * sb) / Math.SQRT2;

  // <sigma_z x sigma_z> = |c00|^2 - |c01|^2 - |c10|^2 + |c11|^2
  return c00 * c00 - c01 * c01 - c10 * c10 + c11 * c11;
}

export function verifyNoCommunication(
  aliceAngleRad: number,
  bobAngleRad = 0,
): QuantumCheckResult {
  // Apply U_A = R_y(aliceAngleRad) on qubit A, I on qubit B
  const c = Math.cos(aliceAngleRad / 2);
  const s = Math.sin(aliceAngleRad / 2);
  const a00 = s / Math.SQRT2;
  const a01 = c / Math.SQRT2;
  const a10 = -c / Math.SQRT2;
  const a11 = s / Math.SQRT2;

  // Partial trace over Alice: rho_B[i,j] = sum_k psi[k,i] * psi*[k,j]
  const rhoB00 = a00 * a00 + a10 * a10;
  const rhoB11 = a01 * a01 + a11 * a11;
  const rhoB01 = a00 * a01 + a10 * a11;

  // Exact Schatten-1 trace distance for traceless Hermitian 2x2 Delta = rho_B - (1/2)I:
  // D(rho_B, I/2) = (1/2)||Delta||_1 = sqrt((rhoB00 - 0.5)^2 + |rhoB01|^2)
  const traceDist = Math.hypot(rhoB00 - 0.5, rhoB01);

  const correlationAtAngle = singletExpectationZZ(aliceAngleRad, bobAngleRad);
  // Explicit CHSH optimal angles: a=0, a'=pi/2, b=pi/4, b'=3*pi/4
  const chshMax = Math.abs(
    singletExpectationZZ(0, Math.PI / 4) -
      singletExpectationZZ(0, (3 * Math.PI) / 4) +
      singletExpectationZZ(Math.PI / 2, Math.PI / 4) +
      singletExpectationZZ(Math.PI / 2, (3 * Math.PI) / 4),
  );

  return {
    aliceAngleRad,
    bobProbUp: rhoB00,
    bobProbDown: rhoB11,
    traceDistanceFromMaximallyMixed: traceDist,
    chshMax,
    correlationAtAngle,
  };
}

/**
 * Dark Forest Relativistic Game Theory helper:
 * Given distance d (ly) and technological doubling timescale tau (yr),
 * returns round-trip communication latency 2d/c and the number of tech doublings
 * that can occur before a single reply arrives.
 */
export function darkForestLatency(distanceLy: number, techDoublingYears = 25): {
  roundTripYears: number;
  techDoublingsDuringReply: number;
  cooperationCollapseIndex: number; // 0..1 heuristic of broken repeated-game deterrence
} {
  const roundTripYears = 2 * Math.max(0, distanceLy);
  const doublings = roundTripYears / Math.max(1, techDoublingYears);
  const collapse = 1 - Math.exp(-doublings / 2.5);
  return {
    roundTripYears,
    techDoublingsDuringReply: doublings,
    cooperationCollapseIndex: Math.min(1, Math.max(0, collapse)),
  };
}
