import { RotateCcw } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { SI } from "../../domain/constants";
import {
  computePhotoidImpactFromExponent,
  computeTimeDilation,
  PHOTOID_CANONICAL_STRIKE,
  PHOTOID_SUBCRITICAL_PRESET,
  SUN_BINDING_ENERGY_J,
} from "../../domain/sagaPhysics";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { AdvancedDetails } from "../components/AdvancedDetails";
import { SliderControl } from "../components/SliderControl";

export function PhotoidControls({
  depth,
  onPulseSound,
}: {
  depth: DepthLevel;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const {
    locale,
    photoidMode,
    photoidMassExp,
    photoidSpeedNines,
    dilationSpeedNines,
    dilationRsRatio,
    requestPhotoidReplay,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      photoidMode: s.photoidMode,
      photoidMassExp: s.photoidMassExp,
      photoidSpeedNines: s.photoidSpeedNines,
      dilationSpeedNines: s.dilationSpeedNines,
      dilationRsRatio: s.dilationRsRatio,
      requestPhotoidReplay: s.requestPhotoidReplay,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const impact = computePhotoidImpactFromExponent(photoidMassExp, photoidSpeedNines);
  const dil = computeTimeDilation(dilationSpeedNines, dilationRsRatio);

  return (
    <div className="space-y-3">
      {/* Decoupled Mode Tabs: Photoid Strike vs Black Hole / Relativistic Time Dilation */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          data-testid="photoid-mode-strike"
          aria-pressed={photoidMode === "strike"}
          onClick={() => patch({ photoidMode: "strike", photoidFocus: "system" })}
          className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
            photoidMode === "strike"
              ? "border-amber/60 bg-amber/15 text-amber-bright"
              : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
          }`}
        >
          {ui.focusStarStrike}
        </button>
        <button
          type="button"
          data-testid="photoid-mode-dilation"
          aria-pressed={photoidMode === "dilation"}
          onClick={() => patch({ photoidMode: "dilation", photoidFocus: "gargantua" })}
          className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
            photoidMode === "dilation"
              ? "border-cyan/60 bg-cyan/15 text-cyan-bright"
              : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
          }`}
        >
          {ui.focusGargantua}
        </button>
      </div>

      {photoidMode === "strike" ? (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="photoid-safe-btn"
              aria-pressed={!impact.canUnbindSun}
              onClick={() => {
                patch({
                  photoidMassExp: PHOTOID_SUBCRITICAL_PRESET.massExp,
                  photoidSpeedNines: PHOTOID_SUBCRITICAL_PRESET.speedNines,
                });
                requestPhotoidReplay();
                onPulseSound("chime");
              }}
              className={`rounded-lg border px-2 py-1.5 text-xs transition ${
                !impact.canUnbindSun
                  ? "border-cyan/60 bg-cyan/15 font-semibold text-cyan-bright"
                  : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
              }`}
            >
              {depth === "L1" ? ui.photoidPresetSafeL1 : ui.photoidPresetSafe}
            </button>

            <button
              type="button"
              data-testid="photoid-unbind-btn"
              aria-pressed={impact.canUnbindSun}
              onClick={() => {
                patch({
                  photoidMassExp: PHOTOID_CANONICAL_STRIKE.massExp,
                  photoidSpeedNines: PHOTOID_CANONICAL_STRIKE.speedNines,
                });
                requestPhotoidReplay();
                onPulseSound("chirp");
              }}
              className={`rounded-lg border px-2 py-1.5 text-xs transition ${
                impact.canUnbindSun
                  ? "border-danger/60 bg-danger/15 font-semibold text-danger"
                  : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
              }`}
            >
              {depth === "L1" ? ui.photoidPresetUnbindL1 : ui.photoidPresetUnbind}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              requestPhotoidReplay();
              onPulseSound("chirp");
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/4 px-3 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-amber/45 hover:text-white"
          >
            <RotateCcw size={12} className="shrink-0" />
            <span>{ui.replayImpact}</span>
          </button>

          <SliderControl
            label={depth === "L1" ? ui.photoidSpeedL1Label : ui.photoidSpeedLabel}
            valueText={
              depth === "L1" ? (
                `${photoidSpeedNines} ${ui.ninesWord}`
              ) : (
                <>
                  (1 − 10<sup>−{photoidSpeedNines}</sup>) c
                </>
              )
            }
            tone="cyan"
            min={1}
            max={14}
            step={1}
            value={photoidSpeedNines}
            onChange={(v) => patch({ photoidSpeedNines: Math.round(v) })}
          />

          <div
            data-testid="photoid-outcome-badge"
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium ${
              impact.canUnbindSun
                ? "border-danger/50 bg-danger/12 text-danger"
                : "border-amber/40 bg-amber/10 text-amber-bright"
            }`}
          >
            <span>
              {impact.canUnbindSun
                ? depth === "L1"
                  ? ui.photoidUnboundL1
                  : ui.photoidUnbound
                : depth === "L1"
                  ? ui.photoidIntactL1
                  : ui.photoidIntact}
            </span>
            <span className="shrink-0 font-mono-tabular text-[11px] opacity-90">
              {impact.ratioToSunBinding >= 100
                ? impact.ratioToSunBinding.toExponential(1)
                : impact.ratioToSunBinding.toFixed(2)}× U☉
            </span>
          </div>

          <AdvancedDetails locale={locale} count={2}>
            <SliderControl
              label={depth === "L1" ? ui.photoidMassL1Label : ui.photoidMassLabel}
              valueText={
                <>
                  10<sup>{photoidMassExp.toFixed(1)}</sup> {ui.units.kg}
                </>
              }
              min={8}
              max={24}
              step={0.5}
              value={photoidMassExp}
              onChange={(v) => patch({ photoidMassExp: v })}
            />

            {depth !== "L1" && (
              <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-xs">
                <div className="obs-card rounded-xl px-2.5 py-1.5">
                  <div className="text-[11px] text-ink-muted">γ</div>
                  <div className="text-amber-bright">{impact.gamma.toExponential(2)}</div>
                </div>
                <div className="obs-card rounded-xl px-2.5 py-1.5">
                  <div className="text-[11px] text-ink-muted">
                    E<sub>k</sub> / U<sub>☉</sub>
                  </div>
                  <div className={impact.canUnbindSun ? "text-danger" : "text-amber"}>
                    {(impact.kineticEnergyJ / SUN_BINDING_ENERGY_J).toExponential(2)}
                  </div>
                </div>
              </div>
            )}
          </AdvancedDetails>
        </>
      ) : (
        <>
          <SliderControl
            label={depth === "L1" ? ui.photoidSpeedL1Label : ui.photoidSpeedLabel}
            valueText={
              depth === "L1" ? (
                `${dilationSpeedNines} ${ui.ninesWord}`
              ) : (
                <>
                  (1 − 10<sup>−{dilationSpeedNines}</sup>) c
                </>
              )
            }
            tone="cyan"
            min={1}
            max={14}
            step={1}
            value={dilationSpeedNines}
            onChange={(v) => patch({ dilationSpeedNines: Math.round(v) })}
          />

          <AdvancedDetails locale={locale} count={2}>
            <SliderControl
              label={ui.dilationRsLabel}
              valueText={
                <>
                  r<sub>s</sub>/r = {dilationRsRatio.toFixed(2)}
                </>
              }
              min={0}
              max={0.98}
              step={0.02}
              value={dilationRsRatio}
              hint={depth === "L1" ? undefined : ui.controlHints.dilationRs}
              onChange={(v) => patch({ dilationRsRatio: v })}
            />

            <div className="obs-card space-y-1 rounded-xl px-3 py-2 text-xs">
            <div className="text-ink-secondary">{ui.timeDilationTitle}</div>
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 font-mono-tabular">
              <span className="text-cyan">dτ/dt = {dil.properTimeRate.toExponential(2)}</span>
              <span className="text-amber">
                {(dil.externalYearsFor12ShipDays >= 1000
                  ? dil.externalYearsFor12ShipDays.toExponential(2)
                  : dil.externalYearsFor12ShipDays.toFixed(1)
                )}{" "}
                {ui.units.yr}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 font-mono-tabular text-[11px] text-ink-muted">
              <span>
                {locale === "ru" ? "ОТО" : "GR"} √(1 − r<sub>s</sub>/r) ={" "}
                <strong className="text-ink-secondary">
                  {Math.sqrt(Math.max(0, 1 - dilationRsRatio)).toFixed(3)}×
                </strong>
              </span>
              <span>
                {locale === "ru" ? "СТО" : "SR"} √(1 − β²) ={" "}
                <strong className="text-ink-secondary">
                  {Math.sqrt(
                    Math.max(
                      1e-300,
                      Math.pow(10, -dilationSpeedNines) *
                        (2 - Math.pow(10, -dilationSpeedNines)),
                    ),
                  ).toExponential(2)}
                </strong>
              </span>
            </div>
            {depth !== "L1" && (
              <div className="space-y-0.5 font-mono-tabular text-[11px] text-ink-muted">
                <div>
                  dτ/dt = {locale === "ru" ? "ОТО × СТО" : "GR × SR"} ={" "}
                  {Math.sqrt(Math.max(0, 1 - dilationRsRatio)).toFixed(3)} ·{" "}
                  {Math.sqrt(
                    Math.max(
                      1e-300,
                      Math.pow(10, -dilationSpeedNines) *
                        (2 - Math.pow(10, -dilationSpeedNines)),
                    ),
                  ).toExponential(2)}
                </div>
                {depth === "L3" && (
                  <>
                    <div>
                      v = (1 − 10<sup>−{dilationSpeedNines}</sup>) · c ≈{" "}
                      {(SI.C / 1000).toFixed(3)} {ui.units.kms}
                    </div>
                    <div>
                      {ui.deltaSpeedLabel}{" "}
                      {(Math.pow(10, -dilationSpeedNines) * SI.C).toExponential(2)}{" "}
                      {ui.units.ms}
                    </div>
                  </>
                )}
              </div>
            )}
            </div>
          </AdvancedDetails>
        </>
      )}
    </div>
  );
}
