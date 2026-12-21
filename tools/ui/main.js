// 介面分頁：編 public/assets/json/ui.json（docs/ui-editor.md）；左＝面板｜樣板 tag 清單＋節點樹＋檢查、中＝iframe 跑遊戲 /?uilab=1、右＝選中節點的表單
import {$, h, status, showWarn, ask} from '../common/dom.js';
import * as SH from '../common/shell.js';
import {resizeHeight} from '../common/splitter.js';
import {jsonEdit} from '../common/jsonedit.js';
import * as ST from './store.js';
import {SCHEMA, EXT_KEYS, EXT, ROOT, ANCHORS, ALIGNS, COVER_DEF, GROUPS, PADDING, newNode, spaceDef, spaceOwn} from '/src/data/uischema.js';
import {checkUi, scanUiSrc} from '/src/data/uicheck.js';
import {UI, GM} from '/src/core/setting.js';

const KEY_VIEW = 'tools.ui.view';       // {lang, owner, on}：預覽的語言、帶入哪個角色
const VIEW = {lang: 'zh-TW', owner: '', on: false, ...JSON.parse(localStorage.getItem(KEY_VIEW) ?? '{}')};
const saveView = () => localStorage.setItem(KEY_VIEW, JSON.stringify(VIEW));
const ID_RE = /^[A-Za-z_][\w-]*$/;
const S = {
    root: null,
    ui: {panels: {}, templates: {}},
    local: {},
    src: {uses: {}, need: {}},
    issues: [],
    open: [],           // 預覽裡開著的 [{kind, id}]，照開啟順序；樣板獨佔（開著時只有它一個）；只在記憶體，一進來全關
    sel: null,          // 目前面板 {kind:'panel'|'template', id}（節點樹／表單在編的），一定在 open 裡
    path: null,         // 選中的節點：子節點索引陣列，[]＝根
    disk: {ui: {panels: {}, templates: {}}, local: {}},    // 硬碟上的；S.ui／S.local＝硬碟＋所有草稿（compose）
    ready: false,
    drag: null,
    lib: null,          // 元件庫正在拖的 type
    peek: null,         // 元件預覽中的 type（中欄只畫它、右欄是試玩值表單；開著的面板／選取照記著）
};
// 元件預覽的試玩值：每種一份 {type, ...}（只在記憶體），插入（拖曳／右鍵新增）用它；預覽時當成這個 id 的樣板送給 UiLab
const TRY = {};
const PEEK = '·元件';
const trial = (type) => TRY[type] ?? newNode(type);
const frame = $('game');
const put = (box, ...kids) => box.replaceChildren(...kids.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false && c !== 0));

// ---------- 資料存取 ----------
const docOf = (ui, sel = S.sel) => sel ? (sel.kind === 'template' ? ui.templates : ui.panels)[sel.id] : null;
const nodeAt = (doc, path) => path?.reduce((n, i) => n?.children?.[i], doc);
const parentOf = (doc, path) => nodeAt(doc, path.slice(0, -1));
const samePath = (a, b) => a && b && a.join('.') === b.join('.');
const isRoot = (path) => S.sel?.kind === 'panel' && path?.length === 0;
// 路徑段 't'＝進 list 的樣板：[2, TPL, 0]＝第 2 個子節點（list）的樣板根的第 0 個子節點
const TPL = 't';
// 路徑最後一段在哪份資料：doc＝那份的根、p＝doc 裡的路徑、pre＝前面那段（含 TPL，補回完整路徑用）、where＝檢查的 where、tpl＝樣板 id
function loc(ui, path, sel = S.sel)
{
    let doc = docOf(ui, sel), where = sel ? `${sel.kind === 'panel' ? 'panels' : 'templates'}.${sel.id}` : null, base = 0, tpl = null;
    for (let i = 0; doc && i < (path?.length ?? 0); i++)
    {
        if (path[i] !== TPL) continue;
        const list = nodeAt(doc, path.slice(base, i));
        tpl = list?.type === 'list' ? list.item : null;
        doc = tpl ? ui.templates[tpl] : null;
        where = `templates.${tpl}`;
        base = i + 1;
    }
    return {doc, p: path?.slice(base) ?? null, pre: path?.slice(0, base) ?? [], where, tpl};
}
const nodeIn = (ui, path) => {const l = loc(ui, path); return l.doc ? nodeAt(l.doc, l.p) : undefined;};
const preKey = (path) => loc(S.ui, path).pre.join('.');
// 這份資料的根（面板根或樣板根）：不能上移／刪除／拖
const isDocRoot = (path) => !!path && (!path.length || path.at(-1) === TPL);
const canKids = (n, path) => isRoot(path) || !!SCHEMA[n?.type]?.kids;
const spaceNames = () => {
    const out = [];
    const walk = (o, pre) => {for (const [k, v] of Object.entries(o)) {if (v && typeof v === 'object' && !('left' in v || 'item' in v || 'top' in v)) walk(v, `${pre}${k}.`); else out.push(pre + k);}};
    walk(UI.SPACE, '');
    return out;
};

// ---------- 草稿：每個面板／樣板自己一份，按儲存才寫檔 ----------
// st＝{where, data, base（開始改時硬碟那筆＝存檔時的衝突檢查）, saved（上次存的＝判斷未存）,
//      locals:{key:{from, to}}（掛在這份底下的 local.json lab，只留跟硬碟不同的）, undo, redo, savedAt}
const DOCS = new Map();
const str = (v) => v === undefined ? null : JSON.stringify(v);
const whereOf = (kind, id) => `${kind === 'panel' ? 'panels' : 'templates'}.${id}`;
const splitW = (w) => {const i = w.indexOf('.'); return [w.slice(0, i), w.slice(i + 1)];};
const diskDoc = (w) => {const [k, id] = splitW(w); return S.disk.ui[k]?.[id];};
const diskLab = (key) => S.disk.local[key]?.lab;
const isDirty = (st) => str(st.data) !== st.saved || Object.keys(st.locals).length > 0;
const isStale = (st) => isDirty(st) && ((str(st.data) !== st.saved && str(diskDoc(st.where)) !== st.base) || Object.entries(st.locals).some(([k, e]) => diskLab(k) !== e.from));
const dirtyDocs = () => [...DOCS.values()].filter(isDirty);
const curWhere = () => S.sel ? loc(S.ui, S.path ?? []).where : null;
const stepsOf = (st) => st.savedAt < 0 ? st.undo.length : Math.abs(st.undo.length - st.savedAt);
const newSt = (w, d, base) => ({where: w, data: d, base, saved: base, locals: {}, undo: [], redo: [], savedAt: 0});
function stOf(w)
{
    if (!DOCS.has(w)) DOCS.set(w, newSt(w, structuredClone(diskDoc(w)), str(diskDoc(w))));
    return DOCS.get(w);
}
const pruneLocals = (st) => {for (const [k, e] of Object.entries(st.locals)) if (e.to === diskLab(k)) delete st.locals[k];};
const snap = (st) => ({doc: str(st.data), locals: structuredClone(st.locals)});
function pushStep(st, before, merge)
{
    const last = st.undo.at(-1);
    if (merge && last?.merge === merge && !st.redo.length) last.after = snap(st);
    else
    {
        if (st.undo.length < st.savedAt) st.savedAt = -1;
        st.undo.push({before, after: snap(st), sel: S.sel, path: S.path, merge});
    }
    st.redo = [];
}

// S.ui／S.local＝硬碟的照原本順序換成草稿、新的接在後面；local.json 疊上所有草稿改的 lab
function compose()
{
    const ui = {panels: {}, templates: {}};
    for (const k of ['panels', 'templates'])
    {
        for (const [id, d] of Object.entries(S.disk.ui[k])) ui[k][id] = DOCS.get(`${k}.${id}`)?.data ?? d;
        for (const st of DOCS.values())
        {
            const [kk, id] = splitW(st.where);
            if (kk === k && !(id in ui[k]) && st.data !== undefined) ui[k][id] = st.data;
        }
    }
    const local = structuredClone(S.disk.local);
    for (const st of DOCS.values()) for (const [k, e] of Object.entries(st.locals)) local[k] = {...local[k], lab: e.to};
    S.ui = ui;
    S.local = local;
}

// 硬碟換了：沒改過的那份跟著硬碟（undo 清掉），改過的留著（硬碟那筆變了＝⚠）
function applyDisk(ui, local)
{
    S.disk = {ui, local};
    for (const [w, st] of [...DOCS])
    {
        pruneLocals(st);
        const ds = str(diskDoc(w));
        if (str(st.data) !== st.saved || ds === st.saved) continue;
        if (ds === null) {if (!Object.keys(st.locals).length) DOCS.delete(w); continue;}
        Object.assign(st, newSt(w, JSON.parse(ds), ds), {locals: st.locals});
    }
}

// fn(ui) 改一份 S.ui 的副本，有變的那幾份各自進自己的草稿＋undo；merge：同一個東西連續改併成一步
function edit(fn, msg, merge = null)
{
    try
    {
        const ui = structuredClone(S.ui), refs = foldRefs(ui);
        if (fn(ui) === false) {status('沒有修改'); return false;}
        let n = 0;
        for (const k of ['panels', 'templates']) for (const [id, d] of Object.entries(ui[k]))
        {
            if (str(d) === str(S.ui[k][id])) continue;
            const w = `${k}.${id}`;
            n++;
            if (!(id in S.ui[k])) {DOCS.set(w, newSt(w, d, null)); continue;}
            const st = stOf(w), before = snap(st);
            st.data = d;
            pushStep(st, before, merge);
        }
        if (!n) {status('沒有修改'); return false;}
        remapFold(ui, refs);
        if (msg) status(msg);
        refresh();
        return true;
    }
    catch (e) {showWarn(e.message); return false;}
}

// local.json 的 lab 掛在 w 這份草稿底下；同一個 key 已經掛在別份＝擋
const ownerOf = (key, st) => [...DOCS.values()].find(o => o !== st && key in o.locals);
function editLocal(w, key, v, msg)
{
    const st = stOf(w), other = ownerOf(key, st);
    if (other) {showWarn(`local.json 的 ${key} 在 ${splitW(other.where)[1]} 的草稿裡改過了，先儲存或取消它`); return false;}
    // before 明寫這個 key 原本的字：存檔後硬碟變了，undo 才退得回去
    const before = snap(st);
    before.locals[key] ??= {from: diskLab(key), to: diskLab(key)};
    if (v === diskLab(key)) delete st.locals[key];
    else st.locals[key] = {from: st.locals[key]?.from ?? diskLab(key), to: v};
    if (st.locals[key]?.to === before.locals[key].to) {status('沒有修改'); return false;}
    pushStep(st, before, null);
    status(msg);
    refresh();
    return true;
}

