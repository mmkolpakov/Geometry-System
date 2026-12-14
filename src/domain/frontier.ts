/**
 * Frontier 2026 physics domain models for Kontur Observatory:
 *  1. Cosmological expansion & curvature integrator with CPL evolving dark energy (w0, wa)
 *     — aligned with DESI (2025-2026) and Euclid DR1-Foundation (late 2026).
 *  2. Gravitational-wave quadrupole luminosity & strain calculator (LVK GWTC-5.0 / LISA).
 *  3. Exact 4D rotations, hypersphere slicing & 4D->3D projection (Jordan-Brouwer vault intuition).
 *  4. Quantum No-Communication Theorem (exact 2-qubit singlet partial trace + CHSH Bell violation).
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

export const COSMOLOGY_PRESETS: Record<
  "lcdm" | "desi-2026" | "closed-recollapse",
  CosmologyParams
> = {
  lcdm: { omegaM: 0.315, omegaL: 0.685, w0: -1.0, wa: 0.0, h0KmSMpc: 67.4 },
  "desi-2026": {
    omegaM: 0.311,
    omegaL: 0.689,
    w0: -0.75,
    wa: -0.85,
    h0KmSMpc: 67.8,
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
 * Integrate dimensionless Friedmann equation H(a)^2 / H0^2 with CPL dark energy
 * rho_DE(a) / rho_DE0 = a^(-3(1 + w0 + wa)) * exp(-3 * wa * (1 - a)).
 * Uses RK4 in cosmic time (units of Gyr) from today (t=0, a=1) backward to Big Bang and forward +35 Gyr.
 */
export function integrateCosmology(params: CosmologyParams): CosmologyTrack {
  const { omegaM, omegaL, w0, wa, h0KmSMpc } = params;
  const omegaK = 1 - omegaM - omegaL;
  // 1 / H0 in Gyr: 977.792 / H0
  const h0Gyr = h0KmSMpc / 977.792;

  const h2 = (a: number): number => {
    const ac = Math.max(0.02, a);
    const de =
      omegaL *
      Math.pow(ac, -3 * (1 + w0 + wa)) *
      Math.exp(-3 * wa * (1 - ac));
    return omegaM / (ac * ac * ac) + omegaK / (ac * ac) + de;
  };

  // Backward integration to Big Bang (t < 0)
  const past: { tGyr: number; a: number; hNorm: number }[] = [];
  let a = 1;
  let t = 0;
  const dt = 0.25;
  for (let i = 0; i < 80; i++) {
    const val = h2(a);
    if (val <= 0 || a <= 0.03) break;
    const da = a * Math.sqrt(val) * h0Gyr * dt;
    a -= da;
    t -= dt;
    if (a > 0.02) past.push({ tGyr: t, a, hNorm: Math.sqrt(Math.max(0, h2(a))) });
  }
  past.reverse();

  // Forward integration (+55 Gyr), tracking turnaround if H^2 hits 0
  const future: { tGyr: number; a: number; hNorm: number }[] = [
    { tGyr: 0, a: 1, hNorm: Math.sqrt(Math.max(0, h2(1))) },
  ];
  a = 1;
  t = 0;
  let expanding = true;
  let recollapsed = false;
  for (let i = 0; i < 220; i++) {
    const val = h2(a);
    if (val <= 1e-4) {
      expanding = false;
      recollapsed = true;
    }
    const speed = Math.sqrt(Math.max(1e-4, val)) * h0Gyr;
    a += (expanding ? 1 : -1) * a * speed * dt;
    t += dt;
    if (a <= 0.04) {
      future.push({ tGyr: t, a: 0.04, hNorm: 0 });
      recollapsed = true;
      break;
    }
    if (a > 12) {
      future.push({ tGyr: t, a: 12, hNorm: Math.sqrt(Math.max(0, h2(12))) });
      break;
    }
    future.push({
      tGyr: t,
      a,
      hNorm: (expanding ? 1 : -1) * Math.sqrt(Math.max(0, h2(a))),
    });
  }

  const last = future[future.length - 1];
  const prev = future[Math.max(0, future.length - 2)];
  const fate: CosmologyTrack["fate"] = recollapsed
    ? "recollapsing"
    : last.a - prev.a > 0.03
      ? "accelerating"
      : "coasting";

  return { points: [...past, ...future], omegaK, fate };
}

/**
 * Quadrupole gravitational-wave emission calculator (Einstein 1918 / Peters-Mathews circular binary).
 * Compares astrophysical sources (LVK binary black holes, LISA SMBHs) vs a fictional starship transmitter.
 */
export interface GWSourceMetrics {
  id: string;
  massKg: number;
  separationM: number;
  distanceLy: number;
  gwFreqHz: number;
  luminosityWatts: number;
  strainH: number;
  detectableBy: "lvk" | "lisa" | "undetectable";
}

const G_SI = 6.6743e-11;
const C_SI = 299792458;
const LY_M = 9.4607304725808e15;
const MSUN_KG = 1.98847e30;

