import * as THREE from "three";
import type { EngineContext } from "../../types";
import { solarScaleRadius } from "../solar/solarConfig";

const AU_LIGHT_SECONDS = 499.00478;
const ROD_DEPTH = 10;
const ROD_WIDTH_PX = 480;
const ROD_CENTER_X_PX = 330;
const ROD_CENTER_Y_PX = 285;

export function computeAuRodTicks(
  scaleFn: (au: number, physical: boolean) => number,
  physical: boolean,
): readonly { au: number; lightSeconds: number; scaledRadius: number }[] {
  return Array.from({ length: 10 }, (_, index) => {
    const au = (index + 1) / 10;
    return { au, lightSeconds: au * AU_LIGHT_SECONDS, scaledRadius: scaleFn(au, physical) };
  });
}

function material(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

function beam(
  start: THREE.Vector3,
  end: THREE.Vector3,
  color: number,
  radius: number,
): THREE.Mesh {
  const direction = end.clone().sub(start);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, direction.length(), 12),
    material(color),
  );
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.renderOrder = 1000;
  return mesh;
}

/** A camera-facing, diegetic 1 AU rod. Geometry remains real Mesh geometry, not a HUD element. */
export function buildAuRod(physical = false): THREE.Group {
  const root = new THREE.Group();
  root.name = "metrology:auRod";
  root.userData.tickCount = 10;
  root.userData.primaryValue = AU_LIGHT_SECONDS;
  root.userData.ticks = computeAuRodTicks(solarScaleRadius, physical);

  const ticks = root.userData.ticks as ReturnType<typeof computeAuRodTicks>;
  root.add(beam(
    new THREE.Vector3(-0.5, 0, 0),
    new THREE.Vector3(0.5, 0, 0),
    0xd7aa62,
    0.0055,
  ));

  for (const [index, tick] of ticks.entries()) {
    const isEnd = index === 0 || index === 9;
    const halfHeight = isEnd ? 0.072 : 0.047;
    const x = tick.au - 0.5;
    const mesh = beam(
      new THREE.Vector3(x, -halfHeight, 0),
      new THREE.Vector3(x, halfHeight, 0),
      0x83e6e6,
      isEnd ? 0.006 : 0.0045,
    );
    mesh.userData.au = tick.au;
    mesh.userData.lightSeconds = tick.lightSeconds;
    root.add(mesh);
  }
  return root;
}

const lookTarget = new THREE.Vector3();
const lookMatrix = new THREE.Matrix4();
const worldUp = new THREE.Vector3(0, 1, 0);

export function updateAuRod(
  root: THREE.Object3D,
  physical: boolean,
  cameraPosition: THREE.Vector3,
  cameraDirection: THREE.Vector3,
  viewportW: number,
  viewportH: number,
  fovDeg: number,
): void {
  const aspect = viewportW / Math.max(1, viewportH);
  const halfHeight = ROD_DEPTH * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const pixelsPerWorld = viewportH / (2 * halfHeight);
  const worldWidth = ROD_WIDTH_PX / pixelsPerWorld;
  const localX = ((ROD_CENTER_X_PX / viewportW) * 2 - 1) * halfHeight * aspect;
  const localY = (1 - (ROD_CENTER_Y_PX / viewportH) * 2) * halfHeight;

  root.position.copy(cameraPosition);
  lookTarget.copy(cameraPosition).add(cameraDirection);
  lookMatrix.lookAt(cameraPosition, lookTarget, worldUp);
  root.quaternion.setFromRotationMatrix(lookMatrix);
  root.scale.setScalar(worldWidth);
  root.translateX(localX);
  root.translateY(localY);
  root.translateZ(-ROD_DEPTH);
  root.userData.ticks = computeAuRodTicks(solarScaleRadius, physical);
  root.userData.primaryValue = AU_LIGHT_SECONDS;
  root.updateMatrixWorld(true);
}

export interface AuRodScreenBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function measureAuRodScreenBounds(
  root: THREE.Object3D,
  project: (point: THREE.Vector3) => { x: number; y: number },
): AuRodScreenBounds {
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const vertex = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const positions = child.geometry.getAttribute("position");
    for (let index = 0; index < positions.count; index += 1) {
      vertex.fromBufferAttribute(positions, index).applyMatrix4(child.matrixWorld);
      const point = project(vertex);
      bounds.minX = Math.min(bounds.minX, point.x);
      bounds.maxX = Math.max(bounds.maxX, point.x);
      bounds.minY = Math.min(bounds.minY, point.y);
      bounds.maxY = Math.max(bounds.maxY, point.y);
    }
  });
  root.userData.screenBounds = bounds;
  return bounds;
}

export function syncAuRod(
  root: THREE.Object3D,
  options: {
    visible: boolean;
    physical: boolean;
    testMode: boolean;
    ctx: EngineContext;
    fallbackFov?: number | undefined;
    cameraPosition: THREE.Vector3;
    cameraDirection: THREE.Vector3;
  },
): AuRodScreenBounds | undefined {
  const { visible, physical, testMode, ctx, cameraPosition, cameraDirection } = options;
  root.visible = visible;
  if (!visible) return undefined;
  updateAuRod(
    root,
    physical,
    ctx.getCameraPosition(cameraPosition),
    ctx.getCameraDirection?.(cameraDirection) ?? cameraDirection.set(0, 0, -1),
    ctx.viewportW,
    ctx.viewportH,
    ctx.getCameraFov?.() ?? options.fallbackFov ?? 44,
  );
  return testMode ? measureAuRodScreenBounds(root, (point) => ctx.projectToScreen(point)) : undefined;
}

export function readAuRodDiagnostics(root: THREE.Object3D): Record<string, number> {
  const bounds = root.userData.screenBounds as AuRodScreenBounds | undefined;
  return {
    auRodMinX: Number((bounds?.minX ?? 0).toFixed(2)),
    auRodMaxX: Number((bounds?.maxX ?? 0).toFixed(2)),
    auRodMinY: Number((bounds?.minY ?? 0).toFixed(2)),
    auRodMaxY: Number((bounds?.maxY ?? 0).toFixed(2)),
  };
}
