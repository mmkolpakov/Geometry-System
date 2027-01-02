import type { ReactNode } from "react";
import { useShallow } from "zustand/react/shallow";
import controlsManifest from "../../data/controls-manifest.v1.json" with { type: "json" };
import { PARAM_DEFINITIONS, type ParamSpec } from "../../data/param-schema.v1";
import { UI_STRINGS } from "../../content/uiStrings";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import { useObservatoryStore, type ActId, type Locale, type ObservatoryState } from "../../state/observatoryStore";
import { SegmentedControl, SliderControl } from "../primitives/PlatformPrimitives";
type ManifestOption = { id: string; labelKey: string; testId?: string; pulseSound?: PulseSoundKind; extraPatch?: Record<string, unknown> };
type ManifestWhen = { key: string; equals: string | number | boolean };
type ManifestControl = {
  type: "slider" | "segmented" | "toggle" | "action" | "preset";
  depth: "L1" | "L2" | "L3";
  key?: string;
  param?: string;
  action?: string;
  labelKey?: string;
  options?: ManifestOption[];
  min?: number;
  max?: number;
  step?: number;
  tone?: "amber" | "cyan";
  hintKey?: string;
  format?: "integer" | "fixed-2" | "fixed-3" | "percent";
  testId?: string;
  labelKeyL1?: string;
  pulseSound?: PulseSoundKind;
  extraPatch?: Record<string, unknown>;
  when?: ManifestWhen | ManifestWhen[];
  colsClass?: string;
  offLabelKey?: string;
  postAction?: "requestFlyToSelected";
  hideHintOnL1?: boolean;
  storeAction?: "selectTriplePreset" | "setSolarEra" | "setActiveStarSystem";
};
const DEPTH_RANK = { L1: 1, L2: 2, L3: 3 } as const;
const manifestActs = controlsManifest.acts as Record<
  string,
  { controls?: ManifestControl[] }
