/**
 * Modular 3D scientific scenes for Kontur v3.1 (Acts 04, 06, 07-Warp, 09, 10):
 *  - DropletQCDScene: High-reflectance mirror-chrome teardrop + 3D QCD Nuclear Pasta
 *  - PhotoidTimeScene: Relativistic photoid impactor + Cherenkov wake + Gargantua Doppler disk + clock hands
 *  - WarpMetricOverlay: Shaded & contoured metric grid + Fresnel warp lensing shell
 *  - PocketUniverseScene: Morris-Thorne embedding funnel + spherical Einstein Wormhole Orb + Pocket 647
 *  - RedemptionCCCScene: Iridescent crystal Calabi-Yau quintic + HDR Penrose CCC aeon phase rings
 */

import * as THREE from "three";
import {
  calabiYauQuinticPoint,
  computePhotoidImpact,
  evaluateNuclearPasta,
  morrisThorneEmbeddingZ,
  warpExpansionField,
  type NuclearPastaPhase,
} from "../domain/sagaPhysics";
import {
  CALABI_YAU_FRAGMENT,
  CALABI_YAU_VERTEX,
  GARGANTUA_DISK_FRAGMENT,
  GARGANTUA_DISK_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
  WORMHOLE_ORB_FRAGMENT,
  WORMHOLE_ORB_VERTEX,
} from "./shaders";

export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.emissiveMap?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        m.dispose();
      }
    }
  });
}

export class DropletQCDScene {
  readonly group = new THREE.Group();
  private exteriorGroup = new THREE.Group();
  private pastaGroup = new THREE.Group();
  private dropletMesh: THREE.Mesh;
  private pastaMeshes: Record<NuclearPastaPhase, THREE.Group>;
  private lastPhase: NuclearPastaPhase | "" = "";

