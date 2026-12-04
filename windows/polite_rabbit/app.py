"""托盘、设置窗和划词浮窗。热键依赖只在 Windows 启动时导入。"""
from __future__ import annotations

import ctypes
import sys
import threading
import tkinter as tk
from ctypes import wintypes
from dataclasses import replace
from pathlib import Path
from tkinter import ttk

from .config import (
    DEFAULT_MODEL,
    HOTKEYS,
    SCOPES,
    TONE_LABELS,
    Config,
    apply_tone,
    config_from_form,
    load_config,
    save_config,
)
from .gemini_client import GeminiClient, GeminiError
from .speech import is_speaking, speak, stop_speaking
from .translator import Translator, contains_chinese
from .win_hook import IS_WINDOWS, HotkeyService

_MUTEX_HANDLE = None
_POPUP_TONES = (
    ("california", "加州自然"),
    ("business", "商务标准"),
    ("support", "温和客服"),
)
POPUP_MARGIN = 12


class AppState:
    def __init__(self):
        self._lock = threading.Lock()
        self.boot_error = ""
        try:
            config = load_config()
        except ValueError as error:
            config = Config()
            self.boot_error = str(error)
        self._config = config

    def get(self) -> Config:
        with self._lock:
            return self._config

    def replace(self, config: Config) -> None:
        config.validate()
        save_config(config)
        with self._lock:
            self._config = config


def resource_path(rel_path: str) -> str:
    """源码运行用项目目录；PyInstaller 单文件用解压目录。"""
    base = getattr(sys, "_MEIPASS", None)
    root = Path(base) if base else Path(__file__).resolve().parent.parent
    return str(root / rel_path)


def _enable_dpi_awareness() -> None:
    if sys.platform != "win32":
        return
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
        user32.SetProcessDpiAwarenessContext.restype = wintypes.BOOL
        if user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4)):
            return
    except Exception:
        pass
    try:
        shcore = ctypes.WinDLL("shcore", use_last_error=True)
        shcore.SetProcessDpiAwareness.argtypes = [ctypes.c_int]
        shcore.SetProcessDpiAwareness.restype = ctypes.c_int
        if shcore.SetProcessDpiAwareness(2) == 0:
            return
    except Exception:
        pass
    try:
        shcore = ctypes.WinDLL("shcore", use_last_error=True)
        shcore.SetProcessDpiAwareness.argtypes = [ctypes.c_int]
        shcore.SetProcessDpiAwareness.restype = ctypes.c_int
        if shcore.SetProcessDpiAwareness(1) == 0:
            return
    except Exception:
        pass
    try:
        ctypes.WinDLL("user32", use_last_error=True).SetProcessDPIAware()
    except Exception:
        pass


def acquire_single_instance() -> bool:
    """Windows 下只允许一个进程抢键盘钩子。其他系统直接放行。"""
    global _MUTEX_HANDLE
    if sys.platform != "win32":
        return True
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.CreateMutexW.restype = wintypes.HANDLE
    ctypes.set_last_error(0)
    handle = kernel.CreateMutexW(None, False, "Local\\PoliteRabbitWinSingleton")
    _MUTEX_HANDLE = handle
    if ctypes.get_last_error() == 183:
        user32 = ctypes.WinDLL("user32", use_last_error=True)
        user32.MessageBoxW.argtypes = [wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.UINT]
        user32.MessageBoxW.restype = ctypes.c_int
        user32.MessageBoxW(None, "礼貌兔兔已经在后台运行啦，请看右下角托盘图标", "礼貌兔兔", 0x00000040)
        return False
    return True


def should_close_popup(pinned: bool, focus_inside: bool) -> bool:
    """钉住时不关；焦点还在浮窗或其子控件上时也不关。"""
    if pinned or focus_inside:
        return False
    return True


def clamp_popup_position(cursor_x, cursor_y, width, height, work_area) -> tuple[int, int]:
    """把浮窗左上角夹进工作区，四周留 12 像素，避免飞出屏幕或被任务栏挡住。"""
    left, top, right, bottom = work_area
    min_x = int(left) + POPUP_MARGIN
    min_y = int(top) + POPUP_MARGIN
    max_x = int(right) - int(width) - POPUP_MARGIN
    max_y = int(bottom) - int(height) - POPUP_MARGIN
    if max_x < min_x:
        max_x = min_x
    if max_y < min_y:
        max_y = min_y
    x = min(max(int(cursor_x), min_x), max_x)
    y = min(max(int(cursor_y), min_y), max_y)
    return x, y


