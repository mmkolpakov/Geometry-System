import { describe, expect, it } from "vitest";
import { hashIndex } from "./random";
import { hoveringClockRate } from "../engine/scenes/PhotoidTimeScene";

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  return num / Math.sqrt(dx2 * dy2);
}

describe("physics integrity", () => {
  it("computes Schwarzschild hovering clock rate from the radius ratio", () => {
    expect(hoveringClockRate(0)).toBe(1);
    expect(hoveringClockRate(0.75)).toBe(0.5);
    expect(hoveringClockRate(0.99)).toBeCloseTo(0.1);
  });

  it("produces statistically independent, uniformly distributed 3D coordinates from hashIndex across adjacent salts", () => {
    const N = 1000;
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    const binsXY = new Set<string>();
    const binsYZ = new Set<string>();

    for (let i = 0; i < N; i++) {
      const x = hashIndex(i, 1);
      const y = hashIndex(i, 2);
      const z = hashIndex(i, 3);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(1);
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThan(1);
      xs.push(x);
      ys.push(y);
      zs.push(z);
      binsXY.add(`${Math.floor(x * 10)},${Math.floor(y * 10)}`);
      binsYZ.add(`${Math.floor(y * 10)},${Math.floor(z * 10)}`);
    }

    // Old XOR-constant hash collapsed coordinates onto a few diagonal stripes;
    // Murmur3 bit-avalanche populates >= 90/100 2D bins with near-zero correlation.
    expect(Math.abs(pearsonCorrelation(xs, ys))).toBeLessThan(0.08);
    expect(Math.abs(pearsonCorrelation(ys, zs))).toBeLessThan(0.08);
    expect(Math.abs(pearsonCorrelation(xs, zs))).toBeLessThan(0.08);
    expect(binsXY.size).toBeGreaterThanOrEqual(90);
    expect(binsYZ.size).toBeGreaterThanOrEqual(90);
    // Determinism across repeated calls and distinct outputs across adjacent salts
    expect(hashIndex(0, 1)).toBe(hashIndex(0, 1));
    expect(hashIndex(0, 1)).not.toBe(hashIndex(0, 2));
    expect(hashIndex(0, 2)).not.toBe(hashIndex(0, 3));
  });



});