  constructor(envMap: THREE.Texture | null) {
    const pts: THREE.Vector2[] = [];
    const segs = 56;
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) * Math.PI;
      const r =
        i === 0 || i === segs
          ? 0
          : Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.72) * 0.86;
      const y = -Math.cos(t) * 1.28 + 0.15;
      pts.push(new THREE.Vector2(r, y));
    }
    const dropGeo = new THREE.LatheGeometry(pts, 72);
    dropGeo.rotateZ(-Math.PI / 2);
    const dropMat = new THREE.MeshStandardMaterial({
      color: "#eff5ff",
      metalness: 0.98,
      roughness: 0.03,
      envMap,
      envMapIntensity: 2.25,
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, dropMat);
    this.exteriorGroup.add(this.dropletMesh);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.58, 0.011, 12, 96),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.42, 1.05, 1.35),
        transparent: true,
        opacity: 0.45,
      }),
    );
    halo.rotation.y = Math.PI / 2;
    this.exteriorGroup.add(halo);

    const rimA = new THREE.PointLight("#ffd89b", 7.2, 20);
    rimA.position.set(3.5, 2.5, 3.2);
    const rimB = new THREE.PointLight("#7fd8f0", 6.4, 20);
    rimB.position.set(-3.2, -1.8, 3.4);
    this.exteriorGroup.add(rimA, rimB);

    this.pastaMeshes = {
      gnocchi: this.buildGnocchi(),
      spaghetti: this.buildSpaghetti(),
      lasagna: this.buildLasagna(),
      "anti-lasagna": this.buildAntiLasagna(),
      "uniform-core": this.buildUniformCore(),
    };
    for (const g of Object.values(this.pastaMeshes)) {
      g.visible = false;
      this.pastaGroup.add(g);
    }

    const boxEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.8, 2.8, 2.8)),
      new THREE.LineBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.3,
      }),
    );
    this.pastaGroup.add(boxEdges);

    this.group.add(this.exteriorGroup, this.pastaGroup);
  }

  private pastaMat(color: string): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.3,
      metalness: 0.28,
      emissive: color,
      emissiveIntensity: 0.22,
    });
  }

  private buildGnocchi(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.SphereGeometry(0.24, 20, 14);
    const mat = this.pastaMat("#e3b469");
    for (const x of [-0.85, 0, 0.85]) {
      for (const y of [-0.85, 0, 0.85]) {
        for (const z of [-0.85, 0, 0.85]) {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z);
          g.add(m);
        }
      }
    }
    return g;
  }

  private buildSpaghetti(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.18, 0.18, 2.6, 20);
    const mat = this.pastaMat("#d9985b");
    for (const x of [-0.82, 0, 0.82]) {
      for (const z of [-0.82, 0, 0.82]) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, 0, z);
        g.add(m);
      }
    }
    return g;
  }

  private buildLasagna(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(2.55, 0.16, 2.55);
    const mat = this.pastaMat("#6ec4db");
    for (const y of [-0.95, -0.32, 0.32, 0.95]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(0, y, 0);
      g.add(m);
    }
    return g;
  }

  private buildAntiLasagna(): THREE.Group {
    const g = new THREE.Group();
    const mat = this.pastaMat("#7aa8e8");
    const bar = new THREE.BoxGeometry(2.55, 0.22, 0.38);
    const cross = new THREE.BoxGeometry(0.38, 0.214, 2.55);
    for (const y of [-0.75, 0, 0.75]) {
      for (const off of [-0.85, 0, 0.85]) {
        const b1 = new THREE.Mesh(bar, mat);
        b1.position.set(0, y, off);
        const b2 = new THREE.Mesh(cross, mat);
        b2.position.set(off, y, 0);
        g.add(b1, b2);
      }
    }
    return g;
  }

  private buildUniformCore(): THREE.Group {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.BoxGeometry(2.48, 2.48, 2.48),
      new THREE.MeshStandardMaterial({
        color: "#8cb8f0",
        emissive: "#2c558f",
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        roughness: 0.18,
      }),
    );
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.95, 2),
      new THREE.MeshStandardMaterial({
        color: "#cfe4ff",
        emissive: "#679fe8",
        emissiveIntensity: 0.72,
        roughness: 0.22,
        metalness: 0.32,
      }),
    );
    g.add(inner, outer);
    return g;
  }

  update(
    dt: number,
    elapsed: number,
    view: "exterior" | "pasta",
    logDensity: number,
  ): void {
    this.exteriorGroup.visible = view === "exterior";
    this.pastaGroup.visible = view === "pasta";
    if (view === "exterior") {
      this.dropletMesh.rotation.y += dt * 0.32;
      this.dropletMesh.position.y = Math.sin(elapsed * 1.35) * 0.07;
    } else {
      const st = evaluateNuclearPasta(logDensity);
      if (st.phase !== this.lastPhase) {
        for (const [k, g] of Object.entries(this.pastaMeshes)) {
          g.visible = k === st.phase;
        }
        this.lastPhase = st.phase;
      }
      this.pastaGroup.rotation.y += dt * 0.22;
      this.pastaGroup.rotation.x = 0.22;
    }
  }

  dispose(): void {
    disposeObjectTree(this.group);
  }
}

export class PhotoidTimeScene {
  readonly group = new THREE.Group();
  private starMesh: THREE.Mesh;
  private photoidGroup = new THREE.Group();
  private wakeCone: THREE.Mesh;
  private shockShell: THREE.Mesh;
  private clockOuterPivot = new THREE.Group();
  private clockInnerPivot = new THREE.Group();

  // Interstellar-style Gargantua black-hole accretion disk & Einstein lensed halo (active when r_s/r > 0)
  private gargantuaGroup = new THREE.Group();
  private diskMat: THREE.ShaderMaterial;
  private einsteinRingA: THREE.Mesh;
  private einsteinRingB: THREE.Mesh;
  private eventHorizon: THREE.Mesh;

