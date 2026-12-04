import assert from "node:assert/strict";
import test from "node:test";
import {
  EDGE_VOICE_EN,
  EDGE_VOICE_ZH,
  SEC_MS_GEC_VERSION,
  buildEdgeSocketScript,
  buildSsml,
  clipSpeechText,
  collectEdgeAudio,
  edgeSpeechUrl,
  extractAudioFromFrame,
  pickBrowserVoice,
  requestEdgeSpeech,
  secMsGec,
  secMsGecMaterial,
  speakText,
  voiceForText,
} from "../lib/speech.js";

test("英文用 Aria，中文用晓晓，SSML 会转义", () => {
  assert.equal(voiceForText("Please ship it Thursday"), EDGE_VOICE_EN);
  assert.equal(voiceForText("样品很好"), EDGE_VOICE_ZH);
  assert.equal(voiceForText("ok 好"), EDGE_VOICE_ZH);
  const ssml = buildSsml(`a<b>&"c"'`, EDGE_VOICE_EN);
  assert.equal(ssml.includes("en-US-AriaNeural"), true);
  assert.equal(ssml.includes("a&lt;b&gt;&amp;&quot;c&quot;&apos;"), true);
  assert.equal(ssml.includes("a<b>"), false);
});

test("Sec-MS-GEC v2 与 Bob 的 5 分钟测试向量一致，地址里没有 Gemini Key", async () => {
  assert.equal(secMsGecMaterial(1_700_000_000), "133444734000000000");
  assert.match(SEC_MS_GEC_VERSION, /^2-/);
  assert.equal(SEC_MS_GEC_VERSION, "2-143.0.3650.75");
  const gec = await secMsGec(1_700_000_000, "unit-edge-client");
  assert.match(gec, /^[0-9A-F]{16}-[0-9A-F]{64}$/);
  assert.equal(gec, "315916D72576FB6D-7514128C520C2233A82D998CC07A386A29B4501E36E7115B9340BF090F9D20E5");
  assert.equal(await secMsGec(1_700_000_099, "unit-edge-client"), gec);
  assert.notEqual(await secMsGec(1_700_000_100, "unit-edge-client"), gec);
  const url = new URL(edgeSpeechUrl(gec));
  assert.equal(url.hostname, "speech.platform.bing.com");
  assert.deepEqual([...url.searchParams.keys()], ["TrustedClientToken", "Sec-MS-GEC", "Sec-MS-GEC-Version"]);
  assert.equal(url.searchParams.get("Sec-MS-GEC"), gec);
  assert.equal(url.searchParams.get("Sec-MS-GEC-Version"), SEC_MS_GEC_VERSION);
  assert.equal(url.href.includes("AIza"), false);
  assert.equal(url.href.includes("unit-gemini-key"), false);
});

test("Edge 请求带声线且不携带 Gemini Key，403 会按服务器时间重试一次", async () => {
  let calls = 0;
  let seen = "";
  const audio = await requestEdgeSpeech("Hello there", {
    now: () => 1_700_000_000,
    fetchImpl: async (url, init) => {
      calls += 1;
      seen += url + init.body;
      if (calls === 1) {
        return { ok: false, status: 403, headers: { get: () => "Thu, 03 Dec 2026 00:00:00 GMT" }, arrayBuffer: async () => new ArrayBuffer(0) };
      }
      return { ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => new Uint8Array(64).buffer };
    },
  });
  assert.equal(calls, 2);
  assert.equal(audio.voice, EDGE_VOICE_EN);
  assert.equal(seen.includes("en-US-AriaNeural"), true);
  assert.equal(seen.includes("unit-gemini-key"), false);

  await assert.rejects(() => requestEdgeSpeech("你好", {
    now: () => 1_700_000_000,
    fetchImpl: async () => ({ ok: false, status: 403, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) }),
  }));
});

test("套接字音频帧能拼回来，失败时落到浏览器语音且不抛错", async () => {
  const header = new TextEncoder().encode("Path:audio\r\n");
  const payload = new TextEncoder().encode("hello-audio-bytes");
  const frame = new Uint8Array(2 + header.length + payload.length);
  frame[0] = header.length >> 8;
  frame[1] = header.length & 0xff;
  frame.set(header, 2);
  frame.set(payload, 2 + header.length);
  assert.equal(new TextDecoder().decode(extractAudioFromFrame(frame)), "hello-audio-bytes");

  const script = await buildEdgeSocketScript("Ship the samples", 1_700_000_000);
  assert.equal(script.voice, EDGE_VOICE_EN);
  assert.equal(new URL(script.url).searchParams.get("Sec-MS-GEC-Version"), SEC_MS_GEC_VERSION);
  assert.equal(script.url.includes("unit-gemini-key"), false);
  assert.equal(script.messages[0].includes("Path:speech.config"), true);
  assert.equal(script.messages[1].includes("Path:ssml"), true);
  assert.equal(script.messages[1].includes(EDGE_VOICE_EN), true);

  const audio = await collectEdgeAudio(script, () => {
    const socket = { sent: [], send(message) { this.sent.push(message); }, close() {}, binaryType: "" };
    queueMicrotask(() => {
      socket.onopen();
      socket.onmessage({ data: frame.buffer });
      socket.onmessage({ data: "Path:turn.end\r\n" });
    });
    return socket;
  });
  assert.equal(new TextDecoder().decode(audio), "hello-audio-bytes");

  let edgeCalls = 0;
  let browserCalls = 0;
  const fallback = await speakText("Hello", {
    edge: async () => { edgeCalls += 1; throw new Error("offline"); },
    browser: async (_text, voice) => { browserCalls += 1; assert.equal(voice, EDGE_VOICE_EN); },
  });
  assert.deepEqual(fallback, { ok: true, engine: "browser", voice: EDGE_VOICE_EN });
  assert.equal(edgeCalls, 1);
  assert.equal(browserCalls, 1);

  const primary = await speakText("你好", {
    edge: async (_text, voice) => { assert.equal(voice, EDGE_VOICE_ZH); },
    browser: async () => { throw new Error("should not run"); },
  });
  assert.equal(primary.engine, "edge");

  const empty = await speakText("   ", {
    edge: async () => { throw new Error("no"); },
    browser: async () => { throw new Error("no"); },
  });
  assert.equal(empty.reason, "empty");

  const unavailable = await speakText("Hi", {
    edge: async () => { throw new Error("no"); },
    browser: async () => { throw new Error("no"); },
  });
  assert.deepEqual(unavailable, { ok: false, reason: "unavailable", voice: EDGE_VOICE_EN });
});

test("浏览器声线优先 Aria / Andrew / 晓晓", () => {
  const voices = [
    { name: "Google US English", lang: "en-US" },
    { name: "Microsoft Andrew Online (Natural) - English (United States)", lang: "en-US" },
    { name: "Microsoft Aria Online (Natural) - English (United States)", lang: "en-US" },
    { name: "Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)", lang: "zh-CN" },
  ];
  assert.equal(pickBrowserVoice(voices, "Hello").name.includes("Aria"), true);
  assert.equal(pickBrowserVoice(voices.slice(0, 2), "Hello").name.includes("Andrew"), true);
  assert.equal(pickBrowserVoice(voices, "你好").name.includes("Xiaoxiao"), true);
  assert.equal(clipSpeechText("短句"), "短句");
});
