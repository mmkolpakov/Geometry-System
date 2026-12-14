/**
 * Full 3D gravitational N-body physics engine for Kontur Observatory.
 *
 * Features:
 *  - Selectable integrators:
 *      * 'yoshida4' : 4th-order time-reversible symplectic integrator (energy-bounded!)
 *      * 'rk4'      : Classical 4th-order Runge-Kutta (non-symplectic, for direct L3 comparison)
 *  - Authentic 3D presets: chaotic triple, Alpha Centauri hierarchical triple,
 *    Chenciner-Montgomery figure-eight, Lagrange equilateral, Suvakov-Dmitrasinovic Butterfly I.
 *  - Twin-trajectory ("butterfly effect") perturbation & local Lyapunov exponent estimation.
 *  - Planetary surface sky geometry & Stefan-Boltzmann radiative climate (Era classification).
 *  - Stone-Leigh (2019) / Kol (2021) / Ginat-Perets (2024) statistical 3-body decay ensemble.
 */

export type IntegratorId = "yoshida4" | "rk4";
export type TriplePresetId =
  | "chaotic"
  | "alpha-centauri"
  | "figure-eight"
  | "lagrange"
  | "butterfly";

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

export interface Diagnostics3D {
  energy: number;
  angularMomentum: number;
  linearMomentum: number;
  minStarSeparation: number;
}

export interface PoincarePoint {
  x: number;
  vx: number;
  time: number;
}

export interface SkyStarView {
  id: string;
  tempK: number;
  altitudeDeg: number; // -90 .. +90
  azimuthDeg: number; // 0 .. 360
  distance: number;
  angularRadiusDeg: number;
  flux: number;
}

export type PlanetaryEra = "frozen" | "stable" | "scorching";

export interface SurfaceSkyState {
  stars: SkyStarView[];
  totalFluxSolar: number;
  equilibriumTempK: number;
  era: PlanetaryEra;
  planetSpinDeg: number;
}

export interface StoneLeighEnsembleResult {
  totalRuns: number;
  escapedRuns: number;
  meanEccentricity: number;
  theoreticalMean: number; // 2/3 for thermal f(e) = 2e
  bins: { center: number; empiricalDensity: number; thermalDensity: number }[];
  medianEscapeTime: number;
}

// 4th-order Yoshida symplectic coefficients (exact splitting of H = T(p) + V(q))
const CBRT2 = Math.cbrt(2);
const W1 = 1 / (2 - CBRT2);
const W0 = -CBRT2 / (2 - CBRT2);
const YOSHIDA_C = [W1 / 2, (W0 + W1) / 2, (W0 + W1) / 2, W1 / 2] as const;
const YOSHIDA_D = [W1, W0, W1] as const;

const SOFTENING_SQ = 1e-3; // Plummer softening (eps ~ 0.0316) prevents 1/r^2 numerical singularities

export function cloneBodies(bodies: readonly Body3D[]): Body3D[] {
  return bodies.map((b) => ({
    ...b,
    pos: [b.pos[0], b.pos[1], b.pos[2]],
    vel: [b.vel[0], b.vel[1], b.vel[2]],
  }));
}

