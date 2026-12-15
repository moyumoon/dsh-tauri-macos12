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

## 0.3.0-rc.2 打包（tauri 主程序 rc2 版）

这一节记录把随包内核从 0.2.3 系列换成 **0.3.0-rc.2**、并把第三方插件收敛到「只留插件市场」的改动。镜像见 Release `v0.3.0-rc2`。

### 1. 内核换包

- 外壳只认 asar 单文件：`Contents/Resources/resources/dsh/deepseek-harness-pkg-macos-x64.asar`。目录形态会被判 `retired` 并重装（Director 的 PORTING 文档同样结论）。
- 打进包里的 asar 直接取本机在跑的那份（`~/.local/share/dsh-upgrade/patched-0.3.0-rc2.asar`，521,604,984 B，sha256 前缀 `639301e4…`），它内含 63 条宿主补丁。
- 该 asar 的 `package.json` 仍是 `{"name":"deepseek-harness-pkg","version":"0.3.0-rc.1"}`——外壳实测照跑，无需再改版本号；外壳的 0.3 系列门禁（`core_version_series`）已放宽到 `>= 0.3.0-alpha.1` 且带基线。

### 2. 插件来源：preset → built-in（这是「别人电脑还要下载」的根因）

官方 manifest 有两处插件入口：

| 键 | 语义 | 安装方式 |
| --- | --- | --- |
| `plugins["built-in"]` | 随包内置，产物目录固定 `resources/node_modules/<id>` | 启动时 `pnpm add link:<绝对路径>`，**离线** |
| `plugins.preset` | 首次运行向导里安装的社区预设 | 从 npm 拉取，**要联网** |

原包把 `dshmarket` 放在 `preset`，所以干净机器装完、进向导那一步还得联网下载市场插件。改法：把 `dshmarket` 移到 `built-in`，`preset` 置空数组，并把 `dshmarket` 的产物目录随包放进 `resources/node_modules/dshmarket`。

### 3. 依赖必须随包补齐

`dshmarket@1.88.1` 的入口 `lib/index.js` 第一行就是 `import z from '@deepseek-ai/schemastery'`。`link:` 安装只建软链，**不会**解析目标目录之外的 peer 依赖；从 `/Applications/...` 真实路径解析时一旦找不到 `@deepseek-ai/*` 就 `ERR_MODULE_NOT_FOUND`。因此随包补：

- `@deepseek-ai/schemastery` 3.18.4（依赖 `@standard-schema/spec`、`@deepseek-ai/cosmokit` 1.8.6）
- `@deepseek-ai/cosmokit` 1.8.6、`@standard-schema/spec`
- `js-yaml` 4.3.3、`argparse` 2.0.1（`dshmarket` 的直接依赖；`undici` 7.30.5 它自带在自身 `node_modules` 内）

离线验证：`pnpm add "link:<包内>/resources/node_modules/dshmarket" --config.offline=true` 225 ms 完成，`import(…/dshmarket/lib/index.js)` 正常返回 `Config` / `apply` / `describeProfileContext`。

### 4. 删第三方插件的坑：cordis.patch.yml 里的 insert 声明

`dsh-tauri-archive`、`-extension`、`-model`、`-notification`、`-remote` 五个官方插件的 `cordis.patch.yml` 都写了：

```yaml
- insert:
    - id: dsh-taiwind
      name: dsh-taiwind
```

只删 `dsh-taiwind` 包、不清这两行，加载器会去找不存在的插件。本次已把五处 `dsh-taiwind` insert 段全部删除（删后全仓 `grep dsh-taiwind` 在 `*.yml` 里 0 命中）。

### 5. 冒烟测试的两个陷阱

- **副本启动即退出**：把 `DSH Tauri.app` 复制到 `/tmp` 后直接跑内层二进制，日志只到 `STARTUP_BOOT: name=context_ready` 便退出，无 crash report——原因是 bundle id 与运行中实例相同，命中了单实例锁。验证不要走这条路径。
- **pty 不可用**：非交互 shell 里 `script` 报 `openpty: Operation not permitted`，拿不到伪终端输出；改用重定向日志 + 进程存活判断。

### 6. 本次产物

| 项目 | 值 |
| --- | --- |
| 镜像 | `DSH-Tauri-macOS12-x64-0.3.0-rc2.dmg` |
| 大小 | 351,462,436 B（≈335 MiB） |
| sha256 | `1829b71a1b4a56583a69edd8fd0d1cc38c9742087e0e210021b5fb3a5308aa56` |
| 签名 | ad-hoc（`codesign --force --deep --sign -`），`--verify --deep --strict` 通过 |
| 随包插件 | `dsh-tauri` `dsh-tauri-ui` `dsh-tauri-extension` `dsh-tauri-archive` `dsh-tauri-model` `dsh-tauri-remote` `dsh-tauri-notification` `dshmarket` |
| 已移除 | `dsh-Director`、`dsh-taiwind`（含其 insert 声明） |

