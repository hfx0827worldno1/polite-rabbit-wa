import { stripBidi } from "./filter.js";
import { sha256Hex } from "./hash.js";

export function normalize(text) {
  return stripBidi(text).normalize("NFC").split(/\s+/u).filter(Boolean).join(" ");
}

export async function cacheKey({ direction, source, model, prompt }) {
  const promptDigest = await sha256Hex(prompt);
  return sha256Hex(`${direction}|${normalize(source)}|${model}|${promptDigest}`);
}

export function createMemoryCache(capacity = 400) {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const value = map.get(key);
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      if (map.has(key)) map.delete(key);
      map.set(key, value);
      while (map.size > capacity) map.delete(map.keys().next().value);
    },
    dump() {
      return [...map.entries()];
    },
    load(entries) {
      if (!Array.isArray(entries)) return;
      for (const entry of entries) {
        if (Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "string") {
          this.set(entry[0], entry[1]);
        }
      }
    },
  };
}

export function createTranslator(cache) {
  const inflight = new Map();
  return {
    async translate({ text, direction, model, prompt, provider }) {
      const source = normalize(text || "");
      if (!source) return "";
      const pendingKey = `${direction}|${source}|${model}|${prompt}`;
      const existing = inflight.get(pendingKey);
      if (existing) return existing;
      const job = (async () => {
        const key = await cacheKey({ direction, source, model, prompt });
        const hit = cache.get(key);
        if (hit != null) return hit;
        const translated = await provider.translate({ text, prompt, model });
        cache.set(key, translated);
        return translated;
      })();
      inflight.set(pendingKey, job);
      try {
        return await job;
      } finally {
        inflight.delete(pendingKey);
      }
    },
  };
}
