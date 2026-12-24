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
        <span>
          {SUMMARY_LABELS[locale]}{" "}
          {count !== undefined && (
            <span aria-hidden="true" className="ml-1 font-mono-tabular text-[10px] text-ink-muted">
              ({count})
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          size={14}
          className="obs-advanced-chevron text-ink-muted"
        />
      </summary>
      <div className="mt-2.5 space-y-3">{children}</div>
    </details>
  );
}
