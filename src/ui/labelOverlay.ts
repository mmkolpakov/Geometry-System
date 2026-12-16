/**
 * HUD collision bounds measurement and DOM screen-label projection helper for App.tsx.
 * Separates imperative HUD-label DOM updates from React render cycles with smart mobile culling.
 */

import type { ScreenLabel } from "../engine/types";
import type { ObservatoryState } from "../state/observatoryStore";

export interface HudBounds {
  inspectorRight: number;
  headerBottom: number;
  footerTop: number;
}

export function measureHudBounds(vw: number, vh: number, st: ObservatoryState): HudBounds {
  if (st.presentationMode) {
    return { inspectorRight: 0, headerBottom: 18, footerTop: vh - 72 };
  }
  const inspector = document.querySelector<HTMLElement>('[data-hud-role="inspector"]');
  const header = document.querySelector<HTMLElement>('[data-hud-role="topbar"]');
  const footer = document.querySelector<HTMLElement>('[data-hud-role="footer"]');

  const headerBottomRaw = header
    ? Math.ceil(header.getBoundingClientRect().bottom) + 12
    : vw < 768
      ? 96
      : 64;
  const footerTop = footer
    ? Math.floor(footer.getBoundingClientRect().top) - 14
    : vh - 72;

  if (vw < 768) {
    const mobileHeaderBottom =
      !st.hudCollapsed && inspector
        ? Math.max(headerBottomRaw, Math.ceil(inspector.getBoundingClientRect().bottom) + 10)
        : headerBottomRaw;
    return { inspectorRight: 0, headerBottom: mobileHeaderBottom, footerTop };
  }

  if (st.hudCollapsed) {
    return { inspectorRight: 0, headerBottom: headerBottomRaw, footerTop };
  }

  const inspectorRight = inspector
    ? Math.ceil(inspector.getBoundingClientRect().right) + 56
    : 480;
  return { inspectorRight, headerBottom: headerBottomRaw, footerTop };
}

interface PlacedBox {
  x: number;
  y: number;
  halfW: number;
}

const existingById = new Map<string, HTMLElement>();
const seenIds = new Set<string>();
const halfWidthCache = new Map<string, number>();
const placedBoxes: PlacedBox[] = [];
const sortedLabels: ScreenLabel[] = [];

export function renderScreenLabels(
  container: HTMLDivElement | null,
  labels: ScreenLabel[],
  state: ObservatoryState,
  bounds: HudBounds,
  vw: number,
): void {
  if (!container) return;
  const hideInPres = state.presentationMode && !state.presentationCaptions;
  if (hideInPres || state.activeModal !== "none" || labels.length === 0) {
    if (container.childElementCount > 0) container.textContent = "";
    return;
  }

  const isNarrow = vw < 640;
  const isCompactText = vw < 480;
  const { inspectorRight, headerBottom, footerTop } = bounds;

  existingById.clear();
  for (let i = 0; i < container.children.length; i++) {
    const el = container.children[i] as HTMLElement;
    const id = el.dataset.lid;
    if (id) existingById.set(id, el);
  }
  seenIds.clear();
  placedBoxes.length = 0;

  sortedLabels.length = 0;
  for (let i = 0; i < labels.length; i++) {
    sortedLabels.push(labels[i]);
  }
  sortedLabels.sort(
    (a, b) => Number(Boolean(b.accent)) - Number(Boolean(a.accent)) || a.id.localeCompare(b.id),
  );

  const maxVisible = isNarrow ? 8 : sortedLabels.length;
  const deadband = isNarrow ? 1.5 : 0.75;

  for (let idx = 0; idx < sortedLabels.length; idx++) {
    const lbl = sortedLabels[idx];
    if (!lbl.visible) continue;
    if (placedBoxes.length >= maxVisible) break;
    if (
      inspectorRight > 0 &&
      lbl.x < inspectorRight &&
      lbl.y > headerBottom - 16 &&
      lbl.y < footerTop + 16
    ) {
      continue;
    }

    const nextText =
      lbl.subtext && !isCompactText ? `${lbl.text} · ${lbl.subtext}` : lbl.text;
    const cacheKey = `${lbl.id}|${nextText}`;

    let el = existingById.get(lbl.id);
    let textUpdated = false;
    if (!el) {
      el = document.createElement("div");
      el.dataset.lid = lbl.id;
      el.className = "obs-label pointer-events-none absolute top-0 left-0 whitespace-nowrap";
      el.dataset.px = "-999";
      el.dataset.py = "-999";
      container.appendChild(el);
      textUpdated = true;
    }

    el.dataset.accent = lbl.accent ? "true" : "false";
    if (el.textContent !== nextText) {
      el.textContent = nextText;
      textUpdated = true;
    }

    let halfW = halfWidthCache.get(cacheKey);
    if (textUpdated || halfW === undefined) {
      const measuredHalf = Math.ceil(el.offsetWidth * 0.5);
      halfW =
        measuredHalf > 0
          ? measuredHalf
          : Math.min(vw * 0.42, Math.max(24, Math.ceil(nextText.length * 4.2 + 10)));
      if (measuredHalf > 0) halfWidthCache.set(cacheKey, measuredHalf);
    }

    const xPad = Math.min(vw * 0.48, halfW + 8);
    const lx = Math.max(xPad, Math.min(vw - xPad, lbl.x));
    let ly = Math.max(headerBottom, Math.min(footerTop, lbl.y));

    for (let pass = 0; pass < 3; pass++) {
      let adjusted = false;
      for (let pIdx = 0; pIdx < placedBoxes.length; pIdx++) {
        const prev = placedBoxes[pIdx];
        if (Math.abs(lx - prev.x) < halfW + prev.halfW + 10 && Math.abs(ly - prev.y) < 26) {
          ly = prev.y - 26;
          if (ly < headerBottom) ly = prev.y + 26;
          adjusted = true;
        }
      }
      if (!adjusted) break;
    }
    ly = Math.max(headerBottom, Math.min(footerTop, ly));

    let stillColliding = false;
    for (let pIdx = 0; pIdx < placedBoxes.length; pIdx++) {
      const prev = placedBoxes[pIdx];
      if (Math.abs(lx - prev.x) < halfW + prev.halfW + 6 && Math.abs(ly - prev.y) < 22) {
        stillColliding = true;
        break;
      }
    }
    if (stillColliding || ly > footerTop || ly < headerBottom) continue;

    placedBoxes.push({ x: lx, y: ly, halfW });
    seenIds.add(lbl.id);

    const prevX = Number(el.dataset.px);
    const prevY = Number(el.dataset.py);
    if (Math.abs(lx - prevX) > deadband || Math.abs(ly - prevY) > deadband) {
      el.dataset.px = lx.toFixed(1);
      el.dataset.py = ly.toFixed(1);
      el.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }

  for (const [id, el] of existingById) {
    if (!seenIds.has(id)) el.remove();
  }
}
