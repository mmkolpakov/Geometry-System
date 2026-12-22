/**
 * Deterministic cross-toolchain layout hash for Act 09 (TypeScript <-> Blender Python <-> Node audit).
 * Canonicalizes anchor coordinates to 4 decimals (`id|kind|x|y|z`) and hashes with FNV-1a 32-bit
 * so identical JSON data produces an identical 8-char hex digest regardless of key order or whitespace.
 */

export interface Pocket647OakSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly foliageTile: string;
  readonly variant: number;
}

export interface Pocket647ChimneyPotSpec {
  readonly id: string;
  readonly dx: number;
  readonly dy: number;
  readonly zCenter: number;
  readonly depth: number;
}

export interface Pocket647LayoutV1 {
  readonly schemaVersion: "ephemeris.layout.v1";
  readonly sceneId: "pocket-universe";
  readonly coordinateFrame: "blender-z-up";
  readonly cottage: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly groundInset: number;
  };
  readonly chimney: {
    readonly id: string;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly rimHeightAboveGround: number;
    readonly pots: readonly Pocket647ChimneyPotSpec[];
  };
  readonly bridge: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
  };
  readonly garden: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
  };
  readonly gate: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly groundInset: number;
  };
  readonly pedestal: {
    readonly id: string;
    readonly x: number;
    readonly y: number;
    readonly groundInset: number;
    readonly topOffset: number;
  };
  readonly oaks: readonly Pocket647OakSpec[];
}

function fnv1a32Hex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function fmt(n: number): string {
  // Avoid "-0.0000" cross-runtime discrepancy between JS and Python
  const cleaned = Math.abs(n) < 5e-5 ? 0 : n;
  return cleaned.toFixed(4);
}

/**
 * Computes the canonical Blender-frame chimney smoke origin midpoint `[x, y, zAboveCottageBase]`
 * from the twin flue pots in `pocket-647.v1.json`.
 */
export function computeChimneyRimAnchor(layout: Pocket647LayoutV1): {
  x: number;
  yBlender: number;
  zThree: number;
  rimOffsetAboveGround: number;
} {
  const { cottage, chimney } = layout;
  const pots = chimney.pots;
  let sumX = 0;
  let sumY = 0;
  let sumRim = 0;
  for (const pot of pots) {
    sumX += cottage.x + pot.dx;
    sumY += cottage.y + pot.dy;
    sumRim += pot.zCenter + pot.depth * 0.5;
  }
  const n = Math.max(1, pots.length);
  const yBlender = sumY / n;
  return {
    x: sumX / n,
    yBlender,
    zThree: -yBlender,
    rimOffsetAboveGround: sumRim / n - cottage.groundInset,
  };
}

/**
 * Deterministic 8-hex-char layout digest shared by Three.js runtime diagnostics,
 * Blender Python exporter (`scripts/build-pocket647-blender.py`), and Node render-audit.
 */
export function computePocket647LayoutHash(layout: Pocket647LayoutV1): string {
  const rows: string[] = [
    `${layout.cottage.id}|cottage|${fmt(layout.cottage.x)}|${fmt(layout.cottage.y)}|${fmt(layout.cottage.groundInset)}`,
    `${layout.chimney.id}|chimney|${fmt(layout.cottage.x + layout.chimney.offsetX)}|${fmt(layout.cottage.y + layout.chimney.offsetY)}|${fmt(layout.chimney.rimHeightAboveGround)}`,
    `${layout.bridge.id}|bridge|${fmt(layout.bridge.x)}|${fmt(layout.bridge.y)}|${fmt(0)}`,
    `${layout.garden.id}|garden|${fmt(layout.garden.x)}|${fmt(layout.garden.y)}|${fmt(0)}`,
    `${layout.gate.id}|gate|${fmt(layout.gate.x)}|${fmt(layout.gate.y)}|${fmt(layout.gate.groundInset)}`,
    `${layout.pedestal.id}|pedestal|${fmt(layout.pedestal.x)}|${fmt(layout.pedestal.y)}|${fmt(layout.pedestal.topOffset)}`,
  ];
  for (const pot of layout.chimney.pots) {
    rows.push(
      `${pot.id}|chimney-pot|${fmt(layout.cottage.x + pot.dx)}|${fmt(layout.cottage.y + pot.dy)}|${fmt(pot.zCenter + pot.depth * 0.5)}`,
    );
  }
  for (const oak of layout.oaks) {
    rows.push(`${oak.id}|oak|${fmt(oak.x)}|${fmt(oak.y)}|${fmt(oak.height)}`);
  }
  rows.sort();
  return fnv1a32Hex(rows.join("\n"));
}
