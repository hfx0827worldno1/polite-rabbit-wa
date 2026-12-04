import { shouldTranslateIncoming } from "../lib/filter.js";
import { containsHan, shouldRewriteComposer, shouldTriggerOnTab, directionForText } from "../lib/hotkey.js";
import { overlayCSS } from "../lib/overlay-style.js";
import { normalizeSettings, PUBLIC_SETTING_KEYS } from "../lib/settings.js";
import { pickBrowserVoice, speakText } from "../lib/speech.js";

const WA_SELECTOR = "div.message-in, div[data-id^='false_'], div[role='row'] div.message-in";
const BUBBLE_TEXT_SELECTOR = ".selectable-text, span[data-testid='selectable-text'], div.copyable-text span[dir]";
const TONE_CHIPS = [
  ["casual", "自然"],
  ["support", "温和"],
  ["business", "直接"],
];

let settings = normalizeSettings({});
let host;
let shadow;
let panel;
let mode = "idle";
let selectionTicket = 0;
let requestToken = 0;
let lastMouse = { x: 24, y: 24 };
let composerBusy = false;
let composerToken = 0;
let speakGeneration = 0;
let speakingButton = null;
let audio = null;
let audioUrl = "";
let observer = null;
let scanTimer = 0;
let capsuleTimer = 0;

function paint(element, entries) {
  for (const [key, value] of Object.entries(entries)) element.style.setProperty(key, value, "important");
}

function horn() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("d", "M3 9v6h4l5 4V5L7 9H3zm11.5 3a3.5 3.5 0 0 0-2-3.16v6.32A3.5 3.5 0 0 0 14.5 12zM14 3.23v2.06a6.5 6.5 0 0 1 0 13.42v2.06a8.5 8.5 0 0 0 0-17.54z");
  svg.append(path);
  return svg;
}

function stopSpeak() {
  speakGeneration += 1;
  if (audio) {
    audio.pause();
    audio = null;
  }
  if (audioUrl) {
    URL.revokeObjectURL(audioUrl);
    audioUrl = "";
  }
  try { window.speechSynthesis?.cancel(); } catch { /* 没有语音引擎时静默跳过 */ }
  speakingButton?.classList.remove("is-on");
  speakingButton = null;
}

function flashNote(button) {
  const note = document.createElement("span");
  note.className = "pr-hint";
  note.textContent = "这条暂时读不出来";
  button.insertAdjacentElement("afterend", note);
  setTimeout(() => note.remove(), 2500);
}

function playBase64(b64, generation) {
  return new Promise((resolve) => {
    try {
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const blob = new Blob([bytes], { type: "audio/mpeg" });
      audioUrl = URL.createObjectURL(blob);
      audio = new Audio(audioUrl);
      const current = audio;
      current.onended = () => {
        if (generation !== speakGeneration) return;
        stopSpeak();
      };
      current.play().then(() => resolve(true)).catch(() => resolve(false));
    } catch {
      resolve(false);
    }
  });
}

function browserSpeak(text) {
  return new Promise((resolve, reject) => {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance !== "function") {
      reject(new Error("no-synth"));
      return;
    }
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      const utter = new SpeechSynthesisUtterance(text);
      const voice = pickBrowserVoice(synth.getVoices?.() || [], text);
      utter.lang = voice?.lang || (containsHan(text) ? "zh-CN" : "en-US");
      if (voice) utter.voice = voice;
      utter.onend = () => resolve();
      utter.onerror = (event) => {
        const code = event?.error || "";
        if (code === "canceled" || code === "interrupted") resolve();
        else reject(new Error(code || "synth"));
      };
      try { synth.speak(utter); } catch (error) { reject(error); }
    };
    const voices = synth.getVoices?.() || [];
    if (voices.length || typeof synth.addEventListener !== "function") {
      start();
      return;
    }
    const timer = setTimeout(start, 400);
    synth.addEventListener("voiceschanged", () => {
      clearTimeout(timer);
      start();
    }, { once: true });
  });
}

