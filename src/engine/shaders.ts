/**
 * Custom HDR linear-space scientific GLSL shaders for Kontur Observatory (v3.1):
 * Output feeds directly into HalfFloat EffectComposer -> UnrealBloomPass -> OutputPass (ACESFilmic + sRGB).
 *  1. Gaia 3D Starfield (Airy-disk PSF, linear HDR core)
 *  2. Stellar Photosphere (Eddington limb darkening + convective granulation)
 *  3. Volumetric Fresnel Light / Radio Wave Shell
 *  4. 3D Gravitational Potential Well Surface (fwidth() equipotential contours + HDR well glow)
 *  5. Planetary Surface Atmospheric Scattering Sky Dome (Rayleigh + Mie + twilight stars)
 *  6. Milky Way Deep-Space Dust Lane & Galactic Halo Backdrop
 *  7. Planetary Rayleigh Atmosphere Rim Shell
 *  8. Stratified High-Altitude Trisolaris Cloud Canopy (3-Sun dynamic lighting)
 *  9. Gargantua Relativistic Keplerian Accretion Disk (Doppler beaming + ISCO temperature)
 * 10. Morris-Thorne Spherical Wormhole Portal Lens (Einstein photon ring + refracted galaxy)
 * 11. Calabi-Yau Quintic Iridescent Crystal Manifold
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
    float core = exp(-r * r * 30.0);
    float halo = exp(-r * 6.8) * 0.38;
    float intensity = core + halo;
    vec3 col = mix(vColor, vec3(1.0), core * 0.48) * intensity * 1.55;
    gl_FragColor = vec4(col, intensity * vAlpha);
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
    // Calibrated HDR range: keeps boiling granulation, sunspots & limb darkening vivid without ACES white blowout
    float limb = 0.22 + 0.78 * pow(mu, 0.65);
    float cellsLarge = fbm(vLocalPos * 6.5 + vec3(uTime * 0.09, -uTime * 0.06, uTime * 0.08));
    float cellsMed = fbm(vLocalPos * 14.5 - vec3(uTime * 0.14, uTime * 0.07, -uTime * 0.11));
    float cellsFine = noise(vLocalPos * 28.0 + vec3(0.0, uTime * 0.16, -uTime * 0.12));

    // Active magnetic sunspots (dark umbra + warm penumbra) + surrounding bright faculae network
    float spotField = fbm(vLocalPos * 3.1 + vec3(1.4, 0.5, -1.1));
    float umbra = smoothstep(0.65, 0.76, spotField);
    float penumbra = smoothstep(0.57, 0.66, spotField) * (1.0 - umbra * 0.5);
    float faculae = smoothstep(0.49, 0.59, spotField) * (1.0 - penumbra) * 0.28;

    float gran = 0.48 + 0.52 * (cellsLarge * 0.52 + cellsMed * 0.34 + cellsFine * 0.14);
    gran = gran * (1.0 - 0.62 * umbra - 0.24 * penumbra) + faculae;

    // Warm blackbody interior modulation (preserves golden/orange/blue tint)
    vec3 sunCol = mix(uColor * 0.78, uColor * 1.12 + vec3(0.14, 0.09, 0.02), pow(mu, 0.9) * gran);
    vec3 col = sunCol * limb * (0.68 + 0.36 * gran);
    // Chromospheric limb prominence glow triggers subtle bloom only at the silhouette rim
    float rim = pow(1.0 - mu, 3.2) * 0.92;
    col += (uColor * 1.25 + vec3(0.24, 0.10, 0.02)) * rim;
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
    float fresnel = pow(1.0 - ndv, 3.2);
    float alpha = (0.03 + 0.68 * fresnel) * uOpacity;
    gl_FragColor = vec4(uColor * (1.05 + 0.85 * fresnel), alpha);
  }
`;

export const POTENTIAL_WELL_VERTEX = /* glsl */ `
  varying vec2 vXZ;
  varying float vY;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vXZ = position.xz;
    vY = position.y;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const POTENTIAL_WELL_FRAGMENT = /* glsl */ `
  varying vec2 vXZ;
  varying float vY;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  uniform float uMaxRadius;
  uniform vec4 uWellStars[3];

  void main() {
    float r = length(vXZ);
    float radialFade = 1.0 - smoothstep(uMaxRadius * 0.68, uMaxRadius * 0.98, r);
    if (radialFade <= 0.004) discard;

    // Exact per-pixel analytic gravitational potential eliminates polygon octagon faceting on contours
    float yRef = -0.35;
    float phi = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 st = uWellStars[i];
      if (st.w > 0.0) {
        vec2 d2 = vXZ - st.xz;
        float dy = st.y - yRef;
        float dist = sqrt(dot(d2, d2) + dy * dy * 0.35 + 0.24);
        phi -= st.w / dist;
      }
    }
    float analyticY = max(-2.35, phi * 0.62);
    float depth = clamp(-analyticY / 2.25, 0.0, 1.0);

    float contourCoord = analyticY * 5.2;
    float cDist = abs(fract(contourCoord - 0.5) - 0.5) / max(0.0005, fwidth(contourCoord));
    float contourLine = 1.0 - smoothstep(0.0, 1.35, cDist);

    vec2 gCoord = vXZ;
    vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(gCoord));
    float gridLine = 1.0 - min(smoothstep(0.0, 1.25, gDist.x), smoothstep(0.0, 1.25, gDist.y));

    vec3 cOuter = vec3(0.025, 0.048, 0.095);
    vec3 cMid = vec3(0.06, 0.24, 0.36);
    vec3 cDeep = vec3(0.95, 0.48, 0.14);
    vec3 baseCol = depth < 0.5
      ? mix(cOuter, cMid, depth * 2.0)
      : mix(cMid, cDeep, (depth - 0.5) * 2.0);

    vec3 n = normalize(vNormal);
    float slopeLight = 0.58 + 0.42 * abs(dot(n, normalize(vec3(0.35, 0.88, 0.32))));
    vec3 col = baseCol * slopeLight;

    vec3 contourCol = mix(vec3(0.26, 0.72, 0.9), vec3(1.35, 0.96, 0.48), pow(depth, 0.72));
    col += contourCol * contourLine * (0.3 + 0.68 * depth);
    col += vec3(0.14, 0.38, 0.55) * gridLine * 0.22;

    float alpha = (0.24 + 0.42 * depth + 0.34 * contourLine + 0.12 * gridLine) * radialFade;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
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
  uniform float uTempNorm;
  uniform float uDaylight;
  varying vec3 vDir;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 d = normalize(vDir);
    float elev = clamp(d.y, 0.0, 1.0);
    float horizonBand = pow(1.0 - elev, 4.2);

    vec3 nightZenith = vec3(0.003, 0.006, 0.016);
    vec3 nightHorizon = vec3(0.012, 0.022, 0.042);

    vec3 coldZenith = vec3(0.012, 0.032, 0.085);
    vec3 coldHorizon = vec3(0.065, 0.135, 0.24);
    vec3 stableZenith = vec3(0.024, 0.085, 0.22);
    vec3 stableHorizon = vec3(0.18, 0.31, 0.46);
    vec3 hotZenith = vec3(0.18, 0.065, 0.028);
    vec3 hotHorizon = vec3(0.58, 0.24, 0.085);

    vec3 dayZenith = uTempNorm < 0.5
      ? mix(coldZenith, stableZenith, uTempNorm * 2.0)
      : mix(stableZenith, hotZenith, (uTempNorm - 0.5) * 2.0);
    vec3 dayHorizon = uTempNorm < 0.5
      ? mix(coldHorizon, stableHorizon, uTempNorm * 2.0)
      : mix(stableHorizon, hotHorizon, (uTempNorm - 0.5) * 2.0);

    vec3 zenith = mix(nightZenith, dayZenith, uDaylight);
    vec3 horizon = mix(nightHorizon, dayHorizon, uDaylight);
    vec3 sky = mix(zenith, horizon, pow(1.0 - elev, 2.3));

    for (int i = 0; i < 3; i++) {
      vec3 sDir = normalize(uStarDirs[i]);
      float starElev = sDir.y;
      float twilight = smoothstep(-0.18, 0.14, starElev);
      float aboveHor = smoothstep(-0.04, 0.06, starElev);
      float cosTheta = max(0.0, dot(d, sDir));

      float lowSun = 1.0 - smoothstep(0.0, 0.36, max(0.0, starElev));
      vec3 sunTint = mix(uStarColors[i], vec3(1.0, 0.38, 0.12), lowSun * 0.68);
      float weight = clamp(pow(max(0.02, uStarFlux[i]), 0.45) * 0.72, 0.08, 1.35);

      float azGlow = pow(max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sDir.x, 0.0, sDir.z)))), 4.0);
      sky += sunTint * horizonBand * azGlow * twilight * (0.28 + 0.35 * lowSun) * weight;

      float mieBroad = pow(cosTheta, 10.0) * 0.16;
      float mieTight = pow(cosTheta, 140.0) * 0.72;
      sky += sunTint * (mieBroad + mieTight) * aboveHor * weight;
    }

    float starVis = (1.0 - uDaylight * 0.88) * smoothstep(0.03, 0.22, d.y);
    if (starVis > 0.02) {
      vec3 cell = floor(d * 240.0);
      float h = hash31(cell);
      if (h > 0.992) {
        vec3 center = normalize(cell + 0.5);
        float ang = length(d - center) * 240.0;
        float twinkle = exp(-ang * ang * 18.0) * (0.55 + 0.45 * fract(h * 137.0));
        vec3 sCol = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.72), fract(h * 53.0));
        sky += sCol * twinkle * starVis * 1.45;
      }
    }

    sky *= smoothstep(-0.08, 0.015, d.y);
    gl_FragColor = vec4(sky, 1.0);
  }
