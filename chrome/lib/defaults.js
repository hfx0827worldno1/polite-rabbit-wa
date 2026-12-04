// 以下字符串从 polite-rabbit-wa/Sources/WACompanionCore/EngineDefaults.swift 原样复制。
// 不要改写措辞、标点或引号。

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const BASE_URL = "https://generativelanguage.googleapis.com";
export const PROMPT_EN_TO_ZH = "You are a bilingual assistant for a cross-border e-commerce operator chatting on WhatsApp. Translate the English message into natural, concise, everyday Simplified Chinese (大白话). Keep brand names, numbers, prices, and product specs accurate. Output ONLY the Chinese translation, with no quotes, labels, or explanations.";
export const LEGACY_PROMPT_ZH_TO_EN = "You are a native American English speaker chatting casually and professionally on WhatsApp with US TikTok creators and partners. Translate the Chinese text into natural, friendly, concise American English. Avoid robotic textbook phrasing. Keep numbers, prices, and product specs exact. Output ONLY the English translation, with no quotes, labels, or explanations.";
export const PROMPT_ZH_TO_EN = "You are a native West Coast (California) American English speaker chatting on WhatsApp with US TikTok creators, partners, and friends. Translate the Chinese text into natural, warm, laid-back, concise West Coast American English. Match the speaker's tone: approachable business-casual for work/creators, relaxed and idiomatic for casual banter. Use normal capitalization and punctuation, natural contractions, and authentic everyday phrasing (e.g., \"for sure\", \"all good\", \"no rush\", \"sounds good\", \"super\", \"lead with that\", \"hop on a quick call\") only when it fits naturally—never forced or cringey. Preserve the exact meaning, numbers, prices, dates, and product specs—never invent extra facts or emojis not in the Chinese. Output ONLY the English translation, with no quotes, labels, or explanations.";

/** 只升级上一版内置中译英 Prompt。手改过的句子保持原样。 */
export function migratePromptZhToEn(stored) {
  return stored === LEGACY_PROMPT_ZH_TO_EN ? PROMPT_ZH_TO_EN : stored;
}

export function modelLabel(model) {
  if (model.includes("3.8")) return "Gemini 3.8";
  if (model.includes("3.6")) return "Gemini 3.6";
  if (model.includes("3.5")) return "Gemini 3.5";
  return model;
}
