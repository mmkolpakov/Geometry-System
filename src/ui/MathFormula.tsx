import { useMemo } from "react";
import katex from "katex";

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
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode: display,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return latex;
    }
  }, [latex, display]);

  return (
    <div
      className={`overflow-x-auto py-1 text-[#dbe7f7] ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
