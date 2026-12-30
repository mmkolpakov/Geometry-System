import * as THREE from "three";
import { UI_STRINGS } from "../../../content/uiStrings";
import type { ObservatoryState } from "../../../state/observatoryStore";
import { createGargantuaBlackHole, type GargantuaHandle } from "../../shaders/blackHole";
import { PALETTE } from "../../palette";
import { SceneLabels } from "../../sceneLabels";
import type { EngineContext, ScreenLabel } from "../../types";

export function hoveringClockRate(rs: number): number {
  return Math.sqrt(Math.max(1e-6, 1 - THREE.MathUtils.clamp(rs, 0, 0.9999)));
}

export class PhotoidClocksBuilder {
  readonly group = new THREE.Group();
  private readonly clockRoot = new THREE.Group();
  private readonly innerRing: THREE.Mesh;
  private readonly innerHand: THREE.Mesh;
  private readonly innerBar: THREE.Mesh;
  private readonly clockOuterPivot = new THREE.Group();
  private readonly clockInnerPivot = new THREE.Group();
  private readonly haloGroup = new THREE.Group();
  private readonly gargantuaGroup = new THREE.Group();
  private readonly horizonOccluder: THREE.Mesh;
  private readonly gargantuaHandle: GargantuaHandle;
  private readonly labels = new SceneLabels();
  private readonly tmpClockPosA = new THREE.Vector3();
  private readonly tmpClockPosB = new THREE.Vector3();
  private innerClockAngle = 0;
  private lastRate = Number.NaN;
  private rateSub = "";
  private disposed = false;