`;

export const MILKY_WAY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const MILKY_WAY_FRAGMENT = /* glsl */ `
  varying vec3 vDir;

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
      p *= 2.15;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    // Tilt galactic plane by 60.2 deg relative to ecliptic
    vec3 galNormal = normalize(vec3(0.45, 0.49, -0.74));
    float lat = dot(d, galNormal);
    float band = exp(-lat * lat * 18.0);
    float core = pow(max(0.0, dot(d, normalize(vec3(-0.62, -0.22, -0.75)))), 4.0) * band;

    float dustNoise = fbm(d * 5.5);
    float darkRift = smoothstep(0.42, 0.7, dustNoise) * exp(-lat * lat * 72.0);
    float cloud = fbm(d * 3.2 + 4.1);

    vec3 deepSpace = vec3(0.002, 0.004, 0.011);
    vec3 sapphireArm = vec3(0.022, 0.044, 0.088);
    vec3 bulgeGold = vec3(0.11, 0.072, 0.036);

    vec3 col = deepSpace;
    col += sapphireArm * band * (0.45 + 0.75 * cloud);
    col += bulgeGold * core * 0.85;
    // Dust lanes absorb light authentically
    col *= 1.0 - darkRift * 0.62;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export const ATMOSPHERE_RIM_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const ATMOSPHERE_RIM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float ndv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 3.6);
    gl_FragColor = vec4(uColor * uIntensity * fresnel, fresnel * 0.72);
  }
