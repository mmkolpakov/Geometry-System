import { useEffect, useState } from "react";

type KatexModule = typeof import("katex")["default"];

let cachedKatex: KatexModule | null = null;
let loadPromise: Promise<KatexModule> | null = null;
const listeners = new Set<() => void>();

export function ensureKatexLoaded(): Promise<KatexModule> {
  if (cachedKatex) return Promise.resolve(cachedKatex);
  if (!loadPromise) {
    loadPromise = Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css"),
    ]).then(([mod]) => {
      cachedKatex = mod.default;
      for (const listener of listeners) listener();
      return cachedKatex;
    });
  }
  return loadPromise;
}

/**
 * Lazy-loads KaTeX + stylesheet only when needed (e.g. L2/L3 equations).
 * Returns null while loading so callers render clean text until ready.
 */
export function useKatex(active: boolean): KatexModule | null {
  const [mod, setMod] = useState<KatexModule | null>(cachedKatex);

  useEffect(() => {
    if (!active) return;
    if (cachedKatex) {
      setMod(() => cachedKatex);
      return;
    }
    const onReady = () => setMod(() => cachedKatex);
    listeners.add(onReady);
    void ensureKatexLoaded();
    return () => {
      listeners.delete(onReady);
    };
  }, [active]);

  return mod;
}
