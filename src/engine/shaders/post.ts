/**
 * Full-screen post-processing vignette & 8-bit quantization dither shader.
 */

export const VIGNETTE_DITHER_SHADER = {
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
      float vignette = 1.0 - 0.14 * dot(d, d);
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      float dither = (n - 0.5) * (1.0 / 255.0);
      gl_FragColor = vec4(max(vec3(0.0), tex.rgb * vignette + dither), tex.a);
    }
  `,
};
