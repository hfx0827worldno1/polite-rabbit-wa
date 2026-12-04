/* 礼貌兔兔内容脚本。由 scripts/build-content.mjs 生成，请勿手改。 */
(() => {
"use strict";
const SKIP_HEADS = [
  "照片", "视频", "语音消息", "语音,", "语音，", "贴纸", "动图", "文档",
  "联系人", "位置", "正在等待此消息", "端到端加密", "这条消息已删除", "你已删除",
  "Photo", "Video", "Voice message", "Sticker", "GIF", "Waiting for this message",
  "end-to-end encrypted", "This message was deleted",
];

function stripBidi(text) {
  let out = "";
  for (const character of String(text || "")) {
    const code = character.codePointAt(0);
    if (code >= 0x200e && code <= 0x200f) continue;
    if (code >= 0x202a && code <= 0x202e) continue;
    if (code >= 0x2066 && code <= 0x2069) continue;
    out += character;
  }
  return out;
}

function hanziCount(text) {
  let count = 0;
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code >= 0x4e00 && code <= 0x9fff) count += 1;
  }
  return count;
}

function englishWordCount(text) {
  const matches = text.match(/[A-Za-z]+/g);
  return matches ? matches.length : 0;
}

function hasSkipPrefix(text) {
  const lower = text.toLowerCase();
  return SKIP_HEADS.some((head) => text.startsWith(head) || lower.startsWith(head.toLowerCase()));
}

function isOnlyURLs(text) {
  const parts = text.split(/[\s,，]+/).filter(Boolean);
  if (!parts.length) return false;
  return parts.every((part) => {
    const value = part.replace(/^[\p{P}]+|[\p{P}]+$/gu, "").toLowerCase();
    return value.startsWith("http://") || value.startsWith("https://") || value.startsWith("www.");
  });
}

function isPureEmojiOrSymbols(text) {
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code >= 0x4e00 && code <= 0x9fff) return false;
    if (/[\p{L}\p{Nd}]/u.test(character)) return false;
  }
  return true;
}

function isMostlyDigits(text) {
  const scalars = Array.from(text);
  if (!scalars.length) return false;
  let digits = 0;
  let letters = 0;
  for (const character of scalars) {
    const code = character.codePointAt(0);
    if (/\p{Nd}/u.test(character)) digits += 1;
    if (/\p{L}/u.test(character) || (code >= 0x4e00 && code <= 0x9fff)) letters += 1;
  }
  if (letters > 0 && englishWordCount(text) >= 2) return false;
  return digits > 0 && digits / scalars.length > 0.5 && englishWordCount(text) < 2;
}

/** 对方气泡里值得翻成大白话的英文。媒体、纯中文、链接和数字跳过。 */
function shouldTranslateIncoming(raw) {
  const text = stripBidi(raw).trim();
  if (!text) return false;
  if (hasSkipPrefix(text)) return false;
  if (isOnlyURLs(text)) return false;
  if (isPureEmojiOrSymbols(text)) return false;
  if (isMostlyDigits(text)) return false;
  const words = englishWordCount(text);
  if (words === 0) return false;
  const measurable = Array.from(text).filter((character) => !/\s/u.test(character)).length;
  const ratio = hanziCount(text) / Math.max(measurable, 1);
  if (ratio > 0.5 && words < 2) return false;
  return true;
}

/** 与 HotkeyPolicy.containsHan 相同：只认基本汉字区。 */
function containsHan(text) {
  for (const character of String(text || "")) {
    const code = character.codePointAt(0);
    if (code >= 0x4e00 && code <= 0x9fff) return true;
  }
  return false;
}

function shouldTriggerOnTab(text) {
  return containsHan(text);
}

/** 纯英文默认不动，除非用户明确要求润色。 */
function shouldRewriteComposer(text, polishEnglish = false) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return false;
  if (!containsHan(trimmed) && !polishEnglish) return false;
  return true;
}

function directionForText(text) {
  return containsHan(text) ? "zh-en" : "en-zh";
}

const overlayCSS = `
:host { all: initial; }
.panel { position: fixed; z-index: 2147483647; top: 0; left: 0; width: 0; height: 0; }
.card, .launcher { pointer-events: auto; font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #1b2430; }
.launcher {
  position: fixed; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 12px;
  background: #fff; box-shadow: 0 8px 24px rgba(16, 24, 40, .18); cursor: pointer;
}
.launcher img { width: 34px; height: 34px; border-radius: 12px; display: block; }
.card {
  position: fixed; width: min(320px, calc(100vw - 16px)); padding: 10px 12px 8px;
  border-radius: 14px; background: #fff; border: 1px solid #d7ebdf;
  box-shadow: 0 12px 32px rgba(16, 60, 36, .16);
}
.bar, .row { display: flex; align-items: flex-start; gap: 6px; }
.bar { align-items: center; margin-bottom: 6px; }
.title { font-size: 12px; font-weight: 700; color: #0c7a40; flex: 1; }
.body, .source { margin: 0; font-size: 14px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
.source { color: #5d6b76; font-size: 12px; }
.row + .row { margin-top: 6px; }
.tools { display: flex; gap: 4px; flex: none; }
button.text, button.icon, button.close {
  border: 0; background: #e8f8ee; color: #0c7a40; border-radius: 8px; cursor: pointer;
  font: inherit; font-size: 12px;
}
button.text { padding: 4px 8px; }
button.icon, button.close {
  width: 28px; height: 28px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
}
button.icon.is-on { background: #12a15a; color: #fff; }
button.icon svg { width: 16px; height: 16px; display: block; }
button.tone[aria-pressed="true"] { background: #12a15a; color: #fff; }
.tones { display: flex; gap: 4px; margin-top: 8px; }
.capsule {
  position: fixed; padding: 6px 12px; border-radius: 999px; background: #14532d; color: #fff;
  font-size: 12px; line-height: 1.4; pointer-events: none; box-shadow: 0 6px 16px rgba(16, 60, 36, .18);
  opacity: 1; transition: opacity .28s ease;
}
.capsule.out { opacity: 0; }
.hint, .pr-hint { margin: 6px 0 0; font-size: 12px; color: #9f3b32; }
.loading { color: #5d6b76; }
`;