async function toggleSpeak(text, button) {
  if (!text) return;
  if (speakingButton === button) {
    stopSpeak();
    return;
  }
  stopSpeak();
  const generation = speakGeneration;
  speakingButton = button;
  button.classList.add("is-on");
  let result = { ok: false, reason: "unavailable" };
  try {
    result = await speakText(text, {
      edge: async (spoken) => {
        const response = await chrome.runtime.sendMessage({ type: "speak", text: spoken });
        if (!response?.audioBase64) throw new Error(response?.reason || "edge");
        const played = await playBase64(response.audioBase64, generation);
        if (!played) throw new Error("play");
      },
      browser: (spoken) => browserSpeak(spoken),
    });
  } catch {
    result = { ok: false, reason: "unavailable" };
  }
  if (generation !== speakGeneration) return;
  if (!result.ok) {
    button.classList.remove("is-on");
    if (speakingButton === button) speakingButton = null;
    flashNote(button);
    return;
  }
  if (result.engine === "browser") {
    button.classList.remove("is-on");
    if (speakingButton === button) speakingButton = null;
  }
}

function makeSpeakButton(label, text) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon pr-speak";
  button.title = label;
  button.setAttribute("aria-label", label);
  button.append(horn());
  button.addEventListener("mousedown", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleSpeak(text, button);
  });
  return button;
}

function ensureHost() {
  if (host?.isConnected) return;
  host = document.createElement("div");
  host.id = "polite-rabbit-root";
  host.dataset.prRoot = "1";
  host.translate = false;
  paint(host, {
    all: "initial",
    position: "fixed",
    "z-index": "2147483647",
    top: "0",
    left: "0",
    width: "0",
    height: "0",
    overflow: "visible",
    "pointer-events": "none",
  });
  shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = overlayCSS;
  panel = document.createElement("div");
  panel.className = "panel";
  shadow.append(style, panel);
  (document.documentElement || document.body).append(host);
}

function closeOverlay({ cancelComposer = false } = {}) {
  selectionTicket += 1;
  requestToken += 1;
  if (cancelComposer) composerToken += 1;
  clearTimeout(capsuleTimer);
  capsuleTimer = 0;
  mode = "idle";
  panel?.replaceChildren();
}

function showCapsule(point, text) {
  ensureHost();
  clearTimeout(capsuleTimer);
  mode = "capsule";
  panel.replaceChildren();
  const pill = document.createElement("div");
  pill.className = "capsule";
  pill.textContent = text;
  panel.append(pill);
  place(pill, point);
  capsuleTimer = setTimeout(() => {
    pill.classList.add("out");
    capsuleTimer = setTimeout(() => {
      if (mode === "capsule") closeOverlay();
    }, 280);
  }, 1600);
}

async function copyPlain(value) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("aria-hidden", "true");
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return Boolean(copied);
    } catch {
      return false;
    }
  }
}

function isOurEvent(event) {
  return (event.composedPath?.() || []).some((node) => node?.id === "polite-rabbit-root" || node?.classList?.contains("pr-wa") || node?.dataset?.prRoot);
}

function place(element, point) {
  element.style.left = "0px";
  element.style.top = "0px";
  const rect = element.getBoundingClientRect();
  const margin = 8;
  let x = point.x + 12;
  let y = point.y + 14;
  if (x + rect.width > window.innerWidth - margin) x = Math.max(margin, point.x - rect.width - 12);
  if (y + rect.height > window.innerHeight - margin) y = Math.max(margin, point.y - rect.height - 14);
  element.style.left = `${Math.max(margin, x)}px`;
  element.style.top = `${Math.max(margin, y)}px`;
}

function selectedText() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return "";
  const anchor = selection.anchorNode;
  if (!anchor || isInsideUs(anchor)) return "";
  const element = anchor.nodeType === 1 ? anchor : anchor.parentElement;
  const field = element?.closest?.("input");
  if (field instanceof HTMLInputElement && field.type === "password") return "";
  const text = selection.toString().trim();
  if (text.length < 2 || text.length > 4000) return "";
  return text;
}

function isInsideUs(node) {
  const element = node.nodeType === 1 ? node : node.parentElement;
  if (!element) return false;
  if (element.closest?.(".pr-wa, #polite-rabbit-root")) return true;
  const root = element.getRootNode?.();
  return root instanceof ShadowRoot && root.host?.id === "polite-rabbit-root";
}

function selectionPoint() {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return lastMouse;
  const rect = selection.getRangeAt(0).getBoundingClientRect();
  if (!rect.width && !rect.height) return lastMouse;
  return { x: rect.right, y: rect.bottom };
}

