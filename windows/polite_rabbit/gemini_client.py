"""Standard-library Gemini transport, matching the original Swift policy."""
from __future__ import annotations

import json
import re
import socket
import urllib.error
import urllib.parse
import urllib.request

from .config import BASE_URL, DEFAULT_MODEL, REQUEST_TIMEOUT


_KEY_RE = re.compile(r"AIza[0-9A-Za-z_\-]{10,}")
_AQ_RE = re.compile(r"AQ\.[0-9A-Za-z._\-]{10,}")


def sanitize_detail(text: str) -> str:
    scrubbed = _AQ_RE.sub("[REDACTED_KEY]", _KEY_RE.sub("[REDACTED_KEY]", text or ""))
    compact = scrubbed.replace("\n", " ").strip()
    if len(compact) <= 140:
        return compact
    return compact[:138] + "…"


def extract_error_message(data: bytes) -> str:
    try:
        obj = json.loads(data)
        err = obj.get("error") if isinstance(obj, dict) else None
        if isinstance(err, dict):
            status = err.get("status") or ""
            message = err.get("message") or ""
            joined = ": ".join(part for part in (str(status), str(message)) if part)
            if joined:
                return sanitize_detail(joined)
    except (ValueError, TypeError, AttributeError):
        pass
    fallback = data.decode("utf-8", errors="replace").strip()
    return sanitize_detail(fallback)


class GeminiError(Exception):
    MESSAGES = {
        "invalid_url": "接口地址或模型名不正确。",
        "invalid_key": "API Key 无效或无权使用此模型，请检查设置。",
        "region_blocked": "当前地区不支持此服务，请检查网络出口。",
        "rate_limited": "请求太频繁或额度已用完，请稍后再试。",
        "timeout": "请求超过 12 秒未响应，请稍后重试。",
        "network": "网络连接失败，请检查网络后重试。",
        "empty_result": "模型没有返回译文，请换段文字重试。",
        "rejected": "服务暂时无法处理请求，请稍后重试或检查模型设置。",
    }

    def __init__(self, code: str, status: int | None = None, detail: str = ""):
        self.code = code
        self.status = status
        self.detail = sanitize_detail(detail) if detail else ""
        message = self.MESSAGES[code]
        if status:
            message += f"（HTTP {status}）"
        if self.detail and code in ("rejected", "network"):
            message += f"：{self.detail}"
        super().__init__(message)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # urllib forwards custom headers; do not leak x-goog-api-key on redirects.
        raise GeminiError("invalid_url")


def make_request(api_key: str, model: str, system_prompt: str, text: str,
                 include_thinking: bool = False, base_url: str = BASE_URL):
    base = base_url.rstrip("/")
    parsed = urllib.parse.urlsplit(base)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or
            parsed.password or parsed.query or parsed.fragment or
            not re.fullmatch(r"[A-Za-z0-9._-]{1,120}", model)):
        raise GeminiError("invalid_url")
    url = f"{base}/v1beta/models/{model}:generateContent"
    if not api_key.strip() or "\r" in api_key or "\n" in api_key:
        raise GeminiError("invalid_key")
    if api_key in url:
        raise GeminiError("invalid_url")
    generation = {"temperature": 0.2}
    if include_thinking:
        generation["thinkingConfig"] = {"thinkingBudget": 0}
    body = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": text}]}],
        "generationConfig": generation,
    }
    return urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode("utf-8"),
                                  headers={"x-goog-api-key": api_key,
                                           "Content-Type": "application/json"}, method="POST")


def parse_response(data: bytes) -> str:
    try:
        decoded = json.loads(data)
        parts = [part for candidate in (decoded.get("candidates") or [])
                 for part in ((candidate.get("content") or {}).get("parts") or [])]
        readable = [p.get("text") for p in parts if p.get("thought") is not True
                    and isinstance(p.get("text"), str)]
        fallback = [p["text"] for p in parts if isinstance(p.get("text"), str)]
        value = "\n".join(readable or fallback).strip()
    except (ValueError, TypeError, AttributeError, KeyError):
        raise GeminiError("empty_result") from None
    if value.startswith("```"):
        value = value.replace("```", "")
        newline = value.find("\n")
        if 0 <= newline < 16:
            value = value[newline + 1:]
        value = value.strip()
    for left, right in (("\"", "\""), ("“", "”"), ("'", "'")):
        if value.startswith(left) and value.endswith(right) and len(value) >= 3:
            value = value[1:-1].strip()
    if not value:
        raise GeminiError("empty_result")
    return value


class GeminiClient:
    def __init__(self, opener=None):
        self.opener = opener or urllib.request.build_opener(_NoRedirect())

    def send(self, api_key: str, system_prompt: str, text: str,
             model: str = DEFAULT_MODEL, base_url: str = BASE_URL,
             timeout: float = REQUEST_TIMEOUT) -> str:
        include_thinking = "2.5" in model.lower()
        did_retry = False
        while True:
            request = make_request(api_key, model, system_prompt, text, include_thinking, base_url)
            try:
                with self.opener.open(request, timeout=timeout) as response:
                    status, data = response.status, response.read()
            except urllib.error.HTTPError as error:
                status = error.code
                try:
                    data = error.read()
                finally:
                    error.close()
            except (urllib.error.URLError, TimeoutError, socket.timeout, OSError) as error:
                reason = getattr(error, "reason", error)
                if not did_retry:
                    did_retry = True
                    continue
                timed_out = isinstance(error, (TimeoutError, socket.timeout)) or isinstance(reason, (TimeoutError, socket.timeout))
                code = "timeout" if timed_out else "network"
                raise GeminiError(code, detail=sanitize_detail(str(reason))) from None
            if 200 <= status < 300:
                return parse_response(data)
            if status == 429:
                raise GeminiError("rate_limited", status)
            raw = data.decode("utf-8", errors="replace")
            folded = raw.lower()
            detail = extract_error_message(data)
            if status in (401, 403):
                code = "region_blocked" if "location" in folded or "region" in folded else "invalid_key"
                raise GeminiError(code, status)
            if status == 400:
                if "api_key_invalid" in folded or "api key not valid" in folded:
                    raise GeminiError("invalid_key", status)
                if "location is not supported" in folded:
                    raise GeminiError("region_blocked", status)
                if include_thinking:
                    include_thinking = False
                    continue
                raise GeminiError("rejected", status, detail)
            if status >= 500 and not did_retry:
                did_retry = True
                continue
            raise GeminiError("rejected", status, detail)
