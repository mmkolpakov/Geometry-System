import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { evaluateCCCStage } from "../../domain/sagaPhysics";
import {
  ACT10_VIEW_IDS,
  useObservatoryStore,
  type Act10ViewId,
  type DepthLevel,
} from "../../state/observatoryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { SliderControl } from "../components/SliderControl";
import { CCCEntropyPlot } from "../ScientificPlots";

export function getAct10LegendItems(
  view: Act10ViewId,
  locale: "ru" | "en" | "zh-CN",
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
    <div className="space-y-3">
      <SegmentedControl
        colsClass="grid-cols-1 xl:grid-cols-3"
        value={act10View}
        onChange={(id) => patch({ act10View: id as Act10ViewId })}
        options={ACT10_VIEW_IDS.map((id) => ({
          id,
          label: ui.act10ViewLabels[id],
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

      <div className="obs-card rounded-xl px-3 py-2 text-xs font-medium text-amber">
        {ui.cccEras[ccc.eraKey]}
      </div>

      {act10View === "calabi-yau" && (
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
      )}

      <ul className="obs-card space-y-1 rounded-xl px-3 py-2 text-xs text-ink-secondary">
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