function recenterMassiveBarycenter(bodies: Body3D[]): Body3D[] {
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

export function createTriplePreset(
  preset: TriplePresetId,
  perturbationVx = 0,
): Body3D[] {
  const starMeta: [string, number, number, number][] = [
    ["star-a", 1.5, 5800, 0.34],
    ["star-b", 0.6, 4600, 0.28],
    ["star-c", 2.2, 7400, 0.31],
  ];

  let bodies: Body3D[];

  if (preset === "figure-eight") {
    // Chenciner & Montgomery (2000) exact initial conditions, gently inclined into 3D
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
      pos: [row[0], row[1] * st, row[1] * ct],
      vel: [row[2], row[3] * st, row[3] * ct],
    }));
    bodies.push({
      id: "planet",
      kind: "planet",
      mass: 0,
      luminosity: 0,
      tempK: 280,
      visualRadius: 0.13,
      pos: [3.2, 0.35, 0],
      vel: [0, 0.12, Math.sqrt(3 / 3.2)],
    });
  } else if (preset === "lagrange") {
    const vScale = Math.pow(3, -0.25);
    bodies = [0, 1, 2].map((i) => {
      const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
      return {
        id: starMeta[i][0],
        kind: "star" as const,
        mass: 1,
        luminosity: starMeta[i][1],
        tempK: starMeta[i][2],
        visualRadius: starMeta[i][3],
        pos: [Math.cos(a), 0, Math.sin(a)],
        vel: [-vScale * Math.sin(a), 0, vScale * Math.cos(a)],
      };
    });
    bodies.push({
      id: "planet",
      kind: "planet",
      mass: 0,
      luminosity: 0,
      tempK: 285,
      visualRadius: 0.13,
      pos: [3.6, 0.18, 0],
      vel: [0, 0.04, Math.sqrt(3 / 3.6)],
    });
  } else if (preset === "butterfly") {
    // Suvakov & Dmitrasinovic (2013), Phys. Rev. Lett. 110, 114301 — Butterfly I (Class I.A.1)
    const vx = 0.306893;
    const vy = 0.125507;
    bodies = [
      {
        id: "star-a",
        kind: "star",
        mass: 1,
        luminosity: 1.4,
        tempK: 5900,
        visualRadius: 0.3,
        pos: [-1, 0, 0],
        vel: [vx, 0.06, vy],
      },
      {
        id: "star-b",
        kind: "star",
        mass: 1,
        luminosity: 0.9,
        tempK: 4700,
        visualRadius: 0.27,
        pos: [1, 0, 0],
        vel: [vx, -0.06, vy],
      },
      {
        id: "star-c",
        kind: "star",
        mass: 1,
        luminosity: 2.0,
        tempK: 7800,
        visualRadius: 0.3,
        pos: [0, 0, 0],
        vel: [-2 * vx, 0, -2 * vy],
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 280,
        visualRadius: 0.13,
        pos: [0, 0.25, 3.4],
        vel: [-Math.sqrt(3 / 3.4), 0.05, 0],
      },
    ];
  } else if (preset === "alpha-centauri") {
    // Real mass ratios of Alpha Centauri A (1.10 Msun), B (0.91 Msun), Proxima (0.122 Msun).
    // Hierarchical binary A-B (e=0.52) with outer Proxima companion (scaled semi-major axis for 3D clarity).
    const mA = 1.1;
    const mB = 0.907;
    const mAB = mA + mB;
    const mP = 0.122;
    const sepAB = 1.4;
    const eAB = 0.52;
    const rPeri = sepAB * (1 - eAB);
    const vPeri = Math.sqrt((mAB * (1 + eAB)) / rPeri);
    const rP = 6.2;
    const vP = Math.sqrt((mAB + mP) / rP);

    bodies = [
      {
        id: "star-a",
        kind: "star",
        mass: mA,
        luminosity: 1.52,
        tempK: 5790,
        visualRadius: 0.35,
        pos: [-(mB / mAB) * rPeri, 0, 0],
        vel: [0, 0, -(mB / mAB) * vPeri],
      },
      {
        id: "star-b",
        kind: "star",
        mass: mB,
        luminosity: 0.5,
        tempK: 5260,
        visualRadius: 0.29,
        pos: [(mA / mAB) * rPeri, 0, 0],
        vel: [0, 0, (mA / mAB) * vPeri],
      },
      {
        id: "star-c",
        kind: "star",
        mass: mP,
        luminosity: 0.04,
        tempK: 3042,
        visualRadius: 0.19,
        pos: [0, 1.35, rP],
        vel: [-vP * 0.96, -0.05, 0],
      },
      {
        // Proxima b / C1-inspired circumprimary test planet around Alpha Cen A
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 290,
        visualRadius: 0.11,
        pos: [-(mB / mAB) * rPeri - 0.34, 0.05, 0],
        vel: [0, 0.03, -(mB / mAB) * vPeri - Math.sqrt(mA / 0.34)],
      },
    ];
  } else {
    // 'chaotic' — Dramatic 3D non-hierarchical bound triple (Trisolaris archetype)
    // Produces genuine chaotic scrambles, close flybys, and stark Stable/Chaotic Era shifts.
    bodies = [
      {
        id: "star-a",
        kind: "star",
        mass: 1.05,
        luminosity: 1.5,
        tempK: 5900,
        visualRadius: 0.34,
        pos: [-1.15, 0.22, -0.15],
        vel: [0.12, -0.08, 0.58],
      },
      {
        id: "star-b",
        kind: "star",
        mass: 0.95,
        luminosity: 0.72,
        tempK: 4250,
        visualRadius: 0.28,
        pos: [1.08, -0.18, 0.22],
        vel: [-0.28, 0.16, -0.78],
      },
      {
        id: "star-c",
        kind: "star",
        mass: 1.0,
        luminosity: 2.3,
        tempK: 8200,
        visualRadius: 0.31,
        pos: [0.08, -0.05, 1.32],
        vel: [0.18, -0.07, 0.2],
      },
      {
        id: "planet",
        kind: "planet",
        mass: 0,
        luminosity: 0,
        tempK: 280,
        visualRadius: 0.13,
        pos: [2.55, 0.32, -0.9],
        vel: [0.22, -0.08, 0.94],
      },
    ];
  }

  if (perturbationVx !== 0) {
    bodies[0].vel[0] += perturbationVx;
  }
  return recenterMassiveBarycenter(bodies);
}