  constructor(starMat: THREE.Material, coronaSprite: THREE.Sprite) {
    this.starMesh = new THREE.Mesh(new THREE.SphereGeometry(0.84, 40, 24), starMat);
    this.starMesh.add(coronaSprite);
    this.group.add(this.starMesh);

    this.shockShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(1.9, 0.85, 0.35) },
          uOpacity: { value: 0.7 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shockShell.visible = false;
    this.group.add(this.shockShell);

    // Incoming HDR photoid + Cherenkov Fresnel wake cone
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 2.8) }),
    );
    this.wakeCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 2.6, 32, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.55, 1.35, 1.85) },
          uOpacity: { value: 0.65 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.wakeCone.rotation.z = -Math.PI / 2;
    this.wakeCone.position.x = -1.32;
    this.photoidGroup.add(core, this.wakeCone);
    this.group.add(this.photoidGroup);

    // Gargantua relativistic black hole companion / Schwarzschild time-dilation horizon (offset to foreground-right)
    this.eventHorizon = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 32, 24),
      new THREE.MeshBasicMaterial({ color: "#000000" }),
    );
    const photonSphere = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.45, 0.55) }),
    );
    this.eventHorizon.add(photonSphere);

    const diskGeo = new THREE.PlaneGeometry(5.2, 5.2, 1, 1);
    diskGeo.rotateX(-Math.PI / 2);
    this.diskMat = new THREE.ShaderMaterial({
      vertexShader: GARGANTUA_DISK_VERTEX,
      fragmentShader: GARGANTUA_DISK_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uBetaMax: { value: 0.58 },
        uOpacity: { value: 0.95 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const diskMesh = new THREE.Mesh(diskGeo, this.diskMat);
    diskMesh.rotation.x = 0.14;

    // Gravitationally lensed upper & lower Einstein arcs bending disk light over the shadow
    this.einsteinRingA = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.055, 14, 72, Math.PI),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.55, 0.92, 0.36),
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.einsteinRingB = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.038, 12, 72, Math.PI),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.25, 0.62, 0.22),
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.einsteinRingB.rotation.z = Math.PI;

    this.gargantuaGroup.add(
      this.eventHorizon,
      diskMesh,
      this.einsteinRingA,
      this.einsteinRingB,
    );
    this.gargantuaGroup.position.set(2.15, -0.15, 0.75);
    this.gargantuaGroup.scale.setScalar(0.78);
    this.group.add(this.gargantuaGroup);

    // Twin-clock dials around the scene
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.014, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#e3b469",
        transparent: true,
        opacity: 0.36,
      }),
    );
    outerRing.rotation.x = Math.PI / 2;
    this.group.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.013, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.42,
      }),
    );
    innerRing.rotation.x = Math.PI / 2;
    this.group.add(innerRing);

    const tickPts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tickPts.push(
        Math.cos(a) * 2.22,
        0,
        Math.sin(a) * 2.22,
        Math.cos(a) * 2.48,
        0,
        Math.sin(a) * 2.48,
      );
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPts, 3));
    this.group.add(
      new THREE.LineSegments(
        tickGeo,
        new THREE.LineBasicMaterial({
          color: "#e3b469",
          transparent: true,
          opacity: 0.34,
        }),
      ),
    );

    const outerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.088, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 1.35, 0.65) }),
    );
    outerHand.position.set(2.35, 0, 0);
    this.clockOuterPivot.add(outerHand);

    const innerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.078, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1.55, 1.9) }),
    );
    innerHand.position.set(1.72, 0, 0);
    this.clockInnerPivot.add(innerHand);

    this.group.add(this.clockOuterPivot, this.clockInnerPivot);
  }

  update(
    elapsed: number,
    massExp: number,
    speedNines: number,
    dilationRsRatio = 0.35,
  ): void {
    const metrics = computePhotoidImpact(Math.pow(10, massExp), speedNines);
    const cycle = (elapsed / 4.5) % 1;
    const approachFrac = Math.min(1, cycle / 0.62);
    const xPos = -5.2 + approachFrac * 5.2;
    this.photoidGroup.visible = cycle < 0.66;
    this.photoidGroup.position.set(xPos, 0, 0);

    const beamWidth = Math.max(
      0.14,
      1.15 / Math.pow(Math.log10(metrics.gamma + 1) + 1, 0.85),
    );
    this.wakeCone.scale.set(beamWidth, 1, beamWidth);

    const postCycle = (cycle - 0.58) / 0.4;
    const strength = Math.min(
      1,
      Math.log10(metrics.ratioToSunBinding * 100 + 1) / 3,
    );
    this.shockShell.visible = postCycle > 0 && postCycle < 1 && strength > 0.12;
    if (this.shockShell.visible) {
      const expand = 0.88 + postCycle * (1.8 + strength * 2.0);
      this.shockShell.scale.setScalar(expand);
      const sm = this.shockShell.material as THREE.ShaderMaterial;
      (sm.uniforms.uColor.value as THREE.Color).setRGB(
        metrics.canUnbindSun ? 2.1 : 1.5,
        metrics.canUnbindSun ? 0.72 : 1.05,
        0.28,
      );
      sm.uniforms.uOpacity.value = Math.max(
        0.02,
        (1 - postCycle) * (1 - postCycle) * 0.42,
      );
    }

    // Gargantua accretion disk reflects Schwarzschild compactness r_s / r
    this.gargantuaGroup.visible = dilationRsRatio > 0.02;
    if (this.gargantuaGroup.visible) {
      this.diskMat.uniforms.uTime.value = elapsed;
      this.diskMat.uniforms.uBetaMax.value = 0.35 + dilationRsRatio * 0.55;
      this.diskMat.uniforms.uOpacity.value = Math.min(
        1,
        0.35 + dilationRsRatio * 0.85,
      );
      this.gargantuaGroup.scale.setScalar(0.55 + dilationRsRatio * 0.42);
    }

    const totalDilation =
      Math.min(24, Math.max(1, metrics.gamma)) /
      Math.sqrt(Math.max(0.02, 1 - dilationRsRatio));
    this.clockOuterPivot.rotation.y = -elapsed * 0.85;
    this.clockInnerPivot.rotation.y = -elapsed * (0.85 / totalDilation);
  }

  dispose(): void {
    disposeObjectTree(this.group);
  }
}

