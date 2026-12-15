/**
 * HUD collision bounds measurement and DOM screen-label projection helper for App.tsx.
 * Separates imperative HUD-label DOM updates from React render cycles.
 */

import type { ScreenLabel } from "../engine/types";
import type { ObservatoryState } from "../state/observatoryStore";

export interface HudBounds {
  inspectorRight: number;
  headerBottom: number;
  footerTop: number;
}

export function measureHudBounds(vw: number, vh: number, st: ObservatoryState): HudBounds {
  if (st.hudCollapsed || vw < 768) {
    return { inspectorRight: 0, headerBottom: 60, footerTop: vh - 68 };
  }
  const inspector = document.querySelector<HTMLElement>('[data-hud-role="inspector"]');
  const header = document.querySelector<HTMLElement>('[data-hud-role="topbar"]');
  const footer = document.querySelector<HTMLElement>('[data-hud-role="footer"]');
  const inspectorRight = inspector
    ? Math.ceil(inspector.getBoundingClientRect().right) + 56
    : 480;
  const headerBottom = header
    ? Math.ceil(header.getBoundingClientRect().bottom) + 12
    : 64;
  const footerTop = footer
    ? Math.floor(footer.getBoundingClientRect().top) - 14
    : vh - 72;
  return { inspectorRight, headerBottom, footerTop };
}

export function renderScreenLabels(
  container: HTMLDivElement | null,
  labels: ScreenLabel[],
  state: ObservatoryState,
  bounds: HudBounds,
  vw: number,
): void {
  if (!container) return;
  if (state.presentationMode || state.activeModal !== "none" || labels.length === 0) {
    if (container.childElementCount > 0) container.textContent = "";
    return;
  }

  const { inspectorRight, headerBottom, footerTop } = bounds;
  const existing = new Map<string, HTMLElement>();
  for (const el of Array.from(container.children) as HTMLElement[]) {
    const id = el.dataset.lid;
    if (id) existing.set(id, el);
  }
  const seen = new Set<string>();
  const placed: { x: number; y: number }[] = [];

  const sorted = labels.slice().sort((a, b) => a.id.localeCompare(b.id));
  for (const lbl of sorted) {
    if (!lbl.visible) continue;
    if (
      inspectorRight > 0 &&
      lbl.x < inspectorRight &&
      lbl.y > headerBottom - 16 &&
      lbl.y < footerTop + 16
    ) {
      continue;
    }
    const lx = Math.max(48, Math.min(vw - 48, lbl.x));
    let ly = Math.max(headerBottom, Math.min(footerTop, lbl.y));

    for (let pass = 0; pass < 3; pass++) {
      let adjusted = false;
      for (const prev of placed) {
        if (Math.abs(lx - prev.x) < 135 && Math.abs(ly - prev.y) < 24) {
          ly = prev.y - 24;
          if (ly < headerBottom) ly = prev.y + 24;
          adjusted = true;
        }
      }
      if (!adjusted) break;
    }
    ly = Math.max(headerBottom, Math.min(footerTop, ly));

    placed.push({ x: lx, y: ly });
    seen.add(lbl.id);
    let el = existing.get(lbl.id);
    if (!el) {
      el = document.createElement("div");
      el.dataset.lid = lbl.id;
      el.className = "obs-label pointer-events-none absolute top-0 left-0 whitespace-nowrap";
      el.dataset.px = "-999";
      el.dataset.py = "-999";
      container.appendChild(el);
    }

    const prevX = Number(el.dataset.px);
    const prevY = Number(el.dataset.py);
    if (Math.abs(lx - prevX) > 0.75 || Math.abs(ly - prevY) > 0.75) {
      el.dataset.px = lx.toFixed(1);
      el.dataset.py = ly.toFixed(1);
      el.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
    el.dataset.accent = lbl.accent ? "true" : "false";
    const nextText = lbl.subtext ? `${lbl.text} · ${lbl.subtext}` : lbl.text;
    if (el.textContent !== nextText) el.textContent = nextText;
  }

  for (const [id, el] of existing) {
    if (!seen.has(id)) el.remove();
  }
}
