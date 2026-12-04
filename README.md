<p align="center">
  <img src="mac/assets/polite_rabbit_icon.png" width="112" alt="礼貌兔兔图标" />
</p>

<h1 align="center">礼貌兔兔（Polite Rabbit）</h1>

<p align="center">
  <strong>全平台免费美式口语双向翻译助手 · Mac 原生 WhatsApp / Chrome·Edge 网页 / Windows 桌面端</strong><br/>
  0 月费 · 0 第三方中转 · 免费 Gemini Key 三端共用 · 免费微软 Edge 拟人语音 · 永不自动按回车发消息
</p>

<p align="center">
  <a href="#-1-mac-原生-whatsapp-桌面版macos-150">🍎 Mac 版图文教程</a> ·
  <a href="#-2-chrome--edge-扩展版mac--windows-全网页通用">🌐 浏览器版图文教程</a> ·
  <a href="#-3-windows-桌面版单文件-exe--免装-python">💻 Windows 版图文教程</a> ·
  <a href="docs/礼貌兔兔_全平台图文使用手册.pdf">📕 5 页全平台图文 PDF</a> ·
  <a href="#四分端版本更新日志mac--浏览器--win-各自独立">🕒 更新日志</a>
</p>

---

## 一、30 秒选对你的版本（成品包均在右侧 Releases 独立下载）