function showIcon(point, text) {
  ensureHost();
  mode = "icon";
  panel.replaceChildren();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "launcher";
  button.title = "翻译这段";
  button.setAttribute("aria-label", "翻译这段");
  const image = document.createElement("img");
  image.alt = "";
  image.src = chrome.runtime.getURL("icons/icon32.png");
  button.append(image);
  button.addEventListener("mousedown", (event) => event.stopPropagation());
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openTranslation(text, point);
  });
  panel.append(button);
  place(button, point);
}

function showCard(point, { title, body, source, state, direction }) {
  ensureHost();
  mode = "card";
  panel.replaceChildren();
  const card = document.createElement("section");
  card.className = "card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "礼貌兔兔译文");
  const bar = document.createElement("div");
  bar.className = "bar";
  const heading = document.createElement("div");
  heading.className = "title";
  heading.textContent = title;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "text";
  copy.textContent = "复制";
  copy.hidden = state !== "ready";
  copy.addEventListener("mousedown", (event) => event.preventDefault());
  copy.addEventListener("click", async () => {
    const value = body;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement("textarea");
      area.value = value;
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    copy.textContent = "已复制";
  });
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "×";
  close.setAttribute("aria-label", "关闭");
  close.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    closeOverlay();
  });
  bar.append(heading, copy, close);
  card.append(bar);
  const result = document.createElement("div");
  result.className = "row";
  const paragraph = document.createElement("p");
  paragraph.className = state === "loading" ? "body loading" : "body";
  paragraph.textContent = body;
  result.append(paragraph);
  if (state === "ready") result.append(makeSpeakButton("朗读译文", body));
  card.append(result);
  if (source && state !== "loading") {
    const origin = document.createElement("div");
    origin.className = "row";
    const sourceText = document.createElement("p");
    sourceText.className = "source";
    const flat = source.replace(/\s+/g, " ").trim();
    sourceText.textContent = flat.length > 120 ? `原文 ${flat.slice(0, 120)}…` : `原文 ${flat}`;
    origin.append(sourceText, makeSpeakButton("朗读原文", source));
    card.append(origin);
  }
  if (direction === "zh-en" && state === "ready" && source) {
    const tones = document.createElement("div");
    tones.className = "tones";
    for (const [id, label] of TONE_CHIPS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text tone";
      button.textContent = label;
      button.setAttribute("aria-pressed", settings.tone === id ? "true" : "false");
      button.addEventListener("mousedown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        retranslateWithTone(source, point, id);
      });
      tones.append(button);
    }
    card.append(tones);
  }
  panel.append(card);
  place(card, point);
}

async function retranslateWithTone(source, point, tone) {
  const token = ++requestToken;
  settings = { ...settings, tone };
  chrome.storage.local.set({ tone }).catch(() => {});
  showCard(point, { state: "loading", title: "礼貌兔兔", body: "正在按这个语气重翻…", source, direction: "zh-en" });
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "translate", text: source, direction: "zh-en", tone });
  } catch {
    response = { ok: false, message: "翻译没发出去，请刷新页面后再试" };
  }
  if (token !== requestToken) return;
  if (!response?.ok) {
    showCard(point, { state: "error", title: "礼貌兔兔", body: response?.message || "这条暂时没翻译成，请稍后再试", source, direction: "zh-en" });
    return;
  }
  showCard(point, { state: "ready", title: "美式英语", body: response.text, source, direction: "zh-en" });
}

async function openTranslation(text, point) {
  const token = ++requestToken;
  const direction = directionForText(text);
  showCard(point, { state: "loading", title: "礼貌兔兔", body: "正在翻译…" });
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "translate", text, direction });
  } catch {
    response = { ok: false, message: "翻译没发出去，请刷新页面后再试" };
  }
  if (token !== requestToken) return;
  if (!response?.ok) {
    showCard(point, { state: "error", title: "礼貌兔兔", body: response?.message || "这条暂时没翻译成，请稍后再试", source: text });
    return;
  }
  showCard(point, {
    state: "ready",
    title: direction === "zh-en" ? "美式英语" : "大白话",
    body: response.text,
    source: text,
    direction,
  });
}

function presentSelection(fromKeyboard) {
  if (!settings.selectionEnabled) return;
  const text = selectedText();
  if (!text) return;
  const point = fromKeyboard ? selectionPoint() : lastMouse;
  if (settings.selectionMode === "icon") showIcon(point, text);
  else openTranslation(text, point);
}

