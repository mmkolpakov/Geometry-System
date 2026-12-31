import { LocateFixed, Maximize2, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { OBSERVATORY_ACTS } from "../../content/acts";
import {
  buildSmoothSpiralPath,
  SAGA_ATLAS_STARS,
  SAGA_SCALE_RINGS,
  SAGA_SPATIAL_NODES,
} from "../../content/sagaAtlasData";
import type { ActId, CosmicMemory, Locale } from "../../state/observatoryStore";
import {
  COMPACT_SAGA_NODES,
  paintSpiralGalaxy,
  SAGA_RING_LABEL_DY,
} from "./paintSpiralGalaxy";
import { hasActCosmicScar } from "./sagaRailScroll";

interface SagaSkyCanvasProps {
  isOpen: boolean;
  locale: Locale;
  currentAct: ActId;
  focusedActId: ActId;
  filteredActs: ReadonlyArray<{ id: ActId }>;
  cosmicMemory: CosmicMemory;
  testMode: boolean;
  mobileTab: "list" | "map";
  compact: boolean;
  zoom: number;
  mapCaption: string;
  currentBadge: string;
  zoomInLabel: string;
  zoomOutLabel: string;
  resetViewLabel: string;
  onCompactChange: (nextCompact: boolean) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onRecenterCurrent: () => void;
  onFocusAct: (id: ActId) => void;
  onNavigateAct: (id: ActId) => void;
}

export function SagaSkyCanvas({
  isOpen,
  locale,
  currentAct,
  focusedActId,
  filteredActs,
  cosmicMemory,
  testMode,
  mobileTab,
  compact,
  zoom,
  mapCaption,
  currentBadge,
  zoomInLabel,
  zoomOutLabel,
  resetViewLabel,
  onCompactChange,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onRecenterCurrent,
  onFocusAct,
  onNavigateAct,
}: SagaSkyCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!isOpen || !canvasRef.current) return;
    paintSpiralGalaxy(canvasRef.current);
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width > 0) {
        onCompactChange(window.innerWidth < 768 || contentRect.width < 480);
      }
    });
    observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, [isOpen, onCompactChange]);

  const nodes = compact ? COMPACT_SAGA_NODES : SAGA_SPATIAL_NODES;
  const trajectoryPath = useMemo(() => buildSmoothSpiralPath(nodes), [nodes]);
  const focusedIndex = useMemo(() => {
    const idx = SAGA_SPATIAL_NODES.findIndex((n) => n.actId === focusedActId);
    return idx >= 0 ? idx : 0;
  }, [focusedActId]);
  const activeTrajectoryPath = useMemo(
    () => buildSmoothSpiralPath(nodes.slice(0, focusedIndex + 1)),
    [nodes, focusedIndex],
  );

  // Smooth vector-sharp viewBox zoom centered around (280, 176)
  const vbWidth = (compact ? 440 : 560) / zoom;
  const vbHeight = (compact ? 452 : 340) / zoom;
  const vbX = (compact ? 290 : 280) - vbWidth / 2;
  const vbY = 176 - vbHeight / 2;

  return (
    <>
      {/* Floating Zoom & Recenter Controls */}
      <div
        className={`absolute right-3 top-3 z-20 md:right-20 md:top-5 overflow-hidden rounded-xl border border-accent/20 bg-panel-card/88 shadow-xl backdrop-blur-md ${mobileTab === "map" ? "flex" : "hidden"} md:flex`}
      >
        <button
          type="button"
          data-testid="saga-zoom-in"
          aria-label={zoomInLabel}
          title={zoomInLabel}
          onClick={onZoomIn}
          className="flex h-11 w-11 items-center justify-center border-r border-accent/12 text-ink-warm transition hover:bg-accent/12 hover:text-ink-strong"
        >
          <Plus size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="saga-zoom-out"
          aria-label={zoomOutLabel}
          title={zoomOutLabel}
          onClick={onZoomOut}
          className="flex h-11 w-11 items-center justify-center border-r border-accent/12 text-ink-warm transition hover:bg-accent/12 hover:text-ink-strong"
        >
          <Minus size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-testid="saga-zoom-reset"
          aria-label={resetViewLabel}
          title={resetViewLabel}
          onClick={onZoomReset}
          className="flex h-11 w-11 items-center justify-center border-r border-accent/12 text-ink-warm transition hover:bg-accent/12 hover:text-ink-strong"
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={currentBadge}
          title={currentBadge}
          onClick={onRecenterCurrent}
          className="flex h-11 w-11 items-center justify-center text-accent-strong transition hover:bg-accent/14"
        >
          <LocateFixed size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Spatial Galaxy Field */}
      <div
        className={`relative min-h-[46dvh] flex-1 overflow-hidden pt-16 md:flex md:min-h-0 ${mobileTab === "map" ? "flex" : "hidden"}`}
      >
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
                  stroke="var(--color-accent)" strokeOpacity="0.065"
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
                  stroke="var(--color-accent)" strokeOpacity="0.065"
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
                fill="var(--color-accent-paper)"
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
                    stroke={idx === 0 ? "var(--color-accent-strong)" : "var(--color-accent)"}
                    strokeOpacity={idx === 0 ? 0.34 : 0.16}
                    strokeWidth="0.85"
                    strokeDasharray={idx >= 2 ? "3 5" : undefined}
                  />
                  <text
                    x={(280 - dx + 4).toFixed(1)}
                    y={176 + SAGA_RING_LABEL_DY}
                    textAnchor="start"
                    fill="var(--color-accent-muted)" fillOpacity="0.72"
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
            stroke="var(--color-accent)" strokeOpacity="0.28"
            strokeWidth="1.15"
            strokeLinecap="round"
            aria-hidden="true"
            pointerEvents="none"
          />
          {focusedIndex > 0 && (
            <path
              d={activeTrajectoryPath}
              fill="none"
              stroke="var(--color-accent-strong)"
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
            const isFocused = node.actId === focusedActId;
            const isCurrent = node.actId === currentAct;
            const hasScar = hasActCosmicScar(node.actId, cosmicMemory, testMode);
            const matchesFilter = filteredActs.some((a) => a.id === node.actId);
            const labelText = `${actObj.index} ${actObj.shortNav[locale]}`;
            const caption = compact && !isFocused ? actObj.index : labelText;
            const pillW = compact
              ? isFocused
                ? Math.min(224, caption.length * 11 + 24)
                : 52
              : Math.min(164, Math.max(76, caption.length * 7 + 20));
            const pillH = compact ? 46 : 20;
            const dir = node.labelAlign === "end" ? -1 : 1;
            const pillX = compact
              ? Math.max(80, Math.min(500 - pillW, node.x - pillW / 2))
              : dir < 0
                ? node.x - 12 - pillW
                : node.x + 12;
            return (
              <g
                key={node.actId}
                role="button"
                tabIndex={matchesFilter ? 0 : -1}
                data-testid={`saga-node-${node.actId}`}
                aria-label={labelText}
                aria-pressed={isFocused}
                onClick={() => onFocusAct(node.actId)}
                onFocus={() => onFocusAct(node.actId)}
                onDoubleClick={() => onNavigateAct(node.actId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (focusedActId === node.actId) {
                      onNavigateAct(node.actId);
                    } else {
                      onFocusAct(node.actId);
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
                    stroke="var(--color-amber-bright)"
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
                    fill="var(--color-accent-strong)" fillOpacity="0.18"
                    stroke="var(--color-accent-strong)"
                    strokeWidth="1.5"
                  />
                )}
                <line
                  x1={node.x + dir * 5}
                  y1={node.y}
                  x2={node.x + dir * 12}
                  y2={node.y}
                  stroke={isFocused ? "var(--color-accent-strong)" : "var(--color-accent)"}
                  strokeOpacity={isFocused ? 0.85 : 0.42}
                  strokeWidth={isFocused ? "1.2" : "0.85"}
                  aria-hidden="true"
                  pointerEvents="none"
                />
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={isFocused ? 5.2 : isCurrent ? 4.4 : 3.4}
                  fill={isFocused ? "var(--color-ink-strong)" : isCurrent ? "var(--color-amber-bright)" : "var(--color-ink-warm)"}
                />
                <rect
                  x={pillX}
                  y={node.y - pillH / 2}
                  width={pillW}
                  height={pillH}
                  rx={5}
                  fill={compact ? (isFocused ? "color-mix(in oklab, var(--color-amber) 26%, var(--color-panel))" : "var(--color-panel-raised)") : "color-mix(in oklab, var(--color-panel-bar) 90%, transparent)"}
                  stroke={isFocused ? "var(--color-accent-strong)" : "var(--color-accent)"}
                  strokeOpacity={isFocused ? 0.75 : 0.22}
                  strokeWidth={isFocused ? "1" : "0.65"}
                />
                <text
                  x={pillX + pillW / 2}
                  y={node.y}
                  dominantBaseline="central"
                  textAnchor="middle"
                  fill={isFocused ? "var(--color-ink-strong)" : "var(--color-ink-warm-body)"}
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
        <div className="pointer-events-none absolute bottom-3 left-5 z-20 hidden font-mono-tabular text-micro text-ink-warm-muted sm:block">
          {zoom.toFixed(1)}× · {mapCaption}
        </div>
      </div>
    </>
  );
}