// 作用在 w（預設＝目前的：選中的節點在樣板子樹＝那個樣板）
function undoRedo(back, w = curWhere())
{
    closeCat();
    const st = w && DOCS.get(w);
    const from = st ? (back ? st.undo : st.redo) : [];
    const step = from.at(-1);
    if (!step) {status(back ? '沒有可以退的' : '沒有可以重做的'); return;}
    const s = back ? step.before : step.after;
    const taken = Object.keys(s.locals).find(k => ownerOf(k, st));
    if (taken) {showWarn(`local.json 的 ${taken} 在 ${splitW(ownerOf(taken, st).where)[1]} 的草稿裡改過了，先儲存或取消它`); return;}
    st.data = JSON.parse(s.doc);
    st.locals = Object.fromEntries(Object.entries(s.locals).map(([k, e]) => [k, {...e, from: diskLab(k)}]));
    pruneLocals(st);
    (back ? st.redo : st.undo).push(from.pop());
    status(back ? '已復原' : '已重做');
    if (step.sel && docOf(S.ui, step.sel)) select(step.sel, step.path, true);
    else refresh();
}

// 存一份：硬碟現讀，只換這一筆（其他照硬碟）；硬碟那筆在別處改過＝問覆蓋；local.json 只寫這份改的 key
async function saveDoc(st)
{
    if (!isDirty(st)) return true;
    const [k, id] = splitW(st.where);
    const bad = jsonDraftsOf(st.where);
    if (bad.length)
    {
        if (await ask('儲存', `${id} 有 ${bad.length} 個節點的 JSON 有錯還沒套用`, [['ok', '丟掉繼續存'], ['', '取消']]) !== 'ok') return false;
        bad.forEach(key => JDRAFT.delete(key));
    }
    try
    {
        const ui = await ST.read(), ds = str(ui[k][id]), cur = str(st.data);
        if (cur !== st.saved && ds !== st.base && ds !== cur
            && await ask('儲存', `${id} 在硬碟上已經在別處改過了`, [['ok', '覆蓋'], ['', '取消']]) !== 'ok') return false;
        const local = await ST.readJson(ST.LOCAL);
        const clash = Object.entries(st.locals).filter(([key, e]) => local[key]?.lab !== e.from && local[key]?.lab !== e.to).map(([key]) => key);
        let mine = true;
        if (clash.length)
        {
            const r = await ask('儲存', `local.json 的 ${clash.join('、')} 在別處也改過了`, [['mine', '用我的'], ['disk', '用硬碟的'], ['', '取消']]);
            if (!r) return false;
            mine = r === 'mine';
        }
        if (ds !== cur) await ST.edit(u => {u[k][id] = st.data;});
        const keys = Object.entries(st.locals).filter(([key]) => mine || !clash.includes(key));
        if (keys.length) await ST.edit(l => {for (const [key, e] of keys) l[key] = {...l[key], lab: e.to};}, ST.LOCAL);
        if (!mine) for (const key of clash) delete st.locals[key];
        st.base = st.saved = cur;
        st.savedAt = st.undo.length;
        status(`已儲存 ${id}`);
        return true;
    }
    catch (e) {showWarn(`存 ${id} 失敗：${e.message}`); return false;}
}

async function save(sts)
{
    for (const st of sts) if (!await saveDoc(st)) break;
    await reload(true);
}
const saveAll = () => save(dirtyDocs());

async function cancelDoc(st)
{
    const id = splitW(st.where)[1], n = stepsOf(st);
    const what = st.saved === null ? '（新的，還沒存過）' : n ? `（${n} 步）` : '';
    if (await ask('取消', `放棄 ${id} 的修改？${what}`, [['ok', '放棄'], ['', '保留']]) !== 'ok') return;
    DOCS.delete(st.where);
    jsonDraftsOf(st.where).forEach(key => JDRAFT.delete(key));
    status(`已放棄 ${id} 的修改`);
    await reload(true);
}

// ---------- 預覽（UiLab） ----------
// 帶入角色要有面板 class（src/ui 裡寫 {ui:'<id>'} 的檔），樣板沒有
const clsOf = (o) => o?.kind === 'panel' ? S.src.uses[o.id]?.[0] ?? null : null;
function syncGame()
{
    $('chkOwner').disabled = !!S.peek;
    $('selOwner').disabled = !!S.peek || !VIEW.on;
    if (!S.ready) return;
    if (S.peek)
    {
        frame.contentWindow.postMessage({ul: 'load', ui: {...S.ui, templates: {...S.ui.templates, [PEEK]: trial(S.peek)}}, local: S.local,
                                         sel: [], cur: PEEK, open: [{kind: 'template', id: PEEK, cls: null}], owner: null, lib: true}, '*');
        return;
    }
    const real = VIEW.on && VIEW.owner;
    frame.contentWindow.postMessage({ul: 'load', ui: S.ui, local: S.local, sel: S.path, cur: S.sel?.id ?? null,
                                     open: S.open.map(o => ({...o, cls: real ? clsOf(o) : null})),
                                     owner: real ? VIEW.owner : null}, '*');
}
const syncSel = () => S.ready && frame.contentWindow.postMessage({ul: 'select', path: S.path}, '*');
const sameDoc = (a, b) => !!a && !!b && a.kind === b.kind && a.id === b.id;
const isOpen = (sel) => S.open.some(o => sameDoc(o, sel));

addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data?.ul) return;
    const m = e.data;
    if (m.ul === 'ready')
    {
        S.ready = true;
        frame.contentWindow.postMessage({ul: 'bg', color: $('selBg').value}, '*');
        if (VIEW.lang !== 'zh-TW') frame.contentWindow.postMessage({ul: 'lang', code: VIEW.lang}, '*');
        if (S.cam && !S.cam.fit) frame.contentWindow.postMessage({...S.cam, ul: 'view'}, '*');
        syncGame();
    }
    else if (m.ul === 'view')
    {
        if (!S.ready) return;
        S.cam = m;
        $('zoomPct').textContent = `${Math.round(m.zoom * 100)}%`;
    }
    else if (m.ul === 'error') showWarn(m.msg);
    else if (m.ul === 'info') status(m.msg);
    else if (S.peek)
    {
        // 元件預覽：只有根（選取釘在根、拉把手／雙擊改試玩值），其他（點列、右鍵、搬移）不理
        if (m.ul === 'pick') frame.contentWindow.postMessage({ul: 'select', path: []}, '*');
        else if (m.ul === 'size' && !m.path.length) setTry(m.size);
        else if (m.ul === 'dbl' && !m.path.length) peekText();
    }
    else if (m.ul === 'built')
    {
        if (!VIEW.on || !S.open.length) return;
        const shell = S.open.filter(o => !m.real.includes(o.id));
        if (shell.length) status(shell[0].kind === 'template' ? '樣板只能看空殼' : `沒有面板 class 用 ${shell.map(o => o.id).join('、')}，只能看空殼`);
    }
    else if (m.ul === 'pick') {adoptCur(m.id); selectNode(m.path);}
    else if (m.ul === 'menu')
    {
        adoptCur(m.id);
        selectNode(m.path);
        const r = frame.getBoundingClientRect();
        nodeMenu({clientX: r.left + m.x, clientY: r.top + m.y}, m.path);
    }
    else if (m.ul === 'move') moveTo(m.from, m.to, m.index, m.offset);
    else if (m.ul === 'add') addAt(m.type, m.to, m.index, m.offset);
    else if (m.ul === 'size') setSize(m.path, m.size);
    else if (m.ul === 'dbl') {adoptCur(m.id); editText(m.path);}
});

// 畫面上拖曳：from 搬進 to（容器）的第 index 個前面（index 是搬之前的索引；超過＝最後）
async function moveTo(from, to, index, offset)
{
    if (isDocRoot(from) || preKey(from) !== preKey(to)) {status('面板跟樣板之間不能搬'); return;}
    let newPath = null;
    await edit(ui => {
        const {doc, p, pre} = loc(ui, from), src = nodeAt(doc, p), parent = nodeAt(doc, loc(ui, to).p);
        if (!src || !parent) return false;
        const before = parent.children?.[index] ?? null;
        if (before === src) {
            if (!offset) return false;
            Object.assign(src, offset);
            newPath = from;
            return;
        }
        if (offset) {
            delete src.align;
            delete src.padding;
            delete src.expand;
            Object.assign(src, offset);
        }
        const sp = parentOf(doc, p);
        sp.children.splice(p.at(-1), 1);
        if (!sp.children.length && sp !== parent) delete sp.children;
        parent.children ??= [];
        const at = before ? parent.children.indexOf(before) : parent.children.length;
        parent.children.splice(at, 0, src);
        newPath = [...pre, ...pathOf(doc, src)];
    }, '已搬移');
    if (newPath) selectNode(newPath);
}

// 畫面上拉把手：size＝{width?, height?}
async function setSize(path, size)
{
    await edit(ui => {
        const n = nodeIn(ui, path);
        if (!n) return false;
        Object.assign(n, size);
    }, `已改大小 ${Object.entries(size).map(([k, v]) => `${k}=${v}`).join(' ')}`);
}

// 雙擊文字：text＝改這裡的原文；lab＝改 local.json 那個 key 的字（共用的地方一起變）或改成這裡自己的 text
async function editText(path)
{
    const n = nodeIn(S.ui, path);
    if (!n || !('lab' in (SCHEMA[n.type]?.params ?? {}))) return;
    if (n.lab)
    {
        let uses = 0;
        eachNode(S.ui, x => {if (x.lab === n.lab) uses++;});
        const inp = h('input', {type: 'text', value: S.local[n.lab]?.lab ?? '', style: 'width: 280px'});
        setTimeout(() => {inp.focus(); inp.select();});
        const how = await ask('改文字', [
            h('div', null, `lab＝${n.lab}（local.json；ui.json 裡共用 ${uses} 處，程式裡也可能用到）`),
            h('label', null, '文字', inp),
        ], [['local', `改 local.json（${uses} 處一起變）`], ['own', '改成這裡自己的文字'], ['', '取消']]);
        const v = inp.value.trim();
        if (!how || !v) return;
        if (how === 'local')
        {
            if (!S.local[n.lab]) {showWarn(`local.json 沒有 ${n.lab}`); return;}
            editLocal(loc(S.ui, path).where, n.lab, v, `已改 local.json 的 ${n.lab}（未存）`);
        }
        else await edit(ui => {const x = nodeIn(ui, path); delete x.lab; x.text = v;}, '已改成這裡自己的文字');
        return;
    }
    const inp = h('input', {type: 'text', value: n.text ?? '', style: 'width: 280px'});
    setTimeout(() => {inp.focus(); inp.select();});
    inp.onkeydown = (e) => {if (e.key === 'Enter') {e.preventDefault(); $('dlgAsk').close('ok');}};
    if (await ask('改文字', [h('label', null, '原文', inp)], [['ok', '確定'], ['', '取消']]) !== 'ok') return;
    await setField('text', inp.value === '' ? undefined : inp.value);
}

function reloadGame()
{
    S.ready = false;
    frame.src = `/?uilab=1&t=${Date.now()}`;
}

