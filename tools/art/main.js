// 美術清單：重畫／新做要哪些 prefab、圖檔，圖檔分幾張生（tools/art.json，遊戲不讀）；進度不存，照 textures.json／prefab.json 現算（docs/art-tool.md）
import * as FS from '../common/fs.js';
import * as SH from '../common/shell.js';
import * as IC from '../common/icons.js';
import {$, h, ul, ask, status, showWarn} from '../common/dom.js';
import {str, merge3} from '../common/obj.js';
import {createFold} from '../common/fold.js';
import '../common/splitter.js';

const FILE = 'tools/art.json';
const KINDS = {prefabs: 'Prefab', images: '圖檔', sheets: '生圖分組'};
const EMPTY = {style: '', sheets: {}, images: {}, prefabs: {}};
const USES = {prefab: 'prefab 零件', tile: '地圖圖塊', role: '角色'};
const MODES = {redo: '換圖', new: '新做'};
const ID = /^[a-z0-9][a-z0-9_-]*$/;

const S = {
    root: null, data: null, saved: null, diskText: null,
    prefab: {},             // prefab.json（唯讀，算進度）
    usage: {},
    kind: 'prefabs', sel: null, search: '', filter: '',
    hist: [], hi: -1,
};
const fold = createFold();

const norm = (d) => ({...EMPTY, ...d});
const isDirty = () => !!S.data && str(S.data) !== str(S.saved);
const cur = () => S.sel ? S.data?.[S.kind][S.sel] : null;

// ---------- 進度與檢查 ----------
export const imageDone = (key) => !!IC.pathOf(key);
const partImgs = (id) => (S.prefab[id]?.parts ?? []).map(p => p.img).filter(Boolean);
export const prefabDone = (id) => {
    const need = S.data.prefabs[id].imgs, used = partImgs(id);
    return need.length > 0 && need.every(k => used.includes(k));
};
const imagesOf = (sheet) => Object.keys(S.data.images).filter(k => S.data.images[k].sheet === sheet);
const usersOf = (img) => Object.keys(S.data.prefabs).filter(id => S.data.prefabs[id].imgs.includes(img));

export function state(kind, id)
{
    if (kind === 'images') return imageDone(id) ? ['ok', '圖已到'] : ['no', '還沒圖'];
    if (kind === 'sheets')
    {
        const list = imagesOf(id), n = list.filter(imageDone).length;
        return [list.length && n === list.length ? 'ok' : 'no', `${n}／${list.length}`];
    }
    if (prefabDone(id)) return ['ok', '已換新圖'];
    const p = S.data.prefabs[id], n = p.imgs.filter(imageDone).length;
    if (p.imgs.length && n === p.imgs.length) return ['no', S.prefab[id] ? '圖齊了，還沒換' : '圖齊了，還沒建'];
    return ['no', `缺圖 ${p.imgs.length - n} 張`];
}

export function warns(kind, id)
{
    const out = [], e = S.data[kind][id];
    if (kind === 'prefabs')
    {
        if (!e.imgs.length) out.push('沒有列圖檔');
        for (const k of e.imgs) if (!S.data.images[k]) out.push(`圖檔清單沒有「${k}」`);
        if (e.mode === 'redo' && Object.keys(S.prefab).length && !S.prefab[id]) out.push('標成「換圖」，但 prefab.json 沒有這個 id');
        if (e.usage && Object.keys(S.usage).length && !S.usage[e.usage]) out.push(`usage.json 沒有「${e.usage}」`);
    }
    else if (kind === 'images')
    {
        if (!S.data.sheets[e.sheet]) out.push('沒有分到生圖分組');
        if (!(e.w > 0 && e.h > 0)) out.push('沒有填大小');
        if (e.use === 'prefab' && !usersOf(id).length) out.push('沒有 prefab 用到');
        if (e.old && !e.old.split(':')[0]) out.push('舊圖寫錯');
        else if (e.old && IC.resolve(e.old).kind === 'unknown') out.push(`找不到舊圖「${e.old}」`);
    }
    else
    {
        const n = imagesOf(id).length, max = e.cols * e.rows;
        if (!n) out.push('沒有圖檔');
        if (n > max) out.push(`${n} 張圖超過 ${e.cols}×${e.rows} 格`);
    }
    return out;
}

