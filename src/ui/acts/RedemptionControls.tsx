import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { evaluateCCCStage } from "../../domain/sagaPhysics";
import {
  ACT10_VIEW_IDS,
  useObservatoryStore,
  type Act10ViewId,
  type DepthLevel,
  type Locale,
} from "../../state/observatoryStore";
import { SegmentedControl } from "../primitives/PlatformPrimitives";
import { SliderControl } from "../primitives/PlatformPrimitives";
import { CCCEntropyPlot } from "../ScientificPlots";

/** Concise plain-language 1-row labels so the 3-column Act 10 segmented control never wraps or jumps. */
export const ACT10_COMPACT_VIEW_LABELS: Readonly<Record<Locale, Record<Act10ViewId, string>>> = {
  ru: {
    "calabi-yau": "Ферма g=6",
    compactification: "10D → 3D",
    "ccc-aeons": "Циклы эонов",
  },
  en: {
    "calabi-yau": "Fermat g=6",
    compactification: "10D → 3D",
    "ccc-aeons": "Aeon Cycles",
  },
  "zh-CN": {
    "calabi-yau": "费马 g=6",
    compactification: "10D → 3D",
    "ccc-aeons": "世代循环",
  },
};

const ACT10_SECONDARY_SUMMARIES: Readonly<
  Record<Locale, Record<Exclude<Act10ViewId, "calabi-yau">, string>>
> = {
  ru: {
    compactification: "Срез показан проекцией комплексной кривой Ферма рода 6",
    "ccc-aeons": "Светящийся срез движется от старого остывшего космоса к новому Большому взрыву",
  },
  en: {
    compactification: "The slice shows a projection of the genus-6 complex Fermat curve",
    "ccc-aeons": "The epoch slice glides from the cooling past universe to a new Big Bang",
  },
  "zh-CN": {
    compactification: "截面显示亏格为6的费马复曲线的投影",
    "ccc-aeons": "时间切片从冷却的旧宇宙滑向重启边界与新大爆炸",
  },
};

export function getAct10LegendItems(
  view: Act10ViewId,
  locale: Locale,
  defaultLegend: readonly string[],
): readonly string[] {
  const arch = UI_STRINGS[locale].archAudit;
  if (view === "compactification") return arch.redemptionCompact.split("\n");
  if (view === "ccc-aeons") return arch.redemptionCCC.split("\n");
  return defaultLegend;
}

export function RedemptionControls({ depth }: { depth: DepthLevel }) {
  const { locale, cccProgress, calabiYauAlpha, act10View, patch } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        cccProgress: s.cccProgress,
        calabiYauAlpha: s.calabiYauAlpha,
        act10View: s.act10View,
        patch: s.patch,
      })),
    );

  const ui = UI_STRINGS[locale];
  const ccc = evaluateCCCStage(cccProgress);

  return (
    <div className="space-y-2 md:space-y-3">
      <SegmentedControl
        colsClass="grid-cols-3"
        value={act10View}
        onChange={(id) => patch({ act10View: id as Act10ViewId })}
        options={ACT10_VIEW_IDS.map((id) => ({
          id,
          label: ACT10_COMPACT_VIEW_LABELS[locale][id],
          testId: `act10-view-${id}`,
        }))}
      />

      <SliderControl
        label={ui.cccProgressLabel}
        valueText={`${ccc.effectiveDimensions.toFixed(1)}D`}
        min={0}
        max={1}
        step={0.02}
        value={cccProgress}
        onChange={(v) => patch({ cccProgress: v })}
      />

      <div className="obs-card flex min-h-[34px] items-center rounded-xl px-3 py-2 text-xs font-medium text-amber">
        {ui.cccEras[ccc.eraKey]}
      </div>

      {/* Stable secondary parameter slot prevents vertical jumps when switching Act 10 views */}
      <div
        data-testid="act10-secondary-slot"
        className={`flex flex-col justify-center ${depth === "L1" ? "min-h-0 md:min-h-[68px]" : "min-h-0 md:min-h-[96px]"}`}
      >
        {act10View === "calabi-yau" ? (
          <SliderControl
            label={ui.calabiYauAlphaLabel}
            valueText={`α = ${calabiYauAlpha.toFixed(2)} ${ui.units.rad}`}
            tone="cyan"
            min={0}
            max={3.14}
            step={0.04}
            value={calabiYauAlpha}
            hint={depth === "L1" ? undefined : ui.controlHints.calabiYau}
            onChange={(v) => patch({ calabiYauAlpha: v })}
          />
        ) : (
          <div className="obs-card flex min-h-0 flex-col justify-center gap-1 rounded-xl px-3 py-2 text-xs md:min-h-[68px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium text-ink-primary">
                {ui.act10ViewLabels[act10View]}
              </span>
              <span className="shrink-0 font-mono-tabular text-cyan">
                {act10View === "compactification"
                  ? `${ccc.effectiveDimensions.toFixed(1)}D · ${ACT10_COMPACT_VIEW_LABELS[locale]["calabi-yau"]}`
                  : `log₁₀S = ${ccc.logEntropyS.toFixed(1)}`}
              </span>
            </div>
            <p className="line-clamp-2 text-micro leading-snug text-ink-muted">
              {ACT10_SECONDARY_SUMMARIES[locale][act10View]}
            </p>
          </div>
        )}
      </div>

      <ul
        data-testid="act10-legend-list"
        className="obs-card min-h-0 space-y-1.5 rounded-xl px-3 py-2.5 text-xs text-ink-secondary md:min-h-[104px]"
      >
        {getAct10LegendItems(act10View, locale, ui.act10Legend).map((item, i) => (
          <li key={i} className="flex gap-1.5">
            <span className="text-amber">•</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>

      {depth !== "L1" && (
        <CCCEntropyPlot
          progress={cccProgress}
          title={ui.cccEntropyTitle}
          locale={locale}
        />
      )}
    </div>
  );
}
