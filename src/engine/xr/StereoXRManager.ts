/**
 * Unified 3D Glasses & WebXR Manager for Ephemeris (v33.0.0).
 *
 * Supports:
 *  - WebXR `immersive-vr` (Meta Quest 3/3S, Apple Vision Pro, Pico 4, SteamVR)
 *    with `xrRig` parenting, Three.js r187 `reversedDepthBuffer` toggling, controller laser rays,
 *    thumbstick locomotion + snap-turn, trigger act switching, and a floating diegetic HUD slate.
 *  - Side-by-Side (SBS) 3D Stereo (XREAL / Rokid / Viture AR glasses, 3D TVs, Cardboard).
 *  - Dubois (2001/2009) Color-Preserving Red-Cyan Anaglyph 3D using HDR linear offscreen targets
 *    with Khronos PBR Neutral tone-mapping before Dubois mixing.
 *  - Optional Mobile Gyroscope 360° look (with iOS `requestPermission` guard).
 */

import * as THREE from "three";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { UI_STRINGS } from "../../content/uiStrings";
import type { ActId, ObservatoryState, StereoMode } from "../../state/observatoryStore";
import { useObservatoryStore } from "../../state/observatoryStore";

export const STEREO_IPD_MIN_MM = 56;
export const STEREO_IPD_MAX_MM = 74;
export const STEREO_DEPTH_MIN = 0.5;
export const STEREO_DEPTH_MAX = 2.0;

/**
 * Computes a comfortable stereo camera eye separation scaled to scene focus distance
 * so parallax stays within Panum's fusion zone from the 3.5 m Droplet to the 50-unit Solar System.
 */
export function computeStereoEyeSep(
  ipdMm: number,
  focusDist: number,
  depthScale: number,
): number {
  const safeIpd = Math.max(STEREO_IPD_MIN_MM, Math.min(STEREO_IPD_MAX_MM, ipdMm));
  const safeDepth = Math.max(STEREO_DEPTH_MIN, Math.min(STEREO_DEPTH_MAX, depthScale));
  const safeFocus = Math.max(0.5, focusDist);
  const raw = (safeIpd / 1000) * (safeFocus * 0.18) * safeDepth;
  const maxSep = Math.min(1.6, safeFocus * 0.055);
  return Math.max(0.004, Math.min(maxSep, raw));
}

/**
 * Eric Dubois (2001/2009) least-squares color-preserving Red-Cyan anaglyph projection.
 * Minimizes retinal rivalry compared to naive R / GB channel masking.
 */
export function applyDuboisMatrix(
  left: [number, number, number],
  right: [number, number, number],
): [number, number, number] {
  const [lr, lg, lb] = left;
  const [rr, rg, rb] = right;
  const outR =
    0.4561 * lr +
    0.500484 * lg +
    0.176381 * lb -
    0.0434706 * rr -
    0.0879388 * rg -
    0.00155529 * rb;
  const outG =
    -0.0400822 * lr -
    0.0378246 * lg -
    0.0157589 * lb +
    0.378476 * rr +
    0.73364 * rg -
    0.0184503 * rb;
  const outB =
    -0.0152161 * lr -
    0.0205971 * lg -
    0.00546856 * lb -
    0.0721527 * rr -
    0.112961 * rg +
    1.2264 * rb;
  return [
    Math.max(0, Math.min(1, outR)),
    Math.max(0, Math.min(1, outG)),
    Math.max(0, Math.min(1, outB)),
  ];
}

