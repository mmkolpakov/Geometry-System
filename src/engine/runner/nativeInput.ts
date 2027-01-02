import * as THREE from "three";
import { useObservatoryStore, type ObservatoryState } from "../../state/observatoryStore";
import type { EnginePost } from "../enginePost";
import type { EngineSceneLoader } from "../engineSceneLoader";
import type { EngineContext } from "../types";
import type { StereoXRManager } from "../xr/StereoXRManager";
export interface NativeInputOptions {
  domElement: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  post: EnginePost;
  ctx: EngineContext;
  sceneLoader: EngineSceneLoader;
  getStereoXR: () => StereoXRManager | null;
}
const PASSIVE_LISTENER: AddEventListenerOptions = { passive: true };
const PASSIVE_REMOVE: EventListenerOptions = { capture: false };
export class NativeInputController {
  readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly downPosition = { x: 0, y: 0 };
  private maxPointerDrift = 0;
  private pointerDownTime = 0;
  private pointerDownButton = 0;
  private popoverOpenOnDown = false;
  private readonly activePointers = new Set<number>();
  private hadMultiTouch = false;
  constructor(private readonly options: NativeInputOptions) {
    const element = options.domElement;
    element.addEventListener("pointerdown", this.onPointerDown, PASSIVE_LISTENER);
    element.addEventListener("pointermove", this.onPointerMove, PASSIVE_LISTENER);
    element.addEventListener("pointerup", this.onPointerUp, PASSIVE_LISTENER);
    element.addEventListener("pointercancel", this.onPointerCancel, PASSIVE_LISTENER);
  }
  dispose(): void {
    const element = this.options.domElement;
    element.removeEventListener("pointerdown", this.onPointerDown, PASSIVE_REMOVE);
    element.removeEventListener("pointermove", this.onPointerMove, PASSIVE_REMOVE);
    element.removeEventListener("pointerup", this.onPointerUp, PASSIVE_REMOVE);
    element.removeEventListener("pointercancel", this.onPointerCancel, PASSIVE_REMOVE);
  }
  private onPointerDown = (event: PointerEvent): void => {
    this.activePointers.add(event.pointerId);
    if (event.button === 0) {
      this.options.domElement.classList.remove("cursor-grab");
      this.options.domElement.classList.add("cursor-grabbing");
    }
    this.hadMultiTouch ||= this.activePointers.size > 1;
    this.downPosition.x = event.clientX;
    this.downPosition.y = event.clientY;
    this.maxPointerDrift = 0;
    this.popoverOpenOnDown = document.querySelector(
      '[data-testid="settings-popover"], [data-testid="music-deck-popover"], [data-testid="stereo-xr-popover"]',
    ) !== null;
    this.pointerDownTime = performance.now();
    this.pointerDownButton = event.button;
  };
  private onPointerMove = (event: PointerEvent): void => {
    if (!this.activePointers.has(event.pointerId)) return;
    const distance = Math.hypot(
      event.clientX - this.downPosition.x,
      event.clientY - this.downPosition.y,
    );
    this.maxPointerDrift = Math.max(this.maxPointerDrift, distance);
  };
  private onPointerCancel = (event: PointerEvent): void => {
    this.activePointers.delete(event.pointerId);
    if (this.activePointers.size === 0) this.resetCursor();
  };
  private onPointerUp = (event: PointerEvent): void => {
    const wasMultiTouch = this.hadMultiTouch || this.activePointers.size > 1;
    this.activePointers.delete(event.pointerId);
    if (this.activePointers.size === 0) this.resetCursor();
    if (wasMultiTouch || this.pointerDownButton !== 0) return;
    const moved = Math.max(
      this.maxPointerDrift,
      Math.hypot(event.clientX - this.downPosition.x, event.clientY - this.downPosition.y),
    );
    if (moved > 12 || performance.now() - this.pointerDownTime > 380) return;
    const state = useObservatoryStore.getState();
    this.setRaycaster(event, state);
    const active = this.options.sceneLoader.controllers.get(state.act);
    const hit = active?.onPick?.(this.raycaster, state, this.options.ctx) ?? false;
    if (!hit && !this.popoverOpenOnDown && (!state.hudCollapsed || state.tomokoOpen) && !state.presentationMode && state.activeModal === "none") {
      state.patch({ hudCollapsed: true, tomokoOpen: false });
    }
  };
  private setRaycaster(event: PointerEvent, state: ObservatoryState): void {
    const stereo = this.options.getStereoXR();
    if (stereo) {
      stereo.setRaycasterForPointer(
        this.raycaster,
        event.clientX,
        event.clientY,
        this.options.post.canvasLeft,
        this.options.post.canvasTop,
        this.options.post.viewportW,
        this.options.post.viewportH,
        this.options.camera,
        state.stereoMode,
      );
      return;
    }
    const x = event.clientX - this.options.post.canvasLeft;
    const y = event.clientY - this.options.post.canvasTop;
    this.pointerNdc.set(
      (x / this.options.post.viewportW) * 2 - 1,
      -(y / this.options.post.viewportH) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.options.camera);
  }
  private resetCursor(): void {
    this.hadMultiTouch = false;
    this.options.domElement.classList.remove("cursor-grabbing");
    this.options.domElement.classList.add("cursor-grab");
  }
}
