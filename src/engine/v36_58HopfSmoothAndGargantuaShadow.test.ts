import { describe, expect, it } from "vitest";
import { writeHopfFibrationSegments } from "../domain/geometry4d";
import blackHoleSrc from "./shaders/blackHole.ts?raw";

describe("v36.58.0 Pole-Free Smooth Hopf Fibration & Single-Rim Schwarzschild Shadow", () => {
  it("projects Hopf S^3 fibers smoothly without pole-clamp spikes across arbitrary SO(4) angles", () => {
    const lat = 4;
    const per = 8;
    const steps = 96;
    const out = new Float32Array(lat * per * steps * 2 * 3);

    for (let k = 0; k < 6; k++) {
      const angles = {
        xw: 0.4 + k * 0.5,
        yw: 0.3 + k * 0.4,
        zw: 0.25 + k * 0.3,
        xy: 0.2,
        yz: 0.35,
      };
      const written = writeHopfFibrationSegments(angles, out, lat, per, steps, 0.92, 1.45);
      expect(written).toBe(out.length);

      let maxR = 0;
      let maxSegLen = 0;
      let maxLargeSegTurnDeg = 0;

      for (let f = 0; f < lat * per; f++) {
        const base = f * steps * 6;
        for (let s = 0; s < steps; s++) {
          const i0 = base + s * 6;
          const ax = out[i0 + 3] - out[i0];
          const ay = out[i0 + 4] - out[i0 + 1];
          const az = out[i0 + 5] - out[i0 + 2];
          const la = Math.hypot(ax, ay, az);
          const r = Math.hypot(out[i0], out[i0 + 1], out[i0 + 2]);
          if (r > maxR) maxR = r;
          if (la > maxSegLen) maxSegLen = la;

          if (s + 1 < steps) {
            const i1 = i0 + 6;
            const bx = out[i1 + 3] - out[i1];
            const by = out[i1 + 4] - out[i1 + 1];
            const bz = out[i1 + 5] - out[i1 + 2];
            const lb = Math.hypot(bx, by, bz);
            if (la > 0.04 && lb > 0.04) {
              const dot = Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb)));
              const deg = (Math.acos(dot) * 180) / Math.PI;
              if (deg > maxLargeSegTurnDeg) maxLargeSegTurnDeg = deg;
            }
          }
        }
      }

      // Bounded radius, no exploding outer jumps, and zero sharp hairpin kinks (> 30 deg on macroscopic segments)
      expect(maxR).toBeGreaterThan(0.8);
      expect(maxR).toBeLessThan(2.0);
      expect(maxSegLen).toBeLessThan(0.24);
      expect(maxLargeSegTurnDeg).toBeLessThan(30);
    }
  });

  it("enforces exact Schwarzschild b_crit shadow capture without a bogus inner dPh ring inside the event horizon", () => {
    expect(blackHoleSrc).toContain("float bCrit = 2.598 * rs;");
    expect(blackHoleSrc).toContain("h < bCrit * 0.992");
    expect(blackHoleSrc).not.toContain("float dPh = (minR - rPh)");
  });
});
