/**
 * Act 06 — Decoupled Mode A (Relativistic Photoid Core-Outward Stellar Disruption)
 * and Mode B (Schwarzschild Geodesic Black Hole + Special Relativity Proper-Time Dilation).
 */

import * as THREE from "three";
import { SceneLabels } from "../sceneLabels";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { hashIndex } from "../../domain/random";
import {
  computePhotoidImpactFromExponent,
  computeTimeDilation,
  PHOTOID_CANONICAL_STRIKE,
} from "../../domain/sagaPhysics";
import { syncPhotoidConsequence } from "../../state/consequences/photoid";
import type { ObservatoryState } from "../../state/observatoryStore";
import { createGargantuaBlackHole, type GargantuaHandle } from "../shaders/blackHole";
import { PALETTE } from "../palette";
import { createBatchedProminenceLoops } from "../prominenceBatch";
import {
  SCORCHED_WORLD_VERTEX, SCORCHED_WORLD_FRAGMENT, PHOTOID_LENS_VERTEX, PHOTOID_LENS_FRAGMENT,
  MACH_WAKE_FRAGMENT,
  MACH_WAKE_VERTEX,
  PHOTOID_ATMOSPHERE_NDL_FRAGMENT,
  PHOTOID_ATMOSPHERE_NDL_VERTEX,
  PHOTOID_BREAKOUT_JET_FRAGMENT,
  PHOTOID_BREAKOUT_JET_VERTEX,
  PHOTOID_DEBRIS_FRAGMENT,
  PHOTOID_DEBRIS_VERTEX,
  PLASMA_DETONATION_FRAGMENT,
  PLASMA_DETONATION_VERTEX,
  SHOCK_RING_FRAGMENT,
  SHOCK_RING_VERTEX,
} from "../shaders";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";

const PHOTOID_RESTING_EMISSIVE_INTENSITY = 0.015;

function createPhotoidAtmosphereMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: PHOTOID_ATMOSPHERE_NDL_VERTEX,
    fragmentShader: PHOTOID_ATMOSPHERE_NDL_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function hoveringClockRate(rs: number): number {
  return Math.sqrt(Math.max(1e-6, 1 - THREE.MathUtils.clamp(rs, 0, 0.9999)));
}

export class PhotoidTimeScene implements ISceneController {
  readonly actId = "photoid-time" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("photoid-time");

  private starRoot = new THREE.Group();
  private starMesh: THREE.Mesh;
  private starMat: THREE.ShaderMaterial;
  private starCorona: THREE.Sprite;
  private starCoronaShell: THREE.Mesh;
  private starProminences: THREE.Object3D;
  private remnantCore: THREE.Mesh;
  private remnantNebula: THREE.Mesh;
  private remnantNebulaMat: THREE.ShaderMaterial;
  private exitJetMesh: THREE.Mesh;
  private exitJetMat: THREE.ShaderMaterial;
  private photoidGroup = new THREE.Group();
  private wakeCone: THREE.Mesh;
  private shockShell: THREE.Mesh;
  private equatorialShockRing: THREE.Mesh;
  private equatorialShockMat: THREE.ShaderMaterial;
  private plasmaShell: THREE.Mesh;
  private plasmaMat: THREE.ShaderMaterial;
  private debrisStream: THREE.Points;
  private debrisMat: THREE.ShaderMaterial;
  private companionStars: THREE.Mesh[] = [];
  private companionBaseY: number[] = [];
  private doomedPlanetMesh: THREE.Mesh;
  private doomedPlanetMat: THREE.ShaderMaterial;
  private doomedOrbitRing: THREE.Line;
  private disposed = false;

  private dilationRoot = new THREE.Group();
  private clockRoot!: THREE.Group;
  private innerRing!: THREE.Mesh;
  private innerHand!: THREE.Mesh;
  private innerBar!: THREE.Mesh;
  private clockOuterPivot = new THREE.Group();
  private clockInnerPivot = new THREE.Group();
  private innerClockAngle = 0;
  private gargantuaHandle: GargantuaHandle;
  private horizonOccluder!: THREE.Mesh;
  private gargantuaGroup = new THREE.Group();
  private haloGroup = new THREE.Group();
  private tmpClockPosA = new THREE.Vector3();
  private tmpClockPosB = new THREE.Vector3();
  private readonly strikeBroadsideDir = new THREE.Vector3(0, 0.31, 0.95).normalize();
  private readonly dilationFrameDir = new THREE.Vector3(0.24, 0.34, 0.91).normalize();

  private lastMode: "strike" | "dilation" = "strike";
  private readonly labels = new SceneLabels();
  private readonly strikeTarget = new THREE.Vector3();
  private readonly dilationTarget = new THREE.Vector3(0, 0.1, 0);
  private lastRate = Number.NaN;
  private rateSub = "";
  private lastFocusCounter = 0;
  private lastReplayCounter = 0;
  private replayOffset = 0;
  private lastElapsed = 0;
  private pendingEntryReset = true;
  private lastCycle = 0;
  private cachedMassExp = Number.NaN;
  private cachedSpeedNines = Number.NaN;
  private cachedMetrics = computePhotoidImpactFromExponent(
    PHOTOID_CANONICAL_STRIKE.massExp,
    PHOTOID_CANONICAL_STRIKE.speedNines,
  );

