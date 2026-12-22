import { describe, expect, it } from "vitest";
import engineSrc from "./ObservatoryEngine.ts?raw";
import stereoSrc from "./xr/StereoXRManager.ts?raw";
import labelOverlaySrc from "../ui/labelOverlay.ts?raw";
import hudCanvasDockSrc from "../ui/hud/HudCanvasDock.tsx?raw";
import hudTopBarSrc from "../ui/hud/HudTopBar.tsx?raw";
import geoCosmosSrc from "./scenes/GeometryCosmosScene.ts?raw";
import ruSrc from "../content/locales/ru.ts?raw";
import enSrc from "../content/locales/en.ts?raw";
import zhSrc from "../content/locales/zhCN.ts?raw";
import {
  DEFAULT_OBSERVATORY_PARAMS,
  parseObservatoryQuery,
  serializeObservatoryQuery,
  type ObservatoryState,
} from "../state/observatoryStore";
import {
  applyDuboisMatrix,
  computeStereoEyeSep,
  DUBOIS_ANAGLYPH_SHADER,
} from "./xr/StereoXRManager";

describe("v33.0.0 3D Glasses / WebXR Support, Audit Fixes & Multi-Screen Hardening", () => {
  it("clamps stereo eye separation safely inside Panum's fusion zone across all scene scales", () => {
    expect(computeStereoEyeSep(20, 0.1, 0.1)).toBeGreaterThanOrEqual(0.004);
    expect(computeStereoEyeSep(64, 5, 1.0)).toBeCloseTo(0.064 * 0.9, 4);
    expect(computeStereoEyeSep(74, 100, 2.0)).toBeLessThanOrEqual(1.6);
    expect(computeStereoEyeSep(64, 2, 1.0)).toBeLessThanOrEqual(2 * 0.055 + 1e-6);
    expect(computeStereoEyeSep(64, 10, 2.0)).toBeGreaterThan(computeStereoEyeSep(64, 10, 1.0));
  });

  it("preserves white balance and separates left/right red-cyan channels in Dubois matrix", () => {
    const white = applyDuboisMatrix([1, 1, 1], [1, 1, 1]);
    expect(white[0]).toBeGreaterThan(0.95);
    expect(white[1]).toBeGreaterThan(0.95);
    expect(white[2]).toBeGreaterThan(0.95);

    const onlyLeft = applyDuboisMatrix([1, 0.8, 0.6], [0, 0, 0]);
    expect(onlyLeft[0]).toBeGreaterThan(0.8);
    expect(onlyLeft[1]).toBeLessThanOrEqual(0.02);
    expect(onlyLeft[2]).toBeLessThanOrEqual(0.02);

    const onlyRight = applyDuboisMatrix([0, 0, 0], [0.6, 0.8, 1]);
    expect(onlyRight[0]).toBeLessThanOrEqual(0.02);
    expect(onlyRight[1]).toBeGreaterThan(0.7);
    expect(onlyRight[2]).toBeGreaterThan(0.9);

    expect(DUBOIS_ANAGLYPH_SHADER.fragmentShader).toContain("pbrNeutralToneMapping");
    expect(DUBOIS_ANAGLYPH_SHADER.fragmentShader).toContain("0.456100");
  });

  it("parses and serializes passive stereo query params while refusing auto-launch of WebXR", () => {
    expect(parseObservatoryQuery("?stereo=sbs").stereoMode).toBe("sbs");
    expect(parseObservatoryQuery("?stereo=anaglyph").stereoMode).toBe("anaglyph");
    expect(parseObservatoryQuery("?stereo=xr").stereoMode).toBeUndefined();

    const mockBase = {
      ...DEFAULT_OBSERVATORY_PARAMS,
      stereoMode: "sbs" as const,
      gwRipples: false,
      curvatureK: DEFAULT_OBSERVATORY_PARAMS.curvatureK,
    } as ObservatoryState;
    expect(serializeObservatoryQuery(mockBase)).toContain("stereo=sbs");
    expect(serializeObservatoryQuery({ ...mockBase, stereoMode: "anaglyph" })).toContain(
      "stereo=anaglyph",
    );
    expect(serializeObservatoryQuery({ ...mockBase, stereoMode: "xr" })).not.toContain("stereo=");
    expect(serializeObservatoryQuery({ ...mockBase, stereoMode: "off" })).not.toContain("stereo=");
  });

  it("enforces WebXR/Stereo r187 reversedDepth, composer bypass, and world-space camera contracts", () => {
    expect(engineSrc).toMatch(/const APP_VERSION = "(?:3[3-9]|[4-9]\d)\.\d+\.\d+"/);
    expect(engineSrc).not.toContain('version: "30.0.0"');
    expect(engineSrc).toContain("(!xrPresenting && document.hidden)");
    expect(engineSrc).toContain("if (xrPresenting) {\n      // NEVER render through EffectComposer");
    expect(engineSrc).toContain("this.camera.getWorldPosition(this.tmpCamWorld)");
    expect(engineSrc).toContain("this.bloomPass?.setSize(");
    expect(engineSrc).not.toContain("this.bloomPass?.resolution.set(");
    expect(engineSrc).toContain("UNMASKED_RENDERER_WEBGL");
    expect(engineSrc).toContain("this.assets.onMilkyWayReady");

    expect(stereoSrc).toContain("renderer.state.buffers.depth.setReversed(false)");
    expect(stereoSrc).toContain("camL._reversedDepth = rev");
    expect(stereoSrc).toContain("camR._reversedDepth = rev");
  });

  it("fixes mobile bottom-sheet label bounds, hides 2D labels in stereo, and fixes ARIA semantics", () => {
    expect(labelOverlaySrc).toContain("mobileFooterTop");
    expect(labelOverlaySrc).toContain('state.stereoMode === "sbs" || state.stereoMode === "xr"');
    expect(labelOverlaySrc).toContain("export function resetScreenLabelOverlay");
    expect(hudCanvasDockSrc).toContain("aria-label={ui.presentation}");
    expect(hudCanvasDockSrc).toContain('data-testid="reset-camera-button"');
    expect(hudTopBarSrc).toContain('aria-haspopup="dialog"');
    expect(hudTopBarSrc).toContain("aria-expanded={activeModal ===");
  });

  it("removes stale 5-track music copy across RU, EN, and ZH-CN locales", () => {
    expect(ruSrc).not.toContain("5 темами");
    expect(ruSrc).not.toContain("5 концертных MP3");
    expect(enSrc).not.toContain("5 procedural scores");
    expect(enSrc).not.toContain("5 concert-hall MP3");
    expect(zhSrc).not.toContain("5套原声曲风");
    expect(zhSrc).not.toContain("5 首基于 CC0");
  });

  it("enforces Act 07 Levi-Civita parallel transport, tangent-frame lock, sector arc, and no snap/spin", () => {
    expect(geoCosmosSrc).toContain("computeParallelTransportLoop");
    expect(geoCosmosSrc).toContain("signedAngleInTangentPlane");
    expect(geoCosmosSrc).toContain("orientArrowInTangentFrame");
    expect(geoCosmosSrc).toContain("holonomyArcMesh");
    expect(geoCosmosSrc).toContain("surfaceNormalAtPoint");
    expect(geoCosmosSrc).toContain("this.geodesicFillMat");
    expect(geoCosmosSrc).toContain("this.curvatureMesh.rotation.y = 0;");
    expect(geoCosmosSrc).not.toContain("this.curvatureMesh.rotation.y += dt");
    expect(geoCosmosSrc).not.toContain("new THREE.ArrowHelper(");
  });
});
