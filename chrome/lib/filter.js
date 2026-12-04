const SKIP_HEADS = [
  "照片", "视频", "语音消息", "语音,", "语音，", "贴纸", "动图", "文档",
  "联系人", "位置", "正在等待此消息", "端到端加密", "这条消息已删除", "你已删除",
  "Photo", "Video", "Voice message", "Sticker", "GIF", "Waiting for this message",
  "end-to-end encrypted", "This message was deleted",
];

export function stripBidi(text) {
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
export function shouldTranslateIncoming(raw) {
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