// ---------- 開著的面板／目前面板 ----------
// 打開（沒開的話）並設為目前；樣板獨佔：開樣板＝其他全關、開面板＝樣板關掉
// add＝加開（其他留著，樣板照樣獨佔）；沒有＝只留它
function select(sel, path = sel ? [] : null, add = false)
{
    S.peek = null;
    if (sel && !add) S.open = [sel];
    else if (sel && !isOpen(sel)) S.open = sel.kind === 'template' ? [sel] : [...S.open.filter(o => o.kind === 'panel'), sel];
    S.sel = sel;
    S.path = path;
    refresh();
}

// 關掉；關的是目前面板＝剩下最後打開的接手（都沒了＝節點樹／表單清空）
function closeDoc(sel)
{
    S.peek = null;
    S.open = S.open.filter(o => !sameDoc(o, sel));
    if (sameDoc(S.sel, sel))
    {
        S.sel = S.open.at(-1) ?? null;
        S.path = S.sel ? [] : null;
    }
    refresh();
}

// 開著的切成目前（不重建預覽）
function switchTo(sel, path = [])
{
    S.sel = S.open.find(o => sameDoc(o, sel));
    S.path = path;
    renderList();
    renderTree();
    renderForm();
    if (S.ready) frame.contentWindow.postMessage({ul: 'cur', id: S.sel.id, path}, '*');
}

// 預覽上點到別的面板：UiLab 已經切了，這裡跟上
function adoptCur(id)
{
    if (!id || S.sel?.id === id) return;
    const o = S.open.find(x => x.id === id);
    if (!o) return;
    S.sel = o;
    S.path = [];
    renderList();
}

// 點：關著的＝只開它、開著的＝關掉它；Ctrl＋點：關著的＝加開、開著的＝切成目前（不關）
function clickDoc(sel, ctrl = false)
{
    const peeked = !!S.peek;
    S.peek = null;
    if (!isOpen(sel)) select(sel, [], ctrl);
    else if (!ctrl) closeDoc(sel);
    else if (!sameDoc(S.sel, sel)) switchTo(sel);
    else if (peeked) refresh();
}

// ---------- 元件預覽 ----------
// 點元件庫的列＝進／出（再點同一個＝離開）；離開＝開著的面板、選取照原樣回來
function peek(type)
{
    closeCat();
    S.peek = type && S.peek !== type ? type : null;
    if (S.peek && SCHEMA[S.peek].kids && !trial(S.peek).children?.length) status('空容器：插進面板後再放子節點');
    renderList();
    renderTree();
    renderForm();
    syncGame();
}

// 試玩值：patch 的 undefined＝刪掉那個 key
function setTry(patch)
{
    const n = structuredClone(trial(S.peek));
    for (const [k, v] of Object.entries(patch)) {if (v === undefined) delete n[k]; else n[k] = v;}
    TRY[S.peek] = n;
    renderForm();
    syncGame();
}

// 雙擊：改試玩值的 text（lab 換成 text，不碰 local.json）
async function peekText()
{
    const n = trial(S.peek);
    if (!('text' in (SCHEMA[n.type]?.params ?? {}))) return;
    const inp = h('input', {type: 'text', value: n.text ?? (n.lab ? S.local[n.lab]?.lab ?? '' : ''), style: 'width: 280px'});
    setTimeout(() => {inp.focus(); inp.select();});
    inp.onkeydown = (e) => {if (e.key === 'Enter') {e.preventDefault(); $('dlgAsk').close('ok');}};
    if (await ask('改文字（試玩）', [h('label', null, '原文', inp)], [['ok', '確定'], ['', '取消']]) !== 'ok' || !S.peek) return;
    setTry({lab: undefined, text: inp.value === '' ? undefined : inp.value});
}

// ---------- 選取 ----------

function selectNode(path)
{
    S.path = path;
    if (S.peek) {S.peek = null; renderList(); syncGame();}
    renderTree();
    renderForm();
    syncSel();
}

// ---------- 左欄：清單 ----------
// tag 面板｜樣板｜元件：手動點只換清單；目前的換人且是另一種＝自動切一次（手動切走後目前的沒換人就不拉回；在元件 tag 不切）；記 tools.ui.tab
const KEY_TAB = 'tools.ui.tab';
const TABS = ['panel', 'template', 'lib'];
let TAB = (() => {try {const t = localStorage.getItem(KEY_TAB); return TABS.includes(t) ? t : 'panel';} catch {return 'panel';}})();
let tabFor = null;
function setTab(kind)
{
    TAB = kind;
    try {localStorage.setItem(KEY_TAB, kind);}
    catch {}
}
// 面板／樣板清單的順序：file＝ui.json 的順序、name＝照 id（不分大小寫），兩種共用一個，記 tools.ui.sort
const KEY_SORT = 'tools.ui.sort';
let SORT = (() => {try {return localStorage.getItem(KEY_SORT) === 'name' ? 'name' : 'file';} catch {return 'file';}})();
const byName = (a, b) => a.localeCompare(b, undefined, {sensitivity: 'base'});
function toggleSort()
{
    SORT = SORT === 'name' ? 'file' : 'name';
    try {localStorage.setItem(KEY_SORT, SORT);}
    catch {}
    renderList();
}

function renderList()
{
    const curKey = S.sel ? whereOf(S.sel.kind, S.sel.id) : null;
    if (curKey !== tabFor)
    {
        tabFor = curKey;
        if (S.sel && S.sel.kind !== TAB && TAB !== 'lib') setTab(S.sel.kind);
    }
    const bad = (kind, id) => S.issues.some(x => x.where === `${kind === 'panel' ? 'panels' : 'templates'}.${id}`);
    const ids = (obj) => SORT === 'name' ? Object.keys(obj).sort(byName) : Object.keys(obj);
    const rows = (kind, obj) => ids(obj).map(id => {
        const cur = sameDoc(S.sel, {kind, id}), open = isOpen({kind, id});
        const st = DOCS.get(whereOf(kind, id)), dirty = !!st && isDirty(st);
        const files = dirty && [str(st.data) !== st.saved && 'ui.json', Object.keys(st.locals).length && `local.json（${Object.keys(st.locals).join('、')}）`].filter(Boolean).join('、');
        const btn = (cls, text, fn) => h('button', {class: cls, onclick: (e) => {e.stopPropagation(); fn();}}, text);
        return h('div', {
            class: `item${cur ? ' sel' : open ? ' open' : ''}`,
            dataset: {kind, id},
            title: cur ? '點一下＝關掉（最後打開的接手）' : open ? '點一下＝關掉；Ctrl＋點＝切成目前' : kind === 'template' ? '點一下＝打開（樣板獨佔：其他都會關掉）' : '點一下＝只開它（其他關掉）；Ctrl＋點＝加開',
            onclick: (e) => clickDoc({kind, id}, e.ctrlKey),
            oncontextmenu: (e) => {e.preventDefault(); docMenu(e, kind, id);},
        }, h('span', {class: 'id'}, id), bad(kind, id) && h('span', {class: 'mark wmark'}, '⚠'),
            dirty && h('span', {class: 'dirty', title: `未存：${files}`}, '●'),
            dirty && isStale(st) && h('span', {class: 'mark stale', title: '硬碟上已在別處改過，儲存時會問'}, '⚠'),
            h('span', {class: 'grow'}),
            kind === 'template' && gotoBtn(id),
            dirty && btn('save', '儲存', () => save([st])),
            dirty && btn('cancel', '取消', () => cancelDoc(st)));
    });
    const tab = (kind, label) => {
        const key = kind === 'panel' ? 'panels' : 'templates', on = TAB === kind;
        const dirty = dirtyDocs().some(st => st.where.startsWith(`${key}.`));
        const warn = S.issues.some(x => x.where?.startsWith(`${key}.`));
        const other = !on && S.open.some(o => o.kind === kind && !sameDoc(o, S.sel));
        return h('button', {
            class: `tab${on ? ' on' : ''}`, dataset: {tab: kind},
            title: [`${label}清單`, dirty && '有未存', warn && '有檢查問題', other && '預覽裡還開著'].filter(Boolean).join('；'),
            onclick: () => {if (!on) {setTab(kind); renderList();}},
        }, label, h('span', {class: 'n'}, String(Object.keys(S.ui[key]).length)),
            dirty && h('span', {class: 'tdirty'}, '●'), warn && h('span', {class: 'twarn'}, '⚠'), other && h('span', {class: 'topen'}, '◦'));
    };
    put($('ldocs'),
        h('div', {class: 'sec'}, tab('panel', '面板'), tab('template', '樣板'),
            h('button', {class: `tab${TAB === 'lib' ? ' on' : ''}`, dataset: {tab: 'lib'}, title: '元件庫：點一下＝預覽＋看參數，拖進預覽或節點樹＝插入',
                onclick: () => {if (TAB !== 'lib') {setTab('lib'); renderList();}}}, '元件'),
            h('span', {class: 'grow'}),
            dirtyDocs().length >= 2 && h('button', {id: 'btnSaveAll', title: '儲存所有沒存的面板／樣板', onclick: saveAll}, '全部儲存'),
            TAB !== 'lib' && h('button', {id: 'btnSort', title: SORT === 'name' ? '目前：照名字排；點一下＝改照檔案順序' : '目前：照檔案順序；點一下＝改照名字排', onclick: toggleSort}, SORT === 'name' ? 'A↓' : '⇅'),
            TAB === 'panel' ? h('button', {title: '新增面板', onclick: () => newDoc('panel')}, '＋')
                : TAB === 'template' ? h('button', {title: '新增樣板（list 的項目）', onclick: () => newDoc('template')}, '＋') : null),
        TAB === 'panel' ? rows('panel', S.ui.panels) : TAB === 'template' ? rows('template', S.ui.templates) : libRows());
}

// ---------- 左欄：元件庫 ----------
// 分組可摺疊（記 tools.ui.libFold）；拖＝dataTransfer 帶 LIB_MIME（預覽 iframe 也認），點＝元件預覽（peek）
const LIB_MIME = 'application/x-uinode';
const KEY_LIBFOLD = 'tools.ui.libFold';
const LIBFOLD = new Set((() => {try {return JSON.parse(localStorage.getItem(KEY_LIBFOLD)) ?? [];} catch {return [];}})());
const ICON = {panel: '▭', overlap: '⧉', list: '☰', custom: '◌', scroll: '⇕', fix: '⤶', spacer: '↔', tabs: '⊤', text: 'T', button: '⏺', rect: '■', pic: '▣', top: '▔',
              slider: '⊸', progress: '▰', storage: '⊞', equip: '⛨', doll: '☺', abslot: '✦', matgrid: '⊡', craftslot: '⇨'};
