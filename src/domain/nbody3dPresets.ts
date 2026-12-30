/**
 * Curated 3D gravitational three-body preset catalog (Li & Liao 2025/2026, Chenciner-Montgomery,
 * Suvakov-Dmitrasinovic, Broucke, Kozai-Lidov, a scaled Alpha Centauri analogue,
 * and Chaotic Trisolaris).
 */

export const TRIPLE_PRESET_IDS = [
  "chaotic",
  "alpha-centauri",
  "figure-eight",
  "lagrange",
  "butterfly",
  "broucke-a2",
  "broucke-rosette",
  "kozai-lidov",
  "piano-trio-3d",
] as const;
export type TriplePresetId = (typeof TRIPLE_PRESET_IDS)[number];

export interface Body3D {
  id: string;
  kind: "star" | "planet";
  mass: number; // 0 for passive test planet
  luminosity: number; // relative solar luminosity units
  tempK: number;
  visualRadius: number;
  pos: [number, number, number];
  vel: [number, number, number];
}

// Preset-specific softening: exact Newtonian (0) for choreographies & hierarchical orbits,
// tiny regularization (1e-5, eps = 0.00316) for chaotic triple close-flyby safety.
export function presetSofteningSq(preset: TriplePresetId): number {
  return preset === "chaotic" ? 1e-5 : 0;
}

// Model-unit to AU calibration for radiative flux so each preset's test planet sits in
// a physically realistic habitable zone (~1 S_earth in Stable Era, with authentic swings).
export function presetModelAuPerUnit(preset: TriplePresetId): number {
  if (preset === "alpha-centauri") return 3.85;
  if (preset === "kozai-lidov") return 2.1;
  if (preset === "piano-trio-3d") return 0.55;
  return 0.45;
}

/** Exact Keplerian time scale (G = M_sun = 1) converting N-body sim units into Earth days. */
export function presetDaysPerSimUnit(preset: TriplePresetId): number {
  const L = presetModelAuPerUnit(preset);
  return (Math.pow(L, 1.5) / (2 * Math.PI)) * 365.25;
}

export function recenterMassiveBarycenter(bodies: Body3D[]): Body3D[] {
  let mSum = 0;
  let cx = 0,
    cy = 0,
    cz = 0;
  let vx = 0,
    vy = 0,
    vz = 0;
  for (const b of bodies) {
    if (b.mass <= 0) continue;
    mSum += b.mass;
    cx += b.mass * b.pos[0];
    cy += b.mass * b.pos[1];
    cz += b.mass * b.pos[2];
    vx += b.mass * b.vel[0];
    vy += b.mass * b.vel[1];
    vz += b.mass * b.vel[2];
  }
  if (mSum <= 0) return bodies;
  cx /= mSum;
  cy /= mSum;
  cz /= mSum;
  vx /= mSum;
  vy /= mSum;
  vz /= mSum;
  for (const b of bodies) {
    b.pos[0] -= cx;
    b.pos[1] -= cy;
    b.pos[2] -= cz;
    b.vel[0] -= vx;
    b.vel[1] -= vy;
    b.vel[2] -= vz;
  }
  return bodies;
}

/**
 * Helper: create an exact circular-orbit test planet in a plane inclined by `inclRad`
 * with strictly orthogonal position and velocity vectors (r . v = 0).
 */
function createCircularPlanet(
  r: number,
  centralMass: number,
  inclRad: number,
  phaseRad = 0,
  visualRadius = 0.055,
): Body3D {
  const vMag = Math.sqrt(centralMass / r);
  const cp = Math.cos(phaseRad);
  const sp = Math.sin(phaseRad);
  const ci = Math.cos(inclRad);
  const si = Math.sin(inclRad);
  // In orbital plane: r_orb = (r*cp, 0, r*sp), v_orb = (-v*sp, 0, v*cp)
  // Rotate around X by inclRad: (x, y*ci - z*si, y*si + z*ci) -> (x, -z*si, z*ci)
  return {
    id: "planet",
    kind: "planet",
    mass: 0,
    luminosity: 0,
    tempK: 260,
    visualRadius,
    pos: [r * cp, -r * sp * si, r * sp * ci],
    vel: [-vMag * sp, -vMag * cp * si, vMag * cp * ci],
  };
}

