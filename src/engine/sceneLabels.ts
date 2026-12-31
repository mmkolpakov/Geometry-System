import * as THREE from "three";
import type { ProjectedPoint, ScreenLabel } from "./types";

/** The engine consumes labels synchronously and reuses its projection scratch point. */
export class SceneLabels {
  private readonly slots = new Map<string, ScreenLabel>();

  project(
    id: string,
    text: string,
    point: ProjectedPoint,
    accent = false,
    subtext?: string,
    priority?: number,
  ): ScreenLabel {
    let label = this.slots.get(id);
    if (!label || label.text !== text) {
      label = { id, text, x: 0, y: 0, visible: false };
      this.slots.set(id, label);
    }
    label.x = point.x;
    label.y = point.y;
    label.visible = point.visible;
    label.accent = accent;
    if (priority !== undefined) label.priority = priority;
    else if (label.priority !== undefined) delete label.priority;
    if (subtext !== undefined) label.subtext = subtext;
    else if (label.subtext !== undefined) delete label.subtext;
    return label;
  }
}

type Viewport = { readonly viewportW: number; readonly viewportH: number };

/** Reproject scene labels after the camera's reversible cinema pose is applied. */
export class LabelProjection {
  private readonly anchors: { x: number; y: number; world: THREE.Vector3; baseWorld: THREE.Vector3 }[] = [];
  private count = 0;
  private readonly scratch = new THREE.Vector3();
  private readonly point: ProjectedPoint = { x: 0, y: 0, visible: false };

  beginFrame(): void {
    this.count = 0;
  }

  private write(pos: THREE.Vector3, camera: THREE.PerspectiveCamera, view: Viewport, out: ProjectedPoint) {
    const v = this.scratch;
    const inFront = v.copy(pos).applyMatrix4(camera.matrixWorldInverse).z < -camera.near;
    v.copy(pos).project(camera);
    out.x = (v.x * 0.5 + 0.5) * view.viewportW;
    out.y = (-v.y * 0.5 + 0.5) * view.viewportH;
    out.visible = inFront && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.98;
  }

  project(pos: THREE.Vector3, camera: THREE.PerspectiveCamera, view: Viewport): ProjectedPoint {
    this.write(pos, camera, view, this.point);
    const slot = this.anchors[this.count++] ??= { x: 0, y: 0, world: new THREE.Vector3(), baseWorld: new THREE.Vector3() };
    slot.x = this.point.x;
    slot.y = this.point.y;
    slot.world.copy(pos);
    slot.baseWorld.copy(pos);
    return this.point;
  }

  sync(labels: ScreenLabel[], camera: THREE.PerspectiveCamera, view: Viewport): void {
    if (!labels.length || !this.count) return;
    camera.updateMatrixWorld();
    let cursor = 0;
    for (const label of labels) {
      for (let step = 0; step < this.count; step++) {
        const index = (cursor + step) % this.count;
        const anchor = this.anchors[index];
        if (anchor.x !== label.x || anchor.y !== label.y) continue;
        this.write(anchor.world, camera, view, label);
        cursor = (index + 1) % this.count;
        break;
      }
    }
  }

  transformWorldAnchors(transform: (point: THREE.Vector3) => void): void {
    for (let i = 0; i < this.count; i++) {
      const anchor = this.anchors[i];
      anchor.world.copy(anchor.baseWorld);
      transform(anchor.world);
    }
  }
}
