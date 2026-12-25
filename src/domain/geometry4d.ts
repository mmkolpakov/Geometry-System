/**
 * Exact 4D Euclidean Linear Algebra, SO(4) 6-plane rotations (incl. Clifford isoclinic),
 * Regular 4-Polytopes (8-cell Tesseract, 16-cell Orthoplex, 24-cell Icositetrachoron),
 * Stereographic Hopf Fibration / Clifford Torus, and Watertight 3D Hyperplane Cross-Sections.
 */

export type Vec4 = [number, number, number, number];
export type Vec3 = [number, number, number];
export type PolytopeId = "tesseract" | "cell16" | "cell24";

export interface SO4Angles {
  xy: number;
  xz: number;
  yz: number;
  xw: number;
  yw: number;
  zw: number;
}

export interface PolytopeCell4D {
  vertices: readonly number[];
  edges: readonly [number, number][];
  outwardNormal4: Vec4;
}

export interface Polytope4D {
  id: PolytopeId;
  vertices: readonly Vec4[];
  edges: readonly [number, number][];
  cells: readonly PolytopeCell4D[];
  boundingRadius: number;
  euler4D: number; // V - E + F - C == 0 for convex 4-polytopes
}

export interface HyperplaneSliceResult {
  /** Non-indexed triangle vertices (3 floats per vertex, CCW outward winding) */
  positions: Float32Array;
  /** Non-indexed outward vertex normals (3 floats per vertex) */
  normals: Float32Array;
  /** Line segment endpoint pairs forming the crisp 3D polyhedron edges */
  edgePositions: Float32Array;
  /** Distinct vertex coordinates on the slice polyhedron */
  vCount: number;
  eCount: number;
  fCount: number;
  euler3D: number;
}

function rotPlane(
  v: Vec4,
  i: number,
  j: number,
  angle: number,
): void {
  if (Math.abs(angle) < 1e-12) return;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const a = v[i];
  const b = v[j];
  v[i] = a * c - b * s;
  v[j] = a * s + b * c;
}

export function rotate4DFull(
  v: readonly [number, number, number, number],
  angles: Partial<SO4Angles>,
  out: Vec4 = [0, 0, 0, 0],
): Vec4 {
  out[0] = v[0];
  out[1] = v[1];
  out[2] = v[2];
  out[3] = v[3];
  if (angles.xy) rotPlane(out, 0, 1, angles.xy);
  if (angles.xz) rotPlane(out, 0, 2, angles.xz);
  if (angles.yz) rotPlane(out, 1, 2, angles.yz);
  if (angles.xw) rotPlane(out, 0, 3, angles.xw);
  if (angles.yw) rotPlane(out, 1, 3, angles.yw);
  if (angles.zw) rotPlane(out, 2, 3, angles.zw);
  return out;
}

function dot4(a: Vec4, b: Vec4): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

function buildCellsFromFacetNormals(
  vertices: readonly Vec4[],
  edges: readonly [number, number][],
  facetNormals: readonly Vec4[],
): PolytopeCell4D[] {
  const cells: PolytopeCell4D[] = [];
  for (const n of facetNormals) {
    let maxD = -Infinity;
    for (const v of vertices) {
      const d = dot4(v, n);
      if (d > maxD) maxD = d;
    }
    const tol = 1e-4;
    const cellVertSet = new Set<number>();
    for (let i = 0; i < vertices.length; i++) {
      if (Math.abs(dot4(vertices[i], n) - maxD) < tol) {
        cellVertSet.add(i);
      }
    }
    const cellEdges: [number, number][] = [];
    for (const [a, b] of edges) {
      if (cellVertSet.has(a) && cellVertSet.has(b)) {
        cellEdges.push([a, b]);
      }
    }
    cells.push({
      vertices: Array.from(cellVertSet),
      edges: cellEdges,
      outwardNormal4: n,
    });
  }
  return cells;
}

function createTesseract(): Polytope4D {
  const vertices: Vec4[] = Array.from({ length: 16 }, (_, i) => [
    i & 1 ? 1 : -1,
    i & 2 ? 1 : -1,
    i & 4 ? 1 : -1,
    i & 8 ? 1 : -1,
  ]);
  const edges: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i | (1 << bit);
      if (j > i) edges.push([i, j]);
    }
  }
  const facetNormals: Vec4[] = [
    [1, 0, 0, 0], [-1, 0, 0, 0],
    [0, 1, 0, 0], [0, -1, 0, 0],
    [0, 0, 1, 0], [0, 0, -1, 0],
    [0, 0, 0, 1], [0, 0, 0, -1],
  ];
  return {
    id: "tesseract",
    vertices,
    edges,
    cells: buildCellsFromFacetNormals(vertices, edges, facetNormals),
    boundingRadius: 2.0,
    euler4D: 0,
  };
}

