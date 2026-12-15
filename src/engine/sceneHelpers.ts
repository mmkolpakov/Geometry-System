/**
 * Shared 3D geometry/material builders, ring-buffer ribbon trails, and subtree disposal helpers.
 */

import * as THREE from "three";
import type { EngineAssetRegistry } from "./assetRegistry";
import { disposeObjectTree } from "./modelUtils";
import { ORBIT_LINE_FRAGMENT, ORBIT_LINE_VERTEX } from "./shaders";

export interface OrbitLineHandle {
  line: THREE.LineLoop;
  material: THREE.ShaderMaterial;
  uniforms: {
    uColor: { value: THREE.Color };
    uOpacity: { value: number };
    uHeadPos: { value: THREE.Vector3 };
  };
}

export function createOrbitCircleLine(
  radius: number,
  segments: number,
  color: THREE.ColorRepresentation,
  opacity = 0.24,
): OrbitLineHandle {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const uniforms = {
    uColor: { value: new THREE.Color(color) },
    uOpacity: { value: opacity },
    uHeadPos: { value: new THREE.Vector3(0, 0, 0) },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: ORBIT_LINE_VERTEX,
    fragmentShader: ORBIT_LINE_FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
  });
  const line = new THREE.LineLoop(geo, material);
  line.renderOrder = 1;
  return { line, material, uniforms };
}

export function createPolyline(
  points: THREE.Vector3[],
  color: THREE.ColorRepresentation,
  opacity = 0.72,
): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.Line(geo, mat);
}

/**
 * Zero-allocation ring buffer of 3D points backing a dynamic `THREE.Line` or ribbon strip.
 */
export class TrailRingBuffer {
  readonly capacity: number;
  readonly geometry: THREE.BufferGeometry;
  private readonly positions: Float32Array;
  private readonly ordered: Float32Array;
  private head = 0;
  private count = 0;

  constructor(capacity: number) {
    this.capacity = Math.max(2, capacity);
    this.positions = new Float32Array(this.capacity * 3);
    this.ordered = new Float32Array(this.capacity * 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.ordered, 3),
    );
    this.geometry.setDrawRange(0, 0);
  }

  push(x: number, y: number, z: number): void {
    const idx = this.head * 3;
    this.positions[idx] = x;
    this.positions[idx + 1] = y;
    this.positions[idx + 2] = z;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    this.sync();
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
  }

  private sync(): void {
    const start = this.count < this.capacity ? 0 : this.head;
    for (let i = 0; i < this.count; i++) {
      const src = ((start + i) % this.capacity) * 3;
      const dst = i * 3;
      this.ordered[dst] = this.positions[src];
      this.ordered[dst + 1] = this.positions[src + 1];
      this.ordered[dst + 2] = this.positions[src + 2];
    }
    const attr = this.geometry.getAttribute("position") as THREE.BufferAttribute;
    attr.needsUpdate = true;
    this.geometry.setDrawRange(0, this.count);
  }
}

export function disposeSceneGroup(
  root: THREE.Group,
  assets: Pick<
    EngineAssetRegistry,
    "protectedTextures" | "protectedGeometries" | "protectedMaterials"
  >,
): void {
  disposeObjectTree(
    root,
    assets.protectedTextures,
    assets.protectedGeometries,
    assets.protectedMaterials,
  );
  root.clear();
}
