import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { OBSERVATORY_ACTS } from "../content/acts";
import { SCENE_CONTRACTS } from "../content/sceneContracts";
import { TOMOKO_ACT_GUIDES } from "../content/tomokoGuide";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore } from "../state/observatoryStore";
import { renderScreenLabels, resetScreenLabelOverlay } from "../ui/labelOverlay";
import { ObservatoryCameraRig } from "./cameraRig";
import { PLASMA_DETONATION_FRAGMENT } from "./shaders/cosmos";

describe("v36.59 tracking, labels, shader, and RU canon", () => {
  it("keeps a tracked look offset co-moving across orbital frames", () => {
    const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 100);
    const host = {
      addEventListener: () => {},
      removeEventListener: () => {},
      clientWidth: 1280,
      clientHeight: 720,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
      style: {},
      ownerDocument: { addEventListener: () => {}, removeEventListener: () => {} },
      setPointerCapture: () => {},
      releasePointerCapture: () => {},
    } as unknown as HTMLElement;
    const rig = new ObservatoryCameraRig(camera, host);
    const state = useObservatoryStore.getState();
    const active = { getTrackedTargetPosition: (_id: string, _state: typeof state, out: THREE.Vector3) => {
      out.set(Math.sin(frame * 0.03), 0, Math.cos(frame * 0.03));
      return true;
    } } as never;
    let frame = 0;
    const look = new THREE.Vector3(0.12, -0.08, 0.04);
    rig.trackSubject("earth", new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.4, 0.3, 1), 44, true, look);
    for (frame = 1; frame <= 60; frame++) {
      rig.update(1 / 60, active, state);
    }
    const target = new THREE.Vector3(Math.sin(60 * 0.03), 0, Math.cos(60 * 0.03)).add(look);
    expect(camera.position.clone().sub(target).length()).toBeGreaterThan(0);
    expect(rig.controls.target.distanceTo(target)).toBeLessThan(1e-3);
    rig.dispose();
  });

  it("prioritizes Earth and Jupiter labels over alphabetical probe ids", () => {
    const previousDocument = globalThis.document;
    const makeElement = () => {
      const element = {
        dataset: {} as Record<string, string>,
        style: {} as Record<string, string>,
        textContent: "",
        className: "",
        offsetWidth: 80,
        parentElement: null as MockContainer | null,
        remove() {
          this.parentElement?.removeChild(this);
        },
      };
      return element;
    };
    type MockElement = ReturnType<typeof makeElement>;
    type MockContainer = {
      children: MockElement[];
      childElementCount: number;
      appendChild: (element: MockElement) => void;
      removeChild: (element: MockElement) => void;
      textContent: string;
    };
    const container: MockContainer = {
      children: [],
      childElementCount: 0,
      textContent: "",
      appendChild(element) {
        element.parentElement = this;
        this.children.push(element);
        this.childElementCount = this.children.length;
      },
      removeChild(element) {
        const index = this.children.indexOf(element);
        if (index >= 0) this.children.splice(index, 1);
        element.parentElement = null;
        this.childElementCount = this.children.length;
      },
    };
    globalThis.document = { createElement: makeElement } as unknown as Document;
    try {
      resetScreenLabelOverlay();
      const labels = ["earth", "jupiter", ...Array.from({ length: 12 }, (_, i) => `a-probe-${i}`)].map((id) => ({
        id, text: id, x: 300, y: 300, visible: true, priority: id === "earth" || id === "jupiter" ? 100 : 1,
      }));
      renderScreenLabels(container as unknown as HTMLDivElement, labels, {
        ...useObservatoryStore.getState(),
        hudCollapsed: false,
      }, {
        inspectorRight: 0, tomokoLeft: 1000, headerBottom: 270, footerTop: 320, dockLeft: 1000, dockTop: 1000,
      }, 1000);
      expect(container.children.map((el) => el.textContent)).toEqual(["earth", "jupiter"]);
      expect(container.childElementCount).toBeLessThanOrEqual(10);
    } finally {
      resetScreenLabelOverlay();
      globalThis.document = previousDocument;
    }
  });

  it("uses safePow for plasma detonation without a constant bubble floor", () => {
    expect(PLASMA_DETONATION_FRAGMENT).toContain("float radialCore = safePow(ndv, 1.95);");
    expect(PLASMA_DETONATION_FRAGMENT).toContain(
      "float radialLimb = smoothstep(0.18, 0.88, ndv + (n1 - 0.5) * 0.56);",
    );
    expect(PLASMA_DETONATION_FRAGMENT).not.toContain("0.14");
  });

  it("keeps the official Russian Fanzon canon", () => {
    expect(OBSERVATORY_ACTS).toHaveLength(10);
    const ru = UI_STRINGS.ru;
    const canon = JSON.stringify({ ru, guide: TOMOKO_ACT_GUIDES, contracts: SCENE_CONTRACTS });
    expect(canon).toContain("Голубое пространство");
    expect(canon).toContain("Держателя меча");
    expect(canon).toContain("Двумерная фольга");
    expect(JSON.stringify(ru.tourSteps[2])).not.toMatch(/Слева|left deck|左侧/i);
  });
});
