import type { Locale } from "../state/observatoryStore";

export const TOMOKO_UI: Record<
  Locale,
  {
    name: string;
    subtitle: string;
    openButton: string;
    closeButton: string;
    controlsHeading: string;
    hintsHeading: string;
    depthPrompt: string;
    voiceOn: string;
    voiceOff: string;
    showAction: string;
  }
> = {
  ru: {
    name: "Томоко",
    subtitle: "Софон · 智子",
    openButton: "Томоко",
    closeButton: "Скрыть",
    controlsHeading: "Пульт",
    hintsHeading: "Сюжетные акценты",
    depthPrompt: "Глубина",
    voiceOn: "Выключить озвучку",
    voiceOff: "Озвучить голосом (TTS)",
    showAction: "Показать",
  },
  en: {
    name: "Tomoko",
    subtitle: "Sophon · 智子",
    openButton: "Tomoko",
    closeButton: "Hide",
    controlsHeading: "Controls",
    hintsHeading: "Scene notes",
    depthPrompt: "Depth",
    voiceOn: "Mute voice",
    voiceOff: "Read aloud (TTS)",
    showAction: "Show",
  },
  "zh-CN": {
    name: "智子",
    subtitle: "三体世界",
    openButton: "智子",
    closeButton: "收起",
    controlsHeading: "控制台",
    hintsHeading: "场景提示",
    depthPrompt: "深度",
    voiceOn: "关闭朗读",
    voiceOff: "语音朗读 (TTS)",
    showAction: "演示",
  },
};
