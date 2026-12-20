/**
 * Dedicated Web Worker for 3D gravitational N-body simulation, Benettin 6N Lyapunov
 * renormalization, interpolated Poincaré section recording, and Stone-Leigh ensembles.
 * Keeps the main UI & 60fps Three.js render thread unobstructed and race-free via monotonic epochs.
 */

import {
  cloneBodies,
  computeMontgomeryShapePoint,
  computeSurfaceSky,
  createTriplePreset,
  diagnostics3D,
  phaseSpaceDistance3D,
  presetModelAuPerUnit,
  presetSofteningSq,
  rmsSeparation3D,
  runStoneLeighEnsemble,
  stepBodies3D,
  type Body3D,
  type Diagnostics3D,
  type IntegratorId,
  type PoincarePoint,
  type StoneLeighEnsembleResult,
  type SurfaceSkyState,
  type TriplePresetId,
} from "../domain/nbody3d";

export type WorkerCommand =
  | {
      type: "init";
      epoch: number;
      preset: TriplePresetId;
      integrator: IntegratorId;
      perturbationVx: number;
      customBodies?: Body3D[] | undefined;
      customAuPerUnit?: number | undefined;
      customAlbedo?: number | undefined;
      customSofteningSq?: number | undefined;
    }
  | { type: "setIntegrator"; epoch: number; integrator: IntegratorId }
  | { type: "step"; epoch: number; dt: number; substeps?: number; needSky?: boolean }
  | { type: "kick"; epoch: number; bodyIndex: number; dv: [number, number, number] }
  | { type: "runEnsemble"; runs: number; seed?: number };

export type WorkerEvent =
  | {
      type: "state";
      epoch: number;
      time: number;
      bodies: Body3D[];
      ghostBodies: Body3D[] | null;
      diagnostics: Diagnostics3D;
      initialEnergy: number;
      energyDrift: number;
      angularDrift: number;
      twinRms: number;
      lyapunovEst: number;
      sky: SurfaceSkyState;
      shapePoint: [number, number, number];
      poincare: PoincarePoint | null;
    }
  | {
      type: "ensemble";
      result: StoneLeighEnsembleResult;
    };

let currentEpoch = 0;
let currentPreset: TriplePresetId = "chaotic";
let softeningSq = presetSofteningSq(currentPreset);
let auPerUnit = presetModelAuPerUnit(currentPreset);
let surfaceAlbedo = 0.3;
let bodies: Body3D[] = [];
let ghostBodies: Body3D[] | null = null;
let tangentBodies: Body3D[] | null = null;
let integrator: IntegratorId = "yoshida4";
let simTime = 0;
let initialEnergy = 0;
let initialLVec: [number, number, number] = [0, 0, 0];
let initialCharL = 1e-6;

// Benettin 6N tangent-vector renormalization state for dimensionally valid finite-time Lyapunov exponent
const BENETTIN_DELTA0 = 1e-6;
let benettinLogSum = 0;
let benettinTime = 0;

let prevX0 = 0;
let prevVx0 = 0;
let prevZ0 = 0;
let lastSkyState: SurfaceSkyState | null = null;

function createTangentShadow(base: readonly Body3D[]): Body3D[] {
  const shadow = cloneBodies(base);
  // Apply small dimensionless 6N perturbation with zero net linear momentum
  if (shadow.length >= 2 && shadow[0].mass > 0 && shadow[1].mass > 0) {
    const dv0 = BENETTIN_DELTA0;
    const dv1 = -(shadow[0].mass / shadow[1].mass) * dv0;
    shadow[0].vel[0] += dv0;
    shadow[1].vel[0] += dv1;
    // Normalize exact 6N distance to BENETTIN_DELTA0
    const d = phaseSpaceDistance3D(base, shadow);
    if (d > 0) {
      const scale = BENETTIN_DELTA0 / d;
      for (let i = 0; i < shadow.length; i++) {
        if (shadow[i].mass <= 0) continue;
        for (let k = 0; k < 3; k++) {
          shadow[i].pos[k] = base[i].pos[k] + (shadow[i].pos[k] - base[i].pos[k]) * scale;
          shadow[i].vel[k] = base[i].vel[k] + (shadow[i].vel[k] - base[i].vel[k]) * scale;
        }
      }
    }
  }
  return shadow;
}

