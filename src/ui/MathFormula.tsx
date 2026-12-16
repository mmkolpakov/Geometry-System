import { useMemo } from "react";
import { useKatex } from "./katexLoader";

interface MathFormulaProps {
  latex: string;
  display?: boolean;
  className?: string;
}

export function MathFormula({
  latex,
  display = true,
  className = "",
}: MathFormulaProps) {
  const katex = useKatex(true);

  const html = useMemo(() => {
    if (!katex) return null;
    return katex.renderToString(latex, {
      displayMode: display,
      throwOnError: false,
      strict: false,
    });
  }, [katex, latex, display]);

  if (!html) {
    return (
      <div className={`obs-scroll max-w-full overflow-x-auto py-1 font-mono-tabular text-xs text-ink-primary ${className}`}>
        {latex}
      </div>
    );
  }

  return (
    <div
      className={`obs-scroll max-w-full overflow-x-auto py-1 text-ink-primary ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
