import { OBSERVATORY_ACTS } from "../../content/acts";
import { SAGA_SPATIAL_NODES } from "../../content/sagaAtlasData";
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
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];
  const trajectoryPath = SAGA_SPATIAL_NODES.map(
    (n, i) => `${i === 0 ? "M" : "L"} ${n.x} ${n.y}`,
  ).join(" ");

  const label =
    locale === "ru" ? "Атлас" : locale === "zh-CN" ? "图谱" : "Atlas";
  const ariaLabel =
    locale === "ru"
      ? `Мини-карта саги · ${currentAct.index} ${currentAct.shortNav.ru} (открыть Атлас, M)`
      : locale === "zh-CN"
        ? `星历微缩图 · ${currentAct.index} ${currentAct.shortNav["zh-CN"]}（打开图谱，M）`
        : `Saga spatial minimap · ${currentAct.index} ${currentAct.shortNav.en} (open Atlas, M)`;

  return (
    <button
      type="button"
      data-testid="saga-minimap-button"
      onClick={toggleSagaMap}
      aria-label={ariaLabel}
      title={ariaLabel}
      className="pointer-events-auto group hidden lg:flex flex-col items-center gap-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-bright"
    >
      <span className="relative flex h-[86px] w-[86px] items-center justify-center overflow-hidden rounded-full border border-[#e8cfa0]/30 bg-[#080705]/92 shadow-[0_12px_32px_rgba(0,0,0,0.68)] transition group-hover:border-[#f2ddb2]/70">
        <svg
          viewBox="64 -10 432 372"
          aria-hidden="true"
          className="h-full w-full"
        >
          <defs>
            <radialGradient id="miniGalCore" cx="50%" cy="50%" r="52%">
              <stop offset="0%" stopColor="#fff4d6" stopOpacity="0.68" />
              <stop offset="28%" stopColor="#d79b52" stopOpacity="0.42" />
              <stop offset="66%" stopColor="#7a4e26" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#080705" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="miniArmGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f3cf8c" stopOpacity="0.52" />
              <stop offset="60%" stopColor="#b87b3e" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#4c3118" stopOpacity="0" />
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
              stroke={i === 0 ? "rgba(242,221,178,0.34)" : "rgba(232,207,160,0.16)"}
              strokeWidth="2"
            />
          ))}
          <path
            d={trajectoryPath}
            fill="none"
            stroke="rgba(242,221,178,0.44)"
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
                    fill="rgba(242,221,178,0.22)"
                    stroke="#f7cf8d"
                    strokeWidth="4"
                  />
                )}
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={active ? "10" : "5"}
                  fill={active ? "#fff7e6" : "#d7c9b0"}
                />
              </g>
            );
          })}
        </svg>
      </span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e8cfa0]/20 bg-[#0a0907]/88 px-2.5 py-0.5 font-mono-tabular text-[11px] leading-none text-[#e7dfd0] shadow-md">
        <span className="text-[#f2ddb2]">{label}</span>
        <span className="text-[#a89e8c]">{currentNode.code}</span>
        <kbd className="rounded border border-[#e8cfa0]/24 bg-[#e8cfa0]/10 px-1 text-[10px] text-[#f2ddb2]">
          M
        </kbd>
      </span>
    </button>
  );
}
