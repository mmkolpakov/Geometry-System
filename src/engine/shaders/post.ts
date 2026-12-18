/**
 * Cinema HDR optical stack:
 * 1. LINEAR_VIGNETTE_SHADER (pre-OutputPass linear HDR): true HDR horizontal anamorphic lens streak
 *    from specular peaks (lum > 1.25) + smooth optical lens vignette.
 * 2. DISPLAY_DITHER_SHADER (post-OutputPass display): micro corner-only optical dispersion &
 *    35mm triangular-distribution blue-noise dither preventing dark-space banding.
 */

export const LINEAR_VIGNETTE_SHADER = {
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

    vec3 streakTap(vec2 uv, float w) {
      vec3 c = max(texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999))).rgb, vec3(0.0));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float excess = max(0.0, l - 2.1) / max(l, 1e-4);
      return c * excess * w;
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 baseCol = max(tex.rgb, vec3(0.0));

      // Tight Panavision-style horizontal anamorphic streak preserving spectral source hue
      vec3 flare = vec3(0.0);
      for (int i = 1; i <= 12; i++) {
        float fi = float(i);
        float dx = fi * 0.0016;
        float w = exp(-fi * 0.26) * 0.13;
        flare += streakTap(vUv + vec2(dx, 0.0), w) + streakTap(vUv - vec2(dx, 0.0), w);
      }
      vec3 anamorphicTint = vec3(0.92, 0.96, 1.06);

      vec2 d = vUv - 0.5;
      float vignette = clamp(1.0 - uVignette * dot(d, d), 0.0, 1.0);
      gl_FragColor = vec4((baseCol + flare * anamorphicTint * 0.34) * vignette, tex.a);
    }
  `,
};

export const DISPLAY_DITHER_SHADER = {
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
    varying vec2 vUv;

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      // Corner-only subtle optical dispersion (zero center blur)
      vec2 shift = d * r2 * 0.0018;
      float r = texture2D(tDiffuse, clamp(vUv + shift, vec2(0.001), vec2(0.999))).r;
      vec4 base = texture2D(tDiffuse, vUv);
      float b = texture2D(tDiffuse, clamp(vUv - shift, vec2(0.001), vec2(0.999))).b;
      vec3 col = vec3(r, base.g, b);

      // Triangular Interleaved Gradient Noise (IGN) dither eliminates dark-space banding cleanly
      float n1 = ign(gl_FragCoord.xy);
      float n2 = ign(gl_FragCoord.xy + vec2(17.0, 31.0));
      float dither = (n1 + n2 - 1.0) * (1.15 / 255.0);
      gl_FragColor = vec4(clamp(col + dither, vec3(0.0), vec3(1.0)), base.a);
    }
  `,
};

export const VIGNETTE_DITHER_SHADER = DISPLAY_DITHER_SHADER;
