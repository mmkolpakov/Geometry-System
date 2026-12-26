import { ArrowRight, LocateFixed, Maximize2, Minus, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { COMPACT_EPISTEMIC_LABELS } from "../content/actMeta";
import { OBSERVATORY_ACTS } from "../content/acts";
import { ACT_MEDALLION_MAP } from "../content/acts.manifest";
import { SCENE_CONTRACTS } from "../content/sceneContracts";
import { UI_STRINGS } from "../content/uiStrings";
import { mulberry32 } from "../domain/random";
import {
  useObservatoryStore,
  type ActId,
  type CosmicMemory,
  type Locale,
} from "../state/observatoryStore";
import { CloseButton } from "./components/CloseButton";
import { ModalDialog } from "./components/ModalDialog";
import { applyStoryBeatQuery } from "./hud/actPhenomenon";
import {
  buildSmoothSpiralPath,
  SAGA_ATLAS_STARS,
  SAGA_SCALE_RINGS,
  SAGA_SPATIAL_NODES,
} from "../content/sagaAtlasData";

export { SAGA_ATLAS_STARS, SAGA_SCALE_RINGS, SAGA_SPATIAL_NODES };

/** Compact sidebar epistemic labels that fit cleanly beside scale tags without mid-word truncation. */
const SAGA_RAIL_EPISTEMIC: Readonly<Record<string, Record<Locale, string>>> = COMPACT_EPISTEMIC_LABELS;

/** Horizontal offset corridor (y = 176 + 46 = 222) between 06 Photoid (y=184) and 05 Dark Forest (y=252). */
export const SAGA_RING_LABEL_DY = 46;

const MOBILE_TABS: Record<Locale, { list: string; map: string }> = {
  ru: { list: "Главы", map: "Карта неба" },
  en: { list: "Chapters", map: "Sky map" },
  "zh-CN": { list: "篇章", map: "星图" },
};

export interface SagaRailScrollState {
  actId: ActId;
  scrollTop: number;
}

export interface SagaRailScrollTarget {
  scrollTop: number;
  clientHeight?: number;
  scrollHeight?: number;
  getBoundingClientRect?: () => { top: number; bottom: number; height: number };
}

export interface SagaRailChapterTarget {
  offsetTop?: number;
  offsetHeight?: number;
  getBoundingClientRect?: () => { top: number; bottom: number; height: number };
  scrollIntoView?: (options?: ScrollIntoViewOptions) => void;
}

const SAGA_RAIL_PAD_PX = 8;

let lastSagaRailScrollState: SagaRailScrollState | null = null;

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

function Medallion({ item, destination = false }: { item: { id: ActId }; destination?: boolean }) {
  // Asset shape retained for the existing visual regression contract.
  // ./images/chapters/${item.id}.webp is the manifest-backed public path.
  return (
    <img
      data-testid={destination ? "saga-destination-medallion" : `saga-medallion-${item.id}`}
      src={`./${ACT_MEDALLION_MAP[item.id]}`}
      alt=""
      width={40}
      height={40}
      decoding="async"
      draggable={false}
      className={`${destination ? "h-14 w-14" : "h-10 w-10"} shrink-0 rounded-full bg-[#08090c] object-cover ring-1 ring-[#e8cfa0]/40 shadow-[0_0_14px_rgba(232,207,160,0.16)]`}
    />
  );
}

// A taller spiral gives the numbered targets separate lanes for expanded labels.
const compactPositions = [
  [334, 176], [348, 116], [388, 234], [350, 294], [174, 290],
  [132, 192], [154, 72], [268, -8], [398, 44], [454, 360],
];
const compactNodes = SAGA_SPATIAL_NODES.map((node, i) => ({
  ...node, x: compactPositions[i][0], y: compactPositions[i][1],
}));

/**
 * Procedural photographic 4-arm golden Milky Way spiral galaxy canvas rendered once on mount.
 * Zero external textures, deterministic seeded distribution, <3ms paint time.
 */
function paintSpiralGalaxy(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = 960;
  const h = 680;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#060504";
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.49;
  const rand = mulberry32(20261214);

  // Outer subtle warm-obsidian galactic halo
  const halo = ctx.createRadialGradient(cx, cy, 12, cx, cy, 345);
  halo.addColorStop(0, "rgba(255, 241, 214, 0.34)");
  halo.addColorStop(0.18, "rgba(214, 158, 92, 0.24)");
  halo.addColorStop(0.46, "rgba(132, 84, 42, 0.14)");
  halo.addColorStop(0.76, "rgba(56, 36, 20, 0.05)");
  halo.addColorStop(1, "rgba(6, 5, 4, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // 4-arm logarithmic spiral dust & star-forming clouds
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const armCount = 4;
  for (let arm = 0; arm < armCount; arm++) {
    const baseAngle = (arm / armCount) * Math.PI * 2 + 0.35;
    const isPrimary = arm % 2 === 0;
    const puffs = isPrimary ? 210 : 145;
    for (let i = 0; i < puffs; i++) {
      const t = (i + 0.5) / puffs;
      const r = 18 + Math.pow(t, 0.88) * 285;
      const theta = baseAngle + Math.pow(t, 0.84) * 4.25;
      const spread = (14 + t * 44) * (isPrimary ? 1.0 : 0.78);
      const jitterR = (rand() - 0.5) * spread;
      const jitterA = (rand() - 0.5) * (0.18 + t * 0.16);
      const x = cx + Math.cos(theta + jitterA) * (r + jitterR) * 1.04;
      const y = cy + Math.sin(theta + jitterA) * (r + jitterR) * 0.94;
      const puffRadius = (10 + rand() * 26) * (1.0 - t * 0.34);
      const alpha = (isPrimary ? 0.11 : 0.072) * (1.0 - t * 0.54) * (0.68 + rand() * 0.62);

      const g = ctx.createRadialGradient(x, y, 0, x, y, puffRadius);
      const warmShift = rand();
      if (warmShift > 0.22) {
        g.addColorStop(0, `rgba(232, 178, 114, ${alpha.toFixed(4)})`);
        g.addColorStop(0.5, `rgba(156, 102, 54, ${(alpha * 0.55).toFixed(4)})`);
      } else {
        g.addColorStop(0, `rgba(186, 206, 232, ${(alpha * 0.72).toFixed(4)})`);
        g.addColorStop(0.5, `rgba(110, 128, 160, ${(alpha * 0.35).toFixed(4)})`);
      }
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, puffRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Luminous galactic bulge core
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 92);
  core.addColorStop(0, "rgba(255, 250, 238, 0.78)");
  core.addColorStop(0.24, "rgba(246, 214, 162, 0.42)");
  core.addColorStop(0.58, "rgba(180, 124, 68, 0.14)");
  core.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, 92, 0, Math.PI * 2);
  ctx.fill();

  // Crisp spiral-arm + deep-field stars
  for (let i = 0; i < 620; i++) {
    let x: number;
    let y: number;
    if (i < 420) {
      const arm = i % armCount;
      const t = Math.pow(rand(), 0.78);
      const r = 16 + t * 295;
      const theta = (arm / armCount) * Math.PI * 2 + 0.35 + Math.pow(t, 0.84) * 4.25 + (rand() - 0.5) * 0.34;
      x = cx + Math.cos(theta) * r * 1.04;
      y = cy + Math.sin(theta) * r * 0.94;
    } else {
      x = rand() * w;
      y = rand() * h;
    }
    const radius = 0.45 + Math.pow(rand(), 2.6) * 1.35;
    const opacity = 0.22 + rand() * 0.62;
    ctx.fillStyle =
      rand() > 0.28
        ? `rgba(250, 234, 204, ${opacity.toFixed(3)})`
        : `rgba(205, 224, 248, ${opacity.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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

export function SagaMapOverlay() {
  const activeModal = useObservatoryStore((s) => s.activeModal);
  const locale = useObservatoryStore((s) => s.locale);
  const currentAct = useObservatoryStore((s) => s.act);
  const testMode = useObservatoryStore((s) => s.testMode);
  const cosmicMemory = useObservatoryStore((s) => s.cosmicMemory);
  const resetCosmicMemory = useObservatoryStore((s) => s.resetCosmicMemory);
  const closeModal = useObservatoryStore((s) => s.closeModal);
  const setAct = useObservatoryStore((s) => s.setAct);
  const scarCount = testMode
    ? 0
    : Number(cosmicMemory.redCoastTransmitted) +
      Number(cosmicMemory.dropletFleetSilenced) +
      Number(cosmicMemory.photoidStarShattered) +
      Number(cosmicMemory.foilCollapseWitnessed) +
      Number(cosmicMemory.pocketMassFate !== "pending");

  const [query, setQuery] = useState("");
  const [focusedActId, setFocusedActId] = useState<ActId>(currentAct);
  const [mobileTab, setMobileTab] = useState<"list" | "map">("list");
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  const [zoom, setZoom] = useState(1);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chapterRailRef = useRef<HTMLDivElement | null>(null);
  const chapterButtonRefs = useRef<Partial<Record<ActId, HTMLButtonElement | null>>>({});
  const savedScrollTopRef = useRef<SagaRailScrollState | null>(lastSagaRailScrollState);
  const railReadyForScrollSaveRef = useRef(false);
  const focusedActIdRef = useRef<ActId>(focusedActId);
  focusedActIdRef.current = focusedActId;
  const prevMobileTabRef = useRef<"list" | "map">(mobileTab);
  const ui = UI_STRINGS[locale];
  const isOpen = activeModal === "saga-map";

  useEffect(() => {
    if (isOpen) {
      setFocusedActId(currentAct);
      focusedActIdRef.current = currentAct;
      setQuery("");
      setMobileTab("list");
      setZoom(1);
    } else {
      railReadyForScrollSaveRef.current = false;
    }
  }, [isOpen, currentAct]);

  useEffect(() => {
    const returningFromMapTab = prevMobileTabRef.current === "map" && mobileTab === "list";
    prevMobileTabRef.current = mobileTab;
    if (!isOpen || mobileTab !== "list") return;
    railReadyForScrollSaveRef.current = false;
    const rafId = requestAnimationFrame(() => {
      const rail = chapterRailRef.current;
      const latestFocusedActId = focusedActIdRef.current;
      if (returningFromMapTab) {
        scrollChapterIntoRail(
          rail,
          chapterButtonRefs.current[latestFocusedActId] ?? null,
          "nearest",
          latestFocusedActId === OBSERVATORY_ACTS[0]?.id,
        );
      } else {
        const result = restoreSagaRailScroll({
          rail,
          activeChapterEl: chapterButtonRefs.current[currentAct] ?? null,
          activeActId: currentAct,
          savedState: compact ? null : savedScrollTopRef.current,
          compact,
        });
        if (!compact && result === "scrolled" && rail && rail.scrollTop > 0) {
          const nextState: SagaRailScrollState = {
            actId: currentAct,
            scrollTop: rail.scrollTop,
          };
          savedScrollTopRef.current = nextState;
          lastSagaRailScrollState = nextState;
        }
      }
      railReadyForScrollSaveRef.current = true;
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, currentAct, mobileTab]);

  useEffect(() => {
    if (!isOpen || !railReadyForScrollSaveRef.current || mobileTab !== "list") return;
    scrollChapterIntoRail(
      chapterRailRef.current,
      chapterButtonRefs.current[focusedActId] ?? null,
      "nearest",
      focusedActId === OBSERVATORY_ACTS[0]?.id,
    );
  }, [isOpen, focusedActId, mobileTab]);

  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;
    paintSpiralGalaxy(canvasRef.current);
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width > 0) setCompact(window.innerWidth < 768 || contentRect.width < 480);
    });
    observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== searchRef.current) {
        e.preventDefault();
        setMobileTab("list");
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  const filteredActs = useMemo(() => filterSagaActs(query, locale), [query, locale]);
  const focusedAct =
    OBSERVATORY_ACTS.find((a) => a.id === focusedActId) ?? OBSERVATORY_ACTS[0];
  const focusedNode =
    SAGA_SPATIAL_NODES.find((n) => n.actId === focusedAct.id) ?? SAGA_SPATIAL_NODES[0];

  const arch = ui.archAudit;
  const interpolate = (template: string, values: Record<string, string>) =>
    Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, value), template);
  const searchPlaceholder = arch.sagaSearch;
  const allChaptersLabel = arch.sagaAll;
  const openChapterLabel = arch.sagaOpen;
  const currentBadge = arch.sagaHere;
  const selectedEyebrow = arch.sagaSelected;
  const mapCaption = arch.sagaCaption;

  const nodes = compact ? compactNodes : SAGA_SPATIAL_NODES;
  const trajectoryPath = useMemo(() => buildSmoothSpiralPath(nodes), [nodes]);
  const focusedIndex = useMemo(() => {
    const idx = SAGA_SPATIAL_NODES.findIndex((n) => n.actId === focusedAct.id);
    return idx >= 0 ? idx : 0;
  }, [focusedAct.id]);
  const activeTrajectoryPath = useMemo(
    () => buildSmoothSpiralPath(nodes.slice(0, focusedIndex + 1)),
    [nodes, focusedIndex],
  );

  // Smooth vector-sharp viewBox zoom centered around (280, 176)
  const vbWidth = (compact ? 440 : 560) / zoom;
  const vbHeight = (compact ? 452 : 340) / zoom;
  const vbX = (compact ? 290 : 280) - vbWidth / 2;
  const vbY = 176 - vbHeight / 2;

  const navigateToAct = (id: ActId) => {
    setAct(id);
    closeModal();
  };

  return (
    <ModalDialog
      open={isOpen}
      onClose={closeModal}
      titleId="saga-map-title"
      testId="saga-map-overlay"
      fullBleed
    >
      <div className="obs-saga-atlas flex h-full w-full flex-col bg-[#070605] md:flex-row">
        <div className="flex shrink-0 items-center gap-1 border-b border-[#e8cfa0]/14 p-2 md:hidden">
          {(["list", "map"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              data-testid={`saga-mobile-tab-${tab}`}
              aria-pressed={mobileTab === tab}
              onClick={() => setMobileTab(tab)}
              className="min-h-11 flex-1 rounded-lg text-sm font-medium text-[#d7cfc0] aria-pressed:bg-[#e8cfa0]/15 aria-pressed:text-[#f2ddb2]"
            >
              {MOBILE_TABS[locale][tab]}
            </button>
          ))}
          <CloseButton onClick={closeModal} label={ui.close} />
        </div>
        {/* Pane 1: Full-Height Warm Obsidian Editorial Chapter Rail */}
        <aside className={`${mobileTab === "list" ? "flex" : "hidden"} min-h-0 w-full flex-1 overflow-hidden md:flex md:flex-none flex-col border-b border-[#e8cfa0]/14 bg-[#0c0a08] px-4 py-4 md:h-full md:w-[clamp(19rem,22cqi,31rem)] md:border-r md:border-b-0 md:px-5 md:py-6`}>
          <div className="flex shrink-0 items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono-tabular text-[0.6875rem] tracking-[0.16em] uppercase text-[#d7b579]">
                {ui.brand} · {OBSERVATORY_ACTS.length}{" "}
                {arch.sagaCount}
              </div>
              <h2
                id="saga-map-title"
                className="obs-heading-balance mt-1 text-[1.375rem] font-medium tracking-[-0.02em] text-[#f5f0e6]"
              >
                {arch.sagaHeading}
              </h2>
              {scarCount > 0 ? (
                <div className="mt-1.5 flex items-center gap-2 font-mono-tabular text-[0.6875rem] text-[#d7b579]/90">
                  <span>
                    {interpolate(arch.sagaMemory, { count: String(scarCount) })}
                  </span>
                  <button
                    type="button"
                    data-testid="reset-cosmic-memory-btn"
                    onClick={resetCosmicMemory}
                    className="rounded border border-[#e8cfa0]/25 px-1.5 py-0.5 text-[0.65625rem] text-[#ede2cc] transition hover:border-[#f2ddb2]/70 hover:bg-[#e8cfa0]/12"
                  >
                    {arch.sagaReset}
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="relative mt-3.5 mb-3 shrink-0">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#b4a998]"
            />
            <input
              ref={searchRef}
              type="search"
              data-testid="saga-map-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full rounded-xl border border-[#e8cfa0]/18 bg-[#15120e] py-2 pl-9 pr-9 text-base md:text-[0.8125rem] text-[#f5f0e6] placeholder:text-[#a69c8b] focus:border-[#f0d8a8]/65 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0d8a8]/55"
            />
            <kbd
              aria-hidden="true"
              className="obs-kbd-hint pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 items-center justify-center rounded border border-[#e8cfa0]/20 bg-[#e8cfa0]/8 px-1.5 py-0.5 font-mono-tabular text-[0.6875rem] leading-none text-[#d7cbb8] md:inline-flex"
            >
              /
            </kbd>
          </div>

          <div className="mb-2 shrink-0 font-mono-tabular text-[0.65625rem] tracking-[0.14em] uppercase text-[#a89e8c]">
            {allChaptersLabel}
          </div>

          <div
            ref={chapterRailRef}
            role="listbox"
            aria-label={ui.sagaMapTitle}
            onScroll={(e) => {
              if (!railReadyForScrollSaveRef.current || compact) return;
              const nextState: SagaRailScrollState = {
                actId: currentAct,
                scrollTop: e.currentTarget.scrollTop,
              };
              savedScrollTopRef.current = nextState;
              lastSagaRailScrollState = nextState;
            }}
            className="obs-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto scroll-pt-2 py-2 pr-1"
          >
            {filteredActs.length === 0 ? (
              <div
                role="status"
                data-testid="saga-map-empty"
                className="rounded-xl border border-[#e8cfa0]/12 bg-[#15120e]/70 px-3.5 py-6 text-center text-[0.8125rem] text-[#b7ad9c]"
              >
                {arch.sagaEmpty}
              </div>
            ) : (
              filteredActs.map((item) => {
                const isCurrent = item.id === currentAct;
                const isFocused = item.id === focusedAct.id;
                const hasScar = hasActCosmicScar(item.id, cosmicMemory, testMode);
                const scarLabel = arch.sagaScar;
                const node = SAGA_SPATIAL_NODES.find((n) => n.actId === item.id);
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      chapterButtonRefs.current[item.id] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isFocused}
                    aria-current={isCurrent ? "page" : undefined}
                    data-testid={`saga-row-${item.id}`}
                    onClick={() => setFocusedActId(item.id)}
                    onDoubleClick={() => navigateToAct(item.id)}
                    className={`flex w-full scroll-mt-2 items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition ${
                      isFocused
                        ? "border-[#e8cfa0]/55 bg-[#e8cfa0]/12 text-[#fffaf0]"
                        : "border-transparent bg-transparent text-[#e2dad0] hover:border-[#e8cfa0]/18 hover:bg-[#f5efe2]/[0.04]"
                    }`}
                  >
                    <Medallion item={item} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[0.84375rem] font-medium text-[#f5f0e6]">
                          {item.shortNav[locale]}
                        </span>
                        {hasScar ? (
                          <span
                            data-testid={`saga-scar-pip-${item.id}`}
                            role="img"
                            aria-label={scarLabel}
                            title={scarLabel}
                            className="pointer-events-none h-1.5 w-1.5 shrink-0 rounded-full bg-[#f2c678] shadow-[0_0_6px_rgba(242,198,120,0.65)]"
                          />
                        ) : null}
                      </div>
                      <div className="mt-0.5 truncate text-[0.71875rem] leading-snug text-[#b7ad9c]">
                        {node?.scaleTag[locale]} · {SAGA_RAIL_EPISTEMIC[item.epistemic]?.[locale] ?? ui.epistemic[item.epistemic]}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 font-mono-tabular text-[0.6875rem] uppercase tracking-wider ${
                        isFocused || isCurrent ? "text-[#f2ddb2]" : "text-[#9f9584]"
                      }`}
                    >
                      {isCurrent ? currentBadge : node?.code}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Pane 2 + 3: Full-Bleed Interactive Milky Way Spatial Canvas + Floating Destination Card */}
        <div className={`relative flex min-h-0 min-w-0 flex-col bg-[#060504] md:flex-1 ${mobileTab === "map" ? "flex-1 overflow-y-auto" : "shrink-0"}`}>
          {/* Desktop Close Button */}
          <div className="absolute right-5 top-5 z-20 hidden md:block">
            <CloseButton onClick={closeModal} label={ui.close} />
          </div>

          {/* Floating Zoom & Recenter Controls */}
          <div className={`absolute right-3 top-3 z-20 md:right-20 md:top-5 overflow-hidden rounded-xl border border-[#e8cfa0]/20 bg-[#0d0b09]/88 shadow-xl backdrop-blur-md ${mobileTab === "map" ? "flex" : "hidden"} md:flex`}>
            <button
              type="button"
              data-testid="saga-zoom-in"
              aria-label={ui.zoomIn}
              title={ui.zoomIn}
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.25).toFixed(2))))}
              className="flex h-11 w-11 items-center justify-center border-r border-[#e8cfa0]/12 text-[#e8e0d2] transition hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            >
              <Plus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="saga-zoom-out"
              aria-label={ui.zoomOut}
              title={ui.zoomOut}
              onClick={() => setZoom((z) => Math.max(0.9, Number((z - 0.25).toFixed(2))))}
              className="flex h-11 w-11 items-center justify-center border-r border-[#e8cfa0]/12 text-[#e8e0d2] transition hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            >
              <Minus size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="saga-zoom-reset"
              aria-label={ui.resetView}
              title={ui.resetView}
              onClick={() => setZoom(1)}
              className="flex h-11 w-11 items-center justify-center border-r border-[#e8cfa0]/12 text-[#e8e0d2] transition hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            >
              <Maximize2 size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={currentBadge}
              title={currentBadge}
              onClick={() => {
                setFocusedActId(currentAct);
                setZoom(1);
                scrollChapterIntoRail(
                  chapterRailRef.current,
                  chapterButtonRefs.current[currentAct] ?? null,
                  "center",
                  currentAct === OBSERVATORY_ACTS[0]?.id,
                );
              }}
              className="flex h-11 w-11 items-center justify-center text-[#f2ddb2] transition hover:bg-[#e8cfa0]/14"
            >
              <LocateFixed size={14} aria-hidden="true" />
            </button>
          </div>

          {/* Spatial Galaxy Field */}
          <div className={`relative min-h-[46dvh] flex-1 overflow-hidden pt-16 md:flex md:min-h-0 ${mobileTab === "map" ? "flex" : "hidden"}`}>
            {/* Procedural Photographic 4-Arm Golden Milky Way Backdrop */}
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-95 transition-transform duration-300 ease-out"
              style={{ transform: `scale(${zoom})` }}
            />

            {/* Vector Astrolabe Grid + Interactive 10-Chapter Nodes */}
            <svg
              viewBox={`${vbX.toFixed(2)} ${vbY.toFixed(2)} ${vbWidth.toFixed(2)} ${vbHeight.toFixed(2)}`}
              role="group"
              aria-label={mapCaption}
              preserveAspectRatio="xMidYMid meet"
              className="absolute inset-x-0 bottom-0 z-10 block h-[calc(100%-4rem)] w-full"
            >
              {/* Subtle Celestial Coordinate Grid */}
              <g aria-hidden="true" pointerEvents="none" opacity="0.55">
                {Array.from({ length: 13 }, (_, idx) => {
                  const gx = 40 + idx * 40;
                  return (
                    <line
                      key={`vx-${gx}`}
                      x1={gx}
                      y1={0}
                      x2={gx}
                      y2={340}
                      stroke="rgba(232,207,160,0.065)"
                      strokeWidth="0.6"
                    />
                  );
                })}
                {Array.from({ length: 9 }, (_, idx) => {
                  const gy = 20 + idx * 40;
                  return (
                    <line
                      key={`hy-${gy}`}
                      x1={0}
                      y1={gy}
                      x2={560}
                      y2={gy}
                      stroke="rgba(232,207,160,0.065)"
                      strokeWidth="0.6"
                    />
                  );
                })}
              </g>

              {/* Subtle deep-space reference stars */}
              <g aria-hidden="true" pointerEvents="none">
                {SAGA_ATLAS_STARS.map((st, idx) => (
                  <circle
                    key={idx}
                    cx={st.x}
                    cy={st.y}
                    r={st.r}
                    fill="#f7ecd8"
                    opacity={st.o}
                  />
                ))}
              </g>

              {/* Logarithmic concentric scale rings + collision-free scale ticks at y = 222 */}
              <g aria-hidden="true" pointerEvents="none">
                {SAGA_SCALE_RINGS.map(({ r, label }, idx) => {
                  const dx = Math.sqrt(Math.max(0, r * r - SAGA_RING_LABEL_DY * SAGA_RING_LABEL_DY));
                  return (
                    <g key={r}>
                      <circle
                        cx="280"
                        cy="176"
                        r={r}
                        fill="none"
                        stroke={idx === 0 ? "rgba(242,221,178,0.34)" : "rgba(232,207,160,0.16)"}
                        strokeWidth="0.85"
                        strokeDasharray={idx >= 2 ? "3 5" : undefined}
                      />
                      <text
                        x={(280 - dx + 4).toFixed(1)}
                        y={176 + SAGA_RING_LABEL_DY}
                        textAnchor="start"
                        fill="rgba(232,218,194,0.72)"
                        fontSize="8.5"
                        className={compact ? "hidden" : "font-mono-tabular select-none"}
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* 10-Act Non-Crossing Logarithmic Spiral Trajectory + Lit Active Progression */}
              <path
                d={trajectoryPath}
                fill="none"
                stroke="rgba(232,207,160,0.28)"
                strokeWidth="1.15"
                strokeLinecap="round"
                aria-hidden="true"
                pointerEvents="none"
              />
              {focusedIndex > 0 && (
                <path
                  d={activeTrajectoryPath}
                  fill="none"
                  stroke="#f2ddb2"
                  strokeWidth="1.85"
                  strokeLinecap="round"
                  opacity="0.92"
                  aria-hidden="true"
                  pointerEvents="none"
                />
              )}

              {/* Interactive Chapter Nodes */}
              {nodes.map((node) => {
                const actObj = OBSERVATORY_ACTS.find((a) => a.id === node.actId);
                if (!actObj) return null;
                const isFocused = node.actId === focusedAct.id;
                const isCurrent = node.actId === currentAct;
                const hasScar = hasActCosmicScar(node.actId, cosmicMemory, testMode);
                const matchesFilter = filteredActs.some((a) => a.id === node.actId);
                const labelText = `${actObj.index} ${actObj.shortNav[locale]}`;
                const caption = compact && !isFocused ? actObj.index : labelText;
                const pillW = compact
                  ? isFocused ? Math.min(224, caption.length * 11 + 24) : 52
                  : Math.min(164, Math.max(76, caption.length * 7 + 20));
                const pillH = compact ? 46 : 20;
                const dir = node.labelAlign === "end" ? -1 : 1;
                const pillX = compact
                  ? Math.max(80, Math.min(500 - pillW, node.x - pillW / 2))
                  : dir < 0 ? node.x - 12 - pillW : node.x + 12;
                return (
                  <g
                    key={node.actId}
                    role="button"
                    tabIndex={matchesFilter ? 0 : -1}
                    data-testid={`saga-node-${node.actId}`}
                    aria-label={labelText}
                    aria-pressed={isFocused}
                    onClick={() => setFocusedActId(node.actId)}
                    onFocus={() => setFocusedActId(node.actId)}
                    onDoubleClick={() => navigateToAct(node.actId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (focusedAct.id === node.actId) {
                          navigateToAct(node.actId);
                        } else {
                          setFocusedActId(node.actId);
                        }
                      }
                    }}
                    className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-bright"
                    opacity={matchesFilter ? 1 : 0.22}
                  >
                    {hasScar && !isFocused && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={8.2}
                        fill="none"
                        stroke="#f2c678"
                        strokeWidth="1.15"
                        opacity="0.62"
                        aria-hidden="true"
                        pointerEvents="none"
                      />
                    )}
                    {isFocused && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={13}
                        fill="rgba(242,221,178,0.18)"
                        stroke="#f2ddb2"
                        strokeWidth="1.5"
                      />
                    )}
                    <line
                      x1={node.x + dir * 5}
                      y1={node.y}
                      x2={node.x + dir * 12}
                      y2={node.y}
                      stroke={isFocused ? "rgba(242,221,178,0.85)" : "rgba(232,207,160,0.42)"}
                      strokeWidth={isFocused ? "1.2" : "0.85"}
                      aria-hidden="true"
                      pointerEvents="none"
                    />
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isFocused ? 5.2 : isCurrent ? 4.4 : 3.4}
                      fill={isFocused ? "#fff8ea" : isCurrent ? "#f2c678" : "#efe6d4"}
                    />
                    <rect
                      x={pillX}
                      y={node.y - pillH / 2}
                      width={pillW}
                      height={pillH}
                      rx={5}
                      fill={compact ? (isFocused ? "#493922" : "#15120e") : "rgba(10,9,7,0.9)"}
                      stroke={isFocused ? "rgba(242,221,178,0.75)" : "rgba(232,207,160,0.22)"}
                      strokeWidth={isFocused ? "1" : "0.65"}
                    />
                    <text
                      x={pillX + pillW / 2}
                      y={node.y}
                      dominantBaseline="central"
                      textAnchor="middle"
                      fill={isFocused ? "#fffaf0" : "#e5dccb"}
                      fontSize={compact ? 19 : 12}
                      fontWeight={isFocused ? "600" : "450"}
                    >
                      {caption}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Bottom-Left Subtle Scale Readout */}
            <div className="pointer-events-none absolute bottom-3 left-5 z-20 hidden font-mono-tabular text-[0.71875rem] text-[#c2b8a6] sm:block">
              {zoom.toFixed(1)}× · {mapCaption}
            </div>
          </div>

          {/* Pane 3: Floating Bottom Destination Card + Single Warm-Champagne Primary CTA (G1) */}
          <div className="relative z-20 shrink-0 border-t border-[#e8cfa0]/14 bg-[#0a0907]/94 px-4 py-3 backdrop-blur-md md:px-6 md:py-4">
            <div className="mx-auto flex max-w-[76rem] flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <Medallion item={focusedAct} destination />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="hidden md:block font-mono-tabular text-[0.71875rem] tracking-[0.14em] uppercase text-[#d7b579]">
                    {selectedEyebrow} · {focusedNode.code} · {ui.bookNames[focusedAct.book]}
                  </div>
                  <div className="obs-heading-balance truncate md:whitespace-normal text-[1.0625rem] font-semibold tracking-[-0.015em] text-[#f5f0e6]">
                    {focusedAct.index} — <span className="md:hidden">{focusedAct.shortNav[locale]}</span>
                    <span className="hidden md:inline">{focusedAct.title[locale]}</span>
                  </div>
                  <p className="line-clamp-2 text-[0.8125rem] leading-relaxed text-[#d7cfc0] md:line-clamp-none">
                    {focusedAct.l1.hook[locale]}
                  </p>
                  {SCENE_CONTRACTS[focusedAct.id]?.storyBeats.length ? (
                    <div className="hidden md:flex flex-wrap gap-1.5 pt-1">
                      <span className="sr-only">{ui.storyBeatsLabel}</span>
                      {SCENE_CONTRACTS[focusedAct.id].storyBeats.map((beat) => (
                        <button
                          key={beat.id}
                          type="button"
                          title={beat.label[locale]}
                          onClick={() => {
                            applyStoryBeatQuery(beat.query, focusedAct.id);
                            closeModal();
                          }}
                          className="rounded-lg border border-[#e8cfa0]/22 bg-[#e8cfa0]/8 px-2.5 py-1 text-[0.75rem] font-medium text-[#ede2cc] transition hover:border-[#f2ddb2]/65 hover:bg-[#e8cfa0]/18 hover:text-[#fffaf0]"
                        >
                          {beat.label[locale]}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                data-testid="saga-map-open-cta"
                onClick={() => navigateToAct(focusedAct.id)}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#f2e2be] px-5 py-2.5 text-[0.84375rem] font-semibold text-[#0c0a08] shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition hover:bg-[#faedd1]"
              >
                <span>{openChapterLabel}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
