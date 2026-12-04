import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { bundleContent } from "../scripts/build-content.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("content.js 是可被经典脚本编译的最新打包结果", () => {
  const builtPath = path.join(root, "content.js");
  const code = fs.readFileSync(builtPath, "utf8");
  assert.equal(code, bundleContent());
  assert.match(code, /\(\(\) => \{\n"use strict";/);
  assert.doesNotMatch(code, /(^|\n)\s*import\s/);
  assert.doesNotMatch(code, /(^|\n)\s*export\s/);
  assert.match(code, /\.hint,\s*\.pr-hint/);
  assert.doesNotThrow(() => new vm.Script(code, { filename: "content.js" }));

  const source = fs.readFileSync(path.join(root, "src/content-entry.js"), "utf8");
  assert.doesNotMatch(source, /element\.textContent\s*=/);
  assert.match(source, /insertReplacementText/);
  assert.match(source, /已复制英文，直接 Ctrl\/Cmd\+V 粘贴即可/);
  assert.match(source, /✓ 已换成英文/);
  assert.match(source, /div\[role='row'\] div\.message-in/);
  assert.match(source, /quoted-message/);
  assert.match(source, /note\.className = "pr-hint"/);
  assert.match(code, /\.hint, \.pr-hint\s*\{/);
});

test("manifest 启用只匹配 Edge 语音地址的请求头规则", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.ok(manifest.permissions.includes("declarativeNetRequestWithHostAccess"));
  assert.deepEqual(manifest.declarative_net_request.rule_resources, [
    { id: "edge_tts_headers", enabled: true, path: "dnr-rules.json" },
  ]);
  const rules = JSON.parse(fs.readFileSync(path.join(root, "dnr-rules.json"), "utf8"));
  assert.equal(rules.length, 1);
  const [rule] = rules;
  assert.deepEqual(rule.condition, {
    urlFilter: "||speech.platform.bing.com/",
    resourceTypes: ["websocket", "xmlhttprequest", "other"],
  });
  assert.equal(rule.action.type, "modifyHeaders");
  assert.deepEqual(rule.action.requestHeaders.map(({ header, operation }) => [header, operation]), [
    ["Origin", "set"], ["User-Agent", "set"],
  ]);
});

test("manifest 的内容脚本不是模块，引用的文件都在", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  const script = manifest.content_scripts[0];
  assert.equal(Object.hasOwn(script, "type"), false);
  assert.equal(script.all_frames, false);
  assert.equal(manifest.background.type, "module");
  const dnrResources = manifest.declarative_net_request?.rule_resources || [];
  assert.equal(manifest.permissions.includes("declarativeNetRequestWithHostAccess"), true);
  assert.equal(dnrResources.length > 0, true);
  const files = [
    ...script.js,
    ...script.css,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    ...manifest.web_accessible_resources.flatMap((item) => item.resources),
    ...dnrResources.map((item) => item.path),
  ];
  for (const file of files) {
    assert.equal(fs.existsSync(path.join(root, file)), true, file);
  }
  const rules = JSON.parse(fs.readFileSync(path.join(root, dnrResources[0].path), "utf8"));
  assert.equal(Array.isArray(rules) && rules.length > 0, true);
  assert.equal(rules[0].condition.urlFilter, "||speech.platform.bing.com/");
  assert.equal(rules[0].condition.resourceTypes.includes("websocket"), true);
  const background = fs.readFileSync(path.join(root, "background.js"), "utf8");
  const speak = background.slice(background.indexOf("async function handleSpeak"));
  assert.ok(speak.indexOf("requestEdgeSocket") < speak.indexOf("requestEdgeSpeech"));
});
