import { containsHan } from "./hotkey.js";

export const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
export const CHROMIUM_FULL_VERSION = "143.0.3650.75";
export const SEC_MS_GEC_VERSION = `2-${CHROMIUM_FULL_VERSION}`;
export const EDGE_VOICE_EN = "en-US-AriaNeural";
export const EDGE_VOICE_EN_ALT = "en-US-AndrewMultilingualNeural";
export const EDGE_VOICE_ZH = "zh-CN-XiaoxiaoNeural";
export const EDGE_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
export const EDGE_HTTP_ENDPOINT = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1";
const WIN_EPOCH = 11644473600;

export function voiceForText(text) {
  return containsHan(text) ? EDGE_VOICE_ZH : EDGE_VOICE_EN;
}

export function escapeSsml(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildSsml(text, voice = voiceForText(text)) {
  const lang = String(voice).toLowerCase().startsWith("zh") ? "zh-CN" : "en-US";
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${voice}"><prosody rate="+0%" pitch="+0Hz">${escapeSsml(text)}</prosody></voice></speak>`;
}

export function clipSpeechText(text, max = 800) {
  const value = String(text || "").trim();
  if (value.length <= max) return value;
  const slice = value.slice(0, max);
  const end = Math.max(
    slice.lastIndexOf("。"),
    slice.lastIndexOf("."),
    slice.lastIndexOf("!"),
    slice.lastIndexOf("？"),
    slice.lastIndexOf("?"),
  );
  if (end > 40) return slice.slice(0, end + 1);
  return slice;
}

/** 与 edge-tts 相同：把 Unix 时间折到 5 分钟窗口，再换成 Windows tick 字符串。 */
export function secMsGecMaterial(unixSeconds) {
  let ticks = Number(unixSeconds) + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks *= 1e7;
  return ticks.toFixed(0);
}

// Sec-MS-GEC v2 摘要移植自 Bob Edge TTS 插件（基于 rany2/edge-tts 7.4.2）。
function u32(x) {
  return x >>> 0;
}

function rotr(x, n) {
  return u32((x >>> n) | (x << (32 - n)));
}

function rol16(x) {
  return u32((x << 16) | (x >>> 16));
}

// SHA-256 压缩核心（标准实现）+ edge-tts 定制摘要

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

// 标准 SHA-256 初始状态（edge-tts 定制摘要里叫 _SHA256_INITIAL，
// 用作第一块的前馈相加值）。
const SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
];

// 定制摘要的变形初始状态（edge-tts drm.py: _SHA256_STATE）。
const CUSTOM_SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a, 0x6c006f49, 0x04bd35ab,
  0xfeb0a7e4, 0x03effbd2,
];

// 定制摘要第一块消息扩展的基底（edge-tts drm.py: _SHA256_SCHEDULE）。
const CUSTOM_SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba, 0xa622ee8c, 0xd1dd9491,
  0xc0dd25a0, 0xf9e70ab6, 0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
];

const CUSTOM_ADJUSTMENT = 0xc9dc06a7; // 同时替换第一块第 14 轮的 K 常量
const CUSTOM_SIGMA0_ADJUSTMENT = 0x059c0b80;
const CUSTOM_SIGMA1_ADJUSTMENT = 0x000b92c0;

function sigma0(x) {
  return u32(rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3));
}

function sigma1(x) {
  return u32(rotr(x, 17) ^ rotr(x, 19) ^ (x >>> 10));
}

function bigSigma0(x) {
  return u32(rotr(x, 2) ^ rotr(x, 13) ^ rotr(x, 22));
}

function bigSigma1(x) {
  return u32(rotr(x, 6) ^ rotr(x, 11) ^ rotr(x, 25));
}

