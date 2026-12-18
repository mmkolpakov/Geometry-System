/**
 * Pure analytical 2-body Keplerian orbital element evaluation.
 */

export interface OrbitalElement {
  id: string;
  name: string;
  noradId: number;
  epoch: string;
  meanMotion: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argPericenterDeg: number;
  meanAnomalyDeg: number;
}

export interface KeplerPoint3 {
  x: number;
  y: number;
  z: number;
}

const EARTH_OBLIQUITY_RAD = (23.439291 * Math.PI) / 180;

/** Solve Kepler's equation M = E - e sin(E) to < 1e-7 rad for e in [0, 0.99). */
export function solveEccentricAnomaly(meanAnomalyRad: number, eccentricity: number): number {
  const twoPi = Math.PI * 2;
  const m = ((meanAnomalyRad % twoPi) + twoPi) % twoPi;
  const e = Math.min(0.995, Math.max(0, eccentricity));
  let E = e < 0.8 ? m + e * Math.sin(m) : Math.PI;
  for (let iter = 0; iter < 12; iter++) {
    const f = E - e * Math.sin(E) - m;
    const fp = 1 - e * Math.cos(E);
    const dE = Math.max(-0.8, Math.min(0.8, f / Math.max(1e-8, fp)));
    E -= dE;
    if (Math.abs(dE) < 1e-7) break;
  }
  return E;
}

/**
 * Evaluates a 3D orbital point in scene coordinates (X, Z_ecl, -Y_ecl) at phase offset `phaseShiftRad`.
 * By default rotates TEME equatorial elements into the J2000 ecliptic plane via Earth's obliquity.
 */
export function evaluateKeplerPoint(
  el: Pick<
    OrbitalElement,
    "inclinationDeg" | "raanDeg" | "argPericenterDeg" | "meanAnomalyDeg" | "eccentricity"
  >,
  semiMajor: number,
  phaseShiftRad: number,
  out: KeplerPoint3 = { x: 0, y: 0, z: 0 },
  obliquityRad: number = EARTH_OBLIQUITY_RAD,
): KeplerPoint3 {
  const deg2rad = Math.PI / 180;
  const i = el.inclinationDeg * deg2rad;
  const om = el.raanDeg * deg2rad;
  const w = el.argPericenterDeg * deg2rad;
  const m0 = el.meanAnomalyDeg * deg2rad + phaseShiftRad;
  const e = Math.min(0.992, Math.max(0, el.eccentricity));

  const E = solveEccentricAnomaly(m0, e);
  const xp = semiMajor * (Math.cos(E) - e);
  const yp = semiMajor * Math.sqrt(1 - e * e) * Math.sin(E);

  const cosO = Math.cos(om);
  const sinO = Math.sin(om);
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);

  const px =
    (cosO * cosW - sinO * sinW * cosI) * xp +
    (-cosO * sinW - sinO * cosW * cosI) * yp;
  const pyEq =
    (sinO * cosW + cosO * sinW * cosI) * xp +
    (-sinO * sinW + cosO * cosW * cosI) * yp;
  const pzEq = sinW * sinI * xp + cosW * sinI * yp;

  // Rotate TEME equatorial -> Ecliptic J2000 around +X by obliquityRad
  const cosEps = Math.cos(obliquityRad);
  const sinEps = Math.sin(obliquityRad);
  const pyEcl = pyEq * cosEps + pzEq * sinEps;
  const pzEcl = -pyEq * sinEps + pzEq * cosEps;

  out.x = px;
  out.y = pzEcl;
  out.z = -pyEcl;
  return out;
}
