import * as THREE from "three";
import type { EngineContext } from "../../types";
import { createRadialPsfPointsMaterial, type RadialPsfPointsMaterial } from "../../shaders/materialRegistry";
import { ASTRO } from "../../../domain/constants";
import { hashIndex } from "../../../domain/random";
import {
  PLANET_BESPOKE_FRAGMENT,
  PLANET_BESPOKE_VERTEX,
  PLASMA_TRACER_FRAGMENT,
  PLASMA_TRACER_VERTEX,
  DROPLET_BREACH_FRAGMENT,
  DROPLET_BREACH_VERTEX,
  SHOCK_RING_FRAGMENT,
  SHOCK_RING_VERTEX,
  createAtmosphereRimMaterial,
} from "../../shaders";
import { buildDoomsdayFleet, type DoomsdayFleetHandle } from "../../spacecraftModels";

export const BATTLE_SUN_POS = new THREE.Vector3(-72, 20, -58);

export class DropletFleetBuilder {
  readonly jupiterLimb: THREE.Mesh;
  readonly jupiterMoonEntries: {
    id: "io" | "europa" | "ganymede" | "callisto";
    mesh: THREE.Mesh;
    radius: number;
    angle0: number;
    speed: number;
    inclination: number;
  }[] = [];
  readonly distantSun: THREE.Group;
  readonly fleetGroup: THREE.Group;
  readonly fleetHandle: DoomsdayFleetHandle;
  readonly battlePools: {
    hulls: THREE.InstancedMesh;
    positions: THREE.Vector3[];
    quats: THREE.Quaternion[];
    hitAt: Float32Array;
    colors: Float32Array;
    staggerScales: Float32Array;
    staggerMatrices: Float32Array;
    driveOffset: number;
  }[] = [];
  readonly plumeMatrices: Float32Array;
  readonly heroHitAt: Float32Array;
  readonly breachSlots: { pos: THREE.Vector3; normal: THREE.Vector3; hitTime: number }[] = [];
  readonly heroMaterials = new Map<THREE.Mesh, THREE.Mesh["material"]>();
  readonly charred = new THREE.MeshStandardMaterial({ color: 0x332422, roughness: 0.95 });
  readonly embers: THREE.Points<THREE.BufferGeometry, RadialPsfPointsMaterial>;
  readonly shipAnchors: THREE.Vector3[] = [];
  readonly shipAnchorNearIndices: number[] = [];
  readonly detonations: {
    root: THREE.Group;
    flashCore: THREE.Mesh;
    flashMat: THREE.MeshBasicMaterial;
    fireball: THREE.Mesh;
    fireballMat: THREE.ShaderMaterial;
    fireballScale: THREE.Vector3;
    shockRing: THREE.Mesh;
    shockRingMat: THREE.ShaderMaterial;
    sparks: THREE.Points;
    sparkMat: RadialPsfPointsMaterial;
    sparkDirs: Float32Array;
    sparkPos: Float32Array;
  }[] = [];
  private tmpHullColor = new THREE.Color();

