import { AdvancedDetails, SliderControl } from "../primitives/PlatformPrimitives";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { evaluateNuclearPasta } from "../../domain/sagaPhysics";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { ManifestControls } from "./ManifestControls";
export function DropletControls({ depth, onPulseSound }: { depth: DepthLevel; onPulseSound: (kind?: PulseSoundKind) => void }) {
  const { locale, dropletView, pastaLogDensity, patch, setAct, requestFlyToSelected } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      dropletView: s.dropletView,
      pastaLogDensity: s.pastaLogDensity,
      patch: s.patch,
      setAct: s.setAct,
      requestFlyToSelected: s.requestFlyToSelected,
    })),
  );
  const ui = UI_STRINGS[locale];
  const pasta = evaluateNuclearPasta(pastaLogDensity);
  return (
    <div className="space-y-2.5 md:space-y-3">
      <ManifestControls actId="droplet-qcd" depth={depth} onPulseSound={onPulseSound} />
      {dropletView === "exterior" ? (
        <div className="space-y-2">
          <div className="obs-card rounded-xl px-3 py-2 text-xs text-ink-secondary">{depth === "L1" ? ui.dropletSpecCardL1 : ui.dropletSpecCard}</div>
          <button
            type="button"
            data-testid="jump-to-solar-jupiter-btn"
            onClick={() => {
              setAct("red-coast");
              patch({
                solarEra: "crisis-deterrence",
                solarYears: ASTRO.SOLAR_CRISIS_YEARS,
                selectedSolarBody: "doomsday-fleet",
              });
              requestFlyToSelected();
            }}
            className="min-h-[40px] w-full rounded-xl border border-amber/35 bg-amber/10 px-3 py-1.5 text-xs font-medium text-amber-bright transition hover:bg-amber/20"
          >
            {ui.jumpToSolarJupiterBtn}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <SliderControl
            label={depth === "L1" ? ui.pastaDensityL1Label : ui.pastaDensityLabel}
            valueText={
              <>
                10<sup>{pasta.logDensityGcm3.toFixed(2)}</sup> {ui.units.gcm3}
              </>
            }
            tone="cyan"
            min={11.0}
            max={14.55}
            step={0.05}
            value={pastaLogDensity}
            onChange={(v) => patch({ pastaLogDensity: v })}
          />
          <div className="obs-card space-y-1.5 rounded-xl px-3 py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-amber">{ui.pastaPhases[pasta.phase]}</span>
              <span className="font-mono-tabular text-micro text-ink-muted">~40 {ui.archAudit.dropletFm}</span>
            </div>
            <div className="flex flex-wrap gap-1 text-micro font-mono-tabular text-ink-muted">
              {(["gnocchi", "spaghetti", "lasagna", "anti-lasagna", "uniform-core"] as const).map((ph) => {
                const shortLabel = ui.pastaPhases[ph].split(/[（(]/)[0].trim();
                return (
                  <span key={ph} className={`rounded px-1 py-0.5 ${pasta.phase === ph ? "bg-cyan/20 font-semibold text-cyan-bright" : "bg-white/4 text-ink-muted"}`}>
                    {shortLabel}
                  </span>
                );
              })}
            </div>
          </div>
          <AdvancedDetails locale={locale} count={1}>
            <div className="obs-card space-y-1.5 rounded-xl px-3 py-2 text-xs">
              {depth !== "L1" && (
                <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 font-mono-tabular text-ink-muted">
                  <span>
                    n<sub>b</sub> = {pasta.baryonNumberDensityFm3.toFixed(3)} {ui.units.fm3}
                  </span>
                  <span>
                    P<sub>F</sub> = {pasta.fermiPressurePa.toExponential(2)} {ui.units.pa}
                  </span>
                </div>
              )}
              <div className="text-micro leading-snug text-ink-muted">{ui.archAudit.dropletDescription}</div>
            </div>
          </AdvancedDetails>
        </div>
      )}
    </div>
  );
}
