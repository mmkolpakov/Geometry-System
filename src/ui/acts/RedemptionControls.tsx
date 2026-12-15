import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { evaluateCCCStage } from "../../domain/sagaPhysics";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { SliderControl } from "../components/SliderControl";
import { CCCEntropyPlot } from "../ScientificPlots";

export function RedemptionControls({ depth }: { depth: DepthLevel }) {
  const { locale, cccProgress, calabiYauAlpha, patch } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      cccProgress: s.cccProgress,
      calabiYauAlpha: s.calabiYauAlpha,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const ccc = evaluateCCCStage(cccProgress);

  return (
    <div className="space-y-3">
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

      <ul className="obs-card space-y-1 rounded-xl px-3 py-2 text-xs text-ink-secondary">
        {ui.act10Legend.map((item, i) => (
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
