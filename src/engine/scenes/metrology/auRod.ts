import * as THREE from "three";
import { CANON_MANIFEST } from "../../../content/canonManifest";
import type { Locale } from "../../../state/observatoryStore";
import type { EngineContext } from "../../types";
import { solarScaleRadius } from "../solar/solarConfig";

const AU_LIGHT_SECONDS = 499.00478;
const ROD_DEPTH = 10;
const ROD_WIDTH_PX = 480;
const ROD_CENTER_X_PX = 330;
const ROD_CENTER_Y_PX = 285;
const VIEWPORT_MARGIN_PX = 9;
const MOBILE_ROD_INSET_PX = 48;

export function computeAuRodTicks(
  scaleFn: (au: number, physical: boolean) => number,
  physical: boolean,
): readonly { au: number; lightSeconds: number; scaledRadius: number }[] {
  return Array.from({ length: 10 }, (_, index) => {
    const au = (index + 1) / 10;
    return { au, lightSeconds: au * AU_LIGHT_SECONDS, scaledRadius: scaleFn(au, physical) };
  });
}

function material(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.98,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

function beam(
  start: THREE.Vector3,
  end: THREE.Vector3,
  color: number,
  radius: number,
): THREE.Mesh {
  const direction = end.clone().sub(start);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, direction.length(), 12),
    material(color),
  );
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.renderOrder = 1000;
  return mesh;
}

/** A camera-facing, diegetic 1 AU rod. Geometry remains real Mesh geometry, not a HUD element. */
export function buildAuRod(physical = false): THREE.Group {
  const root = new THREE.Group();
  root.name = "metrology:auRod";
  root.userData.tickCount = 10;
  root.userData.primaryValue = AU_LIGHT_SECONDS;
  root.userData.ticks = computeAuRodTicks(solarScaleRadius, physical);

  const ticks = root.userData.ticks as ReturnType<typeof computeAuRodTicks>;
  root.add(beam(
    new THREE.Vector3(-0.5, 0, 0),
    new THREE.Vector3(0.5, 0, 0),
    0xd7aa62,
    0.0055,
  ));

  for (const [index, tick] of ticks.entries()) {
    const isEnd = index === 0 || index === 9;
    const halfHeight = isEnd ? 0.072 : 0.047;
    const x = tick.au - 0.5;
    const mesh = beam(
      new THREE.Vector3(x, -halfHeight, 0),
      new THREE.Vector3(x, halfHeight, 0),
      0x83e6e6,
      isEnd ? 0.006 : 0.0045,
    );
    mesh.userData.au = tick.au;
    mesh.userData.lightSeconds = tick.lightSeconds;
    root.add(mesh);
  }
  return root;
}

const lookTarget = new THREE.Vector3();
const lookMatrix = new THREE.Matrix4();
const worldUp = new THREE.Vector3(0, 1, 0);

export function updateAuRod(
  root: THREE.Object3D,
  physical: boolean,
  cameraPosition: THREE.Vector3,
  cameraDirection: THREE.Vector3,
  viewportW: number,
  viewportH: number,
  fovDeg: number,
): void {
  const aspect = viewportW / Math.max(1, viewportH);
  const halfHeight = ROD_DEPTH * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const pixelsPerWorld = viewportH / (2 * halfHeight);
  const rodWidthPx = Math.min(ROD_WIDTH_PX, Math.max(80, viewportW - MOBILE_ROD_INSET_PX * 2));
  const centerPx = viewportW < 600 ? viewportW * 0.5 : ROD_CENTER_X_PX;
  const unitSprite = root.getObjectByName("metrology:auRodLabel:unit") as THREE.Sprite | undefined;
  const zeroSprite = root.getObjectByName("metrology:auRodLabel:zero") as THREE.Sprite | undefined;
  const unitWidthPx = Number(unitSprite?.userData.pixelW ?? 140);
  const zeroWidthPx = Number(zeroSprite?.userData.pixelW ?? 24);
  const zeroCenterPx = Math.max(
    VIEWPORT_MARGIN_PX + zeroWidthPx * 0.5,
    centerPx - rodWidthPx * 0.5,
  );
  const unitCenterPx = Math.min(
    viewportW - VIEWPORT_MARGIN_PX - unitWidthPx * 0.5,
    centerPx + rodWidthPx * 0.5,
  );
  const worldWidth = rodWidthPx / pixelsPerWorld;
  const localX = ((centerPx / viewportW) * 2 - 1) * halfHeight * aspect;
  const localY = (1 - (ROD_CENTER_Y_PX / viewportH) * 2) * halfHeight;

  root.position.copy(cameraPosition);
  lookTarget.copy(cameraPosition).add(cameraDirection);
  lookMatrix.lookAt(cameraPosition, lookTarget, worldUp);
  root.quaternion.setFromRotationMatrix(lookMatrix);
  root.scale.setScalar(worldWidth);
  root.translateX(localX);
  root.translateY(localY);
  root.translateZ(-ROD_DEPTH);
  root.userData.ticks = computeAuRodTicks(solarScaleRadius, physical);
  root.userData.primaryValue = AU_LIGHT_SECONDS;
  root.userData.rodWidthPx = rodWidthPx;
  root.userData.labelCenters = {
    zero: (zeroCenterPx - centerPx) / rodWidthPx,
    unit: (unitCenterPx - centerPx) / rodWidthPx,
  };
  ensureAuRodLabels(root, rodWidthPx, zeroWidthPx, unitWidthPx);
  root.updateMatrixWorld(true);
}