// 紙娃娃「分離」的名稱表：一列一行
export const nameTable = (sheet) => {
    const list = imagesOf(sheet), {cols} = S.data.sheets[sheet];
    return Array.from({length: Math.ceil(list.length / cols)}, (_, r) => list.slice(r * cols, (r + 1) * cols).join(', ')).join('\n');
};

// 分組的生圖提示詞：代換 {name}／{file}／{cols}／{rows}／{style}（整份共用的畫風）／{list}（組裡的圖檔照順序編號）
export const fileOf = (sheet) => `town-${sheet}-sheet`;
export function compose(sheet)
{
    const s = S.data.sheets[sheet];
    const list = imagesOf(sheet).map((k, n) => {const i = S.data.images[k]; return `${n + 1}. **${i.lab}**（${k}，寬 ${i.w} × 高 ${i.h} 格）：${i.des ?? ''}`;}).join('\n');
    const v = {name: s.lab, file: fileOf(sheet), cols: s.cols, rows: s.rows, style: S.data.style, list};
    return (s.prompt ?? '').replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
}
// 網頁版 ChatGPT 生圖那一輪拿不到圖檔，下一輪再貼這句
const saveCmd = (file) => `把剛剛那張圖用 Python 原樣存成 ${file}.png（不要重畫、不要縮放、不要改背景），給我下載連結。`;

// ---------- 歷史 ----------
const view = () => ({kind: S.kind, sel: S.sel});
export function commit(fn)
{
    const before = view(), prev = str(S.data);
    fn();
    const now = str(S.data);
    if (now !== prev)
    {
        S.hist.length = S.hi + 1;
        S.hist.push({data: now, before, after: view()});
        if (S.hist.length > 300) S.hist.shift();
        S.hi = S.hist.length - 1;
    }
    render();
}
export function undo()
{
    if (S.hi <= 0) return;
    Object.assign(S, S.hist[S.hi].before);
    S.data = JSON.parse(S.hist[--S.hi].data);
    render();
}
export function redo()
{
    if (S.hi >= S.hist.length - 1) return;
    const e = S.hist[++S.hi];
    S.data = JSON.parse(e.data);
    Object.assign(S, e.after);
    render();
}

// ---------- 讀寫 ----------
async function loadRefs()
{
    const json = await FS.resolveDir(S.root, 'public/assets/json').catch(() => null);
    const read = async (name) => json && await FS.tryFile(json, name) ? JSON.parse(await FS.readText(json, name)) : {};
    [S.prefab, S.usage] = [await read('prefab.json'), await read('usage.json')];
}

async function load()
{
    if (!S.root) return;
    await loadRefs();
    const dir = await FS.tryDir(S.root, 'tools');
    const text = dir && await FS.tryFile(dir, 'art.json') ? await FS.readText(dir, 'art.json') : null;
    try {S.saved = norm(text ? JSON.parse(text) : {});}
    catch (e) {S.data = null; render(); return showWarn(`${FILE} 讀不了：${e.message}`);}
    S.diskText = text;
    S.data = structuredClone(S.saved);
    S.hist = [{data: str(S.data), before: view(), after: view()}];
    S.hi = 0;
    if (!cur()) S.sel = null;
    status(`讀入 ${Object.entries(KINDS).map(([k, t]) => `${t} ${Object.keys(S.data[k]).length}`).join('、')}`);
    render();
}

export async function setRoot(dir) {S.root = dir; await load();}

