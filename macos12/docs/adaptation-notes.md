# 适配过程详记

本文记录在 macOS 12.7.6 Intel x86_64 机器上把 DSH Tauri 桌面版跑顺的完整排查路径，作为 README 难点章节的展开存档。

## 环境基线

- 机型：MacBookPro11,5，Intel x86_64，硬件上限 macOS 12。
- 系统：macOS 12.7.6，SIP 开启。
- 外部 Node.js：v24.22.3（ABI 137，napi 10），位于 `~/.local/node/node-v24.22.3-darwin-x64/bin/node`；备用 Node 22.23.5 在 `~/.local/node/v22.23.5/bin/node`。按需求不把 Node 降级到 22，接受越界运行。
- 桌面外壳：`/Applications/DSH Tauri.app`，外层版本 0.34.0，bundle id `dsh-tauri`。
- 内嵌 Electron app：`Contents/Resources/runtime/darwin-x64/DSH Tauri.app`。
- 生效内核：`~/.local/lib/node_modules/@deepseek-ai/dsh`，0.2.3-alpha.3。
- 应用数据：`~/Library/Application Support/dsh-tauri/`，活动 profile 为 `desktop`，Web 端口 3080。

## 排查时间线

### 阶段一：命令行与 TUI 先打通

先确认本机现有 dsh CLI/TUI 环境，定位全局检索可得的 macOS 12 Intel 渠道，给出落地安装路径。桌面版进程与命令行链路打通后，再处理界面层问题。

### 阶段二：桌面原生绑定缺失

桌面版拉起后原生模块加载失败。根因是内置 Electron 版本与本机系统、Node ABI 指纹不匹配，requireBuiltin 指纹白名单校验不通过。

指纹白名单覆盖的 Electron 版本：43.0.0（Node 24.17.0 / V8 15.0.245.13-electron.0 / ABI 148）、44.0.0、44.7.0、44.11.5、45.0.0-alpha.6。最终整体换成 43.0.0 才过指纹校验。

### 阶段三：模型设置页空白

现象：主界面对话流、侧边栏、模型名正常渲染，但设置里的「模型」面板右侧内容区全白。

排查链路：

1. 后端 RPC 直连 `llm/listProviders` 返回 `ok:true`，五个供应商（deepseek-official、deepseek-account、scnet、workbuddy、workbuddy-global）都在。后端有数据不能反推前端 remote 已挂载，因为前端未挂载某命名空间时后端 RPC 仍可能返回 200。
2. 前端 cordis 服务名映射断层。后端 wire manifest 的 `inject` 填模块 id，bundle `exports.inject` 与类 `super(ctx, 短名)` 用 cordis 短名；cordis 4.1 隔离表严格按短名查模块 id 服务，无别名、无前缀剥离、无模块 id 回退，gateway 等 consumer fiber 卡 PENDING。
3. 唯一可改的浏览器侧 bootstrap 包是 `@deepseek-ai/dsh-client-modules`。在其 `apply` 内写入桥接插件：监听 `internal/service`，按 entry fiber `provisions` 反查短名归属，给模块 id 补挂别名，带去重与异常兜底。

本地复现脚本验证：真实 `modules.apply` 内桥接生效，registry、connection、gateway、remotes 四个基础包全 ACTIVE；先起 provider 后到 consumer 的分批 create 场景也全 ACTIVE；三个 provider 的模块 id 别名核验为 true，纯消费者 remotes 不提供服务按设计不挂别名（false 正确）。复现里 `remote.namespaces` 为空是脚本未接后端 descriptors，真实环境由 registry 向后端拉取，属预期差异。

重启后 modules bundle rev 变化，桥接代码随 bundle 下发；主界面截图正常渲染，RPC 直连返回五个供应商，模型供应商页面验收通过。

### 阶段四：Dock 图标禁止斜杠

现象：Dock 上 DSH 图标叠加灰色禁止斜杠。

排查与定性：

