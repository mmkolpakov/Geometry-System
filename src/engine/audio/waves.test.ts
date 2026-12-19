import { describe, expect, it } from "vitest";
import { createSoftClipCurve } from "./waves";

describe("createSoftClipCurve", () => {
  it("is strictly odd-symmetric with zero DC bias, bounded in [-1, 1], and monotonic", () => {
    for (const drive of [1.18, 1.3, 2.05]) {
      const curve = createSoftClipCurve(drive);
      expect(curve.length).toBe(1024);

      let sum = 0;
      for (let i = 0; i < curve.length; i++) {
        const v = curve[i];
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThanOrEqual(1);
        sum += v;

        // Odd symmetry: f(-x) === -f(x)
        const mirror = curve[curve.length - 1 - i];
        expect(Math.abs(v + mirror)).toBeLessThan(1e-6);

        // Strictly monotonically increasing
        if (i > 0) {
          expect(v).toBeGreaterThan(curve[i - 1]);
        }
      }

      // Zero DC offset
      expect(Math.abs(sum / curve.length)).toBeLessThan(1e-6);
    }
  });
});
