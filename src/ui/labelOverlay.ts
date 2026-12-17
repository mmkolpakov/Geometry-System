/**
 * HUD collision bounds measurement and DOM screen-label projection helper for App.tsx.
 * Separates imperative HUD-label DOM updates from React render cycles with batched layout passes.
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

interface DomLabelState {
  el: HTMLElement;
  text: string;
  accent: boolean;
  px: number;
  py: number;
  lastHalfW: number;
  measuredLen: number;
}

interface PendingLabel {
  lbl: ScreenLabel;
  nextText: string;
  cacheKey: string;
  entry: DomLabelState;
  halfW: number;
}

const domCache = new Map<string, DomLabelState>();
const seenIds = new Set<string>();
const halfWidthCache = new Map<string, number>();
const placedBoxes: PlacedBox[] = [];
const sortedLabels: ScreenLabel[] = [];
const candidates: PendingLabel[] = [];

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
    if (container.childElementCount > 0) {
      container.textContent = "";
      domCache.clear();
    }
    return;
  }

  const isNarrow = vw < 640;
  const isCompactText = vw < 480;
  const { inspectorRight, headerBottom, footerTop } = bounds;

  seenIds.clear();
  placedBoxes.length = 0;
  candidates.length = 0;

  sortedLabels.length = 0;
  for (let i = 0; i < labels.length; i++) {
    sortedLabels.push(labels[i]);
  }
  sortedLabels.sort((a, b) => {
    const accDiff = (b.accent ? 1 : 0) - (a.accent ? 1 : 0);
    if (accDiff !== 0) return accDiff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const maxVisible = isNarrow ? 8 : sortedLabels.length;
  const deadband = isNarrow ? 1.5 : 0.75;

  // PASS 1 (DOM Writes only): filter bounds, create nodes, update changed text/accent
  for (let idx = 0; idx < sortedLabels.length; idx++) {
    const lbl = sortedLabels[idx];
    if (!lbl.visible) continue;
    if (candidates.length >= maxVisible) break;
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

    let entry = domCache.get(lbl.id);
    if (!entry || entry.el.parentElement !== container) {
      const el = document.createElement("div");
      el.dataset.lid = lbl.id;
      el.className = "obs-label pointer-events-none absolute top-0 left-0 whitespace-nowrap";
      el.textContent = nextText;
      const isAcc = Boolean(lbl.accent);
      el.dataset.accent = isAcc ? "true" : "false";
      container.appendChild(el);
      entry = {
        el,
        text: nextText,
        accent: isAcc,
        px: -999,
        py: -999,
        lastHalfW: -1,
        measuredLen: 0,
      };
      domCache.set(lbl.id, entry);
    } else {
      const isAcc = Boolean(lbl.accent);
      if (entry.accent !== isAcc) {
        entry.accent = isAcc;
        entry.el.dataset.accent = isAcc ? "true" : "false";
      }
      if (entry.text !== nextText) {
        entry.text = nextText;
        entry.el.textContent = nextText;
      }
    }

    let resolvedHalf = halfWidthCache.get(cacheKey);
    if (
      resolvedHalf === undefined &&
      entry.lastHalfW > 0 &&
      Math.abs(nextText.length - entry.measuredLen) <= 2
    ) {
      resolvedHalf = entry.lastHalfW;
    }
    candidates.push({
      lbl,
      nextText,
      cacheKey,
      entry,
      halfW: resolvedHalf ?? -1,
    });
  }

  // PASS 2 (Batched Layout Reads): measure uncached offsetWidths once after all DOM text writes
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (c.halfW > 0) continue;
    const measuredHalf = Math.ceil(c.entry.el.offsetWidth * 0.5);
    if (measuredHalf > 0) {
      if (halfWidthCache.size > 400) halfWidthCache.clear();
      halfWidthCache.set(c.cacheKey, measuredHalf);
      c.entry.lastHalfW = measuredHalf;
      c.entry.measuredLen = c.nextText.length;
      c.halfW = measuredHalf;
    } else {
      c.halfW = Math.min(vw * 0.42, Math.max(24, Math.ceil(c.nextText.length * 4.2 + 10)));
    }
  }

  // PASS 3 (Pure Math Collision Resolve + Transform Writes)
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const { lbl, entry, halfW } = c;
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

    if (Math.abs(lx - entry.px) > deadband || Math.abs(ly - entry.py) > deadband) {
      entry.px = lx;
      entry.py = ly;
      entry.el.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }

  for (const [id, entry] of domCache) {
    if (!seenIds.has(id)) {
      entry.el.remove();
      domCache.delete(id);
    }
  }
}
