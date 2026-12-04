/** 与 HotkeyPolicy.containsHan 相同：只认基本汉字区。 */
export function containsHan(text) {
  for (const character of String(text || "")) {
    const code = character.codePointAt(0);
    if (code >= 0x4e00 && code <= 0x9fff) return true;
  }
  return false;
}

export function shouldTriggerOnTab(text) {
  return containsHan(text);
}

/** 纯英文默认不动，除非用户明确要求润色。 */
export function shouldRewriteComposer(text, polishEnglish = false) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return false;
  if (!containsHan(trimmed) && !polishEnglish) return false;
  return true;
}

export function directionForText(text) {
  return containsHan(text) ? "zh-en" : "en-zh";
}
