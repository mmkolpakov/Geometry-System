/**
 * Act 08 — 4D Polytope Hyperplane Slicing (Tesseract, 16-Cell, 24-Cell),
 * Linked Hopf Fibration Fibers (S^1 -> S^3 -> S^2), and Blue Space 4D Droplet Vault.
 */

import * as THREE from "three";
import {
  createRadialPsfPointsMaterial,
  createRegisteredShaderMaterial,
} from "../../shaders/materialRegistry";
import { project4Dto3D, type Vec4 } from "../../../domain/frontier";
import {
  POLYTOPES_4D,
  rotate4DFull,
  slicePolytope4D,
  writeHopfFibrationSegments,
  type PolytopeId,
} from "../../../domain/geometry4d";
import {
  useObservatoryStore,
  type ObservatoryState,
} from "../../../state/observatoryStore";
import { PALETTE } from "../../palette";
import {
  POLYTOPE_STRUT_4D_FRAGMENT,
  POLYTOPE_STRUT_4D_VERTEX,
  SLICE_4D_STRUT_FRAGMENT,
  SLICE_4D_STRUT_VERTEX,
  SPHERE_VAULT_4D_FRAGMENT,
  SPHERE_VAULT_4D_VERTEX,
  createWaveShellMaterial,
} from "../../shaders";
import type { EngineContext } from "../../types";
import type { DimensionsScene } from "../DimensionsScene";

const MAX_POLYTOPE_VERTS = 24;
const MAX_POLYTOPE_EDGES = 96;
const MAX_SLICE_VERTS = 1200;
const MAX_SLICE_EDGE_VERTS = 512;
const HOPF_LAT = 4;
const HOPF_PER = 8;
const HOPF_STEPS = 64;
const HOPF_RADIAL_SEGS = 5;
const HOPF_TUBE_RADIUS = 0.0115;
const HOPF_FIBER_COUNT = HOPF_LAT * HOPF_PER;
const HOPF_VERTS_PER_FIBER = HOPF_STEPS * HOPF_RADIAL_SEGS;
const HOPF_TOTAL_VERTS = HOPF_FIBER_COUNT * HOPF_VERTS_PER_FIBER;
const HOPF_COS = Float32Array.from({ length: HOPF_RADIAL_SEGS }, (_, k) =>
  Math.cos((k / HOPF_RADIAL_SEGS) * Math.PI * 2),
);
const HOPF_SIN = Float32Array.from({ length: HOPF_RADIAL_SEGS }, (_, k) =>
  Math.sin((k / HOPF_RADIAL_SEGS) * Math.PI * 2),
);

interface RotationAngles4D {
  xw: number;
  yw: number;
  zw: number;
  xy: number;
  xz: number;
  yz: number;
}

export function compute4DRotationAngles(
  state: ObservatoryState,
  autoRotPhase: number,
): RotationAngles4D {
  const baseXW = state.rotXW + autoRotPhase;
  return state.dimIsoclinic
    ? {
        // Exact left-isoclinic Clifford rotation in SO(4): equal angles in orthogonal commuting planes
        xw: baseXW,
        yz: baseXW,
        yw: 0,
        zw: 0,
        xy: 0,
        xz: 0,
      }
    : {
        xw: baseXW,
        yw: state.rotYW + autoRotPhase * 0.6,
        zw: state.rotZW,
        xy: 0,
        xz: 0,
        yz: 0,
      };
}

export class Dimensions4DBuilder {
  private readonly tmpRot4: Vec4[] = Array.from(
    { length: MAX_POLYTOPE_VERTS },
    () => [0, 0, 0, 0],
  );
  private readonly tmpProj3: [number, number, number][] = Array.from(
    { length: MAX_POLYTOPE_VERTS },
    () => [0, 0, 0],
  );
  private readonly dummy = new THREE.Object3D();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpColA = new THREE.Color("#4ebde0");
  private readonly tmpColB = new THREE.Color("#f2be6b");
  private readonly tmpColC = new THREE.Color();
  private readonly hopfSegBuf = new Float32Array(HOPF_FIBER_COUNT * HOPF_STEPS * 2 * 3);
  private hopfTubeGeo!: THREE.BufferGeometry;
  private hopfTubeMesh!: THREE.Mesh;
  private lastHopfAngles = { xw: NaN, yw: NaN, zw: NaN, xy: NaN, yz: NaN };
  private lastSliceCacheKey = "";

  constructor(private readonly host: DimensionsScene) {}

  resetSliceCache(): void {
    this.lastSliceCacheKey = "";
  }

