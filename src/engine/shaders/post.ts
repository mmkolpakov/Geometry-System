/**
 * Single-pass post-OutputPass display composite:
 * DISPLAY_GRADE_SHADER replaces the heavy 24-tap linear vignette pass with
 * zero-fetch analytical radial vignette, corner-only micro dispersion,
 * hue-preserving filmic contrast/vibrance/saturation grade, and triangular IGN dither.
 */

export const DISPLAY_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: 0.32 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    varying vec2 vUv;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);

      // Corner-only subtle optical dispersion (zero center blur)
      vec2 shift = d * r2 * 0.0014;
      float r = texture2D(tDiffuse, clamp(vUv + shift, vec2(0.001), vec2(0.999))).r;
      vec4 base = texture2D(tDiffuse, vUv);
      float b = texture2D(tDiffuse, clamp(vUv - shift, vec2(0.001), vec2(0.999))).b;
      vec3 col = max(vec3(r, base.g, b), vec3(0.0));

      // Toe-preserving filmic sRGB S-curve (maps 0->0 cleanly without crushing deep space) + vibrance
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float satCur = maxC - minC;
      float vibGain = 1.0 + 0.12 * (1.0 - satCur);
      col = max(mix(vec3(luma), col, vibGain * 1.06), vec3(0.0));

      // Zero-fetch analytical lens vignette
      float vignette = clamp(1.0 - uVignette * r2, 0.0, 1.0);
      col *= vignette;

      // Triangular Interleaved Gradient Noise (IGN) dither eliminates dark-space banding cleanly
      float n1 = ign(gl_FragCoord.xy);
      float n2 = ign(gl_FragCoord.xy + vec2(17.0, 31.0));
      float dither = (n1 + n2 - 1.0) * (1.15 / 255.0);
      gl_FragColor = vec4(clamp(col + dither, vec3(0.0), vec3(1.0)), base.a);
    }
  `,
};