function renormalizeTangent(): void {
  if (!tangentBodies) return;
  const dist = phaseSpaceDistance3D(bodies, tangentBodies);
  if (dist <= 1e-18 || !Number.isFinite(dist)) return;
  // Renormalize whenever tangent stretches beyond 10*delta0 or shrinks below 0.1*delta0
  if (dist > BENETTIN_DELTA0 * 10 || dist < BENETTIN_DELTA0 * 0.1) {
    benettinLogSum += Math.log(dist / BENETTIN_DELTA0);
    const scale = BENETTIN_DELTA0 / dist;
    for (let i = 0; i < tangentBodies.length; i++) {
      if (tangentBodies[i].mass <= 0) continue;
      for (let k = 0; k < 3; k++) {
        tangentBodies[i].pos[k] =
          bodies[i].pos[k] + (tangentBodies[i].pos[k] - bodies[i].pos[k]) * scale;
        tangentBodies[i].vel[k] =
          bodies[i].vel[k] + (tangentBodies[i].vel[k] - bodies[i].vel[k]) * scale;
      }
    }
  }
}

function currentLyapunov(): number {
  if (!tangentBodies || benettinTime < 0.25) return 0;
  const dist = phaseSpaceDistance3D(bodies, tangentBodies);
  const residual = dist > 1e-18 ? Math.log(dist / BENETTIN_DELTA0) : 0;
  return (benettinLogSum + residual) / benettinTime;
}

function emitState(poincare: PoincarePoint | null = null, needSky = true): void {
  const diag = diagnostics3D(bodies, softeningSq);
  const energyDrift =
    (diag.energy - initialEnergy) / Math.max(1e-12, Math.abs(initialEnergy));
  const dlx = diag.angularMomentumVec[0] - initialLVec[0];
  const dly = diag.angularMomentumVec[1] - initialLVec[1];
  const dlz = diag.angularMomentumVec[2] - initialLVec[2];
  const lScale = Math.max(initialCharL, Math.hypot(...initialLVec), 1e-6);
  const angularDrift = Math.hypot(dlx, dly, dlz) / lScale;

  const twinRms = ghostBodies ? rmsSeparation3D(bodies, ghostBodies) : 0;
  const lyapunovEst = currentLyapunov();
  if (needSky || !lastSkyState) {
    lastSkyState = computeSurfaceSky(bodies, simTime, surfaceAlbedo, auPerUnit);
  }

  const msg: WorkerEvent = {
    type: "state",
    epoch: currentEpoch,
    time: simTime,
    bodies,
    ghostBodies,
    diagnostics: diag,
    initialEnergy,
    energyDrift,
    angularDrift,
    twinRms,
    lyapunovEst,
    sky: lastSkyState,
    shapePoint: computeMontgomeryShapePoint(bodies),
    poincare,
  };
  self.postMessage(msg);
}

