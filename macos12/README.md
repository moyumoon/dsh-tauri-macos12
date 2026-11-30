# DSH macOS 12 适配版

手里有台 iMac 和好几台 MacBook，配置都是早年的顶配，无奈系统只能升级到 12。用之无味，弃之可惜。在豆包大神的帮助下，下定决心将 DSH 适配了 macOS 12，dsh 内核升级至 0.2.3-alpha.3。

本仓库提供两类内容：一是打好补丁、可直接安装的 macOS 12 Intel 安装镜像；二是适配所用的补丁脚本与打包步骤，供同机型、同系统版本的用户参考复刻。

## 适配环境

| 项目 | 取值 |
| --- | --- |
| 系统 | macOS 12.7.6（Intel x86_64，MacBookPro11,5，硬件上限 macOS 12） |
| 桌面外壳 | DSH Tauri 0.34.0 |
| 内嵌 Electron | 43.0.0（内嵌 Node.js v24.17.0，V8 15.0.245.13，ABI 148） |
| dsh 内核 | 0.2.3-alpha.3，已打本仓内核补丁与桌面壳补丁，随包内置 |
| 架构 | Intel x86_64 单切片 |

> 说明：官方分发的桌面包面向较新的 macOS 与 Electron 版本，原生绑定、前端模块映射、系统版本标记三处都不兼容 macOS 12。下面按踩坑顺序记录匹配的难点和内容。

## 普通用户：直接安装 dmg

适用对象：macOS 12（Monterey）Intel 芯片的老 Mac，不想碰终端和补丁，装上就用。

