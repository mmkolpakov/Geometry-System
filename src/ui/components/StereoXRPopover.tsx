import { Compass, Glasses } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  useObservatoryStore,
  type StereoMode,
} from "../../state/observatoryStore";

export interface StereoXRPopoverProps {
  onEnterXR?: (() => Promise<boolean>) | undefined;
  onExitXR?: (() => Promise<void>) | undefined;
  onToggleGyro?: ((enable: boolean) => Promise<boolean>) | undefined;
}

export function StereoXRPopover({
  onEnterXR,
  onExitXR,
  onToggleGyro,
}: StereoXRPopoverProps) {
  const {
    locale,
    stereoMode,
    stereoIpdMm,
    stereoDepthScale,
    gyroEnabled,
    xrSupported,
    xrStatus,
    xrError,
    setStereoMode,
    setStereoIpdMm,
    setStereoDepthScale,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      stereoMode: s.stereoMode,
      stereoIpdMm: s.stereoIpdMm,
      stereoDepthScale: s.stereoDepthScale,
      gyroEnabled: s.gyroEnabled,
      xrSupported: s.xrSupported,
      xrStatus: s.xrStatus,
      xrError: s.xrError,
      setStereoMode: s.setStereoMode,
      setStereoIpdMm: s.setStereoIpdMm,
      setStereoDepthScale: s.setStereoDepthScale,
    })),
  );

  const [open, setOpen] = useState(false);
  const [gyroDenied, setGyroDenied] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const ui = UI_STRINGS[locale];
  const s = ui.stereo;

  const hasGyro =
    typeof window !== "undefined" && typeof DeviceOrientationEvent !== "undefined";

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSelectMode = async (mode: StereoMode) => {
    if (mode === "xr") {
      if (!xrSupported || !onEnterXR) return;
      await onEnterXR();
      setOpen(false);
      return;
    }
    if (stereoMode === "xr" && onExitXR) {
      await onExitXR();
    }
    setStereoMode(mode);
  };

  const handleGyro = async () => {
    if (!onToggleGyro) return;
    setGyroDenied(false);
    const next = !gyroEnabled;
    const ok = await onToggleGyro(next);
    if (next && !ok) setGyroDenied(true);
  };

  const activeBadge =
    stereoMode === "sbs"
      ? s.activeBadgeSbs
      : stereoMode === "anaglyph"
        ? s.activeBadgeAnaglyph
        : stereoMode === "xr"
          ? s.activeBadgeXr
          : s.buttonShort;

  const isStereoActive = stereoMode !== "off";
  const modes: { id: StereoMode; label: string; hint: string; disabled?: boolean }[] = [
    { id: "off", label: s.modeOff, hint: s.modeOffHint },
    { id: "sbs", label: s.modeSbs, hint: s.modeSbsHint },
    { id: "anaglyph", label: s.modeAnaglyph, hint: s.modeAnaglyphHint },
    {
      id: "xr",
      label: s.modeXr,
      hint: xrSupported ? s.modeXrHint : s.modeXrUnavailable,
      disabled: !xrSupported || xrStatus === "requesting",
    },
  ];

  return (
    <div ref={wrapRef} className="sm:relative">
      <button
        ref={triggerRef}
        type="button"
        data-testid="stereo-xr-button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={s.buttonTitle}
        title={s.buttonTitle}
        className={`obs-bar obs-topbar-btn flex items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-xs font-medium transition sm:px-2.5 sm:py-2 ${
          isStereoActive
            ? "border-amber/70 bg-amber/18 text-amber-bright"
            : open
              ? "border-amber/55 text-white"
              : "text-ink-secondary hover:text-white"
        }`}
      >
        <Glasses
          size={14}
          className={`shrink-0 ${isStereoActive || open ? "text-amber" : "text-ink-secondary"}`}
        />
        <span className="hidden font-mono-tabular sm:inline">{activeBadge}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="false"
          data-testid="stereo-xr-popover"
          aria-label={s.dialogTitle}
          className="obs-panel obs-scroll absolute inset-x-0 top-full z-40 mt-2 max-h-[min(70dvh,calc(100dvh-5rem))] w-auto space-y-2.5 overflow-y-auto rounded-2xl p-3.5 text-xs text-ink-primary shadow-2xl sm:left-auto sm:right-0 sm:w-80"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold tracking-wider uppercase text-amber">
              {s.dialogTitle}
            </span>
            {isStereoActive && (
              <button
                type="button"
                onClick={() => void handleSelectMode("off")}
                className="rounded-lg border border-white/12 bg-white/6 px-2 py-0.5 text-[11px] text-ink-secondary hover:bg-white/12 hover:text-white"
              >
                {s.exitStereo}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-1.5">
            {modes.map((m) => {
              const active = stereoMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`stereo-mode-${m.id}`}
                  aria-pressed={active}
                  aria-disabled={m.disabled || undefined}
                  disabled={m.disabled}
                  onClick={() => void handleSelectMode(m.id)}
                  className={`flex min-h-[42px] flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                    active
                      ? "border-amber/70 bg-amber/16 text-amber-bright"
                      : m.disabled
                        ? "cursor-not-allowed border-white/8 bg-white/2 text-ink-muted opacity-65"
                        : "border-white/10 bg-white/4 text-ink-primary hover:bg-white/10"
                  }`}
                >
                  <span className="text-xs font-semibold">{m.label}</span>
                  <span className="mt-0.5 text-[11px] leading-snug text-ink-secondary">
                    {m.hint}
                  </span>
                </button>
              );
            })}
          </div>

          {xrError && (
            <p className="rounded-lg border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-[11px] text-danger">
              {xrError}
            </p>
          )}

          {(stereoMode === "sbs" || stereoMode === "anaglyph") && (
            <div className="space-y-2 border-t border-white/10 pt-2.5">
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-ink-secondary">
                  <span>{s.ipdLabel}</span>
                  <span className="font-mono-tabular text-cyan">
                    {stereoIpdMm} {locale === "ru" ? "мм" : locale === "zh-CN" ? "毫米" : "mm"}
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="stereo-ipd-slider"
                  min={56}
                  max={74}
                  step={1}
                  value={stereoIpdMm}
                  onChange={(e) => setStereoIpdMm(Number(e.target.value))}
                  aria-label={s.ipdLabel}
                  className="obs-slider w-full"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between text-ink-secondary">
                  <span>{s.depthLabel}</span>
                  <span className="font-mono-tabular text-cyan">
                    {stereoDepthScale.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="stereo-depth-slider"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={stereoDepthScale}
                  onChange={(e) => setStereoDepthScale(Number(e.target.value))}
                  aria-label={s.depthLabel}
                  className="obs-slider w-full"
                />
              </label>
            </div>
          )}

          {hasGyro && onToggleGyro && (
            <div className="border-t border-white/10 pt-2.5">
              <button
                type="button"
                data-testid="stereo-gyro-toggle"
                aria-pressed={gyroEnabled}
                onClick={() => void handleGyro()}
                className={`obs-touch-target flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                  gyroEnabled
                    ? "border-cyan/60 bg-cyan/16 text-cyan-bright"
                    : "border-white/10 bg-white/4 text-ink-secondary hover:bg-white/10 hover:text-white"
                }`}
              >
                <Compass size={13} />
                <span>{s.gyroLabel}</span>
              </button>
              {gyroDenied && (
                <p className="mt-1 text-[11px] text-danger">{s.gyroDenied}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
