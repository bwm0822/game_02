// item.json 種子 grow 欄位的靜態檢查（scripts/farm.js 用，純函式）；回傳 [{level:'error'|'warn', where, msg}]
// 格式見 docs/farming-plan.md §2

const posInt = (v)=>Number.isInteger(v) && v > 0;

// textures.json 有沒有這個 key（可寫 key:frame）；回傳 'ok'｜'maps'｜null
function texOf(img, tex)
{
    const key = String(img).split(':')[0];
    if(tex.image?.[key] || tex.sheet?.[key] || tex.atlas?.[key]) {return 'ok';}
    if(tex.maps?.image?.[key] || tex.maps?.sheet?.[key]) {return 'maps';}
    return null;
}

export function checkFarm(items, {textures}={})
{
    const out = [];
    const report = (level, where, msg)=>out.push({level, where, msg});
    const KEYS = new Set(['days', 'out', 'fert', 'img']);

    for(const [id, it] of Object.entries(items ?? {}))
    {
        const g = it.grow;
        const isSeed = it.cat_sub?.includes('seed');
        if(!g)
        {
            if(isSeed) {report('error', `item.json ${id}`, 'cat_sub 有 seed 但沒有 grow');}
            continue;
        }
        const where = `item.json ${id}.grow`;
        if(!isSeed) {report('warn', where, 'cat_sub 沒有 seed（播種時包包不會亮它）');}
        if(!posInt(g.days)) {report('error', where, `days 要是正整數（${g.days}）`);}
        const o = g.out ?? {};
        if(!o.id) {report('error', where, '缺 out.id');}
        else if(!items[o.id]) {report('error', where, `out ${o.id} 不在 item.json`);}
        if(!posInt(o.n ?? 1)) {report('error', where, `out.n 要是正整數（${o.n}）`);}
        if(g.fert !== undefined && !(Number.isInteger(g.fert) && g.fert >= 0)) {report('error', where, `fert 要是 0 以上的整數（${g.fert}）`);}
        if(!Array.isArray(g.img) || g.img.length < 2) {report('error', where, 'img 至少兩張（長大中…、成熟）');}
        else if(textures)
        {
            for(const img of g.img)
            {
                const t = texOf(img, textures);
                if(!t) {report('error', where, `img ${img} 不在 textures.json`);}
                else if(t === 'maps') {report('error', where, `img ${img} 是 maps 的圖，Preloader 不會先載`);}
            }
        }
        for(const k of Object.keys(g)) {if(!KEYS.has(k)) {report('warn', where, `不認識的欄位 ${k}`);}}
    }
    return out;
}
