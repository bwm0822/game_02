// 能力＋能力樹：左欄樹清單、中間樹畫布（照遊戲 uiability.js 的畫法）、右欄技能表單
// 同時編 ability.json（技能＋前置 refs）、ab_tree.json（{樹:[{id,x,y}]}）、local.json（樹名 <樹>.lab）、role.json（技能改名／刪除時的 abilities）：
// undo 一起記，存檔各自比對外部修改、三方合併
import * as FS from '../common/fs.js';
import * as SH from '../common/shell.js';
import '../common/splitter.js';
import '../common/combo.js';
import {$, h, ul, ask, status, showWarn} from '../common/dom.js';
import {str, setAt, replaceRaw, merge3, isObj} from '../common/obj.js';
import {fieldInput, numInput, createForm} from '../common/form.js';
import {renderDatalists} from '../common/views.js';
import {ID_RE, scanRefsIn} from '../common/doc.js';
import * as H from '../common/hist.js';
import * as ST from '../common/settings.js';
import * as IC from '../common/icons.js';
import * as SC from './schema.js';

const FILES = ['ability.json', 'ab_tree.json', 'local.json', 'role.json'];
// 遊戲一格 50px、邊界留白 5px，這裡等比放大
const CELL = 64, M = 8;

const S = {
    assets: null,               // {dir: public/assets, json, root: 專案根目錄（測試直接給 public/assets 時是 null）}
    doc: Object.fromEntries(FILES.map(f => [f, {data: {}, saved: {}, diskText: null}])),
    hist: [], hi: -1,
    tree: null, sel: null, search: '',
    link: null,                 // 畫布上選中的連線 {child, ref}，Del 刪掉
    extra: {},                  // id → Set：「加欄位」叫出來、還沒填值的欄位
    drafts: {}, open: {}, formOf: null,
    anims: {}, fx: [], particles: [],
};
const F = createForm({S, render});

const abs = () => S.doc['ability.json'].data;
const trees = () => S.doc['ab_tree.json'].data;
const locals = () => S.doc['local.json'].data;
const roles = () => S.doc['role.json'].data;
const treeOf = (id) => Object.keys(trees()).find(t => trees()[t].some(n => n.id === id));
// 左欄的「未分類」（不在任何一棵樹上），選它時 S.tree 是這個值；# 不是合法 id，不會跟樹撞名
const UNCAT = '#uncat';
const isTree = (t) => !!trees()[t];
const treeLab = (t) => locals()[t]?.lab;
const dirtyOf = (f) => str(S.doc[f].data) !== str(S.doc[f].saved);
const isDirty = () => FILES.some(dirtyOf);
const dirtyAb = (id) => str(abs()[id]) !== str(S.doc['ability.json'].saved[id]);

// ---------- 歷史 ----------
const snap = () => FILES.map(f => str(S.doc[f].data));
const pos = () => ({tree: S.tree, sel: S.sel});

function resetHist()
{
    S.hist = [{data: snap(), before: pos(), after: pos()}];
    S.hi = 0;
}

function commit(fn)
{
    const before = pos(), prev = str(snap());
    fn();
    const now = snap();
    if (str(now) !== prev)
    {
        if (H.take() && S.hi === S.hist.length - 1 && S.hi > 0) S.hist[S.hi] = {...S.hist[S.hi], data: now, after: pos()};
        else
        {
            S.hist.length = S.hi + 1;
            S.hist.push({data: now, before, after: pos()});
            if (S.hist.length > 300) S.hist.shift();
            S.hi = S.hist.length - 1;
        }
    }
    render();
}

function restore(i, at)
{
    H.brk();
    S.hi = i;
    FILES.forEach((f, k) => {S.doc[f].data = JSON.parse(S.hist[i].data[k]);});
    Object.assign(S, at);
    render();
}
const undo = () => S.hi > 0 && restore(S.hi - 1, S.hist[S.hi].before);
const redo = () => S.hi < S.hist.length - 1 && restore(S.hi + 1, S.hist[S.hi + 1].after);

const set = (id, path, value) => commit(() => setAt(abs()[id], path, value));

// ---------- 讀寫 ----------
// 殼給專案根目錄；無頭測試可以直接給 public/assets
async function setAssets(dir)
{
    let assets = dir, root = null;
    if (!await FS.tryDir(dir, 'json')) {assets = await FS.tryDir(await FS.tryDir(dir, 'public') ?? dir, 'assets'); root = dir;}
    const json = await FS.tryDir(assets, 'json');
    if (!json) throw new Error(`「${dir.name}」裡沒有 public/assets/json`);
    for (const f of FILES) if (!await FS.tryFile(json, f)) throw new Error(`「${dir.name}」裡沒有 public/assets/json/${f}`);
    S.assets = {dir: assets, json, root};
    await reload();
}

async function load(file)
{
    const text = await FS.readText(S.assets.json, file);
    Object.assign(S.doc[file], {diskText: text, saved: JSON.parse(text), data: JSON.parse(text)});
}

async function reload()
{
    for (const f of FILES) await load(f);
    S.extra = {};
    S.drafts = {};
    resetHist();
    if (!isTree(S.tree) && S.tree !== UNCAT) S.tree = Object.keys(trees())[0] ?? UNCAT;
    if (!abs()[S.sel]) S.sel = null;
    if (abs()[S.goto]) {S.sel = S.goto; S.tree = treeOf(S.goto) ?? S.tree;}
    S.goto = null;
    status(`讀入 ${Object.keys(abs()).length} 個技能、${Object.keys(trees()).length} 棵樹`);
    render();
}

async function save()
{
    if (!S.assets) return showWarn('先在上方選擇專案資料夾');
    const ids = Object.keys(abs()).filter(dirtyAb);
    commit(() => ids.forEach(id => SC.cleanTravel(abs()[id])));
    const warns = [...Object.entries(S.drafts).map(([k, d]) => `${S.sel}：JSON 有錯還沒套用（${k}）${d.msg}`), ...validateAll()];
    if (warns.length)
    {
        const r = await ask(`有 ${warns.length} 個問題`, ul(warns), [['save', '仍然存檔'], ['cancel', '取消']]);
        if (r !== 'save') return status('取消存檔');
    }
    const done = [];
    for (const file of FILES)
    {
        const d = S.doc[file];
        if (!dirtyOf(file)) continue;
        const disk = await FS.readText(S.assets.json, file);
        if (disk !== d.diskText)
        {
            const m = merge3(JSON.parse(d.diskText), d.data, JSON.parse(disk));
            const r = await ask(`${file} 在讀進來之後被改過了`, [
                m.external.length && h('div', null, `外部改了：${m.external.join('、')}`),
                m.conflict.length && h('div', {class: 'warn'}, `兩邊都改了（合併時以這裡的為準）：${m.conflict.join('、')}`),
            ], [['merge', '合併後存檔'], ['overwrite', '直接覆蓋'], ['cancel', '取消']]);
            if (r !== 'merge' && r !== 'overwrite') {status('取消存檔'); render(); return;}
            if (r === 'merge') commit(() => {d.data = m.data;});
        }
        const text = JSON.stringify(d.data, null, 2);
        await FS.writeFile(S.assets.json, file, new Blob([text]));
        d.diskText = text;
        d.saved = JSON.parse(text);
        SH.notifySaved(file);
        done.push(file);
    }
    status(done.length ? `已存 ${done.join('、')}　${new Date().toLocaleTimeString()}` : '沒有修改');
    render();
}

