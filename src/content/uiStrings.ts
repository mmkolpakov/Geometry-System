import type { Locale } from "../state/observatoryStore";
import { EN_STRINGS } from "./locales/en";
import { RU_STRINGS } from "./locales/ru";
import type { UIStringsSchema } from "./locales/schema";
import { ZH_CN_STRINGS } from "./locales/zhCN";


export const UI_STRINGS: Record<Locale, UIStringsSchema> = {
  ru: RU_STRINGS,
  en: EN_STRINGS,
  "zh-CN": ZH_CN_STRINGS,
};
