/**
 * Pure analytical 2-body Keplerian orbital element evaluation.
 */

import type { OrbitalElement } from "../state/observatoryStore";

export interface KeplerPoint3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Evaluates a 3D orbital point in scene coordinates (X, Z_ecl, -Y_ecl) at phase offset `phaseShiftRad`.
 */
export function evaluateKeplerPoint(
  el: Pick<
    OrbitalElement,
    "inclinationDeg" | "raanDeg" | "argPericenterDeg" | "meanAnomalyDeg" | "eccentricity"
  >,
  semiMajor: number,
  phaseShiftRad: number,
  out: KeplerPoint3 = { x: 0, y: 0, z: 0 },
): KeplerPoint3 {
  const deg2rad = Math.PI / 180;
  const i = el.inclinationDeg * deg2rad;
  const om = el.raanDeg * deg2rad;
  const w = el.argPericenterDeg * deg2rad;
  const m0 = el.meanAnomalyDeg * deg2rad + phaseShiftRad;
  const e = Math.min(0.76, Math.max(0, el.eccentricity));

  let E = m0 + e * Math.sin(m0);
  E -= (E - e * Math.sin(E) - m0) / (1 - e * Math.cos(E));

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
  const py =
    (sinO * cosW + cosO * sinW * cosI) * xp +
    (-sinO * sinW + cosO * cosW * cosI) * yp;
  const pz = sinW * sinI * xp + cosW * sinI * yp;

  out.x = px;
  out.y = pz;
  out.z = -py;
  return out;
}