function libRows()
{
    const fold = (g) => {
        LIBFOLD.has(g) ? LIBFOLD.delete(g) : LIBFOLD.add(g);
        try {localStorage.setItem(KEY_LIBFOLD, JSON.stringify([...LIBFOLD]));}
        catch {}
        renderList();
    };
    return GROUPS.map(([g, types]) => [
        h('div', {class: 'libgrp', dataset: {grp: g}, onclick: () => fold(g)}, h('span', {class: 'farrow'}, LIBFOLD.has(g) ? '▸' : '▾'), g, h('span', {class: 'n'}, String(types.length))),
        !LIBFOLD.has(g) && types.map(t => h('div', {
            class: `item lib${S.peek === t ? ' sel' : ''}`, dataset: {type: t}, draggable: 'true',
            title: `${t}：${SCHEMA[t].des ?? ''}\n點一下＝預覽＋看參數（再點一下／Esc 離開）；拖進預覽或節點樹＝插入${TRY[t] ? '（用調過的試玩值）' : ''}`,
            onclick: () => peek(t),
            ondragstart: (e) => {S.lib = t; libHint = false; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(LIB_MIME, t); e.dataTransfer.setData('text/plain', t);},
            ondragend: () => {S.lib = null; clearDrop();},
        }, h('span', {class: 'licon'}, ICON[t] ?? '·'), h('span', {class: 't'}, t), h('span', {class: 'des'}, SCHEMA[t].des ?? ''))),
    ]);
}

// 面板裡用樣板 id 的 list：[{panel, path}]（path＝list 的路徑），照面板順序
function tplUses(id)
{
    const out = [];
    for (const [panel, doc] of Object.entries(S.ui.panels))
    {
        const walk = (n, p) => {if (n.type === 'list' && n.item === id) out.push({panel, path: p}); (n.children ?? []).forEach((c, i) => walk(c, [...p, i]));};
        walk(doc, []);
    }
    return out;
}

// ↗ 面板：打開第一個用它的面板、選中樣板根（不動左欄點＝開關的規則）
function gotoBtn(id)
{
    const uses = tplUses(id);
    if (!uses.length) return null;
    return h('button', {class: 'goto', title: `打開用它的面板 ${uses[0].panel}、選中樣板${uses.length > 1 ? `（共 ${uses.length} 個 list 用）` : ''}`,
        onclick: (e) => {e.stopPropagation(); const u = uses[0]; select({kind: 'panel', id: u.panel}, [...u.path, TPL]);}},
        `↗${uses.length > 1 ? ` ×${uses.length}` : ''}`);
}

async function askId(title, def = '')
{
    const inp = h('input', {type: 'text', value: def, style: 'width: 240px'});
    setTimeout(() => {inp.focus(); inp.select();});
    inp.onkeydown = (e) => {if (e.key === 'Enter') {e.preventDefault(); $('dlgAsk').close('ok');}};
    if (await ask(title, [h('label', null, 'id', inp)], [['ok', '確定'], ['', '取消']]) !== 'ok') return null;
    const id = inp.value.trim();
    if (!ID_RE.test(id)) {showWarn(`id「${id}」只能用英數、_、-，開頭不能是數字`); return null;}
    return id;
}

async function newDoc(kind)
{
    const id = await askId(kind === 'panel' ? '新增面板' : '新增樣板');
    if (!id) return;
    const key = kind === 'panel' ? 'panels' : 'templates';
    if (S.ui[key][id]) {showWarn(`已經有 ${id}`); return;}
    const def = kind === 'panel' ? {anchor: 'center-center', orientation: 'y', space: 'FRAME', bg: true, children: []} : {type: 'panel', orientation: 'x', children: []};
    if (await edit(ui => {ui[key][id] = def;}, `已新增 ${id}`)) select({kind, id});
}

function docMenu(e, kind, id)
{
    menu(e, [
        ['改名…', () => renameDoc(kind, id)],
        ['複製…', () => copyDoc(kind, id)],
        null,
        ['刪除', () => deleteDoc(kind, id)],
    ]);
}

const renameIn = (obj, from, to) => {const e = Object.entries(obj); for (const k of Object.keys(obj)) delete obj[k]; for (const [k, v] of e) obj[k === from ? to : k] = v;};
const eachNode = (ui, fn) => {const walk = (n) => {if (!n) return; fn(n); (n.children ?? []).forEach(walk);}; Object.values(ui.panels).forEach(walk); Object.values(ui.templates).forEach(walk);};

// 改名／刪除直接寫檔（不進草稿、不能 undo）；牽涉到的有沒存的修改就擋
function blocked(ws)
{
    const b = ws.map(w => DOCS.get(w)).filter(st => st && isDirty(st)).map(st => splitW(st.where)[1]);
    if (b.length) showWarn(`${[...new Set(b)].join('、')} 有沒存的修改，先儲存或取消`);
    return b.length > 0;
}

async function renameDoc(kind, id)
{
    const key = kind === 'panel' ? 'panels' : 'templates', w = whereOf(kind, id);
    const ws = [w, ...(kind === 'template' ? tplUses(id).map(u => whereOf('panel', u.panel)) : [])];
    if (blocked(ws)) return;
    const to = await askId(`${id} 改名`, id);
    if (!to || to === id) return;
    if (S.ui[key][to]) {showWarn(`已經有 ${to}`); return;}
    try
    {
        await ST.edit(ui => {
            renameIn(ui[key], id, to);
            if (kind === 'template') eachNode(ui, n => {if (n.type === 'list' && n.item === id) n.item = to;});
        });
    }
    catch (e) {showWarn(e.message); return;}
    ws.forEach(x => {DOCS.delete(x); jsonDraftsOf(x).forEach(key => JDRAFT.delete(key));});
    renameFold(w, whereOf(kind, to));
    S.open = S.open.map(o => sameDoc(o, {kind, id}) ? {kind, id: to} : o);
    if (sameDoc(S.sel, {kind, id})) S.sel = {kind, id: to};
    status(`已改名 ${id} → ${to}`);
    await reload(true);
    if (kind === 'panel' && S.src.uses[id]) showWarn(`程式用到面板 ${id}，要手動改：\n${S.src.uses[id].join('\n')}`);
}

async function copyDoc(kind, id)
{
    const to = await askId(`複製 ${id}`, `${id}-copy`);
    if (!to) return;
    const key = kind === 'panel' ? 'panels' : 'templates';
    if (S.ui[key][to]) {showWarn(`已經有 ${to}`); return;}
    if (await edit(ui => {ui[key][to] = structuredClone(ui[key][id]);}, `已複製成 ${to}`)) select({kind, id: to});
}

async function deleteDoc(kind, id)
{
    if (kind === 'panel' && S.src.uses[id]) {showWarn(`程式用到面板 ${id}，不能刪：\n${S.src.uses[id].join('\n')}`); return;}
    if (kind === 'template')
    {
        let used = 0;
        eachNode(S.ui, n => {if (n.type === 'list' && n.item === id) used++;});
        if (used) {showWarn(`有 ${used} 個 list 用樣板 ${id}，不能刪`); return;}
    }
    if (blocked([whereOf(kind, id)])) return;
    if (await ask('刪除', `確定刪除${kind === 'panel' ? '面板' : '樣板'} ${id}？（直接寫檔，不能復原）`, [['ok', '刪除'], ['', '取消']]) !== 'ok') return;
    await dropDoc(kind, id);
}

// 直接從 ui.json 拿掉（連草稿一起丟）
async function dropDoc(kind, id)
{
    const w = whereOf(kind, id), [k] = splitW(w);
    try {await ST.edit(ui => {if (!(id in ui[k])) return false; delete ui[k][id];});}
    catch (e) {showWarn(e.message); return;}
    DOCS.delete(w);
    jsonDraftsOf(w).forEach(key => JDRAFT.delete(key));
    renameFold(w, null);
    status(`已刪除 ${id}`);
    await reload(true);
}

// ---------- 左欄：節點樹 ----------
// 摺起來的節點：`<目前面板的 where>:<完整路徑>`（同一份樣板就地看／單獨開各記各的）；預設全展開
const KEY_FOLD = 'tools.ui.fold';
const FOLD = new Set((() => {try {return JSON.parse(localStorage.getItem(KEY_FOLD)) ?? [];} catch {return [];}})());
const saveFold = () => localStorage.setItem(KEY_FOLD, JSON.stringify([...FOLD]));
const foldKey = (path, sel = S.sel) => `${whereOf(sel.kind, sel.id)}:${path.join('.')}`;
const parseFold = (k) => {const i = k.indexOf(':'); return [k.slice(0, i), k.slice(i + 1).split('.').map(s => s === TPL ? s : +s)];};

// 每個摺疊 key 的每一段（照 TPL 切）對到 ui 裡的節點物件；edit 改完照物件找新路徑
function foldRefs(ui)
{
    const out = new Map();
    for (const k of FOLD)
    {
        const [w, path] = parseFold(k), [kk, id] = splitW(w);
        let doc = ui[kk]?.[id], seg = [];
        const nodes = [];
        for (const s of [...path, TPL])
        {
            if (s !== TPL) {seg.push(s); continue;}
            const n = nodeAt(doc, seg);
            if (!n) break;
            nodes.push(n);
            doc = ui.templates[n.item];
            seg = [];
        }
        out.set(k, nodes.length === path.filter(s => s === TPL).length + 1 ? {w, kk, id, nodes} : null);
    }
    return out;
}
function remapFold(ui, refs)
{
    if (!refs.size) return;
    FOLD.clear();
    for (const r of refs.values())
    {
        if (!r) continue;
        let doc = ui[r.kk]?.[r.id];
        const path = [];
        for (const n of r.nodes)
        {
            const p = doc && pathOf(doc, n);
            if (!p) {doc = null; break;}
            if (path.length) path.push(TPL);
            path.push(...p);
            doc = ui.templates[n.item];
        }
        if (doc !== null && path.length) FOLD.add(`${r.w}:${path.join('.')}`);
    }
    saveFold();
}
// 面板／樣板改名、刪除：key 前綴跟著換／丟掉
function renameFold(from, to)
{
    for (const k of [...FOLD])
    {
        if (!k.startsWith(from + ':')) continue;
        FOLD.delete(k);
        if (to) FOLD.add(to + k.slice(from.length));
    }
    saveFold();
}

// 新選到的節點：祖先全部展開（寫進記憶）＋捲到看得見
let revealed = null;
function reveal()
{
    const key = S.sel && S.path ? foldKey(S.path) : null;
    if (key === revealed) return false;
    revealed = key;
    if (!key) return false;
    let n = 0;
    for (let i = 1; i < S.path.length; i++) if (S.path[i - 1] !== TPL && FOLD.delete(foldKey(S.path.slice(0, i)))) n++;
    if (n) saveFold();
    return true;
}

// 這列底下有沒有東西會長出來（面板根／樣板根不算，不能摺）
const kidsOf = (n, path, seen) => isDocRoot(path) ? false : !!n.children?.length || (n.type === 'list' && !!S.ui.templates[n.item] && !seen.has(n.item));