export async function save()
{
    if (!S.data) return;
    const dir = await S.root.getDirectoryHandle('tools', {create: true});
    const disk = await FS.tryFile(dir, 'art.json') ? await FS.readText(dir, 'art.json') : null;
    if (disk !== S.diskText)
    {
        const base = norm(JSON.parse(S.diskText ?? '{}')), theirs = norm(JSON.parse(disk ?? '{}'));
        const m = Object.fromEntries(Object.keys(KINDS).map(k => [k, merge3(base[k], S.data[k], theirs[k])]));
        const list = (f) => Object.values(m).flatMap(v => v[f]).join('、');
        const r = await ask(`${FILE} 在讀進來之後被改過了`, [
            list('external') && h('div', null, `外部改了：${list('external')}`),
            list('conflict') && h('div', {class: 'warn'}, `兩邊都改了（合併時以這裡的為準）：${list('conflict')}`),
        ], [['merge', '合併後存檔'], ['overwrite', '直接覆蓋'], ['cancel', '取消']]);
        if (r !== 'merge' && r !== 'overwrite') return status('取消存檔');
        if (r === 'merge') commit(() => {
            for (const k in m) S.data[k] = m[k].data;
            if (S.data.style === base.style) S.data.style = theirs.style;
        });
    }
    const text = JSON.stringify(S.data, null, 2);
    await FS.writeFile(dir, 'art.json', new Blob([text]));
    S.diskText = text;
    S.saved = JSON.parse(text);
    SH.notifySaved(FILE);
    status(`已存檔 ${new Date().toLocaleTimeString()}`);
    render();
}

// ---------- 修改 ----------
const NEW = {
    prefabs: () => ({lab: '新 prefab', grp: '未分類', mode: 'new', usage: 'deco', imgs: []}),
    images: () => ({lab: '新圖', sheet: '', w: 1, h: 1, use: 'prefab', des: ''}),
    sheets: () => ({lab: '新分組', cols: 3, rows: 2, des: ''}),
};
const uniq = (kind, base) => {let id = base; for (let i = 2; id in S.data[kind]; i++) id = `${base}-${i}`; return id;};
const go = (kind, id) => {
    S.kind = kind; S.sel = id;
    if (id && S.data[kind][id]) fold.open(groupOf(kind, id));
    render();
};

export function add(kind, src)
{
    commit(() => {
        const id = uniq(kind, src ? `${src}-copy` : {prefabs: 'new-prefab', images: 'new-image', sheets: 'new-sheet'}[kind]);
        S.data[kind][id] = src ? structuredClone(S.data[kind][src]) : NEW[kind]();
        S.kind = kind; S.sel = id;
        fold.open(groupOf(kind, id));
    });
}

// undefined／空字串＝拿掉選填欄位
export function set(k, v)
{
    commit(() => {
        const e = cur();
        if (v === undefined || (v === '' && ['old', 'usage', 'grid'].includes(k))) delete e[k];
        else e[k] = v;
    });
}

// 改名連引用一起改（圖檔 ← prefab 的 imgs、分組 ← 圖檔的 sheet）；位置不變
export function rename(kind, from, to)
{
    to = to.trim();
    if (!to || to === from) return render();
    if (!ID.test(to)) {render(); return showWarn('id 只能用小寫英數、- 和 _');}
    if (to in S.data[kind]) {render(); return showWarn(`「${to}」已經有了`);}
    commit(() => {
        S.data[kind] = Object.fromEntries(Object.entries(S.data[kind]).map(([k, v]) => [k === from ? to : k, v]));
        if (kind === 'images') for (const p of Object.values(S.data.prefabs)) p.imgs = p.imgs.map(k => k === from ? to : k);
        if (kind === 'sheets') for (const i of Object.values(S.data.images)) if (i.sheet === from) i.sheet = to;
        S.sel = to;
    });
}

export function remove(kind, id)
{
    const users = kind === 'images' ? usersOf(id) : kind === 'sheets' ? imagesOf(id) : [];
    if (users.length) return showWarn(`「${id}」還有人用，不能刪：${users.join('、')}`);
    commit(() => {delete S.data[kind][id]; S.sel = null;});
}

