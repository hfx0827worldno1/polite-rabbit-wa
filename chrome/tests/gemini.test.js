import assert from "node:assert/strict";
import test from "node:test";
import { BASE_URL, DEFAULT_MODEL, PROMPT_EN_TO_ZH } from "../lib/defaults.js";
import {
  GeminiError,
  REQUEST_TIMEOUT_MS,
  extractErrorMessage,
  parseResponse,
  sanitizeDetail,
  send,
  unwrap,
} from "../lib/gemini.js";
import { userFacingMessage } from "../lib/messages.js";

const okBody = JSON.stringify({
  candidates: [{ content: { parts: [{ text: "\"没问题，周四前寄出\"" }] } }],
});

function scripted(scripts) {
  const requests = [];
  let index = 0;
  return {
    requests,
    async send(request) {
      requests.push(structuredClone(request));
      const script = scripts[Math.min(index, scripts.length - 1)];
      index += 1;
      if (script.throw) throw script.throw;
      return { status: script.status, data: script.data };
    },
  };
}

function call(transport, extra = {}) {
  return send({
    transport,
    apiKey: "AQ.unit-test-key",
    baseURL: BASE_URL,
    model: DEFAULT_MODEL,
    systemPrompt: PROMPT_EN_TO_ZH,
    text: "Please ship it",
    ...extra,
  });
}

test("请求走 header 里的 Key，3.5 不带 thinking，12 秒超时", async () => {
  const transport = scripted([{ status: 200, data: okBody }]);
  const text = await call(transport);
  assert.equal(text, "没问题，周四前寄出");
  assert.equal(transport.requests.length, 1);
  const request = transport.requests[0];
  const url = new URL(request.url);
  assert.equal(url.host, "generativelanguage.googleapis.com");
  assert.equal(url.pathname, "/v1beta/models/gemini-3.5-flash-lite:generateContent");
  assert.equal(url.search, "");
  assert.equal(request.url.includes("AQ.unit-test-key"), false);
  assert.equal(request.headers["x-goog-api-key"], "AQ.unit-test-key");
  assert.equal(request.timeout, REQUEST_TIMEOUT_MS);
  assert.equal(REQUEST_TIMEOUT_MS, 12000);
  assert.equal(request.body.generationConfig.temperature, 0.2);
  assert.equal(request.body.generationConfig.thinkingConfig, undefined);
  assert.equal(request.body.systemInstruction.parts[0].text, PROMPT_EN_TO_ZH);
});

test("2.5 的 400 会去掉 thinking 再试一次", async () => {
  const rejected = JSON.stringify({ error: { status: "INVALID_ARGUMENT", message: "Request contains an invalid argument." } });
  const transport = scripted([{ status: 400, data: rejected }, { status: 200, data: okBody }]);
  const text = await call(transport, { model: "gemini-2.5-flash-lite" });
  assert.equal(text, "没问题，周四前寄出");
  assert.equal(transport.requests.length, 2);
  assert.equal(transport.requests[0].body.generationConfig.thinkingConfig.thinkingBudget, 0);
  assert.equal(transport.requests[1].body.generationConfig.thinkingConfig, undefined);
});

test("429 不重试", async () => {
  const transport = scripted([{ status: 429, data: "{\"error\":\"rate\"}" }]);
  await assert.rejects(call(transport), (error) => error instanceof GeminiError && error.code === "rateLimited");
  assert.equal(transport.requests.length, 1);
  assert.equal(userFacingMessage(new GeminiError("rateLimited")), "免费额度暂时限流，稍后自动恢复");
});

test("401 和 403 区分无效 Key 与地区限制", async () => {
  const invalid = JSON.stringify({ error: { status: "PERMISSION_DENIED", message: "Request had invalid authentication credentials." } });
  const region = JSON.stringify({ error: { status: "PERMISSION_DENIED", message: "User region is not supported." } });
  for (const status of [401, 403]) {
    const bad = scripted([{ status, data: invalid }]);
    await assert.rejects(call(bad), (error) => error.code === "invalidKey");
    assert.equal(bad.requests.length, 1);
    const blocked = scripted([{ status, data: region }]);
    await assert.rejects(call(blocked), (error) => error.code === "regionBlocked");
    assert.equal(blocked.requests.length, 1);
  }
  assert.equal(userFacingMessage(new GeminiError("invalidKey")), "API Key 无效，请核对是否完整复制了 Google AI Studio 密钥");
  assert.equal(userFacingMessage(new GeminiError("regionBlocked")), "当前代理节点地区不被 Gemini 支持，请切美区或日区节点");
});

