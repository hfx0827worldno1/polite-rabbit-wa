export const overlayCSS = `
:host { all: initial; }
.panel { position: fixed; z-index: 2147483647; top: 0; left: 0; width: 0; height: 0; }
.card, .launcher { pointer-events: auto; font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #1b2430; }
.launcher {
  position: fixed; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 12px;
  background: #fff; box-shadow: 0 8px 24px rgba(16, 24, 40, .18); cursor: pointer;
}
.launcher img { width: 34px; height: 34px; border-radius: 12px; display: block; }
.card {
  position: fixed; width: min(320px, calc(100vw - 16px)); padding: 10px 12px 8px;
  border-radius: 14px; background: #fff; border: 1px solid #d7ebdf;
  box-shadow: 0 12px 32px rgba(16, 60, 36, .16);
}
.bar, .row { display: flex; align-items: flex-start; gap: 6px; }
.bar { align-items: center; margin-bottom: 6px; }
.title { font-size: 12px; font-weight: 700; color: #0c7a40; flex: 1; }
.body, .source { margin: 0; font-size: 14px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
.source { color: #5d6b76; font-size: 12px; }
.row + .row { margin-top: 6px; }
.tools { display: flex; gap: 4px; flex: none; }
button.text, button.icon, button.close {
  border: 0; background: #e8f8ee; color: #0c7a40; border-radius: 8px; cursor: pointer;
  font: inherit; font-size: 12px;
}
button.text { padding: 4px 8px; }
button.icon, button.close {
  width: 28px; height: 28px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
}
button.icon.is-on { background: #12a15a; color: #fff; }
button.icon svg { width: 16px; height: 16px; display: block; }
button.tone[aria-pressed="true"] { background: #12a15a; color: #fff; }
.tones { display: flex; gap: 4px; margin-top: 8px; }
.capsule {
  position: fixed; padding: 6px 12px; border-radius: 999px; background: #14532d; color: #fff;
  font-size: 12px; line-height: 1.4; pointer-events: none; box-shadow: 0 6px 16px rgba(16, 60, 36, .18);
  opacity: 1; transition: opacity .28s ease;
}
.capsule.out { opacity: 0; }
.hint, .pr-hint { margin: 6px 0 0; font-size: 12px; color: #9f3b32; }
.loading { color: #5d6b76; }
`;
