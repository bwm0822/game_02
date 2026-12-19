// 試穿：選紙娃娃型角色、五格各挑一件裝備（只是試穿，不寫回 inv.equips），用數字調部位（part.json，全角色共用）跟裝備 equip 的擺放
// 擺放分頁另外調 body 的支點（neck／wristF／wristB，畫布拖十字）
// 動畫模式編 anim.json（全武器共用的武器動畫，動的是拿武器那隻手的手腕，equip.hand；otherKeys＝另一隻手自己一排影格）：畫布拖手腕／旋轉把手／支點，時間軸拖影格／ready／hit
// 同時編 role.json、part.json、item.json、anim.json：undo 一起記，存檔各自比對外部修改、三方合併；動畫數學跟遊戲共用 src/core/pose.js
import * as FS from '../common/fs.js';
import * as SH from '../common/shell.js';
import * as ST from '../common/settings.js';
import '../common/splitter.js';
import {$, h, ask, status, showWarn} from '../common/dom.js';
import {str, isObj, getAt, setAt, parseNum, merge3} from '../common/obj.js';
import * as IC from '../common/icons.js';
import {createFold} from '../common/fold.js';
import * as HD from '../common/handles.js';
import * as PT from '../common/part.js';
import {show, showMenu} from '../common/showmenu.js';
import * as PZ from '../common/panzoom.js';
import {hidden, hideChecks} from '../common/headhide.js';
import {fillBg, ANCHOR, drawBoxes, drawAnchor} from '../role/preview.js';
import {DEPTH, BACK_DEPTH, REAR_DEPTH, BACK_NODE, CAT, roleTree, nodeOf, depthOf, ANIM_LIFT} from '../role/schema.js';
import {treeEls} from '../common/views.js';
import {EASE, dirTo, animTrack, animEnd, animFx, poseAt as trackPose, trackEnd, animSfx, weaponAnim as animOf} from '../../src/core/pose.js';
import {equipFor, equipParts, partFor, sexOk, hiddenParts, PIVOTS, WRISTS, pivotOf, atPivot, fromPivot, rigOf, handOf, heldOf, handItems, isHandheld} from '../../src/core/equip.js';

const FILES = ['role.json', 'part.json', 'item.json', 'anim.json'];
const PARTS = [['body', '身體'], ['shoes', '鞋子'], ['cloth', '衣服'], ['head', '頭'], ['hair', '頭髮'], ['hat', '帽子'], ['handF', '前手'], ['handB', '後手']];
// 空格剪影同遊戲 setting.js 的 CAT2ICON
const SLOTS = [['CAT_WEAPON', '武器', 'icons:80'], ['CAT_HELMET', '頭盔', 'icons:113'], ['CAT_CHESTPLATE', '護甲', 'icons:119'], ['CAT_GLOVES', '手套', 'icons:128'], ['CAT_BOOTS', '靴子', 'icons:130'],
    ['CAT_EQUIP', '道具', 'icons:170']];
const NUMS = [['scale', '1'], ['x', '0'], ['y', '0'], ['a', '0'], ['ox', '0.5'], ['oy', '1']];
const {PIVOT_NAMES, PIVOT_COLOR} = HD;
// 顯示選項（view、錨點、b/g/z、支點）在 showmenu.js 的 show，跟角色／部位分頁共用
// 預覽播放時 ready 停一下（模擬前撲）、hold 停一下（模擬等箭飛）
const PAUSE = {ready: 100, hold: 300};
const SNAP = 15;
const BG = ['#1b1c1f', '#222428'];   // 棋盤格兩色
const BG_KEY = 'tools.fit.bg';

const S = {
    json: null,                 // public/assets/json
    doc: Object.fromEntries(FILES.map(f => [f, {data: {}, saved: {}, diskText: null}])),
    hist: [], hi: -1,
    rid: null,
    slots: {},                  // cat → item id，換角色不動
    alpha: {},                  // cat → 預覽透明度 0～1（沒寫＝1），只是顯示用、不存檔
    cur: 'CAT_WEAPON',          // 選中的格子，下方面板顯示它
    pick: null,                 // 畫布上選中的部件：部位 kind 或裝備 cat（裝備時跟 cur 同步）
    flip: false,                // 倍率／位置看 panzoom.js 的 V
    mode: 'fit',                // fit 擺放／anim 動畫
    aid: null, ms: 0, key: -1,  // 編輯中的動畫、時間軸位置(ms)、選中的影格(ms 剛好在影格上才有)
    row: 'keys',                // 選中的影格在哪排：keys 拿武器的手／otherKeys 另一隻手
    target: 0,                  // 目標方向（度，0＝右、90＝下）
    dragW: false,               // 擺放分頁拖十字改：false 身體支點／true 武器的手腕位移（不記住）
    bg: null,                   // 畫布純色背景，null＝棋盤格
};
try {S.bg = localStorage.getItem(BG_KEY);} catch {}
const LINK_KEY = 'tools.fit.headLink';
try {S.headLink = localStorage.getItem(LINK_KEY) === '1';} catch {}

function setHeadLink(on)
{
    S.headLink = on;
    try {on ? localStorage.setItem(LINK_KEY, '1') : localStorage.removeItem(LINK_KEY);} catch {}
}

function setBg(c)
{
    S.bg = c;
    try {c ? localStorage.setItem(BG_KEY, c) : localStorage.removeItem(BG_KEY);} catch {}
    drawPv();
}

const F = createFold();

const roles = () => S.doc['role.json'].data;
const parts = () => S.doc['part.json'].data;
const items = () => S.doc['item.json'].data;
const anims = () => S.doc['anim.json'].data;
const role = () => roles()[S.rid];
const anim = () => anims()[S.aid];
const isDoll = (r) => !!(r.head || r.handF || r.handB);
const dirtyOf = (f) => str(S.doc[f].data) !== str(S.doc[f].saved);
const isDirty = () => FILES.some(dirtyOf);
// 女角（sex 不是 m）的裝備擺放：equip[sex] 蓋掉 scale/x/y（同遊戲 equipFor）；數字欄改的是 equip[sex]，第一次改從基準複製
const SEX_NUMS = ['scale', 'x', 'y'];
const SEX_NAMES = {m: '限男', f: '限女'};
const sexKey = () => {const s = role()?.sex; return s && s !== 'm' ? s : null;};
const equipOf = (id) => equipFor(items()[id]?.equip, role()?.sex, items()[id]?.sex);
const bodyId = () => role()?.body;
// 實際的支點＝body 的支點＋手持道具的手腕位移（武器 equip.wristF／wristB＋道具格它那隻手的，男女共用，同遊戲 heldOf）；支點表跟選「身體」拖的十字是 bodyPivot
const slotItems = () => SLOTS.map(([cat]) => items()[S.slots[cat]]).filter(Boolean);
const heldEquip = () => heldOf(slotItems(), CAT);
// 畫得出來的手持道具：道具格跟武器搶同一隻手就不畫（遊戲裡擋著不能一起裝）
const handDrawn = () => handItems(slotItems(), CAT);
const toolClash = () => {const t = items()[S.slots.CAT_EQUIP]; return isHandheld(t, CAT) && !handDrawn().includes(t);};
// 手腕位移欄／拖十字改的是哪一件：選中道具格（而且畫得出來）＝道具，其他＝武器
const wristId = () => {
    const t = S.slots.CAT_EQUIP, w = S.slots.CAT_WEAPON;
    if (S.cur === 'CAT_EQUIP' && t && isObj(items()[t]?.equip) && !toolClash()) return t;
    return w && isObj(items()[w]?.equip) ? w : null;
};
// 道具只能改它那隻手的位移（heldOf 只加那隻手）；武器兩隻手都能改
const wristKeys = () => {const id = wristId(); return id && slotOf(items()[id]) === 'CAT_EQUIP' ? [handOf(items()[id].equip)] : WRISTS;};
const bodyPivot = (k) => pivotOf(partFor(parts(), role(), 'body'), k);
const rigNow = () => rigOf(partFor(parts(), role(), 'body'));
const pivot = (k) => pivotOf(partFor(parts(), role(), 'body'), k, heldEquip());
// 擺放分頁拖青／橘十字改武器（或道具）的位移（脖子鎖住）；選了道具但目前沒有能改的那件＝什麼都不能拖，不可以退回去改身體
const dragWeapon = () => S.dragW && !!wristId();
// 十字畫在哪：改身體＝身體自己的支點、改道具＝加了位移的實際手腕
const crossAt = (k) => S.dragW ? pivot(k) : bodyPivot(k);
const r1 = (v) => Math.round(v * 10) / 10;
const r4 = (v) => Math.round(v * 1e4) / 1e4;

// 🔗 頭帶頭髮：用改前／改後實際生效的值算差，x/y/a 加一樣的差、scale 乘一樣的倍率（頭髮對頭的偏移跟著縮）；
// 頭髮照自己的規則寫（限定性別或男角＝基準，女角＝f、第一次從基準複製），a 一律基準
const LINK_NUMS = ['scale', 'x', 'y', 'a'];
const headNow = () => {const p = partFor(parts(), role(), 'head') ?? {}; return {scale: p.scale ?? 1, x: p.x ?? 0, y: p.y ?? 0, a: p.a ?? 0};};
function linkHair(b)
{
    const hp = parts()[role()?.hair];
    if (!hp) return;
    const n = headNow(), c = partFor(parts(), role(), 'hair'), k = b.scale ? n.scale / b.scale : 1;
    const v = {scale: (c.scale ?? 1) * k, x: n.x + ((c.x ?? 0) - b.x) * k, y: n.y + ((c.y ?? 0) - b.y) * k, a: (c.a ?? 0) + n.a - b.a};
    const sx = hp.sex ? null : sexKey();
    if (sx && !isObj(hp[sx])) hp[sx] = Object.fromEntries(SEX_NUMS.map(s => [s, hp[s]]).filter(([, x]) => x !== undefined));
    const old = {scale: c.scale ?? 1, x: c.x ?? 0, y: c.y ?? 0, a: c.a ?? 0};
    for (const s of LINK_NUMS)
        if (r4(v[s]) !== r4(old[s])) (sx && SEX_NUMS.includes(s) ? hp[sx] : hp)[s] = r4(v[s]);
}
const rad = (d) => d * Math.PI / 180;

// ---------- 歷史 ----------
const snap = () => FILES.map(f => str(S.doc[f].data));

function resetHist()
{
    S.hist = [snap()];
    S.hi = 0;
}

