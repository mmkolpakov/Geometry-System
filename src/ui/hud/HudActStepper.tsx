import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACT_META } from "../../content/actMeta";
import { UI_STRINGS } from "../../content/uiStrings";
import { getStarSystemPreset } from "../../data/starSystems";
import { ACT_ORDER, useObservatoryStore } from "../../state/observatoryStore";
import { CompactScaleReadout, formatStarSystemSpanAu } from "./CompactScaleReadout";

export function HudActStepper() {
  const {
    locale,
    act,
    solarPhysicalScale,
    activeStarSystemId,
    customStarSystem,
    setAct,
    stepAct,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
      solarPhysicalScale: s.solarPhysicalScale,
      activeStarSystemId: s.activeStarSystemId,
      customStarSystem: s.customStarSystem,
      setAct: s.setAct,
      stepAct: s.stepAct,
    })),
  );

  const navRef = useRef<HTMLElement | null>(null);
  const ui = UI_STRINGS[locale];
  const currentIdx = ACT_ORDER.indexOf(act);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      const activeBtn = navRef.current?.querySelector<HTMLElement>('[aria-current="step"]');
      activeBtn?.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [act, locale]);

  return (
    <footer
      data-hud-role="footer"
      className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-3"
    >
      <div className="pointer-events-auto flex min-w-0 max-w-full flex-1 items-center gap-1">
        <button
          type="button"
          onClick={() => stepAct(-1)}
          disabled={currentIdx <= 0}
          title={ui.prevAct}
          aria-label={ui.prevAct}
          className="obs-bar obs-touch-target max-sm:min-w-[36px] flex shrink-0 items-center justify-center rounded-xl p-2 text-ink-secondary transition hover:text-white disabled:opacity-35"
        >
          <ChevronLeft size={15} />
        </button>

        <nav
          ref={navRef}
          aria-label={ui.sagaMapTitle}
          className="obs-bar obs-scroll flex min-w-0 flex-1 items-center justify-center gap-0.5 overflow-x-auto overscroll-contain rounded-xl p-1 px-3 scroll-px-3 touch-pan-x sm:justify-start sm:gap-1 sm:pl-4 sm:pr-6 sm:scroll-px-6 sm:[mask-image:linear-gradient(to_right,transparent,black_16px,black_calc(100%_-_16px),transparent)]"
        >
          {OBSERVATORY_ACT_META.map((item, itemIdx) => {
            const active = item.id === act;
            const mobileStart = Math.min(
              Math.max(currentIdx - 2, 0),
              Math.max(OBSERVATORY_ACT_META.length - 5, 0),
            );
            const hiddenOnMobile =
              itemIdx < mobileStart || itemIdx >= mobileStart + 5;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`act-${item.id}`}
                aria-current={active ? "step" : undefined}
                onClick={() => setAct(item.id)}
                className={`${hiddenOnMobile ? "max-sm:hidden " : ""}flex shrink-0 scroll-mr-4 items-center gap-1.5 rounded-lg px-1.5 py-1 text-[0.6875rem] transition sm:px-2.5 sm:py-1.5 sm:text-xs ${
                  active
                    ? "bg-amber font-semibold text-canvas"
                    : "text-ink-secondary hover:bg-white/8 hover:text-white"
                }`}
              >
                <span
                  className={`font-mono-tabular ${
                    active ? "text-canvas" : "text-amber"
                  }`}
                >
                  {item.index}
                </span>
                <span className={active ? "max-w-[116px] truncate whitespace-nowrap sm:max-w-none" : "hidden whitespace-nowrap sm:inline"}>
                  {item.shortNav[locale]}
                </span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => stepAct(1)}
          disabled={currentIdx >= ACT_ORDER.length - 1}
          title={ui.nextAct}
          aria-label={ui.nextAct}
          className="obs-bar obs-touch-target max-sm:min-w-[36px] flex shrink-0 items-center justify-center rounded-xl p-2 text-ink-secondary transition hover:text-white disabled:opacity-35"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="obs-bar pointer-events-auto hidden min-w-0 max-w-full items-center gap-2 rounded-xl px-3 py-1.5 text-[0.75rem] lg:flex">
        {act === "red-coast" ? (
          <span className="font-mono-tabular text-[#8be0ff]">
            {formatStarSystemSpanAu(
              getStarSystemPreset(activeStarSystemId, customStarSystem),
              solarPhysicalScale,
              locale,
              ui.units.au,
            )}
          </span>
        ) : (
          <CompactScaleReadout className="font-mono-tabular text-[#8be0ff]" />
        )}
        {(act === "red-coast" || act === "dark-forest" || act === "surface-sky") && (
          <>
            <span className="text-white/35">·</span>
            <span className="min-w-0 truncate text-[#cbd7e6]">
              {act === "surface-sky" ? ui.surfaceDragHint : ui.dragHint}
            </span>
          </>
        )}
      </div>
    </footer>
  );
}