// 別的分頁存了檔：沒改過就重讀（undo 紀錄從現在重算），改過就只提示（存檔時會合併）
const keysOf = (f) => fetch(`/assets/json/${f}`, {cache: 'no-store'}).then(r => r.json()).then(Object.keys).catch(() => []);
const loadFx = () => keysOf('fx.json');
const loadParticles = () => keysOf('particle.json');
const loadAnims = () => fetch('/assets/json/anim.json', {cache: 'no-store'}).then(r => r.json()).catch(() => ({}));

async function onSaved(file)
{
    if (file === 'fx.json') {S.fx = await loadFx(); return render();}
    if (file === 'anim.json') {S.anims = await loadAnims(); return render();}
    if (file === 'particle.json') {S.particles = await loadParticles(); return render();}
    if (!FILES.includes(file) || !S.assets) return;
    if (dirtyOf(file)) return showWarn(`${file} 在別的分頁存過了，存檔時會合併`);
    await load(file);
    resetHist();
    render();
    status(`${file} 在別的分頁存過了，已重讀`);
}

// ---------- 檢查 ----------
function checkVal(def, v, where, out)
{
    if (v === undefined) return;
    if (def.type === 'int' || def.type === 'num')
    {
        if (typeof v !== 'number') out.push(`${where} 不是數字：${str(v)}`);
        else if (def.type === 'int' && !Number.isInteger(v)) out.push(`${where} 應該是整數：${v}`);
    }
    else if (def.type === 'enum' && !def.options.includes(v)) out.push(`${where} 不認識的值：${v}`);
    else if (def.type === 'bool' && typeof v !== 'boolean') out.push(`${where} 應該是 true/false：${str(v)}`);
}

function validate(id)
{
    const ab = abs()[id], out = [];
    if (!ab.lab) out.push('沒有名稱 lab');
    const e = IC.check(ab.icon);
    if (e) out.push(`icon：${e}`);
    for (const [k, v] of Object.entries(ab))
    {
        const def = SC.FIELDS[k];
        if (!def || k === 'icon') continue;
        if (def.type !== 'cards') {checkVal(def, v, k, out); continue;}
        if (!Array.isArray(v)) {out.push(`${k} 應該是陣列`); continue;}
        v.forEach((x, i) => {for (const [f, d] of Object.entries(SC.CARDS[k].fields)) checkVal(d, x?.[f], `${k}[${i}].${f}`, out);});
    }
    out.push(...desWarns(ab));
    out.push(...fxWarns(ab));
    if (ab.zoneFx !== undefined && S.fx.length && !S.fx.includes(ab.zoneFx)) out.push(`區域特效 zoneFx 在 fx.json 沒有：${ab.zoneFx}（到特效分頁建立）`);
    for (const st of ['cast', 'travel', 'meteor', 'nova', 'fx'])
    {
        const p = ab[st]?.particle;
        if (p !== undefined && S.particles.length && !S.particles.includes(p)) out.push(`${st}.particle 在 particle.json 沒有：${p}（到粒子分頁建立）`);
    }
    const t = treeOf(id);
    if (ab.refs !== undefined && !Array.isArray(ab.refs)) out.push('refs 應該是陣列');
    else for (const [i, r] of (ab.refs ?? []).entries())
    {
        if (ab.refs.indexOf(r) !== i) out.push(`前置重複：${r}`);
        else if (!abs()[r]) out.push(`前置指到不存在的技能：${r}`);
        else if (t && treeOf(r) !== t) out.push(`前置 ${r} 在別棵樹（${treeOf(r) ?? '不在樹上'}）`);
        else if (t && !linkOk(t, r, id)) out.push(`前置 ${r} 沒有在上面，遊戲的連線會畫歪`);
    }
    if (inCycle(id)) out.push('前置繞成一圈，永遠解不開');
    if (!t && !ab.windup) out.push('不在任何一棵樹上');      // 敵人的重招本來就不上樹
    return out;
}

// 特效框：cast／travel／fx 要是物件、travel.type 認得（不認得遊戲直接不命中）、自訂 icon 存在
function fxWarns(ab)
{
    const out = [];
    for (const [k, def] of Object.entries(SC.FX))
    {
        const v = ab[k];
        if (v === undefined || def.type === 'list') continue;
        if (!isObj(v)) {out.push(`${k} 應該是物件 { }`); continue;}
        for (const f of ['img', 'glow']) if (typeof v[f] === 'string' && v[f]) {const e = IC.check(v[f]); if (e) out.push(`${k}.${f}：${e}`);}
        if (def.type !== 'travel')
        {
            for (const [f, d] of Object.entries(def.fields)) checkVal(d, v[f], `${k}.${f}`, out);
            continue;
        }
        if (!SC.TRAVEL_TYPES.includes(v.type)) out.push(`travel.type 不認識：${v.type ?? '（沒寫）'}（遊戲不會命中）`);
        for (const f of SC.travelFields(v)) checkVal(SC.TRAVEL_FIELDS[f], v[f], `travel.${f}`, out);
        if (v.scale !== undefined && SC.travelFields(v).includes('scale') && !(Array.isArray(v.scale) && v.scale.length === 2 && v.scale.every(n => typeof n === 'number')))
            out.push(`travel.scale 應該是 [最小, 最大]：${str(v.scale)}`);
    }
    if (isObj(ab.meteor) && ab.travel?.type !== 'fall') out.push('meteor 只有 travel.type 是 fall（從天落下）才有用');
    if (isObj(ab.nova) && (ab.scope !== 'group' || ab.travel)) out.push('nova 只有範圍是 group（群體）、沒有 travel 才有用');
    return out;
}

