import assert from "node:assert/strict";
import test from "node:test";
import { cacheKey, createMemoryCache, createTranslator, normalize } from "../lib/cache.js";
import { DEFAULT_MODEL } from "../lib/defaults.js";

test("缓存键会折叠空白和双向控制符", async () => {
  assert.equal(normalize("\u200eHello   there\u202a"), "Hello there");
  const first = await cacheKey({ direction: "en-zh", source: "Hello   there", model: DEFAULT_MODEL, prompt: "p" });
  const second = await cacheKey({ direction: "en-zh", source: "\u200eHello there", model: DEFAULT_MODEL, prompt: "p" });
  const otherPrompt = await cacheKey({ direction: "en-zh", source: "Hello there", model: DEFAULT_MODEL, prompt: "q" });
  assert.equal(first, second);
  assert.notEqual(first, otherPrompt);
});

test("相同句子只请求一次，进行中的重复调用合并", async () => {
  let calls = 0;
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  const provider = {
    async translate({ text }) {
      calls += 1;
      await hold;
      return `中文:${text.trim()}`;
    },
  };
  const translator = createTranslator(createMemoryCache());
  const input = { direction: "en-zh", model: DEFAULT_MODEL, prompt: "prompt-a", provider };
  const pending = Promise.all([
    translator.translate({ ...input, text: "Hello there" }),
    translator.translate({ ...input, text: "Hello   there" }),
  ]);
  const deadline = Date.now() + 500;
  while (calls < 1 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(calls, 1);
  release();
  const [first, second] = await pending;
  assert.equal(first, "中文:Hello there");
  assert.equal(second, first);
  assert.equal(calls, 1);
  const third = await translator.translate({ ...input, text: "Hello there" });
  assert.equal(third, first);
  assert.equal(calls, 1);
});

test("Prompt 不同就重新翻译，失败结果不进缓存", async () => {
  let calls = 0;
  let fail = true;
  const provider = {
    async translate() {
      calls += 1;
      if (fail) {
        fail = false;
        throw new Error("temporary");
      }
      return "ok";
    },
  };
  const translator = createTranslator(createMemoryCache());
  const base = { text: "你好 世界", direction: "zh-en", model: DEFAULT_MODEL, provider };
  await assert.rejects(() => translator.translate({ ...base, prompt: "one" }));
  assert.equal(await translator.translate({ ...base, prompt: "one" }), "ok");
  assert.equal(await translator.translate({ ...base, text: "你好   世界", prompt: "one" }), "ok");
  assert.equal(await translator.translate({ ...base, prompt: "two" }), "ok");
  assert.equal(calls, 3);
});
