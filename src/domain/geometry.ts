/**
 * Intrinsic constant-curvature geometry. Rendering never supplies measurements.
 *
 * Curvature radius R = 1. Angles are returned in degrees, lengths in R units,
 * areas in R². Hyperbolic normalization: ds² = 4 |dz|² / (1 - |z|²)².
 * Closed-form spherical trigonometry / SLERP / van Oosterom–Strackee solid angle.
 */
import { DEGREES_PER_RADIAN } from './constants';

export type GeometryKind = 'flat' | 'sphere' | 'hyperbolic';
export type Point2 = { x: number; y: number };
export type Point3 = { x: number; y: number; z: number };

export interface TriangleGeometry {
  kind: GeometryKind;
  /** Intrinsic coordinates; unit 3D vectors on the sphere, 2D coordinates otherwise. */
  vertices: Point2[] | Point3[];
  /** Projected display coordinates in [-1,1], x right and y down. */
  paths: Point2[][];
  /** Angles at vertices 0, 1, 2 in degrees. */
  angles: number[];
  angleSum: number;
  area: number;
  curvature: number;
  /** Side i connects vertex i to vertex (i + 1) % 3. */
  sideLengths: number[];
  /** Display boundary; a sphere silhouette or the excluded ideal boundary of the disk. */
  outline?: Point2[];
}

const DEGREES = DEGREES_PER_RADIAN;
const SEGMENTS = 64;
const SQRT3 = Math.sqrt(3);