// ---------- 說明的 token（同遊戲 utility.js 的 fmt_Des） ----------
const TOKEN_RE = /{#([a-zA-Z]+)(\d*)}/g;
const HIT_TOKENS = ['fmt', 'formula', 'elm'];
// 沒有 hits 的技能把自己當第 0 筆
const hitOf = (ab, i) => Array.isArray(ab.hits) ? ab.hits[i] : i === 0 ? ab : undefined;
const whOf = (ab) => [ab.w ?? ab.zoneW, ab.h ?? ab.zoneH];
const lab = (k) => locals()[k]?.lab ?? k;

function tokenError(ab, key, idx)
{
    const tok = `{#${key}${idx}}`;
    if (HIT_TOKENS.includes(key))
        return hitOf(ab, idx === '' ? 0 : +idx) ? '' : `說明的 ${tok} 超出 hits 筆數（${Array.isArray(ab.hits) ? ab.hits.length : 1}）`;
    if (key === 'wh') return whOf(ab).includes(undefined) ? `說明的 ${tok} 沒有 w/h（或 zoneW/zoneH）` : '';
    if (idx !== '') return `說明的 ${tok}：只有 fmt／formula／elm 能帶索引`;
    return ab[key] ? '' : `說明的 ${tok}：技能沒有 ${key} 欄位（遊戲會顯示空白）`;
}

const desWarns = (ab) => typeof ab.des === 'string' ? [...ab.des.matchAll(TOKEN_RE)].map(m => tokenError(ab, m[1], m[2])).filter(Boolean) : [];

// 遊戲裡 {#fmt} 是用施放者屬性算出來的數字，這裡拿不到屬性，顯示成公式
function tokenEl(ab, key, idx)
{
    const err = tokenError(ab, key, idx);
    if (err) return h('span', {class: 'tokbad', title: err}, `{#${key}${idx}}`);
    const chip = (text) => h('span', {class: 'chip'}, text);
    if (HIT_TOKENS.includes(key))
    {
        const hit = hitOf(ab, idx === '' ? 0 : +idx), {pow = 1, flat = 0} = hit;
        const src = lab(hit.src ?? (ab.tag === 'heal' ? 'int' : 'atk'));
        const parts = [flat ? `${flat}+` : '', pow !== 1 ? `${pow}×` : '', src].join('');
        if (key === 'fmt') return chip(parts);
        if (key === 'elm') return h('b', null, lab(hit.elm ?? 'phy'));
        return ['\n', chip(`${lab(hit.elm ?? 'phy')} ${parts}`)];
    }
    if (key === 'wh') return h('b', null, whOf(ab).join('×'));
    return h('b', null, typeof ab[key] === 'string' ? lab(ab[key]) : String(ab[key]));
}

function desPreview(ab)
{
    const des = typeof ab.des === 'string' ? ab.des : '', out = [];
    let last = 0;
    for (const m of des.matchAll(TOKEN_RE))
    {
        out.push(des.slice(last, m.index), tokenEl(ab, m[1], m[2]));
        last = m.index + m[0].length;
    }
    out.push(des.slice(last));
    return h('div', {class: 'despv'}, out);
}

const nodeOf = (t, id) => trees()[t]?.find(n => n.id === id);
// 遊戲的連線只會從父往下畫，父要在子的上面（y 比較小）
function linkOk(t, parent, child)
{
    const p = nodeOf(t, parent), c = nodeOf(t, child);
    return !p || !c || p.y < c.y;
}

function inCycle(id)
{
    const seen = new Set(), stack = [...(abs()[id].refs ?? [])];
    while (stack.length)
    {
        const r = stack.pop();
        if (r === id) return true;
        if (seen.has(r)) continue;
        seen.add(r);
        const refs = abs()[r]?.refs;
        if (Array.isArray(refs)) stack.push(...refs);
    }
    return false;
}

function validateTree(t)
{
    const out = [], seen = {};
    if (!treeLab(t)) out.push(`沒有名稱（local.json 的 ${t}.lab）`);
    for (const n of trees()[t])
    {
        if (!abs()[n.id]) out.push(`${n.id} 不在 ability.json`);
        if (!Number.isInteger(n.x) || !Number.isInteger(n.y) || n.x < 0 || n.y < 0) out.push(`${n.id} 座標不是非負整數：${n.x},${n.y}`);
        const at = `${n.x},${n.y}`;
        if (seen[at]) out.push(`${seen[at]}、${n.id} 疊在同一格 ${at}`);
        seen[at] ??= n.id;
        const others = Object.keys(trees()).filter(o => o !== t && trees()[o].some(m => m.id === n.id));
        if (others.length) out.push(`${n.id} 也在 ${others.join('、')}`);
    }
    return out;
}

const validateAll = () => [
    ...Object.keys(trees()).flatMap(t => validateTree(t).map(w => `樹 ${t}：${w}`)),
    ...Object.keys(abs()).flatMap(id => validate(id).map(w => `${id}：${w}`)),
];

// ---------- 選取 ----------
// 未分類的技能沒有被選的樹時，畫布照舊顯示原本那棵樹，才能從左欄右鍵拖到畫布的空格
function select(id)
{
    S.sel = id;
    S.tree = treeOf(id) ?? S.tree;
    S.link = null;
    render();
}

function selectTree(t)
{
    S.tree = t;
    S.link = null;
    if ((treeOf(S.sel) ?? UNCAT) !== t) S.sel = null;
    render();
}

// ---------- 樹的編輯 ----------
function moveNode(id, x, y)
{
    const nodes = trees()[S.tree], n = nodes.find(m => m.id === id), hit = nodes.find(m => m !== n && m.x === x && m.y === y);
    if (hit) {showWarn(`${x},${y} 已經有 ${hit.id}`); return render();}
    if (n.x === x && n.y === y) return render();
    commit(() => {n.x = x; n.y = y; S.sel = id; S.link = null;});
}

function addRef(child, parent)
{
    const a = abs()[child];
    if (!a || child === parent) return render();
    if (Array.isArray(a.refs) && a.refs.includes(parent)) {showWarn(`${parent} 已經是 ${child} 的前置`); return render();}
    commit(() => {
        if (Array.isArray(a.refs)) a.refs.push(parent);
        else a.refs = [parent];
        S.sel = child;
        S.link = {child, ref: parent};
    });
}

function removeRef(child, parent)
{
    const a = abs()[child];
    if (!Array.isArray(a?.refs) || !a.refs.includes(parent)) return;
    commit(() => {
        a.refs = a.refs.filter(r => r !== parent);
        if (!a.refs.length) delete a.refs;
        S.link = null;
    });
}

// ---------- 右鍵選單 ----------
const closeMenu = () => document.querySelector('.ctxmenu')?.remove();
addEventListener('pointerdown', (e) => {if (!e.target.closest?.('.ctxmenu')) closeMenu();});

// items: [[文字, fn, disabled]]，'-' 是分隔線
function menu(e, items)
{
    e.preventDefault();
    e.stopPropagation();
    closeMenu();
    document.body.append(h('div', {class: 'ctxmenu', style: `left:${e.clientX}px;top:${e.clientY}px`},
        items.filter(Boolean).map(([label, fn, disabled]) => label === '-' ? h('hr') :
            h('button', {type: 'button', disabled, onclick: () => {closeMenu(); fn();}}, label))));
}

// ---------- 技能：新增／複製／放上樹／改名／刪除 ----------
// 改名／刪除時這三個檔由工具一起改，掃外部引用時跳過
const OWN = ['json/ability.json', 'json/ab_tree.json', 'json/role.json'];
const renameKey = (obj, from, to) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k === from ? to : k, v]));
const isFree = (t, x, y) => !trees()[t].some(n => n.x === x && n.y === y);

function idError(id, taken)
{
    if (!id) return '不能是空的';
    if (!ID_RE.test(id)) return '只能用英數字、底線、減號';
    if (taken) return `「${id}」已經有了`;
    return '';
}

// 排在 after 後面；沒給就排在目前這棵樹（或未分類）最後一個技能後面，都沒有就排最後
function insertAbility(id, value, after)
{
    const e = Object.entries(abs());
    const i = after ? e.findIndex(([k]) => k === after) : e.findLastIndex(([k]) => (treeOf(k) ?? UNCAT) === S.tree);
    e.splice(i < 0 ? e.length : i + 1, 0, [id, value]);
    S.doc['ability.json'].data = Object.fromEntries(e);
}

// 沒指定格子時放的位置：最下面一列的下一列、x=0（一定是空格）
function bottomCell(t, except)
{
    const ys = trees()[t].filter(n => n.id !== except).map(n => n.y);
    return {x: 0, y: ys.length ? Math.max(...ys) + 1 : 0};
}

// at 沒給就放在 bottomCell；目前選的是未分類就只加技能、不上樹
function add(id, lab, at)
{
    const err = idError(id, abs()[id]);
    if (err) return showWarn(err);
    const t = isTree(S.tree) ? S.tree : null, p = t && (at ?? bottomCell(t));
    if (t && !isFree(t, p.x, p.y)) return showWarn(`${p.x},${p.y} 已經有技能了`);
    commit(() => {
        insertAbility(id, {...SC.template(), ...(lab && {lab})});
        if (t) trees()[t].push({id, ...p});
        S.sel = id;
        S.link = null;
    });
}

async function askNew(at)
{
    const id = h('input', {size: 24}), lab = h('input', {size: 24});
    const where = !isTree(S.tree) ? '未分類' : at ? `${S.tree} 的 ${at.x},${at.y}` : `${S.tree} 最下面`;
    const p = ask(`新技能（${where}）`, [h('div', {class: 'fields'}, h('span', {class: 'k'}, 'id'), id, h('span', {class: 'k'}, '名稱'), lab)],
        [['ok', '新增'], ['cancel', '取消']]);
    id.focus();
    if (await p === 'ok') add(id.value.trim(), lab.value.trim(), at);
}

