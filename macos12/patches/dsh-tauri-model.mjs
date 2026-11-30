import { insertAfter, replaceOnce } from '../scripts/patch-anchors.mjs'

// 0.2.3 内核按官方升级指南 shared-search-filter 把 rankByName 从
// @deepseek-ai/dsh-client-ui-primitives 删除（迁到 dsh-util-text-search 的
// TextSearchIndex）。桌面壳自带的 dsh-tauri-model 仍调用 s.rankByName(items, query)，
// s 来自 primitives，函数变成 undefined，一渲染「添加模型」候选列表就抛
// `(0, s.rankByName) is not a function`，把 settings.section 槽位整块拖成白板。
//
// 全 app 只有这一处调用。这里在插件工厂里补一个等价的本地 fuzzy 排序，替换旧调用：
// 按 name / label 的有序子序列匹配，前缀优先，保留原候选对象，空查询返回全量，
// 非法输入兜底返回空切片。
//
// 锚点 `factory:e=>{` 与旧调用 `(0,s.rankByName)` 在 0.34.0 壳 bundle 里各命中一次。
const RANK_FN = `function __dshRankByNameCompat(items,query){try{items=Array.isArray(items)?items:[];var q=(query==null?'':String(query)).toLowerCase().trim();if(!q)return items.slice();var res=[];for(var i=0;i<items.length;i++){var it=items[i];var best=1e9,matched=false;var texts=[it&&it.name,it&&it.label];for(var k=0;k<texts.length;k++){var tx=texts[k];if(tx==null)continue;tx=String(tx).toLowerCase();var pos=-1,gap=0,start=-1,ok=true;for(var c=0;c<q.length;c++){var ch=q[c];var idx=tx.indexOf(ch,pos+1);if(idx<0){ok=false;break;}if(pos<0)start=idx;else gap+=idx-pos-1;pos=idx;}if(ok){matched=true;var sc=(tx.indexOf(q)===0)?0:start*50+gap;if(sc<best)best=sc;}}if(matched)res.push({it:it,s:best,i:i});}res.sort(function(a,b){return a.s-b.s||a.i-b.i;});return res.map(function(x){return x.it;});}catch(_e){return Array.isArray(items)?items.slice():[];}}`

export default {
  name: 'dsh-tauri-model',
  file: 'dist/client.cjs',
  summary: 'rankByName 本地兼容实现，修复添加模型面板白板',
  markers: ['function __dshRankByNameCompat', '(0,__dshRankByNameCompat)'],
  apply(source) {
    if (!/(0,s\.rankByName)/u.test(source)) {
      throw new Error('rankByName 兼容: 已找不到旧调用点，上游可能已恢复导出，补丁需要复核')
    }
    let out = insertAfter(
      source,
      /factory:e=>\{/u,
      RANK_FN,
      'rankByName 兼容',
    )
    out = replaceOnce(
      out,
      /\(0,s\.rankByName\)/u,
      '(0,__dshRankByNameCompat)',
      'rankByName 兼容',
    )
    return out
  },
}
