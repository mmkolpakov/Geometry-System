/**
 * Act 04 — Strong-Interaction Droplet (with throttled live CubeCamera mirror reflections),
 * Industrial PBR Stellar-Class Dreadnought Fleet, Doomsday Interceptors, and QCD Nuclear Pasta.
 */

import * as THREE from "three";
import { hashIndex } from "../../domain/random";
import {
  evaluateNuclearPasta,
  type NuclearPastaPhase,
} from "../../domain/sagaPhysics";
import type { ObservatoryState } from "../../state/observatoryStore";
import { disposeObjectTree } from "../modelUtils";
import { PALETTE } from "../palette";
import {
  ATMOSPHERE_RIM_FRAGMENT,
  ATMOSPHERE_RIM_VERTEX,
  NUCLEAR_PASTA_FRAGMENT,
  NUCLEAR_PASTA_VERTEX,
  WAVE_SHELL_FRAGMENT,
  WAVE_SHELL_VERTEX,
} from "../shaders";
import { buildDoomsdayFleet } from "../spacecraftModels";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
} from "../types";

export class DropletQCDScene implements ISceneController {
  readonly actId = "droplet-qcd" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = {
    pos: [2.4, 1.8, 4.4],
    target: [0, 0, 0],
    fov: 44,
    near: 0.1,
    far: 1400,
    minDistance: 0.6,
    maxDistance: 85,
  };

  private exteriorGroup = new THREE.Group();
  private pastaGroup = new THREE.Group();
  private dropletGroup = new THREE.Group();
  private dropletMesh: THREE.Mesh;
  private dropletMat: THREE.MeshPhysicalMaterial;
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

  // Live dynamic reflection probe updated every 3rd exterior frame
  private cubeRenderTarget: THREE.WebGLCubeRenderTarget;
  private cubeCamera: THREE.CubeCamera;
  private frameCounter = 0;

  private tmpDropletPos = new THREE.Vector3();
  private tmpNextPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3(1, 0, 0);
  private tmpQuat = new THREE.Quaternion();
  private tmpAxisX = new THREE.Vector3(1, 0, 0);
  private tmpDummy = new THREE.Object3D();
  private battleDummy = new THREE.Object3D();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;

    this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(256, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType,
    });
    this.cubeCamera = new THREE.CubeCamera(0.15, 220, this.cubeRenderTarget);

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
    dropGeo.rotateZ(-Math.PI / 2);
    dropGeo.scale(0.54, 0.54, 0.54);

    this.dropletMat = new THREE.MeshPhysicalMaterial({
      color: "#f2f7ff",
      metalness: 1.0,
      roughness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.0,
      envMap: this.cubeRenderTarget.texture,
      envMapIntensity: 1.75,
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, this.dropletMat);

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

    const jupTex = assets.loadImageTexture("./textures/jupiter.jpg");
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

    const builtFleet = buildDoomsdayFleet(
      assets.metalNormalTex,
      assets.envMap,
      assets.hullPBR,
    );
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

    const mGeo = new THREE.CylinderGeometry(0.012, 0.018, 0.24, 6);
    mGeo.rotateZ(-Math.PI / 2);
    this.interceptorMesh = new THREE.InstancedMesh(
      mGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 0.92, 0.44) }),
      24,
    );
    this.interceptorMesh.frustumCulled = false;
    this.exteriorGroup.add(this.interceptorMesh);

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

    const gasCount = 320;
    const gasPos = new Float32Array(gasCount * 3);
    for (let i = 0; i < gasCount; i++) {
      gasPos[3 * i] = (hashIndex(i, 1) - 0.5) * 2.5;
      gasPos[3 * i + 1] = (hashIndex(i, 2) - 0.5) * 2.5;
      gasPos[3 * i + 2] = (hashIndex(i, 3) - 0.5) * 2.5;
    }
    const gasGeo = new THREE.BufferGeometry();
    gasGeo.setAttribute("position", new THREE.BufferAttribute(gasPos, 3));
    this.neutronGas = new THREE.Points(
      gasGeo,
      new THREE.PointsMaterial({
        color: "#7ec6e6",
        map: assets.coronaTex,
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
        color: PALETTE.cyan,
        transparent: true,
        opacity: 0.28,
      }),
    );
    this.pastaGroup.add(boxEdges);

    this.group.add(this.exteriorGroup, this.pastaGroup);
  }

  getEnvironment(): ActEnvironmentConfig {
    return {
      selfLit: false,
      ambientIntensity: 0.48,
      keyIntensity: 1.35,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.28,
      shadowMapEnabled: false,
      fog: null,
    };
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
          dummy.scale.set(1 + (idx % 3) * 0.06, 0.94 + ((idx + 1) % 3) * 0.06, 1);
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
        g.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.175, 14, false),
            mat,
          ),
        );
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
        pos.setY(i, y + Math.sin(x * 2.4 + idx) * Math.cos(z * 2.2 - idx) * 0.055);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.position.y = yBase;
      g.add(m);
    }
    return g;
  }

  private buildAntiLasagna(): THREE.Group {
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

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    if (state.dropletView === "exterior") {
      this.dropletMesh.visible = false;
      this.dropletTail.visible = false;
      this.cubeCamera.position.copy(this.dropletGroup.position);
      this.cubeCamera.update(ctx.renderer, ctx.scene);
      this.dropletMesh.visible = true;
    }
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
  ): void {
    const view = state.dropletView;
    const battleActive = state.dropletBattleActive;

    this.exteriorGroup.visible = view === "exterior";
    this.pastaGroup.visible = view === "pasta";
    for (const sm of this.pastaShaders) {
      sm.uniforms.uTime.value = elapsed;
    }

    if (view === "exterior") {
      this.jupiterLimb.rotation.y += dt * 0.015;
      if (battleActive && this.attackWaypoints.length >= 2) {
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

      // Throttled live reflection capture (every 3rd frame)
      this.frameCounter++;
      if (this.frameCounter % 3 === 1) {
        const wasTailVisible = this.dropletTail.visible;
        this.dropletMesh.visible = false;
        this.dropletTail.visible = false;
        this.cubeCamera.position.copy(this.dropletGroup.position);
        this.cubeCamera.update(ctx.renderer, ctx.scene);
        this.dropletMesh.visible = true;
        this.dropletTail.visible = wasTailVisible;
      }
    } else {
      const st = evaluateNuclearPasta(state.pastaLogDensity);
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

  dispose(ctx: EngineContext): void {
    this.cubeRenderTarget.dispose();
    disposeObjectTree(
      this.group,
      ctx.assets.protectedTextures,
      ctx.assets.protectedGeometries,
    );
  }
}
