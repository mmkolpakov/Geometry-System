import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import CAD_DATA from "../data/cad-assemblies.v1.json" with { type: "json" };
import { createMetalMaterial } from "./modelUtils";

type Point2 = [number, number];
type CadOp = [string, ...number[]];
type CadMaterial = {
  key?: string;
  color?: string;
  metalness?: number;
  roughness?: number;
  doubleSide?: boolean;
  emissive?: string;
};
type CadPart = {
  primitive: string;
  args?: number[];
  points?: Point2[];
  segments?: number;
  depth?: number;
  extrudeOptions?: Record<string, unknown>;
  ops?: CadOp[];
  matrix?: number[];
  material?: string | CadMaterial;
  name?: string;
};
type CadAssembly = {
  name: string;
  parts: CadPart[];
};
type CadCatalog = {
  schemaVersion: string;
  assemblies: CadAssembly[];
};

export interface CadAssemblyOptions {
  metalNormalTex?: THREE.Texture | null;
  envMap?: THREE.Texture | null;
  tagId?: string;
  accentHex?: string;
  scale?: number;
  mergeByMaterial?: boolean;
}

const catalog = CAD_DATA as CadCatalog;

function makeGeometry(part: CadPart): THREE.BufferGeometry {
  const args = part.args ?? [];
  const [a = 1, b = 1, c = 1] = args;
  switch (part.primitive.toLowerCase()) {
    case "box": return new THREE.BoxGeometry(...args);
    case "cylinder": return new THREE.CylinderGeometry(...args);
    case "sphere": return new THREE.SphereGeometry(...args);
    case "cone": return new THREE.ConeGeometry(...args);
    case "torus": return new THREE.TorusGeometry(...args);
    case "ring": return new THREE.RingGeometry(...args);
    case "icosahedron": return new THREE.IcosahedronGeometry(...args);
    case "dodecahedron": return new THREE.DodecahedronGeometry(...args);
    case "octahedron": return new THREE.OctahedronGeometry(...args);
    case "lathe": return new THREE.LatheGeometry(
      (part.points ?? []).map(([x, y]) => new THREE.Vector2(x, y)),
      part.segments ?? 12,
    );
    case "extrude": {
      const shape = new THREE.Shape((part.points ?? []).map(([x, y]) => new THREE.Vector2(x, y)));
      return new THREE.ExtrudeGeometry(shape, {
        depth: part.depth ?? 0,
        bevelEnabled: false,
        ...part.extrudeOptions,
      });
    }
    case "shape": {
      const shape = new THREE.Shape((part.points ?? []).map(([x, y]) => new THREE.Vector2(x, y)));
      return new THREE.ShapeGeometry(shape);
    }
    default: return new THREE.BoxGeometry(a, b, c);
  }
}

export const CAD_GEOMETRY = {
  box: (...args: number[]) => makeGeometry({ primitive: "box", args }),
  cylinder: (...args: number[]) => makeGeometry({ primitive: "cylinder", args }),
  sphere: (...args: number[]) => makeGeometry({ primitive: "sphere", args }),
  cone: (...args: number[]) => makeGeometry({ primitive: "cone", args }),
  torus: (...args: number[]) => makeGeometry({ primitive: "torus", args }),
  lathe: (points: THREE.Vector2[], segments: number) => makeGeometry({
    primitive: "lathe",
    points: points.map((point) => [point.x, point.y]),
    segments,
  }),
};

function applyOps(geometry: THREE.BufferGeometry, ops: CadOp[] | undefined): void {
  for (const [kind, ...values] of ops ?? []) {
    if (kind === "translate") geometry.translate(values[0] ?? 0, values[1] ?? 0, values[2] ?? 0);
    if (kind === "rotateX") geometry.rotateX(values[0] ?? 0);
    if (kind === "rotateY") geometry.rotateY(values[0] ?? 0);
    if (kind === "rotateZ") geometry.rotateZ(values[0] ?? 0);
    if (kind === "scale") geometry.scale(values[0] ?? 1, values[1] ?? 1, values[2] ?? 1);
    if (kind === "quat") geometry.applyQuaternion(new THREE.Quaternion(values[0], values[1], values[2], values[3]));
    if (kind === "euler") {
      geometry.applyMatrix4(
        new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(values[0], values[1], values[2], "XYZ")),
      );
    }
    if (kind === "matrix" && values.length === 16) geometry.applyMatrix4(new THREE.Matrix4().fromArray(values));
  }
}