// 換分類：t 是樹 id 或 UNCAT；at 沒給就放 bottomCell。前置照留，跨樹的由檢查標紅
function moveTo(id, t, at)
{
    const from = treeOf(id);
    if (t === UNCAT) return from ? unplace(id) : render();
    if (from === t) return at ? moveNode(id, at.x, at.y) : render();
    const p = at ?? bottomCell(t);
    if (!isFree(t, p.x, p.y)) {showWarn(`${p.x},${p.y} 已經有技能了`); return render();}
    commit(() => {
        if (from) trees()[from] = trees()[from].filter(n => n.id !== id);
        trees()[t].push({id, x: p.x, y: p.y});
        S.sel = id;
        S.link = null;
    });
    status(`${id} 放到 ${t} 的 ${p.x},${p.y}`);
}

const place = (id, x, y) => moveTo(id, S.tree, {x, y});

function unplace(id)
{
    const t = treeOf(id);
    if (!t) return;
    commit(() => {trees()[t] = trees()[t].filter(n => n.id !== id); S.link = null;});
    status(`${id} 移出 ${t}，列在左欄「未分類」，拖到樹上可以放回去`);
}

// 拖技能（畫布節點、左欄技能列）放下的地方：左欄樹列＝換到那棵樹、「未分類」那列以下（底下的技能列、空白）＝移出樹、畫布＝游標所在的格子（畫布外夾在 0）
function dropTarget(x, y)
{
    const el = document.elementFromPoint(x, y);
    const row = el?.closest('#list .item[data-tree]');
    if (row) return {el: row, tree: row.dataset.tree};
    const uncat = el?.closest('#left') && $('list').querySelector('.item.uncat');
    if (uncat && y >= uncat.getBoundingClientRect().top) return {el: uncat, tree: UNCAT};
    const tree = el?.closest('#view')?.querySelector('.tree');
    if (!tree || !isTree(S.tree)) return null;
    const b = tree.getBoundingClientRect();
    const at = {x: Math.max(0, Math.floor((x - b.left - M) / CELL)), y: Math.max(0, Math.floor((y - b.top - M) / CELL))};
    return {tree: S.tree, at, box: tree};
}

// 左鍵拖技能：畫布節點跟著游標走，拖出畫布（或從左欄拖）時游標旁邊跟一個影子；放下照 dropTarget
// 沒拖動（< 4px）當作點一下；拖過的話吃掉接著來的 click（不然左欄那列會被選取、畫布跳到別棵樹）
function dragAb(e, id)
{
    if (e.button !== 0) return;
    const src = e.currentTarget, isNode = src.classList.contains('node');
    const sx = e.clientX, sy = e.clientY, ox = parseFloat(src.style.left), oy = parseFloat(src.style.top);
    let moved = false, ghost = null, mark = null, hot = null;
    const unmark = () => {hot?.classList.remove('drop'); mark?.remove(); hot = mark = null;};
    if (e.isTrusted) src.setPointerCapture(e.pointerId);
    src.onpointermove = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        if (isNode)
        {
            src.classList.add('drag');
            src.style.left = `${ox + dx}px`;
            src.style.top = `${oy + dy}px`;
        }
        unmark();
        const tgt = dropTarget(ev.clientX, ev.clientY);
        if (tgt?.el) (hot = tgt.el).classList.add('drop');
        else if (tgt?.at)
        {
            const n = nodeOf(tgt.tree, id), mine = n && n.x === tgt.at.x && n.y === tgt.at.y;
            tgt.box.append(mark = h('div', {class: 'dropcell' + (isFree(tgt.tree, tgt.at.x, tgt.at.y) || mine ? '' : ' bad'),
                style: `left:${M + tgt.at.x * CELL}px;top:${M + tgt.at.y * CELL}px`}));
        }
        const showGhost = !isNode || !tgt?.at;
        if (showGhost && !ghost) document.body.append(ghost = h('div', {class: 'ghost'}, IC.iconEl(abs()[id]?.icon, 32), h('span', null, id)));
        if (!showGhost && ghost) {ghost.remove(); ghost = null;}
        if (ghost) {ghost.style.left = `${ev.clientX + 12}px`; ghost.style.top = `${ev.clientY + 12}px`;}
    };
    src.onpointerup = (ev) => {
        src.onpointermove = src.onpointerup = null;
        ghost?.remove();
        unmark();
        if (!moved) return;
        const eat = (c) => {c.preventDefault(); c.stopPropagation();};
        const stop = () => removeEventListener('click', eat, {capture: true});
        addEventListener('click', eat, {capture: true, once: true});
        addEventListener('pointerdown', stop, {capture: true, once: true});
        setTimeout(stop, 300);
        const tgt = dropTarget(ev.clientX, ev.clientY);
        if (tgt) moveTo(id, tgt.tree, tgt.at);
        else render();
    };
}

function dup(id)
{
    let n = `${id}_copy`;
    for (let i = 2; abs()[n]; i++) n = `${id}_copy${i}`;
    const t = treeOf(id), at = t && nodeOf(t, id);
    commit(() => {
        insertAbility(n, structuredClone(abs()[id]), id);
        if (at)
        {
            let x = at.x + 1;
            while (!isFree(t, x, at.y)) x++;
            trees()[t].push({id: n, x, y: at.y});
        }
        S.sel = n;
    });
}

// 工具一起改的引用
function innerRefs(id)
{
    const out = [];
    for (const [k, a] of Object.entries(abs())) if (Array.isArray(a.refs) && a.refs.includes(id)) out.push(`ability.json：${k}.refs`);
    for (const t of Object.keys(trees())) if (trees()[t].some(n => n.id === id)) out.push(`ab_tree.json：${t}`);
    for (const [rid, r] of Object.entries(roles())) if (Array.isArray(r.abilities) && r.abilities.includes(id)) out.push(`role.json：${rid}.abilities`);
    return out;
}

const refList = (refs) => [
    refs.length ? ul(refs.map(r => `${r.file}：${r.path}`)) : h('div', {class: 'dim'}, '（沒有）'),
    !S.assets.root && h('div', {class: 'dim'}, '只掃了 public/assets；給專案根目錄才會一起掃 src/'),
];
const innerList = (refs) => refs.length ? ul(refs) : h('div', {class: 'dim'}, '（沒有）');

async function rename(from, to)
{
    if (from === to) return;
    const err = idError(to, abs()[to]);
    if (err) return showWarn(err);
    const inner = innerRefs(from), outer = await scanRefsIn(S.assets, from, p => OWN.includes(p));
    const r = await ask(`改名 ${from} → ${to}`, [
        h('div', {class: 'title'}, '會一起改的'),
        innerList(inner),
        h('div', {class: 'title'}, '其他檔案（不會改，要自己處理）'),
        refList(outer),
        h('div', {class: 'dim'}, `翻譯的情境 ability.${from} 會變 orphan，到翻譯分頁處理`),
    ], [['ok', '改名'], ['cancel', '取消']]);
    if (r !== 'ok') return;
    const sw = (a) => a.map(x => x === from ? to : x);
    commit(() => {
        S.doc['ability.json'].data = renameKey(abs(), from, to);
        for (const a of Object.values(abs())) if (Array.isArray(a.refs)) a.refs = sw(a.refs);
        for (const nodes of Object.values(trees())) for (const n of nodes) if (n.id === from) n.id = to;
        for (const ro of Object.values(roles())) if (Array.isArray(ro.abilities)) ro.abilities = sw(ro.abilities);
        if (S.extra[from]) {S.extra[to] = S.extra[from]; delete S.extra[from];}
        if (S.link) S.link = null;
        S.sel = to;
    });
    (outer.length ? showWarn : status)(`已改名 ${from} → ${to}${outer.length ? `，其他檔案還有 ${outer.length} 處引用` : ''}`);
}

