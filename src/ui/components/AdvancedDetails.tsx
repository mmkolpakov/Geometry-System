import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Locale } from "../../state/observatoryStore";

const SUMMARY_LABELS: Record<Locale, string> = {
  ru: "Параметры модели",
  en: "Model parameters",
  "zh-CN": "模型参数",
};

export function AdvancedDetails({
  locale,
  count,
  children,
}: {
  locale: Locale;
  count?: number;
  children: ReactNode;
}) {
  return (
    <details
      data-testid="console-advanced-details"
      className="obs-advanced-details border-t border-white/10 pt-2.5"
    >
      <summary className="obs-advanced-summary flex cursor-pointer select-none items-center justify-between gap-2 text-[11px] font-medium text-ink-secondary transition hover:text-ink-primary">
        <span>{SUMMARY_LABELS[locale]}</span>
        <span className="flex items-center gap-1.5">
          {count !== undefined && (
            <span
              aria-hidden="true"
              className="rounded-full border border-white/12 px-1.5 py-0.5 font-mono-tabular text-[10px] text-ink-muted"
            >
              {count}
            </span>
          )}
          <ChevronDown
            aria-hidden="true"
            size={14}
            className="obs-advanced-chevron text-ink-muted"
          />
        </span>
      </summary>
      <div className="mt-2.5 space-y-3">{children}</div>
    </details>
  );
}
