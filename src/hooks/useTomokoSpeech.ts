import { useCallback, useEffect, useRef, useState } from "react";
import { setGlobalVoiceDucking } from "../engine/cosmicAudio";
import type { ActId, Locale } from "../state/observatoryStore";

type TomokoSpeechOptions = {
  locale: Locale;
  text: string;
  enabled: boolean;
  actId: ActId;
  isGreeting: boolean;
};

export type TomokoSpeechResult = {
  supported: boolean;
  hasVoices: boolean;
  bundledAvailable: boolean;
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
    if (typeof window === "undefined" || typeof window.SpeechSynthesisUtterance !== "function") return null;
    const synthesis = window.speechSynthesis;
    return synthesis && typeof synthesis.speak === "function" && typeof synthesis.cancel === "function" &&
      typeof synthesis.getVoices === "function" ? synthesis : null;
  } catch {
    return null;
  }
}

function selectVoice(voices: readonly SpeechSynthesisVoice[], locale: Locale): SpeechSynthesisVoice | null {
  const languages = PREFERRED_LANGUAGES[locale].map((value) => value.toLowerCase());
  const names = PREFERRED_VOICES[locale];
  const primary = languages[0].split("-")[0];
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;
  for (const voice of voices) {
    const lang = voice.lang.toLowerCase().replace(/_/g, "-");
    if (lang.split("-")[0] !== primary) continue;
    if (locale === "zh-CN" && !["zh", "zh-cn", "zh-hans", "zh-hans-cn"].includes(lang)) continue;
    let score = languages.indexOf(lang) >= 0 ? 100 : 40;
    const nameIndex = names.findIndex((value) => voice.name.toLowerCase().includes(value));
    if (nameIndex >= 0) score += 40 - nameIndex;
    if (/female/i.test(voice.name)) score += 25;
    if (/male/i.test(voice.name)) score -= 40;
    if (/(natural|neural|premium|enhanced)/i.test(voice.name)) score += 20;
    if (voice.default) score += 3;
    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }
  return best;
}

