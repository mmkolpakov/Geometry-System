import { OBSERVATORY_ACTS } from "../../content/acts";
import { SAGA_SPATIAL_NODES } from "../../content/sagaAtlasData";
import { useObservatoryStore } from "../../state/observatoryStore";

/**
 * Compact persistent circular spatial minimap (desktop lg+ when Console is active).
 * Shows the 10-chapter cosmic-scale trajectory with live current-act beacon; clicking opens the full Spatial Saga Atlas (M).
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
      className="pointer-events-auto group hidden lg:flex flex-col items-center gap-1 rounded-2xl border border-white/14 bg-[#050810]/85 p-2 shadow-lg backdrop-blur-md transition hover:border-cyan-bright/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-bright"
    >
      <svg
        viewBox="36 24 488 292"
        aria-hidden="true"
        className="h-[68px] w-[112px] overflow-visible"
      >
        {[52, 108, 168].map((r, i) => (
          <circle
            key={r}
            cx="280"
            cy="176"
            r={r}
            fill="none"
            stroke={i === 0 ? "rgba(245,158,11,0.3)" : "rgba(148,163,184,0.18)"}
            strokeWidth="2"
          />
        ))}
        <path
          d={trajectoryPath}
          fill="none"
          stroke="rgba(245,158,11,0.45)"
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
                  r="20"
                  fill="rgba(56,189,248,0.22)"
                  stroke="#67e8f9"
                  strokeWidth="3"
                />
              )}
              <circle
                cx={n.x}
                cy={n.y}
                r={active ? "8" : "5"}
                fill={active ? "#67e8f9" : "#94a3b8"}
              />
            </g>
          );
        })}
      </svg>
      <div className="flex w-full items-center justify-between px-1 font-mono-tabular text-[11px] leading-none text-[#cbd7e6]">
        <span className="text-cyan-bright">{currentNode.code}</span>
        <span className="text-[#94a3b8]">M</span>
      </div>
    </button>
  );
}