  build(ctx: EngineContext): void {
    const { assets } = ctx;
    const host = this.host;

    // 1) Volumetric Instanced Luminous 4D Struts + Vertices for 4D Polytopes (HDR w-depth glow)
    // Slim spectral filaments (~70% slimmer than legacy cardboard-CAD ribbons)
    const strutGeo = new THREE.CylinderGeometry(0.010, 0.010, 1, 8);
    host.polytopeStruts = new THREE.InstancedMesh(
      strutGeo,
      new THREE.ShaderMaterial({
        vertexShader: POLYTOPE_STRUT_4D_VERTEX,
        fragmentShader: POLYTOPE_STRUT_4D_FRAGMENT,
        uniforms: { uTime: ctx.uGlobalTime },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      MAX_POLYTOPE_EDGES,
    );
    host.polytopeStruts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    host.polytopeStruts.frustumCulled = false;
    host.slice4DGroup.add(host.polytopeStruts);

    host.polytopeBeads = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.030, 12, 10),
      new THREE.MeshBasicMaterial({
        color: "#dff4ff",
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
      MAX_POLYTOPE_VERTS,
    );
    host.polytopeBeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    host.polytopeBeads.frustumCulled = false;
    host.slice4DGroup.add(host.polytopeBeads);

    // Exact solid hyperplane cross-section (Tessellated Polyhedron + Crisp Edges)
    host.sliceSolidGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(MAX_SLICE_VERTS * 3), 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const normAttr = new THREE.BufferAttribute(new Float32Array(MAX_SLICE_VERTS * 3), 3);
    normAttr.setUsage(THREE.DynamicDrawUsage);
    host.sliceSolidGeo.setAttribute("position", posAttr);
    host.sliceSolidGeo.setAttribute("normal", normAttr);
    host.sliceSolidGeo.setDrawRange(0, 0);

    host.sliceSolidMat = new THREE.ShaderMaterial({
      vertexShader: SLICE_4D_STRUT_VERTEX,
      fragmentShader: SLICE_4D_STRUT_FRAGMENT,
      uniforms: {
        uSliceW: { value: 0 },
        uOpacity: { value: 0.82 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    host.sliceSolidMesh = new THREE.Mesh(host.sliceSolidGeo, host.sliceSolidMat);
    host.sliceSolidMesh.frustumCulled = false;
    host.slice4DGroup.add(host.sliceSolidMesh);

    host.sliceEdgeGeo = new THREE.BufferGeometry();
    const edgeAttr = new THREE.BufferAttribute(new Float32Array(MAX_SLICE_EDGE_VERTS * 3), 3);
    edgeAttr.setUsage(THREE.DynamicDrawUsage);
    host.sliceEdgeGeo.setAttribute("position", edgeAttr);
    host.sliceEdgeGeo.setDrawRange(0, 0);
    host.sliceEdgeLines = new THREE.LineSegments(
      host.sliceEdgeGeo,
      new THREE.LineBasicMaterial({ color: "#8fd8f2", transparent: true, opacity: 0.5 }),
    );
    host.sliceEdgeLines.frustumCulled = false;
    host.slice4DGroup.add(host.sliceEdgeLines);

    host.sliceRefRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.005, 8, 72),
      new THREE.MeshBasicMaterial({ color: "#4ebde0", transparent: true, opacity: 0.15 }),
    );
    host.sliceRefRing.rotation.x = Math.PI / 2;
    host.slice4DGroup.add(host.sliceRefRing);

    // 2) Pre-allocated Volumetric Linked Hopf Fibration Tube Ribbons S^1 -> S^3 -> S^2 (1 batched draw call, ~20.5K tris, zero per-frame allocs)
    const hopfTubePos = new Float32Array(HOPF_TOTAL_VERTS * 3);
    const hopfTubeNorm = new Float32Array(HOPF_TOTAL_VERTS * 3);
    const hopfTubeCol = new Float32Array(HOPF_TOTAL_VERTS * 3);
    const hopfIndices = new Uint16Array(HOPF_FIBER_COUNT * HOPF_STEPS * HOPF_RADIAL_SEGS * 6);
    const hopfColor = new THREE.Color();
    let cPtr = 0;
    let iPtr = 0;
    for (let li = 0; li < HOPF_LAT; li++) {
      const latT = (li + 0.5) / HOPF_LAT;
      for (let fi = 0; fi < HOPF_PER; fi++) {
        const fiberIdx = li * HOPF_PER + fi;
        const vBase = fiberIdx * HOPF_VERTS_PER_FIBER;
        // Subtle per-fiber luminance variation helps adjacent linked Villarceau circles separate cleanly
        const fiberBoost = 0.88 + 0.24 * (0.5 + 0.5 * Math.sin((fi / HOPF_PER) * Math.PI * 2));
        hopfColor.lerpColors(this.tmpColA, this.tmpColB, latT).multiplyScalar(fiberBoost);
        for (let v = 0; v < HOPF_VERTS_PER_FIBER; v++) {
          hopfTubeCol[cPtr++] = hopfColor.r;
          hopfTubeCol[cPtr++] = hopfColor.g;
          hopfTubeCol[cPtr++] = hopfColor.b;
        }
        for (let s = 0; s < HOPF_STEPS; s++) {
          const sNext = (s + 1) % HOPF_STEPS;
          const ringA = vBase + s * HOPF_RADIAL_SEGS;
          const ringB = vBase + sNext * HOPF_RADIAL_SEGS;
          for (let k = 0; k < HOPF_RADIAL_SEGS; k++) {
            const kNext = (k + 1) % HOPF_RADIAL_SEGS;
            const a = ringA + k;
            const b = ringB + k;
            const c = ringB + kNext;
            const d = ringA + kNext;
            hopfIndices[iPtr++] = a;
            hopfIndices[iPtr++] = d;
            hopfIndices[iPtr++] = b;
            hopfIndices[iPtr++] = d;
            hopfIndices[iPtr++] = c;
            hopfIndices[iPtr++] = b;
          }
        }
      }
    }
    this.hopfTubeGeo = new THREE.BufferGeometry();
    const hopfPosAttr = new THREE.BufferAttribute(hopfTubePos, 3);
    hopfPosAttr.setUsage(THREE.DynamicDrawUsage);
    const hopfNormAttr = new THREE.BufferAttribute(hopfTubeNorm, 3);
    hopfNormAttr.setUsage(THREE.DynamicDrawUsage);
    this.hopfTubeGeo.setAttribute("position", hopfPosAttr);
    this.hopfTubeGeo.setAttribute("normal", hopfNormAttr);
    this.hopfTubeGeo.setAttribute("color", new THREE.BufferAttribute(hopfTubeCol, 3));
    this.hopfTubeGeo.setIndex(new THREE.BufferAttribute(hopfIndices, 1));
    this.hopfTubeMesh = new THREE.Mesh(
      this.hopfTubeGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.26,
        metalness: 0.24,
        emissive: new THREE.Color("#2a3d52"),
        emissiveIntensity: 0.34,
        envMap: assets.envMap,
        envMapIntensity: 1.35,
      }),
    );
    this.hopfTubeMesh.frustumCulled = false;
    const hopfKeyLight = new THREE.PointLight("#f5f9ff", 4.4, 16, 0.85);
    hopfKeyLight.position.set(2.8, 3.2, 3.6);
    const hopfRimLight = new THREE.PointLight("#ffdfa8", 2.2, 16, 0.85);
    hopfRimLight.position.set(-2.8, -1.6, -2.6);
    host.hopfSegments = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ visible: false }),
    );
    host.hopfSegments.visible = false;
    host.hopfGroup.add(this.hopfTubeMesh, hopfKeyLight, hopfRimLight, host.hopfSegments);
    host.slice4DGroup.add(host.hopfGroup);

