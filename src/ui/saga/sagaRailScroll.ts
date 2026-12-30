import { OBSERVATORY_ACTS } from "../../content/acts";
import { SAGA_SPATIAL_NODES } from "../../content/sagaAtlasData";
import type { ActId, CosmicMemory, Locale } from "../../state/observatoryStore";

export interface SagaRailScrollState {
  actId: ActId;
  scrollTop: number;
}

interface SagaRailScrollTarget {
  scrollTop: number;
  clientHeight?: number;
  scrollHeight?: number;
  getBoundingClientRect?: () => { top: number; bottom: number; height: number };
}

interface SagaRailChapterTarget {
  offsetTop?: number;
  offsetHeight?: number;
  getBoundingClientRect?: () => { top: number; bottom: number; height: number };
  scrollIntoView?: (options?: ScrollIntoViewOptions) => void;
}

const SAGA_RAIL_PAD_PX = 8;

/**
 * Scrolls `chapterEl` cleanly inside `rail` by updating ONLY `rail.scrollTop` (never invoking
 * `scrollIntoView`, which can scroll `overflow: hidden` ancestors and clip row 01 on mobile).
 * Always pins `rail.scrollTop = 0` when the target is row 0 or already fits from the top.
 */
export function scrollChapterIntoRail(
  rail: SagaRailScrollTarget | null,
  chapterEl: SagaRailChapterTarget | null,
  align: "center" | "nearest" = "center",
  isFirstItem = false,
): boolean {
  if (!rail) return false;
  if (isFirstItem) {
    rail.scrollTop = 0;
    return true;
  }
  if (!chapterEl) return false;

  let itemTop: number | null = null;
  let itemHeight: number | null = null;
  let viewportH = typeof rail.clientHeight === "number" ? rail.clientHeight : 0;

  if (rail.getBoundingClientRect && chapterEl.getBoundingClientRect) {
    const railRect = rail.getBoundingClientRect();
    const itemRect = chapterEl.getBoundingClientRect();
    if (railRect.height > 0 && itemRect.height > 0) {
      itemTop = itemRect.top - railRect.top + rail.scrollTop;
      itemHeight = itemRect.height;
      if (viewportH <= 0) viewportH = railRect.height;
    }
  }
  if (
    itemTop === null &&
    typeof chapterEl.offsetTop === "number" &&
    typeof chapterEl.offsetHeight === "number"
  ) {
    itemTop = chapterEl.offsetTop;
    itemHeight = chapterEl.offsetHeight;
  }

  if (itemTop === null || itemHeight === null || viewportH <= 0) {
    return false;
  }

  const itemBottom = itemTop + itemHeight;
  const maxScroll =
    typeof rail.scrollHeight === "number"
      ? Math.max(0, rail.scrollHeight - viewportH)
      : Number.POSITIVE_INFINITY;

  if (itemBottom + SAGA_RAIL_PAD_PX <= viewportH) {
    rail.scrollTop = 0;
    return true;
  }

  let nextScrollTop = rail.scrollTop;
  if (align === "nearest") {
    if (itemTop - SAGA_RAIL_PAD_PX < rail.scrollTop) {
      nextScrollTop = itemTop - SAGA_RAIL_PAD_PX;
    } else if (itemBottom + SAGA_RAIL_PAD_PX > rail.scrollTop + viewportH) {
      nextScrollTop = itemBottom + SAGA_RAIL_PAD_PX - viewportH;
    }
  } else {
    nextScrollTop = itemTop - (viewportH - itemHeight) * 0.5;
  }

  rail.scrollTop = Math.max(0, Math.min(maxScroll, Math.round(nextScrollTop)));
  return true;
}

/**
 * Restores a persisted chapter-rail scroll position when reopening on the same act (desktop),
 * or scrolls the active chapter cleanly inside `rail` without touching ancestor containers.
 */
export function restoreSagaRailScroll({
  rail,
  activeChapterEl,
  activeActId,
  savedState,
  compact = false,
}: {
  rail: SagaRailScrollTarget | null;
  activeChapterEl: SagaRailChapterTarget | null;
  activeActId: ActId;
  savedState: SagaRailScrollState | null;
  compact?: boolean;
}): "restored" | "scrolled" | "noop" {
  const isFirstAct = activeActId === OBSERVATORY_ACTS[0]?.id;
  if (rail && !compact && !isFirstAct && savedState && savedState.actId === activeActId) {
    const viewportH = typeof rail.clientHeight === "number" ? rail.clientHeight : 0;
    const maxScroll =
      typeof rail.scrollHeight === "number" && viewportH > 0
        ? Math.max(0, rail.scrollHeight - viewportH)
        : Number.POSITIVE_INFINITY;
    rail.scrollTop = Math.max(0, Math.min(maxScroll, savedState.scrollTop));
    return "restored";
  }
  if (scrollChapterIntoRail(rail, activeChapterEl, "center", isFirstAct)) {
    return "scrolled";
  }
  return "noop";
}

export function hasActCosmicScar(
  actId: ActId,
  memory: CosmicMemory,
  testMode: boolean,
): boolean {
  if (testMode) return false;
  switch (actId) {
    case "red-coast":
      return memory.redCoastTransmitted;
    case "droplet-qcd":
      return memory.dropletFleetSilenced;
    case "photoid-time":
      return memory.photoidStarShattered;
    case "dimensions":
      return memory.foilCollapseWitnessed;
    case "pocket-universe":
      return memory.pocketMassFate !== "pending";
    default:
      return false;
  }
}

export function countActCosmicScars(memory: CosmicMemory, testMode: boolean): number {
  if (testMode) return 0;
  return (
    Number(memory.redCoastTransmitted) +
    Number(memory.dropletFleetSilenced) +
    Number(memory.photoidStarShattered) +
    Number(memory.foilCollapseWitnessed) +
    Number(memory.pocketMassFate !== "pending")
  );
}

export function filterSagaActs(query: string, locale: Locale) {
  const q = query.trim().toLowerCase();
  if (!q) return OBSERVATORY_ACTS;
  return OBSERVATORY_ACTS.filter((item) => {
    const node = SAGA_SPATIAL_NODES.find((n) => n.actId === item.id);
    const haystack = [
      item.index,
      item.title[locale],
      item.shortNav[locale],
      item.l1.hook[locale],
      node?.code ?? "",
      node?.scaleTag[locale] ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}