// n（含）底下每個能摺的列
function eachFoldable(n, path, seen, fn)
{
    if (kidsOf(n, path, seen)) fn(path);
    (n.children ?? []).forEach((c, i) => eachFoldable(c, [...path, i], seen, fn));
    const t = n.type === 'list' && S.ui.templates[n.item];
    if (t && !seen.has(n.item)) eachFoldable(t, [...path, TPL], new Set([...seen, n.item]), fn);
}
const rootSeen = () => new Set(S.sel?.kind === 'template' ? [S.sel.id] : []);

// all（Alt）＝底下每個能摺的列都跟著這列
function toggleFold(n, path, seen, all)
{
    const fold = !FOLD.has(foldKey(path));
    const set = (p) => fold ? FOLD.add(foldKey(p)) : FOLD.delete(foldKey(p));
    if (all) eachFoldable(n, path, seen, set);
    else set(path);
    saveFold();
    renderTree();
}
// 全展開／全摺疊（目前面板）
function foldAll(fold)
{
    const doc = docOf(S.ui);
    if (!doc) return;
    renameFold(foldKey([]).slice(0, -1), null);
    if (fold) eachFoldable(doc, [], rootSeen(), (p) => FOLD.add(foldKey(p)));
    saveFold();
    renderTree();
}

const nodeLabel = (n) => n.lab ? `「${S.local[n.lab]?.lab ?? n.lab}」` : n.text ? `「${n.text}」` : n.type === 'list' ? `→ ${n.item ?? '?'}` : n.type === 'equip' ? `${n.cat ?? ''} #${n.slot ?? ''}` : '';

function renderTree()
{
    const box = $('tree');
    const doc = docOf(S.ui);
    $('docName').textContent = S.sel ? `${S.sel.kind === 'panel' ? '面板' : '樣板'} ${S.sel.id}` : '';
    $('treeTitle').replaceChildren(h('span', null, '元件', S.sel && h('span', {class: 'cur'}, S.sel.id)),
        doc && h('span', {class: 'foldbtns'},
            h('button', {title: '全部展開', onclick: () => foldAll(false)}, '⊞'),
            h('button', {title: '全部摺疊', onclick: () => foldAll(true)}, '⊟')));
    if (!doc) {box.replaceChildren(h('div', {class: 'dim'}, S.sel ? '不見了' : '選一個面板或樣板')); return;}
    const scroll = reveal();
    const rows = [];
    // list 底下長出它的樣板（淡紫底）；seen 擋樣板裡的 list 又用到自己；hidden＝在摺起來的列底下（只算數量／問題，不出列）
    // 回傳這列（含）底下的 {n 列數, err, warn}
    const walk = (n, path, where, local, seen, ind, hidden) => {
        const warn = S.issues.find(x => x.where === where && samePath(x.path, local));
        const jd = JDRAFT.get(jsonKey(where, local));
        const sum = {n: 1, err: 0, warn: 0};
        if (warn) sum[warn.level === 'error' ? 'err' : 'warn']++;
        if (jd) sum.err++;
        const kids = kidsOf(n, path, seen), folded = kids && FOLD.has(foldKey(path));
        const sub = {n: 0, err: 0, warn: 0};
        const add = (s) => {for (const k in sub) sub[k] += s[k];};
        let row = null;
        if (!hidden)
        {
            const tplRoot = isDocRoot(path) && path.length > 0;
            row = h('div', {
                class: `item${!S.peek && samePath(path, S.path) ? ' sel' : ''}${path.includes(TPL) ? ' tpl' : ''}`,
                style: `padding-left: ${4 + ind * 14}px`,
                dataset: {path: path.join('.')},
                draggable: isDocRoot(path) ? undefined : 'true',
                title: kids ? '再點一下選中的列＝展開／摺疊，Alt＋點連底下一起' : undefined,
                onclick: (e) => kids && !S.peek && samePath(path, S.path) ? toggleFold(n, path, seen, e.altKey) : selectNode(path),
                oncontextmenu: (e) => {e.preventDefault(); selectNode(path); nodeMenu(e, path);},
            },
                !path.length ? null : h('span', {
                    class: `farrow${kids ? '' : ' none'}`,
                    title: kids ? '點一下展開／摺疊（選中的列點整列也行），Alt＋點連底下一起' : undefined,
                    onclick: kids ? (e) => {e.stopPropagation(); toggleFold(n, path, seen, e.altKey);} : undefined,
                }, kids ? (folded ? '▸' : '▾') : ''),
                tplRoot && h('span', {class: 'tplmark'}, `⧉ 樣板 ${where.slice('templates.'.length)}`),
                h('span', {class: 't'}, isRoot(path) ? '面板' : n.type),
                n.id && h('span', {class: 'id'}, `#${n.id}`),
                h('span', {class: 'lab'}, nodeLabel(n)));
            if (isDocRoot(path)) dropRow(row, path);
            else dragRow(row, path);
            rows.push(row);
        }
        (n.children ?? []).forEach((c, i) => add(walk(c, [...path, i], where, [...local, i], seen, ind + 1, hidden || folded)));
        const t = n.type === 'list' && S.ui.templates[n.item];
        if (t && !seen.has(n.item)) add(walk(t, [...path, TPL], `templates.${n.item}`, [], new Set([...seen, n.item]), ind + 1, hidden || folded));
        if (row)
        {
            // 摺起來：(n)＋裡面的問題冒上來（顏色取最嚴重的）
            const bad = folded ? sub.err + sub.warn : 0;
            if (folded) row.append(h('span', {class: 'fcount'}, `(${sub.n})`));
            if (warn || jd || bad)
            {
                const err = warn?.level === 'error' || !!jd || (folded && sub.err > 0);
                const tip = [warn?.msg, jd && `JSON 有錯還沒套用（${jd.msg}）`, bad && `裡面有 ${bad} 個問題`].filter(Boolean).join('\n');
                row.append(h('span', {class: `mark ${err ? 'warn' : 'wmark'}`, title: tip}, '⚠'));
            }
        }
        for (const k in sum) sum[k] += sub[k];
        return sum;
    };
    const where = `${S.sel.kind === 'panel' ? 'panels' : 'templates'}.${S.sel.id}`;
    walk(doc, [], where, [], rootSeen(), 0, false);
    box.replaceChildren(...rows);
    if (scroll) box.querySelector('.item.sel')?.scrollIntoView({block: 'nearest'});
}

// 拖曳排順序：上 1/4＝插前面、下 1/4＝插後面、中間＝放進去（容器）或插後面
function dragRow(row, path)
{
    row.ondragstart = (e) => {S.drag = path; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', path.join('.'));};
    row.ondragend = () => {S.drag = null; clearDrop();};
    dropRow(row, path);
}
const clearDrop = () => document.querySelectorAll('#tree .item').forEach(r => r.classList.remove('drop-before', 'drop-after', 'drop-into'));
function dropWhere(e, row, path)
{
    const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
    const n = nodeIn(S.ui, path);
    if (isDocRoot(path)) return 'into';
    if (y < 0.25) return 'before';
    if (y > 0.75) return 'after';
    return canKids(n, path) ? 'into' : 'after';
}
function dropRow(row, path)
{
    row.ondragover = (e) => {
        if (!S.lib)
        {
            if (!S.drag || S.drag.join('.') === path.join('.') || path.join('.').startsWith(S.drag.join('.') + '.')) return;
            if (preKey(S.drag) !== preKey(path)) return;
        }
        e.preventDefault();
        e.stopPropagation();
        clearDrop();
        row.classList.add(`drop-${dropWhere(e, row, path)}`);
    };
    row.ondragleave = () => row.classList.remove('drop-before', 'drop-after', 'drop-into');
    row.ondrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const from = S.drag, type = S.lib, where = dropWhere(e, row, path);
        clearDrop();
        S.drag = S.lib = null;
        if (type) addNew(type, path, where);
        else if (from) moveNode(from, path, where);
    };
}
// 元件庫拖到節點樹的空白處／沒開面板：不能放，提示一次
let libHint = false;
$('tree').addEventListener('dragover', () => {
    if (!S.lib || libHint) return;
    libHint = true;
    status(S.sel ? '這裡不能放：拖到節點上（上 1/4 插前面、下 1/4 插後面、中間放進容器）' : '先打開一個面板或樣板');
});
$('tree').addEventListener('dragleave', (e) => {if (!$('tree').contains(e.relatedTarget)) libHint = false;});

// 在 doc 裡把 from 搬到 to 的 before／after／into（用物件比對，搬完再算新路徑）
async function moveNode(from, to, where)
{
    const f = from.join('.'), t = to.join('.');
    if (t === f || t.startsWith(f + '.')) return;
    if (isDocRoot(from) || preKey(from) !== preKey(to)) {status('面板跟樣板之間不能搬'); return;}
    let newPath = null;
    await edit(ui => {
        const {doc, p, pre} = loc(ui, from);
        const src = nodeAt(doc, p), tgt = nodeAt(doc, loc(ui, to).p);
        if (!src || !tgt) return false;
        const sp = parentOf(doc, p);
        sp.children.splice(p.at(-1), 1);
        if (!sp.children.length) delete sp.children;
        let parent, idx;
        if (where === 'into') {parent = tgt; parent.children ??= []; idx = parent.children.length;}
        else
        {
            parent = findParent(doc, tgt);
            idx = parent.children.indexOf(tgt) + (where === 'after' ? 1 : 0);
        }
        parent.children.splice(idx, 0, src);
        newPath = [...pre, ...pathOf(doc, src)];
    }, '已搬移');
    if (newPath) selectNode(newPath);
}
const findParent = (doc, node) => {
    let out = null;
    const walk = (n) => {if (out) return; if (n.children?.includes(node)) {out = n; return;} (n.children ?? []).forEach(walk);};
    walk(doc);
    return out;
};
const pathOf = (doc, node) => {
    let out = null;
    const walk = (n, p) => {if (out) return; if (n === node) {out = p; return;} (n.children ?? []).forEach((c, i) => walk(c, [...p, i]));};
    walk(doc, []);
    return out;
};

// ---------- 節點右鍵 ----------
function nodeMenu(e, path)
{
    const {doc, p} = loc(S.ui, path), n = nodeAt(doc, p), root = isDocRoot(path);
    const parent = root ? null : parentOf(doc, p), i = path.at(-1);
    menu(e, [
        ['新增節點…', () => addNode(path)],
        null,
        ['上移', () => moveNode(path, [...path.slice(0, -1), i - 1], 'before'), root || i === 0],
        ['下移', () => moveNode(path, [...path.slice(0, -1), i + 1], 'after'), root || i >= parent.children.length - 1],
        ['包一層 panel', () => wrapNode(path), root],
        ['拆掉這層（子節點留下）', () => unwrapNode(path), root || n.type !== 'panel'],
        null,
        ['複製', () => dupNode(path), root],
        ['刪除', () => deleteNode(path), root],
    ]);
}