function computeAccelerations(
  pos: Float64Array,
  masses: Float64Array,
  acc: Float64Array,
): void {
  const n = masses.length;
  acc.fill(0);
  for (let i = 0; i < n; i++) {
    const ix = 3 * i;
    const xi = pos[ix];
    const yi = pos[ix + 1];
    const zi = pos[ix + 2];
    const mi = masses[i];
    for (let j = i + 1; j < n; j++) {
      const jx = 3 * j;
      const dx = pos[jx] - xi;
      const dy = pos[jx + 1] - yi;
      const dz = pos[jx + 2] - zi;
      const r2 = dx * dx + dy * dy + dz * dz + SOFTENING_SQ;
      const invR3 = 1 / (r2 * Math.sqrt(r2));
      const mj = masses[j];
      if (mj > 0) {
        const s = mj * invR3;
        acc[ix] += dx * s;
        acc[ix + 1] += dy * s;
        acc[ix + 2] += dz * s;
      }
      if (mi > 0) {
        const s = mi * invR3;
        acc[jx] -= dx * s;
        acc[jx + 1] -= dy * s;
        acc[jx + 2] -= dz * s;
      }
    }
  }
}

export function stepBodies3D(
  bodies: Body3D[],
  dt: number,
  integrator: IntegratorId = "yoshida4",
  substeps = 4,
): void {
  const n = bodies.length;
  const masses = new Float64Array(n);
  const pos = new Float64Array(3 * n);
  const vel = new Float64Array(3 * n);
  const acc = new Float64Array(3 * n);

  for (let i = 0; i < n; i++) {
    masses[i] = bodies[i].mass;
    pos[3 * i] = bodies[i].pos[0];
    pos[3 * i + 1] = bodies[i].pos[1];
    pos[3 * i + 2] = bodies[i].pos[2];
    vel[3 * i] = bodies[i].vel[0];
    vel[3 * i + 1] = bodies[i].vel[1];
    vel[3 * i + 2] = bodies[i].vel[2];
  }

  let adaptiveSubsteps = substeps;
  if (integrator === "yoshida4") {
    let minR2 = Infinity;
    for (let i = 0; i < n; i++) {
      if (masses[i] <= 0) continue;
      for (let j = i + 1; j < n; j++) {
        if (masses[j] <= 0) continue;
        const dx = pos[3 * j] - pos[3 * i];
        const dy = pos[3 * j + 1] - pos[3 * i + 1];
        const dz = pos[3 * j + 2] - pos[3 * i + 2];
        minR2 = Math.min(minR2, dx * dx + dy * dy + dz * dz);
      }
    }
    if (minR2 < 0.36) {
      const boost = Math.ceil(0.36 / Math.max(0.01, minR2));
      adaptiveSubsteps = Math.min(64, Math.max(substeps, substeps * boost));
    }
  }

  const h = dt / adaptiveSubsteps;

  if (integrator === "yoshida4") {
    for (let s = 0; s < adaptiveSubsteps; s++) {
      for (let k = 0; k < 3; k++) {
        const ch = YOSHIDA_C[k] * h;
        for (let i = 0; i < 3 * n; i++) pos[i] += ch * vel[i];
        computeAccelerations(pos, masses, acc);
        const dh = YOSHIDA_D[k] * h;
        for (let i = 0; i < 3 * n; i++) vel[i] += dh * acc[i];
      }
      const chLast = YOSHIDA_C[3] * h;
      for (let i = 0; i < 3 * n; i++) pos[i] += chLast * vel[i];
    }
  } else {
    // Classical non-symplectic RK4 (intentionally available for L3 drift comparison)
    const pTmp = new Float64Array(3 * n);
    const k1p = new Float64Array(3 * n);
    const k1v = new Float64Array(3 * n);
    const k2p = new Float64Array(3 * n);
    const k2v = new Float64Array(3 * n);
    const k3p = new Float64Array(3 * n);
    const k3v = new Float64Array(3 * n);
    const k4p = new Float64Array(3 * n);
    const k4v = new Float64Array(3 * n);

    for (let s = 0; s < substeps; s++) {
      k1p.set(vel);
      computeAccelerations(pos, masses, k1v);

      for (let i = 0; i < 3 * n; i++) {
        pTmp[i] = pos[i] + 0.5 * h * k1p[i];
        k2p[i] = vel[i] + 0.5 * h * k1v[i];
      }
      computeAccelerations(pTmp, masses, k2v);

      for (let i = 0; i < 3 * n; i++) {
        pTmp[i] = pos[i] + 0.5 * h * k2p[i];
        k3p[i] = vel[i] + 0.5 * h * k2v[i];
      }
      computeAccelerations(pTmp, masses, k3v);

      for (let i = 0; i < 3 * n; i++) {
        pTmp[i] = pos[i] + h * k3p[i];
        k4p[i] = vel[i] + h * k3v[i];
      }
      computeAccelerations(pTmp, masses, k4v);

      for (let i = 0; i < 3 * n; i++) {
        pos[i] += (h / 6) * (k1p[i] + 2 * k2p[i] + 2 * k3p[i] + k4p[i]);
        vel[i] += (h / 6) * (k1v[i] + 2 * k2v[i] + 2 * k3v[i] + k4v[i]);
      }
    }
  }

  for (let i = 0; i < n; i++) {
    bodies[i].pos[0] = pos[3 * i];
    bodies[i].pos[1] = pos[3 * i + 1];
    bodies[i].pos[2] = pos[3 * i + 2];
    bodies[i].vel[0] = vel[3 * i];
    bodies[i].vel[1] = vel[3 * i + 1];
    bodies[i].vel[2] = vel[3 * i + 2];
  }
}

