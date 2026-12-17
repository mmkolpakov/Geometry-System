import { describe, expect, it } from "vitest";
import {
  POLYTOPES_4D,
  buildHopfFibrationFibers,
  rotate4DFull,
  slicePolytope4D,
  type Vec4,
} from "./geometry4d";

describe("4D Euclidean polytopes, SO(4) rotations & hyperplane slicer", () => {
  it("preserves Euclidean norm across arbitrary 6-plane SO(4) rotations", () => {
    const v: Vec4 = [1, -1, 1, -1];
    const rot = rotate4DFull(v, {
      xy: 0.7,
      xz: -0.4,
      yz: 1.1,
      xw: 0.9,
      yw: -0.5,
      zw: 1.3,
    });
    const normSq = rot[0] ** 2 + rot[1] ** 2 + rot[2] ** 2 + rot[3] ** 2;
    expect(normSq).toBeCloseTo(4.0, 10);
  });

  it("produces watertight 3D cross-sections with exact Euler characteristic chi = 2", () => {
    // 1. Axis-aligned w=0 slice through rotated tesseract -> octahedron or cube (chi = 2)
    const sliceA = slicePolytope4D(POLYTOPES_4D.tesseract, { xw: 0.65, yw: 0.4, zw: 0.35 }, 0.0);
    expect(sliceA.vCount).toBeGreaterThanOrEqual(4);
    expect(sliceA.fCount).toBeGreaterThanOrEqual(4);
    expect(sliceA.euler3D).toBe(2);

    // 2. Central slice through regular 16-cell (rotated) -> chi = 2
    const slice16 = slicePolytope4D(POLYTOPES_4D.cell16, { xw: 0.55, yw: 0.35, zw: 0.25 }, 0.15);
    expect(slice16.fCount).toBeGreaterThanOrEqual(4);
    expect(slice16.euler3D).toBe(2);

    // 3. Central slice through self-dual 24-cell -> chi = 2
    const slice24 = slicePolytope4D(POLYTOPES_4D.cell24, { xw: 0.42, yw: 0.51, zw: 0.35 }, 0.0);
    expect(slice24.fCount).toBeGreaterThanOrEqual(6);
    expect(slice24.euler3D).toBe(2);
  });

  it("safely deduplicates hyperplane degeneracies passing directly through vertices/edges", () => {
    // Unrotated tesseract at w = 0 cuts symmetrically across 8 parallel w-edges -> cube (V=8, E=12, F=6)
    const cubeSlice = slicePolytope4D(POLYTOPES_4D.tesseract, { xw: 0, yw: 0, zw: 0 }, 0.0);
    expect(cubeSlice.vCount).toBe(8);
    expect(cubeSlice.eCount).toBe(12);
    expect(cubeSlice.fCount).toBe(6);
    expect(cubeSlice.euler3D).toBe(2);

    // Vertex/coplanar degeneracy at w = 0 on unrotated 24-cell: slices right through 12 vertices (cuboctahedron!)
    const degen24 = slicePolytope4D(POLYTOPES_4D.cell24, { xw: 0, yw: 0, zw: 0 }, 0.0);
    expect(degen24.vCount).toBe(12);
    expect(degen24.eCount).toBe(24);
    expect(degen24.fCount).toBe(14);
    expect(degen24.euler3D).toBe(2);

    // Beyond bounding radius returns clean empty result
    const empty = slicePolytope4D(POLYTOPES_4D.tesseract, { xw: 0, yw: 0, zw: 0 }, 2.5);
    expect(empty.fCount).toBe(0);
    expect(empty.positions.length).toBe(0);
  });

  it("builds Hopf fibration fibers smoothly without NaN/Inf", () => {
    const fibers = buildHopfFibrationFibers({ xw: 0.8, yw: 0.4, zw: 0.35 }, 3, 6, 24, 0.85);
    expect(fibers).toHaveLength(18);
    for (const f of fibers) {
      expect(f.points).toHaveLength(25);
      for (let i = 0; i < f.points.length; i++) {
        const p = f.points[i];
        const w = f.wCoords[i];
        expect(Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isFinite(p[2])).toBe(true);
        if (w < 0.85) {
          const s = 0.85 * 0.52;
          const normSq = (p[0] / s) ** 2 + (p[1] / s) ** 2 + (p[2] / s) ** 2;
          expect(normSq).toBeCloseTo((1 + w) / (1 - w), 6);
        }
      }
    }
  });

  it("orients all slice normals outward even at off-origin hyperplanes and verifies isoclinic SO(4) rotations", () => {
    for (const xw of [0.3, 0.5, 0.7]) {
      for (const wSlice of [1.0, 1.1, 1.2]) {
        const sl = slicePolytope4D(POLYTOPES_4D.tesseract, { xw }, wSlice, 0.72);
        expect(sl.fCount).toBeGreaterThanOrEqual(4);
        expect(sl.euler3D).toBe(2);
        const triCount = sl.positions.length / 9;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (let i = 0; i < sl.positions.length; i += 3) {
          sx += sl.positions[i];
          sy += sl.positions[i + 1];
          sz += sl.positions[i + 2];
        }
        const nVerts = sl.positions.length / 3;
        sx /= nVerts;
        sy /= nVerts;
        sz /= nVerts;
        for (let t = 0; t < triCount; t++) {
          const base = t * 9;
          const mx = (sl.positions[base] + sl.positions[base + 3] + sl.positions[base + 6]) / 3 - sx;
          const my = (sl.positions[base + 1] + sl.positions[base + 4] + sl.positions[base + 7]) / 3 - sy;
          const mz = (sl.positions[base + 2] + sl.positions[base + 5] + sl.positions[base + 8]) / 3 - sz;
          const dot = sl.normals[base] * mx + sl.normals[base + 1] * my + sl.normals[base + 2] * mz;
          expect(dot).toBeGreaterThan(0);
        }
      }
    }

    // Equal-angle commuting planes produce exact isoclinic rotation (constant angle for all vectors)
    const theta = 0.73;
    for (const v of [
      [1, 0, 0, 0],
      [0, 1, 2, -3],
      [1, -1, 1, -1],
    ] as Vec4[]) {
      const r = rotate4DFull(v, { xw: theta, yz: theta });
      const n2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2 + v[3] ** 2;
      const dot = v[0] * r[0] + v[1] * r[1] + v[2] * r[2] + v[3] * r[3];
      expect(dot / n2).toBeCloseTo(Math.cos(theta), 8);
    }
  });
});