`;

export const SURFACE_CLOUDS_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SURFACE_CLOUDS_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uStarDirs[3];
  uniform vec3 uStarColors[3];
  uniform float uStarFlux[3];
  uniform float uTempNorm;
  uniform float uDaylight;
  varying vec3 vDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = p * 2.08 + vec2(4.2, 1.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    if (d.y < 0.025) discard;

    // Project sphere direction onto high-altitude cloud plane
    vec2 uv = d.xz / (d.y + 0.16);
    float wind = uTime * 0.018;
    float n1 = fbm(uv * 0.75 + vec2(wind, wind * 0.35));
    float n2 = fbm(uv * 1.85 - vec2(wind * 0.7, 0.0));
    float cover = smoothstep(0.44, 0.82, n1 * 0.72 + n2 * 0.28);
    // Thin out near horizon for smooth aerial perspective fade
    float horFade = smoothstep(0.03, 0.18, d.y);
    float alpha = cover * horFade * 0.42;
    if (alpha < 0.008) discard;

    vec3 cloudLit = mix(vec3(0.02, 0.03, 0.05), vec3(0.16, 0.22, 0.31), uDaylight);
    for (int i = 0; i < 3; i++) {
      vec3 sDir = normalize(uStarDirs[i]);
      float above = smoothstep(-0.08, 0.08, sDir.y);
      float lowSun = 1.0 - smoothstep(0.0, 0.35, max(0.0, sDir.y));
      vec3 rimCol = mix(uStarColors[i], vec3(1.0, 0.42, 0.16), lowSun * 0.7);
      float forward = pow(max(0.0, dot(d, sDir)), 5.0);
      float w = clamp(uStarFlux[i] * 0.5, 0.06, 1.1);
      cloudLit += rimCol * (0.14 + 0.85 * forward) * above * w;
    }
    cloudLit = mix(cloudLit, cloudLit * vec3(1.15, 0.82, 0.68), max(0.0, uTempNorm - 0.5));
    gl_FragColor = vec4(cloudLit, alpha);
  }
`;