  constructor(ctx: EngineContext) {
    this.gargantuaHandle = createGargantuaBlackHole(3.15, ctx.isSoftwareRenderer, ctx.assets.milkyWayTex);
    this.horizonOccluder = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 24, 16),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true }),
    );
    this.horizonOccluder.position.x = 0.06;
    this.horizonOccluder.renderOrder = 0;
    this.gargantuaGroup.add(this.horizonOccluder, this.gargantuaHandle.mesh);
    this.gargantuaGroup.rotation.z = -0.14;
    this.gargantuaGroup.scale.setScalar(0.72);
    this.group.add(this.gargantuaGroup);

    const diskGlowLight = new THREE.PointLight("#ffc478", 8.5, 14, 1.0);
    diskGlowLight.position.set(0, 0.35, 0.25);
    const blueRimLight = new THREE.PointLight("#a6d4ff", 4.2, 12, 1.15);
    blueRimLight.position.set(-1.55, 0.72, 1.35);
    this.group.add(diskGlowLight, blueRimLight);

    this.clockRoot.position.set(0, 0.12, 0);
    this.group.add(this.clockRoot);
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.46, 0.0045, 10, 96),
      new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    outerRing.rotation.x = Math.PI / 2;
    this.clockRoot.add(outerRing);
    const outerDial = new THREE.Mesh(
      new THREE.RingGeometry(2.39, 2.47, 96),
      new THREE.MeshBasicMaterial({ color: "#d8a454", transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    outerDial.rotation.x = Math.PI / 2;
    outerDial.position.y = -0.002;
    outerDial.renderOrder = 2;
    this.clockRoot.add(outerDial);

    this.innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.0038, 10, 96),
      new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.innerRing.rotation.x = Math.PI / 2;
    this.innerRing.scale.set(2.05, 2.05, 1);
    const innerDial = new THREE.Mesh(
      new THREE.RingGeometry(0.968, 1.0, 96),
      new THREE.MeshBasicMaterial({ color: "#6cd8f4", transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    innerDial.position.z = 0.002;
    this.innerRing.add(innerDial);
    this.clockRoot.add(this.innerRing);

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
    this.clockRoot.add(new THREE.LineSegments(tickGeo, new THREE.LineBasicMaterial({ color: "#f4cb7e", transparent: true, opacity: 0.84 })));

    const outerHand = new THREE.Group();
    outerHand.position.set(2.46, 0, 0);
    const outerBeaconCore = new THREE.Mesh(new THREE.SphereGeometry(0.036, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.92, 1.15), depthTest: true, depthWrite: true }));
    const outerBeaconRing = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.0085, 12, 36), new THREE.MeshStandardMaterial({ color: "#e8c074", emissive: "#b87a24", emissiveIntensity: 0.58, metalness: 0.85, roughness: 0.24, envMap: ctx.assets.envMap }));
    outerBeaconRing.rotation.set(Math.PI * 0.36, 0.32, 0);
    const outerBeaconBezel = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.0055, 10, 32), new THREE.MeshStandardMaterial({ color: "#fff0cc", emissive: "#f5b858", emissiveIntensity: 0.72, metalness: 0.78, roughness: 0.22, envMap: ctx.assets.envMap }));
    outerBeaconBezel.rotation.x = Math.PI / 2;
    const outerBeaconHalo = ctx.createCoronaSprite(4200, 0.42, 0.72);
    outerBeaconHalo.renderOrder = 4;
    outerHand.add(outerBeaconCore, outerBeaconRing, outerBeaconBezel, outerBeaconHalo);
    const outerBar = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.88, 8), new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, opacity: 0.32, depthWrite: false }));
    outerBar.rotation.z = -Math.PI / 2;
    outerBar.position.set(2.02, 0, 0);
    this.clockOuterPivot.add(outerHand, outerBar);

    this.innerHand = new THREE.Mesh(new THREE.SphereGeometry(0.082, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.65, 1.32, 1.62), transparent: true, opacity: 1, depthTest: true, depthWrite: true }));
    this.innerHand.position.set(2.05, 0, 0);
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
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cloneMaterial) : cloneMaterial(mesh.material);
        mesh.renderOrder = 3;
      });
      this.innerHand.visible = false;
      this.haloGroup.add(haloGlb);
    });
    this.innerBar = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1.0, 8), new THREE.MeshBasicMaterial({ color: PALETTE.cyan, transparent: true, opacity: 0.32, depthWrite: false }));
    this.innerBar.rotation.z = -Math.PI / 2;
    this.innerBar.scale.set(1, 0.72, 1);
    this.innerBar.position.set(1.69, 0, 0);
    this.clockInnerPivot.add(this.innerHand, this.innerBar, this.haloGroup);
    this.clockRoot.add(this.clockOuterPivot, this.clockInnerPivot);
    this.clockRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) obj.renderOrder = 3;
    });
  }

  reset(): void {
    this.innerClockAngle = 0;
  }

  update(dt: number, elapsed: number, state: ObservatoryState, ctx: EngineContext, labelsOut: ScreenLabel[], portraitClockScale: number): void {
    this.clockRoot.scale.setScalar(portraitClockScale);
    const rs = state.dilationRsRatio;
    this.gargantuaGroup.visible = rs > 0.02;
    this.horizonOccluder.visible = rs > 0.08;
    this.clockRoot.visible = true;
    if (this.gargantuaGroup.visible) {
      this.gargantuaHandle.material.uniforms.uTime.value = elapsed;
      this.gargantuaHandle.material.uniforms.uMaxSteps.value = state.performanceMode === "eco" ? 42 : ctx.isSoftwareRenderer ? 46 : 60;
      this.gargantuaHandle.material.uniforms.uBetaMax.value = 0.56;
      this.gargantuaHandle.material.uniforms.uOpacity.value = rs > 0.08 ? 1.0 : THREE.MathUtils.clamp((rs - 0.02) / 0.06, 0, 1);
      this.gargantuaHandle.material.uniforms.uHasStarEnv.value = ctx.assets.milkyWayTex.image ? 1 : 0;
      this.gargantuaGroup.scale.setScalar((0.56 + rs * 0.32) * portraitClockScale);
    }
    const innerR = THREE.MathUtils.lerp(2.14, 1.18, THREE.MathUtils.clamp(rs / 0.98, 0, 1));
    this.innerRing.scale.set(innerR, innerR, 1);
    this.innerHand.position.set(innerR, 0, 0);
    this.haloGroup.position.set(innerR, 0, 0);
    const barStart = innerR * 0.58;
    const barLen = Math.max(0.18, innerR - barStart);
    this.innerBar.scale.set(1, barLen, 1);
    this.innerBar.position.set(barStart + barLen * 0.5, 0, 0);
    const grRate = hoveringClockRate(rs);
    this.clockOuterPivot.rotation.y = -elapsed * 0.92;
    this.innerClockAngle -= dt * (0.92 * grRate);
    this.clockInnerPivot.rotation.y = this.innerClockAngle;
    const ui = UI_STRINGS[state.locale];
    const cs = portraitClockScale;
    const farCos = Math.cos(this.clockOuterPivot.rotation.y);
    const farSin = Math.sin(this.clockOuterPivot.rotation.y);
    this.tmpClockPosA.set(2.56 * cs * farCos, 0.32, -2.56 * cs * farSin);
    labelsOut.push(this.labels.project("photoid-clock-far", ui.sceneLabels.clockFar, ctx.projectToScreen(this.tmpClockPosA), false, "1.000×"));
    const horCos = Math.cos(this.clockInnerPivot.rotation.y);
    const horSin = Math.sin(this.clockInnerPivot.rotation.y);
    this.tmpClockPosB.set(innerR * 1.06 * cs * horCos, -0.18, -innerR * 1.06 * cs * horSin);
    if (this.lastRate !== grRate) {
      this.lastRate = grRate;
      this.rateSub = `${grRate.toFixed(3)}×`;
    }
    labelsOut.push(this.labels.project("photoid-clock-horizon", ui.sceneLabels.clockHorizon, ctx.projectToScreen(this.tmpClockPosB), true, this.rateSub));
  }

  dispose(): void {
    this.disposed = true;
  }
}
