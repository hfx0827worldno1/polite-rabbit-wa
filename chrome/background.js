import { createTranslator, createMemoryCache } from "./lib/cache.js";
import { BASE_URL, DEFAULT_MODEL, PROMPT_EN_TO_ZH } from "./lib/defaults.js";
import { directionForText } from "./lib/hotkey.js";
import {
  GeminiError,
  REQUEST_TIMEOUT_MS,
  createFetchTransport,
  send,
  userFacingMessage,
} from "./lib/gemini.js";
import { MISSING_KEY } from "./lib/messages.js";
import { normalizeSettings, promptFor, settingsForRequest } from "./lib/settings.js";
import {
  bytesToBase64,
  clipSpeechText,
  requestEdgeSocket,
  requestEdgeSpeech,
  voiceForText,
} from "./lib/speech.js";

const memory = createMemoryCache(400);
const cache = {
  get: (key) => memory.get(key),
  set(key, value) {
    memory.set(key, value);
    schedulePersist();
  },
  load: (entries) => memory.load(entries),
};
const translator = createTranslator(cache);
const transport = createFetchTransport();
const gate = createGate(2);

function createGate(limit) {
  let active = 0;
  const waiters = [];
  return {
    async acquire() {
      if (active < limit) {
        active += 1;
        return;
      }
      await new Promise((resolve) => waiters.push(resolve));
    },
    release() {
      const next = waiters.shift();
      if (next) next();
      else active = Math.max(0, active - 1);
    },
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let persistTimer = 0;
function schedulePersist() {
  if (!chrome.storage?.session) return;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    chrome.storage.session.set({ translationCache: memory.dump() }).catch(() => {});
  }, 200);
}

async function hydrateCache() {
  if (!chrome.storage?.session) return;
  try {
    const stored = await chrome.storage.session.get("translationCache");
    cache.load(stored.translationCache);
  } catch {
    // 浏览器不保留会话缓存时，这次浏览里的内存去重仍然有效。
  }
}

async function readSettings() {
  const stored = await chrome.storage.local.get(null);
  return normalizeSettings(stored);
}

async function translateLive({ text, prompt, model }) {
  const settings = await readSettings();
  const apiKey = settings.apiKey.trim();
  if (!apiKey) throw new GeminiError("invalidKey");
  await gate.acquire();
  try {
    return await send({
      transport,
      apiKey,
      baseURL: settings.baseURL || BASE_URL,
      model: model || settings.model || DEFAULT_MODEL,
      systemPrompt: prompt,
      text,
      timeout: REQUEST_TIMEOUT_MS,
    });
  } finally {
    await sleep(350);
    gate.release();
  }
}

async function handleTranslate(message) {
  const settings = await readSettings();
  const text = String(message?.text || "").trim().slice(0, 5000);
  if (!text) return { ok: false, message: "没有需要翻译的文字" };
  if (!settings.apiKey.trim()) return { ok: false, message: MISSING_KEY };
  const direction = message?.direction === "zh-en" || message?.direction === "en-zh"
    ? message.direction
    : directionForText(text);
  const requestSettings = settingsForRequest(settings, message?.tone);
  try {
    const translated = await translator.translate({
      text,
      direction,
      model: settings.model,
      prompt: promptFor(requestSettings, direction),
      provider: { translate: translateLive },
    });
    return { ok: true, text: translated, direction };
  } catch (error) {
    return { ok: false, message: userFacingMessage(error) };
  }
}

async function handleTest(message) {
  const apiKey = String(message?.apiKey || "").trim();
  if (!apiKey) return { ok: false, message: MISSING_KEY };
  try {
    const text = await send({
      transport,
      apiKey,
      baseURL: typeof message?.baseURL === "string" && message.baseURL.trim() ? message.baseURL.trim() : BASE_URL,
      model: typeof message?.model === "string" && message.model.trim() ? message.model.trim() : DEFAULT_MODEL,
      systemPrompt: PROMPT_EN_TO_ZH,
      text: "Hello",
      timeout: REQUEST_TIMEOUT_MS,
    });
    return { ok: true, message: `连通正常：${text}` };
  } catch (error) {
    return { ok: false, message: userFacingMessage(error) };
  }
}

async function handleSpeak(message) {
  const text = clipSpeechText(message?.text || "");
  if (!text) return { ok: false, reason: "empty" };
  try {
    const audio = await requestEdgeSocket(text);
    return { ok: true, engine: "edge", voice: audio.voice, audioBase64: bytesToBase64(audio.buffer) };
  } catch {
    try {
      const audio = await requestEdgeSpeech(text);
      return { ok: true, engine: "edge", voice: audio.voice, audioBase64: bytesToBase64(audio.buffer) };
    } catch {
      return { ok: false, reason: "edge-unavailable", voice: voiceForText(text) };
    }
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type;
  if (type !== "translate" && type !== "test" && type !== "speak") return false;
  const task = type === "translate" ? handleTranslate(message) : type === "test" ? handleTest(message) : handleSpeak(message);
  task.then(sendResponse, (error) => sendResponse({ ok: false, message: userFacingMessage(error) }));
  return true;
});

hydrateCache();
