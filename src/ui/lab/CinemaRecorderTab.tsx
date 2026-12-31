import { Download, Film, Square, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACT_META } from "../../content/actMeta";
import { useObservatoryStore, type Locale } from "../../state/observatoryStore";

type AspectPreset = "16:9" | "9:16";

const COPY: Record<
  Locale,
  {
    intro: string;
    aspect: string;
    captions: string;
    start: string;
    stop: string;
    download: string;
    unsupported: string;
    recording: string;
    ready: string;
  }
> = {
  ru: {
    intro: "Запишите живой 3D-клип прямо с WebGL-холста в WebM (16:9 для YouTube/лекций или 9:16 для Shorts/Telegram).",
    aspect: "Формат кадра",
    captions: "Подпись главы и логотип в кадре",
    start: "Начать запись",
    stop: "Остановить",
    download: "Скачать клип",
    unsupported: "Этот браузер не поддерживает MediaRecorder для WebM-захвата.",
    recording: "Идёт запись",
    ready: "Клип готов к сохранению",
  },
  en: {
    intro: "Capture a live 3D clip directly from the WebGL canvas as WebM (16:9 for lectures/YouTube or 9:16 for Shorts/Reels).",
    aspect: "Frame aspect",
    captions: "Burn chapter caption & watermark",
    start: "Start recording",
    stop: "Stop",
    download: "Download clip",
    unsupported: "MediaRecorder WebM capture is not supported in this browser.",
    recording: "Recording",
    ready: "Clip ready to save",
  },
  "zh-CN": {
    intro: "直接从 WebGL 画布录制 3D 视频（16:9 讲座/横屏或 9:16 短视频），导出为 WebM。",
    aspect: "画面比例",
    captions: "叠加章节字幕与水印",
    start: "开始录制",
    stop: "停止录制",
    download: "下载视频",
    unsupported: "当前浏览器不支持 MediaRecorder WebM 录制。",
    recording: "录制中",
    ready: "视频已就绪",
  },
};

function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
    "video/mp4",
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(m)) {
      return m;
    }
  }
  return null;
}

