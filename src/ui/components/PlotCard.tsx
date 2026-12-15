import type { ReactNode } from "react";

export function PlotCard({
  title,
  meta,
  metaTone = "muted",
  children,
}: {
  title: string;
  meta?: string;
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
      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-ink-secondary">{title}</span>
        {meta && <span className={`font-mono-tabular ${metaCls}`}>{meta}</span>}
      </div>
      {children}
    </div>
  );
}