// 圖檔在分組裡的順序＝images 的順序，跟同組的前／後一張對調
export function moveImage(key, d)
{
    const list = imagesOf(S.data.images[key].sheet), other = list[list.indexOf(key) + d];
    if (!other) return;
    commit(() => {
        const swap = {[key]: other, [other]: key};
        S.data.images = Object.fromEntries(Object.keys(S.data.images).map(k => swap[k] ?? k).map(k => [k, S.data.images[k]]));
    });
}

// ---------- 畫面 ----------
const groupOf = (kind, id) => {
    const e = S.data[kind][id];
    return kind === 'prefabs' ? e.grp || '未分類' : kind === 'images' ? S.data.sheets[e.sheet]?.lab ?? '沒有分組' : '全部';
};
const FILTERS = {'': '全部', todo: '還沒完成', done: '已完成', new: '新做的', warn: '有問題的 ⚠'};

function match(kind, id)
{
    const e = S.data[kind][id], q = S.search.toLowerCase();
    if (q && !`${id}\n${e.lab}\n${e.des ?? ''}`.toLowerCase().includes(q)) return false;
    if (S.filter === 'todo') return state(kind, id)[0] !== 'ok';
    if (S.filter === 'done') return state(kind, id)[0] === 'ok';
    if (S.filter === 'new') return kind === 'prefabs' ? e.mode === 'new' : kind === 'images' ? !e.old : false;
    if (S.filter === 'warn') return warns(kind, id).length > 0;
    return true;
}
const shown = () => Object.keys(S.data[S.kind]).filter(id => match(S.kind, id));

const stEl = (kind, id) => {
    const w = warns(kind, id), [c, t] = state(kind, id);
    return h('span', {class: `st ${w.length ? 'bad' : c}`, title: w.join('\n')}, w.length ? `⚠ ${t}` : t);
};
const blank = (size, t) => h('span', {class: 'none', style: `width:${size}px;height:${size}px`}, t);
const newPic = (key, size) => imageDone(key) ? IC.iconEl(key, size) : blank(size, '還沒圖');
const oldPic = (key, size) => S.data.images[key]?.old ? IC.iconEl(S.data.images[key].old, size) : blank(size, '沒有');
const link = (kind, id) => h('a', {title: id, onclick: () => go(kind, id)}, S.data[kind][id] ? `${S.data[kind][id].lab}　${id}` : `⚠ ${id}`);
const lines = (list) => h('div', {class: 'links'}, list.map(x => h('div', null, x)));

function drawList()
{
    const groups = new Map();
    for (const id of shown())
    {
        const g = groupOf(S.kind, id);
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(id);
    }
    return [...groups].flatMap(([g, ids]) => {
        const searching = !!S.search || !!S.filter, open = S.kind === 'sheets' || !fold.folded(g, searching);
        const toggled = () => {if (cur() && fold.folded(groupOf(S.kind, S.sel), searching)) S.sel = null; render();};
        return [
            S.kind !== 'sheets' && fold.head(g, `${g}（${ids.length}）`, [...groups.keys()], toggled, searching),
            open && ids.map(id => h('div', {class: `item${S.sel === id ? ' sel' : ''}`, dataset: {id}, onclick: () => go(S.kind, S.sel === id ? null : id)},
                h('span', {class: 'id'}, S.data[S.kind][id].lab), h('span', {class: 'lab'}, id), stEl(S.kind, id))),
        ].filter(Boolean).flat();
    });
}

const table = (heads, rows) => h('table', {class: 'grid'}, h('thead', null, h('tr', null, heads.map(t => h('th', null, t)))), h('tbody', null, rows.map(r => h('tr', null, r.map(c => c?.tagName === 'TD' ? c : h('td', null, c))))));
const sizeOf = (i) => `${i.w}×${i.h}`;