function materialSpec(part: CadPart, accentHex: string): CadMaterial {
  if (typeof part.material === "object") return part.material;
  const spec: CadMaterial = { key: part.material ?? "silver" };
  const color = part.material === "accent" ? accentHex : part.material;
  if (color) spec.color = color;
  return spec;
}

function makeMaterial(
  part: CadPart,
  options: CadAssemblyOptions,
): THREE.Material {
  const spec = materialSpec(part, options.accentHex ?? "#ffd98c");
  const key = spec.key ?? "MeshStandardMaterial";
  const color = spec.color ?? "#dce4ef";
  if (key.includes("Basic") || key === "glow" || key === "locator") {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: key === "locator",
      opacity: key === "locator" ? 0.42 : 1,
      side: spec.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
  }
  const material = createMetalMaterial(
    color,
    spec.metalness ?? 0.72,
    spec.roughness ?? 0.32,
    options.metalNormalTex ?? null,
    options.envMap ?? null,
    { doubleSide: spec.doubleSide ?? false },
  );
  if (spec.emissive) material.emissive.set(spec.emissive);
  return material;
}

function partGeometry(part: CadPart): THREE.BufferGeometry {
  const geometry = makeGeometry(part);
  applyOps(geometry, part.ops);
  if (part.matrix?.length === 16) geometry.applyMatrix4(new THREE.Matrix4().fromArray(part.matrix));
  if (geometry.index) {
    const nonIndexed = geometry.toNonIndexed();
    geometry.dispose();
    return nonIndexed;
  }
  return geometry;
}

function materialKey(part: CadPart, accentHex: string): string {
  const spec = materialSpec(part, accentHex);
  return JSON.stringify(spec);
}

export function buildCadAssembly(name: string, options: CadAssemblyOptions = {}): THREE.Group {
  const aliases: Record<string, string> = { dreadnought: "gravity-blue-space" };
  const lookupName = aliases[name] ?? name;
  const assembly = catalog.assemblies.find((entry) => entry.name === lookupName);
  if (!assembly) throw new Error(`Unknown CAD assembly: ${name}`);
  const root = new THREE.Group();
  root.name = lookupName;
  const groups = new Map<
    string,
    { part: CadPart; geometry: THREE.BufferGeometry }[]
  >();
  for (const part of assembly.parts) {
    const entry = { part, geometry: partGeometry(part) };
    const key = options.mergeByMaterial === false ? `${groups.size}` : materialKey(part, options.accentHex ?? "#ffd98c");
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  let meshIndex = 0;
  for (const entries of groups.values()) {
    const geometry = entries.length === 1
      ? entries[0]!.geometry
      : mergeGeometries(entries.map((entry) => entry.geometry), false);
    if (entries.length > 1) {
      for (const entry of entries) entry.geometry.dispose();
    }
    if (!geometry) continue;
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute("normal");
    for (let index = 0; index < normals.count; index++) {
      const length = Math.hypot(normals.getX(index), normals.getY(index), normals.getZ(index));
      if (length < 1e-6) normals.setXYZ(index, 0, 1, 0);
    }
    normals.needsUpdate = true;
    const mesh = new THREE.Mesh(geometry, makeMaterial(entries[0]!.part, options));
    mesh.name = entries[0]!.part.name ?? `${name}-${meshIndex++}`;
    mesh.userData.cadPrimitive = entries[0]!.part.primitive;
    root.add(mesh);
  }
  if (options.scale !== undefined) root.scale.setScalar(options.scale);
  if (options.tagId) {
    root.userData.bodyId = options.tagId;
    root.traverse((object) => {
      object.userData.bodyId = options.tagId;
    });
  }
  return root;
}
