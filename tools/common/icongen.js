// 「生成…」：拿一張圖（單張／sheet 格子／atlas frame）轉角度、裁透明邊、縮進 size×size，存成來源同資料夾的 <名>-icon.png
// 角度／尺寸／佔比記在 localStorage（只記改過的，清空＝回預設 ICON_DEF）；PNG 按「存」就寫，欄位交給呼叫端（進草稿）
import {h, ask, status, showWarn} from './dom.js';
import * as IC from './icons.js';
import * as FS from './fs.js';
import * as SH from './shell.js';
import {iconOf, ICON_DEF} from './iconof.js';
import {newCanvas, toPng} from '../paperdoll/pixels.js';

const KEY = 'tools.icongen';
const LIM = {a: [-360, 360], size: [8, 1024], fill: [1, 400]};
const LABEL = {a: '角度', size: '尺寸', fill: '佔比%'};

const isPic = (v) => ['image', 'sheet', 'atlas'].includes(IC.resolve(v).kind);

// 目前的 icon 當來源：<X>-icon 而 X 也是圖＝拿 X（不然會轉已經轉過的圖）
export function baseOf(v)
{
    const b = v?.endsWith('-icon') && v.slice(0, -5);
    if (b && IC.resolve(b).kind === 'image') return b;
    return isPic(v) ? v : null;
}

// 第一個是圖的；都不是回傳 null
export const pickSrc = (...vs) => vs.find(isPic) ?? null;

export const nameOf = (v) => {const r = IC.resolve(v); return r.frame === undefined ? `${r.key}-icon` : `${r.key}-${r.frame}-icon`;};
const dirOf = (v) => IC.pathOf(IC.resolve(v).key)?.split('/').slice(0, -1).join('/') ?? null;

function load()
{
    let v = null;
    try {v = JSON.parse(localStorage.getItem(KEY));}
    catch {}
    const o = {};
    for (const k of Object.keys(LIM)) if (Number.isFinite(v?.[k])) o[k] = v[k];
    return o;
}

const save = (o) => {try {localStorage.setItem(KEY, JSON.stringify(o));} catch {}};

async function srcCanvas(v)
{
    const fr = await IC.frameOf(v);
    if (!fr) return null;
    const c = newCanvas(fr.f.w, fr.f.h);
    c.getContext('2d').drawImage(fr.img, fr.f.x, fr.f.y, fr.f.w, fr.f.h, 0, 0, fr.f.w, fr.f.h);
    return c;
}

let dlg = null;