const AU_LABEL_Y = -0.128;
const AU_LABEL_PIXEL_RATIO = 2;

function syncAuRodLabels(root: THREE.Object3D, locale: Locale): void {
  if (typeof document === "undefined") return;
  if (root.userData.labelFontLocale !== locale) {
    root.userData.labelFontLocale = locale;
    root.userData.labelFontsReady = false;
  }
  if (!root.userData.labelFontsReady) {
    if (!root.userData.labelFontsPending) {
      root.userData.labelFontsPending = true;
      void document.fonts.ready.then(() => {
        root.userData.labelFontsPending = false;
        root.userData.labelFontsReady = true;
        syncAuRodLabels(root, root.userData.labelFontLocale as Locale);
      });
    }
    return;
  }
  const unitText = CANON_MANIFEST["red-coast"].auRodLabel?.[locale];
  if (!unitText) return;
  const rootStyle = getComputedStyle(document.documentElement);
  const fontSize = parseFloat(rootStyle.getPropertyValue("--text-caption")) * parseFloat(rootStyle.fontSize);
  const font = `500 ${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
  const color = rootStyle.getPropertyValue("--color-ink-secondary").trim();
  const specs = [
    { id: "zero", text: "0", x: -0.5 },
    { id: "unit", text: unitText, x: 0.5 },
  ];
  for (const spec of specs) {
    const name = `metrology:auRodLabel:${spec.id}`;
    let sprite = root.getObjectByName(name) as THREE.Sprite | undefined;
    if (!sprite) {
      sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      sprite.name = name;
       sprite.position.set(
         (root.userData.labelCenters as Record<string, number> | undefined)?.[spec.id] ?? spec.x,
         AU_LABEL_Y,
         0,
       );
      sprite.renderOrder = 1001;
      root.add(sprite);
    }
     if (sprite.userData.text === spec.text) continue;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    context.font = font;
    const width = Math.ceil(context.measureText(spec.text).width) + 2;
    const height = Math.ceil(fontSize * 1.45);
    canvas.width = Math.ceil(width * AU_LABEL_PIXEL_RATIO);
    canvas.height = Math.ceil(height * AU_LABEL_PIXEL_RATIO);
    context.scale(AU_LABEL_PIXEL_RATIO, AU_LABEL_PIXEL_RATIO);
    context.font = font;
     context.fillStyle = "#06090f";
     context.fillStyle = "rgba(6, 9, 15, 0.84)";
     if (typeof context.roundRect === "function") {
       context.roundRect(0, 0, width, height, 3);
       context.fill();
     } else {
       context.fillRect(0, 0, width, height);
     }
     context.fillStyle = color;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(spec.text, width / 2, height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = sprite.material as THREE.SpriteMaterial;
    material.map?.dispose();
    material.map = texture;
    material.needsUpdate = true;
     const rodWidthPx = Number(root.userData.rodWidthPx ?? ROD_WIDTH_PX);
      sprite.userData.pixelW = width;
      sprite.userData.pixelH = height;
      sprite.scale.set(width / rodWidthPx, height / rodWidthPx, 1);
    sprite.userData.text = spec.text;
  }
}

function ensureAuRodLabels(
  root: THREE.Object3D,
  rodWidthPx: number,
  zeroWidthPx: number,
  unitWidthPx: number,
): void {
  const centers = root.userData.labelCenters as Record<string, number> | undefined;
  for (const [id, widthPx] of [["zero", zeroWidthPx], ["unit", unitWidthPx]] as const) {
    const name = `metrology:auRodLabel:${id}`;
    let sprite = root.getObjectByName(name) as THREE.Sprite | undefined;
    if (!sprite) {
      sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }),
      );
      sprite.name = name;
      sprite.renderOrder = 1001;
      root.add(sprite);
    }
    sprite.position.set(centers?.[id] ?? (id === "zero" ? -0.5 : 0.5), AU_LABEL_Y, 0);
    sprite.userData.pixelW = Number(sprite.userData.pixelW ?? widthPx);
    sprite.userData.pixelH = Number(sprite.userData.pixelH ?? 24);
    sprite.scale.set(sprite.userData.pixelW / rodWidthPx, sprite.userData.pixelH / rodWidthPx, 1);
  }
}

export interface AuRodScreenBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function measureAuRodScreenBounds(
  root: THREE.Object3D,
  project: (point: THREE.Vector3) => { x: number; y: number },
): AuRodScreenBounds {
  const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const vertex = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const positions = child.geometry.getAttribute("position");
    for (let index = 0; index < positions.count; index += 1) {
      vertex.fromBufferAttribute(positions, index).applyMatrix4(child.matrixWorld);
      const point = project(vertex);
      bounds.minX = Math.min(bounds.minX, point.x);
      bounds.maxX = Math.max(bounds.maxX, point.x);
      bounds.minY = Math.min(bounds.minY, point.y);
      bounds.maxY = Math.max(bounds.maxY, point.y);
    }
  });
  root.userData.screenBounds = bounds;
  measureAuRodLabelBounds(root, project);
  return bounds;
}

function measureAuRodLabelBounds(
  root: THREE.Object3D,
  project: (point: THREE.Vector3) => { x: number; y: number },
): void {
  const result: Record<string, AuRodScreenBounds> = {};
  const vertex = new THREE.Vector3();
  for (const id of ["zero", "unit"]) {
    const sprite = root.getObjectByName(`metrology:auRodLabel:${id}`) as THREE.Sprite | undefined;
    if (!sprite) continue;
    const bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const xSide of [-0.5, 0.5]) {
      for (const ySide of [-0.5, 0.5]) {
        vertex.set(
          sprite.position.x + xSide * sprite.scale.x,
          sprite.position.y + ySide * sprite.scale.y,
          sprite.position.z,
        ).applyMatrix4(root.matrixWorld);
        const point = project(vertex);
        bounds.minX = Math.min(bounds.minX, point.x);
        bounds.maxX = Math.max(bounds.maxX, point.x);
        bounds.minY = Math.min(bounds.minY, point.y);
        bounds.maxY = Math.max(bounds.maxY, point.y);
      }
    }
    result[id] = bounds;
  }
  root.userData.labelBounds = result;
}

export function syncAuRod(
  root: THREE.Object3D,
  options: {
    visible: boolean;
    physical: boolean;
    testMode: boolean;
    locale: Locale;
    ctx: EngineContext;
    fallbackFov?: number | undefined;
    cameraPosition: THREE.Vector3;
    cameraDirection: THREE.Vector3;
  },
): AuRodScreenBounds | undefined {
  const { visible, physical, testMode, locale, ctx, cameraPosition, cameraDirection } = options;
  root.visible = visible;
  if (!visible) return undefined;
  updateAuRod(
    root,
    physical,
    ctx.getCameraPosition(cameraPosition),
    ctx.getCameraDirection?.(cameraDirection) ?? cameraDirection.set(0, 0, -1),
    ctx.viewportW,
    ctx.viewportH,
    ctx.getCameraFov?.() ?? options.fallbackFov ?? 44,
  );
  syncAuRodLabels(root, locale);
  if (!testMode) return undefined;
  const bounds = measureAuRodScreenBounds(root, (point) => ctx.projectToScreen(point));
  measureAuRodLabelBounds(root, (point) => ctx.projectToScreen(point));
  return bounds;
}

export function readAuRodDiagnostics(root: THREE.Object3D): Record<string, number> {
  const bounds = root.userData.screenBounds as AuRodScreenBounds | undefined;
  const labels = root.userData.labelBounds as Record<string, AuRodScreenBounds> | undefined;
  const labelValue = (id: string, key: keyof AuRodScreenBounds) => Number((labels?.[id]?.[key] ?? 0).toFixed(2));
  return {
    auRodMinX: Number((bounds?.minX ?? 0).toFixed(2)),
    auRodMaxX: Number((bounds?.maxX ?? 0).toFixed(2)),
    auRodMinY: Number((bounds?.minY ?? 0).toFixed(2)),
    auRodMaxY: Number((bounds?.maxY ?? 0).toFixed(2)),
    auRodZeroLabelMinX: labelValue("zero", "minX"),
    auRodZeroLabelMaxX: labelValue("zero", "maxX"),
    auRodZeroLabelMinY: labelValue("zero", "minY"),
    auRodZeroLabelMaxY: labelValue("zero", "maxY"),
    auRodUnitLabelMinX: labelValue("unit", "minX"),
    auRodUnitLabelMaxX: labelValue("unit", "maxX"),
    auRodUnitLabelMinY: labelValue("unit", "minY"),
    auRodUnitLabelMaxY: labelValue("unit", "maxY"),
  };
}
