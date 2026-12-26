/**
 * Act 08 dimensional-collapse, 4D hyperslice vault/polytope, and 2D Dual-Vector Foil shaders.
 */

import { GLSL_NOISE_2D, GLSL_NOISE_3D, GLSL_SAFE_MATH } from "./common";

/** Hyperplane-sliced 4D polytope facets & struts color-coded by 4th coordinate w (Act 08). */
export const SLICE_4D_STRUT_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = viewMatrix * wp;
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const SLICE_4D_STRUT_FRAGMENT = /* glsl */ `
  uniform float uSliceW;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 1.0, 0.0));
    if (!gl_FrontFacing) n = -n;
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.8);
    float key = 0.08 + 0.52 * safePow(max(0.0, dot(n, normalize(vec3(0.45, 0.85, 0.5)))), 1.5);
    float spec = safePow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.45, 0.85, 0.5)))), 48.0);
    float wTint = clamp(uSliceW * 0.5 + 0.5, 0.0, 1.0);
    vec3 obsidianSapphire = mix(vec3(0.008, 0.025, 0.075), vec3(0.04, 0.22, 0.52), wTint);
    vec3 crystalCol = mix(obsidianSapphire, vec3(0.78, 0.46, 0.12), smoothstep(0.55, 1.0, wTint));
    vec3 rimCol = mix(vec3(0.32, 0.88, 1.45), vec3(1.45, 0.92, 0.34), wTint);
    // Subtle optical thin-film iridescence along grazed 4D hyperplane facets
    float iriPhase = (1.0 - ndv) * 6.283 + uSliceW * 2.2;
    vec3 iridescence = 0.5 + 0.5 * cos(iriPhase + vec3(0.0, 2.094, 4.188));
    vec3 finalCol = crystalCol * key + (rimCol + iridescence * 0.28) * fresnel * 1.12 + vec3(1.38, 1.42, 1.5) * spec * 1.25;
    gl_FragColor = vec4(finalCol, clamp(uOpacity * (0.58 + 0.42 * fresnel), 0.0, 0.94));
  }
`;

/** 3-sphere S^3 hyperslice vault boundary for Droplet 4D ambush (Act 08). */
export const SPHERE_VAULT_4D_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}

  void main() {
    vLocalPos = safeNormalize(position, vec3(0.0, 1.0, 0.0));
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = safeNormalize(normalMatrix * normal, vec3(0.0, 0.0, 1.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const SPHERE_VAULT_4D_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSliceW;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  ${GLSL_SAFE_MATH}
  ${GLSL_NOISE_3D}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 0.0, 1.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fresnel = safePow(1.0 - ndv, 2.8);
    float flow = noise(vLocalPos * 4.2 + vec3(uTime * 0.14, uSliceW * 2.5, -uTime * 0.12));
    float slice = clamp(uSliceW * 0.5 + 0.5, 0.0, 1.0);
    float geodesicU = atan(vLocalPos.z, vLocalPos.x) * 4.0 + uTime * 0.06 + slice * 3.0;
    float geodesicV = asin(clamp(vLocalPos.y, -1.0, 1.0)) * 7.0 - uTime * 0.04;
    float geodesicLine = 1.0 - smoothstep(
      0.0,
      0.16 + fwidth(geodesicU) * 1.4,
      abs(sin(geodesicU) * sin(geodesicV))
    );
    float contourNoise = noise(vLocalPos * 12.0 + vec3(uTime * 0.03, slice * 5.0, -uTime * 0.02));
    float contourCaustic = geodesicLine * smoothstep(0.34, 0.82, contourNoise);
    float equatorialW = exp(-vLocalPos.y * vLocalPos.y * 42.0) * (0.55 + 0.45 * abs(uSliceW));
    vec3 obsidian = vec3(0.004, 0.010, 0.028);
    vec3 sapphire = vec3(0.025, 0.18, 0.52);
    vec3 membrane = mix(obsidian, sapphire, smoothstep(0.18, 0.92, fresnel + 0.28 * flow));
    vec3 iceCyan = vec3(0.34, 0.90, 1.18);
    vec3 brassGold = vec3(1.42, 0.78, 0.22);
    vec3 edge = mix(iceCyan, brassGold, smoothstep(0.48, 0.92, slice));
    vec3 col = membrane * (0.28 + 0.72 * fresnel)
      + edge * (fresnel * 1.18 + contourCaustic * 0.72)
      + brassGold * equatorialW * 1.35;
    float alpha = (0.06 + 0.78 * fresnel + contourCaustic * 0.22 + equatorialW * 0.34) * uOpacity;
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.90));
  }
