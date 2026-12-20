import { useCallback, useEffect, useRef, useState } from "react";
import type { Locale } from "../state/observatoryStore";

type TomokoSpeechOptions = {
  locale: Locale;
  text: string;
  enabled: boolean;
};

type TomokoSpeechResult = {
  supported: boolean;
  active: boolean;
  stop: () => void;
};

const VOICE_LOAD_TIMEOUT_MS = 750;

const PREFERRED_LANGUAGES: Record<Locale, readonly string[]> = {
  ru: ["ru-RU"],
  en: ["en-GB", "en-US"],
  "zh-CN": ["zh-CN"],
};

const PREFERRED_VOICES: Record<Locale, readonly string[]> = {
  ru: ["svetlana", "irina", "milena", "katya", "alena", "tatyana"],
  en: ["sonia", "libby", "serena", "samantha", "aria", "jenny", "hazel", "zira", "karen"],
  "zh-CN": ["xiaoxiao", "xiaoyi", "xiaohan", "tingting", "huihui", "yaoyao"],
};

function getSpeechSynthesis(): SpeechSynthesis | null {
  try {
    if (
      typeof window === "undefined" ||
      typeof window.SpeechSynthesisUtterance !== "function"
    ) {
      return null;
    }
    const synthesis = window.speechSynthesis;
    if (
      !synthesis ||
      typeof synthesis.speak !== "function" ||
      typeof synthesis.cancel !== "function" ||
      typeof synthesis.getVoices !== "function"
    ) {
      return null;
    }
    return synthesis;
  } catch {
    return null;
  }
}

function selectVoice(
  voices: readonly SpeechSynthesisVoice[],
  locale: Locale,
): SpeechSynthesisVoice | null {
  const languages = PREFERRED_LANGUAGES[locale].map((l) => l.toLowerCase());
  const preferredNames = PREFERRED_VOICES[locale];
  const primaryLang = languages[0].split("-")[0];

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    const lang = voice.lang.toLowerCase().replace(/_/g, "-");
    const name = voice.name.toLowerCase();
    const languageIndex = languages.indexOf(lang);

    if (lang.split("-")[0] !== primaryLang) continue;
    if (
      locale === "zh-CN" &&
      lang !== "zh" &&
      lang !== "zh-cn" &&
      lang !== "zh-hans" &&
      lang !== "zh-hans-cn"
    ) {
      continue;
    }

    let score = languageIndex >= 0 ? 100 - languageIndex * 10 : 40;
    const nameIndex = preferredNames.findIndex((c) => name.includes(c));
    if (nameIndex >= 0) score += 40 - nameIndex;
    if (/\bfemale\b/i.test(name)) score += 25;
    if (/\bmale\b/i.test(name)) score -= 40;
    if (/\b(natural|neural|premium|enhanced)\b/i.test(name)) score += 20;
    if (voice.default) score += 3;
    if (voice.localService) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }
  return bestVoice;
}

export function useTomokoSpeech({
  locale,
  text,
  enabled,
}: TomokoSpeechOptions): TomokoSpeechResult {
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);

  const synthesisRef = useRef<SpeechSynthesis | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const pendingCleanupRef = useRef<(() => void) | null>(null);
  const tokenRef = useRef(0);
  const mountedRef = useRef(false);

  const stop = useCallback(() => {
    tokenRef.current += 1;
    pendingCleanupRef.current?.();
    pendingCleanupRef.current = null;

    const utterance = utteranceRef.current;
    utteranceRef.current = null;
    if (utterance) {
      try {
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
      } catch {
        // Ignore incomplete Web Speech implementations
      }
    }
    try {
      synthesisRef.current?.cancel();
    } catch {
      // Ignore synthesis errors
    }
    if (mountedRef.current) setActive(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    synthesisRef.current = getSpeechSynthesis();
    setSupported(synthesisRef.current !== null);
    return () => {
      mountedRef.current = false;
      stop();
      synthesisRef.current = null;
    };
  }, [stop]);

  useEffect(() => {
    stop();
    const synthesis = synthesisRef.current;
    const content = text.trim();
    if (!enabled || !synthesis || !content) return;

    const token = ++tokenRef.current;
    const isCurrent = () => mountedRef.current && tokenRef.current === token;

    let timeoutId: number | undefined;
    let listening = false;
    let submitted = false;

    function cleanupPending() {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
        timeoutId = undefined;
      }
      if (listening) {
        try {
          synthesis?.removeEventListener("voiceschanged", handleVoicesChanged);
        } catch {
          // Safe to ignore
        }
        listening = false;
      }
      if (pendingCleanupRef.current === cleanupPending) {
        pendingCleanupRef.current = null;
      }
    }

    function finish() {
      if (!isCurrent()) return;
      tokenRef.current += 1;
      utteranceRef.current = null;
      cleanupPending();
      setActive(false);
    }

    function speak(voices: readonly SpeechSynthesisVoice[]) {
      if (!isCurrent() || submitted || !synthesis) return;
      submitted = true;
      cleanupPending();
      try {
        const utterance = new window.SpeechSynthesisUtterance(content);
        const voice = selectVoice(voices, locale);
        utterance.lang = voice?.lang ?? PREFERRED_LANGUAGES[locale][0];
        if (voice) utterance.voice = voice;
        utterance.rate = 0.94;
        utterance.pitch = 1.02;
        utterance.volume = 0.9;
        utterance.onstart = () => {
          if (isCurrent()) setActive(true);
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        utteranceRef.current = utterance;
        synthesis.speak(utterance);
      } catch {
        finish();
      }
    }

    function getVoices(): SpeechSynthesisVoice[] {
      try {
        return synthesis?.getVoices() ?? [];
      } catch {
        return [];
      }
    }

    function handleVoicesChanged() {
      if (!isCurrent() || submitted) return;
      const voices = getVoices();
      if (voices.length > 0) speak(voices);
    }

    const voices = getVoices();
    if (voices.length > 0) {
      speak(voices);
    } else {
      pendingCleanupRef.current = cleanupPending;
      try {
        synthesis.addEventListener("voiceschanged", handleVoicesChanged);
        listening = true;
      } catch {
        // Fallback timeout below
      }
      timeoutId = window.setTimeout(() => {
        if (isCurrent()) speak(getVoices());
      }, VOICE_LOAD_TIMEOUT_MS);
      handleVoicesChanged();
    }

    return cleanupPending;
  }, [enabled, locale, text, stop]);

  return { supported, active, stop };
}
