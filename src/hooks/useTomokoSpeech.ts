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
  currentTime: number;
  duration: number;
  progress: number;
  status: "ready" | "speaking" | "no-voices";
  speakNow: (overrideText?: string) => boolean;
  stop: () => void;
};

/** Module-level singleton stop callback so panel & post-action tray never talk over each other. */
let activeAudioStop: (() => void) | null = null;

type VisibilityAudio = Pick<HTMLAudioElement, "paused" | "currentTime" | "pause" | "play">;

export function createTomokoVisibilityController(
  getAudio: () => VisibilityAudio | null,
  getActKey: () => string,
  canResume: () => boolean,
  setDucking: (ducked: boolean) => void,
): { onVisibilityChange: (visibility: DocumentVisibilityState) => void; reset: () => void } {
  let pausedTime: number | null = null;
  let pausedActKey: string | null = null;

  return {
    onVisibilityChange: (visibility) => {
      const audio = getAudio();
      if (visibility === "hidden") {
        if (audio && !audio.paused) {
          pausedTime = audio.currentTime;
          pausedActKey = getActKey();
          audio.pause();
          setDucking(false);
        }
        return;
      }
      if (pausedTime === null || pausedActKey !== getActKey() || !canResume() || !audio) return;
      audio.currentTime = pausedTime;
      pausedTime = null;
      pausedActKey = null;
      setDucking(true);
      void audio.play().catch(() => setDucking(false));
    },
    reset: () => {
      pausedTime = null;
      pausedActKey = null;
    },
  };
}

/**
 * Studio-audio-only observatory audio-guide hook (`./audio/voice/{locale}/{actId}.ogg`).
 * Deliberately omits browser SpeechSynthesis fallback so narration never degrades to robotic OS TTS.
 */
export function useTomokoSpeech({
  locale,
  text,
  enabled,
  actId,
  isGreeting,
}: TomokoSpeechOptions): TomokoSpeechResult {
  const [supported, setSupported] = useState(false);
  const [speechFailed, setSpeechFailed] = useState(false);
  const [active, setActive] = useState(false);
  const [bundledAvailable, setBundledAvailable] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const mountedRef = useRef(false);
  const visibilityControllerRef = useRef<ReturnType<typeof createTomokoVisibilityController> | null>(null);
  const bundledUrl = `./audio/voice/${locale}/${actId}.ogg`;

  const stop = useCallback(() => {
    tokenRef.current += 1;
    lastSpokenKeyRef.current = null;
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.onloadedmetadata = null;
      audio.pause();
      audio.currentTime = 0;
    }
    visibilityControllerRef.current?.reset();
    const owned = activeAudioStop === stop;
    if (owned) activeAudioStop = null;
    if (owned || audio) setGlobalVoiceDucking(false);
    if (mountedRef.current) {
      setActive(false);
      setCurrentTime(0);
    }
  }, []);

  const speakNow = useCallback(
    (overrideText?: string): boolean => {
      const content = (overrideText ?? text).trim();
      if (!content || (!isGreeting && overrideText === undefined)) {
        stop();
        return false;
      }
      if (typeof window === "undefined" || typeof window.Audio !== "function") {
        setSpeechFailed(true);
        return false;
      }
      if (activeAudioStop && activeAudioStop !== stop) activeAudioStop();
      stop();
      const token = ++tokenRef.current;
      let failed = false;
      const audio = new Audio(bundledUrl);
      audio.preload = "auto";
      audioRef.current = audio;
      activeAudioStop = stop;
      lastSpokenKeyRef.current = `${locale}:${actId}:${content}`;
      audio.onloadedmetadata = () => {
        if (tokenRef.current === token && mountedRef.current && Number.isFinite(audio.duration)) {
          setDuration(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        if (tokenRef.current === token && mountedRef.current) {
          setCurrentTime(audio.currentTime);
          if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
        }
      };
      audio.onended = () => {
        if (tokenRef.current !== token) return;
        audioRef.current = null;
        if (activeAudioStop === stop) activeAudioStop = null;
        setGlobalVoiceDucking(false);
        if (mountedRef.current) {
          setActive(false);
          setCurrentTime(0);
        }
      };
      audio.onerror = () => {
        if (failed || tokenRef.current !== token) return;
        failed = true;
        audioRef.current = null;
        lastSpokenKeyRef.current = null;
        if (activeAudioStop === stop) activeAudioStop = null;
        setGlobalVoiceDucking(false);
        if (mountedRef.current) {
          setBundledAvailable(false);
          setActive(false);
          setCurrentTime(0);
          setSpeechFailed(true);
        }
      };
      setBundledAvailable(true);
      setSpeechFailed(false);
      setCurrentTime(0);
      setActive(true);
      setGlobalVoiceDucking(true);
      void audio.play().catch(() => audio.onerror?.(new Event("error")));
      return true;
    },
    [actId, bundledUrl, isGreeting, locale, stop, text],
  );

  useEffect(() => {
    mountedRef.current = true;
    setSupported(typeof window !== "undefined" && typeof window.Audio === "function");
    return () => {
      mountedRef.current = false;
      stop();
    };
  }, [stop]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const controller = createTomokoVisibilityController(
      () => audioRef.current,
      () => `${locale}:${actId}`,
      () => enabled && isGreeting && !document.hidden,
      setGlobalVoiceDucking,
    );
    visibilityControllerRef.current = controller;
    const onVisibilityChange = () => controller.onVisibilityChange(document.visibilityState);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      controller.reset();
      if (visibilityControllerRef.current === controller) visibilityControllerRef.current = null;
    };
  }, [actId, enabled, isGreeting, locale]);

  useEffect(() => {
    if (!enabled || !isGreeting) {
      stop();
      return;
    }
    const key = `${locale}:${actId}:${text.trim()}`;
    if (lastSpokenKeyRef.current === key) return;
    if (typeof document !== "undefined" && document.hidden) {
      stop();
      return;
    }
    speakNow(text);
  }, [actId, enabled, isGreeting, locale, speakNow, stop, text]);

  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const status: TomokoSpeechResult["status"] = active
    ? "speaking"
    : !supported || speechFailed
      ? "no-voices"
      : "ready";
  return {
    supported,
    hasVoices: supported,
    bundledAvailable,
    active,
    currentTime,
    duration,
    progress,
    status,
    speakNow,
    stop,
  };
}
