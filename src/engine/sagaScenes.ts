/**
 * High-detail modular 3D scientific scenes for Kontur v3.2 (Acts 04, 06, 07-Warp, 09, 10):
 *  - DropletQCDScene: Mirror-chrome Droplet + distant fleet scale silhouettes + organic/perforated QCD Nuclear Pasta
 *  - PhotoidTimeScene: Relativistic photoid + tidal debris + Gargantua Doppler disk + smooth Einstein halo
 *  - WarpMetricOverlay: Shaded metric grid + sculpted multi-part starship + dual metric containment rings
 *  - PocketUniverseScene: Morris-Thorne funnel + Einstein Wormhole Orb + miniature spiral-galaxy core in Pocket 647
 *  - RedemptionCCCScene: Iridescent Calabi-Yau quintic + fine Penrose CCC aeon phase rings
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
  EINSTEIN_HALO_FRAGMENT,
  EINSTEIN_HALO_VERTEX,
  GARGANTUA_DISK_FRAGMENT,
  GARGANTUA_DISK_VERTEX,
  NUCLEAR_PASTA_FRAGMENT,
  NUCLEAR_PASTA_VERTEX,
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
  private fleetMesh: THREE.InstancedMesh;
  private pastaMeshes: Record<NuclearPastaPhase, THREE.Group>;
  private pastaShaders: THREE.ShaderMaterial[] = [];
  private neutronGas: THREE.Points;
  private lastPhase: NuclearPastaPhase | "" = "";

  constructor(envMap: THREE.Texture | null, softParticleTex: THREE.Texture) {
    const pts: THREE.Vector2[] = [];
    const segs = 64;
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
      new THREE.TorusGeometry(1.62, 0.008, 12, 96),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.42, 0.95, 1.25),
        transparent: true,
        opacity: 0.32,
      }),
    );
    halo.rotation.y = Math.PI / 2;
    this.exteriorGroup.add(halo);

    // Distant Doomsday-Battle Earth fleet silhouettes framed in the upper-right background for scale
    const hullGeo = new THREE.ConeGeometry(0.036, 0.28, 6);
    hullGeo.rotateZ(Math.PI / 2);
    const hullMat = new THREE.MeshBasicMaterial({
      color: "#8ea8c7",
      transparent: true,
      opacity: 0.85,
    });
    this.fleetMesh = new THREE.InstancedMesh(hullGeo, hullMat, 36);
    const driveGeo = new THREE.SphereGeometry(0.022, 6, 6);
    const driveMat = new THREE.MeshBasicMaterial({
      color: "#f4c57a",
      transparent: true,
      opacity: 0.9,
    });
    const fleetDrives = new THREE.InstancedMesh(driveGeo, driveMat, 36);
    const dummy = new THREE.Object3D();
    const driveDummy = new THREE.Object3D();
    for (let i = 0; i < 36; i++) {
      const row = Math.floor(i / 6);
      const col = i % 6;
      const sx = 0.25 + col * 0.44 + (row % 2) * 0.14;
      const sy = -0.55 + row * 0.34;
      const sz = -5.4 - ((col + row) % 3) * 0.55;
      const sc = 0.85 + (i % 4) * 0.15;
      dummy.position.set(sx, sy, sz);
      dummy.rotation.set(0, -0.35, 0.08);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      this.fleetMesh.setMatrixAt(i, dummy.matrix);

      // Warm stern drive glow behind each warship hull
      driveDummy.position.set(sx - 0.15 * sc, sy - 0.01 * sc, sz - 0.05 * sc);
      driveDummy.scale.setScalar(sc);
      driveDummy.updateMatrix();
      fleetDrives.setMatrixAt(i, driveDummy.matrix);
    }
    this.fleetMesh.instanceMatrix.needsUpdate = true;
    fleetDrives.instanceMatrix.needsUpdate = true;
    this.exteriorGroup.add(this.fleetMesh, fleetDrives);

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

    // Background degenerate free-neutron gas cloud inside the 2.8 fm³ nuclear cell
    const gasCount = 320;
    const gasPos = new Float32Array(gasCount * 3);
    for (let i = 0; i < gasCount; i++) {
      const u = (((i * 2654435761) >>> 0) / 4294967296 - 0.5) * 2.5;
      const v = (((i * 2246822519) >>> 0) / 4294967296 - 0.5) * 2.5;
      const w = (((i * 3266489917) >>> 0) / 4294967296 - 0.5) * 2.5;
      gasPos[3 * i] = u;
      gasPos[3 * i + 1] = v;
      gasPos[3 * i + 2] = w;
    }
    const gasGeo = new THREE.BufferGeometry();
    gasGeo.setAttribute("position", new THREE.BufferAttribute(gasPos, 3));
    this.neutronGas = new THREE.Points(
      gasGeo,
      new THREE.PointsMaterial({
        color: "#7ec6e6",
        map: softParticleTex,
        size: 0.14,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.pastaGroup.add(this.neutronGas);

    const boxEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.8, 2.8, 2.8)),
      new THREE.LineBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.28,
      }),
    );
    this.pastaGroup.add(boxEdges);

    this.group.add(this.exteriorGroup, this.pastaGroup);
  }

  private createPastaShader(coreHex: string, edgeHex: string): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      vertexShader: NUCLEAR_PASTA_VERTEX,
      fragmentShader: NUCLEAR_PASTA_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(coreHex) },
        uEdgeColor: { value: new THREE.Color(edgeHex) },
        uTime: { value: 0 },
      },
    });
    this.pastaShaders.push(mat);
    return mat;
  }

  private buildGnocchi(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(0.24, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const warp = 1 + 0.08 * Math.sin(x * 16 + y * 11) * Math.cos(z * 14);
      pos.setXYZ(i, x * warp, y * warp, z * warp);
    }
    geo.computeVertexNormals();

    const mat = this.createPastaShader("#d69a4b", "#ffd79c");
    const inst = new THREE.InstancedMesh(geo, mat, 27);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const x of [-0.84, 0, 0.84]) {
      for (const y of [-0.84, 0, 0.84]) {
        for (const z of [-0.84, 0, 0.84]) {
          dummy.position.set(
            x + Math.sin(idx * 2.1) * 0.06,
            y + Math.cos(idx * 1.7) * 0.06,
            z + Math.sin(idx * 3.3) * 0.06,
          );
          dummy.rotation.set(idx * 0.5, idx * 0.8, 0);
          dummy.scale.set(1.0 + (idx % 3) * 0.06, 0.94 + ((idx + 1) % 3) * 0.06, 1.0);
          dummy.updateMatrix();
          inst.setMatrixAt(idx++, dummy.matrix);
        }
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
    return g;
  }

  private buildSpaghetti(): THREE.Group {
    const g = new THREE.Group();
    const mat = this.createPastaShader("#c87c45", "#f6bd7c");
    for (const x of [-0.82, 0, 0.82]) {
      for (const z of [-0.82, 0, 0.82]) {
        const pts: THREE.Vector3[] = [];
        const phase = x * 1.9 + z * 2.7;
        for (let k = 0; k <= 12; k++) {
          const y = -1.28 + (k / 12) * 2.56;
          pts.push(
            new THREE.Vector3(
              x + Math.sin(y * 2.3 + phase) * 0.09,
              y,
              z + Math.cos(y * 2.1 - phase) * 0.09,
            ),
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const geo = new THREE.TubeGeometry(curve, 24, 0.175, 14, false);
        g.add(new THREE.Mesh(geo, mat));
      }
    }
    return g;
  }

  private buildLasagna(): THREE.Group {
    const g = new THREE.Group();
    const mat = this.createPastaShader("#4695b8", "#9ce3f7");
    for (let idx = 0; idx < 4; idx++) {
      const yBase = [-0.95, -0.32, 0.32, 0.95][idx];
      const geo = new THREE.BoxGeometry(2.55, 0.16, 2.55, 18, 2, 18);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const undulate = Math.sin(x * 2.4 + idx) * Math.cos(z * 2.2 - idx) * 0.055;
        pos.setY(i, y + undulate);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.position.y = yBase;
      g.add(m);
    }
    return g;
  }

  private buildAntiLasagna(): THREE.Group {
    // Genuinely perforated neutron slabs pierced by circular proton-poor tunnels
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    const half = 1.24;
    shape.moveTo(-half, -half);
    shape.lineTo(half, -half);
    shape.lineTo(half, half);
    shape.lineTo(-half, half);
    shape.closePath();

    for (const hx of [-0.56, 0.56]) {
      for (const hy of [-0.56, 0.56]) {
        const hole = new THREE.Path();
        hole.absarc(hx, hy, 0.31, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }

    const slabGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 16,
    });
    slabGeo.rotateX(Math.PI / 2);
    slabGeo.translate(0, 0.08, 0);

    const mat = this.createPastaShader("#5b84c7", "#a5c8ff");
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(slabGeo, mat);
      m.position.y = [-0.74, 0, 0.74][i];
      m.rotation.y = i * 0.22;
      g.add(m);
    }
    return g;
  }

  private buildUniformCore(): THREE.Group {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.BoxGeometry(2.44, 2.44, 2.44),
      new THREE.MeshStandardMaterial({
        color: "#6ea4e0",
        emissive: "#234a82",
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        roughness: 0.18,
      }),
    );
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.95, 3),
      this.createPastaShader("#8ec0f7", "#d8ecff"),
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
    for (const sm of this.pastaShaders) {
      sm.uniforms.uTime.value = elapsed;
    }

    if (view === "exterior") {
      this.dropletMesh.rotation.y += dt * 0.32;
      this.dropletMesh.position.y = Math.sin(elapsed * 1.35) * 0.06;
    } else {
      const st = evaluateNuclearPasta(logDensity);
      if (st.phase !== this.lastPhase) {
        for (const [k, g] of Object.entries(this.pastaMeshes)) {
          g.visible = k === st.phase;
        }
        this.lastPhase = st.phase;
      }
      this.pastaGroup.rotation.y += dt * 0.2;
      this.pastaGroup.rotation.x = 0.22;
      this.neutronGas.rotation.y = -elapsed * 0.12;
    }
  }

  dispose(): void {
    disposeObjectTree(this.group);
  }
}

export class PhotoidTimeScene {
  readonly group = new THREE.Group();
  private starMesh: THREE.Mesh;
  private starCorona: THREE.Sprite;
  private photoidGroup = new THREE.Group();
  private wakeCone: THREE.Mesh;
  private shockShell: THREE.Mesh;
  private debrisStream: THREE.Points;
  private ejectaMesh: THREE.InstancedMesh;
  private ejectaDummy = new THREE.Object3D();
  private ejectaDirs: THREE.Vector3[] = [];
  private systemPlanets: {
    mesh: THREE.Mesh;
    orbit: THREE.Line;
    radius: number;
    speed: number;
    phase: number;
  }[] = [];
  private clockOuterPivot = new THREE.Group();
  private clockInnerPivot = new THREE.Group();

  // Interstellar-style Gargantua black-hole accretion disk & smooth Einstein halo
  private gargantuaGroup = new THREE.Group();
  private diskMat: THREE.ShaderMaterial;
  private haloMat: THREE.ShaderMaterial;
  private eventHorizon: THREE.Mesh;

  constructor(
    starMat: THREE.Material,
    coronaSprite: THREE.Sprite,
    softParticleTex: THREE.Texture,
  ) {
    this.starCorona = coronaSprite;
    this.starMesh = new THREE.Mesh(new THREE.SphereGeometry(0.84, 40, 24), starMat);
    this.starMesh.add(coronaSprite);
    this.group.add(this.starMesh);

    // 3 planetary companions in circular orbits around the star (visually unbind along escape tangents when E_k >= U_sun!)
    const pSpecs = [
      { radius: 1.32, size: 0.068, color: "#c29268", speed: 1.35, phase: 0.4 },
      { radius: 1.98, size: 0.088, color: "#589cd6", speed: 0.88, phase: 2.3 },
      { radius: 2.72, size: 0.11, color: "#dbb479", speed: 0.54, phase: 4.5 },
    ];
    for (const ps of pSpecs) {
      const pMesh = new THREE.Mesh(
        new THREE.SphereGeometry(ps.size, 18, 12),
        new THREE.MeshStandardMaterial({ color: ps.color, roughness: 0.72 }),
      );
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * ps.radius, 0, Math.sin(a) * ps.radius));
      }
      const pOrbit = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({
          color: "#8ca4c8",
          transparent: true,
          opacity: 0.24,
        }),
      );
      this.group.add(pMesh, pOrbit);
      this.systemPlanets.push({
        mesh: pMesh,
        orbit: pOrbit,
        radius: ps.radius,
        speed: ps.speed,
        phase: ps.phase,
      });
    }

    // 48-shard plasma ejecta cloud expanding radially when E_k >= U_sun unbinds the star
    const ejCount = 48;
    for (let i = 0; i < ejCount; i++) {
      const u = ((i * 2654435761) >>> 0) / 4294967296;
      const v = ((i * 2246822519) >>> 0) / 4294967296;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      this.ejectaDirs.push(
        new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) + 0.35,
          Math.cos(phi) * 0.55,
          Math.sin(phi) * Math.sin(theta),
        ).normalize(),
      );
    }
    this.ejectaMesh = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.065, 0),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.45, 0.76, 0.28),
        transparent: true,
        opacity: 0.88,
      }),
      ejCount,
    );
    this.ejectaMesh.visible = false;
    this.group.add(this.ejectaMesh);

    this.shockShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(1.4, 0.72, 0.3) },
          uOpacity: { value: 0.22 },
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
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.9, 2.4) }),
    );
    this.wakeCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 2.6, 32, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.55, 1.25, 1.65) },
          uOpacity: { value: 0.58 },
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

    // Ejecta debris trail swept downstream after impact
    const debCount = 120;
    const debPos = new Float32Array(debCount * 3);
    const debGeo = new THREE.BufferGeometry();
    debGeo.setAttribute("position", new THREE.BufferAttribute(debPos, 3));
    this.debrisStream = new THREE.Points(
      debGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(1.35, 0.82, 0.42),
        map: softParticleTex,
        size: 0.14,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.group.add(this.debrisStream);

    // Gargantua relativistic black hole companion / Schwarzschild time-dilation horizon
    this.eventHorizon = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 32, 24),
      new THREE.MeshBasicMaterial({ color: "#000000" }),
    );

    const diskGeo = new THREE.PlaneGeometry(5.2, 5.2, 1, 1);
    diskGeo.rotateX(-Math.PI / 2);
    this.diskMat = new THREE.ShaderMaterial({
      vertexShader: GARGANTUA_DISK_VERTEX,
      fragmentShader: GARGANTUA_DISK_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uBetaMax: { value: 0.58 },
        uOpacity: { value: 0.92 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const diskMesh = new THREE.Mesh(diskGeo, this.diskMat);
    diskMesh.rotation.x = 0.14;

    // Smooth analytic gravitationally lensed photon halo (replaces segmented half-tori!)
    this.haloMat = new THREE.ShaderMaterial({
      vertexShader: EINSTEIN_HALO_VERTEX,
      fragmentShader: EINSTEIN_HALO_FRAGMENT,
      uniforms: { uOpacity: { value: 0.72 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const einsteinHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(2.05, 2.05, 1, 1),
      this.haloMat,
    );
    einsteinHalo.rotation.y = -0.25;

    this.gargantuaGroup.add(this.eventHorizon, diskMesh, einsteinHalo);
    this.gargantuaGroup.position.set(2.15, -0.15, 0.75);
    this.gargantuaGroup.scale.setScalar(0.78);
    this.group.add(this.gargantuaGroup);

    // Twin-clock dials around the scene
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.012, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#e3b469",
        transparent: true,
        opacity: 0.34,
      }),
    );
    outerRing.rotation.x = Math.PI / 2;
    this.group.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.011, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.4,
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
          opacity: 0.32,
        }),
      ),
    );

    const outerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.082, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.12, 0.56) }),
    );
    outerHand.position.set(2.35, 0, 0);
    this.clockOuterPivot.add(outerHand);

    const innerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.074, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 1.25, 1.48) }),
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
    const cycle = (elapsed / 4.8) % 1;
    const approachFrac = Math.min(1, cycle / 0.62);
    const xPos = -5.2 + approachFrac * 5.2;
    this.photoidGroup.visible = cycle < 0.64;
    this.photoidGroup.position.set(xPos, 0, 0);

    const beamWidth = Math.max(
      0.14,
      1.15 / Math.pow(Math.log10(metrics.gamma + 1) + 1, 0.85),
    );
    this.wakeCone.scale.set(beamWidth, 1, beamWidth);

    // Smooth bell-curve shock shell (zero strobing flash!)
    const postCycle = (cycle - 0.58) / 0.4;
    const strength = Math.min(
      1,
      Math.log10(metrics.ratioToSunBinding * 100 + 1) / 3,
    );
    this.shockShell.visible = postCycle > 0 && postCycle < 1 && strength > 0.12;
    if (this.shockShell.visible) {
      const expand = 0.85 + postCycle * (1.1 + strength * 0.9);
      this.shockShell.scale.setScalar(expand);
      const sm = this.shockShell.material as THREE.ShaderMaterial;
      (sm.uniforms.uColor.value as THREE.Color).setRGB(
        metrics.canUnbindSun ? 1.55 : 1.15,
        metrics.canUnbindSun ? 0.65 : 0.88,
        0.28,
      );
      sm.uniforms.uOpacity.value = Math.sin(postCycle * Math.PI) * 0.24;
    }

    // Visual stellar disruption & tangential planetary system unbinding when E_k >= U_sun
    const unboundPhase =
      metrics.canUnbindSun && postCycle > 0
        ? THREE.MathUtils.smoothstep(postCycle, 0.0, 0.82) *
          (1 - THREE.MathUtils.smoothstep(postCycle, 0.82, 1.0))
        : 0;
    this.starMesh.scale.setScalar(1 + unboundPhase * 0.42);
    (this.starCorona.material as THREE.SpriteMaterial).opacity =
      0.56 * (1 - unboundPhase * 0.55);

    this.ejectaMesh.visible = unboundPhase > 0.02;
    if (this.ejectaMesh.visible) {
      const d = this.ejectaDummy;
      for (let i = 0; i < this.ejectaDirs.length; i++) {
        const dir = this.ejectaDirs[i];
        const dist = 0.72 + unboundPhase * (1.65 + (i % 7) * 0.35);
        d.position.set(dir.x * dist, dir.y * dist, dir.z * dist);
        d.rotation.set(elapsed + i, elapsed * 0.7 + i, 0);
        d.scale.setScalar(Math.max(0.15, 1 - unboundPhase * 0.65));
        d.updateMatrix();
        this.ejectaMesh.setMatrixAt(i, d.matrix);
      }
      this.ejectaMesh.instanceMatrix.needsUpdate = true;
      (this.ejectaMesh.material as THREE.MeshBasicMaterial).opacity =
        0.9 * (1 - unboundPhase * 0.4);
    }

    for (let i = 0; i < this.systemPlanets.length; i++) {
      const sp = this.systemPlanets[i];
      const ang = elapsed * sp.speed + sp.phase;
      const ox = Math.cos(ang) * sp.radius;
      const oz = Math.sin(ang) * sp.radius;
      // Tangent unit vector (-sin, cos)
      const tx = -Math.sin(ang);
      const tz = Math.cos(ang);
      const escapeDist = unboundPhase * (1.55 + i * 0.65);
      sp.mesh.position.set(ox + tx * escapeDist, 0, oz + tz * escapeDist);
      (sp.orbit.material as THREE.LineBasicMaterial).opacity =
        0.24 * (1 - unboundPhase * 0.85);
    }

    // Subtle tidal debris stream around stellar equator
    const debAttr = this.debrisStream.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    for (let i = 0; i < debAttr.count; i++) {
      const ph = (i / debAttr.count + elapsed * 0.18) % 1;
      const a = ph * Math.PI * 2 + i * 0.31;
      const rad = 1.05 + ((i * 7) % 19) * 0.08 + Math.sin(ph * Math.PI) * 0.25;
      debAttr.setXYZ(
        i,
        Math.cos(a) * rad,
        Math.sin(i * 1.3 + elapsed * 0.6) * 0.14,
        Math.sin(a) * rad,
      );
    }
    debAttr.needsUpdate = true;

    this.gargantuaGroup.visible = dilationRsRatio > 0.02;
    if (this.gargantuaGroup.visible) {
      this.diskMat.uniforms.uTime.value = elapsed;
      this.diskMat.uniforms.uBetaMax.value = 0.35 + dilationRsRatio * 0.55;
      this.diskMat.uniforms.uOpacity.value = Math.min(
        0.92,
        0.35 + dilationRsRatio * 0.78,
      );
      this.haloMat.uniforms.uOpacity.value = Math.min(
        0.82,
        0.35 + dilationRsRatio * 0.6,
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
  private fieldRingsMat: THREE.MeshBasicMaterial;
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
        opacity: 0.3,
        depthWrite: false,
      }),
    );
    this.group.add(this.solidMesh, this.wireMesh);

    // Sculpted multi-part starship: Lathe fuselage + swept radiator fins + dual warp field rings + ion glow
    const hullPts = [
      new THREE.Vector2(0.001, -0.42),
      new THREE.Vector2(0.072, -0.35),
      new THREE.Vector2(0.095, -0.1),
      new THREE.Vector2(0.068, 0.2),
      new THREE.Vector2(0.001, 0.48),
    ];
    const fuselageGeo = new THREE.LatheGeometry(hullPts, 20);
    fuselageGeo.rotateZ(-Math.PI / 2);
    const hullMat = new THREE.MeshStandardMaterial({
      color: "#dfe7f2",
      metalness: 0.82,
      roughness: 0.22,
    });
    const fuselage = new THREE.Mesh(fuselageGeo, hullMat);

    const finGeo = new THREE.BoxGeometry(0.24, 0.012, 0.46);
    const fin = new THREE.Mesh(
      finGeo,
      new THREE.MeshStandardMaterial({
        color: "#6b7d94",
        metalness: 0.72,
        roughness: 0.34,
      }),
    );
    fin.position.x = -0.16;

    this.fieldRingsMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.58, 1.18, 1.48),
      transparent: true,
      opacity: 0.82,
    });
    for (const rx of [-0.14, 0.12]) {
      const fRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.22, 0.014, 12, 48),
        this.fieldRingsMat,
      );
      fRing.rotation.y = Math.PI / 2;
      fRing.position.x = rx;
      this.shipGroup.add(fRing);
    }

    const thruster = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.18, 16),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.65, 1.3, 1.75),
        transparent: true,
        opacity: 0.72,
      }),
    );
    thruster.rotation.z = -Math.PI / 2;
    thruster.position.x = -0.49;

    this.shipGroup.add(fuselage, fin, thruster);

    this.bubbleMat = new THREE.ShaderMaterial({
      vertexShader: WAVE_SHELL_VERTEX,
      fragmentShader: WAVE_SHELL_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(0.55, 1.25, 1.65) },
        uOpacity: { value: 0.44 },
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
      new THREE.TorusGeometry(1.15, 0.011, 10, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.55, 1.15, 1.48),
        transparent: true,
        opacity: 0.45,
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
      this.fieldRingsMat.color.setRGB(0.58, 1.18, 1.48);
    } else {
      (this.bubbleMat.uniforms.uColor.value as THREE.Color).setRGB(1.65, 0.72, 0.35);
      this.fieldRingsMat.color.setRGB(1.55, 0.68, 0.32);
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
  private pocketCoreGroup = new THREE.Group();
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
        opacity: 0.26,
        depthWrite: false,
      }),
    );
    this.group.add(this.throatSolid, this.throatWire);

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
      new THREE.TorusGeometry(1, 0.018, 12, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.45, 1.05, 0.48),
      }),
    );
    this.einsteinRing.rotation.x = Math.PI / 2;
    this.group.add(this.einsteinRing);

    // Sculpted Pocket Universe 647: miniature golden-cyan spiral star cluster inside crystal enclosure
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 24, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.55, 1.15, 0.58) }),
    );
    const armCount = 360;
    const armPos = new Float32Array(armCount * 3);
    const armCol = new Float32Array(armCount * 3);
    const cArmA = new THREE.Color("#f0c06d");
    const cArmB = new THREE.Color("#7ac8e3");
    const cMix = new THREE.Color();
    for (let i = 0; i < armCount; i++) {
      const arm = i % 2;
      const rad = 0.12 + Math.pow(i / armCount, 0.72) * 0.58;
      const theta = arm * Math.PI + rad * 5.2 + Math.sin(i * 1.7) * 0.25;
      armPos[3 * i] = Math.cos(theta) * rad;
      armPos[3 * i + 1] = Math.cos(i * 3.1) * 0.04 * (1 - rad);
      armPos[3 * i + 2] = Math.sin(theta) * rad;
      cMix.copy(cArmA).lerp(cArmB, Math.min(1, rad / 0.7));
      armCol[3 * i] = cMix.r;
      armCol[3 * i + 1] = cMix.g;
      armCol[3 * i + 2] = cMix.b;
    }
    const armGeo = new THREE.BufferGeometry();
    armGeo.setAttribute("position", new THREE.BufferAttribute(armPos, 3));
    armGeo.setAttribute("color", new THREE.BufferAttribute(armCol, 3));
    const spiralCluster = new THREE.Points(
      armGeo,
      new THREE.PointsMaterial({
        vertexColors: true,
        map: softParticleTex,
        size: 0.085,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.74, 2),
      new THREE.MeshStandardMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.12,
        wireframe: true,
        depthWrite: false,
      }),
    );
    this.pocketCoreGroup.add(bulb, spiralCluster, shell);
    this.group.add(this.pocketCoreGroup);

    const count = 240;
    const pts = new Float32Array(count * 3);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    this.matterStream = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(1.55, 1.18, 0.62),
        map: softParticleTex,
        size: 0.15,
        transparent: true,
        opacity: 0.88,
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
    this.pocketCoreGroup.position.y = -Math.max(1.25, lowerZ * 0.78);
  }

  update(elapsed: number, throatRadius: number, withdrawnPct: number): void {
    if (Math.abs(throatRadius - this.lastThroat) > 0.01) {
      this.lastThroat = throatRadius;
      this.rebuildThroat(throatRadius);
    }
    this.wormholeMat.uniforms.uTime.value = elapsed;
    this.throatSolid.rotation.y = elapsed * 0.09;
    this.throatWire.rotation.y = elapsed * 0.09;
    const scale = 0.65 + (withdrawnPct / 45) * 0.65;
    this.pocketCoreGroup.scale.setScalar(scale);
    this.pocketCoreGroup.rotation.y = elapsed * 0.35;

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
    disposeObjectTree(this.pocketCoreGroup);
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
        color: new THREE.Color(0.55, 0.98, 1.25),
        transparent: true,
        opacity: 0.45,
      }),
    );
    this.cyGroup.add(this.cyMesh, this.cyLines);
    this.group.add(this.cyGroup);

    const ringColors: [number, number, number][] = [
      [1.2, 0.85, 0.4],
      [0.45, 0.95, 1.18],
      [0.75, 0.65, 1.18],
      [1.2, 0.85, 0.4],
    ];
    for (let i = 0; i < 4; i++) {
      const radius = 1.65 + i * 0.44;
      const pivot = new THREE.Group();
      pivot.rotation.x = 0.28 + (i - 1.5) * 0.16;
      const hdrCol = new THREE.Color(...ringColors[i]);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(radius, 0.008, 10, 96),
        new THREE.MeshBasicMaterial({
          color: hdrCol,
          transparent: true,
          opacity: 0.28,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      pivot.add(ring);

      for (const side of [-1, 1]) {
        const bead = new THREE.Mesh(
          new THREE.SphereGeometry(0.042, 12, 10),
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