// 标准 SHA-256 的 64 轮压缩。firstRound > 0 时从中间轮次续跑
// （定制摘要第一块从第 14 轮开始，且第 14 轮常量被替换）。
function sha256Rounds(state, w, firstRound) {
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = firstRound; i < 64; i++) {
    const k = firstRound === 14 && i === 14 ? CUSTOM_ADJUSTMENT : SHA256_K[i];
    const ch = u32(g ^ (e & (f ^ g)));
    const t1 = u32(h + bigSigma1(e) + ch + k + w[i]);
    const maj = u32((a & b) | (c & (a | b)));
    const t2 = u32(bigSigma0(a) + maj);
    h = g;
    g = f;
    f = e;
    e = u32(d + t1);
    d = c;
    c = b;
    b = a;
    a = u32(t1 + t2);
  }
  return [a, b, c, d, e, f, g, h];
}

// 标准 SHA-256 消息扩展（定制摘要的后续块也用它）。
function expandSchedule(words, firstWord) {
  for (let i = firstWord; i < 64; i++) {
    words[i] = u32(
      sigma1(words[i - 2]) + words[i - 7] + sigma0(words[i - 15]) + words[i - 16]
    );
  }
}

// 定制摘要的第一块初始化（移植 _sha256_init）：
// 前 7 字节数据以特殊方式装入消息字，扩展被多处变形，
// 压缩从第 14 轮起跑，前馈相加的是标准初始状态。
function customSha256Init(data) {
  const words = [];
  for (let i = 0; i < 14; i++) words.push(0);
  words.push(u32((data[0] << 16) | (data[1] << 8) | data[2]));
  words.push(u32((data[3] << 24) | (data[4] << 16) | (data[5] << 8) | data[6]));
  for (let index = 16; index < 30; index++) {
    let value = CUSTOM_SHA256_SCHEDULE[index - 16];
    if (index - 2 >= 14) {
      value +=
        index === 16
          ? u32(sigma1(words[index - 2]) ^ CUSTOM_SIGMA1_ADJUSTMENT)
          : sigma1(words[index - 2]);
    }
    if (index - 7 >= 14) {
      value += words[index - 7];
    }
    if (index - 15 >= 14) {
      value +=
        index === 29
          ? u32(sigma0(words[index - 15]) ^ CUSTOM_SIGMA0_ADJUSTMENT)
          : sigma0(words[index - 15]);
    }
    words.push(u32(value));
  }
  words.push(
    u32(
      sigma1(words[28]) +
        words[23] +
        sigma0(words[15]) +
        words[14] +
        CUSTOM_ADJUSTMENT -
        SHA256_K[14]
    )
  );
  expandSchedule(words, 31);
  const working = sha256Rounds(CUSTOM_SHA256_STATE, words, 14);
  const out = [];
  for (let i = 0; i < 8; i++) out.push(u32(SHA256_INITIAL[i] + working[i]));
  return out;
}

// 定制摘要（移植 _sha256_digest）：输入字节数组，输出 32 字节数组。
// 填充方式也很特别：总长度按 57 + len(data) 计算。
function customSha256Digest(data) {
  const state = customSha256Init(data);
  const length = 57 + data.length;
  let padded = data.slice(7);
  padded.push(0x80);
  const zeros = (((55 - length) % 64) + 64) % 64;
  for (let i = 0; i < zeros; i++) padded.push(0);
  const bitLength = length * 8;
  const lengthBytes = [];
  let tmp = bitLength;
  for (let i = 7; i >= 0; i--) {
    lengthBytes[i] = tmp % 256;
    tmp = Math.floor(tmp / 256);
  }
  padded = padded.concat(lengthBytes);
  for (let offset = 0; offset < padded.length; offset += 64) {
    const words = [];
    for (let i = 0; i < 16; i++) {
      const o = offset + i * 4;
      words.push(
        u32(
          (padded[o] << 24) |
            (padded[o + 1] << 16) |
            (padded[o + 2] << 8) |
            padded[o + 3]
        )
      );
    }
    expandSchedule(words, 16);
    const working = sha256Rounds(state, words, 0);
    for (let j = 0; j < 8; j++) state[j] = u32(state[j] + working[j]);
  }
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push(
      (state[i] >>> 24) & 0xff,
      (state[i] >>> 16) & 0xff,
      (state[i] >>> 8) & 0xff,
      state[i] & 0xff
    );
  }
  return out;
}

