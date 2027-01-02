import * as THREE from "three";
import type { ObservatoryCameraRig } from "../cameraRig";
import type { EnginePost } from "../enginePost";
import type { EngineSceneLoader } from "../engineSceneLoader";
import type { EngineContext } from "../types";
import type { ActId, ObservatoryState } from "../../state/observatoryStore";
import { useObservatoryStore } from "../../state/observatoryStore";
import type { StereoXRManager } from "../xr/StereoXRManager";
export interface NativeXROptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cameraRig: ObservatoryCameraRig;
  sceneLoader: EngineSceneLoader;
  post: EnginePost;
  ctx: EngineContext;
  isDisposed: () => boolean;
}
export function createStereoBridge(
  renderer: THREE.WebGLRenderer,
  getManager: () => StereoXRManager | null,
  ensureManager: () => void,
): StereoXRManager {
  return {
    disposeAnaglyphTargets: () => getManager()?.disposeAnaglyphTargets(),
    renderSBS: (...args: Parameters<StereoXRManager["renderSBS"]>) => {
      const manager = getManager();
      if (manager) manager.renderSBS(...args);
      else {
        ensureManager();
        renderer.render(args[0], args[1]);
      }
    },
    renderAnaglyph: (...args: Parameters<StereoXRManager["renderAnaglyph"]>) => {
      const manager = getManager();
      if (manager) manager.renderAnaglyph(...args);
      else {
        ensureManager();
        renderer.render(args[0], args[1]);
      }
    },
  } as StereoXRManager;
}
export class NativeXRController {
  private manager: StereoXRManager | null = null;
  private loading: Promise<StereoXRManager | null> | null = null;
  constructor(private readonly options: NativeXROptions) {
    this.probeSupport();
  }
  getManager(): StereoXRManager | null {
    return this.manager;
  }
  ensure(): Promise<StereoXRManager | null> {
    if (this.options.isDisposed()) return Promise.resolve(null);
    if (this.manager) return Promise.resolve(this.manager);
    if (!this.loading) {
      this.loading = import("../xr/StereoXRManager")
        .then(({ StereoXRManager: Manager }) => {
          if (this.options.isDisposed()) return null;
          const manager = new Manager(
            this.options.renderer,
            this.options.scene,
            this.options.camera,
            {
              getControlsTarget: (out) => out.copy(this.options.cameraRig.controls.target),
              setControlsEnabled: (enabled) => {
                this.options.cameraRig.controls.enabled = enabled;
              },
              restoreAfterXR: (savedPosition, savedTarget) => {
                this.options.camera.position.copy(savedPosition);
                const active = this.options.sceneLoader.controllers.get(
                  useObservatoryStore.getState().act,
                );
                this.options.camera.fov = active?.camera.fov ?? 44;
                this.options.cameraRig.controls.target.copy(savedTarget);
                this.options.cameraRig.controls.update();
                this.options.post.invalidateSize();
                this.options.post.applyPendingResize();
              },
              getActCameraPreset: (act: ActId) => {
                const controller = this.options.sceneLoader.controllers.get(act);
                return controller
                  ? { pos: controller.camera.pos, target: controller.camera.target }
                  : null;
              },
              isSoftwareRenderer: this.options.ctx.isSoftwareRenderer,
            },
          );
          this.manager = manager;
          return manager;
        })
        .catch((error) => {
          this.loading = null;
          console.warn("[Ephemeris] Failed to load StereoXRManager:", error);
          return null;
        });
    }
    return this.loading;
  }
  enter(): Promise<boolean> {
    return this.ensure().then((manager) => manager?.enterXR() ?? false);
  }
  exit(): Promise<void> {
    return this.manager?.exitXR() ?? Promise.resolve();
  }
  toggleGyro(enable: boolean): Promise<boolean> {
    if (!enable && !this.manager) {
      useObservatoryStore.getState().setGyroEnabled(false);
      return Promise.resolve(true);
    }
    return this.ensure().then((manager) => manager?.requestGyro(enable) ?? false);
  }
  update(dt: number, state: ObservatoryState): void {
    if (this.options.renderer.xr.isPresenting) this.manager?.updateXR(dt, state);
    else this.manager?.applyGyro(dt);
  }
  dispose(): void {
    this.manager?.dispose();
    this.manager = null;
    this.loading = null;
  }
  private probeSupport(): void {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    const set = (xrSupported: boolean) => {
      if (!this.options.isDisposed()) {
        useObservatoryStore.getState().setXrRuntime({ xrSupported, xrStatus: "idle", xrError: null });
      }
    };
    if (!xr || typeof xr.isSessionSupported !== "function") {
      set(false);
      return;
    }
    void xr.isSessionSupported("immersive-vr").then((supported) => set(Boolean(supported)), () => set(false));
  }
}