    // 3) Blue Space 4D Droplet Ambush Vault (S^3 w-sliced sphere + cutaway strong-force core)
    host.vaultMat = new THREE.ShaderMaterial({
      vertexShader: SPHERE_VAULT_4D_VERTEX,
      fragmentShader: SPHERE_VAULT_4D_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uSliceW: { value: 0 },
        uOpacity: { value: 0.88 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    host.vaultOuterShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 40, 28),
      host.vaultMat,
    );
    host.vaultGroup.add(host.vaultOuterShell);

    const mCount = 96;
    const mPos = new Float32Array(mCount * 3);
    for (let i = 0; i < mCount; i++) {
      const a = (i / mCount) * Math.PI * 2;
      const r = 0.88 + (i % 5) * 0.06;
      mPos[3 * i] = Math.cos(a) * r;
      mPos[3 * i + 1] = ((i % 7) - 3) * 0.06;
      mPos[3 * i + 2] = Math.sin(a) * r;
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    host.sliceMotes = new THREE.Points(
      mGeo,
      createRadialPsfPointsMaterial({
        color: "#8ce2ff",
        map: assets.coronaTex,
        size: 0.09,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    host.vaultGroup.add(host.sliceMotes);

    const dropPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI;
      const r =
        i === 0 || i === 40
          ? 0
          : Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.72) * 0.56;
      const y = -Math.cos(t) * 0.84 + 0.08;
      dropPts.push(new THREE.Vector2(r, y));
    }
    const dropCutGeo = new THREE.LatheGeometry(dropPts, 48, 0, Math.PI * 1.42);
    dropCutGeo.rotateZ(-Math.PI / 2);
    host.droplet4DHull = new THREE.Mesh(
      dropCutGeo,
      createRegisteredShaderMaterial(
        "droplet.mirror4d",
        {
          uMilkyWayMap: { value: assets.milkyWayTex },
          uHasMilkyWayMap: { value: assets.milkyWayTex.image ? 1 : 0 },
          uTime: ctx.uGlobalTime,
        },
        { side: THREE.DoubleSide },
      ),
    );
    // Glowing beveled strong-interaction cross-section cutaway rims along both cut meridians
    const cutRimMat = new THREE.MeshStandardMaterial({
      color: "#a8ecff",
      emissive: "#38c4ff",
      emissiveIntensity: 1.55,
      metalness: 0.82,
      roughness: 0.16,
      envMap: assets.envMap,
    });
    for (const phi of [0, Math.PI * 1.42]) {
      const curvePts = dropPts.map((pt) => {
        // Match LatheGeometry (r*sin(phi), y, r*cos(phi)) followed by rotateZ(-PI/2) => (y, -r*sin(phi), r*cos(phi))
        return new THREE.Vector3(pt.y, -pt.x * Math.sin(phi), pt.x * Math.cos(phi));
      });
      const rimCurve = new THREE.CatmullRomCurve3(curvePts);
      const rimTube = new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 36, 0.015, 8, false), cutRimMat);
      host.droplet4DHull.add(rimTube);
    }
    host.vaultGroup.add(host.droplet4DHull);

    host.vaultSliceRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({ color: PALETTE.amber }),
    );
    host.vaultSliceRing.rotation.x = Math.PI / 2;
    host.vaultGroup.add(host.vaultSliceRing);

