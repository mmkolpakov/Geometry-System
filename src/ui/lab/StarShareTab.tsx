import { Check, Compass, Copy, Download, Search, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACT_META } from "../../content/actMeta";
import {
  serializeObservatoryQuery,
  useObservatoryStore,
  type Locale,
} from "../../state/observatoryStore";

const COPY: Record<
  Locale,
  {
    searchPlaceholder: string;
    flyTo: string;
    postcardHeading: string;
    postcardDesc: string;
    generatePng: string;
    copyLink: string;
    copied: string;
    noMatches: string;
  }
> = {
  ru: {
    searchPlaceholder: "Поиск звезды (Проксима, Сириус, 187J3X1, класс G2V)...",
    flyTo: "Навести в 3D",
    postcardHeading: "Открытка-снимок и прямая ссылка",
    postcardDesc: "Создайте PNG-открытку 1200×630 с текущим 3D-кадром, параметрами сцены и ссылкой для соцсетей или презентации.",
    generatePng: "Скачать PNG-открытку",
    copyLink: "Скопировать ссылку",
    copied: "Ссылка скопирована",
    noMatches: "Звёзды по запросу не найдены.",
  },
  en: {
    searchPlaceholder: "Search star (Proxima, Sirius, 187J3X1, G2V)...",
    flyTo: "Focus in 3D",
    postcardHeading: "Shareable Postcard & Deep Link",
    postcardDesc: "Render a 1200×630 PNG postcard combining the live 3D viewport, physical telemetry, and deep-link URL.",
    generatePng: "Download PNG postcard",
    copyLink: "Copy deep link",
    copied: "Link copied",
    noMatches: "No matching stars found.",
  },
  "zh-CN": {
    searchPlaceholder: "搜索恒星（比邻星、天狼星、187J3X1、G2V）...",
    flyTo: "在 3D 中定位",
    postcardHeading: "分享明信片与直达链接",
    postcardDesc: "生成 1200×630 PNG 明信片，合成当前 3D 画面、物理参数与直达链接。",
    generatePng: "下载 PNG 明信片",
    copyLink: "复制直达链接",
    copied: "链接已复制",
    noMatches: "未找到匹配的恒星。",
  },
};