function commit(fn)
{
    const prev = str(snap());
    fn();
    const now = snap();
    if (str(now) !== prev)
    {
        S.hist.length = S.hi + 1;
        S.hist.push(now);
        if (S.hist.length > 300) S.hist.shift();
        S.hi = S.hist.length - 1;
    }
    render();
}

function restore(i)
{
    S.hi = i;
    FILES.forEach((f, k) => {S.doc[f].data = JSON.parse(S.hist[i][k]);});
    render();
}
const undo = () => S.hi > 0 && restore(S.hi - 1);
const redo = () => S.hi < S.hist.length - 1 && restore(S.hi + 1);

// ---------- 讀寫 ----------
// 殼給專案根目錄；無頭測試可以直接給 public/assets
async function setRoot(dir)
{
    let assets = dir, json = await FS.tryDir(dir, 'json');
    if (!json)
    {
        assets = await FS.tryDir(await FS.tryDir(dir, 'public') ?? dir, 'assets');
        json = assets && await FS.tryDir(assets, 'json');
    }
    if (!json) throw new Error(`「${dir.name}」裡沒有 public/assets/json`);
    for (const f of FILES) if (!await FS.tryFile(json, f)) throw new Error(`「${dir.name}」裡沒有 public/assets/json/${f}`);
    S.json = json;
    S.assets = assets;
    for (const f of FILES) await load(f);
    await loadPids();
    await loadSfx();
    // 數字欄的步進看 tools/settings.json，讀不到用內建值
    await ST.load(dir).catch(e => showWarn(`tools/settings.json 讀不到：${e.message}`));
    resetHist();
    if (!role() || !isDoll(role())) select(null);
    else render();
    status('');
}

// 粒子 id（anim.json 的 fx 下拉用，唯讀；粒子分頁存檔時重讀）
async function loadPids()
{
    try {S.pids = Object.keys(JSON.parse(await FS.readText(S.json, 'particle.json')));}
    catch {S.pids = [];}
}

// 音效 key（anim.json 的 sfx 下拉用）：audios/sfx/*.wav 的檔名；回傳清單有沒有變
async function loadSfx()
{
    const old = str(S.sfxKeys);
    try {S.sfxKeys = (await FS.listDir(await FS.resolveDir(S.assets, 'audios/sfx'))).files.filter(f => f.name.endsWith('.wav')).map(f => f.name.slice(0, -4));}
    catch {S.sfxKeys = [];}
    return str(S.sfxKeys) !== old;
}

async function load(file)
{
    const text = await FS.readText(S.json, file);
    Object.assign(S.doc[file], {diskText: text, saved: JSON.parse(text), data: JSON.parse(text)});
}

async function reload()
{
    if (isDirty() && await ask('重新讀取', '還沒存檔的修改會不見', [['ok', '重新讀取'], ['cancel', '取消']]) !== 'ok') return;
    for (const f of FILES) await load(f);
    await loadPids();
    await loadSfx();
    resetHist();
    select(S.rid);
}

async function save()
{
    if (!S.json) return showWarn('先在上方選擇專案資料夾');
    const done = [];
    for (const file of FILES)
    {
        const d = S.doc[file];
        if (!dirtyOf(file)) continue;
        const disk = await FS.readText(S.json, file);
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
        await FS.writeFile(S.json, file, new Blob([text]));
        d.diskText = text;
        d.saved = JSON.parse(text);
        SH.notifySaved(file);
        done.push(file);
    }
    status(done.length ? `已存 ${done.join('、')}　${new Date().toLocaleTimeString()}` : '沒有修改');
    render();
}

// 別的分頁存了檔：沒改過就重讀（undo 紀錄從現在重算），改過就只提示（存檔時會合併）
async function onSaved(file)
{
    if (file === 'particle.json' && S.json) {await loadPids(); return render();}
    if (!FILES.includes(file) || !S.json) return;
    if (dirtyOf(file)) return showWarn(`${file} 在別的分頁存過了，存檔時會合併`);
    await load(file);
    resetHist();
    select(S.rid);
    status(`${file} 在別的分頁存過了，已重讀`);
}

// ---------- 選角色、換裝 ----------
// 換角色裝備不動，只清掉道具已經不在（或沒有 equip）的格子
function select(rid)
{
    S.rid = rid;
    const wid = S.slots.CAT_WEAPON;
    for (const [cat, id] of Object.entries(S.slots)) if (!isObj(items()[id]?.equip)) delete S.slots[cat];
    if (S.slots.CAT_WEAPON !== wid) weaponAnim();
    render();
}

const origEquips = () => (role()?.inv?.equips ?? []).map(e => isObj(e) ? e.id : e)
    .filter(id => isObj(items()[id]?.equip) && SLOTS.some(([c]) => c === items()[id].cat));

// 穿原裝：六格整組換成角色的 inv.equips，原裝沒有的格子清空
function wearOrig()
{
    S.slots = {};
    for (const id of origEquips()) S.slots[items()[id].cat] = id;
    weaponAnim();
    render();
}

function setAlpha(cat, v)
{
    if (v >= 1) delete S.alpha[cat];
    else S.alpha[cat] = Math.max(0, v);
    drawPreview();
}

function setSlot(cat, id)
{
    if (id) S.slots[cat] = id;
    else delete S.slots[cat];
    if (cat === 'CAT_WEAPON') weaponAnim();
    render();
}

// 換武器時動畫切到那把武器的普攻動畫（同遊戲 pose.js 的 weaponAnim）；空手或指到不存在的動畫就切到（無）
function weaponAnim()
{
    const wid = S.slots.CAT_WEAPON, a = wid ? animOf(items()[wid]) : null;
    if (a && !anims()[a]) showWarn(`${wid} 的 anim ${a} 不存在`);
    const aid = anims()[a] ? a : null;
    if (aid !== S.aid) {S.aid = aid; setMs(0);}
}

// 道具格也收有 equip 的 CAT_ITEM（播種／施肥暫拿的種子袋、肥料）
const slotOf = (it) => it?.cat === 'CAT_ITEM' ? 'CAT_EQUIP' : it?.cat;

const emptyIcon = (cat, size) => {
    const el = IC.iconEl(SLOTS.find(([c]) => c === cat)[2], size);
    el.classList.add('empty');
    return el;
};
const slotIcon = (cat, size) => S.slots[cat] ? IC.iconEl(items()[S.slots[cat]].icon, size) : emptyIcon(cat, size);

// 點格子：選中並跳出挑選視窗；點 icon 就穿上並關窗，點窗外或 Esc 不改
function pickEquip(cat)
{
    S.cur = S.pick = cat;
    render();
    const dlg = $('dlgEquip'), name = SLOTS.find(([c]) => c === cat)[1];
    // 只列 sex 符合角色的；目前穿的不符也留著、標 ⚠
    const sex = role()?.sex, cur = S.slots[cat];
    const opts = Object.keys(items()).filter(i => slotOf(items()[i]) === cat && isObj(items()[i].equip) && (sexOk(items()[i], sex) || i === cur));
    const tile = (id, icon, lab) => h('div', {class: 'tile' + ((cur ?? '') === id ? ' sel' : ''), dataset: {id}, title: id || '卸下',
        onclick: () => {dlg.close(); setSlot(cat, id);}}, icon, h('div', {class: 'lab'}, lab));
    dlg.replaceChildren(
        h('div', {class: 'title'}, `選擇${name}`),
        h('div', {class: 'tiles'},
            tile('', emptyIcon(cat, 40), '卸下'),
            opts.map(i => tile(i, IC.iconEl(items()[i].icon, 40), `${sexOk(items()[i], sex) ? '' : '⚠ '}${items()[i].lab ?? i}`))));
    dlg.onclick = (e) => {if (e.target === dlg) dlg.close();};
    dlg.showModal();
}

// ---------- 畫面 ----------
function render()
{
    const focus = document.activeElement?.dataset?.k;
    drawList();
    drawView();
    drawPv();
    $('btnUndo').disabled = S.hi <= 0;
    $('btnRedo').disabled = S.hi >= S.hist.length - 1;
    $('btnSave').disabled = $('btnReload').disabled = !S.json;
    $('dirty').hidden = !isDirty();
    SH.setDirty(isDirty());
    if (focus) document.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
}

function drawList()
{
    const ids = Object.keys(roles()).filter(id => isDoll(roles()[id]));
    const saved = S.doc['role.json'].saved, psaved = S.doc['part.json'].saved;
    // 用到的部位改過也算
    const roleDirty = (id) => str(roles()[id]) !== str(saved[id])
        || PARTS.some(([k]) => {const pid = roles()[id][k]; return pid && str(parts()[pid]) !== str(psaved[pid]);});
    // 同角色分頁的 kind ▸ 子分類樹（只看不改）；子分類順序照全部角色算，跟角色分頁一致
    const item = (id) => h('div', {class: 'item' + (id === S.rid ? ' sel' : ''), dataset: {id}, onclick: () => select(id === S.rid ? null : id)},
        IC.iconEl(roles()[id].icon, 24),
        h('span', {class: 'id'}, id),
        h('span', {class: 'lab'}, roles()[id].lab ?? ''),
        roleDirty(id) && h('span', {class: 'mark dirty'}, '●'));
    $('list').replaceChildren(...treeEls(F, roleTree(roles(), ids), {sel: S.rid, item, unpick: () => select(null), render}));
}

// file 裡 id 那筆的 path；空字串＝刪 key（遊戲用預設值），req 的欄位不能清空；after 在同一筆 undo 裡跑
function numInput(file, id, path, ph, {req, after, pre, lock} = {})
{
    const k = `${file}|${id}|${path.join('.')}`, v = getAt(S.doc[file].data[id], path);
    // 空白時 ↑↓／上下三角形會從 0 起跳：先填入 placeholder（預設值）再讓瀏覽器步進
    const fromPh = (el) => {if (el.value === '' && Number.isFinite(parseFloat(el.placeholder))) el.value = el.placeholder;};
    return h('input', {type: 'number', step: ST.step(path.at(-1)) ?? 'any', class: 'num', value: v ?? '', placeholder: ph, dataset: {k},
        disabled: !!lock, title: lock || '',
        onkeydown: (e) => {if (e.key === 'ArrowUp' || e.key === 'ArrowDown') fromPh(e.target);},
        onmousedown: (e) => {if (e.offsetX > e.target.clientWidth - 20) fromPh(e.target);},
        onchange: (e) => {
            const n = parseNum(e.target.value);
            if (typeof n === 'string') {showWarn(`${path.join('.')} 要是數字`); return render();}
            if (req && n === undefined) {showWarn(`${path.join('.')} 不能空白`); return render();}
            commit(() => {const b = pre?.(); setAt(S.doc[file].data[id], path, n); after?.(n, b);});
        }});
}


