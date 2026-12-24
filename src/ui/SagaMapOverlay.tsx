import { ArrowRight, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { OBSERVATORY_ACTS } from "../content/acts";
import { SCENE_CONTRACTS } from "../content/sceneContracts";
import { UI_STRINGS } from "../content/uiStrings";
import {
  parseObservatoryQuery,
  useObservatoryStore,
  type ActId,
  type Locale,
} from "../state/observatoryStore";
import { CloseButton } from "./components/CloseButton";
import { ModalDialog } from "./components/ModalDialog";

export interface SagaSpatialNode {
  actId: ActId;
  code: string;
  x: number;
  y: number;
  ring: number;
  labelAlign: "start" | "end";
  scaleTag: Record<Locale, string>;
}

/**
 * Logarithmic cosmic-scale coordinates (viewBox 0 0 560 340) tracing the Three-Body
 * trilogy + Redemption of Time from 1 AU Solar System out to 10D Calabi-Yau / CCC aeons.
 */
export const SAGA_SPATIAL_NODES: readonly SagaSpatialNode[] = [
  { actId: "red-coast", code: "S01", x: 280, y: 180, ring: 1, labelAlign: "start", scaleTag: { ru: "1–170 а.е.", en: "1–170 AU", "zh-CN": "1–170 AU" } },
  { actId: "three-suns", code: "T02", x: 216, y: 138, ring: 2, labelAlign: "end", scaleTag: { ru: "4,24 св. года", en: "4.24 ly", "zh-CN": "4.24 光年" } },
  { actId: "surface-sky", code: "T03", x: 180, y: 206, ring: 2, labelAlign: "end", scaleTag: { ru: "Горизонт", en: "Horizon", "zh-CN": "行星地表" } },
  { actId: "droplet-qcd", code: "J04", x: 356, y: 142, ring: 2, labelAlign: "start", scaleTag: { ru: "Юпитер · 3,5 м", en: "Jupiter · 3.5 m", "zh-CN": "木星 · 3.5 米" } },
  { actId: "dark-forest", code: "G05", x: 384, y: 224, ring: 3, labelAlign: "start", scaleTag: { ru: "130 св. лет", en: "130 ly (Gaia)", "zh-CN": "130 光年" } },
  { actId: "photoid-time", code: "R06", x: 274, y: 276, ring: 3, labelAlign: "start", scaleTag: { ru: "0,99 c · ОТО", en: "0.99 c · GR", "zh-CN": "0.99 c · 相对论" } },
  { actId: "geometry-cosmos", code: "W07", x: 152, y: 268, ring: 4, labelAlign: "end", scaleTag: { ru: "Метрика · ГВ", en: "Curvature · GW", "zh-CN": "曲率与引力波" } },
  { actId: "dimensions", code: "D08", x: 118, y: 92, ring: 4, labelAlign: "start", scaleTag: { ru: "4D → 2D", en: "4D → 2D", "zh-CN": "四维与二向箔" } },
  { actId: "pocket-universe", code: "P09", x: 296, y: 66, ring: 4, labelAlign: "start", scaleTag: { ru: "1 км³ · Ωc", en: "1 km³ · Ωc", "zh-CN": "647 号小宇宙" } },
  { actId: "redemption-time", code: "C10", x: 456, y: 108, ring: 5, labelAlign: "end", scaleTag: { ru: "10D · Эоны", en: "10D · CCC", "zh-CN": "十维与共形循环" } },
];

export const SAGA_SCALE_RINGS: readonly { r: number; label: string }[] = [
  { r: 52, label: "1 AU" },
  { r: 108, label: "4.2 ly" },
  { r: 168, label: "130 ly" },
  { r: 228, label: "10D · CCC" },
];

export const SAGA_ATLAS_STARS: readonly { x: number; y: number; r: number; o: number }[] = [
  { x: 36, y: 28, r: 0.9, o: 0.45 }, { x: 84, y: 52, r: 1.1, o: 0.55 }, { x: 142, y: 34, r: 0.8, o: 0.4 },
  { x: 204, y: 42, r: 1.0, o: 0.5 }, { x: 262, y: 24, r: 0.8, o: 0.35 }, { x: 344, y: 36, r: 1.2, o: 0.6 },
  { x: 418, y: 28, r: 0.9, o: 0.45 }, { x: 496, y: 46, r: 1.1, o: 0.55 }, { x: 528, y: 92, r: 0.9, o: 0.42 },
  { x: 46, y: 128, r: 1.0, o: 0.48 }, { x: 76, y: 196, r: 0.8, o: 0.38 }, { x: 34, y: 274, r: 1.1, o: 0.52 },
  { x: 96, y: 312, r: 0.9, o: 0.42 }, { x: 186, y: 306, r: 1.0, o: 0.46 }, { x: 244, y: 318, r: 0.8, o: 0.36 },
  { x: 332, y: 312, r: 1.1, o: 0.52 }, { x: 412, y: 294, r: 0.9, o: 0.45 }, { x: 478, y: 256, r: 1.2, o: 0.58 },
  { x: 518, y: 194, r: 0.9, o: 0.44 }, { x: 486, y: 156, r: 0.8, o: 0.38 }, { x: 426, y: 186, r: 1.0, o: 0.42 },
  { x: 148, y: 162, r: 0.8, o: 0.35 }, { x: 356, y: 84, r: 0.9, o: 0.45 }, { x: 226, y: 238, r: 0.8, o: 0.38 },
];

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
  const closeModal = useObservatoryStore((s) => s.closeModal);
  const setAct = useObservatoryStore((s) => s.setAct);

  const [query, setQuery] = useState("");
  const [focusedActId, setFocusedActId] = useState<ActId>(currentAct);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const ui = UI_STRINGS[locale];
  const isOpen = activeModal === "saga-map";

  useEffect(() => {
    if (isOpen) {
      setFocusedActId(currentAct);
      setQuery("");
    }
  }, [isOpen, currentAct]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== searchRef.current) {
        e.preventDefault();
        searchRef.current?.focus();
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

  const searchPlaceholder =
    locale === "ru"
      ? "Глава, явление или код"
      : locale === "zh-CN"
        ? "搜索幕次、物理现象或编号"
        : "Chapter, physics or code";
  const openChapterLabel =
    locale === "ru"
      ? "Открыть главу"
      : locale === "zh-CN"
        ? "进入本章"
        : "Open chapter";
  const currentBadge =
    locale === "ru" ? "ЗДЕСЬ" : locale === "zh-CN" ? "当前" : "HERE";
  const selectedEyebrow =
    locale === "ru"
      ? "ВЫБРАННАЯ ГЛАВА"
      : locale === "zh-CN"
        ? "已选章节"
        : "SELECTED CHAPTER";
  const mapCaption =
    locale === "ru"
      ? "Логарифмическая карта масштабов · 10 глав саги"
      : locale === "zh-CN"
        ? "对数宇宙尺度图谱 · 十大篇章"
        : "Logarithmic cosmic scale map · 10 chapters";

  const trajectoryPath = useMemo(
    () =>
      SAGA_SPATIAL_NODES.map((n, i) => `${i === 0 ? "M" : "L"} ${n.x} ${n.y}`).join(" "),
    [],
  );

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
      maxWidthClass="max-w-5xl"
    >
      {/* Top Header */}
      <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
        <div className="min-w-0">
          <div className="font-mono-tabular text-[12px] tracking-wider uppercase text-amber">
            {ui.brand} · {OBSERVATORY_ACTS.length}{" "}
            {locale === "ru" ? "ГЛАВ" : locale === "zh-CN" ? "幕" : "CHAPTERS"}
          </div>
          <h2
            id="saga-map-title"
            className="mt-0.5 font-editorial text-xl font-medium text-ink-primary"
          >
            {ui.sagaMapTitle}
          </h2>
        </div>
        <CloseButton onClick={closeModal} label={ui.close} />
      </div>

      {/* 3-Pane Imperium-Inspired Spatial Atlas: Left List | Center Light-Cone Map | Bottom Detail Card */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[270px_minmax(0,1fr)]">
        {/* Pane 1: Searchable 10-Chapter Rail */}
        <div className="flex min-h-0 flex-col border-white/10 md:border-r md:pr-3">
          <div className="relative mb-2.5">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#a8b8cc]"
            />
            <input
              ref={searchRef}
              type="search"
              data-testid="saga-map-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full rounded-lg border border-white/14 bg-white/5 py-2 pl-8 pr-8 text-[12.5px] text-ink-primary placeholder:text-[#9eb0c6] focus:border-cyan-bright/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-bright/60"
            />
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-white/18 bg-white/6 px-1.5 py-0.5 font-mono-tabular text-[11px] leading-none text-[#cbd7e6]"
            >
              /
            </kbd>
          </div>

          <div
            role="listbox"
            aria-label={ui.sagaMapTitle}
            className="obs-scroll max-h-[240px] space-y-1 overflow-y-auto pr-1 md:max-h-[340px]"
          >
            {filteredActs.map((item) => {
              const isCurrent = item.id === currentAct;
              const isFocused = item.id === focusedAct.id;
              const node = SAGA_SPATIAL_NODES.find((n) => n.actId === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isFocused}
                  aria-current={isCurrent ? "page" : undefined}
                  data-testid={`saga-row-${item.id}`}
                  onClick={() => setFocusedActId(item.id)}
                  onDoubleClick={() => navigateToAct(item.id)}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                    isFocused
                      ? "border-cyan-bright/65 bg-cyan/12 text-white"
                      : "border-transparent bg-white/[0.025] text-[#dce5f0] hover:border-white/15 hover:bg-white/6"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-tabular text-[12px] font-semibold text-amber-bright">
                        {item.index}
                      </span>
                      <span className="truncate text-[13px] font-medium text-ink-primary">
                        {item.shortNav[locale]}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[12px] leading-snug text-[#b9c8da]">
                      {node?.scaleTag[locale]} · {ui.epistemic[item.epistemic]}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-[11px] uppercase tracking-wider text-cyan-bright">
                    {isCurrent ? currentBadge : node?.code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pane 2 + 3: Interactive Cosmic-Scale Spatial Map + Bottom Selected Destination Card */}
        <div className="flex min-w-0 flex-col gap-3">
          {/* Interactive Logarithmic Scale Map */}
          <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#050810]">
            <svg
              viewBox="0 0 560 340"
              role="group"
              aria-label={mapCaption}
              className="block h-[220px] w-full sm:h-[260px]"
            >
              <defs>
                <radialGradient id="sagaCoreGlow" cx="50%" cy="53%" r="54%">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.28" />
                  <stop offset="38%" stopColor="#38bdf8" stopOpacity="0.11" />
                  <stop offset="100%" stopColor="#040710" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="sagaNebulaAccent" cx="76%" cy="32%" r="36%">
                  <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#040710" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="560" height="340" fill="url(#sagaCoreGlow)" />
              <rect width="560" height="340" fill="url(#sagaNebulaAccent)" />

              {/* Subtle deep-space background starfield */}
              {SAGA_ATLAS_STARS.map((st, idx) => (
                <circle
                  key={idx}
                  cx={st.x}
                  cy={st.y}
                  r={st.r}
                  fill="#e2e8f0"
                  opacity={st.o}
                />
              ))}

              {/* Subtle astrolabe radial compass hairlines */}
              {[0, 45, 90, 135].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                const dx = Math.cos(rad) * 238;
                const dy = Math.sin(rad) * 165;
                return (
                  <line
                    key={deg}
                    x1={280 - dx}
                    y1={176 - dy}
                    x2={280 + dx}
                    y2={176 + dy}
                    stroke="rgba(148,163,184,0.075)"
                    strokeWidth="0.75"
                  />
                );
              })}

              {/* Logarithmic concentric scale rings + scale ticks */}
              {SAGA_SCALE_RINGS.map(({ r, label }, idx) => (
                <g key={r}>
                  <circle
                    cx="280"
                    cy="176"
                    r={r}
                    fill="none"
                    stroke={idx === 0 ? "rgba(245,158,11,0.26)" : "rgba(148,163,184,0.16)"}
                    strokeDasharray={idx >= 2 ? "3 5" : undefined}
                  />
                  <text
                    x={280 - r + 5}
                    y={172}
                    textAnchor="start"
                    fill="rgba(148,163,184,0.56)"
                    fontSize="9.5"
                    className="font-mono-tabular select-none"
                  >
                    {label}
                  </text>
                </g>
              ))}

              {/* Subtle 10-act light-cone trajectory */}
              <path
                d={trajectoryPath}
                fill="none"
                stroke="rgba(245,158,11,0.34)"
                strokeWidth="1.25"
              />

              {/* Interactive chapter nodes */}
              {SAGA_SPATIAL_NODES.map((node) => {
                const actObj = OBSERVATORY_ACTS.find((a) => a.id === node.actId);
                if (!actObj) return null;
                const isFocused = node.actId === focusedAct.id;
                const isCurrent = node.actId === currentAct;
                const matchesFilter = filteredActs.some((a) => a.id === node.actId);
                return (
                  <g
                    key={node.actId}
                    role="button"
                    tabIndex={matchesFilter ? 0 : -1}
                    data-testid={`saga-node-${node.actId}`}
                    aria-label={`${actObj.index} ${actObj.shortNav[locale]}`}
                    aria-pressed={isFocused}
                    onClick={() => setFocusedActId(node.actId)}
                    onFocus={() => setFocusedActId(node.actId)}
                    onDoubleClick={() => navigateToAct(node.actId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocusedActId(node.actId);
                      }
                    }}
                    className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-bright"
                    opacity={matchesFilter ? 1 : 0.25}
                  >
                    {isFocused && (
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={14}
                        fill="rgba(56,189,248,0.16)"
                        stroke="#67e8f9"
                        strokeWidth="1.5"
                      />
                    )}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={isFocused ? 5.5 : isCurrent ? 4.8 : 3.8}
                      fill={isFocused ? "#67e8f9" : isCurrent ? "#fbbf24" : "#e2e8f0"}
                    />
                    <text
                      x={node.labelAlign === "end" ? node.x - 16 : node.x + 16}
                      y={node.y + 4}
                      textAnchor={node.labelAlign}
                      fill={isFocused ? "#f8fafc" : "#cbd5e1"}
                      fontSize="11.5"
                      fontWeight={isFocused ? "600" : "400"}
                    >
                      {actObj.index} {actObj.shortNav[locale]}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="border-t border-white/8 px-3 py-1.5 font-mono-tabular text-[12px] text-[#b9c8da]">
              {mapCaption}
            </div>
          </div>

          {/* Pane 3: Single Focused Destination Card + One Warm-Gold Primary CTA (G1) */}
          <div className="flex flex-col justify-between gap-3 border-t border-white/10 pt-2.5 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="font-mono-tabular text-[12px] tracking-wider uppercase text-amber">
                {selectedEyebrow} · {focusedNode.code} · {ui.bookNames[focusedAct.book]}
              </div>
              <div className="text-base font-semibold text-ink-primary">
                {focusedAct.index} — {focusedAct.title[locale]}
              </div>
              <p className="text-[13px] leading-relaxed text-[#dce5f0]">
                {focusedAct.l1.hook[locale]}
              </p>
              {SCENE_CONTRACTS[focusedAct.id]?.storyBeats.length ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="sr-only">{ui.storyBeatsLabel}</span>
                  {SCENE_CONTRACTS[focusedAct.id].storyBeats.map((beat) => (
                    <button
                      key={beat.id}
                      type="button"
                      title={beat.label[locale]}
                      onClick={() => {
                        const parsed = parseObservatoryQuery(beat.query);
                        delete parsed.locale;
                        const aimTarget = parsed.surfaceAimTarget;
                        const targetEra = parsed.solarEra;
                        delete parsed.surfaceAimTarget;
                        setAct(focusedAct.id);
                        useObservatoryStore.getState().patch(parsed);
                        if (targetEra) {
                          const st = useObservatoryStore.getState();
                          st.patch({ solarYearsRev: st.solarYearsRev + 1 });
                        }
                        if (aimTarget) useObservatoryStore.getState().requestSurfaceAim(aimTarget);
                        closeModal();
                      }}
                      className="rounded-md border border-cyan/30 bg-cyan/10 px-2.5 py-1 text-[12px] font-medium text-[#9ce3ff] transition hover:border-amber/60 hover:bg-amber/15 hover:text-amber-bright"
                    >
                      {beat.label[locale]}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              data-testid="saga-map-open-cta"
              onClick={() => navigateToAct(focusedAct.id)}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#f2e2be] px-4 py-2.5 text-[13.5px] font-semibold text-[#0b0e14] transition hover:bg-[#faeccd]"
            >
              <span>{openChapterLabel}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