self.onmessage = (event: MessageEvent<WorkerCommand>) => {
  const cmd = event.data;

  if (cmd.type === "runEnsemble") {
    const result = runStoneLeighEnsemble(cmd.runs, cmd.seed);
    const msg: WorkerEvent = { type: "ensemble", result };
    self.postMessage(msg);
    return;
  }

  if (cmd.type === "init") {
    currentEpoch = cmd.epoch;
    currentPreset = cmd.preset;
    softeningSq = cmd.customSofteningSq ?? presetSofteningSq(currentPreset);
    auPerUnit = cmd.customAuPerUnit ?? presetModelAuPerUnit(currentPreset);
    surfaceAlbedo = cmd.customAlbedo ?? 0.3;
    integrator = cmd.integrator;
    bodies = cmd.customBodies?.length
      ? cloneBodies(cmd.customBodies)
      : createTriplePreset(cmd.preset, 0);
    if (Math.abs(cmd.perturbationVx) > 0) {
      ghostBodies = cloneBodies(bodies);
      if (ghostBodies.length > 0) ghostBodies[0].vel[0] += cmd.perturbationVx;
    } else {
      ghostBodies = null;
    }
    tangentBodies = createTangentShadow(bodies);
    benettinLogSum = 0;
    benettinTime = 0;
    simTime = 0;
    const d = diagnostics3D(bodies, softeningSq);
    initialEnergy = d.energy;
    initialLVec = d.angularMomentumVec;
    initialCharL = d.charAngularMomentum;
    prevX0 = bodies[0].pos[0];
    prevVx0 = bodies[0].vel[0];
    prevZ0 = bodies[0].pos[2];
    emitState(null);
    return;
  }

  if (cmd.epoch !== currentEpoch) return;

  if (cmd.type === "setIntegrator") {
    integrator = cmd.integrator;
    return;
  }

  if (cmd.type === "kick") {
    const target = bodies[cmd.bodyIndex];
    if (target && target.mass > 0) {
      // Conserve barycentric rest frame: compensate recoil across remaining massive bodies
      let otherMass = 0;
      for (let i = 0; i < bodies.length; i++) {
        if (i !== cmd.bodyIndex && bodies[i].mass > 0) otherMass += bodies[i].mass;
      }
      target.vel[0] += cmd.dv[0];
      target.vel[1] += cmd.dv[1];
      target.vel[2] += cmd.dv[2];
      if (otherMass > 0) {
        const recoil = target.mass / otherMass;
        for (let i = 0; i < bodies.length; i++) {
          if (i !== cmd.bodyIndex && bodies[i].mass > 0) {
            bodies[i].vel[0] -= recoil * cmd.dv[0];
            bodies[i].vel[1] -= recoil * cmd.dv[1];
            bodies[i].vel[2] -= recoil * cmd.dv[2];
          }
        }
      }
      // Reset Lyapunov shadow and baseline diagnostics after external impulse
      tangentBodies = createTangentShadow(bodies);
      benettinLogSum = 0;
      benettinTime = 0;
      const d = diagnostics3D(bodies, softeningSq);
      initialEnergy = d.energy;
      initialLVec = d.angularMomentumVec;
      initialCharL = d.charAngularMomentum;
      emitState(null);
    }
    return;
  }

  if (cmd.type === "step") {
    if (cmd.dt <= 0) {
      emitState(null, cmd.needSky ?? true);
      return;
    }
    const dt = Math.max(0.001, Math.min(0.08, cmd.dt));
    // Equal force-evaluation cost: Yoshida-4 (4 substeps x 3 = 12 evals) vs RK4 (3 substeps x 4 = 12 evals)
    const substeps = cmd.substeps ?? (integrator === "rk4" ? 3 : 4);
    stepBodies3D(bodies, dt, integrator, substeps, softeningSq);
    if (ghostBodies) {
      stepBodies3D(ghostBodies, dt, integrator, substeps, softeningSq);
    }
    if (tangentBodies) {
      stepBodies3D(tangentBodies, dt, integrator, substeps, softeningSq);
      benettinTime += dt;
      renormalizeTangent();
    }
    simTime += dt;

    // Linearly interpolated Poincaré section crossing at z = 0 with vz > 0
    let poincare: PoincarePoint | null = null;
    const xNow = bodies[0].pos[0];
    const vxNow = bodies[0].vel[0];
    const zNow = bodies[0].pos[2];
    if (prevZ0 < 0 && zNow >= 0 && bodies[0].vel[2] > 0) {
      const denom = zNow - prevZ0;
      const alpha = denom > 1e-12 ? -prevZ0 / denom : 1;
      poincare = {
        x: prevX0 + (xNow - prevX0) * alpha,
        vx: prevVx0 + (vxNow - prevVx0) * alpha,
        time: simTime - dt * (1 - alpha),
      };
    }
    prevX0 = xNow;
    prevVx0 = vxNow;
    prevZ0 = zNow;
    emitState(poincare, cmd.needSky ?? true);
  }
};