// file 裡 id 那筆的 base（裝備是 ['equip']、部位是 []）：女角的 scale/x/y 改 base[sx]，第一次改從基準複製
// only＝道具／部位限定的性別（item.sex、part.sex）：遊戲不套 f，一律改基準
// link＝改完 scale/x/y/a 之後呼叫 link(改前的值)（頭帶頭髮）；lock＝scale/x/y/a 鎖住（連動時的頭髮），值是提示文字
function sexCells(file, id, base, only, link, lock)
{
    const sx = only ? null : sexKey(), e = getAt(S.doc[file].data[id], base) ?? {}, had = isObj(e[sx]);
    const fill = () => {
        const eq = getAt(S.doc[file].data[id], base), o = eq[sx];
        eq[sx] = Object.fromEntries(SEX_NUMS.map(k => [k, o[k] ?? e[k]]).filter(([, v]) => v !== undefined));
    };
    return NUMS.map(([k, ph]) => {
        const L = !LINK_NUMS.includes(k) ? {} : {lock, ...(link && {pre: headNow, after: (n, b) => link(b)})};
        return h('td', null, sx && SEX_NUMS.includes(k)
            ? numInput(file, id, [...base, sx, k], String(e[k] ?? ph), {pre: L.pre, lock: L.lock, after: (n, b) => {if (!had && n !== undefined) fill(); L.after?.(n, b);}})
            : numInput(file, id, [...base, k], ph, L));
    });
}

const sexHead = (first, only) => {
    const sx = only ? null : sexKey();
    return h('tr', null, first.map(t => h('th', null, t)), NUMS.map(([k]) => h('th', null, sx && SEX_NUMS.includes(k) ? `${k}（${sx}）` : k)));
};

function equipTable(id)
{
    const only = items()[id].sex, sx = only ? null : sexKey(), has = sx && isObj(items()[id].equip?.[sx]);
    return [
        h('table', {class: 'fit'}, sexHead([], only), h('tr', null, sexCells('item.json', id, ['equip'], only))),
        only && h('div', {class: 'sexnote dim'}, `${SEX_NAMES[only] ?? only}：scale／x／y 是基準（不套女版 f）`),
        sx && h('div', {class: 'sexnote dim'}, has ? `scale／x／y 是 equip.${sx}（這個性別專用）` : `沒有 equip.${sx}，顯示的是共用值；改了就建立 equip.${sx}`,
            has && h('button', {class: 'delsex', onclick: () => commit(() => {delete items()[id].equip[sx];})}, '刪除女版')),
    ];
}

// h() 用屬性掛事件，focusin 沒有 on 屬性
const onFocusIn = (el, fn) => {el.addEventListener('focusin', fn); return el;};

const usersOf = (pid) => Object.keys(roles()).filter(rid => PARTS.some(([k]) => roles()[rid][k] === pid));

function drawView()
{
    const r = role();
    if (!r) return $('view').replaceChildren(h('div', {class: 'dim'}, S.json ? '沒有紙娃娃型角色（要有 head 或 handF／handB）' : '先在上方選擇專案資料夾'));
    const tab = (m, text) => h('button', {class: 'tab' + (S.mode === m ? ' sel' : ''), dataset: {mode: m}, onclick: () => {S.mode = m; playing++; render();}}, text);
    const orig = origEquips().length > 0;
    // 左鍵換裝、右鍵只選中該格；擺放分頁每格下方是透明度
    const slots = h('div', {class: 'slots'}, SLOTS.map(([cat, name]) => h('div', {class: 'slotcol', dataset: {cat}},
        h('div', {class: 'slot' + (cat === S.cur ? ' sel' : ''), dataset: {cat}, title: S.slots[cat] ? `${name}：${S.slots[cat]}` : name,
            onclick: () => pickEquip(cat), oncontextmenu: (e) => {e.preventDefault(); S.cur = S.pick = cat; render();}}, slotIcon(cat, 40)),
        S.mode === 'fit' && alphaBar(cat))),
        h('button', {class: 'orig', disabled: !orig, title: orig ? '六格換成這個角色的 inv.equips' : '這個角色沒有原裝', onclick: wearOrig}, '穿原裝'));
    $('view').replaceChildren(h('div', null,
        h('div', {class: 'tabs'}, tab('fit', '擺放'), tab('anim', '動畫')),
        h('div', {class: 'head'}, IC.iconEl(r.icon, 48), h('span', {class: 'bigid'}, S.rid), h('span', {class: 'dim'}, r.lab ?? '')),
        S.mode === 'anim' ? animView(slots) : fitView(r, slots)));
}

function fitView(r, slots)
{
    const hide = hiddenNow();
    // 每個部位一個下拉挑 part.json 同 kind 的條目（寫 role.json，跟數字一起 undo）；沒挑的部位數字欄空著
    const partRows = PARTS.map(([k, name]) => {
        const pid = r[k], p = parts()[pid], n = pid ? usersOf(pid).length : 0;
        // 只列 sex 符合角色的；目前用的不符也留著、標 ⚠
        const ids = Object.keys(parts()).filter(id => parts()[id].kind === k && sexOk(parts()[id], r.sex));
        const opts = pid && !ids.includes(pid) ? [...ids, pid] : ids;
        const wrong = p && !sexOk(p, r.sex);
        // 這列有焦點＝畫布上選中這個部位（反過來畫布點了也會標這列）
        return onFocusIn(h('tr', {class: 'partrow' + (S.pick === k ? ' sel' : ''), dataset: {pick: k}},
            h('td', null, alphaBar(k, !p)),
            h('td', {class: 'k'}, name, k === 'head' && h('label', {class: 'headlink', title: '連動頭髮：改頭的 scale／x／y／a，頭髮跟著動（x/y/a 加一樣的差、scale 乘一樣的倍率）'},
                h('input', {type: 'checkbox', checked: !!S.headLink, onchange: (e) => {setHeadLink(e.target.checked); render();}}), '🔗')),
            h('td', null, h('select', {class: 'part', dataset: {k: `role.json|${S.rid}|${k}`},
                    onchange: (e) => commit(() => setAt(role(), [k], e.target.value || undefined))},
                    h('option', {value: '', selected: !pid}, '（無）'),
                    opts.map(id => {
                        const lab = parts()[id]?.name ? `${parts()[id].name}（${id}）` : id;
                        return h('option', {value: id, selected: id === pid}, parts()[id] && !sexOk(parts()[id], r.sex) ? `⚠ ${lab}` : lab);
                    })),
                pid && !p && h('span', {class: 'warn'}, '（part.json 沒有）'),
                wrong && h('span', {class: 'warn sexwarn'}, `⚠ ${SEX_NAMES[p.sex] ?? p.sex}`),
                n > 1 && h('span', {class: 'dim shared', title: usersOf(pid).join('、')}, `（共用 ${n} 個角色）`),
                hide.has(k) && h('span', {class: `dim hidden-${k}`}, '（目前被裝備隱藏）')),
            p ? sexCells('part.json', pid, [], p.sex, k === 'head' && S.headLink && linkHair, k === 'hair' && S.headLink && '🔗 連動中：頭髮跟著頭動，要單獨調先關掉頭列的 🔗')
                : NUMS.map(() => h('td'))), () => pickQuiet(k));
    });
    const id = S.slots[S.cur], it = items()[id], name = SLOTS.find(([c]) => c === S.cur)[1];
    return [
        h('div', {class: 'title'}, '角色部件（part.json，用到同一個部位的角色都會一起變）'),
        h('table', {class: 'fit'}, sexHead(['', '部件', '部位']), partRows),
        pivotTable(),
        h('div', {class: 'title'}, '裝備（item.json，全角色共用；換裝只是試穿，不會寫回角色）'),
        slots,
        h('div', {class: 'equipname'}, h('span', {class: 'k'}, name),
            id ? [h('span', {class: 'bigid'}, id), h('span', {class: 'dim'}, it.lab ?? ''),
                !sexOk(it, r.sex) && h('span', {class: 'warn sexwarn'}, `⚠ ${SEX_NAMES[it.sex] ?? it.sex}`),
                S.cur === 'CAT_EQUIP' && toolClash() && h('span', {class: 'warn handwarn'}, `⚠ 跟武器 ${S.slots.CAT_WEAPON} 同一隻手，遊戲裡不能一起裝（預覽不畫）`),
                h('label', {class: 'hidehair'}, h('input', {type: 'checkbox', checked: !!it.equip?.hideHair, dataset: {k: `item.json|${id}|equip.hideHair`},
                    onchange: (e) => commit(() => setAt(S.doc['item.json'].data[id], ['equip', 'hideHair'], e.target.checked || undefined))}), '藏頭髮'),
                S.cur === 'CAT_GLOVES' && h('label', {class: 'hidehand'}, h('input', {type: 'checkbox', checked: !!it.equip?.hideHand, dataset: {k: `item.json|${id}|equip.hideHand`},
                    onchange: (e) => commit(() => setAt(S.doc['item.json'].data[id], ['equip', 'hideHand'], e.target.checked || undefined))}), '藏手')]
                : h('span', {class: 'dim'}, '（空）')),
        id && equipTable(id),
    ];
}