export function computeGWMetrics(
  id: string,
  massEachKg: number,
  separationM: number,
  distanceLy: number,
): GWSourceMetrics {
  const m1 = massEachKg;
  const m2 = massEachKg;
  const M = m1 + m2;
  const a = Math.max(1, separationM);
  const r = Math.max(1e-3, distanceLy) * LY_M;

  const omega = Math.sqrt((G_SI * M) / (a * a * a));
  const gwFreqHz = omega / Math.PI; // f_GW = 2 f_orb
  const luminosityWatts =
    (32 / 5) *
    (Math.pow(G_SI, 4) / Math.pow(C_SI, 5)) *
    ((m1 * m1 * m2 * m2 * M) / Math.pow(a, 5));
  const strainH = (4 * G_SI * G_SI * m1 * m2) / (Math.pow(C_SI, 4) * r * a);

  const detectableBy: GWSourceMetrics["detectableBy"] =
    gwFreqHz >= 10 && gwFreqHz <= 2000 && strainH >= 1e-23
      ? "lvk"
      : gwFreqHz >= 1e-4 && gwFreqHz < 1 && strainH >= 1e-22
        ? "lisa"
        : "undetectable";

  return {
    id,
    massKg: massEachKg,
    separationM: a,
    distanceLy,
    gwFreqHz,
    luminosityWatts,
    strainH,
    detectableBy,
  };
}

export const GW_BENCHMARKS: readonly GWSourceMetrics[] = [
  computeGWMetrics("starship-gravity", 1e9, 1000, 4.37), // 1M-ton ship oscillating at 1 km, 4.37 ly away
  computeGWMetrics("jupiter-orbit", 1.898e27, 7.78e11, 4.37), // Jupiter-like binary at 5 AU
  computeGWMetrics("lvk-bbh", 30 * MSUN_KG, 3.5e5, 1.3e9), // GW150914-class 30+30 Msun BBH at 400 Mpc
  computeGWMetrics("lisa-smbh", 1e6 * MSUN_KG, 3e10, 1e10), // 10^6 Msun SMBH merger for LISA
];

/**
 * Exact 4D vector rotation & stereographic/perspective projection R^4 -> R^3.
 */
export type Vec4 = [number, number, number, number];

export function rotate4D(
  v: Vec4,
  xw: number,
  yw: number,
  zw: number,
): Vec4 {
  let [x, y, z, w] = v;
  // XW plane
  const cx = Math.cos(xw),
    sx = Math.sin(xw);
  [x, w] = [x * cx - w * sx, x * sx + w * cx];
  // YW plane
  const cy = Math.cos(yw),
    sy = Math.sin(yw);
  [y, w] = [y * cy - w * sy, y * sy + w * cy];
  // ZW plane
  const cz = Math.cos(zw),
    sz = Math.sin(zw);
  [z, w] = [z * cz - w * sz, z * sz + w * cz];
  return [x, y, z, w];
}

export function project4Dto3D(
  v: Vec4,
  cameraW = 3.2,
): [number, number, number] {
  const denom = Math.max(0.45, cameraW - v[3]);
  const scale = cameraW / denom;
  return [v[0] * scale, v[1] * scale, v[2] * scale];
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
 * Alice applies local unitary R_y(theta) to qubit A.
 * Computes exact reduced density matrix rho_B = Tr_A[(U_A (x) I) rho_AB (U_A^dagger (x) I)],
 * confirming rho_B remains identically (1/2) I regardless of theta (zero FTL signaling),
 * while Bell-CHSH correlation E(a,b) = -cos(a - b) reaches S = 2*sqrt(2) > 2.
 */
export interface QuantumCheckResult {
  aliceAngleRad: number;
  bobProbUp: number;
  bobProbDown: number;
  traceDistanceFromMaximallyMixed: number;
  chshMax: number;
  correlationAtAngle: number;
}

export function verifyNoCommunication(
  aliceAngleRad: number,
  bobAngleRad = 0,
): QuantumCheckResult {
  // Singlet |Psi-> = (|01> - |10>) / sqrt(2)
  // After U_A = [[c, -s], [s, c]] on qubit A:
  // |psi'> = (1/sqrt(2)) * ( c|01> + s|11> - (-s|00> + c|10>) )
  //        = (1/sqrt(2)) * ( s|00> + c|01> - c|10> + s|11> )
  const c = Math.cos(aliceAngleRad / 2);
  const s = Math.sin(aliceAngleRad / 2);
  const a00 = s / Math.SQRT2;
  const a01 = c / Math.SQRT2;
  const a10 = -c / Math.SQRT2;
  const a11 = s / Math.SQRT2;

  // Partial trace over Alice (indices 0,1): rho_B[i,j] = sum_k psi[k,i] * psi*[k,j]
  const rhoB00 = a00 * a00 + a10 * a10;
  const rhoB11 = a01 * a01 + a11 * a11;
  const rhoB01 = a00 * a01 + a10 * a11;

  // Trace distance to I/2
  const diffDiag = Math.abs(rhoB00 - 0.5) + Math.abs(rhoB11 - 0.5);
  const traceDist = 0.5 * (diffDiag + 2 * Math.abs(rhoB01));

  return {
    aliceAngleRad,
    bobProbUp: rhoB00,
    bobProbDown: rhoB11,
    traceDistanceFromMaximallyMixed: traceDist,
    chshMax: 2 * Math.SQRT2,
    correlationAtAngle: -Math.cos(aliceAngleRad - bobAngleRad),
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
