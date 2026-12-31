import { ArrowRight, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COMPACT_EPISTEMIC_LABELS } from "../content/actMeta";
import { OBSERVATORY_ACTS } from "../content/acts";
import { ACT_MEDALLION_MAP } from "../content/acts.manifest";
import {
  SAGA_ATLAS_STARS,
  SAGA_SCALE_RINGS,
  SAGA_SPATIAL_NODES,
} from "../content/sagaAtlasData";
import { SCENE_CONTRACTS } from "../content/sceneContracts";
import { UI_STRINGS } from "../content/uiStrings";
import {
  useObservatoryStore,
  type ActId,
  type Locale,
} from "../state/observatoryStore";
import { CloseButton } from "./components/CloseButton";
import { ModalDialog } from "./components/ModalDialog";
import { applyStoryBeatQuery } from "./hud/actPhenomenon";
import { SAGA_RING_LABEL_DY } from "./saga/paintSpiralGalaxy";
import {
  countActCosmicScars,
  filterSagaActs,
  hasActCosmicScar,
  restoreSagaRailScroll,
  scrollChapterIntoRail,
  type SagaRailScrollState,
} from "./saga/sagaRailScroll";
import { SagaSkyCanvas } from "./saga/SagaSkyCanvas";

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

export {
  filterSagaActs,
  hasActCosmicScar,
  restoreSagaRailScroll,
  SAGA_ATLAS_STARS,
  SAGA_RING_LABEL_DY,
  SAGA_SCALE_RINGS,
  SAGA_SPATIAL_NODES,
  scrollChapterIntoRail,
  type SagaRailScrollState,
};

/** Compact sidebar epistemic labels that fit cleanly beside scale tags without mid-word truncation. */
const SAGA_RAIL_EPISTEMIC: Readonly<Record<string, Record<Locale, string>>> = COMPACT_EPISTEMIC_LABELS;

const MOBILE_TABS: Record<Locale, { list: string; map: string }> = {
  ru: { list: "Главы", map: "Карта неба" },
  en: { list: "Chapters", map: "Sky map" },
  "zh-CN": { list: "篇章", map: "星图" },
};

let lastSagaRailScrollState: SagaRailScrollState | null = null;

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