// CS64 校验和（移植 _cs64_digest）

// 每项为 [系数, 偏移]（edge-tts drm.py: _CS64_COEFFICIENTS）。
const CS64_COEFFICIENTS = [
  [0xe82e91b1, 0xb32700d0], [0x44de24c6, 0x88dff51d], [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf], [0x8d1ec211, 0xd405b4d5], [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6], [0xf0a5b9d5, 0x82b2c1fb], [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464], [0xbed20560, 0x3c3c74f3], [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1], [0xcb49e3c6, 0xc5626167],
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJUSTMENT0 = 0xf2f90b1a;
const CS64_ADJUSTMENT1 = 0x0b1a0000;

// 字节数组按小端切成 32 位字，补 0 到 4 字节对齐，奇数个再补一个 0。
function wordsLE4Even(data) {
  const padded = data.slice();
  while (padded.length % 4 !== 0) padded.push(0);
  const words = [];
  for (let i = 0; i < padded.length; i += 4) {
    words.push(
      u32(
        padded[i] |
          (padded[i + 1] << 8) |
          (padded[i + 2] << 16) |
          (padded[i + 3] << 24)
      )
    );
  }
  if (words.length % 2 === 1) words.push(0);
  return words;
}

// 输入原始数据字节数组与定制摘要（32 字节），输出 [wordA, wordB]。
// 所有 32 位乘法用 Math.imul 取低 32 位，与 Python 的大整数运算后掩码等价。
function cs64Digest(data, digest) {
  const keyA = u32(digest[0] | (digest[1] << 8) | (digest[2] << 16) | (digest[3] << 24)) | 1;
  const keyB = u32(digest[4] | (digest[5] << 8) | (digest[6] << 16) | (digest[7] << 24)) | 1;
  const factors = [
    u32(Math.imul(keyA, CS64_FACTOR)),
    u32(Math.imul(keyB, CS64_FACTOR)),
  ];
  const keys = [keyA, keyB];
  const terms = [];
  const offsets = [];
  for (let i = 0; i < CS64_COEFFICIENTS.length; i++) {
    terms.push(u32(Math.imul(CS64_COEFFICIENTS[i][0], factors[i % 2])));
    offsets.push(CS64_COEFFICIENTS[i][1]);
  }
  const dataWords = wordsLE4Even([0].concat(data));
  for (let i = 0; i < dataWords.length; i++) {
    const word = dataWords[i];
    let term = Math.imul(word, keys[i % 2]);
    let off = Math.imul(rol16(word), i % 2 === 0 ? 0xef0569fb : 0xc31713db);
    if (i === 0) {
      term += Math.imul(CS64_ADJUSTMENT0, factors[0]);
      off += CS64_ADJUSTMENT1;
    }
    terms.push(u32(term));
    offsets.push(u32(off));
  }
  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16(u32(offsets[i] + x));
    let q = u32(Math.imul(t, 0x76f50f34));
    swapAcc += u32(Math.imul(rol16(q), 0xc3efea97) + q);
    t = rol16(u32(offsets[i + 1] + y));
    q = u32(Math.imul(t, 0x1881ce3c));
    swapLast = u32(Math.imul(rol16(q), 0x35bd1ec9) + q);
    swapAcc = u32(swapAcc + swapLast);

    state = u32(Math.imul(state, keyA) + x);
    state = u32(Math.imul(rol16(state), 0xcf98b111));
    state = u32(Math.imul(rol16(state), 0x87085b9f));
    state = u32(Math.imul(rol16(state), 0x12ceb96d));
    state = u32(Math.imul(rol16(state), 0x257e1d83));
    acc += state;
    t = u32(Math.imul(state, keyB) + y);
    t = u32(Math.imul(rol16(t), 0xa27416f5));
    t = u32(Math.imul(rol16(t), 0xd38396ff));
    state = u32(Math.imul(rol16(u32(Math.imul(rol16(t), 0x7c932b89))), 0xbfa49f69));
    acc = u32(acc + state);
  }
  return [u32(swapLast ^ state), u32(swapAcc ^ acc)];
}

