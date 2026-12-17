/**
 * Solar System planets, atmospheres, Saturn/Uranus rings, 15 major moons + Keplerian orbit lines,
 * Ceres, Asteroid & Kuiper instanced belts, and phase-faded heliocentric orbits.
 */

import * as THREE from "three";
import { ASTRO } from "../../../domain/constants";
import { hashIndex } from "../../../domain/random";
import {
  ceresPositionAu,
  earthMoonPositionAu,
  galileanMoonsAu,
  majorMoonUnitDirectionEcl,
  plutoPositionAu,
  plutoTrailAu,
  SYSTEM_BODIES,
  systemTrails,
} from "../../../domain/systems";
import {
  EARTH_CLOUDS_FRAGMENT,
  EARTH_CLOUDS_VERTEX,
  EARTH_SURFACE_FRAGMENT,
  EARTH_SURFACE_VERTEX,
  ORBIT_LINE_FRAGMENT,
  ORBIT_LINE_VERTEX,
  SATURN_RING_FRAGMENT,
  SATURN_RING_VERTEX,
  SATURN_SURFACE_FRAGMENT,
  SATURN_SURFACE_VERTEX,
  createAtmosphereRimMaterial,
} from "../../shaders";
import type { EngineContext } from "../../types";
import {
  getPlanetVisualRadius,
  MAJOR_MOONS,
  PLANET_VISUALS,
  solarScalePoint,
  solarScaleRadius,
  type MoonVisualSpec,
  type TargetEntry,
} from "./solarConfig";

export class SolarPlanetBuilder {
  readonly planetRoots = new Map<string, THREE.Group>();
  private readonly planetTiltPivots = new Map<string, THREE.Group>();
  readonly planetSurfaces = new Map<string, THREE.Mesh>();
  readonly moonMeshes = new Map<string, { mesh: THREE.Mesh; spec: MoonVisualSpec }>();
  readonly moonOrbitLines = new Map<string, THREE.Line>();
  readonly plutoRoot = new THREE.Group();
  plutoSurface: THREE.Mesh | null = null;
  ceresMesh: THREE.Mesh | null = null;

  private readonly group: THREE.Group;
  private readonly ctx: EngineContext;
  private readonly targets: Map<string, TargetEntry>;

  private earthSurfaceMat: THREE.ShaderMaterial | null = null;
  private earthCloudsMesh: THREE.Mesh | null = null;
  private saturnSurfaceMat: THREE.ShaderMaterial | null = null;
  private saturnRingMat: THREE.ShaderMaterial | null = null;
  private saturnRingMesh: THREE.Mesh | null = null;
  private uranusRingMesh: THREE.Mesh | null = null;

  private asteroidBeltMesh: THREE.InstancedMesh | null = null;
  private kuiperBeltMesh: THREE.InstancedMesh | null = null;
  private asteroidSeeds: { aAu: number; angle: number; yOff: number; scale: number }[] = [];
  private kuiperSeeds: { aAu: number; angle: number; yOff: number; scale: number }[] = [];
  private solarOrbits = new Map<string, THREE.Line>();

  private dummy = new THREE.Object3D();
  private tmpPos = new THREE.Vector3();
  private tmpRingNorm = new THREE.Vector3();
  private tmpRingQuat = new THREE.Quaternion();

  constructor(
    group: THREE.Group,
    ctx: EngineContext,
    targets: Map<string, TargetEntry>,
  ) {
    this.group = group;
    this.ctx = ctx;
    this.targets = targets;
    this.buildBodies();
    this.buildMoons();
    this.buildCeresAndBelts();
    this.applyScaleAndRebuildOrbits(false);
  }

