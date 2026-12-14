import { useEffect, useRef } from "react";
import { useObservatoryStore } from "../state/observatoryStore";
import type { WorkerCommand, WorkerEvent } from "../workers/physics.worker";
import { runStoneLeighEnsemble } from "../domain/nbody3d";

export interface PhysicsController {
  reset: () => void;
  kickStar: () => void;
  runEnsemble: () => void;
}

export function usePhysicsWorker(): PhysicsController {
  const workerRef = useRef<Worker | null>(null);
  const triplePreset = useObservatoryStore((s) => s.triplePreset);
  const integrator = useObservatoryStore((s) => s.integrator);
  const perturbationVx = useObservatoryStore((s) => s.perturbationVx);

  const post = (cmd: WorkerCommand) => {
    workerRef.current?.postMessage(cmd);
  };

  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(
        new URL("../workers/physics.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = (event: MessageEvent<WorkerEvent>) => {
        const msg = event.data;
        if (msg.type === "state") {
          useObservatoryStore.getState().pushSimState(
            {
              time: msg.time,
              bodies: msg.bodies,
              ghostBodies: msg.ghostBodies,
              diagnostics: msg.diagnostics,
              initialEnergy: msg.initialEnergy,
              energyDrift: msg.energyDrift,
              angularDrift: msg.angularDrift,
              twinRms: msg.twinRms,
              lyapunovEst: msg.lyapunovEst,
              sky: msg.sky,
            },
            msg.poincare,
            msg.time === 0,
          );
        } else if (msg.type === "ensemble") {
          useObservatoryStore.setState({
            ensembleResult: msg.result,
            ensembleRunning: false,
          });
        }
      };
      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }

    const s = useObservatoryStore.getState();
    worker?.postMessage({
      type: "init",
      preset: s.triplePreset,
      integrator: s.integrator,
      perturbationVx: s.perturbationVx,
    } satisfies WorkerCommand);

    // Fixed-cadence step driver when viewing Act 2 (Three Suns) or Act 3 (Surface Sky)
    const timer = window.setInterval(() => {
      const st = useObservatoryStore.getState();
      if (
        (st.act === "three-suns" || st.act === "surface-sky") &&
        st.triplePlaying
      ) {
        worker?.postMessage({
          type: "step",
          dt: 0.022 * st.tripleSpeed,
          substeps: st.integrator === "rk4" ? 1 : 4,
        } satisfies WorkerCommand);
      }
    }, 24);

    return () => {
      window.clearInterval(timer);
      worker?.terminate();
      workerRef.current = null;
    };
  }, []);

  // Re-initialize when preset or perturbation changes
  useEffect(() => {
    post({
      type: "init",
      preset: triplePreset,
      integrator,
      perturbationVx,
    });
  }, [triplePreset, perturbationVx]);

  // Live integrator toggle (Yoshida-4 <-> RK4) without resetting orbit!
  useEffect(() => {
    post({ type: "setIntegrator", integrator });
  }, [integrator]);

  return {
    reset: () => {
      const s = useObservatoryStore.getState();
      post({
        type: "init",
        preset: s.triplePreset,
        integrator: s.integrator,
        perturbationVx: s.perturbationVx,
      });
    },
    kickStar: () => {
      post({
        type: "kick",
        bodyIndex: 0,
        dv: [0.08, -0.04, 0.05],
      });
    },
    runEnsemble: () => {
      useObservatoryStore.setState({ ensembleRunning: true });
      if (workerRef.current) {
        post({ type: "runEnsemble", runs: 160, seed: 20261214 });
      } else {
        const res = runStoneLeighEnsemble(160, 20261214);
        useObservatoryStore.setState({
          ensembleResult: res,
          ensembleRunning: false,
        });
      }
    },
  };
}
