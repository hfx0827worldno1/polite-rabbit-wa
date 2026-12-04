import { userFacingMessage } from "./messages.js";

export const REQUEST_TIMEOUT_MS = 12000;

export class GeminiError extends Error {
  constructor(code, extra = {}) {
    const detail = extra.detail || "";
    super(detail ? `${code}: ${detail}` : code);
    this.name = "GeminiError";
    this.code = code;
    this.status = extra.status;
    this.detail = detail;
  }
}

export function shouldSendLegacyThinkingBudget(model) {
  return String(model || "").toLowerCase().includes("2.5");
}

export function sanitizeDetail(text) {
  let scrubbed = String(text || "").replace(/AIza[0-9A-Za-z_\-]{10,}/g, "[REDACTED_KEY]");
  scrubbed = scrubbed.replace(/AQ\.[0-9A-Za-z._\-]{10,}/g, "[REDACTED_KEY]");
  const compact = scrubbed.replaceAll("\n", " ").trim();
  const chars = Array.from(compact);
  if (chars.length <= 140) return compact;
  return `${chars.slice(0, 138).join("")}…`;
}

export function extractErrorMessage(data) {
  const raw = typeof data === "string" ? data : JSON.stringify(data ?? "");
  try {
    const obj = typeof data === "string" ? JSON.parse(data) : data;
    const err = obj && typeof obj.error === "object" && obj.error ? obj.error : null;
    if (err) {
      const status = typeof err.status === "string" ? err.status : "";
      const message = typeof err.message === "string" ? err.message : "";
      const joined = [status, message].filter(Boolean).join(": ");
      if (joined) return sanitizeDetail(joined);
    }
  } catch {
    // 非 JSON 时用原文做简短说明。
  }
  return sanitizeDetail(raw.trim());
}

export function makeRequest({
  apiKey,
  baseURL,
  model,
  systemPrompt,
  text,
  includeThinking,
  timeout = REQUEST_TIMEOUT_MS,
}) {
  const trimmedBase = String(baseURL || "").trim().replace(/^\/+|\/+$/g, "");
  if (!model || /[\s/?#%]/.test(model)) throw new GeminiError("invalidURL");
  const urlString = `${trimmedBase}/v1beta/models/${model}:generateContent`;
  let url;
  try {
    url = new URL(urlString);
  } catch {
    throw new GeminiError("invalidURL");
  }
  if (!url.host || url.href.includes(apiKey)) throw new GeminiError("invalidURL");
  const generationConfig = { temperature: 0.2 };
  if (includeThinking) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  return {
    url: url.href,
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig,
    },
    timeout,
  };
}

export function unwrap(text) {
  let value = String(text || "").trim();
  if (value.startsWith("```")) {
    value = value.replaceAll("```", "");
    const newline = value.indexOf("\n");
    if (newline !== -1 && newline < 16) value = value.slice(newline + 1);
    value = value.trim();
  }
  const pairs = [["\"", "\""], ["“", "”"], ["'", "'"]];
  for (const [open, close] of pairs) {
    if (value.startsWith(open) && value.endsWith(close) && value.length >= open.length + close.length + 1) {
      value = value.slice(open.length, value.length - close.length).trim();
    }
  }
  return value;
}

export function parseResponse(data) {
  let decoded;
  try {
    decoded = typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    throw new GeminiError("emptyResult");
  }
  const parts = (decoded?.candidates || []).flatMap((candidate) => candidate?.content?.parts || []);
  const nonThought = parts.filter((part) => part?.thought !== true).map((part) => part?.text).filter((part) => part != null);
  const fallback = parts.map((part) => part?.text).filter((part) => part != null);
  const text = (nonThought.length ? nonThought : fallback).join("\n").trim();
  const cleaned = unwrap(text);
  if (!cleaned) throw new GeminiError("emptyResult");
  return cleaned;
}

function includesFolded(haystack, needle) {
  return String(haystack || "").toLowerCase().includes(needle.toLowerCase());
}

export async function send({
  transport,
  apiKey,
  baseURL,
  model,
  systemPrompt,
  text,
  timeout = REQUEST_TIMEOUT_MS,
}) {
  let includeThinking = shouldSendLegacyThinkingBudget(model);
  let didGenericRetry = false;
  while (true) {
    const request = makeRequest({
      apiKey,
      baseURL,
      model,
      systemPrompt,
      text,
      includeThinking,
      timeout,
    });
    let status;
    let data;
    try {
      const response = await transport.send(request);
      status = response.status;
      data = response.data;
    } catch (error) {
      if (error instanceof GeminiError) throw error;
      if (!didGenericRetry) {
        didGenericRetry = true;
        continue;
      }
      throw new GeminiError("network", { detail: sanitizeDetail(error?.message || String(error || "")) });
    }

    if (status >= 200 && status < 300) return parseResponse(data);
    if (status === 429) throw new GeminiError("rateLimited");
    if (status === 401 || status === 403) {
      const detail = extractErrorMessage(data);
      if (includesFolded(detail, "location") || includesFolded(detail, "region")) {
        throw new GeminiError("regionBlocked");
      }
      throw new GeminiError("invalidKey");
    }
    if (status === 400) {
      const rawBody = typeof data === "string" ? data : JSON.stringify(data ?? "");
      const detail = extractErrorMessage(data);
      if (includesFolded(rawBody, "API_KEY_INVALID") || includesFolded(detail, "API key not valid")) {
        throw new GeminiError("invalidKey");
      }
      if (includesFolded(rawBody, "location is not supported") || includesFolded(detail, "location is not supported")) {
        throw new GeminiError("regionBlocked");
      }
      if (includeThinking) {
        includeThinking = false;
        continue;
      }
      throw new GeminiError("rejected", { status: 400, detail });
    }
    const detail = extractErrorMessage(data);
    if (!didGenericRetry && status >= 500) {
      didGenericRetry = true;
      continue;
    }
    throw new GeminiError("rejected", { status, detail });
  }
}

export function createFetchTransport(fetchImpl = globalThis.fetch) {
  return {
    async send(request) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeout || REQUEST_TIMEOUT_MS);
      try {
        const response = await fetchImpl(request.url, {
          method: request.method,
          headers: request.headers,
          body: JSON.stringify(request.body),
          signal: controller.signal,
        });
        return { status: response.status, data: await response.text() };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export { userFacingMessage };