function drawTable()
{
    const D = S.data, ids = shown(), all = Object.keys(D[S.kind]);
    const done = all.filter(id => state(S.kind, id)[0] === 'ok').length;
    const bar = h('div', {class: 'bar2'},
        h('b', null, `${KINDS[S.kind]} ${all.length} 筆，完成 ${done}`),
        S.kind === 'sheets' && h('details', {class: 'style'}, h('summary', null, '共用畫風（提示詞的 {style}）'),
            h('textarea', {dataset: {k: 'style'}, rows: 10, value: D.style, onchange: (e) => commit(() => {S.data.style = e.target.value;})})));
    const wrap = (t) => h('td', {class: 'wrap'}, t ?? '');
    if (S.kind === 'prefabs')
        return [bar, table(['名稱', '做法', '用途', '佔格', '現在的圖', '需要的圖', '進度', '備註'], ids.map(id => {
            const p = D.prefabs[id];
            return [link('prefabs', id), MODES[p.mode], p.usage ?? '', p.grid ? p.grid.join('×') : '不佔格',
                h('span', {class: 'pair'}, p.imgs.map(k => oldPic(k, 40))), lines(p.imgs.map(k => link('images', k))), stEl('prefabs', id), wrap(p.des)];
        }))];
    if (S.kind === 'images')
        return [bar, table(['名稱', '現在', '新圖', '大小（格）', '用在', '進度', '畫什麼'], ids.map(k => {
            const i = D.images[k];
            return [link('images', k), oldPic(k, 40), newPic(k, 40), sizeOf(i), USES[i.use] ?? i.use, stEl('images', k), wrap(i.des)];
        }))];
    return [bar, table(['名稱', '排列', '內容', '進度', '說明'], ids.map(id => {
        const s = D.sheets[id];
        return [link('sheets', id), `${s.cols} 欄 × ${s.rows} 列`, wrap(imagesOf(id).map(k => D.images[k].lab).join('、')), stEl('sheets', id), wrap(s.des)];
    }))];
}

const text = (k, props) => h('input', {dataset: {k}, value: cur()[k] ?? '', onchange: (e) => set(k, e.target.value.trim()), ...props});
const area = (k, rows = 4) => h('textarea', {dataset: {k}, rows,value: cur()[k] ?? '', onchange: (e) => set(k, e.target.value)});
const num = (k, v, on, step = 1) => h('input', {class: 'num', type: 'number', min: 0, step, dataset: {k}, value: v ?? '', onchange: (e) => {
    const n = e.target.value === '' ? undefined : +e.target.value;
    if (n !== undefined && !(n > 0)) {render(); return showWarn('要填大於 0 的數字');}
    on(n);
}});
const select = (k, opts) => {
    const el = h('select', {dataset: {k}, onchange: (e) => set(k, e.target.value)}, Object.entries(opts).map(([v, t]) => h('option', {value: v}, t)));
    const v = cur()[k] ?? '';
    if (!(v in opts)) el.append(h('option', {value: v}, `⚠ ${v}`));
    el.value = v;
    return el;
};
const row = (t, ...els) => [h('span', {class: 'k'}, t), h('div', null, ...els)];

function head()
{
    const {kind, sel: id} = S, w = warns(kind, id);
    return [
        h('div', {class: 'head'},
            h('span', {class: 'bigid'}, cur().lab || id), stEl(kind, id), h('span', {class: 'grow'}),
            h('button', {onclick: () => go(kind, null)}, '回總表'),
            h('button', {onclick: () => add(kind, id)}, '複製'),
            h('button', {onclick: () => remove(kind, id)}, '刪除')),
        w.length && h('div', {class: 'warns'}, ul(w)),
    ];
}
const idRow = () => row('id', h('input', {dataset: {k: 'id'}, value: S.sel, title: '改名會連引用一起改', onchange: (e) => rename(S.kind, S.sel, e.target.value)}));