>;
const resolvePath = (value: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((current, segment) => {
    return current && typeof current === "object"
      ? (current as Record<string, unknown>)[segment]
      : undefined;
  }, value);
function controlsFor(actId: ActId): ManifestControl[] {
  return manifestActs[actId]?.controls ?? [];
}
function labelFor(locale: Locale, key: string | undefined): string {
  return String(
    resolvePath(UI_STRINGS[locale], key ?? "controlsSectionTitle") ?? key,
  );
}
export function resolveManifestHint(
  hintKey: string | undefined,
  locale: Locale,
): string | undefined {
  return hintKey ? labelFor(locale, hintKey) : undefined;
}
export function isManifestControlVisible(
  controlDepth: ManifestControl["depth"],
  depth: ManifestControl["depth"],
): boolean {
  return DEPTH_RANK[controlDepth] <= DEPTH_RANK[depth];
}
export function resolveManifestStep(
  control: Pick<ManifestControl, "step">,
  spec: Pick<ParamSpec, "precision"> | undefined,
  min: number,
  max: number,
): number {
  return (
    control.step ??
    (spec?.precision !== undefined ? 10 ** -spec.precision : (max - min) / 100)
  );
}
function formatValue(
  value: number,
  format: ManifestControl["format"],
): string | number {
  if (format === "percent") return `${Math.round(value * 100)}%`;
  if (format === "fixed-2") return value.toFixed(2);
  if (format === "fixed-3") return value.toFixed(3);
  if (format === "integer") return Math.round(value);
  return value;
}
export function ManifestControls({
  actId,
  depth,
  renderAction,
  onPulseSound,
  colsClass,
}: {
  actId: ActId;
  depth: "L1" | "L2" | "L3";
  renderAction?: (control: ManifestControl) => ReactNode;
  onPulseSound?: (kind?: PulseSoundKind) => void;
  colsClass?: string;
}) {
  const controls = controlsFor(actId);
  const conditionBindings = controls.flatMap((control) => {
    if (!control.when) return [];
    return (Array.isArray(control.when) ? control.when : [control.when]).map(
      (condition) => condition.key,
    );
  });
  const bindings = Array.from(
    new Set(
      controls
        .map((control) => control.key ?? control.param ?? control.action ?? "")
        .concat(conditionBindings),
    ),
  ).filter(Boolean);
  const selected = useObservatoryStore(
    useShallow((state) => ({
      locale: state.locale,
      patch: state.patch,
      selectTriplePreset: state.selectTriplePreset,
      setSolarTimeline: state.setSolarTimeline,
      setActiveStarSystem: state.setActiveStarSystem,
      requestFlyToSelected: state.requestFlyToSelected,
      ...Object.fromEntries(
        bindings.map((key) => [
          key,
          (state as unknown as Record<string, unknown>)[key],
        ]),
      ),
    })),
  ) as unknown as {
    locale: Locale;
    patch: ObservatoryState["patch"];
    selectTriplePreset: ObservatoryState["selectTriplePreset"];
    setSolarTimeline: ObservatoryState["setSolarTimeline"];
    setActiveStarSystem: ObservatoryState["setActiveStarSystem"];
    requestFlyToSelected: ObservatoryState["requestFlyToSelected"];
  } & Record<string, unknown>;
  const currentState = useObservatoryStore.getState() as unknown as Record<string, unknown>;
  return (
    <div
      className="space-y-3"
      data-control-manifest={controlsManifest.schemaVersion}
    >
      {controls
        .filter((control) => isManifestControlVisible(control.depth, depth))
        .filter((control) => {
          if (!control.when) return true;
          const conditions = Array.isArray(control.when) ? control.when : [control.when];
          return conditions.every((condition) => currentState[condition.key] === condition.equals);
        })
        .map((control, index) => {
          const key = control.key ?? control.param ?? control.action ?? "";
          const value = selected[key];
          const spec = (PARAM_DEFINITIONS as Record<string, ParamSpec>)[key];
          const label = labelFor(
            selected.locale,
            depth === "L1"
              ? (control.labelKeyL1 ?? control.labelKey)
              : control.labelKey,
          );
          const patchValue = (
            next: unknown,
            extraPatch?: Record<string, unknown>,
          ) =>
            (() => {
              const merged = { ...control.extraPatch, ...extraPatch };
              if (control.storeAction === "selectTriplePreset") selected.selectTriplePreset(String(next));
              else if (control.storeAction === "setActiveStarSystem") selected.setActiveStarSystem(String(next));
              else if (control.storeAction === "setSolarEra") selected.setSolarTimeline(Number(merged.solarYears ?? 0), String(next) as never, merged.selectedSolarBody as string | undefined);
              else selected.patch({ [key]: next, ...merged } as Partial<ObservatoryState>);
            })();
          if (
            control.type === "slider" &&
            typeof value === "number" &&
            control.min !== undefined &&
            control.max !== undefined
          ) {
            const step = resolveManifestStep(
              control,
              spec,
              control.min,
              control.max,
            );
            return (
              <SliderControl
                key={`${key}-${index}`}
                label={label}
                valueText={formatValue(value, control.format)}
                min={control.min}
                max={control.max}
                step={step}
                value={value}
                tone={control.tone}
                 hint={depth === "L1" && control.hideHintOnL1 ? undefined : resolveManifestHint(control.hintKey, selected.locale)}
                testId={control.testId}
                onChange={(next) => patchValue(next)}
              />
            );
          }
          if (
            (control.type === "toggle" || control.type === "action") &&
            typeof value === "boolean"
          ) {
            return (
              <button
                key={`${key}-${index}`}
                type="button"
                data-testid={control.testId}
                aria-pressed={value}
                className="obs-touch-target min-h-11 w-full rounded-lg bg-white/6 px-3 text-left text-label text-ink-secondary"
                onClick={() => {
                  patchValue(!value);
                  if (control.postAction === "requestFlyToSelected") selected.requestFlyToSelected();
                }}
              >
                {value ? label : labelFor(selected.locale, control.offLabelKey) || label}
              </button>
            );
          }
          if (
            (control.type === "segmented" || control.type === "preset") &&
            typeof value === "string"
          ) {
            const options =
              control.options?.map((option) => ({
                id: option.id,
                label: labelFor(selected.locale, option.labelKey),
                testId: option.testId,
              })) ?? spec?.values?.map((id) => ({ id, label: id }));
            if (!options) return renderAction?.(control) ?? null;
            return (
              <SegmentedControl
                key={`${key}-${index}`}
                options={options}
                value={value}
              colsClass={control.colsClass ?? colsClass}
                onChange={(next) => {
                  const option = control.options?.find(
                    (candidate) => candidate.id === next,
                  );
                  patchValue(next, option?.extraPatch);
                  onPulseSound?.(option?.pulseSound ?? control.pulseSound);
                }}
              />
            );
          }
          return renderAction?.(control) ?? null;
        })}
    </div>
  );
}
