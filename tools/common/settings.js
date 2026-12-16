// 工具設定 tools/settings.json（不進 git）：只存跟內建值 DEF 不一樣的值，沒有的 key＝內建值；改了延遲寫檔、廣播 settings.json 讓其他分頁重讀
import * as FS from './fs.js';
import * as SH from './shell.js';
import {str, isObj} from './obj.js';

export const FILE = 'settings.json';
const DELAY = 500;

// 數字欄 ↑↓ 一次多少；xy 也是紙娃娃方向鍵移動、拖曳吸附的格子；欄位名 → 步進 key 照 STEP_OF
const STEP = {pct: 0.25, scale: 0.01, xy: 0.25, o: 0.05, a: 1};
export const STEP_OF = {pct: 'pct', scale: 'scale', x: 'xy', y: 'xy', ox: 'o', oy: 'o', a: 'a'};

// 紙娃娃自動拆圖的數字：pct＝存檔%、scale＝equip.scale／role 的 head.scale…；武器照分類各一組＝WEAPON 蓋上第三欄
const ARMOR = {helmet: {pct: 28, scale: 0.25, x: -1.75, y: -0.25}, armor: {pct: 20, scale: 0.25, x: 0.25, y: 26.5}, boots: {pct: 20, scale: 0.25, x: 1.5, y: 33}};
const OUTFIT = {hat: ARMOR.helmet, cloth: {pct: 20, scale: 0.25, x: -0.25, y: 28}, shoes: {pct: 20, scale: 0.25, x: 1.5, y: 33}};
// 畫布座標：前手在 body-man 的 wristF、後手在 wristB（遊戲同一組數字各掛各的手腕）
const HAND = {handF: {pct: 25, scale: 0.25, x: -12, y: 20}, handB: {pct: 25, scale: 0.25, x: 12, y: 19.5}};
const HEAD = {head: {pct: 18, scale: 0.25, x: -2, y: 4}, hair: {pct: 18, scale: 0.25, x: -1, y: 2}};
const WEAPON = {pct: 10, scale: 0.25, x: -13, y: 18, a: 0, ox: 0.5, oy: 0.85};
export const WCLS = [
    ['sword', '劍', {pct: 12, x: -6, y: 17, a: 60}],
    ['axe', '斧', {pct: 12, x: -6, y: 17, a: 60, ox: 0.3}],
    ['hammer', '錘', {x: -6, y: 17, a: 60}],
    ['dagger', '匕首', {x: 0, y: 16, a: 70, oy: 0.75}],
    ['staff', '法杖', {pct: 15, x: -6, y: 17, a: 60, oy: 0.7}],
    ['bow', '弓', {pct: 12, x: 5, y: 17, a: 60, ox: 0.7, oy: 0.5}],
    ['default', '預設', {}],
];

export const DEF = {
    step: STEP,
    auto: {
        ...ARMOR,
        ...HAND,
        ...OUTFIT,
        ...HEAD,
        weapon: Object.fromEntries(WCLS.map(([k, , o]) => [k, {...WEAPON, ...o}])),
        // 手持道具（CAT_EQUIP，如火把）：一組，預設拿在後手（畫布座標在 body-man 的 wristB 附近）
        tool: {...WEAPON, pct: 12, x: 18, y: 16.5, a: 60},
        // 女版：自動面板「套用：女」拆圖時整組用（存檔% 也是）；右鍵「新增女版」只拿 scale/x/y（PNG 跟存檔% 跟男版共用）
        f: structuredClone({...ARMOR, ...OUTFIT, ...HEAD}),
    },
    // 角色編輯器「由頭+髮產生」頭像：頭＋頭髮等比塞進 size×size 的 fill%（可以超過 100，超出裁掉）
    portrait: {size: 100, fill: 100},
    // 紙娃娃移除綠色（手動面板、自動拆圖共用）；semiA／semiV＝半透明的高飽和綠也算種子（a ≤ semiA、v ≥ semiV），semiA 0＝關掉
    // 紙娃娃手繪按住拖＝磁性套索（螢幕 px）：width＝游標拖過的軌跡左右多遠內找邊、freq＝路徑走多長釘一個錨點、contrast＝梯度低於它當沒邊
    mag: {width: 10, freq: 40, contrast: 10},
    // 紙娃娃分離：透明縫隙 ≤ gap px 的塊併成一層，合起來少於 min 像素的丟掉
    sep: {min: 10, gap: 0},
    green: {h1: 45, h2: 85, s1: 60, s2: 255, v1: 20, v2: 255, rgbThr: 40, grow: 3, seedS: 150, seedV: 150, semiA: 254, semiV: 100},
};

const S = {dir: null, over: {}, cur: structuredClone(DEF), timer: null, fns: []};

// 只認 DEF 有的 key，葉子不是數字就用內建值
const merge = (d, o) => isObj(d) ? Object.fromEntries(Object.entries(d).map(([k, v]) => [k, merge(v, o?.[k])])) : Number.isFinite(o) ? o : d;

function diff(d, c)
{
    if (!isObj(d)) return c === d || !Number.isFinite(c) ? undefined : c;
    const out = {};
    for (const k of Object.keys(d))
    {
        const v = diff(d[k], c?.[k]);
        if (v !== undefined) out[k] = v;
    }
    return Object.keys(out).length ? out : undefined;
}

export const ready = () => !!S.dir;
export const get = (sec) => structuredClone(S.cur[sec]);
export const over = () => structuredClone(S.over);
export const step = (f) => S.cur.step[STEP_OF[f] ?? f];

async function read(dir = S.dir)
{
    const fh = await FS.tryFile(dir, FILE);
    S.over = fh ? JSON.parse(await (await fh.getFile()).text()) : {};
    S.cur = merge(DEF, S.over);
    return !!fh;
}

// root：專案根目錄；回傳檔案原本在不在（不在＝第一次，呼叫端可以搬舊資料進來）；檔案壞了會 throw，也不會寫檔蓋掉它
export async function load(root)
{
    clearTimeout(S.timer);
    S.timer = S.dir = null;
    const dir = await root.getDirectoryHandle('tools', {create: true});
    const had = await read(dir);
    S.dir = dir;
    return had;
}

// 整段換掉（sec＝'step'／'auto'／'portrait'／'green'／'mag'／'sep'），跟內建值一樣的 key 不存；還沒 load 只改記憶體
export function set(sec, value)
{
    S.cur = {...S.cur, [sec]: merge(DEF[sec], value)};
    const o = diff(DEF, S.cur) ?? {};
    if (str(o) === str(S.over)) return;
    S.over = o;
    if (!S.dir) return;
    clearTimeout(S.timer);
    S.timer = setTimeout(flush, DELAY);
}

export async function flush()
{
    if (!S.timer) return;
    clearTimeout(S.timer);
    S.timer = null;
    await FS.writeFile(S.dir, FILE, JSON.stringify(S.over, null, 4) + '\n');
    SH.notifySaved(FILE);
}

// 別的分頁寫了檔：重讀再通知
export const onChange = (fn) => S.fns.push(fn);
SH.onSaved(async (file) => {
    if (file !== FILE || !S.dir) return;
    await read();
    for (const fn of S.fns) fn();
});

// 有 data-step 的數字欄照設定換 step（data-step 填欄位名或步進 key）
export function applySteps(root = document)
{
    for (const inp of root.querySelectorAll('input[data-step]')) inp.step = step(inp.dataset.step);
}
