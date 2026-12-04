import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PROMPT_EN_TO_ZH, PROMPT_ZH_TO_EN } from "../lib/defaults.js";
import { normalizeSettings, promptFor, settingsForRequest } from "../lib/settings.js";
import { PROMPT_BUSINESS, PROMPT_SUPPORT } from "../lib/tones.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("未配置时划词只出图标，WhatsApp 增强默认打开", () => {
  const fresh = normalizeSettings({});
  assert.equal(fresh.selectionMode, "icon");
  assert.equal(fresh.whatsappEnhance, true);
  assert.equal(normalizeSettings({ selectionMode: "instant" }).selectionMode, "instant");
  assert.equal(normalizeSettings({ selectionMode: "icon" }).selectionMode, "icon");
  assert.equal(normalizeSettings({ whatsappEnhance: false }).whatsappEnhance, false);
  assert.equal(normalizeSettings({ whatsappEnhance: true }).whatsappEnhance, true);
});

test("单次语气只改这次的 prompt，不改原来的设置", () => {
  const settings = normalizeSettings({ tone: "casual" });
  const business = settingsForRequest(settings, "business");
  const support = settingsForRequest(settings, "support");
  assert.equal(settings.tone, "casual");
  assert.equal(promptFor(settings, "zh-en"), PROMPT_ZH_TO_EN);
  assert.equal(business.tone, "business");
  assert.equal(promptFor(business, "zh-en"), PROMPT_BUSINESS);
  assert.equal(promptFor(support, "zh-en"), PROMPT_SUPPORT);
  assert.equal(promptFor(support, "en-zh"), PROMPT_EN_TO_ZH);
  assert.equal(settingsForRequest(settings, "custom"), settings);
  assert.equal(settingsForRequest(settings, "nope"), settings);
});

test("设置页会在改 Key 和连通成功时自动保存", () => {
  const source = fs.readFileSync(path.join(root, "lib/settings-ui.js"), "utf8");
  assert.match(source, /apiKey\.addEventListener\("change"/);
  assert.match(source, /连通正常，已自动保存 Key/);
});
