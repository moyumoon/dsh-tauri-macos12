#!/bin/bash
# 修复「启动失败 / CORE_NATIVE_BOOTSTRAP_WRITE_FAILED: File exists (os error 17)」
#
# 适用：已经装好 DSH Tauri，但双击后停在「Installing 8 internal plugins…」并弹出启动失败。
# 原因：~/.local/bin 这个路径不是可写目录（悬空符号链接或同名普通文件），
#       桌面壳把内核引导脚本写进去时会 create_dir_all 失败并冒泡成启动错误。
# 做法：把异常路径挪到备份名，重建目录，预置与壳层逐字节一致的引导脚本，再重启应用。
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="/Applications/DSH Tauri.app"
PAYLOAD="$HERE/payload/asar-native.cjs"
STAMP=$(date +%Y%m%d-%H%M%S)

echo "== 现状"
ls -ld "$HOME/.local" "$HOME/.local/bin" 2>/dev/null || echo "   ~/.local 或 ~/.local/bin 不存在"

echo "== 退出运行中的实例"
osascript -e 'quit app "DSH Tauri"' >/dev/null 2>&1 || true
pkill -f "DSH Tauri.app/Contents/MacOS" >/dev/null 2>&1 || true
sleep 1

echo "== 重建 ~/.local/bin"
if [ -L "$HOME/.local" ] && [ ! -d "$HOME/.local" ]; then echo "   删除悬空链接 ~/.local"; rm -f "$HOME/.local"; fi
if [ -e "$HOME/.local" ] && [ ! -d "$HOME/.local" ]; then echo "   备份文件 ~/.local → ~/.local.bak-$STAMP"; mv "$HOME/.local" "$HOME/.local.bak-$STAMP"; fi
mkdir -p "$HOME/.local/bin" 2>/dev/null || true
if [ -L "$HOME/.local/bin" ] && [ ! -d "$HOME/.local/bin" ]; then echo "   删除悬空链接 ~/.local/bin"; rm -f "$HOME/.local/bin"; mkdir -p "$HOME/.local/bin"; fi
if [ -e "$HOME/.local/bin" ] && [ ! -d "$HOME/.local/bin" ]; then echo "   备份文件 ~/.local/bin → ~/.local/bin.bak-$STAMP"; mv "$HOME/.local/bin" "$HOME/.local/bin.bak-$STAMP"; mkdir -p "$HOME/.local/bin"; fi
mkdir -p "$HOME/.local/bin/.asar-native" 2>/dev/null || true

echo "== 预置内核引导脚本"
if [ -f "$PAYLOAD" ]; then
  cp -f "$PAYLOAD" "$HOME/.local/bin/asar-native.cjs" && echo "   已写入 ~/.local/bin/asar-native.cjs（$(wc -c <"$HOME/.local/bin/asar-native.cjs" | tr -d ' ') 字节）"
else
  echo "   未找到 payload/asar-native.cjs（把本脚本放在 dmg 根目录运行）"
fi

echo "== 重启"
if [ -d "$APP" ]; then
  open "$APP" && echo "   已启动，请观察是否还弹「启动失败」"
else
  echo "   未找到 $APP"
fi

echo
echo "如果仍然失败，把这条命令的输出发出来："
echo "  ls -ld ~/.local ~/.local/bin; file ~/.local/bin; ls -l ~/.local/bin | head"
echo "以及日志：~/Library/Application Support/dsh-tauri/logs/desktop.log"
read -r -p "回车关闭窗口" _ || true