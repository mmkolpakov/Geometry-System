import { describe, expect, it } from 'vitest';
import {
  computeGeodesicCircle,
  computeParallelPencil,
  computeParallelTransportLoop,
  createTriangle,
  signedAngleInTangentPlane,
  type GeometryKind,
  type Point2,
  type Point3,
} from './geometry';

const DEGREES = 180 / Math.PI;

describe('constant-curvature teaching triangles', () => {
  it('recovers the independently known spherical octant at size=1', () => {
    const triangle = createTriangle('sphere', 1);
    expect(triangle.vertices).toEqual([
      { x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 },
    ]);
    triangle.angles.forEach(angle => expect(angle).toBeCloseTo(90, 12));
    triangle.sideLengths.forEach(length => expect(length).toBeCloseTo(Math.PI / 2, 12));
    expect(triangle.angleSum).toBeCloseTo(270, 12);
    expect(triangle.area).toBeCloseTo(Math.PI / 2, 12);
  });

  it.each([0.25, 0.5, 0.75, 1])('matches the Euclidean equilateral reference at size=%s', size => {
    const triangle = createTriangle('flat', size);
    const side = Math.sqrt(3) * size * 0.75;
    triangle.sideLengths.forEach(length => expect(length).toBeCloseTo(side, 12));
    triangle.angles.forEach(angle => expect(angle).toBeCloseTo(60, 12));
    expect(triangle.angleSum).toBeCloseTo(180, 12);
    expect(triangle.area).toBeCloseTo((Math.sqrt(3) / 4) * side ** 2, 12);
    expect(triangle.curvature).toBe(0);
  });

  it.each([0.25, 0.5, 0.75, 1])('matches the spherical law of cosines independently at size=%s', size => {
    const triangle = createTriangle('sphere', size);
    // Vertices lie at equal angular distance α from the (1,1,1) axis,
    // separated by 120° of azimuth. Derive side length, then interior angle.
    const alpha = size * Math.acos(1 / Math.sqrt(3));
    const cosSide = Math.cos(alpha) ** 2 - Math.sin(alpha) ** 2 / 2;
    const side = Math.acos(cosSide);
    const angle = Math.acos(cosSide / (1 + cosSide));
    triangle.sideLengths.forEach(length => expect(length).toBeCloseTo(side, 12));
    triangle.angles.forEach(value => expect(value).toBeCloseTo(angle * DEGREES, 12));
    expect(triangle.area).toBeCloseTo(3 * angle - Math.PI, 12);
    expect(triangle.angleSum).toBeGreaterThan(180);
    expect(triangle.curvature).toBe(1);
  });

  it.each([0.25, 0.5, 0.75, 1])('matches hyperbolic distance and cosine-law references at size=%s', size => {
    const triangle = createTriangle('hyperbolic', size);
    const radius = size * 0.8;
    // acosh formula uses the Euclidean chord between equal-radius vertices.
    const chordSquared = 3 * radius ** 2;
    const coshSide = 1 + (2 * chordSquared) / (1 - radius ** 2) ** 2;
    const side = Math.acosh(coshSide);
    const angle = Math.acos(coshSide / (coshSide + 1));
    triangle.sideLengths.forEach(length => expect(length).toBeCloseTo(side, 11));
    triangle.angles.forEach(value => expect(value).toBeCloseTo(angle * DEGREES, 11));
    expect(triangle.area).toBeCloseTo(Math.PI - 3 * angle, 11);
    expect(triangle.angleSum).toBeGreaterThan(0);
    expect(triangle.angleSum).toBeLessThan(180);
    expect(triangle.curvature).toBe(-1);
  });

  it('samples hyperbolic sides on circles orthogonal to the ideal boundary', () => {
    const triangle = createTriangle('hyperbolic', 0.9);
    const vertices = triangle.vertices as Point2[];
    triangle.paths.forEach((path, side) => {
      const a = vertices[side];
      const b = vertices[(side + 1) % 3];
      // Orthogonal circle: |center|² = radius²+1 and
      // 2 center·a = |a|²+1. Solve its center from the two endpoints.
      const rhsA = (a.x ** 2 + a.y ** 2 + 1) / 2;
      const rhsB = (b.x ** 2 + b.y ** 2 + 1) / 2;
      const determinant = a.x * b.y - a.y * b.x;
      const center = {
        x: (rhsA * b.y - a.y * rhsB) / determinant,
        y: (a.x * rhsB - rhsA * b.x) / determinant,
      };
      const radiusSquared = center.x ** 2 + center.y ** 2 - 1;
      path.forEach(point => {
        expect((point.x - center.x) ** 2 + (point.y - center.y) ** 2).toBeCloseTo(radiusSquared, 10);
        expect(Math.hypot(point.x, point.y)).toBeLessThan(1);
      });
      expect(path[0]).toEqual(a);
      expect(path.at(-1)).toEqual(b);
    });
  });

  it('samples equal hyperbolic arclength intervals rather than equal screen chords', () => {
    const triangle = createTriangle('hyperbolic', 1);
    const distance = (a: Point2, b: Point2) => Math.acosh(1 + 2 * (
      (a.x - b.x) ** 2 + (a.y - b.y) ** 2
    ) / ((1 - a.x ** 2 - a.y ** 2) * (1 - b.x ** 2 - b.y ** 2)));
    triangle.paths.forEach((path, index) => {
      const expected = triangle.sideLengths[index] / (path.length - 1);
      for (let step = 1; step < path.length; step++) {
        expect(distance(path[step - 1], path[step])).toBeCloseTo(expected, 10);
      }
    });
  });

  it.each<GeometryKind>(['flat', 'sphere', 'hyperbolic'])('keeps %s outputs finite, bounded and symmetric throughout the UI range', kind => {
    for (let index = 0; index <= 30; index++) {
      const triangle = createTriangle(kind, 0.25 + index / 40);
      expect(triangle.area).toBeGreaterThan(0);
      triangle.angles.forEach(angle => {
        expect(Number.isFinite(angle)).toBe(true);
        expect(angle).toBeCloseTo(triangle.angles[0], 10);
      });
      triangle.sideLengths.forEach(length => expect(length).toBeCloseTo(triangle.sideLengths[0], 10));
      triangle.paths.flat().forEach(point => {
        expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true);
        expect(Math.hypot(point.x, point.y)).toBeLessThanOrEqual(1 + 1e-12);
      });
      if (kind === 'sphere') {
        (triangle.vertices as Point3[]).forEach(vertex =>
          expect(Math.hypot(vertex.x, vertex.y, vertex.z)).toBeCloseTo(1, 12),
        );
      }
    }
  });

  it('increases spherical excess and hyperbolic deficit as the triangle grows', () => {
    const sizes = [0.25, 0.4, 0.6, 0.8, 1];
    for (let index = 1; index < sizes.length; index++) {
      expect(createTriangle('sphere', sizes[index]).angleSum)
        .toBeGreaterThan(createTriangle('sphere', sizes[index - 1]).angleSum);
      expect(createTriangle('hyperbolic', sizes[index]).angleSum)
        .toBeLessThan(createTriangle('hyperbolic', sizes[index - 1]).angleSum);
    }
  });

  it('rejects nonfinite inputs and contains finite inputs outside the supported UI interval', () => {
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(() => createTriangle('sphere', value)).toThrow(RangeError);
    }
    expect(createTriangle('flat', -10)).toEqual(createTriangle('flat', 0.25));
    expect(createTriangle('hyperbolic', 10)).toEqual(createTriangle('hyperbolic', 1));
    expect(() => createTriangle('invalid' as GeometryKind, 1)).toThrow(RangeError);
  });
});

