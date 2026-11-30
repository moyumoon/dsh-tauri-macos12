import { insertAfter } from '../scripts/patch-anchors.mjs'

// 核心补丁清单（macOS 12 适配）。
//
// 这些补丁以前写成 patches/*.patch 并由 pnpm 的 patchedDependencies 在 install 阶段
// 套用，版本键写死成开区间，补丁正文又是逐行 git diff 的上下文：上游一发新版本、
// client bundle 被压缩成单行就 ERR_PNPM_PATCH_FAILED，整个安装直接失败。
// 现在改成「部署产物 + 语义锚点」：任何 dsh 版本都按同一份补丁改写，锚点对不上就
// 报错（见 scripts/patch-anchors.mjs），不会静默跳过。
import modules from '../patches/dsh-client-modules.mjs'
import renderer from '../patches/dsh-client-ui-renderer.mjs'
import shellModel from '../patches/dsh-tauri-model.mjs'
import shellNotification from '../patches/dsh-tauri-notification.mjs'

// 内核补丁：目标在内核 asar 解包目录的 node_modules/@deepseek-ai/ 下。
export const PATCHES = [modules, renderer]

// 桌面壳补丁：目标在桌面包资源目录的 node_modules/dsh-tauri-*/ 下，
// 跟随 0.34.0 桌面壳，不属于内核 asar。
export const SHELL_PATCHES = [shellModel, shellNotification]

// 每个补丁的 markers 是补丁自己写进去的固定文本，用来判断「已经打过」。
export function isPatched(source, patch) {
  return patch.markers.every(marker => source.includes(marker))
}

// 就地改写一个文件内容：已打过则原样返回，否则执行补丁并复核标记。
export function applyCorePatch(source, patch) {
  if (isPatched(source, patch)) return { source, changed: false }
  const patched = patch.apply(source)
  if (patched === source) {
    throw new Error(`${patch.name}: 补丁执行后文件没有任何变化（${patch.summary}）`)
  }
  const missing = patch.markers.filter(marker => !patched.includes(marker))
  if (missing.length > 0) {
    throw new Error(`${patch.name}: 打完补丁仍缺少标记 ${missing.join(' / ')}`)
  }
  return { source: patched, changed: true }
}