1. 先做签名核验，外层 `codesign --verify --deep --strict` 报大量 file modified，内嵌 Electron 主二进制、CodeResources、Helper、Electron Framework 的 locale pak 与 chrome pak 等，是运行时整体换成 Electron 43.0.0 后签名资源失配。
2. 由内向外重签：Electron Framework、四个 Helper、内嵌 app、外层整包，全部 ad-hoc。重签后 verify 通过。`spctl -a -vvv -t exec` 仍 rejected，判定为 ad-hoc 无 Developer ID、不在 Gatekeeper 白名单的正常现象，不是斜杠主因。
3. 图标本体排除：外层 `icon.icns` 导出 png 是纯蛇形图标（黑蛇加蓝橙圆环，白底），不含禁止符号。
4. LaunchServices dump 发现 LS 库同时登记旧 `/Volumes/DSH Tauri/...`、`/Volumes/DSH NEXT ...` 残留条目，以及当前 `/Applications/DSH Tauri.app` 条目。当前 app 的 LS 注册路径实际指向内嵌 `runtime/darwin-x64/DSH Tauri.app`。
5. 根因定位：内嵌 app plist 的 `LSMinimumSystemVersion = 13.0`，本机 macOS 12.7.6 低于要求，LaunchServices 判定不可用并叠加斜杠。内嵌主二进制 `LC_BUILD_VERSION minos` 本就是 12.0，只有 plist 标高。
6. 修复：内嵌 plist 最低系统改为 12.0，由内向外重签，注销并重注册 LS 条目，清理旧卷残留。运行实例图标经位图扫描与目视核验为完整蛇形，无灰色对角斜杠；app 可被 `open` 正常启动，3080 端口 LISTEN，对话链路正常。

### 阶段五：0.2.3 内核升级与三处前端、加载链修复

内核从 0.2.2-rc.5 升到 0.2.3-alpha.3，复用 `deepseek-harness-pkg` 工程重建 asar，套内核桥接、renderer 导出等补丁后 prune 瘦身打包。升级过程中陆续挖出三个独立问题。

1. 通知插件会话状态告警。现象为前端日志反复报 `cannot get property "uiSession.sessionStatus" without inject`。给校验逻辑加白盒诊断后定位到 fiber 是桌面壳自带的通知插件 `dsh-tauri-notification`，并非上游四个消费者包。该插件 inject 列表只声明 `slots`、`locale`、`sessions`，运行时读取 `uiSession` 与 `uiSession.sessionStatus`。修复在 inject 数组补挂这两项，告警归零。

2. 原生绑定解包目录权限。解包脚本把 asar 内目录模式 `0644`（无 x 位）原样 chmod 回临时目录，目录自身不可遍历，`rmSync` 清理时报 `ENOTEMPTY`，整条加载链抛 `No usable native binding found`。脚本模板嵌在主二进制 `deepseek-harness-desktop` 里，每次启动由二进制重写 `~/.local/bin/asar-native.cjs`，改外部文件会被覆盖。只能等长改二进制模板：两处 `fs.chmodSync(destination, stat.mode)` 改为 `fs.chmodSync(destination,stat.mode|448)`，每处加 3 字节共 6 字节，靠删掉一处行首 6 个空格抵消总长，二进制字节数不变。

3. 添加模型面板白板。现象为点开「添加模型」候选弹窗整块空白，前端日志报 `(0, s.rankByName) is not a function`，崩在 `settings.section` slot。全 app 扫描确认 0.2.3 内核按官方升级指南 shared-search-filter 把 `rankByName` 从 `@deepseek-ai/dsh-client-ui-primitives` 删除（迁到 `dsh-util-text-search` 的 `TextSearchIndex`），而壳插件 `dsh-tauri-model` 仍调用 `s.rankByName(items, query)`，函数变 undefined 即抛异常拖垮整 slot，全 app 唯一调用点就在该插件 `dist/client.cjs`。修复在插件工厂内注入本地等价 fuzzy 排序 `__dshRankByNameCompat`（按 name / label 有序子序列匹配、前缀优先、保留原候选对象、空查询返全量、非法输入兜底），把旧调用替换过去。本地实现 11 项断言全过，复刻套用产物与线上包字节一致。

### 阶段六：红叉不再退出，改为收起窗口

现象：点窗口左上角红叉，应用直接退出，后台 harness 一起停，Dock 图标下方的小圆点消失，正在跑的任务被切断。

排查过程与关键证据：

1. 先排除配置。`~/Library/Application Support/dsh-tauri/.store.dat` 里 `close_action` 为 `"tray"`，且该文件 mtime 与退出时刻完全一致（退出时存盘），说明配置侧无误。
2. 日志确认是完整退出而非隐藏：`14:20:17 run loop finished, shutting the runtime down` → `RUN_EVENT_EXIT` → `14:20:21 STARTUP_BOOT`，harness pid 从 37853 换成 37875。冷启动约 3.5 秒，所以体感接近隐藏，容易误判。
3. 读上游源码：`apps/desktop/src-tauri/src/lib.rs` 的 `RunEvent::Reopen` 分支、`desktop/builder.rs` 的 `CloseRequested` 处理、`desktop/activation.rs` 的 `should_switch_to_accessory` 都在，`close_action == "tray"` 时应 `api.prevent_close()` 后隐藏窗口。理论上不该退出，实际却退出，说明握手在 electron-rs 转发层断掉。
4. 读运行时 JS 反证：`runtime/window.cjs` 的 `requestClose()` 在 `allowClose` 为假时恒返回 `true`，`runtime/factory.cjs` 里 `!transport.closed && e.requestClose() && t.preventDefault()` 因此确实拦下了 Electron 侧的关闭。窗口最终仍被销毁，说明销毁动作来自外壳（Rust）一侧。
5. 结论：修复点在 Rust，但本机无 Xcode、无 cargo，无法重编译。改走运行时 JS 层，不碰 Rust。

