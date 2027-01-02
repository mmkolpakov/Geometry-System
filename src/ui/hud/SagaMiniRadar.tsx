import { OBSERVATORY_ACT_META } from "../../content/actMeta";
import { UI_STRINGS } from "../../content/uiStrings";
import { buildSmoothSpiralPath, SAGA_SPATIAL_NODES } from "../../content/sagaAtlasData";
import { useObservatoryStore } from "../../state/observatoryStore";

/**
 * Compact persistent circular Milky Way spatial minimap (desktop lg+ when Console is active).
 * Shows the golden spiral galaxy + 10-chapter cosmic-scale trajectory with live current-act beacon;
 * clicking opens the full-bleed Spatial Galaxy Atlas (M).
 */
export function SagaMiniRadar() {
  const act = useObservatoryStore((s) => s.act);
  const locale = useObservatoryStore((s) => s.locale);
  const toggleSagaMap = useObservatoryStore((s) => s.toggleSagaMap);

  const currentNode =
    SAGA_SPATIAL_NODES.find((n) => n.actId === act) ?? SAGA_SPATIAL_NODES[0];
  const currentAct =
    OBSERVATORY_ACT_META.find((a) => a.id === act) ?? OBSERVATORY_ACT_META[0];
  const trajectoryPath = buildSmoothSpiralPath(SAGA_SPATIAL_NODES);

  const ui = UI_STRINGS[locale];
  const label = locale === "zh-CN" ? "图谱" : locale === "en" ? "Atlas" : "Атлас";
  const ariaLabel = `${label} · ${currentAct.index} ${currentAct.shortNav[locale]} (${ui.sagaMap}, M)`;

  return (
    <button
      type="button"
      data-testid="saga-minimap-button"
      onClick={toggleSagaMap}
      aria-label={ariaLabel}
      title={ariaLabel}
      className="pointer-events-auto group hidden lg:flex flex-col items-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-bright"
    >
      <span className={["relative flex h-[86px] w-[86px] items-center justify-center overflow-hidden rounded-full border",
        "border-accent/30 bg-panel-sunken/92 shadow-[0_12px_32px] shadow-black/68 transition group-hover:border-accent-strong/70"].join(" ")}>
        <svg
          viewBox="64 -10 432 372"
          aria-hidden="true"
          className="h-full w-full"
        >
          <defs>
            <radialGradient id="miniGalCore" cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="var(--color-accent-paper)" stopOpacity="0.68" />
              <stop offset="28%" stopColor="var(--color-amber)" stopOpacity="0.42" />
              <stop offset="66%" stopColor="color-mix(in oklab, var(--color-amber) 52%, var(--color-panel))" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--color-panel-sunken)" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="miniArmGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--color-amber-bright)" stopOpacity="0.52" />
              <stop offset="60%" stopColor="color-mix(in oklab, var(--color-amber) 80%, var(--color-panel))" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--color-panel-sunken)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle cx="280" cy="176" r="205" fill="url(#miniGalCore)" />
          <g opacity="0.88" aria-hidden="true">
            <path
              d="M 280 176 C 325 130, 398 128, 434 180 C 454 218, 422 278, 354 300"
              fill="none"
              stroke="url(#miniArmGrad)"
              strokeWidth="30"
              strokeLinecap="round"
            />
            <path
              d="M 280 176 C 235 222, 162 224, 126 172 C 106 134, 138 74, 206 52"
              fill="none"
              stroke="url(#miniArmGrad)"
              strokeWidth="30"
              strokeLinecap="round"
            />
            <path
              d="M 280 176 C 318 212, 314 274, 260 308"
              fill="none"
              stroke="url(#miniArmGrad)"
              strokeWidth="20"
              strokeLinecap="round"
            />
            <path
              d="M 280 176 C 242 140, 246 78, 300 44"
              fill="none"
              stroke="url(#miniArmGrad)"
              strokeWidth="20"
              strokeLinecap="round"
            />
          </g>
          {[56, 118, 178].map((r, i) => (
            <circle
              key={r}
              cx="280"
              cy="176"
              r={r}
              fill="none"
              stroke={i === 0 ? "var(--color-accent-strong)" : "var(--color-accent)"}
              strokeOpacity={i === 0 ? 0.34 : 0.16}
              strokeWidth="2"
            />
          ))}
          <path
            d={trajectoryPath}
            fill="none"
            stroke="var(--color-accent-strong)" strokeOpacity="0.44"
            strokeWidth="2.5"
          />
          {SAGA_SPATIAL_NODES.map((n) => {
            const active = n.actId === act;
            return (
              <g key={n.actId}>
                {active && (
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r="24"
                    fill="var(--color-accent-strong)" fillOpacity="0.22"
                    stroke="var(--color-amber-bright)"
                    strokeWidth="4"
                  />
                )}
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={active ? "10" : "5"}
                  fill={active ? "var(--color-ink-strong)" : "var(--color-ink-warm-muted)"}
                />
              </g>
            );
          })}
        </svg>
      </span>
      <span className={["inline-flex items-center gap-1.5 rounded-full border border-accent/20",
        "bg-panel-bar/88 px-2.5 py-0.5 font-mono-tabular text-micro leading-none text-ink-warm shadow-md"].join(" ")}>
        <span className="text-accent-strong">{label}</span>
        <span className="text-ink-warm-muted">{currentNode.code}</span>
        <kbd className="rounded border border-accent/24 bg-accent/10 px-1 text-micro text-accent-strong">
          M
        </kbd>
      </span>
    </button>
  );
}