function drawPrefab()
{
    const p = cur(), D = S.data;
    const setGrid = (i) => (n) => {
        const g = [...(p.grid ?? [1, 1])];
        g[i] = n;
        set('grid', n === undefined ? undefined : g);
    };
    const adder = h('select', {dataset: {k: 'addImg'}, onchange: (e) => e.target.value && set('imgs', [...p.imgs, e.target.value])},
        h('option', {value: ''}, '＋ 加圖檔…'),
        Object.keys(D.images).filter(k => !p.imgs.includes(k)).map(k => h('option', {value: k}, `${D.images[k].lab}　${k}`)));
    const usages = Object.fromEntries([['', '（沒填）'], ...Object.keys(S.usage).map(u => [u, u])]);
    return [head(), h('div', {class: 'fields'},
        idRow(), row('名稱', text('lab')), row('分組', text('grp')), row('做法', select('mode', MODES)), row('用途 usage', select('usage', usages)),
        row('佔格（寬×高）', num('grid0', p.grid?.[0], setGrid(0)), ' × ', num('grid1', p.grid?.[1], setGrid(1)), h('span', {class: 'dim'}, '　清空＝不佔格')),
        row('需要的圖', h('div', {class: 'chips'}, p.imgs.map(k => h('div', {class: 'chip'},
            h('div', {class: 'pair'}, oldPic(k, 60), '→', newPic(k, 60)), link('images', k),
            h('button', {title: '從這個 prefab 拿掉（圖檔還在）', onclick: () => set('imgs', p.imgs.filter(x => x !== k))}, '拿掉')))), adder),
        row('備註', area('des')))];
}

function drawImage()
{
    const i = cur(), key = S.sel, users = usersOf(key);
    const sheets = Object.fromEntries([['', '（沒有）'], ...Object.entries(S.data.sheets).map(([k, s]) => [k, s.lab])]);
    const pick = async () => {const v = await IC.pickIcon(i.old, {maps: true}); if (v !== null) set('old', v);};
    return [head(), h('div', {class: 'fields'},
        row('現在 → 新圖', h('div', {class: 'pair'}, oldPic(key, 160), '→', newPic(key, 160))),
        idRow(), row('名稱', text('lab')), row('生圖分組', select('sheet', sheets)),
        row('大小（格）', num('w', i.w, (n) => set('w', n), 0.1), ' × ', num('h', i.h, (n) => set('h', n), 0.1), h('span', {class: 'dim'}, '　1 格＝32 px')),
        row('用在', select('use', USES)),
        row('現在的圖', text('old'), ' ', h('button', {onclick: pick}, '選圖…')),
        row('畫什麼', area('des')),
        row('用到的 prefab', users.length ? lines(users.map(id => link('prefabs', id))) : h('span', {class: 'dim'}, '（沒有）')))];
}

function drawSheet()
{
    const s = cur(), list = imagesOf(S.sel);
    const clip = (t, msg) => navigator.clipboard.writeText(t).then(() => status(msg), e => showWarn(`複製失敗：${e.message}`));
    const copy = () => clip(nameTable(S.sel), '已複製名稱表，貼到紙娃娃「分離」');
    const prompt = compose(S.sel);
    return [head(), h('div', {class: 'fields'},
        idRow(), row('名稱', text('lab')),
        row('排列（欄×列）', num('cols', s.cols, (n) => n && set('cols', Math.round(n))), ' × ', num('rows', s.rows, (n) => n && set('rows', Math.round(n)))),
        row('說明', area('des')),
        row('內容', h('div', {class: 'row2'}, h('button', {onclick: copy, title: '給紙娃娃「分離」用'}, '複製名稱表')),
            h('div', {class: 'cells', style: `grid-template-columns: repeat(${s.cols}, 170px); margin-top: 6px`}, list.map((k, n) => h('div', {class: 'chip'},
                h('div', {class: 'pair'}, oldPic(k, 60), '→', newPic(k, 60)), link('images', k),
                h('div', {class: 'row2'},
                    h('button', {title: '往前移', disabled: !n, onclick: () => moveImage(k, -1)}, '←'), h('span', {class: 'dim'}, n + 1),
                    h('button', {title: '往後移', disabled: n === list.length - 1, onclick: () => moveImage(k, 1)}, '→')))))),
        row('提示詞範本', area('prompt', 12), h('div', {class: 'hint'}, '可用 {name} {file} {cols} {rows} {style} {list}，{list}＝上面圖檔的名稱、大小、畫什麼')),
        row('組合結果', h('div', {class: 'row2'},
            h('button', {dataset: {k: 'copyPrompt'}, disabled: !prompt, onclick: () => clip(prompt, '已複製提示詞')}, '複製提示詞'),
            h('button', {disabled: !prompt, title: '圖生出來之後的下一輪再貼', onclick: () => clip(saveCmd(fileOf(S.sel)), '已複製存檔指令')}, '複製存檔指令')),
            h('pre', {class: 'out'}, prompt || '（還沒寫提示詞）')))];
}

