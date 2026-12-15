import { replaceOnce } from '../scripts/patch-anchors.mjs'

// 桌面壳自带的通知插件 dsh-tauri-notification 注册槽位时，inject 列表只声明了
// slots / locale / sessions，运行时却读取 uiSession 与 uiSession.sessionStatus。
// cordis 按 inject 表做隔离校验，未声明的依赖取不到服务，前端报
// `cannot get property "uiSession.sessionStatus" without inject`，通知相关 fiber
// 告警并可能拖垮所在槽位。
//
// 这里在 inject 数组里补挂 uiSession 与 uiSession.sessionStatus 两项。锚点按
// 数组内容（slots / locale / sessions 三个短名）匹配，保留原变量名与右括号。
export default {
  name: 'dsh-tauri-notification',
  file: 'dist/client.cjs',
  summary: 'inject 补 uiSession 与 sessionStatus，消除会话状态告警',
  markers: ['`uiSession.sessionStatus`'],
  apply(source) {
    return replaceOnce(
      source,
      /(fe=\[)`slots`,`locale`,`sessions`(\])/u,
      '$1`slots`,`locale`,`sessions`,`uiSession`,`uiSession.sessionStatus`$2',
      '通知插件 inject 补 uiSession',
    )
  },
}
