"""Pure translation rules and bounded, memory-only LRU/TTL cache."""
from __future__ import annotations

import threading
import time
from collections import OrderedDict

from .config import Config, resolve_zh_prompt
from .gemini_client import GeminiClient


def contains_chinese(text: str) -> bool:
    # Match HotkeyPolicy.containsHan exactly, including its U+4E00–U+9FFF range.
    return any("\u4e00" <= character <= "\u9fff" for character in text)


def should_trigger(text: str, hotkey: str) -> bool:
    # The original composer policy leaves pure English unchanged for all hotkeys.
    return hotkey in ("smartTab", "Alt+Enter", "Alt+T") and bool(text.strip()) and contains_chinese(text)


class TranslationCache:
    def __init__(self, maxsize: int = 128, ttl: float = 300, clock=time.monotonic):
        if maxsize < 1 or ttl <= 0:
            raise ValueError("缓存容量和有效期必须为正数。")
        self.maxsize, self.ttl, self.clock = maxsize, ttl, clock
        self._items = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key):
        with self._lock:
            item = self._items.get(key)
            if item is None:
                return None
            expires, value = item
            if self.clock() >= expires:
                del self._items[key]
                return None
            self._items.move_to_end(key)
            return value

    def put(self, key, value):
        with self._lock:
            self._items[key] = (self.clock() + self.ttl, value)
            self._items.move_to_end(key)
            while len(self._items) > self.maxsize:
                self._items.popitem(last=False)

    def clear(self):
        with self._lock:
            self._items.clear()


class Translator:
    def __init__(self, client=None, cache=None):
        self.client = client if client is not None else GeminiClient()
        self.cache = cache if cache is not None else TranslationCache()

    def translate(self, text: str, config: Config, direction: str | None = None) -> str:
        text = text.strip()
        if not text:
            return ""
        direction = direction or ("zh-en" if contains_chinese(text) else "en-zh")
        if direction not in ("zh-en", "en-zh"):
            raise ValueError("翻译方向不正确。")
        prompt = resolve_zh_prompt(config) if direction == "zh-en" else config.prompt_en_to_zh
        key = (config.model, prompt, direction, text)
        cached = self.cache.get(key)
        if cached is not None:
            return cached
        value = self.client.send(api_key=config.api_key, model=config.model,
                                 system_prompt=prompt, text=text)
        self.cache.put(key, value)
        return value