`;

export const DUAL_VECTOR_FOIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vOffset;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vOffset = position.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const DUAL_VECTOR_FOIL_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  uniform vec2 uSunWorld;
  uniform vec2 uFoilOrigin;
  uniform float uWaveRadius;
  varying vec2 vUv;
  varying vec2 vOffset;
  varying vec3 vWorldPos;

  ${GLSL_NOISE_2D}
  ${GLSL_SAFE_MATH}

  void main() {
    vec2 dp = vOffset / max(uWaveRadius, 0.2);
    float r = length(dp);
    float sweepR = clamp(0.06 + uProgress * 0.96, 0.02, 1.05);
    float inside = 1.0 - smoothstep(sweepR - 0.04, sweepR + 0.015, r);
    float dEdge = (r - sweepR) * 34.0;
    float edge = exp(-(dEdge * dEdge));

    vec2 sunRel = (vOffset + uFoilOrigin - uSunWorld) / 3.2;
    float sunDist = length(sunRel);
    vec2 swirl = vec2(-sunRel.y, sunRel.x) / (sunDist + 0.18);
    float eddyN = fbm2(sunRel * 3.0 + vec2(uTime * 0.04, -uTime * 0.03));
    vec2 curlOffset = vec2(cos(eddyN * 6.283), sin(eddyN * 6.283)) * 0.42;
    vec2 flowDir = normalize(swirl + curlOffset + vec2(1e-4, 0.0));
    vec2 flowNorm = vec2(-flowDir.y, flowDir.x);

    vec2 strokeUv = vec2(dot(sunRel, flowDir) * 3.8 + uTime * 0.12, dot(sunRel, flowNorm) * 19.0 + eddyN * 3.5);
    float stroke = fbm2(strokeUv);
    float impasto = smoothstep(0.28, 0.82, stroke);

    float angle = atan(sunRel.y, sunRel.x);
    float spiral = 0.5 + 0.5 * sin(sunDist * 18.0 - angle * 3.0 - uTime * 1.4 + stroke * 2.4);
    float solarCore = exp(-sunDist * sunDist * 14.0);

    vec3 ultramarine = vec3(0.035, 0.095, 0.28);
    vec3 cobalt = vec3(0.11, 0.34, 0.72);
    vec3 turquoise = vec3(0.34, 0.78, 0.94);
    vec3 cadmiumGold = vec3(1.18, 0.78, 0.24);
    vec3 ivoryFlare = vec3(0.72, 0.68, 0.54);

    vec3 paint = mix(ultramarine, cobalt, impasto * 0.85);
    paint = mix(paint, turquoise, smoothstep(0.55, 0.92, spiral * stroke) * 0.72);
    float goldVein = smoothstep(0.58, 0.86, stroke * (0.45 + 0.55 * cos(sunDist * 11.0 + angle * 2.0 - uTime * 0.7)));
    paint = mix(paint, cadmiumGold, max(goldVein * 0.75, solarCore * 0.92));
    paint += ivoryFlare * solarCore * 0.32;

    // Broken painter-impasto arcs advect smoothly with the wavefront (avoid atan branch-cut fwidth spikes)
    float az = atan(dp.y, dp.x + 1e-6);
    float phase = 56.0 * (r - sweepR) + az * 2.0 + 3.4 * eddyN - 0.65 * uTime;
    float ridgeAa = 1.0 - smoothstep(0.012, 0.048, fwidth(r));
    float curl = cos(phase + 0.52 * sin(az * 5.0 + r * 14.0));
    float ridges = smoothstep(0.71, 0.99, curl) * (0.18 + 0.82 * impasto) * ridgeAa;
    float glints = smoothstep(0.1, 0.87, sin(az * 7.0 - 24.0 * r + uTime + stroke * 5.0));
    paint += mix(turquoise, cadmiumGold, glints) * ridges * 0.78;

    float slip = uProgress < 0.3 ? exp(-dot(dp, dp) * 280.0) * (1.0 - smoothstep(0.12, 0.3, uProgress)) : 0.0;
    float crackle = 0.82 + 0.36 * eddyN;
    float ndv = abs(safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 1.0, 0.0)).y);
    float grazing = safePow(clamp(1.0 - ndv, 0.0, 1.0), 2.2);
    float thicknessPhase = 18.0 * r + 3.5 * eddyN + uProgress * 4.0;
    vec3 spectral = 0.5 + 0.5 * cos(thicknessPhase + vec3(0.0, 2.094, 4.188));
    vec3 rim = mix(vec3(0.18, 0.72, 1.0), vec3(1.0, 0.48, 0.12), spectral.b) * edge * (0.35 + 0.65 * grazing) * crackle;
    vec3 unbindCore = vec3(0.42, 0.58, 0.78) * exp(-dEdge * dEdge * 32.0) * (0.35 + 0.65 * eddyN);

    vec3 col = paint * inside + rim + unbindCore * 0.35 + vec3(1.2, 1.6, 1.9) * slip;
    float alpha = clamp(inside * (0.22 + impasto * 0.26 + solarCore * 0.16 + ridges * 0.18) + edge * 0.58 + slip * 0.52, 0.0, 0.74);
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const UNFOLD_2D_VERTEX = /* glsl */ `
  uniform float uCollapse;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vCollapse;

  ${GLSL_SAFE_MATH}

  void main() {
    vUv = uv;
    vCollapse = clamp(uCollapse, 0.0, 1.0);
    // Unfold 3D planetary volume smoothly into y = 0 Starry Night spiral canvas
    vec3 pos = position;
    float spread = 1.0 + vCollapse * 0.72;
    pos.x *= spread;
    pos.z *= spread;
    pos.y *= max(0.015, 1.0 - vCollapse * 0.985);
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    vec3 blendedN = mix(normal, vec3(0.0, 1.0, 0.0), vCollapse * 0.88);
    vWorldNormal = safeNormalize(mat3(modelMatrix) * blendedN, vec3(0.0, 1.0, 0.0));
    vNormal = safeNormalize(normalMatrix * blendedN, vec3(0.0, 1.0, 0.0));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const UNFOLD_2D_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform vec3 uSunWorldPos;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vCollapse;

  ${GLSL_SAFE_MATH}

  vec2 unfoldVortex(vec2 p, vec2 c, float radius, float spin) {
    vec2 q = p - c;
    float a = spin * exp(-dot(q, q) / max(1e-4, radius * radius));
    float s = sin(a);
    float k = cos(a);
    return c + mat2(k, s, -s, k) * q;
  }

  void main() {
    float f = smoothstep(0.06, 0.96, vCollapse);
    // Counter-rotating Van Gogh Starry Night impasto vortices unfolding planetary strata into 2D oil painting
    vec2 p = vUv * 2.0 - 1.0;
    vec2 q = p;
    q = unfoldVortex(q, vec2(-0.32,  0.18), 0.54,  4.2 * f);
    q = unfoldVortex(q, vec2( 0.36, -0.14), 0.42, -4.8 * f);
    q = unfoldVortex(q, vec2( 0.04,  0.48), 0.32,  3.0 * f);
    q.x += 0.062 * f * sin(12.0 * q.y + 2.1 * sin(5.0 * q.x) - uTime * 0.25 * (1.0 - f));
    vec2 swirlUv = vec2(q.x * 0.5 + 0.5, clamp(q.y * 0.5 + 0.5, 0.002, 0.998));

    vec3 tex = texture2D(uMap, mix(vUv, swirlUv, f)).rgb;

    // Physical radial solar lighting & atmospheric limb Fresnel in 3D before collapse
    vec3 wn = safeNormalize(vWorldNormal, vec3(0.0, 1.0, 0.0));
    vec3 toSun = safeNormalize(uSunWorldPos - vWorldPos, vec3(0.45, 0.85, 0.35));
    vec3 viewDir = safeNormalize(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));
    float sunDot = dot(wn, toSun);
    float dayLit = 0.08 + 1.05 * smoothstep(-0.18, 0.62, sunDot);
    float fresnel = safePow(1.0 - clamp(abs(dot(wn, viewDir)), 0.0, 1.0), 3.2);
    vec3 atmoLimb = vec3(0.42, 0.72, 1.05) * fresnel * (0.18 + 0.45 * max(0.0, sunDot)) * (1.0 - f);
    vec3 lit3d = tex * dayLit + atmoLimb;

    // Derivative-filtered painted brushstroke ridges + transitional cobalt/gold dimensional unbinding flash
    float phase = 145.0 * q.y + 4.5 * sin(8.5 * q.x) + 2.2 * sin(19.0 * q.x + 6.5 * q.y);
    float aa = 1.0 - smoothstep(0.8, 3.14, fwidth(phase));
    float stroke = pow(0.5 + 0.5 * cos(phase), 4.0) * aa;
    float unbindFlash = sin(f * 3.14159265) * 0.45;
    vec3 starPalette = mix(vec3(0.10, 0.26, 0.62), vec3(1.18, 0.82, 0.28), stroke);
    vec3 painted = mix(tex, starPalette, 0.24 * f) * (1.05 + f * 0.30 * (stroke - 0.18))
      + f * stroke * vec3(0.18, 0.12, 0.05)
      + vec3(0.45, 0.88, 1.15) * unbindFlash * (0.35 + 0.65 * fresnel);

    vec3 col = mix(lit3d, painted, f * 0.90);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const POLYTOPE_STRUT_4D_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vInstColor;

  ${GLSL_SAFE_MATH}

  void main() {
    vec4 p = vec4(position, 1.0);
    vec3 n = normal;
    vec3 instCol = vec3(0.32, 0.85, 1.15);
    #ifdef USE_INSTANCING
      p = instanceMatrix * p;
      n = mat3(instanceMatrix) * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      instCol = instanceColor;
    #endif
    vInstColor = instCol;
    vec4 mvPos = modelViewMatrix * p;
    vNormal = safeNormalize(normalMatrix * n, vec3(0.0, 1.0, 0.0));
    vViewDir = safeNormalize(-mvPos.xyz, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const POLYTOPE_STRUT_4D_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vInstColor;

  ${GLSL_SAFE_MATH}

  void main() {
    vec3 n = safeNormalize(vNormal, vec3(0.0, 1.0, 0.0));
    vec3 v = safeNormalize(vViewDir, vec3(0.0, 0.0, 1.0));
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float core = pow(ndv, 0.55);
    float fresnel = pow(1.0 - ndv, 2.2);
    float pulse = 0.85 + 0.15 * sin(uTime * 1.4);
    vec3 col = vInstColor * (1.25 * core + 1.85 * fresnel) * pulse;
    gl_FragColor = vec4(col, clamp(0.45 + 0.48 * core + 0.35 * fresnel, 0.0, 0.96));
  }
`;
