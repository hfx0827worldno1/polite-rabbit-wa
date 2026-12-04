<p align="center">
  <img src="assets/polite_rabbit_icon.png" width="120" alt="礼貌兔兔图标" />
</p>

<h1 align="center">礼貌兔兔（Polite Rabbit WA）</h1>

<p align="center">
  <strong>专为苹果官方原生 WhatsApp 桌面端打造的免费 macOS 双向美式口语翻译助手</strong><br/>
  右侧无缝伴读秒看中文 · 输入框单手快捷键原地变美式西海岸口语 · 0 月费 · 0 封号风险 · 0 第三方中转
</p>

---

## 界面预览

| 模式 A：右侧无缝伴读栏（默认主力） | 模式 B：鼠标悬停浮窗（小屏零占地） |
| :---: | :---: |
| ![右侧伴读栏](assets/ref_mode_a_sidebar.jpg) | ![鼠标悬停浮窗](assets/ref_mode_b_hover.jpg) |

## 核心特点

- **留在原生 WhatsApp 桌面端**：不换网页、不改原程序、不注入进程、绝不自动按回车发消息，零封号风险。
- **收消息（0 按键全自动）**：紧贴官方 WhatsApp 窗口右侧吸附跟随（永不跳去左侧），自动把老外英文翻成自然大白话中文并滚到最新一条；也可一键切「悬停模式」鼠标滑过气泡即看中文。
- **发消息（0 复制粘贴）**：在底部输入框打中文，按 **`Option + Enter`**（也可在设置里换智能 **`Tab`** / 双击右 **`Option`** / 自定义热键），1 秒原地替换成地道 **美式西海岸（加州）口语**，确认后再回车发出，不满意 `Cmd + Z` 秒撤回。
- **终身 0 月费 & 隐私直连**：直连你自己在 Google AI Studio 申请的 **免费层级 `gemini-3.5-flash-lite` API Key**（存入 macOS 本地钥匙串、本机 SQLite 永久缓存同句只翻一次）。

---

## 使用 Codex / AI 终端：一句话自动安装到启动台

只需要把下面这句话直接发给你的 **Codex**（或其他本地 AI 终端助手），它会自动克隆、本机编译（无需安装 15GB Xcode，只要有系统免费 Command Line Tools 即可）、安装到 `/Applications` 启动台并打开：

```text
请帮我从 GitHub 克隆 https://github.com/hfx0827worldno1/polite-rabbit 到本地 ~/Documents/polite-rabbit，进入 mac/ 目录运行 ./scripts/build_app.sh 编译打包出 dist/礼貌兔兔.app，用 ditto 复制安装到 /Applications/礼貌兔兔.app 并启动它（不要动我的其他文件）。
```

> **不想自己编译？** 直接点击本仓库右侧 **Releases** 下载已打包好的 `礼貌兔兔_v1.0_Mac测试包.zip`（支持 M1–M4 Apple Silicon，macOS 15.0+），解压拖进「应用程序」后在终端运行一次 `xattr -cr /Applications/礼貌兔兔.app` 即可打开。

---

## 手动本地编译安装（2 条命令，无需完整 Xcode）

系统要求：**macOS 15.0+**、已安装官方原生 **WhatsApp 桌面端**、已安装系统免费 **Xcode Command Line Tools**（未安装可运行 `xcode-select --install`）。

```bash
git clone https://github.com/hfx0827worldno1/polite-rabbit.git
cd polite-rabbit/mac
./scripts/build_app.sh
ditto dist/礼貌兔兔.app /Applications/礼貌兔兔.app
open /Applications/礼貌兔兔.app
```

---

## 首次使用：2 分钟获取 0 元免费 Google Gemini API Key

详细图文步骤请直接查看仓库内的完整 4 页 PDF 手册：[`../docs/礼貌兔兔_安装与免费Gemini_API申请教程.pdf`](../docs/礼貌兔兔_安装与免费Gemini_API申请教程.pdf)

1. 打开 Chrome 访问 `https://aistudio.google.com/api-keys` 并登录 Google 账号；
2. 点击右上角 **「创建 API 密钥」** → 在「选择项目」里点 **「创建项目」**（例如 `wa-free`）新建独立免费项目；
3. 核对列表下方显示 **「免费层级」**（**千万不要点**任何「设置结算信息/绑卡」蓝字）；
4. 点击该行最右侧第 1 个「复制」图标拿到完整 53 位新版 Key；
5. 粘贴进自动弹出的 **`礼貌兔兔设置`** 窗口 → 点 **「验证连通性」** 变绿 → 点顶部 **「打开辅助功能设置」** 勾选 **`礼貌兔兔`** → 可选打开 **「开机自动启动」**，切回原生 WhatsApp 即可开用！

---

## License

MIT License