export const GARGANTUA_DISK_VERTEX = /* glsl */ `
  varying vec2 vLocal;
  void main() {
    vLocal = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const GARGANTUA_DISK_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uBetaMax;
  uniform float uOpacity;
  varying vec2 vLocal;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float r = length(vLocal);
    float rIn = 0.68;
    float rOut = 2.45;
    if (r < rIn || r > rOut) discard;

    float t = (r - rIn) / (rOut - rIn);
    float angle = atan(vLocal.y, vLocal.x);
    // Differential Keplerian orbital shear
    float omega = 1.65 / pow(max(0.3, r), 1.35);
    float spiralAngle = angle + omega * uTime * 1.4 - r * 3.8;

    float ring1 = noise(vec2(r * 7.5, spiralAngle * 3.0));
    float ring2 = noise(vec2(r * 16.0 - uTime * 0.4, spiralAngle * 6.0));
    float streak = 0.45 + 0.55 * (ring1 * 0.65 + ring2 * 0.35);

    // Inner ISCO ring temperature glow fading at outer edge
    float edgeMask = smoothstep(0.0, 0.09, t) * (1.0 - smoothstep(0.55, 1.0, t));

    // Relativistic Doppler beaming: left (-X) side approaches camera (+Z), right side recedes
    float radialBeta = uBetaMax * sqrt(rIn / r);
    float doppler = clamp(-vLocal.x / max(0.01, r), -1.0, 1.0) * radialBeta;
    float beam = pow(clamp(1.0 + doppler * 0.55, 0.35, 1.85), 2.8);

    vec3 cHot = vec3(1.9, 1.72, 1.35);
    vec3 cMid = vec3(1.35, 0.64, 0.16);
    vec3 cCool = vec3(0.45, 0.11, 0.03);
    vec3 tempCol = t < 0.32
      ? mix(cHot, cMid, t / 0.32)
      : mix(cMid, cCool, (t - 0.32) / 0.68);

    // Subtle relativistic blueshift on approaching limb
    tempCol = mix(tempCol, tempCol * vec3(0.88, 1.0, 1.24), max(0.0, doppler));

    vec3 finalCol = tempCol * streak * beam;
    float alpha = clamp(edgeMask * streak * 0.92 * uOpacity, 0.0, 0.96);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

export const WORMHOLE_ORB_VERTEX = /* glsl */ `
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

export const WORMHOLE_ORB_FRAGMENT = /* glsl */ `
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

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewDir);
    float ndv = clamp(dot(n, v), 0.0, 1.0);

    // Gravitational deflection bends light tangentially near the photon sphere (ndv -> 0)
    vec3 refracted = normalize(reflect(-v, n) + n * (1.0 - ndv) * 1.45);
    float swirl = noise(refracted * 4.5 + vec3(uTime * 0.08, -uTime * 0.05, 0.0));
    float stars = pow(noise(refracted * 32.0), 9.0) * 3.8;
    float band = exp(-pow(refracted.y * 2.6 + swirl * 0.4, 2.0));

    // Pocket Universe warm amber core seen through center, cyan parent rim, HDR Einstein ring
    vec3 pocketNebula = mix(vec3(0.05, 0.11, 0.22), vec3(0.95, 0.56, 0.18), band * 0.72 + swirl * 0.25);
    vec3 col = pocketNebula * 0.85 + vec3(1.4, 1.35, 1.2) * stars;

    // Razor-sharp golden-cyan Einstein photon ring at the limb
    float photonRing = pow(1.0 - ndv, 4.2);
    vec3 einsteinCol = mix(vec3(0.55, 1.35, 1.75), vec3(1.85, 1.35, 0.55), 0.65);
    col += einsteinCol * photonRing * 1.45;

    gl_FragColor = vec4(col, 0.94);
  }
`;

export const CALABI_YAU_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vColor;

  void main() {
    vColor = color;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CALABI_YAU_FRAGMENT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vColor;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewDir);
    float ndv = abs(dot(n, v));
    float fresnel = pow(1.0 - ndv, 2.4);
    float spec = pow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.4, 0.8, 0.5)))), 18.0);
    vec3 col = vColor * (0.45 + 0.95 * fresnel) + vec3(1.25, 1.15, 0.95) * spec * 0.7;
    float alpha = 0.28 + 0.58 * fresnel;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

