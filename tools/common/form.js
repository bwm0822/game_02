// 表單共用：依欄位定義（{type, label, options, names, ...}）畫輸入框、原始 JSON 框、可收合的框
import {h} from './dom.js';
import {isObj, parseNum} from './obj.js';
import * as IC from './icons.js';
import * as JE from './jsonedit.js';
import * as H from './hist.js';
import * as ST from './settings.js';

// 數字欄：↑↓／上下三角形照設定的步進跳（f＝欄位名，沒設定的 int 跳 1、num 'any'；step 有給就用它），空的先從灰字起跳；同一格連按併成一步 undo（hist.js）
export function numInput(k, f, type, val, ph, put, step)
{
    const arrow = (el) => {
        H.arrow(k);
        if (el.value === '' && Number.isFinite(parseFloat(el.placeholder))) el.value = el.placeholder;
    };
    return h('input', {type: 'number', class: 'num', step: step ?? ST.step(f) ?? (type === 'int' ? 1 : 'any'), dataset: {k}, value: val ?? '', placeholder: ph ?? '',
        onkeydown: e => {if (e.key === 'ArrowUp' || e.key === 'ArrowDown') arrow(e.target);},
        onmousedown: e => {if (e.offsetX > e.target.clientWidth - 20) arrow(e.target);},
        onkeyup: H.clear, onmouseup: H.clear,
        onchange: e => put(parseNum(e.target.value))});
}

// put(v)：v 是 undefined 表示清空；k 是 data-k（重繪後還原焦點、combo 的 datalist 用最後一段）
export function fieldInput(def, val, put, k)
{
    const data = {k};
    switch (def.type)
    {
        case 'textarea':
            return h('textarea', {rows: 2, dataset: data, value: val ?? '', onchange: e => put(e.target.value || undefined)});
        case 'bool':
            return h('input', {type: 'checkbox', dataset: data, checked: !!val, onchange: e => put(e.target.checked || undefined)});
        case 'enum':
        {
            const opts = def.options.includes(val ?? '') ? def.options : [...def.options, val];
            return h('select', {dataset: data, onchange: e => put(e.target.value || undefined)},
                opts.map(o => h('option', {value: o, selected: o === (val ?? '')}, def.names?.[o] ? `${def.names[o]}${o ? `　${o}` : ''}` : o || '—')));
        }
        case 'int': case 'num':
            return numInput(k, k.split('.').at(-1), def.type, val, '', put);
        // 一排數字（def.keys，如 x／y／a），存成物件：只寫有填的 key，全清空或按刪除＝刪掉整個；def.hint 是空格的灰字
        // def.arr＝存成陣列（照 keys 順序，如 [u, v]）：每格都要有值，空的補 hint（沒 hint＝0）；def.step＝↑↓ 步進
        case 'nums':
        {
            const o = def.arr ? (Array.isArray(val) ? Object.fromEntries(def.keys.map((c, i) => [c, val[i]])) : {}) : isObj(val) ? val : {};
            const set = (c) => (v) => {
                const n = {...o, [c]: v};
                if (n[c] === undefined) delete n[c];
                if (!Object.keys(n).length) return put(undefined);
                put(def.arr ? def.keys.map(c => n[c] ?? def.hint?.[c] ?? 0) : n);
            };
            const one = (c) => def.types?.[c] ? fieldInput({type: def.types[c]}, o[c], set(c), `${k}.${c}`)
                : h('label', null, c, numInput(`${k}.${c}`, c, 'num', o[c], def.hint?.[c], set(c), def.step));
            return h('span', {class: 'nums'}, def.keys.map(one),
                val !== undefined && h('button', {type: 'button', dataset: {del: k}, onclick: () => put(undefined)}, '刪除'));
        }
        case 'tags':
            return h('input', {dataset: {...data, combo: `dl-${k.split('.').at(-1)}`, tags: ''}, value: (val ?? []).join(', '),
                onchange: e => {const a = e.target.value.split(',').map(s => s.trim()).filter(Boolean); put(a.length ? a : undefined);}});
        case 'color':
        {
            const hex = typeof val === 'number' ? `#${val.toString(16).padStart(6, '0')}` : '#ffffff';
            return h('span', {class: 'iconField'},
                h('input', {type: 'color', dataset: data, value: hex, onchange: e => put(parseInt(e.target.value.slice(1), 16))}),
                h('span', {class: 'dim'}, val === undefined ? '（未設定）' : `${val}（0x${hex.slice(1)}）`),
                val !== undefined && h('button', {type: 'button', onclick: () => put(undefined)}, '清除'));
        }
        case 'icon': case 'sprite':
            return h('span', {class: 'iconField'},
                IC.iconEl(val, 32),
                h('input', {dataset: data, value: val ?? '', onchange: e => put(e.target.value.trim() || undefined)}),
                h('button', {type: 'button', onclick: async () => {const v = await IC.pickIcon(val); if (v !== null) put(v || undefined);}}, '選圖…'),
                // def.gen()：呼叫端給的「生成…」，回傳新 key 或 null（icongen.js）
                typeof def.gen === 'function' && h('button', {type: 'button', dataset: {k: `${k}.#gen`}, title: '拿一張圖轉角度、縮成 icon，存成 <名>-icon.png',
                    onclick: async () => {const v = await def.gen(); if (v) put(v);}}, '生成…'));
        case 'itemref':
            return h('input', {dataset: {...data, combo: 'dl-items'}, value: val ?? '', onchange: e => put(e.target.value.trim() || undefined)});
        case 'list':
            return h('input', {dataset: {...data, combo: `dl-${k.split('.').at(-1)}`}, value: val ?? '', onchange: e => put(e.target.value.trim() || undefined)});
        default:
            return h('input', {dataset: data, value: val ?? '', onchange: e => put(e.target.value || undefined)});
    }
}