  private buildBodies(): void {
    const { assets } = this.ctx;
    for (const body of SYSTEM_BODIES.solar) {
      const cfg = PLANET_VISUALS[body.id] ?? { radius: 0.14, obliquityRad: 0, roughness: 0.84 };
      const isStar = body.kind === "star";

      const root = new THREE.Group();
      root.userData = { bodyId: body.id, baseRadius: cfg.radius, radiusKm: body.radiusKm };
      this.group.add(root);
      this.planetRoots.set(body.id, root);

      const tiltPivot = new THREE.Group();
      tiltPivot.rotation.z = cfg.obliquityRad;
      tiltPivot.userData = { isTiltPivot: true };
      root.add(tiltPivot);
      this.planetTiltPivots.set(body.id, tiltPivot);

      let mat: THREE.Material;
      if (isStar) {
        mat = this.ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K);
      } else if (body.id === "earth") {
        const dayMap = assets.loadImageTexture("./textures/earth.png");
        this.earthSurfaceMat = new THREE.ShaderMaterial({
          vertexShader: EARTH_SURFACE_VERTEX,
          fragmentShader: EARTH_SURFACE_FRAGMENT,
          uniforms: {
            uDayMap: { value: dayMap },
            uCloudMap: { value: assets.earthCloudsTex },
            uCityLightsMap: { value: assets.earthCityLightsTex },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uCloudOffset: { value: 0 },
            uTime: this.ctx.uGlobalTime,
          },
        });
        mat = this.earthSurfaceMat;
      } else if (body.id === "saturn") {
        const satMap = assets.loadImageTexture("./textures/saturn.jpg");
        this.saturnSurfaceMat = new THREE.ShaderMaterial({
          vertexShader: SATURN_SURFACE_VERTEX,
          fragmentShader: SATURN_SURFACE_FRAGMENT,
          uniforms: {
            uMap: { value: satMap },
            uRingTex: { value: assets.saturnRingTex },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uPlanetCenter: { value: new THREE.Vector3() },
            uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
            uRingInnerR: { value: cfg.radius * 1.38 },
            uRingOuterR: { value: cfg.radius * 2.34 },
          },
        });
        mat = this.saturnSurfaceMat;
      } else {
        const map = cfg.texFile
          ? assets.loadImageTexture(`./textures/${cfg.texFile}`)
          : body.id === "mercury"
            ? assets.mercuryTex
            : assets.uranusTex;
        const normalMap = cfg.normalFile
          ? assets.loadImageTexture(`./textures/${cfg.normalFile}`, false)
          : null;
        mat = new THREE.MeshStandardMaterial({
          map,
          roughness: cfg.roughness,
          metalness: 0.04,
          ...(normalMap
            ? { normalMap, normalScale: new THREE.Vector2(0.55, 0.55) }
            : {
                bumpMap: cfg.isGas ? assets.gasBandBumpTex : assets.rockyBumpTex,
                bumpScale: cfg.isGas ? 0.008 : 0.018,
              }),
        });
      }

      const surfaceMesh = new THREE.Mesh(assets.sphereHigh, mat);
      surfaceMesh.scale.set(
        cfg.radius,
        body.id === "saturn" ? cfg.radius * 0.905 : cfg.radius,
        cfg.radius,
      );
      surfaceMesh.userData = { bodyId: body.id, baseRadius: cfg.radius, radiusKm: body.radiusKm };
      tiltPivot.add(surfaceMesh);
      this.planetSurfaces.set(body.id, surfaceMesh);

      if (isStar) {
        const coronaShell = this.ctx.createCoronaShell(ASTRO.SOLAR_TEFF_K, cfg.radius * 1.38);
        coronaShell.userData.coronaMult = 1.38;
        root.add(coronaShell);
        root.add(this.ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, cfg.radius * 3.8, 0.36));
        const flare = this.ctx.createAnamorphicFlare(
          ASTRO.SOLAR_TEFF_K,
          cfg.radius * 4.2,
          cfg.radius * 0.72,
          0.11,
        );
        flare.userData.isAnamorphicFlare = true;
        root.add(flare);
      } else if (cfg.atmo) {
        if (body.id === "earth") {
          this.earthCloudsMesh = new THREE.Mesh(
            assets.sphereHigh,
            new THREE.ShaderMaterial({
              vertexShader: EARTH_CLOUDS_VERTEX,
              fragmentShader: EARTH_CLOUDS_FRAGMENT,
              uniforms: {
                uCloudMap: { value: assets.earthCloudsTex },
                uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
              },
              transparent: true,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            }),
          );
          this.earthCloudsMesh.scale.setScalar(cfg.radius * 1.012);
          tiltPivot.add(this.earthCloudsMesh);
        }
        const rim = new THREE.Mesh(
          assets.sphereMed,
          createAtmosphereRimMaterial(new THREE.Color(...cfg.atmo.rgb), cfg.atmo.intensity),
        );
        (rim.material as THREE.ShaderMaterial).side = THREE.FrontSide;
        rim.scale.setScalar(cfg.radius * cfg.atmo.radiusMult);
        root.add(rim);
      }

