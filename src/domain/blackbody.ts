/**
 * Planckian blackbody effective temperature (Kelvin) to sRGB and linear-sRGB color.
 * Physically grounded CIE 1931 D65 approximation (Charity / Helland fit) with
 * C^1 smoothing across 6600 K and proper IEC 61966-2-1 linear conversion for Three.js.
 */

export function srgbChannelToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045
    ? clamped / 12.92
    : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

function kelvinBranchLow(t: number): [number, number, number] {
  const r = 255;
  const g = 99.4708025861 * Math.log(t) - 161.1195681661;
  const b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [
    Math.max(0, Math.min(255, r)) / 255,
    Math.max(0, Math.min(255, g)) / 255,
    Math.max(0, Math.min(255, b)) / 255,
  ];
}

function kelvinBranchHigh(t: number): [number, number, number] {
  const r = 329.698727446 * Math.pow(Math.max(0.5, t - 60), -0.1332047592);
  const g = 288.1221695283 * Math.pow(Math.max(0.5, t - 60), -0.0755148492);
  const b = 255;
  return [
    Math.max(0, Math.min(255, r)) / 255,
    Math.max(0, Math.min(255, g)) / 255,
    Math.max(0, Math.min(255, b)) / 255,
  ];
}

/**
 * Returns gamma-encoded sRGB [0..1] suitable for CSS, HTML Canvas, and SVG.
 */
export function kelvinToRgb(tempK: number): [number, number, number] {
  const safeK = Number.isFinite(tempK) ? tempK : 5800;
  const t = Math.max(1800, Math.min(35000, safeK)) / 100;

  // Smooth C^1 Hermite blend across 6400..6800 K to remove the Helland 6600 K jump
  if (t <= 64) return kelvinBranchLow(t);
  if (t >= 68) return kelvinBranchHigh(t);

  const u = (t - 64) / 4;
  const w = u * u * (3 - 2 * u);
  const lo = kelvinBranchLow(t);
  const hi = kelvinBranchHigh(t);
  return [
    lo[0] * (1 - w) + hi[0] * w,
    lo[1] * (1 - w) + hi[1] * w,
    lo[2] * (1 - w) + hi[2] * w,
  ];
}

/**
 * Returns physically linear sRGB [0..1] for Three.js Color / WebGL shader uniforms
 * under SRGBColorSpace output and ACESFilmicToneMapping (avoids double-gamma washout).
 */
export function kelvinToLinearRgb(tempK: number): [number, number, number] {
  const [r, g, b] = kelvinToRgb(tempK);
  return [
    srgbChannelToLinear(r),
    srgbChannelToLinear(g),
    srgbChannelToLinear(b),
  ];
}

export function kelvinToHex(tempK: number): string {
  const [r, g, b] = kelvinToRgb(tempK);
  const toHex = (v: number) =>
    Math.round(v * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
