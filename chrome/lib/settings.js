import {
  BASE_URL,
  DEFAULT_MODEL,
  PROMPT_EN_TO_ZH,
  PROMPT_ZH_TO_EN,
  migratePromptZhToEn,
} from "./defaults.js";
import { PROMPT_BUSINESS, PROMPT_SUPPORT, TONE_IDS, resolveZhToEnPrompt } from "./tones.js";

export const PUBLIC_SETTING_KEYS = [
  "model",
  "baseURL",
  "tone",
  "customPromptZhToEn",
  "promptEnToZh",
  "promptZhToEn",
  "selectionEnabled",
  "selectionMode",
  "hotkeyAltEnter",
  "hotkeySmartTab",
  "whatsappEnhance",
];

function inferTone(raw) {
  const storedCustom = typeof raw.customPromptZhToEn === "string" ? migratePromptZhToEn(raw.customPromptZhToEn) : "";
  if (TONE_IDS.includes(raw.tone)) return { tone: raw.tone, customPromptZhToEn: storedCustom };
  let customPromptZhToEn = storedCustom;
  if (typeof raw.promptZhToEn === "string" && raw.promptZhToEn.trim()) {
    const migrated = migratePromptZhToEn(raw.promptZhToEn);
    if (migrated === PROMPT_ZH_TO_EN) return { tone: "casual", customPromptZhToEn };
    if (migrated === PROMPT_BUSINESS) return { tone: "business", customPromptZhToEn };
    if (migrated === PROMPT_SUPPORT) return { tone: "support", customPromptZhToEn };
    return { tone: "custom", customPromptZhToEn: customPromptZhToEn || migrated };
  }
  return { tone: "casual", customPromptZhToEn };
}

export function normalizeSettings(raw = {}) {
  const inferred = inferTone(raw);
  return {
    apiKey: typeof raw.apiKey === "string" ? raw.apiKey : "",
    model: typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : DEFAULT_MODEL,
    baseURL: typeof raw.baseURL === "string" && raw.baseURL.trim() ? raw.baseURL.trim() : BASE_URL,
    tone: inferred.tone,
    customPromptZhToEn: migratePromptZhToEn(inferred.customPromptZhToEn || ""),
    promptEnToZh: typeof raw.promptEnToZh === "string" && raw.promptEnToZh.trim() ? raw.promptEnToZh : PROMPT_EN_TO_ZH,
    selectionEnabled: raw.selectionEnabled !== false,
    selectionMode: raw.selectionMode === "instant" ? "instant" : "icon",
    hotkeyAltEnter: raw.hotkeyAltEnter !== false,
    hotkeySmartTab: raw.hotkeySmartTab === true,
    whatsappEnhance: raw.whatsappEnhance !== false,
  };
}

export function resolveEnToZhPrompt(settings) {
  const custom = String(settings?.promptEnToZh || "").trim();
  return custom || PROMPT_EN_TO_ZH;
}

export function promptFor(settings, direction) {
  return direction === "zh-en" ? resolveZhToEnPrompt(settings) : resolveEnToZhPrompt(settings);
}

export function withTone(settings, tone) {
  return { ...settings, tone: TONE_IDS.includes(tone) ? tone : "casual" };
}

/** 单次请求可换语气。只影响这次的 prompt 和缓存键，不写回全局设置。 */
export function settingsForRequest(settings, tone) {
  if (tone !== "casual" && tone !== "business" && tone !== "support") return settings;
  if (tone === settings?.tone) return settings;
  return withTone(settings, tone);
}

export function withCustomZhPrompt(settings, prompt) {
  return { ...settings, tone: "custom", customPromptZhToEn: prompt };
}

export function serializeSettings(settings) {
  const normalized = normalizeSettings(settings);
  return {
    apiKey: normalized.apiKey,
    model: normalized.model,
    baseURL: normalized.baseURL,
    tone: normalized.tone,
    customPromptZhToEn: normalized.customPromptZhToEn,
    promptEnToZh: normalized.promptEnToZh,
    selectionEnabled: normalized.selectionEnabled,
    selectionMode: normalized.selectionMode,
    hotkeyAltEnter: normalized.hotkeyAltEnter,
    hotkeySmartTab: normalized.hotkeySmartTab,
    whatsappEnhance: normalized.whatsappEnhance,
  };
}
