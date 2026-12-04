import assert from "node:assert/strict";
import test from "node:test";
import { shouldTranslateIncoming } from "../lib/filter.js";

test("跳过媒体、纯中文、链接、表情和数字，保留英文", () => {
  assert.equal(shouldTranslateIncoming("照片, sunset"), false);
  assert.equal(shouldTranslateIncoming("正在等待此消息，这可能需要一段时间"), false);
  assert.equal(shouldTranslateIncoming("端到端加密"), false);
  assert.equal(shouldTranslateIncoming("今天晚上吃什么"), false);
  assert.equal(shouldTranslateIncoming("https://example.com/order/1"), false);
  assert.equal(shouldTranslateIncoming("😀👍"), false);
  assert.equal(shouldTranslateIncoming("88392011"), false);
  assert.equal(shouldTranslateIncoming("价格 OK 吗"), false);
  assert.equal(shouldTranslateIncoming("Hey! Just got the cast iron grill pan sample today"), true);
  assert.equal(shouldTranslateIncoming("Please send 20 units by Thursday"), true);
});
