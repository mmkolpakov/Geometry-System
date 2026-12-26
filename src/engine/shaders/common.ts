/**
 * Shared procedural GLSL noise, FBM, and NaN-safe math helpers for Ephemeris shaders.
 */

export const GLSL_SAFE_MATH = /* glsl */ `
  vec3 safeNormalize(vec3 v, vec3 fallback) {
    float l2 = dot(v, v);
    return l2 > 1e-10 ? v * inversesqrt(l2) : fallback;
  }

  float safePow(float base, float exponent) {
    return base > 1e-5 ? pow(base, exponent) : 0.0;
  }
`;

export const GLSL_NOISE_2D = /* glsl */ `
  float hash2(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
      mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = p * 2.08 + vec2(4.2, 1.7);
      a *= 0.5;
    }
    return v;
  }
`;

export const GLSL_NOISE_3D = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }
`;

export const GLSL_FBM_3D = /* glsl */ `
  ${GLSL_NOISE_3D}
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.1 + vec3(0.13, -0.09, 0.17);
      a *= 0.5;
    }
    return v;
  }
`;

/**
 * Analytical ray-sphere angular coverage eclipse test:
 * returns 0 (full sunlight) .. 1 (total umbra), smooth penumbra band of width 2*sigma.
 */
export const GLSL_ECLIPSE_MATH = /* glsl */ `
  float computeSphereEclipse(vec3 P, vec3 sunPos, float sunR, vec3 occPos, float occR) {
    if (occR <= 0.0 || sunR <= 0.0) return 0.0;
    vec3 toS = sunPos - P;
    vec3 toO = occPos - P;
    float dS = length(toS);
    float dO = length(toO);
    if (dO >= dS || dO < 1e-5) return 0.0;
    vec3 uS = toS / dS;
    vec3 uO = toO / dO;
    float cosT = dot(uS, uO);
    if (cosT <= 0.0) return 0.0;
    float theta = acos(clamp(cosT, -1.0, 1.0));
    float sigma = asin(clamp(sunR / max(dS, sunR + 1e-4), 0.0, 1.0));
    float alpha = asin(clamp(occR / max(dO, occR + 1e-4), 0.0, 1.0));
    return 1.0 - smoothstep(max(0.0, alpha - sigma), alpha + sigma, theta);
  }
`;

/** Sin-free 2D hash & Hermite bilinear value noise (shared by Act 08 infall veil & Act 09 sky dome). */
export const GLSL_HASH21_VNOISE = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
`;

/** 2D value noise with analytical partial derivatives (val, d/dx, d/dy). */
export const GLSL_NOISE_2D_DERIV = /* glsl */ `
  float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  vec3 n2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    vec2 du = 6.0 * f * (1.0 - f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    float k = a - b - c + d;
    return vec3(
      a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
      du.x * (b - a + k * u.y),
      du.y * (c - a + k * u.x)
    );
  }
`;

/** Jiménez (2014) Interleaved Gradient Noise & triangular dither helper (eliminates 8-bit banding). */
export const GLSL_IGN = /* glsl */ `
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  float ignTriangular(vec2 p) {
    return ign(p) + ign(p + vec2(17.0, 31.0)) - 1.0;
  }
`;