export function createForm({S, render, commit})
{
    S.json ??= false;   // 整筆 JSON 模式：記在頁面，換一筆保持
    const FULL = '#full';

    const modeBtn = () => h('button', {type: 'button', class: S.json ? 'on' : '', title: '切換表單／整筆 JSON',
        onclick: () => {S.json = !S.json; render();}}, S.json ? '表單' : 'JSON');

    // 整筆物件（不含 id）；不是物件也當成錯，留草稿
    function fullJson(id)
    {
        return JE.jsonEdit({k: FULL, text: S.drafts[FULL]?.text ?? JSON.stringify(S.data[id], null, 2), placeholder: '{ }', maxRows: 200,
            onApply: v => {
                if (!isObj(v)) {S.drafts[FULL] = {text: JSON.stringify(v, null, 2), msg: '整筆要是物件 { }'}; return render();}
                delete S.drafts[FULL];
                commit(() => {S.data[id] = v;});
            },
            onDraft: (t, msg) => {S.drafts[FULL] = {text: t, msg};}});
    }

    const fullDraft = () => S.drafts[FULL] && `整筆 JSON 有錯還沒套用（${S.drafts[FULL].msg}）`;

    // obj 裡 isKnown 以外的 key 用 JSON 框編輯；有錯沒套用的原文留在 S.drafts
    function rawArea(obj, isKnown, put, k)
    {
        const raw = Object.fromEntries(Object.entries(obj).filter(([key]) => !isKnown(key)));
        const text = Object.keys(raw).length ? JSON.stringify(raw, null, 2) : '';
        return JE.jsonEdit({k, text: S.drafts[k]?.text ?? text, placeholder: '{ }',
            onApply: v => {delete S.drafts[k]; put(v);},
            onDraft: (t, msg) => {S.drafts[k] = {text: t, msg};}});
    }

    // 這筆第一次畫到時看內容決定（array 或超過一個 key 收起來），之後記住，免得改了內容框自己收起來
    const isOpen = (key, v) => S.open[key] ??= !(Array.isArray(v) || (isObj(v) && Object.keys(v).length > 1));

    // 點標題列（按鈕以外）開關；fold=false 表示沒有內容可收
    function boxBar(key, open, fold, ...kids)
    {
        return h('div', {class: 'bar' + (fold ? ' fold' : ''), onclick: fold && (e => {if (!e.target.closest('button')) {S.open[key] = !open; render();}})},
            fold && h('span', {class: 'arrow'}, open ? '▼' : '▶'), ...kids);
    }

    // 「加欄位」叫出來、還空著的列：輸入框後面多「刪除」收回去（只動 S.extra，不寫檔、不進 undo）；key 跟 S.extra 裡的一樣
    // del：有值時也給「刪除」（呼叫 del 刪值）
    function withDrop(inp, id, key, val, del)
    {
        const btn = val !== undefined ? del && h('button', {type: 'button', dataset: {del: key}, onclick: del}, '刪除')
                  : S.extra[id]?.has(key) && h('button', {type: 'button', dataset: {drop: key}, onclick: () => {S.extra[id].delete(key); render();}}, '刪除');
        if (!btn) return inp;
        if (inp.classList.contains('nums')) {inp.append(btn); return inp;}
        return h('span', {class: 'withDrop'}, inp, btn);
    }

    return {rawArea, isOpen, boxBar, modeBtn, fullJson, fullDraft, withDrop};
}
