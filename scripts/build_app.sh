#!/bin/bash
# Assemble dist/礼貌兔兔.app with Swift Package Manager. Never calls xcodebuild.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
export LANG="${LANG:-en_US.UTF-8}"

ARCH="$(uname -m)"
swift build -c release --arch "$ARCH"
BIN_PATH="$(ARCH="$(uname -m)"
swift build -c release --arch "$ARCH" --show-bin-path)"
BIN="$BIN_PATH/WACompanionApp"
if [[ ! -x "$BIN" ]]; then
  echo "找不到可执行文件: $BIN" >&2
  exit 1
fi

APP="$ROOT/dist/礼貌兔兔.app"
case "$APP" in
  "$ROOT"/dist/*) ;;
  *) echo "拒绝把成品写到仓库 dist/ 以外的位置" >&2; exit 1 ;;
esac

rm -rf "$ROOT/dist/WA伴读.app" "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/WACompanion"
chmod +x "$APP/Contents/MacOS/WACompanion"

ICON_SRC="$ROOT/assets/polite_rabbit_icon.png"
AVATAR_SRC="$ROOT/assets/polite_rabbit_avatar.png"
if [[ ! -f "$ICON_SRC" || ! -f "$AVATAR_SRC" ]]; then
  echo "找不到兔兔图标: $ICON_SRC 或 $AVATAR_SRC" >&2
  exit 1
fi
ICONSET="$(mktemp -d)/AppIcon.iconset"
mkdir -p "$ICONSET"
sips -z 16 16 "$ICON_SRC" --out "$ICONSET/icon_16x16.png" >/dev/null
sips -z 32 32 "$ICON_SRC" --out "$ICONSET/icon_16x16@2x.png" >/dev/null
sips -z 32 32 "$ICON_SRC" --out "$ICONSET/icon_32x32.png" >/dev/null
sips -z 64 64 "$ICON_SRC" --out "$ICONSET/icon_32x32@2x.png" >/dev/null
sips -z 128 128 "$ICON_SRC" --out "$ICONSET/icon_128x128.png" >/dev/null
sips -z 256 256 "$ICON_SRC" --out "$ICONSET/icon_128x128@2x.png" >/dev/null
sips -z 256 256 "$ICON_SRC" --out "$ICONSET/icon_256x256.png" >/dev/null
sips -z 512 512 "$ICON_SRC" --out "$ICONSET/icon_256x256@2x.png" >/dev/null
sips -z 512 512 "$ICON_SRC" --out "$ICONSET/icon_512x512.png" >/dev/null
sips -z 1024 1024 "$ICON_SRC" --out "$ICONSET/icon_512x512@2x.png" >/dev/null
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"
rm -rf "$(dirname "$ICONSET")"
cp "$AVATAR_SRC" "$APP/Contents/Resources/polite_rabbit_avatar.png"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>zh-Hans</string>
  <key>CFBundleExecutable</key>
  <string>WACompanion</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>com.politerabbit.wa-companion</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>礼貌兔兔</string>
  <key>CFBundleDisplayName</key>
  <string>礼貌兔兔</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>15.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAccessibilityUsageDescription</key>
  <string>礼貌兔兔需要辅助功能权限，以便只读识别 WhatsApp 聊天内容，并在你按下快捷键时替换输入框里的草稿。不会自动发送消息，也不会修改 WhatsApp 本身。</string>
  <key>NSPrincipalClass</key>
  <string>NSApplication</string>
</dict>
</plist>
PLIST

if security find-identity -v -p codesigning 2>/dev/null | grep -q "WA-Companion-Local"; then
  codesign --force --deep --sign "WA-Companion-Local" "$APP"
  echo "已使用固定证书 WA-Companion-Local 签名。之后重编不会掉辅助功能权限。"
else
  codesign --force --deep --sign - "$APP"
  cat <<'EOF'

未找到固定证书 WA-Companion-Local，已使用临时自签名。
每次重编后，系统可能会要求重新勾选辅助功能权限。
一分钟建一张本地代码签名证书：
1. 打开「钥匙串访问」
2. 菜单栏「钥匙串访问」→「证书助理」→「创建证书…」
3. 名称填 WA-Companion-Local，身份类型选「自签名根证书」，证书类型选「代码签名」，点创建
4. 再运行一次 ./scripts/build_app.sh

EOF
fi

echo "APP=$APP"
file "$APP/Contents/MacOS/WACompanion"
plutil -p "$APP/Contents/Info.plist" | grep -E "CFBundleIdentifier|LSUIElement|CFBundleName|CFBundleDisplayName|CFBundleExecutable|CFBundleIconFile"
ls -l "$APP/Contents/Resources/AppIcon.icns" "$APP/Contents/Resources/polite_rabbit_avatar.png"
