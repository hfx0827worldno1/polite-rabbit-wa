import assert from "node:assert/strict";
import test from "node:test";
import { containsHan, shouldRewriteComposer, shouldTriggerOnTab } from "../lib/hotkey.js";

test("Tab 只在含中文时触发，纯英文不改写", () => {
  assert.equal(containsHan(""), false);
  assert.equal(shouldTriggerOnTab(""), false);
  assert.equal(shouldTriggerOnTab("   "), false);
  assert.equal(shouldTriggerOnTab("hello, this is english"), false);
  assert.equal(shouldTriggerOnTab("这个样品质感很好，我们周四之前能寄出"), true);
  assert.equal(shouldTriggerOnTab("ok 好"), true);
  assert.equal(shouldRewriteComposer("Totally oven-safe.", false), false);
  assert.equal(shouldRewriteComposer("这个样品质感很好", false), true);
  assert.equal(shouldRewriteComposer("   ", true), false);
  assert.equal(shouldRewriteComposer("Totally oven-safe.", true), true);
});
