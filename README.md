# DSH macOS 12 适配版 / DSH for macOS 12

> 语言 / Language: [中文](#中文版) · [English](#english)
>
> 上游源码见 [README.upstream.md](README.upstream.md)（DSH Tauri 桌面版 v0.34.0 原版说明）。
>
> 致谢上游：本适配版建立在 DSH Tauri 桌面版（dsh-tauri/deepseek-harness-desktop）之上，内核补丁框架与语义锚点改写机制沿用其配套的 deepseek-harness-pkg。感谢 dsh-tauri 团队开源这套桌面壳与打包体系，没有它就没有这份 macOS 12 适配版。
>
> Acknowledgement: This adaptation is built on DSH Tauri Desktop (dsh-tauri/deepseek-harness-desktop), reusing the patch framework and semantic-anchor rewrite mechanism from its companion deepseek-harness-pkg. Thanks to the dsh-tauri team for open-sourcing the desktop shell and packaging system — without it this macOS 12 build would not exist.

---

<a id="中文版"></a>

## 中文版

我讨厌打包安装文件，修不完的bug，跑不完的代码。

本仓库提供两类内容：一是打好补丁、可直接安装的 macOS 12 Intel 安装镜像；二是适配所用的补丁脚本与打包步骤，供同机型、同系统版本的用户参考复刻。

### 适配环境

| 项目 | 取值 |
| --- | --- |
| 系统 | macOS 12.7.6（Intel x86_64，MacBookPro11,5，硬件上限 macOS 12） |
| 桌面外壳 | DSH Tauri 0.34.0 |
| 内嵌 Electron | 43.0.0（内嵌 Node.js v24.17.0，V8 15.0.245.13，ABI 148） |
| dsh 内核 | 0.3.0-rc.2，已打本仓内核补丁与桌面壳补丁，随包内置 |
| 架构 | Intel x86_64 单切片 |

> 说明：官方分发的桌面包面向较新的 macOS 与 Electron 版本，原生绑定、前端模块映射、系统版本标记三处都不兼容 macOS 12。下面按踩坑顺序记录匹配的难点和内容。

### 普通用户：直接安装 dmg

适用对象：macOS 12（Monterey）Intel 芯片的老 Mac，不想碰终端和补丁，装上就用。

1. 下载 `DSH-Tauri-macOS12-x64-0.3.0rc2.dmg`（约 335 MiB），直链地址：

   [DSH-Tauri-macOS12-x64-0.3.0rc2.dmg](https://github.com/moyumoon/dsh-tauri-macos12/releases/download/v0.3.0rc2/DSH-Tauri-macOS12-x64-0.3.0rc2.dmg)

   链接来自 [v0.3.0rc2 Release](https://github.com/moyumoon/dsh-tauri-macos12/releases/tag/v0.3.0rc2)，可直接下载、无需登录。

   > rc2（0.3.0 内核）相对 rc7（0.2.3 内核）：**内核升到 0.3.0-rc.2**；**第三方插件只留插件市场**，
   > 移除 `dsh-Director` 与 `dsh-taiwind`；**插件市场改为随包自带**——`dshmarket` 从 manifest 的
   > `plugins.preset`（首次向导里从 npm 拉取）挪到 `plugins.built-in`，启动时用 `pnpm link:` 装本地目录，
   > 在别人的干净机器上装完不再需要联网下载插件；配套补齐 `@deepseek-ai/schemastery` 等 peer 依赖，
   > 并清掉五个官方外壳插件 `cordis.patch.yml` 里指向 `dsh-taiwind` 的 insert 声明。
   > **rc5**：`dshmarket` 1.88.1 → 1.88.2；**自动更新默认关闭**——安装脚本在首次启动前写好
   > `~/Library/Application Support/dsh-tauri/.store.dat`（已有配置用 `plutil` 改 `setting.auto_update=false`，
   > 全新机器预置一份合法 Setting），设置页「桌面端设置 → 自动更新」开箱即为关，退出时不再静默下载安装。
   > **rc4** 把 `dsh-taiwind` 装回包里：恢复 `resources/node_modules/dsh-taiwind`（0.3.6）、
   > `dsh-tauri-archive/-extension/-model/-notification/-remote` 五个 `cordis.patch.yml` 里的 `dsh-taiwind` insert 声明，
   > 以及 manifest 的 `plugins["built-in"]` 条目。修好 rc2/rc3 删掉 Tailwind 后设置页缺样式、布局散架的问题。
   > **rc3** 修首装失败：干净机器首次启动会停在「Installing 8 internal plugins…」并弹
   > `CORE_NATIVE_BOOTSTRAP_WRITE_FAILED: File exists (os error 17)`——壳层写 `~/.local/bin/asar-native.cjs` 前
   > 会创建 `~/.local/bin`，该路径若是悬空符号链接或同名文件就会 EEXIST。rc3 的安装脚本先修复该目录，
   > 再预置一份与壳层内置内容逐字节一致的引导脚本，壳层比对通过即跳过写盘。已装 rc2 的机器用镜像里的
   > 「修复启动失败.command」即可，不必重装。
   > 详细变更见镜像内 `说明.txt` 与 [适配记录](docs/adaptation-notes.md#030-rc2-打包tauri-主程序-rc2-版)。
   >
   > 红叉收起窗口、`Cmd + H`、`Cmd + M` 三种方式等价；唤回用 Dock / 启动台图标或菜单栏鲸鱼图标；
   > 要连后台服务一起停，用 `Cmd + Q`。
2. 双击打开 dmg：包内有 `DSH Tauri.app`、`Applications` 快捷方式、`安装 DSH Tauri.command`、`修复启动失败.command` 和 `payload/`（引导脚本预置件）。
   - 推荐双击 `安装 DSH Tauri.command`：清除隔离标记 → 修复 `~/.local/bin` → 备份旧版 → 安装到 `Applications` → 预置引导脚本 → 校验签名 → 启动；
   - 也可手动把 `DSH Tauri.app` 拖到同窗口的 `Applications` 快捷方式上。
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
shasum -a 256 /path/to/DSH-Tauri-macOS12-x64-0.3.0rc2.dmg
```

应得到 `92ac9cfb4da27ac76bed23f223436a8b7523fedee979d817669c23ae6008dcd9`。

装完后可用随包工具随时体检补丁是否还在：

```
dsh-core-check      # 检查内核 asar 与桌面壳插件里的四处补丁
dsh-restore-core    # 万一被内核更新覆盖，从本机 dmg 还原
```

### 重开插件预设向导

首次启动时的「插件预设」向导只会自动出现一次。之后想重新挑一次推荐插件（或补装当时跳过的），有三种办法，都不需要重装 App。

#### 办法一：从界面调出（最简单）

打开「DSH Tauri」，在插件（或设置里的插件）面板找到 **打开预设** 按钮，点它即可重新进入向导，界面提示为「重新打开预设向导，可重新选择或安装推荐的插件」。选完点安装或跳过，回到主界面继续使用。

#### 办法二：改状态文件（等价于全新安装的向导）

向导是否弹出，由状态文件里的两个字段决定。先**彻底退出**应用（它常驻托盘，只关窗口不算），再改文件：

```bash
osascript -e 'quit app "DSH Tauri"' 2>/dev/null
pkill -f "dsh-tauri" 2>/dev/null
sleep 2

S="$HOME/Library/Application Support/dsh-tauri/.store.dat"
cp "$S" "$S.bak-$(date +%Y%m%d-%H%M%S)"     # 先备份

python3 - "$S" <<'EOF'
import json, sys
p = sys.argv[1]
d = json.load(open(p))
d["setting"]["preinstall_done"] = False
d["setting"]["preset_hash"] = ""
json.dump(d, open(p, "w"), ensure_ascii=False, separators=(",", ":"))
print("preinstall_done =", d["setting"]["preinstall_done"])
EOF

open -a "DSH Tauri"
```

再启动就会走一遍首次启动的流程，弹出插件预设向导。这两个字段只影响向导，不动已装插件、会话记录和模型配置。

#### 办法三：整目录重置（影响最大）

想要和全新安装完全一致的状态（语言、窗口位置、端口、插件缓存全部重置），把整个状态目录改名即可：

```bash
osascript -e 'quit app "DSH Tauri"' 2>/dev/null; sleep 2
mv "$HOME/Library/Application Support/dsh-tauri" \
   "$HOME/Library/Application Support/dsh-tauri.old-$(date +%s)"
open -a "DSH Tauri"
```

代价是代理设置、已装社区插件列表、窗口布局一起清空；想要哪个旧文件，可以从备份目录里挑回来。

#### 注意

- **必须先完全退出再改文件**。应用运行时会把它内存里的状态写回 `.store.dat`，边跑边改会被覆盖。
- 改的是当前登录用户的目录。换过账户登录过应用的机器，要改对应账户下的 `~/Library/Application Support/dsh-tauri/`。
- 向导里安装插件会真实访问 npm 源。网络不通时会停在安装步骤（日志里是 `PREINSTALL_SILENT_FAIL`），此时直接点跳过也能进主界面，之后在插件面板手动补装。
- 重置向导不会改 `auto_update`。仍要确认它是 `false`，否则自动更新到 0.34.1+ 会因内嵌 Electron 44 要求 macOS 13 而崩溃。

## 完整源码

`main` 已经并入完整源码（`macos12-source` 分支那 2.2 万个文件全在这里），**可直接阅读、无需再拉子模块**；
`macos12-source` 分支保留为纯源码镜像：

- 基线：上游 `dsh-tauri/deepseek-harness-desktop` 的 `v0.34.0`（`27f9236`）
- `crates/`（electron-rs、tauri-runtime-electron、tauri-plugin-notifications）
  与 `source/deepseek-harness` 已内联进主仓库，克隆后离线可读
- `macos12/` 下是本仓库的适配层：7 个补丁脚本、套用脚本、适配过程详记

```
# GitHub
git clone -b macos12-source https://github.com/moyumoon/dsh-tauri-macos12

# CNB (mirror)
git clone -b macos12-source https://github.com/moyumoon/dsh-tauri-macos12
```

### 想复刻：补丁怎么用

适用对象：拿到官方桌面包或解包后的 dsh 内核，想在自己机器上重新打补丁、重新打包的人。

#### 补丁清单

| 补丁脚本 | 作用 | 是否进自动套用清单 |
| --- | --- | --- |
| `patches/dsh-client-modules.mjs` | 模块 id 与 cordis 短名服务别名桥接，修复模型设置页整块空白 | 是 |
| `patches/dsh-client-ui-renderer.mjs` | 导出 `SlotOutlet` 槽位组件，供桌面壳渲染设置侧栏与扩展面板 | 是（内核） |
| `patches/dsh-tauri-model.mjs` | 补回被上游删除的 `rankByName` 本地兼容排序，修复「添加模型」面板白板 | 是（桌面壳） |
| `patches/dsh-tauri-notification.mjs` | 通知插件 inject 补挂 `uiSession` 与 `uiSession.sessionStatus`，消除会话状态告警 | 是（桌面壳） |
| `patches/dsh-client-ui-plugin-manager.mjs` | 上游参照补丁，插件管理器导出修复 | 否，仅保留对照 |
| `patches/sharp.mjs` | 上游参照补丁，图像依赖兼容 | 否，仅保留对照 |
| `patches/vscode-ripgrep.mjs` | 上游参照补丁，ripgrep 检索兼容 | 否，仅保留对照 |

#### 前置条件

- Node.js 18 及以上（仓库脚本为 ESM，本机用 Node 24 验证通过）。
- 已解包出 dsh 内核目录，即存在 `<内核根>/node_modules/@deepseek-ai/dsh-client-modules/lib/client.js` 这一层。官方 asar 可用 `@electron/asar` 解包：

  ```
  npx @electron/asar extract deepseek-harness-pkg-macos-x64.asar <内核根目录>
  ```

- 桌面壳补丁作用在桌面包资源目录，即存在 `<壳资源根>/node_modules/dsh-tauri-model/dist/client.cjs` 这一层。对成品 `.app` 而言，壳资源根为 `DSH Tauri.app/Contents/Resources/resources`。

#### 套用步骤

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

#### 重新打包与签名

1. 打补丁后把内核目录重新压回 asar：

   ```
   npx @electron/asar pack <内核根目录> deepseek-harness-pkg-macos-x64.asar
   ```

2. 用新 asar 替换桌面包 `Contents/Resources/resources/dsh/` 下的旧 asar。
3. 按依赖方向由内向外 ad-hoc 重签：Electron Framework.framework、四个 Helper、内嵌 Electron app、外层整包。本机无 Developer ID 证书，使用 `codesign --force --deep --sign -`，`codesign --verify --deep --strict` 通过即可。`spctl` 在 ad-hoc 下返回 rejected 属正常现象，不影响本机运行。

### 匹配的难点和内容

#### 1. 内嵌 Electron 运行时整体替换

官方包内置的 Electron 版本与本机系统、Node ABI 指纹对不上，原生 `.node` 模块按指纹白名单校验加载失败。处理方式是把内嵌 Electron 运行时整体换成 43.0.0（darwin-x64），其内嵌 Node 24.17.0 与本机外部 Node 24.22.3 同属 Node 24 主线，原生绑定才能过 requireBuiltin 指纹校验。

运行时镜像来自 Electron 官方 npmmirror 二进制分发：

`https://registry.npmmirror.com/-/binary/electron/<tag>/electron-<tag>-darwin-x64.zip`

替换后由内向外依次重签：Electron Framework.framework、四个 Helper（主 Helper、GPU、Renderer、Plugin）、内嵌 Electron app、外层整包。

#### 2. 前端模块 id 与 cordis 短名服务别名桥接

这是模型设置页整块空白的根因。

cordis 4.1 的隔离表严格按短名（typert、connection、remote 等）查模块 id 提供的服务，没有别名、没有前缀剥离、也没有模块 id 回退。上游 wire manifest 的 `inject` 字段填的是模块 id（例如 `@deepseek-ai/dsh-typert-registry`），bundle 的 `exports.inject` 与类 `super(ctx, 短名)` 用的却是 cordis 短名。两套命名对不上，gateway 等 consumer fiber 一直卡在 PENDING，依赖 remote、llm、settings 的前端面板整块渲染不出来。

修复落在唯一可改的浏览器侧 bootstrap 包 `@deepseek-ai/dsh-client-modules` 的 `apply(ctx)` 里：监听 `internal/service` 事件，按 entry fiber 的 `provisions` 反查短名归属，给模块 id 补挂同一个服务别名，带去重与异常兜底。先到的 provider 先注册，后到的 consumer 直接按短名取到服务。

#### 3. renderer 槽位组件导出缺失

桌面端要在自己的壳里渲染槽位（设置侧栏、扩展面板都直接用 `<SlotOutlet>`），必须从 renderer 包里拿到 `SlotOutlet` 组件。上游只导出 `SlotRegistry`、`apply`、`inject`，这里在模块收尾处补一行导出。

#### 4. 内嵌 app 最低系统版本标记修正

内嵌 Electron app 的 `Info.plist` 把 `LSMinimumSystemVersion` 写成了 `13.0`，本机 macOS 12.7.6 低于该要求，LaunchServices 判定 bundle 不可用，在 Dock 图标上叠加禁止斜杠。内嵌主二进制自身的 `LC_BUILD_VERSION minos` 本就是 `12.0`，只有 plist 那一处标高。

处理方式是把内嵌 plist 的最低系统版本改为 `12.0`，随后重新注册 LaunchServices 条目并清理旧卷残留。改完后运行实例图标为完整蛇形，不再叠加斜杠。

#### 5. 签名资源失配后的由内向外重签

运行时整体换成 Electron 43.0.0 后，旧签名覆盖的 CodeResources、Helper、Framework 的 locale pak 与 chrome pak 全部与新二进制失配，`codesign --verify` 报大量 file modified。必须按依赖方向由内向外重签，先 Framework，再四个 Helper，再内嵌 app，最后外层整包，外层签名才能正确覆盖内层。

#### 6. 本地内核蓝本与覆盖关系

桌面外壳的 dsh 引擎在 manifest 里标记为 `overridable: true`，允许被本地蓝本覆盖。桌面端识别两类核心：`local` 为 `~/.local/lib/node_modules` 下的全局蓝本，优先级最高；`app` 为随包内置的 asar 内核。本机日常运行由全局 0.3.0-rc.2 蓝本兜底，打包交付时则把打过补丁的同版本 asar 内置进安装包，保证在没有全局蓝本的干净机器上也能自启动。

#### 7. 添加模型面板白板：rankByName 被上游移除

0.2.3 内核按官方升级指南 shared-search-filter 把 `rankByName` 从 `@deepseek-ai/dsh-client-ui-primitives` 删除，排序能力迁到 `@deepseek-ai/dsh-util-text-search` 的 `TextSearchIndex`。桌面壳自带的 `dsh-tauri-model` 仍从 primitives 取 `s.rankByName(items, query)`，函数变成 undefined，一渲染「添加模型」候选弹窗就抛 `(0, s.rankByName) is not a function`，把 `settings.section` 槽位整块拖成白板。全 app 只有这一处调用。

修复在 `dsh-tauri-model/dist/client.cjs` 内补一个等价本地 fuzzy 排序 `__dshRankByNameCompat`，按 name / label 的有序子序列匹配、前缀优先、保留原候选对象，空查询返回全量，非法输入兜底空切片，再把旧调用替换过去。

#### 8. 通知插件 inject 未声明会话状态

桌面壳通知插件 `dsh-tauri-notification` 注册槽位时，inject 列表只声明 `slots`、`locale`、`sessions`，运行时却读取 `uiSession` 与 `uiSession.sessionStatus`。cordis 按 inject 表做隔离校验，未声明的依赖取不到服务，前端报 `cannot get property "uiSession.sessionStatus" without inject`。修复在 inject 数组补挂这两项。

#### 9. 原生绑定解包目录权限导致加载链中断

内核原生绑定解包脚本把 asar 内目录模式 `0644`（无 x 位）原样 chmod 回临时目录，目录自身不可遍历，后续清理 `rmSync` 时报 `ENOTEMPTY`，整条加载链抛 `No usable native binding found`。该脚本模板嵌在主二进制 `deepseek-harness-desktop` 里，每次启动由二进制重写 `~/.local/bin/asar-native.cjs`，改外部文件会被覆盖。

修复必须等长改二进制模板：两处 `fs.chmodSync(destination, stat.mode)` 改为 `fs.chmodSync(destination,stat.mode|448)`（目录位加可执行权限），每处加 3 字节共 6 字节；靠删掉一处行首 6 个空格抵消总长，保证二进制字节数不变。改完由内向外重签。

### 仓库结构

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
docs/
  adaptation-notes.md               适配过程与复现步骤详记
```

补丁套用沿用上游的「部署产物 + 语义锚点」机制：任何 dsh 版本都按同一份补丁改写，锚点对不上直接报错退出，不静默跳过、不降级。每个补丁的 `markers` 是补丁自己写进去的固定文本，用来判断文件是否已经打过。

### 复现要点

1. 准备 macOS 12 Intel 机器，外部 Node.js 24.x 加入 `PATH`。
2. 取得 DSH Tauri 桌面包，把内嵌 Electron 运行时替换为 43.0.0 darwin-x64。
3. 解包内核 asar，用 `scripts/apply-patches.mjs` 套用两个内核补丁（modules 桥接、renderer 导出）。
4. 对桌面包资源目录套用两个桌面壳补丁（model 排序兼容、notification 注入），命令带 `--shell <壳资源根>`。
5. 等长改主二进制解包模板的目录权限（`stat.mode|448`），修复原生绑定解包目录不可遍历。
6. 重新打包 asar 替换进桌面包 `resources/dsh/`。
7. 修正内嵌 app plist 的 `LSMinimumSystemVersion` 为 `12.0`。
8. 由内向外 ad-hoc 重签 Framework、Helper、内嵌 app、外层整包。
9. 重新注册 LaunchServices，启动后核对模型供应商页面、添加模型弹窗与 Dock 图标。

### 感谢以下作者和仓库

- **DSH Tauri 桌面版（dsh-tauri/deepseek-harness-desktop）**：本项目直接基于其桌面壳工程适配而来，是最核心的上游。
- DeepSeek Harness Pkg：dsh-tauri 组织下的跨平台生产依赖打包工程，本仓补丁框架与语义锚点改写工具沿用其设计。
- DeepSeek Harness：上游 CLI、Web 与插件核心项目。
- Electron：桌面运行时，适配所用 43.0.0 darwin-x64 二进制来自其官方分发。
- [pnpm](https://pnpm.io/)：依赖与部署工具链。
- n8n-pkg：打包模式参考。

特别感谢 dsh-tauri 团队及其贡献者开源桌面壳与打包体系，让老机型也能用上这份适配版。

### 免责说明

- 仅供个人学习、研究与测试使用，请勿用于商业用途。
- dsh 可执行本地代码，请在可信、隔离的环境中使用，避免不可信的配置与插件。
- 局域网暴露会增加风险，切勿把服务暴露给不可信网络，也不要对外分享访问票据。
- 因使用造成的数据丢失或安全问题，开发者不承担责任。

---

<a id="english"></a>

## English

I hate building installers — bugs that never end, code that never stops running.

This repository provides two things: a patched, ready-to-install macOS 12 Intel installer image, and the patch scripts and packaging steps used for the adaptation, so users with the same hardware and OS version can reproduce it.

### Environment

| Item | Value |
| --- | --- |
| OS | macOS 12.7.6 (Intel x86_64, MacBookPro11,5, hardware limit macOS 12) |
| Desktop shell | DSH Tauri 0.34.0 |
| Embedded Electron | 43.0.0 (with Node.js v24.17.0, V8 15.0.245.13, ABI 148) |
| dsh core | 0.3.0-rc.2, with this repo's core and shell patches applied, bundled in |
| Architecture | Intel x86_64, single slice |

> Note: the officially distributed desktop package targets newer macOS and Electron versions. Native bindings, frontend module mapping, and the system-version flag are all incompatible with macOS 12. The sections below record the difficulties and their fixes in the order they were encountered.

### For end users: install the dmg directly

For: older Intel Macs on macOS 12 (Monterey) who don't want to touch a terminal or patches — install and go.

1. Download `DSH-Tauri-macOS12-x64-0.3.0rc2.dmg` (about 335 MiB). Direct link:

   [DSH-Tauri-macOS12-x64-0.3.0rc2.dmg](https://github.com/moyumoon/dsh-tauri-macos12/releases/download/v0.3.0rc2/DSH-Tauri-macOS12-x64-0.3.0rc2.dmg)

   The link comes from the [v0.3.0rc2 Release](https://github.com/moyumoon/dsh-tauri-macos12/releases/tag/v0.3.0rc2) and downloads directly with no login.

   > rc2 (0.3.0 core) vs rc7 (0.2.3 core): **the core is now 0.3.0-rc.2**; **third-party plugins are trimmed to the plugin market only** — `dsh-Director` and `dsh-taiwind` are gone; **the market ships with the app**: `dshmarket` moved from the manifest's `plugins.preset` (fetched from npm during the first-run wizard) to `plugins.built-in`, installed at startup from the bundled directory via `pnpm link:`, so a clean machine no longer needs the network to fetch plugins. Peer dependencies such as `@deepseek-ai/schemastery` are bundled alongside, and the `dsh-taiwind` insert entries were stripped from five official shell plugins' `cordis.patch.yml`. See `说明.txt` inside the image and the [adaptation notes](docs/adaptation-notes.md#030-rc2-打包tauri-主程序-rc2-版).
   > **rc5**: `dshmarket` 1.88.1 → 1.88.2; **auto-update is off by default** — the installer writes
   > `~/Library/Application Support/dsh-tauri/.store.dat` before the first launch (`plutil` flips `setting.auto_update`
   > on existing configs, a full valid Setting is seeded on clean machines), so the desktop-settings toggle starts off
   > and no updater runs silently on quit.
   > **rc4** puts `dsh-taiwind` back in the bundle: `resources/node_modules/dsh-taiwind` (0.3.6), the `dsh-taiwind`
   > insert entries in five shell plugins' `cordis.patch.yml`, and its manifest `plugins["built-in"]` entry — this
   > restores the Tailwind stylesheet that rc2/rc3 stripped, which left the settings page unstyled.
   > **rc3** fixes the first-run startup failure: a clean machine stalls at "Installing 8 internal plugins…" then reports
   > `CORE_NATIVE_BOOTSTRAP_WRITE_FAILED: File exists (os error 17)` — the shell creates `~/.local/bin` before writing
   > `asar-native.cjs`, and a dangling symlink or a plain file at that path fails with EEXIST. rc3's installer repairs that
   > directory and pre-seeds a byte-identical copy of the bootstrap script, so the shell compares equal and skips the write.
   > Machines already on rc2 only need to run "修复启动失败.command" from the image.
   >
   > The red close button, `Cmd + H`, and `Cmd + M` are equivalent; bring the window back via the Dock / Launchpad icon or the whale icon in the menu bar; to stop the background service too, use `Cmd + Q`.
2. Open the dmg: it contains `DSH Tauri.app`, an `Applications` shortcut, `安装 DSH Tauri.command`, `修复启动失败.command`, and `payload/`.
   - Recommended: double-click `安装 DSH Tauri.command` — it clears the quarantine flag, backs up the old version, installs to `Applications`, verifies the signature, then launches;
   - Or drag `DSH Tauri.app` onto the `Applications` shortcut manually.
3. If Gatekeeper blocks the first launch (the app has no Apple developer signature — this is expected):
   - Open "System Settings → Privacy & Security" and click "Open Anyway";
   - If it reports "app is damaged", run the following command in Terminal to remove the download quarantine flag, then reopen:

   ```
   xattr -dr com.apple.quarantine "/Applications/DSH Tauri.app"
   ```

4. After launch, pick a provider on the model provider page and fill in its API key.

The installer bundles the patched `deepseek-harness-pkg-macos-x64.asar`; it does not need Node.js or a global dsh CLI installed locally, nor does it download the core over the network.

You can verify the checksum after downloading:

```
shasum -a 256 /path/to/DSH-Tauri-macOS12-x64-0.3.0rc2.dmg
```

Expected: `92ac9cfb4da27ac76bed23f223436a8b7523fedee979d817669c23ae6008dcd9`.

After installing, you can check the patches at any time with the bundled tools:

```
dsh-core-check      # verify the four patches inside the core asar and shell plugins
dsh-restore-core    # restore from the local dmg if a core update overwrote them
```

### Full source code

`main` now contains the complete source (everything from the `macos12-source` branch, ~22k files) — readable as-is, no submodules needed; `macos12-source` is kept as a pure source mirror:

- Base: `dsh-tauri/deepseek-harness-desktop` at `v0.34.0` (`27f9236`)
- `crates/` (electron-rs, tauri-runtime-electron, tauri-plugin-notifications) and `source/deepseek-harness` are inlined into the main repository, so a plain clone is enough
- `macos12/` holds this repository's adaptation layer: seven patch scripts, the applier scripts, and the adaptation notes

```
# GitHub
git clone -b macos12-source https://github.com/moyumoon/dsh-tauri-macos12

# CNB (mirror)
git clone -b macos12-source https://github.com/moyumoon/dsh-tauri-macos12
```

### To reproduce: how to use the patches

For: people who have the official desktop package or an unpacked dsh core and want to re-apply the patches and repackage on their own machine.

#### Patch list

| Patch script | Purpose | In auto-apply list |
| --- | --- | --- |
| `patches/dsh-client-modules.mjs` | Bridges module ids and cordis short-name service aliases; fixes blank model settings page | Yes |
| `patches/dsh-client-ui-renderer.mjs` | Exports the `SlotOutlet` slot component for the desktop shell to render the settings sidebar and extension panel | Yes (core) |
| `patches/dsh-tauri-model.mjs` | Restores the upstream-removed `rankByName` local compatibility sort; fixes blank "Add Model" panel | Yes (shell) |
| `patches/dsh-tauri-notification.mjs` | Adds `uiSession` and `uiSession.sessionStatus` to the notification plugin's inject list; removes session status warnings | Yes (shell) |
| `patches/dsh-client-ui-plugin-manager.mjs` | Upstream reference patch, plugin manager export fix | No, kept for reference |
| `patches/sharp.mjs` | Upstream reference patch, image dependency compatibility | No, kept for reference |
| `patches/vscode-ripgrep.mjs` | Upstream reference patch, ripgrep search compatibility | No, kept for reference |

#### Prerequisites

- Node.js 18 or newer (the repo scripts are ESM; verified locally with Node 24).
- An unpacked dsh core directory, i.e. one containing `<core root>/node_modules/@deepseek-ai/dsh-client-modules/lib/client.js`. The official asar can be unpacked with `@electron/asar`:

  ```
  npx @electron/asar extract deepseek-harness-pkg-macos-x64.asar <core root>
  ```

- The shell patches act on the desktop package's resource directory, i.e. one containing `<shell root>/node_modules/dsh-tauri-model/dist/client.cjs`. For a built `.app`, the shell resource root is `DSH Tauri.app/Contents/Resources/resources`.

#### Applying the patches

From the repository root:

```
# Dry-run first to check the anchors match, without changing files; --shell takes the desktop resource root and applies the two shell patches
node scripts/apply-patches.mjs <core root> --shell <shell root>

# After confirming changed=true in the dry-run output, apply to disk
node scripts/apply-patches.mjs <core root> --shell <shell root> --write
```

The script walks the list in `scripts/core-patches.mjs`: core patches (modules bridge, renderer export) go to the core root; shell patches (model sort compatibility, notification injection) go to the shell root. Either root can be omitted to apply only the corresponding group:

- Already-patched files are skipped automatically; re-application is idempotent;
- If an anchor doesn't match, the script throws and exits instead of silently skipping, so an unpatched core can't be shipped;
- After writing, it re-checks that the patch markers are in place and exits non-zero if any are missing.

#### Repackaging and signing

1. After patching, repack the core directory into an asar:

   ```
   npx @electron/asar pack <core root> deepseek-harness-pkg-macos-x64.asar
   ```

2. Replace the old asar under `Contents/Resources/resources/dsh/` in the desktop package with the new one.
3. Re-sign ad-hoc from the inside out along the dependency direction: Electron Framework.framework, the four Helpers, the embedded Electron app, then the outer bundle. There is no Developer ID certificate locally, so `codesign --force --deep --sign -` is used; `codesign --verify --deep --strict` passing is enough. `spctl` returning rejected under ad-hoc signing is normal and does not affect local running.

### Difficulties and their fixes

#### 1. Replacing the embedded Electron runtime wholesale

The Electron version in the official package doesn't match the local system and Node ABI fingerprint, so native `.node` modules fail the fingerprint whitelist check on load. The fix replaces the embedded Electron runtime wholesale with 43.0.0 (darwin-x64); its embedded Node 24.17.0 and the local external Node 24.22.3 are both on the Node 24 line, so native bindings pass the requireBuiltin fingerprint check.

The runtime image comes from Electron's official npmmirror binary distribution:

`https://registry.npmmirror.com/-/binary/electron/<tag>/electron-<tag>-darwin-x64.zip`

After replacement, re-sign from the inside out: Electron Framework.framework, the four Helpers (main, GPU, Renderer, Plugin), the embedded Electron app, then the outer bundle.

#### 2. Bridging module ids and cordis short-name service aliases

This is the root cause of the blank model settings page.

cordis 4.1's isolation table looks up services provided by module ids strictly by short name (typert, connection, remote, etc.), with no aliases, no prefix stripping, and no module-id fallback. The wire manifest's `inject` field uses module ids (e.g. `@deepseek-ai/dsh-typert-registry`), while the bundle's `exports.inject` and the class's `super(ctx, short name)` use cordis short names. The two naming schemes don't match, consumer fibers such as gateway stay PENDING, and the frontend panels depending on remote, llm, and settings fail to render at all.

The fix lives in the only modifiable browser-side bootstrap package, `@deepseek-ai/dsh-client-modules`, inside `apply(ctx)`: listen for `internal/service`, reverse-look up short-name ownership from each entry fiber's `provisions`, and attach the same service alias to the module id, with deduplication and error fallback. Providers that arrive first register first, and later consumers get the service directly by short name.

#### 3. Missing renderer slot component export

The desktop side needs to render slots in its own shell (both the settings sidebar and the extension panel use `<SlotOutlet>` directly), so it must get the `SlotOutlet` component from the renderer package. Upstream only exports `SlotRegistry`, `apply`, and `inject`; this patch adds one export line at the end of the module.

#### 4. Fixing the embedded app's minimum system version flag

The embedded Electron app's `Info.plist` sets `LSMinimumSystemVersion` to `13.0`. The local macOS 12.7.6 is below that requirement, so LaunchServices treats the bundle as unusable and overlays a prohibition slash on the Dock icon. The embedded main binary's own `LC_BUILD_VERSION minos` is already `12.0`; only that one plist entry is too high.

The fix changes the embedded plist's minimum system version to `12.0`, then re-registers the LaunchServices entry and clears stale volume residue. After that, the running instance shows the full snake icon with no slash.

#### 5. Re-signing inside out after signature resource mismatch

After replacing the runtime wholesale with Electron 43.0.0, the CodeResources, Helpers, and the Framework's locale pak and chrome pak covered by the old signature all mismatch the new binary, and `codesign --verify` reports many "file modified" errors. Re-signing must go from the inside out along the dependency direction: first Framework, then the four Helpers, then the embedded app, and finally the outer bundle, so the outer signature correctly covers the inner ones.

#### 6. Local core template and override relationship

The desktop shell's dsh engine is marked `overridable: true` in its manifest, allowing it to be overridden by a local template. The desktop side recognizes two kinds of core: `local`, a global template under `~/.local/lib/node_modules` with the highest priority; and `app`, the bundled asar core. Day-to-day local running is backed by the global 0.3.0-rc.2 template, while packaging delivers a patched asar of the same version inside the installer so it can self-start on a clean machine with no global template.

#### 7. Blank "Add Model" panel: `rankByName` removed upstream

The 0.2.3 core follows the official shared-search-filter upgrade guide and removes `rankByName` from `@deepseek-ai/dsh-client-ui-primitives`, moving sorting to `TextSearchIndex` in `@deepseek-ai/dsh-util-text-search`. The shell's bundled `dsh-tauri-model` still takes `s.rankByName(items, query)` from primitives; the function becomes undefined, and opening the "Add Model" candidate popup throws `(0, s.rankByName) is not a function`, dragging the whole `settings.section` slot into a blank panel. This is the only call site in the whole app.

The fix adds an equivalent local fuzzy sort `__dshRankByNameCompat` in `dsh-tauri-model/dist/client.cjs`, matching ordered subsequences by name / label, prioritizing prefixes, preserving the original candidate objects, returning all items for an empty query, and falling back to an empty slice for invalid input, then replaces the old call.

#### 8. Notification plugin inject missing session status

When the shell's notification plugin `dsh-tauri-notification` registers its slot, its inject list declares only `slots`, `locale`, and `sessions`, but at runtime it reads `uiSession` and `uiSession.sessionStatus`. cordis validates isolation against the inject table, so undeclared dependencies can't be resolved and the frontend reports `cannot get property "uiSession.sessionStatus" without inject`. The fix adds both entries to the inject array.

#### 9. Native binding unpack directory permissions break the load chain

The core's native binding unpack script chmods asar directory modes `0644` (no execute bit) back onto the temp directory as-is, so the directory itself isn't traversable; the subsequent `rmSync` cleanup reports `ENOTEMPTY` and the whole load chain throws `No usable native binding found`. The script template is embedded in the main binary `deepseek-harness-desktop`, which rewrites `~/.local/bin/asar-native.cjs` on every launch, so modifying the external file gets overwritten.

The fix must change the binary template at equal length: both `fs.chmodSync(destination, stat.mode)` calls become `fs.chmodSync(destination,stat.mode|448)` (add the execute bit for directories), adding 3 bytes each, 6 bytes total; removing 6 leading spaces at one line offsets the total so the binary byte count stays unchanged. Re-sign from the inside out after the change.

### Repository structure

```
patches/
  dsh-client-modules.mjs            Service alias bridge patch (core, auto-applied)
  dsh-client-ui-renderer.mjs        SlotOutlet export patch (core, auto-applied)
  dsh-tauri-model.mjs               rankByName local compatibility sort (shell, auto-applied)
  dsh-tauri-notification.mjs        Notification inject adds uiSession (shell, auto-applied)
  dsh-client-ui-plugin-manager.mjs  Upstream reference patch
  sharp.mjs                         Upstream reference patch
  vscode-ripgrep.mjs                Upstream reference patch
scripts/
  apply-patches.mjs                 Batch patch entry (dry-run / --write / --shell)
  core-patches.mjs                  Core and shell patch list, apply and verify contract
  patch-anchors.mjs                 Semantic anchor rewrite tool (from upstream)
docs/
  adaptation-notes.md               Detailed adaptation process and reproduction steps
```

Patching follows the upstream "deployment artifact + semantic anchor" mechanism: any dsh version is rewritten with the same patches, and if an anchor doesn't match the script errors out rather than silently skipping or degrading. Each patch's `markers` are fixed text written by the patch itself, used to determine whether a file has already been patched.

### Reproduction steps

1. Prepare a macOS 12 Intel machine and add external Node.js 24.x to `PATH`.
2. Obtain the DSH Tauri desktop package and replace the embedded Electron runtime with 43.0.0 darwin-x64.
3. Unpack the core asar and apply the two core patches (modules bridge, renderer export) with `scripts/apply-patches.mjs`.
4. Apply the two shell patches (model sort compatibility, notification injection) to the desktop resource directory with `--shell <shell root>`.
5. Change the main binary's unpack template directory permissions at equal length (`stat.mode|448`) to fix non-traversable native binding unpack directories.
6. Repack the asar into the desktop package under `resources/dsh/`.
7. Set the embedded app plist's `LSMinimumSystemVersion` to `12.0`.
8. Re-sign ad-hoc from the inside out: Framework, Helpers, embedded app, outer bundle.
9. Re-register LaunchServices, then check the model provider page, the Add Model popup, and the Dock icon after launch.

### Thanks to the following authors and repositories

- **DSH Tauri Desktop (dsh-tauri/deepseek-harness-desktop)**: the desktop shell project this adaptation is directly based on, and the most important upstream.
- DeepSeek Harness Pkg: the cross-platform production dependency packaging project under the dsh-tauri organization; this repo's patch framework and semantic-anchor rewrite tool follow its design.
- DeepSeek Harness: the upstream CLI, web, and plugin core project.
- Electron: the desktop runtime; the 43.0.0 darwin-x64 binary used for the adaptation comes from its official distribution.
- [pnpm](https://pnpm.io/): dependency and deployment toolchain.
- n8n-pkg: packaging pattern reference.

Special thanks to the dsh-tauri team and its contributors for open-sourcing the desktop shell and packaging system, so older machines can use this adaptation too.

### Disclaimer

- For personal study, research, and testing only; do not use commercially.
- dsh can execute local code. Use it in a trusted, isolated environment and avoid untrusted configurations and plugins.
- LAN exposure increases risk. Do not expose the service to untrusted networks or share access tokens.
- The developer is not responsible for data loss or security issues caused by use.