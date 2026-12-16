import type { ReactNode } from "react";

export function PlotCard({
  title,
  meta,
  metaTone = "muted",
  children,
}: {
  title: string;
  meta?: ReactNode;
  metaTone?: "amber" | "cyan" | "muted" | "danger";
  children: ReactNode;
}) {
  const metaCls =
    metaTone === "amber"
      ? "text-amber"
      : metaTone === "cyan"
        ? "text-cyan"
        : metaTone === "danger"
          ? "text-danger"
          : "text-ink-muted";

  return (
    <div className="obs-card rounded-xl p-2.5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
        <span className="min-w-0 font-medium leading-snug text-ink-secondary">{title}</span>
        {meta && <span className={`shrink-0 font-mono-tabular ${metaCls}`}>{meta}</span>}
      </div>
      {children}
    </div>
  );
}
