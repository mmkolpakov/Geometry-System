/**
 * Custom scientific GLSL shaders for Kontur Observatory:
 *  1. Gaia 3D Starfield (Airy-disk PSF, Planckian color per star, crisp distance sizing)
 *  2. Stellar Photosphere (limb darkening + animated plasma granulation, zero flat balls)
 *  3. Volumetric Fresnel Light / Radio Wave Shell (for Red Coast c-pulse & Earth Radio Sphere)
 *  4. Planetary Surface Atmospheric Scattering Sky Dome (driven by 3 real-time star altitudes & flux)
 */

export const GAIA_STAR_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uPixelRatio;
  uniform float uScale;

  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.5, -mvPos.z);
    float ptSize = aSize * uScale * uPixelRatio * (115.0 / pow(dist, 0.72));
    gl_PointSize = clamp(ptSize, 1.35, 18.0);
    vAlpha = clamp(1.35 / pow(dist * 0.015 + 1.0, 0.42), 0.28, 1.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const GAIA_STAR_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;
    // Airy-like sharp bright core + gentle halo
    float core = exp(-r * r * 28.0);
    float halo = exp(-r * 6.5) * 0.42;
    float intensity = core + halo;
    vec3 col = mix(vColor, vec3(1.0), core * 0.55);
    gl_FragColor = vec4(col * intensity, intensity * vAlpha);
  }
`;

export const STAR_SURFACE_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = normalize(position);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const STAR_SURFACE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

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

  void main() {
    float mu = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    // Eddington-like limb darkening: I(mu) = 0.4 + 0.6 * mu
    float limb = 0.42 + 0.58 * pow(mu, 0.65);
    float gran = fbm(vLocalPos * 5.2 + vec3(uTime * 0.14, -uTime * 0.08, uTime * 0.11));
    vec3 hotCore = mix(uColor, vec3(1.0, 0.99, 0.96), 0.38 * pow(mu, 1.5));
    vec3 col = hotCore * limb * (0.86 + 0.28 * gran);
    // Subtle chromospheric rim glow
    float rim = pow(1.0 - mu, 3.0) * 0.35;
    col += uColor * rim;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const WAVE_SHELL_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const WAVE_SHELL_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float ndv = abs(dot(normalize(vNormal), normalize(vViewDir)));
    float fresnel = pow(1.0 - ndv, 3.4);
    float alpha = (0.025 + 0.62 * fresnel) * uOpacity;
    gl_FragColor = vec4(uColor * (0.88 + 0.45 * fresnel), alpha);
  }
`;

export const SURFACE_SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SURFACE_SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uStarDirs[3];
  uniform vec3 uStarColors[3];
  uniform float uStarFlux[3];
  uniform float uTempNorm; // 0 = frozen, 0.5 = stable, 1 = scorching
  varying vec3 vDir;

  void main() {
    vec3 d = normalize(vDir);
    float elev = clamp(d.y, -0.2, 1.0);

    // Base twilight / atmosphere tint driven by radiative climate
    vec3 coldZenith = vec3(0.015, 0.025, 0.06);
    vec3 coldHorizon = vec3(0.05, 0.09, 0.16);
    vec3 stableZenith = vec3(0.03, 0.08, 0.17);
    vec3 stableHorizon = vec3(0.16, 0.25, 0.36);
    vec3 hotZenith = vec3(0.22, 0.07, 0.03);
    vec3 hotHorizon = vec3(0.62, 0.28, 0.11);

    vec3 zenith = uTempNorm < 0.5
      ? mix(coldZenith, stableZenith, uTempNorm * 2.0)
      : mix(stableZenith, hotZenith, (uTempNorm - 0.5) * 2.0);
    vec3 horizon = uTempNorm < 0.5
      ? mix(coldHorizon, stableHorizon, uTempNorm * 2.0)
      : mix(stableHorizon, hotHorizon, (uTempNorm - 0.5) * 2.0);

    vec3 sky = mix(horizon, zenith, pow(max(0.0, elev), 0.55));

    // Add physical forward-scattering glow around each of the 3 suns above the horizon
    for (int i = 0; i < 3; i++) {
      float starElev = uStarDirs[i].y;
      float vis = smoothstep(-0.12, 0.08, starElev);
      float cosTheta = max(0.0, dot(d, normalize(uStarDirs[i])));
      float scatter = pow(cosTheta, 6.0) * 0.22 + pow(cosTheta, 64.0) * 0.45;
      float weight = clamp(uStarFlux[i] * 0.45, 0.08, 1.4);
      sky += uStarColors[i] * scatter * vis * weight;
    }

    // Darken cleanly below horizon
    sky *= smoothstep(-0.08, 0.02, d.y);
    gl_FragColor = vec4(sky, 1.0);
  }
`;