      if (body.id === "saturn") {
        const rIn = cfg.radius * 1.38;
        const rOut = cfg.radius * 2.34;
        const ringGeo = new THREE.RingGeometry(rIn, rOut, 96);
        const pos = ringGeo.attributes.position as THREE.BufferAttribute;
        const uv = ringGeo.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const r = Math.hypot(pos.getX(k), pos.getY(k));
          uv.setXY(k, (r - rIn) / (rOut - rIn), 0.5);
        }
        uv.needsUpdate = true;
        this.saturnRingMat = new THREE.ShaderMaterial({
          vertexShader: SATURN_RING_VERTEX,
          fragmentShader: SATURN_RING_FRAGMENT,
          uniforms: {
            uRingTex: { value: assets.saturnRingTex },
            uSunWorldPos: { value: new THREE.Vector3(0, 0, 0) },
            uPlanetCenter: { value: new THREE.Vector3() },
            uPlanetRadius: { value: cfg.radius },
          },
          side: THREE.DoubleSide,
          transparent: true,
        });
        this.saturnRingMesh = new THREE.Mesh(ringGeo, this.saturnRingMat);
        this.saturnRingMesh.rotation.set(Math.PI / 2, 0, 0);
        tiltPivot.add(this.saturnRingMesh);
      } else if (body.id === "uranus") {
        this.uranusRingMesh = new THREE.Mesh(
          new THREE.RingGeometry(cfg.radius * 1.48, cfg.radius * 1.64, 56),
          new THREE.MeshBasicMaterial({
            color: "#9bc6d6",
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.36,
          }),
        );
        this.uranusRingMesh.rotation.set(Math.PI / 2, 0, 0);
        tiltPivot.add(this.uranusRingMesh);
      }

      this.targets.set(body.id, {
        object: root,
        flyDist: (physical) => {
          const r = getPlanetVisualRadius(body.id, body.radiusKm, cfg.radius, physical);
          if (body.id === "saturn") return physical ? r * 4.8 : r * 4.5;
          return physical ? Math.max(0.022, r * 3.8) : Math.max(0.28, cfg.radius * 4.2);
        },
        bias: "default",
      });
    }

    // Pluto
    this.group.add(this.plutoRoot);
    this.plutoRoot.userData = { bodyId: "pluto", baseRadius: 0.08 };
    const plutoTex = assets.loadImageTexture("./textures/pluto.jpg");
    this.plutoSurface = new THREE.Mesh(
      assets.sphereMed,
      new THREE.MeshStandardMaterial({
        map: plutoTex,
        bumpMap: assets.rockyBumpTex,
        bumpScale: 0.015,
        roughness: 0.88,
        metalness: 0.04,
      }),
    );
    this.plutoSurface.scale.setScalar(0.08);
    this.plutoSurface.userData = { bodyId: "pluto", baseRadius: 0.08 };
    this.plutoRoot.add(this.plutoSurface);
    this.targets.set("pluto", {
      object: this.plutoRoot,
      flyDist: (physical) => (physical ? 0.032 : 0.48),
      bias: "pluto",
    });
  }

  private buildMoons(): void {
    const { assets } = this.ctx;
    for (const ms of MAJOR_MOONS) {
      const parentRoot =
        ms.parentId === "pluto"
          ? this.plutoRoot
          : this.planetRoots.get(ms.parentId);
      if (!parentRoot) continue;
      const mTex = assets.loadImageTexture(`./textures/${ms.texFile}`);
      const mNorm = ms.normalFile
        ? assets.loadImageTexture(`./textures/${ms.normalFile}`, false)
        : null;
      const moonMesh = new THREE.Mesh(
        assets.sphereMed,
        new THREE.MeshStandardMaterial({
          map: mTex,
          color: ms.id === "triton" ? "#e6cfc8" : "#ffffff",
          roughness: 0.88,
          metalness: 0.04,
          ...(mNorm ? { normalMap: mNorm, normalScale: new THREE.Vector2(0.65, 0.65) } : {}),
        }),
      );
      moonMesh.scale.setScalar(ms.radius);
      moonMesh.userData = { bodyId: ms.id, baseRadius: ms.radius };
      if (ms.hazeColor) {
        const haze = new THREE.Mesh(
          assets.sphereMed,
          createAtmosphereRimMaterial(new THREE.Color(...ms.hazeColor), 0.92),
        );
        (haze.material as THREE.ShaderMaterial).side = THREE.FrontSide;
        haze.scale.setScalar(1.14);
        moonMesh.add(haze);
      }
      parentRoot.add(moonMesh);
      this.moonMeshes.set(ms.id, { mesh: moonMesh, spec: ms });
      this.targets.set(ms.id, {
        object: moonMesh,
        flyDist: (physical) => (physical ? 0.022 : 0.34),
        bias: "default",
      });

      const pts: THREE.Vector3[] = [];
      const inc = (ms.keplerSpec?.inclinationDeg ?? 3) * (Math.PI / 180);
      const om = (ms.keplerSpec?.raanDeg ?? 0) * (Math.PI / 180);
      for (let i = 0; i <= 56; i++) {
        const p = (i / 56) * Math.PI * 2;
        const xOrb = Math.cos(p) * ms.orbitRadius;
        const yOrb = Math.sin(p) * ms.orbitRadius;
        const xEcl = Math.cos(om) * xOrb - Math.sin(om) * Math.cos(inc) * yOrb;
        const yEcl = Math.sin(om) * xOrb + Math.cos(om) * Math.cos(inc) * yOrb;
        const zEcl = Math.sin(inc) * yOrb;
        pts.push(new THREE.Vector3(xEcl, zEcl, -yEcl));
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({
          color: "#8fa8c8",
          transparent: true,
          opacity: 0.16,
        }),
      );
      parentRoot.add(line);
      this.moonOrbitLines.set(ms.id, line);
    }
  }

  private buildCeresAndBelts(): void {
    const { assets } = this.ctx;
    this.ceresMesh = new THREE.Mesh(
      assets.sphereLow,
      new THREE.MeshStandardMaterial({
        map: assets.mercuryTex,
        bumpMap: assets.rockyBumpTex,
        bumpScale: 0.02,
        roughness: 0.92,
      }),
    );
    this.ceresMesh.scale.setScalar(0.052);
    this.ceresMesh.userData = { bodyId: "ceres", baseRadius: 0.052 };
    this.group.add(this.ceresMesh);
    this.targets.set("ceres", {
      object: this.ceresMesh,
      flyDist: (physical) => (physical ? 0.024 : 0.42),
      bias: "default",
    });

    const beltGeo = new THREE.IcosahedronGeometry(1, 1);
    const bPos = beltGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      const crater = 0.84 + 0.26 * Math.sin(vx * 5.2 + vy * 6.7) * Math.cos(vz * 4.9) + 0.1 * Math.sin(vz * 11.3);
      bPos.setXYZ(i, vx * crater * 1.15, vy * crater * 0.68, vz * crater * 0.92);
    }
    beltGeo.computeVertexNormals();

    const mainCount = 900;
    this.asteroidBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.92, metalness: 0.08 }),
      mainCount,
    );
    this.asteroidBeltMesh.frustumCulled = false;
    const colTmp = new THREE.Color();
    for (let i = 0; i < mainCount; i++) {
      const h1 = hashIndex(i, 1);
      const h2 = hashIndex(i, 2);
      const h3 = hashIndex(i, 3);
      this.asteroidSeeds.push({
        aAu: 2.15 + h1 * 1.12,
        angle: h2 * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.22,
        scale: 0.011 + (i % 6) * 0.0035,
      });
      const sType = i % 3 === 0;
      colTmp.setRGB(
        sType ? 0.56 + h1 * 0.14 : 0.34 + h1 * 0.1,
        sType ? 0.5 + h1 * 0.12 : 0.35 + h1 * 0.1,
        sType ? 0.42 + h1 * 0.1 : 0.38 + h1 * 0.1,
      );
      this.asteroidBeltMesh.setColorAt(i, colTmp);
    }
    if (this.asteroidBeltMesh.instanceColor) {
      this.asteroidBeltMesh.instanceColor.needsUpdate = true;
    }
    this.group.add(this.asteroidBeltMesh);

    const kuiperCount = 450;
    this.kuiperBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#8ab2d4", roughness: 0.65, metalness: 0.08 }),
      kuiperCount,
    );
    this.kuiperBeltMesh.frustumCulled = false;
    for (let i = 0; i < kuiperCount; i++) {
      const h1 = hashIndex(i, 11);
      const h2 = hashIndex(i, 12);
      const h3 = hashIndex(i, 13);
      this.kuiperSeeds.push({
        aAu: 33.2 + h1 * 13.8,
        angle: h2 * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.55,
        scale: 0.014 + (i % 5) * 0.004,
      });
    }
    this.group.add(this.kuiperBeltMesh);
  }

  getPlanetPhysicalScale(bodyId: string, physical: boolean): number {
    const surface = this.planetSurfaces.get(bodyId);
    const body = SYSTEM_BODIES.solar.find((b) => b.id === bodyId);
    const baseR = (surface?.userData.baseRadius as number) || PLANET_VISUALS[bodyId]?.radius || 0.14;
    if (!physical) return 1;
    return getPlanetVisualRadius(bodyId, body?.radiusKm, baseR, true) / baseR;
  }

  applyScaleAndRebuildOrbits(physical: boolean): void {
    for (const line of this.solarOrbits.values()) {
      this.group.remove(line);
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    }
    this.solarOrbits.clear();

    const pTmp = new THREE.Vector3();
    for (const trail of systemTrails("solar")) {
      const pts = trail.points.map((p) =>
        solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
      );
      const body = SYSTEM_BODIES.solar.find((b) => b.id === trail.id);
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.ShaderMaterial({
          vertexShader: ORBIT_LINE_VERTEX,
          fragmentShader: ORBIT_LINE_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color(body?.color ?? "#8ca4c8") },
            uOpacity: { value: trail.id === "earth" ? 0.50 : 0.24 },
            uHeadPos: { value: new THREE.Vector3() },
          },
          transparent: true,
          depthWrite: false,
        }),
      );
      this.group.add(line);
      this.solarOrbits.set(trail.id, line);
    }

    const plutoPts = plutoTrailAu().map((p) =>
      solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
    );
    const plutoLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(plutoPts),
      new THREE.ShaderMaterial({
        vertexShader: ORBIT_LINE_VERTEX,
        fragmentShader: ORBIT_LINE_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color("#c5a98b") },
          uOpacity: { value: 0.22 },
          uHeadPos: { value: new THREE.Vector3() },
        },
        transparent: true,
        depthWrite: false,
      }),
    );
    this.group.add(plutoLine);
    this.solarOrbits.set("pluto", plutoLine);

    for (const body of SYSTEM_BODIES.solar) {
      const surface = this.planetSurfaces.get(body.id);
      const root = this.planetRoots.get(body.id);
      if (!surface || !root) continue;
      const baseR = (surface.userData.baseRadius as number) || 0.15;
      const propR = getPlanetVisualRadius(body.id, body.radiusKm, baseR, physical);
      surface.scale.set(
        propR,
        body.id === "saturn" ? propR * 0.905 : propR,
        propR,
      );
      root.scale.setScalar(1);

      const tiltPivot = this.planetTiltPivots.get(body.id);
      const children = tiltPivot ? [...root.children, ...tiltPivot.children] : root.children;
      for (const ch of children) {
        if (ch === surface || ch === tiltPivot) continue;
        if (ch instanceof THREE.Mesh && ch.material instanceof THREE.ShaderMaterial) {
          if (typeof ch.userData.coronaMult === "number") {
            ch.scale.setScalar(propR * ch.userData.coronaMult);
          } else if ("uIntensity" in ch.material.uniforms) {
            const cfg = PLANET_VISUALS[body.id];
            ch.scale.setScalar(propR * (cfg?.atmo?.radiusMult ?? 1.1));
          } else if ("uPlanetRadius" in ch.material.uniforms) {
            ch.scale.setScalar(propR / baseR);
            ch.material.uniforms.uPlanetRadius.value = propR;
          } else if ("uCloudMap" in ch.material.uniforms) {
            ch.scale.setScalar(propR * 1.03);
          } else if ("uTime" in ch.material.uniforms) {
            ch.scale.setScalar(propR * 1.38);
          }
        }
        if (ch instanceof THREE.Sprite) {
          if (ch.userData.isAnamorphicFlare) {
            ch.scale.set(propR * 6.4, propR * 1.45, 1);
          } else {
            ch.scale.setScalar(propR * 4.0);
          }
        }
      }

      if (body.id === "saturn" && this.saturnSurfaceMat) {
        this.saturnSurfaceMat.uniforms.uRingInnerR.value = propR * 1.38;
        this.saturnSurfaceMat.uniforms.uRingOuterR.value = propR * 2.34;
      }
      if (body.id === "uranus" && this.uranusRingMesh) {
        this.uranusRingMesh.scale.setScalar(propR / baseR);
      }
    }

    if (this.plutoSurface) {
      this.plutoSurface.scale.setScalar(physical ? 0.0028 : 0.08);
    }
    if (this.ceresMesh) {
      this.ceresMesh.scale.setScalar(physical ? 0.0028 : 0.052);
    }
    for (const { mesh, spec } of this.moonMeshes.values()) {
      mesh.scale.setScalar(physical ? spec.physicalRadius : spec.radius);
      const orbitLine = this.moonOrbitLines.get(spec.id);
      if (orbitLine) {
        const orbitR = physical ? spec.physicalOrbitRadius : spec.orbitRadius;
        orbitLine.scale.setScalar(orbitR / spec.orbitRadius);
      }
    }

    this.layoutBeltInstances(this.asteroidBeltMesh, this.asteroidSeeds, physical, 0);
    this.layoutBeltInstances(this.kuiperBeltMesh, this.kuiperSeeds, physical, 0);
  }

  private layoutBeltInstances(
    mesh: THREE.InstancedMesh | null,
    seeds: { aAu: number; angle: number; yOff: number; scale: number }[],
    physical: boolean,
    spinRad: number,
  ): void {
    if (!mesh || seeds.length === 0) return;
    const d = this.dummy;
    const scaleFactor = physical ? 0.22 : 1.0;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const rVis = solarScaleRadius(s.aAu, physical);
      const a = s.angle + spinRad;
      d.position.set(Math.cos(a) * rVis, s.yOff * scaleFactor, Math.sin(a) * rVis);
      d.rotation.set(i * 0.5 + spinRad, a, i * 0.3);
      d.scale.set(
        s.scale * scaleFactor,
        s.scale * 0.72 * scaleFactor,
        s.scale * 1.15 * scaleFactor,
      );
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  updatePositions(
    snapBodies: readonly { id: string; position: { x: number; y: number; z: number } }[],
    solarYears: number,
    physical: boolean,
    solarSpeed = 12,
  ): void {
    for (const b of snapBodies) {
      const root = this.planetRoots.get(b.id);
      if (!root) continue;
      solarScalePoint(b.position.x, b.position.y, b.position.z, physical, root.position);
      const orbitLine = this.solarOrbits.get(b.id);
      if (orbitLine && orbitLine.material instanceof THREE.ShaderMaterial) {
        orbitLine.material.uniforms.uHeadPos.value.copy(root.position);
      }
    }

    const pp = plutoPositionAu(solarYears);
    solarScalePoint(pp.x, pp.y, pp.z, physical, this.plutoRoot.position);
    const plutoOrbit = this.solarOrbits.get("pluto");
    if (plutoOrbit && plutoOrbit.material instanceof THREE.ShaderMaterial) {
      plutoOrbit.material.uniforms.uHeadPos.value.copy(this.plutoRoot.position);
    }

    if (this.ceresMesh) {
      const cp = ceresPositionAu(solarYears);
      solarScalePoint(cp.x, cp.y, cp.z, physical, this.ceresMesh.position);
    }

    const deltaYr = solarYears - ASTRO.SOLAR_DEFAULT_YEARS;
    // Exact ephemeris moon periods at <= 12 days/s (including 1x = 1 Earth day/s); anti-aliased scaling at fast warp
    const useExactMoonEpoch =
      Math.abs(deltaYr) < 1e-5 || solarSpeed <= 12;
    const moonScale = useExactMoonEpoch ? 1 : Math.min(1, 0.25 * (12 / Math.max(12, solarSpeed)));
    const marsScale = useExactMoonEpoch ? 1 : Math.min(1, 0.08 * (12 / Math.max(12, solarSpeed)));
    const outerScale = useExactMoonEpoch ? 1 : Math.min(1, 0.28 * (12 / Math.max(12, solarSpeed)));
    const moonYears = ASTRO.SOLAR_DEFAULT_YEARS + deltaYr * moonScale;
    const marsMoonYears = ASTRO.SOLAR_DEFAULT_YEARS + deltaYr * marsScale;
    const outerMoonYears = ASTRO.SOLAR_DEFAULT_YEARS + deltaYr * outerScale;
    const earthMoonAu = earthMoonPositionAu(moonYears);
    const gmAu = galileanMoonsAu(outerMoonYears);
    for (const { mesh, spec } of this.moonMeshes.values()) {
      const r = physical ? spec.physicalOrbitRadius : spec.orbitRadius;
      if (spec.id === "moon") {
        const mLen = Math.hypot(earthMoonAu.x, earthMoonAu.y, earthMoonAu.z) || 1;
        mesh.position.set(
          (earthMoonAu.x / mLen) * r,
          (earthMoonAu.z / mLen) * r,
          (-earthMoonAu.y / mLen) * r,
        );
      } else if (spec.id === "io" || spec.id === "europa" || spec.id === "ganymede" || spec.id === "callisto") {
        const gv = gmAu[spec.id];
        const gLen = Math.hypot(gv.x, gv.y, gv.z) || 1;
        mesh.position.set((gv.x / gLen) * r, (gv.z / gLen) * r, (-gv.y / gLen) * r);
      } else if (spec.keplerSpec) {
        const mYr = spec.parentId === "mars" ? marsMoonYears : outerMoonYears;
        const dir = majorMoonUnitDirectionEcl(spec.keplerSpec, mYr);
        mesh.position.set(dir.x * r, dir.z * r, -dir.y * r);
      }
    }
  }

  updateSpinAndUniforms(
    dt: number,
    solarYears: number,
    playing: boolean,
    speed: number,
  ): void {
    // At speed <= 1 (1 Earth day/s), Earth completes literally 2*PI rad (1 full rotation) per second
    const spinRevsPerSec = speed <= 1 ? speed : 1 + Math.log1p(speed - 1) * 0.22;
    const spinStepRad = playing ? dt * spinRevsPerSec * Math.PI * 2 : 0;
    const spinRates: Record<string, number> = {
      mercury: 0.017,
      venus: -0.004,
      earth: 1.0,
      mars: 0.974,
      jupiter: 2.41,
      saturn: 2.24,
      uranus: -1.39,
      neptune: 1.49,
    };
    for (const [id, surface] of this.planetSurfaces.entries()) {
      if (id !== "sun") {
        surface.rotation.y += spinStepRad * (spinRates[id] ?? 1.0);
      }
    }
    if (this.earthCloudsMesh) {
      this.earthCloudsMesh.rotation.y += spinStepRad * 1.06;
      if (this.earthSurfaceMat) {
        const surf = this.planetSurfaces.get("earth");
        this.earthSurfaceMat.uniforms.uCloudOffset.value =
          (this.earthCloudsMesh.rotation.y - (surf?.rotation.y ?? 0)) / (Math.PI * 2);
      }
    }
    if (this.plutoSurface) this.plutoSurface.rotation.y += spinStepRad * 0.156;

    const saturnRoot = this.planetRoots.get("saturn");
    if (saturnRoot && this.saturnSurfaceMat && this.saturnRingMat && this.saturnRingMesh) {
      saturnRoot.getWorldPosition(this.tmpPos);
      this.saturnSurfaceMat.uniforms.uPlanetCenter.value.copy(this.tmpPos);
      this.saturnRingMat.uniforms.uPlanetCenter.value.copy(this.tmpPos);
      this.saturnRingMesh.getWorldQuaternion(this.tmpRingQuat);
      this.tmpRingNorm.set(0, 0, 1).applyQuaternion(this.tmpRingQuat).normalize();
      this.saturnSurfaceMat.uniforms.uRingNormal.value.copy(this.tmpRingNorm);
    }

    const deltaYr = solarYears - ASTRO.SOLAR_DEFAULT_YEARS;
    if (this.asteroidBeltMesh) this.asteroidBeltMesh.rotation.y = deltaYr * 0.28;
    if (this.kuiperBeltMesh) this.kuiperBeltMesh.rotation.y = deltaYr * 0.025;
  }

  getPickCandidates(): THREE.Object3D[] {
    return [
      ...Array.from(this.planetSurfaces.values()),
      ...(this.plutoSurface ? [this.plutoSurface] : []),
      ...(this.ceresMesh ? [this.ceresMesh] : []),
      ...Array.from(this.moonMeshes.values()).map((m) => m.mesh),
    ];
  }
}
