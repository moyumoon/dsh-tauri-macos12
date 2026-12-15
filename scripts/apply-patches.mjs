#!/usr/bin/env node
// 本仓补丁批量套用入口（独立可跑，不依赖 pnpm / 打包工程）。
//
// 用法：
//   node scripts/apply-patches.mjs <解包后的 dsh 内核根目录> [--shell <桌面包资源根>] [--write]
//
// 内核根目录指包含 node_modules/ 的那一层：
//   <root>/node_modules/@deepseek-ai/dsh-client-modules/lib/client.js
//   <root>/node_modules/@deepseek-ai/dsh-client-ui-renderer/lib/client.js
//
// 桌面包资源根指 app 内 resources/ 那一层（可选，不传则跳过壳补丁）：
//   <shell>/node_modules/dsh-tauri-model/dist/client.cjs
//   <shell>/node_modules/dsh-tauri-notification/dist/client.cjs
//
// 已打过补丁的文件会跳过，重复套用幂等。锚点对不上时直接抛错退出，
// 不会静默跳过，避免发出一个没打补丁的内核。

import fs from 'node:fs'
import path from 'node:path'
import { PATCHES, SHELL_PATCHES, applyCorePatch, isPatched } from './core-patches.mjs'

const argv = process.argv.slice(2)
const write = argv.includes('--write')
const shellIdx = argv.indexOf('--shell')
const shellRoot = shellIdx >= 0 ? argv[shellIdx + 1] : null
const root = argv.find(a => !a.startsWith('--') && a !== shellRoot)

if (!root && !shellRoot) {
  console.error('用法: node scripts/apply-patches.mjs <内核根目录> [--shell <桌面包资源根>] [--write]')
  process.exit(1)
}

function runPatches(patches, base, label) {
  const missing = patches.map(p => path.join(base, 'node_modules', p.name, p.file))
    .filter(f => !fs.existsSync(f))
  if (missing.length > 0) {
    console.error(`${label}下找不到以下目标文件，请确认传入的是包含 node_modules/ 的那一层：`)
    for (const f of missing) console.error('  ' + f)
    process.exit(1)
  }

  for (const patch of patches) {
    const file = path.join(base, 'node_modules', patch.name, patch.file)
    const source = fs.readFileSync(file, 'utf8')
    if (isPatched(source, patch)) {
      console.log(`[skip] ${patch.name} 已打过补丁（${patch.summary}）`)
      continue
    }
    const { source: patched, changed } = applyCorePatch(source, patch)
    console.log(`[${write ? 'write' : 'dry-run'}] ${patch.name} changed=${changed}（${patch.summary}）`)
    if (write) {
      fs.writeFileSync(file, patched, 'utf8')
      const after = fs.readFileSync(file, 'utf8')
      const ok = patch.markers.every(marker => after.includes(marker))
      console.log(`        落盘后标记复核: ${ok ? '通过' : '失败'}`)
      if (!ok) process.exit(1)
    }
  }
}

if (root) {
  runPatches(PATCHES, root, '在内核根目录')
}

if (shellRoot) {
  if (!fs.existsSync(shellRoot)) {
    console.error(`壳资源根目录不存在: ${shellRoot}`)
    process.exit(1)
  }
  runPatches(SHELL_PATCHES, shellRoot, '在桌面包资源根目录')
}

if (!write) {
  console.log('\n干跑通过，未改动文件。确认无误后加 --write 落盘。')
} else {
  console.log('\n补丁已落盘，可重新打包内核（asar 或 node_modules）并由内向外重签。')
}
