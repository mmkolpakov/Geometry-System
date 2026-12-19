import { useEffect, useRef } from "react";
import { useObservatoryStore } from "../state/observatoryStore";
import type { WorkerCommand, WorkerEvent } from "../workers/physics.worker";
import {
  runStoneLeighEnsemble,
  TRISOLARIS_STEP_DT,
  TRISOLARIS_STEP_INTERVAL_MS,
} from "../domain/nbody3d";

export interface PhysicsController {
  reset: () => void;
  kickStar: () => void;
  runEnsemble: () => void;
}

export function usePhysicsWorker(): PhysicsController {
  const workerRef = useRef<Worker | null>(null);
  const ensembleWorkerRef = useRef<Worker | null>(null);
  const epochRef = useRef<number>(1);
  const inFlightRef = useRef<boolean>(false);

  const act = useObservatoryStore((s) => s.act);
  const triplePreset = useObservatoryStore((s) => s.triplePreset);
  const integrator = useObservatoryStore((s) => s.integrator);
  const perturbationVx = useObservatoryStore((s) => s.perturbationVx);

  const ensureWorker = (): Worker | null => {
    if (workerRef.current) return workerRef.current;
    try {
      const worker = new Worker(
        new URL("../workers/physics.worker.ts", import.meta.url),
        { type: "module" },
      );
      worker.onmessage = (event: MessageEvent<WorkerEvent>) => {
        const msg = event.data;
        if (msg.type === "state") {
          if (msg.epoch !== epochRef.current) return;
          inFlightRef.current = false;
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
            msg.shapePoint,
            msg.time === 0,
          );
        } else if (msg.type === "ensemble") {
          useObservatoryStore.setState({
            ensembleResult: msg.result,
            ensembleRunning: false,
          });
        }
      };
      worker.onerror = (err) => {
        inFlightRef.current = false;
        console.warn("[Ephemeris] Physics worker error:", err.message || err);
      };
      workerRef.current = worker;
      return worker;
    } catch (err) {
      console.warn("[Ephemeris] Failed to initialize physics worker:", err);
      workerRef.current = null;
      return null;
    }
  };

  const sendInit = () => {
    const w = workerRef.current;
    if (!w) return;
    const s = useObservatoryStore.getState();
    const nextEpoch = ++epochRef.current;
    inFlightRef.current = false;
    w.postMessage({
      type: "init",
      epoch: nextEpoch,
      preset: s.triplePreset,
      integrator: s.integrator,
      perturbationVx: s.perturbationVx,
    } satisfies WorkerCommand);
    if (s.act === "surface-sky") {
      w.postMessage({
        type: "step",
        epoch: nextEpoch,
        dt: 0,
        needSky: true,
      } satisfies WorkerCommand);
    }
  };

  useEffect(() => {
    // Lazy-spawn simulation worker only when viewing 3-body / surface scenes
    if (act !== "three-suns" && act !== "surface-sky") {
      return;
    }
    const wasNull = !workerRef.current;
    const w = ensureWorker();
    if (w && wasNull) {
      sendInit();
    } else if (w && act === "surface-sky") {
      // Immediately evaluate surface sky when switching from three-suns even while paused
      w.postMessage({
        type: "step",
        epoch: epochRef.current,
        dt: 0,
        needSky: true,
      } satisfies WorkerCommand);
    }

    // Backpressure-gated step driver (never queues unbounded step bursts or steps while tab is hidden)
    const timer = window.setInterval(() => {
      if (document.hidden || inFlightRef.current || !workerRef.current) return;
      const st = useObservatoryStore.getState();
      if (
        (st.act === "three-suns" || st.act === "surface-sky") &&
        st.triplePlaying
      ) {
        inFlightRef.current = true;
        workerRef.current.postMessage({
          type: "step",
          epoch: epochRef.current,
          dt: TRISOLARIS_STEP_DT * st.tripleSpeed,
          needSky: st.act === "surface-sky",
        } satisfies WorkerCommand);
      }
    }, TRISOLARIS_STEP_INTERVAL_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [act]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      ensembleWorkerRef.current?.terminate();
      ensembleWorkerRef.current = null;
    };
  }, []);

  const prevInitParamsRef = useRef<{ preset: string; vx: number } | null>(null);
  // Re-init whenever preset or perturbation changes while worker is active (skip initial mount duplicate)
  useEffect(() => {
    const prev = prevInitParamsRef.current;
    prevInitParamsRef.current = { preset: triplePreset, vx: perturbationVx };
    if (!prev || (prev.preset === triplePreset && prev.vx === perturbationVx)) return;
    if (workerRef.current) sendInit();
  }, [triplePreset, perturbationVx]);

  // Live integrator toggle (Yoshida-4 <-> RK4) without resetting orbit
  useEffect(() => {
    workerRef.current?.postMessage({
      type: "setIntegrator",
      epoch: epochRef.current,
      integrator,
    } satisfies WorkerCommand);
  }, [integrator]);

  return {
    reset: () => {
      ensureWorker();
      sendInit();
    },
    kickStar: () => {
      ensureWorker()?.postMessage({
        type: "kick",
        epoch: epochRef.current,
        bodyIndex: 0,
        dv: [0.06, -0.03, 0.04],
      } satisfies WorkerCommand);
    },
    runEnsemble: () => {
      useObservatoryStore.setState({ ensembleRunning: true });
      // Spawn dedicated ephemeral worker so live 3D N-body stepping is never blocked!
      try {
        ensembleWorkerRef.current?.terminate();
        const ew = new Worker(
          new URL("../workers/physics.worker.ts", import.meta.url),
          { type: "module" },
        );
        ensembleWorkerRef.current = ew;
        ew.onmessage = (event: MessageEvent<WorkerEvent>) => {
          if (event.data.type === "ensemble") {
            useObservatoryStore.setState({
              ensembleResult: event.data.result,
              ensembleRunning: false,
            });
            ew.terminate();
            if (ensembleWorkerRef.current === ew) ensembleWorkerRef.current = null;
          }
        };
        ew.onerror = (err) => {
          console.warn("[Ephemeris] Ensemble worker error, falling back to main thread:", err.message || err);
          ew.terminate();
          if (ensembleWorkerRef.current === ew) ensembleWorkerRef.current = null;
          const res = runStoneLeighEnsemble(160, 20261214);
          useObservatoryStore.setState({ ensembleResult: res, ensembleRunning: false });
        };
        ew.postMessage({
          type: "runEnsemble",
          runs: 160,
          seed: 20261214,
        } satisfies WorkerCommand);
      } catch (err) {
        console.warn("[Ephemeris] Falling back to inline ensemble:", err);
        const res = runStoneLeighEnsemble(160, 20261214);
        useObservatoryStore.setState({
          ensembleResult: res,
          ensembleRunning: false,
        });
      }
    },
  };
}