async function addNode(path)
{
    const n = nodeIn(S.ui, path), root = isDocRoot(path);
    const sel = h('select', null, GROUPS.map(([g, types]) => h('optgroup', {label: g}, types.map(t => h('option', {value: t, title: SCHEMA[t].des ?? ''}, `${t}　${SCHEMA[t].des ?? ''}`)))));
    const pos = h('select', null,
        canKids(n, path) && h('option', {value: 'into'}, '放在裡面（最後）'),
        !root && h('option', {value: 'after'}, '插在後面'),
        !root && h('option', {value: 'before'}, '插在前面'));
    if (await ask('新增節點', [h('label', null, 'type', sel), h('label', null, '位置', pos)], [['ok', '新增'], ['', '取消']]) !== 'ok') return;
    await addNew(sel.value, path, pos.value);
}

// 新節點（起手值＋元件預覽調過的試玩值）放到 path 的 into／before／after，選中它
async function addNew(type, path, where, offset)
{
    if (!S.sel || !SCHEMA[type]) {status('先打開一個面板或樣板'); return false;}
    const node = structuredClone(trial(type));
    if (offset) Object.assign(node, offset);
    let newPath = null;
    const ok = await edit(ui => {
        const {doc: d, p: lp, pre} = loc(ui, path), tgt = d && nodeAt(d, lp);
        if (!tgt) return false;
        if (where === 'into') {tgt.children ??= []; tgt.children.push(node);}
        else {const p = parentOf(d, lp); p.children.splice(lp.at(-1) + (where === 'after' ? 1 : 0), 0, node);}
        newPath = [...pre, ...pathOf(d, node)];
    }, `已新增 ${type}`);
    if (newPath) selectNode(newPath);
    return ok;
}

// 預覽拖進來：放進容器 to 的第 index 個前面（超過＝最後）
function addAt(type, to, index, offset)
{
    const n = nodeIn(S.ui, to);
    if (!n) return false;
    return index < (n.children?.length ?? 0) ? addNew(type, [...to, index], 'before', offset) : addNew(type, to, 'into', offset);
}

async function wrapNode(path)
{
    await edit(ui => {
        const {doc: d, p: lp} = loc(ui, path), p = parentOf(d, lp), n = nodeAt(d, lp);
        p.children[lp.at(-1)] = {type: 'panel', orientation: 'x', children: [n]};
    }, '已包一層 panel');
    selectNode(path);
}

async function unwrapNode(path)
{
    await edit(ui => {
        const {doc: d, p: lp} = loc(ui, path), p = parentOf(d, lp), n = nodeAt(d, lp);
        p.children.splice(lp.at(-1), 1, ...(n.children ?? []));
        if (!p.children.length) delete p.children;
    }, '已拆掉這層');
    selectNode(path.slice(0, -1));
}

async function dupNode(path)
{
    await edit(ui => {
        const {doc: d, p: lp} = loc(ui, path), p = parentOf(d, lp), c = structuredClone(nodeAt(d, lp));
        const strip = (x) => {delete x.id; (x.children ?? []).forEach(strip);};
        strip(c);
        p.children.splice(lp.at(-1) + 1, 0, c);
    }, '已複製（id 拿掉）');
    selectNode([...path.slice(0, -1), path.at(-1) + 1]);
}

async function deleteNode(path)
{
    if (isDocRoot(path)) return;
    await edit(ui => {
        const {doc: d, p: lp} = loc(ui, path), p = parentOf(d, lp);
        p.children.splice(lp.at(-1), 1);
        if (!p.children.length) delete p.children;
    }, '已刪除');
    selectNode(path.slice(0, -1));
}

// ---------- 右鍵選單 ----------
let openMenu = null;
function menu(e, items)
{
    openMenu?.remove();
    openMenu = document.body.appendChild(h('div', {class: 'ctxmenu'}, items.map(it => it
        ? h('button', {disabled: !!it[2], onclick: () => {openMenu.remove(); openMenu = null; it[1]();}}, it[0])
        : h('hr'))));
    const r = openMenu.getBoundingClientRect();
    openMenu.style.left = `${Math.min(e.clientX, innerWidth - r.width - 4)}px`;
    openMenu.style.top = `${Math.min(e.clientY, innerHeight - r.height - 4)}px`;
}
addEventListener('pointerdown', (e) => {if (openMenu && !(e.target instanceof Node && openMenu.contains(e.target))) {openMenu.remove(); openMenu = null;}});

// ---------- 右欄：表單 ----------
async function setField(key, value, merge = null)
{
    const path = S.path;
    await edit(ui => {
        const n = nodeIn(ui, path);
        if (!n) return false;
        if (value === undefined) delete n[key]; else n[key] = value;
    }, null, merge);
}

// cover：沒勾＝刪欄位；勾了只寫跟 COVER_DEF 不同的，全預設＝true；alpha 連續改併一步 undo
function coverField(key, v)
{
    const on = v !== undefined;
    const c = {...COVER_DEF, ...(v && typeof v === 'object' ? v : {})};
    const write = (patch, merge = null) => {
        const nc = {...c, ...patch};
        const diff = Object.fromEntries(Object.entries(nc).filter(([k, x]) => x !== COVER_DEF[k]));
        setField(key, Object.keys(diff).length ? diff : true, merge);
    };
    return h('div', {class: 'cover'},
        h('label', null, h('input', {type: 'checkbox', checked: on, dataset: {cover: 'on'}, onchange: (e) => setField(key, e.target.checked ? true : undefined)}), '遮罩'),
        h('label', {title: '遮罩的不透明度，0＝看不見'}, ' alpha ', h('input', {type: 'number', min: 0, max: 1, step: 0.1, value: c.alpha, disabled: !on, dataset: {cover: 'alpha'}, style: 'width: 60px', onchange: (e) => {
            const a = Number(e.target.value);
            if (e.target.value === '' || !(a >= 0 && a <= 1)) {showWarn('alpha 要是 0～1'); e.target.value = c.alpha; return;}
            write({alpha: a}, `cover.alpha:${S.sel.id}`);
        }})),
        h('label', null, h('input', {type: 'checkbox', checked: c.touchClose, disabled: !on, dataset: {cover: 'touchClose'}, onchange: (e) => write({touchClose: e.target.checked})}), '點外面關閉'));
}

// cat：GM.CAT 單一 bit 的名字勾選、照宣告順序用 | 接；清單外的名字保留（⚠）、全不勾＝刪欄位；同一次打開連續勾＝一步 undo
const CAT_NAMES = Object.keys(GM.CAT).filter(k => {const b = GM.CAT[k]; return b && !(b & (b - 1));});
const catSplit = (v) => String(v ?? '').split('|').map(s => s.trim()).filter(Boolean);
const catJoin = (names) => {
    const known = CAT_NAMES.filter(k => names.includes(k));
    return [...known, ...names.filter(k => !CAT_NAMES.includes(k))].join('|') || undefined;
};
const catLab = (k) => S.local[k.toLowerCase()]?.lab;
let catPop = null;
const closeCat = () => {catPop?.remove(); catPop = null;};
addEventListener('pointerdown', (e) => {if (catPop && !(e.target instanceof Node && (catPop.contains(e.target) || e.target.closest?.('.catbtn')))) closeCat();});

// own＝自己寫回去（元件預覽的試玩值，不進草稿）
function catField(key, v, own = null)
{
    const names = catSplit(v), bad = names.filter(k => !CAT_NAMES.includes(k));
    const btn = h('button', {type: 'button', class: 'catbtn', dataset: {key},
        title: !v ? '這格放不進任何東西' : bad.length ? `GM.CAT 沒有 ${bad.join('、')}` : ''},
        `${v ? v : '（未設定）'}${!v || bad.length ? ' ⚠' : ''} ▾`);
    btn.onclick = () => {
        if (catPop) return closeCat();
        const path = S.path, merge = {};
        let queue = Promise.resolve();
        const toggle = () => {
            const nv = catJoin([...catPop.querySelectorAll('input:checked')].map(x => x.dataset.cat));
            if (own) {own(nv); return;}
            queue = queue.then(() => edit(ui => {
                const n = nodeIn(ui, path);
                if (!n) return false;
                if (nv === undefined) delete n[key]; else n[key] = nv;
            }, null, merge));
            catPop.done = queue;
        };
        const row = (k, warn) => h('label', {class: warn ? 'wmark' : ''},
            h('input', {type: 'checkbox', checked: names.includes(k), dataset: {cat: k}, onchange: toggle}),
            warn ? `⚠ ${k}` : catLab(k) ? `${catLab(k)} ${k}` : k);
        catPop = h('div', {class: 'showpop catpop'}, CAT_NAMES.map(k => row(k)), bad.length ? h('hr') : null, bad.map(k => row(k, true)));
        document.body.append(catPop);
        const rc = btn.getBoundingClientRect(), ph = catPop.offsetHeight;
        catPop.style.left = `${Math.min(rc.left, innerWidth - catPop.offsetWidth - 4)}px`;
        catPop.style.top = `${rc.bottom + 2 + ph <= innerHeight ? rc.bottom + 2 : Math.max(0, rc.top - ph - 2)}px`;
    };
    return btn;
}