async function askRename(from)
{
    const to = h('input', {size: 24, value: from});
    const p = ask(`改名 ${from}`, [h('div', null, '新的 id：'), to], [['ok', '下一步'], ['cancel', '取消']]);
    to.select();
    if (await p === 'ok') await rename(from, to.value.trim());
}

async function remove(id)
{
    const inner = innerRefs(id), outer = await scanRefsIn(S.assets, id, p => OWN.includes(p));
    const r = await ask(`刪除 ${id}`, [
        h('div', {class: 'title'}, '會一起拿掉的（別人的前置、樹上的節點、角色的 abilities）'),
        innerList(inner),
        h('div', {class: 'title'}, '其他檔案（不會改）'),
        refList(outer),
    ], [['ok', '刪除'], ['cancel', '取消']]);
    if (r !== 'ok') return;
    commit(() => {
        delete abs()[id];
        for (const a of Object.values(abs())) if (Array.isArray(a.refs) && a.refs.includes(id))
        {
            a.refs = a.refs.filter(x => x !== id);
            if (!a.refs.length) delete a.refs;
        }
        for (const t of Object.keys(trees())) trees()[t] = trees()[t].filter(n => n.id !== id);
        for (const ro of Object.values(roles())) if (Array.isArray(ro.abilities)) ro.abilities = ro.abilities.filter(x => x !== id);
        S.sel = null;
        S.link = null;
    });
}

// ---------- 樹：新增／改名／排序／刪除（樹名在 local.json 的 <樹>.lab，跟著改） ----------
// 樹名在 local.json（文字分頁的分組 grp 是 ability）；清掉名稱時只剩 grp 就整筆拿掉
function setTreeLab(t, lab)
{
    if (lab) {setAt(locals(), [t, 'lab'], lab); locals()[t].grp ??= 'ability'; return;}
    setAt(locals(), [t, 'lab'], undefined);
    if (locals()[t] && Object.keys(locals()[t]).every(k => k === 'grp')) delete locals()[t];
}

function addTree(id, lab)
{
    const err = idError(id, trees()[id]);
    if (err) return showWarn(err);
    commit(() => {
        trees()[id] = [];
        if (lab) setTreeLab(id, lab);
        S.tree = id;
        S.sel = null;
    });
}

async function askNewTree()
{
    const id = h('input', {size: 24}), lab = h('input', {size: 24});
    const p = ask('新樹', [h('div', {class: 'fields'}, h('span', {class: 'k'}, 'id'), id, h('span', {class: 'k'}, '名稱'), lab)], [['ok', '新增'], ['cancel', '取消']]);
    id.focus();
    if (await p === 'ok') addTree(id.value.trim(), lab.value.trim());
}

async function renameTree(from, to)
{
    if (from === to) return;
    const err = idError(to, trees()[to]) || (locals()[to] ? `local.json 已經有「${to}」` : '');
    if (err) return showWarn(err);
    const outer = await scanRefsIn(S.assets, from, p => p === 'json/ab_tree.json' || p === 'json/local.json');
    const r = await ask(`樹改名 ${from} → ${to}`, [
        h('div', null, 'ab_tree.json 的 key 跟 local.json 的樹名 key 會一起改'),
        h('div', {class: 'title'}, '其他檔案（不會改，要自己處理）'),
        refList(outer),
        h('div', {class: 'dim'}, `翻譯的情境 ui.${from} 會變 orphan，到翻譯分頁處理`),
    ], [['ok', '改名'], ['cancel', '取消']]);
    if (r !== 'ok') return;
    commit(() => {
        S.doc['ab_tree.json'].data = renameKey(trees(), from, to);
        if (from in locals()) S.doc['local.json'].data = renameKey(locals(), from, to);
        S.tree = to;
    });
}

async function askRenameTree(from)
{
    const to = h('input', {size: 24, value: from});
    const p = ask(`樹改名 ${from}`, [h('div', null, '新的 id：'), to], [['ok', '下一步'], ['cancel', '取消']]);
    to.select();
    if (await p === 'ok') await renameTree(from, to.value.trim());
}

// 樹的順序＝遊戲技能頁的分頁順序
function moveTree(t, d)
{
    const e = Object.entries(trees()), i = e.findIndex(([k]) => k === t);
    if (i + d < 0 || i + d >= e.length) return;
    [e[i], e[i + d]] = [e[i + d], e[i]];
    commit(() => {S.doc['ab_tree.json'].data = Object.fromEntries(e);});
}

async function removeTree(t)
{
    const n = trees()[t].length;
    const r = await ask(`刪除樹 ${t}`, [
        h('div', null, n ? `樹上的 ${n} 個技能留在 ability.json，變成「不在樹上」` : '樹上沒有技能'),
        locals()[t] && h('div', null, `local.json 的 ${t}（樹名）一起拿掉`),
    ], [['ok', '刪除'], ['cancel', '取消']]);
    if (r !== 'ok') return;
    const keys = Object.keys(trees()), i = keys.indexOf(t);
    commit(() => {
        delete trees()[t];
        delete locals()[t];
        S.tree = keys[i + 1] ?? keys[i - 1] ?? UNCAT;
        S.sel = null;
        S.link = null;
    });
}

function treeMenu(e, t)
{
    const keys = Object.keys(trees()), i = keys.indexOf(t);
    menu(e, [
        ['改名…', () => askRenameTree(t)],
        ['上移', () => moveTree(t, -1), i === 0],
        ['下移', () => moveTree(t, 1), i === keys.length - 1],
        ['-'],
        ['新增樹…', askNewTree],
        ['-'],
        ['刪除…', () => removeTree(t)],
    ]);
}

function nodeMenu(e, id)
{
    menu(e, [
        ['改名…', () => askRename(id)],
        ['複製', () => dup(id)],
        ['移出這棵樹', () => unplace(id)],
        ['-'],
        ['刪除…', () => remove(id)],
    ]);
}

// 空格右鍵：新增技能，或把未分類的技能放上來
function cellMenu(e)
{
    if (e.target.closest('.node')) return;
    const b = e.currentTarget.getBoundingClientRect();
    const x = Math.floor((e.clientX - b.left - M) / CELL), y = Math.floor((e.clientY - b.top - M) / CELL);
    if (x < 0 || y < 0) return;
    const orphans = Object.keys(abs()).filter(id => !treeOf(id));
    menu(e, [
        [`新增技能…（${x},${y}）`, () => askNew({x, y})],
        orphans.length && ['-'],
        ...orphans.map(id => [`放上 ${id}${abs()[id].lab ? `　${abs()[id].lab}` : ''}`, () => place(id, x, y)]),
    ]);
}

// ---------- 左欄 ----------
function abRow(id)
{
    const ab = abs()[id], w = validate(id);
    return h('div', {class: 'item' + (id === S.sel ? ' sel' : ''), dataset: {id}, title: '拖到樹上（左欄的樹或畫布的空格）',
        onclick: () => select(id), onpointerdown: e => dragAb(e, id)},
        IC.iconEl(ab.icon, 20),
        h('span', {class: 'id'}, id),
        h('span', {class: 'lab'}, ab.lab ?? ''),
        h('span', {class: 'mark'}, dirtyAb(id) && h('span', {class: 'dirty', title: '未存檔'}, '●'), w.length && h('span', {class: 'warn', title: w.join('\n')}, '⚠')));
}