// body 條目上的支點：不分男女都寫基準（男女各有自己的身體條目，支點跟著身體走），x／y 只填一個時另一個補上目前值
// 掛在支點上的部位數字相對支點：移支點整組跟著走
// 武器格有武器時多三欄＝武器的手腕位移（equip.wristF／wristB，疊在 body 支點上、男女共用，清空三格＝刪掉）
function pivotTable()
{
    const pid = bodyId(), p = parts()[pid];
    if (!p) return null;
    const wid = wristId(), wn = wid && slotOf(items()[wid]) === 'CAT_EQUIP' ? '道具' : '武器';
    const wcells = (k) => !wid ? null : wristKeys().includes(k)
        ? ['x', 'y', 'a'].map(c => h('td', {class: 'wrist'}, numInput('item.json', wid, ['equip', k, c], '0')))
        : ['x', 'y', 'a'].map(() => h('td'));
    const row = (k) => {
        const base = [k], cur = bodyPivot(k);
        // 清空 x／y＝刪掉整個支點（回到基準／0）；清空 a 只刪 a
        const fill = (c) => (n) => {
            const o = getAt(p, base);
            if (n === undefined) {if (c !== 'a') setAt(p, base, undefined);}
            else {o.x ??= cur.x; o.y ??= cur.y; if (cur.a && c !== 'a') o.a ??= cur.a;}
        };
        return h('tr', null,
            h('td', {class: 'k', style: `color:${PIVOT_COLOR[k]}`}, PIVOT_NAMES[k]),
            h('td', null, k),
            ['x', 'y', 'a'].map(c => h('td', {class: 'bodyp'}, numInput('part.json', pid, [...base, c], String(cur[c]), {after: fill(c)}))),
            wcells(k));
    };
    const dragTab = (w, text) => h('button', {class: 'tab' + (!!S.dragW === w ? ' sel' : ''), dataset: {drag: w ? 'weapon' : 'body'},
        disabled: w && !wid, title: !w ? '十字＝身體自己的支點（part.json，所有用這個身體的角色）' : wid ? `十字＝身體支點＋${wn}偏移後的手腕，只寫 ${wid} 的 equip（item.json）；手跟著${wn}走，身體的數字不變` : '武器格沒有東西（選道具格＝改道具的）', onclick: () => {S.dragW = w; render();}}, text);
    return [
        h('div', {class: 'title'}, `支點（body ${pid}，男女共用；畫布上拖十字也可以；a＝靜止角度；掛在上面的部位、裝備數字相對支點，會跟著一起移動、轉）`
            + (wid ? `；${wn}欄＝${wid} 的手腕位移 equip.${wristKeys().join('／')}，疊在 body 支點上、男女共用（選道具格改道具的、其他格改武器的）` : '')),
        h('div', {class: 'dragmode'}, h('span', {class: 'dim'}, '拖十字改：'), dragTab(false, '身體'), dragTab(true, wid ? wn : '武器'),
            S.dragW && !wid && h('span', {class: 'warn dragnone'}, '⚠ 目前沒有能改的武器／道具，十字鎖住（選道具格，或切回「身體」）')),
        h('table', {class: `fit pivots ${S.dragW ? 'onitem' : 'onbody'}`}, h('tr', null, ['支點', '', 'x', 'y', 'a', ...(wid ? [`${wn}偏移 x`, `${wn}偏移 y`, `${wn}偏移 a`] : [])].map((t, i) => h('th', {class: i > 4 ? 'wrist' : i > 1 ? 'bodyp' : ''}, t))), PIVOTS.map(row)),
    ];
}

// 拖滑桿只重畫預覽，不整頁重繪（會打斷拖拉）；key＝裝備 cat 或部位 kind
function alphaBar(key, disabled)
{
    const pct = Math.round((S.alpha[key] ?? 1) * 100);
    return h('input', {type: 'range', class: 'alphabar', min: 0, max: 100, value: pct, disabled: !!disabled, dataset: {alpha: key},
        title: `透明度 ${pct}%（只影響預覽，不存檔）`,
        oninput: (e) => {e.target.title = `透明度 ${e.target.value}%（只影響預覽，不存檔）`; setAlpha(key, e.target.value / 100);}});
}

// ---------- 動畫 ----------
// 動的是拿武器那隻手的手腕（equip.hand，空手＝前手 wristF、弓＝後手 wristB）：待機＝body 的那個支點（位置＋靜止角度 a）；手、武器、手套掛在上面（同遊戲 COM_Anim）
const hand = () => handOf(heldEquip());
const wristRest = () => {const p = pivot(hand()); return {x: p.x, y: p.y, angle: p.a};};
const wristParts = () => role() ? partsOf(role()).filter(pt => pt.node === hand()) : [];
const facing = () => S.mode === 'anim' ? Math.cos(rad(S.target)) < 0 : S.flip;
const dirOf = () => dirTo(Math.cos(rad(S.target)), Math.sin(rad(S.target)), facing() ? -1 : 1);
const rotOf = (an = anim()) => an?.follow ? dirOf() : 0;

function trackOf(an = anim())
{
    if (!wristParts().length || !an?.keys?.length) return null;
    const rest = wristRest();
    return animTrack(an, rest, rest, dirOf());
}

// 另一隻手（不拿武器那隻）：anim.otherKeys 自己一條 track，沒影格或那隻手腕上沒東西＝null（不動）
// S.row＝選中的影格在哪一排（keys＝拿武器的手、otherKeys＝另一隻手），S.key 是那排的 index
const otherHand = () => hand() === 'wristB' ? 'wristF' : 'wristB';
const otherName = () => otherHand() === 'wristF' ? '前手' : '後手';
const otherRest = () => {const p = pivot(otherHand()); return {x: p.x, y: p.y, angle: p.a};};
const otherParts = () => role() ? partsOf(role()).filter(pt => pt.node === otherHand()) : [];
function otherTrackOf(an = anim())
{
    if (!an?.otherKeys?.length || !otherParts().length) return null;
    const rest = otherRest();
    return animTrack(an, rest, rest, dirOf(), an.otherKeys);
}
const rowKeys = (row = S.row, an = anim()) => an?.[row] ?? [];
const restOf = (row) => row === 'otherKeys' ? otherRest() : wristRest();
const rowTrack = (row, an = anim()) => row === 'otherKeys' ? otherTrackOf(an) : trackOf(an);

// 遊戲裡 ready、hold 會停住等程式，預覽各停 PAUSE 毫秒；e 是播放經過的真實時間，回傳時間軸 ms
function playLen(an, tr) {return trackEnd(tr) + (an.ready ? PAUSE.ready : 0) + (an.hold ? PAUSE.hold : 0);}
function playMs(an, tr, e)
{
    const marks = [[an.ready, PAUSE.ready], [an.hold ? tr.end : 0, PAUSE.hold]].filter(([t]) => t).sort((a, b) => a[0] - b[0]);
    let ms = e;
    for (const [t, pause] of marks)
    {
        if (ms <= t) break;
        ms = Math.max(t, ms - pause);
    }
    return Math.min(ms, trackEnd(tr));
}

// 停在某格的時間就選那格：先找目前那排、沒有再找另一排
function setMs(ms, row = S.row)
{
    S.ms = ms;
    const other = row === 'keys' ? 'otherKeys' : 'keys';
    const i = rowKeys(row).findIndex(k => k.t === ms), j = i < 0 ? rowKeys(other).findIndex(k => k.t === ms) : -1;
    [S.row, S.key] = i >= 0 || j < 0 ? [row, i] : [other, j];
}

// 畫面上（已轉向）的位移／位置換回影格座標：follow 的動畫要反轉 dir
function unrotVec(an, dx, dy)
{
    const r = -rad(rotOf(an)), [c, s] = [Math.cos(r), Math.sin(r)];
    return [dx * c - dy * s, dx * s + dy * c];
}
function unrotPt(an, p)
{
    const pv = an.pivot ?? {x: 0, y: 0}, [dx, dy] = unrotVec(an, p.x - pv.x, p.y - pv.y);
    return {x: pv.x + dx, y: pv.y + dy};
}

// 加在 row 那排：選了那排的 #i 插在它跟前一格中間，沒選接在最後一格後面半個收回段；姿勢取該時間的補間
// 另一隻手第一格：放在播放頭（在 0 就放拿武器那排的第一格），姿勢＝靜止（還沒參與）
function addKey(row = 'keys')
{
    const an = anim();
    if (!an) return;
    const keys = rowKeys(row), i = row === S.row ? S.key : -1, last = keys.at(-1);
    const ms = i >= 0 ? Math.round(((keys[i - 1]?.t ?? 0) + keys[i].t) / 2)
        : last ? last.t + Math.round(an.back ? an.back / 2 : 100)
        : row === 'otherKeys' ? Math.round(S.ms) || an.keys[0]?.t || 100 : 100;
    if (keys.some(k => k.t === ms) || ms <= 0) {showWarn(`#${i + 1} 跟前一格間隔太小，插不進去`); return render();}
    const tr = rowTrack(row), p = tr ? trackPose(tr, ms) : restOf(row), q = unrotPt(an, p);
    commit(() => {
        an[row] ??= [];
        an[row].push({t: ms, x: r1(q.x), y: r1(q.y), a: r1(p.angle - rotOf(an)), ease: 'Quad.Out'});
        an[row].sort((a, b) => a.t - b.t);
        setMs(ms, row);
    });
}

function pickKey(row, i)
{
    if (row === S.row && i === S.key) S.key = -1;
    else setMs(rowKeys(row)[i].t, row);
    render();
}

// 另一隻手刪光＝拿掉 otherKeys（不參與）
function delKey(row, i)
{
    commit(() => {
        const an = anim();
        an[row].splice(i, 1);
        if (row === 'otherKeys' && !an.otherKeys.length) delete an.otherKeys;
        setMs(S.ms);
    });
}

function newAnim(copy)
{
    const base = copy ? `${S.aid}_copy` : 'anim';
    let id = base, n = 1;
    while (anims()[id]) id = `${base}_${++n}`;
    const r = role() ? wristRest() : {x: 0, y: 0, angle: 0};
    commit(() => {
        anims()[id] = copy ? structuredClone(anim()) : {follow: false, pivot: {x: 0, y: 0}, hit: 200, back: 150, keys: [{t: 200, x: r.x, y: r.y, a: r.angle, ease: 'Quad.Out'}]};
        if (copy && anims()[id].name) anims()[id].name += '（複製）';
        S.aid = id;
        setMs(0);
    });
}

function renameAnim(to)
{
    to = to.trim();
    if (to === S.aid) return;
    if (!/^[A-Za-z0-9_-]+$/.test(to)) {showWarn('動畫 id 只能用英數字、底線跟 -'); return render();}
    if (anims()[to]) {showWarn(`已經有 ${to}`); return render();}
    const from = S.aid, d = S.doc['anim.json'], users = animUsers(from);
    commit(() => {
        d.data = Object.fromEntries(Object.entries(d.data).map(([k, v]) => [k === from ? to : k, v]));
        for (const id of users) items()[id].anim = to;
        S.aid = to;
    });
    showWarn(`${from} 改名成 ${to}${users.length ? `，道具 ${users.join('、')} 的 anim 一起改了` : ''}：技能 anim、com_action.js 的預設（chop／sweep／aim）用到的要自己改`);
}

const animUsers = (aid) => Object.keys(items()).filter(id => items()[id].anim === aid);

// anim.fx：[{particle, from?, to?}]，刪光就拿掉 fx
function addFx()
{
    commit(() => {(anim().fx ??= []).push({particle: S.pids?.[0] ?? ''});});
}
function delFx(i)
{
    commit(() => {
        const an = anim();
        an.fx.splice(i, 1);
        if (!an.fx.length) delete an.fx;
    });
}