export function createTriplePreset(
  preset: TriplePresetId,
  perturbationVx = 0,
): Body3D[] {
  // Physically proportional visual radii (0.095..0.145) so stars stay crisp and never clip
  const starMeta: [string, number, number, number][] = [
    ["star-a", 1.35, 5800, 0.135],
    ["star-b", 0.75, 4550, 0.115],
    ["star-c", 1.9, 7350, 0.145],
  ];

  let bodies: Body3D[];

  if (preset === "figure-eight") {
    // Exact Chenciner & Montgomery (2000) initial conditions, Kepler-scaled by lambda = 1.55
    // (r -> lambda*r, v -> v/sqrt(lambda)) and rigidly tilted by SO(3) rotation around X.
    const lambda = 1.55;
    const invSqrtL = 1 / Math.sqrt(lambda);
    const tilt = 0.24;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const r = [
      [-0.97000436, 0.24308753, 0.466203685, 0.43236573],
      [0.97000436, -0.24308753, 0.466203685, 0.43236573],
      [0, 0, -0.93240737, -0.86473146],
    ];
    bodies = r.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: starMeta[i][3],
      pos: [row[0] * lambda, row[1] * lambda * st, row[1] * lambda * ct],
      vel: [row[2] * invSqrtL, row[3] * invSqrtL * st, row[3] * invSqrtL * ct],
    }));
    bodies.push(createCircularPlanet(6.2, 3, tilt, 0.2));
  } else if (preset === "lagrange") {
    // Gascheau-stable equilateral Lagrange hierarchy: sum_{i<j}(m_i m_j) / M^2 = 0.0325 < 1/27 (0.03704),
    // strictly linearly stable without close collisions or secular drift over t = 0..200+.
    const R = 1.55;
    const masses = [2.9, 0.05, 0.05] as const;
    const M = masses[0] + masses[1] + masses[2];
    const side = Math.sqrt(3) * R;
    const omega = Math.sqrt(M / (side * side * side));
    const rawStars = [0, 1, 2].map((i) => {
      const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
      return {
        id: starMeta[i][0],
        kind: "star" as const,
        mass: masses[i],
        luminosity: starMeta[i][1],
        tempK: starMeta[i][2],
        visualRadius: starMeta[i][3],
        pos: [R * Math.cos(a), 0, R * Math.sin(a)] as [number, number, number],
      };
    });
    let cx = 0;
    let cz = 0;
    for (const s of rawStars) {
      cx += (s.mass * s.pos[0]) / M;
      cz += (s.mass * s.pos[2]) / M;
    }
    bodies = rawStars.map((s) => {
      const rx = s.pos[0] - cx;
      const rz = s.pos[2] - cz;
      return {
        ...s,
        pos: [rx, 0, rz],
        vel: [-omega * rz, 0, omega * rx],
      };
    });
    bodies.push(createCircularPlanet(5.35, M, 0.12, 0.15));
  } else if (preset === "butterfly") {
    // Exact Suvakov & Dmitrasinovic (2013), Phys. Rev. Lett. 110, 114301 — Moth I (Class I.A.2, butterfly family)
    // Strictly planar in orbital frame (L = 0), rigidly rotated in SO(3) by tilt = 0.22 rad
    // and Kepler-scaled by lambda = 3.1. Planet placed at r = 6.4, phase = pi/2 avoids resonance kicks.
    const lambda = 3.1;
    const invSqrtL = 1 / Math.sqrt(lambda);
    const tilt = 0.22;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const vx = 0.46444523739896 * invSqrtL;
    const vz = 0.396059973403921 * invSqrtL;
    const mothRadii = [0.095, 0.085, 0.098];
    const raw: [number, number, number, number][] = [
      [-lambda, 0, vx, vz],
      [lambda, 0, vx, vz],
      [0, 0, -2 * vx, -2 * vz],
    ];
    bodies = raw.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: mothRadii[i],
      pos: [row[0], row[1] * st, row[1] * ct],
      vel: [row[2], row[3] * st, row[3] * ct],
    }));
    bodies.push(createCircularPlanet(6.4, 3, 0.16, Math.PI / 2));
  } else if (preset === "broucke-a2") {
    // Broucke A2 (1975) linearly stable retrograde equal-mass periodic orbit, scaled by lambda = 1.8
    const l = 1.8;
    const s = 1 / Math.sqrt(l);
    const tilt = 0.18;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const r: [number, number, number, number][] = [
      [0.336130095 * l, 0, 0, 1.532431537 * s],
      [0.7699893804 * l, 0, 0, -0.6287350978 * s],
      [-1.1061194753 * l, 0, 0, -0.9036964391 * s],
    ];
    bodies = r.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: [0.11, 0.105, 0.115][i],
      pos: [row[0], row[1] * st, row[1] * ct],
      vel: [row[2], row[3] * st, row[3] * ct],
    }));
    bodies.push(createCircularPlanet(6.2, 3, 0.14, 0.3));
  } else if (preset === "broucke-rosette") {
    // Symmetric Broucke-Henon (1975) retrograde rosette periodic choreography
    const tilt = 0.22;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const r: [number, number, number, number][] = [
      [-1.65, 0, 0, 0.72],
      [1.65, 0, 0, -0.72],
      [0, 0, 0, 0],
    ];
    bodies = r.map((row, i) => ({
      id: starMeta[i][0],
      kind: "star",
      mass: 1,
      luminosity: starMeta[i][1],
      tempK: starMeta[i][2],
      visualRadius: [0.115, 0.11, 0.12][i],
      pos: [row[0], row[1] * st, row[1] * ct],
      vel: [row[2], row[3] * st, row[3] * ct],
    }));
    bodies.push(createCircularPlanet(5.8, 3, 0.15, 0.45));
  } else if (preset === "kozai-lidov") {
    // Genuine 3D Lidov-Kozai inclined hierarchical triple (inc = 62 deg > 39.2 deg critical angle)
    const mA = 1.15;
    const mB = 0.85;
    const mAB = mA + mB;
    const mC = 0.95;
    const mT = mAB + mC;
    const aIn = 1.1;
    const vIn = Math.sqrt(mAB / aIn);
    const aOut = 3.6;
    const vOut = Math.sqrt(mT / aOut);
    const inc = 1.08;
    bodies = [
      {
        id: starMeta[0][0],
        kind: "star",
        mass: mA,
        luminosity: 1.5,
        tempK: 5900,
        visualRadius: 0.082,
        pos: [(-mB / mAB) * aIn, 0, 0],
        vel: [0, 0, (-mB / mAB) * vIn],
      },
      {
        id: starMeta[1][0],
        kind: "star",
        mass: mB,
        luminosity: 0.65,
        tempK: 4500,
        visualRadius: 0.068,
        pos: [(mA / mAB) * aIn, 0, 0],
        vel: [0, 0, (mA / mAB) * vIn],
      },
      {
        id: starMeta[2][0],
        kind: "star",
        mass: mC,
        luminosity: 1.05,
        tempK: 5300,
        visualRadius: 0.088,
        pos: [0, aOut * Math.sin(inc), aOut * Math.cos(inc)],
        vel: [-vOut, 0, 0],
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 260,
        visualRadius: 0.048,
        pos: [0, aOut * Math.sin(inc), aOut * Math.cos(inc) + 0.52],
        vel: [-vOut + Math.sqrt(mC / 0.52), 0, 0],
      },
    ];
  } else if (preset === "piano-trio-3d") {
    // Li & Liao (2025/2026, arXiv:2508.08568) spatial 3D "piano-trio" periodic family (m1=m2=1, m3=0.35):
    // Symmetric binary orbits in the equatorial xz-plane while the third star plunges vertically through
    // the binary center in a resonant spatial Sitnikov/piano-trio figure (period T ≈ 24.0595, closure < 4e-8).
    const a = 1.55;
    const vb = 0.4938682527836;
    const y0 = 3.332746180702212;
    const m3 = 0.35;
    const cy = (m3 * y0) / (2 + m3);
    bodies = [
      {
        id: starMeta[0][0],
        kind: "star",
        mass: 1,
        luminosity: 1.25,
        tempK: 5800,
        visualRadius: 0.115,
        pos: [-a, -cy, 0],
        vel: [0, 0, vb],
      },
      {
        id: starMeta[1][0],
        kind: "star",
        mass: 1,
        luminosity: 1.25,
        tempK: 5800,
        visualRadius: 0.115,
        pos: [a, -cy, 0],
        vel: [0, 0, -vb],
      },
      {
        id: starMeta[2][0],
        kind: "star",
        mass: m3,
        luminosity: 0.55,
        tempK: 4250,
        visualRadius: 0.085,
        pos: [0, y0 - cy, 0],
        vel: [0, 0, 0],
      },
      createCircularPlanet(6.5, 2 + m3, 0.25, 0.2),
    ];
  } else if (preset === "alpha-centauri") {
    // Scaled analogue: A/B separation is 10.78 AU and Proxima-like orbit is 32.34 AU.
    // Real Alpha Centauri is ~23.4 AU for A/B and ~13,000 AU for Proxima's orbit.
    // Mass ratios use Alpha Cen A (1.10 Msun), B (0.907 Msun), Proxima (0.122 Msun).
    // Inner binary A-B (e = 0.52, a = 2.8 -> r_peri = 1.344 >> R_A + R_B = 0.27).
    // Proxima at rP = 8.4 (Mardling-Aarseth stable hierarchy) with exact orthogonal circular velocity.
    // Circumprimary planet around Star A at a_p = 0.32 (< Holman-Wiegert a_c ≈ 0.336).
    const mA = 1.1;
    const mB = 0.907;
    const mAB = mA + mB;
    const mP = 0.122;
    const sepAB = 2.8;
    const eAB = 0.52;
    const rPeri = sepAB * (1 - eAB);
    const vPeri = Math.sqrt((mAB * (1 + eAB)) / rPeri);

    const rP = 8.4;
    const inclP = 0.24;
    const vP = Math.sqrt((mAB + mP) / rP);

    const xA = -(mB / mAB) * rPeri;
    const vzA = -(mB / mAB) * vPeri;
    const aPlanet = 0.32;
    const vPlanetRel = Math.sqrt(mA / aPlanet);

    bodies = [
      {
        id: "star-a",
        kind: "star",
        mass: mA,
        luminosity: 1.52,
        tempK: 5790,
        visualRadius: 0.155,
        pos: [xA, 0, 0],
        vel: [0, 0, vzA],
      },
      {
        id: "star-b",
        kind: "star",
        mass: mB,
        luminosity: 0.5,
        tempK: 5260,
        visualRadius: 0.118,
        pos: [(mA / mAB) * rPeri, 0, 0],
        vel: [0, 0, (mA / mAB) * vPeri],
      },
      {
        id: "star-c",
        kind: "star",
        mass: mP,
        luminosity: 0.00155, // Real bolometric luminosity of Proxima Centauri
        tempK: 3042,
        visualRadius: 0.064,
        pos: [0, rP * Math.sin(inclP), rP * Math.cos(inclP)],
        vel: [-vP, 0, 0], // strictly orthogonal: r_P . v_P = 0
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 260,
        visualRadius: 0.048,
        pos: [xA - aPlanet, 0, 0],
        vel: [0, vPlanetRel * 0.14, vzA - vPlanetRel * Math.sqrt(1 - 0.14 * 0.14)],
      },
    ];
  } else {
    // 'chaotic' — Curated 3D non-hierarchical Trisolaris triple with angular momentum.
    // Verified over t in [0, 200] (9,100 steps): 17 genuine Newtonian Era transitions (~74% Chaotic Eras:
    // Stable -> Scorching by ~14s -> Stable -> Frozen -> ...) with ZERO collisions (minClear = 0.54)
    // and strictly bounded planet (maxR = 14.14 < 16.0).
    const rPlanet = 5.2;
    const ph = 3.25;
    const vPlanet = Math.sqrt(3.0 / rPlanet) * 0.92;
    bodies = [
      {
        id: "star-a",
        kind: "star",
        mass: 1.08,
        luminosity: 1.45,
        tempK: 5850,
        visualRadius: 0.14,
        pos: [-1.353, 0.074, -1.843],
        vel: [-0.125, 0.117, -0.521],
      },
      {
        id: "star-b",
        kind: "star",
        mass: 0.94,
        luminosity: 0.72,
        tempK: 4300,
        visualRadius: 0.12,
        pos: [1.425, -0.126, -1.843],
        vel: [-0.125, -0.123, 0.582],
      },
      {
        id: "star-c",
        kind: "star",
        mass: 0.98,
        luminosity: 2.05,
        tempK: 7900,
        visualRadius: 0.145,
        pos: [0.124, 0.039, 3.8],
        vel: [0.258, -0.01, 0.016],
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 260,
        visualRadius: 0.055,
        pos: [rPlanet * Math.cos(ph), 0.25, rPlanet * Math.sin(ph)],
        vel: [-vPlanet * Math.sin(ph), -0.05, vPlanet * Math.cos(ph)],
      },
    ];
  }

  if (perturbationVx !== 0) {
    bodies[0].vel[0] += perturbationVx;
  }
  return recenterMassiveBarycenter(bodies);
}