修复：把 `runtime/factory.cjs` 的 close 处理改成在 Electron 层就地拦下并隐藏，不再上报给外壳。

```js
// 原
e.native.on(`close`,t=>{!this.deps.transport.closed&&e.requestClose()&&t.preventDefault()})
// 改
e.native.on(`close`,t=>{t.preventDefault(),e.native.isDestroyed()||e.native.hide()})
```

效果：点红叉只隐藏窗口，进程、harness、会话、Dock 小圆点全部保留；外壳完全不知道窗口被关过。唤回仍走原生链路——`app.on('activate')` → `app.reopen` → 外壳 `show_main_window`。彻底退出用 `Cmd + Q`，`before-quit` 路径未受影响。改后需由内向外 ad-hoc 重签，脚本见 `scripts/patch-close-to-hide.py`（带 `--revert`）。

## 关键文件落点

| 内容 | 路径 |
| --- | --- |
| 桌面外壳 | `/Applications/DSH Tauri.app/Contents/MacOS/deepseek-harness-desktop` |
| 内嵌 Electron app | `.../runtime/darwin-x64/DSH Tauri.app` |
| 内嵌主进程 JS | `.../DSH Tauri.app/Contents/Resources/app/index.mjs` |
| Electron 运行时宿主 | `.../runtime/darwin-x64/main.cjs` |
| webview 封装 | `.../runtime/darwin-x64/runtime/webview.cjs` |
| 窗口 | `.../runtime/darwin-x64/runtime/window.cjs` |
| 工厂 | `.../runtime/darwin-x64/runtime/factory.cjs` |
| preload | `.../runtime/darwin-x64/preload.cjs` |
| 桌面捆绑 resources | `/Applications/DSH Tauri.app/Contents/Resources/resources/` |
| 模型壳插件（rankByName 兼容） | `.../resources/node_modules/dsh-tauri-model/dist/client.cjs`，备份同目录 `client.cjs.bak-rankbyname-<时间戳>` |
| 通知壳插件（inject 补 uiSession） | `.../resources/node_modules/dsh-tauri-notification/dist/client.cjs` |
| 解包模板二进制 | `Contents/MacOS/deepseek-harness-desktop`，`stat.mode|448` 两处，备份 `/tmp/asar_patch/desktop.bin.bak`（临时目录，可能被清理） |
| 生效本地内核 | `~/.local/lib/node_modules/@deepseek-ai/dsh` |
| 桥接补丁包 | `~/.local/lib/node_modules/@deepseek-ai/dsh-client-modules/lib/client.js` |
| 桥接补丁前备份 | 同目录 `client.js.bak-bridge` |
| renderer 补丁包 | `~/.local/lib/node_modules/@deepseek-ai/dsh-client-ui-renderer/lib/client.js` |
| renderer 补丁前备份 | 同目录 `client.js.bak` |
| 023 对照蓝本 | `~/.local/dsh-runtime-023/node_modules/`（0.2.3-alpha.3，未打补丁） |
| 应用数据 | `~/Library/Application Support/dsh-tauri/` |
| 日志 | `logs/desktop.log`、`logs/desktop.frontdesk.log`、`logs/desktop/dsh-web.log*` |

## 配置与鉴权

- `.store.dat`：`active_core: null`、`core_asar: true`、`active_profile: "desktop"`、`port: 3080`、`installed: true`、`preinstall_done: true`。
- `dependencies.json`：`dsh` 指向 app 内 `resources/dsh`，`node: null`，`pnpm` 指向 app 内 `resources/pnpm`。
- 前端访问端口 3080，token 在 `logs/desktop/dsh-web.log` 启动行 `dsh web: http://127.0.0.1:3080/?token=...`，票据随重启变化。鉴权先 GET `/?token=<token>` 拿 303 与 Set-Cookie（cookie 名形如 `dsh-auth-<随机串>`，HttpOnly），再带 cookie GET `/` 才返回内联 html。
- 后端 RPC 信封：`{"type":"client-request","rpcId":"t1","method":"<ns>/<method>","payload":{"args":{...}}}`；POST `/api/<ns>/<method>` 带 cookie。

## 观测受限点