// anim.sfx：[{key, from?}]，key＝audios/sfx/ 的檔名（scripts/sfx.mjs 合成）；試聽跟預覽播放直接放檔案
const playSfx = (key) => key && new Audio(`/assets/audios/sfx/${key}.wav`).play().catch(() => showWarn(`audios/sfx/${key}.wav 放不出來`));
function addSfx()
{
    commit(() => {(anim().sfx ??= []).push({key: ''});});
}
function delSfx(i)
{
    commit(() => {
        const an = anim();
        an.sfx.splice(i, 1);
        if (!an.sfx.length) delete an.sfx;
    });
}

async function delAnim()
{
    const users = animUsers(S.aid);
    const msg = `${users.length ? `道具 ${users.join('、')} 的 anim 會清掉、普攻變回預設動畫；` : ''}技能 anim 或 pose.js 預設（DEFAULT_ANIM）用到它的會播不出來`;
    if (await ask(`刪除動畫 ${S.aid}`, msg, [['ok', '刪除'], ['cancel', '取消']]) !== 'ok') return;
    commit(() => {
        delete anims()[S.aid];
        for (const id of users) delete items()[id].anim;
        S.aid = null;
        setMs(0);
    });
}

function animView(slots)
{
    const wid = S.slots.CAT_WEAPON, an = anim(), F = 'anim.json';
    const check = (k, text, title) => h('label', {title}, h('input', {type: 'checkbox', checked: !!an[k], dataset: {k: `${F}|${S.aid}|${k}`},
        onchange: (e) => commit(() => setAt(an, [k], e.target.checked || undefined))}), text);
    const sel = (opts, v, onchange) => h('select', {onchange}, opts.map(([o, t]) => h('option', {value: o, selected: o === v}, t)));
    const keyRow = (row) => (k, i) => h('tr', {class: row === S.row && i === S.key ? 'sel' : '', onclick: (e) => {if (e.target.matches('input, select, button')) return; pickKey(row, i);}},
        h('td', {class: 'k'}, `#${i + 1}`),
        h('td', null, numInput(F, S.aid, [row, i, 't'], '', {req: true, after: (n) => {an[row].sort((a, b) => a.t - b.t); setMs(n, row);}})),
        ['x', 'y', 'a'].map(f => h('td', null, numInput(F, S.aid, [row, i, f], '', {req: true}))),
        h('td', null, sel(Object.keys(EASE).map(e => [e, e]), k.ease ?? 'Linear', (e) => commit(() => {k.ease = e.target.value;}))),
        h('td', null, sel([['line', '直線'], ['arc', '弧線']], k.path ?? 'line', (e) => commit(() => setAt(k, ['path'], e.target.value === 'arc' ? 'arc' : undefined)))),
        h('td', null, h('button', {title: '刪除影格', onclick: () => delKey(row, i)}, '✕')));
    const keyTable = (row, cls) => h('table', {class: `fit keys ${cls}`},
        h('tr', null, ['', 't (ms)', 'x', 'y', 'a', 'ease', 'path', ''].map(t => h('th', null, t))),
        rowKeys(row).map(keyRow(row)));
    const addBtn = (row) => h('button', {onclick: () => addKey(row), title: '選了這排的影格插在它跟前一格中間、沒選接在最後；姿勢取該時間的補間'},
        row === S.row && S.key >= 0 ? `＋ 插在 #${S.key + 1} 之前` : '＋ 新增影格（最後）');
    const pids = S.pids ?? [];
    const fxRow = (f, i) => h('tr', null,
        h('td', {class: 'k'}, `#${i + 1}`),
        h('td', null, sel([...(pids.includes(f.particle) ? [] : [[f.particle ?? '', `${f.particle || '（空）'} ⚠`]]), ...pids.map(k => [k, k])], f.particle ?? '',
            (e) => commit(() => {f.particle = e.target.value;})),
            !pids.includes(f.particle) && h('span', {class: 'warn', title: 'particle.json 沒有這個 id，遊戲不會噴'}, ' ⚠')),
        h('td', null, numInput(F, S.aid, ['fx', i, 'from'], `${an.hit ?? animEnd(an)}`)),
        h('td', null, numInput(F, S.aid, ['fx', i, 'to'], an.hold ? '放開' : `${animEnd(an)}`)),
        h('td', null, h('button', {title: '刪除粒子', onclick: () => delFx(i)}, '✕')));
    const fxTable = () => h('table', {class: 'fit fxs'},
        h('tr', null, ['', 'particle', 'from (ms)', 'to (ms)', ''].map(t => h('th', null, t))),
        (an.fx ?? []).map(fxRow));
    const skeys = S.sfxKeys ?? [];
    const sfxRow = (s, i) => h('tr', null,
        h('td', {class: 'k'}, `#${i + 1}`),
        h('td', null, h('select', {dataset: {k: `${F}|${S.aid}|sfx.${i}.key`},
            onchange: (e) => {const key = e.target.value; commit(() => {s.key = key;}); playSfx(key);}},
            [...(skeys.includes(s.key) ? [] : [[s.key ?? '', s.key ? `${s.key} ⚠` : '（選音效）']]), ...skeys.map(k => [k, k])]
                .map(([o, t]) => h('option', {value: o, selected: o === (s.key ?? '')}, t))),
            s.key && !skeys.includes(s.key) && h('span', {class: 'warn', title: `audios/sfx/ 沒有 ${s.key}.wav，遊戲不會有聲音`}, ' ⚠')),
        h('td', null, numInput(F, S.aid, ['sfx', i, 'from'], `${an.hit ?? animEnd(an)}`)),
        h('td', null, h('button', {title: '試聽', onclick: () => playSfx(s.key)}, '▶'), h('button', {title: '刪除音效', onclick: () => delSfx(i)}, '✕')));
    const sfxTable = () => h('table', {class: 'fit sfxs'},
        h('tr', null, ['', 'key', 'from (ms)', ''].map(t => h('th', null, t))),
        (an.sfx ?? []).map(sfxRow));
    return [
        slots,
        h('div', {class: 'equipname'}, h('span', {class: 'k'}, '武器'),
            wid ? [h('span', {class: 'bigid'}, wid), h('span', {class: 'dim'}, `${items()[wid].lab ?? ''}（${hand() === 'wristB' ? '後手' : '前手'}）`)] : h('span', {class: 'dim'}, '（空手，揮的是前手）')),
        wid && equipTable(wid),
        h('div', {class: 'title'}, '動畫（anim.json，全武器共用；影格 x/y＝拿武器那隻手的手腕（equip.hand，沒寫＝前手 wristF）在角色上的位置，a＝手腕角度，手、武器、手套跟著動）'),
        h('div', {class: 'animbar'},
            sel([['', '（無）'], ...Object.entries(anims()).map(([k, a]) => [k, a.name ? `${k}　${a.name}` : k])], an ? S.aid : '', (e) => {S.aid = e.target.value || null; setMs(0); playing++; render();}),
            h('button', {onclick: () => newAnim(false)}, '新增'),
            an && h('button', {onclick: () => newAnim(true)}, '複製'),
            an && h('button', {onclick: delAnim}, '刪除'),
            an && h('label', null, 'id', h('input', {type: 'text', class: 'aid', value: S.aid, dataset: {k: 'aid'}, onchange: (e) => renameAnim(e.target.value)})),
            an && h('label', {title: '只給工具的下拉顯示，遊戲不讀'}, '名稱', h('input', {type: 'text', class: 'aid', value: an.name ?? '', dataset: {k: `${F}|${S.aid}|name`},
                onchange: (e) => commit(() => setAt(an, ['name'], e.target.value.trim() || undefined))}))),
        an && [
            h('div', {class: 'animprops'},
                check('follow', '轉向目標', '以「目標在正右方」來擺，播放時整組繞支點轉到目標方向'),
                check('hold', '舉著等', '播完最後一格停住，等程式叫收回（遠程等箭命中）'),
                h('label', null, '支點 x', numInput(F, S.aid, ['pivot', 'x'], '0')),
                h('label', null, 'y', numInput(F, S.aid, ['pivot', 'y'], '0')),
                h('label', {title: '播到這裡停住，等程式做身體位移（前撲／衝刺）'}, 'ready', numInput(F, S.aid, ['ready'], '0')),
                h('label', {title: '命中／放箭時刻'}, 'hit', numInput(F, S.aid, ['hit'], `${animEnd(an)}`)),
                h('label', {title: '最後一格收回靜止的時間'}, 'back', numInput(F, S.aid, ['back'], '0'))),
            keyTable('keys', ''),
            addBtn('keys'),
            h('div', {class: 'title'}, `另一隻手（${otherName()}，otherKeys：自己一排影格，座標同上、轉向目標一樣繞支點轉；沒有影格＝不動，刪光就拿掉）`),
            keyTable('otherKeys', 'okeys'),
            addBtn('otherKeys'),
            h('div', {class: 'title'}, '粒子（fx：從動的那隻手上道具的噴發點 equip.tip 噴、跟著動，空手＝手腕；from 沒寫＝hit、to 沒寫＝開始收回（舉著等＝放開才停）；到 to 停止發射、噴出去的落完；面向左自動鏡像。預覽只畫藍點）'),
            fxTable(),
            h('button', {onclick: addFx}, '＋ 新增粒子'),
            h('div', {class: 'title'}, '音效（sfx：到 from 放一次 public/assets/audios/sfx/<key>.wav，沒寫＝hit；動畫被打斷就停。▶ 播放時一起放）'),
            sfxTable(),
            h('button', {onclick: addSfx}, '＋ 新增音效'),
            h('div', {class: 'hint'}, '畫布：拖手／武器＝移手腕位置、拖白點＝轉手腕角度（Shift 吸 15°）、拖藍點＝支點；只能改選中的影格（時間軸 ◆ 或表格列，再點一次或 Esc 取消選取），選了另一隻手那排拖的就是另一隻手。虛線＝手腕軌跡（黃＝拿武器、青＝另一隻手）、半透明＝其他影格。動畫長度＝兩排最晚的那格，先結束的那排停住等。角度照數字補間，-90→90 是順時針掃 180°；弧線繞支點、方向跟角度變化同向。'),
        ],
    ];
}

// ---------- 預覽 ----------
const gameZoom = () => Math.round(Math.min(screen.width / 1024, screen.height / 768) * 100) / 100;
// 置中要裝下的範圍：動畫分頁留大一點給武器揮
const frameOf = () => {const pad = S.mode === 'anim' ? 112 : 48; return {w: 64 + pad, h: 64 + pad};};

const hiddenNow = () => hiddenParts(SLOTS.map(([cat]) => items()[S.slots[cat]]), CAT, partFor(parts(), role(), 'hat'));