function scheduleSelection(fromKeyboard) {
  const ticket = ++selectionTicket;
  setTimeout(() => {
    if (ticket !== selectionTicket) return;
    presentSelection(fromKeyboard);
  }, 160);
}

function deepActive() {
  let node = document.activeElement;
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
  return node;
}

function findComposer(start) {
  const element = start?.nodeType === 1 ? start : start?.parentElement;
  if (!element) return null;
  const field = element.closest?.("input, textarea");
  if (field instanceof HTMLTextAreaElement) return field.disabled || field.readOnly ? null : field;
  if (field instanceof HTMLInputElement) {
    const type = (field.type || "text").toLowerCase();
    const allowed = ["text", "search", "email", "url", "tel"];
    if (!allowed.includes(type) || field.disabled || field.readOnly) return null;
    return field;
  }
  if (!element.isContentEditable) return null;
  return element.closest?.('[contenteditable="true"]') || element;
}

function readComposer(element) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.value || "";
  return element.innerText || element.textContent || "";
}

function squash(value) {
  return String(value || "").replaceAll("\u00a0", " ").replace(/\s+/g, " ").trim();
}

function selectComposerContents(element) {
  element.focus();
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
}

function writeComposer(element, text) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const previous = element.value;
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (setter) setter.call(element, text);
    else element.value = text;
    element._valueTracker?.setValue(previous);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    const end = text.length;
    element.setSelectionRange?.(end, end);
    return { ok: true };
  }
  const target = squash(text);
  selectComposerContents(element);
  try {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }));
  } catch { /* 浏览器拒绝合成粘贴事件时，改走 beforeinput */ }
  if (squash(readComposer(element)) !== target) {
    try {
      element.dispatchEvent(new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertReplacementText",
        data: text,
      }));
    } catch { /* 旧内核不支持该 inputType */ }
    try { document.execCommand("insertText", false, text); } catch { /* 编辑器拒绝插入 */ }
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (squash(readComposer(element)) !== target) return { ok: false };
  const selection = window.getSelection();
  if (selection) {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return { ok: true };
}

function caretPoint(element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + 12, y: Math.min(rect.bottom, window.innerHeight - 20) };
}

async function onComposerKey(event) {
  if (composerBusy || event.isComposing || event.keyCode === 229) return;
  const altEnter = settings.hotkeyAltEnter !== false && event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey && event.key === "Enter";
  const smartTab = settings.hotkeySmartTab === true && event.key === "Tab" && !event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey;
  if (!altEnter && !smartTab) return;
  const composer = findComposer(deepActive());
  if (!composer) return;
  const text = readComposer(composer);
  if (smartTab && !shouldTriggerOnTab(text)) return;
  if (!shouldRewriteComposer(text, false)) return;
  event.preventDefault();
  event.stopPropagation();
  composerBusy = true;
  const point = caretPoint(composer);
  const mine = ++composerToken;
  showCapsule(point, "正在换成英文…");
  try {
    const response = await chrome.runtime.sendMessage({ type: "translate", text, direction: "zh-en" });
    if (mine !== composerToken) return;
    if (!response?.ok) {
      showCard(point, { state: "error", title: "礼貌兔兔", body: response?.message || "这条暂时没翻译成，请稍后再试", source: text });
      return;
    }
    const written = composer.isConnected ? writeComposer(composer, response.text) : { ok: false };
    if (!written.ok) {
      const copied = await copyPlain(response.text);
      showCard(point, {
        state: "paste",
        title: "礼貌兔兔",
        body: copied ? "已复制英文，直接 Ctrl/Cmd+V 粘贴即可" : response.text,
        source: text,
      });
      return;
    }
    showCapsule(point, "✓ 已换成英文");
  } catch {
    if (mine === composerToken) {
      showCard(point, { state: "error", title: "礼貌兔兔", body: "翻译没发出去，请刷新页面后再试", source: text });
    }
  } finally {
    composerBusy = false;
  }
}

function bubbleText(bubble) {
  const nodes = [...bubble.querySelectorAll(BUBBLE_TEXT_SELECTOR)];
  const visible = nodes.filter((node) => !node.closest(".quoted-message, [data-testid='quoted-message'], .quoted-mention, .pr-wa"));
  return (visible.at(-1)?.innerText || "").trim();
}