export function diagnostics3D(bodies: readonly Body3D[]): Diagnostics3D {
  let energy = 0;
  let px = 0,
    py = 0,
    pz = 0;
  let lx = 0,
    ly = 0,
    lz = 0;
  let minSep = Infinity;

  const massive = bodies.filter((b) => b.mass > 0);
  for (let i = 0; i < massive.length; i++) {
    const a = massive[i];
    const v2 = a.vel[0] ** 2 + a.vel[1] ** 2 + a.vel[2] ** 2;
    energy += 0.5 * a.mass * v2;
    px += a.mass * a.vel[0];
    py += a.mass * a.vel[1];
    pz += a.mass * a.vel[2];
    lx += a.mass * (a.pos[1] * a.vel[2] - a.pos[2] * a.vel[1]);
    ly += a.mass * (a.pos[2] * a.vel[0] - a.pos[0] * a.vel[2]);
    lz += a.mass * (a.pos[0] * a.vel[1] - a.pos[1] * a.vel[0]);

    for (let j = i + 1; j < massive.length; j++) {
      const b = massive[j];
      const dx = b.pos[0] - a.pos[0];
      const dy = b.pos[1] - a.pos[1];
      const dz = b.pos[2] - a.pos[2];
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz + SOFTENING_SQ);
      minSep = Math.min(minSep, Math.hypot(dx, dy, dz));
      energy -= (a.mass * b.mass) / r;
    }
  }

  return {
    energy,
    angularMomentum: Math.hypot(lx, ly, lz),
    linearMomentum: Math.hypot(px, py, pz),
    minStarSeparation: minSep,
  };
}

export function rmsSeparation3D(
  a: readonly Body3D[],
  b: readonly Body3D[],
): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i].mass <= 0) continue;
    const dx = a[i].pos[0] - b[i].pos[0];
    const dy = a[i].pos[1] - b[i].pos[1];
    const dz = a[i].pos[2] - b[i].pos[2];
    sum += dx * dx + dy * dy + dz * dz;
    count++;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

/**
 * Compute the sky view and radiative equilibrium climate from the surface of the test planet.
 * Flux is calibrated so a Sun-like star (L = 1) at d = 2.6 model units delivers 1.0 S_earth.
 */