function renderList()
{
    // 搜尋中結果列在最上面，樹列照樣顯示（結果可以右鍵拖到樹列），未分類底下不展開
    const q = S.search.trim().toLowerCase();
    const found = q ? Object.keys(abs()).filter(id => id.toLowerCase().includes(q) || (abs()[id].lab ?? '').toLowerCase().includes(q)) : [];
    const orphans = Object.keys(abs()).filter(id => !treeOf(id));
    $('list').replaceChildren(
        ...q ? [found.length ? h('div', {class: 'group'}, `搜尋結果（${found.length}）`) : h('div', {class: 'dim'}, '（沒有符合的技能）'), ...found.map(abRow)] : [],
        h('div', {class: 'group'}, `樹（${Object.keys(trees()).length}）`),
        ...Object.keys(trees()).map(t => {
            const w = validateTree(t), bad = trees()[t].filter(n => abs()[n.id] && validate(n.id).length).length;
            const dirty = trees()[t].some(n => dirtyAb(n.id)) || str(trees()[t]) !== str(S.doc['ab_tree.json'].saved[t]) || str(locals()[t]) !== str(S.doc['local.json'].saved[t]);
            return h('div', {class: 'item' + (t === S.tree ? ' sel' : ''), dataset: {tree: t}, title: '右鍵：改名、排序、刪除',
                onclick: () => selectTree(t), oncontextmenu: e => treeMenu(e, t)},
                h('span', {class: 'id'}, t),
                h('span', {class: 'lab'}, treeLab(t) ?? ''),
                h('span', {class: 'mark'}, h('span', {class: 'dim'}, String(trees()[t].length)),
                    dirty && h('span', {class: 'dirty', title: '未存檔'}, ' ●'),
                    (w.length || bad) && h('span', {class: 'warn', title: [...w, bad && `${bad} 個技能有警告`].filter(Boolean).join('\n')}, ' ⚠')));
        }),
        h('div', {class: 'item uncat' + (S.tree === UNCAT ? ' sel' : ''), dataset: {tree: UNCAT}, title: '技能拖到這裡＝移出樹',
            onclick: () => selectTree(UNCAT), oncontextmenu: e => e.preventDefault()},
            h('span', {class: 'id'}, '未分類'),
            h('span', {class: 'mark'}, h('span', {class: 'dim'}, String(orphans.length)))),
        ...q ? [] : orphans.map(abRow));
    $('list').querySelector('.item.sel')?.scrollIntoView({block: 'nearest'});
}

// ---------- 樹畫布 ----------
const center = (n) => ({x: M + CELL / 2 + n.x * CELL, y: M + CELL / 2 + n.y * CELL});

// 同 uiability.js 的 drawLink：同欄直線、不同欄從父往下到子的上一格再橫拉；子的上方那一小段由 selfMark 畫
function linkPts(p0, p1)
{
    if (p0.x === p1.x) return [[p1.x, p0.y + CELL / 2], [p1.x, p1.y - CELL / 2]];
    return [[p0.x, p0.y + CELL / 2], [p0.x, p1.y - CELL], [p1.x, p1.y - CELL]];
}
const selfMark = (p) => [[p.x, p.y - CELL], [p.x, p.y - CELL / 2]];

function svgEl(tag, attrs)
{
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
}

// 從節點底下的把手拉線到另一個節點：被拉到的那個多一個前置（拉線的這個）
function linkDown(e, n)
{
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget, svg = el.closest('.tree').querySelector('svg.links'), box = svg.getBoundingClientRect(), p = center(n);
    const line = svgEl('polyline', {class: 'temp', points: `${p.x},${p.y + CELL / 2}`});
    svg.append(line);
    if (e.isTrusted) el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => line.setAttribute('points', `${p.x},${p.y + CELL / 2} ${ev.clientX - box.left},${ev.clientY - box.top}`);
    el.onpointerup = (ev) => {
        el.onpointermove = el.onpointerup = null;
        line.remove();
        const to = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.node')?.dataset.id;
        if (to && to !== n.id) addRef(to, n.id);
    };
}

function renderTree()
{
    const t = S.tree, nodes = trees()[t];
    if (!S.assets) return $('view').replaceChildren(h('div', {class: 'dim'}, '先在上方選擇專案資料夾'));
    if (!nodes) return $('view').replaceChildren(
        h('div', {class: 'treebar'}, h('span', {class: 'bigid'}, '未分類')),
        h('div', {class: 'hint'}, '未分類的技能列在左欄，拖到左欄的樹上；或先選一棵樹，再拖到畫布的空格'));
    // 右邊、下面多留兩格，讓節點有地方拖
    const w = Math.max(0, ...nodes.map(n => n.x)) + 3, hh = Math.max(0, ...nodes.map(n => n.y)) + 3;
    const svg = svgEl('svg', {class: 'links', width: w * CELL + 2 * M, height: hh * CELL + 2 * M});
    const byId = Object.fromEntries(nodes.map(n => [n.id, n]));
    for (const n of nodes)
    {
        const refs = abs()[n.id]?.refs;
        if (!Array.isArray(refs)) continue;
        for (const r of refs)
        {
            if (!byId[r]) continue;
            const pts = linkPts(center(byId[r]), center(n)).join(' ');
            const sel = S.link?.child === n.id && S.link.ref === r;
            const hit = svgEl('polyline', {class: 'hit', points: pts}), tip = svgEl('title', {});
            tip.textContent = `${r} → ${n.id}（點選後按 Del 刪除）`;
            hit.append(tip);
            hit.addEventListener('click', () => {S.link = sel ? null : {child: n.id, ref: r}; render();});
            const g = svgEl('g', {'data-link': `${r}>${n.id}`});
            g.append(svgEl('polyline', {class: 'link' + (linkOk(t, r, n.id) ? '' : ' bad') + (sel ? ' sel' : ''), points: pts}), hit);
            svg.append(g);
        }
        svg.append(svgEl('polyline', {class: 'link', points: selfMark(center(n)).join(' ')}));
    }
    const warns = validateTree(t);
    $('view').replaceChildren(
        h('div', {class: 'treebar'},
            h('span', {class: 'bigid'}, t),
            h('label', null, '名稱 ', h('input', {dataset: {k: `tree.${t}.lab`}, value: treeLab(t) ?? '',
                onchange: e => commit(() => setTreeLab(t, e.target.value.trim()))}))),
        h('div', {class: 'hint'}, '空格按右鍵：新增・拖節點：移位置／拖到左欄的樹換分類・藍點拉線：設前置・點線＋Del：刪前置'),
        warns.length && h('ul', {class: 'warns'}, warns.map(x => h('li', null, x))),
        h('div', {class: 'tree', style: `width:${w * CELL + 2 * M}px;height:${hh * CELL + 2 * M}px;--cell:${CELL}px;--m:${M}px`, oncontextmenu: cellMenu},
            svg,
            nodes.map(n => {
                const ab = abs()[n.id], p = center(n), bad = !ab || validate(n.id).length;
                return h('div', {class: 'node' + (n.id === S.sel ? ' sel' : '') + (bad ? ' bad' : ''), dataset: {id: n.id},
                    title: [n.id, ...(ab ? validate(n.id) : ['不在 ability.json'])].join('\n'),
                    style: `left:${p.x - CELL / 2}px;top:${p.y - CELL / 2}px`, onclick: () => ab && select(n.id), onpointerdown: e => dragAb(e, n.id), oncontextmenu: e => ab ? nodeMenu(e, n.id) : e.preventDefault()},
                    IC.iconEl(ab?.icon, 40),
                    h('div', {class: 'nlab'}, ab?.lab ?? n.id),
                    ab && h('div', {class: 'handle', title: '拉到另一個技能＝設成它的前置', onpointerdown: e => linkDown(e, n), onclick: e => e.stopPropagation()}));
            })));
}