describe('Levi-Civita parallel transport holonomy', () => {
  it('recovers exact 90 degree holonomy on the unit sphere octant with tangent smoothness', () => {
    const tri = createTriangle('sphere', 1);
    const verts = tri.vertices as Point3[];
    const pts: Point3[] = [];
    const normals: Point3[] = [];
    const stepsPerEdge = 40;
    for (let e = 0; e < 3; e++) {
      const a = verts[e];
      const b = verts[(e + 1) % 3];
      const omega = Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z)));
      const sinO = Math.sin(omega);
      for (let s = 0; s < stepsPerEdge; s++) {
        const t = s / stepsPerEdge;
        const w0 = Math.sin((1 - t) * omega) / sinO;
        const w1 = Math.sin(t * omega) / sinO;
        const p = { x: a.x * w0 + b.x * w1, y: a.y * w0 + b.y * w1, z: a.z * w0 + b.z * w1 };
        pts.push(p);
        normals.push(p);
      }
    }
    pts.push({ ...pts[0] });
    normals.push({ ...normals[0] });
    const initDir = {
      x: pts[1].x - pts[0].x,
      y: pts[1].y - pts[0].y,
      z: pts[1].z - pts[0].z,
    };
    const samples = computeParallelTransportLoop(pts, normals, initDir);
    expect(samples.length).toBe(pts.length);
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const dotN = s.dir.x * s.normal.x + s.dir.y * s.normal.y + s.dir.z * s.normal.z;
      expect(Math.abs(dotN)).toBeLessThan(1e-5);
      expect(Math.hypot(s.dir.x, s.dir.y, s.dir.z)).toBeCloseTo(1, 5);
      if (i > 0) {
        const prev = samples[i - 1];
        const stepCos = prev.dir.x * s.dir.x + prev.dir.y * s.dir.y + prev.dir.z * s.dir.z;
        expect(Math.acos(Math.max(-1, Math.min(1, stepCos))) * DEGREES).toBeLessThan(5);
      }
    }
    const holonomyDeg =
      signedAngleInTangentPlane(samples[0].dir, samples.at(-1)!.dir, samples[0].normal) * DEGREES;
    expect(holonomyDeg).toBeCloseTo(90, 0);
  });

  it('produces zero holonomy on a flat plane (K = 0)', () => {
    const verts: Point3[] = [
      { x: 0, y: 0, z: 1 },
      { x: 0.866, y: 0, z: -0.5 },
      { x: -0.866, y: 0, z: -0.5 },
    ];
    const pts: Point3[] = [];
    const normals: Point3[] = [];
    for (let e = 0; e < 3; e++) {
      const a = verts[e];
      const b = verts[(e + 1) % 3];
      for (let s = 0; s < 20; s++) {
        const t = s / 20;
        pts.push({
          x: a.x + (b.x - a.x) * t,
          y: 0,
          z: a.z + (b.z - a.z) * t,
        });
        normals.push({ x: 0, y: 1, z: 0 });
      }
    }
    pts.push({ ...pts[0] });
    normals.push({ x: 0, y: 1, z: 0 });
    const samples = computeParallelTransportLoop(pts, normals, { x: 1, y: 0, z: 0 });
    const holonomyDeg =
      signedAngleInTangentPlane(samples[0].dir, samples.at(-1)!.dir, samples[0].normal) * DEGREES;
    expect(Math.abs(holonomyDeg)).toBeLessThan(1e-5);
  });

  it('produces negative holonomy on a hyperbolic saddle (K = -1) with zero flips', () => {
    const verts2: Point2[] = [0, 1, 2].map((j) => {
      const ang = Math.PI / 2 - (j * Math.PI * 2) / 3;
      return { x: Math.cos(ang) * 0.6 * 0.85, y: Math.sin(ang) * 0.6 * 0.85 };
    });
    const toSaddle = (rx: number, ry: number): { p: Point3; n: Point3 } => {
      const px = 2.05 * rx;
      const pz = 2.05 * ry;
      const py = 0.32 * (px * px - pz * pz);
      const dHx = 0.64 * px;
      const dHz = -0.64 * pz;
      const len = Math.hypot(-dHx, 1, -dHz);
      return {
        p: { x: px, y: py, z: pz },
        n: { x: -dHx / len, y: 1 / len, z: -dHz / len },
      };
    };
    const pts: Point3[] = [];
    const normals: Point3[] = [];
    for (let e = 0; e < 3; e++) {
      const a = verts2[e];
      const b = verts2[(e + 1) % 3];
      for (let s = 0; s < 40; s++) {
        const t = s / 40;
        const bow = 1 - 0.42 * 4 * t * (1 - t);
        const rx = (a.x + (b.x - a.x) * t) * bow;
        const ry = (a.y + (b.y - a.y) * t) * bow;
        const sn = toSaddle(rx, ry);
        pts.push(sn.p);
        normals.push(sn.n);
      }
    }
    pts.push({ ...pts[0] });
    normals.push({ ...normals[0] });
    const initDir = {
      x: pts[1].x - pts[0].x,
      y: pts[1].y - pts[0].y,
      z: pts[1].z - pts[0].z,
    };
    const samples = computeParallelTransportLoop(pts, normals, initDir);
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const dotN = s.dir.x * s.normal.x + s.dir.y * s.normal.y + s.dir.z * s.normal.z;
      expect(Math.abs(dotN)).toBeLessThan(1e-5);
      if (i > 0) {
        const prev = samples[i - 1];
        expect(prev.dir.x * s.dir.x + prev.dir.y * s.dir.y + prev.dir.z * s.dir.z).toBeGreaterThan(0.95);
      }
    }
    const holonomyDeg =
      signedAngleInTangentPlane(samples[0].dir, samples.at(-1)!.dir, samples[0].normal) * DEGREES;
    expect(holonomyDeg).toBeLessThan(-1);
  });

  it('computes continuous finite geodesic circle L/R & area across K = -1, 0, +1', () => {
    const flat = computeGeodesicCircle(0, 1.0);
    expect(flat.kind).toBe('flat');
    expect(flat.ratioLOverPiR).toBeCloseTo(2.0, 10);
    expect(flat.area).toBeCloseTo(Math.PI, 10);

    const epsNeg = computeGeodesicCircle(-1e-7, 1.0);
    const epsPos = computeGeodesicCircle(1e-7, 1.0);
    expect(Number.isFinite(epsNeg.ratioLOverR)).toBe(true);
    expect(Number.isFinite(epsPos.ratioLOverR)).toBe(true);
    expect(epsNeg.ratioLOverPiR).toBeCloseTo(2.0, 5);
    expect(epsPos.ratioLOverPiR).toBeCloseTo(2.0, 5);

    const sph = computeGeodesicCircle(1.0, Math.PI / 2);
    expect(sph.kind).toBe('sphere');
    expect(sph.ratioLOverR).toBeCloseTo(4.0, 6);
    expect(sph.ratioLOverPiR).toBeLessThan(2.0);
    expect(sph.area).toBeCloseTo(2 * Math.PI, 6);

    const hyp = computeGeodesicCircle(-1.0, 1.0);
    expect(hyp.kind).toBe('hyperbolic');
    expect(hyp.ratioLOverR).toBeCloseTo(2 * Math.PI * Math.sinh(1), 6);
    expect(hyp.ratioLOverPiR).toBeGreaterThan(2.0);
    expect(hyp.areaRatioToFlat).toBeGreaterThan(1.0);
  });

  it('evaluates Euclid 5th Postulate & exact Lobachevsky angle of parallelism Π(d)', () => {
    const sph = computeParallelPencil(1.0, 0.85, 9);
    expect(sph.kind).toBe('sphere');
    expect(sph.parallelCount).toBe(0);
    expect(sph.rays.every((r) => r.intersectsBase)).toBe(true);

    const flat = computeParallelPencil(0, 0.85, 9);
    expect(flat.kind).toBe('flat');
    expect(flat.parallelCount).toBe(1);
    expect(flat.angleOfParallelismDeg).toBe(90);

    const hyp = computeParallelPencil(-1.0, 0.85, 9);
    expect(hyp.kind).toBe('hyperbolic');
    const expectedPiDeg = 2 * Math.atan(Math.exp(-0.85)) * DEGREES;
    expect(hyp.angleOfParallelismDeg).toBeCloseTo(expectedPiDeg, 6);
    expect(hyp.parallelCount).toBeGreaterThan(1);
  });
});