export function computeSurfaceSky(
  bodies: readonly Body3D[],
  simTime: number,
  albedo = 0.3,
): SurfaceSkyState {
  const planet = bodies.find((b) => b.kind === "planet") ?? bodies[bodies.length - 1];
  const stars = bodies.filter((b) => b.kind === "star");
  const spinRad = simTime * 1.15; // planetary day-night rotation
  const cosS = Math.cos(spinRad);
  const sinS = Math.sin(spinRad);
  const fluxScale = 6.76; // 2.6^2 calibration so typical stable distance ~ 1 S_earth

  let totalFlux = 0;
  const starViews: SkyStarView[] = stars.map((s) => {
    const dx = s.pos[0] - planet.pos[0];
    const dy = s.pos[1] - planet.pos[1];
    const dz = s.pos[2] - planet.pos[2];
    const dist = Math.max(0.18, Math.hypot(dx, dy, dz));
    // Transform into observer's local tangent frame (zenith rotates with planet spin in XZ plane)
    const zenithX = cosS;
    const zenithY = 0.25;
    const zenithZ = sinS;
    const zLen = Math.hypot(zenithX, zenithY, zenithZ);
    const zx = zenithX / zLen,
      zy = zenithY / zLen,
      zz = zenithZ / zLen;
    // East vector = (-sinS, 0, cosS), North = cross(zenith, east)
    const ex = -sinS,
      ey = 0,
      ez = cosS;
    const nx = zy * ez - zz * ey;
    const ny = zz * ex - zx * ez;
    const nz = zx * ey - zy * ex;

    const ux = dx / dist,
      uy = dy / dist,
      uz = dz / dist;
    const up = Math.max(-1, Math.min(1, ux * zx + uy * zy + uz * zz));
    const east = ux * ex + uy * ey + uz * ez;
    const north = ux * nx + uy * ny + uz * nz;

    const altitudeDeg = (Math.asin(up) * 180) / Math.PI;
    const azimuthDeg = (((Math.atan2(east, north) * 180) / Math.PI) + 360) % 360;
    const angularRadiusDeg = Math.min(
      34,
      (Math.atan2(s.visualRadius * 0.45, dist) * 180) / Math.PI,
    );
    const flux = (s.luminosity * fluxScale) / (dist * dist);
    totalFlux += flux;

    return {
      id: s.id,
      tempK: s.tempK,
      altitudeDeg,
      azimuthDeg,
      distance: dist,
      angularRadiusDeg,
      flux,
    };
  });

  // Stefan-Boltzmann planetary equilibrium temperature: T_eq = 278.5 * ((1 - A) / 0.7)^0.25 * F^0.25
  const teq =
    278.5 *
    Math.pow((1 - albedo) / 0.7, 0.25) *
    Math.pow(Math.max(0.002, totalFlux), 0.25);

  const era: PlanetaryEra =
    teq < 215 ? "frozen" : teq > 340 ? "scorching" : "stable";

  return {
    stars: starViews,
    totalFluxSolar: totalFlux,
    equilibriumTempK: teq,
    era,
    planetSpinDeg: (((spinRad * 180) / Math.PI) % 360 + 360) % 360,
  };
}

/**
 * Deterministic PRNG (Mulberry32) so Stone-Leigh ensemble statistics are reproducible in tests & UI.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Run a fast statistical ensemble of non-hierarchical bound 3-body decays to compare
 * empirical surviving-binary eccentricity distribution against the ergodic thermal law
 * f(e) = 2e (Stone & Leigh, Nature 2019; Kol 2021; Ginat & Perets 2024).
 */
