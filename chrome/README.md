# 礼貌兔兔（Chrome / Edge）

在任意网页划词看大白话，在输入框里把中文换成美式英语。Gemini API Key 只存在本机浏览器里。

适合 Mac 和 Windows 上的 Google Chrome、Microsoft Edge。

## 界面预览

| 网页划词 + WhatsApp 自动译文 + 三语气浮窗 | 30 秒加载指引 + 扩展设置弹窗 |
| :---: | :---: |
| ![Chrome 扩展划词与浮窗](assets/preview_chrome_overlay.png) | ![Chrome 扩展设置弹窗](assets/preview_chrome_settings.png) |

## 直接启用

1. 打开 `chrome://extensions` 或 `edge://extensions`。
2. 打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选中这个文件夹。
4. 点工具栏的兔兔图标，把 [Google AI Studio](https://aistudio.google.com/apikey) 的免费 Key 贴进去。离开 Key 输入框会自动保存；点「测试 API 连通性」且连通成功时，状态会写成「连通正常，已自动保存 Key」。
5. 改过扩展文件后，回到扩展页对「礼貌兔兔」点「重新加载」。

## 怎么用

- **划词**：默认只在选区旁出现小兔兔，点一下才翻译，免得打扰复制单号或表格。设置里可以改回「选中即译」。可复制，按 Esc 或点空白处关闭。
- **输入框**：写中文后按 `Alt+Enter`（Mac 为 `Option+Enter`）。也可打开「Tab（仅含中文时）」。普通输入框和多行文本会原地换成英文。WhatsApp、飞书、Notion 这类富文本框会尽量用编辑器自己的粘贴来替换；如果编辑器不接受，英文会进剪贴板，旁边提示「已复制英文，直接 Ctrl/Cmd+V 粘贴即可」。替换成功时只闪一下「✓ 已换成英文」，不再用大卡片挡住输入框。不会自动发送。
- **语气**：中译英结果卡片上有「自然 / 温和 / 直接」。点一下就按该语气重翻，并记成以后的默认语气。设置里还可以改自定义 Prompt。
- **朗读**：译文和原文旁边的小喇叭。优先走免费的 Edge 神经网络语音（WebSocket），失败再试旧的 HTTP 接口，最后才用浏览器自带语音。不需要 Key。
- **WhatsApp 网页版**：默认开启。对方新的英文来信下面会显示大白话。可在设置里关掉。

## 改内容脚本

网页里加载的是打包后的 `content.js`（一段严格模式函数，没有 `import`）。要改行为时编辑 `src/content-entry.js`，然后在本文件夹执行：

```bash
node scripts/build-content.mjs
```

如果终端找不到 `node`，直接用本机 Node 可执行文件的完整路径运行（例如 `/usr/local/bin/node scripts/build-content.mjs`）。生成后再到扩展页点「重新加载」。

## 打包成 zip 安装包

在本文件夹执行：

```bash
zip -r ../礼貌兔兔-chrome.zip manifest.json dnr-rules.json background.js content.js content.css popup.html popup.js options.html options.js ui.css lib icons
```

解压后，同样用「加载已解压的扩展程序」选中解压出来的文件夹。开发者模式不能直接加载 zip。

## 自测

```bash
node --test
```
