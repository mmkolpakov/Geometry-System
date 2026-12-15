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
import { createGargantuaBlackHole, type GargantuaHandle } from "./blackHoleShader";
import { createEarthCloudsTexture } from "./proceduralTextures";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
  CALABI_YAU_FRAGMENT,
  CALABI_YAU_VERTEX,
  NUCLEAR_PASTA_FRAGMENT,
  NUCLEAR_PASTA_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
  WORMHOLE_ORB_FRAGMENT,
  WORMHOLE_ORB_VERTEX,
} from "./shaders";
import {
  buildCurvatureStarship,
  buildDoomsdayFleet,
} from "./spacecraftModels";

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
  private dropletGroup = new THREE.Group();
  private dropletMesh: THREE.Mesh;
  private dropletTail: THREE.Mesh;
  private jupiterLimb: THREE.Mesh;
  private fleetGroup: THREE.Group;
  private shipAnchors: THREE.Vector3[] = [];
  private attackWaypoints: THREE.Vector3[] = [];
  private interceptorMesh: THREE.InstancedMesh;
  private explosionMesh: THREE.InstancedMesh;
  private pastaMeshes: Record<NuclearPastaPhase, THREE.Group>;
  private pastaShaders: THREE.ShaderMaterial[] = [];
  private neutronGas: THREE.Points;
  private lastPhase: NuclearPastaPhase | "" = "";
  private tmpDropletPos = new THREE.Vector3();
  private tmpNextPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3(1, 0, 0);
  private tmpQuat = new THREE.Quaternion();
  private tmpAxisX = new THREE.Vector3(1, 0, 0);
  private tmpDummy = new THREE.Object3D();
  private battleDummy = new THREE.Object3D();

  constructor(
    envMap: THREE.Texture | null,
    softParticleTex: THREE.Texture,
    metalNormalTex: THREE.Texture | null = null,
  ) {
    const pts: THREE.Vector2[] = [];
    const segs = 72;
    for (let i = 0; i <= segs; i++) {
      const t = (i / segs) * Math.PI;
      const r =
        i === 0 || i === segs
          ? 0
          : Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.72) * 0.86;
      const y = -Math.cos(t) * 1.28 + 0.15;
      pts.push(new THREE.Vector2(r, y));
    }
    const dropGeo = new THREE.LatheGeometry(pts, 84);
    // Point sharp tail aft (-X) and rounded mirror nose forward (+X)
    dropGeo.rotateZ(-Math.PI / 2);
    dropGeo.scale(0.54, 0.54, 0.54);
    const dropMat = new THREE.MeshStandardMaterial({
      color: "#f2f7ff",
      metalness: 1.0,
      roughness: 0.018,
      envMap,
      envMapIntensity: 2.15,
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, dropMat);

    // Subtle plasma drive halo trailing the sharp tail during maneuvers
    this.dropletTail = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 1.05, 16, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: WAVE_SHELL_VERTEX,
        fragmentShader: WAVE_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(0.55, 1.35, 1.95) },
          uOpacity: { value: 0.58 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.dropletTail.rotation.z = Math.PI / 2;
    this.dropletTail.position.x = -1.05;
    this.dropletGroup.add(this.dropletMesh, this.dropletTail);
    this.exteriorGroup.add(this.dropletGroup);

    // Book II canon (Doomsday Battle near Jupiter's orbit): huge sunlit curved Jupiter limb in deep background
    const loader = new THREE.TextureLoader();
    const jupTex = loader.load("./textures/jupiter.jpg");
    jupTex.colorSpace = THREE.SRGBColorSpace;
    this.jupiterLimb = new THREE.Mesh(
      new THREE.SphereGeometry(9.6, 56, 36),
      new THREE.MeshStandardMaterial({
        map: jupTex,
        roughness: 0.84,
        metalness: 0.02,
      }),
    );
    this.jupiterLimb.position.set(5.4, -7.8, -13.2);
    this.jupiterLimb.rotation.z = 0.22;
    this.jupiterLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(9.88, 48, 32),
        new THREE.ShaderMaterial({
          vertexShader: ATMOSPHERE_RIM_VERTEX,
          fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color(0.88, 0.72, 0.52) },
            uIntensity: { value: 0.85 },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    this.exteriorGroup.add(this.jupiterLimb);

    // Industrial Stellar-Class Dreadnoughts + 180-ship rectangular wall fleet
    const builtFleet = buildDoomsdayFleet(metalNormalTex, envMap);
    this.fleetGroup = builtFleet.group;
    this.shipAnchors = builtFleet.shipAnchors;
    this.attackWaypoints = [
      new THREE.Vector3(-0.35, 0.1, 0.2),
      this.shipAnchors[1]?.clone() ?? new THREE.Vector3(-1.15, -0.58, -4.45),
      this.shipAnchors[0]?.clone() ?? new THREE.Vector3(1.75, 0.62, -3.55),
      this.shipAnchors[5]?.clone() ?? new THREE.Vector3(2.2, 0.9, -6.0),
      this.shipAnchors[10]?.clone() ?? new THREE.Vector3(-0.6, 0.5, -6.0),
      this.shipAnchors[18]?.clone() ?? new THREE.Vector3(1.1, -0.3, -6.2),
    ];
    this.exteriorGroup.add(this.fleetGroup);

    // Synchronized interceptor missiles launching from live ships & homing directly onto the Droplet
    const mGeo = new THREE.CylinderGeometry(0.012, 0.018, 0.24, 6);
    mGeo.rotateZ(-Math.PI / 2);
    this.interceptorMesh = new THREE.InstancedMesh(
      mGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 0.92, 0.44) }),
      24,
    );
    this.interceptorMesh.frustumCulled = false;
    this.exteriorGroup.add(this.interceptorMesh);

    // Synchronized secondary hull detonation fireballs triggered at exact Droplet piercing moments
    this.explosionMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.32, 2),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.85, 0.88, 0.32),
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      6,
    );
    this.explosionMesh.frustumCulled = false;
    this.exteriorGroup.add(this.explosionMesh);

    const sunRim = new THREE.DirectionalLight("#fff1d6", 2.6);
    sunRim.position.set(-6, 5, 4);
    const fillRim = new THREE.PointLight("#86d0eb", 3.2, 22);
    fillRim.position.set(4.5, -2.2, 3.8);
    this.exteriorGroup.add(sunRim, fillRim);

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
    battleActive = true,
  ): void {
    this.exteriorGroup.visible = view === "exterior";
    this.pastaGroup.visible = view === "pasta";
    for (const sm of this.pastaShaders) {
      sm.uniforms.uTime.value = elapsed;
    }

    if (view === "exterior") {
      this.jupiterLimb.rotation.y += dt * 0.015;
      if (battleActive && this.attackWaypoints.length >= 2) {
        // Sharp piecewise-linear Doomsday piercing trajectory across the Solar Fleet
        const n = this.attackWaypoints.length;
        const cycle = (elapsed * 0.68) % n;
        const segIdx = Math.floor(cycle);
        const segFrac = cycle - segIdx;
        const a = this.attackWaypoints[segIdx];
        const b = this.attackWaypoints[(segIdx + 1) % n];

        this.tmpDropletPos.copy(a).lerp(b, segFrac);
        this.dropletGroup.position.copy(this.tmpDropletPos);
        this.tmpNextPos.copy(b).sub(a);
        if (this.tmpNextPos.lengthSq() > 1e-6) {
          this.tmpDir.copy(this.tmpNextPos).normalize();
          this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpDir);
          this.dropletGroup.quaternion.copy(this.tmpQuat);
        }
        this.dropletTail.visible = true;

        // 24 Interceptors launching from fleet ships and dynamically homing onto the Droplet's live position
        this.interceptorMesh.visible = true;
        const anchLen = Math.max(1, this.shipAnchors.length);
        for (let i = 0; i < 24; i++) {
          const origin = this.shipAnchors[(i * 3) % anchLen];
          const phase = (elapsed * 0.95 + i * 0.13) % 1;
          this.tmpDummy.position.copy(origin).lerp(this.tmpDropletPos, phase);
          this.tmpNextPos.copy(this.tmpDropletPos).sub(origin);
          if (this.tmpNextPos.lengthSq() > 1e-6) {
            this.tmpNextPos.normalize();
            this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpNextPos);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
          }
          const s = phase > 0.94 ? 0.01 : 0.92;
          this.tmpDummy.scale.setScalar(s);
          this.tmpDummy.updateMatrix();
          this.interceptorMesh.setMatrixAt(i, this.tmpDummy.matrix);
        }
        this.interceptorMesh.instanceMatrix.needsUpdate = true;

        // Synchronized hull detonations triggered exactly when the Droplet pierces each waypoint
        this.explosionMesh.visible = true;
        for (let k = 0; k < 6; k++) {
          const wp = this.attackWaypoints[k % n];
          const age = ((cycle - k) % n + n) % n;
          if (age < 1.15 && k > 0) {
            const p = age / 1.15;
            const radius = 0.25 + Math.sin(p * Math.PI) * 1.45;
            this.battleDummy.position.copy(wp);
            this.battleDummy.scale.setScalar(radius);
          } else {
            this.battleDummy.position.set(0, -999, 0);
            this.battleDummy.scale.setScalar(0.001);
          }
          this.battleDummy.updateMatrix();
          this.explosionMesh.setMatrixAt(k, this.battleDummy.matrix);
        }
        this.explosionMesh.instanceMatrix.needsUpdate = true;
      } else {
        this.dropletGroup.position.set(0, Math.sin(elapsed * 1.1) * 0.04, 0);
        this.dropletGroup.rotation.set(0, elapsed * 0.28, 0);
        this.dropletTail.visible = false;
        this.interceptorMesh.visible = false;
        this.explosionMesh.visible = false;
      }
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

  // Interstellar-style Kip-Thorne geodesic ray-marched Gargantua black hole
  private gargantuaHandle: GargantuaHandle;
  private gargantuaGroup = new THREE.Group();

  constructor(
    starMat: THREE.Material,
    coronaSprite: THREE.Sprite,
    softParticleTex: THREE.Texture,
  ) {
    this.starCorona = coronaSprite;
    this.starMesh = new THREE.Mesh(new THREE.SphereGeometry(0.84, 42, 26), starMat);
    this.starMesh.add(coronaSprite);
    this.group.add(this.starMesh);

    const starLight = new THREE.PointLight("#fff2d6", 3.8, 18, 0.35);
    this.group.add(starLight);

    // 3 real-textured planetary companions around the star (unbind along escape tangents when E_k >= U_sun)
    const loader = new THREE.TextureLoader();
    const pSpecs = [
      { radius: 1.24, size: 0.072, tex: "mars.jpg", speed: 1.35, phase: 0.4, hasRing: false, hasAtmo: false },
      { radius: 1.72, size: 0.095, tex: "earth.png", speed: 0.88, phase: 2.2, hasRing: false, hasAtmo: true },
      { radius: 2.22, size: 0.115, tex: "saturn.jpg", speed: 0.54, phase: 4.5, hasRing: true, hasAtmo: false },
    ];
    const cloudTex = createEarthCloudsTexture(4);
    for (const ps of pSpecs) {
      const tex = loader.load(`./textures/${ps.tex}`);
      tex.colorSpace = THREE.SRGBColorSpace;
      const pMesh = new THREE.Mesh(
        new THREE.SphereGeometry(ps.size, 24, 16),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.04 }),
      );
      if (ps.hasAtmo) {
        pMesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(ps.size * 1.035, 20, 14),
            new THREE.MeshStandardMaterial({ map: cloudTex, transparent: true, depthWrite: false }),
          ),
        );
        pMesh.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(ps.size * 1.12, 20, 14),
            new THREE.ShaderMaterial({
              vertexShader: ATMOSPHERE_RIM_VERTEX,
              fragmentShader: ATMOSPHERE_RIM_FRAGMENT,
              uniforms: {
                uColor: { value: new THREE.Color(0.35, 0.72, 1.35) },
                uIntensity: { value: 1.25 },
              },
              transparent: true,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          ),
        );
      }
      if (ps.hasRing) {
        const sRing = new THREE.Mesh(
          new THREE.RingGeometry(ps.size * 1.35, ps.size * 2.15, 42),
          new THREE.MeshBasicMaterial({
            color: "#d4ba8b",
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.58,
          }),
        );
        sRing.rotation.x = Math.PI / 2 - 0.42;
        pMesh.add(sRing);
      }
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
          opacity: 0.22,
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

    // Incoming HDR photoid + relativistic coronal shock & forward aberration wake cone (theta ~ 1/gamma)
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

    // Gargantua geodesic ray-marched Schwarzschild black hole offset cleanly right so rings never intersect it
    this.gargantuaHandle = createGargantuaBlackHole(2.55);
    this.gargantuaGroup.add(this.gargantuaHandle.mesh);
    this.gargantuaGroup.position.set(2.95, 0.15, -0.75);
    this.gargantuaGroup.rotation.z = -0.14;
    this.gargantuaGroup.scale.setScalar(0.84);
    this.group.add(this.gargantuaGroup);

    // Twin-clock dials centered cleanly around the star inside Gargantua offset
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.92, 0.01, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#e3b469",
        transparent: true,
        opacity: 0.3,
      }),
    );
    outerRing.rotation.x = Math.PI / 2;
    this.group.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.009, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.36,
      }),
    );
    innerRing.rotation.x = Math.PI / 2;
    this.group.add(innerRing);

    const tickPts: number[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tickPts.push(
        Math.cos(a) * 1.82,
        0,
        Math.sin(a) * 1.82,
        Math.cos(a) * 2.02,
        0,
        Math.sin(a) * 2.02,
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
          opacity: 0.28,
        }),
      ),
    );

    const outerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.078, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.05, 0.52) }),
    );
    outerHand.position.set(1.92, 0, 0);
    this.clockOuterPivot.add(outerHand);

    const innerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.58, 1.18, 1.42) }),
    );
    innerHand.position.set(1.48, 0, 0);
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
      this.gargantuaHandle.material.uniforms.uTime.value = elapsed;
      this.gargantuaHandle.material.uniforms.uBetaMax.value = 0.35 + dilationRsRatio * 0.55;
      this.gargantuaHandle.material.uniforms.uOpacity.value = Math.min(
        0.98,
        0.55 + dilationRsRatio * 0.55,
      );
      this.gargantuaGroup.scale.setScalar(0.58 + dilationRsRatio * 0.42);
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
  private fieldRingsMat: THREE.MeshBasicMaterial[] = [];
  private drivePlumeMat: THREE.ShaderMaterial;
  private lastKey = "";
  private cContract = new THREE.Color("#6ec4db");
  private cFlat = new THREE.Color("#1f2f47");
  private cExpand = new THREE.Color("#e3b469");
  private cTmp = new THREE.Color();

  constructor(
    metalNormalTex: THREE.Texture | null = null,
    envMap: THREE.Texture | null = null,
  ) {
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

    // Hard-sci-fi multi-module CAD curvature vessel with pylon-mounted superconducting coils
    const built = buildCurvatureStarship(metalNormalTex, envMap);
    this.fieldRingsMat = built.coilMaterials;
    this.drivePlumeMat = built.plumeMaterial;
    this.shipGroup.add(built.ship);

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
        opacity: 0.42,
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
      (this.drivePlumeMat.uniforms.uColor.value as THREE.Color).setRGB(0.55, 1.25, 1.75);
      for (const m of this.fieldRingsMat) m.color.setRGB(0.58, 1.18, 1.48);
    } else {
      (this.bubbleMat.uniforms.uColor.value as THREE.Color).setRGB(1.65, 0.72, 0.35);
      (this.drivePlumeMat.uniforms.uColor.value as THREE.Color).setRGB(1.65, 0.72, 0.32);
      for (const m of this.fieldRingsMat) m.color.setRGB(1.55, 0.68, 0.32);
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
        opacity: 0.22,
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
    const uSteps = 18;
    const vSteps = 18;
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