test("400 识别无效 Key 和地区，且不再当作 thinking 重试", async () => {
  const badKey = JSON.stringify({
    error: {
      code: 400,
      message: "API key not valid. Please pass a valid API key.",
      status: "INVALID_ARGUMENT",
      details: [{ reason: "API_KEY_INVALID" }],
    },
  });
  const badKeyTransport = scripted([{ status: 400, data: badKey }]);
  await assert.rejects(call(badKeyTransport, { model: "gemini-2.5-flash-lite" }), (error) => error.code === "invalidKey");
  assert.equal(badKeyTransport.requests.length, 1);

  const region = JSON.stringify({ error: { code: 400, message: "User location is not supported for the API use.", status: "FAILED_PRECONDITION" } });
  const regionTransport = scripted([{ status: 400, data: region }]);
  await assert.rejects(call(regionTransport), (error) => error.code === "regionBlocked");
  assert.equal(regionTransport.requests.length, 1);

  const generic = scripted([{ status: 400, data: "{\"error\":{\"status\":\"INVALID_ARGUMENT\",\"message\":\"bad request\"}}" }]);
  await assert.rejects(call(generic), (error) => error.code === "rejected" && error.status === 400);
  assert.equal(generic.requests.length, 1);
});

test("5xx 只重试一次，网络错误同样只重试一次", async () => {
  const recovered = scripted([{ status: 500, data: "{\"error\":{\"message\":\"busy\"}}" }, { status: 200, data: okBody }]);
  assert.equal(await call(recovered), "没问题，周四前寄出");
  assert.equal(recovered.requests.length, 2);

  const failed = scripted([{ status: 503, data: "" }, { status: 503, data: "" }]);
  await assert.rejects(call(failed), (error) => error.code === "rejected" && error.status === 503);
  assert.equal(failed.requests.length, 2);
  assert.equal(userFacingMessage(new GeminiError("rejected", { status: 503, detail: "" })), "接口拒绝（HTTP 503），请检查模型名与 Key");

  const flaky = scripted([{ throw: new Error("socket down") }, { status: 200, data: okBody }]);
  assert.equal(await call(flaky), "没问题，周四前寄出");
  assert.equal(flaky.requests.length, 2);

  const down = scripted([
    { throw: new Error("nope AIzaSyA1234567890 extra") },
    { throw: new Error("nope AIzaSyA1234567890 extra") },
  ]);
  await assert.rejects(call(down), (error) => {
    assert.equal(error.code, "network");
    assert.equal(error.detail.includes("AIza"), false);
    assert.equal(error.detail.includes("[REDACTED_KEY]"), true);
    return true;
  });
  assert.equal(down.requests.length, 2);
});

test("解析时丢掉思考片段、代码围栏和引号，并抹掉 Key", () => {
  const mixed = JSON.stringify({
    candidates: [{ content: { parts: [{ text: "secret", thought: true }, { text: "```zh\n没问题\n```" }] } }],
  });
  assert.equal(parseResponse(mixed), "没问题");
  assert.equal(unwrap("“你好”"), "你好");
  assert.throws(() => parseResponse("{\"candidates\":[]}"), (error) => error.code === "emptyResult");
  const long = `x${"y".repeat(180)}`;
  assert.equal(sanitizeDetail(long).endsWith("…"), true);
  assert.equal(Array.from(sanitizeDetail(long)).length, 139);
  assert.equal(extractErrorMessage("{\"error\":{\"status\":\"INVALID_ARGUMENT\",\"message\":\"API key not valid\"}}"), "INVALID_ARGUMENT: API key not valid");
  assert.equal(sanitizeDetail("token AQ.abcdefghijklmnop"), "token [REDACTED_KEY]");
  assert.equal(userFacingMessage(new GeminiError("emptyResult")), "这条暂时没翻译成，请稍后再试");
  assert.equal(userFacingMessage(new GeminiError("network", { detail: "" })), "网络不太稳定，翻译没成功");
  assert.equal(userFacingMessage(new GeminiError("rejected", { status: 400, detail: "bad request" })), "接口拒绝（HTTP 400）：bad request");
});
