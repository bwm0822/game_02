// recipe.json 的靜態檢查（scripts/recipe.js 用，純函式）；回傳 [{level:'error'|'warn', where, msg}]
// 格式見 docs/crafting.md §2
import {capsOf} from './caps.js'
import {condNames} from './storycheck.js'

// 工作站名＝有 manu 能力的 usage 的 station（沒寫＝usage 本身）
export function stationsOf(usages)
{
    return new Set(Object.keys(usages ?? {}).filter(u=>capsOf(u, usages).includes('manu')).map(u=>usages[u].station ?? u));
}

// 隨手做的地點名
export const HAND = 'hand';

// at 可以是一個地點或陣列；回傳陣列（沒寫＝[]）
export const placesOf = (r)=>r?.at === undefined ? [] : [].concat(r.at);

// out 可以是 id 或 {id, n}
export const outOf = (r)=>typeof r?.out === 'string' ? {id:r.out, n:1} : {id:r?.out?.id, n:r?.out?.n ?? 1};

const posInt = (v)=>Number.isInteger(v) && v > 0;

export function checkRecipes(recipes, {items={}, usages={}, local={}, qualities={}}={})
{
    const out = [];
    const report = (level, where, msg)=>out.push({level, where, msg});
    const stations = stationsOf(usages);
    const toolCats = new Set(Object.values(items).flatMap(it=>it.cat_sub ?? []));
    const KEYS = new Set(['grp', 'at', 'in', 'out', 'time', 'tool', 'if']);

    for(const [id, r] of Object.entries(recipes ?? {}))
    {
        const where = `recipe.json ${id}`;
        if(!/^[\w-]+$/.test(id)) {report('error', where, 'id 只能用英數字、_、-');}
        const o = outOf(r);
        if(!o.id) {report('error', where, '缺 out');}
        else if(!items[o.id]) {report('error', where, `out ${o.id} 不在 item.json`);}
        if(!posInt(o.n)) {report('error', where, `out.n 要是正整數（${o.n}）`);}

        const ins = Object.entries(r.in ?? {});
        if(!ins.length) {report('error', where, '缺 in（材料）');}
        if(ins.length > 6) {report('error', where, '材料最多六種');}
        for(const [iid, n] of ins)
        {
            if(!items[iid]) {report('error', where, `材料 ${iid} 不在 item.json`);}
            if(!posInt(n)) {report('error', where, `材料 ${iid} 的數量要是正整數（${n}）`);}
            if(iid === o.id) {report('warn', where, `材料跟成品都是 ${iid}`);}
        }

        if(!posInt(r.time)) {report('error', where, `time 要是正整數分鐘（${r.time}）`);}
        const at = placesOf(r);
        if(!at.length) {report('error', where, `缺 at（在哪做：${HAND}＝隨手做，或工作站名，可以寫陣列）`);}
        for(const p of at)
        {
            if(p !== HAND && !stations.has(p)) {report('error', where, `at:${p} 不是 ${HAND} 也不是工作站（usage.json 有 manu 能力的 usage／station：${[...stations].join('、') || '沒有'}）`);}
        }
        if(new Set(at).size !== at.length) {report('warn', where, 'at 有重複的地點');}
        if(r.tool !== undefined && !toolCats.has(r.tool)) {report('error', where, `tool:${r.tool} 沒有道具的 cat_sub 是它`);}

        if(r.if !== undefined)
        {
            for(const name of condNames(r.if))
            {
                if(/^item:/.test(name) || name === 'gold') {continue;}
                if(!(name in qualities)) {report('error', where, `if 用到 ${name}，story.json 的 qualities 沒宣告`);}
            }
        }

        if(!r.grp) {report('warn', where, '沒寫 grp（面板會放在「其他」）');}
        else if(!local[`craft.${r.grp}`]) {report('error', where, `grp:${r.grp} 沒有 local.json 的 craft.${r.grp}`);}

        for(const k of Object.keys(r)) {if(!KEYS.has(k)) {report('warn', where, `不認識的欄位 ${k}`);}}
    }
    for(const [id, usage] of Object.entries(usages))
    {
        for(const [fuel, minutes] of Object.entries(usage.fuel ?? {}))
        {
            if(!items[fuel] || !posInt(minutes)) {report('error', `usage.json ${id}`, `燃料 ${fuel} 必須是有效道具且燃燒分鐘為正整數`);}
        }
    }
    return out;
}
