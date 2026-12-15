#!/usr/bin/env python3
"""从桌面壳二进制里抽出内置的 asar 内核引导脚本（writing it out for dmg pre-seed).

壳层 service/core/native.rs 的 source = prelude + include_str!("asar-native.cjs")，
编译后作为一段连续 UTF-8 字符串嵌进 Contents/MacOS/deepseek-harness-desktop。
装包时把这段原样预置到 ~/.local/bin/asar-native.cjs，壳层读回比对相等即跳过写入，
可绕开「~/.local/bin 不是正常目录 → create_dir_all 返回 EEXIST」的首装失败。

用法: extract-bootstrap.py "/path/to/DSH Tauri.app" -o payload/asar-native.cjs
"""
import argparse
import pathlib
import sys

PRELUDE = b"\n{\n  const process = require('node:process')"
TAIL = (
    b"module.exports(process.env.DSH_CORE_ARCHIVE, "
    b"process.env.DSH_CORE_NATIVE_CACHE)\n}\n"
)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("app")
    ap.add_argument("-o", "--out", default="payload/asar-native.cjs")
    args = ap.parse_args()

    binary = pathlib.Path(args.app) / "Contents/MacOS/deepseek-harness-desktop"
    blob = binary.read_bytes()

    start = blob.find(PRELUDE)
    if start < 0:
        print("未找到引导脚本前导段", file=sys.stderr)
        return 1
    end = blob.find(TAIL, start)
    if end < 0:
        print("未找到引导脚本结尾哨兵", file=sys.stderr)
        return 1
    script = blob[start : end + len(TAIL)]

    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(script)
    print(f"{out} {len(script)} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())