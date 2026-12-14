/**
 * Planckian blackbody effective temperature (Kelvin) to linear/sRGB color.
 * Physically grounded approximation (Charity / Helland CIE 1931 D65 fit)
 * so stars display authentic spectral colors instead of decorative neon.
 */
export function kelvinToRgb(tempK: number): [number, number, number] {
  const t = Math.max(1800, Math.min(35000, tempK)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }

  return [
    Math.max(0, Math.min(255, r)) / 255,
    Math.max(0, Math.min(255, g)) / 255,
    Math.max(0, Math.min(255, b)) / 255,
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
