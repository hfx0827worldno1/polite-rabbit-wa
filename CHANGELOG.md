# 版本更新日志（Changelog）

> **Mac 版 / 浏览器版 / Windows 版** 各自独立维护版本号与更新记录。

---

## 💻 Windows 版（`windows/`）

### Win v1.0.0（2026-12-04）

**新增功能**
- 单文件 `PoliteRabbit-Win.exe` 桌面工具（免装 Python，双击运行常驻右下角系统托盘）；
- 支持「仅 WhatsApp」与「全局」作用范围切换；
- 输入框 `Alt+Enter`（可换智能 `Tab` / `Alt+T`）原地换美式口语，绝不自动按回车发送；
- 选中文本按 `Alt+Q` 弹出置顶大白话浮窗，支持「📌 钉住不消失」；
- 内置 3 种中译英语气（加州自然 / 商务标准 / 温和客服）+ 自定义 Prompt，浮窗支持点击当场重翻；
- 内置免 Key 免费微软 Edge 拟人语音朗读（英文 Aria / 中文晓晓），支持随时点「停止」中断。

**Bug 修复**
- 修复点击保存或切换语气时因漏导函数触发 `NameError` 崩溃；
- 修复剪贴板含有截图/位图格式时热键报错罢工；
- 修复测通 API Key 后切换语气覆盖清空未保存 Key（改为测通自动保存且切语气保留输入 Key）；
- 修复 `edge-tts` 依赖下限偏低导致现网报 403（锁升至 `>=7.4.2`）；
- 修复高分屏与多显示器下浮窗飞出屏幕边缘、重复双击多开抢热键、系统语音兜底闪黑框问题。

---

## 🌐 浏览器版（Chrome / Edge 扩展，`chrome/`）

### 浏览器 v1.0.0（2026-12-04）

**新增功能**
- Manifest V3 扩展，支持 Mac 与 Windows 上的 Google Chrome、Microsoft Edge；
- 网页划词默认先出小兔兔图标不扰民（设置可改「选中即译」）；
- 任意网页输入框按 `Alt+Enter`（Mac 为 `Option+Enter`）或智能 `Tab` 原地换美式口语，成功仅闪轻胶囊不挡视线；
- WhatsApp 网页版自动在对方英文来信下方展示大白话中文；
- 中译英浮窗支持一键切换「自然 / 温和 / 直接」3 种语气当场重翻；
- 内置免 Key 免费微软 Edge 拟人语音朗读（英文 Aria / 中文晓晓），离线自动兜底浏览器语音。

**Bug 修复**
- 修复 MV3 `content_scripts` 模块加载语法报错，改为零依赖单文件经典脚本构建；
- 修复 WhatsApp Web / 飞书 / Notion 等富文本编辑器替换吞字，失败时自动写入剪贴板提示粘贴；
- 修复微软 Edge 拟人语音现网报 403（升级为 `Sec-MS-GEC` v2 算法 + `declarativeNetRequest` 改头规则）；
- 修复 Shadow DOM 浮窗提示样式类名不匹配（补齐 `.hint, .pr-hint`）；
- 修复填写 Key 后易忘保存问题（改 Key 与连通成功自动保存）。

---

## 🍎 Mac 版（原生 WhatsApp 桌面端，`mac/`）

### Mac v1.0.0（2026-12-02）

**新增功能**
- 首发专为苹果官方原生 WhatsApp 桌面端打造的免费双向翻译助手（macOS 15.0+ Apple Silicon）；
- 支持「右侧无缝伴读栏」与「鼠标悬停浮窗」双模式一键切换；
- 底部输入框按 `Option+Enter` / 智能 `Tab` / 双击右 `Option` 原地替换成地道加州西海岸口语（`Cmd+Z` 秒撤回）；
- 直连用户免费 Google Gemini `gemini-3.5-flash-lite` API Key，存入 macOS 本地钥匙串 + 本地 SQLite 永久缓存；
- 首发 4 页《安装与免费 Gemini API 申请教程.pdf》与脱敏测试包。