export function runStoneLeighEnsemble(
  runs = 160,
  seed = 20261214,
): StoneLeighEnsembleResult {
  const rand = mulberry32(seed);
  const eccentricities: number[] = [];
  const escapeTimes: number[] = [];

  for (let r = 0; r < runs; r++) {
    // Bound equal-mass compact non-hierarchical 3D triple (virial ratio Q ~ 0.2)
    const bodies: Body3D[] = [0, 1, 2].map((i) => ({
      id: `s${i}`,
      kind: "star",
      mass: 1,
      luminosity: 1,
      tempK: 5800,
      visualRadius: 0.2,
      pos: [
        (rand() - 0.5) * 1.4,
        (rand() - 0.5) * 1.4,
        (rand() - 0.5) * 1.4,
      ],
      vel: [
        (rand() - 0.5) * 0.45,
        (rand() - 0.5) * 0.45,
        (rand() - 0.5) * 0.45,
      ],
    }));
    recenterMassiveBarycenter(bodies);

    // Ensure strongly bound initial triple
    const initDiag = diagnostics3D(bodies);
    if (initDiag.energy >= -0.5) continue;

    let t = 0;
    const maxT = 75;
    const dt = 0.04;
    let escaped = false;

    while (t < maxT) {
      stepBodies3D(bodies, dt, "yoshida4", 2);
      t += dt;

      // Check if one star is far from the other two and unbound (r > 5.0, v_r > 0, E_single > 0)
      for (let k = 0; k < 3; k++) {
        const esc = bodies[k];
        const i1 = (k + 1) % 3;
        const i2 = (k + 2) % 3;
        const b1 = bodies[i1];
        const b2 = bodies[i2];
        const cmx = 0.5 * (b1.pos[0] + b2.pos[0]);
        const cmy = 0.5 * (b1.pos[1] + b2.pos[1]);
        const cmz = 0.5 * (b1.pos[2] + b2.pos[2]);
        const rx = esc.pos[0] - cmx;
        const ry = esc.pos[1] - cmy;
        const rz = esc.pos[2] - cmz;
        const rDist = Math.hypot(rx, ry, rz);
        if (rDist < 5.0) continue;

        const cmvx = 0.5 * (b1.vel[0] + b2.vel[0]);
        const cmvy = 0.5 * (b1.vel[1] + b2.vel[1]);
        const cmvz = 0.5 * (b1.vel[2] + b2.vel[2]);
        const rvx = esc.vel[0] - cmvx;
        const rvy = esc.vel[1] - cmvy;
        const rvz = esc.vel[2] - cmvz;
        const rDotV = rx * rvx + ry * rvy + rz * rvz;
        if (rDotV <= 0) continue;

        // Relative specific energy of escaper wrt binary CM (mu = m1+m2+m3 = 3)
        const eEsc = 0.5 * (rvx * rvx + rvy * rvy + rvz * rvz) - 3 / rDist;
        if (eEsc > 0) {
          // Compute surviving binary eccentricity via Laplace-Runge-Lenz vector
          const bx = b2.pos[0] - b1.pos[0];
          const by = b2.pos[1] - b1.pos[1];
          const bz = b2.pos[2] - b1.pos[2];
          const bvx = b2.vel[0] - b1.vel[0];
          const bvy = b2.vel[1] - b1.vel[1];
          const bvz = b2.vel[2] - b1.vel[2];
          const rBin = Math.hypot(bx, by, bz);
          const muBin = 2; // m1 + m2 = 2
          const eBin = 0.5 * (bvx * bvx + bvy * bvy + bvz * bvz) - muBin / rBin;
          if (eBin < 0) {
            const hx = by * bvz - bz * bvy;
            const hy = bz * bvx - bx * bvz;
            const hz = bx * bvy - by * bvx;
            const h2 = hx * hx + hy * hy + hz * hz;
            const e2 = Math.max(0, 1 + (2 * eBin * h2) / (muBin * muBin));
            const ecc = Math.min(0.999, Math.sqrt(e2));
            eccentricities.push(ecc);
            escapeTimes.push(t);
            escaped = true;
          }
          break;
        }
      }
      if (escaped) break;
    }
  }

  const binCount = 10;
  const counts = new Array<number>(binCount).fill(0);
  for (const e of eccentricities) {
    const idx = Math.min(binCount - 1, Math.floor(e * binCount));
    counts[idx]++;
  }
  const nEsc = eccentricities.length;
  const bins = counts.map((c, idx) => {
    const center = (idx + 0.5) / binCount;
    return {
      center,
      empiricalDensity: nEsc > 0 ? (c / nEsc) * binCount : 0,
      thermalDensity: 2 * center,
    };
  });

  const meanEcc =
    nEsc > 0 ? eccentricities.reduce((s, v) => s + v, 0) / nEsc : 0;
  escapeTimes.sort((a, b) => a - b);
  const medianEscapeTime =
    escapeTimes.length > 0
      ? escapeTimes[Math.floor(escapeTimes.length / 2)]
      : 0;

  return {
    totalRuns: runs,
    escapedRuns: nEsc,
    meanEccentricity: meanEcc,
    theoreticalMean: 2 / 3,
    bins,
    medianEscapeTime,
  };
}
