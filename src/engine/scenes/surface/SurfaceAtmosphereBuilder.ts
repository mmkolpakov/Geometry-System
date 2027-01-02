import {
  createTrisolarisStarsMaterial,
  createSurfaceEraParticlesMaterial,
} from "../../shaders/surfaceShaders";
import { createShaderMaterial } from "../../shaders/factories";
import * as THREE from "three";
import { kelvinToLinearRgb } from "../../../domain/blackbody";
import { hashIndex } from "../../../domain/random";
import { buildTrisolarisGaiaBuffers } from "../../../domain/trisolarisSky";
import { getCachedGaiaCatalog, subscribeGaiaCatalog } from "../../starfieldLoader";
import { SURFACE_CLOUDS_FRAGMENT, SURFACE_CLOUDS_VERTEX, SURFACE_SKY_FRAGMENT, SURFACE_SKY_VERTEX } from "../../shaders";
import type { EngineContext } from "../../types";
import type { ObservatoryState } from "../../../state/observatoryStore";
import type { SurfaceSkyScene } from "../SurfaceSkyScene";
export const SYZYGY = [
  { direction: new THREE.Vector3(0.21, 0.40, -1).normalize(), radius: 0.054, temp: 5790, flux: 1.3 },
  { direction: new THREE.Vector3(0, 0.33, -1).normalize(), radius: 0.038, temp: 5260, flux: 0.77 },
  { direction: new THREE.Vector3(-0.21, 0.26, -1).normalize(), radius: 0.025, temp: 3050, flux: 0.38 },
] as const;