// 以下字符串从 polite-rabbit-wa/Sources/WACompanionCore/EngineDefaults.swift 原样复制。
// 不要改写措辞、标点或引号。

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const BASE_URL = "https://generativelanguage.googleapis.com";
const PROMPT_EN_TO_ZH = "You are a bilingual assistant for a cross-border e-commerce operator chatting on WhatsApp. Translate the English message into natural, concise, everyday Simplified Chinese (大白话). Keep brand names, numbers, prices, and product specs accurate. Output ONLY the Chinese translation, with no quotes, labels, or explanations.";
const LEGACY_PROMPT_ZH_TO_EN = "You are a native American English speaker chatting casually and professionally on WhatsApp with US TikTok creators and partners. Translate the Chinese text into natural, friendly, concise American English. Avoid robotic textbook phrasing. Keep numbers, prices, and product specs exact. Output ONLY the English translation, with no quotes, labels, or explanations.";
const PROMPT_ZH_TO_EN = "You are a native West Coast (California) American English speaker chatting on WhatsApp with US TikTok creators, partners, and friends. Translate the Chinese text into natural, warm, laid-back, concise West Coast American English. Match the speaker's tone: approachable business-casual for work/creators, relaxed and idiomatic for casual banter. Use normal capitalization and punctuation, natural contractions, and authentic everyday phrasing (e.g., \"for sure\", \"all good\", \"no rush\", \"sounds good\", \"super\", \"lead with that\", \"hop on a quick call\") only when it fits naturally—never forced or cringey. Preserve the exact meaning, numbers, prices, dates, and product specs—never invent extra facts or emojis not in the Chinese. Output ONLY the English translation, with no quotes, labels, or explanations.";

/** 只升级上一版内置中译英 Prompt。手改过的句子保持原样。 */
function migratePromptZhToEn(stored) {
  return stored === LEGACY_PROMPT_ZH_TO_EN ? PROMPT_ZH_TO_EN : stored;
}

function modelLabel(model) {
  if (model.includes("3.8")) return "Gemini 3.8";
  if (model.includes("3.6")) return "Gemini 3.6";
  if (model.includes("3.5")) return "Gemini 3.5";
  return model;
}

const PROMPT_BUSINESS = "You are a professional American business writer helping a cross-border e-commerce operator. Translate the Chinese text into polite, concise, professional American business English suitable for shipping documents, supplier communication, business emails, and official appeals. Stay courteous and exact. Preserve order numbers, amounts, dates, and product specifications exactly—never invent facts, numbers, or emojis that are not in the Chinese. Output ONLY the English translation, with no quotes, labels, or explanations.";

const PROMPT_SUPPORT = "You are an empathetic American customer-support agent writing to buyers on Amazon and TikTok Shop. Translate the Chinese text into warm, gentle, solution-oriented American English for reviews, complaints, returns, and exchanges. Acknowledge how the buyer feels, stay calm, and focus on a clear next step that resolves the issue. Preserve order numbers, amounts, dates, and product details exactly—never invent facts or overpromise. Output ONLY the English translation, with no quotes, labels, or explanations.";

const TONES = [
  { id: "casual", label: "加州达人轻松风", hint: "默认，适合 WhatsApp 和达人建联", prompt: PROMPT_ZH_TO_EN },
  { id: "business", label: "商务正式风", hint: "物流、供应商、邮件和申诉", prompt: PROMPT_BUSINESS },
  { id: "support", label: "售后安抚客服风", hint: "买家差评、退换货，温和解决", prompt: PROMPT_SUPPORT },
  { id: "custom", label: "自定义", hint: "使用你自己的中文→英文 Prompt", prompt: null },
];

const TONE_IDS = TONES.map((tone) => tone.id);

const TONE_BY_ID = Object.fromEntries(TONES.map((tone) => [tone.id, tone]));

function toneById(id) {
  return TONE_BY_ID[id] || TONE_BY_ID.casual;
}

function resolveZhToEnPrompt(settings) {
  const tone = settings?.tone || "casual";
  if (tone === "custom") {
    const custom = String(settings?.customPromptZhToEn || "").trim();
    return custom || PROMPT_ZH_TO_EN;
  }
  return toneById(tone).prompt || PROMPT_ZH_TO_EN;
}

const PUBLIC_SETTING_KEYS = [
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

function normalizeSettings(raw = {}) {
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

function resolveEnToZhPrompt(settings) {
  const custom = String(settings?.promptEnToZh || "").trim();
  return custom || PROMPT_EN_TO_ZH;
}

function promptFor(settings, direction) {
  return direction === "zh-en" ? resolveZhToEnPrompt(settings) : resolveEnToZhPrompt(settings);
}

function withTone(settings, tone) {
  return { ...settings, tone: TONE_IDS.includes(tone) ? tone : "casual" };
}

/** 单次请求可换语气。只影响这次的 prompt 和缓存键，不写回全局设置。 */
function settingsForRequest(settings, tone) {
  if (tone !== "casual" && tone !== "business" && tone !== "support") return settings;
  if (tone === settings?.tone) return settings;
  return withTone(settings, tone);
}

function withCustomZhPrompt(settings, prompt) {
  return { ...settings, tone: "custom", customPromptZhToEn: prompt };
}

function serializeSettings(settings) {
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

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "143.0.3650.75";
const SEC_MS_GEC_VERSION = `2-${CHROMIUM_FULL_VERSION}`;
const EDGE_VOICE_EN = "en-US-AriaNeural";
const EDGE_VOICE_EN_ALT = "en-US-AndrewMultilingualNeural";
const EDGE_VOICE_ZH = "zh-CN-XiaoxiaoNeural";
const EDGE_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
const EDGE_HTTP_ENDPOINT = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const WIN_EPOCH = 11644473600;

function voiceForText(text) {
  return containsHan(text) ? EDGE_VOICE_ZH : EDGE_VOICE_EN;
}

function escapeSsml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&apos;");
}

function buildSsml(text, voice = voiceForText(text)) {
  const lang = String(voice).toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${voice}"><prosody rate="+0%" pitch="+0Hz">${escapeSsml(text)}</prosody></voice></speak>`;
}

function clipSpeechText(text, max = 800) {
  const value = String(text || "").trim();
  if (value.length <= max) return value;
  const slice = value.slice(0, max);
  const end = Math.max(
    slice.lastIndexOf("。"),
    slice.lastIndexOf("."),
    slice.lastIndexOf("!"),
    slice.lastIndexOf("？"),
    slice.lastIndexOf("?"),
  );
  if (end > 40) return slice.slice(0, end + 1);
  return slice;
}

/** 与 edge-tts 相同：把 Unix 时间折到 5 分钟窗口，再换成 Windows tick 字符串。 */
function secMsGecMaterial(unixSeconds) {
  let ticks = Number(unixSeconds) + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks *= 1e7;
  return ticks.toFixed(0);
}

// Sec-MS-GEC v2 摘要移植自 Bob Edge TTS 插件（基于 rany2/edge-tts 7.4.2）。
function u32(x) {
  return x >>> 0;
}

function rotr(x, n) {
  return u32((x >>> n) | (x << (32 - n)));
}

function rol16(x) {
  return u32((x << 16) | (x >>> 16));
}

// SHA-256 压缩核心（标准实现）+ edge-tts 定制摘要

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

// 标准 SHA-256 初始状态（edge-tts 定制摘要里叫 _SHA256_INITIAL，
// 用作第一块的前馈相加值）。
const SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
];

// 定制摘要的变形初始状态（edge-tts drm.py: _SHA256_STATE）。
const CUSTOM_SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a, 0x6c006f49, 0x04bd35ab,
  0xfeb0a7e4, 0x03effbd2,
];

