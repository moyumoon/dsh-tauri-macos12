#!/bin/bash
# 打 DSH Tauri 的 dmg：从已备好的 .app 生成带安装脚本 + 引导脚本预置的镜像
# 用法: build-dmg.sh <app 路径> <版本> <输出 dmg>
#   例: build-dmg.sh "/Applications/DSH Tauri.app" 0.3.0-rc3 ~/soft/dsh/00/DSH-Tauri-macOS12-x64-0.3.0-rc3.dmg
set -eu

SRC_APP="${1:?用法: build-dmg.sh <app> <版本> <输出 dmg>}"
VER="${2:?缺少版本号}"
OUT="${3:?缺少输出路径}"

HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d /tmp/dshdmg.XXXXXX)"
DMG_DIR="$WORK/dmg"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$DMG_DIR/payload"
echo "== 复制 app"
ditto "$SRC_APP" "$DMG_DIR/$(basename "$SRC_APP")"

echo "== 抽取内核引导脚本"
python3 "$HERE/extract-bootstrap.py" "$SRC_APP" -o "$DMG_DIR/payload/asar-native.cjs"
node --check "$DMG_DIR/payload/asar-native.cjs"

echo "== 放置安装/修复脚本"
cp "$HERE/dmg-install.command" "$DMG_DIR/安装 DSH Tauri.command"
cp "$HERE/dmg-repair.command" "$DMG_DIR/修复启动失败.command"
chmod 755 "$DMG_DIR/安装 DSH Tauri.command" "$DMG_DIR/修复启动失败.command"
ln -sfn /Applications "$DMG_DIR/Applications"

echo "== 打包"
hdiutil create -volname "DSH Tauri $VER" -srcfolder "$DMG_DIR" -ov -format UDZO -fs HFS+ "$OUT" >/dev/null
echo "== 完成：$OUT"
shasum -a 256 "$OUT"
du -h "$OUT"