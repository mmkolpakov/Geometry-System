import * as THREE from "three";
import { shiftToCameraOrigin } from "../../../domain/floatingOrigin";

/** Render-only camera-relative transform for physical Solar System geometry. */
export class SolarTrueScaleLayer {
  private readonly savedChildren: Array<{ object: THREE.Object3D; position: THREE.Vector3 }> = [];
  private readonly savedCulling: Array<{ object: THREE.Object3D; frustumCulled: boolean }> = [];
  private readonly savedCameraPosition = new THREE.Vector3();
  private readonly savedCameraWorld = new THREE.Vector3();
  private readonly savedCameraQuaternion = new THREE.Quaternion();
  private readonly savedTarget = new THREE.Vector3();
  private readonly savedRootPosition = new THREE.Vector3();
  private readonly savedRootScale = new THREE.Vector3();
  private readonly tmpWorld = new THREE.Vector3();
  private savedNear = 0;
  private savedFar = 0;
  private renderScale = 1;
  private active = false;

  begin(root: THREE.Group, camera: THREE.PerspectiveCamera, target: THREE.Vector3): number | null {
    if (this.active) return null;
    root.updateWorldMatrix(true, false);
    const cameraWorld: [number, number, number] = [camera.position.x, camera.position.y, camera.position.z];
    let nearest = Number.POSITIVE_INFINITY;
    this.savedChildren.length = 0;
    this.savedCulling.length = 0;
    this.savedRootPosition.copy(root.position);
    this.savedRootScale.copy(root.scale);
    this.savedCameraPosition.copy(camera.position);
    this.savedCameraWorld.copy(camera.position);
    this.savedCameraQuaternion.copy(camera.quaternion);
    this.savedTarget.copy(target);
    for (const child of root.children) {
      child.updateWorldMatrix(true, false);
      child.getWorldPosition(this.tmpWorld);
      nearest = Math.min(nearest, this.tmpWorld.distanceTo(camera.position));
      this.savedChildren.push({ object: child, position: child.position.clone() });
      const relative = shiftToCameraOrigin(
        [this.tmpWorld.x, this.tmpWorld.y, this.tmpWorld.z],
        cameraWorld,
      );
      child.position.set(relative[0], relative[1], relative[2]);
    }
    const scale = Math.max(1, Math.min(100_000, 4 / Math.max(nearest, 1e-9)));
    if (!Number.isFinite(scale)) {
      this.restore(root, camera, target);
      throw new Error("SolarTrueScaleLayer received non-finite scale");
    }
    root.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
        this.savedCulling.push({ object, frustumCulled: object.frustumCulled });
        object.frustumCulled = false;
      }
    });
    this.savedNear = camera.near;
    this.savedFar = camera.far;
    root.position.set(0, 0, 0);
    root.scale.setScalar(scale);
    this.renderScale = scale;
    camera.position.set(0, 0, 0);
    target.sub(this.savedCameraPosition).multiplyScalar(scale);
    camera.near = Math.max(Number.MIN_VALUE, camera.near * scale);
    camera.far = Math.max(camera.near * 4, camera.far * scale);
    root.updateMatrixWorld(true);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    this.active = true;
    return scale;
  }

  transformLabelPoint(point: THREE.Vector3): void {
    if (!this.active) return;
    point.sub(this.savedCameraWorld).multiplyScalar(this.renderScale);
  }

  end(root: THREE.Group, camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
    if (!this.active) return;
    this.restore(root, camera, target);
    this.active = false;
  }

  private restore(root: THREE.Group, camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
    for (const saved of this.savedChildren) saved.object.position.copy(saved.position);
    for (const saved of this.savedCulling) saved.object.frustumCulled = saved.frustumCulled;
    root.scale.copy(this.savedRootScale);
    root.position.copy(this.savedRootPosition);
    camera.position.copy(this.savedCameraPosition);
    camera.quaternion.copy(this.savedCameraQuaternion);
    target.copy(this.savedTarget);
    camera.near = this.savedNear;
    camera.far = this.savedFar;
    camera.updateProjectionMatrix();
    root.updateWorldMatrix(true, false);
    this.savedChildren.length = 0;
    this.savedCulling.length = 0;
    this.renderScale = 1;
  }
}
