import { describe, expect, it } from "vitest";
import { hashIndex } from "./random";
import photoidSceneSrc from "../engine/scenes/PhotoidTimeScene.ts?raw";
import photoidControlsSrc from "../ui/acts/PhotoidControls.tsx?raw";
import dropletControlsSrc from "../ui/acts/DropletControls.tsx?raw";
import truthBarSrc from "../ui/hud/PhysicsTruthBar.tsx?raw";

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

describe("v36.51.0 Hash Independence, Schwarzschild Hovering Clock & Secondary Mode Parity", () => {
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

  it("drives Act 06 static hovering clock directly from Schwarzschild GR sqrt(1 - r_s/r) and exposes r_s/r as primary Black Hole slider", () => {
    expect(photoidSceneSrc).toContain(
      "const grRate = Math.sqrt(Math.max(1e-6, 1 - THREE.MathUtils.clamp(rs, 0, 0.9999)));",
    );
    expect(photoidSceneSrc).toContain("const rateSub = `${grRate.toFixed(3)}×`;");

    // In dilation branch, Horizon proximity (dilationRsRatio) must appear before AdvancedDetails
    const dilationBranch = photoidControlsSrc.slice(
      photoidControlsSrc.indexOf("        </>\n      ) : ("),
    );
    const rsSliderIdx = dilationBranch.indexOf("ui.dilationRsLabel");
    const advIdx = dilationBranch.indexOf("<AdvancedDetails");
    expect(rsSliderIdx).toBeGreaterThan(0);
    expect(advIdx).toBeGreaterThan(rsSliderIdx);
  });

  it("gates the 3.5 m Droplet exterior spec card to exterior mode so Nuclear Pasta displays live pasta phase immediately", () => {
    const extIdx = dropletControlsSrc.indexOf('dropletView === "exterior" ?');
    const specIdx = dropletControlsSrc.indexOf("ui.dropletSpecCard");
    const pastaBranchIdx = dropletControlsSrc.indexOf("ui.pastaDensityLabel");
    expect(extIdx).toBeGreaterThan(0);
    expect(specIdx).toBeGreaterThan(extIdx);
    expect(specIdx).toBeLessThan(pastaBranchIdx);

    const pastaBranch = dropletControlsSrc.slice(pastaBranchIdx);
    const phaseCardIdx = pastaBranch.indexOf("ui.pastaPhases[pasta.phase]");
    const pastaAdvIdx = pastaBranch.indexOf("<AdvancedDetails");
    expect(phaseCardIdx).toBeGreaterThan(0);
    expect(pastaAdvIdx).toBeGreaterThan(phaseCardIdx);
  });

  it("formats Act 10 PhysicsTruthBar with scientific view names and Calabi-Yau projection angle", () => {
    expect(truthBarSrc).toContain("Calabi–Yau α=${calabiYauAlpha.toFixed(2)} rad");
    expect(truthBarSrc).toContain("M⁴×CY₆ Lattice");
    expect(truthBarSrc).toContain("CCC Aeons");
    expect(truthBarSrc).not.toContain("· ${act10View}");
  });
});