export class SurfaceAtmosphereBuilder {
  static buildSky(host: SurfaceSkyScene, ctx: EngineContext): void {
    const { assets } = ctx;
    host.skyDomeMat = createShaderMaterial({
      vertexShader: SURFACE_SKY_VERTEX,
      fragmentShader: SURFACE_SKY_FRAGMENT,
      uniforms: {
        uStarDirs: {
          value: [
            new THREE.Vector3(0.4, 0.35, -0.84),
            new THREE.Vector3(-0.35, 0.22, -0.91),
            new THREE.Vector3(0.12, 0.48, -0.87),
          ],
        },
        uStarColors: {
          value: [
            new THREE.Color(...kelvinToLinearRgb(5850)),
            new THREE.Color(...kelvinToLinearRgb(4300)),
            new THREE.Color(...kelvinToLinearRgb(7900)),
          ],
        },
        uStarFlux: { value: [0.6, 0.35, 0.8] },
        uStarAngRad: { value: [0.025, 0.018, 0.032] },
        uTempNorm: { value: 0.45 },
        uDaylight: { value: 0.7 },
        uTime: { value: 0 },
        uGalacticNorth: { value: new THREE.Vector3(0, 1, 0) },
        uGalacticCenter: { value: new THREE.Vector3(0, 0, -1) },
        uAtmoTransLut: { value: assets.atmoLuts.transmittanceTex },
        uAtmoMsLut: { value: assets.atmoLuts.multiScatterTex },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    host.group.add(new THREE.Mesh(new THREE.SphereGeometry(140, 48, 28), host.skyDomeMat));

    const initSky = buildTrisolarisGaiaBuffers(getCachedGaiaCatalog());
    host.solDirIcrs = initSky.solDir;
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(initSky.positions, 3));
    starGeo.setAttribute("aColor", new THREE.BufferAttribute(initSky.colors, 3));
    starGeo.setAttribute("aSize", new THREE.BufferAttribute(initSky.sizes, 1));
    host.trisolarisStarsMat = createTrisolarisStarsMaterial({
      uniforms: {
        uPixelRatio: { value: Math.min(globalThis.devicePixelRatio || 1, 2) },
        uDaylight: { value: 0.7 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    host.trisolarisStarsMesh = new THREE.Points(starGeo, host.trisolarisStarsMat);
    host.trisolarisStarsMesh.frustumCulled = false;
    host.trisolarisStarsMesh.renderOrder = 1;
    host.celestialDomeGroup.add(host.trisolarisStarsMesh);

    const casGeo = new THREE.BufferGeometry();
    casGeo.setAttribute("position", new THREE.BufferAttribute(initSky.cassiopeiaChainPositions, 3));
    host.cassiopeiaSolMat = new THREE.LineBasicMaterial({
      color: "#8dc6e8",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    host.cassiopeiaSolLine = new THREE.Line(casGeo, host.cassiopeiaSolMat);
    host.cassiopeiaSolLine.frustumCulled = false;
    host.cassiopeiaSolLine.renderOrder = 2;
    host.celestialDomeGroup.add(host.cassiopeiaSolLine);
    host.group.add(host.celestialDomeGroup);

    host.unsubGaia = subscribeGaiaCatalog((f32) => {
      if (host.disposed) return;
      const upgraded = buildTrisolarisGaiaBuffers(f32);
      host.solDirIcrs = upgraded.solDir;
      const newGeo = new THREE.BufferGeometry();
      newGeo.setAttribute("position", new THREE.BufferAttribute(upgraded.positions, 3));
      newGeo.setAttribute("aColor", new THREE.BufferAttribute(upgraded.colors, 3));
      newGeo.setAttribute("aSize", new THREE.BufferAttribute(upgraded.sizes, 1));
      host.trisolarisStarsMesh.geometry.dispose();
      host.trisolarisStarsMesh.geometry = newGeo;
      const newCasGeo = new THREE.BufferGeometry();
      newCasGeo.setAttribute("position", new THREE.BufferAttribute(upgraded.cassiopeiaChainPositions, 3));
      host.cassiopeiaSolLine.geometry.dispose();
      host.cassiopeiaSolLine.geometry = newCasGeo;
    });

    host.cloudDomeMat = createShaderMaterial({
      vertexShader: SURFACE_CLOUDS_VERTEX,
      fragmentShader: SURFACE_CLOUDS_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uCloudTex: { value: assets.earthCloudsTex },
        uStarDirs: host.skyDomeMat.uniforms.uStarDirs,
        uStarColors: host.skyDomeMat.uniforms.uStarColors,
        uStarFlux: host.skyDomeMat.uniforms.uStarFlux,
        uTempNorm: { value: 0.45 },
        uDaylight: { value: 0.7 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
    const cloudDome = new THREE.Mesh(
      new THREE.SphereGeometry(120, 40, 20),
      host.cloudDomeMat,
    );
    cloudDome.renderOrder = 4;
    host.group.add(cloudDome);

  }
  static buildLighting(host: SurfaceSkyScene, ctx: EngineContext): void {
    const pyrZ = -25.5;
    host.surfaceHemiLight = new THREE.HemisphereLight("#f0cf8c", "#6a4a24", 0.52);
    host.group.add(host.surfaceHemiLight);

    host.desertFillLight = new THREE.DirectionalLight("#f3c984", 0);
    host.desertFillLight.castShadow = false;
    host.desertFillLight.position.set(24, 20, 18);
    host.desertFillLight.target.position.set(0, 0, pyrZ - 4.0);
    host.group.add(host.desertFillLight, host.desertFillLight.target);

    const temps = SYZYGY.map((star) => star.temp);
    const shadowSize = ctx.isSoftwareRenderer ? 1024 : 2048;

    host.shadowKeyLight = new THREE.DirectionalLight("#ffffff", 0);
    host.shadowKeyLight.castShadow = true;
    host.shadowKeyLight.shadow.mapSize.set(shadowSize, shadowSize);
    host.shadowKeyLight.shadow.radius = 1.4;
    host.shadowKeyLight.shadow.camera.near = 2;
    host.shadowKeyLight.shadow.camera.far = 115;
    host.shadowKeyLight.shadow.camera.left = -38;
    host.shadowKeyLight.shadow.camera.right = 38;
    host.shadowKeyLight.shadow.camera.top = 24;
    host.shadowKeyLight.shadow.camera.bottom = -26;
    host.shadowKeyLight.shadow.bias = 0.00035;
    host.shadowKeyLight.shadow.normalBias = 0.055;
    const sk = host.shadowKeyLight;
    sk.shadow.camera.updateProjectionMatrix();
    host.shadowKeyLight.target.position.set(0, 0, pyrZ);
    host.group.add(host.shadowKeyLight, host.shadowKeyLight.target);

    host.secondarySunLight = new THREE.DirectionalLight("#ffffff", 0);
    host.secondarySunLight.castShadow = false;
    host.secondarySunLight.position.set(18, 26, pyrZ + 30);
    host.secondarySunLight.target.position.set(0, 3.5, pyrZ);
    host.group.add(host.secondarySunLight, host.secondarySunLight.target);

    for (let i = 0; i < 3; i++) {
      const [lr, lg, lb] = host.syzygyStarRgb[i];
      host.cachedLiveTemps[i] = temps[i];
      host.cachedLiveRgb[i][0] = lr;
      host.cachedLiveRgb[i][1] = lg;
      host.cachedLiveRgb[i][2] = lb;
      const dLight = new THREE.DirectionalLight(new THREE.Color(lr, lg, lb), 1.4);
      dLight.castShadow = i > 0;
      if (dLight.castShadow) {
        dLight.shadow.copy(sk.shadow);
        dLight.shadow.mapSize.set(512, 512);
      }
      dLight.target.position.set(0, 0, pyrZ * 0.65);
      host.group.add(dLight, dLight.target);
      host.surfaceSunLights.push(dLight);
    }

  }
  static buildEraParticles(host: SurfaceSkyScene): void {
    const pCount = 180;
    const pPos = new Float32Array(pCount * 3);
    const pSeed = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const u = hashIndex(i, 21);
      const v = hashIndex(i, 22);
      const w = hashIndex(i, 23);
      pSeed[3 * i] = (u - 0.5) * 32;
      pSeed[3 * i + 1] = v * 12;
      pSeed[3 * i + 2] = (w - 0.5) * 32;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute("aSeed", new THREE.BufferAttribute(pSeed, 3));
    host.eraParticleMat = createSurfaceEraParticlesMaterial({
      uniforms: {
        uTime: { value: 0 },
        uTempNorm: { value: 0.45 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const eraParticles = new THREE.Points(pGeo, host.eraParticleMat);
    eraParticles.frustumCulled = false;
    host.group.add(eraParticles);  }
  static updateSkyLighting(host: SurfaceSkyScene, state: ObservatoryState, daylight: number, tempNorm: number, sTime: number, dirs: THREE.Vector3[], cols: THREE.Color[], dominantSunIdx: number): void {
    const pyramidRimContrast = 0.86 + daylight * 0.44;
    host.surfaceHemiLight.intensity = 0.34 + 0.36 * daylight;
    host.surfaceHemiLight.color.copy(host.fog.color).lerp(host.tmpColB, 0.52);
    host.surfaceHemiLight.groundColor.setRGB(0.20 + 0.08 * daylight, 0.26 + 0.10 * daylight, 0.38 + 0.14 * daylight);
    host.desertFillLight.intensity = 0.62 * daylight * pyramidRimContrast;
    host.surfaceTerrainMat.specularIntensity = 0.24 + 0.12 * pyramidRimContrast;

    host.tmpColA.setHex(0xd8b67a);
    host.tmpColB.setHex(0xeed096);
    host.tmpColC.setHex(0xe6bc78);
    host.surfaceTerrainMat.color.copy(
      tempNorm < 0.5
        ? host.tmpColA.lerp(host.tmpColB, tempNorm * 2)
        : host.tmpColB.lerp(host.tmpColC, (tempNorm - 0.5) * 2),
    );
    host.surfaceTerrainMat.roughness = tempNorm < 0.35 ? 0.84 + tempNorm * 0.14 : 0.90;

    host.dustVeilGroup.visible = state.performanceMode !== "eco";
    host.dustShaftMat.uniforms.uTime.value = sTime;
    host.dustShaftMat.uniforms.uStrength.value = 0.13 * THREE.MathUtils.smoothstep(daylight, 0.08, 0.55);
    if (dirs[dominantSunIdx]) {
      (host.dustShaftMat.uniforms.uSunDir.value as THREE.Vector3).copy(dirs[dominantSunIdx]).normalize();
    }
    const domColor = cols[dominantSunIdx] ?? host.tmpColB;
    (host.dustShaftMat.uniforms.uColor.value as THREE.Color)
      .copy(domColor)
      .lerp(host.tmpColB, 0.58);
    host.dustMoteMat.uniforms.uTime.value = sTime;
    host.dustMoteMat.uniforms.uStrength.value = 0.10 + 0.18 * daylight;
    (host.dustMoteMat.uniforms.uColor.value as THREE.Color)
      .copy(domColor)
      .lerp(host.tmpColC.setHex(0xe2b878), 0.62);
  }
}