| 版本 | 适用设备与场景 | 核心亮点 | 成品包与直达教程 |
| :--- | :--- | :--- | :--- |
| **🍎 Mac 桌面版**（`mac/`） | Mac 电脑 + 苹果官方原生 WhatsApp 桌面端 | 右侧无缝伴读（0 按键自动译）+ 鼠标悬停译 + `Option+Enter` 原地变加州口语 | Releases 下载 `Mac` 包<br/>[👉 直达 Mac 教程](#-1-mac-原生-whatsapp-桌面版macos-150) |
| **🌐 浏览器版**（`chrome/`） | Mac / Windows 通用，任意网页（WhatsApp Web、飞书、Notion 等） | 划词默认出小兔兔不扰民 · 输入框 `Alt/Option+Enter` 换英文 · 3 种语气 · 免费 Edge 拟人声 | Releases 下载 `Chrome` 扩展 zip<br/>[👉 直达浏览器版教程](#-2-chrome--edge-扩展版mac--windows-全网页通用) |
| **💻 Windows 桌面版**（`windows/`） | Windows 10/11（默认仅 WhatsApp，可切全局软件通用） | 单文件 `.exe` 托盘 · `Alt+Enter` 换英文 / `Alt+Q` 置顶浮窗（支持 📌 钉住）· 3 语气重翻 · Edge 拟人声 | Releases 下载 `PoliteRabbit-Win.exe`<br/>[👉 直达 Windows 教程](#-3-windows-桌面版单文件-exe--免装-python) |

---

## 二、分端效果展示与针对性小白教程

### 🍎 1. Mac 原生 WhatsApp 桌面版（macOS 15.0+）

> 完整文档与编译命令见：[`mac/README.md`](mac/README.md)

1. **安装**：从右侧 **Releases（`v1.0.0`）** 下载 Mac 测试压缩包，解压后将 `礼貌兔兔.app` 拖进「应用程序」；首次打开在终端运行 `xattr -cr /Applications/礼貌兔兔.app` 5 秒放行。
2. **首次配置**：贴入免费 Gemini Key 点「验证连通性」变绿 → 点「打开辅助功能设置」勾选「礼貌兔兔」→ 切回原生 WhatsApp 即可自动右侧伴读，写中文按 `Option+Enter` 原地变加州口语（`Cmd+Z` 秒撤回）。

| 模式 A：右侧无缝伴读栏（实拍图） | 模式 B：鼠标悬停浮窗（实拍图） |
| :---: | :---: |
| ![右侧无缝伴读栏](mac/assets/ref_mode_a_sidebar.jpg) | ![鼠标悬停浮窗](mac/assets/ref_mode_b_hover.jpg) |

<details>
<summary>展开：使用 Codex / AI 终端一句话编译安装，或手动 2 行命令编译</summary>

```bash
git clone https://github.com/hfx0827worldno1/polite-rabbit.git
cd polite-rabbit/mac
./scripts/build_app.sh
ditto dist/礼貌兔兔.app /Applications/礼貌兔兔.app
open /Applications/礼貌兔兔.app
```

</details>

---

### 🌐 2. Chrome / Edge 扩展版（Mac & Windows 全网页通用）

> 完整文档与打包命令见：[`chrome/README.md`](chrome/README.md)

1. **30 秒装好**：从右侧 **Releases（`chrome-v1.0.0`）** 下载 `PoliteRabbit-Chrome-v1.0.0.zip` 并解压成普通文件夹 → 浏览器打开 `chrome://extensions`（Edge 打开 `edge://extensions`）→ 开右上角「开发者模式」→ 点「加载已解压的扩展程序」选中解压后的文件夹。
2. **填 Key 与日常用法**：点工具栏兔兔图标贴入免费 Key → 点「测试 API 连通性」变绿自动保存；网页划词先出小兔兔点击看大白话，输入框按 `Alt+Enter`（Mac 为 `Option+Enter`）换英文，结果卡支持一键切「自然 / 温和 / 直接」3 语气与免费微软 Edge 拟人语音朗读，WhatsApp 网页版自动翻来信。

| 网页划词 + WhatsApp 自动译文 + 三语气浮窗 | 30 秒加载指引 + 扩展设置弹窗 |
| :---: | :---: |
| ![Chrome 扩展划词与浮窗](chrome/assets/preview_chrome_overlay.png) | ![Chrome 扩展设置弹窗](chrome/assets/preview_chrome_settings.png) |

---

### 💻 3. Windows 桌面版（单文件 `.exe` · 免装 Python）

> 完整文档与本地打包脚本见：[`windows/README.md`](windows/README.md)

1. **双击即用**：从右侧 **Releases（`win-v1.0.0`）** 直接下载 `PoliteRabbit-Win.exe` 双击运行，右下角托盘出现兔兔图标（重复双击自动防双开抢键盘）；首次弹窗贴入免费 Key 点「测试连通性」变绿即自动保存。
2. **日常用法**：默认只在 WhatsApp 窗口生效，可在设置切换「全局」；`Alt+Enter` 原地把中文换加州口语（剪贴板留着截图也不罢工），`Alt+Q` 把选中英文翻成置顶大白话浮窗，支持「📌 钉住」切回聊天不消失、3 种语气当场重翻、免费 Edge 拟人声朗读可随时点停。

| 设置窗口与右下角托盘（按代码 1:1 界面示意图） | 置顶浮窗：📌 钉住 + 3 语气重翻（1:1 界面示意图） |
| :---: | :---: |
| ![Windows 设置窗与托盘示意图](windows/assets/preview_win_settings.png) | ![Windows 置顶浮窗示意图](windows/assets/preview_win_popup.png) |

---

## 三、三端共用：免费 Google Gemini API Key 与 5 页图文 PDF 手册

> [!IMPORTANT]
> 三端共用同一把免费 Key（默认模型 `gemini-3.5-flash-lite`）。在 [Google AI Studio](https://aistudio.google.com/api-keys) 新建独立项目并核对「免费层级」后复制 Key，**千万不要点击任何「设置结算信息 / 绑卡」蓝字**。Key 仅保存在你自己的电脑或浏览器中。

- 📕 **新版 5 页全平台图文 PDF 手册**：[`docs/礼貌兔兔_全平台图文使用手册.pdf`](docs/礼貌兔兔_全平台图文使用手册.pdf)（含三端配图安装步骤、免费 Key 防踩坑图解、快捷键速查与分端更新日志）
- 📄 **1.0 首发原版 PDF 留档**：[`docs/礼貌兔兔_安装与免费Gemini_API申请教程.pdf`](docs/礼貌兔兔_安装与免费Gemini_API申请教程.pdf)

---

## 四、分端版本更新日志（Mac / 浏览器 / Win 各自独立）

> 完整历史见：[`CHANGELOG.md`](CHANGELOG.md)

### 💻 Windows 版

| 版本 | 日期 | 新增功能与 Bug 修复 |
| :--- | :---: | :--- |
| **Win v1.0.0** | 2026-12-04 | **新增功能**：单文件 `.exe`、系统托盘、全局 / 仅 WhatsApp 切换、`Alt+Enter` 换英文、`Alt+Q` 置顶浮窗（支持 📌 钉住）、3 语气当场重翻、免 Key 微软 Edge 拟人语音朗读。<br/>**Bug 修复**：修复点保存崩溃、剪贴板含截图导致热键罢工、测通 Key 后切语气丢 Key、`edge-tts` 版本低导致 403、高分屏多屏浮窗越界、双开抢热键与语音朗读闪黑框。 |

### 🌐 浏览器版（Chrome / Edge 扩展）

| 版本 | 日期 | 新增功能与 Bug 修复 |
| :--- | :---: | :--- |
| **浏览器 v1.0.0** | 2026-12-04 | **新增功能**：Chrome / Edge 扩展、网页划词小兔兔、输入框 `Alt/Option+Enter` 换英文、WhatsApp 网页版自动译来信、浮窗一键切 3 种语气、免 Key 微软 Edge 拟人语音朗读。<br/>**Bug 修复**：修复内容脚本模块加载报错、富文本框替换吞字、微软 Edge 拟人语音现网 403、浮窗提示样式类名漏绑。 |

### 🍎 Mac 版（原生 WhatsApp 桌面端）

| 版本 | 日期 | 新增功能与 Bug 修复 |
| :--- | :---: | :--- |
| **Mac v1.0.0** | 2026-12-02 | **新增功能**：右侧无缝伴读栏 + 鼠标悬停译双模式、`Option+Enter` / 智能 `Tab` 原地变加州口语、免费 Gemini Key 钥匙串保存与本地 SQLite 永久缓存。 |

---

## License

MIT License