function create16Cell(): Polytope4D {
  const s = 1.65;
  const vertices: Vec4[] = [
    [s, 0, 0, 0], [-s, 0, 0, 0],
    [0, s, 0, 0], [0, -s, 0, 0],
    [0, 0, s, 0], [0, 0, -s, 0],
    [0, 0, 0, s], [0, 0, 0, -s],
  ];
  const edges: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    for (let j = i + 1; j < 8; j++) {
      // Opposite vertex pairs (0,1), (2,3), (4,5), (6,7) do not share an edge
      if ((i >> 1) !== (j >> 1)) edges.push([i, j]);
    }
  }
  const facetNormals: Vec4[] = [];
  for (let mask = 0; mask < 16; mask++) {
    facetNormals.push([
      (mask & 1 ? 1 : -1) * 0.5,
      (mask & 2 ? 1 : -1) * 0.5,
      (mask & 4 ? 1 : -1) * 0.5,
      (mask & 8 ? 1 : -1) * 0.5,
    ]);
  }
  return {
    id: "cell16",
    vertices,
    edges,
    cells: buildCellsFromFacetNormals(vertices, edges, facetNormals),
    boundingRadius: s,
    euler4D: 0,
  };
}

function create24Cell(): Polytope4D {
  const scale = 1.15;
  const vertices: Vec4[] = [];
  for (let a = 0; a < 4; a++) {
    for (let b = a + 1; b < 4; b++) {
      for (const sa of [-1, 1]) {
        for (const sb of [-1, 1]) {
          const v: Vec4 = [0, 0, 0, 0];
          v[a] = sa * scale;
          v[b] = sb * scale;
          vertices.push(v);
        }
      }
    }
  }
  // Edge length squared between adjacent vertices of 24-cell is 2 * scale^2
  const targetDistSq = 2 * scale * scale;
  const edges: [number, number][] = [];
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      const dx = vertices[i][0] - vertices[j][0];
      const dy = vertices[i][1] - vertices[j][1];
      const dz = vertices[i][2] - vertices[j][2];
      const dw = vertices[i][3] - vertices[j][3];
      if (Math.abs(dx * dx + dy * dy + dz * dz + dw * dw - targetDistSq) < 1e-4) {
        edges.push([i, j]);
      }
    }
  }
  const facetNormals: Vec4[] = [
    [1, 0, 0, 0], [-1, 0, 0, 0],
    [0, 1, 0, 0], [0, -1, 0, 0],
    [0, 0, 1, 0], [0, 0, -1, 0],
    [0, 0, 0, 1], [0, 0, 0, -1],
  ];
  for (let mask = 0; mask < 16; mask++) {
    facetNormals.push([
      (mask & 1 ? 1 : -1) * 0.5,
      (mask & 2 ? 1 : -1) * 0.5,
      (mask & 4 ? 1 : -1) * 0.5,
      (mask & 8 ? 1 : -1) * 0.5,
    ]);
  }
  return {
    id: "cell24",
    vertices,
    edges,
    cells: buildCellsFromFacetNormals(vertices, edges, facetNormals),
    boundingRadius: scale * Math.SQRT2,
    euler4D: 0,
  };
}

export const POLYTOPES_4D: Record<PolytopeId, Polytope4D> = {
  tesseract: createTesseract(),
  cell16: create16Cell(),
  cell24: create24Cell(),
};

/**
 * Computes the exact watertight 3D convex polyhedron cross-section of a 4D regular polytope
 * cut by the hyperplane `w = wSlice` after SO(4) rotation.
 * Handles vertex, edge, and coplanar-cell hyperplane degeneracies via scale-relative epsilon
 * and deterministic vertex quantization deduplication.
 */
