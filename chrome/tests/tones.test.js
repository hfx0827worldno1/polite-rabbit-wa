import assert from "node:assert/strict";
import test from "node:test";
import { BASE_URL, DEFAULT_MODEL, LEGACY_PROMPT_ZH_TO_EN, PROMPT_EN_TO_ZH, PROMPT_ZH_TO_EN } from "../lib/defaults.js";
import { makeRequest } from "../lib/gemini.js";
import { normalizeSettings, promptFor, withCustomZhPrompt, withTone } from "../lib/settings.js";
import { PROMPT_BUSINESS, PROMPT_SUPPORT, resolveZhToEnPrompt } from "../lib/tones.js";

test("默认是加州口语，三种语气和自定义互不覆盖", () => {
  const fresh = normalizeSettings({});
  assert.equal(fresh.tone, "casual");
  assert.equal(resolveZhToEnPrompt(fresh), PROMPT_ZH_TO_EN);
  assert.equal(promptFor(fresh, "en-zh"), PROMPT_EN_TO_ZH);

  const business = withTone(fresh, "business");
  const support = withTone(fresh, "support");
  assert.equal(resolveZhToEnPrompt(business), PROMPT_BUSINESS);
  assert.equal(resolveZhToEnPrompt(support), PROMPT_SUPPORT);
  assert.notEqual(PROMPT_BUSINESS, PROMPT_ZH_TO_EN);
  assert.notEqual(PROMPT_SUPPORT, PROMPT_ZH_TO_EN);
  assert.notEqual(PROMPT_BUSINESS, PROMPT_SUPPORT);
  assert.match(PROMPT_BUSINESS, /polite, concise, professional American business English/);
  assert.match(PROMPT_BUSINESS, /order numbers, amounts, dates, and product specifications/);
  assert.match(PROMPT_SUPPORT, /empathetic/);
  assert.match(PROMPT_SUPPORT, /solution-oriented/);
  assert.match(PROMPT_SUPPORT, /Amazon/);
  assert.match(PROMPT_SUPPORT, /TikTok Shop/);

  const custom = withCustomZhPrompt(fresh, "请翻译得非常短");
  const away = withTone(custom, "business");
  assert.equal(resolveZhToEnPrompt(away), PROMPT_BUSINESS);
  assert.equal(away.customPromptZhToEn, "请翻译得非常短");
  assert.equal(resolveZhToEnPrompt(withTone(away, "custom")), "请翻译得非常短");
  assert.equal(promptFor(away, "en-zh"), PROMPT_EN_TO_ZH);
});

test("手改 Prompt 会保留，旧版内置句会升到加州默认", () => {
  const custom = normalizeSettings({ promptZhToEn: "keep my own wording" });
  assert.equal(custom.tone, "custom");
  assert.equal(resolveZhToEnPrompt(custom), "keep my own wording");
  const legacy = normalizeSettings({ promptZhToEn: LEGACY_PROMPT_ZH_TO_EN });
  assert.equal(legacy.tone, "casual");
  assert.equal(resolveZhToEnPrompt(legacy), PROMPT_ZH_TO_EN);
});

test("语气决定中译英的 system prompt，英译中仍走大白话", () => {
  const settings = withTone(normalizeSettings({ promptEnToZh: "Custom en prompt" }), "business");
  const request = makeRequest({
    apiKey: "unit-test-key",
    baseURL: BASE_URL,
    model: DEFAULT_MODEL,
    systemPrompt: promptFor(settings, "zh-en"),
    text: "请把运单号 SF123 的货明天发出",
    includeThinking: false,
    timeout: 12000,
  });
  assert.equal(request.body.systemInstruction.parts[0].text, PROMPT_BUSINESS);
  assert.equal(request.body.contents[0].parts[0].text, "请把运单号 SF123 的货明天发出");
  assert.equal(promptFor(settings, "en-zh"), "Custom en prompt");
  assert.equal(JSON.stringify(request.body).includes("unit-test-key"), false);
});