  constructor(ctx: EngineContext) {
    this.starRoot.position.set(0, 0, 0);
    this.group.add(this.starRoot);

    this.starCorona = ctx.createCoronaSprite(ASTRO.SOLAR_TEFF_K, 2.55, 0.44);
    this.starCoronaShell = ctx.createCoronaShell(ASTRO.SOLAR_TEFF_K, 0.62 * 1.62);
    this.starMat = ctx.createStarMaterial(ASTRO.SOLAR_TEFF_K);
    if (this.starMat.uniforms.uLimbLinear) this.starMat.uniforms.uLimbLinear.value = 1;
    if (this.starMat.uniforms.uGranSharp) this.starMat.uniforms.uGranSharp.value = 1;
    const coronaMat = this.starCoronaShell.material as THREE.ShaderMaterial | undefined;
    const coronaUniforms = coronaMat && "uniforms" in coronaMat ? coronaMat.uniforms : undefined;
    if (coronaUniforms?.uCoronaEdgeExp) coronaUniforms.uCoronaEdgeExp.value = 1;
    this.starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 48, 30),
      this.starMat,
    );
    this.starProminences = createBatchedProminenceLoops(ASTRO.SOLAR_TEFF_K, ctx.uGlobalTime, 8);
    this.starProminences.scale.setScalar(0.62);
    this.starMesh.add(
      this.starCorona,
      this.starCoronaShell,
      this.starProminences,
    );
    this.starRoot.add(this.starMesh);

    // Stripped white-blue degenerate core remnant with smooth additive Fresnel corona (zero hard disc edge)
    this.remnantCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 32, 24),
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
            float core = pow(ndv, 3.2);
            float inner = pow(ndv, 1.65);
            float halo = pow(ndv, 1.05);
            vec3 col = vec3(3.0, 3.3, 4.0) * core
              + vec3(0.55, 0.95, 2.05) * inner
              + vec3(0.14, 0.34, 0.85) * halo;
            float falloff = smoothstep(0.0, 0.42, ndv);
            float alpha = clamp(falloff * falloff * uOpacity, 0.0, 1.0);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        uniforms: { uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.remnantCore.visible = false;
    this.starRoot.add(this.remnantCore);

    // Persistent warm expanding shock-nebula remnant glow surrounding the stripped degenerate core
    this.remnantNebulaMat = new THREE.ShaderMaterial({
      vertexShader: PHOTOID_DEBRIS_VERTEX,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uOpacity;
        varying vec3 vLocalPos;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          float swirl = 0.55 + 0.45 * sin(vLocalPos.x * 7.5 + vLocalPos.y * 5.2 - uTime * 0.9)
            * cos(vLocalPos.z * 6.8 + uTime * 0.65);
          float innerGlow = pow(ndv, 1.85);
          float shellGlow = pow(clamp(1.0 - ndv * 0.65, 0.0, 1.0), 1.6) * smoothstep(0.0, 0.25, ndv);
          vec3 col = mix(vec3(1.15, 0.46, 0.16), vec3(0.58, 0.88, 1.65), innerGlow * 0.65) * (0.78 + 0.42 * swirl);
          float alpha = clamp((innerGlow * 0.45 + shellGlow * 0.55) * (0.55 + 0.45 * swirl) * uOpacity, 0.0, 0.78);
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.remnantNebula = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 32, 22),
      this.remnantNebulaMat,
    );
    this.remnantNebula.visible = false;
    this.starRoot.add(this.remnantNebula);

    // Antipodal relativistic exit jet breaking out the +X stellar hemisphere (open-ended feathered plasma plume)
    const jetGeo = new THREE.CylinderGeometry(0.46, 0.055, 2.35, 36, 18, true);
    jetGeo.translate(0, 1.175, 0);
    jetGeo.rotateZ(-Math.PI / 2);
    this.exitJetMat = new THREE.ShaderMaterial({
      vertexShader: PHOTOID_BREAKOUT_JET_VERTEX,
      fragmentShader: PHOTOID_BREAKOUT_JET_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.exitJetMesh = new THREE.Mesh(jetGeo, this.exitJetMat);
    this.exitJetMesh.position.set(0.42, 0, 0);
    this.exitJetMesh.visible = false;
    this.starRoot.add(this.exitJetMesh);

    this.starRoot.add(new THREE.PointLight("#fff8ee", 2.8, 24, 0.35));

    // Distant Trisolaran companion stars (canon-accurate triple-star setting — no miniature Solar System!)
    const companions = [
      { pos: [-7.2, 2.0, -9.8] as const, radius: 0.24, tempK: 4300, spriteSize: 1.9 },
      { pos: [7.8, -1.6, -11.4] as const, radius: 0.28, tempK: 7600, spriteSize: 2.2 },
    ];
    for (const c of companions) {
      const cMesh = new THREE.Mesh(
        new THREE.SphereGeometry(c.radius, 28, 18),
        ctx.createStarMaterial(c.tempK),
      );
      cMesh.position.set(c.pos[0], c.pos[1], c.pos[2]);
      cMesh.add(ctx.createCoronaSprite(c.tempK, c.spriteSize, 0.45));
      this.starRoot.add(cMesh);
      this.companionStars.push(cMesh);
      this.companionBaseY.push(c.pos[1]);
    }

    // Doomed rocky Trisolaran world orbiting the struck star (lit dayside + scorches as stellar envelope unbinds)
    this.doomedPlanetMat = new THREE.ShaderMaterial({
      vertexShader: SCORCHED_WORLD_VERTEX,
      fragmentShader: SCORCHED_WORLD_FRAGMENT,
      uniforms: { uScorch: { value: PHOTOID_RESTING_EMISSIVE_INTENSITY } },
    });
    this.doomedPlanetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.115, 24, 16),
      this.doomedPlanetMat,
    );
    const doomedAtmo = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 20, 14),
      createPhotoidAtmosphereMaterial(),
    );
    this.doomedPlanetMesh.add(doomedAtmo);
    const orbitPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      orbitPts.push(new THREE.Vector3(Math.cos(a) * 1.72, Math.sin(a) * 0.14, Math.sin(a) * 1.72));
    }
    this.doomedOrbitRing = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(orbitPts),
      new THREE.LineBasicMaterial({
        color: "#d49c68",
        transparent: true,
        opacity: 0.22,
      }),
    );
    this.starRoot.add(this.doomedPlanetMesh, this.doomedOrbitRing);

    this.shockShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 36, 24),
      new THREE.ShaderMaterial({
        vertexShader: PHOTOID_DEBRIS_VERTEX,
        fragmentShader: PHOTOID_DEBRIS_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uOpacity: { value: 0.62 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shockShell.visible = false;
    this.starRoot.add(this.shockShell);

    // Expanding equatorial shockwave plasma ring during unbinding photoid breakout
    this.equatorialShockMat = new THREE.ShaderMaterial({
      vertexShader: SHOCK_RING_VERTEX,
      fragmentShader: SHOCK_RING_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(1.45, 0.92, 0.44) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.equatorialShockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 1.0, 48),
      this.equatorialShockMat,
    );
    this.equatorialShockRing.rotation.x = Math.PI / 2;
    this.equatorialShockRing.visible = false;
    this.starRoot.add(this.equatorialShockRing);

    this.plasmaMat = new THREE.ShaderMaterial({
      vertexShader: PLASMA_DETONATION_VERTEX,
      fragmentShader: PLASMA_DETONATION_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uProgress: { value: 0 },
        uCoreColor: { value: new THREE.Color(1.65, 1.55, 1.45) },
        uOuterColor: { value: new THREE.Color(1.25, 0.48, 0.16) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.plasmaShell = new THREE.Mesh(new THREE.SphereGeometry(0.95, 36, 24), this.plasmaMat);
    this.plasmaShell.visible = false;
    this.starRoot.add(this.plasmaShell);

    // Relativistic photoid projectile + bright Cherenkov bow shock wake
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 24, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 6.2, 9.0) }),
    );
    core.scale.setScalar(1.15);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), new THREE.ShaderMaterial({
      vertexShader: PHOTOID_LENS_VERTEX, fragmentShader: PHOTOID_LENS_FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    this.photoidGroup.add(lens);
    this.wakeCone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.19, 3.6, 32, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(1.4, 3.6, 8.2) },
          uOpacity: { value: 0.96 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.wakeCone.rotation.z = -Math.PI / 2;
    this.wakeCone.position.x = -1.8;
    // Outer translucent Cherenkov Mach bow-shock envelope inherits wakeCone beamWidth scaling & disposal cleanly
    const wakeEnvelope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.34, 3.2, 24, 1, true),
      new THREE.ShaderMaterial({
        vertexShader: MACH_WAKE_VERTEX,
        fragmentShader: MACH_WAKE_FRAGMENT,
        uniforms: {
          uTime: ctx.uGlobalTime,
          uColor: { value: new THREE.Color(0.85, 2.2, 6.4) },
          uOpacity: { value: 0.42 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    wakeEnvelope.position.y = -0.15;
    this.wakeCone.add(wakeEnvelope);
    this.photoidGroup.add(core, this.wakeCone);
    // Crisp forward relativistic beam lance aimed squarely at the central star (+X)
    const beamLance = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.045, 1.2, 12, 1, true), new THREE.ShaderMaterial({
      vertexShader: MACH_WAKE_VERTEX, fragmentShader: MACH_WAKE_FRAGMENT,
      uniforms: { uTime: ctx.uGlobalTime, uColor: { value: new THREE.Color(2.4, 5.0, 10.5) }, uOpacity: { value: 0.9 } },
      transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    beamLance.rotation.z = -Math.PI / 2;
    beamLance.position.set(0.68, 0, 0);
    this.photoidGroup.add(beamLance);
    this.starRoot.add(this.photoidGroup);

    // 520 soft-glow plasma filament & unbinding envelope particles expanding radially from core
    const debCount = 520;
    const debSeeds = new Float32Array(debCount * 4);
    for (let i = 0; i < debCount; i++) {
      debSeeds[4 * i] = hashIndex(i, 1);
      debSeeds[4 * i + 1] = hashIndex(i, 2);
      debSeeds[4 * i + 2] = hashIndex(i, 3);
      debSeeds[4 * i + 3] = hashIndex(i, 4);
    }
    const debGeo = new THREE.BufferGeometry();
    debGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(debCount * 3), 3));
    debGeo.setAttribute("aSeed", new THREE.BufferAttribute(debSeeds, 4));
    this.debrisMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uPostCycle;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vHeat;
        varying float vBeam;
        varying vec2 vScreenDir;
        void main() {
          float theta = aSeed.x * 6.2831853;
          float phi = acos(2.0 * aSeed.y - 1.0);
          float speed = 0.85 + aSeed.z * 2.65;
          // Bias relativistic jet anisotropy along +X impact axis
          vec3 dir = normalize(vec3(sin(phi) * cos(theta) + 0.42, cos(phi) * 0.78, sin(phi) * sin(theta)));
          float r = 0.62 + uPostCycle * speed * 1.45;
          vec3 pos = dir * r;
          // Normalized relativistic Doppler beaming factor delta^3 / delta_max^3
          vec3 wPos = (modelMatrix * vec4(pos, 1.0)).xyz;
          vec3 viewDir = normalize(cameraPosition - wPos);
          float beta = 0.52;
          float mu = clamp(dot(dir, viewDir), -1.0, 1.0);
          float ratio = (1.0 - beta) / max(1.0 - beta * mu, 1e-4);
          vBeam = 0.42 + 0.58 * clamp(ratio * ratio * ratio, 0.0, 1.0);
          vHeat = clamp(1.0 - uPostCycle * (0.45 + 0.45 * aSeed.w), 0.0, 1.0);
          vAlpha = smoothstep(0.02, 0.14, uPostCycle) * (1.0 - 0.62 * smoothstep(0.65, 1.0, uPostCycle));
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          vec4 clip0 = projectionMatrix * mv;
          vec4 clip1 = projectionMatrix * (modelViewMatrix * vec4(pos + dir * 0.18, 1.0));
          vec2 sd = (clip1.xy / max(0.001, clip1.w)) - (clip0.xy / max(0.001, clip0.w));
          float sdLen = length(sd);
          vScreenDir = sdLen > 1e-4 ? vec2(sd.x, -sd.y) / sdLen : vec2(1.0, 0.0);
          gl_PointSize = clamp((38.0 * uPixelRatio * (0.5 + 0.7 * aSeed.z)) / max(1.0, -mv.z), 2.5, 22.0 * uPixelRatio);
          gl_Position = clip0;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vHeat;
        varying float vBeam;
        varying vec2 vScreenDir;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float along = dot(uv, vScreenDir);
          float across = dot(uv, vec2(-vScreenDir.y, vScreenDir.x));
          // Relativistic velocity-stretched ejecta streak along projected blast trajectory
          vec2 stretched = vec2(along * 1.1, across * 2.7);
          float r2 = dot(stretched, stretched);
          if (r2 > 0.25 || vAlpha < 0.01) discard;
          float core = exp(-r2 * 18.0);
          vec3 hot = vec3(1.52, 1.46, 1.42);
          vec3 ember = vec3(1.28, 0.50, 0.15);
          vec3 col = mix(ember, hot, vHeat) * vBeam;
          gl_FragColor = vec4(col, core * vAlpha * 0.85);
        }
      `,
      uniforms: {
        uPostCycle: { value: 0 },
        uPixelRatio: { value: 1.0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.debrisStream = new THREE.Points(debGeo, this.debrisMat);
    this.debrisStream.frustumCulled = false;
    this.starRoot.add(this.debrisStream);

    // Mode B: Centered Schwarzschild Black Hole & Always-Visible Proper-Time Clocks
    this.group.add(this.dilationRoot);
    this.gargantuaHandle = createGargantuaBlackHole(
      3.15,
      ctx.isSoftwareRenderer,
      ctx.assets.milkyWayTex,
    );
    // Invisible depth-only event-horizon occluder so orbiting clock hands never render in front of the shadow when behind z < 0
    this.horizonOccluder = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 24, 16),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true }),
    );
    this.horizonOccluder.position.x = 0.06;
    this.horizonOccluder.renderOrder = 0;
    this.gargantuaGroup.add(this.horizonOccluder, this.gargantuaHandle.mesh);
    this.gargantuaGroup.position.set(0, 0, 0);
    this.gargantuaGroup.rotation.z = -0.14;
    this.gargantuaGroup.scale.setScalar(0.72);
    this.dilationRoot.add(this.gargantuaGroup);
    // Warm accretion-disk bounce light + blueshifted approaching rim fill so orbiting Halo gleams cleanly
    const diskGlowLight = new THREE.PointLight("#ffc478", 8.5, 14, 1.0);
    diskGlowLight.position.set(0, 0.35, 0.25);
    const blueRimLight = new THREE.PointLight("#a6d4ff", 4.2, 12, 1.15);
    blueRimLight.position.set(-1.55, 0.72, 1.35);
    this.dilationRoot.add(diskGlowLight, blueRimLight);

    const clockRoot = new THREE.Group();
    this.clockRoot = clockRoot;
    clockRoot.position.set(0, 0.12, 0);
    this.dilationRoot.add(clockRoot);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.46, 0.0045, 10, 96),
      new THREE.MeshBasicMaterial({
        color: PALETTE.amber,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    outerRing.rotation.x = Math.PI / 2;
    clockRoot.add(outerRing);
    // Open hollow bezel ring — never composites a charcoal veil across the pitch-black Kerr shadow
    const outerDial = new THREE.Mesh(
      new THREE.RingGeometry(2.39, 2.47, 96),
      new THREE.MeshBasicMaterial({
        color: "#d8a454",
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    outerDial.rotation.x = Math.PI / 2;
    outerDial.position.y = -0.002;
    outerDial.renderOrder = 2;
    clockRoot.add(outerDial);

    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.0038, 10, 96),
      new THREE.MeshBasicMaterial({
        color: PALETTE.cyan,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.innerRing.rotation.x = Math.PI / 2;
    this.innerRing.scale.set(2.05, 2.05, 1);
    const innerDial = new THREE.Mesh(
      new THREE.RingGeometry(0.968, 1.0, 96),
      new THREE.MeshBasicMaterial({
        color: "#6cd8f4",
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    innerDial.position.z = 0.002;
    this.innerRing.add(innerDial);
    clockRoot.add(this.innerRing);

    const tickPts: number[] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const major = i % 2 === 0;
      const r0 = major ? 2.34 : 2.40;
      const r1 = major ? 2.57 : 2.51;
      tickPts.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, 0, Math.sin(a) * r1);
    }
    const tickGeo = new THREE.BufferGeometry();
    tickGeo.setAttribute("position", new THREE.Float32BufferAttribute(tickPts, 3));
    clockRoot.add(
      new THREE.LineSegments(
        tickGeo,
        new THREE.LineBasicMaterial({ color: "#f4cb7e", transparent: true, opacity: 0.84 }),
      ),
    );

    const outerHand = new THREE.Group();
    outerHand.position.set(2.46, 0, 0);
    const outerBeaconCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.036, 20, 14),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.4, 1.92, 1.15),
        depthTest: true,
        depthWrite: true,
      }),
    );
    const outerBeaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.082, 0.0085, 12, 36),
      new THREE.MeshStandardMaterial({
        color: "#e8c074",
        emissive: "#b87a24",
        emissiveIntensity: 0.58,
        metalness: 0.85,
        roughness: 0.24,
        envMap: ctx.assets.envMap,
      }),
    );
    outerBeaconRing.rotation.set(Math.PI * 0.36, 0.32, 0);
    const outerBeaconBezel = new THREE.Mesh(
      new THREE.TorusGeometry(0.056, 0.0055, 10, 32),
      new THREE.MeshStandardMaterial({
        color: "#fff0cc",
        emissive: "#f5b858",
        emissiveIntensity: 0.72,
        metalness: 0.78,
        roughness: 0.22,
        envMap: ctx.assets.envMap,
      }),
    );
    outerBeaconBezel.rotation.x = Math.PI / 2;
    const outerBeaconHalo = ctx.createCoronaSprite(4200, 0.42, 0.72);
    outerBeaconHalo.renderOrder = 4;
    outerHand.add(outerBeaconCore, outerBeaconRing, outerBeaconBezel, outerBeaconHalo);
    const outerBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.88, 8),
      new THREE.MeshBasicMaterial({
        color: PALETTE.amber,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    outerBar.rotation.z = -Math.PI / 2;
    outerBar.position.set(2.02, 0, 0);
    this.clockOuterPivot.add(outerHand, outerBar);

    this.innerHand = new THREE.Mesh(
      new THREE.SphereGeometry(0.082, 16, 12),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.65, 1.32, 1.62),
        transparent: true,
        opacity: 1,
        depthTest: true,
        depthWrite: true,
      }),
    );
    this.innerHand.position.set(2.05, 0, 0);
    // Upgrade horizon clock marker with miniature Halo curvature starship GLB + local accretion-disk rim light
    const haloDiskRim = new THREE.PointLight("#ffb864", 4.6, 2.4, 1.1);
    haloDiskRim.position.set(-0.34, 0.14, 0.22);
    this.haloGroup.add(haloDiskRim);
    void ctx.assets.loadNormalizedGLB("./models/curvature_halo.glb", 0.52).then((haloGlb) => {
      if (!haloGlb || this.disposed) return;
      haloGlb.rotation.y = -Math.PI / 2;
      haloGlb.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        const cloneMaterial = (material: THREE.Material): THREE.Material => {
          const cloned = material.clone();
          cloned.depthTest = true;
          cloned.depthWrite = true;
          if (cloned instanceof THREE.MeshStandardMaterial) {
            cloned.envMap = ctx.assets.envMap;
            cloned.envMapIntensity = 1.85;
            cloned.emissive.lerp(new THREE.Color("#5a3b1a"), 0.22);
            cloned.emissiveIntensity = Math.max(cloned.emissiveIntensity, 0.36);
          }
          return cloned;
        };
        mesh.material = Array.isArray(mesh.material)
          ? mesh.material.map(cloneMaterial)
          : cloneMaterial(mesh.material);
        mesh.renderOrder = 3;
      });
      this.innerHand.visible = false;
      this.haloGroup.add(haloGlb);
    });
    this.innerBar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 1.0, 8),
      new THREE.MeshBasicMaterial({
        color: PALETTE.cyan,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.innerBar.rotation.z = -Math.PI / 2;
    this.innerBar.scale.set(1, 0.72, 1);
    this.innerBar.position.set(1.69, 0, 0);
    this.clockInnerPivot.add(this.innerHand, this.innerBar, this.haloGroup);

    clockRoot.add(this.clockOuterPivot, this.clockInnerPivot);
    clockRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
        obj.renderOrder = 3;
      }
    });
    this.dilationRoot.visible = false;
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("photoid-time");
  }

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.pendingEntryReset = true;
    this.lastMode = state.photoidMode;
    if (state.photoidMode === "dilation") this.lastFocusCounter = -1;
    this.lastReplayCounter = state.photoidReplayCounter;
    this.lastCycle = 0;
    const isStrike = state.photoidMode === "strike";
    this.starRoot.visible = isStrike;
    this.dilationRoot.visible = !isStrike;
    const aspect = ctx.viewportW / Math.max(1, ctx.viewportH);
    if (isStrike && aspect < 0.85) {
      this.strikeTarget.set(0.45, -0.32, 0);
      ctx.flyToPoint(this.strikeTarget, 13.8, this.strikeBroadsideDir);
    } else if (isStrike) {
      this.strikeTarget.set(0, 0, 0);
    }
    this.starMesh.visible = true;
    this.starMesh.scale.setScalar(1);
    this.starMat.uniforms.uRupture.value = 0;
    this.starMat.uniforms.uCoreHeat.value = 0;
    this.photoidGroup.visible = isStrike;
    this.photoidGroup.position.set(-4.45, 0, 0);
    this.exitJetMesh.visible = false;
    this.remnantCore.visible = false;
    this.remnantNebula.visible = false;
    this.plasmaShell.visible = false;
    this.shockShell.visible = false;
    this.equatorialShockRing.visible = false;
    this.debrisStream.visible = false;
    this.doomedOrbitRing.visible = true;
    (this.doomedOrbitRing.material as THREE.LineBasicMaterial).opacity = 0.22;
    this.doomedPlanetMesh.rotation.set(0, 0, 0);
    this.doomedPlanetMat.uniforms.uScorch.value = PHOTOID_RESTING_EMISSIVE_INTENSITY;
    this.innerClockAngle = 0;
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    this.lastElapsed = elapsed;
    if (this.pendingEntryReset) {
      this.replayOffset = elapsed;
      this.pendingEntryReset = false;
    }
    if (state.photoidReplayCounter !== this.lastReplayCounter) {
      this.lastReplayCounter = state.photoidReplayCounter;
      this.replayOffset = this.lastElapsed;
    }

    const isStrike = state.photoidMode === "strike";
    this.starRoot.visible = isStrike;
    this.dilationRoot.visible = !isStrike;

    const aspect = ctx.viewportW / Math.max(1, ctx.viewportH);
    const portraitClockScale = aspect < 0.85 ? THREE.MathUtils.clamp(aspect * 1.36, 0.62, 1.0) : 1.0;
    this.clockRoot.scale.setScalar(portraitClockScale);

    if (state.photoidMode !== this.lastMode || state.photoidFocusCounter !== this.lastFocusCounter) {
      this.lastMode = state.photoidMode;
      this.lastFocusCounter = state.photoidFocusCounter;
      if (isStrike) {
        const isPortrait = aspect < 0.85;
        this.strikeTarget.set(isPortrait ? 0.45 : 0, isPortrait ? -0.32 : 0, 0);
        ctx.flyToPoint(
          this.strikeTarget,
          isPortrait ? 13.8 : 8.4,
          this.strikeBroadsideDir,
        );
      } else {
        ctx.flyToPoint(
          this.dilationTarget,
          aspect < 0.85 ? 8.8 : 5.6,
          this.dilationFrameDir,
        );
      }
    }

    const simElapsed = Math.max(0, elapsed - this.replayOffset);
    const effMassExp = Number.isFinite(state.photoidMassExp)
      ? state.photoidMassExp
      : PHOTOID_CANONICAL_STRIKE.massExp;
    const effSpeedNines = Number.isFinite(state.photoidSpeedNines)
      ? state.photoidSpeedNines
      : PHOTOID_CANONICAL_STRIKE.speedNines;
    if (
      effMassExp !== this.cachedMassExp ||
      effSpeedNines !== this.cachedSpeedNines
    ) {
      this.cachedMassExp = effMassExp;
      this.cachedSpeedNines = effSpeedNines;
      this.cachedMetrics = computePhotoidImpactFromExponent(
        effMassExp,
        effSpeedNines,
      );
    }
    const metrics = this.cachedMetrics;

    if (isStrike) {
      // 10.5s multi-stage core-outward disruption cycle
      const period = 10.5;
      const cycle = (simElapsed / period) % 1;
      this.lastCycle = cycle;
      syncPhotoidConsequence(
        cycle,
        "strike",
        metrics.canUnbindSun,
        metrics.ratioToSunBinding,
        state.testMode,
      );
      // Pass continuously into the stellar core right at impact (no mid-air pause at x = +0.05)
      const approachFrac = Math.min(1, cycle / 0.205);
      this.photoidGroup.visible = cycle < 0.205;
      this.photoidGroup.position.set(-4.45 + approachFrac * 4.47, 0, 0);

      const beamWidth = Math.max(
        0.12,
        0.58 / Math.pow(Math.log10(metrics.gamma + 1) + 1, 0.85),
      );
      this.wakeCone.scale.set(beamWidth, 1, beamWidth);

      const energyStrength = Math.min(1, Math.log10(metrics.ratioToSunBinding * 100 + 1) / 3);
      const penetration = cycle >= 0.17 && cycle < 0.27 ? (cycle - 0.17) / 0.10 : 0;
      const rupturePhase = metrics.canUnbindSun
        ? THREE.MathUtils.clamp((cycle - 0.24) / 0.24, 0, 1)
        : energyStrength > 0.35
          ? THREE.MathUtils.clamp((cycle - 0.22) / 0.16, 0, 0.12 * energyStrength)
          : 0;
      const breakoutPhase = THREE.MathUtils.clamp((cycle - 0.45) / 0.50, 0, 1);

      // Stage 2: Antipodal +X breakout jet exiting stellar hemisphere ONLY on star-unbinding strikes
      this.exitJetMesh.visible = metrics.canUnbindSun && cycle >= 0.21 && cycle < 0.48;
      if (this.exitJetMesh.visible) {
        const jp = (cycle - 0.21) / 0.27;
        this.exitJetMat.uniforms.uProgress.value = jp;
        this.exitJetMat.uniforms.uOpacity.value = Math.sin(jp * Math.PI) * 0.92;
        this.exitJetMesh.scale.set(0.68 + jp * 1.32, 0.58 + jp * 0.58, 0.58 + jp * 0.58);
      }

      // Stage 3 & 4: Core-outward swelling & >50,000 K UV cracks proportional to impact energy
      this.starMat.uniforms.uRupture.value = rupturePhase;
      this.starMat.uniforms.uCoreHeat.value =
        penetration > 0
          ? penetration * (metrics.canUnbindSun ? 0.85 : 0.22 * energyStrength)
          : metrics.canUnbindSun
            ? Math.max(0, 1 - breakoutPhase * 1.2) * rupturePhase
            : 0;

      const starDissolveT = metrics.canUnbindSun
        ? THREE.MathUtils.smoothstep(breakoutPhase, 0.14, 0.26)
        : 0;
      const starDissolved = starDissolveT >= 0.99;
      this.starMesh.visible = !starDissolved;
      if (this.starMesh.visible) {
        const pulseAmt = metrics.canUnbindSun ? 0.05 : 0.012 * energyStrength;
        const pulse =
          penetration > 0 ? 1 + Math.sin(penetration * 28) * pulseAmt + penetration * pulseAmt * 1.4 : 1;
        const shatterSwell = metrics.canUnbindSun ? breakoutPhase * 1.15 : rupturePhase * 0.08;
        this.starMesh.scale.setScalar(pulse + shatterSwell);
      }
      this.remnantCore.visible = metrics.canUnbindSun && breakoutPhase > 0.08;
      this.remnantNebula.visible = this.remnantCore.visible;
      if (this.remnantCore.visible) {
        const remDecay = 1 - 0.50 * THREE.MathUtils.smoothstep(breakoutPhase, 0.45, 1.0);
        const remPulse = 0.90 + 0.10 * Math.sin(elapsed * 7.5);
        const remFade = Math.max(0.42, remDecay * remPulse);
        this.remnantCore.scale.setScalar(
          1.05 + (1.0 - breakoutPhase) * 0.55 + 0.08 * Math.sin(elapsed * 5.2),
        );
        (this.remnantCore.material as THREE.ShaderMaterial).uniforms.uOpacity.value = Math.max(
          0.42,
          0.95 * remFade,
        );
        const nebExpand = 0.72 + breakoutPhase * 1.45;
        this.remnantNebula.scale.setScalar(nebExpand);
        this.remnantNebulaMat.uniforms.uOpacity.value = Math.max(
          0.34,
          0.62 * (1 - 0.42 * breakoutPhase),
        );
      }

      (this.starCorona.material as THREE.SpriteMaterial).opacity =
        0.42 * (1 - 0.88 * starDissolveT);
      if (this.starCoronaShell.material instanceof THREE.ShaderMaterial && this.starCoronaShell.material.uniforms.uOpacity) {
        this.starCoronaShell.material.uniforms.uOpacity.value = 0.55 * (1 - starDissolveT);
      }
      this.starProminences.scale.setScalar(0.62 * (1 + rupturePhase * energyStrength));
      if (this.starProminences instanceof THREE.Mesh) {
        const pm = this.starProminences.material;
        if (pm instanceof THREE.ShaderMaterial && pm.uniforms.uOpacity) {
          pm.uniforms.uOpacity.value = 0.72 * (1 - starDissolveT);
        }
      } else {
        for (const ch of this.starProminences.children) {
          const pm = (ch as THREE.Mesh).material;
          if (pm instanceof THREE.ShaderMaterial && pm.uniforms.uOpacity) {
            pm.uniforms.uOpacity.value = 0.72 * (1 - starDissolveT);
          }
        }
      }

      // Volumetric exploding solar fireball + expanding blast shock ring
      const strength = energyStrength;
      this.plasmaShell.visible = metrics.canUnbindSun && breakoutPhase > 0.01 && breakoutPhase < 0.94;
      if (this.plasmaShell.visible) {
        const pp = breakoutPhase / 0.94;
        this.plasmaShell.scale.setScalar(0.68 + pp * 2.85);
        this.plasmaMat.uniforms.uProgress.value = pp;
        this.plasmaMat.uniforms.uOpacity.value = Math.sin(pp * Math.PI) * 0.62;
      }

      this.shockShell.visible = metrics.canUnbindSun && cycle > 0.42 && breakoutPhase < 0.98 && strength > 0.1;
      const shockMaxSpan = 2.65 + strength * 1.1;
      // Sedov–Taylor similarity in a uniform medium, starting at the photosphere.
      const shockRadius = 0.65 + Math.pow(breakoutPhase, 2 / 5) * shockMaxSpan;
      if (this.shockShell.visible) {
        this.shockShell.scale.setScalar(shockRadius);
        (this.shockShell.material as THREE.ShaderMaterial).uniforms.uOpacity.value =
          Math.sin(breakoutPhase * Math.PI) * 0.46;
      }

      this.equatorialShockRing.visible = metrics.canUnbindSun && cycle >= 0.24 && cycle < 0.88;
      if (this.equatorialShockRing.visible) {
        const ringT = (cycle - 0.24) / 0.64;
        const ringRadius = 0.72 + ringT * (2.9 + strength * 1.25);
        this.equatorialShockRing.scale.setScalar(ringRadius);
        this.equatorialShockMat.uniforms.uOpacity.value =
          Math.sin(ringT * Math.PI) * (0.48 * (1 - ringT * 0.35));
      }

      this.debrisStream.visible = metrics.canUnbindSun && breakoutPhase > 0.02;
      this.debrisMat.uniforms.uPostCycle.value = breakoutPhase;

      // Subtle bounded parallax bob on distant companion stars (zero cumulative drift)
      for (let i = 0; i < this.companionStars.length; i++) {
        const cs = this.companionStars[i];
        cs.position.y = (this.companionBaseY[i] ?? 0) + Math.sin(elapsed * 0.25 + i * 2.1) * 0.05;
      }

      // Blaauw (1961) slingshot on ΔM > M/2: break circular orbit at breakoutPhase = 0.14 (cycle = 0.52)
      const orbitOmega = 0.42;
      const orbitR = 1.72;
      const orbitTiltY = 0.14;
      const unbindCycle = 0.52;
      if (metrics.canUnbindSun && breakoutPhase > 0.14) {
        const cycleIndex = Math.floor(simElapsed / period);
        const tUnbind = this.replayOffset + (cycleIndex + unbindCycle) * period;
        const tau = Math.max(0, (cycle - unbindCycle) * period);
        const ang0 = tUnbind * orbitOmega + 0.95;
        const cos0 = Math.cos(ang0);
        const sin0 = Math.sin(ang0);
        // Exact position r0 and tangential orbital velocity v0 at unbinding
        const r0x = cos0 * orbitR;
        const r0y = sin0 * orbitTiltY;
        const r0z = sin0 * orbitR;
        const v0x = -sin0 * orbitR * orbitOmega;
        const v0y = cos0 * orbitTiltY * orbitOmega;
        const v0z = cos0 * orbitR * orbitOmega;
        const r0Len = Math.hypot(r0x, r0y, r0z);
        const erx = r0x / r0Len;
        const ery = r0y / r0Len;
        const erz = r0z / r0Len;
        // Radial Sedov-Taylor blast-wave impulse smooth ramp once shock engulfs r = 1.72
        const vrImmediate = 0.14;
        const vrBlast = 0.28;
        const tauBlast = 0.55;
        const blastDisp =
          vrImmediate * tau + vrBlast * (tau - tauBlast * (1 - Math.exp(-tau / tauBlast)));
        this.doomedPlanetMesh.position.set(
          r0x + v0x * tau + erx * blastDisp,
          r0y + v0y * tau + ery * blastDisp,
          r0z + v0z * tau + erz * blastDisp,
        );
        // Accelerating chaotic tumble as shock front impacts the unbound world
        this.doomedPlanetMesh.rotation.set(
          Math.sin(tau * 1.9) * Math.min(1.0, tau * 0.55) * 0.68,
          elapsed * 0.7 + tau * tau * 0.85,
          tau * 1.35,
        );
        // Intense crust scorch on shock impact, cooling toward dark ember as planet escapes
        const shockPeak = THREE.MathUtils.clamp((shockRadius - 1.35) / 0.75, 0, 1);
        const coolFactor = 0.14 + 0.86 * Math.exp(-tau * 0.58);
        this.doomedPlanetMat.uniforms.uScorch.value =
          PHOTOID_RESTING_EMISSIVE_INTENSITY + shockPeak * 3.1 * coolFactor;
      } else {
        const pAng = elapsed * orbitOmega + 0.95;
        this.doomedPlanetMesh.position.set(
          Math.cos(pAng) * orbitR,
          Math.sin(pAng) * orbitTiltY,
          Math.sin(pAng) * orbitR,
        );
        this.doomedPlanetMesh.rotation.set(0, elapsed * 0.7, 0);
        const scorch =
          metrics.canUnbindSun && shockRadius > 1.45
            ? THREE.MathUtils.clamp((shockRadius - 1.45) / 0.85, 0, 1) * (1 - breakoutPhase * 0.35)
            : 0;
        this.doomedPlanetMat.uniforms.uScorch.value =
          PHOTOID_RESTING_EMISSIVE_INTENSITY + scorch * 2.4;
      }
      const orbitOpacity = 0.22 * (1 - starDissolveT);
      (this.doomedOrbitRing.material as THREE.LineBasicMaterial).opacity = orbitOpacity;
      this.doomedOrbitRing.visible = orbitOpacity > 0.002;
    } else {
      // Mode B: Relativistic Time Dilation (SR velocity + Schwarzschild gravity well, clocks always visible)
      syncPhotoidConsequence(0, "dilation", false, 0, state.testMode);
      const rs = state.dilationRsRatio;
      this.gargantuaGroup.visible = rs > 0.02;
      this.horizonOccluder.visible = rs > 0.08;
      this.clockRoot.visible = true;
      if (this.gargantuaGroup.visible) {
        this.gargantuaHandle.material.uniforms.uTime.value = elapsed;
        this.gargantuaHandle.material.uniforms.uMaxSteps.value =
          state.performanceMode === "eco" ? 42 : ctx.isSoftwareRenderer ? 46 : 60;
        // Decouple physical Schwarzschild ISCO disk velocity (~0.56c) from test-clock orbital radius slider
        this.gargantuaHandle.material.uniforms.uBetaMax.value = 0.56;
        this.gargantuaHandle.material.uniforms.uOpacity.value =
          rs > 0.08 ? 1.0 : THREE.MathUtils.clamp((rs - 0.02) / 0.06, 0, 1);
        this.gargantuaHandle.material.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;
        this.gargantuaGroup.scale.setScalar((0.56 + rs * 0.32) * portraitClockScale);
      }

      // Dynamic Schwarzschild test clock orbit shrinks as r_s / r approaches the horizon
      const innerR = THREE.MathUtils.lerp(2.14, 1.18, THREE.MathUtils.clamp(rs / 0.98, 0, 1));
      this.innerRing.scale.set(innerR, innerR, 1);
      this.innerHand.position.set(innerR, 0, 0);
      this.haloGroup.position.set(innerR, 0, 0);
      const barStart = innerR * 0.58;
      const barLen = Math.max(0.18, innerR - barStart);
      this.innerBar.scale.set(1, barLen, 1);
      this.innerBar.position.set(barStart + barLen * 0.5, 0, 0);

      // Exact Schwarzschild gravitational dilation for the static hovering clock at r_s / r
      const grRate = hoveringClockRate(rs);
      this.clockOuterPivot.rotation.y = -elapsed * 0.92;
      this.innerClockAngle -= dt * (0.92 * grRate);
      this.clockInnerPivot.rotation.y = this.innerClockAngle;

      const ui = UI_STRINGS[state.locale];
      const cs = portraitClockScale;
      const farCos = Math.cos(this.clockOuterPivot.rotation.y);
      const farSin = Math.sin(this.clockOuterPivot.rotation.y);
      this.tmpClockPosA.set(2.56 * cs * farCos, 0.32, -2.56 * cs * farSin);
      const farScr = ctx.projectToScreen(this.tmpClockPosA);
      labelsOut.push(this.labels.project("photoid-clock-far", ui.sceneLabels.clockFar, farScr, false, "1.000×"));

      const horCos = Math.cos(this.clockInnerPivot.rotation.y);
      const horSin = Math.sin(this.clockInnerPivot.rotation.y);
      this.tmpClockPosB.set(innerR * 1.06 * cs * horCos, -0.18, -innerR * 1.06 * cs * horSin);
      const horScr = ctx.projectToScreen(this.tmpClockPosB);
      if (this.lastRate !== grRate) {
        this.lastRate = grRate;
        this.rateSub = `${grRate.toFixed(3)}×`;
      }
      labelsOut.push(this.labels.project("photoid-clock-horizon", ui.sceneLabels.clockHorizon, horScr, true, this.rateSub));
    }
  }

  onResize(dpr: number): void {
    this.debrisMat.uniforms.uPixelRatio.value = Math.min(dpr, 2);
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const modeValid = state.photoidMode === "strike" || state.photoidMode === "dilation";
    const impact = computePhotoidImpactFromExponent(
      state.photoidMassExp,
      state.photoidSpeedNines,
    );
    const dilation = computeTimeDilation(state.dilationSpeedNines, state.dilationRsRatio);
    const exclusiveRoot = this.starRoot.visible !== this.dilationRoot.visible;
    return {
      actId: this.actId,
      ready: !this.disposed && modeValid && exclusiveRoot,
      metrics: {
        photoidMode: state.photoidMode,
        gamma: Number.isFinite(impact.gamma) ? Number(impact.gamma.toExponential(2)) : -1,
        kineticRatio: Number.isFinite(impact.ratioToSunBinding)
          ? Number(impact.ratioToSunBinding.toExponential(2))
          : -1,
        canUnbindSun: impact.canUnbindSun,
        strikeCycle: Number(this.lastCycle.toFixed(3)),
        starDestroyedVisible:
          this.starRoot.visible &&
          (this.exitJetMesh.visible ||
            this.plasmaShell.visible ||
            this.debrisStream.visible ||
            this.remnantCore.visible),
        properTimeRate: Number.isFinite(dilation.properTimeRate)
          ? Number(dilation.properTimeRate.toExponential(3))
          : -1,
        starVisible: this.starRoot.visible,
        dilationVisible: this.dilationRoot.visible,
      },
      invariants: [
        {
          id: "photoid.valid_mode",
          ok: modeValid,
          actual: state.photoidMode,
          expected: "strike | dilation",
          severity: "error",
        },
        {
          id: "photoid.exclusive_mode_groups",
          ok: exclusiveRoot,
          actual: `${this.starRoot.visible}/${this.dilationRoot.visible}`,
          expected: "exactly one of starRoot/dilationRoot visible",
          severity: "error",
        },
        {
          id: "photoid.finite_relativity",
          ok: Number.isFinite(impact.gamma) && Number.isFinite(dilation.properTimeRate),
          actual: Number.isFinite(impact.gamma) && Number.isFinite(dilation.properTimeRate),
          expected: "finite Lorentz & Schwarzschild factors",
          severity: "error",
        },
      ],
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    ctx.disposeTree(this.group);
  }
}