// space：「底」（UI.SPACE 名字或數字）＋每個 key 一格；空格＝灰字（底給的值，沒有＝schema 預設）；schema 沒列的 key 排最後標 ⚠、✕ 刪
// 存最精簡：只有底＝底本身、底＋格子＝{$, …}、沒底＝物件；同一格連續改＝一步 undo
const spaceBase = (v) => typeof v === 'object' && v ? v.$ : v;
const spaceRest = (v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const {$, ...rest} = v;
    return rest;
};
function spaceJoin(base, rest)
{
    if (!Object.keys(rest).length) return base;
    return base === undefined ? rest : {$: base, ...rest};
}
// 摺疊：預設全摺、不記，換節點／元件才摺回去（同一個裡重畫不動）
const SPACE_OPEN = new Set();
let SPACE_AT = null;
function spaceScope(at)
{
    if (at === SPACE_AT) return;
    SPACE_AT = at;
    SPACE_OPEN.clear();
}
function spaceRow(key, spec, n, set, redraw)
{
    const f = spaceField(key, spec, n, set), {rest, keys} = f, open = SPACE_OPEN.has(key);
    const warn = f.miss || Object.keys(rest).some(k => !keys.includes(k));
    return h('tr', null,
        h('td', {class: `k spk${warn ? ' wmark' : ''}`, title: `${spec.des ? spec.des + '\n' : ''}（點一下${open ? '摺起來' : '展開'}）`, dataset: {spaceFold: key}, onclick: () => {
            if (open) SPACE_OPEN.delete(key); else SPACE_OPEN.add(key);
            redraw();
        }}, `${open ? '▾' : '▸'} ${warn ? '⚠ ' : ''}${key}`),
        h('td', null, h('div', {class: 'spbase'}, f.base), open && f.table));
}
function spaceTip(base)
{
    let miss = false;
    const own = spaceOwn(base, UI.SPACE, () => {miss = true;});
    return miss ? `UI.SPACE 沒有 ${base}` : own ? `{${Object.entries(own).map(([k, x]) => `${k}:${x}`).join(', ')}}` : '';
}
function bgTip(v)
{
    if (v === true) return '面板預設底（可互動）';
    if (v === undefined || v === '') return '';
    const b = typeof v === 'string' ? UI.BG[v] : v;
    if (!b) return `UI.BG 沒有 ${v}`;
    const val = (k, x) => /color$/i.test(k) && typeof x === 'number' ? `#${x.toString(16).padStart(6, '0')}` : typeof x === 'object' ? JSON.stringify(x) : x;
    return `{${Object.entries(b).map(([k, x]) => `${k}:${val(k, x)}`).join(', ')}}`;
}
function spaceField(key, spec, n, set)
{
    const v = n[key], base = spaceBase(v), rest = spaceRest(v);
    let miss = false;
    const grey = {...spaceDef(spec, n), ...spaceOwn(base, UI.SPACE, () => {miss = true;})};
    const keys = spec.keys ?? [], extra = Object.keys(rest).filter(k => !keys.includes(k));
    const mk = (k) => `space:${S.sel?.kind}.${S.sel?.id}:${(S.path ?? []).join('.')}:${key}.${k}`;
    // 下拉只列名字；目前是數字／查不到的名字＝最上面多一項照原樣選著，新數字去四格填
    const names = spaceNames(), odd = base !== undefined && !names.includes(base);
    const baseInp = h('select', {class: miss ? 'bad' : '', title: spaceTip(base), dataset: {space: key, k: '$'}, onchange: (e) => {
        const s = e.target.value;
        set(spaceJoin(s === '' ? undefined : odd && s === String(base) ? base : s, rest));
    }},
        h('option', {value: '', selected: base === undefined}, '（無）'),
        odd && h('option', {value: String(base), selected: true, title: spaceTip(base)}, typeof base === 'number' ? `${base}（數字）` : `⚠ ${base}`),
        names.map(x => h('option', {value: x, selected: x === base, title: spaceTip(x)}, x)));
    const cell = (k) => h('input', {type: 'number', step: 1, value: rest[k] ?? '', placeholder: grey[k] ?? 0, dataset: {space: key, k}, onchange: (e) => {
        const nr = {...rest};
        if (e.target.value === '') delete nr[k]; else nr[k] = Number(e.target.value);
        set(spaceJoin(base, nr), mk(k));
    }});
    const row = (k, warn) => h('tr', null,
        h('td', {class: `k${warn ? ' wmark' : ''}`, title: warn ? '這個元件不認得' : spec.kdes?.[k] ?? ''}, warn ? `⚠ ${k}` : k),
        h('td', null, cell(k), warn && h('button', {type: 'button', title: `刪掉 ${k}`, dataset: {spaceDel: k}, onclick: () => {
            const nr = {...rest};
            delete nr[k];
            set(spaceJoin(base, nr));
        }}, '✕')));
    return {miss, rest, keys, base: baseInp, table: h('table', {class: 'space'}, keys.map(k => row(k)), extra.map(k => row(k, true)))};
}

// set＝寫回去的方法（預設＝目前節點的草稿；元件預覽＝試玩值）；merge＝連續改併一步 undo 的 key
function field(key, spec, n, set = (x, merge) => setField(key, x, merge))
{
    const v = n[key];
    switch (spec.type)
    {
        case 'num': return h('input', {type: 'number', value: v ?? '', placeholder: spec.def ?? '', onchange: (e) => set(e.target.value === '' ? undefined : Number(e.target.value))});
        case 'str': case 'text': return h('input', {type: 'text', value: v ?? '', onchange: (e) => set(e.target.value === '' ? undefined : e.target.value)});
        case 'lab': return h('input', {type: 'text', value: v ?? '', list: 'dlLocal', title: v ? S.local[v]?.lab ?? '（local.json 沒有）' : '', onchange: (e) => set(e.target.value.trim() || undefined)});
        case 'cat': return catField(key, v, S.peek ? set : null);
        case 'cover': return coverField(key, v);
        case 'enum': case 'anchor': {
            const vals = spec.type === 'anchor' ? ANCHORS : spec.values;
            return h('select', {onchange: (e) => set(e.target.value || undefined)}, h('option', {value: ''}, spec.def ? `（${spec.def}）` : '（未設定）'), vals.map(x => h('option', {value: x, selected: x === v}, x)));
        }
        case 'bg': case 'rootbg': {
            const obj = v && typeof v === 'object', miss = typeof v === 'string' && !UI.BG[v];
            return h('select', {class: miss ? 'bad' : '', title: bgTip(v), onchange: (e) => {
                const s = e.target.value;
                set(s === '' ? undefined : s === 'true' ? true : s === '{}' || (miss && s === v) ? v : s);
            }},
                h('option', {value: ''}, '（無）'),
                miss && h('option', {value: v, selected: true, title: bgTip(v)}, `⚠ ${v}`),
                spec.type === 'rootbg' && h('option', {value: 'true', selected: v === true, title: bgTip(true)}, '面板預設底'),
                Object.keys(UI.BG).map(x => h('option', {value: x, selected: x === v, title: bgTip(x)}, x)),
                obj && h('option', {value: '{}', selected: true, title: bgTip(v)}, `（物件）${JSON.stringify(v)}`));
        }
        case 'template': return h('select', {onchange: (e) => set(e.target.value || undefined)}, h('option', {value: ''}, '（未設定）'), Object.keys(S.ui.templates).sort(byName).map(x => h('option', {value: x, selected: x === v}, x)));
        case 'json': return h('textarea', {rows: 3, value: v === undefined ? '' : JSON.stringify(v), onchange: (e) => {
            const s = e.target.value.trim();
            try {set(s ? JSON.parse(s) : undefined);}
            catch {showWarn(`${key}：JSON 格式不對`); e.target.classList.add('bad');}
        }});
        default: return h('input', {type: 'text', value: v === undefined ? '' : JSON.stringify(v), disabled: true});
    }
}

// ---------- 右欄：JSON（選中節點連子樹） ----------
const KEY_JSON = 'tools.ui.json';
let JSON_MODE = (() => {try {return localStorage.getItem(KEY_JSON) === '1';} catch {return false;}})();
function setJsonMode(on)
{
    JSON_MODE = on;
    try {localStorage.setItem(KEY_JSON, on ? '1' : '0');}
    catch {}
    renderForm();
}
// 打錯還沒套用的原文：key＝`<where>:<那份裡的路徑>`，{text, msg, base（那時節點的內容：節點被改了就丟）}
const JDRAFT = new Map();
const jsonKey = (where, p) => `${where}:${p.join('.')}`;
const jsonDraftsOf = (where) => [...JDRAFT.keys()].filter(k => k.startsWith(where + ':'));
function jsonNode(key)
{
    const i = key.indexOf(':'), [k, id] = splitW(key.slice(0, i)), p = key.slice(i + 1);
    return nodeAt(S.ui[k]?.[id], p ? p.split('.').map(Number) : []);
}
function pruneJson()
{
    let n = 0;
    for (const [key, d] of [...JDRAFT]) if (str(jsonNode(key)) !== d.base) {JDRAFT.delete(key); n++;}
    if (n) status(`節點被改了，丟掉 ${n} 個沒套用的 JSON`);
}
// 不重畫節點樹（失焦時重畫會吃掉正在點的那一下），直接標 ⚠
function jsonDraft(path, text, msg)
{
    const L = loc(S.ui, path);
    JDRAFT.set(jsonKey(L.where, L.p), {text, msg, base: str(nodeAt(L.doc, L.p))});
    const row = $('tree').querySelector(`.item[data-path="${path.join('.')}"]`);
    if (row && !row.querySelector('.jmark')) row.append(h('span', {class: 'mark warn jmark', title: `JSON 有錯還沒套用（${msg}）`}, '⚠'));
    status(`JSON 有錯還沒套用：${msg}`);
}
function applyJson(path, v)
{
    if (!isRoot(path) && typeof v.type !== 'string') {jsonDraft(path, ST.fmt(v), '缺 type'); renderForm(); return;}
    const L = loc(S.ui, path);
    JDRAFT.delete(jsonKey(L.where, L.p));
    // 換掉的子樹是新物件、摺疊認不得：照路徑補回去（還在的話）
    const pre = foldKey(path), folds = [...FOLD].filter(k => k === pre || k.startsWith(path.length ? `${pre}.` : pre));
    const ok = edit(ui => {
        const {doc, p, where} = loc(ui, path);
        if (!doc) return false;
        if (!p.length) {const [k, id] = splitW(where); ui[k][id] = v;}
        else parentOf(doc, p).children[p.at(-1)] = v;
    }, '已套用 JSON');
    if (!ok) {renderTree(); renderForm(); return;}
    const back = folds.filter(k => !FOLD.has(k) && nodeIn(S.ui, parseFold(k)[1]));
    if (!back.length) return;
    back.forEach(k => FOLD.add(k));
    saveFold();
    renderTree();
}


const datalists = () => [
    h('datalist', {id: 'dlLocal'}, Object.entries(S.local).map(([k, v]) => h('option', {value: k}, v.lab ?? ''))),
];

// 元件預覽：說明＋型別自己的參數（試玩值，沒有 id／在父層裡怎麼排／JSON）
function renderPeek()
{
    const box = $('rbody'), title = $('rtitle'), type = S.peek, n = trial(type);
    box.classList.remove('json');
    put(title, `元件 ${type}`, TRY[type] && h('span', {class: 'path'}, '（調過）'),
        h('button', {type: 'button', class: 'jsonbtn', id: 'btnPeekReset', title: '回到起手值', disabled: !TRY[type], onclick: () => {delete TRY[type]; renderList(); renderForm(); syncGame();}}, '重設'));
    spaceScope(`peek:${type}`);
    const row = (k, el, hint) => h('tr', null, h('td', {class: 'k', title: hint ?? ''}, k), h('td', null, el));
    const set = (k) => (x) => {setTry({[k]: x}); renderList();};
    put(box,
        h('div', {class: 'hint'}, `${SCHEMA[type].des ?? ''}（${GROUPS.find(g => g[1].includes(type))?.[0] ?? ''}）`),
        h('div', {class: 'hint'}, '試玩值只在記憶體、不寫檔；拖進預覽或節點樹插入時照這份'),
        h('table', null, Object.entries(SCHEMA[type].params ?? {}).map(([k, spec]) => spec.type === 'space'
            ? spaceRow(k, spec, n, set(k), renderForm) : row(k, field(k, spec, n, set(k)), spec.des))),
        datalists());
}

