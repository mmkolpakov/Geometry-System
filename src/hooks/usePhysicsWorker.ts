import { useCallback, useEffect, useMemo, useRef } from "react";
import { setLiveSimFrame } from "../state/liveSimBridge";
import { useObservatoryStore } from "../state/observatoryStore";
import type { WorkerCommand, WorkerEvent } from "../workers/physics.worker";

// Synchronized with single-source-of-truth constants in src/domain/nbody3d.ts (kept inline so nbody3d stays lazy-loaded)
const TRISOLARIS_STEP_DT = 0.009;
const TRISOLARIS_STEP_INTERVAL_MS = 24;
const REACT_SIM_SYNC_INTERVAL_MS = 100;

async function runFallbackEnsemble(): Promise<void> {
  const { runStoneLeighEnsemble } = await import("../domain/nbody3d");
  const res = runStoneLeighEnsemble(160, 20261214);
  useObservatoryStore.setState({ ensembleResult: res, ensembleRunning: false });
}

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
  const lastReactPushMsRef = useRef<number>(0);

  const act = useObservatoryStore((s) => s.act);

  const ensureWorker = useCallback((): Worker | null => {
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
          const frame = {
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
          };
          setLiveSimFrame(frame);
          const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
          const mustFlush =
            msg.time === 0 ||
            Boolean(msg.poincare) ||
            nowMs - lastReactPushMsRef.current >= REACT_SIM_SYNC_INTERVAL_MS;
          if (mustFlush) {
            lastReactPushMsRef.current = nowMs;
            useObservatoryStore.getState().pushSimState(
              frame,
              msg.poincare,
              msg.shapePoint,
              msg.time === 0,
            );
          }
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
  }, []);

  const sendInit = useCallback(() => {
    const w = workerRef.current;
    if (!w) return;
    const s = useObservatoryStore.getState();
    const nextEpoch = ++epochRef.current;
    inFlightRef.current = false;
    lastReactPushMsRef.current = 0;
    setLiveSimFrame(null);
    w.postMessage({
      type: "init",
      epoch: nextEpoch,
      preset: s.triplePreset,
      integrator: s.integrator,
      perturbationVx: s.perturbationVx,
      customBodies: s.customTripleSystem?.bodies,
      customAuPerUnit: s.customTripleSystem?.auPerUnit,
      customAlbedo: s.customTripleSystem?.albedo,
      customSofteningSq: s.customTripleSystem?.softeningSq,
    } satisfies WorkerCommand);
    if (s.act === "surface-sky") {
      w.postMessage({
        type: "step",
        epoch: nextEpoch,
        dt: 0,
        needSky: true,
      } satisfies WorkerCommand);
    }
  }, []);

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
  }, [act, ensureWorker, sendInit]);

  useEffect(() => {
    // Subscribe outside React render so preset/perturbation/integrator edits never re-render App
    const unsub = useObservatoryStore.subscribe((next, prev) => {
      const w = workerRef.current;
      if (!w) return;
      if (
        next.triplePreset !== prev.triplePreset ||
        next.perturbationVx !== prev.perturbationVx ||
        next.customTripleSystem !== prev.customTripleSystem
      ) {
        sendInit();
      } else if (next.integrator !== prev.integrator) {
        w.postMessage({
          type: "setIntegrator",
          epoch: epochRef.current,
          integrator: next.integrator,
        } satisfies WorkerCommand);
      }
    });
    return () => {
      unsub();
      workerRef.current?.terminate();
      workerRef.current = null;
      ensembleWorkerRef.current?.terminate();
      ensembleWorkerRef.current = null;
    };
  }, [sendInit]);

  return useMemo<PhysicsController>(
    () => ({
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
            void runFallbackEnsemble();
          };
          ew.postMessage({
            type: "runEnsemble",
            runs: 160,
            seed: 20261214,
          } satisfies WorkerCommand);
        } catch (err) {
          console.warn("[Ephemeris] Falling back to inline ensemble:", err);
          void runFallbackEnsemble();
        }
      },
    }),
    [ensureWorker, sendInit],
  );
}