export const DUBOIS_ANAGLYPH_SHADER = {
  uniforms: {
    tLeft: { value: null as THREE.Texture | null },
    tRight: { value: null as THREE.Texture | null },
    uExposure: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tLeft;
    uniform sampler2D tRight;
    uniform float uExposure;
    varying vec2 vUv;

    // Red-cyan Dubois anaglyph intentionally uses Khronos PBR Neutral (zero inset-matrix cross-bleed into opposite eye channel)
    vec3 pbrNeutralToneMapping(vec3 color) {
      const float StartCompression = 0.8 - 0.04;
      const float Desaturation = 0.15;
      float x = min(color.r, min(color.g, color.b));
      float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
      color -= offset;
      float peak = max(color.r, max(color.g, color.b));
      if (peak < StartCompression) return color;
      float d = 1.0 - StartCompression;
      float newPeak = 1.0 - d * d / (peak + d - StartCompression);
      color *= newPeak / max(peak, 1e-6);
      float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
      return mix(color, vec3(newPeak), g);
    }

    vec3 linearToSrgb(vec3 c) {
      c = clamp(c, vec3(0.0), vec3(1.0));
      vec3 lo = c * 12.92;
      vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
      return mix(lo, hi, step(vec3(0.0031308), c));
    }

    float ign(vec2 p) {
      return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
    }

    void main() {
      vec3 linL = max(texture2D(tLeft, vUv).rgb * uExposure, vec3(0.0));
      vec3 linR = max(texture2D(tRight, vUv).rgb * uExposure, vec3(0.0));
      vec3 sL = linearToSrgb(pbrNeutralToneMapping(linL));
      vec3 sR = linearToSrgb(pbrNeutralToneMapping(linR));

      float r = dot(vec3(0.456100, 0.500484, 0.176381), sL)
              + dot(vec3(-0.0434706, -0.0879388, -0.00155529), sR);
      float g = dot(vec3(-0.0400822, -0.0378246, -0.0157589), sL)
              + dot(vec3(0.378476, 0.733640, -0.0184503), sR);
      float b = dot(vec3(-0.0152161, -0.0205971, -0.00546856), sL)
              + dot(vec3(-0.0721527, -0.112961, 1.226400), sR);

      float n1 = ign(gl_FragCoord.xy);
      float n2 = ign(gl_FragCoord.xy + vec2(17.0, 31.0));
      float dither = (n1 + n2 - 1.0) * (1.0 / 255.0);

      gl_FragColor = vec4(clamp(vec3(r, g, b) + dither, vec3(0.0), vec3(1.0)), 1.0);
    }
  `,
};

type DeviceOrientationPermissionCtor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

export interface StereoXRCallbacks {
  getControlsTarget: (out: THREE.Vector3) => THREE.Vector3;
  setControlsEnabled: (enabled: boolean) => void;
  restoreAfterXR: (savedPos: THREE.Vector3, savedTarget: THREE.Vector3) => void;
  getActCameraPreset?: (
    act: ActId,
  ) => { pos: [number, number, number]; target: [number, number, number] } | null;
  isSoftwareRenderer: boolean;
}

type CameraWithReversedDepth = THREE.PerspectiveCamera & { _reversedDepth?: boolean };

export class StereoXRManager {
  readonly xrRig = new THREE.Group();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly callbacks: StereoXRCallbacks;

  private readonly stereoCamera = new THREE.StereoCamera();
  private readonly anaglyphScene = new THREE.Scene();
  private readonly anaglyphCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly anaglyphQuadGeo: THREE.PlaneGeometry;
  private readonly anaglyphMat: THREE.ShaderMaterial;
  private readonly anaglyphQuad: THREE.Mesh;
  private rtLeft: THREE.WebGLRenderTarget | null = null;
  private rtRight: THREE.WebGLRenderTarget | null = null;
  private rtW = 0;
  private rtH = 0;

  private activeSession: XRSession | null = null;
  private prevReversedDepth = false;
  private prevCameraReversedDepth = false;
  private savedCamPos = new THREE.Vector3();
  private savedControlsTarget = new THREE.Vector3();
  private lastXrAct: ActId | null = null;
  private snapTurnCooldown = 0;

  private xrControllers: THREE.XRTargetRaySpace[] = [];
  private xrRayGeo: THREE.BufferGeometry | null = null;
  private xrRayMat: THREE.LineBasicMaterial | null = null;
  private vrHudCanvas: HTMLCanvasElement | null = null;
  private vrHudTex: THREE.CanvasTexture | null = null;
  private vrHudMat: THREE.MeshBasicMaterial | null = null;
  private vrHudMesh: THREE.Mesh | null = null;
  private vrHudKey = "";

  // Mobile gyroscope 360° look
  private gyroActive = false;
  private gyroHasBase = false;
  private readonly gyroBaseQuat = new THREE.Quaternion();
  private readonly gyroCurrentQuat = new THREE.Quaternion();
  private readonly gyroTargetQuat = new THREE.Quaternion();
  private readonly gyroEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly gyroQ1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  private readonly gyroQ0 = new THREE.Quaternion();
  private readonly gyroZAxis = new THREE.Vector3(0, 0, 1);

  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpNdc = new THREE.Vector2();
  private disposed = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    callbacks: StereoXRCallbacks,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.callbacks = callbacks;

    this.xrRig.name = "ephemeris-xr-rig";
    this.xrRig.add(camera);
    this.scene.add(this.xrRig);

    this.anaglyphQuadGeo = new THREE.PlaneGeometry(2, 2);
    this.anaglyphMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(DUBOIS_ANAGLYPH_SHADER.uniforms),
      vertexShader: DUBOIS_ANAGLYPH_SHADER.vertexShader,
      fragmentShader: DUBOIS_ANAGLYPH_SHADER.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.anaglyphQuad = new THREE.Mesh(this.anaglyphQuadGeo, this.anaglyphMat);
    this.anaglyphQuad.frustumCulled = false;
    this.anaglyphScene.add(this.anaglyphQuad);

    this.renderer.xr.enabled = true;
    this.probeXRSupport();
  }

  private probeXRSupport(): void {
    const store = useObservatoryStore.getState();
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr || typeof xr.isSessionSupported !== "function") {
      store.setXrRuntime({ xrSupported: false, xrStatus: "idle", xrError: null });
      return;
    }
    void xr
      .isSessionSupported("immersive-vr")
      .then((supported) => {
        if (!this.disposed) {
          useObservatoryStore.getState().setXrRuntime({
            xrSupported: Boolean(supported),
            xrStatus: "idle",
            xrError: null,
          });
        }
      })
      .catch(() => {
        if (!this.disposed) {
          useObservatoryStore.getState().setXrRuntime({
            xrSupported: false,
            xrStatus: "idle",
            xrError: null,
          });
        }
      });
  }

  private positionRigForAct(act: ActId, camPos: THREE.Vector3, lookTarget: THREE.Vector3): void {
    if (act === "surface-sky") {
      this.xrRig.position.set(0, 0.25, 14.2);
      this.xrRig.rotation.set(0, 0, 0);
      return;
    }
    this.xrRig.position.copy(camPos);
    this.tmpDir.copy(lookTarget).sub(camPos);
    this.tmpDir.y = 0;
    if (this.tmpDir.lengthSq() > 1e-4) {
      const yaw = Math.atan2(-this.tmpDir.x, -this.tmpDir.z);
      this.xrRig.rotation.set(0, yaw, 0);
    } else {
      this.xrRig.rotation.set(0, 0, 0);
    }
  }

  private ensureVrHudSlate(): void {
    if (this.vrHudMesh) return;
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 224;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const geo = new THREE.PlaneGeometry(0.68, 0.2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 1.18, -1.35);
    mesh.rotation.x = -0.22;
    mesh.renderOrder = 999;
    this.vrHudCanvas = canvas;
    this.vrHudTex = tex;
    this.vrHudMat = mat;
    this.vrHudMesh = mesh;
    this.xrRig.add(mesh);
  }

  private updateVrHudSlate(state: ObservatoryState): void {
    if (!this.vrHudCanvas || !this.vrHudTex) return;
    const key = `${state.act}|${state.locale}|${state.depth}`;
    if (key === this.vrHudKey) return;
    this.vrHudKey = key;

    const ctx = this.vrHudCanvas.getContext("2d");
    if (!ctx) return;
    const w = this.vrHudCanvas.width;
    const h = this.vrHudCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "rgba(8, 12, 22, 0.84)";
    ctx.strokeStyle = "rgba(227, 180, 105, 0.65)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(8, 8, w - 16, h - 16, 28);
    ctx.fill();
    ctx.stroke();

    const actMeta = OBSERVATORY_ACTS.find((a) => a.id === state.act) ?? OBSERVATORY_ACTS[0];
    const ui = UI_STRINGS[state.locale];
    ctx.fillStyle = "#e3b469";
    ctx.font = "600 28px system-ui, sans-serif";
    ctx.fillText(
      `${actMeta.index} / ${OBSERVATORY_ACTS.length}  ·  ${ui.depthLabels[state.depth].short}`,
      40,
      62,
    );
    ctx.fillStyle = "#eef2f8";
    ctx.font = "600 38px system-ui, sans-serif";
    ctx.fillText(actMeta.title[state.locale].slice(0, 32), 40, 120);
    ctx.fillStyle = "#8ca0b8";
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText(ui.stereo.vrHudHint.slice(0, 56), 40, 174);
    this.vrHudTex.needsUpdate = true;
  }

  private setupControllers(): void {
    this.teardownControllers();
    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -4.5),
    ]);
    const rayMat = new THREE.LineBasicMaterial({
      color: "#6ec4db",
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.xrRayGeo = rayGeo;
    this.xrRayMat = rayMat;

    for (let i = 0; i < 2; i++) {
      const ctrl = this.renderer.xr.getController(i);
      const line = new THREE.Line(rayGeo, rayMat);
      line.name = `xr-ray-${i}`;
      ctrl.add(line);
      const dir: -1 | 1 = i === 0 ? -1 : 1;
      const onSelect = () => {
        useObservatoryStore.getState().stepAct(dir);
      };
      ctrl.userData.__ephemerisSelect = onSelect;
      ctrl.addEventListener("selectstart", onSelect);
      this.xrRig.add(ctrl);
      this.xrControllers.push(ctrl);
    }
  }

  private teardownControllers(): void {
    for (const ctrl of this.xrControllers) {
      const fn = ctrl.userData.__ephemerisSelect as (() => void) | undefined;
      if (fn) ctrl.removeEventListener("selectstart", fn);
      ctrl.clear();
      this.xrRig.remove(ctrl);
    }
    this.xrControllers.length = 0;
    this.xrRayGeo?.dispose();
    this.xrRayMat?.dispose();
    this.xrRayGeo = null;
    this.xrRayMat = null;
  }

  private removeVrHudSlate(): void {
    if (this.vrHudMesh) {
      this.xrRig.remove(this.vrHudMesh);
      this.vrHudMesh.geometry.dispose();
      this.vrHudMesh = null;
    }
    this.vrHudMat?.dispose();
    this.vrHudMat = null;
    this.vrHudTex?.dispose();
    this.vrHudTex = null;
    this.vrHudCanvas = null;
    this.vrHudKey = "";
  }

  private onSessionEnd = (): void => {
    this.activeSession?.removeEventListener("end", this.onSessionEnd);
    this.activeSession = null;
    this.teardownControllers();
    this.removeVrHudSlate();
    this.lastXrAct = null;

    // Restore Three.js r187 reversed depth state
    this.renderer.state.buffers.depth.setReversed(this.prevReversedDepth);
    (this.camera as CameraWithReversedDepth)._reversedDepth = this.prevCameraReversedDepth;

    this.xrRig.position.set(0, 0, 0);
    this.xrRig.rotation.set(0, 0, 0);
    this.xrRig.quaternion.identity();
    this.camera.clearViewOffset();
    this.camera.position.copy(this.savedCamPos);
    this.callbacks.setControlsEnabled(true);
    this.callbacks.restoreAfterXR(this.savedCamPos, this.savedControlsTarget);

    const store = useObservatoryStore.getState();
    store.setStereoMode("off");
    store.setXrRuntime({ xrStatus: "idle", xrError: null });
  };

  async enterXR(): Promise<boolean> {
    if (this.disposed) return false;
    const store = useObservatoryStore.getState();
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr || typeof xr.requestSession !== "function") {
      store.setXrRuntime({ xrSupported: false, xrStatus: "unsupported", xrError: null });
      return false;
    }
    if (this.activeSession) return true;

    store.setXrRuntime({ xrStatus: "requesting", xrError: null });
    this.releaseGyro();
    try {
      const session = await xr.requestSession("immersive-vr", {
        optionalFeatures: ["local-floor", "bounded-floor"],
      });
      if (this.disposed) {
        await session.end().catch(() => {});
        return false;
      }

      this.savedCamPos.copy(this.camera.position);
      this.callbacks.getControlsTarget(this.savedControlsTarget);
      this.callbacks.setControlsEnabled(false);
      this.camera.clearViewOffset();

      // Disable reversed depth for XRView standard GL projections in Three.js r187
      this.prevReversedDepth = this.renderer.state.buffers.depth.getReversed();
      this.prevCameraReversedDepth = Boolean(
        (this.camera as CameraWithReversedDepth)._reversedDepth,
      );
      this.renderer.state.buffers.depth.setReversed(false);
      (this.camera as CameraWithReversedDepth)._reversedDepth = false;

      this.renderer.xr.setReferenceSpaceType("local-floor");
      this.renderer.xr.setFramebufferScaleFactor(
        this.callbacks.isSoftwareRenderer ? 0.75 : 1.0,
      );
      await this.renderer.xr.setSession(session);

      this.activeSession = session;
      session.addEventListener("end", this.onSessionEnd);
      this.disposeAnaglyphTargets();

      const curState = useObservatoryStore.getState();
      this.positionRigForAct(curState.act, this.savedCamPos, this.savedControlsTarget);
      this.lastXrAct = curState.act;
      this.camera.position.set(0, 0, 0);
      this.camera.quaternion.identity();

      this.setupControllers();
      this.ensureVrHudSlate();
      this.updateVrHudSlate(curState);

      curState.setStereoMode("xr");
      curState.setXrRuntime({ xrStatus: "presenting", xrError: null });
      return true;
    } catch (err) {
      this.renderer.state.buffers.depth.setReversed(this.prevReversedDepth);
      (this.camera as CameraWithReversedDepth)._reversedDepth = this.prevCameraReversedDepth;
      this.callbacks.setControlsEnabled(true);
      const message = err instanceof Error ? err.message : "WebXR error";
      useObservatoryStore.getState().setXrRuntime({
        xrStatus: "error",
        xrError: message,
      });
      return false;
    }
  }

  async exitXR(): Promise<void> {
    if (this.activeSession) {
      await this.activeSession.end().catch(() => {});
    }
  }

  updateXR(dt: number, state: ObservatoryState): void {
    if (!this.renderer.xr.isPresenting) return;
    if (state.act !== this.lastXrAct) {
      this.lastXrAct = state.act;
      const preset = this.callbacks.getActCameraPreset?.(state.act);
      if (preset) {
        this.tmpDir.set(...preset.pos);
        this.tmpTarget.set(...preset.target);
        this.positionRigForAct(state.act, this.tmpDir, this.tmpTarget);
      } else {
        this.callbacks.getControlsTarget(this.tmpTarget);
        this.positionRigForAct(state.act, this.savedCamPos, this.tmpTarget);
      }
    }
    this.updateVrHudSlate(state);

    // Thumbstick locomotion & snap-turn
    const session = this.renderer.xr.getSession();
    if (!session) return;
    this.snapTurnCooldown = Math.max(0, this.snapTurnCooldown - dt);
    const moveSpeed = state.act === "surface-sky" ? 3.2 : 6.0;

    for (const source of session.inputSources) {
      const gp = source.gamepad;
      if (!gp || gp.axes.length < 4) continue;
      const axX = gp.axes[2] ?? 0;
      const axY = gp.axes[3] ?? 0;
      if (source.handedness === "left" && (Math.abs(axX) > 0.16 || Math.abs(axY) > 0.16)) {
        this.camera.getWorldDirection(this.tmpForward);
        this.tmpForward.y = 0;
        if (this.tmpForward.lengthSq() > 1e-5) this.tmpForward.normalize();
        this.tmpRight.crossVectors(this.tmpForward, THREE.Object3D.DEFAULT_UP).normalize();
        this.xrRig.position.addScaledVector(this.tmpForward, -axY * moveSpeed * dt);
        this.xrRig.position.addScaledVector(this.tmpRight, axX * moveSpeed * dt);
      } else if (
        source.handedness === "right" &&
        Math.abs(axX) > 0.65 &&
        this.snapTurnCooldown <= 0
      ) {
        this.xrRig.rotation.y -= Math.sign(axX) * (Math.PI / 6);
        this.snapTurnCooldown = 0.28;
      }
    }
  }

  private syncStereoCameras(
    camera: THREE.PerspectiveCamera,
    state: ObservatoryState,
    target: THREE.Vector3,
    aspectFactor: number,
  ): void {
    camera.clearViewOffset();
    const reversedBuf = this.renderer.state.buffers.depth.getReversed();
    const camWithRev = camera as CameraWithReversedDepth;
    if (Boolean(camWithRev._reversedDepth) !== reversedBuf) {
      camWithRev._reversedDepth = reversedBuf;
      camera.updateProjectionMatrix();
    }
    const focusDist = Math.max(0.5, camera.position.distanceTo(target));
    camera.focus = focusDist;
    this.stereoCamera.aspect = aspectFactor;
    this.stereoCamera.eyeSep = computeStereoEyeSep(
      state.stereoIpdMm,
      focusDist,
      state.stereoDepthScale,
    );
    camera.updateMatrixWorld();
    this.stereoCamera.update(camera);

    // Preserve Three.js r187 reversed depth flag so WebGLRenderer never calls updateProjectionMatrix()
    // and destroys Paul Bourke's off-axis frustum shear on cameraL / cameraR.
    const camL = this.stereoCamera.cameraL as CameraWithReversedDepth;
    const camR = this.stereoCamera.cameraR as CameraWithReversedDepth;
    camL._reversedDepth = reversedBuf;
    camR._reversedDepth = reversedBuf;
    camL.aspect = camera.aspect * aspectFactor;
    camR.aspect = camera.aspect * aspectFactor;
    camL.near = camera.near;
    camL.far = camera.far;
    camL.fov = camera.fov;
    camR.near = camera.near;
    camR.far = camera.far;
    camR.fov = camera.fov;
    camL.projectionMatrixInverse.copy(camL.projectionMatrix).invert();
    camR.projectionMatrixInverse.copy(camR.projectionMatrix).invert();
  }

  renderSBS(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    state: ObservatoryState,
    target: THREE.Vector3,
  ): void {
    this.disposeAnaglyphTargets();
    this.syncStereoCameras(camera, state, target, 0.5);

    const r = this.renderer;
    const prevAutoClear = r.autoClear;
    const halfW = Math.max(1, Math.floor(viewportW / 2));
    const rightW = Math.max(1, viewportW - halfW);

    r.autoClear = false;
    r.setRenderTarget(null);
    r.setScissorTest(true);

    r.setViewport(0, 0, halfW, viewportH);
    r.setScissor(0, 0, halfW, viewportH);
    r.clear(true, true, true);
    r.render(scene, this.stereoCamera.cameraL);

    r.setViewport(halfW, 0, rightW, viewportH);
    r.setScissor(halfW, 0, rightW, viewportH);
    r.clear(true, true, true);
    r.render(scene, this.stereoCamera.cameraR);

    r.setScissorTest(false);
    r.setViewport(0, 0, viewportW, viewportH);
    r.autoClear = prevAutoClear;
  }

  private ensureAnaglyphTargets(
    viewportW: number,
    viewportH: number,
    dpr: number,
    isSoftware: boolean,
  ): void {
    const maxW = isSoftware ? 1280 : 1920;
    const maxH = isSoftware ? 720 : 1080;
    const targetW = Math.max(1, Math.min(maxW, Math.round(viewportW * dpr)));
    const targetH = Math.max(1, Math.min(maxH, Math.round(viewportH * dpr)));
    if (this.rtLeft && this.rtRight && this.rtW === targetW && this.rtH === targetH) {
      return;
    }
    this.disposeAnaglyphTargets();
    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    };
    this.rtLeft = new THREE.WebGLRenderTarget(targetW, targetH, opts);
    this.rtRight = new THREE.WebGLRenderTarget(targetW, targetH, opts);
    this.rtW = targetW;
    this.rtH = targetH;
  }

  disposeAnaglyphTargets(): void {
    this.rtLeft?.dispose();
    this.rtRight?.dispose();
    this.rtLeft = null;
    this.rtRight = null;
    this.rtW = 0;
    this.rtH = 0;
  }

  renderAnaglyph(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    dpr: number,
    isSoftware: boolean,
    state: ObservatoryState,
    target: THREE.Vector3,
  ): void {
    this.ensureAnaglyphTargets(viewportW, viewportH, dpr, isSoftware);
    if (!this.rtLeft || !this.rtRight) {
      this.renderer.render(scene, camera);
      return;
    }
    this.syncStereoCameras(camera, state, target, 1.0);

    const r = this.renderer;
    const prevToneMapping = r.toneMapping;
    const prevExposure = r.toneMappingExposure;

    // Render linear HDR per eye; Dubois shader applies Neutral tone-mapping + sRGB before mixing
    r.toneMapping = THREE.NoToneMapping;

    r.setRenderTarget(this.rtLeft);
    r.clear(true, true, true);
    r.render(scene, this.stereoCamera.cameraL);

    r.setRenderTarget(this.rtRight);
    r.clear(true, true, true);
    r.render(scene, this.stereoCamera.cameraR);

    r.toneMapping = prevToneMapping;
    r.setRenderTarget(null);
    r.setViewport(0, 0, viewportW, viewportH);
    this.anaglyphMat.uniforms.tLeft.value = this.rtLeft.texture;
    this.anaglyphMat.uniforms.tRight.value = this.rtRight.texture;
    this.anaglyphMat.uniforms.uExposure.value = prevExposure;
    r.render(this.anaglyphScene, this.anaglyphCamera);
  }

  setRaycasterForPointer(
    raycaster: THREE.Raycaster,
    clientX: number,
    clientY: number,
    canvasLeft: number,
    canvasTop: number,
    viewportW: number,
    viewportH: number,
    camera: THREE.PerspectiveCamera,
    stereoMode: StereoMode,
  ): void {
    const localX = clientX - canvasLeft;
    const localY = clientY - canvasTop;
    if (stereoMode === "sbs" && viewportW > 1) {
      const halfW = Math.floor(viewportW / 2);
      const isRight = localX >= halfW;
      const eyeW = isRight ? Math.max(1, viewportW - halfW) : Math.max(1, halfW);
      const eyeX = isRight ? localX - halfW : localX;
      this.tmpNdc.set((eyeX / eyeW) * 2 - 1, -(localY / viewportH) * 2 + 1);
      raycaster.setFromCamera(
        this.tmpNdc,
        isRight ? this.stereoCamera.cameraR : this.stereoCamera.cameraL,
      );
      return;
    }
    this.tmpNdc.set((localX / viewportW) * 2 - 1, -(localY / viewportH) * 2 + 1);
    raycaster.setFromCamera(this.tmpNdc, camera);
  }

  private onDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.gyroActive || this.renderer.xr.isPresenting) return;
    if (e.alpha === null || e.beta === null || e.gamma === null) return;
    const alpha = THREE.MathUtils.degToRad(e.alpha);
    const beta = THREE.MathUtils.degToRad(e.beta);
    const gamma = THREE.MathUtils.degToRad(e.gamma);
    const orientAngle =
      typeof screen !== "undefined" && screen.orientation
        ? THREE.MathUtils.degToRad(screen.orientation.angle || 0)
        : 0;

    this.gyroEuler.set(beta, alpha, -gamma, "YXZ");
    this.gyroTargetQuat.setFromEuler(this.gyroEuler);
    this.gyroTargetQuat.multiply(this.gyroQ1);
    this.gyroTargetQuat.multiply(
      this.gyroQ0.setFromAxisAngle(this.gyroZAxis, -orientAngle),
    );
    if (!this.gyroHasBase) {
      this.gyroBaseQuat.copy(this.gyroTargetQuat).invert();
      this.gyroCurrentQuat.identity();
      this.gyroHasBase = true;
    }
  };

  async requestGyro(enable: boolean): Promise<boolean> {
    if (!enable) {
      this.releaseGyro();
      useObservatoryStore.getState().setGyroEnabled(false);
      return true;
    }
    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
      useObservatoryStore.getState().setGyroEnabled(false);
      return false;
    }
    const ctor = DeviceOrientationEvent as DeviceOrientationPermissionCtor;
    if (typeof ctor.requestPermission === "function") {
      try {
        const res = await ctor.requestPermission();
        if (res !== "granted") {
          useObservatoryStore.getState().setGyroEnabled(false);
          return false;
        }
      } catch {
        useObservatoryStore.getState().setGyroEnabled(false);
        return false;
      }
    }
    this.gyroActive = true;
    this.gyroHasBase = false;
    window.addEventListener("deviceorientation", this.onDeviceOrientation, true);
    useObservatoryStore.getState().setGyroEnabled(true);
    return true;
  }

  private releaseGyro(): void {
    if (this.gyroActive && typeof window !== "undefined") {
      window.removeEventListener("deviceorientation", this.onDeviceOrientation, true);
    }
    this.gyroActive = false;
    this.gyroHasBase = false;
    if (!this.renderer.xr.isPresenting) {
      this.xrRig.quaternion.identity();
    }
  }

  applyGyro(dt: number): void {
    if (!this.gyroActive || !this.gyroHasBase || this.renderer.xr.isPresenting) return;
    this.tmpQuat.copy(this.gyroBaseQuat).multiply(this.gyroTargetQuat);
    const alpha = 1 - Math.exp(-dt * 12);
    this.gyroCurrentQuat.slerp(this.tmpQuat, alpha);
    this.xrRig.quaternion.copy(this.gyroCurrentQuat);
  }

  dispose(): void {
    this.disposed = true;
    this.releaseGyro();
    if (this.activeSession) {
      this.activeSession.removeEventListener("end", this.onSessionEnd);
      void this.activeSession.end().catch(() => {});
      this.activeSession = null;
    }
    this.teardownControllers();
    this.removeVrHudSlate();
    this.disposeAnaglyphTargets();
    this.anaglyphQuadGeo.dispose();
    this.anaglyphMat.dispose();
    this.scene.remove(this.xrRig);
  }
}