function renderForm()
{
    if (S.peek) {renderPeek(); return;}
    const box = $('rbody'), title = $('rtitle');
    const L =loc(S.ui, S.path), n = L.doc ? nodeAt(L.doc, L.p) : undefined;
    box.classList.toggle('json', !!n && JSON_MODE);
    if (!n) {title.replaceChildren('節點'); box.replaceChildren(h('div', {class: 'dim'}, '選一個節點')); return;}
    spaceScope(`${S.sel?.kind}.${S.sel?.id}:${S.path.join('.')}`);
    const root = isRoot(S.path);
    const inTpl = S.path.includes(TPL);
    const params = root ? ROOT : SCHEMA[n.type]?.params ?? {};
    const inOverlap = L.p.length > 0 && parentOf(L.doc, L.p)?.type === 'overlap';
    const layoutFields = inOverlap ? {
        align: {...EXT.align, def:'left-top'}, expand: EXT.expand, padding: EXT.padding,
        offsetX: EXT.offsetX, offsetY: EXT.offsetY,
    } : EXT;
    const expandDefault = inOverlap ? false : SCHEMA[n.type]?.ext?.expand;
    const row = (k, el, hint) => h('tr', null, h('td', {class: 'k', title: hint ?? ''}, k), h('td', null, el));
    const spaceOr = (k, spec) => spec.type === 'space' ? spaceRow(k, spec, n, (x, merge) => setField(k, x, merge), renderForm) : null;
    const idInp = h('input', {type: 'text', value: n.id ?? '', placeholder: '程式用 this.$(id) 查', onchange: (e) => {
        const id = e.target.value.trim();
        if (id && !ID_RE.test(id)) {showWarn(`id「${id}」只能用英數、_、-，開頭不能是數字`); e.target.value = n.id ?? ''; return;}
        setField('id', id || undefined);
    }});
    const issues = S.issues.filter(x => x.where === L.where && samePath(x.path, L.p));
    put(title, inTpl && h('span', {class: 'tplmark'}, `⧉ 樣板 ${L.tpl} ›`), root ? `面板 ${S.sel.id}` : h('span', {title: SCHEMA[n.type]?.des ?? ''}, n.type),
        h('span', {class: 'path'}, L.p.length ? L.p.join('.') : '根'),
        h('button', {type: 'button', class: `jsonbtn${JSON_MODE ? ' on' : ''}`, title: '切換表單／JSON（這個節點連子樹）', onclick: () => setJsonMode(!JSON_MODE)}, JSON_MODE ? '表單' : 'JSON'));
    const head = [
        inTpl && h('div', {class: 'hint'}, `改的是 templates.${L.tpl}，每一列都會變`),
        issues.length && h('div', null, issues.map(x => h('div', {class: x.level === 'error' ? 'warn' : 'wmark'}, `⚠ ${x.msg}`))),
    ];
    if (JSON_MODE)
    {
        const key = jsonKey(L.where, L.p), jd = JDRAFT.get(key), path = S.path;
        put(box, head,
            jd && h('div', {class: 'warn'}, `⚠ JSON 有錯還沒套用：${jd.msg}`),
            jsonEdit({k: key, text: jd?.text ?? ST.fmt(n), placeholder: '{ }', maxRows: 2000,
                onApply: (v) => applyJson(path, v),
                onDraft: (text, msg) => jsonDraft(path, text, msg)}));
        return;
    }
    put(box, head,
        h('table', null,
            !root && row('id', idInp, '程式用 this.$(id) 拿這個元件'),
            Object.entries(params).map(([k, spec]) => spaceOr(k, spec) ?? row(k, field(k, spec, n), spec.des))),
        !root && h('div', {class: 'sec'}, '在父層裡怎麼排'),
        !root && h('table', null, Object.entries(layoutFields).map(([k, spec]) => spaceOr(k, spec) ?? row(k, spec.type === 'bool'
            ? h('select', {onchange: (e) => setField(k, e.target.value === '' ? undefined : e.target.value === 'true')},
                h('option', {value: ''}, `（${expandDefault ?? '預設'}）`),
                h('option', {value: 'true', selected: n[k] === true}, 'true'),
                h('option', {value: 'false', selected: n[k] === false}, 'false'))
            : field(k, spec, n), spec.des))),
        datalists(),
    );
}

// ---------- 檢查 ----------
function renderIssues()
{
    const err = S.issues.filter(x => x.level === 'error').length, wrn = S.issues.length - err;
    put($('issueCount'),
        err > 0 && h('span', {class: 'err', title: `${err} 個錯誤`}, `❌${err}`),
        wrn > 0 && h('span', {class: 'wrn', title: `${wrn} 個警告`}, `⚠${wrn}`),
        !S.issues.length && h('span', {class: 'ok', title: '沒有問題'}, '✔'));
    put($('issues'),
        !S.issues.length && h('div', {class: 'dim', style: 'cursor: default'}, '沒有問題'),
        S.issues.map(x => h('div', {class: x.level, onclick: () => {
            const [k, id] = x.where.split('.');
            if (k === 'panels' || k === 'templates') select({kind: k === 'panels' ? 'panel' : 'template', id}, x.path);
        }}, `${x.where}${x.path.length ? ' ' + x.path.join('.') : ''}：${x.msg}`)));
}

function refresh()
{
    compose();
    SH.setDirty(dirtyDocs().length > 0);
    S.issues = checkUi(S.ui, {src: S.src, local: S.local});
    if (S.loaded) S.open = S.open.filter(o => docOf(S.ui, o));
    if (S.loaded && S.sel && !docOf(S.ui)) {S.sel = S.open.at(-1) ?? null; S.path = S.sel ? [] : null;}
    if (S.sel && !nodeIn(S.ui, S.path)) S.path = [];
    pruneJson();
    renderList();
    renderTree();
    renderForm();
    renderIssues();
    syncGame();
}

async function loadView(roles)
{
    const langs = await ST.langs();
    put($('selLang'), h('option', {value: 'zh-TW'}, '原文'), h('option', {value: 'qps'}, 'qps（偽語系）'),
        langs.filter(c => c !== 'zh-TW' && c !== 'qps').map(c => h('option', {value: c}, c)));
    $('selLang').value = VIEW.lang;
    if ($('selLang').value !== VIEW.lang) {VIEW.lang = 'zh-TW'; $('selLang').value = 'zh-TW';}
    const ids = Object.keys(roles);
    put($('selOwner'), ids.map(id => h('option', {value: id}, `${id}${roles[id].lab ? ` ${roles[id].lab}` : ''}`)));
    if (!roles[VIEW.owner]) VIEW.owner = ids.find(id => roles[id].kind === 'player') ?? ids[0] ?? '';
    $('selOwner').value = VIEW.owner;
    $('chkOwner').checked = VIEW.on;
    $('selOwner').disabled = !VIEW.on;
}

// 重讀硬碟：沒改過的跟著硬碟、草稿留著（force＝檔案沒變也重畫，存檔／取消後用）
async function reload(force = false)
{
    if (!S.root) return;
    try
    {
        const ui = await ST.load(S.root), local = await ST.readJson(ST.LOCAL);
        const src = scanUiSrc(await ST.srcFiles()), roles = await ST.readJson('role.json');
        ui.panels ??= {}; ui.templates ??= {};
        // 都沒變就不重畫：focus 觸發的重畫會在按下／放開之間換掉左欄，吃掉那一下 click
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        if (!force && S.loaded && same(ui, S.disk.ui) && same(local, S.disk.local) && same(src, S.src) && same(roles, S.roles)) return;
        applyDisk(ui, local);
        S.src = src; S.roles = roles;
        await loadView(roles);
        S.loaded = true;
        if (S.sel && S.path === null) S.path = [];
        refresh();
    }
    catch (e) {showWarn(`讀 ui.json 失敗：${e.message}`);}
}

// ---------- 接線 ----------
$('btnUndo').onclick = () => undoRedo(true);
$('btnRedo').onclick = () => undoRedo(false);
$('btnReload').onclick = reloadGame;
$('btnZoom1').onclick = () => S.ready && frame.contentWindow.postMessage({ul: 'zoom', z: 1}, '*');
$('btnFit').onclick = () => S.ready && frame.contentWindow.postMessage({ul: 'fit'}, '*');
$('selBg').onchange = (e) => S.ready && frame.contentWindow.postMessage({ul: 'bg', color: e.target.value}, '*');
$('selLang').onchange = (e) => {VIEW.lang = e.target.value; saveView(); if (S.ready) frame.contentWindow.postMessage({ul: 'lang', code: VIEW.lang}, '*');};
$('chkOwner').onchange = (e) => {VIEW.on = e.target.checked; $('selOwner').disabled = !VIEW.on; saveView(); status(''); syncGame();};
$('selOwner').onchange = (e) => {VIEW.owner = e.target.value; saveView(); syncGame();};
SH.onGoto((path) => {const [kind, id] = path ?? []; if ((kind === 'panel' || kind === 'template') && id) select({kind, id});});
addEventListener('keydown', (e) => {
    // Ctrl+S：存目前的（輸入框裡也行：先失焦套用打到一半的）
    if (e.ctrlKey && e.key.toLowerCase() === 's')
    {
        e.preventDefault();
        if (e.target.closest?.('input, textarea, select')) e.target.blur();
        const st = DOCS.get(curWhere());
        if (st && isDirty(st)) save([st]);
        else status('目前的沒有要存的');
        return;
    }
    if (e.target.closest?.('input, textarea, select')) return;
    if (S.peek)
    {
        if (e.key === 'Escape') peek(null);
        if (e.key === 'Delete') return;
    }
    if (e.ctrlKey && e.key === 'z') {e.preventDefault(); undoRedo(true);}
    else if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {e.preventDefault(); undoRedo(false);}
    else if (e.key === 'Delete' && S.path && !isDocRoot(S.path)) deleteNode(S.path);
});
addEventListener('focus', () => reload());
SH.onSaved((f) => {if (f === 'local.json') reload();});
SH.onProject((dir) => {S.root = dir; reload();});
// 清單｜元件的把手；視窗縮放＝元件吸收
const refitPane = resizeHeight($('ldocs'), 'docs', 320, $('ltree'));
addEventListener('resize', refitPane);
// 檢查清單：只靠按鈕開關（浮在元件樹上、不佔位置），開關記 tools.ui.issues
const showIssues = (on) => {
    $('issues').hidden = !on;
    $('btnIssues').textContent = `${on ? '▾' : '▴'} 檢查`;
    try {on ? localStorage.setItem('tools.ui.issues', '1') : localStorage.removeItem('tools.ui.issues');}
    catch {}
};
$('btnIssues').onclick = () => showIssues($('issues').hidden);showIssues((() => {try {return !!localStorage.getItem('tools.ui.issues');} catch {return false;}})());
reloadGame();

window.__ui = {S, DOCS, edit, editLocal, save, saveAll, cancelDoc, dropDoc, renameDoc, isDirty, undoOf: (w = curWhere()) => DOCS.get(w)?.undo ?? [], select, clickDoc, closeDoc, tab: () => TAB, selectNode, moveNode, moveTo, addNew, addAt, peek, TRY, undoRedo, nodeAt, nodeIn, docOf, reload, TPL, FOLD, foldAll, JDRAFT, setJsonMode};