export class WarpMetricOverlay {
  readonly group = new THREE.Group();
  private solidMesh: THREE.Mesh;
  private wireMesh: THREE.Mesh;
  private shipGroup = new THREE.Group();
  private bubbleMat: THREE.ShaderMaterial;
  private lastKey = "";
  private cContract = new THREE.Color("#6ec4db");
  private cFlat = new THREE.Color("#1f2f47");
  private cExpand = new THREE.Color("#e3b469");
  private cTmp = new THREE.Color();

  constructor() {
    const geo = new THREE.PlaneGeometry(5.6, 5.6, 56, 56);
    geo.rotateX(-Math.PI / 2);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    this.solidMesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.58,
        metalness: 0.18,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    );
    this.wireMesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        wireframe: true,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    this.group.add(this.solidMesh, this.wireMesh);

    const ship = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.58, 18),
      new THREE.MeshStandardMaterial({
        color: "#e6ecf5",
        metalness: 0.8,
        roughness: 0.2,
      }),
    );
    ship.rotation.z = -Math.PI / 2;
    this.shipGroup.add(ship);

    this.bubbleMat = new THREE.ShaderMaterial({
      vertexShader: WAVE_SHELL_VERTEX,
      fragmentShader: WAVE_SHELL_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(0.55, 1.25, 1.65) },
        uOpacity: { value: 0.52 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const bubbleShell = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 36, 24),
      this.bubbleMat,
    );
    this.shipGroup.add(bubbleShell);

    const bubbleRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.013, 10, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.55, 1.2, 1.55),
        transparent: true,
        opacity: 0.5,
      }),
    );
    bubbleRing.rotation.x = Math.PI / 2;
    this.shipGroup.add(bubbleRing);

    this.shipGroup.position.y = 0.28;
    this.group.add(this.shipGroup);
  }

  update(beta: number, elapsed: number): void {
    this.shipGroup.position.y = 0.26 + Math.sin(elapsed * 2.0) * 0.035;
    const key = beta.toFixed(2);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const geo = this.solidMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const theta = warpExpansionField(x, z, 1.15, 2.8, beta);
      const y = Math.max(-1.25, Math.min(1.25, theta * 0.42));
      pos.setY(i, y);
      if (y < 0) {
        this.cTmp.copy(this.cFlat).lerp(this.cContract, Math.min(1, -y * 1.35));
      } else {
        this.cTmp.copy(this.cFlat).lerp(this.cExpand, Math.min(1, y * 1.35));
      }
      col.setXYZ(i, this.cTmp.r, this.cTmp.g, this.cTmp.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    if (Math.abs(beta) < 1) {
      (this.bubbleMat.uniforms.uColor.value as THREE.Color).setRGB(0.55, 1.25, 1.65);
    } else {
      (this.bubbleMat.uniforms.uColor.value as THREE.Color).setRGB(1.85, 0.72, 0.35);
    }
  }

  dispose(): void {
    this.solidMesh.geometry.dispose();
    (this.solidMesh.material as THREE.Material).dispose();
    (this.wireMesh.material as THREE.Material).dispose();
    disposeObjectTree(this.shipGroup);
  }
}

