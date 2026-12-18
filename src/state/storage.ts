/**
 * Typed client storage helpers avoiding unsafe string coercions (e.g. Number(null) === 0).
 */

function getLocalStorageSafe(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readStringStorage(key: string): string | null {
  try {
    return getLocalStorageSafe()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStringStorage(key: string, value: string): void {
  try {
    getLocalStorageSafe()?.setItem(key, value);
  } catch {
    // Private-browsing or quota limits may reject storage writes
  }
}

export function readNumberStorage(
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = readStringStorage(key);
  if (raw === null || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function readEnumStorage<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = readStringStorage(key);
  if (raw !== null && (allowed as readonly string[]).includes(raw)) {
    return raw as T;
  }
  return fallback;
}
