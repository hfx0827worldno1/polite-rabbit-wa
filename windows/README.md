# 礼貌兔兔 Windows

给 Windows 用的桌面小工具。在输入框里把中文换成加州口语英文，选中英文则弹出大白话中文。不会自动按回车。

## 界面示意图（按实际代码 1:1 绘制）

| 礼貌兔兔设置窗 + 右下角系统托盘 | 置顶译文浮窗（📌 钉住 + 3 语气重翻 + 朗读） |
| :---: | :---: |
| ![Windows 设置窗与托盘示意图](assets/preview_win_settings.png) | ![Windows 置顶浮窗示意图](assets/preview_win_popup.png) |

## 怎么用

1. 安装 Python 3.11+，在本目录执行 `python -m pip install -r requirements.txt`。
2. 运行 `python main.py`。第一次会打开「礼貌兔兔设置」。托盘图标是兔兔原图。Windows 上如果已经有一个在跑，再开一次会提示「礼貌兔兔已经在后台运行啦，请看右下角托盘图标」，然后退出，避免两个进程同时抢键盘。
3. 填入 Gemini API Key，点「测试连通性」，再点「保存」。配置写在 `%APPDATA%\PoliteRabbit\config.json`（含 Key、模型、热键、作用范围和 Prompt）。
4. 默认只在窗口标题含 WhatsApp 时生效，可在设置里改成「全局」。
5. 热键：
   - `Alt+Enter`：输入框中文原地换成英文（也可改成 `Tab`，仅当内容含中文；或 `Alt+T`）
   - `Alt+Q`：把选中的英文翻成中文浮窗
6. 浮窗可以点「📌 钉住」，钉住后切回聊天窗口也不会消失，方便边看长译文边打字。三个语气按钮会标出当前语气（前面带 `●`）。原文里有中文时，点语气会立刻用新语气重翻。喇叭在朗读时变成「停止」，再点一次就停下；关掉浮窗也会停。
7. 中译英默认是「加州达人轻松风」。设置里可以换成「商务正式风」或「售后安抚客服风」。改过的中译英 Prompt 会当作自定义保留。朗读优先用免费的 Edge 拟人声；Windows 上系统语音不再闪黑框。失败时只提示「朗读暂时不可用」。

替换过程是 `Ctrl+A` → `Ctrl+C` → 翻译 → `Ctrl+V`，随后恢复原来的剪贴板。剪贴板里如果还留着截图，热键会跳过那张图、继续翻译，不再整段罢工。高分屏和多显示器下，浮窗会留在鼠标所在屏幕的工作区内。

## 打包

兔兔图标在 `assets/polite_rabbit.ico`（含 16/32/48/64/128/256）和 `assets/polite_rabbit_64.png`。需要重做时，在本目录执行 `python scripts/make_icon.py`（只读取 Mac 原版 PNG，不改那个目录）。

在 Windows 上执行：

```powershell
powershell -ExecutionPolicy Bypass -File build_win.ps1
```

脚本会带上 `--icon assets/polite_rabbit.ico` 和 `--add-data "assets;assets"`。产物是 `dist\PoliteRabbit-Win.exe`。

推到 GitHub 后，`.github/workflows/build-windows.yml` 会在 `windows-latest` 上先跑单测、核对图标，再打出同一个 exe，并放到 Actions 的 Artifact `PoliteRabbit-Win` 里。

本地自检（不要弹出真实窗口）：

```bash
python3 -m unittest discover -s tests -v
```