export class PocketUniverseScene {
  readonly group = new THREE.Group();
  private throatSolid: THREE.Mesh;
  private throatWire: THREE.Mesh;
  private wormholeOrb: THREE.Mesh;
  private wormholeMat: THREE.ShaderMaterial;
  private einsteinRing: THREE.Mesh;
  private pocketCore: THREE.Mesh;
  private matterStream: THREE.Points;
  private lastThroat = -1;
  private readonly rMax = 2.75;

  constructor(softParticleTex: THREE.Texture) {
    const geo = new THREE.BufferGeometry();
    this.throatSolid = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.55,
        metalness: 0.15,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.throatWire = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    this.group.add(this.throatSolid, this.throatWire);

    // Kip Thorne / Interstellar spherical gravitational-lens Wormhole Portal inside the throat
    this.wormholeMat = new THREE.ShaderMaterial({
      vertexShader: WORMHOLE_ORB_VERTEX,
      fragmentShader: WORMHOLE_ORB_FRAGMENT,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
    });
    this.wormholeOrb = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 24),
      this.wormholeMat,
    );
    this.group.add(this.wormholeOrb);

    this.einsteinRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.022, 12, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.65, 1.15, 0.48),
      }),
    );
    this.einsteinRing.rotation.x = Math.PI / 2;
    this.group.add(this.einsteinRing);

    this.pocketCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 32, 20),
      new THREE.MeshStandardMaterial({
        color: "#e3b469",
        emissive: "#b57422",
        emissiveIntensity: 0.95,
        roughness: 0.25,
        metalness: 0.12,
      }),
    );
    const coreHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 24, 16),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.4, 0.98, 0.45),
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      }),
    );
    this.pocketCore.add(coreHalo);
    this.group.add(this.pocketCore);

    const count = 240;
    const pts = new Float32Array(count * 3);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    this.matterStream = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(1.8, 1.38, 0.72),
        map: softParticleTex,
        size: 0.17,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.group.add(this.matterStream);
    this.rebuildThroat(0.55);
  }

  private rebuildThroat(b0: number): void {
    const radialSegs = 28;
    const angSegs = 52;
    const verts: number[] = [];
    const cols: number[] = [];
    const indices: number[] = [];

    const cUpper = new THREE.Color("#6ec4db");
    const cThroat = new THREE.Color("#d0eaf5");
    const cLower = new THREE.Color("#e3b469");
    const cTmp = new THREE.Color();

    const rings = radialSegs * 2 + 1;
    for (let ir = 0; ir < rings; ir++) {
      const signed = (ir - radialSegs) / radialSegs;
      const t = Math.abs(signed);
      const r = b0 + (this.rMax - b0) * t * t;
      const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);

      if (signed >= 0) {
        cTmp.copy(cThroat).lerp(cUpper, t);
      } else {
        cTmp.copy(cThroat).lerp(cLower, t);
      }

      for (let ia = 0; ia <= angSegs; ia++) {
        const a = (ia / angSegs) * Math.PI * 2;
        verts.push(Math.cos(a) * r, y, Math.sin(a) * r);
        cols.push(cTmp.r, cTmp.g, cTmp.b);
      }
    }
    const stride = angSegs + 1;
    for (let ir = 0; ir < rings - 1; ir++) {
      for (let ia = 0; ia < angSegs; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    this.throatSolid.geometry.dispose();
    this.throatSolid.geometry = geo;
    this.throatWire.geometry = geo;

    this.wormholeOrb.scale.setScalar(b0 * 0.9);
    this.einsteinRing.scale.setScalar(b0 * 1.02);

    const lowerZ = morrisThorneEmbeddingZ(this.rMax, b0);
    this.pocketCore.position.y = -Math.max(1.25, lowerZ * 0.78);
  }

  update(elapsed: number, throatRadius: number, withdrawnPct: number): void {
    if (Math.abs(throatRadius - this.lastThroat) > 0.01) {
      this.lastThroat = throatRadius;
      this.rebuildThroat(throatRadius);
    }
    this.wormholeMat.uniforms.uTime.value = elapsed;
    this.throatSolid.rotation.y = elapsed * 0.09;
    this.throatWire.rotation.y = elapsed * 0.09;
    const scale = 0.62 + (withdrawnPct / 45) * 0.65;
    this.pocketCore.scale.setScalar(scale);
    this.pocketCore.rotation.y = elapsed * 0.35;

    const attr = this.matterStream.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      const phase =
        (i / attr.count + elapsed * (0.075 + withdrawnPct * 0.0035)) % 1;
      const signed = 1 - phase * 2;
      const t = Math.abs(signed);
      const r = throatRadius + (2.55 - throatRadius) * t * t;
      const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, throatRadius);
      const angle = i * 2.39996 + elapsed * 0.55 + phase * 3.0;
      attr.setXYZ(i, Math.cos(angle) * r, y, Math.sin(angle) * r);
    }
    attr.needsUpdate = true;
  }

  dispose(): void {
    this.throatSolid.geometry.dispose();
    (this.throatSolid.material as THREE.Material).dispose();
    (this.throatWire.material as THREE.Material).dispose();
    this.wormholeOrb.geometry.dispose();
    this.wormholeMat.dispose();
    this.einsteinRing.geometry.dispose();
    (this.einsteinRing.material as THREE.Material).dispose();
    this.matterStream.geometry.dispose();
    (this.matterStream.material as THREE.Material).dispose();
    disposeObjectTree(this.pocketCore);
  }
}

