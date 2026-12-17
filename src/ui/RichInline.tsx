import { Fragment, type ReactNode } from "react";
import { useKatex } from "./katexLoader";

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-ink-primary">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={`${keyPrefix}-i-${idx}`} className="italic text-ink-primary">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-white/8 px-1 py-0.5 font-mono-tabular text-[0.9em] text-cyan-bright"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={`${keyPrefix}-t-${idx}`}>{part}</Fragment>;
  });
}

export function RichInline({ text }: { text: string }) {
  const hasMath = text.includes("$");
  const katex = useKatex(hasMath);
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <>
      {paragraphs.map((para, pIdx) => {
        const tokens = para.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
        return (
          <p key={pIdx} className={pIdx > 0 ? "mt-2" : undefined}>
            {tokens.map((tok, i) => {
              const isDisplay =
                tok.startsWith("$$") && tok.endsWith("$$") && tok.length > 4;
              const isInline =
                !isDisplay &&
                tok.startsWith("$") &&
                tok.endsWith("$") &&
                tok.length > 2;
              if (isDisplay || isInline) {
                const math = isDisplay ? tok.slice(2, -2) : tok.slice(1, -1);
                if (katex) {
                  const html = katex.renderToString(math, {
                    displayMode: isDisplay,
                    throwOnError: false,
                    strict: false,
                  });
                  return (
                    <span
                      key={i}
                      className={
                        isDisplay
                          ? "obs-scroll my-1.5 block max-w-full overflow-x-auto overflow-y-hidden"
                          : "inline align-baseline"
                      }
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                  );
                }
                return (
                  <span key={i} className="font-mono-tabular text-cyan">
                    {math}
                  </span>
                );
              }
              return (
                <Fragment key={i}>
                  {renderInlineMarkdown(tok, `${pIdx}-${i}`)}
                </Fragment>
              );
            })}
          </p>
        );
      })}
    </>
  );
}
