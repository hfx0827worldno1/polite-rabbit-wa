import { BASE_URL, DEFAULT_MODEL, PROMPT_EN_TO_ZH, PROMPT_ZH_TO_EN, modelLabel } from "./defaults.js";
import { normalizeSettings, serializeSettings } from "./settings.js";
import { TONES, resolveZhToEnPrompt, toneById } from "./tones.js";

export function mountSettingsPage(root, { compact = false } = {}) {
  root.innerHTML = `
    <section class="card">
      <header class="brand">
        <img src="icons/icon48.png" width="44" height="44" alt="" />
        <div>
          <h1>礼貌兔兔</h1>
          <p class="sub">${modelLabel(DEFAULT_MODEL)} · ${DEFAULT_MODEL}</p>
        </div>
      </header>
      ${compact ? "" : `<p class="guide">选中文字后，旁边先出现小兔兔，点一下才翻译（可改成选中即译）。输入框里打中文，按 Alt+Enter（Mac 是 Option+Enter）换成当前语气的英文，确认后再自己回车发送。Key 只存在这台浏览器里。打开 WhatsApp 网页版时，对方英文来信会自动显示大白话。</p>`}
      <label class="field-label" for="apiKey">Gemini API Key
        <span class="keyline">
          <input id="apiKey" type="password" autocomplete="off" spellcheck="false" placeholder="粘贴 Google AI Studio 的免费 Key" />
          <button type="button" class="ghost" id="toggleKey">显示</button>
        </span>
      </label>
      <div class="row">
        <button type="button" class="primary" id="save">保存</button>
        <button type="button" class="ghost" id="test">测试 API 连通性</button>
      </div>
      <p class="status" id="status" role="status"></p>
      <fieldset>
        <legend>中文换成英文的语气</legend>
        <div class="tones" id="tones">
          ${TONES.map((tone) => `<button type="button" class="tone" data-tone="${tone.id}" aria-pressed="false"><strong>${tone.label}</strong><small>${tone.hint}</small></button>`).join("")}
        </div>
        <p class="hint" id="toneHint"></p>
      </fieldset>
      <label class="field-label" for="promptZh">中文 → 英文 Prompt
        <textarea id="promptZh" spellcheck="false"></textarea>
      </label>
      <label class="field-label" for="promptEn">英文 → 中文 Prompt
        <textarea id="promptEn" spellcheck="false"></textarea>
      </label>
      <button type="button" class="ghost inline" id="resetPrompts">恢复加州默认</button>
      <label class="check"><input id="selectionEnabled" type="checkbox" /> 开启划词翻译</label>
      <label class="field-label" for="selectionMode">划词方式
        <select id="selectionMode">
          <option value="instant">选中即译</option>
          <option value="icon">先出小图标</option>
        </select>
      </label>
      <label class="check"><input id="hotkeyAltEnter" type="checkbox" /> Alt+Enter 替换（Mac 为 Option+Enter）</label>
      <label class="check"><input id="hotkeySmartTab" type="checkbox" /> Tab 替换（仅当输入框里有中文）</label>
      <label class="check"><input id="whatsappEnhance" type="checkbox" /> WhatsApp 网页版：对方新英文下面显示大白话</label>
      <p class="foot">翻译直连 Google Gemini，不经过别人的服务器。小喇叭优先用免费的微软 Edge 神经网络声音（英文 Aria，中文晓晓），失败就改用浏览器自带语音，不需要 Key。
        ${compact ? `<a href="#" id="openOptions">打开完整设置页</a>` : `<a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">申请免费 Key</a>`}
      </p>
    </section>
  `;

  const apiKey = root.querySelector("#apiKey");
  const promptZh = root.querySelector("#promptZh");
  const promptEn = root.querySelector("#promptEn");
  const status = root.querySelector("#status");
  let tone = "casual";
  let customPrompt = "";
  let suppress = false;
  let savedBase = BASE_URL;
  let savedModel = DEFAULT_MODEL;

  function setStatus(message, ok) {
    status.textContent = message || "";
    if (ok == null) delete status.dataset.ok;
    else status.dataset.ok = ok ? "1" : "0";
  }

  function paintTone(next) {
    tone = next;
    root.querySelectorAll("[data-tone]").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.tone === tone ? "true" : "false");
    });
    root.querySelector("#toneHint").textContent = toneById(tone).hint;
  }

  function setPromptZh(value) {
    suppress = true;
    promptZh.value = value;
    suppress = false;
  }

  function currentSettings() {
    return normalizeSettings({
      apiKey: apiKey.value,
      model: savedModel,
      baseURL: savedBase,
      tone,
      customPromptZhToEn: tone === "custom" ? promptZh.value : customPrompt,
      promptEnToZh: promptEn.value,
      selectionEnabled: root.querySelector("#selectionEnabled").checked,
      selectionMode: root.querySelector("#selectionMode").value,
      hotkeyAltEnter: root.querySelector("#hotkeyAltEnter").checked,
      hotkeySmartTab: root.querySelector("#hotkeySmartTab").checked,
      whatsappEnhance: root.querySelector("#whatsappEnhance").checked,
    });
  }

  function apply(settings) {
    savedBase = settings.baseURL;
    savedModel = settings.model;
    apiKey.value = settings.apiKey;
    customPrompt = settings.customPromptZhToEn || "";
    promptEn.value = settings.promptEnToZh;
    paintTone(settings.tone);
    setPromptZh(resolveZhToEnPrompt(settings));
    root.querySelector("#selectionEnabled").checked = settings.selectionEnabled;
    root.querySelector("#selectionMode").value = settings.selectionMode;
    root.querySelector("#hotkeyAltEnter").checked = settings.hotkeyAltEnter;
    root.querySelector("#hotkeySmartTab").checked = settings.hotkeySmartTab;
    root.querySelector("#whatsappEnhance").checked = settings.whatsappEnhance;
  }

  async function save(message = "已保存") {
    const settings = currentSettings();
    if (settings.tone === "custom") customPrompt = settings.customPromptZhToEn;
    await chrome.storage.local.set(serializeSettings(settings));
    setStatus(message, true);
  }

  root.querySelector("#tones").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tone]");
    if (!button) return;
    if (tone === "custom") customPrompt = promptZh.value;
    const draft = normalizeSettings({ ...currentSettings(), tone: button.dataset.tone, customPromptZhToEn: customPrompt });
    paintTone(draft.tone);
    setPromptZh(resolveZhToEnPrompt(draft));
    save("已切换语气").catch(() => setStatus("没能保存，请重试", false));
  });

  promptZh.addEventListener("input", () => {
    if (suppress) return;
    customPrompt = promptZh.value;
    paintTone("custom");
  });

  root.querySelector("#resetPrompts").addEventListener("click", () => {
    if (tone === "custom") customPrompt = promptZh.value;
    promptEn.value = PROMPT_EN_TO_ZH;
    paintTone("casual");
    setPromptZh(PROMPT_ZH_TO_EN);
    save("已恢复加州默认").catch(() => setStatus("没能保存，请重试", false));
  });

  root.querySelector("#toggleKey").addEventListener("click", () => {
    const show = apiKey.type === "password";
    apiKey.type = show ? "text" : "password";
    root.querySelector("#toggleKey").textContent = show ? "隐藏" : "显示";
  });

  root.querySelector("#save").addEventListener("click", () => {
    save().catch(() => setStatus("没能保存，请重试", false));
  });

  for (const id of ["selectionEnabled", "selectionMode", "hotkeyAltEnter", "hotkeySmartTab", "whatsappEnhance"]) {
    root.querySelector(`#${id}`).addEventListener("change", () => {
      save("已保存").catch(() => setStatus("没能保存，请重试", false));
    });
  }
  promptZh.addEventListener("change", () => save().catch(() => setStatus("没能保存，请重试", false)));
  promptEn.addEventListener("change", () => save().catch(() => setStatus("没能保存，请重试", false)));
  apiKey.addEventListener("change", () => {
    save("已保存 Key").catch(() => setStatus("没能保存，请重试", false));
  });

  root.querySelector("#test").addEventListener("click", async () => {
    const button = root.querySelector("#test");
    button.disabled = true;
    setStatus("正在连接 Gemini…");
    try {
      const response = await chrome.runtime.sendMessage({
        type: "test",
        apiKey: apiKey.value.trim(),
        model: savedModel || DEFAULT_MODEL,
        baseURL: savedBase || BASE_URL,
      });
      if (response?.ok) {
        await save("连通正常，已自动保存 Key");
      } else {
        setStatus(response?.message || "这条暂时没翻译成，请稍后再试", false);
      }
    } catch {
      setStatus("翻译没发出去，请重开扩展后再试", false);
    } finally {
      button.disabled = false;
    }
  });

  root.querySelector("#openOptions")?.addEventListener("click", (event) => {
    event.preventDefault();
    chrome.runtime.openOptionsPage();
  });

  chrome.storage.local.get(null).then((stored) => {
    apply(normalizeSettings(stored));
    if (!apiKey.value.trim()) setStatus("还没填写 API Key");
  }).catch(() => setStatus("设置暂时读不出来", false));
}