export function StarShareTab({
  onCaptureWallpaper,
}: {
  onCaptureWallpaper?: (() => Promise<Blob | null>) | undefined;
}) {
  const { locale, act, landmarks, selectedLandmarkId, patch, closeModal } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        act: s.act,
        landmarks: s.landmarks,
        selectedLandmarkId: s.selectedLandmarkId,
        patch: s.patch,
        closeModal: s.closeModal,
      })),
    );
  const copy = COPY[locale];
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [renderingCard, setRenderingCard] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return landmarks.slice(0, 12);
    return landmarks
      .filter(
        (lm) =>
          lm.name[locale].toLowerCase().includes(q) ||
          lm.name.en.toLowerCase().includes(q) ||
          lm.id.toLowerCase().includes(q) ||
          lm.spectral.toLowerCase().includes(q),
      )
      .slice(0, 16);
  }, [landmarks, locale, query]);

  const buildDeepLink = () => {
    const q = serializeObservatoryQuery(useObservatoryStore.getState());
    const base = `${window.location.origin}${window.location.pathname}`;
    return q ? `${base}?${q}` : base;
  };

  const handleCopyLink = async () => {
    const url = buildDeepLink();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleDownloadPostcard = async () => {
    if (renderingCard) return;
    setRenderingCard(true);
    try {
      const card = document.createElement("canvas");
      card.width = 1200;
      card.height = 630;
      const ctx = card.getContext("2d");
      if (!ctx) return;
      const theme = getComputedStyle(document.documentElement);
      const canvas = theme.getPropertyValue("--color-canvas");
      ctx.fillStyle = canvas;
      ctx.fillRect(0, 0, 1200, 630);

      // Prefer full-res wallpaper capture if provided, else live WebGL canvas
      let imgSource: CanvasImageSource | null = null;
      let tmpUrl: string | null = null;
      if (onCaptureWallpaper) {
        const blob = await onCaptureWallpaper();
        if (blob) {
          tmpUrl = URL.createObjectURL(blob);
          const img = new Image();
          await new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = tmpUrl!;
          });
          if (img.naturalWidth > 0) imgSource = img;
        }
      }
      if (!imgSource) {
        imgSource = document.querySelector("canvas");
      }
      if (imgSource) {
        const sw = "naturalWidth" in imgSource ? imgSource.naturalWidth : (imgSource as HTMLCanvasElement).width;
        const sh = "naturalHeight" in imgSource ? imgSource.naturalHeight : (imgSource as HTMLCanvasElement).height;
        const srcR = sw / Math.max(1, sh);
        const dstR = 1200 / 630;
        let sx = 0, sy = 0, cw = sw, ch = sh;
        if (srcR > dstR) {
          cw = sh * dstR;
          sx = (sw - cw) * 0.5;
        } else {
          ch = sw / dstR;
          sy = (sh - ch) * 0.5;
        }
        ctx.drawImage(imgSource, sx, sy, cw, ch, 0, 0, 1200, 630);
      }
      if (tmpUrl) URL.revokeObjectURL(tmpUrl);

      // Crisp cinema overlay footer
      const grad = ctx.createLinearGradient(0, 440, 0, 630);
      grad.addColorStop(0, "transparent");
      grad.addColorStop(1, `color-mix(in oklab, ${canvas} 92%, transparent)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 440, 1200, 190);

      const actMeta = OBSERVATORY_ACT_META.find((a) => a.id === act);
      const selStar = landmarks.find((l) => l.id === selectedLandmarkId);
      ctx.fillStyle = theme.getPropertyValue("--color-amber-bright");
      ctx.font = "600 18px system-ui, sans-serif";
      ctx.fillText("EPHEMERIS · THREE-BODY ASTROPHYSICS OBSERVATORY", 40, 518);
      ctx.fillStyle = theme.getPropertyValue("--color-ink-primary");
      ctx.font = "700 32px system-ui, sans-serif";
      ctx.fillText(actMeta?.title[locale] ?? act, 40, 560);
      ctx.fillStyle = theme.getPropertyValue("--color-cyan-bright");
      ctx.font = "500 17px ui-monospace, monospace";
      const sub =
        act === "dark-forest" && selStar
          ? `${selStar.name[locale]} · ${selStar.distLy.toFixed(2)} ly · ${selStar.spectral} · ${selStar.tempK} K (Gaia DR3)`
          : buildDeepLink().slice(0, 88);
      ctx.fillText(sub, 40, 594);

      const blob = await new Promise<Blob | null>((resolve) =>
        card.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ephemeris-${act}-postcard.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setRenderingCard(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={copy.searchPlaceholder}
          data-testid="star-finder-input"
          className="w-full rounded-xl border border-white/15 bg-slate-950/70 py-2 pr-3 pl-9 text-xs text-ink-primary placeholder:text-ink-muted focus:border-amber/60 focus:outline-none"
        />
      </div>

      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <p className="py-4 text-center text-xs text-ink-muted">{copy.noMatches}</p>
        ) : (
          filtered.map((lm) => (
            <div
              key={lm.id}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                selectedLandmarkId === lm.id
                  ? "border-amber/50 bg-amber/10"
                  : "border-white/10 bg-white/4"
              }`}
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-ink-primary">{lm.name[locale]}</div>
                <div className="font-mono-tabular text-micro text-ink-muted">
                  {lm.distLy.toFixed(2)} ly · {lm.spectral} · {lm.tempK} K · RA {lm.ra.toFixed(1)}°
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  patch({ act: "dark-forest", selectedLandmarkId: lm.id });
                  closeModal();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber/40 bg-amber/15 px-2.5 py-1 text-micro font-medium text-amber-bright transition hover:bg-amber/25"
              >
                <Compass size={12} />
                <span>{copy.flyTo}</span>
              </button>
            </div>
          ))
        )}
      </div>

      <div className="space-y-2 rounded-xl border border-amber/25 bg-amber/6 p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-bright">
          <Sparkles size={13} />
          <span>{copy.postcardHeading}</span>
        </div>
        <p className="text-micro leading-relaxed text-ink-secondary">{copy.postcardDesc}</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            data-testid="postcard-download-button"
            disabled={renderingCard}
            onClick={() => void handleDownloadPostcard()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber/55 bg-amber/20 px-3 py-1.5 text-xs font-semibold text-amber-bright transition hover:bg-amber/30 disabled:opacity-50"
          >
            <Download size={13} />
            <span>{copy.generatePng}</span>
          </button>
          <button
            type="button"
            data-testid="copy-deeplink-button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-ink-primary transition hover:border-amber/50 hover:text-white"
          >
            {copied ? <Check size={13} className="text-ok" /> : <Copy size={13} />}
            <span>{copied ? copy.copied : copy.copyLink}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