def monitor_work_area(x: int, y: int):
    """鼠标所在显示器的工作区 (left, top, right, bottom)。非 Windows 返回 None。"""
    if sys.platform != "win32":
        return None
    try:
        user32 = ctypes.WinDLL("user32", use_last_error=True)

        class RECT(ctypes.Structure):
            _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long),
                        ("right", ctypes.c_long), ("bottom", ctypes.c_long)]

        class MONITORINFO(ctypes.Structure):
            _fields_ = [("cbSize", ctypes.c_ulong), ("rcMonitor", RECT),
                        ("rcWork", RECT), ("dwFlags", ctypes.c_ulong)]

        class POINT(ctypes.Structure):
            _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

        user32.MonitorFromPoint.argtypes = [POINT, ctypes.c_ulong]
        user32.MonitorFromPoint.restype = ctypes.c_void_p
        user32.GetMonitorInfoW.argtypes = [ctypes.c_void_p, ctypes.POINTER(MONITORINFO)]
        user32.GetMonitorInfoW.restype = wintypes.BOOL
        monitor = user32.MonitorFromPoint(POINT(int(x), int(y)), 2)
        if not monitor:
            return None
        info = MONITORINFO()
        info.cbSize = ctypes.sizeof(MONITORINFO)
        if not user32.GetMonitorInfoW(monitor, ctypes.byref(info)):
            return None
        work = info.rcWork
        return (int(work.left), int(work.top), int(work.right), int(work.bottom))
    except Exception:
        return None


def _apply_window_icon(window) -> None:
    if sys.platform != "win32":
        return
    icon = resource_path("assets/polite_rabbit.ico")
    if not Path(icon).is_file():
        return
    try:
        window.iconbitmap(icon)
    except Exception:
        pass


def _cursor_position() -> tuple[int, int]:
    if sys.platform != "win32":
        return 120, 120
    class Point(ctypes.Structure):
        _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]

    point = Point()
    ctypes.windll.user32.GetCursorPos(ctypes.byref(point))
    return point.x + 16, point.y + 16


def _tray_image():
    from PIL import Image, ImageDraw

    icon = Path(resource_path("assets/polite_rabbit_64.png"))
    if icon.is_file():
        return Image.open(icon)
    image = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    green = (37, 211, 102, 255)
    draw.ellipse((16, 4, 28, 24), fill=green)
    draw.ellipse((36, 4, 48, 24), fill=green)
    draw.ellipse((8, 18, 56, 60), fill=green)
    draw.ellipse((24, 34, 30, 40), fill=(20, 50, 28, 255))
    draw.ellipse((34, 34, 40, 40), fill=(20, 50, 28, 255))
    return image


class RabbitApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.state = AppState()
        self.translator = Translator()
        self.client = GeminiClient()
        self.hotkeys: HotkeyService | None = None
        self.icon = None
        self.settings: tk.Toplevel | None = None
        self.popup: tk.Toplevel | None = None
        self.status_var = tk.StringVar()
        self._speak_button = None
        self._speak_token = None
        root.title("礼貌兔兔")
        _apply_window_icon(root)
        root.protocol("WM_DELETE_WINDOW", self.quit)

    def start_hotkeys(self) -> bool:
        service = HotkeyService(self.state.get, self.translator, self.show_translation, self.show_error)
        if not service.start():
            return False
        self.hotkeys = service
        return True

    def start_tray(self) -> bool:
        try:
            import pystray
        except ImportError:
            return False
        try:
            image = _tray_image()
        except ImportError:
            return False
        menu = pystray.Menu(
            pystray.MenuItem("设置…", lambda icon, item: self.root.after(0, self.open_settings)),
            pystray.MenuItem("退出 礼貌兔兔", lambda icon, item: self.root.after(0, self.quit)),
        )
        self.icon = pystray.Icon("polite-rabbit", image, "礼貌兔兔", menu)
        threading.Thread(target=self.icon.run, daemon=True).start()
        return True

    def open_settings(self):
        if self.settings is not None and self.settings.winfo_exists():
            self.settings.deiconify()
            self.settings.lift()
            return
        config = self.state.get()
        window = tk.Toplevel(self.root)
        window.title("礼貌兔兔设置")
        window.geometry("560x760")
        window.minsize(480, 640)
        _apply_window_icon(window)
        self.settings = window
        window.protocol("WM_DELETE_WINDOW", window.destroy)

        frame = ttk.Frame(window, padding=16)
        frame.pack(fill="both", expand=True)
        frame.columnconfigure(1, weight=1)

        ttk.Label(frame, text="Gemini API Key").grid(row=0, column=0, sticky="w")
        key_var = tk.StringVar(value=config.api_key)
        ttk.Entry(frame, textvariable=key_var, show="*").grid(row=0, column=1, sticky="ew", pady=4)

        buttons = ttk.Frame(frame)
        buttons.grid(row=1, column=0, columnspan=2, sticky="w", pady=(0, 8))
        ttk.Button(buttons, text="测试连通性", command=lambda: self._test_key(key_var, model_var)).pack(side="left")
        ttk.Label(buttons, textvariable=self.status_var).pack(side="left", padx=8)

        ttk.Label(frame, text="模型").grid(row=2, column=0, sticky="w")
        model_var = tk.StringVar(value=config.model)
        ttk.Entry(frame, textvariable=model_var).grid(row=2, column=1, sticky="ew", pady=4)

        ttk.Label(frame, text="输入框热键").grid(row=3, column=0, sticky="nw", pady=4)
        hotkey_var = tk.StringVar(value=config.hotkey)
        hotkey_box = ttk.Frame(frame)
        hotkey_box.grid(row=3, column=1, sticky="w")
        for value, label in (("Alt+Enter", "Alt+Enter"), ("smartTab", "Tab（仅含中文时）"), ("Alt+T", "Alt+T")):
            ttk.Radiobutton(hotkey_box, text=label, value=value, variable=hotkey_var).pack(anchor="w")

        ttk.Label(frame, text="作用范围").grid(row=4, column=0, sticky="nw", pady=4)
        scope_var = tk.StringVar(value=config.scope)
        scope_box = ttk.Frame(frame)
        scope_box.grid(row=4, column=1, sticky="w")
        ttk.Radiobutton(scope_box, text="仅 WhatsApp", value="whatsapp", variable=scope_var).pack(anchor="w")
        ttk.Radiobutton(scope_box, text="全局", value="global", variable=scope_var).pack(anchor="w")

        ttk.Label(frame, text="中译英语气").grid(row=5, column=0, sticky="nw", pady=4)
        tone_var = tk.StringVar(value=config.tone if config.tone in TONE_LABELS else "california")
        tone_box = ttk.Frame(frame)
        tone_box.grid(row=5, column=1, sticky="w")
        zh_box = tk.Text(frame, height=6, wrap="word")

        for tone in ("california", "business", "support", "custom"):
            ttk.Radiobutton(tone_box, text=TONE_LABELS[tone], value=tone, variable=tone_var,
                            command=lambda tone=tone: self._use_settings_tone(tone, key_var, model_var, tone_var, zh_box)).pack(anchor="w")

        ttk.Label(frame, text="英文 → 中文").grid(row=6, column=0, sticky="nw", pady=4)
        en_box = tk.Text(frame, height=5, wrap="word")
        en_box.insert("1.0", config.prompt_en_to_zh)
        en_box.grid(row=6, column=1, sticky="ew", pady=4)

        ttk.Label(frame, text="中文 → 英文").grid(row=7, column=0, sticky="nw", pady=4)
        zh_box.insert("1.0", config.prompt_zh_to_en)
        zh_box.grid(row=7, column=1, sticky="ew", pady=4)

        ttk.Button(frame, text="保存", command=lambda: self._save(key_var, model_var, hotkey_var, scope_var, tone_var, en_box, zh_box)).grid(
            row=8, column=1, sticky="w", pady=8
        )
        ttk.Label(frame, text="划词翻译是 Alt+Q。替换只走 Ctrl+A / Ctrl+C / Ctrl+V，不会自动按回车。").grid(
            row=9, column=0, columnspan=2, sticky="w"
        )
        if self.state.boot_error:
            self.status_var.set(self.state.boot_error)

    def _use_settings_tone(self, tone, key_var, model_var, tone_var, zh_box):
        current = self.state.get()
        draft = replace(current, api_key=key_var.get().strip() or current.api_key,
                        model=model_var.get().strip() or current.model)
        if tone == "custom":
            text = zh_box.get("1.0", "end").strip() or current.custom_prompt_zh_to_en or current.prompt_zh_to_en
            draft = replace(draft, tone="custom", prompt_zh_to_en=text, custom_prompt_zh_to_en=text)
        try:
            updated = apply_tone(draft, tone)
            self.state.replace(updated)
        except (ValueError, OSError) as error:
            tone_var.set(current.tone)
            self.status_var.set(str(error) if isinstance(error, ValueError) else "配置保存失败")
            return
        tone_var.set(tone)
        zh_box.delete("1.0", "end")
        zh_box.insert("1.0", updated.prompt_zh_to_en)
        self.status_var.set(f"已切换为{TONE_LABELS.get(tone, tone)}")

    def _apply_tone(self, tone: str):
        try:
            self.state.replace(apply_tone(self.state.get(), tone))
        except ValueError as error:
            self.status_var.set(str(error))
            return
        self.status_var.set(f"已切换为{TONE_LABELS.get(tone, tone)}")

    def _save(self, key_var, model_var, hotkey_var, scope_var, tone_var, en_box, zh_box):
        try:
            config = config_from_form(
                self.state.get(),
                api_key=key_var.get().strip(),
                model=model_var.get().strip(),
                hotkey=hotkey_var.get() if hotkey_var.get() in HOTKEYS else "Alt+Enter",
                scope=scope_var.get() if scope_var.get() in SCOPES else "whatsapp",
                prompt_en_to_zh=en_box.get("1.0", "end").strip(),
                edited_zh=zh_box.get("1.0", "end").strip(),
                selected_tone=tone_var.get(),
            )
            self.state.replace(config)
        except ValueError as error:
            self.status_var.set(str(error))
            return
        self.status_var.set("已保存")

    def _test_key(self, key_var, model_var):
        key = key_var.get().strip()
        model = model_var.get().strip() or DEFAULT_MODEL
        if not key:
            self.status_var.set("先填写 API Key")
            return
        self.status_var.set("正在验证…")

        def save_verified_key():
            if key_var.get().strip() != key or (model_var.get().strip() or DEFAULT_MODEL) != model:
                self.status_var.set("输入已修改，请重新验证")
                return
            try:
                self.state.replace(replace(self.state.get(), api_key=key, model=model))
            except (ValueError, OSError):
                self.status_var.set("连接成功，但保存 Key 失败")
                return
            self.status_var.set("连接成功，已自动保存 Key")

        def work():
            try:
                self.client.send(api_key=key, model=model,
                                 system_prompt="Reply with the single word OK.", text="ping")
            except GeminiError as error:
                note = str(error)
            except Exception:
                note = "连接失败，请检查网络和 Key。"
            else:
                self.root.after(0, save_verified_key)
                return
            self.root.after(0, lambda: self.status_var.set(note))

        threading.Thread(target=work, daemon=True).start()

    def show_translation(self, text: str, source: str = ""):
        self.root.after(0, lambda: self._popup(text, source))

    def show_error(self, text: str):
        self.root.after(0, lambda: self._popup(text))

    def _popup(self, text: str, source: str = ""):
        if self.popup is not None and self.popup.winfo_exists():
            self.popup.destroy()
        popup = tk.Toplevel(self.root)
        self.popup = popup
        popup.title("礼貌兔兔")
        popup.attributes("-topmost", True)
        popup.resizable(False, False)
        _apply_window_icon(popup)
        width, height = 440, 300
        cursor_x, cursor_y = _cursor_position()
        area = monitor_work_area(cursor_x, cursor_y)
        if area is None:
            try:
                popup.update_idletasks()
                area = (0, 0, max(popup.winfo_screenwidth(), width + 24), max(popup.winfo_screenheight(), height + 24))
            except Exception:
                area = (0, 0, 1920, 1080)
        x, y = clamp_popup_position(cursor_x, cursor_y, width, height, area)
        popup.geometry(f"{width}x{height}+{x}+{y}")
        pinned = {"value": False}
        copy_text = {"value": text}
        body = ttk.Frame(popup, padding=12)
        body.pack(fill="both", expand=True)
        label = tk.Label(body, text=text, wraplength=410, justify="left", anchor="w")
        label.pack(fill="both", expand=True)
        tones = ttk.Frame(body)
        tones.pack(fill="x", pady=(8, 0))
        pin = ttk.Button(tones, text="📌 钉住")
        tone_buttons = {}

        def paint_tones():
            current = self.state.get().tone
            for tone_id, title in _POPUP_TONES:
                mark = "● " if current == tone_id else ""
                tone_buttons[tone_id].configure(text=f"{mark}{title}")
            pin.configure(text="📌 已钉住" if pinned["value"] else "📌 钉住")

        def toggle_pin():
            pinned["value"] = not pinned["value"]
            paint_tones()

        def choose_tone(tone: str):
            updated = apply_tone(self.state.get(), tone)
            try:
                self.state.replace(updated)
            except ValueError as error:
                self.status_var.set(str(error))
                return
            paint_tones()
            if not source or not contains_chinese(source):
                return
            label.configure(text="正在按这个语气重翻…")

            def work():
                try:
                    result = self.translator.translate(source, updated, "zh-en")
                except Exception as error:
                    result = str(error)

                def apply_result():
                    if not label.winfo_exists():
                        return
                    label.configure(text=result)
                    copy_text["value"] = result

                self.root.after(0, apply_result)

            threading.Thread(target=work, daemon=True).start()

        pin.configure(command=toggle_pin)
        pin.pack(side="left", padx=(0, 6))
        for tone_id, title in _POPUP_TONES:
            button = ttk.Button(tones, text=title, command=lambda tone_id=tone_id: choose_tone(tone_id))
            button.pack(side="left", padx=(0, 4))
            tone_buttons[tone_id] = button
        paint_tones()
        row = ttk.Frame(body)
        row.pack(fill="x", pady=(8, 0))
        speak_button = ttk.Button(row, text="喇叭", command=lambda: self._speak(copy_text["value"], speak_button, "喇叭"))
        speak_button.pack(side="left")
        if source.strip() and source.strip() != text.strip():
            source_button = ttk.Button(row, text="读原文", command=lambda: self._speak(source, source_button, "读原文"))
            source_button.pack(side="left", padx=(6, 0))
        copy_button = ttk.Button(row, text="复制", command=lambda: self._copy_popup(popup, copy_button, copy_text["value"]))
        copy_button.pack(side="right")

        def close_popup(_event=None):
            stop_speaking()
            if popup.winfo_exists():
                popup.destroy()

        popup.bind("<Escape>", close_popup)
        popup.bind("<FocusOut>", lambda _event: popup.after(80, lambda: self._close_if_blurred(popup, pinned)))
        popup.bind("<Destroy>", lambda event: stop_speaking() if event.widget is popup else None)
        popup.focus_force()

    def _speak(self, text: str, button, idle: str):
        if is_speaking() and self._speak_button is button:
            self._speak_token = None
            self._speak_button = None
            stop_speaking()
            if button.winfo_exists():
                button.configure(text=idle)
            return
        stop_speaking()
        token = object()
        self._speak_token = token
        self._speak_button = button
        button.configure(text="停止")

        def work():
            note = speak(text)

            def finish():
                if self._speak_token is not token:
                    return
                self._speak_button = None
                if button.winfo_exists():
                    button.configure(text=idle if note in ("ok", "fallback", "stopped") else "暂不可用")
                if note not in ("ok", "fallback", "stopped", "正在朗读"):
                    self.status_var.set(note)

            self.root.after(0, finish)

        threading.Thread(target=work, daemon=True).start()

    def _copy_popup(self, popup, button, text: str):
        popup.clipboard_clear()
        popup.clipboard_append(text)
        popup.update()
        button.configure(text="已复制")
        popup.after(1200, lambda: button.configure(text="复制") if popup.winfo_exists() else None)

    def _close_if_blurred(self, popup, pinned):
        if not popup.winfo_exists():
            return
        focus_inside = False
        try:
            focused = popup.focus_get()
            focus_inside = focused is not None and focused.winfo_toplevel() is popup
        except Exception:
            focus_inside = True
        if not should_close_popup(bool(pinned.get("value")), focus_inside):
            return
        stop_speaking()
        popup.destroy()

    def quit(self):
        stop_speaking()
        if self.hotkeys is not None:
            self.hotkeys.stop()
        if self.icon is not None:
            try:
                self.icon.stop()
            except Exception:
                pass
        self.root.quit()
        self.root.destroy()


def main():
    _enable_dpi_awareness()
    if not acquire_single_instance():
        return
    root = tk.Tk()
    root.withdraw()
    app = RabbitApp(root)
    if IS_WINDOWS:
        try:
            app.start_hotkeys()
        except Exception as error:
            app.state.boot_error = f"热键没有启动：{error}"
    tray = app.start_tray()
    if not tray or app.state.boot_error:
        app.open_settings()
    root.mainloop()