export function slicePolytope4D(
  polytope: Polytope4D,
  angles: Partial<SO4Angles>,
  wSlice: number,
  worldScale = 0.72,
): HyperplaneSliceResult {
  const rotVerts: Vec4[] = polytope.vertices.map((v) => rotate4DFull(v, angles));
  const eps = 1e-5 * polytope.boundingRadius;
  const qScale = 1 / (1.5e-4 * polytope.boundingRadius);

  const globalVerts: Vec3[] = [];
  const vertKeyToIdx = new Map<string, number>();
  const uniqueEdgeKeys = new Set<string>();
  const seenPolyKeys = new Set<string>();
  const facePolys: number[][] = [];

  const internPoint = (p: Vec3): number => {
    const kx = Math.round(p[0] * qScale);
    const ky = Math.round(p[1] * qScale);
    const kz = Math.round(p[2] * qScale);
    const key = `${kx},${ky},${kz}`;
    const existing = vertKeyToIdx.get(key);
    if (existing !== undefined) return existing;
    const idx = globalVerts.length;
    globalVerts.push(p);
    vertKeyToIdx.set(key, idx);
    return idx;
  };

  for (const cell of polytope.cells) {
    // Skip cells strictly on one side of the w = wSlice hyperplane (or coplanar face-only hits)
    let minW = Infinity;
    let maxW = -Infinity;
    for (const vi of cell.vertices) {
      const w = rotVerts[vi][3];
      if (w < minW) minW = w;
      if (w > maxW) maxW = w;
    }
    if (wSlice < minW - eps || wSlice > maxW + eps) continue;
    // Coplanar boundary cell lies completely in w = wSlice (skip flat facet duplicate)
    if (maxW - minW < eps * 2) continue;

    const polyIndices: number[] = [];
    const seenLocal = new Set<number>();

    for (const [ia, ib] of cell.edges) {
      const va = rotVerts[ia];
      const vb = rotVerts[ib];
      const wa = va[3] - wSlice;
      const wb = vb[3] - wSlice;

      let p3: Vec3 | null = null;
      if (Math.abs(wa) <= eps && Math.abs(wb) <= eps) {
        for (const vEnd of [va, vb]) {
          const gIdx = internPoint([vEnd[0] * worldScale, vEnd[1] * worldScale, vEnd[2] * worldScale]);
          if (!seenLocal.has(gIdx)) {
            seenLocal.add(gIdx);
            polyIndices.push(gIdx);
          }
        }
        continue;
      } else if (Math.abs(wa) <= eps) {
        p3 = [va[0] * worldScale, va[1] * worldScale, va[2] * worldScale];
      } else if (Math.abs(wb) <= eps) {
        p3 = [vb[0] * worldScale, vb[1] * worldScale, vb[2] * worldScale];
      } else if ((wa < 0 && wb > 0) || (wa > 0 && wb < 0)) {
        const t = wa / (wa - wb);
        p3 = [
          (va[0] + (vb[0] - va[0]) * t) * worldScale,
          (va[1] + (vb[1] - va[1]) * t) * worldScale,
          (va[2] + (vb[2] - va[2]) * t) * worldScale,
        ];
      }

      if (p3) {
        const gIdx = internPoint(p3);
        if (!seenLocal.has(gIdx)) {
          seenLocal.add(gIdx);
          polyIndices.push(gIdx);
        }
      }
    }

    if (polyIndices.length < 3) continue;

    const polyKey = [...polyIndices].sort((a, b) => a - b).join(",");
    if (seenPolyKeys.has(polyKey)) continue;
    seenPolyKeys.add(polyKey);
    facePolys.push(polyIndices);
  }

  const triPos: number[] = [];
  const triNorm: number[] = [];
  const edgePos: number[] = [];
  let fCount = 0;

  if (globalVerts.length === 0 || facePolys.length === 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      edgePositions: new Float32Array(0),
      vCount: 0,
      eCount: 0,
      fCount: 0,
      euler3D: 0,
    };
  }

  // Exact open-interior reference point of the 3D convex slice polyhedron (works even when 0,0,0 is outside)
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const gv of globalVerts) {
    sx += gv[0];
    sy += gv[1];
    sz += gv[2];
  }
  sx /= globalVerts.length;
  sy /= globalVerts.length;
  sz /= globalVerts.length;

  for (const polyIndices of facePolys) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (const gi of polyIndices) {
      cx += globalVerts[gi][0];
      cy += globalVerts[gi][1];
      cz += globalVerts[gi][2];
    }
    cx /= polyIndices.length;
    cy /= polyIndices.length;
    cz /= polyIndices.length;

    const p0 = globalVerts[polyIndices[0]];
    const u0 = p0[0] - cx;
    const u1 = p0[1] - cy;
    const u2 = p0[2] - cz;
    const uLen = Math.hypot(u0, u1, u2);
    if (uLen < 1e-6) continue;
    const e1: Vec3 = [u0 / uLen, u1 / uLen, u2 / uLen];

    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let k = 1; k < polyIndices.length; k++) {
      const pk = globalVerts[polyIndices[k]];
      const vx = pk[0] - cx;
      const vy = pk[1] - cy;
      const vz = pk[2] - cz;
      const crx = e1[1] * vz - e1[2] * vy;
      const cry = e1[2] * vx - e1[0] * vz;
      const crz = e1[0] * vy - e1[1] * vx;
      const cLen = Math.hypot(crx, cry, crz);
      if (cLen > 1e-5) {
        nx = crx / cLen;
        ny = cry / cLen;
        nz = crz / cLen;
        break;
      }
    }
    if (Math.hypot(nx, ny, nz) < 0.5) continue;

    // Orient facet outward relative to true slice interior centroid (sx, sy, sz)
    if (nx * (cx - sx) + ny * (cy - sy) + nz * (cz - sz) < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    // e2 = cross(n, e1) completes right-handed frame so sorting by angle gives CCW outward winding
    const e2: Vec3 = [
      ny * e1[2] - nz * e1[1],
      nz * e1[0] - nx * e1[2],
      nx * e1[1] - ny * e1[0],
    ];

    const sorted = polyIndices
      .map((gi) => {
        const pt = globalVerts[gi];
        const dx = pt[0] - cx;
        const dy = pt[1] - cy;
        const dz = pt[2] - cz;
        const ang = Math.atan2(dx * e2[0] + dy * e2[1] + dz * e2[2], dx * e1[0] + dy * e1[1] + dz * e1[2]);
        return { gi, ang };
      })
      .sort((a, b) => a.ang - b.ang);

    fCount++;
    const nPoly = sorted.length;
    const anchor = globalVerts[sorted[0].gi];
    for (let k = 1; k < nPoly - 1; k++) {
      const pa = globalVerts[sorted[k].gi];
      const pb = globalVerts[sorted[k + 1].gi];
      triPos.push(
        anchor[0], anchor[1], anchor[2],
        pa[0], pa[1], pa[2],
        pb[0], pb[1], pb[2],
      );
      for (let rep = 0; rep < 3; rep++) {
        triNorm.push(nx, ny, nz);
      }
    }

    for (let k = 0; k < nPoly; k++) {
      const ia = sorted[k].gi;
      const ib = sorted[(k + 1) % nPoly].gi;
      const key = ia < ib ? `${ia}-${ib}` : `${ib}-${ia}`;
      if (!uniqueEdgeKeys.has(key)) {
        uniqueEdgeKeys.add(key);
        const pa = globalVerts[ia];
        const pb = globalVerts[ib];
        edgePos.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2]);
      }
    }
  }

  const vCount = globalVerts.length;
  const eCount = uniqueEdgeKeys.size;
  return {
    positions: new Float32Array(triPos),
    normals: new Float32Array(triNorm),
    edgePositions: new Float32Array(edgePos),
    vCount,
    eCount,
    fCount,
    euler3D: fCount > 0 ? vCount - eCount + fCount : 0,
  };
}

