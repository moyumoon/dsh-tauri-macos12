import { insertAfter } from '../scripts/patch-anchors.mjs'

// 服务别名桥接（macOS 12 适配核心补丁）。
//
// 背景：cordis 4.1 的隔离表严格按短名（typert / connection / remote 等）查模块 id
// 提供的服务，没有别名、没有前缀剥离、也没有模块 id 回退。上游 wire manifest 的
// inject 字段填的是模块 id（如 @deepseek-ai/dsh-typert-registry），bundle 的
// exports.inject 与类 super(ctx, 短名) 用的却是 cordis 短名。两套命名对不上，
// gateway 等 consumer fiber 会一直卡在 PENDING，前端模型设置页等依赖 remote /
// llm / settings 的面板整块空白。
//
// 这个补丁挂在唯一可改的浏览器侧 bootstrap 包 dsh-client-modules 的 apply 里：
// 监听 internal/service 事件，按 entry fiber 的 provisions 反查短名归属，
// 给模块 id 补挂同一个服务别名，带去重与异常兜底。先到的 provider 先注册，
// 后到的 consumer 直接按短名取到服务。
//
// 锚点选 ctx.reflect.provide(`modules`, modules)：apply 函数在打补丁前只做
// 这一次 provide，压缩只影响空白，不影响这一行的语义结构。
//
// 桥接函数体存成普通单引号字符串：内部出现的反引号与 ${} 都是要写进产物源码的
// 字面文本，单引号包裹下不需要二次转义，避免嵌套模板字符串的转义出错。
const BRIDGE_FN = 'function installServiceAliasBridge(ctx){const loader=ctx.loader;if(!loader||typeof loader.entries!==`function`)return;const aliased=new Set;ctx.on(`internal/service`,(name,value)=>{if(name===void 0||value===void 0)return;for(const entry of loader.entries()){const fiber=entry.fiber;if(!fiber)continue;const modid=entry.options?.name;if(!modid||name===modid)continue;let owns=false;for(const provision of fiber.provisions){if(provision&&provision.name===name){owns=true;break}}if(!owns)continue;const aliasKey=`${modid}::${name}`;if(aliased.has(aliasKey))continue;if(ctx.reflect.get(modid,false)!==void 0)continue;try{ctx.reflect.provide(modid,value);aliased.add(aliasKey)}catch(error){ctx.logger?.warn?.(`client-modules: service alias ${modid} <= ${name} failed: ${describeError(error)}`)}}})}'

export default {
  name: '@deepseek-ai/dsh-client-modules',
  file: 'lib/client.js',
  summary: '模块 id 与 cordis 短名服务别名桥接',
  markers: ['installServiceAliasBridge'],
  apply(source) {
    // 已打过则原样返回，保证重复套用幂等，不重复注入函数定义与调用。
    if (source.includes('installServiceAliasBridge')) return source
    if (!/function apply\s*\(\s*ctx\s*\)\s*\{/u.test(source)) {
      throw new Error('服务别名桥接: 上游 lib/client.js 里已经没有 apply(ctx)，补丁需要重写')
    }
    // 1. 在 apply 函数作用域内声明桥接函数。
    let patched = source.replace(
      /function apply\s*\(\s*ctx\s*\)\s*\{/u,
      `function apply(ctx){${BRIDGE_FN}`,
    )
    if (patched === source) {
      throw new Error('服务别名桥接: 未能在 apply 函数内插入桥接函数定义')
    }
    // 2. 在 provide(`modules`, modules) 之后调用桥接。
    patched = insertAfter(
      patched,
      /ctx\.reflect\.provide\(\s*`modules`\s*,\s*modules\s*\)/u,
      ';installServiceAliasBridge(ctx)',
      '在 apply 里挂接服务别名桥接',
    )
    return patched
  },
}