// lift＝動的那隻手腕整組照遊戲搬到前面（後手射箭，ANIM_LIFT），見 liftNow()
function partsOf(r, lift = false)
{
    const out = [];
    // k＝部位 kind 或裝備 cat；node＝掛在哪個支點（播動畫時 wristF 上的一起動）；p 是 rig 座標的副本（掛支點的加回支點；body 自己在 rig 的 0,0）
    const body = partFor(parts(), r, 'body');
    const add = (raw, k, cat) => {
        if (!isObj(raw)) return;
        const node = nodeOf(k, raw);
        const p = k === 'body' ? {...raw, x: 0, y: 0, a: 0} : atPivot(raw, pivotOf(body, node, heldEquip()));
        const o = {p, k, node, alpha: S.alpha[cat ?? k] ?? 1};
        if (p.sprite) out.push({...o, sprite: p.sprite, d: depthOf(k, raw) ?? 0, main: true, ...(cat && raw.parts?.length && {hand: raw})});
        if (p.ext) out.push({...o, sprite: p.ext, d: DEPTH.ext});
        if (p.back) out.push({...o, sprite: p.back, d: BACK_DEPTH[k] ?? DEPTH.back, node: BACK_NODE[k] ?? node});
        // 手套的 handB 用同一組數字相對 wristB
        const rear = raw.handB && {...o, p: atPivot(raw, pivotOf(body, 'wristB', heldEquip())), node: 'wristB'};
        if (p.handB?.sprite) out.push({...rear, sprite: p.handB.sprite, d: REAR_DEPTH.sprite});
        if (p.handB?.back) out.push({...rear, sprite: p.handB.back, d: REAR_DEPTH.back});
    };
    const hide = hiddenNow();
    for (const [k] of PARTS) if (!hide.has(k)) add(partFor(parts(), r, k), k);
    const drawn = handDrawn();
    for (const [cat] of SLOTS) if (!isHandheld(items()[S.slots[cat]], CAT) || drawn.includes(items()[S.slots[cat]])) add(equipOf(S.slots[cat]), cat, cat);
    const dd = lift ? ANIM_LIFT[hand()] ?? 0 : 0;
    if (dd) for (const o of out) if (o.node === hand()) o.d += dd;
    return out.sort((a, b) => a.d - b.d);
}

// 動畫分頁：手離開靜止位置的那段（0 < ms < 收回結束）才搬到前面；沒選動畫、停在 0 或收回完都在後面
const liftNow = (tr) => !!tr && S.ms > 0 && S.ms < trackEnd(tr);

// 手腕的旋轉把手：手腕本地往上 16
const HANDLE = 16;
const handleOf = (w) => ({x: w.x + Math.sin(rad(w.angle)) * HANDLE, y: w.y - Math.cos(rad(w.angle)) * HANDLE});
// 畫面（rig 本地，toLocal 換好的）座標換到手腕靜止時的位置（pv＝支點，含靜止角度 a）：掛在手腕的部位用靜止時的樣子 hit-test
function unwrist(w, pv, lx, ly)
{
    const r = rad(pv.a - w.angle), [dx, dy] = [lx - w.x, ly - w.y];
    return {x: pv.x + dx * Math.cos(r) - dy * Math.sin(r), y: pv.y + dx * Math.sin(r) + dy * Math.cos(r)};
}

function inSprite(p, f, pose, lx, ly)
{
    const s = p.scale ?? 1, r = -rad(pose.angle), [dx, dy] = [lx - pose.x, ly - pose.y];
    const [u, v] = [(dx * Math.cos(r) - dy * Math.sin(r)) / s + (p.ox ?? 0.5) * f.w, (dx * Math.sin(r) + dy * Math.cos(r)) / s + (p.oy ?? 1) * f.h];
    return u >= 0 && u <= f.w && v >= 0 && v <= f.h;
}

let geo = null;             // 最後一次畫的幾何，給畫布拖拉 hit-test
let drawing = 0;
async function drawPreview()
{
    const cv = $('pv').querySelector('canvas'), r = role();
    if (!cv?.pz || !r) return;
    const token = ++drawing;
    const isAnim = S.mode === 'anim';
    const tr = isAnim ? trackOf() : null;
    const parts = partsOf(r, liftNow(tr)).filter(pt => !hidden(pt.k));
    const frames = await Promise.all(parts.map(p => IC.frameOf(p.sprite)));
    if (token !== drawing || !cv.isConnected) return;
    const g = cv.getContext('2d'), flip = facing();
    const {K, o} = cv.pz.begin(g, (g, cw, ch) => fillBg(g, cw, ch, S.bg));
    const px = 1 / K;
    // 跟遊戲一樣用雙線性（Phaser 預設 LINEAR），零件縮小後的邊緣濃淡才看得出遊戲裡的樣子
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'low';

    // vc：錨點在世界座標的位置（世界原點＝FIG 的中心）；給 hit-test 的 geo.vc 是錨點在畫布上的位置換成世界單位（toLocal 照舊）
    const vc = ANCHOR, gvc = {x: o.x / K + vc.x, y: o.y / K + vc.y};

    // 部位、支點、手腕姿勢、動畫影格都是 rig 座標（rig＝body 的 x/y/a）
    const rig = rigNow();
    const local = (fn) => {g.save(); g.translate(vc.x, vc.y); if (flip) g.scale(-1, 1); g.translate(rig.x, rig.y); g.rotate(rad(rig.a)); fn(); g.restore();};
    // w：手腕姿勢（掛在拿武器那隻手腕的部位 p 已是靜止時的 rig 座標：先退回支點 wp 的本地、再照手腕轉／移）
    const wn = hand(), wp = pivot(wn);
    // 動畫有 otherKeys：另一隻手自己一條 track（同遊戲 COM_Anim）
    const otr = tr && otherTrackOf(), on = otr && otherHand(), op = on && pivot(on);
    const drawSp = (p, img, f, w, pv = wp) => local(() => {
        if (w) {g.translate(w.x, w.y); g.rotate(rad(w.angle - pv.a)); g.translate(-pv.x, -pv.y);}
        g.translate(p.x ?? 0, p.y ?? 0);
        g.rotate(rad(p.a ?? 0));
        g.scale(p.scale ?? 1, p.scale ?? 1);
        g.drawImage(img, f.x, f.y, f.w, f.h, -(p.ox ?? 0.5) * f.w, -(p.oy ?? 1) * f.h, f.w, f.h);
    });
    const wr = tr ? trackPose(tr, S.ms) : null, ow = otr ? trackPose(otr, S.ms) : null;
    let n = 0;
    const grp = [], ogrp = [];
    parts.forEach((pt, i) => {
        const fr = frames[i];
        if (!fr) return;
        const inWrist = tr && pt.node === wn, inOther = on && pt.node === on;
        if (inWrist) grp.push({...pt, ...fr});
        if (inOther) ogrp.push({...pt, ...fr});
        g.globalAlpha = pt.alpha ?? 1;
        if (inOther) drawSp(pt.p, fr.img, fr.f, ow, op);
        else drawSp(pt.p, fr.img, fr.f, inWrist ? wr : null);
        g.globalAlpha = 1;
        n++;
    });
    // 裝備的 equip.parts（如火把的火焰＋光）：位置相對握點、跟著道具轉、不乘 scale；只畫記號（粒子菱形、光源圓），試穿跑不了粒子
    for (const pt of parts)
    {
        const hp = pt.hand ? equipParts(pt.hand) : [];
        if (!hp.length) continue;
        const inOther = on && pt.node === on, w = inOther ? ow : tr && pt.node === wn ? wr : null;
        local(() => {
            if (w) {const pv = inOther ? op : wp; g.translate(w.x, w.y); g.rotate(rad(w.angle - pv.a)); g.translate(-pv.x, -pv.y);}
            g.translate(pt.p.x ?? 0, pt.p.y ?? 0);
            g.rotate(rad(pt.p.a ?? 0));
            g.lineWidth = 1.5 * px;
            for (const q of hp)
            {
                const [x, y, s] = [q.x ?? 0, q.y ?? 0, 4 * px];
                g.strokeStyle = '#000';
                g.fillStyle = q.particle ? '#ff9933' : '#ffe066';
                g.beginPath();
                if (q.particle) {g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath();}
                else g.arc(x, y, s, 0, Math.PI * 2);
                g.fill();
                g.stroke();
            }
        });
    }

    // 武器／道具格的噴發點（equip.tip，「顯示 ▾」勾了才畫）：跟著手腕姿勢；擺放分頁可拖（geo.tips）
    const tips = [];
    if (show.tip) parts.forEach((pt, i) => {
        const fr = frames[i];
        if (!fr || !pt.main || !HD.hasTip(pt.k)) return;
        const inOther = on && pt.node === on, w = inOther ? ow : tr && pt.node === wn ? wr : null;
        const at = HD.tipAt(pt.p, fr.f.w, fr.f.h);
        tips.push({cat: pt.k, p: pt.p, f: fr.f, at});
        local(() => {
            if (w) {const pv = inOther ? op : wp; g.translate(w.x, w.y); g.rotate(rad(w.angle - pv.a)); g.translate(-pv.x, -pv.y);}
            HD.drawTip(g, at, px, {set: !!pt.p.tip, on: (drag?.tip ?? hover) === `tip:${pt.k}`});
        });
    });

    // anim.fx 噴的時段：動的那隻手上道具的噴發點（沒道具＝手腕）畫閃動的藍點（試穿跑不了粒子）
    if (tr && wr && animFx(anim()).some(f => S.ms >= f.from && S.ms <= f.to))
    {
        const i = parts.findIndex((pt, j) => frames[j] && pt.main && pt.node === wn && HD.hasTip(pt.k));
        const at = i >= 0 ? HD.tipAt(parts[i].p, frames[i].f.w, frames[i].f.h) : {x: wp.x, y: wp.y};
        local(() => {
            g.translate(wr.x, wr.y); g.rotate(rad(wr.angle - wp.a)); g.translate(-wp.x, -wp.y);
            g.globalAlpha = Math.floor(performance.now() / 150) % 2 ? 1 : 0.35;
            g.fillStyle = '#4da3ff'; g.strokeStyle = '#fff'; g.lineWidth = px;
            g.beginPath(); g.arc(at.x, at.y, 3.5 * px, 0, Math.PI * 2); g.fill(); g.stroke();
            g.globalAlpha = 1;
        });
        cv.dataset.fx = '1';
    }
    else delete cv.dataset.fx;

    if (tr && grp.length)
    {
        // 半透明殘影：各排自己的影格（pose.js 補的「停住等」那格不畫）
        const ghosts = (track, its, pv) => track.frames.slice(1, -1).forEach(k => {
            if (k.t === S.ms || k.wait) return;
            for (const it of its) {g.globalAlpha = 0.3 * (it.alpha ?? 1); drawSp(it.p, it.img, it.f, k, pv);}
        });
        ghosts(tr, grp, wp);
        if (otr) ghosts(otr, ogrp, op);
        g.globalAlpha = 1;
        // 選了另一隻手那排：手腕點、旋轉把手、拖拉都換成另一隻手
        const row = S.row === 'otherKeys' && otr ? 'otherKeys' : 'keys';
        const sel = row === 'otherKeys' ? {w: ow, p: op, grp: ogrp, color: '#66ccff'} : {w: wr, p: wp, grp, color: '#ffcc66'};
        const total = trackEnd(tr), hd = handleOf(sel.w), pv = tr.pivot;
        local(() => {
            g.lineWidth = px;
            g.setLineDash([2 * px, 2 * px]);
            // 虛線軌跡：拿武器那隻手黃色、另一隻手青色
            const trail = (at, color) => {
                g.strokeStyle = color;
                g.beginPath();
                for (let ms = 0; ms <= total; ms += Math.max(1, total / 120))
                {
                    const q = at(ms);
                    ms ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y);
                }
                g.stroke();
            };
            trail((ms) => trackPose(tr, ms), '#ffcc66');
            if (otr) trail((ms) => trackPose(otr, ms), '#66ccff');
            g.setLineDash([]);
            const dot = (x, y, color, rr) => {g.fillStyle = color; g.beginPath(); g.arc(x, y, rr * px, 0, Math.PI * 2); g.fill();};
            if (S.key >= 0 && row === S.row)
            {
                g.strokeStyle = '#fff';
                g.beginPath(); g.moveTo(sel.w.x, sel.w.y); g.lineTo(hd.x, hd.y); g.stroke();
                dot(hd.x, hd.y, '#fff', 4);
                dot(sel.w.x, sel.w.y, sel.color, 3);
            }
            dot(pv.x, pv.y, '#4da3ff', 4);
        });
        geo = {vc: gvc, K, flip, rig, row, wr: sel.w, wp: sel.p, grp: sel.grp, hd, pv};
    }
    else if (!isAnim)
    {
        // 擺放分頁：body 的三個支點（有勾顯示的）畫成十字，可以拖；往上的白點是旋轉把手；滑過（或拖著）的那個變粗
        const pts = Object.fromEntries(PIVOTS.map(k => [k, crossAt(k)]));
        const hds = Object.fromEntries(PIVOTS.map(k => [k, HD.crossHandle(pts[k])]));
        const live = drag?.k ?? hover;
        if (S.doc['part.json'].data[bodyId()]) local(() => {
            for (const k of PIVOTS) if (show[k]) HD.drawOffset(g, k, bodyPivot(k), pivot(k), px, S.dragW);
            for (const k of PIVOTS) if (show[k]) HD.drawCross(g, k, pts[k], px, {on: k === live, locked: !dragKeys().includes(k)});
        });
        geo = {vc: gvc, K, flip, rig, pts, hds, tips};
    }
    else geo = null;

    drawBoxes(g, r, K);
    drawAnchor(g, K);
    cv.dataset.drawn = n;
}

