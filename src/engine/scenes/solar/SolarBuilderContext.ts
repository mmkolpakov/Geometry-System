import type * as THREE from "three";
import type { EngineContext } from "../../types";
import type { MinorBodyKeplerSpec } from "../../../domain/systems";
import type { MoonVisualSpec, TargetEntry } from "./solarConfig";

export interface BeltUniforms {
  uDeltaYr: { value: number };
  uPhysical: { value: number };
  uScaleLaw: { value: THREE.Vector4 };
}

export interface CometTailTemplate {
  pos: Float32Array;
  nor: Float32Array;
  vertCount: number;
  color: THREE.Color;
  streak: number;
}

export interface CometTailSlot {
  carrier: THREE.Object3D;
  root: THREE.Object3D;
  templateIndex: number;
  vertStart: number;
}

export interface CometTailLayoutEntry {
  templateIndex: number;
  vertStart: number;
  vertCount: number;
}

export interface CometGroupEntry {
  root: THREE.Group;
  ionTail: THREE.Mesh;
  dustTail: THREE.Mesh;
  coma: THREE.Sprite;
  spec: MinorBodyKeplerSpec;
}

export interface BeltInstance {
  mesh: THREE.InstancedMesh;
  elements: THREE.InstancedBufferAttribute;
  motion: THREE.InstancedBufferAttribute;
}

export interface SolarBuilderContext {
  ctx: EngineContext;
  group: THREE.Group;
  targets: Map<string, TargetEntry>;
  planetRoots: Map<string, THREE.Group>;
  plutoRoot: THREE.Group;
  moonMats: Map<string, THREE.ShaderMaterial>;
  moonMeshes: Map<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>;
  moonOrbitSlots: Map<string, number>;
  moonOrbitParents: (THREE.Object3D | null)[];
  moonOrbitLocal: Float32Array;
  moonOrbitBatch: THREE.LineSegments | null;
  secondaryOrbitsVisible: boolean;
  buildMoonOrbitBatch: () => void;
  writeMoonOrbitLoop: (ms: MoonVisualSpec, radius: number, epochYr?: number) => void;
  syncMoonOrbitBatch: () => void;
  cometTailTemplates: CometTailTemplate[];
  cometTailLayout: CometTailLayoutEntry[];
  cometTailSlots: CometTailSlot[];
  cometTailBatch: THREE.Mesh | null;
  tmpTailMat: THREE.Matrix4;
  tmpTailMat2: THREE.Matrix4;
  tmpTailNrm: THREE.Matrix3;
  tmpTailVec: THREE.Vector3;
  tmpTailOrigin: THREE.Vector3;
  buildCometTailBatch: (ionGeo: THREE.BufferGeometry, dustGeo: THREE.BufferGeometry) => boolean;
  ceresMesh: THREE.Mesh | null;
  minorBodyMeshes: Map<string, THREE.Mesh>;
  hildaBeltMesh: THREE.InstancedMesh | null;
  trojanBeltMesh: THREE.InstancedMesh | null;
  hildaSeeds: { aAu: number; relAngle: number; yOff: number; scale: number }[];
  trojanSeeds: { aAu: number; lAngleOffset: number; libAmp: number; libPhase: number; yOff: number; scale: number }[];
  createBelt: (template: THREE.BufferGeometry, count: number, roughness: number, metalness: number) => BeltInstance;
  cometGroups: Map<string, CometGroupEntry>;
  cometNuclei: THREE.InstancedMesh | null;
  cometOrbitBatch: THREE.LineSegments | null;
  beltUniforms: BeltUniforms;
  dummy: THREE.Object3D;
  solarOrbitHeadIndex: Map<string, number>;
  solarOrbitHeads: THREE.Vector3[];
  orbitOpacityFactor: number;
  solarOrbitBatch: THREE.LineSegments | null;
  orbitsVisible: boolean;
}
