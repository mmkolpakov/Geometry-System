import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACT_META } from "../../content/actMeta";
import { CANON_MANIFEST } from "../../content/canonManifest";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore, type Locale } from "../../state/observatoryStore";

export function formatEraCardChapterHeading(
  locale: Locale,
  index: string,
  title: string,
): string {
  const { chapter, chapterSuffix } = UI_STRINGS[locale].archAudit;
  const suffix = locale === "zh-CN" ? chapterSuffix : "";
  return `${chapter} ${index}${suffix} — ${title}`;
}

/**
 * Non-interactive transient chapter & era title card (My Three-Body / Tencent canon).
 * Holds for 3.8 s then smoothly fades over 650 ms (allows early dismiss after 450 ms grace),
 * exposes 0 interactive controls, and uses an optical core scrim so text stays APCA Lc >= 85.
 */
export function EraTitleCard() {
  const { act, locale, eraCardCounter, testMode, presentationMode } =
    useObservatoryStore(
      useShallow((s) => ({
        act: s.act,
        locale: s.locale,
        eraCardCounter: s.eraCardCounter,
        testMode: s.testMode,
        presentationMode: s.presentationMode,
      })),
    );

  const [mounted, setMounted] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (eraCardCounter === 0 || testMode || presentationMode) {
      setMounted(false);
      setFading(false);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const holdMs = reduced ? 2200 : 3800;
    const fadeMs = reduced ? 250 : 650;
    const shownAt = performance.now();

    setMounted(true);
    setFading(false);

    let unmountTimer = 0;
    let fadeStarted = false;
    const startFade = () => {
      if (fadeStarted) return;
      fadeStarted = true;
      window.clearTimeout(holdTimer);
      window.removeEventListener("pointerdown", onEarlyDismiss);
      window.removeEventListener("keydown", onEarlyDismiss);
      setFading(true);
      unmountTimer = window.setTimeout(() => {
        setMounted(false);
        setFading(false);
      }, fadeMs);
    };

    const holdTimer = window.setTimeout(startFade, holdMs);
    const onEarlyDismiss = (e: Event) => {
      if (fadeStarted || performance.now() - shownAt < 450) return;
      if (e.type === "keydown" && (e as KeyboardEvent).key !== "Escape") return;
      startFade();
    };
    window.addEventListener("pointerdown", onEarlyDismiss, { passive: true });
    window.addEventListener("keydown", onEarlyDismiss, { passive: true });
    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(unmountTimer);
      window.removeEventListener("pointerdown", onEarlyDismiss);
      window.removeEventListener("keydown", onEarlyDismiss);
    };
  }, [act, eraCardCounter, testMode, presentationMode]);

  if (!mounted) return null;

  const currentAct =
    OBSERVATORY_ACT_META.find((a) => a.id === act) ?? OBSERVATORY_ACT_META[0];
  const manifest = CANON_MANIFEST[currentAct.id];

  return (
    <div
      data-testid="era-title-card"
      aria-live="polite"
      className={`pointer-events-none fixed inset-0 z-(--z-tour) flex items-center justify-center px-6 transition-opacity duration-[650ms] ease-out ${
        fading ? "opacity-0" : "opacity-100"
      }`}
      style={{
        background:
          "radial-gradient(ellipse 64% 48% at 50% 50%, color-mix(in oklab, var(--color-canvas) 88%, transparent) 0%, " +
            "color-mix(in oklab, var(--color-canvas) 56%, transparent) 58%, color-mix(in oklab, var(--color-canvas) 84%, transparent) 100%)",
      }}
    >
      <div className="flex max-w-[38rem] flex-col items-center text-center">
        <div className="font-mono-tabular text-label tracking-caps text-amber-bright">
          {manifest.eraLabel[locale]}
        </div>
        <div className="my-3.5 h-px w-16 bg-amber" />
        <h2
          className="text-3xl tracking-display text-ink-primary sm:text-5xl"
          style={{ fontVariationSettings: '"wght" 565' }}
        >
          {formatEraCardChapterHeading(locale, currentAct.index, currentAct.title[locale])}
        </h2>
        <p className="mt-3 max-w-[54ch] text-sm leading-relaxed text-ink-body sm:text-base">
          {manifest.titleCardSub[locale]}
        </p>
        <div className="mt-4 font-mono-tabular text-xs text-ink-secondary">
          {manifest.chronometer[locale]}
        </div>
      </div>
    </div>
  );
}