// ---------- 畫布拖拉 ----------
// 拖的時候直接改資料、放開時還原再 commit 一次，undo 只記一筆
function toLocal(e)
{
    const rc = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rc.left) / geo.K - geo.vc.x, y = (e.clientY - rc.top) / geo.K - geo.vc.y;
    const p = fromPivot({x: geo.flip ? -x : x, y}, geo.rig);
    return {x: p.x, y: p.y};
}

let drag = null;
function onDown(e)
{
    if (e.button !== 0) return;
    if (geo?.pts) return onDownFit(e);
    const an = anim();
    if (!geo || !an) return;
    const l = toLocal(e), near = (p, r) => Math.hypot(l.x - p.x, l.y - p.y) <= r / geo.K;
    const {wr, wp} = geo, key = geo.row === S.row ? rowKeys()[S.key] : null, u = unwrist(wr, wp, l.x, l.y);
    let kind = null;
    if (key && near(geo.hd, 10)) kind = 'rot';
    else if (near(geo.pv, 8)) kind = 'pivot';
    else if (near(wr, 6) || geo.grp.some(it => inSprite(it.p, it.f, {x: it.p.x ?? 0, y: it.p.y ?? 0, angle: it.p.a ?? 0}, u.x, u.y))) kind = 'move';
    if (!kind) return;
    if (kind !== 'pivot' && !key) return showWarn('先選一個影格（時間軸 ◆ 或表格列），或按「新增影格」');
    if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
    drag = {kind, l, an, key, orig: structuredClone(kind === 'pivot' ? an.pivot ?? {x: 0, y: 0} : key),
        a0: Math.atan2(l.y - wr.y, l.x - wr.x), o: {x: wr.x, y: wr.y}};
}

// 擺放分頁拖 body 的支點十字：寫基準（不分男女）；切到武器時拖的是武器 equip 的手腕位移（男女共用，脖子不能拖）
// 拖十字＝移位置、拖白點＝轉角度 a（Shift 吸 15°）
const dragKeys = () => !S.dragW ? PIVOTS : wristId() ? wristKeys() : [];
// 噴發點優先（點小、疊在道具上）；k＝'tip:<cat>'
function pivotHit(l)
{
    const near = (p, r) => Math.hypot(l.x - p.x, l.y - p.y) <= r / geo.K;
    const t = (geo.tips ?? []).find(t => near(t.at, 7));
    if (t) return {k: `tip:${t.cat}`, kind: 'tip', t};
    const keys = dragKeys().filter(k => show[k]);
    const k = keys.find(k => near(geo.hds[k], 8));
    if (k) return {k, kind: 'nodeRot'};
    const m = keys.find(k => near(geo.pts[k], 8));
    return m ? {k: m, kind: 'node'} : null;
}

function pickQuiet(k)
{
    if (S.pick === k) return;
    S.pick = k;
    document.querySelectorAll('#view tr.partrow').forEach(tr => tr.classList.toggle('sel', tr.dataset.pick === k));
    drawPreview();
}

let hover = null;
function onHoverPivot(e)
{
    const l = geo?.hds ? toLocal(e) : null, hit = l && pivotHit(l);
    e.currentTarget.style.cursor = hit ? (hit.kind === 'nodeRot' ? HD.ROT_CURSOR : 'move') : '';
    const h = hit?.k ?? null;
    if (h === hover) return;
    hover = h;
    drawPreview();
}
function onLeave(e)
{
    e.currentTarget.style.cursor = '';
    if (hover === null || drag) return;
    hover = null;
    drawPreview();
}

// 擺放分頁只有支點十字能拖，部件／裝備不理滑鼠（選取跟數字在中間欄）
function onDownFit(e)
{
    const w = dragWeapon(), l = toLocal(e), hit = pivotHit(l);
    // 噴發點：寫道具 equip.tip 的基準（圖片上的位置，不分男女）
    if (hit?.kind === 'tip')
    {
        const it = items()[S.slots[hit.t.cat]];
        if (!it) return;
        if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
        const path = ['equip', 'tip'];
        drag = {kind: 'tip', tip: hit.k, t: hit.t, l, p: it, path, orig: structuredClone(getAt(it, path))};
        return;
    }
    const p = w ? items()[wristId()] : parts()[bodyId()];
    if (!hit || !p) return;
    if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
    const {k, kind} = hit, c = geo.pts[k];
    const path = w ? ['equip', k] : [k];
    const orig = structuredClone(getAt(p, path));
    drag = {kind, k, l, p, path, orig, from: w ? {x: orig?.x ?? 0, y: orig?.y ?? 0, a: orig?.a ?? 0} : bodyPivot(k),
        a0: Math.atan2(l.y - c.y, l.x - c.x), o: {x: c.x, y: c.y}};
}

// 轉支點：寫 x/y/a 一整組（還沒有這個支點時帶上目前位置）；a 是 0 就刪，武器的位移變空就整個刪
function rotNode(e, l)
{
    const da = (Math.atan2(l.y - drag.o.y, l.x - drag.o.x) - drag.a0) * 180 / Math.PI;
    let a = drag.from.a + shortestDeg(da);
    a = e.shiftKey ? Math.round(a / SNAP) * SNAP : r1(a);
    const o = {...(drag.orig ?? (dragWeapon() ? {} : {x: drag.from.x, y: drag.from.y})), a};
    if (!o.a) delete o.a;
    setAt(drag.p, drag.path, Object.keys(o).length ? o : undefined);
}

function onMove(e)
{
    if (e.currentTarget.pz?.panning) return;
    if (!drag) return onHoverPivot(e);
    const l = toLocal(e), {kind, an, key, orig} = drag, [dx, dy] = [l.x - drag.l.x, l.y - drag.l.y];
    // 第一次拖（還沒有這個支點）帶上目前的角度
    if (kind === 'tip') setAt(drag.p, drag.path, HD.tipFrom(drag.t.p, drag.t.f.w, drag.t.f.h, l));
    else if (kind === 'nodeRot') rotNode(e, l);
    else if (kind === 'node') setAt(drag.p, drag.path, {...(drag.orig ?? (drag.from.a ? {a: drag.from.a} : {})), x: r1(drag.from.x + dx), y: r1(drag.from.y + dy)});
    else if (kind === 'pivot') an.pivot = {x: r1(orig.x + dx), y: r1(orig.y + dy)};
    else if (kind === 'move')
    {
        const [ux, uy] = unrotVec(an, dx, dy);
        Object.assign(key, {x: r1(orig.x + ux), y: r1(orig.y + uy)});
    }
    else
    {
        const da = (Math.atan2(l.y - drag.o.y, l.x - drag.o.x) - drag.a0) * 180 / Math.PI;
        const a = orig.a + shortestDeg(da);
        key.a = e.shiftKey ? Math.round(a / SNAP) * SNAP : r1(a);
    }
    drawPreview();
}

const shortestDeg = (d) => d - Math.floor((d + 180) / 360) * 360;

function onUp()
{
    if (!drag) return;
    const {kind, an, key, orig, p, path} = drag;
    drag = null;
    if (kind === 'node' || kind === 'nodeRot' || kind === 'tip')
    {
        const v = structuredClone(getAt(p, path));
        setAt(p, path, orig);
        commit(() => setAt(p, path, v));
    }
    else if (kind === 'pivot')
    {
        const v = an.pivot;
        an.pivot = orig;
        commit(() => {an.pivot = v;});
    }
    else
    {
        const v = {x: key.x, y: key.y, a: key.a};
        Object.assign(key, orig);
        commit(() => Object.assign(key, v));
    }
}

