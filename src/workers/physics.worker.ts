/**
 * Dedicated Web Worker for 3D gravitational N-body simulation, twin ghost divergence,
 * Poincaré section recording, and Stone-Leigh statistical decay ensembles.
 * Keeps the main UI & 60fps Three.js render thread completely unobstructed.
 */

import {
  cloneBodies,
  computeSurfaceSky,
  createTriplePreset,
  diagnostics3D,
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
      preset: TriplePresetId;
      integrator: IntegratorId;
      perturbationVx: number;
    }
  | { type: "setIntegrator"; integrator: IntegratorId }
  | { type: "step"; dt: number; substeps?: number }
  | { type: "kick"; bodyIndex: number; dv: [number, number, number] }
  | { type: "runEnsemble"; runs: number; seed?: number };

export type WorkerEvent =
  | {
      type: "state";
      time: number;
      bodies: Body3D[];
      ghostBodies: Body3D[] | null;
      diagnostics: Diagnostics3D;
      initialEnergy: number;
      initialAngularMomentum: number;
      energyDrift: number;
      angularDrift: number;
      twinRms: number;
      lyapunovEst: number;
      sky: SurfaceSkyState;
      poincare: PoincarePoint | null;
    }
  | {
      type: "ensemble";
      result: StoneLeighEnsembleResult;
    };

let bodies: Body3D[] = createTriplePreset("chaotic", 0);
let ghostBodies: Body3D[] | null = null;
let integrator: IntegratorId = "yoshida4";
let simTime = 0;
let initialEnergy = diagnostics3D(bodies).energy;
let initialL = diagnostics3D(bodies).angularMomentum;
let initialDelta = 0;
let prevZ0 = bodies[0].pos[2];

function emitState(poincare: PoincarePoint | null = null): void {
  const diag = diagnostics3D(bodies);
  const energyDrift =
    (diag.energy - initialEnergy) / Math.max(1e-12, Math.abs(initialEnergy));
  const angularDrift =
    (diag.angularMomentum - initialL) / Math.max(1e-12, Math.abs(initialL));
  const twinRms = ghostBodies ? rmsSeparation3D(bodies, ghostBodies) : 0;
  const lyapunovEst =
    ghostBodies && simTime > 0.25 && initialDelta > 0 && twinRms > 1e-12
      ? Math.log(twinRms / initialDelta) / simTime
      : 0;

  const msg: WorkerEvent = {
    type: "state",
    time: simTime,
    bodies: cloneBodies(bodies),
    ghostBodies: ghostBodies ? cloneBodies(ghostBodies) : null,
    diagnostics: diag,
    initialEnergy,
    initialAngularMomentum: initialL,
    energyDrift,
    angularDrift,
    twinRms,
    lyapunovEst,
    sky: computeSurfaceSky(bodies, simTime),
    poincare,
  };
  self.postMessage(msg);
}

self.onmessage = (event: MessageEvent<WorkerCommand>) => {
  const cmd = event.data;
  if (cmd.type === "init") {
    integrator = cmd.integrator;
    bodies = createTriplePreset(cmd.preset, 0);
    initialDelta = Math.abs(cmd.perturbationVx);
    ghostBodies =
      initialDelta > 0 ? createTriplePreset(cmd.preset, cmd.perturbationVx) : null;
    simTime = 0;
    const d = diagnostics3D(bodies);
    initialEnergy = d.energy;
    initialL = d.angularMomentum;
    prevZ0 = bodies[0].pos[2];
    emitState(null);
    return;
  }

  if (cmd.type === "setIntegrator") {
    integrator = cmd.integrator;
    return;
  }

  if (cmd.type === "kick") {
    const target = bodies[cmd.bodyIndex];
    if (target) {
      target.vel[0] += cmd.dv[0];
      target.vel[1] += cmd.dv[1];
      target.vel[2] += cmd.dv[2];
      const d = diagnostics3D(bodies);
      initialEnergy = d.energy;
      initialL = d.angularMomentum;
      emitState(null);
    }
    return;
  }

  if (cmd.type === "step") {
    const dt = Math.max(0.001, Math.min(0.08, cmd.dt));
    const substeps = cmd.substeps ?? (integrator === "rk4" ? 1 : 4);
    stepBodies3D(bodies, dt, integrator, substeps);
    if (ghostBodies) {
      stepBodies3D(ghostBodies, dt, integrator, substeps);
    }
    simTime += dt;

    let poincare: PoincarePoint | null = null;
    const zNow = bodies[0].pos[2];
    if (prevZ0 < 0 && zNow >= 0 && bodies[0].vel[2] > 0) {
      poincare = {
        x: bodies[0].pos[0],
        vx: bodies[0].vel[0],
        time: simTime,
      };
    }
    prevZ0 = zNow;
    emitState(poincare);
    return;
  }

  if (cmd.type === "runEnsemble") {
    const result = runStoneLeighEnsemble(cmd.runs, cmd.seed);
    const msg: WorkerEvent = { type: "ensemble", result };
    self.postMessage(msg);
  }
};
