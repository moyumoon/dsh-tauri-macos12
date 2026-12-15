#!/bin/bash
# 安装 DSH Tauri（macOS 12 · 内核 0.3.0-rc.2）到 /Applications
# 流程：清隔离标记 → 修复 ~/.local/bin → 备份旧版 → 安装 → 预置内核引导脚本 → 校验签名 → 启动
#
# 为什么要「修复 ~/.local/bin」：
#   桌面壳启动时会把 asar 内核引导脚本写到 ~/.local/bin/asar-native.cjs，
#   写入前调用 create_dir_all(~/.local/bin)。若该路径本身是悬空符号链接或同名普通文件
#   （历史版本/用户手工链接留下的），create_dir_all 会直接返回 EEXIST，
#   壳层把错误冒泡成「启动失败 / CORE_NATIVE_BOOTSTRAP_WRITE_FAILED: File exists (os error 17)」。
#   本脚本先把异常路径挪走并重建目录，再预置与壳层内容逐字节一致的引导脚本，
#   使壳层走到「内容已一致 → 跳过写入」的分支，从根上不再触发该错误。
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/DSH Tauri.app"
DEST="/Applications/DSH Tauri.app"
PAYLOAD="$HERE/payload/asar-native.cjs"
STAMP=$(date +%Y%m%d-%H%M%S)

pause() { read -r -p "回车退出" _ || true; }

if [ ! -d "$SRC" ]; then echo "未找到 DSH Tauri.app（请把本脚本放在 dmg 根目录）"; pause; exit 1; fi

echo "== 1. 清除隔离标记"
xattr -dr com.apple.quarantine "$SRC" 2>/dev/null || true

echo "== 2. 修复 ~/.local/bin（内核引导脚本的写入目标）"
if [ -L "$HOME/.local" ] && [ ! -d "$HOME/.local" ]; then
  echo "   ~/.local 是悬空符号链接 → 删除"; rm -f "$HOME/.local"
fi
if [ -e "$HOME/.local" ] && [ ! -d "$HOME/.local" ]; then
  echo "   ~/.local 是普通文件 → 备份为 ~/.local.bak-$STAMP"; mv "$HOME/.local" "$HOME/.local.bak-$STAMP"
fi
mkdir -p "$HOME/.local/bin" 2>/dev/null || true
if [ -L "$HOME/.local/bin" ] && [ ! -d "$HOME/.local/bin" ]; then
  echo "   ~/.local/bin 是悬空符号链接 → 删除"; rm -f "$HOME/.local/bin"; mkdir -p "$HOME/.local/bin"
fi
if [ -e "$HOME/.local/bin" ] && [ ! -d "$HOME/.local/bin" ]; then
  echo "   ~/.local/bin 是普通文件 → 备份为 ~/.local/bin.bak-$STAMP"; mv "$HOME/.local/bin" "$HOME/.local/bin.bak-$STAMP"; mkdir -p "$HOME/.local/bin"
fi
mkdir -p "$HOME/.local/bin/.asar-native" 2>/dev/null || true
if [ -f "$PAYLOAD" ]; then
  if cp -f "$PAYLOAD" "$HOME/.local/bin/asar-native.cjs" 2>/dev/null; then
    echo "   已预置 ~/.local/bin/asar-native.cjs（壳层将跳过写入）"
  else
    echo "   预置失败（不影响安装，壳层会自行写入）"
  fi
else
  echo "   未找到 payload/asar-native.cjs，跳过预置"
fi

echo "== 3. 关闭自动更新（打包默认关）"
STORE="$HOME/Library/Application Support/dsh-tauri/.store.dat"
mkdir -p "$HOME/Library/Application Support/dsh-tauri" 2>/dev/null || true
if [ -f "$STORE" ]; then
  if plutil -replace setting.auto_update -bool NO "$STORE" 2>/dev/null; then
    echo "   已有配置 → auto_update 改为 false"
  else
    echo "   已有配置无法解析，跳过（可在 设置 → 桌面端设置 手动关）"
  fi
else
  cat >"$STORE" <<'JSON'
{"setting":{"auto_update":false,"installed":false,"port":3080,"auto_start":true,"language":"zh-CN","preinstall_done":true,"cli_link_enabled":true,"close_action":"tray","core_asar":true,"local_plugin_hmr":true,"backup_retention_count":10,"backup_include_credentials":false,"force_xwayland":false,"zoom_factor":1.0,"proxy_url":"","language_explicit":false,"preset_hash":null,"active_core":null,"active_profile":"desktop","manual_port":null,"harness_max_heap_mb":null,"dependencies_root":null,"dsh_pkg_commit":null,"dsh_pkg_tag":null,"appearance":{"blur":false,"opacity":100,"palette":"default","sidebarOnly":false,"terminal":false,"transparency":false}}}
JSON
  echo "   首次安装 → 预置 auto_update=false"
fi

if [ -d "$DEST" ]; then
  echo "== 4. 备份旧版 → /Applications/DSH Tauri.app.bak-$STAMP"
  mv "$DEST" "/Applications/DSH Tauri.app.bak-$STAMP" || { echo "备份失败（旧版可能正在运行，请先 Cmd+Q 退出）"; pause; exit 1; }
fi

echo "== 5. 安装到 /Applications"
ditto "$SRC" "$DEST" || { echo "复制失败"; pause; exit 1; }
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

echo "== 6. 校验签名（ad-hoc）"
if codesign --verify --deep --strict "$DEST" 2>/dev/null; then
  echo "   签名校验通过"
else
  echo "   签名校验未通过——不影响本机运行；若启动提示“已损坏”，执行："
  echo "   xattr -dr com.apple.quarantine \"$DEST\""
fi

echo "== 7. 启动"
open "$DEST"
echo
echo "完成。旧版备份在 /Applications/DSH Tauri.app.bak-$STAMP（可自行删除）。"
echo "内核版本：0.3.0-rc.2 · 第三方插件：仅 DSH Market（已随包，无需联网安装）"
echo "若仍显示「启动失败」，双击 dmg 里的「修复启动失败.command」，或看："
echo "  ~/Library/Application Support/dsh-tauri/logs/desktop.log"
pause