// 定制摘要第一块消息扩展的基底（edge-tts drm.py: _SHA256_SCHEDULE）。
const CUSTOM_SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba, 0xa622ee8c, 0xd1dd9491,
  0xc0dd25a0, 0xf9e70ab6, 0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
];

const CUSTOM_ADJUSTMENT = 0xc9dc06a7; // 同时替换第一块第 14 轮的 K 常量
const CUSTOM_SIGMA0_ADJUSTMENT = 0x059c0b80;
const CUSTOM_SIGMA1_ADJUSTMENT = 0x000b92c0;

function sigma0(x) {
  return u32(rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3));
}

function sigma1(x) {
  return u32(rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10));
}

function bigSigma0(x) {
  return u32(rotr(x, 2) ^ rotr(x, 13) ^ rotr(x, 22));
}

function bigSigma1(x) {
  return u32(rotr(x, 6) ^ rotr(x, 11) ^ rotr(x, 25));
}

// 标准 SHA-256 的 64 轮压缩。firstRound > 0 时从中间轮次续跑
// （定制摘要第一块从第 14 轮开始，且第 14 轮常量被替换）。
function sha256Rounds(state, w, firstRound) {
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = firstRound; i < 64; i++) {
    const k = firstRound === 14 && i === 14 ? CUSTOM_ADJUSTMENT : SHA256_K[i];
    const ch = u32(g ^ (e & (f ^ g)));
    const t1 = u32(h + bigSigma1(e) + ch + k + w[i]);
    const maj = u32((a & b) | (c & (a | b)));
    const t2 = u32(bigSigma0(a) + maj);
    h = g;
    g = f;
    f = e;
    e = u32(d + t1);
    d = c;
    c = b;
    b = a;
    a = u32(t1 + t2);
  }
  return [a, b, c, d, e, f, g, h];
}

// 标准 SHA-256 消息扩展（定制摘要的后续块也用它）。
function expandSchedule(words, firstWord) {
  for (let i = firstWord; i < 64; i++) {
    words[i] = u32(
      sigma1(words[i - 2]) + words[i - 7] + sigma0(words[i - 15]) + words[i - 16]
    );
  }
}

// 定制摘要的第一块初始化（移植 _sha256_init）：
// 前 7 字节数据以特殊方式装入消息字，扩展被多处变形，
// 压缩从第 14 轮起跑，前馈相加的是标准初始状态。
function customSha256Init(data) {
  const words = [];
  for (let i = 0; i < 14; i++) words.push(0);
  words.push(u32((data[0] << 16) | (data[1] << 8) | data[2]));
  words.push(u32((data[3] << 24) | (data[4] << 16) | (data[5] << 8) | data[6]));
  for (let index = 16; index < 30; index++) {
    let value = CUSTOM_SHA256_SCHEDULE[index - 16];
    if (index - 2 >= 14) {
      value +=
        index === 16
          ? u32(sigma1(words[index - 2]) ^ CUSTOM_SIGMA1_ADJUSTMENT)
          : sigma1(words[index - 2]);
    }
    if (index - 7 >= 14) {
      value += words[index - 7];
    }
    if (index - 15 >= 14) {
      value +=
        index === 29
          ? u32(sigma0(words[index - 15]) ^ CUSTOM_SIGMA0_ADJUSTMENT)
          : sigma0(words[index - 15]);
    }
    words.push(u32(value));
  }
  words.push(
    u32(
      sigma1(words[28]) +
        words[23] +
        sigma0(words[15]) +
        words[14] +
        CUSTOM_ADJUSTMENT -
        SHA256_K[14]
    )
  );
  expandSchedule(words, 31);
  const working = sha256Rounds(CUSTOM_SHA256_STATE, words, 14);
  const out = [];
  for (let i = 0; i < 8; i++) out.push(u32(SHA256_INITIAL[i] + working[i]));
  return out;
}

// 定制摘要（移植 _sha256_digest）：输入字节数组，输出 32 字节数组。
// 填充方式也很特别：总长度按 57 + len(data) 计算。
function customSha256Digest(data) {
  const state = customSha256Init(data);
  const length = 57 + data.length;
  let padded = data.slice(7);
  padded.push(0x80);
  const zeros = (((55 - length) % 64) + 64) % 64;
  for (let i = 0; i < zeros; i++) padded.push(0);
  const bitLength = length * 8;
  const lengthBytes = [];
  let tmp = bitLength;
  for (let i = 7; i >= 0; i--) {
    lengthBytes[i] = tmp % 256;
    tmp = Math.floor(tmp / 256);
  }
  padded = padded.concat(lengthBytes);
  for (let offset = 0; offset < padded.length; offset += 64) {
    const words = [];
    for (let i = 0; i < 16; i++) {
      const o = offset + i * 4;
      words.push(
        u32(
          (padded[o] << 24) |
            (padded[o + 1] << 16) |
            (padded[o + 2] << 8) |
            padded[o + 3]
        )
      );
    }
    expandSchedule(words, 16);
    const working = sha256Rounds(state, words, 0);
    for (let j = 0; j < 8; j++) state[j] = u32(state[j] + working[j]);
  }
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push(
      (state[i] >>> 24) & 0xff,
      (state[i] >>> 16) & 0xff,
      (state[i] >>> 8) & 0xff,
      state[i] & 0xff
    );
  }
  return out;
}

// CS64 校验和（移植 _cs64_digest）