function clampCos(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function dot3(a: Point3, b: Point3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross3(a: Point3, b: Point3): Point3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/** Great-circle angular distance between two unit vectors on S^2. */
function sphereDistance(a: Point3, b: Point3): number {
  const c = cross3(a, b);
  return Math.atan2(Math.hypot(c.x, c.y, c.z), dot3(a, b));
}

/** Exact van Oosterom–Strackee solid angle (spherical excess) on unit sphere S^2. */
function sphereTriangleArea(a: Point3, b: Point3, c: Point3): number {
  const det = Math.abs(dot3(a, cross3(b, c)));
  const denom = 1 + dot3(a, b) + dot3(b, c) + dot3(c, a);
  return 2 * Math.atan2(det, Math.max(1e-15, denom));
}

/** Exact unit-sphere great-circle SLERP preserving exact endpoints. */
function sphereArc(a: Point3, b: Point3): (fraction: number) => Point3 {
  const omega = sphereDistance(a, b);
  const sinOmega = Math.sin(omega);
  return (fraction) => {
    if (fraction === 0) return { ...a };
    if (fraction === 1) return { ...b };
    if (sinOmega < 1e-12) return { ...a };
    const w0 = Math.sin((1 - fraction) * omega) / sinOmega;
    const w1 = Math.sin(fraction * omega) / sinOmega;
    return {
      x: a.x * w0 + b.x * w1,
      y: a.y * w0 + b.y * w1,
      z: a.z * w0 + b.z * w1,
    };
  };
}

/** Orthographic view along (1,1,1), an orthonormal screen basis. */
function projectSphere(point: Point3): Point2 {
  return {
    x: (point.x - point.y) / Math.sqrt(2),
    y: (point.x + point.y - 2 * point.z) / Math.sqrt(6),
  };
}

function subtract(a: Point2, b: Point2): Point2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

function complexMultiply(a: Point2, b: Point2): Point2 {
  return { x: a.x * b.x - a.y * b.y, y: a.x * b.y + a.y * b.x };
}

function complexDivide(a: Point2, b: Point2): Point2 {
  const normSquared = b.x * b.x + b.y * b.y;
  return {
    x: (a.x * b.x + a.y * b.y) / normSquared,
    y: (a.y * b.x - a.x * b.y) / normSquared,
  };
}

/** Disk isometry φ_a(z) = (z-a)/(1-conj(a)z), sending a to the origin. */
function diskToOrigin(point: Point2, origin: Point2): Point2 {
  const product = complexMultiply({ x: origin.x, y: -origin.y }, point);
  return complexDivide(subtract(point, origin), { x: 1 - product.x, y: -product.y });
}

function diskFromOrigin(point: Point2, origin: Point2): Point2 {
  const product = complexMultiply({ x: origin.x, y: -origin.y }, point);
  return complexDivide(
    { x: point.x + origin.x, y: point.y + origin.y },
    { x: 1 + product.x, y: product.y },
  );
}

function angle2(a: Point2, b: Point2): number {
  return Math.atan2(Math.abs(a.x * b.y - a.y * b.x), a.x * b.x + a.y * b.y);
}

function circleOutline(): Point2[] {
  return Array.from({ length: SEGMENTS * 2 + 1 }, (_, index) => {
    const angle = (index * Math.PI * 2) / (SEGMENTS * 2);
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
}

function triangleVertices(radius: number): Point2[] {
  return [
    { x: 0, y: -radius },
    { x: (SQRT3 * radius) / 2, y: radius / 2 },
    { x: (-SQRT3 * radius) / 2, y: radius / 2 },
  ];
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/**
 * Produce a symmetric, nondegenerate teaching triangle.
 * Finite size is clamped to the supported [.25,1] UI interval. NaN/Infinity
 * are rejected instead of being silently presented as valid measurements.
 * Sphere size=1 is the exact octant (90° + 90° + 90°).
 */
export function createTriangle(kind: GeometryKind, size: number): TriangleGeometry {
  if (!Number.isFinite(size)) throw new RangeError('Triangle size must be finite.');
  const boundedSize = Math.max(0.25, Math.min(1, size));

  if (kind === 'sphere') {
    const center: Point3 = { x: 1 / SQRT3, y: 1 / SQRT3, z: 1 / SQRT3 };
    const axes: Point3[] = [
      { x: 0, y: 0, z: 1 },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
    ];
    const vertices = axes.map(axis => sphereArc(center, axis)(boundedSize));
    const sideLengths = vertices.map((point, index) => sphereDistance(point, vertices[(index + 1) % 3]));
    const radians = vertices.map((_, index) => {
      const adjacentA = sideLengths[index];
      const adjacentB = sideLengths[(index + 2) % 3];
      const opposite = sideLengths[(index + 1) % 3];
      return Math.acos(clampCos((Math.cos(opposite) - Math.cos(adjacentA) * Math.cos(adjacentB))
        / (Math.sin(adjacentA) * Math.sin(adjacentB))));
    });
    const angles = radians.map(angle => angle * DEGREES);
    const area = sphereTriangleArea(vertices[0], vertices[1], vertices[2]);
    return {
      kind,
      vertices,
      paths: vertices.map((point, index) => {
        const interpolate = sphereArc(point, vertices[(index + 1) % 3]);
        return Array.from({ length: SEGMENTS + 1 }, (_, step) => projectSphere(interpolate(step / SEGMENTS)));
      }),
      angles,
      angleSum: sum(angles),
      area,
      curvature: 1,
      sideLengths,
      outline: circleOutline(),
    };
  }

  if (kind === 'flat') {
    const vertices = triangleVertices(boundedSize * 0.75);
    const radians = vertices.map((point, index) => angle2(
      subtract(vertices[(index + 1) % 3], point),
      subtract(vertices[(index + 2) % 3], point),
    ));
    const angles = radians.map(angle => angle * DEGREES);
    const [a, b, c] = vertices;
    return {
      kind,
      vertices,
      paths: vertices.map((point, index) => [{ ...point }, { ...vertices[(index + 1) % 3] }]),
      angles,
      angleSum: sum(angles),
      area: Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2,
      curvature: 0,
      sideLengths: vertices.map((point, index) => {
        const delta = subtract(vertices[(index + 1) % 3], point);
        return Math.hypot(delta.x, delta.y);
      }),
    };
  }

  if (kind === 'hyperbolic') {
    const vertices = triangleVertices(boundedSize * 0.8);
    const radians = vertices.map((point, index) => angle2(
      diskToOrigin(vertices[(index + 1) % 3], point),
      diskToOrigin(vertices[(index + 2) % 3], point),
    ));
    const angles = radians.map(angle => angle * DEGREES);
    const sideLengths = vertices.map((point, index) => {
      const destination = diskToOrigin(vertices[(index + 1) % 3], point);
      return 2 * Math.atanh(Math.hypot(destination.x, destination.y));
    });
    const paths = vertices.map((point, index) => {
      const target = vertices[(index + 1) % 3];
      const destination = diskToOrigin(target, point);
      const radius = Math.hypot(destination.x, destination.y);
      return Array.from({ length: SEGMENTS + 1 }, (_, step) => {
        // Preserve endpoints exactly and use equal intrinsic arclength steps.
        if (step === 0) return { ...point };
        if (step === SEGMENTS) return { ...target };
        const scale = Math.tanh((step / SEGMENTS) * Math.atanh(radius)) / radius;
        return diskFromOrigin({ x: destination.x * scale, y: destination.y * scale }, point);
      });
    });
    return {
      kind,
      vertices,
      paths,
      angles,
      angleSum: sum(angles),
      area: Math.PI - sum(radians),
      curvature: -1,
      sideLengths,
      outline: circleOutline(),
    };
  }

  throw new RangeError(`Unknown geometry: ${String(kind)}`);
}

export interface ParallelTransportSample {
  pos: Point3;
  normal: Point3;
  dir: Point3;
}

function normalize3(v: Point3): Point3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-12) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function projectToTangent(v: Point3, unitNormal: Point3): Point3 {
  const d = dot3(v, unitNormal);
  return normalize3({
    x: v.x - unitNormal.x * d,
    y: v.y - unitNormal.y * d,
    z: v.z - unitNormal.z * d,
  });
}

function rotateAroundUnitAxis(v: Point3, axis: Point3, angle: number): Point3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const kdv = dot3(axis, v);
  const kxv = cross3(axis, v);
  return {
    x: v.x * c + kxv.x * s + axis.x * kdv * (1 - c),
    y: v.y * c + kxv.y * s + axis.y * kdv * (1 - c),
    z: v.z * c + kxv.z * s + axis.z * kdv * (1 - c),
  };
}

/**
 * Signed angle from unit tangent vector `from` to `to` in the tangent plane
 * oriented by unit surface `normal` (positive = counter-clockwise looking down `-normal`).
 */
export function signedAngleInTangentPlane(
  from: Point3,
  to: Point3,
  normal: Point3,
): number {
  const n = normalize3(normal);
  const f = projectToTangent(from, n);
  const t = projectToTangent(to, n);
  return Math.atan2(dot3(n, cross3(f, t)), clampCos(dot3(f, t)));
}

/**
 * Discrete Levi-Civita parallel transport along a curve on a curved surface
 * using minimal-rotation (Rodrigues) normal alignment between consecutive frames.
 */
export function computeParallelTransportLoop(
  points: readonly Point3[],
  normals: readonly Point3[],
  initialDir: Point3,
): ParallelTransportSample[] {
  if (points.length < 2 || points.length !== normals.length) {
    throw new RangeError('Parallel transport requires >= 2 matching points and normals.');
  }
  const unitNormals = normals.map(normalize3);
  let curDir = projectToTangent(initialDir, unitNormals[0]);
  const out: ParallelTransportSample[] = [
    {
      pos: { ...points[0] },
      normal: unitNormals[0],
      dir: { ...curDir },
    },
  ];

  for (let i = 0; i < points.length - 1; i++) {
    const nA = unitNormals[i];
    const nB = unitNormals[i + 1];
    const c = clampCos(dot3(nA, nB));
    const axisRaw = cross3(nA, nB);
    const sinA = Math.hypot(axisRaw.x, axisRaw.y, axisRaw.z);
    let nextDir = curDir;
    if (sinA > 1e-7) {
      const axis = { x: axisRaw.x / sinA, y: axisRaw.y / sinA, z: axisRaw.z / sinA };
      const angle = Math.atan2(sinA, c);
      nextDir = rotateAroundUnitAxis(curDir, axis, angle);
    }
    curDir = projectToTangent(nextDir, nB);
    out.push({
      pos: { ...points[i + 1] },
      normal: nB,
      dir: { ...curDir },
    });
  }

  return out;
}

export interface GeodesicCircleMetrics {
  kind: GeometryKind;
  curvature: number;
  geodesicRadius: number;
  circumference: number;
  ratioLOverR: number;
  ratioLOverPiR: number;
  area: number;
  areaRatioToFlat: number;
}

/**
 * Exact intrinsic geodesic circle circumference & area on a constant-Gaussian-curvature K surface.
 * Uses Taylor-safe sinc/sinhc around K = 0 so measurements stay C-infinity continuous with zero NaN/Infinity.
 */
export function computeGeodesicCircle(
  curvatureK: number,
  geodesicRadius: number,
): GeodesicCircleMetrics {
  if (!Number.isFinite(curvatureK) || !Number.isFinite(geodesicRadius) || geodesicRadius <= 0) {
    throw new RangeError('Curvature K must be finite and geodesicRadius must be > 0.');
  }
  const absK = Math.abs(curvatureK);
  const sqrtAbsK = Math.sqrt(absK);
  const rawX = geodesicRadius * sqrtAbsK;
  // On S^2 (K > 0), geodesic radius cannot reach or exceed the antipodal pole (x < pi)
  const x = curvatureK > 0 ? Math.min(rawX, Math.PI - 1e-4) : rawX;
  const rEff = curvatureK > 0 && sqrtAbsK > 1e-12 ? x / sqrtAbsK : geodesicRadius;

  let sincLike: number;
  let areaRatio: number;
  if (x < 1e-4) {
    const x2 = x * x;
    const sgn = curvatureK >= 0 ? -1 : 1;
    sincLike = 1 + (sgn * x2) / 6 + (x2 * x2) / 120;
    areaRatio = 1 + (sgn * x2) / 12 + (x2 * x2) / 360;
  } else if (curvatureK > 0) {
    sincLike = Math.sin(x) / x;
    areaRatio = (2 * (1 - Math.cos(x))) / (x * x);
  } else {
    sincLike = Math.sinh(x) / x;
    areaRatio = (2 * (Math.cosh(x) - 1)) / (x * x);
  }

  const ratioLOverR = 2 * Math.PI * sincLike;
  const circumference = ratioLOverR * rEff;
  const area = Math.PI * rEff * rEff * areaRatio;
  const kind: GeometryKind =
    absK < 1e-6 ? 'flat' : curvatureK > 0 ? 'sphere' : 'hyperbolic';

  return {
    kind,
    curvature: curvatureK,
    geodesicRadius: rEff,
    circumference,
    ratioLOverR,
    ratioLOverPiR: 2 * sincLike,
    area,
    areaRatioToFlat: areaRatio,
  };
}

export type ParallelRayClass =
  | 'unique-parallel'
  | 'limiting-parallel'
  | 'ultraparallel'
  | 'intersecting';

export interface ParallelPencilRay {
  angleFromBaseRad: number;
  angleFromBaseDeg: number;
  classification: ParallelRayClass;
  intersectsBase: boolean;
}

export interface ParallelPencilMetrics {
  kind: GeometryKind;
  curvature: number;
  distanceD: number;
  /** Lobachevsky angle of parallelism Π(d) in degrees (90° on plane, <90° on H², 0° on S²). */
  angleOfParallelismDeg: number;
  /** Half-width of the non-intersecting ultraparallel wedge around the central ray (90° - Π(d)). */
  parallelWedgeHalfDeg: number;
  parallelCount: number;
  rays: ParallelPencilRay[];
}

/**
 * Exact 5th Postulate / Lobachevsky parallel geodesic pencil through point P at perpendicular
 * geodesic distance d from a base geodesic on a constant-curvature K manifold.
 */
export function computeParallelPencil(
  curvatureK: number,
  distanceD: number,
  rayCount = 9,
  maxSpreadDeg = 44,
): ParallelPencilMetrics {
  if (!Number.isFinite(curvatureK) || !Number.isFinite(distanceD) || distanceD <= 0) {
    throw new RangeError('Curvature K must be finite and distanceD must be > 0.');
  }
  const n = Math.max(3, Math.min(21, Math.round(rayCount) | 1));
  const absK = Math.abs(curvatureK);
  const kind: GeometryKind =
    absK < 1e-4 ? 'flat' : curvatureK > 0 ? 'sphere' : 'hyperbolic';

  let angleOfParallelismDeg: number;
  let parallelWedgeHalfDeg: number;
  if (kind === 'sphere') {
    angleOfParallelismDeg = 0;
    parallelWedgeHalfDeg = 0;
  } else if (kind === 'flat') {
    angleOfParallelismDeg = 90;
    parallelWedgeHalfDeg = 0;
  } else {
    // Exact Lobachevsky formula: Π(d) = 2 * atan(exp(-d * sqrt(-K)))
    const piRad = 2 * Math.atan(Math.exp(-distanceD * Math.sqrt(-curvatureK)));
    angleOfParallelismDeg = piRad * DEGREES;
    parallelWedgeHalfDeg = Math.max(0, 90 - angleOfParallelismDeg);
  }

  const rays: ParallelPencilRay[] = [];
  let parallelCount = 0;
  for (let i = 0; i < n; i++) {
    const frac = n === 1 ? 0 : -1 + (2 * i) / (n - 1);
    const deg = frac * maxSpreadDeg;
    const absDeg = Math.abs(deg);
    let classification: ParallelRayClass;
    let intersectsBase: boolean;

    if (kind === 'sphere') {
      classification = 'intersecting';
      intersectsBase = true;
    } else if (kind === 'flat') {
      if (absDeg < 1e-6) {
        classification = 'unique-parallel';
        intersectsBase = false;
      } else {
        classification = 'intersecting';
        intersectsBase = true;
      }
    } else {
      if (Math.abs(absDeg - parallelWedgeHalfDeg) < 1.2) {
        classification = 'limiting-parallel';
        intersectsBase = false;
      } else if (absDeg < parallelWedgeHalfDeg) {
        classification = 'ultraparallel';
        intersectsBase = false;
      } else {
        classification = 'intersecting';
        intersectsBase = true;
      }
    }

    if (!intersectsBase) parallelCount++;
    rays.push({
      angleFromBaseRad: (deg * Math.PI) / 180,
      angleFromBaseDeg: deg,
      classification,
      intersectsBase,
    });
  }

  return {
    kind,
    curvature: curvatureK,
    distanceD,
    angleOfParallelismDeg,
    parallelWedgeHalfDeg,
    parallelCount,
    rays,
  };
}