function mountBubble(bubble, source, result, isError) {
  let box = bubble.querySelector(":scope > .pr-wa");
  if (!box) {
    box = document.createElement("div");
    box.className = "pr-wa notranslate";
    box.translate = false;
    box.dataset.prWaBox = "1";
    bubble.append(box);
  }
  box.replaceChildren();
  const body = document.createElement("p");
  body.className = "pr-wa-text";
  body.textContent = result;
  box.append(body);
  if (!isError) {
    const actions = document.createElement("span");
    actions.className = "pr-wa-actions";
    actions.append(makeSpeakButton("朗读译文", result), makeSpeakButton("朗读原文", source));
    box.append(actions);
  }
}

async function translateBubble(bubble, text) {
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: "translate", text, direction: "en-zh" });
  } catch {
    response = { ok: false, message: "翻译没发出去，请刷新页面后再试" };
  }
  if (!bubble.isConnected) return;
  if (!response?.ok) {
    bubble.dataset.prWa = "error";
    mountBubble(bubble, text, response?.message || "这条暂时没翻译成，请稍后再试", true);
    return;
  }
  bubble.dataset.prWa = "done";
  mountBubble(bubble, text, response.text, false);
}

function isInView(element) {
  const rect = element.getBoundingClientRect();
  return rect.bottom > -40 && rect.top < window.innerHeight + 80;
}

function scanWhatsApp() {
  if (location.hostname !== "web.whatsapp.com" || settings.whatsappEnhance !== true) return;
  let started = 0;
  for (const bubble of document.querySelectorAll(WA_SELECTOR)) {
    if (started >= 6) break;
    if (bubble.dataset.prWa || bubble.closest("footer")) continue;
    if (bubble.parentElement?.closest(WA_SELECTOR)) continue;
    const text = bubbleText(bubble);
    if (!text || !shouldTranslateIncoming(text)) {
      if (text || bubble.querySelector(BUBBLE_TEXT_SELECTOR)) bubble.dataset.prWa = "skip";
      continue;
    }
    if (!isInView(bubble)) continue;
    bubble.dataset.prWa = "pending";
    started += 1;
    translateBubble(bubble, text);
  }
}

function scheduleScan() {
  if (location.hostname !== "web.whatsapp.com" || settings.whatsappEnhance !== true) return;
  clearTimeout(scanTimer);
  scanTimer = setTimeout(scanWhatsApp, 300);
}

function clearWhatsApp() {
  document.querySelectorAll(".pr-wa").forEach((node) => node.remove());
  document.querySelectorAll("[data-pr-wa]").forEach((node) => { delete node.dataset.prWa; });
}

function syncWhatsApp() {
  if (location.hostname !== "web.whatsapp.com") return;
  if (settings.whatsappEnhance !== true) {
    clearWhatsApp();
    return;
  }
  if (!observer && document.body) {
    observer = new MutationObserver(() => scheduleScan());
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", scheduleScan, true);
  }
  scheduleScan();
}

async function refreshSettings() {
  try {
    settings = normalizeSettings(await chrome.storage.local.get(PUBLIC_SETTING_KEYS));
  } catch {
    settings = normalizeSettings({});
  }
  syncWhatsApp();
}

document.addEventListener("mouseup", (event) => {
  if (event.button !== 0 || isOurEvent(event)) return;
  lastMouse = { x: event.clientX, y: event.clientY };
  scheduleSelection(false);
}, true);

document.addEventListener("keyup", (event) => {
  if (event.key === "Shift" || event.key.startsWith("Arrow")) scheduleSelection(true);
}, true);

document.addEventListener("mousedown", (event) => {
  if (mode === "idle" || isOurEvent(event)) return;
  closeOverlay();
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && mode !== "idle") {
    event.preventDefault();
    event.stopPropagation();
    closeOverlay({ cancelComposer: true });
    return;
  }
  onComposerKey(event).catch(() => {});
}, true);

document.addEventListener("selectionchange", () => {
  if (mode === "icon" && !selectedText()) closeOverlay();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const resetWhatsApp = Boolean(changes.whatsappEnhance || changes.promptEnToZh || changes.apiKey);
  if (resetWhatsApp) clearWhatsApp();
  refreshSettings();
});

refreshSettings();
