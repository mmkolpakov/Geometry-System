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
import { PALETTE } from "../palette";
import {
  EARTH_CLOUDS_FRAGMENT,
  EARTH_CLOUDS_VERTEX,
  EARTH_SURFACE_FRAGMENT,
  EARTH_SURFACE_VERTEX,
  MACH_WAKE_FRAGMENT,
  MACH_WAKE_VERTEX,
  NUCLEAR_PASTA_FRAGMENT,
  NUCLEAR_PASTA_VERTEX,
  PLASMA_DETONATION_FRAGMENT,
  PLASMA_DETONATION_VERTEX,
  SHOCK_RING_FRAGMENT,
  SHOCK_RING_VERTEX,
  createAtmosphereRimMaterial,
} from "../shaders";
import { buildGWTransmitter } from "../orbitalModels";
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
    near: 0.05,
    far: 1400,
    minDistance: 0.22,
    maxDistance: 60,
  };

  private exteriorGroup = new THREE.Group();
  private pastaGroup = new THREE.Group();
  private swordholderGroup = new THREE.Group();
  private dropletGroup = new THREE.Group();
  private dropletMesh: THREE.Mesh;
  private dropletMat: THREE.MeshPhysicalMaterial;
  private dropletTail: THREE.Mesh;
  private jupiterLimb: THREE.Mesh;
  private fleetGroup: THREE.Group;
  private shipAnchors: THREE.Vector3[] = [];
  private attackWaypoints: THREE.Vector3[] = [];
  private attackCumDist: number[] = [];
  private attackTotalDist = 1;
  private swordWaypoints: THREE.Vector3[] = [];
  private swordCumDist: number[] = [];
  private swordTotalDist = 1;
  private gwArrays: THREE.Group[] = [];
  private gwBeams: THREE.Mesh[] = [];
  private interceptorMesh: THREE.InstancedMesh;
  private battleBeams: THREE.InstancedMesh;
  private battleBeamMat: THREE.MeshBasicMaterial;
  private tmpBeamMid = new THREE.Vector3();
  private tmpAxisY = new THREE.Vector3(0, 1, 0);
  private tmpReflectPos = new THREE.Vector3();
  private detonations: {
    root: THREE.Group;
    fireball: THREE.Mesh;
    fireMat: THREE.ShaderMaterial;
    shockRing: THREE.Mesh;
    shockMat: THREE.ShaderMaterial;
  }[] = [];
  private pastaMeshes: Record<NuclearPastaPhase, THREE.Group>;
  private pastaShaders: THREE.ShaderMaterial[] = [];
  private neutronGas: THREE.Points;
  private lastPhase: NuclearPastaPhase | "" = "";

  // Live dynamic reflection probe updated on throttled frames
  private cubeRenderTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private inspectCubeCaptured = false;
  private isSoftware = false;
  private frameCounter = 0;

  private tmpDropletPos = new THREE.Vector3();
  private tmpLeadPos = new THREE.Vector3();
  private tmpNextPos = new THREE.Vector3();
  private tmpDir = new THREE.Vector3(1, 0, 0);
  private tmpQuat = new THREE.Quaternion();
  private tmpAxisX = new THREE.Vector3(1, 0, 0);
  private tmpDummy = new THREE.Object3D();

  constructor(ctx: EngineContext) {
    const { assets } = ctx;
    this.isSoftware = ctx.isSoftwareRenderer;
    this.ensureCubeProbe();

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
      iridescence: 0.08,
      iridescenceIOR: 1.45,
      envMap: this.cubeRenderTarget?.texture ?? assets.envMap,
      envMapIntensity: 2.2,
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, this.dropletMat);

    this.dropletTail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.24, 1.25, 24, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(0.52, 1.32, 1.95) },
          uOpacity: { value: 0.68 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.dropletTail.rotation.z = Math.PI / 2;
    this.dropletTail.position.x = -1.04;
    this.dropletGroup.add(this.dropletMesh, this.dropletTail);
    this.exteriorGroup.add(this.dropletGroup);

    const jupTex = assets.loadImageTexture("./textures/jupiter.jpg");
    this.jupiterLimb = new THREE.Mesh(
      new THREE.SphereGeometry(10.5, 56, 36),
      new THREE.MeshStandardMaterial({
        map: jupTex,
        roughness: 0.84,
        metalness: 0.02,
      }),
    );
    this.jupiterLimb.position.set(7.5, -11.5, -20.5);
    this.jupiterLimb.rotation.z = 0.22;
    this.jupiterLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(10.8, 48, 32),
        createAtmosphereRimMaterial(
          new THREE.Color(0.88, 0.72, 0.52),
          0.85,
          new THREE.Vector3(-60, 45, 35),
        ),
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
    this.buildArcDistances(this.attackWaypoints, this.attackCumDist, (t) => {
      this.attackTotalDist = t;
    });
    this.exteriorGroup.add(this.fleetGroup);

    // Swordholder Handover Scenario: Earth limb + atmosphere + clouds + 3 orbital GW-Antenna Transmitters
    const earthTex = assets.loadImageTexture("./textures/earth.png");
    const swordSunPos = new THREE.Vector3(-60, 45, 35);
    const earthLimb = new THREE.Mesh(
      new THREE.SphereGeometry(8.4, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: EARTH_SURFACE_VERTEX,
        fragmentShader: EARTH_SURFACE_FRAGMENT,
        uniforms: {
          uDayMap: { value: earthTex },
          uCloudMap: { value: assets.earthCloudsTex },
          uCityLightsMap: { value: assets.earthCityLightsTex },
          uSunWorldPos: { value: swordSunPos },
          uCloudOffset: { value: 0 },
          uTime: ctx.uGlobalTime,
        },
      }),
    );
    earthLimb.position.set(1.2, -9.8, -5.8);
    earthLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(8.62, 40, 28),
        new THREE.ShaderMaterial({
          vertexShader: EARTH_CLOUDS_VERTEX,
          fragmentShader: EARTH_CLOUDS_FRAGMENT,
          uniforms: {
            uCloudMap: { value: assets.earthCloudsTex },
            uSunWorldPos: { value: swordSunPos },
          },
          transparent: true,
          depthWrite: false,
        }),
      ),
    );
    earthLimb.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(8.88, 40, 28),
        createAtmosphereRimMaterial(
          new THREE.Color(0.35, 0.72, 1.35),
          1.15,
          swordSunPos,
        ),
      ),
    );
    this.swordholderGroup.add(earthLimb);

    const gwPositions: [number, number, number][] = [
      [-1.85, 0.45, -1.6],
      [0.15, 0.95, -2.4],
      [2.15, 0.35, -1.5],
    ];
    for (let i = 0; i < gwPositions.length; i++) {
      const gw = buildGWTransmitter(assets.metalNormalTex, assets.envMap, `gw-relay-${i}`);
      gw.position.set(...gwPositions[i]);
      gw.scale.setScalar(1.35);
      this.gwArrays.push(gw);
      this.swordholderGroup.add(gw);

      const beamGeo = new THREE.CylinderGeometry(0.42, 0.04, 3.2, 20, 1, true);
      beamGeo.translate(0, 1.6, 0);
      const beam = new THREE.Mesh(
        beamGeo,
        new THREE.ShaderMaterial({
          vertexShader: `
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewDir;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vNormal = normalize(normalMatrix * normal);
              vViewDir = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform float uTime;
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vViewDir;
            void main() {
              float axial = smoothstep(0.0, 0.14, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.65);
              float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
              float pulse = 0.85 + 0.15 * sin(vUv.y * 12.0 - uTime * 3.5);
              vec3 col = vec3(0.42, 0.86, 1.05) * pulse;
              gl_FragColor = vec4(col, axial * edge * 0.28);
            }
          `,
          uniforms: { uTime: ctx.uGlobalTime },
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.set(gwPositions[i][0], gwPositions[i][1] + 0.08, gwPositions[i][2]);
      beam.rotation.x = -0.32;
      this.gwBeams.push(beam);
      this.swordholderGroup.add(beam);
    }
    this.swordWaypoints = [
      new THREE.Vector3(-3.4, 1.35, 1.1),
      new THREE.Vector3(-1.85, 0.45, -1.6),
      new THREE.Vector3(0.15, 0.95, -2.4),
      new THREE.Vector3(2.15, 0.35, -1.5),
      new THREE.Vector3(3.8, -0.6, 1.2),
    ];
    this.buildArcDistances(this.swordWaypoints, this.swordCumDist, (t) => {
      this.swordTotalDist = t;
    });
    this.swordholderGroup.visible = false;
    this.exteriorGroup.add(this.swordholderGroup);

    const mGeo = new THREE.CylinderGeometry(0.012, 0.018, 0.24, 6);
    mGeo.rotateZ(-Math.PI / 2);
    this.interceptorMesh = new THREE.InstancedMesh(
      mGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 0.92, 0.44) }),
      24,
    );
    this.interceptorMesh.frustumCulled = false;
    this.exteriorGroup.add(this.interceptorMesh);

    const shockGeo = new THREE.RingGeometry(0.45, 0.72, 36);
    shockGeo.rotateX(Math.PI / 2);
    const shockUv = shockGeo.attributes.uv as THREE.BufferAttribute;
    const shockPos = shockGeo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < shockPos.count; v++) {
      const rr = Math.hypot(shockPos.getX(v), shockPos.getZ(v));
      shockUv.setXY(v, 0.5, THREE.MathUtils.clamp((rr - 0.45) / 0.27, 0, 1));
    }
    const fireGeo = new THREE.SphereGeometry(0.36, 20, 14);
    for (let k = 0; k < 6; k++) {
      const root = new THREE.Group();
      root.visible = false;
      const fireMat = new THREE.ShaderMaterial({
        vertexShader: PLASMA_DETONATION_VERTEX,
        fragmentShader: PLASMA_DETONATION_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uProgress: { value: 0 },
          uCoreColor: { value: new THREE.Color(1.85, 1.55, 0.95) },
          uOuterColor: { value: new THREE.Color(1.25, 0.36, 0.08) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const fireball = new THREE.Mesh(fireGeo, fireMat);
      const shockMat = new THREE.ShaderMaterial({
        vertexShader: SHOCK_RING_VERTEX,
        fragmentShader: SHOCK_RING_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(1.45, 0.98, 0.42) },
          uOpacity: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const shockRing = new THREE.Mesh(shockGeo, shockMat);
      shockRing.rotation.set(0.38 * k, 0.22 * k, 0);
      root.add(fireball, shockRing);
      this.exteriorGroup.add(root);
      this.detonations.push({ root, fireball, fireMat, shockRing, shockMat });
    }

    this.battleBeamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.72, 1.65, 2.2),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.battleBeams = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.011, 0.016, 1.0, 8, 1, true),
      this.battleBeamMat,
      4,
    );
    this.battleBeams.visible = false;
    this.exteriorGroup.add(this.battleBeams);

    const sunRim = new THREE.DirectionalLight("#fff1d6", 2.8);
    sunRim.position.set(-60, 45, 35);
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
      selfLit: true,
      ambientIntensity: 0.22,
      keyIntensity: 0,
      environmentIntensity: 0.75,
      showAmbientStars: true,
      showMilkyWay: true,
      bloomStrength: 0.32,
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
    const half = 1.12;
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

  private ensureCubeProbe(): void {
    if (this.cubeRenderTarget && this.cubeCamera) return;
    const res = this.isSoftware ? 96 : 256;
    this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(res, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType,
    });
    this.cubeCamera = new THREE.CubeCamera(0.15, 2500, this.cubeRenderTarget);
    if (this.dropletMat) {
      this.dropletMat.envMap = this.cubeRenderTarget.texture;
      this.dropletMat.needsUpdate = true;
    }
  }

  private buildArcDistances(
    pts: readonly THREE.Vector3[],
    outCum: number[],
    setTotal: (tot: number) => void,
  ): void {
    outCum.length = 0;
    let total = 0;
    outCum.push(0);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      total += Math.max(0.05, a.distanceTo(b));
      outCum.push(total);
    }
    setTotal(total);
  }

  private sampleArcPath(
    pts: readonly THREE.Vector3[],
    cumDist: readonly number[],
    totalDist: number,
    sNormalized: number,
    outPos: THREE.Vector3,
    outDir: THREE.Vector3,
  ): number {
    const targetDist = (((sNormalized % 1) + 1) % 1) * totalDist;
    const n = pts.length;
    let segIdx = 0;
    for (let i = 0; i < n; i++) {
      if (targetDist >= cumDist[i] && targetDist <= cumDist[i + 1]) {
        segIdx = i;
        break;
      }
    }
    const segLen = Math.max(0.05, cumDist[segIdx + 1] - cumDist[segIdx]);
    const frac = (targetDist - cumDist[segIdx]) / segLen;
    const a = pts[segIdx];
    const b = pts[(segIdx + 1) % n];
    outPos.copy(a).lerp(b, frac);
    outDir.copy(b).sub(a);
    if (outDir.lengthSq() > 1e-6) outDir.normalize();
    return segIdx + frac;
  }

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.ensureCubeProbe();
    this.inspectCubeCaptured = false;
    if (state.dropletView === "exterior" && this.cubeCamera) {
      const wasTailVisible = this.dropletTail.visible;
      this.dropletMesh.visible = false;
      this.dropletTail.visible = false;
      this.cubeCamera.position.copy(this.dropletGroup.position);
      this.cubeCamera.update(ctx.renderer, ctx.scene);
      this.dropletMesh.visible = true;
      this.dropletTail.visible = wasTailVisible;
      this.inspectCubeCaptured = state.dropletScenario === "inspect";
    }
  }

  onExit(_ctx: EngineContext): void {
    // Keep cubeRenderTarget allocated across act exits to avoid WebGLCubeUVMaps PMREM leaks
    this.inspectCubeCaptured = false;
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
  ): void {
    const view = state.dropletView;
    const scenario = view === "exterior" ? state.dropletScenario : "inspect";

    this.exteriorGroup.visible = view === "exterior";
    this.pastaGroup.visible = view === "pasta";
    for (const sm of this.pastaShaders) {
      sm.uniforms.uTime.value = elapsed;
    }

    if (view === "exterior") {
      const isSword = scenario === "swordholder";
      const isBattle = scenario === "battle";
      this.fleetGroup.visible = !isSword;
      this.jupiterLimb.visible = !isSword;
      this.swordholderGroup.visible = isSword;

      if (!isSword) {
        this.jupiterLimb.rotation.y += dt * 0.015;
      }

      if (isBattle && this.attackWaypoints.length >= 2) {
        this.dropletGroup.scale.setScalar(0.72);
        const speedNorm = (elapsed * 0.145) % 1;
        const cycle = this.sampleArcPath(
          this.attackWaypoints,
          this.attackCumDist,
          this.attackTotalDist,
          speedNorm,
          this.tmpDropletPos,
          this.tmpDir,
        );
        this.dropletGroup.position.copy(this.tmpDropletPos);
        this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpDir);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;

        this.interceptorMesh.visible = true;
        const anchLen = Math.max(1, this.shipAnchors.length);
        const nWp = this.attackWaypoints.length;
        // Lead target slightly ahead of droplet trajectory
        this.tmpLeadPos.copy(this.tmpDropletPos).addScaledVector(this.tmpDir, 0.36);
        for (let i = 0; i < 24; i++) {
          const origin = this.shipAnchors[(i * 3) % anchLen];
          const phase = (elapsed * 1.15 + i * 0.13) % 1;
          this.tmpDummy.position.copy(origin).lerp(this.tmpLeadPos, phase);
          this.tmpNextPos.copy(this.tmpLeadPos).sub(origin);
          const distToAim = this.tmpNextPos.length();
          if (distToAim > 1e-4) {
            this.tmpNextPos.divideScalar(distToAim);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpNextPos);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
          }
          const nearHit = this.tmpDummy.position.distanceTo(this.tmpDropletPos) < 0.18;
          this.tmpDummy.scale.setScalar(nearHit || phase > 0.94 ? 0.001 : 0.92);
          this.tmpDummy.updateMatrix();
          this.interceptorMesh.setMatrixAt(i, this.tmpDummy.matrix);
        }
        this.interceptorMesh.instanceMatrix.needsUpdate = true;

        for (let k = 0; k < this.detonations.length; k++) {
          const det = this.detonations[k];
          const wp = this.attackWaypoints[k % nWp];
          const age = ((cycle - k) % nWp + nWp) % nWp;
          if (age < 1.15 && k > 0) {
            const p = age / 1.15;
            det.root.visible = true;
            det.root.position.copy(wp);
            const fade = Math.sin(p * Math.PI);
            det.fireball.scale.setScalar(0.35 + p * 1.45);
            det.fireMat.uniforms.uProgress.value = p;
            det.fireMat.uniforms.uOpacity.value = 0.92 * fade;
            det.shockRing.scale.setScalar(0.45 + p * 2.4);
            det.shockMat.uniforms.uOpacity.value = 0.85 * (1 - p);
          } else {
            det.root.visible = false;
          }
        }

        // Pulsed HDR dreadnought laser lances + 2 deflected specular ricochets off Droplet mirror
        const beamPulse = Math.max(0, Math.sin(elapsed * 4.4));
        if (beamPulse > 0.22 && anchLen >= 2) {
          this.battleBeams.visible = true;
          this.battleBeamMat.opacity = 0.35 + 0.55 * beamPulse;
          for (let b = 0; b < 2; b++) {
            const shipIdx = (Math.floor(elapsed * 1.6) + b * 5) % anchLen;
            const src = this.shipAnchors[shipIdx];
            // Incident beam: dreadnought -> droplet nose
            this.tmpNextPos.copy(this.tmpDropletPos).sub(src);
            const incLen = Math.max(0.05, this.tmpNextPos.length());
            this.tmpNextPos.divideScalar(incLen);
            this.tmpBeamMid.copy(src).lerp(this.tmpDropletPos, 0.5);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisY, this.tmpNextPos);
            this.tmpDummy.position.copy(this.tmpBeamMid);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
            this.tmpDummy.scale.set(1, incLen, 1);
            this.tmpDummy.updateMatrix();
            this.battleBeams.setMatrixAt(b * 2, this.tmpDummy.matrix);

            // Specular ricochet beam glancing off droplet curvature
            this.tmpReflectPos
              .copy(this.tmpNextPos)
              .addScaledVector(this.tmpDir, -1.35)
              .setY(this.tmpNextPos.y + (b === 0 ? 0.55 : -0.48))
              .normalize();
            const ricLen = 2.4;
            this.tmpBeamMid
              .copy(this.tmpDropletPos)
              .addScaledVector(this.tmpReflectPos, ricLen * 0.5);
            this.tmpQuat.setFromUnitVectors(this.tmpAxisY, this.tmpReflectPos);
            this.tmpDummy.position.copy(this.tmpBeamMid);
            this.tmpDummy.quaternion.copy(this.tmpQuat);
            this.tmpDummy.scale.set(0.75, ricLen, 0.75);
            this.tmpDummy.updateMatrix();
            this.battleBeams.setMatrixAt(b * 2 + 1, this.tmpDummy.matrix);
          }
          this.battleBeams.instanceMatrix.needsUpdate = true;
        } else {
          this.battleBeams.visible = false;
        }
      } else if (isSword && this.swordWaypoints.length >= 2) {
        this.battleBeams.visible = false;
        this.dropletGroup.scale.setScalar(0.72);
        const cycle = this.sampleArcPath(
          this.swordWaypoints,
          this.swordCumDist,
          this.swordTotalDist,
          (elapsed * 0.18) % 1,
          this.tmpDropletPos,
          this.tmpDir,
        );
        this.dropletGroup.position.copy(this.tmpDropletPos);
        this.tmpQuat.setFromUnitVectors(this.tmpAxisX, this.tmpDir);
        this.dropletGroup.quaternion.copy(this.tmpQuat);
        this.dropletTail.visible = true;
        this.interceptorMesh.visible = false;

        const nSw = this.swordWaypoints.length;
        for (let k = 0; k < this.detonations.length; k++) {
          const det = this.detonations[k];
          if (k >= 1 && k <= 3) {
            const wp = this.swordWaypoints[k];
            const age = ((cycle - k) % nSw + nSw) % nSw;
            const gw = this.gwArrays[k - 1];
            const beam = this.gwBeams[k - 1];
            const intact = age >= 0.15 && age <= nSw - 0.15 ? age > 1.8 : true;
            if (gw) {
              gw.visible = intact;
              gw.rotation.y = elapsed * 0.4 + k;
              const rotor = gw.userData.rotor as THREE.Group | undefined;
              if (rotor) rotor.rotation.z += dt * 1.4;
            }
            if (beam) beam.visible = intact;
            if (age < 1.2) {
              const p = age / 1.2;
              det.root.visible = true;
              det.root.position.copy(wp);
              const fade = Math.sin(p * Math.PI);
              det.fireball.scale.setScalar(0.32 + p * 1.25);
              det.fireMat.uniforms.uProgress.value = p;
              det.fireMat.uniforms.uOpacity.value = 0.88 * fade;
              det.shockRing.scale.setScalar(0.4 + p * 2.1);
              det.shockMat.uniforms.uOpacity.value = 0.78 * (1 - p);
            } else {
              det.root.visible = false;
            }
          } else {
            det.root.visible = false;
          }
        }
      } else {
        this.dropletGroup.scale.setScalar(1.0);
        this.dropletGroup.position.set(0, Math.sin(elapsed * 1.1) * 0.04, 0);
        this.dropletGroup.rotation.set(0, elapsed * 0.28, 0);
        this.dropletTail.visible = false;
        this.interceptorMesh.visible = false;
        this.battleBeams.visible = false;
        for (const det of this.detonations) det.root.visible = false;
      }

      // Throttled live reflection capture without PMREM thrashing; skip static inspect re-captures
      const mod = this.isSoftware ? 60 : isBattle || isSword ? 20 : 0;
      const shouldCaptureInspect = !isBattle && !isSword && !this.inspectCubeCaptured;
      const shouldCaptureBattle = mod > 0 && (++this.frameCounter % mod === 1);
      if ((shouldCaptureInspect || shouldCaptureBattle) && this.cubeCamera) {
        const wasTailVisible = this.dropletTail.visible;
        this.dropletMesh.visible = false;
        this.dropletTail.visible = false;
        this.cubeCamera.position.copy(this.dropletGroup.position);
        this.cubeCamera.update(ctx.renderer, ctx.scene);
        this.dropletMesh.visible = true;
        this.dropletTail.visible = wasTailVisible;
        if (shouldCaptureInspect) this.inspectCubeCaptured = true;
      } else if (isBattle || isSword) {
        this.inspectCubeCaptured = false;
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
    this.cubeRenderTarget?.dispose();
    this.cubeRenderTarget = null;
    ctx.disposeTree(this.group);
  }
}