// ---------- 表單 ----------
function addCard(id, k)
{
    S.open[k] = true;
    commit(() => {const ab = abs()[id]; (ab[k] ??= []).push(SC.CARDS[k].blank());});
}

function delCard(id, k, i)
{
    commit(() => {const ab = abs()[id]; ab[k].splice(i, 1); if (!ab[k].length) delete ab[k];});
}

function card(id, k, list, i)
{
    const C = SC.CARDS[k], x = list[i], path = [k, i];
    const move = (d) => commit(() => {const a = abs()[id][k]; [a[i], a[i + d]] = [a[i + d], a[i]];});
    const known = (f) => !!C.fields[f];
    return h('div', {class: 'card'},
        h('div', {class: 'bar'},
            h('span', {class: 'sum'}, C.summary(x, abs()[id])),
            h('button', {type: 'button', title: '上移', disabled: i === 0, onclick: () => move(-1)}, '↑'),
            h('button', {type: 'button', title: '下移', disabled: i === list.length - 1, onclick: () => move(1)}, '↓'),
            h('button', {type: 'button', title: '複製', onclick: () => commit(() => abs()[id][k].splice(i + 1, 0, structuredClone(x)))}, '⧉'),
            h('button', {type: 'button', title: '刪除', onclick: () => delCard(id, k, i)}, '×')),
        h('div', {class: 'sub'},
            C.fieldsOf(x).map(f => h('label', null, h('span', {title: f}, C.fields[f].label),
                fieldInput(C.fields[f], x[f], v => set(id, [...path, f], v), `${k}.${i}.${f}`)))),
        h('details', {open: Object.keys(x).some(f => !known(f))}, h('summary', {class: 'dim'}, '額外欄位（JSON）'),
            F.rawArea(x, known, v => commit(() => replaceRaw(abs()[id][k][i], known, v)), `${k}.${i}.#raw`)));
}

function cardBox(id, ab, k)
{
    const C = SC.CARDS[k], list = Array.isArray(ab[k]) ? ab[k] : [];
    const open = F.isOpen(k, list);
    return h('div', {class: 'box'},
        F.boxBar(k, open, list.length > 0, h('span', {title: k}, C.label), h('span', {class: 'dim'}, `（${list.length}）`), h('span', {class: 'grow'}),
            h('button', {type: 'button', onclick: () => addCard(id, k)}, C.add)),
        open && list.map((_, i) => card(id, k, list, i)));
}

function otherBox(id, ab, known)
{
    const raw = Object.fromEntries(Object.entries(ab).filter(([k]) => !known(k)));
    const open = F.isOpen('#raw', raw), n = Object.keys(raw).length;
    return h('div', {class: 'box'},
        F.boxBar('#raw', open, n > 0, '其他欄位', h('span', {class: 'dim'}, `（${n}）原始 JSON，表單沒列到的 key`)),
        open && F.rawArea(ab, known, raw => commit(() => replaceRaw(abs()[id], known, raw)), '#raw'));
}

// ---------- 特效框 ----------
const STAGE_ICONS = [['none', '不顯示'], ['own', '自訂']];

function stageIconInput(val, put, k)
{
    const mode = val ? 'own' : 'none';
    const pick = (m) => put(m === 'none' ? undefined : '❓');
    return h('span', {class: 'iconField'},
        h('select', {dataset: {k}, onchange: e => pick(e.target.value)}, STAGE_ICONS.map(([v, t]) => h('option', {value: v, selected: v === mode}, t))),
        mode === 'own' && fieldInput({type: 'icon'}, val, put, `${k}.own`));
}

function particleInput(val, put, k)
{
    const bad = val !== undefined && S.particles.length > 0 && !S.particles.includes(val);
    const inp = fieldInput({type: 'list'}, val, put, k);
    if (bad) {inp.classList.add('bad'); inp.title = `particle.json 沒有：${val}（到粒子分頁建立）`;}
    return h('span', {class: 'iconField'}, inp,
        val !== undefined && !bad && h('a', {class: 'go', title: `跳到粒子分頁（${val}）`, onclick: () => SH.gotoTab('particle', [val])}, '↗'));
}

// [min, max]：只填一邊另一邊補 1
function rangeInput(val, put, k)
{
    const a = Array.isArray(val) ? val : [];
    const one = (i) => (v) => {const n = [a[0], a[1]]; n[i] = v; put(n.every(x => x === undefined) ? undefined : n.map(x => x ?? 1));};
    return h('span', {class: 'nums'},
        h('label', null, 'min', numInput(`${k}.0`, 'scale', 'num', a[0], '', one(0))),
        h('label', null, 'max', numInput(`${k}.1`, 'scale', 'num', a[1], '', one(1))));
}

function fxInput(def, val, put, k)
{
    switch (def.type)
    {
        case 'stageIcon': return stageIconInput(val, put, k);
        case 'particle': return particleInput(val, put, k);
        case 'range': return rangeInput(val, put, k);
        // parallel 預設 true（同時），勾＝寫 false
        case 'seq': return h('input', {type: 'checkbox', dataset: {k}, checked: val === false, title: '多目標時一個接一個（沒勾＝同時）',
            onchange: e => put(e.target.checked ? false : undefined)});
        case 'int': case 'num': return numInput(k, k.split('.').at(-1), def.type, val, def.ph ?? '', put);
        default: return fieldInput(def, val, put, k);
    }
}

// 不用 setAt：清空最後一欄要保留使用者新增的階段 {}
const setStage = (id, k, f, v) => commit(() => {const o = abs()[id][k]; if (v === undefined) delete o[f]; else o[f] = v;});

function stageCard(id, ab, k)
{
    const def = SC.FX[k], o = ab[k];
    const del = h('button', {type: 'button', dataset: {del: k}, title: '拿掉這個階段', onclick: () => set(id, [k], undefined)}, '×');
    if (!isObj(o)) return h('div', {class: 'card'}, h('div', {class: 'bar'}, h('span', {class: 'sum warn'}, `格式不對：${str(o)}`), del));
    const travel = def.type === 'travel';
    const defs = travel ? SC.TRAVEL_FIELDS : def.fields, fields = travel ? SC.travelFields(o) : Object.keys(def.fields);
    // 切 type 藏起來的欄位：記憶體裡留著，存檔時清掉
    const hidden = travel ? Object.keys(o).filter(f => SC.TRAVEL_FIELDS[f] && !fields.includes(f)) : [];
    const types = SC.TRAVEL_TYPES.includes(o.type) || o.type === undefined ? SC.TRAVEL_TYPES : [...SC.TRAVEL_TYPES, o.type];
    return h('div', {class: 'card'},
        h('div', {class: 'bar'},
            travel && h('select', {dataset: {k: 'fx.travel.type'}, onchange: e => e.target.value ? setStage(id, k, 'type', e.target.value) : set(id, [k], undefined)},
                h('option', {value: ''}, '無（拿掉飛行）'),
                types.map(t => h('option', {value: t, selected: t === o.type}, SC.TRAVEL_NAMES[t] ? `${SC.TRAVEL_NAMES[t]}　${t}` : t))),
            h('span', {class: 'sum dim'}, def.des),
            hidden.length > 0 && h('span', {class: 'dim', title: '換 type 前填的，現在這型用不到，存檔時清掉'}, `（存檔清掉：${hidden.join('、')}）`),
            del),
        fields.length > 0 && h('div', {class: 'sub'}, fields.map(f => h('label', null, h('span', {title: f}, defs[f].label),
            fxInput(defs[f], o[f], v => setStage(id, k, f, v), `fx.${k}.${f}`)))));
}

function addStage(id, k)
{
    const def = SC.FX[k];
    S.open['#fx'] = true;
    if (def.blank) return set(id, [k], def.blank());
    (S.extra[id] ??= new Set()).add(k);
    render();
}