    // Multi-layered concentric 4D strong-force field generator & quark-gluon core inside cutaway Droplet
    const coilGoldMat = new THREE.MeshStandardMaterial({
      color: "#e2b25c",
      emissive: "#6b4310",
      emissiveIntensity: 0.42,
      normalMap: assets.metalNormalTex,
      roughness: 0.22,
      metalness: 0.90,
      envMap: assets.envMap,
      envMapIntensity: 1.5,
    });
    const coilChromeMat = new THREE.MeshStandardMaterial({
      color: "#9fd6f4",
      emissive: "#2674a6",
      emissiveIntensity: 0.62,
      roughness: 0.18,
      metalness: 0.88,
      envMap: assets.envMap,
      envMapIntensity: 1.4,
    });
    const fluxNodeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.2, 2.8) });
    // Concentric accelerator coils + orthogonal strong-interaction containment rings
    const coilSpecs: readonly [number, number, number, number, number, boolean][] = [
      [0.32, 0.014, 0.28, 0.15, 0.0, true],
      [0.26, 0.011, 1.32, 0.55, 0.4, false],
      [0.21, 0.010, -0.78, 1.12, 0.8, true],
      [0.16, 0.008, 0.52, -0.95, 1.2, false],
    ];
    for (const [rad, tube, rx, ry, rz, isGold] of coilSpecs) {
      const mRing = new THREE.Mesh(
        new THREE.TorusGeometry(rad, tube, 12, 56),
        isGold ? coilGoldMat : coilChromeMat,
      );
      mRing.rotation.set(rx, ry, rz);
      host.vaultCore.add(mRing);
    }
    // Faceted geodesic strong-force cage + radial magnetic-flux pylons + 12 gluon-flux nodes
    const cageMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.185, 0),
      new THREE.MeshBasicMaterial({
        color: "#7ae2ff",
        wireframe: true,
        transparent: true,
        opacity: 0.58,
      }),
    );
    host.vaultCore.add(cageMesh);
    const pylonGeo = new THREE.CylinderGeometry(0.006, 0.011, 0.34, 8);
    for (let p = 0; p < 3; p++) {
      const pylon = new THREE.Mesh(pylonGeo, coilChromeMat);
      if (p === 0) pylon.rotation.z = Math.PI / 2;
      else if (p === 2) pylon.rotation.x = Math.PI / 2;
      host.vaultCore.add(pylon);
    }
    // 12 gluon-flux nodes share one geometry in a single InstancedMesh draw call
    const fluxNodes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.016, 10, 8), fluxNodeMat, 12);
    const fluxDummy = new THREE.Object3D();
    for (let n = 0; n < 12; n++) {
      const ang = (n / 12) * Math.PI * 2;
      fluxDummy.position.set(Math.cos(ang) * 0.32, Math.sin(ang * 2) * 0.05, Math.sin(ang) * 0.32);
      fluxDummy.updateMatrix();
      fluxNodes.setMatrixAt(n, fluxDummy.matrix);
    }
    fluxNodes.instanceMatrix.needsUpdate = true;
    host.vaultCore.add(fluxNodes);
    // Pulsating inner quark-gluon singularity core
    host.vaultCore.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.115, 24, 18),
        createWaveShellMaterial(new THREE.Color(0.58, 1.38, 1.85), 0.92),
      ),
      new THREE.Mesh(
        new THREE.SphereGeometry(0.062, 18, 14),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.85, 1.15) }),
      ),
    );
    host.vaultGroup.add(host.vaultCore);

    // Book III 4D Tomb megastructure: 3 nested ancient bronze/obsidian ring arcs with fractured monolith end-caps & drifting shards
    const tombMat = new THREE.MeshStandardMaterial({
      color: "#c8a464",
      metalness: 0.88,
      roughness: 0.28,
      emissive: "#523a12",
      emissiveIntensity: 0.42,
      envMap: assets.envMap,
    });
    const tombObsidianMat = new THREE.MeshStandardMaterial({
      color: "#2b3240",
      metalness: 0.78,
      roughness: 0.34,
      emissive: "#16243a",
      emissiveIntensity: 0.32,
      envMap: assets.envMap,
    });
    const shardGeo = new THREE.DodecahedronGeometry(0.055, 0);
    // Fractured end-caps + drifting shards are baked into two InstancedMeshes (bronze / obsidian),
    // one draw call per material instead of 36 individual meshes.
    const shardMatrices: { mat: THREE.Material; arc: THREE.Object3D; local: THREE.Matrix4 }[] = [];
    const shardDummy = new THREE.Object3D();
    const addFracturedEndShards = (
      arc: THREE.Object3D,
      radius: number,
      arcAngle: number,
      matA: THREE.Material,
      matB: THREE.Material,
      seedBase: number,
    ) => {
      const bake = (mat: THREE.Material) => {
        shardDummy.updateMatrix();
        shardMatrices.push({ mat, arc, local: shardDummy.matrix.clone() });
      };
      for (const endAng of [0, arcAngle]) {
        const dirSign = endAng === 0 ? -1 : 1;
        // Jagged fractured end-cap slab sealing the open torus break
        shardDummy.position.set(Math.cos(endAng) * radius, Math.sin(endAng) * radius, 0);
        shardDummy.scale.set(1.25, 0.78, 0.95);
        shardDummy.rotation.set(seedBase * 0.7, endAng, seedBase * 1.1);
        bake(matA);
        // 3 drifting broken monolith shards trailing off each fractured arc tip
        for (let s = 1; s <= 3; s++) {
          const sa = endAng + dirSign * (0.045 * s + 0.015 * ((seedBase + s) % 3));
          const sr = radius + ((s % 2 === 0 ? 1 : -1) * 0.045 * s);
          shardDummy.position.set(Math.cos(sa) * sr, Math.sin(sa) * sr, (s - 2) * 0.065);
          const sc = (0.78 - s * 0.16) * (radius / 1.8);
          shardDummy.scale.set(sc * 1.4, sc * 0.62, sc * 0.85);
          shardDummy.rotation.set(s * 1.2 + seedBase, sa * 2.1, s * 0.8);
          bake(s % 2 === 0 ? matB : matA);
        }
      }
    };
    const shardWorld = new THREE.Matrix4();
    const bakeShardInstances = (root: THREE.Object3D) => {
      for (const mat of [tombMat, tombObsidianMat]) {
        const entries = shardMatrices.filter((e) => e.mat === mat);
        const inst = new THREE.InstancedMesh(shardGeo, mat, entries.length);
        entries.forEach(({ arc, local }, i) => {
          if (arc === root) {
            inst.setMatrixAt(i, local);
          } else {
            arc.updateMatrix();
            shardWorld.multiplyMatrices(arc.matrix, local);
            inst.setMatrixAt(i, shardWorld);
          }
        });
        inst.instanceMatrix.needsUpdate = true;
        root.add(inst);
      }
    };

    // Book III outer tomb arc: slim luminous depth-faded spectral filament (75% thinner than
    // the legacy matte-tan cardboard ribbon) so the 4D fragment & collapse dominate the frame.
    const tombFilamentGeo = new THREE.TorusGeometry(2.15, 0.008, 8, 96, Math.PI * 1.62);
    {
      const uvAttr = tombFilamentGeo.attributes.uv as THREE.BufferAttribute;
      const filCol = new Float32Array(uvAttr.count * 3);
      const spectral = new THREE.Color();
      for (let i = 0; i < uvAttr.count; i++) {
        const t = uvAttr.getX(i);
        spectral.setHSL(0.52 - 0.52 * t + 0.06 * Math.sin(t * Math.PI * 4), 0.85, 0.62);
        filCol[i * 3] = spectral.r;
        filCol[i * 3 + 1] = spectral.g;
        filCol[i * 3 + 2] = spectral.b;
      }
      tombFilamentGeo.setAttribute("color", new THREE.BufferAttribute(filCol, 3));
    }
    host.tombRing = new THREE.Mesh(
      tombFilamentGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    host.tombRing.rotation.set(0.38, -0.45, 0.18);
    addFracturedEndShards(host.tombRing, 2.15, Math.PI * 1.62, tombMat, tombObsidianMat, 1);

    const tombMidArc = new THREE.Mesh(
      new THREE.TorusGeometry(1.78, 0.008, 8, 72, Math.PI * 1.38),
      tombObsidianMat,
    );
    tombMidArc.rotation.set(-0.62, 0.54, 1.15);
    addFracturedEndShards(tombMidArc, 1.78, Math.PI * 1.38, tombObsidianMat, tombMat, 4);

    const tombInnerArc = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.007, 8, 64, Math.PI * 1.18),
      tombMat,
    );
    tombInnerArc.rotation.set(0.84, 0.78, -0.48);
    addFracturedEndShards(tombInnerArc, 1.42, Math.PI * 1.18, tombMat, tombObsidianMat, 7);
    host.tombRing.add(tombMidArc, tombInnerArc);
    bakeShardInstances(host.tombRing);
    host.vaultGroup.add(host.tombRing);

    // Book III 4D Tomb "drying puddle" evaporating 4D-bubble horizon filament (slim luminous ring, zero matte cardboard band)
    host.tombEvapMat = new THREE.MeshBasicMaterial({
      color: "#7cd8ff",
      transparent: true,
      opacity: 0.30,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    host.tombEvapRing = new THREE.Mesh(
      new THREE.RingGeometry(2.14, 2.165, 96),
      host.tombEvapMat,
    );
    host.tombEvapRing.rotation.set(0.38, -0.45, 0.18);
    host.vaultGroup.add(host.tombEvapRing);

    host.blueSpaceMount.position.set(-1.72, 0.42, 0.78);
    host.blueSpaceMount.rotation.set(0.08, -0.34, -0.06);
    const vaultKeyLight = new THREE.PointLight("#d8eeff", 3.4, 12, 1.2);
    vaultKeyLight.position.set(-1.2, 1.4, 2.2);
    host.vaultGroup.add(host.blueSpaceMount, vaultKeyLight);
    void assets
      .loadNormalizedGLB("./models/natural_selection_cruiser.glb", 0.78)
      .then((cruiser) => {
        if (!cruiser || host.disposed) return;
        host.blueSpaceMount.add(cruiser);
      });

    host.slice4DGroup.add(host.vaultGroup);

    // Start all 4D sub-assemblies hidden until DimensionsScene syncs exact visibility for the active mode/object.
    host.polytopeStruts.visible = false;
    host.polytopeBeads.visible = false;
    host.sliceSolidMesh.visible = false;
    host.sliceEdgeLines.visible = false;
    host.sliceRefRing.visible = false;
    host.hopfGroup.visible = false;
    host.vaultGroup.visible = false;
    host.droplet4DHull.visible = false;
    host.vaultCore.visible = false;
  }

  updatePolytopeSlice(state: ObservatoryState, angles: RotationAngles4D): void {
    const host = this.host;
    const poly = POLYTOPES_4D[state.dimObject as PolytopeId];
    const sliceKey = `${state.dimObject}:${Math.round(angles.xw * 10000)}:${Math.round(angles.yw * 10000)}:${Math.round(angles.zw * 10000)}:${Math.round(angles.yz * 10000)}:${Math.round(state.sliceW * 10000)}`;
    if (sliceKey === this.lastSliceCacheKey) return;
    this.lastSliceCacheKey = sliceKey;

    const vCount = poly.vertices.length;
    const eCount = poly.edges.length;

    for (let i = 0; i < vCount; i++) {
      rotate4DFull(poly.vertices[i], angles, this.tmpRot4[i]);
      project4Dto3D(this.tmpRot4[i], 3.3, this.tmpProj3[i]);
    }

    host.polytopeStruts.count = eCount;
    for (let eIdx = 0; eIdx < eCount; eIdx++) {
      const [i, j] = poly.edges[eIdx];
      const wi = THREE.MathUtils.clamp((this.tmpRot4[i][3] + 1.5) / 3.0, 0, 1);
      const wj = THREE.MathUtils.clamp((this.tmpRot4[j][3] + 1.5) / 3.0, 0, 1);
      const wMid = (wi + wj) * 0.5;
      host.tmpA.set(this.tmpProj3[i][0], this.tmpProj3[i][1], this.tmpProj3[i][2]);
      host.tmpB.set(this.tmpProj3[j][0], this.tmpProj3[j][1], this.tmpProj3[j][2]);
      this.tmpDir.copy(host.tmpB).sub(host.tmpA);
      const len = Math.max(0.001, this.tmpDir.length());
      this.dummy.position.copy(host.tmpA).addScaledVector(this.tmpDir, 0.5);
      this.tmpDir.divideScalar(len);
      if (this.tmpUp.dot(this.tmpDir) < -0.999) {
        this.dummy.quaternion.set(1, 0, 0, 0);
      } else {
        this.dummy.quaternion.setFromUnitVectors(this.tmpUp, this.tmpDir);
      }
      this.dummy.scale.set(0.34 + wMid * 0.9, len, 0.34 + wMid * 0.9);
      this.dummy.updateMatrix();
      host.polytopeStruts.setMatrixAt(eIdx, this.dummy.matrix);
      this.tmpColC
        .copy(this.tmpColA)
        .lerp(this.tmpColB, wMid)
        .multiplyScalar(0.30 + wMid * 1.0);
      host.polytopeStruts.setColorAt(eIdx, this.tmpColC);
    }
    host.polytopeStruts.instanceMatrix.needsUpdate = true;
    if (host.polytopeStruts.instanceColor) {
      host.polytopeStruts.instanceColor.needsUpdate = true;
    }

    host.polytopeBeads.count = vCount;
    for (let i = 0; i < vCount; i++) {
      const wi = THREE.MathUtils.clamp((this.tmpRot4[i][3] + 1.5) / 3.0, 0, 1);
      this.tmpColC
        .copy(this.tmpColA)
        .lerp(this.tmpColB, wi)
        .multiplyScalar(0.38 + wi * 1.15);
      this.dummy.position.set(
        this.tmpProj3[i][0],
        this.tmpProj3[i][1],
        this.tmpProj3[i][2],
      );
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(0.40 + wi * 0.75);
      this.dummy.updateMatrix();
      host.polytopeBeads.setMatrixAt(i, this.dummy.matrix);
      host.polytopeBeads.setColorAt(i, this.tmpColC);
    }
    host.polytopeBeads.instanceMatrix.needsUpdate = true;
    if (host.polytopeBeads.instanceColor) {
      host.polytopeBeads.instanceColor.needsUpdate = true;
    }

    const slice = slicePolytope4D(poly, angles, state.sliceW, 0.72);
    const prevStats = state.dimSliceStats;
    if (
      !prevStats ||
      prevStats.vCount !== slice.vCount ||
      prevStats.eCount !== slice.eCount ||
      prevStats.fCount !== slice.fCount ||
      prevStats.euler3D !== slice.euler3D
    ) {
      useObservatoryStore.getState().patch({
        dimSliceStats: {
          vCount: slice.vCount,
          eCount: slice.eCount,
          fCount: slice.fCount,
          euler3D: slice.euler3D,
        },
      });
    }
    host.sliceSolidMat.uniforms.uSliceW.value = state.sliceW;
    const triVerts = Math.min(MAX_SLICE_VERTS, Math.floor(slice.positions.length / 3));
    if (triVerts >= 3) {
      const posAttr = host.sliceSolidGeo.getAttribute("position") as THREE.BufferAttribute;
      const normAttr = host.sliceSolidGeo.getAttribute("normal") as THREE.BufferAttribute;
      (posAttr.array as Float32Array).set(slice.positions.subarray(0, triVerts * 3));
      (normAttr.array as Float32Array).set(slice.normals.subarray(0, triVerts * 3));
      this.smoothSliceNormals(
        posAttr.array as Float32Array,
        normAttr.array as Float32Array,
        triVerts,
      );
      posAttr.needsUpdate = true;
      normAttr.needsUpdate = true;
    }
    host.sliceSolidGeo.setDrawRange(0, triVerts);

    const edgeVerts = Math.min(
      MAX_SLICE_EDGE_VERTS,
      Math.floor(slice.edgePositions.length / 3),
    );
    if (edgeVerts >= 2) {
      const eAttr = host.sliceEdgeGeo.getAttribute("position") as THREE.BufferAttribute;
      (eAttr.array as Float32Array).set(slice.edgePositions.subarray(0, edgeVerts * 3));
      eAttr.needsUpdate = true;
    }
    host.sliceEdgeGeo.setDrawRange(0, edgeVerts);
  }

  /** Area-weighted smooth vertex normals across duplicated slice vertices (kills faceted CAD look). */
  private smoothSliceNormals(
    posArr: Float32Array,
    normArr: Float32Array,
    vertCount: number,
  ): void {
    const q = 8192;
    const acc = new Map<string, [number, number, number, number]>();
    const keys = new Array<string>(vertCount);
    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const key = `${Math.round(posArr[o] * q)},${Math.round(posArr[o + 1] * q)},${Math.round(posArr[o + 2] * q)}`;
      keys[i] = key;
      const e = acc.get(key);
      if (e) {
        e[0] += normArr[o];
        e[1] += normArr[o + 1];
        e[2] += normArr[o + 2];
        e[3] += 1;
      } else {
        acc.set(key, [normArr[o], normArr[o + 1], normArr[o + 2], 1]);
      }
    }
    for (let i = 0; i < vertCount; i++) {
      const e = acc.get(keys[i]);
      if (!e) continue;
      const o = i * 3;
      const inv = 1 / Math.max(1e-6, Math.hypot(e[0], e[1], e[2]));
      normArr[o] = e[0] * inv;
      normArr[o + 1] = e[1] * inv;
      normArr[o + 2] = e[2] * inv;
    }
  }

  updateHopfFibration(angles: RotationAngles4D): void {
    // Cache Hopf fibers when 4D rotation angles are unchanged (zero redundant CPU recomputation while paused)
    if (
      Number.isFinite(this.lastHopfAngles.xw) &&
      Math.abs(angles.xw - this.lastHopfAngles.xw) <= 1e-4 &&
      Math.abs(angles.yw - this.lastHopfAngles.yw) <= 1e-4 &&
      Math.abs(angles.zw - this.lastHopfAngles.zw) <= 1e-4 &&
      Math.abs(angles.xy - this.lastHopfAngles.xy) <= 1e-4 &&
      Math.abs(angles.yz - this.lastHopfAngles.yz) <= 1e-4
    ) {
      return;
    }
    this.lastHopfAngles = {
      xw: angles.xw,
      yw: angles.yw,
      zw: angles.zw,
      xy: angles.xy,
      yz: angles.yz,
    };
    writeHopfFibrationSegments(
      angles,
      this.hopfSegBuf,
      HOPF_LAT,
      HOPF_PER,
      HOPF_STEPS,
      0.92,
      1.45,
    );
    const segBuf = this.hopfSegBuf;
    const posAttr = this.hopfTubeGeo.getAttribute("position") as THREE.BufferAttribute;
    const normAttr = this.hopfTubeGeo.getAttribute("normal") as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const normArr = normAttr.array as Float32Array;
    const invSteps = 1 / HOPF_STEPS;

    for (let f = 0; f < HOPF_FIBER_COUNT; f++) {
      const fSegBase = f * HOPF_STEPS * 6;
      // Fiber centroid inside the convex projected Villarceau ellipse guarantees a C^infty seam-free normal frame
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (let s = 0; s < HOPF_STEPS; s++) {
        const pOff = fSegBase + s * 6;
        cx += segBuf[pOff];
        cy += segBuf[pOff + 1];
        cz += segBuf[pOff + 2];
      }
      cx *= invSteps;
      cy *= invSteps;
      cz *= invSteps;

      const fVertBase = f * HOPF_VERTS_PER_FIBER * 3;
      for (let s = 0; s < HOPF_STEPS; s++) {
        const sPrev = s === 0 ? HOPF_STEPS - 1 : s - 1;
        const sNext = s === HOPF_STEPS - 1 ? 0 : s + 1;
        const curOff = fSegBase + s * 6;
        const prevOff = fSegBase + sPrev * 6;
        const nextOff = fSegBase + sNext * 6;

        const px = segBuf[curOff];
        const py = segBuf[curOff + 1];
        const pz = segBuf[curOff + 2];

        let tx = segBuf[nextOff] - segBuf[prevOff];
        let ty = segBuf[nextOff + 1] - segBuf[prevOff + 1];
        let tz = segBuf[nextOff + 2] - segBuf[prevOff + 2];
        const tLen = Math.hypot(tx, ty, tz);
        if (tLen > 1e-6) {
          tx /= tLen;
          ty /= tLen;
          tz /= tLen;
        } else {
          tx = 1;
          ty = 0;
          tz = 0;
        }

        // Project centroid-outward vector orthogonal to tangent T
        const rx = px - cx;
        const ry = py - cy;
        const rz = pz - cz;
        const rDotT = rx * tx + ry * ty + rz * tz;
        let nx = rx - tx * rDotT;
        let ny = ry - ty * rDotT;
        let nz = rz - tz * rDotT;
        let nLen = Math.hypot(nx, ny, nz);
        if (nLen <= 1e-5) {
          // Fallback orthogonal basis if fiber momentarily passes through centroid
          const ax = Math.abs(ty) > 0.9 ? 1 : 0;
          const ay = Math.abs(ty) > 0.9 ? 0 : 1;
          nx = ty * 0 - tz * ay;
          ny = tz * ax - tx * 0;
          nz = tx * ay - ty * ax;
          nLen = Math.max(1e-6, Math.hypot(nx, ny, nz));
        }
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;

        // Right-handed binormal B = T x N
        const bx = ty * nz - tz * ny;
        const by = tz * nx - tx * nz;
        const bz = tx * ny - ty * nx;

        const ringOff = fVertBase + s * HOPF_RADIAL_SEGS * 3;
        for (let k = 0; k < HOPF_RADIAL_SEGS; k++) {
          const ca = HOPF_COS[k];
          const sa = HOPF_SIN[k];
          const vnx = ca * nx + sa * bx;
          const vny = ca * ny + sa * by;
          const vnz = ca * nz + sa * bz;
          const dst = ringOff + k * 3;
          normArr[dst] = vnx;
          normArr[dst + 1] = vny;
          normArr[dst + 2] = vnz;
          posArr[dst] = px + vnx * HOPF_TUBE_RADIUS;
          posArr[dst + 1] = py + vny * HOPF_TUBE_RADIUS;
          posArr[dst + 2] = pz + vnz * HOPF_TUBE_RADIUS;
        }
      }
    }
    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  }
}
