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
import {
  SAGA_ATLAS_STARS,
  SAGA_SCALE_RINGS,
  SAGA_SPATIAL_NODES,
  type SagaSpatialNode,
} from "../content/sagaAtlasData";

export { SAGA_ATLAS_STARS, SAGA_SCALE_RINGS, SAGA_SPATIAL_NODES, type SagaSpatialNode };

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
                  <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#040710" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="sagaSpiralArm" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.18" />
                  <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.06" />
                </linearGradient>
                <filter id="sagaSpiralBlur" x="-15%" y="-15%" width="130%" height="130%">
                  <feGaussianBlur stdDeviation="8" />
                </filter>
              </defs>
              <rect width="560" height="340" fill="url(#sagaCoreGlow)" />
              <rect width="560" height="340" fill="url(#sagaNebulaAccent)" />

              {/* Luminous twin logarithmic spiral galaxy arms behind astrolabe rings */}
              <g filter="url(#sagaSpiralBlur)" opacity="0.9" aria-hidden="true" pointerEvents="none">
                <path
                  d="M 280 176 C 325 142, 392 126, 466 154 C 504 170, 520 212, 488 258"
                  fill="none"
                  stroke="url(#sagaSpiralArm)"
                  strokeWidth="22"
                  strokeLinecap="round"
                />
                <path
                  d="M 280 176 C 235 210, 168 226, 94 198 C 56 182, 42 138, 76 94"
                  fill="none"
                  stroke="url(#sagaSpiralArm)"
                  strokeWidth="22"
                  strokeLinecap="round"
                />
              </g>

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
                    fill="rgba(203,213,225,0.76)"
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
