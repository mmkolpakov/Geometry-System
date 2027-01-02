import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { ASTRO } from "../../domain/constants";
import { darkForestLatency } from "../../domain/frontier";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { SliderControl } from "../primitives/PlatformPrimitives";
import { GaiaHRDiagram, NoCommPanel } from "../ScientificPlots";

export function DarkForestControls({ depth }: { depth: DepthLevel }) {
  const {
    locale,
    radioYear,
    selectedLandmarkId,
    techDoublingYears,
    aliceAngleDeg,
    catalogMeta,
    landmarks,
    hrStars,
    patch,
    requestFlyToSelected,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      radioYear: s.radioYear,
      selectedLandmarkId: s.selectedLandmarkId,
      techDoublingYears: s.techDoublingYears,
      aliceAngleDeg: s.aliceAngleDeg,
      catalogMeta: s.catalogMeta,
      landmarks: s.landmarks,
      hrStars: s.hrStars,
      patch: s.patch,
      requestFlyToSelected: s.requestFlyToSelected,
    })),
  );

  const ui = UI_STRINGS[locale];
  const radiusLy = Math.max(0, radioYear - 1936);
  const reached = landmarks.filter((lm) => lm.distLy <= radiusLy);
  const selectedLandmark =
    landmarks.find((lm) => lm.id === selectedLandmarkId) ?? null;
  const game = darkForestLatency(
    selectedLandmark?.distLy ?? ASTRO.ALPHA_CEN_DISTANCE_LY,
    techDoublingYears,
  );

  return (
    <div className="space-y-3">
      <SliderControl
        label={ui.radioYearLabel}
        valueText={`${radioYear} (${radiusLy.toFixed(0)} ${ui.units.ly})`}
        tone="cyan"
        min={1936}
        max={2210}
        step={1}
        value={radioYear}
        onChange={(v) => patch({ radioYear: Math.round(v) })}
      />

      <div className="obs-card flex flex-wrap items-center justify-between gap-1.5 rounded-xl px-3 py-2 font-mono-tabular text-xs">
        <span className="text-ink-secondary">{ui.radioReached}</span>
        <span className="text-amber">
          {reached.length}/{landmarks.length} {ui.landmarksCrossed}
        </span>
      </div>

      {landmarks.length > 0 && (
        <div className="flex items-center gap-1.5">
          <select
            aria-label={ui.solarTargetLabel}
            value={selectedLandmarkId}
            onChange={(e) => {
              patch({ selectedLandmarkId: e.target.value });
              requestFlyToSelected();
            }}
            className="min-w-0 flex-1 cursor-pointer rounded-lg border border-white/12 bg-inset px-2.5 py-1.5 text-base text-ink-primary md:text-xs"
          >
            {landmarks.map((lm) => (
              <option key={lm.id} value={lm.id}>
                {lm.name[locale]} ({lm.distLy.toFixed(1)} {ui.units.ly})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => requestFlyToSelected()}
            className="shrink-0 rounded-lg border border-amber/40 bg-amber/12 px-2.5 py-1.5 text-xs font-medium text-amber-bright transition hover:bg-amber/22"
          >
            {ui.flyTo}
          </button>
        </div>
      )}

      {selectedLandmark && (
        <div className="obs-card rounded-xl px-3 py-2 text-xs text-ink-secondary">
          {selectedLandmark.note[locale]}
        </div>
      )}

      {catalogMeta && (
        <div className="text-xs text-ink-muted">
          {ui.darkForestScaleFmt.replace("{n}", catalogMeta.starCount.toLocaleString())}
        </div>
      )}

      {depth !== "L1" && (
        <>
          <div className="obs-card space-y-1 rounded-xl border-violet/35 px-3 py-2 text-xs">
            <div className="font-semibold text-violet">{ui.gaiaDr4Title}</div>
            <p className="leading-relaxed text-ink-secondary">{ui.gaiaDr4Summary}</p>
            <div className="border-t border-white/10 pt-1 text-micro leading-snug text-cyan-bright/90">
              <span className="font-semibold">{ui.desi1917Badge}:</span>{" "}
              <span className="text-ink-secondary">{ui.desi1917Summary}</span>
            </div>
          </div>
          <GaiaHRDiagram
            stars={hrStars}
            selectedLandmark={selectedLandmark}
            title={ui.hrDiagramTitle}
            locale={locale}
          />
          <div className="obs-card space-y-2 rounded-xl p-2.5">
            <div className="text-xs font-medium text-ink-secondary">
              {ui.darkForestGameTitle}
            </div>
            <div className="flex flex-wrap justify-between gap-1.5 font-mono-tabular text-xs">
              <span className="text-cyan">
                {ui.rttLabel} {game.roundTripYears.toFixed(1)} {ui.units.yr}
              </span>
              <span className="text-amber">
                {ui.techDoublingsLabel} {game.techDoublingsDuringReply.toFixed(1)}×
              </span>
            </div>
          </div>
          {depth === "L3" && (
            <NoCommPanel
              aliceAngleDeg={aliceAngleDeg}
              onChangeAngle={(deg) => patch({ aliceAngleDeg: deg })}
              title={ui.noCommTitle}
              locale={locale}
            />
          )}
        </>
      )}
    </div>
  );
}