1. 下载 `DSH-Tauri-macOS12-x64-0.2.3-rc7.dmg`（约 319 MiB），直链地址：

   [DSH-Tauri-macOS12-x64-0.2.3-rc7.dmg](https://cnb.cool/cnbnasa/dsh-tauri-macos12/-/commit-assets/download/3eca94fe0341018249b11f5905536d904f8a81e4/DSH-Tauri-macOS12-x64-0.2.3-rc7.dmg)

   说明：这个镜像 319 MiB，超过 Release 附件的单文件上限（64 MB），因此以「提交附件」形式挂在
   [`3eca94fe`](https://cnb.cool/cnbnasa/dsh-tauri-macos12/-/commit/3eca94fe0341018249b11f5905536d904f8a81e4) 这次提交上。链接可直接下载，无需登录；[v0.2.3-rc7 Release](https://cnb.cool/cnbnasa/dsh-tauri-macos12/-/releases/tag/v0.2.3-rc7) 的正文里也放了同一条直链。

   > 下载后核对校验值：`shasum -a 256` 应为 `4a58234d2bccd46c45e4659df5a625bfa6d16b5211470bf10751be93a1cdf5c6`。
2. 双击打开 dmg，把 `DSH Tauri.app` 拖进 `Applications` 文件夹。
3. 首次启动若被 Gatekeeper 拦截（应用未取得 Apple 开发者签名，属正常现象）：
   - 打开「系统设置 → 隐私与安全性」，在提示处点「仍要打开」；
   - 若提示「已损坏」，打开终端执行下面这条命令移除下载隔离标记，再重新打开：

   ```
   xattr -dr com.apple.quarantine "/Applications/DSH Tauri.app"
   ```

4. 启动后在模型服务商页面选好供应商，填入对应 API Key 即可使用。

安装包内核已内置打补丁的 `deepseek-harness-pkg-macos-x64.asar`，不依赖本机另装 Node.js 或全局 dsh 命令行，也不需要联网下载内核。

下载后可在终端核对校验值，避免文件损坏：

```
shasum -a 256 /path/to/DSH-Tauri-macOS12-x64-0.2.3-r3.dmg
```

应得到 `7a905f6901112bcf861c63d1e22fa6fd24a870521b990a6307c77f640c60b3e5`。

## 想复刻：补丁怎么用

适用对象：拿到官方桌面包或解包后的 dsh 内核，想在自己机器上重新打补丁、重新打包的人。

### 补丁清单

| 补丁脚本 | 作用 | 是否进自动套用清单 |
| --- | --- | --- |
| `patches/dsh-client-modules.mjs` | 模块 id 与 cordis 短名服务别名桥接，修复模型设置页整块空白 | 是 |
| `patches/dsh-client-ui-renderer.mjs` | 导出 `SlotOutlet` 槽位组件，供桌面壳渲染设置侧栏与扩展面板 | 是（内核） |
| `patches/dsh-tauri-model.mjs` | 补回被上游删除的 `rankByName` 本地兼容排序，修复「添加模型」面板白板 | 是（桌面壳） |
| `patches/dsh-tauri-notification.mjs` | 通知插件 inject 补挂 `uiSession` 与 `uiSession.sessionStatus`，消除会话状态告警 | 是（桌面壳） |
| `scripts/patch-close-to-hide.py` | 把窗口红叉改为「收起窗口」：进程与后台 harness 保留，正在跑的任务不中断，Dock 小圆点保留 | 是（运行时 JS 层） |
| `patches/dsh-client-ui-plugin-manager.mjs` | 上游参照补丁，插件管理器导出修复 | 否，仅保留对照 |
| `patches/sharp.mjs` | 上游参照补丁，图像依赖兼容 | 否，仅保留对照 |
| `patches/vscode-ripgrep.mjs` | 上游参照补丁，ripgrep 检索兼容 | 否，仅保留对照 |

### 前置条件

- Node.js 18 及以上（仓库脚本为 ESM，本机用 Node 24 验证通过）。
- 已解包出 dsh 内核目录，即存在 `<内核根>/node_modules/@deepseek-ai/dsh-client-modules/lib/client.js` 这一层。官方 asar 可用 `@electron/asar` 解包：

  ```
  npx @electron/asar extract deepseek-harness-pkg-macos-x64.asar <内核根目录>
  ```

- 桌面壳补丁作用在桌面包资源目录，即存在 `<壳资源根>/node_modules/dsh-tauri-model/dist/client.cjs` 这一层。对成品 `.app` 而言，壳资源根为 `DSH Tauri.app/Contents/Resources/resources`。

### 套用步骤

在仓库根目录执行：

```
# 先干跑复核锚点是否命中，不改文件；--shell 后接桌面包资源根，套用两个桌面壳补丁
node scripts/apply-patches.mjs <内核根目录> --shell <壳资源根>

# 确认 dry-run 输出 changed=true 后，落盘套用
node scripts/apply-patches.mjs <内核根目录> --shell <壳资源根> --write
```

脚本会遍历 `scripts/core-patches.mjs` 清单：内核补丁（modules 桥接、renderer 导出）套到内核根，桌面壳补丁（model 排序兼容、notification 注入）套到壳资源根。两类根目录均可省略不传，只套对应那一组：

- 已打过的文件自动跳过，重复套用幂等；
- 锚点对不上直接抛错退出，不静默跳过，避免发出没打补丁的内核；
- 落盘后复核补丁标记是否在位，缺失则以非零退出码报错。

### 重新打包与签名

1. 打补丁后把内核目录重新压回 asar：

   ```
   npx @electron/asar pack <内核根目录> deepseek-harness-pkg-macos-x64.asar
   ```

2. 用新 asar 替换桌面包 `Contents/Resources/resources/dsh/` 下的旧 asar。
3. 按依赖方向由内向外 ad-hoc 重签：Electron Framework.framework、四个 Helper、内嵌 Electron app、外层整包。本机无 Developer ID 证书，使用 `codesign --force --deep --sign -`，`codesign --verify --deep --strict` 通过即可。`spctl` 在 ad-hoc 下返回 rejected 属正常现象，不影响本机运行。

## 匹配的难点和内容

### 1. 内嵌 Electron 运行时整体替换

官方包内置的 Electron 版本与本机系统、Node ABI 指纹对不上，原生 `.node` 模块按指纹白名单校验加载失败。处理方式是把内嵌 Electron 运行时整体换成 43.0.0（darwin-x64），其内嵌 Node 24.17.0 与本机外部 Node 24.22.3 同属 Node 24 主线，原生绑定才能过 requireBuiltin 指纹校验。

运行时镜像来自 Electron 官方 npmmirror 二进制分发：

`https://registry.npmmirror.com/-/binary/electron/<tag>/electron-<tag>-darwin-x64.zip`

替换后由内向外依次重签：Electron Framework.framework、四个 Helper（主 Helper、GPU、Renderer、Plugin）、内嵌 Electron app、外层整包。

### 2. 前端模块 id 与 cordis 短名服务别名桥接

这是模型设置页整块空白的根因。

cordis 4.1 的隔离表严格按短名（typert、connection、remote 等）查模块 id 提供的服务，没有别名、没有前缀剥离、也没有模块 id 回退。上游 wire manifest 的 `inject` 字段填的是模块 id（例如 `@deepseek-ai/dsh-typert-registry`），bundle 的 `exports.inject` 与类 `super(ctx, 短名)` 用的却是 cordis 短名。两套命名对不上，gateway 等 consumer fiber 一直卡在 PENDING，依赖 remote、llm、settings 的前端面板整块渲染不出来。

修复落在唯一可改的浏览器侧 bootstrap 包 `@deepseek-ai/dsh-client-modules` 的 `apply(ctx)` 里：监听 `internal/service` 事件，按 entry fiber 的 `provisions` 反查短名归属，给模块 id 补挂同一个服务别名，带去重与异常兜底。先到的 provider 先注册，后到的 consumer 直接按短名取到服务。

### 3. renderer 槽位组件导出缺失

桌面端要在自己的壳里渲染槽位（设置侧栏、扩展面板都直接用 `<SlotOutlet>`），必须从 renderer 包里拿到 `SlotOutlet` 组件。上游只导出 `SlotRegistry`、`apply`、`inject`，这里在模块收尾处补一行导出。

### 4. 内嵌 app 最低系统版本标记修正

内嵌 Electron app 的 `Info.plist` 把 `LSMinimumSystemVersion` 写成了 `13.0`，本机 macOS 12.7.6 低于该要求，LaunchServices 判定 bundle 不可用，在 Dock 图标上叠加禁止斜杠。内嵌主二进制自身的 `LC_BUILD_VERSION minos` 本就是 `12.0`，只有 plist 那一处标高。

处理方式是把内嵌 plist 的最低系统版本改为 `12.0`，随后重新注册 LaunchServices 条目并清理旧卷残留。改完后运行实例图标为完整蛇形，不再叠加斜杠。

### 5. 签名资源失配后的由内向外重签

运行时整体换成 Electron 43.0.0 后，旧签名覆盖的 CodeResources、Helper、Framework 的 locale pak 与 chrome pak 全部与新二进制失配，`codesign --verify` 报大量 file modified。必须按依赖方向由内向外重签，先 Framework，再四个 Helper，再内嵌 app，最后外层整包，外层签名才能正确覆盖内层。

### 6. 本地内核蓝本与覆盖关系

桌面外壳的 dsh 引擎在 manifest 里标记为 `overridable: true`，允许被本地蓝本覆盖。桌面端识别两类核心：`local` 为 `~/.local/lib/node_modules` 下的全局蓝本，优先级最高；`app` 为随包内置的 asar 内核。本机日常运行由全局 0.2.3-alpha.3 蓝本兜底，打包交付时则把打过补丁的同版本 asar 内置进安装包，保证在没有全局蓝本的干净机器上也能自启动。

### 7. 添加模型面板白板：rankByName 被上游移除

0.2.3 内核按官方升级指南 shared-search-filter 把 `rankByName` 从 `@deepseek-ai/dsh-client-ui-primitives` 删除，排序能力迁到 `@deepseek-ai/dsh-util-text-search` 的 `TextSearchIndex`。桌面壳自带的 `dsh-tauri-model` 仍从 primitives 取 `s.rankByName(items, query)`，函数变成 undefined，一渲染「添加模型」候选弹窗就抛 `(0, s.rankByName) is not a function`，把 `settings.section` 槽位整块拖成白板。全 app 只有这一处调用。

修复在 `dsh-tauri-model/dist/client.cjs` 内补一个等价本地 fuzzy 排序 `__dshRankByNameCompat`，按 name / label 的有序子序列匹配、前缀优先、保留原候选对象，空查询返回全量，非法输入兜底空切片，再把旧调用替换过去。

### 8. 通知插件 inject 未声明会话状态

桌面壳通知插件 `dsh-tauri-notification` 注册槽位时，inject 列表只声明 `slots`、`locale`、`sessions`，运行时却读取 `uiSession` 与 `uiSession.sessionStatus`。cordis 按 inject 表做隔离校验，未声明的依赖取不到服务，前端报 `cannot get property "uiSession.sessionStatus" without inject`。修复在 inject 数组补挂这两项。

### 9. 原生绑定解包目录权限导致加载链中断

内核原生绑定解包脚本把 asar 内目录模式 `0644`（无 x 位）原样 chmod 回临时目录，目录自身不可遍历，后续清理 `rmSync` 时报 `ENOTEMPTY`，整条加载链抛 `No usable native binding found`。该脚本模板嵌在主二进制 `deepseek-harness-desktop` 里，每次启动由二进制重写 `~/.local/bin/asar-native.cjs`，改外部文件会被覆盖。

修复必须等长改二进制模板：两处 `fs.chmodSync(destination, stat.mode)` 改为 `fs.chmodSync(destination,stat.mode|448)`（目录位加可执行权限），每处加 3 字节共 6 字节；靠删掉一处行首 6 个空格抵消总长，保证二进制字节数不变。改完由内向外重签。

### 10. 红叉退出而非隐藏

点窗口红叉时应用直接退出，后台 harness 一起停，Dock 小圆点消失，正在跑的任务被切断。配置侧先排除：`.store.dat` 的 `close_action` 为 `"tray"`，且该文件 mtime 与退出时刻一致。日志侧确认是完整退出而非隐藏：`run loop finished, shutting the runtime down` → `RUN_EVENT_EXIT` → 约 3.5 秒后新的 `STARTUP_BOOT`，harness pid 变更。因为冷启动只要 3.5 秒，体感接近隐藏，容易误判。

上游 `apps/desktop/src-tauri/src/lib.rs` 的 `RunEvent::Reopen` 分支、`desktop/builder.rs` 的 `CloseRequested` 处理、`desktop/activation.rs` 的 `should_switch_to_accessory` 都在，`close_action == "tray"` 时应 `api.prevent_close()` 后隐藏窗口，理论上不该退出，说明握手在 electron-rs 转发层断掉。运行时侧反证：`runtime/window.cjs` 的 `requestClose()` 在 `allowClose` 为假时恒返回 `true`，`runtime/factory.cjs` 的 close 处理因此确实拦下了 Electron 的关闭，窗口最终仍被销毁，销毁动作来自外壳一侧。

修复点在 Rust 侧，但适配机无 Xcode 与 cargo，无法重编译，因此改在运行时 JS 层就地拦截，不再上报外壳：

```js
// runtime/factory.cjs
// 原
e.native.on(`close`,t=>{!this.deps.transport.closed&&e.requestClose()&&t.preventDefault()})
// 改
e.native.on(`close`,t=>{t.preventDefault(),e.native.isDestroyed()||e.native.hide()})
```

红叉于是只隐藏窗口，进程、harness、会话、Dock 小圆点全部保留，外壳完全不知道窗口被关过。唤回仍走原生链路：`app.on('activate')` → `app.reopen` → 外壳 `show_main_window`。彻底退出用 `Cmd + Q`，`before-quit` 路径未受影响。改后由内向外 ad-hoc 重签，脚本 `scripts/patch-close-to-hide.py` 支持 `--revert` 还原。

## 仓库结构

```
patches/
  dsh-client-modules.mjs            服务别名桥接补丁（内核，自动套用）
  dsh-client-ui-renderer.mjs        SlotOutlet 导出补丁（内核，自动套用）
  dsh-tauri-model.mjs               rankByName 本地兼容排序（桌面壳，自动套用）
  dsh-tauri-notification.mjs        通知插件 inject 补 uiSession（桌面壳，自动套用）
  dsh-client-ui-plugin-manager.mjs  上游参照补丁
  sharp.mjs                         上游参照补丁
  vscode-ripgrep.mjs                上游参照补丁
scripts/
  apply-patches.mjs                 补丁批量套用入口（支持 dry-run / --write / --shell）
  core-patches.mjs                  内核与壳补丁清单、套用、复核契约
  patch-anchors.mjs                 语义锚点改写工具（沿用上游）
  patch-close-to-hide.py            红叉改为收起窗口（运行时 JS 层，支持 --revert）
docs/
  adaptation-notes.md               适配过程与复现步骤详记
```

补丁套用沿用上游的「部署产物 + 语义锚点」机制：任何 dsh 版本都按同一份补丁改写，锚点对不上直接报错退出，不静默跳过、不降级。每个补丁的 `markers` 是补丁自己写进去的固定文本，用来判断文件是否已经打过。

## 复现要点

1. 准备 macOS 12 Intel 机器，外部 Node.js 24.x 加入 `PATH`。
2. 取得 DSH Tauri 桌面包，把内嵌 Electron 运行时替换为 43.0.0 darwin-x64。
3. 解包内核 asar，用 `scripts/apply-patches.mjs` 套用两个内核补丁（modules 桥接、renderer 导出）。
4. 对桌面包资源目录套用两个桌面壳补丁（model 排序兼容、notification 注入），命令带 `--shell <壳资源根>`。
5. 等长改主二进制解包模板的目录权限（`stat.mode|448`），修复原生绑定解包目录不可遍历。
6. 重新打包 asar 替换进桌面包 `resources/dsh/`。
7. 修正内嵌 app plist 的 `LSMinimumSystemVersion` 为 `12.0`。
8. 由内向外 ad-hoc 重签 Framework、Helper、内嵌 app、外层整包。
9. 重新注册 LaunchServices，启动后核对模型供应商页面、添加模型弹窗与 Dock 图标。

## 感谢以下作者和仓库

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)：上游 CLI、Web 与插件核心项目。
- [DeepSeek Harness Desktop](https://github.com/dsh-tauri/deepseek-harness-desktop)：消费这些依赖包的桌面壳工程。
- [DeepSeek Harness Pkg](https://github.com/dsh-tauri/deepseek-harness-pkg)：跨平台生产依赖打包工程，本仓补丁框架与锚点改写工具沿用其设计。
- [Electron](https://github.com/electron/electron)：桌面运行时，适配所用 43.0.0 darwin-x64 二进制来自其官方分发。
- [pnpm](https://pnpm.io/)：依赖与部署工具链。
- [n8n-pkg](https://github.com/hairyf/n8n-pkg)：打包模式参考。

## 免责说明

- 仅供个人学习、研究与测试使用，请勿用于商业用途。
- dsh 可执行本地代码，请在可信、隔离的环境中使用，避免不可信的配置与插件。
- 局域网暴露会增加风险，切勿把服务暴露给不可信网络，也不要对外分享访问票据。
- 因使用造成的数据丢失或安全问题，开发者不承担责任。
