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
