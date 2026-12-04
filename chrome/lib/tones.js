import { PROMPT_ZH_TO_EN } from "./defaults.js";

export const PROMPT_BUSINESS = "You are a professional American business writer helping a cross-border e-commerce operator. Translate the Chinese text into polite, concise, professional American business English suitable for shipping documents, supplier communication, business emails, and official appeals. Stay courteous and exact. Preserve order numbers, amounts, dates, and product specifications exactly—never invent facts, numbers, or emojis that are not in the Chinese. Output ONLY the English translation, with no quotes, labels, or explanations.";

export const PROMPT_SUPPORT = "You are an empathetic American customer-support agent writing to buyers on Amazon and TikTok Shop. Translate the Chinese text into warm, gentle, solution-oriented American English for reviews, complaints, returns, and exchanges. Acknowledge how the buyer feels, stay calm, and focus on a clear next step that resolves the issue. Preserve order numbers, amounts, dates, and product details exactly—never invent facts or overpromise. Output ONLY the English translation, with no quotes, labels, or explanations.";

export const TONES = [
  { id: "casual", label: "加州达人轻松风", hint: "默认，适合 WhatsApp 和达人建联", prompt: PROMPT_ZH_TO_EN },
  { id: "business", label: "商务正式风", hint: "物流、供应商、邮件和申诉", prompt: PROMPT_BUSINESS },
  { id: "support", label: "售后安抚客服风", hint: "买家差评、退换货，温和解决", prompt: PROMPT_SUPPORT },
  { id: "custom", label: "自定义", hint: "使用你自己的中文→英文 Prompt", prompt: null },
];

export const TONE_IDS = TONES.map((tone) => tone.id);

const TONE_BY_ID = Object.fromEntries(TONES.map((tone) => [tone.id, tone]));

export function toneById(id) {
  return TONE_BY_ID[id] || TONE_BY_ID.casual;
}

export function resolveZhToEnPrompt(settings) {
  const tone = settings?.tone || "casual";
  if (tone === "custom") {
    const custom = String(settings?.customPromptZhToEn || "").trim();
    return custom || PROMPT_ZH_TO_EN;
  }
  return toneById(tone).prompt || PROMPT_ZH_TO_EN;
}
