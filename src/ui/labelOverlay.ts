/**
 * HUD collision bounds measurement and DOM screen-label projection helper for App.tsx.
 * Separates imperative HUD-label DOM updates from React render cycles with batched layout passes.
 */

import type { ScreenLabel } from "../engine/types";
import type { ObservatoryState } from "../state/observatoryStore";

export interface HudBounds {
  inspectorRight: number;
  tomokoLeft: number;
  headerBottom: number;
  footerTop: number;
  dockLeft: number;
  dockTop: number;
}

export function computeDrawerLabelExclusion(
  vw: number,
  inspectorRect: { left: number; right: number } | null,
  tomokoRect: { left: number; right: number } | null,
): { inspectorRight: number; tomokoLeft: number } {
  let inspectorRight = 0;
  let tomokoLeft = vw;
  if (inspectorRect) {
    if (inspectorRect.left >= vw * 0.5) {
      tomokoLeft = Math.min(tomokoLeft, Math.floor(inspectorRect.left) - 28);
    } else {
      inspectorRight = Math.max(inspectorRight, Math.ceil(inspectorRect.right) + 28);
    }
  }
  if (tomokoRect) {
    if (tomokoRect.left >= vw * 0.5) {
      tomokoLeft = Math.min(tomokoLeft, Math.floor(tomokoRect.left) - 28);
    } else {
      inspectorRight = Math.max(inspectorRight, Math.ceil(tomokoRect.right) + 28);
    }
  }
  return { inspectorRight, tomokoLeft };
}