function fxBox(id, ab)
{
    const keys = Object.keys(SC.FX);
    const shown = keys.filter(k => ab[k] !== undefined || S.extra[id]?.has(k)), rest = keys.filter(k => !shown.includes(k));
    const open = S.open['#fx'] ??= true;
    return h('div', {class: 'box fxbox'},
        F.boxBar('#fx', open, true, '特效', h('span', {class: 'dim'}, `（${shown.length}）照播放順序`)),
        open && h('div', {class: 'fields'},
            shown.map(k => {
                const def = SC.FX[k];
                return [h('span', {class: 'k' + (ab[k] === undefined ? ' unset' : ''), title: `${k}：${def.des}`}, def.label),
                    def.type === 'list' ? F.withDrop(fieldInput(def, ab[k], v => set(id, [k], v), k), id, k, ab[k], () => set(id, [k], undefined))
                                        : stageCard(id, ab, k)];
            }),
            rest.length > 0 && [h('span', {class: 'k unset'}, '加階段'),
                h('select', {dataset: {k: 'fx.#add'}, onchange: e => e.target.value && addStage(id, e.target.value)},
                    h('option', {value: ''}, '…'), rest.map(k => h('option', {value: k}, `${SC.FX[k].label}　${k}`)))]));
}

function renderForm()
{
    const id = S.sel, ab = abs()[id];
    if (!ab) return $('pv').replaceChildren(h('div', {class: 'dim'}, '（點樹上的技能）'));
    const shown = [...new Set([...SC.shownFields(ab), ...[...(S.extra[id] ?? [])].filter(k => SC.FIELDS[k])])];
    const rest = Object.keys(SC.FIELDS).filter(k => !shown.includes(k));
    const known = (k) => !!SC.FIELDS[k] || SC.SPECIAL.includes(k);
    const warns = validate(id);
    $('pv').replaceChildren(...[
        h('div', {class: 'head'},
            IC.iconEl(ab.icon, 48),
            h('span', {class: 'bigid'}, id),
            dirtyAb(id) && h('span', {class: 'dirty'}, '●'),
            h('span', {class: 'grow'}),
            h('button', {type: 'button', onclick: () => askRename(id)}, '改名…'),
            h('button', {type: 'button', onclick: () => dup(id)}, '複製'),
            h('button', {type: 'button', onclick: () => remove(id)}, '刪除…')),
        warns.length && h('ul', {class: 'warns'}, warns.map(w => h('li', null, w))),
        h('div', {class: 'fields'},
            shown.map(k => SC.FIELDS[k].type === 'cards' ? cardBox(id, ab, k) : [
                h('span', {class: 'k' + (ab[k] === undefined ? ' unset' : ''), title: k}, SC.FIELDS[k].label),
                F.withDrop(fieldInput(SC.FIELDS[k], ab[k], v => set(id, [k], v), k), id, k, ab[k]),
                k === 'des' && [h('span', {class: 'k unset'}, '預覽'), desPreview(ab)],
            ]),
            fxBox(id, ab),
            h('span', {class: 'k' + (ab.refs ? '' : ' unset'), title: 'refs（在樹上拉線）'}, '前置'),
            h('span', {class: 'refs'}, Array.isArray(ab.refs) && ab.refs.length ? ab.refs.join('、') : h('span', {class: 'dim'}, '—')),
            rest.length && [h('span', {class: 'k unset'}, '加欄位'),
                h('select', {onchange: e => {
                    const k = e.target.value;
                    if (SC.FIELDS[k].type === 'cards') return addCard(id, k);
                    (S.extra[id] ??= new Set()).add(k);
                    render();
                }},
                    h('option', {value: ''}, '…'), rest.map(k => h('option', {value: k}, `${SC.FIELDS[k].label}　${k}`)))],
            otherBox(id, ab, known)),
    ].filter(Boolean));
}

// ---------- 畫面 ----------
function render()
{
    const focus = document.activeElement?.dataset?.k;
    if (S.formOf !== S.sel) {S.drafts = {}; S.open = {}; S.formOf = S.sel;}
    const vals = (k) => Object.values(abs()).map(a => a[k]);
    const sub = (list, k) => Object.values(abs()).flatMap(a => Array.isArray(a[list]) ? a[list].map(x => x?.[k]) : []);
    renderDatalists({
        tag: [...SC.FIELDS.tag.suggest, ...vals('tag')],
        reqClass: [...SC.FIELDS.reqClass.suggest, ...vals('reqClass'), ...sub('effects', 'reqClass')],
        anim: [...Object.keys(S.anims), ...vals('anim')],
        src: [...SC.STATS, ...sub('hits', 'src')],
        key: [...SC.STATS, ...sub('effects', 'key')],
        id: [...S.fx, ...sub('effects', 'id')],
        zoneFx: S.fx,
        particle: S.particles,
    }, {anim: o => S.anims[o]?.name});
    $('dl-particle').prepend(h('option', {value: '', label: '（無）'}));
    renderList();
    renderTree();
    renderForm();
    $('btnUndo').disabled = S.hi <= 0;
    $('btnRedo').disabled = S.hi >= S.hist.length - 1;
    $('btnSave').disabled = $('btnReload').disabled = $('btnNewTree').disabled = $('btnNewAb').disabled = !S.assets;
    $('dirty').hidden = !isDirty();
    SH.setDirty(isDirty());
    if (focus) document.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
}

$('btnReload').onclick = async () => {
    if (isDirty() && await ask('重新讀取', '還沒存檔的修改會不見', [['ok', '重新讀取'], ['cancel', '取消']]) !== 'ok') return;
    reload();
};
$('btnSave').onclick = save;
$('btnUndo').onclick = undo;
$('btnRedo').onclick = redo;
$('search').oninput = (e) => {S.search = e.target.value; render();};
$('btnNewTree').onclick = askNewTree;
$('btnNewAb').onclick = () => askNew();

addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    // 先失焦讓正在打的欄位觸發 change 套用
    if (e.ctrlKey && k === 's') {e.preventDefault(); document.activeElement?.blur(); save(); return;}
    if (e.target.matches?.('input, textarea, select') || document.querySelector('dialog[open]')) return;
    if ((k === 'delete' || k === 'backspace') && S.link) {e.preventDefault(); removeRef(S.link.child, S.link.ref);}
    if (k === 'escape') {closeMenu(); if (S.link) {S.link = null; render();}}
    if (e.ctrlKey && k === 'z' && !e.shiftKey) {e.preventDefault(); undo();}
    if (e.ctrlKey && (k === 'y' || (k === 'z' && e.shiftKey))) {e.preventDefault(); redo();}
});

(async () => {
    S.anims = await loadAnims();
    S.fx = await loadFx();
    S.particles = await loadParticles();
    render();
    IC.ready.then(render);
    SH.onSaved(onSaved);
    IC.onReload(render);
    // 翻譯分頁的 ↗：path = [技能 id]；還沒讀檔就等 reload
    SH.onGoto(([id]) => {if (abs()[id]) select(id); else S.goto = id;});
    SH.onProject(async dir => {
        await ST.load(dir).catch(e => showWarn(`tools/settings.json 讀不到：${e.message}`));
        await setAssets(dir).catch(e => showWarn(e.message));
    });
})();

// 給無頭測試用
window.__ab = {S, setAssets, reload, save, commit, set, undo, redo, select, selectTree, moveNode, addRef, removeRef, addCard, delCard,
               add, place, unplace, moveTo, UNCAT, dup, rename, remove, innerRefs, addTree, renameTree, moveTree, removeTree, validate, validateTree, validateAll, render, IC, CELL, M};