export interface HopfFiberSample {
  points: Vec3[];
  wCoords: number[];
  baseLat01: number;
}

/**
 * Computes the 4D -> 3D Hopf projection scale factor for a unit-sphere w-coordinate.
 * - `projectionPole <= 1.0` (default `1.0`): exact conformal stereographic projection `x_i / (1 - w)`
 *   with a GPU pole-exclusion horizon (`denom >= 0.12`).
 * - `projectionPole > 1.0` (e.g. `1.45`): C-infinity central 4D perspective projection from
 *   `(0, 0, 0, projectionPole)` strictly outside `S^3`, mapping every great-circle Hopf fiber
 *   to a bounded smooth ellipse with zero pole-clamp spikes under arbitrary `SO(4)` rotations.
 */
function hopfProjectionScale(w: number, worldScale: number, projectionPole: number): number {
  if (projectionPole > 1.0 + 1e-6) {
    return (worldScale * 1.42) / (projectionPole - w);
  }
  const rawDenom = 1.0 - w;
  const denom = rawDenom >= 0.12 ? rawDenom : 0.12;
  return (worldScale * 0.52) / denom;
}

/**
 * Generates stereographically projected linked fibers of the Hopf fibration S^1 -> S^3 -> S^2
 * rotated smoothly in SO(4) (arXiv:2003.09236). Points on S^3 always satisfy ||q||_4 == 1 before projection.
 */
