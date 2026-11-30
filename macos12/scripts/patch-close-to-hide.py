#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把窗口红叉改成「只隐藏窗口」，不再走外壳（Rust）的 close 握手。

背景
----
electron-rs 运行时里，Electron 的 close 事件是：
    e.native.on(`close`, t => { !transport.closed && e.requestClose() && t.preventDefault() })
正常情况下 requestClose() 恒为 true，所以 Electron 侧确实 preventDefault 了。
但外壳（Rust）随后仍会销毁窗口 -> window.closed -> exit_if_empty -> 整个应用退出。
结果是点红叉 = 退出进程：Dock 小圆点消失、后台任务被切断。

只改 JS 层（不碰 Rust、无需重新编译），把红叉变成真正的隐藏：
    e.native.on(`close`, t => { t.preventDefault(); e.native.isDestroyed() || e.native.hide() })

这样进程、会话、Dock 小圆点全部保留；
再次唤回仍然走 Dock/启动台图标 -> app.on('activate') -> app.reopen -> Rust 显示窗口。

用法
----
  python3 patch-close-to-hide.py "/Applications/DSH Tauri.app"
  python3 patch-close-to-hide.py <app> --revert
"""
import sys
import os
import shutil
import subprocess
import datetime

OLD = "e.native.on(`close`,t=>{!this.deps.transport.closed&&e.requestClose()&&t.preventDefault()})"
NEW = "e.native.on(`close`,t=>{t.preventDefault(),e.native.isDestroyed()||e.native.hide()})"

BACKUP_ROOT = os.path.expanduser("~/Library/Application Support/DSH Tauri Installer/Backups")


def find_runtime(app):
    return os.path.join(app, "Contents/Resources/runtime/darwin-x64")


def current_identifier(path):
    """读取现有签名里的 identifier，重签时原样保留（避免 TCC/通知授权失效）。"""
    r = subprocess.run(["codesign", "-dv", path], capture_output=True, text=True)
    for line in (r.stderr or r.stdout).splitlines():
        line = line.strip()
        if line.startswith("Identifier="):
            return line.split("=", 1)[1].strip()
    return None


def sign(path):
    ident = current_identifier(path)
    cmd = ["codesign", "--force", "--deep", "--sign", "-"]
    if ident:
        cmd += ["-i", ident]
    cmd.append(path)
    subprocess.run(cmd, check=True, capture_output=True)


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    app = sys.argv[1].rstrip("/")
    revert = "--revert" in sys.argv
    rt = find_runtime(app)
    target = os.path.join(rt, "runtime/factory.cjs")
    if not os.path.exists(target):
        print(f"[x] 找不到 {target}")
        return 1

    src = open(target, encoding="utf-8", errors="surrogateescape").read()

    if revert:
        if NEW in src:
            src = src.replace(NEW, OLD)
            open(target, "w", encoding="utf-8", errors="surrogateescape").write(src)
            print("[+] 已还原为原始 close 逻辑")
        else:
            print("[ ] 未发现补丁痕迹，无需还原")
        sign(os.path.join(rt, "DSH Tauri.app"))
        sign(app)
        print("[+] 已重签（内层 -> 外层）")
        return 0

    if NEW in src:
        print("[ ] 补丁已存在，跳过写入")
    elif OLD in src:
        open(target, "w", encoding="utf-8", errors="surrogateescape").write(src.replace(OLD, NEW))
        print("[+] 已替换 close 处理逻辑：红叉 -> 隐藏窗口")
    else:
        print("[x] 未匹配到目标代码，可能版本不符。请检查 factory.cjs")
        return 1

    # 备份
    os.makedirs(BACKUP_ROOT, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    bak = os.path.join(BACKUP_ROOT, f"factory.cjs-{stamp}")
    shutil.copy2(target, bak)
    print(f"[+] 原始文件备份: {bak}")

    inner = os.path.join(rt, "DSH Tauri.app")
    sign(inner)
    print("[+] 内层已重签")
    sign(app)
    print("[+] 外层已重签")

    # 校验
    r = subprocess.run(["codesign", "--verify", "--verbose=2", inner],
                       capture_output=True, text=True)
    print("[=] 内层校验:", (r.stderr or r.stdout).strip().splitlines()[-1] if (r.stderr or r.stdout).strip() else "ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
