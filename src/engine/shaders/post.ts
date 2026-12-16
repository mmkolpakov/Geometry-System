/**
 * Linear HDR optical vignette (pre-OutputPass) & post-OutputPass 8-bit quantization dither shaders.
 */

export const LINEAR_VIGNETTE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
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
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float vignette = clamp(1.0 - 0.14 * dot(d, d), 0.0, 1.0);
      gl_FragColor = vec4(max(tex.rgb, vec3(0.0)) * vignette, tex.a);
    }
  `,
};

export const DISPLAY_DITHER_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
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
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      float dither = (n - 0.5) * (1.0 / 255.0);
      gl_FragColor = vec4(clamp(tex.rgb + dither, vec3(0.0), vec3(1.0)), tex.a);
    }
  `,
};

export const VIGNETTE_DITHER_SHADER = DISPLAY_DITHER_SHADER;