// 十六进制编码

function bytesToHex(bytes) {
  return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function wordToHexLE(word) {
  return bytesToHex([
    word & 0xff,
    (word >>> 8) & 0xff,
    (word >>> 16) & 0xff,
    (word >>> 24) & 0xff,
  ]);
}

function generateSecMsGecV2(unixSeconds, token) {
  const bytes = Array.from(new TextEncoder().encode(`${secMsGecMaterial(unixSeconds)}${token}`));
  const digest = customSha256Digest(bytes);
  const [low, high] = cs64Digest(bytes, digest);
  return `${wordToHexLE(low)}${wordToHexLE(high)}-${bytesToHex(digest)}`.toUpperCase();
}

export async function secMsGec(unixSeconds, token = TRUSTED_CLIENT_TOKEN) {
  return generateSecMsGecV2(unixSeconds, token);
}

export function edgeSpeechUrl(gec) {
  const url = new URL(EDGE_HTTP_ENDPOINT);
  url.searchParams.set("TrustedClientToken", TRUSTED_CLIENT_TOKEN);
  url.searchParams.set("Sec-MS-GEC", gec);
  url.searchParams.set("Sec-MS-GEC-Version", SEC_MS_GEC_VERSION);
  return url.toString();
}

export function edgeDateString(date = new Date()) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const pad = (value) => String(value).padStart(2, "0");
  return `${days[date.getUTCDay()]} ${months[date.getUTCMonth()]} ${pad(date.getUTCDate())} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}

export function speechConfigMessage(dateString) {
  const config = {
    context: {
      synthesis: {
        audio: {
          metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
          outputFormat: EDGE_OUTPUT_FORMAT,
        },
      },
    },
  };
  return `X-Timestamp:${dateString}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n${JSON.stringify(config)}\r\n`;
}

export function ssmlMessage(requestId, dateString, ssml) {
  return `X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${dateString}Z\r\nPath:ssml\r\n\r\n${ssml}`;
}

export function edgeSocketUrl(gec, connectionId) {
  const url = new URL("wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1");
  url.searchParams.set("TrustedClientToken", TRUSTED_CLIENT_TOKEN);
  url.searchParams.set("ConnectionId", connectionId);
  url.searchParams.set("Sec-MS-GEC", gec);
  url.searchParams.set("Sec-MS-GEC-Version", SEC_MS_GEC_VERSION);
  return url.toString();
}

export async function buildEdgeSocketScript(text, now = Date.now() / 1000) {
  const voice = voiceForText(text);
  const date = edgeDateString(new Date(now * 1000));
  const gec = await secMsGec(now);
  const connectionId = crypto.randomUUID().replaceAll("-", "");
  const requestId = crypto.randomUUID().replaceAll("-", "");
  return {
    voice,
    url: edgeSocketUrl(gec, connectionId),
    messages: [speechConfigMessage(date), ssmlMessage(requestId, date, buildSsml(text, voice))],
  };
}

export function extractAudioFromFrame(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < 2) return null;
  const headerLength = (bytes[0] << 8) | bytes[1];
  if (headerLength + 2 > bytes.length) return null;
  const header = new TextDecoder().decode(bytes.subarray(2, 2 + headerLength));
  if (!/Path\s*:\s*audio/i.test(header)) return null;
  return bytes.subarray(2 + headerLength);
}

function concatBytes(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function collectEdgeAudio(script, socketFactory, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    let socket;
    let settled = false;
    const chunks = [];
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket?.close?.(); } catch { /* 连接已经结束 */ }
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error("timeout")), timeoutMs);
    try {
      socket = socketFactory(script.url);
    } catch (error) {
      finish(error);
      return;
    }
    if (socket && "binaryType" in socket) socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      try {
        for (const message of script.messages) socket.send(message);
      } catch (error) {
        finish(error);
      }
    };
    socket.onmessage = (event) => {
      if (typeof event.data === "string") {
        if (event.data.includes("Path:turn.end")) {
          if (!chunks.length) finish(new Error("empty-audio"));
          else finish(null, concatBytes(chunks));
        }
        return;
      }
      const audio = extractAudioFromFrame(event.data);
      if (audio?.length) chunks.push(audio);
    };
    socket.onerror = () => finish(new Error("edge-socket"));
  });
}

export async function requestEdgeSpeech(text, {
  fetchImpl = globalThis.fetch,
  now = () => Date.now() / 1000,
} = {}) {
  const spoken = clipSpeechText(text);
  const voice = voiceForText(spoken);
  const ssml = buildSsml(spoken, voice);
  const once = async (skew) => {
    const gec = await secMsGec(now() + skew);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      return await fetchImpl(edgeSpeechUrl(gec), {
        method: "POST",
        headers: {
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": EDGE_OUTPUT_FORMAT,
        },
        body: ssml,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };
  let response = await once(0);
  if (response.status === 403) {
    const dateHeader = response.headers?.get?.("date");
    const server = dateHeader ? Date.parse(dateHeader) / 1000 : NaN;
    if (Number.isFinite(server)) response = await once(server - now());
  }
  if (!response.ok) {
    const error = new Error("edge-tts");
    error.status = response.status;
    throw error;
  }
  const buffer = await response.arrayBuffer();
  if (!buffer || buffer.byteLength < 32) throw new Error("empty-audio");
  return { voice, buffer };
}

export async function requestEdgeSocket(text, socketFactory = (url) => new WebSocket(url)) {
  const script = await buildEdgeSocketScript(clipSpeechText(text));
  const buffer = await collectEdgeAudio(script, socketFactory);
  if (!buffer?.byteLength) throw new Error("empty-audio");
  return { voice: script.voice, buffer };
}

const EN_PATTERNS = [/aria/i, /andrew/i, /jenny/i, /guy/i, /emma/i, /google us english/i, /samantha/i, /en-US/i];
const ZH_PATTERNS = [/xiaoxiao/i, /xiaoyi/i, /yunxi/i, /yunyang/i, /zh-CN/i, /^zh/i];

export function pickBrowserVoice(voices, text) {
  const chinese = containsHan(text);
  const patterns = chinese ? ZH_PATTERNS : EN_PATTERNS;
  let best = null;
  let bestScore = Infinity;
  for (const voice of voices || []) {
    const blob = `${voice?.name || ""} ${voice?.lang || ""}`;
    const lang = String(voice?.lang || "").toLowerCase();
    const langOk = chinese ? lang.startsWith("zh") : lang.startsWith("en");
    let score = langOk ? 100 : 200;
    patterns.forEach((pattern, index) => {
      if (pattern.test(blob)) score = Math.min(score, index);
    });
    if (score < bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return best;
}

/**
 * 先试 Edge 神经网络语音，失败再试浏览器语音。两种都失败时返回原因，不向外抛错。
 */
export async function speakText(text, engines = {}) {
  const spoken = clipSpeechText(text);
  if (!spoken) return { ok: false, reason: "empty" };
  const voice = voiceForText(spoken);
  if (typeof engines.edge === "function") {
    try {
      await engines.edge(spoken, voice);
      return { ok: true, engine: "edge", voice };
    } catch {
      // 在线拟人声不可用时，改用浏览器自带声音。
    }
  }
  if (typeof engines.browser === "function") {
    try {
      await engines.browser(spoken, voice);
      return { ok: true, engine: "browser", voice };
    } catch {
      // 下面统一返回温和失败。
    }
  }
  return { ok: false, reason: "unavailable", voice };
}

export function bytesToBase64(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}