function render()
{
    const focus = document.activeElement?.dataset?.k, has = !!S.data;
    $('btnUndo').disabled = !has || S.hi <= 0;
    $('btnRedo').disabled = !has || S.hi >= S.hist.length - 1;
    for (const id of ['btnSave', 'btnReload', 'btnNew']) $(id).disabled = !has;
    $('dirty').hidden = !isDirty();
    SH.setDirty(isDirty());
    $('kinds').replaceChildren(...Object.entries(KINDS).map(([k, t]) => h('button', {class: k === S.kind ? 'on' : null, dataset: {kind: k}, onclick: () => go(k, null)}, t)));
    $('list').replaceChildren(...(has ? drawList() : []));
    const body = !has ? [h('div', {class: 'dim'}, S.root ? '' : '要從 /tools/ 開、選好專案資料夾')]
        : !cur() ? drawTable() : {prefabs: drawPrefab, images: drawImage, sheets: drawSheet}[S.kind]();
    $('view').replaceChildren(...body.flat().filter(Boolean));
    if (focus) document.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
}

// ---------- 事件 ----------
$('filter').replaceChildren(...Object.entries(FILTERS).map(([v, t]) => h('option', {value: v}, t)));
$('filter').onchange = (e) => {S.filter = e.target.value; render();};
$('search').oninput = (e) => {S.search = e.target.value; render();};
$('btnNew').onclick = () => add(S.kind);
$('btnSave').onclick = () => save().catch(e => showWarn(e.message));
$('btnUndo').onclick = undo;
$('btnRedo').onclick = redo;
$('btnReload').onclick = async () => {
    if (isDirty() && await ask('重新讀取', '還沒存檔的修改會不見', [['ok', '重新讀取'], ['cancel', '取消']]) !== 'ok') return;
    load().catch(e => showWarn(e.message));
};
addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 's') {e.preventDefault(); document.activeElement?.blur(); save().catch(x => showWarn(x.message)); return;}
    if (e.target.matches?.('input, textarea, select') || document.querySelector('dialog[open]')) return;
    if (e.ctrlKey && k === 'z' && !e.shiftKey) {e.preventDefault(); undo();}
    if (e.ctrlKey && (k === 'y' || (k === 'z' && e.shiftKey))) {e.preventDefault(); redo();}
});

IC.onReload(render);
SH.onSaved((file) => {
    if (!S.data) return;
    if (['prefab.json', 'usage.json'].includes(file)) loadRefs().then(render, e => showWarn(e.message));
    if (file !== FILE) return;
    if (isDirty()) showWarn(`${FILE} 在別的分頁存過了，存檔時會合併`);
    else load().catch(e => showWarn(e.message));
});
SH.onProject(dir => setRoot(dir).catch(e => showWarn(e.message)));
render();

// 給無頭測試用
window.__art = {S, setRoot, save, commit, undo, redo, add, set, rename, remove, moveImage, state, warns, nameTable, compose, go, render};