- 渲染进程无 `--remote-debugging-port`，前端 `console.error` 不写入 `frontdesk.log`。
- 机器未授权辅助功能，`osascript` 操作 System Events 报 1002/1728（不允许发送按键 / 不允许辅助访问），无法脚本点击进设置页或快捷键开 DevTools。
- 内核二进制内嵌 `internal_toggle_devtools` 命令与 `toggleDevtoolsHotkey`（macOS 快捷键 Cmd+Option+I），但 `devtoolsAllowed` 受 webPreferences devTools 开关控制。

## 复现脚本与存证

早期本地复现脚本位于 `/tmp`（会话结束后可能清理）：真实 `modules.apply` 加三 bundle 全 ACTIVE 加别名核验、分批 create 后到 consumer 场景、加 remotes 四包 ACTIVE 且 provider 别名 true、remotes 别名 false 正确。复现脚本里 `registerBundle` 用 `new Function('window','require','module','exports')` 包裹 `__ModuleLoader__.load` 工厂；`mods.apply` 需包一层 `{inject:['loader'], apply(ctx){return mods.apply(ctx)}}`，否则报 `cannot get property "loader" without inject`，这是复现脚本自身上下文问题，真实链路 modules `exports.inject=[loader]` 由 loader 自带。

## 内核服务映射（模块 id 到短名，38 个提供服务的 web 包）

| 模块 id | 提供短名 |
| --- | --- |
| dsh-api-gateway | remote |
| dsh-api-job-controller | jobs |
| dsh-api-remote-access | remoteAccess |
| dsh-api-session-controller | sessions |
| dsh-api-terminal-controller | webTerminals |
| dsh-api-workspace-controller | workspaces |
| dsh-client-connection | connection |
| dsh-client-file-upload | fileUpload |
| dsh-client-locale | locale |
| dsh-client-modules | modules |
| dsh-client-product-analytics | productAnalytics |
| dsh-client-resources | resources |
| dsh-client-shortcuts | shortcuts |
| dsh-client-ui-action-cards | actionCards |
| dsh-client-ui-commands | commandUi |
| dsh-client-ui-context-menu | contextMenus |
| dsh-client-ui-conversation | conversation / uiConversation |
| dsh-client-ui-deliverables | chatFileMentions |
| dsh-client-ui-file-actions | fileActions |
| dsh-client-ui-file-drag | fileDrag |
| dsh-client-ui-input-trigger | inputTriggers |
| dsh-client-ui-layout | layout |
| dsh-client-ui-message-feedback | feedbackUi |
| dsh-client-ui-model-selection | modelDirectories |
| dsh-client-ui-plugin-manager | pluginChanges / pluginNavigation |
| dsh-client-ui-renderer | slots / uiRenderer |
| dsh-client-ui-session | uiSession |
| dsh-client-ui-settings-account | accountUi |
| dsh-client-ui-settings | configForms / settingsSchema |
| dsh-client-ui-sidebar-documentpreview | documentPreviews |
| dsh-client-ui-sidebar-right | sidebarRight / sidebarRightTabs |
| dsh-client-ui-theme | theme |
| dsh-client-ui-user-questions | userQuestionPanels |
| dsh-client-ui-workspace | uiWorkspace |
| dsh-cordis-client-runner | cordisInspect / dynamicCordisRunner / timer |
| dsh-experimental-inspector | inspector |
| dsh-session-log-export | sessionLogDownload |
| dsh-typert-registry | typert |

`store`、`primitives`、`slots` 三个模块不在 boot entries、本地核心目录不存在，由 dist seed 静态内联兜底。

## 回滚方式

- 桥接补丁：用 `client.js.bak-bridge` 覆盖回 `client.js` 即可。
- renderer 补丁：用 `client.js.bak` 覆盖回 `client.js`。
- model 壳补丁：用同目录 `client.cjs.bak-rankbyname-<时间戳>` 覆盖回 `client.cjs`。
- notification 壳补丁：改前需自行备份 `client.cjs`，回滚时把 inject 数组里的 `uiSession`、`uiSession.sessionStatus` 两项删去。
- 内嵌 plist 最低系统：备份为 `Info.plist.bak-13`，需要时恢复。
- 二进制解包权限：用 `/tmp/asar_patch/desktop.bin.bak` 覆盖回主二进制后由内向外重签；该备份在临时目录，会话结束可能被清理。
- 红叉隐藏补丁：执行 `python3 scripts/patch-close-to-hide.py "/Applications/DSH Tauri.app" --revert`，脚本会自动还原 `factory.cjs` 并由内向外重签；改前的原始文件也备份在 `~/Library/Application Support/DSH Tauri Installer/Backups/factory.cjs-<时间戳>`。