export function CinemaRecorderTab() {
  const { locale, act } = useObservatoryStore(
    useShallow((s) => ({ locale: s.locale, act: s.act })),
  );
  const copy = COPY[locale];
  const [aspect, setAspect] = useState<AspectPreset>("16:9");
  const [burnCaption, setBurnCaption] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number>(0);
  const timerRef = useRef<number>(0);
  const chunksRef = useRef<BlobPart[]>([]);

  const cleanup = () => {
    window.cancelAnimationFrame(rafRef.current);
    window.clearInterval(timerRef.current);
  };

  useEffect(() => {
    return () => {
      cleanup();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (clipUrl) URL.revokeObjectURL(clipUrl);
    };
  }, [clipUrl]);

  const startRecording = () => {
    setErrorMsg(null);
    const mime = pickRecorderMime();
    if (!mime) {
      setErrorMsg(copy.unsupported);
      return;
    }
    const srcCanvas = document.querySelector("canvas");
    if (!srcCanvas) {
      setErrorMsg("3D WebGL canvas not found.");
      return;
    }

    const outW = aspect === "16:9" ? 1280 : 720;
    const outH = aspect === "16:9" ? 720 : 1280;
    const comp = document.createElement("canvas");
    comp.width = outW;
    comp.height = outH;
    const ctx = comp.getContext("2d");
    if (!ctx) return;

    const actTitle = OBSERVATORY_ACT_META.find((a) => a.id === act)?.title[locale] ?? act;

    const theme = getComputedStyle(document.documentElement);
    const canvas = theme.getPropertyValue("--color-canvas");
    const brass = theme.getPropertyValue("--color-amber-bright");
    const ink = theme.getPropertyValue("--color-ink-body");
    const grad = ctx.createLinearGradient(0, outH - 110, 0, outH);
    grad.addColorStop(0, "transparent");
    grad.addColorStop(1, `color-mix(in oklab, ${canvas} 82%, transparent)`);

    const drawFrame = () => {
      const sw = srcCanvas.width || 1280;
      const sh = srcCanvas.height || 720;
      const srcRatio = sw / Math.max(1, sh);
      const dstRatio = outW / outH;
      let sx = 0, sy = 0, cw = sw, ch = sh;
      if (srcRatio > dstRatio) {
        cw = sh * dstRatio;
        sx = (sw - cw) * 0.5;
      } else {
        ch = sw / dstRatio;
        sy = (sh - ch) * 0.5;
      }
      ctx.fillStyle = canvas;
      ctx.fillRect(0, 0, outW, outH);
      try {
        ctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, outW, outH);
      } catch {
        // ignore transient draw race
      }
      if (burnCaption) {
        ctx.fillStyle = grad;
        ctx.fillRect(0, outH - 110, outW, 110);
        ctx.fillStyle = brass;
        ctx.font = "600 18px system-ui, sans-serif";
        ctx.fillText("EPHEMERIS OBSERVATORY", 28, outH - 56);
        ctx.fillStyle = ink;
        ctx.font = "500 22px system-ui, sans-serif";
        ctx.fillText(actTitle.slice(0, 56), 28, outH - 26);
      }
      rafRef.current = window.requestAnimationFrame(drawFrame);
    };
    drawFrame();

    try {
      const stream = comp.captureStream(30);
      chunksRef.current = [];
      const rec = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 4_500_000,
      });
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        cleanup();
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mime });
        if (clipUrl) URL.revokeObjectURL(clipUrl);
        setClipUrl(URL.createObjectURL(blob));
        setIsRecording(false);
      };
      rec.start(500);
      recorderRef.current = rec;
      setElapsedSec(0);
      setIsRecording(true);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const sec = Math.floor((Date.now() - startedAt) / 1000);
        setElapsedSec(sec);
        if (sec >= 30 && recorderRef.current?.state === "recording") {
          recorderRef.current.requestData();
          recorderRef.current.stop();
        }
      }, 250);
    } catch (err) {
      cleanup();
      setErrorMsg(err instanceof Error ? err.message : copy.unsupported);
    }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state === "recording") {
      try {
        rec.requestData();
      } catch {
        // optional
      }
      rec.stop();
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-ink-secondary">{copy.intro}</p>

      <div className="grid grid-cols-2 gap-2">
        {(["16:9", "9:16"] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={isRecording}
            onClick={() => setAspect(preset)}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
              aspect === preset
                ? "border-amber/70 bg-amber/15 text-amber-bright"
                : "border-white/10 bg-white/4 text-ink-secondary hover:border-white/25 hover:text-white"
            }`}
          >
            <Film size={14} />
            <span>{preset === "16:9" ? "16:9 · 1280×720" : "9:16 · 720×1280"}</span>
          </button>
        ))}
      </div>

      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/4 px-3 py-2 text-xs text-ink-primary">
        <input
          type="checkbox"
          checked={burnCaption}
          disabled={isRecording}
          onChange={(e) => setBurnCaption(e.target.checked)}
          className="accent-amber"
        />
        <span>{copy.captions}</span>
      </label>

      {errorMsg && (
        <div className="rounded-xl border border-danger/45 bg-danger/10 px-3 py-2 text-xs text-danger">
          {errorMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!isRecording ? (
          <button
            type="button"
            data-testid="recorder-start-button"
            onClick={startRecording}
            className="inline-flex items-center gap-2 rounded-xl border border-amber/60 bg-amber/20 px-4 py-2 text-xs font-semibold text-amber-bright transition hover:bg-amber/30"
          >
            <Video size={14} />
            <span>{copy.start}</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="recorder-stop-button"
            onClick={stopRecording}
            className="inline-flex items-center gap-2 rounded-xl border border-danger/60 bg-danger/20 px-4 py-2 text-xs font-semibold text-danger transition hover:bg-danger/30"
          >
            <Square size={14} />
            <span>
              {copy.stop} ({elapsedSec}s / 30s)
            </span>
          </button>
        )}

        {clipUrl && !isRecording && (
          <a
            href={clipUrl}
            download={`ephemeris-${act}-${aspect.replace(":", "x")}.webm`}
            className="inline-flex items-center gap-2 rounded-xl border border-amber/50 bg-amber/15 px-4 py-2 text-xs font-semibold text-amber-bright transition hover:bg-amber/25"
          >
            <Download size={14} />
            <span>{copy.download}</span>
          </a>
        )}
      </div>

      {isRecording && (
        <div className="flex items-center gap-2 text-xs text-amber-bright">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />
          <span>
            {copy.recording} · {aspect} · {elapsedSec}s
          </span>
        </div>
      )}
      {clipUrl && !isRecording && (
        <p className="text-xs text-ok">{copy.ready}</p>
      )}
    </div>
  );
}