// 每项为 [系数, 偏移]（edge-tts drm.py: _CS64_COEFFICIENTS）。
const CS64_COEFFICIENTS = [
  [0xe82e91b1, 0xb32700d0], [0x44de24c6, 0x88dff51d], [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf], [0x8d1ec211, 0xd405b4d5], [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6], [0xf0a5b9d5, 0x82b2c1fb], [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464], [0xbed20560, 0x3c3c74f3], [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1], [0xcb49e3c6, 0xc5626167],
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJUSTMENT0 = 0xf2f90b1a;
const CS64_ADJUSTMENT1 = 0x0b1a0000;

// 字节数组按小端切成 32 位字，补 0 到 4 字节对齐，奇数个再补一个 0。
function wordsLE4Even(data) {
  const padded = data.slice();
  while (padded.length % 4 !== 0) padded.push(0);
  const words = [];
  for (let i = 0; i < padded.length; i += 4) {
    words.push(
      u32(
        padded[i] |
          (padded[i + 1] << 8) |
          (padded[i + 2] << 16) |
          (padded[i + 3] << 24)
      )
    );
  }
  if (words.length % 2 === 1) words.push(0);
  return words;
}

// 输入原始数据字节数组与定制摘要（32 字节），输出 [wordA, wordB]。
// 所有 32 位乘法用 Math.imul 取低 32 位，与 Python 的大整数运算后掩码等价。
function cs64Digest(data, digest) {
  const keyA = u32(digest[0] | (digest[1] << 8) | (digest[2] << 16) | (digest[3] << 24)) | 1;
  const keyB = u32(digest[4] | (digest[5] << 8) | (digest[6] << 16) | (digest[7] << 24)) | 1;
  const factors = [
    u32(Math.imul(keyA, CS64_FACTOR)),
    u32(Math.imul(keyB, CS64_FACTOR)),
  ];
  const keys = [keyA, keyB];
  const terms = [];
  const offsets = [];
  for (let i = 0; i < CS64_COEFFICIENTS.length; i++) {
    terms.push(u32(Math.imul(CS64_COEFFICIENTS[i][0], factors[i % 2])));
    offsets.push(CS64_COEFFICIENTS[i][1]);
  }
  const dataWords = wordsLE4Even([0].concat(data));
  for (let i = 0; i < dataWords.length; i++) {
    const word = dataWords[i];
    let term = Math.imul(word, keys[i % 2]);
    let off = Math.imul(rol16(word), i % 2 === 0 ? 0xef0569fb : 0xc31713db);
    if (i === 0) {
      term += Math.imul(CS64_ADJUSTMENT0, factors[0]);
      off += CS64_ADJUSTMENT1;
    }
    terms.push(u32(term));
    offsets.push(u32(off));
  }
  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16(u32(offsets[i] + x));
    let q = u32(Math.imul(t, 0x76f50f34));
    swapAcc += u32(Math.imul(rol16(q), 0xc3efea97) + q);
    t = rol16(u32(offsets[i + 1] + y));
    q = u32(Math.imul(t, 0x1881ce3c));
    swapLast = u32(Math.imul(rol16(q), 0x35bd1ec9) + q);
    swapAcc = u32(swapAcc + swapLast);

    state = u32(Math.imul(state, keyA) + x);
    state = u32(Math.imul(rol16(state), 0xcf98b111));
    state = u32(Math.imul(rol16(state), 0x87085b9f));
    state = u32(Math.imul(rol16(state), 0x12ceb96d));
    state = u32(Math.imul(rol16(state), 0x257e1d83));
    acc += state;
    t = u32(Math.imul(state, keyB) + y);
    t = u32(Math.imul(rol16(t), 0xa27416f5));
    t = u32(Math.imul(rol16(t), 0xd38396ff));
    state = u32(Math.imul(rol16(u32(Math.imul(rol16(t), 0x7c932b89))), 0xbfa49f69));
    acc = u32(acc + state);
  }
  return [u32(swapLast ^ state), u32(swapAcc ^ acc)];
}

// 十六进制编码