export function useTomokoSpeech({ locale, text, enabled, actId, isGreeting }: TomokoSpeechOptions): TomokoSpeechResult {
  const [supported, setSupported] = useState(false);
  const [hasVoices, setHasVoices] = useState(false);
  const [speechFailed, setSpeechFailed] = useState(false);
  const [active, setActive] = useState(false);
  const [bundledAvailable, setBundledAvailable] = useState(false);
  const synthesisRef = useRef<SpeechSynthesis | null>(null);
  const voicesRef = useRef<readonly SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const watchRef = useRef<number | null>(null);
  const tokenRef = useRef(0);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const mountedRef = useRef(false);
  const bundledUrl = `./audio/voice/${locale}/${actId}.ogg`;

  const stop = useCallback(() => {
    tokenRef.current += 1;
    lastSpokenKeyRef.current = null;
    if (watchRef.current !== null) window.clearTimeout(watchRef.current);
    watchRef.current = null;
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.currentTime = 0;
    }
    const utterance = utteranceRef.current;
    utteranceRef.current = null;
    if (utterance) {
      utterance.onstart = null;
      utterance.onend = null;
      utterance.onerror = null;
    }
    try {
      synthesisRef.current?.cancel();
    } catch {
      /* incomplete browser implementation */
    }
    setGlobalVoiceDucking(false);
    if (mountedRef.current) setActive(false);
  }, []);

  const refreshVoices = useCallback(() => {
    const synthesis = synthesisRef.current;
    let voices: SpeechSynthesisVoice[] = [];
    try {
      voices = synthesis?.getVoices() ?? [];
    } catch {
      voices = [];
    }
    voicesRef.current = voices;
    if (mountedRef.current) {
      setHasVoices(voices.length > 0);
      if (voices.length > 0) setSpeechFailed(false);
    }
    return voices;
  }, []);

  const speakBrowser = useCallback((content: string): boolean => {
    const synthesis = synthesisRef.current;
    if (!synthesis || !content) return false;
    const token = ++tokenRef.current;
    let started = false;
    const current = () => mountedRef.current && tokenRef.current === token;
    const finish = () => {
      if (!current()) return;
      if (watchRef.current !== null) window.clearTimeout(watchRef.current);
      watchRef.current = null;
      utteranceRef.current = null;
      lastSpokenKeyRef.current = null;
      setGlobalVoiceDucking(false);
      setActive(false);
    };
    try {
      const utterance = new window.SpeechSynthesisUtterance(content);
      const voice = selectVoice(voicesRef.current.length ? voicesRef.current : refreshVoices(), locale);
      utterance.lang = voice?.lang ?? PREFERRED_LANGUAGES[locale][0];
      if (voice) utterance.voice = voice;
      utterance.rate = 0.94;
      utterance.pitch = 1.02;
      utterance.onstart = () => {
        if (current()) {
          started = true;
          setActive(true);
          setGlobalVoiceDucking(true);
        }
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      utteranceRef.current = utterance;
      lastSpokenKeyRef.current = `${locale}:${actId}:${isGreeting}:${content}`;
      synthesis.speak(utterance);
      watchRef.current = window.setTimeout(() => {
        watchRef.current = null;
        if (current() && !started && !synthesis.speaking && !synthesis.pending) {
          setSpeechFailed(true);
          finish();
        }
      }, 2800);
      return true;
    } catch {
      finish();
      setSpeechFailed(true);
      return false;
    }
  }, [actId, isGreeting, locale, refreshVoices]);

  const speakNow = useCallback((overrideText?: string): boolean => {
    const content = (overrideText ?? text).trim();
    if (!content) return false;
    stop();
    const key = `${locale}:${actId}:${isGreeting}:${content}`;
    if (isGreeting && typeof window !== "undefined" && typeof window.Audio === "function") {
      const token = ++tokenRef.current;
      let failed = false;
      const audio = new Audio(bundledUrl);
      audio.preload = "auto";
      audioRef.current = audio;
      lastSpokenKeyRef.current = key;
      audio.onended = () => {
        if (tokenRef.current !== token) return;
        audioRef.current = null;
        setActive(false);
        setGlobalVoiceDucking(false);
      };
      audio.onerror = () => {
        if (failed || tokenRef.current !== token) return;
        failed = true;
        audioRef.current = null;
        lastSpokenKeyRef.current = null;
        setBundledAvailable(false);
        setActive(false);
        setGlobalVoiceDucking(false);
        if (!speakBrowser(content)) {
          setSpeechFailed(true);
        }
      };
      setBundledAvailable(true);
      setSpeechFailed(false);
      setActive(true);
      setGlobalVoiceDucking(true);
      void audio.play().catch(() => audio.onerror?.(new Event("error")));
      return true;
    }
    return speakBrowser(content);
  }, [actId, bundledUrl, isGreeting, locale, speakBrowser, stop, text]);

  useEffect(() => {
    mountedRef.current = true;
    const synthesis = getSpeechSynthesis();
    synthesisRef.current = synthesis;
    setSupported(synthesis !== null || typeof window.Audio === "function");
    refreshVoices();
    const timer = window.setTimeout(refreshVoices, VOICE_LOAD_TIMEOUT_MS);
    try {
      synthesis?.addEventListener("voiceschanged", refreshVoices);
    } catch {
      /* safe fallback */
    }
    return () => {
      mountedRef.current = false;
      window.clearTimeout(timer);
      try {
        synthesis?.removeEventListener("voiceschanged", refreshVoices);
      } catch {
        /* safe fallback */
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
    const key = `${locale}:${actId}:${isGreeting}:${text.trim()}`;
    if (lastSpokenKeyRef.current === key) return;
    speakNow(text);
  }, [actId, enabled, isGreeting, locale, speakNow, stop, text]);

  const status: TomokoSpeechResult["status"] = active ? "speaking" : !supported || speechFailed ? "no-voices" : "ready";
  return { supported, hasVoices, bundledAvailable, active, status, speakNow, stop };
}
