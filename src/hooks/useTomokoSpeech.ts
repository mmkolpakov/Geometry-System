import { useCallback, useEffect, useRef, useState } from "react";
import { setGlobalVoiceDucking } from "../engine/cosmicAudio";
import type { Locale } from "../state/observatoryStore";

type TomokoSpeechOptions = {
  locale: Locale;
  text: string;
  enabled: boolean;
};

export type TomokoSpeechResult = {
  supported: boolean;
  hasVoices: boolean;
  active: boolean;
  status: "ready" | "speaking" | "no-voices";
  speakNow: (overrideText?: string) => boolean;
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
  return bestVoice ?? voices[0] ?? null;
}

export function useTomokoSpeech({
  locale,
  text,
  enabled,
}: TomokoSpeechOptions): TomokoSpeechResult {
  const [supported, setSupported] = useState(false);
  const [hasVoices, setHasVoices] = useState(false);
  const [active, setActive] = useState(false);

  const synthesisRef = useRef<SpeechSynthesis | null>(null);
  const voicesRef = useRef<readonly SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const tokenRef = useRef(0);
  const mountedRef = useRef(false);

  const stop = useCallback(() => {
    tokenRef.current += 1;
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
    setGlobalVoiceDucking(false);
    if (mountedRef.current) setActive(false);
  }, []);

  const refreshVoices = useCallback(() => {
    const synthesis = synthesisRef.current;
    if (!synthesis) {
      voicesRef.current = [];
      if (mountedRef.current) setHasVoices(false);
      return [] as SpeechSynthesisVoice[];
    }
    let list: SpeechSynthesisVoice[] = [];
    try {
      list = synthesis.getVoices() ?? [];
    } catch {
      list = [];
    }
    voicesRef.current = list;
    if (mountedRef.current) setHasVoices(list.length > 0);
    return list;
  }, []);

  // Synchronous user-gesture speech trigger (ducks concert music cleanly while speaking)
  const speakNow = useCallback(
    (overrideText?: string): boolean => {
      stop();
      const synthesis = synthesisRef.current;
      const content = (overrideText ?? text).trim();
      if (!synthesis || !content) return false;
      const voices = voicesRef.current.length > 0 ? voicesRef.current : refreshVoices();
      if (voices.length === 0) return false;

      const token = ++tokenRef.current;
      const isCurrent = () => mountedRef.current && tokenRef.current === token;

      const finish = () => {
        if (!isCurrent()) return;
        tokenRef.current += 1;
        utteranceRef.current = null;
        setGlobalVoiceDucking(false);
        setActive(false);
      };

      try {
        const utterance = new window.SpeechSynthesisUtterance(content);
        const voice = selectVoice(voices, locale);
        utterance.lang = voice?.lang ?? PREFERRED_LANGUAGES[locale][0];
        if (voice) utterance.voice = voice;
        utterance.rate = 0.94;
        utterance.pitch = 1.02;
        utterance.volume = 1.0;
        utterance.onstart = () => {
          if (isCurrent()) {
            setGlobalVoiceDucking(true);
            setActive(true);
          }
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        utteranceRef.current = utterance;
        setGlobalVoiceDucking(true);
        synthesis.speak(utterance);
        return true;
      } catch {
        finish();
        return false;
      }
    },
    [locale, refreshVoices, stop, text],
  );

  useEffect(() => {
    mountedRef.current = true;
    const synthesis = getSpeechSynthesis();
    synthesisRef.current = synthesis;
    setSupported(synthesis !== null);
    refreshVoices();
    const retryTimer = window.setTimeout(refreshVoices, VOICE_LOAD_TIMEOUT_MS);
    try {
      synthesis?.addEventListener("voiceschanged", refreshVoices);
    } catch {
      // Safe fallback
    }
    return () => {
      mountedRef.current = false;
      window.clearTimeout(retryTimer);
      try {
        synthesis?.removeEventListener("voiceschanged", refreshVoices);
      } catch {
        // Safe fallback
      }
      stop();
      synthesisRef.current = null;
    };
  }, [refreshVoices, stop]);

  useEffect(() => {
    if (!enabled) {
      stop();
      return;
    }
    if (!hasVoices) return;
    speakNow(text);
  }, [enabled, hasVoices, locale, speakNow, stop, text]);

  const status: TomokoSpeechResult["status"] = active
    ? "speaking"
    : hasVoices
      ? "ready"
      : "no-voices";

  return { supported, hasVoices, active, status, speakNow, stop };
}