function bytesToHex(bytes) {
  return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function wordToHexLE(word) {
  return bytesToHex([
    word & 0xff,
    (word >>> 8) & 0xff,
    (word >>> 16) & 0xff,
    (word >>> 24) & 0xff,
  ]);
}

function generateSecMsGecV2(unixSeconds, token) {
  const bytes = Array.from(new TextEncoder().encode(`${secMsGecMaterial(unixSeconds)}${token}`));
  const digest = customSha256Digest(bytes);
  const [low, high] = cs64Digest(bytes, digest);
  return `${wordToHexLE(low)}${wordToHexLE(high)}-${bytesToHex(digest)}`.toUpperCase();
}

async function secMsGec(unixSeconds, token = TRUSTED_CLIENT_TOKEN) {
  return generateSecMsGecV2(unixSeconds, token);
}

function edgeSpeechUrl(gec) {
  const url = new URL(EDGE_HTTP_ENDPOINT);
  url.searchParams.set("TrustedClientToken", TRUSTED_CLIENT_TOKEN);
  url.searchParams.set("Sec-MS-GEC", gec);
  url.searchParams.set("Sec-MS-GEC-Version", SEC_MS_GEC_VERSION);
  return url.toString();
}

function edgeDateString(date = new Date()) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (value) => String(value).padStart(2, "0");
  return `${days[date.getUTCDay()]} ${months[date.getUTCMonth()]} ${pad(date.getUTCDate())} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}

function speechConfigMessage(dateString) {
  const config = {
    context: {
      synthesis: {
        audio: {
          metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
          outputFormat: EDGE_OUTPUT_FORMAT,
        },
      },
    },
  };
  return `X-Timestamp:${dateString}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n${JSON.stringify(config)}\r\n`;
}

function ssmlMessage(requestId, dateString, ssml) {
  return `X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${dateString}Z\r\nPath:ssml\r\n\r\n${ssml}`;
}

function edgeSocketUrl(gec, connectionId) {
  const url = new URL("wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1");
  url.searchParams.set("TrustedClientToken", TRUSTED_CLIENT_TOKEN);
  url.searchParams.set("ConnectionId", connectionId);
  url.searchParams.set("Sec-MS-GEC", gec);
  url.searchParams.set("Sec-MS-GEC-Version", SEC_MS_GEC_VERSION);
  return url.toString();
}

async function buildEdgeSocketScript(text, now = Date.now() / 1000) {
  const voice = voiceForText(text);
  const date = edgeDateString(new Date(now * 1000));
  const gec = await secMsGec(now);
  const connectionId = crypto.randomUUID().replaceAll("-", "");
  const requestId = crypto.randomUUID().replaceAll("-", "");
  return {
    voice,
    url: edgeSocketUrl(gec, connectionId),
    messages: [speechConfigMessage(date), ssmlMessage(requestId, date, buildSsml(text, voice))],
  };
}

function extractAudioFromFrame(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < 2) return null;
  const headerLength = (bytes[0] << 8) | bytes[1];
  if (headerLength + 2 > bytes.length) return null;
  const header = new TextDecoder().decode(bytes.subarray(2, 2 + headerLength));
  if (!/Path\s*:\s*audio/i.test(header)) return null;
  return bytes.subarray(2 + headerLength);
}

function concatBytes(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function collectEdgeAudio(script, socketFactory, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    let socket;
    let settled = false;
    const chunks = [];
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket?.close?.(); } catch { /* 连接已经结束 */ }
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error("timeout")), timeoutMs);
    try {
      socket = socketFactory(script.url);
    } catch (error) {
      finish(error);
      return;
    }
    if (socket && "binaryType" in socket) socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      try {
        for (const message of script.messages) socket.send(message);
      } catch (error) {
        finish(error);
      }
    };
    socket.onmessage = (event) => {
      if (typeof event.data === "string") {
        if (event.data.includes("Path:turn.end")) {
          if (!chunks.length) finish(new Error("empty-audio"));
          else finish(null, concatBytes(chunks));
        }
        return;
      }
      const audio = extractAudioFromFrame(event.data);
      if (audio?.length) chunks.push(audio);
    };
    socket.onerror = () => finish(new Error("edge-socket"));
  });
}

async function requestEdgeSpeech(text, {
  fetchImpl = globalThis.fetch,
  now = () => Date.now() / 1000,
} = {}) {
  const spoken = clipSpeechText(text);
  const voice = voiceForText(spoken);
  const ssml = buildSsml(spoken, voice);
  const once = async (skew) => {
    const gec = await secMsGec(now() + skew);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      return await fetchImpl(edgeSpeechUrl(gec), {
        method: "POST",
        headers: {
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": EDGE_OUTPUT_FORMAT,
        },
        body: ssml,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };
  let response = await once(0);
  if (response.status === 403) {
    const dateHeader = response.headers?.get?.("date");
    const server = dateHeader ? Date.parse(dateHeader) / 1000 : NaN;
    if (Number.isFinite(server)) response = await once(server - now());
  }
  if (!response.ok) {
    const error = new Error("edge-tts");
    error.status = response.status;
    throw error;
  }
  const buffer = await response.arrayBuffer();
  if (!buffer || buffer.byteLength < 32) throw new Error("empty-audio");
  return { voice, buffer };
}

async function requestEdgeSocket(text, socketFactory = (url) => new WebSocket(url)) {
  const script = await buildEdgeSocketScript(clipSpeechText(text));
  const buffer = await collectEdgeAudio(script, socketFactory);
  if (!buffer?.byteLength) throw new Error("empty-audio");
  return { voice: script.voice, buffer };
}

const EN_PATTERNS = [/aria/i, /andrew/i, /jenny/i, /guy/i, /emma/i, /google us english/i, /samantha/i, /en-US/i];
const ZH_PATTERNS = [/xiaoxiao/i, /xiaoyi/i, /yunxi/i, /yunyang/i, /zh-CN/i, /^zh/i];

function pickBrowserVoice(voices, text) {
  const chinese = containsHan(text);
  const patterns = chinese ? ZH_PATTERNS : EN_PATTERNS;
  let best = null;
  let bestScore = Infinity;
  for (const voice of voices || []) {
    const blob = `${voice?.name || ""} ${voice?.lang || ""}`;
    const lang = String(voice?.lang || "").toLowerCase();
    const langOk = chinese ? lang.startsWith("zh") : lang.startsWith("en");
    let score = langOk ? 100 : 200;
    patterns.forEach((pattern, index) => {
      if (pattern.test(blob)) score = Math.min(score, index);
    });
    if (score < bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return best;
}

/**
 * 先试 Edge 神经网络语音，失败再试浏览器语音。两种都失败时返回原因，不向外抛错。
 */
async function speakText(text, engines = {}) {
  const spoken = clipSpeechText(text);
  if (!spoken) return { ok: false, reason: "empty" };
  const voice = voiceForText(spoken);
  if (typeof engines.edge === "function") {
    try {
      await engines.edge(spoken, voice);
      return { ok: true, engine: "edge", voice };
    } catch {
      // 在线拟人声不可用时，改用浏览器自带声音。
    }
  }
  if (typeof engines.browser === "function") {
    try {
      await engines.browser(spoken, voice);
      return { ok: true, engine: "browser", voice };
    } catch {
      // 下面统一返回温和失败。
    }
  }
  return { ok: false, reason: "unavailable", voice };
}

function bytesToBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

const WA_SELECTOR = "div.message-in, div[data-id^='false_'], div[role='row'] div.message-in";
const BUBBLE_TEXT_SELECTOR = ".selectable-text, span[data-testid='selectable-text'], div.copyable-text span[dir]";
const TONE_CHIPS = [
  ["casual", "自然"],
  ["support", "温和"],
  ["business", "直接"],
];

let settings = normalizeSettings({});
let host;
let shadow;
let panel;
let mode = "idle";
let selectionTicket = 0;
let requestToken = 0;
let lastMouse = { x: 24, y: 24 };
let composerBusy = false;
let composerToken = 0;
let speakGeneration = 0;
let speakingButton = null;
let audio = null;
let audioUrl = "";
let observer = null;
let scanTimer = 0;
let capsuleTimer = 0;

function paint(element, entries) {
  for (const [key, value] of Object.entries(entries)) element.style.setProperty(key, value, "important");
}

function horn() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("d", "M3 9v6h4l5 4V5L7 9H3zm11.5 3a3.5 3.5 0 0 0-2-3.16v6.32A3.5 3.5 0 0 0 14.5 12zM14 3.23v2.06a6.5 6.5 0 0 1 0 13.42v2.06a8.5 8.5 0 0 0 0-17.54z");
  svg.append(path);
  return svg;
}

function stopSpeak() {
  speakGeneration += 1;
  if (audio) {
    audio.pause();
    audio = null;
  }
  if (audioUrl) {
    URL.revokeObjectURL(audioUrl);
    audioUrl = "";
  }
  try { window.speechSynthesis?.cancel(); } catch { /* 没有语音引擎时静默跳过 */ }
  speakingButton?.classList.remove("is-on");
  speakingButton = null;
}

function flashNote(button) {
  const note = document.createElement("span");
  note.className = "pr-hint";
  note.textContent = "这条暂时读不出来";
  button.insertAdjacentElement("afterend", note);
  setTimeout(() => note.remove(), 2500);
}

function playBase64(b64, generation) {
  return new Promise((resolve) => {
    try {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const blob = new Blob([bytes], { type: "audio/mpeg" });
      audioUrl = URL.createObjectURL(blob);
      audio = new Audio(audioUrl);
      const current = audio;
      current.onended = () => {
        if (generation !== speakGeneration) return;
        stopSpeak();
      };
      current.play().then(() => resolve(true)).catch(() => resolve(false));
    } catch {
      resolve(false);
    }
  });
}

function browserSpeak(text) {
  return new Promise((resolve, reject) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance !== "function") {
      reject(new Error("no-synth"));
      return;
    }
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      const utter = new SpeechSynthesisUtterance(text);
      const voice = pickBrowserVoice(synth.getVoices?.() || [], text);
      utter.lang = voice?.lang || (containsHan(text) ? "zh-CN" : "en-US");
      if (voice) utter.voice = voice;
      utter.onend = () => resolve();
      utter.onerror = (event) => {
        const code = event?.error || "";
        if (code === "canceled" || code === "interrupted") resolve();
        else reject(new Error(code || "synth"));
      };
      try { synth.speak(utter); } catch (error) { reject(error); }
    };
    const voices = synth.getVoices?.() || [];
    if (voices.length || typeof synth.addEventListener !== "function") {
      start();
      return;
    }
    const timer = setTimeout(start, 400);
    synth.addEventListener("voiceschanged", () => {
      clearTimeout(timer);
      start();
    }, { once: true });
  });
}

async function toggleSpeak(text, button) {
  if (!text) return;
  if (speakingButton === button) {
    stopSpeak();
    return;
  }
  stopSpeak();
  const generation = speakGeneration;
  speakingButton = button;
  button.classList.add("is-on");
  let result = { ok: false, reason: "unavailable" };
  try {
    result = await speakText(text, {
      edge: async (spoken) => {
        const response = await chrome.runtime.sendMessage({ type: "speak", text: spoken });
        if (!response?.audioBase64) throw new Error(response?.reason || "edge");
        const played = await playBase64(response.audioBase64, generation);
        if (!played) throw new Error("play");
      },
      browser: (spoken) => browserSpeak(spoken),
    });
  } catch {
    result = { ok: false, reason: "unavailable" };
  }
  if (generation !== speakGeneration) return;
  if (!result.ok) {
    button.classList.remove("is-on");
    if (speakingButton === button) speakingButton = null;
    flashNote(button);
    return;
  }
  if (result.engine === "browser") {
    button.classList.remove("is-on");
    if (speakingButton === button) speakingButton = null;
  }
}

function makeSpeakButton(label, text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon pr-speak";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(horn());
  button.addEventListener("mousedown", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleSpeak(text, button);
  });
  return button;
}

function ensureHost() {
  if (host?.isConnected) return;
  host = document.createElement("div");
  host.id = "polite-rabbit-root";
  host.dataset.prRoot = "1";
  host.translate = false;
  paint(host, {
    all: "initial",
    position: "fixed",
    "z-index": "2147483647",
    top: "0",
    left: "0",
    width: "0",
    height: "0",
    overflow: "visible",
    "pointer-events": "none",
  });
  shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = overlayCSS;
  panel = document.createElement("div");
  panel.className = "panel";
  shadow.append(style, panel);
  (document.documentElement || document.body).append(host);
}

function closeOverlay({ cancelComposer = false } = {}) {
  selectionTicket += 1;
  requestToken += 1;
  if (cancelComposer) composerToken += 1;
  clearTimeout(capsuleTimer);
  capsuleTimer = 0;
  mode = "idle";
  panel?.replaceChildren();
}

function showCapsule(point, text) {
  ensureHost();
  clearTimeout(capsuleTimer);
  mode = "capsule";
  panel.replaceChildren();
  const pill = document.createElement("div");
  pill.className = "capsule";
  pill.textContent = text;
  panel.append(pill);
  place(pill, point);
  capsuleTimer = setTimeout(() => {
    pill.classList.add("out");
    capsuleTimer = setTimeout(() => {
      if (mode === "capsule") closeOverlay();
    }, 280);
  }, 1600);
}

async function copyPlain(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("aria-hidden", "true");
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return Boolean(copied);
    } catch {
      return false;
    }
  }
}

function isOurEvent(event) {
  return (event.composedPath?.() || []).some((node) => node?.id === "polite-rabbit-root" || node?.classList?.contains("pr-wa") || node?.dataset?.prRoot);
}

function place(element, point) {
  element.style.left = "0px";
  element.style.top = "0px";
  const rect = element.getBoundingClientRect();
  const margin = 8;
  let x = point.x + 12;
  let y = point.y + 14;
  if (x + rect.width > window.innerWidth - margin) x = Math.max(margin, point.x - rect.width - 12);
  if (y + rect.height > window.innerHeight - margin) y = Math.max(margin, point.y - rect.height - 14);
  element.style.left = `${Math.max(margin, x)}px`;
  element.style.top = `${Math.max(margin, y)}px`;
}

function selectedText() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return "";
  const anchor = selection.anchorNode;
  if (!anchor || isInsideUs(anchor)) return "";
  const element = anchor.nodeType === 1 ? anchor : anchor.parentElement;
  const field = element?.closest?.("input");
  if (field instanceof HTMLInputElement && field.type === "password") return "";
  const text = selection.toString().trim();
  if (text.length < 2 || text.length > 4000) return "";
  return text;
}

function isInsideUs(node) {
  const element = node.nodeType === 1 ? node : node.parentElement;
  if (!element) return false;
  if (element.closest?.(".pr-wa, #polite-rabbit-root")) return true;
  const root = element.getRootNode?.();
  return root instanceof ShadowRoot && root.host?.id === "polite-rabbit-root";
}

function selectionPoint() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return lastMouse;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect.width && !rect.height) return lastMouse;
  return { x: rect.right, y: rect.bottom };
}

function showIcon(point, text) {
  ensureHost();
  mode = "icon";
  panel.replaceChildren();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "launcher";
  button.title = "翻译这段";
  button.setAttribute("aria-label", "翻译这段");
  const image = document.createElement("img");
  image.alt = "";
  image.src = chrome.runtime.getURL("icons/icon32.png");
  button.append(image);
  button.addEventListener("mousedown", (event) => event.stopPropagation());
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openTranslation(text, point);
  });
  panel.append(button);
  place(button, point);
}

function showCard(point, { title, body, source, state, direction }) {
  ensureHost();
  mode = "card";
  panel.replaceChildren();
  const card = document.createElement("section");
  card.className = "card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "礼貌兔兔译文");
  const bar = document.createElement("div");
  bar.className = "bar";
  const heading = document.createElement("div");
  heading.className = "title";
  heading.textContent = title;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "text";
  copy.textContent = "复制";
  copy.hidden = state !== "ready";
  copy.addEventListener("mousedown", (event) => event.preventDefault());
  copy.addEventListener("click", async () => {
    const value = body;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    copy.textContent = "已复制";
  });
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "×";
  close.setAttribute("aria-label", "关闭");
  close.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeOverlay();
  });
  bar.append(heading, copy, close);
  card.append(bar);
  const result = document.createElement("div");
  result.className = "row";
  const paragraph = document.createElement("p");
  paragraph.className = state === "loading" ? "body loading" : "body";
  paragraph.textContent = body;
  result.append(paragraph);
  if (state === "ready") result.append(makeSpeakButton("朗读译文", body));
  card.append(result);
  if (source && state !== "loading") {
    const origin = document.createElement("div");
    origin.className = "row";
    const sourceText = document.createElement("p");
    sourceText.className = "source";
    const flat = source.replace(/\s+/g, " ").trim();
    sourceText.textContent = flat.length > 120 ? `原文 ${flat.slice(0, 120)}…` : `原文 ${flat}`;
    origin.append(sourceText, makeSpeakButton("朗读原文", source));
    card.append(origin);
  }
  if (direction === "zh-en" && state === "ready" && source) {
    const tones = document.createElement("div");
    tones.className = "tones";
    for (const [id, label] of TONE_CHIPS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text tone";
      button.textContent = label;
      button.setAttribute("aria-pressed", settings.tone === id ? "true" : "false");
      button.addEventListener("mousedown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        retranslateWithTone(source, point, id);
      });
      tones.append(button);
    }
    card.append(tones);
  }
  panel.append(card);
  place(card, point);
}

async function retranslateWithTone(source, point, tone) {
  const token = ++requestToken;
  settings = { ...settings, tone };
  chrome.storage.local.set({ tone }).catch(() => {});
  showCard(point, { state: "loading", title: "礼貌兔兔", body: "正在按这个语气重翻…", source, direction: "zh-en" });
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "translate", text: source, direction: "zh-en", tone });
  } catch {
    response = { ok: false, message: "翻译没发出去，请刷新页面后再试" };
  }
  if (token !== requestToken) return;
  if (!response?.ok) {
    showCard(point, { state: "error", title: "礼貌兔兔", body: response?.message || "这条暂时没翻译成，请稍后再试", source, direction: "zh-en" });
    return;
  }
  showCard(point, { state: "ready", title: "美式英语", body: response.text, source, direction: "zh-en" });
}

async function openTranslation(text, point) {
  const token = ++requestToken;
  const direction = directionForText(text);
  showCard(point, { state: "loading", title: "礼貌兔兔", body: "正在翻译…" });
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "translate", text, direction });
  } catch {
    response = { ok: false, message: "翻译没发出去，请刷新页面后再试" };
  }
  if (token !== requestToken) return;
  if (!response?.ok) {
    showCard(point, { state: "error", title: "礼貌兔兔", body: response?.message || "这条暂时没翻译成，请稍后再试", source: text });
    return;
  }
  showCard(point, {
    state: "ready",
    title: direction === "zh-en" ? "美式英语" : "大白话",
    body: response.text,
    source: text,
    direction,
  });
}

function presentSelection(fromKeyboard) {
  if (!settings.selectionEnabled) return;
  const text = selectedText();
  if (!text) return;
  const point = fromKeyboard ? selectionPoint() : lastMouse;
  if (settings.selectionMode === "icon") showIcon(point, text);
  else openTranslation(text, point);
}

function scheduleSelection(fromKeyboard) {
  const ticket = ++selectionTicket;
  setTimeout(() => {
    if (ticket !== selectionTicket) return;
    presentSelection(fromKeyboard);
  }, 160);
}

function deepActive() {
  let node = document.activeElement;
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
  return node;
}

function findComposer(start) {
  const element = start?.nodeType === 1 ? start : start?.parentElement;
  if (!element) return null;
  const field = element.closest?.("input, textarea");
  if (field instanceof HTMLTextAreaElement) return field.disabled || field.readOnly ? null : field;
  if (field instanceof HTMLInputElement) {
    const type = (field.type || "text").toLowerCase();
    const allowed = ["text", "search", "email", "url", "tel"];
    if (!allowed.includes(type) || field.disabled || field.readOnly) return null;
    return field;
  }
  if (!element.isContentEditable) return null;
  return element.closest?.('[contenteditable="true"]') || element;
}

function readComposer(element) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.value || "";
  return element.innerText || element.textContent || "";
}

function squash(value) {
  return String(value || "").replaceAll("\u00a0", " ").replace(/\s+/g, " ").trim();
}

function selectComposerContents(element) {
  element.focus();
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
}

function writeComposer(element, text) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const previous = element.value;
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) setter.call(element, text);
    else element.value = text;
    element._valueTracker?.setValue(previous);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    const end = text.length;
    element.setSelectionRange?.(end, end);
    return { ok: true };
  }
  const target = squash(text);
  selectComposerContents(element);
  try {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
  } catch { /* 浏览器拒绝合成粘贴事件时，改走 beforeinput */ }
  if (squash(readComposer(element)) !== target) {
    try {
      element.dispatchEvent(new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertReplacementText",
        data: text,
      }));
    } catch { /* 旧内核不支持该 inputType */ }
    try { document.execCommand("insertText", false, text); } catch { /* 编辑器拒绝插入 */ }
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (squash(readComposer(element)) !== target) return { ok: false };
  const selection = window.getSelection();
  if (selection) {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return { ok: true };
}

function caretPoint(element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + 12, y: Math.min(rect.bottom, window.innerHeight - 20) };
}

async function onComposerKey(event) {
  if (composerBusy || event.isComposing || event.keyCode === 229) return;
  const altEnter = settings.hotkeyAltEnter !== false && event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && event.key === "Enter";
  const smartTab = settings.hotkeySmartTab === true && event.key === "Tab" && !event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey;
  if (!altEnter && !smartTab) return;
  const composer = findComposer(deepActive());
  if (!composer) return;
  const text = readComposer(composer);
  if (smartTab && !shouldTriggerOnTab(text)) return;
  if (!shouldRewriteComposer(text, false)) return;
  event.preventDefault();
  event.stopPropagation();
  composerBusy = true;
  const point = caretPoint(composer);
  const mine = ++composerToken;
  showCapsule(point, "正在换成英文…");
  try {
    const response = await chrome.runtime.sendMessage({ type: "translate", text, direction: "zh-en" });
    if (mine !== composerToken) return;
    if (!response?.ok) {
      showCard(point, { state: "error", title: "礼貌兔兔", body: response?.message || "这条暂时没翻译成，请稍后再试", source: text });
      return;
    }
    const written = composer.isConnected ? writeComposer(composer, response.text) : { ok: false };
    if (!written.ok) {
      const copied = await copyPlain(response.text);
      showCard(point, {
        state: "paste",
        title: "礼貌兔兔",
        body: copied ? "已复制英文，直接 Ctrl/Cmd+V 粘贴即可" : response.text,
        source: text,
      });
      return;
    }
    showCapsule(point, "✓ 已换成英文");
  } catch {
    if (mine === composerToken) {
      showCard(point, { state: "error", title: "礼貌兔兔", body: "翻译没发出去，请刷新页面后再试", source: text });
    }
  } finally {
    composerBusy = false;
  }
}

function bubbleText(bubble) {
  const nodes = [...bubble.querySelectorAll(BUBBLE_TEXT_SELECTOR)];
  const visible = nodes.filter((node) => !node.closest(".quoted-message, [data-testid='quoted-message'], .quoted-mention, .pr-wa"));
  return (visible.at(-1)?.innerText || "").trim();
}

function mountBubble(bubble, source, result, isError) {
  let box = bubble.querySelector(":scope > .pr-wa");
  if (!box) {
    box = document.createElement("div");
    box.className = "pr-wa notranslate";
    box.translate = false;
    box.dataset.prWaBox = "1";
    bubble.append(box);
  }
  box.replaceChildren();
  const body = document.createElement("p");
  body.className = "pr-wa-text";
  body.textContent = result;
  box.append(body);
  if (!isError) {
    const actions = document.createElement("span");
    actions.className = "pr-wa-actions";
    actions.append(makeSpeakButton("朗读译文", result), makeSpeakButton("朗读原文", source));
    box.append(actions);
  }
}

async function translateBubble(bubble, text) {
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "translate", text, direction: "en-zh" });
  } catch {
    response = { ok: false, message: "翻译没发出去，请刷新页面后再试" };
  }
  if (!bubble.isConnected) return;
  if (!response?.ok) {
    bubble.dataset.prWa = "error";
    mountBubble(bubble, text, response?.message || "这条暂时没翻译成，请稍后再试", true);
    return;
  }
  bubble.dataset.prWa = "done";
  mountBubble(bubble, text, response.text, false);
}

function isInView(element) {
  const rect = element.getBoundingClientRect();
  return rect.bottom > -40 && rect.top < window.innerHeight + 80;
}

function scanWhatsApp() {
  if (location.hostname !== "web.whatsapp.com" || settings.whatsappEnhance !== true) return;
  let started = 0;
  for (const bubble of document.querySelectorAll(WA_SELECTOR)) {
    if (started >= 6) break;
    if (bubble.dataset.prWa || bubble.closest("footer")) continue;
    if (bubble.parentElement?.closest(WA_SELECTOR)) continue;
    const text = bubbleText(bubble);
    if (!text || !shouldTranslateIncoming(text)) {
      if (text || bubble.querySelector(BUBBLE_TEXT_SELECTOR)) bubble.dataset.prWa = "skip";
      continue;
    }
    if (!isInView(bubble)) continue;
    bubble.dataset.prWa = "pending";
    started += 1;
    translateBubble(bubble, text);
  }
}

function scheduleScan() {
  if (location.hostname !== "web.whatsapp.com" || settings.whatsappEnhance !== true) return;
  clearTimeout(scanTimer);
  scanTimer = setTimeout(scanWhatsApp, 300);
}

function clearWhatsApp() {
  document.querySelectorAll(".pr-wa").forEach((node) => node.remove());
  document.querySelectorAll("[data-pr-wa]").forEach((node) => { delete node.dataset.prWa; });
}

function syncWhatsApp() {
  if (location.hostname !== "web.whatsapp.com") return;
  if (settings.whatsappEnhance !== true) {
    clearWhatsApp();
    return;
  }
  if (!observer && document.body) {
    observer = new MutationObserver(() => scheduleScan());
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", scheduleScan, true);
  }
  scheduleScan();
}

async function refreshSettings() {
  try {
    settings = normalizeSettings(await chrome.storage.local.get(PUBLIC_SETTING_KEYS));
  } catch {
    settings = normalizeSettings({});
  }
  syncWhatsApp();
}

document.addEventListener("mouseup", (event) => {
  if (event.button !== 0 || isOurEvent(event)) return;
  lastMouse = { x: event.clientX, y: event.clientY };
  scheduleSelection(false);
}, true);

document.addEventListener("keyup", (event) => {
  if (event.key === "Shift" || event.key.startsWith("Arrow")) scheduleSelection(true);
}, true);

document.addEventListener("mousedown", (event) => {
  if (mode === "idle" || isOurEvent(event)) return;
  closeOverlay();
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && mode !== "idle") {
    event.preventDefault();
    event.stopPropagation();
    closeOverlay({ cancelComposer: true });
    return;
  }
  onComposerKey(event).catch(() => {});
}, true);

document.addEventListener("selectionchange", () => {
  if (mode === "icon" && !selectedText()) closeOverlay();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const resetWhatsApp = Boolean(changes.whatsappEnhance || changes.promptEnToZh || changes.apiKey);
  if (resetWhatsApp) clearWhatsApp();
  refreshSettings();
});

refreshSettings();
})();