// ---------- 時間軸 ----------
function timeline(tr)
{
    const an = anim(), total = trackEnd(tr) || 1, pct = (t) => `${t / total * 100}%`;
    const mark = (cls, t, text, title, onset) => h('div', {class: `mark ${cls}`, style: `left:${pct(t)}${onset.top != null ? `;top:${onset.top}px` : ''}`, title,
        onpointerdown: (e) => {
            e.stopPropagation();
            const bar = e.currentTarget.parentElement, rc = bar.getBoundingClientRect(), el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            const at = (ev) => Math.round(Math.min(1, Math.max(0, (ev.clientX - rc.left) / rc.width)) * total);
            let v = t;
            el.onpointermove = (ev) => {v = onset.clamp(at(ev)); el.style.left = pct(v); el.title = `${title} ${v} ms`;};
            el.onpointerup = () => {el.onpointermove = el.onpointerup = null; v === t ? onset.click?.() : onset.set(v);};
        }}, text);
    // 上排拿武器的手、下排另一隻手，各自拖時間（不能越過同排的前後格）
    const lane = (row, cls, name) => rowKeys(row).map((k, i, ks) => mark(cls + (row === S.row && i === S.key ? ' sel' : ''), k.t, '◆', `${name} #${i + 1}`, {
        clamp: (v) => Math.min(ks[i + 1]?.t - 1 || total, Math.max((ks[i - 1]?.t ?? 0) + 1, v)),
        set: (v) => commit(() => {k.t = v; setMs(v, row);}),
        click: () => pickKey(row, i),
    }));
    const keys = [lane('keys', 'key', '影格'), lane('otherKeys', 'key okey', `${otherName()}影格`)];
    const flag = (k, text, title) => an[k] != null && mark(k, an[k], text, title, {
        clamp: (v) => Math.min(tr.end, v),
        set: (v) => commit(() => {an[k] = v;}),
    });
    // 粒子：每筆一排淡藍條（from～to），拖兩端改時間；沒寫的照預設（pose.js 的 animFx）畫
    const spans = animFx(an), FX_TOP = 44, FX_H = 12;
    const fxs = (an.fx ?? []).map((f, i) => {
        const s = spans.find(x => x.src === i) ?? {from: f.from ?? an.hit ?? tr.end, to: f.to ?? tr.end};
        const top = FX_TOP + i * FX_H;
        return [
            h('div', {class: 'fxbar', style: `left:${pct(s.from)};width:${pct(Math.max(0, s.to - s.from))};top:${top + 5}px`}),
            mark('fx', s.from, '▏', `粒子 #${i + 1} ${f.particle} from`, {top, clamp: (v) => Math.min(s.to, v), set: (v) => commit(() => {f.from = v;})}),
            mark('fx', s.to, '▕', `粒子 #${i + 1} ${f.particle} to${f.to == null && an.hold ? '（沒寫＝放開才停）' : ''}`, {top, clamp: (v) => Math.max(s.from, v), set: (v) => commit(() => {f.to = v;})}),
        ];
    });
    return h('div', {class: 'timeline two', style: fxs.length ? `height:${FX_TOP + fxs.length * FX_H + 2}px` : '', onpointerdown: (e) => {
        const rc = e.currentTarget.getBoundingClientRect();
        setMs(Math.round(Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width)) * total));
        playing++;
        render();
    }},
        h('div', {class: 'back', style: `left:${pct(tr.end)}`, title: '收回'}),
        keys, flag('ready', 'R', 'ready'), flag('hit', 'H', 'hit'), fxs,
        h('div', {class: 'playhead', style: `left:${pct(S.ms)}`}));
}

let playing = 0;
function play()
{
    const an = anim(), tr = trackOf();
    if (!tr) return;
    const len = playLen(an, tr), total = trackEnd(tr), t0 = performance.now(), id = ++playing;
    const sfx = animSfx(an);
    const step = (now) => {
        if (id !== playing) return;
        const e = Math.min(len, now - t0);
        setMs(playMs(an, tr, e));
        while (sfx.some(s => s.from <= S.ms)) playSfx(sfx.splice(sfx.findIndex(s => s.from <= S.ms), 1)[0].key);
        const range = $('pv').querySelector('input[type=range]'), head = $('pv').querySelector('.playhead');
        if (range) range.value = S.ms;
        if (head) head.style.left = `${S.ms / total * 100}%`;
        drawPreview();
        if (e < len) requestAnimationFrame(step);
        else render();
    };
    requestAnimationFrame(step);
}

function drawPv()
{
    if (!role()) return $('pv').replaceChildren();
    const isAnim = S.mode === 'anim', tr = isAnim ? trackOf() : null;
    const check = (k, text, color, disabled) => h('label', {style: color && `color:${color}`},
        h('input', {type: 'checkbox', checked: S[k], disabled, onchange: e => {S[k] = e.target.checked; drawPreview();}}), text);
    const cv = h('canvas', {title: '黃十字：錨點（角色位置）\n滾輪縮放、按住中鍵拖曳平移', onpointerdown: onDown, onpointermove: onMove, onpointerup: onUp, onpointerleave: onLeave});
    cv.pz = PZ.panzoom(cv, {frame: () => frameOf(role()), redraw: drawPreview});
    const total = tr ? trackEnd(tr) : 0;
    $('pv').replaceChildren(
        h('div', {class: 'stage'}, cv),
        h('div', {class: 'ctrl'},
        h('div', {class: 'opts'},
            showMenu(drawPreview, isAnim ? PIVOTS : []),
            check('flip', '翻面', null, isAnim),
            hideChecks(drawPreview),
            PZ.zoomField(), PZ.centerBtn(),
            h('button', {class: 'gamezoom', title: '全螢幕玩時的大小（1024×768 FIT 到螢幕）', onclick: () => PZ.setZoom(gameZoom())}, '遊戲'),
            h('input', {type: 'color', class: 'bg', title: '背景色', value: S.bg ?? BG[0], oninput: e => {S.bg = e.target.value; drawPreview();}, onchange: e => setBg(e.target.value)}),
            h('button', {class: 'bgchk', title: '背景改回棋盤格', disabled: !S.bg, onclick: () => setBg(null)}, '棋盤格')),
        isAnim && h('div', {class: 'opts anim'},
            tr ? [
                timeline(tr),
                h('input', {type: 'range', min: 0, max: total, step: 1, value: S.ms, oninput: e => {
                    playing++;
                    const v = +e.target.value, k = [...rowKeys(), ...rowKeys(S.row === 'keys' ? 'otherKeys' : 'keys')].find(k => Math.abs(k.t - v) <= total / 100);
                    setMs(k ? k.t : v);
                    render();
                }}),
                h('span', {class: 'ms'}, `${Math.round(S.ms)} / ${total} ms`),
                h('button', {onclick: play, title: `ready 停 ${PAUSE.ready}ms 模擬前撲、舉著等停 ${PAUSE.hold}ms`}, '▶ 播放'),
            ] : h('span', {class: 'dim'}, !wristParts().length ? '前手腕上沒東西（穿武器或挑前手）才能預覽' : anim() ? '這個動畫還沒有影格' : '沒有選動畫'),
            h('label', {title: '0＝右、90＝下、180＝左；面向跟著目標翻，轉向目標的動畫整組繞支點轉'}, '目標角度',
                h('input', {type: 'number', step: 'any', class: 'num', value: S.target, onchange: e => {S.target = +e.target.value || 0; render();}})))));
    drawPreview();
}

// ---------- 事件 ----------
$('btnReload').onclick = reload;
$('btnSave').onclick = save;
$('btnUndo').onclick = undo;
$('btnRedo').onclick = redo;
addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k === 's') {e.preventDefault(); document.activeElement?.blur(); save(); return;}
    if (e.target.matches?.('input, textarea, select') || document.querySelector('dialog[open]')) return;
    if (k === 'escape' && S.mode === 'anim' && S.key >= 0) {S.key = -1; render();}
    if (e.ctrlKey && k === 'z' && !e.shiftKey) {e.preventDefault(); undo();}
    if (e.ctrlKey && (k === 'y' || (k === 'z' && e.shiftKey))) {e.preventDefault(); redo();}
});
// 殼切到這個分頁會 focus iframe：重掃音效，有變才重畫（不然會把剛點開的下拉收掉）
addEventListener('focus', async () => {if (S.assets && await loadSfx()) render();});
SH.onSaved((file) => onSaved(file).catch(e => showWarn(e.message)));
IC.onReload(() => drawPreview().catch(e => showWarn(e.message)));
// 部位分頁改名：還沒存的檔先在記憶體跟著改（沒改過的會因為存檔通知重讀）
SH.onPartRenamed((from, to) => {
    const pd = dirtyOf('part.json'), rd = dirtyOf('role.json');
    if (pd || rd) commit(() => {
        if (pd) S.doc['part.json'].data = PT.renameKey(parts(), from, to);
        if (rd) PT.renameRefs(roles(), from, to);
    });
});
// 部位分頁的「↗ 到試穿調」：path = [角色 id, 部位 kind]，選角色並把游標放到那個部位的數字欄；還沒讀檔就先記在 S.rid（setRoot 找得到會留著）
// 粒子分頁的引用 ↗：['@anim', 動畫 id]＝切到動畫分頁選那個動畫
SH.onGoto(([rid, k]) => {
    if (rid === '@anim')
    {
        S.mode = 'anim';
        S.aid = anims()[k] ? k : S.aid;
        setMs(0);
        return render();
    }
    S.mode = 'fit';
    if (!S.json) {S.rid = rid; return;}
    select(rid);
    const pid = role()?.[k];
    if (pid) document.querySelector(`[data-k^="${CSS.escape(`part.json|${pid}|`)}"]`)?.focus();
});
ST.onChange(render);
SH.onProject(dir => setRoot(dir).catch(e => showWarn(e.message)));
render();

// 給無頭測試用
window.__fit = {S, V: PZ.V, show, IC,setRoot, reload, save, undo, redo, commit, select, wearOrig, setAlpha, setSlot, pickEquip, drawPreview, render, partsOf,
    trackOf, otherTrackOf, liftNow, setMs, addKey, pickKey, delKey, newAnim, renameAnim, delAnim, play, playMs, addFx, delFx, addSfx, delSfx, get geo() {return geo;}, get hover() {return hover;}};