打包命令序列（复刻用）：

```sh
cp -cR "/Applications/DSH Tauri.app" /tmp/pkg/stage/"DSH Tauri.app"   # APFS 克隆
cp ~/.local/share/dsh-upgrade/patched-0.3.0-rc2.asar \
   /tmp/pkg/stage/"DSH Tauri.app/Contents/Resources/resources/dsh/deepseek-harness-pkg-macos-x64.asar"
# 放入 node_modules/dshmarket + @deepseek-ai/* + js-yaml + argparse，改 manifest.jsonc
codesign --force --deep --sign - /tmp/pkg/dmg/"DSH Tauri.app"
hdiutil create -volname "DSH Tauri 0.3.0-rc2" -srcfolder /tmp/pkg/dmg -ov -format UDZO -fs HFS+ \
  DSH-Tauri-macOS12-x64-0.3.0-rc2.dmg
```

## 0.3.0-rc.3 打包（修首装启动失败）

rc2 在干净的 macOS 12 机器上首装失败：界面停在「Installing 8 internal plugins… · 正在处理 dshmarket」，随后弹出

```
启动失败
CORE_NATIVE_BOOTSTRAP_WRITE_FAILED: File exists (os error 17)
```

### 1. 成因

- 报错字符串全仓唯一来源：`apps/desktop/src-tauri/src/service/core/native.rs` 的 `prepare_native_bridge(bin_dir)`，它把内核引导脚本写到 `bin_dir/asar-native.cjs`。写入条件是「读回内容 ≠ 内置 source」，写入链为 `create_dir_all(bin_dir).and_then(|_| fs::write(&path, source))`，最后 `.map_err(|e| format!("CORE_NATIVE_BOOTSTRAP_WRITE_FAILED: {e}"))`。
- `fs::write` 不会返回 `EEXIST`（os error 17），所以错误必然来自 `create_dir_all`：当 `bin_dir` 是**悬空符号链接**或**同名普通文件**时，Rust 的 `create_dir_all` 会把这个 EEXIST 原样返回（它只在 `path.is_dir()` 为真时才吞掉该错误）。
- `bin_dir` 在 macOS 上恒为 `~/.local/bin`（`service/cli/path/mod.rs` 的 `UNIX_BIN_DIR = ".local/bin"`）。同类代码里 `write_shims_at` 对悬空链接专门做了「先删后写」，而 `prepare_native_bridge` 没有这层保护——这正是漏点。
- 调用点 `service/plugin/install/mod.rs`、`install/single.rs`、`cli/shim/write.rs`、`workflow/launch.rs` 都用 `?` 冒泡，因此内置插件 ensure 阶段的这次写盘失败会直接变成启动失败。

### 2. 修法（不改 Rust，装包侧解决）

两条同时上，缺一不可：

1. **安装脚本先修目录**：`~/.local` / `~/.local/bin` 若是悬空链接或普通文件，挪成 `*.bak-时间戳` 再重建真目录，并建好 `~/.local/bin/.asar-native`。
2. **预置引导脚本**：把壳层内置的 `source` 逐字节抽出来（`concat!(prelude, include_str!("asar-native.cjs"))`，编译后是二进制里一段连续 UTF-8），提前放到 `~/.local/bin/asar-native.cjs`。壳层 `read_to_string == source` 成立，直接跳过写盘分支，`create_dir_all` 根本不会被调用。

抽取脚本 `macos12/scripts/extract-bootstrap.py`（前导段 `\n{\n  const process = require('node:process')` 起，止于 `module.exports(process.env.DSH_CORE_ARCHIVE, process.env.DSH_CORE_NATIVE_CACHE)\n}\n`），产物 19,684 B。注意这段内容与仓库 `apps/desktop/src-tauri/src/service/core/asar-native.cjs` 源码**不完全一致**（发行版把 `fs.chmodSync(destination, stat.mode)` 改成了 `stat.mode|448`），所以必须从二进制抽，不能从源码拼。

已装过 rc2 的机器不用重装：双击 dmg 里的 `修复启动失败.command` 即可（退出实例 → 重建目录 → 写回引导脚本 → 重启）。

### 3. 本次产物

| 项目 | 值 |
| --- | --- |
| 镜像 | `DSH-Tauri-macOS12-x64-0.3.0-rc3.dmg` |
| 大小 | 350,611,588 B |
| sha256 | `d0ba96184886fa701fa459edd8066fa68ce219f772b68cb671e0212d0d617d2f` |
| 内容 | 同 rc2 的 app（内核 asar 521,604,984 B）+ `安装 DSH Tauri.command` + `修复启动失败.command` + `payload/asar-native.cjs` |

复刻命令：

```sh
macos12/scripts/build-dmg.sh "/Applications/DSH Tauri.app" 0.3.0-rc3 \
  ~/soft/dsh/00/DSH-Tauri-macOS12-x64-0.3.0-rc3.dmg
```

## 0.3.0-rc.4 打包（把 Tailwind 装回去）

