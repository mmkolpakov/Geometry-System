/**
 * Planckian blackbody effective temperature (Kelvin) to linear-sRGB and gamma-encoded sRGB.
 * Uses Kang et al. (2002) CIE 1931 2-deg Planckian locus chromaticity coordinates (x, y)
 * with smooth cubic Hermite blending across the 2222 K and 4000 K branch junctions for genuine
 * C^1 continuity across [1800, 35000] K, transformed via the IEC 61966-2-1 D65 matrix.
 * Solar photosphere (5778 K) yields true space-viewed solar white-cream rather than false orange.
 */

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function srgbChannelToLinear(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.04045
    ? clamped / 12.92
    : Math.pow((clamped + 0.055) / 1.055, 2.4);
}

export function linearChannelToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

/**
 * Returns physically linear sRGB [0..1] normalized to max channel = 1.0 for WebGL shaders
 * under SRGBColorSpace output and NeutralToneMapping.
 */
export function kelvinToLinearRgb(tempK: number): [number, number, number] {
  const safeK = Number.isFinite(tempK) ? tempK : 5778;
  const T = Math.max(1800, Math.min(35000, safeK));

  // Kang et al. (2002) Planckian locus in CIE 1931 (x_c, y_c) with C^1 Hermite blending
  const invT = 1 / T;
  const invT2 = invT * invT;
  const invT3 = invT2 * invT;

  const xcLow = -0.2661239e9 * invT3 - 0.2343589e6 * invT2 + 0.8776956e3 * invT + 0.17991;
  const xcHigh = -3.0258469e9 * invT3 + 2.1070379e6 * invT2 + 0.2226347e3 * invT + 0.24039;
  const wXc = smoothstep(3850, 4150, T);
  const xc = xcLow * (1 - wXc) + xcHigh * wXc;

  const xc2 = xc * xc;
  const xc3 = xc2 * xc;
  const ycLow = -1.1063814 * xc3 - 1.3481102 * xc2 + 2.18555832 * xc - 0.20219683;
  const ycMid = -0.9549476 * xc3 - 1.37418593 * xc2 + 2.09137015 * xc - 0.16748867;
  const ycHigh = 3.081758 * xc3 - 5.8733867 * xc2 + 3.75112997 * xc - 0.37001483;
  const wY1 = smoothstep(2150, 2300, T);
  const wY2 = smoothstep(3850, 4150, T);
  const yc12 = ycLow * (1 - wY1) + ycMid * wY1;
  const yc = yc12 * (1 - wY2) + ycHigh * wY2;

  const Y = 1.0;
  const X = (xc * Y) / Math.max(1e-4, yc);
  const Z = ((1.0 - xc - yc) * Y) / Math.max(1e-4, yc);

  // CIE XYZ -> Linear sRGB (IEC 61966-2-1 D65)
  let r = Math.max(0, 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z);
  let g = Math.max(0, -0.969266 * X + 1.8760108 * Y + 0.041556 * Z);
  let b = Math.max(0, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z);

  const peak = Math.max(1e-6, r, g, b);
  r /= peak;
  g /= peak;
  b /= peak;
  return [r, g, b];
}

/**
 * Returns gamma-encoded sRGB [0..1] suitable for CSS, HTML Canvas, and SVG.
 */
export function kelvinToRgb(tempK: number): [number, number, number] {
  const [lr, lg, lb] = kelvinToLinearRgb(tempK);
  return [
    linearChannelToSrgb(lr),
    linearChannelToSrgb(lg),
    linearChannelToSrgb(lb),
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
