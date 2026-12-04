import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BASE_URL,
  DEFAULT_MODEL,
  LEGACY_PROMPT_ZH_TO_EN,
  PROMPT_EN_TO_ZH,
  PROMPT_ZH_TO_EN,
  migratePromptZhToEn,
  modelLabel,
} from "../lib/defaults.js";

const swiftPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../polite-rabbit-wa/Sources/WACompanionCore/EngineDefaults.swift",
);

function extractSwiftString(source, name) {
  const marker = `public static let ${name} = "`;
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`缺少 ${name}`);
  let index = start + marker.length;
  let out = "";
  while (index < source.length) {
    const character = source[index];
    if (character === "\\") {
      const next = source[index + 1];
      if (next === "n") out += "\n";
      else if (next === "t") out += "\t";
      else if (next === "r") out += "\r";
      else if (next === "\\") out += "\\";
      else if (next === "\"") out += "\"";
      else out += next;
      index += 2;
      continue;
    }
    if (character === "\"") break;
    out += character;
    index += 1;
  }
  return out;
}

test("默认模型、地址和两段 Prompt 与原版 Swift 逐字一致", () => {
  const fixture = JSON.parse(fs.readFileSync(new URL("./fixtures/engine-defaults.json", import.meta.url), "utf8"));
  const expected = fs.existsSync(swiftPath)
    ? {
      model: extractSwiftString(fs.readFileSync(swiftPath, "utf8"), "model"),
      baseURL: extractSwiftString(fs.readFileSync(swiftPath, "utf8"), "baseURL"),
      promptEnToZh: extractSwiftString(fs.readFileSync(swiftPath, "utf8"), "promptEnToZh"),
      legacyPromptZhToEn: extractSwiftString(fs.readFileSync(swiftPath, "utf8"), "legacyPromptZhToEn"),
      promptZhToEn: extractSwiftString(fs.readFileSync(swiftPath, "utf8"), "promptZhToEn"),
    }
    : fixture;
  if (fs.existsSync(swiftPath)) {
    const source = fs.readFileSync(swiftPath, "utf8");
    assert.equal(fixture.model, extractSwiftString(source, "model"));
    assert.equal(fixture.baseURL, extractSwiftString(source, "baseURL"));
    assert.equal(fixture.promptEnToZh, extractSwiftString(source, "promptEnToZh"));
    assert.equal(fixture.legacyPromptZhToEn, extractSwiftString(source, "legacyPromptZhToEn"));
    assert.equal(fixture.promptZhToEn, extractSwiftString(source, "promptZhToEn"));
  }
  assert.equal(DEFAULT_MODEL, expected.model);
  assert.equal(BASE_URL, expected.baseURL);
  assert.equal(PROMPT_EN_TO_ZH, expected.promptEnToZh);
  assert.equal(LEGACY_PROMPT_ZH_TO_EN, expected.legacyPromptZhToEn);
  assert.equal(PROMPT_ZH_TO_EN, expected.promptZhToEn);
  assert.equal(DEFAULT_MODEL, "gemini-3.5-flash-lite");
  assert.equal(BASE_URL, "https://generativelanguage.googleapis.com");
  assert.equal(modelLabel(DEFAULT_MODEL), "Gemini 3.5");
  assert.equal(PROMPT_EN_TO_ZH.includes("大白话"), true);
  assert.equal(PROMPT_ZH_TO_EN.includes("West Coast (California)"), true);
});

test("只把上一版内置中译英 Prompt 升级成加州口语", () => {
  assert.equal(migratePromptZhToEn(LEGACY_PROMPT_ZH_TO_EN), PROMPT_ZH_TO_EN);
  assert.equal(migratePromptZhToEn("keep my own wording"), "keep my own wording");
});