rc2/rc3 为了「第三方插件只留插件市场」，把 `dsh-taiwind` 包和五个外壳插件里的 insert 声明一起删了。副作用是设置页等基于 Tailwind 的界面缺样式、布局散架。rc4 只恢复这一项，其余（内核 asar、插件收敛策略、`~/.local/bin` 启动修复）保持不变。

恢复的三处（与官方 0.34.0 原包逐字段对齐）：

1. `Contents/Resources/resources/node_modules/dsh-taiwind`（0.3.6，`dist/index.js` + `dist/client.cjs` + `locale/` + `icon.svg` + `cordis.patch.yml`）。
2. 五个外壳插件的 `cordis.patch.yml` 里 `- insert: - id: dsh-taiwind / name: dsh-taiwind`（`dsh-tauri-archive`、`dsh-tauri-extension`、`dsh-tauri-model`、`dsh-tauri-notification`、`dsh-tauri-remote`）。这五个文件与官方版逐字节一致，diff 只剩这 3 行差异。
3. `manifest.jsonc` 的 `plugins["built-in"]` 增加 `{"id":"dsh-taiwind","spec":"dsh-taiwind","name":"DSH Tailwind","repo":"https://github.com/hairyf/dsh-taiwind"}`，启动时以 `pnpm add link:<app>/Contents/Resources/resources/node_modules/dsh-taiwind` 装入 profile，离线。

依赖本来就随包：`tailwindcss` 4.3.3、`postcss` 8.5.20、`@tailwindcss/oxide` 4.3.3 都在 `resources/node_modules`，无需补或联网。内置插件数从 8 变 9（多出 dsh-taiwind）。

因为改了 bundle 内文件，ad-hoc 签名失效，重打前必须 `codesign --force --deep --sign - "DSH Tauri.app"`，否则 `--verify --deep --strict` 报 `a sealed resource is missing or invalid`。

冒烟：`node -e "import('<...>/dsh-taiwind/dist/index.js')"` 得到 `apply,inject,name`；`dist/client.cjs` 是浏览器包（`window.__ModuleLoader__`），在 node 里报 `window is not defined` 属正常。

### 产物

| 项目 | 值 |
| --- | --- |
| 镜像 | `DSH-Tauri-macOS12-x64-0.3.0-rc4.dmg` |
| 大小 | 351,570,199 B |
| sha256 | `614be262672157cb347f1d94fb35b124f7f0f7a2cd25c1dd7bb110f37fa3620f` |
| 内置插件 | dsh-taiwind、dsh-tauri、-ui、-extension、-archive、-model、-remote、-notification、dshmarket（9 个） |

## 0.3.0-rc.5 打包（dshmarket 升级 + 自动更新默认关）

### 1. dshmarket 1.88.1 → 1.88.2

`npm pack dshmarket@1.88.2` 解包后 `rsync -a --delete --exclude node_modules` 覆盖 `resources/node_modules/dshmarket`，保留包内自带的 `node_modules/undici`（7.30.5）。`package.json` 差异只有 `version`，`dependencies` 不变（`js-yaml ^4.3.2`、`undici ^7.30.2`），`cordis.patch.yml` 逐字节相同。冒烟：`import('<...>/dshmarket/lib/index.js')` 得到 `Config,apply,describeProfileContext,name,useConfigPolicyPath,useLauncherInstallAnchor,useTrustedHosts`。

### 2. 自动更新默认关闭

壳层里 `config/setting.rs` 的 `default_auto_update()` 硬编码 `true`，`Setting` 只有 `installed`/`port`/`auto_start`/`language` 四个必填键、其余都有 serde 默认值，缺键会被 `setting_from_value` 的 `.unwrap_or_default()` 整体回落——所以**不能只写 `{"setting":{"auto_update":false}}`**，那样反序列化失败会退回默认值（true）。

做法放在安装脚本（`macos12/scripts/dmg-install.command`）里，启动应用前写 store：

- `.store.dat` 已存在（升级/重装）→ `plutil -replace setting.auto_update -bool NO`，plutil 在原文件上就地改并保持 JSON；
- 不存在（全新机器）→ `cat` 一份完整合法 Setting，含四个必填键，`auto_update:false`、`installed:false`（让首启照常走依赖安装）、`preinstall_done:true`、`port:3080`、`language:"zh-CN"`。

`installed:false` 是关键：设 `true` 会跳过首启的依赖/内核安装流程，`dependencies.json`、node/pnpm 映射都不会生成。`detect_first_install` 只看文件存在性，但全仓无消费者（`builder.rs` 只是调用后丢弃），预置 store 不会因此跳过任何流程。

### 3. 产物

| 项目 | 值 |
| --- | --- |
| 镜像 | `DSH-Tauri-macOS12-x64-0.3.0-rc5.dmg` |
| 大小 | 351,549,824 B |
| sha256 | `92ac9cfb4da27ac76bed23f223436a8b7523fedee979d817669c23ae6008dcd9` |