export function SagaMapOverlay() {
  const activeModal = useObservatoryStore((s) => s.activeModal);
  const locale = useObservatoryStore((s) => s.locale);
  const currentAct = useObservatoryStore((s) => s.act);
  const testMode = useObservatoryStore((s) => s.testMode);
  const characterShortcutsEnabled = useObservatoryStore((s) => s.characterShortcutsEnabled);
  const cosmicMemory = useObservatoryStore((s) => s.cosmicMemory);
  const resetCosmicMemory = useObservatoryStore((s) => s.resetCosmicMemory);
  const closeModal = useObservatoryStore((s) => s.closeModal);
  const setAct = useObservatoryStore((s) => s.setAct);
  const scarCount = countActCosmicScars(cosmicMemory, testMode);

  const [query, setQuery] = useState("");
  const [focusedActId, setFocusedActId] = useState<ActId>(currentAct);
  const [mobileTab, setMobileTab] = useState<"list" | "map">("list");
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.innerWidth < 768);
  const [zoom, setZoom] = useState(1);
  const searchRef = useRef<HTMLInputElement | null>(null);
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
      const rail: SagaRailScrollTarget | null = chapterRailRef.current;
      const latestFocusedActId = focusedActIdRef.current;
      if (returningFromMapTab) {
        const focusedChapterEl: SagaRailChapterTarget | null =
          chapterButtonRefs.current[latestFocusedActId] ?? null;
        scrollChapterIntoRail(
          rail,
          focusedChapterEl,
          "nearest",
          latestFocusedActId === OBSERVATORY_ACTS[0]?.id,
        );
      } else {
        const activeChapterEl: SagaRailChapterTarget | null =
          chapterButtonRefs.current[currentAct] ?? null;
        const result = restoreSagaRailScroll({
          rail,
          activeChapterEl,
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
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (characterShortcutsEnabled && e.key === "/" && document.activeElement !== searchRef.current) {
        e.preventDefault();
        setMobileTab("list");
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [characterShortcutsEnabled, isOpen]);

  const filteredActs = useMemo(() => filterSagaActs(query, locale), [query, locale]);
  const focusedAct =
    OBSERVATORY_ACTS.find((a) => a.id === focusedActId) ?? OBSERVATORY_ACTS[0];
  const focusedNode =
    SAGA_SPATIAL_NODES.find((n) => n.actId === focusedAct.id) ?? SAGA_SPATIAL_NODES[0];

  const arch = ui.archAudit;
  const interpolate = (template: string, values: Record<string, string>) =>
    Object.entries(values).reduce((text, [key, value]) => text.replace(`{${key}}`, value), template);

  const navigateToAct = useCallback(
    (id: ActId) => {
      setAct(id);
      closeModal();
    },
    [setAct, closeModal],
  );

  const handleZoomIn = useCallback(
    () => setZoom((z) => Math.min(2.2, Number((z + 0.25).toFixed(2)))),
    [],
  );
  const handleZoomOut = useCallback(
    () => setZoom((z) => Math.max(0.9, Number((z - 0.25).toFixed(2)))),
    [],
  );
  const handleZoomReset = useCallback(() => setZoom(1), []);
  const handleRecenterCurrent = useCallback(() => {
    setFocusedActId(currentAct);
    setZoom(1);
    scrollChapterIntoRail(
      chapterRailRef.current,
      chapterButtonRefs.current[currentAct] ?? null,
      "center",
      currentAct === OBSERVATORY_ACTS[0]?.id,
    );
  }, [currentAct]);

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
        <aside
          className={`${mobileTab === "list" ? "flex" : "hidden"} min-h-0 w-full flex-1 overflow-hidden md:flex md:flex-none flex-col border-b border-[#e8cfa0]/14 bg-[#0c0a08] px-4 py-4 md:h-full md:w-[clamp(19rem,22cqi,31rem)] md:border-r md:border-b-0 md:px-5 md:py-6`}
        >
          <div className="flex shrink-0 items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono-tabular text-[0.6875rem] tracking-[0.16em] uppercase text-[#d7b579]">
                {ui.brand} · {OBSERVATORY_ACTS.length} {arch.sagaCount}
              </div>
              <h2
                id="saga-map-title"
                className="obs-heading-balance mt-1 text-[1.375rem] font-medium tracking-[-0.02em] text-[#f5f0e6]"
              >
                {arch.sagaHeading}
              </h2>
              {scarCount > 0 ? (
                <div className="mt-1.5 flex items-center gap-2 font-mono-tabular text-[0.6875rem] text-[#d7b579]/90">
                  <span>{interpolate(arch.sagaMemory, { count: String(scarCount) })}</span>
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
              placeholder={arch.sagaSearch}
              aria-label={arch.sagaSearch}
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
            {arch.sagaAll}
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
                            aria-label={arch.sagaScar}
                            title={arch.sagaScar}
                            className="pointer-events-none h-1.5 w-1.5 shrink-0 rounded-full bg-[#f2c678] shadow-[0_0_6px_rgba(242,198,120,0.65)]"
                          />
                        ) : null}
                      </div>
                      <div className="mt-0.5 truncate text-[0.71875rem] leading-snug text-[#b7ad9c]">
                        {node?.scaleTag[locale]} ·{" "}
                        {SAGA_RAIL_EPISTEMIC[item.epistemic]?.[locale] ?? ui.epistemic[item.epistemic]}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 font-mono-tabular text-[0.6875rem] uppercase tracking-wider ${
                        isFocused || isCurrent ? "text-[#f2ddb2]" : "text-[#9f9584]"
                      }`}
                    >
                      {isCurrent ? arch.sagaHere : node?.code}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Pane 2 + 3: Full-Bleed Interactive Milky Way Spatial Canvas + Floating Destination Card */}
        <div
          className={`relative flex min-h-0 min-w-0 flex-col bg-[#060504] md:flex-1 ${mobileTab === "map" ? "flex-1 overflow-y-auto" : "shrink-0"}`}
        >
          {/* Desktop Close Button */}
          <div className="absolute right-5 top-5 z-20 hidden md:block">
            <CloseButton onClick={closeModal} label={ui.close} />
          </div>

          <SagaSkyCanvas
            isOpen={isOpen}
            locale={locale}
            currentAct={currentAct}
            focusedActId={focusedAct.id}
            filteredActs={filteredActs}
            cosmicMemory={cosmicMemory}
            testMode={testMode}
            mobileTab={mobileTab}
            compact={compact}
            zoom={zoom}
            mapCaption={arch.sagaCaption}
            currentBadge={arch.sagaHere}
            zoomInLabel={ui.zoomIn}
            zoomOutLabel={ui.zoomOut}
            resetViewLabel={ui.resetView}
            onCompactChange={setCompact}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onZoomReset={handleZoomReset}
            onRecenterCurrent={handleRecenterCurrent}
            onFocusAct={setFocusedActId}
            onNavigateAct={navigateToAct}
          />

          {/* Pane 3: Floating Bottom Destination Card + Single Warm-Champagne Primary CTA (G1) */}
          <div className="relative z-20 shrink-0 border-t border-[#e8cfa0]/14 bg-[#0a0907]/94 px-4 py-3 backdrop-blur-md md:px-6 md:py-4">
            <div className="mx-auto flex max-w-[76rem] flex-col justify-between gap-3 lg:flex-row lg:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <Medallion item={focusedAct} destination />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="hidden md:block font-mono-tabular text-[0.71875rem] tracking-[0.14em] uppercase text-[#d7b579]">
                    {arch.sagaSelected} · {focusedNode.code} · {ui.bookNames[focusedAct.book]}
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
                <span>{arch.sagaOpen}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
