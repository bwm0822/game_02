import {GM, UI} from '../core/setting.js'
import {SCHEMA, EXT_KEYS, ROOT, ANCHORS, ALIGNS, COVER_DEF, PADDING} from './uischema.js'

// ui.json 檢查（node scripts/ui.js、介面分頁共用）：回傳 [{level:'error'|'warn', where:'panels.<id>'|'templates.<id>', path:[子節點索引…], msg}]
// src＝scanUiSrc() 的結果（面板 class 用到哪些 ui id、need 哪些 id），local＝local.json

const path = (obj, s) => String(s).split('.').reduce((o, k) => o?.[k], obj);

// 掃 src/ui/*.js 的文字：{ui:'<id>'} 跟 static need = [...]（一個檔一個面板 class）；cover＝用了 ui 還在 JS 寫 cover 的檔（會被忽略）；
// tpl＝程式直接 this.tpl('<id>') 建的樣板
export function scanUiSrc(files)
{
    const uses = {}, need = {}, cover = {}, tpl = {};
    for(const [file, raw] of Object.entries(files))
    {
        const text = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        for(const m of text.matchAll(/\.tpl\(\s*['"]([\w-]+)['"]/g)) {(tpl[m[1]] ??= []).push(file);}
        const ids = [...text.matchAll(/\bui\s*:\s*['"]([\w-]+)['"]/g)].map(m => m[1]);
        const n = text.match(/static\s+need\s*=\s*\[([^\]]*)\]/);
        const list = n ? [...n[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]) : [];
        for(const id of ids)
        {
            (uses[id] ??= []).push(file);
            if(list.length) {need[id] = [...new Set([...(need[id] ?? []), ...list])];}
            if(/\bcover\s*:/.test(text)) {(cover[id] ??= []).push(file);}
        }
    }
    return {uses, need, cover, tpl};
}

// 回傳 [level, msg]：名字查不到／格式錯＝error；自己寫了元件不認得的 key＝warn（名字帶來的不算）
function spaceIssue(v, spec)
{
    if(v === undefined || typeof v === 'number') {return null;}
    if(typeof v === 'string') {return typeof path(UI.SPACE, v) === 'object' ? null : ['error', `UI.SPACE 沒有 ${v}`];}
    if(typeof v !== 'object' || Array.isArray(v)) {return ['error', `間距要是數字、UI.SPACE 名字或物件`];}
    const {$, ...rest} = v;
    if($ !== undefined && typeof $ !== 'number')
    {
        if(typeof $ !== 'string') {return ['error', '$ 要是 UI.SPACE 名字或數字'];}
        const x = spaceIssue($, spec);
        if(x) {return x;}
    }
    const nan = Object.keys(rest).filter(k => typeof rest[k] !== 'number');
    if(nan.length) {return ['error', `${nan.join('、')} 要是數字`];}
    const bad = spec?.keys ? Object.keys(rest).filter(k => !spec.keys.includes(k)) : [];
    return bad.length ? ['warn', `這個元件不認得 ${bad.join('、')}`] : null;
}

function coverIssue(v)
{
    if(v === true) {return null;}
    if(!v || typeof v !== 'object' || Array.isArray(v)) {return '要是 true 或物件';}
    const bad = Object.keys(v).filter(k => !(k in COVER_DEF));
    if(bad.length) {return `不認識的欄位 ${bad.join('、')}`;}
    if(v.alpha !== undefined && !(typeof v.alpha === 'number' && v.alpha >= 0 && v.alpha <= 1)) {return 'alpha 要是 0～1';}
    if(v.touchClose !== undefined && typeof v.touchClose !== 'boolean') {return 'touchClose 要是 true／false';}
    return null;
}

function paramIssue(spec, v, templates)
{
    switch(spec.type)
    {
        case 'num': return typeof v === 'number' ? null : '要是數字';
        case 'str': case 'text': case 'lab': return typeof v === 'string' ? null : '要是字串';
        case 'enum': return spec.values.includes(v) ? null : `只能是 ${spec.values.join('／')}`;
        case 'space': return spaceIssue(v, spec);
        case 'bg': return typeof v === 'object' || UI.BG[v] ? null : `UI.BG 沒有 ${v}`;
        case 'rootbg': return v === true || typeof v === 'object' || UI.BG[v] ? null : `UI.BG 沒有 ${v}`;
        case 'anchor': return ANCHORS.includes(v) ? null : `anchor 只能是 ${ANCHORS.join('／')}`;
        case 'template': return templates[v] ? null : `樣板 ${v} 不存在`;
        case 'cover': return coverIssue(v);
        case 'cat': {const bad = String(v).split('|').map(s => s.trim()).filter(s => GM.CAT[s] === undefined); return bad.length ? `GM.CAT 沒有 ${bad.join('、')}` : null;}
        default: return null;
    }
}

export function checkUi(ui, {src = {uses:{}, need:{}}, local = {}} = {})
{
    const out = [];
    const panels = ui?.panels ?? {}, templates = ui?.templates ?? {};
    const usedTpl = new Set();

    const walk = (n, where, p, ids, isRoot) => {
        const add = (level, msg) => out.push({level, where, path:p, msg});
        if(!n || typeof n !== 'object') {add('error', '節點要是物件'); return;}
        let params;
        if(isRoot) {params = ROOT;}
        else
        {
            const spec = SCHEMA[n.type];
            if(!spec) {add('error', `不認識的 type：${n.type}`); return;}
            params = spec.params;
            if(n.children && !spec.kids) {add('error', `${n.type} 不能有 children`);}
            if(['overlap', 'button', 'text'].includes(n.type))
            {
                for(const key of ['width', 'height'])
                {
                    if(n[key] !== undefined && !(n[key] > 0)) {add('error', `${key} 必須大於 0`);}
                }
            }
            if(n.type === 'list' && !n.item) {add('error', 'list 沒寫 item（樣板）');}
            if(n.type === 'list' && n.item) {usedTpl.add(n.item);}
            if(n.type === 'custom' && (n.width === undefined || n.height === undefined)) {add('warn', 'custom 沒寫 width／height');}
            if(n.type === 'equip' && !n.cat) {add('warn', 'equip 沒寫 cat：這格放不進任何東西');}
            if(n.type === 'tabs' && n.children?.length)
            {
                const names = (Array.isArray(n.tabs) ? n.tabs : []).map(b => b?.name);
                const pages = n.children.map(c => c?.id);
                n.children.forEach((c, i) => {
                    if(c?.id === undefined) {out.push({level:'error', where, path:[...p, i], msg:'tabs 的頁要寫 id（對分頁鈕的 name）'});}
                    else if(!names.includes(c.id)) {out.push({level:'error', where, path:[...p, i], msg:`沒有 name 是 ${c.id} 的分頁鈕`});}
                });
                const miss = names.filter(x => !pages.includes(x));
                if(miss.length) {add('error', `分頁鈕沒有對應的頁：${miss.join('、')}`);}
            }
        }
        if(n.id !== undefined)
        {
            if(ids.has(n.id)) {add('error', `id 重複：${n.id}`);}
            ids.add(n.id);
        }
        if(n.lab !== undefined && n.text !== undefined) {add('warn', 'lab 跟 text 只要寫一個');}
        if(typeof n.lab === 'string' && !local[n.lab]) {add('warn', `local.json 沒有 ${n.lab}`);}
        for(const [k, v] of Object.entries(n))
        {
            if(k === 'type' || k === 'id' || k === 'children') {continue;}
            if(!isRoot && EXT_KEYS.includes(k))
            {
                if(k === 'padding') {const x = spaceIssue(v, PADDING); x && add(x[0], `padding：${x[1]}`);}
                if(k === 'align' && !ALIGNS.includes(v)) {add('error', `align 只能是 ${ALIGNS.join('／')}`);}
                continue;
            }
            const spec = params[k];
            if(!spec && k === 'cover') {add('error', 'cover 只能寫在面板根節點'); continue;}
            if(!spec) {add('warn', `不認識的欄位 ${k}`); continue;}
            const x = paramIssue(spec, v, templates);
            if(Array.isArray(x)) {add(x[0], `${k}：${x[1]}`);}
            else if(x) {add('error', `${k}：${x}`);}
        }
        (n.children ?? []).forEach((c, i) => walk(c, where, [...p, i], ids, false));
    };

    for(const [id, n] of Object.entries(panels))
    {
        const ids = new Set();
        walk(n, `panels.${id}`, [], ids, true);
        const miss = (src.need[id] ?? []).filter(k => !ids.has(k));
        if(miss.length) {out.push({level:'error', where:`panels.${id}`, path:[], msg:`程式需要的 id 不見了：${miss.join('、')}`});}
        if(!src.uses[id]) {out.push({level:'warn', where:`panels.${id}`, path:[], msg:'沒有面板 class 用它（{ui:\'' + id + '\'}）'});}
        if(src.cover?.[id]) {out.push({level:'warn', where:`panels.${id}`, path:[], msg:`程式還寫了 cover（會被忽略，改寫在 ui.json）：${src.cover[id].join('、')}`});}
    }
    for(const [id, n] of Object.entries(templates))
    {
        walk(n, `templates.${id}`, [], new Set(), false);
    }
    for(const id of Object.keys(src.tpl ?? {})) {usedTpl.add(id);}
    for(const id of Object.keys(templates)) {if(!usedTpl.has(id)) {out.push({level:'warn', where:`templates.${id}`, path:[], msg:'沒有 list 用這個樣板'});}}
    for(const [id, files] of Object.entries(src.tpl ?? {})) {if(!templates[id]) {out.push({level:'error', where:files.join('、'), path:[], msg:`ui.json 沒有樣板 ${id}（tpl()）`});}}
    for(const [id, files] of Object.entries(src.uses)) {if(!panels[id]) {out.push({level:'error', where:files.join('、'), path:[], msg:`ui.json 沒有面板 ${id}`});}}
    return out;
}
