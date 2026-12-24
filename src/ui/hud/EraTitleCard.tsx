import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { CANON_MANIFEST } from "../../content/canonManifest";
import { useObservatoryStore } from "../../state/observatoryStore";

/**
 * Non-interactive transient chapter & era title card (My Three-Body / Tencent canon).
 * Auto-fades after 1.8 s, exposes 0 interactive controls, and uses an optical core scrim
 * so text remains APCA Lc >= 85 even over Jupiter's bright limb.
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

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (eraCardCounter === 0 || testMode || presentationMode) {
      setVisible(false);
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), reduced ? 900 : 1850);
    return () => window.clearTimeout(timer);
  }, [act, eraCardCounter, testMode, presentationMode]);

  if (!visible) return null;

  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];
  const manifest = CANON_MANIFEST[currentAct.id];

  return (
    <div
      data-testid="era-title-card"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[25] flex items-center justify-center px-6 transition-opacity duration-500"
      style={{
        background:
          "radial-gradient(ellipse 64% 48% at 50% 50%, rgba(5, 7, 10, 0.88) 0%, rgba(5, 7, 10, 0.56) 58%, rgba(5, 7, 10, 0.84) 100%)",
      }}
    >
      <div className="flex max-w-[38rem] flex-col items-center text-center">
        <div className="font-mono-tabular text-[13px] tracking-[0.06em] text-amber-bright">
          {manifest.eraLabel[locale]}
        </div>
        <div className="my-3.5 h-px w-16 bg-amber" />
        <h2
          className="text-3xl tracking-[-0.025em] text-ink-primary sm:text-5xl"
          style={{ fontVariationSettings: '"wght" 565' }}
        >
          {`${locale === "ru" ? "Глава" : locale === "zh-CN" ? "第" : "Chapter"} ${currentAct.index}${locale === "zh-CN" ? "章" : ""} — ${currentAct.title[locale]}`}
        </h2>
        <p className="mt-3 max-w-[54ch] text-sm leading-relaxed text-[#dde2e7] sm:text-base">
          {manifest.titleCardSub[locale]}
        </p>
        <div className="mt-4 font-mono-tabular text-xs text-ink-secondary">
          {manifest.chronometer[locale]}
        </div>
      </div>
    </div>
  );
}