export class RedemptionCCCScene {
  readonly group = new THREE.Group();
  private cyGroup = new THREE.Group();
  private cyMesh: THREE.Mesh;
  private cyLines: THREE.LineSegments;
  private aeonPivots: THREE.Group[] = [];
  private lastAlpha = -1;

  constructor() {
    this.cyMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        vertexShader: CALABI_YAU_VERTEX,
        fragmentShader: CALABI_YAU_FRAGMENT,
        vertexColors: true,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.cyLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: new THREE.Color(0.62, 1.15, 1.45),
        transparent: true,
        opacity: 0.52,
      }),
    );
    this.cyGroup.add(this.cyMesh, this.cyLines);
    this.group.add(this.cyGroup);

    const ringColors: [number, number, number][] = [
      [1.45, 0.98, 0.42],
      [0.48, 1.15, 1.4],
      [0.85, 0.72, 1.45],
      [1.45, 0.98, 0.42],
    ];
    for (let i = 0; i < 4; i++) {
      const radius = 1.65 + i * 0.44;
      const pivot = new THREE.Group();
      pivot.rotation.x = 0.28 + (i - 1.5) * 0.16;
      const hdrCol = new THREE.Color(...ringColors[i]);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius, 0.012, 10, 96),
        new THREE.MeshBasicMaterial({
          color: hdrCol,
          transparent: true,
          opacity: 0.34,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      pivot.add(ring);

      for (const side of [-1, 1]) {
        const bead = new THREE.Mesh(
          new THREE.SphereGeometry(0.06, 12, 10),
          new THREE.MeshBasicMaterial({ color: hdrCol }),
        );
        bead.position.set(side * radius, 0, 0);
        pivot.add(bead);
      }

      this.group.add(pivot);
      this.aeonPivots.push(pivot);
    }
    this.rebuildCalabiYau(0.55);
  }

  private rebuildCalabiYau(alpha: number): void {
    const n = 5;
    const uSteps = 12;
    const vSteps = 12;
    const surfVerts: number[] = [];
    const surfCols: number[] = [];
    const surfIndices: number[] = [];
    const lineVerts: number[] = [];

    const cA = new THREE.Color("#6ec4db");
    const cB = new THREE.Color("#e3b469");
    const cC = new THREE.Color("#9b8cf0");
    const cTmp = new THREE.Color();

    let baseVertex = 0;
    for (let k1 = 0; k1 < n; k1++) {
      for (let k2 = 0; k2 < 2; k2++) {
        const grid: [number, number, number][][] = [];
        for (let iu = 0; iu <= uSteps; iu++) {
          const row: [number, number, number][] = [];
          const u = -0.82 + (iu / uSteps) * 1.64;
          for (let iv = 0; iv <= vSteps; iv++) {
            const v = 0.05 + (iv / vSteps) * (Math.PI / 2 - 0.1);
            const pt = calabiYauQuinticPoint(u, v, k1, (k1 + k2) % n, alpha, n);
            const scaled: [number, number, number] = [
              pt[0] * 1.12,
              pt[1] * 1.12,
              pt[2] * 1.12,
            ];
            row.push(scaled);
            surfVerts.push(...scaled);
            const mixT = (iu / uSteps + iv / vSteps) * 0.5;
            cTmp.copy(k2 === 0 ? cA : cC).lerp(cB, mixT * 0.72);
            surfCols.push(cTmp.r, cTmp.g, cTmp.b);
          }
          grid.push(row);
        }

        const stride = vSteps + 1;
        for (let iu = 0; iu < uSteps; iu++) {
          for (let iv = 0; iv < vSteps; iv++) {
            const a = baseVertex + iu * stride + iv;
            const b = a + stride;
            surfIndices.push(a, b, a + 1, b, b + 1, a + 1);

            const p00 = grid[iu][iv];
            const p10 = grid[iu + 1][iv];
            const p01 = grid[iu][iv + 1];
            lineVerts.push(...p00, ...p10, ...p00, ...p01);
          }
        }
        for (let iv = 0; iv < vSteps; iv++) {
          lineVerts.push(...grid[uSteps][iv], ...grid[uSteps][iv + 1]);
        }
        for (let iu = 0; iu < uSteps; iu++) {
          lineVerts.push(...grid[iu][vSteps], ...grid[iu + 1][vSteps]);
        }

        baseVertex += (uSteps + 1) * (vSteps + 1);
      }
    }

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute("position", new THREE.Float32BufferAttribute(surfVerts, 3));
    sGeo.setAttribute("color", new THREE.Float32BufferAttribute(surfCols, 3));
    sGeo.setIndex(surfIndices);
    sGeo.computeVertexNormals();
    sGeo.computeBoundingSphere();
    this.cyMesh.geometry.dispose();
    this.cyMesh.geometry = sGeo;

    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute("position", new THREE.Float32BufferAttribute(lineVerts, 3));
    lGeo.computeBoundingSphere();
    this.cyLines.geometry.dispose();
    this.cyLines.geometry = lGeo;
  }

  update(elapsed: number, cccProgress: number, alpha: number): void {
    if (Math.abs(alpha - this.lastAlpha) > 0.02) {
      this.lastAlpha = alpha;
      this.rebuildCalabiYau(alpha);
    }
    this.cyGroup.rotation.y = elapsed * 0.22;
    this.cyGroup.rotation.x = Math.sin(elapsed * 0.16) * 0.22;

    const cyScale = Math.max(0.35, 1.12 - cccProgress * 0.65);
    this.cyGroup.scale.setScalar(cyScale);

    for (let i = 0; i < this.aeonPivots.length; i++) {
      const p = this.aeonPivots[i];
      p.rotation.y = elapsed * (0.18 + i * 0.06) * (i % 2 === 0 ? 1 : -1);
      const pulse =
        0.78 + cccProgress * 0.36 + Math.sin(elapsed * 1.4 + i) * 0.03;
      p.scale.setScalar(pulse);
    }
  }

  dispose(): void {
    disposeObjectTree(this.group);
  }
}