  constructor(ctx: EngineContext, exteriorGroup: THREE.Group, jupTex: THREE.Texture,
    isDisposed: () => boolean, tmpDummy: THREE.Object3D) {
    const { assets } = ctx;
    this.jupiterLimb = new THREE.Mesh(
      new THREE.SphereGeometry(10.5, 56, 36),
      new THREE.ShaderMaterial({
        vertexShader: PLANET_BESPOKE_VERTEX,
        fragmentShader: PLANET_BESPOKE_FRAGMENT,
        uniforms: {
          uMap: { value: jupTex },
          uSunWorldPos: { value: BATTLE_SUN_POS.clone() },
          uSunRadius: { value: 0 },
          uShadowMoonPos: { value: new THREE.Vector3() },
          uShadowMoonRadius: { value: 0 },
          uTime: ctx.uGlobalTime,
          uPlanetKind: { value: 2 },
        },
      }),
    );
    this.jupiterLimb.position.set(6.4, -9.8, -19.5);
    // jupiter.jpg: the storm is at (0.364, 0.386) in sphere UVs. Tip the
    // southern belt toward the camera, above the bottom of the battle frame.
    this.jupiterLimb.rotation.set(-0.85, -0.92, 0.16);
    this.jupiterLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(10.8, 48, 32),
        createAtmosphereRimMaterial(
          new THREE.Color(0.86, 0.78, 0.66),
          0.20,
          BATTLE_SUN_POS.clone(),
        ),
      ),
      new THREE.Mesh(
        new THREE.SphereGeometry(10.92, 48, 32),
        createAtmosphereRimMaterial(
          new THREE.Color(0.58, 0.72, 0.86),
          0.06,
          BATTLE_SUN_POS.clone(),
        ),
      ),
    );
    exteriorGroup.add(this.jupiterLimb);

    // Solar System Continuity Backdrop: Sun along key light, 4 Galilean Moons, distant Saturn & faint ecliptic arc
    const sunDir = BATTLE_SUN_POS.clone().normalize();
    this.distantSun = new THREE.Group();
    this.distantSun.position.copy(sunDir).multiplyScalar(320);
    const sunCore = new THREE.Mesh(assets.sphereMed, ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K));
    sunCore.scale.setScalar(5.8);
    this.distantSun.add(
      sunCore,
      ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 26, 0.52),
    );
    exteriorGroup.add(this.distantSun);

    const galileanSpecs: {
      id: "io" | "europa" | "ganymede" | "callisto";
      tex: string;
      size: number;
      orbitR: number;
      angle0: number;
      speed: number;
      inclination: number;
    }[] = [
      { id: "io", tex: "./textures/io.webp", size: 0.42, orbitR: 15.2, angle0: -0.45, speed: 0.045, inclination: 0.06 },
      { id: "europa", tex: "./textures/europa.webp", size: 0.38, orbitR: 18.8, angle0: 0.35, speed: 0.032, inclination: -0.05 },
      { id: "ganymede", tex: "./textures/ganymede.webp", size: 0.58, orbitR: 23.6, angle0: 2.35, speed: 0.022, inclination: 0.04 },
      { id: "callisto", tex: "./textures/callisto.webp", size: 0.52, orbitR: 28.4, angle0: 3.1, speed: 0.015, inclination: -0.03 },
    ];
    for (const gm of galileanSpecs) {
      const mesh = new THREE.Mesh(
        assets.sphereLow,
        new THREE.MeshStandardMaterial({
          map: assets.loadImageTexture(gm.tex),
          bumpMap: assets.rockyBumpTex,
          bumpScale: gm.id === "io" ? 0.032 : 0.018,
          roughness: 0.88,
          metalness: 0.04,
        }),
      );
      mesh.scale.setScalar(gm.size);
      exteriorGroup.add(mesh);
      this.jupiterMoonEntries.push({
        id: gm.id,
        mesh,
        radius: gm.orbitR,
        angle0: gm.angle0,
        speed: gm.speed,
        inclination: gm.inclination,
      });
    }

    // Removed miniature floating Saturn sticker & disembodied ecliptic orbit stub behind Jupiter

    const builtFleet = buildDoomsdayFleet(
      assets.metalNormalTex,
      assets.envMap,
      assets.hullPBR,
      ctx.uGlobalTime,
      assets.coronaTex,
    );
    this.fleetHandle = builtFleet;
    this.fleetGroup = builtFleet.group;
    this.shipAnchors = builtFleet.shipAnchors;
    this.shipAnchorNearIndices = builtFleet.shipAnchorNearIndices;
    this.plumeMatrices = new Float32Array(builtFleet.fleetPlumes.instanceMatrix.array);
    this.heroHitAt = new Float32Array(builtFleet.heroBaseTransforms.length).fill(-1);
    const addPool = (hulls: THREE.InstancedMesh, positions: THREE.Vector3[], quats: THREE.Quaternion[], driveOffset: number) => {
      this.battlePools.push({
        hulls, positions, quats, driveOffset,
        hitAt: new Float32Array(hulls.count).fill(-1),
        colors: new Float32Array(hulls.instanceColor!.array),
        staggerScales: new Float32Array(hulls.count).fill(1),
        staggerMatrices: new Float32Array(hulls.count * 16),
      });
    };
    addPool(builtFleet.fleetHulls, builtFleet.nearBasePositions, builtFleet.nearBaseQuats, -1);
    addPool(builtFleet.farHulls, builtFleet.farBasePositions, builtFleet.farBaseQuats, 0);
    addPool(builtFleet.carrierHulls, builtFleet.carrierBasePositions, builtFleet.carrierBaseQuats, builtFleet.farHulls.count);
    addPool(builtFleet.frigateHulls, builtFleet.frigateBasePositions, builtFleet.frigateBaseQuats,
      builtFleet.farHulls.count + builtFleet.carrierHulls.count);
    this.applyFleetDepthStagger(tmpDummy);
    // Crisp cyan-white fusion drive pinpoints across the Doomsday armada
    const farDriveMat = builtFleet.farDrives.material as THREE.ShaderMaterial & {
      size?: number;
      opacity?: number;
      uniforms?: { size?: { value: number }; opacity?: { value: number } };
    };
    if (farDriveMat.uniforms?.size) farDriveMat.uniforms.size.value = 0.092;
    else if (typeof farDriveMat.size === "number") farDriveMat.size = 0.092;
    if (farDriveMat.uniforms?.opacity) farDriveMat.uniforms.opacity.value = 0.88;
    else if (typeof farDriveMat.opacity === "number") farDriveMat.opacity = 0.88;
    for (let i = 0; i < builtFleet.farDriveColors.length; i += 3) {
      builtFleet.farDriveColors[i] = Math.min(1.0, builtFleet.farDriveColors[i] * 1.15 + 0.14);
      builtFleet.farDriveColors[i + 1] = Math.min(1.0, builtFleet.farDriveColors[i + 1] * 1.24 + 0.16);
      builtFleet.farDriveColors[i + 2] = Math.min(1.0, builtFleet.farDriveColors[i + 2] * 1.32 + 0.18);
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(builtFleet.sweepTargets.length * 3), 3));
    emberGeo.setDrawRange(0, 0);
    this.embers = new THREE.Points(emberGeo, createRadialPsfPointsMaterial({
      color: 0xff6b24, map: assets.coronaTex, size: 0.44, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.92,
    }));
    this.embers.frustumCulled = false;
    this.fleetGroup.add(this.embers);
    exteriorGroup.add(this.fleetGroup);

    const heroClasses: readonly { url: string; extent: number; plumeX: number; plumeY: number }[] = [
      { url: "./models/natural_selection_cruiser.glb", extent: 2.15, plumeX: -1.16, plumeY: 0.068 },
      { url: "./models/asian_fleet_ring_carrier.glb", extent: 2.25, plumeX: -1.18, plumeY: 0.092 },
      { url: "./models/gravity_gw_frigate.glb", extent: 1.92, plumeX: -0.96, plumeY: 0.055 },
      { url: "./models/dreadnought_hero.glb", extent: 2.05, plumeX: -1.285, plumeY: 0.101 },
    ];
    const frameZeroGeo = builtFleet.fleetHulls.geometry;
    for (const [h, cls] of heroClasses.entries()) {
      void assets.loadNormalizedGLB(cls.url, cls.extent).then((loaded) => {
        if (!loaded || isDisposed()) return;
        const shipClone = loaded.clone();
        const meshes: THREE.Mesh[] = [];
        shipClone.traverse((child) => {
          child.frustumCulled = false;
          if (!(child instanceof THREE.Mesh)) return;
          if (child.userData?.fleetLod || child.name.includes("fleet_lod")) {
            child.visible = false;
            // The shared GLB keeps this node collapsed outside Act 04.
            if (child.scale.lengthSq() === 0) child.scale.setScalar(1);
          }
          meshes.push(child);
        });
        // Older GLBs still supply a real Blender hull, never a proxy ship.
        const srcMesh = meshes.find((mesh) => mesh.userData.fleetLod || mesh.name.includes("fleet_lod"))
          ?? meshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
        if (!srcMesh) return;
        shipClone.updateMatrixWorld(true);
        const instGeo = srcMesh.geometry.clone().applyMatrix4(srcMesh.matrixWorld);
        instGeo.scale(0.36, 0.36, 0.36);
        instGeo.computeBoundingSphere();
        const pool = this.battlePools[(h + 1) % 4];
        if (h === 3) builtFleet.fleetHulls.geometry = instGeo;
        else pool.hulls.geometry = instGeo;
        // Lift instanced armada hulls from muddy olive-brown to crisp titanium speculars
        // while keeping emissiveIntensity=0 so destroyed/charred ships stay dark.
        const lodMaterial = (source: THREE.Material) => {
          const material = source.clone();
          if (material instanceof THREE.MeshStandardMaterial) {
            material.emissiveIntensity = 0;
            material.envMap = assets.envMap;
            material.envMapIntensity = 1.65;
            material.metalness = Math.max(0.70, material.metalness);
            material.roughness = Math.min(0.36, material.roughness);
            if (pool.driveOffset >= 0) {
              material.color.setRGB(
                Math.min(1.0, material.color.r * 0.94 + 0.16),
                Math.min(1.0, material.color.g * 1.00 + 0.19),
                Math.min(1.0, material.color.b * 1.12 + 0.24),
              );
            }
          }
          return material;
        };
        pool.hulls.material = Array.isArray(srcMesh.material)
          ? srcMesh.material.map(lodMaterial) : lodMaterial(srcMesh.material);
        pool.hulls.computeBoundingSphere();
        pool.hulls.visible = true;
        if (this.battlePools.every(({ hulls }) => hulls.geometry !== frameZeroGeo)) frameZeroGeo.dispose();

        // Elevate hero warship PBR reflection & subtle bridge/deck emissive readability against Jupiter planetshine
        shipClone.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          const upgraded = mats.map((srcMat) => {
            const mat = srcMat.clone();
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.envMap = assets.envMap;
              mat.envMapIntensity = 1.85;
              mat.roughness = Math.min(0.50, mat.roughness);
              if (mat.emissiveMap) {
                mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 1.35);
              } else {
                mat.emissive.lerp(new THREE.Color("#56483a"), 0.16);
                mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 0.18);
              }
            }
            return mat;
          });
          child.material = Array.isArray(child.material) ? upgraded : upgraded[0];
        });

        const hg = builtFleet.heroGroups[h];
        for (const plume of builtFleet.heroPlumes[h]) {
          plume.position.set(cls.plumeX, Math.sign(plume.position.y) * cls.plumeY, Math.sign(plume.position.z) * cls.plumeY);
        }
        hg.add(shipClone);
        hg.visible = true;
        if (this.heroHitAt[h] >= 0) this.charHero(h);
        if (h === 3) {
          builtFleet.fleetPlumes.visible = true;
        } else {
          const colors = builtFleet.farDrives.geometry.getAttribute("color");
          for (let i = 0; i < pool.hulls.count; i++) {
            if (pool.hitAt[i] >= 0) continue;
            const start = (pool.driveOffset + i) * 3;
            colors.array.set(builtFleet.farDriveColors.subarray(start, start + 3), start);
          }
          colors.needsUpdate = true;
        }
      });
    }

  }

  buildEffects(ctx: EngineContext, exteriorGroup: THREE.Group) {
    const { assets } = ctx;
    // High-velocity hyper-kinetic railgun tracers (white-hot HDR streak core + additive trail)
    const mGeo = new THREE.CylinderGeometry(0.005, 0.011, 0.44, 6);
    mGeo.rotateZ(-Math.PI / 2);
    const interceptorMesh = new THREE.InstancedMesh(
      mGeo,
      new THREE.ShaderMaterial({
        vertexShader: PLASMA_TRACER_VERTEX,
        fragmentShader: PLASMA_TRACER_FRAGMENT,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      44,
    );
    interceptorMesh.frustumCulled = false;
    exteriorGroup.add(interceptorMesh);

    const flashGeo = new THREE.SphereGeometry(0.16, 14, 10);
    const fireballGeo = new THREE.SphereGeometry(1.0, 22, 16);
    fireballGeo.computeBoundingSphere();
    fireballGeo.boundingSphere!.radius = 2.5;
    const shockRingGeo = new THREE.RingGeometry(0.68, 1.0, 32);
    const sparkCount = 64;

    const breachLight = new THREE.PointLight("#bfe8ff", 0, 22, 2);
    const breachLight2 = new THREE.PointLight("#ffad64", 0, 18, 2);
    // Physically motivated warm Jovian cloud-top albedo bounce illuminating hero flagship undersides
    const jovianBounceLight = new THREE.PointLight("#e8c8a2", 1.35, 36, 1.1);
    jovianBounceLight.position.set(4.5, -4.6, -10.5);
    exteriorGroup.add(breachLight, breachLight2, jovianBounceLight);

    for (let k = 0; k < 8; k++) {
      this.breachSlots.push({ pos: new THREE.Vector3(), normal: new THREE.Vector3(1, 0, 0), hitTime: -1 });
      const root = new THREE.Group();
      root.visible = false;

      const flashMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.35, 1.45, 1.58),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flashCore = new THREE.Mesh(flashGeo, flashMat);

      const fireballMat = new THREE.ShaderMaterial({
        vertexShader: DROPLET_BREACH_VERTEX,
        fragmentShader: DROPLET_BREACH_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uProgress: { value: 0 },
          uSeed: { value: 1.7 + k * 2.37 },
          uCoreColor: { value: new THREE.Color(1.58, 1.18, 0.62) },
          uOuterColor: { value: new THREE.Color(1.22, 0.38, 0.08) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const fireball = new THREE.Mesh(fireballGeo, fireballMat);
      const fireballScale = new THREE.Vector3(
        1.15 + hashIndex(k, 11) * 0.55,
        0.58 + hashIndex(k, 17) * 0.36,
        0.72 + hashIndex(k, 23) * 0.44,
      );
      fireball.rotation.set(
        hashIndex(k, 11) * Math.PI * 2,
        hashIndex(k, 17) * Math.PI * 2,
        hashIndex(k, 23) * Math.PI * 2,
      );

      const shockRingMat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_RING_VERTEX,
        fragmentShader: SHOCK_RING_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.58, 1.02, 1.28) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const shockRing = new THREE.Mesh(shockRingGeo, shockRingMat);

      // Ballistic incandescent hull shards & soft-glow molten slag spray (no square pixels)
      const sparkPos = new Float32Array(sparkCount * 3);
      const sparkDirs = new Float32Array(sparkCount * 3);
      for (let s = 0; s < sparkCount; s++) {
        const theta = hashIndex(s + k * 61, 1) * Math.PI * 2;
        const phi = Math.acos(2 * hashIndex(s + k * 61, 2) - 1);
        const speed = 1.05 + hashIndex(s + k * 61, 3) * 2.35;
        sparkDirs[3 * s] = Math.sin(phi) * Math.cos(theta) * speed;
        sparkDirs[3 * s + 1] = Math.sin(phi) * Math.sin(theta) * speed;
        sparkDirs[3 * s + 2] = Math.cos(phi) * speed;
      }
      const sparkGeo = new THREE.BufferGeometry();
      sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
      const sparkMat = createRadialPsfPointsMaterial({
        color: new THREE.Color(1.35, 0.92, 0.48),
        map: assets.coronaTex,
        size: 0.075,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sparks = new THREE.Points(sparkGeo, sparkMat);
      sparks.frustumCulled = false;

      root.renderOrder = 4;
      root.add(flashCore, fireball, shockRing, sparks);
      exteriorGroup.add(root);
      this.detonations.push({
        root,
        flashCore,
        flashMat,
        fireball,
        fireballMat,
        fireballScale,
        shockRing,
        shockRingMat,
        sparks,
        sparkMat,
        sparkDirs,
        sparkPos,
      });
    }

    const battleBeamMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 localPos = vec4(position, 1.0);
          vec3 localNorm = normal;
          #ifdef USE_INSTANCING
            localPos = instanceMatrix * localPos;
            localNorm = mat3(instanceMatrix) * localNorm;
          #endif
          vec4 mv = modelViewMatrix * localPos;
          vNormal = normalize(normalMatrix * localNorm);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float axial = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float core = ndv > 1e-4 ? pow(ndv, 1.8) : 0.0;
          float alpha = axial * core * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor * (0.82 + 0.45 * core), alpha);
        }
      `,
      uniforms: {
        uColor: { value: new THREE.Color(0.58, 1.12, 1.45) },
        uOpacity: { value: 0.14 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const battleBeams = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.0055, 0.0075, 1.0, 8, 1, true),
      battleBeamMat,
      8,
    );
    battleBeams.frustumCulled = false;
    battleBeams.visible = false;
    battleBeams.renderOrder = 6;
    exteriorGroup.add(battleBeams);

    const sunRim = new THREE.DirectionalLight("#ffdcaa", 2.95);
    sunRim.position.copy(BATTLE_SUN_POS.clone().normalize().multiplyScalar(60));
    const orbitStarFill = new THREE.DirectionalLight("#c8dfff", 1.48);
    orbitStarFill.position.set(16, 12, 28);
    // Strong warm ochre Jupiter-albedo upward planetshine from Jupiter (6.4, -9.8, -19.5) onto hero warship hulls
    const jupiterBounceRim = new THREE.DirectionalLight("#f5bd7e", 3.45);
    jupiterBounceRim.position.set(6.4, -9.8, -19.5);
    jupiterBounceRim.target.position.set(0.5, 0.8, -3.5);
    const jupiterBounce = new THREE.PointLight("#f0b574", 6.2, 62, 1.05);
    jupiterBounce.position.set(3.2, -5.8, -7.2);
    const heroDeckFill = new THREE.DirectionalLight("#ffd9a8", 1.35);
    heroDeckFill.position.set(6.4, -9.8, 12.0);
    exteriorGroup.add(sunRim, orbitStarFill, jupiterBounceRim, jupiterBounceRim.target, jupiterBounce, heroDeckFill);

    return { interceptorMesh, battleBeams, battleBeamMat, breachLight, breachLight2 };
  }

  charHero(h: number): void {
    this.fleetHandle.heroGroups[h].traverseVisible((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!this.heroMaterials.has(child)) {
        this.heroMaterials.set(child, child.material);
      }
      child.material = this.charred;
    });
  }

  /**
   * Break up the exact phalanx grid with deterministic organic pose variation.
   * The depth fade keeps the upper-left rear armada readable as a volume while
   * preserving stable transforms for battle replay and deterministic tests.
   */
  private applyFleetDepthStagger(tmpDummy: THREE.Object3D): void {
    for (const [poolIndex, pool] of this.battlePools.entries()) {
      for (let i = 0; i < pool.positions.length; i++) {
        const seed = hashIndex(i, 41 + poolIndex * 17);
        const rollSeed = hashIndex(i, 97 + poolIndex * 23);
        const pitchSeed = hashIndex(i, 151 + poolIndex * 29);
        const position = pool.positions[i];
        const rankBend = Math.max(0, -position.z - 12);
        position.x += (seed - 0.5) * 0.085 + rankBend * (rollSeed - 0.5) * 0.006;
        position.y += (rollSeed - 0.5) * 0.075 + rankBend * (pitchSeed - 0.5) * 0.012;
        position.z += (pitchSeed - 0.5) * 0.12;
        // Coherent diagonal echelon bands: lateral position maps to a depth/height stagger
        // so the 2,000-ship fleet reads as layered 3D squadrons instead of one flat sheet.
        const echelon = Math.sin(position.x * 0.55 + position.y * 0.31 + poolIndex * 0.9) * 0.5 + 0.5;
        const echelonShift = (echelon - 0.5) * 0.52;
        position.x += echelonShift * 0.06;
        position.y += echelonShift * 0.10;
        position.z += echelonShift;

        const jitterRotation = new THREE.Euler(
          (pitchSeed - 0.5) * 0.045,
          (seed - 0.5) * 0.035,
          (rollSeed - 0.5) * 0.075,
          "YXZ",
        );
        pool.quats[i].multiply(new THREE.Quaternion().setFromEuler(jitterRotation));

        const depthFade = THREE.MathUtils.clamp(1.0 - rankBend * 0.015, 0.56, 1.0);
        const color = this.tmpHullColor.fromArray(pool.colors, i * 3);
        color.setRGB(
          Math.min(1.0, color.r * 0.92 + 0.08) * depthFade,
          Math.min(1.0, color.g * 0.98 + 0.11) * depthFade,
          Math.min(1.0, color.b * 1.08 + 0.16) * depthFade,
        );
        pool.colors[i * 3] = color.r;
        pool.colors[i * 3 + 1] = color.g;
        pool.colors[i * 3 + 2] = color.b;
        pool.hulls.setColorAt(i, color);

        tmpDummy.position.copy(position);
        tmpDummy.quaternion.copy(pool.quats[i]);
        const scaleJitter = 0.975 + seed * 0.05;
        pool.staggerScales[i] = scaleJitter;
        tmpDummy.scale.set(scaleJitter, scaleJitter, scaleJitter);
        tmpDummy.updateMatrix();
        pool.hulls.setMatrixAt(i, tmpDummy.matrix);
      }
      pool.hulls.instanceMatrix.needsUpdate = true;
      if (pool.hulls.instanceColor) pool.hulls.instanceColor.needsUpdate = true;
      pool.staggerMatrices.set(pool.hulls.instanceMatrix.array);
    }
  }

}
