import { SAGA_SPATIAL_NODES } from "../../content/sagaAtlasData";
import { mulberry32 } from "../../domain/random";

/** Horizontal offset corridor (y = 176 + 46 = 222) between 06 Photoid (y=184) and 05 Dark Forest (y=252). */
export const SAGA_RING_LABEL_DY = 46;

// A taller spiral gives the numbered targets separate lanes for expanded labels.
const COMPACT_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [334, 176],
  [348, 116],
  [388, 234],
  [350, 294],
  [174, 290],
  [132, 192],
  [154, 72],
  [268, -8],
  [398, 44],
  [454, 360],
];

export const COMPACT_SAGA_NODES = SAGA_SPATIAL_NODES.map((node, i) => ({
  ...node,
  x: COMPACT_POSITIONS[i][0],
  y: COMPACT_POSITIONS[i][1],
}));

/**
 * Procedural photographic 4-arm golden Milky Way spiral galaxy canvas rendered once on mount.
 * Zero external textures, deterministic seeded distribution, <3ms paint time.
 */
export function paintSpiralGalaxy(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = 960;
  const h = 680;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#060504";
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.49;
  const rand = mulberry32(20261214);

  // Outer subtle warm-obsidian galactic halo
  const halo = ctx.createRadialGradient(cx, cy, 12, cx, cy, 345);
  halo.addColorStop(0, "rgba(255, 241, 214, 0.34)");
  halo.addColorStop(0.18, "rgba(214, 158, 92, 0.24)");
  halo.addColorStop(0.46, "rgba(132, 84, 42, 0.14)");
  halo.addColorStop(0.76, "rgba(56, 36, 20, 0.05)");
  halo.addColorStop(1, "rgba(6, 5, 4, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 4-arm logarithmic spiral dust & star-forming clouds
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const armCount = 4;
  for (let arm = 0; arm < armCount; arm++) {
    const baseAngle = (arm / armCount) * Math.PI * 2 + 0.35;
    const isPrimary = arm % 2 === 0;
    const puffs = isPrimary ? 210 : 145;
    for (let i = 0; i < puffs; i++) {
      const t = (i + 0.5) / puffs;
      const r = 18 + Math.pow(t, 0.88) * 285;
      const theta = baseAngle + Math.pow(t, 0.84) * 4.25;
      const spread = (14 + t * 44) * (isPrimary ? 1.0 : 0.78);
      const jitterR = (rand() - 0.5) * spread;
      const jitterA = (rand() - 0.5) * (0.18 + t * 0.16);
      const x = cx + Math.cos(theta + jitterA) * (r + jitterR) * 1.04;
      const y = cy + Math.sin(theta + jitterA) * (r + jitterR) * 0.94;
      const puffRadius = (10 + rand() * 26) * (1.0 - t * 0.34);
      const alpha = (isPrimary ? 0.11 : 0.072) * (1.0 - t * 0.54) * (0.68 + rand() * 0.62);

      const g = ctx.createRadialGradient(x, y, 0, x, y, puffRadius);
      const warmShift = rand();
      if (warmShift > 0.22) {
        g.addColorStop(0, `rgba(232, 178, 114, ${alpha.toFixed(4)})`);
        g.addColorStop(0.5, `rgba(156, 102, 54, ${(alpha * 0.55).toFixed(4)})`);
      } else {
        g.addColorStop(0, `rgba(186, 206, 232, ${(alpha * 0.72).toFixed(4)})`);
        g.addColorStop(0.5, `rgba(110, 128, 160, ${(alpha * 0.35).toFixed(4)})`);
      }
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, puffRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Luminous galactic bulge core
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 92);
  core.addColorStop(0, "rgba(255, 250, 238, 0.78)");
  core.addColorStop(0.24, "rgba(246, 214, 162, 0.42)");
  core.addColorStop(0.58, "rgba(180, 124, 68, 0.14)");
  core.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, Math.PI * 2);
  ctx.fill();

  // Crisp spiral-arm + deep-field stars
  for (let i = 0; i < 620; i++) {
    let x: number;
    let y: number;
    if (i < 420) {
      const arm = i % armCount;
      const t = Math.pow(rand(), 0.78);
      const r = 16 + t * 295;
      const theta =
        (arm / armCount) * Math.PI * 2 +
        0.35 +
        Math.pow(t, 0.84) * 4.25 +
        (rand() - 0.5) * 0.34;
      x = cx + Math.cos(theta) * r * 1.04;
      y = cy + Math.sin(theta) * r * 0.94;
    } else {
      x = rand() * w;
      y = rand() * h;
    }
    const radius = 0.45 + Math.pow(rand(), 2.6) * 1.35;
    const opacity = 0.22 + rand() * 0.62;
    ctx.fillStyle =
      rand() > 0.28
        ? `rgba(250, 234, 204, ${opacity.toFixed(3)})`
        : `rgba(205, 224, 248, ${opacity.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
