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
    voiceOn: string;
    voiceOff: string;
    audioGuideLabel: string;
    silentNoteLabel: string;
    showAction: string;
  }
> = {
  ru: {
    name: "Томоко",
    subtitle: "Куратор обсерватории · 智子",
    openButton: "Томоко",
    closeButton: "Скрыть",
    controlsHeading: "Пульт",
    hintsHeading: "Заметки к сцене",
    voiceOn: "Пауза аудиогида",
    voiceOff: "Слушать аудиогид",
    audioGuideLabel: "Аудиогид",
    silentNoteLabel: "Заметка к сцене",
    showAction: "Показать",
  },
  en: {
    name: "Tomoko",
    subtitle: "Observatory Curator · 智子",
    openButton: "Tomoko",
    closeButton: "Hide",
    controlsHeading: "Controls",
    hintsHeading: "Scene notes",
    voiceOn: "Pause audio guide",
    voiceOff: "Play audio guide",
    audioGuideLabel: "Audio Guide",
    silentNoteLabel: "Scene note",
    showAction: "Show",
  },
  "zh-CN": {
    name: "智子",
    subtitle: "天文台导览 · 智子",
    openButton: "智子",
    closeButton: "收起",
    controlsHeading: "控制台",
    hintsHeading: "场景注记",
    voiceOn: "暂停语音导览",
    voiceOff: "播放语音导览",
    audioGuideLabel: "语音导览",
    silentNoteLabel: "场景注记",
    showAction: "演示",
  },
};