// assets：public/assets 的 handle；src：預設來源（null＝沒有，要按換來源）；存好回傳新 key，取消回傳 null
export function genIcon(assets, src)
{
    dlg?.remove();
    const set = load();
    const num = (k) => {const v = set[k]; return v === undefined ? ICON_DEF[k] : v;};
    const opts = () => ({a: num('a'), size: num('size'), fill: num('fill')});
    let cv = null, out = null, cur = src, seq = 0;

    const srcBox = h('span', {class: 'iconField'});
    const pv = h('canvas', {style: 'max-width: 256px; max-height: 256px; background: repeating-conic-gradient(#444 0 25%, #333 0 50%) 0 0 / 16px 16px; border: 1px solid #555'});
    const info = h('span', {class: 'dim'});
    const where = h('span', {class: 'dim'});
    const name = h('input', {size: 24, dataset: {k: 'genName'}});
    const btnSave = h('button', {type: 'button', disabled: true, dataset: {k: 'genSave'}, onclick: () => commit()}, '存');
    const fields = Object.keys(LIM).map(k => h('label', null, LABEL[k], ' ', h('input', {type: 'number', class: 'num', dataset: {k: `gen.${k}`},
        value: set[k] ?? '', placeholder: ICON_DEF[k], oninput: e => {
            const n = parseFloat(e.target.value), [lo, hi] = LIM[k];
            if (e.target.value === '' || !Number.isFinite(n) || n < lo || n > hi) delete set[k];
            else set[k] = n;
            save(set);
            draw();
        }})));

    const draw = () => {
        out = cv && iconOf(cv, opts());
        const s = num('size');
        pv.width = pv.height = s;
        pv.getContext('2d').clearRect(0, 0, s, s);
        if (out) pv.getContext('2d').drawImage(out, 0, 0);
        info.textContent = !cur ? '沒有來源圖，按「換來源…」挑一張' : !cv ? `載不到「${cur}」` : out ? `${s}×${s}，來源 ${cv.width}×${cv.height}` : '來源沒有不透明的像素';
        btnSave.disabled = !out;
    };
    const setSrc = async (v) => {
        const my = ++seq;
        cur = v && isPic(v) ? v : null;
        srcBox.replaceChildren(IC.iconEl(cur, 32), h('span', null, cur ?? '（沒有）'),
            h('button', {type: 'button', dataset: {k: 'genPick'}, onclick: async () => {const p = await IC.pickIcon(cur); if (p) setSrc(p);}}, '換來源…'));
        let c = null;
        try {c = cur && await srcCanvas(cur);}
        catch (e) {showWarn(`讀不到來源圖「${cur}」：${e.message}`);}
        if (my !== seq) return;
        cv = c;
        if (cur) {name.value = nameOf(cur); where.textContent = `存到 ${dirOf(cur)}/`;}
        else where.textContent = '';
        draw();
    };

    // 撞到別的資料夾的 key 擋；同資料夾已經有這個檔問覆蓋
    const commit = async () => {
        const n = name.value.trim(), d = cur && dirOf(cur);
        if (!out || !d) return;
        if (!/^[\p{L}\p{N}_\-.]+$/u.test(n)) return showWarn(`檔名「${n}」不能用（只能有字母、數字、_ - .）`);
        const p = IC.pathOf(n);
        if (p && p !== `${d}/${n}.png`) return showWarn(`${p} 已經有了（texture key 不能撞名），換個檔名`);
        let dir;
        try {dir = await FS.resolveDir(assets, d);}
        catch {return showWarn(`找不到資料夾 ${d}`);}
        if (await FS.tryFile(dir, `${n}.png`) && await ask('覆蓋圖片', `${d}/${n}.png 已經有了，要覆蓋嗎？`, [['ok', '覆蓋'], ['', '取消']]) !== 'ok') return;
        await FS.writeFile(dir, `${n}.png`, await toPng(out));
        // 清單重讀完才關：呼叫端填欄位時縮圖才畫得出來
        try
        {
            const r = await (await fetch('/__tools/textures', {method: 'POST'})).json();
            if (r.ok) {SH.notifySaved('textures.json'); await IC.reloadList();}
            else showWarn(`圖片清單沒更新：${r.errors.join('；')}`);
        }
        catch (e) {showWarn(`圖片清單沒更新：${e.message}`);}
        status(`已存 ${d}/${n}.png`);
        dlg.close(n);
    };

    dlg = document.body.appendChild(h('dialog', {id: 'dlgGenIcon', style: 'min-width: 360px'},
        h('div', {style: 'font-weight: bold; margin-bottom: 8px'}, '生成 icon'),
        h('div', {style: 'display: flex; flex-direction: column; gap: 8px'},
            h('div', null, '來源 ', srcBox),
            h('div', {style: 'display: flex; gap: 10px; flex-wrap: wrap'}, fields),
            h('div', {style: 'display: flex; gap: 10px; align-items: flex-end'}, pv, info),
            h('div', null, where, name, '.png')),
        h('div', {style: 'display: flex; justify-content: flex-end; gap: 6px; margin-top: 10px'},
            btnSave, h('button', {type: 'button', onclick: () => dlg.close()}, '取消'))));
    dlg.returnValue = '';
    setSrc(src);
    dlg.showModal();
    const d = dlg;
    return new Promise(res => d.addEventListener('close', () => {res(d.returnValue || null); d.remove();}, {once: true}));
}