export function buildHopfFibrationFibers(
  angles: Partial<SO4Angles>,
  latCircles = 4,
  fibersPerCircle = 8,
  stepsPerFiber = 36,
  worldScale = 0.85,
  projectionPole = 1.0,
): HopfFiberSample[] {
  const fibers: HopfFiberSample[] = [];
  const tmp4: Vec4 = [0, 0, 0, 0];

  for (let li = 0; li < latCircles; li++) {
    const latFrac = (li + 0.5) / latCircles;
    // Polar angle theta in (0, pi) on base S^2; eta = theta/2 controls Clifford torus radii
    const eta = latFrac * (Math.PI * 0.44) + 0.14;
    const r1 = Math.cos(eta);
    const r2 = Math.sin(eta);

    for (let fi = 0; fi < fibersPerCircle; fi++) {
      const basePhi = (fi / fibersPerCircle) * Math.PI * 2;
      const points: Vec3[] = [];
      const wCoords: number[] = [];

      for (let s = 0; s <= stepsPerFiber; s++) {
        const t = (s / stepsPerFiber) * Math.PI * 2;
        const p4: Vec4 = [
          r1 * Math.cos(t),
          r1 * Math.sin(t),
          r2 * Math.cos(t + basePhi),
          r2 * Math.sin(t + basePhi),
        ];
        rotate4DFull(p4, angles, tmp4);
        const k = hopfProjectionScale(tmp4[3], worldScale, projectionPole);
        points.push([tmp4[0] * k, tmp4[1] * k, tmp4[2] * k]);
        wCoords.push(tmp4[3]);
      }

      fibers.push({ points, wCoords, baseLat01: latFrac });
    }
  }
  return fibers;
}

/**
 * Allocation-free writer for batched THREE.LineSegments rendering of the Hopf fibration.
 * Writes `latCircles * fibersPerCircle * stepsPerFiber * 2` vertices (6 floats per segment) directly into `outPos`.
 */
export function writeHopfFibrationSegments(
  angles: Partial<SO4Angles>,
  outPos: Float32Array,
  latCircles = 4,
  fibersPerCircle = 8,
  stepsPerFiber = 96,
  worldScale = 0.92,
  projectionPole = 1.0,
): number {
  const p4: Vec4 = [0, 0, 0, 0];
  const tmp4: Vec4 = [0, 0, 0, 0];
  let ptr = 0;

  for (let li = 0; li < latCircles; li++) {
    const latFrac = (li + 0.5) / latCircles;
    const eta = latFrac * (Math.PI * 0.44) + 0.14;
    const r1 = Math.cos(eta);
    const r2 = Math.sin(eta);

    for (let fi = 0; fi < fibersPerCircle; fi++) {
      const basePhi = (fi / fibersPerCircle) * Math.PI * 2;
      let prevX = 0;
      let prevY = 0;
      let prevZ = 0;

      for (let s = 0; s <= stepsPerFiber; s++) {
        const t = (s / stepsPerFiber) * Math.PI * 2;
        p4[0] = r1 * Math.cos(t);
        p4[1] = r1 * Math.sin(t);
        p4[2] = r2 * Math.cos(t + basePhi);
        p4[3] = r2 * Math.sin(t + basePhi);
        rotate4DFull(p4, angles, tmp4);
        const k = hopfProjectionScale(tmp4[3], worldScale, projectionPole);
        const x = tmp4[0] * k;
        const y = tmp4[1] * k;
        const z = tmp4[2] * k;
        if (s > 0) {
          outPos[ptr++] = prevX;
          outPos[ptr++] = prevY;
          outPos[ptr++] = prevZ;
          outPos[ptr++] = x;
          outPos[ptr++] = y;
          outPos[ptr++] = z;
        }
        prevX = x;
        prevY = y;
        prevZ = z;
      }
    }
  }
  return ptr;
}