export const NUCLEAR_PASTA_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = viewMatrix * wp;
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const NUCLEAR_PASTA_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uEdgeColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewDir);
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.1);

    // Directional nuclear-density illumination + subsurface scatter warmth
    float key = max(0.15, dot(n, normalize(vec3(0.55, 0.75, 0.35))));
    float micro = 0.90 + 0.10 * sin(vWorldPos.x * 9.0 + uTime * 0.4) * cos(vWorldPos.y * 9.0 - uTime * 0.3) * sin(vWorldPos.z * 9.0);
    float spec = pow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.45, 0.75, 0.5)))), 22.0);

    vec3 core = uColor * (0.48 + 0.72 * key) * micro;
    vec3 col = mix(core, uEdgeColor * 1.15, fresnel * 0.78) + vec3(1.1, 0.95, 0.85) * spec * 0.35;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const EINSTEIN_HALO_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const EINSTEIN_HALO_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    // Smooth photon-sphere ring peaking around r = 0.56 with zero polygon seams
    float primary = exp(-pow((r - 0.56) * 14.0, 2.0));
    float outer = exp(-pow((r - 0.66) * 8.0, 2.0)) * 0.42;
    float asym = 0.82 + 0.32 * clamp(-p.x, -1.0, 1.0);
    float intensity = (primary + outer) * asym;
    vec3 col = mix(vec3(1.2, 0.58, 0.22), vec3(1.75, 1.38, 0.78), primary);
    float alpha = clamp(intensity * uOpacity, 0.0, 0.95);
    gl_FragColor = vec4(col * intensity, alpha);
  }
`;

export const CURVATURE_SURFACE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHeight;

  void main() {
    vUv = uv;
    vHeight = position.y;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const CURVATURE_SURFACE_FRAGMENT = /* glsl */ `
  uniform float uCurvatureK;
  uniform float uGwActive;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHeight;

  void main() {
    vec3 n = normalize(vNormal);
    if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vViewDir);
    float key = 0.35 + 0.65 * max(0.0, dot(n, normalize(vec3(0.4, 0.85, 0.5))));
    float fresnel = pow(1.0 - max(0.0, dot(n, v)), 2.6);

    // Crisp high-visibility analytic grid lines + bold major every-4-cells divisions
    vec2 grid = abs(fract(vUv * 18.0 - 0.5) - 0.5) / max(fwidth(vUv * 18.0), vec2(1e-4));
    float line = 1.0 - min(min(grid.x, grid.y), 1.0);
    vec2 major = abs(fract(vUv * 4.5 - 0.5) - 0.5) / max(fwidth(vUv * 4.5), vec2(1e-4));
    float majorLine = 1.0 - min(min(major.x, major.y), 1.0);

    vec3 baseNeg = vec3(0.09, 0.22, 0.34);
    vec3 baseFlat = vec3(0.11, 0.14, 0.21);
    vec3 basePos = vec3(0.28, 0.20, 0.11);
    vec3 surfCol = uCurvatureK >= 0.0
      ? mix(baseFlat, basePos, abs(uCurvatureK))
      : mix(baseFlat, baseNeg, abs(uCurvatureK));
    if (uGwActive > 0.5) {
      surfCol = mix(baseNeg, basePos, smoothstep(-0.18, 0.18, vHeight));
    }

    vec3 lineCol = mix(vec3(0.55, 0.88, 1.0), vec3(1.0, 0.78, 0.44), clamp(uCurvatureK * 0.5 + 0.5, 0.0, 1.0));
    vec3 col = surfCol * key + lineCol * (line * 0.88 + majorLine * 0.45 + fresnel * 0.28);
    gl_FragColor = vec4(col, 0.90);
  }
`;

export const DUAL_VECTOR_FOIL_VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const DUAL_VECTOR_FOIL_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float sweepR = 0.2 + uProgress * 0.95;
    float inside = 1.0 - smoothstep(sweepR - 0.06, sweepR + 0.02, r);
    float edge = exp(-pow((r - sweepR) * 26.0, 2.0));

    vec2 grid = abs(fract(vUv * 20.0 - 0.5) - 0.5) / max(fwidth(vUv * 20.0), vec2(1e-4));
    float gLine = 1.0 - min(min(grid.x, grid.y), 1.0);

    float wave = 0.5 + 0.5 * sin(r * 22.0 - uTime * 2.4);
    vec3 foil = mix(vec3(0.06, 0.14, 0.22), vec3(0.24, 0.58, 0.74), wave * 0.35 + gLine * 0.45);
    vec3 rim = vec3(1.35, 0.98, 0.48) * edge;

    vec3 col = foil * inside + rim;
    float alpha = clamp(inside * (0.20 + gLine * 0.24) + edge * 0.75 + 0.05, 0.0, 0.88);
    gl_FragColor = vec4(col, alpha);
  }
`;