export function measureHudBounds(vw: number, vh: number, st: ObservatoryState): HudBounds {
  if (st.presentationMode) {
    return {
      inspectorRight: 0,
      tomokoLeft: vw,
      headerBottom: 18,
      footerTop: vh - 72,
      dockLeft: vw,
      dockTop: vh,
    };
  }
  const inspector = document.querySelector<HTMLElement>('[data-hud-role="inspector"]');
  const tomoko = document.querySelector<HTMLElement>('[data-hud-role="tomoko"]');
  const header = document.querySelector<HTMLElement>('[data-hud-role="topbar"]');
  const footer = document.querySelector<HTMLElement>('[data-hud-role="footer"]');
  const dock = document.querySelector<HTMLElement>('[data-hud-role="transport-dock"]');

  const headerBottomRaw = header
    ? Math.ceil(header.getBoundingClientRect().bottom) + 26
    : vw < 768
      ? 76
      : 82;
  const footerTop = footer
    ? Math.floor(footer.getBoundingClientRect().top) - 14
    : vh - 72;
  const dockRect = dock ? dock.getBoundingClientRect() : null;
  const dockLeft = dockRect && dockRect.width > 0 ? Math.floor(dockRect.left) - 14 : vw;
  const dockTop = dockRect && dockRect.height > 0 ? Math.floor(dockRect.top) - 14 : vh;

  if (vw < 768) {
    // On mobile (< md), either HudInspector or TomokoNarratorPanel docks as a bottom sheet.
    let mobileFooterTop = footerTop;
    if (!st.hudCollapsed && inspector) {
      mobileFooterTop = Math.min(mobileFooterTop, Math.floor(inspector.getBoundingClientRect().top) - 12);
    }
    if (st.tomokoOpen && tomoko) {
      mobileFooterTop = Math.min(mobileFooterTop, Math.floor(tomoko.getBoundingClientRect().top) - 12);
    }
    return {
      inspectorRight: 0,
      tomokoLeft: vw,
      headerBottom: headerBottomRaw,
      footerTop: mobileFooterTop,
      dockLeft,
      dockTop,
    };
  }

  const { inspectorRight, tomokoLeft } = computeDrawerLabelExclusion(
    vw,
    !st.hudCollapsed && inspector ? inspector.getBoundingClientRect() : null,
    st.tomokoOpen && tomoko ? tomoko.getBoundingClientRect() : null,
  );
  return { inspectorRight, tomokoLeft, headerBottom: headerBottomRaw, footerTop, dockLeft, dockTop };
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

export function shouldHideScreenLabels(activeModal: ObservatoryState["activeModal"]): boolean {
  return activeModal === "saga-map" || activeModal === "help";
}

export function resetScreenLabelOverlay(): void {
  for (const entry of domCache.values()) {
    entry.el.remove();
  }
  domCache.clear();
  halfWidthCache.clear();
  seenIds.clear();
  placedBoxes.length = 0;
  sortedLabels.length = 0;
  candidates.length = 0;
}

export function renderScreenLabels(
  container: HTMLDivElement | null,
  labels: ScreenLabel[],
  state: ObservatoryState,
  bounds: HudBounds,
  vw: number,
): void {
  if (!container) return;
  const hideInPres = state.presentationMode && !state.presentationCaptions;
  const hideInStereo = state.stereoMode === "sbs" || state.stereoMode === "xr";
  const isAbstractDimAct = state.act === "dimensions" || state.act === "redemption-time";
  const isQuietEntry =
    state.hudCollapsed && !state.tomokoOpen && !state.actActionDone?.[state.act];
  const hideInQuietEntry = isQuietEntry && !isAbstractDimAct;
  if (
    hideInPres ||
    hideInStereo ||
    hideInQuietEntry ||
    shouldHideScreenLabels(state.activeModal) ||
    labels.length === 0
  ) {
    if (container.childElementCount > 0) {
      container.textContent = "";
      domCache.clear();
    }
    return;
  }

  const isNarrow = vw < 640;
  const isCompactText = vw < 480;
  const { inspectorRight, tomokoLeft, headerBottom, footerTop, dockLeft, dockTop } = bounds;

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
    const priorityDiff = (b.priority ?? 50) - (a.priority ?? 50);
    if (priorityDiff !== 0) return priorityDiff;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const maxVisible = isQuietEntry && isAbstractDimAct ? 3 : isNarrow ? 6 : 10;
  const maxCandidates = maxVisible + 4;
  const quietEntryBottomGuard = isQuietEntry && isAbstractDimAct ? footerTop - (isNarrow ? 165 : 120) : Number.POSITIVE_INFINITY;
  const deadband = isNarrow ? 1.5 : 0.75;

  // PASS 1 (DOM Writes only): filter bounds, create nodes, update changed text/accent
  for (let idx = 0; idx < sortedLabels.length; idx++) {
    const lbl = sortedLabels[idx];
    if (!lbl.visible) continue;
    if (lbl.x < -12 || lbl.x > vw + 12) continue;
    if (lbl.y > quietEntryBottomGuard) continue;
    if (candidates.length >= maxCandidates) break;
    if (
      inspectorRight > 0 &&
      lbl.x < inspectorRight &&
      lbl.y > headerBottom - 16 &&
      lbl.y < footerTop + 16
    ) {
      continue;
    }
    if (
      tomokoLeft < vw &&
      lbl.x > tomokoLeft &&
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

    const resolvedHalf = halfWidthCache.get(cacheKey);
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
  const yOffsets = [0, -24, 24, -46, 46];
  for (let i = 0; i < candidates.length; i++) {
    if (placedBoxes.length >= maxVisible) break;
    const c = candidates[i];
    const { lbl, entry, halfW } = c;
    const xPad = Math.min(vw * 0.48, halfW + 8);
    const minX = inspectorRight > 0 ? Math.max(xPad, inspectorRight + halfW) : xPad;
    const maxX = tomokoLeft < vw ? Math.min(vw - xPad, tomokoLeft - halfW) : vw - xPad;
    if (maxX < minX) continue;
    const lx = Math.max(minX, Math.min(maxX, lbl.x));
    // Anchor cleanly above object center so badges never sit directly over planets/stars
    const baseLy = Math.max(headerBottom, Math.min(footerTop, lbl.y - 22));
    let ly = baseLy;
    let placedClean = false;

    for (let oi = 0; oi < yOffsets.length; oi++) {
      const tryY = Math.max(headerBottom, Math.min(footerTop, baseLy + yOffsets[oi]));
      if (lx + halfW > dockLeft && tryY + 12 > dockTop) continue;
      let collides = false;
      for (let pIdx = 0; pIdx < placedBoxes.length; pIdx++) {
        const prev = placedBoxes[pIdx];
        if (Math.abs(lx - prev.x) < halfW + prev.halfW + 14 && Math.abs(tryY - prev.y) < 24) {
          collides = true;
          break;
        }
      }
      if (!collides) {
        ly = tryY;
        placedClean = true;
        break;
      }
    }
    if (!placedClean || ly > footerTop || ly < headerBottom) continue;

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
