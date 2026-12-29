// 場景分頁：iframe 跑遊戲本身（開發版 /?sandbox，src/scenes/Sandbox.js），左欄場景清單（只能切換）＋場景裡的東西（一層）、中欄右鍵空地＝放置面板（panel.js）、右欄屬性，tools/scenes.json 立刻寫檔＋undo；見 docs/scene-tool.md
// 跟 sandbox 的訊息都帶 sb 欄位：→ load {scene}／grid {on}／home／select {key}／hide {keys}／icons {light,particle}／modal {on}
//                               ← ready（剛開好、還沒載場景）／loaded {map}／error {msg}／select {key}／move {key,tx,ty}／ctx {tx,ty,key,cx,cy}／key {key,ctrl,shift,alt}／dismiss
import '../common/splitter.js';
import '../common/combo.js';
import {$, h, status, ask, showWarn} from '../common/dom.js';
import * as SH from '../common/shell.js';
import * as FS from '../common/fs.js';
import * as IC from '../common/icons.js';
import {pickItem} from '../common/itempick.js';
import * as H from '../common/hist.js';
import {str, setAt, getAt} from '../common/obj.js';
import {createForm} from '../common/form.js';
import * as JE from '../common/jsonedit.js';
import {renderDatalists} from '../common/views.js';
import {KINDS, KIND_NAMES} from '../role/schema.js';
import {createPForm, easeNames} from '../particle/pform.js';
import * as PSC from '../particle/schema.js';
import * as ST from './store.js';
import * as TL from './tiled.js';
import {cutDialog, editPieces} from './cut.js';
import {hoverPolyDialog} from './hoverpoly.js';
import * as P from './panel.js';
import {thumbOf, thumbBoxImgs} from '../../src/core/prefab.js';
import {CAPS, PF_TYPE, PF_KEYS, ACT_NONE, defActsOf, capsOf, usageOf, pfParams, pfDes, shiftPfCoords} from '../../src/data/caps.js';
import {scan, listTextures} from '../texture/scan.js';
import * as RN from '../texture/rename.js';

const LS = {sel: 'tools.scene.sel', grid: 'tools.scene.grid', particle: 'tools.scene.lastParticle', panelTab: 'tools.scene.panelTab', fold: 'tools.scene.fold',
            anchor: 'tools.scene.anchor', lightIcon: 'tools.scene.lightIcon', particleIcon: 'tools.scene.particleIcon', sizeLock: 'tools.scene.sizeLock', exportMode: 'tools.scene.exportMode', exportDir: 'tools.scene.exportDir', editDir: 'tools.scene.editDir'};
const ls = {
    get: (k) => {try {return localStorage.getItem(k);} catch {return null;}},
    set: (k, v) => {try {localStorage.setItem(k, v);} catch { /* 私密視窗 */ }},
};
const SLOTS = [['CAT_WEAPON', '武器'], ['CAT_HELMET', '頭盔'], ['CAT_CHESTPLATE', '護甲'], ['CAT_GLOVES', '手套'], ['CAT_BOOTS', '靴子'], ['CAT_EQUIP', '道具']];
// 這些檔改了 sandbox 的 DB 就舊了：整個重開
// （particle.json 不用：load 訊息帶整份，DB._particleDB 直接換）
const GAME_FILES = ['role.json', 'item.json', 'part.json', 'anim.json', 'fx.json', 'ability.json', 'local.json', 'textures.json', 'usage.json'];

const S = {
    root: null,
    data: {},
    prefabs: {},                    // prefab.json（docs/prefab.md）
    sel: ls.get(LS.sel) || null,    // 場景名
    pick: null,                     // 場景裡選中的角色 key
    hidden: new Set(),              // 👁 暫藏（只在這次開著時）
    undo: [],
    redo: [],
    ready: false,                   // sandbox 開好了
    grid: ls.get(LS.grid) !== '0',
    anchor: ls.get(LS.anchor) !== '0',
    lightIcon: ls.get(LS.lightIcon) !== '0',
    particleIcon: ls.get(LS.particleIcon) !== '0',
    test: false,                    // 工具列「測試互動」（只測 hover；不記，每次開都沒勾）
    refs: {roles: {}, items: {}, abilities: {}, fx: {}, particles: {}, local: {}, usages: {}},
    part: null,                     // 選中 prefab 實例時右欄展開的零件（prefab.parts 的 index）
    psel: null,                     // 選中 prefab 實例時右鍵選取的方塊／零件 {key, boxes, parts}（pselOf()）
    pfJson: false,                  // prefab 右欄整筆 JSON 模式（換實例保持）
    pfJsonBad: null,                // 整筆 JSON 有錯沒套用 {id, text, msg}
    anchorEdit: null,               // 「✥ 編輯錨點」開著的實例 key（anchorEditing()）
    act: 'attack',                  // 動作下拉：attack／walk／ab:<技能 id>／an:<動畫 id>
    hold: {},                       // 動畫拿著什麼 {動畫 id: 道具 id／''＝身上的／'-'＝空手}，沒有＝預設道具（只在記憶體）
    effs: {},                       // 角色身上打出來的狀態 {角色 key: [{id, icon, n 層數, remaining}]}（sandbox 回報，只在記憶體）
    arm: null,                      // 指定目標中 {key, kind, id}
    maps: ['sandbox'],              // 底圖下拉
    playing: false,                 // ▶ 時間在走
    liveTime: null,                 // 拖滑桿／播放中的時間（還沒寫檔）
    q: Promise.resolve(),
};

const frame = $('game');
const toGame = (msg) => S.ready && frame.contentWindow?.postMessage(msg, '*');
const scene = () => S.data[S.sel];
const roles = () => scene()?.roles ?? [];
const roleOf = (key) => roles().find(r => r.key === key);

// 寫檔一個接一個，不會兩次讀到同一份
const queue = (fn) => (S.q = S.q.then(fn).catch(e => showWarn(e.message)));

// ---------- 編輯（立刻寫檔＋undo） ----------
// files：要一起改的檔（預設只有 scenes.json；有 prefab.json 時 fn(scenes, prefabs)），多檔一筆 undo
// 會換場景／選別的東西的編輯：有 prefab 草稿先問 儲存／放棄／取消
async function commit(fn, sel, pick, files)
{
    if (S.draft && ((pick !== undefined && pick !== S.draft.key) || (sel !== undefined && sel !== S.sel)) && !await leaveDraft()) return;
    return queue(async () => {
        const r = await ST.edit(fn, files);
        if (!r) return;
        // 數值欄連按 ↑↓ 併成一步（hist.js）：只有同一個檔、接得上才併
        const last = S.undo.at(-1), one = (u) => Object.keys(u).length === 1 && Object.keys(u)[0];
        const f = one(r.files);
        if (H.take() && last && f && one(last.files) === f && last.files[f].after === r.files[f].before) last.files[f].after = r.files[f].after;
        else S.undo.push({files: r.files, sel: [S.sel, sel === undefined ? S.sel : sel], pick: [S.pick, pick === undefined ? S.pick : pick]});
        S.redo = [];
        gotData(r.data);
        if (r.files[ST.ITEM]) reloadGame();
        if (sel !== undefined) select(sel, false);
        if (pick !== undefined) S.pick = pick;
        refresh();
    });
}

function gotData(data)
{
    if (data[ST.FILE]) S.data = data[ST.FILE];
    if (data[ST.PREFAB]) S.prefabs = data[ST.PREFAB];
    // particle.json（prefab 草稿儲存／組成寫的）：sandbox 不重開，load 訊息會帶整份（particlesMsg）
    if (data[ST.PARTICLE]) S.refs.particles = data[ST.PARTICLE];
    // item.json（道具實例的手上草稿儲存寫的）：sandbox 的道具資料舊了，呼叫端寫了就重開
    if (data[ST.ITEM]) S.refs.items = data[ST.ITEM];
}

// 改目前場景：fn(場景)；場景被別處刪了就擋
const editScene = (fn, pick) => {
    const name = S.sel;
    if (name === null) {showWarn('還沒有場景'); return Promise.resolve();}
    return commit(d => {
        if (!(name in d)) throw new Error(`找不到場景「${name}」`);
        return fn(d[name]);
    }, undefined, pick);
};

// u.fops＝這一步搬過的檔（prefab 的圖改名／刪除）[{from, to}]：先確定搬得動、退 json、再搬檔
const step = (from, to, i) => queue(async () => {
    const u = from.pop();
    if (!u) return;
    const ops = u.fops && (i === 0 ? [...u.fops].reverse().map(o => ({from: o.to, to: o.from})) : u.fops);
    const ids0 = Object.keys(S.prefabs);
    try
    {
        for (const o of ops ?? []) await checkMove(o.from, o.to);
        gotData(await ST.restore(u.files, i === 0));
        for (const o of ops ?? []) await moveTex(o.from, o.to);
    }
    catch (e) {from.push(u); throw e;}
    to.push(u);
    select(u.sel[i] in S.data ? u.sel[i] : null, false);
    S.pick = u.pick[i];
    if (ops) await updateTextures();
    if (u.files[ST.PREFAB]) await syncTiled(ids0);
    if (ops) reloadGame();
    else if (u.files[ST.ITEM]) reloadGame();
    refresh();
});

// undo／redo 後 prefab 多了／少了：Tiled 縮圖＋tsj＋template 照 prefab.json 重產／清掉（少了的還有地圖在用就不清）
async function syncTiled(ids0)
{
    const before = new Set(ids0), now = new Set(Object.keys(S.prefabs));
    const add = [...now].filter(id => !before.has(id)), gone = [...before].filter(id => !now.has(id));
    if (!add.length && !gone.length) return;
    try
    {
        for (const id of gone) if (!TL.usedBy(await TL.prefabRefs(S.root, id), id).length) await TL.dropPrefab(S.root, id);
        for (const id of add) await TL.syncPrefab(S.root, id, S.prefabs[id]);
        await updateTextures();
        renderIcons();
    }
    catch (e) {showWarn(`Tiled 的縮圖／template 沒跟上：${e.message}`);}
}
// 有 prefab 草稿時退／重做的是草稿裡的步驟
const undo = () => (S.draft ? draftStep('undo', 'redo') : step(S.undo, S.redo, 0));
const redo = () => (S.draft ? draftStep('redo', 'undo') : step(S.redo, S.undo, 1));

// ---------- 場景清單（分頁只能切換；新增／複製／改名／刪除只留給無頭測試，window.__sc） ----------
const uniq = (base) => {let n = base; for (let i = 2; n in S.data; i++) n = `${base}${i}`; return n;};

function nameError(name, from)
{
    if (!name) return '名稱不能空白';
    if (name !== from && name in S.data) return `已經有「${name}」`;
}

async function askName(title, value)
{
    const inp = h('input', {size: 24, value});
    const p = ask(title, h('label', null, '名稱 ', inp), [['ok', '確定'], ['cancel', '取消']]);
    inp.select();
    return await p === 'ok' ? inp.value.trim() : null;
}

async function addScene(name)
{
    name ??= await askName('新場景', uniq('場景'));
    if (name === null) return;
    const err = nameError(name);
    if (err) return showWarn(err);
    await commit(d => {d[name] = ST.newScene();}, name, null);
}

async function dupScene(from, name)
{
    name ??= await askName(`複製 ${from}`, uniq(`${from}-複製`));
    if (name === null) return;
    const err = nameError(name);
    if (err) return showWarn(err);
    await commit(d => {
        if (!(from in d)) throw new Error(`找不到「${from}」`);
        d[name] = structuredClone(d[from]);
    }, name, null);
}

async function renameScene(from, to)
{
    to ??= await askName(`改名 ${from}`, from);
    if (to === null || to === from) return;
    const err = nameError(to, from);
    if (err) return showWarn(err);
    await commit(d => {
        if (!(from in d)) throw new Error(`找不到「${from}」`);
        ST.renameKey(d, from, to);
    }, S.sel === from ? to : S.sel);
}

async function deleteScene(name, sure)
{
    if (!sure && await ask('刪除場景', `「${name}」會從 scenes.json 拿掉（可以復原）`, [['ok', '刪除'], ['cancel', '取消']]) !== 'ok') return;
    await commit(d => {delete d[name];}, S.sel === name ? null : S.sel, S.sel === name ? null : S.pick);
}

function select(name, sync = true)
{
    if (name !== S.sel) {S.pick = null; S.part = null; clearSel(); S.hidden.clear();}
    S.sel = name;
    ls.set(LS.sel, name ?? '');
    if (sync) refresh();
}

// ---------- 角色 ----------
const roleKey = () => {let i = 1; while (roleOf(`r${i}`)) i++; return `r${i}`;};
const roleLab = (id) => S.refs.roles[id]?.lab ?? '';

function addRole(id, tx, ty)
{
    if (!S.refs.roles[id]) {showWarn(`role.json 沒有 ${id}`); return Promise.resolve();}
    const key = roleKey();
    return editScene(sc => {(sc.roles ??= []).push({key, id, tx, ty});}, key);
}

// patch 的值 undefined＝拿掉那個欄位
function setRole(key, patch)
{
    return editScene(sc => {
        const r = sc.roles?.find(x => x.key === key);
        if (!r) throw new Error(`場景裡沒有 ${key}`);
        for (const [k, v] of Object.entries(patch)) {if (v === undefined) delete r[k]; else r[k] = v;}
    });
}

function setEquip(key, cat, v)
{
    return editScene(sc => {
        const r = sc.roles?.find(x => x.key === key);
        if (!r) throw new Error(`場景裡沒有 ${key}`);
        const eq = {...r.equip};
        if (v === undefined) delete eq[cat]; else eq[cat] = v;
        if (Object.keys(eq).length) r.equip = eq; else delete r.equip;
    });
}

const deleteRole = (key) => deleteObj(key);

// ---------- 擺設 ----------
const props = () => scene()?.props ?? [];
const propOf = (key) => props().find(p => p.key === key);
const propKey = () => {let i = 1; while (propOf(`p${i}`)) i++; return `p${i}`;};
const isProp = (key) => /^p\d+$/.test(key ?? '');
const FILE = 'file:';

function addProp(img, x, y)
{
    const key = propKey();
    return editScene(sc => {(sc.props ??= []).push({key, img, x, y});}, key);
}

// patch 的值 undefined＝拿掉那個欄位
function setProp(key, patch)
{
    return editScene(sc => {
        const p = sc.props?.find(x => x.key === key);
        if (!p) throw new Error(`場景裡沒有 ${key}`);
        for (const [k, v] of Object.entries(patch)) {if (v === undefined) delete p[k]; else p[k] = v;}
    });
}

// ---------- 粒子發射點 ----------
const emitters = () => scene()?.particles ?? [];
const emOf = (key) => emitters().find(e => e.key === key);
const isEm = (key) => /^e\d+$/.test(key ?? '');
const emKey = () => {let i = 1; while (emOf(`e${i}`)) i++; return `e${i}`;};
const listOf = (key) => (isProp(key) ? 'props' : isEm(key) ? 'particles' : isLight(key) ? 'lights' : isInst(key) ? 'prefabs' : isItemInst(key) ? 'items' : 'roles');

// ---------- 道具實例 {key: 'i<n>', item, x, y（錨點＝握點）}：直立的 equip.sprite＋手上的零件 equip.parts（docs/scene-tool.md） ----------
// 分頁裡當成 prefab 實例用（instOf() 回傳帶 prefab＝@<道具>＝equip.parts 合成的 prefab，零件只有粒子／光源），
//  sandbox 收到的是 @item:<道具>＝那筆的零件＋最後墊一張道具圖（零件 index 不變）
const itemInsts = () => scene()?.items ?? [];
const isItemInst = (key) => /^i\d+$/.test(key ?? '');
const itemInstKey = (sc = scene()) => {let i = 1; while ((sc?.items ?? []).some(o => o.key === `i${i}`)) i++; return `i${i}`;};
const isHandItem = (it) => !!it?.equip && (it.cat === 'CAT_WEAPON' || it.cat === 'CAT_EQUIP');
const handItemIds = () => Object.keys(S.refs.items).filter(id => isHandItem(S.refs.items[id]));
const SYN = '@';
const isSyn = (id) => !!id?.startsWith(SYN);
// equip.parts ⇄ 合成 prefab（沒有＝空的）
const eqToPf = (e) => (e?.parts?.length ? {parts: structuredClone(e.parts)} : {});
// 草稿管的是哪個道具的手上（@<道具> 的草稿）
const draftItem = (d) => (d && isSyn(d.id) ? d.id.slice(SYN.length) : null);
// 道具的 equip（照草稿：@ 草稿的零件換成 equip.parts，沒零件＝拿掉）
function itemEquip(id)
{
    const e = S.refs.items[id]?.equip, d = S.draft;
    if (!e || draftItem(d) !== id) return e;
    const {parts, ...out} = e;
    if (d.pf?.parts?.length) out.parts = structuredClone(d.pf.parts);
    return out;
}
const eqParts = (e) => str(e?.parts ?? null);
const pidBase = (id) => (isSyn(id) ? id.slice(SYN.length) : id);
const itemPfId = (id) => `${SYN}${id}`;
const synPf = (id) => eqToPf(S.refs.items[id.slice(SYN.length)]?.equip);
const itemSandboxId = (id) => `@item:${id}`;
// sandbox 的道具實例：錨點＝握點、零件照自己的座標，最後墊道具圖；under 的 local 粒子排在道具圖後面（零件 depth），不 local 的 ItemView 看 under
function itemSandboxPf(id)
{
    const e = itemEquip(id) ?? {}, pf = pfOf(itemPfId(id)) ?? {};
    const ref = e.sprite && {img: e.sprite, ...(e.ox !== undefined && {ox: e.ox}), ...(e.oy !== undefined && {oy: e.oy}),
        sx: e.scale ?? 1, sy: e.scale ?? 1, depth: -1e4};
    return {parts: [...(pf.parts ?? []).map(p => (p.under ? {...p, depth: -2e4} : p)), ...(ref ? [ref] : [])]};
}
// 送 sandbox 的場景：道具實例接在 prefab 實例後面
// 草稿搬過錨點的那筆 prefab：實例畫在 存檔位置＋ad（畫面不動），儲存才寫回 scenes.json
const NO_AD = Object.freeze({x: 0, y: 0});
const adOf = (id) => (S.draft && S.draft.id === id ? S.draft.ad : NO_AD);
const sceneMsg = (sc) => {
    const pfs = (sc.prefabs ?? []).map(o => {const a = adOf(o.prefab); return a.x || a.y ? {...o, x: o.x + a.x, y: o.y + a.y} : o;});
    return {...sc, prefabs: [...pfs, ...(sc.items ?? []).map(o => ({key: o.key, prefab: itemSandboxId(o.item), x: o.x, y: o.y}))]};
};

function addItemInst(item, x, y)
{
    if (S.sel === null) {showWarn('還沒有場景'); return Promise.resolve();}
    if (!isHandItem(S.refs.items[item])) {showWarn(`${item} 不是拿在手上的道具（要有 equip 的武器／CAT_EQUIP）`); return Promise.resolve();}
    const key = itemInstKey();
    return editScene(sc => {(sc.items ??= []).push({key, item, x, y});}, key);
}

// ---------- prefab（docs/prefab.md）：prefab 庫＝prefab.json 全部；場景裡的實例 {key, prefab, x, y（錨點）, look?} ----------
const insts = () => scene()?.prefabs ?? [];
const instOf = (key) => {
    if (isItemInst(key)) {const o = itemInsts().find(x => x.key === key); return o && {...o, prefab: itemPfId(o.item)};}
    return insts().find(o => o.key === key);
};
const isInst = (key) => /^f\d+$/.test(key ?? '');
// 左欄點選：sandbox 鏡頭滑過去＋閃一下；at＝藏起來沒建的實例用場景檔座標
function focusOn(key)
{
    const o = instOf(key), a = o && !o.item ? adOf(o.prefab) : NO_AD;
    toGame({sb: 'focus', key, ...(o && {at: {x: o.x + a.x, y: o.y + a.y}})});
}
// 左欄場景樹點一列：選到＝對準＋閃，再點一次＝取消選取
const pickRow = (key) => pickRole(key === S.pick ? null : key, true);
const instKey = (sc = scene()) => {let i = 1; while ((sc?.prefabs ?? []).some(o => o.key === `f${i}`)) i++; return `f${i}`;};
const PREFAB_FILES = [ST.FILE, ST.PREFAB];
// 狀態清單：預設 look＋零件的 look＋acts 切到的
const looksOf = (pf) => [...new Set([pf?.look, ...(pf?.parts ?? []).map(p => p.look), ...Object.values(pf?.acts ?? {}), ...Object.values(pf?.api ?? {})].filter(Boolean))];
// prefab 庫的圖示＝Tiled 縮圖 prefab-<id>.png；有草稿＝照草稿即時合成（同 renderThumb）
const pfIcon = (id, size) => {
    const d = S.draft?.id === id ? S.draft : null;
    if (!d) return IC.iconEl(TL.thumbKey(id), size);
    const cv = h('canvas', {width: size, height: size, style: `width:${size}px; height:${size}px; vertical-align:middle`});
    TL.renderThumb({...d.pf, thumb: d.thumb ?? undefined}).then(src => {
        const k = Math.min(size / src.width, size / src.height);
        const w = src.width * k, hh = src.height * k;
        cv.getContext('2d').drawImage(src, (size - w) / 2, (size - hh) / 2, w, hh);
    });
    return cv;
};

function addInst(prefab, x, y)
{
    if (S.sel === null) {showWarn('還沒有場景'); return Promise.resolve();}
    if (!S.prefabs[prefab]) {showWarn(`prefab.json 沒有 ${prefab}`); return Promise.resolve();}
    const key = instKey();
    return editScene(sc => {(sc.prefabs ??= []).push({key, prefab, x, y});}, key);
}

async function setInst(key, patch)
{
    if (('prefab' in patch || 'item' in patch) && S.draft?.key === key && !await leaveDraft()) return renderRight();
    return editScene(sc => {
        const o = sc[listOf(key)]?.find(x => x.key === key);
        if (!o) throw new Error(`場景裡沒有 ${key}`);
        for (const [k, v] of Object.entries(patch)) {if (v === undefined) delete o[k]; else o[k] = v;}
    });
}

const PREFAB_ID = /^[A-Za-z0-9_-]+$/;
function prefabIdError(id)
{
    if (!id) return 'id 不能空白';
    if (!PREFAB_ID.test(id)) return 'id 只能用英數字、_、-';
    if (id in S.prefabs) return `已經有 prefab「${id}」`;
}

// 新增空白 prefab；有選場景就放一個實例（at＝{x,y}，沒有＝畫面中間）、選起來
async function newPrefab(id, at)
{
    if (!S.root) return showWarn('先在上方選擇專案資料夾');
    if (id === undefined)
    {
        let n = 'prefab';
        for (let i = 2; n in S.prefabs; i++) n = `prefab${i}`;
        id = await askName('新 prefab（id：英數字、_、-）', n);
    }
    if (id === null) return;
    const err = prefabIdError(id);
    if (err) return showWarn(err);
    const name = S.sel, key = name !== null ? instKey() : null;
    const {x, y} = at ?? {x: S.center[0] * 32 + 16, y: S.center[1] * 32 + 32};
    await commit((scenes, pf) => {
        if (id in pf) throw new Error(`已經有 prefab「${id}」`);
        pf[id] = {};
        if (key && name in scenes) (scenes[name].prefabs ??= []).push({key, prefab: id, x, y});
    }, undefined, key ?? undefined, PREFAB_FILES);
}

// 用到這個 prefab 的實例：[[場景名, 個數]]
const prefabUses = (id) => Object.entries(S.data).map(([n, sc]) => [n, (sc.prefabs ?? []).filter(o => o.prefab === id).length]).filter(([, c]) => c);
// item.json 裡 bb.prefab 指到它的道具 id
const itemPrefabUses = (id) => Object.entries(S.refs.items ?? {}).filter(([, it]) => it?.bb?.prefab === id).map(([k]) => k);

// textures/prefabs/<id>/ 的圖：刪 prefab 時搬到 .tbd 的（別處沒在用）＋留下的（別處在用）；自己的零件不算
async function prefabTexFiles(id)
{
    const dir = `textures/prefabs/${id}`;
    const list = (await listTextures(await FS.resolveDir(S.root, 'public/assets'))).filter(e => !e.tbd && (e.dir === dir || e.dir.startsWith(`${dir}/`)));
    if (!list.length) return {move: [], keep: []};
    const scanned = await scan(S.root), own = `prefab.json：${id}.`, move = [], keep = [];
    for (const e of list)
    {
        const r = await texRefs(e.key, e.path, scanned);
        ([...r.auto, ...r.block].some(t => !t.startsWith(own)) ? keep : move).push(e);
    }
    return {move, keep};
}

async function deletePrefab(id, sure)
{
    if (S.draft?.id === id && !await leaveDraft()) return;
    const used = TL.usedBy(await TL.prefabRefs(S.root, id), id);
    if (used.length) return showWarn(`prefab ${id} 還有地圖在用，不能刪：${used.join('；')}`);
    const items = itemPrefabUses(id);
    if (items.length) return showWarn(`prefab ${id} 還有道具在用（item.json 的 bb.prefab），不能刪：${items.join('、')}`);
    const uses = prefabUses(id);
    const tex = await prefabTexFiles(id);
    const texMsg = tex.move.length || tex.keep.length
        ? `；textures/prefabs/${id}/ 的圖：搬 ${tex.move.length} 張到 .tbd` + (tex.keep.length ? `、留 ${tex.keep.length} 張（別處在用：${tex.keep.map(e => e.key).join('、')}）` : '') : '';
    const msg = (uses.length ? `會從 prefab.json 拿掉，場景裡的實例一起刪：${uses.map(([n, c]) => `${n}（${c}）`).join('、')}` : '會從 prefab.json 拿掉') + `${texMsg}（可以復原）`;
    if (!sure && await ask(`刪除 prefab ${id}`, msg, [['ok', '刪除'], ['cancel', '取消']]) !== 'ok') return;
    const n0 = S.undo.length;
    await commit((scenes, pf) => {
        delete pf[id];
        for (const sc of Object.values(scenes))
        {
            if (!sc.prefabs) continue;
            sc.prefabs = sc.prefabs.filter(o => o.prefab !== id);
            if (!sc.prefabs.length) delete sc.prefabs;
        }
    }, undefined, instOf(S.pick)?.prefab === id ? null : S.pick, PREFAB_FILES);
    if (S.prefabs[id] || S.undo.length === n0) return;
    // 零件圖搬到 .tbd：記在同一步 undo 的 fops（undo 先退 json 再搬回來）
    await queue(async () => {
        const fops = tex.move.flatMap(e => [e.path.split('/').pop(), ...e.metas].map(n => ({from: `public/assets/${e.dir}/${n}`, to: `${TEX}/.tbd/${e.dir.slice('textures/'.length)}/${n}`})));
        const done = [];
        try
        {
            for (const o of fops) await checkMove(o.from, o.to);
            for (const o of fops) {await moveTex(o.from, o.to); done.push(o);}
        }
        catch (e) {showWarn(`零件圖沒搬完到 .tbd：${e.message}`);}
        if (done.length) S.undo.at(-1).fops = done;
    });
    try {await TL.dropPrefab(S.root, id); await updateTextures();}
    catch (e) {showWarn(`Tiled 的縮圖／template 沒刪完：${e.message}`);}
}

// ---------- prefab 內容（選中實例時右欄：prefab 欄位＋零件清單；docs/prefab.md） ----------
const LIGHT_KEYS = ['r', 'color', 'i', 'dir', 'arc', 'soft', 'flicker'];
const KINDS3 = ['props', 'particles', 'lights'];

// 組成 prefab：場景的擺設／發射點／光源（絕對座標）→ 零件（相對錨點 ax, ay）
function fromSyn(syn, ax, ay)
{
    const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
    const rel = (o) => clean({x: o.x - ax || undefined, y: o.y - ay || undefined});
    const out = [];
    for (const {key, x, y, img, ...p} of syn.props ?? []) out.push(clean({img, ...rel({x, y}), ...p}));
    for (const {key, x, y, id, follow, def, every, ...p} of syn.particles ?? []) out.push(clean({particle: id, ...rel({x, y}), ...p}));
    for (const {key, x, y, follow, ...l} of syn.lights ?? [])
    {
        const light = clean(Object.fromEntries(LIGHT_KEYS.map(k => [k, l[k]])));
        out.push(clean({light, ...rel({x, y}), ...Object.fromEntries(Object.entries(l).filter(([k]) => !LIGHT_KEYS.includes(k)))}));
    }
    return out;
}

// ---------- 草稿：改 prefab 內容只動記憶體（sandbox 照草稿畫），按儲存才寫 prefab.json ----------
// S.draft＝{id, key（選中的實例）, base（開始時 prefab.json 那筆的 JSON，偵測別處改過）, pf, thumb（即時算的縮圖外框）,
//          ps（粒子副本 {particle id: def}：零件的粒子內容改的是這裡，儲存才寫 particle.json）, pbase（各粒子第一次碰時 particle.json 那筆的 JSON）,
//          undo, redo（{pf, ps, part}）}
const pfOf = (id) => (S.draft && S.draft.id === id ? S.draft.pf : isSyn(id) ? synPf(id) : S.prefabs[id]);
const draftOf = (id) => (S.draft?.id === id ? S.draft : null);
// 粒子內容：草稿裡有副本用副本
const pDef = (pid) => (pid && S.draft && pid in S.draft.ps ? S.draft.ps[pid] : S.refs.particles[pid]);
// 草稿裡還有零件在用的粒子副本（[新增] 後又換掉／刪掉零件的不算，儲存時不寫）
const livePs = (d) => Object.entries(d?.ps ?? {}).filter(([pid]) => d.pf?.parts?.some(p => p.particle === pid));
const particleIds = () => [...new Set([...Object.keys(S.refs.particles), ...livePs(S.draft).map(([pid]) => pid)])];
// 送給 sandbox 的 particle.json：草稿的粒子副本蓋上去
const particlesMsg = () => (S.draft && Object.keys(S.draft.ps).length ? {...S.refs.particles, ...S.draft.ps} : S.refs.particles);

// 送給 sandbox 的 prefab.json：草稿那筆換成草稿（點選範圍用即時算的縮圖外框）
function prefabsMsg()
{
    const d = S.draft, out = {...S.prefabs};
    if (d && !isSyn(d.id))
    {
        const pf = {...d.pf};
        if (d.thumb) pf.thumb = d.thumb; else delete pf.thumb;
        out[d.id] = pf;
    }
    for (const id of new Set(itemInsts().map(o => o.item))) out[itemSandboxId(id)] = itemSandboxPf(id);
    return out;
}

// 硬碟上那筆（@<道具>＝item.json 的 equip.parts 合成）
const diskPf = (id) => (isSyn(id) ? synPf(id) : S.prefabs[id]);
// 新草稿；ibase＝那時 item.json 的 equip.parts（@<道具> 的，偵測別處改過）
function newDraft(id, src)
{
    const iid = isSyn(id) ? id.slice(SYN.length) : null;
    return {id, key: S.pick, base: str(diskPf(id)), pf: structuredClone(src), ps: {}, pbase: {}, thumb: src?.thumb ?? null, ad: NO_AD, undo: [], redo: [],
            ...(iid && {ibase: eqParts(S.refs.items[iid]?.equip)})};
}

// 改 prefab 內容：fn(那筆 prefab 的副本, 粒子副本 {id: def})，回傳 false＝沒改；第一次改才開始草稿；dAd＝錨點這次搬了多少（shiftAnchor）
function editPf(id, fn, dAd)
{
    const src = pfOf(id);
    if (!src) {showWarn(`prefab.json 沒有 ${id}`); return Promise.resolve();}
    const ps0 = draftOf(id)?.ps ?? {};
    const next = structuredClone(src), ps = structuredClone(ps0);
    if (fn(next, ps) === false || (str(next) === str(src) && str(ps) === str(ps0))) {renderRight(); return Promise.resolve();}
    S.draft ??= newDraft(id, src);
    const d = S.draft;
    for (const pid of Object.keys(ps)) if (!(pid in d.pbase)) d.pbase[pid] = str(S.refs.particles[pid] ?? null);
    if (!(H.take() && d.undo.length)) d.undo.push({pf: d.pf ?? structuredClone(src), ps: d.ps, part: S.part, ad: d.ad});
    d.redo = [];
    d.pf = next;
    d.ps = ps;
    if (dAd) d.ad = {x: d.ad.x + dAd.x, y: d.ad.y + dAd.y};
    liveThumb();
    refresh();
    return Promise.resolve();
}

// 草稿的縮圖外框（算圖大小要等）：算完還是同一份草稿才套
async function liveThumb()
{
    const d = S.draft, pf = d?.pf;
    if (!d) return;
    const t = await thumbFor(pf);
    if (S.draft !== d || d.pf !== pf || str(t) === str(d.thumb)) return;
    d.thumb = t;
    syncGame();
    renderIcons();
}

function draftStep(from, to)
{
    const d = S.draft, u = d[from].pop();
    if (!u) return status('草稿最早的一步了（再往前要先儲存或放棄）');
    d[to].push({pf: d.pf, ps: d.ps, part: S.part, ad: d.ad, ...('psel' in u && {psel: structuredClone(S.psel)})});
    ({pf: d.pf, ps: d.ps, part: S.part} = u);
    if ('psel' in u) S.psel = u.psel;
    d.ad = u.ad ?? NO_AD;
    liveThumb();
    refresh();
}

// 儲存：prefab.json 寫草稿（粒子副本寫進 particle.json，只寫碰過的 id），收尾（縮圖外框、Tiled、file: 圖烤進 textures）併成同一筆 undo；
//  失敗留著草稿、回傳 false
async function saveDraft()
{
    const d = S.draft;
    if (!d) return true;
    const ps = livePs(d), syn = isSyn(d.id), iid = draftItem(d), eq = iid && itemEquip(iid);
    const files = [...PREFAB_FILES, ...(ps.length ? [ST.PARTICLE] : []), ...(iid ? [ST.ITEM] : [])];
    await commit((...args) => {
        const [scenes, pfs] = args, particles = args[files.indexOf(ST.PARTICLE)], items = args[files.indexOf(ST.ITEM)];
        if (!syn)
        {
            if (!(d.id in pfs)) throw new Error(`prefab.json 沒有 ${d.id}`);
            pfs[d.id] = structuredClone(d.pf);
            // 搬過錨點：所有場景的實例跟著補，畫面不動
            if (d.ad.x || d.ad.y)
                for (const sc of Object.values(scenes)) for (const o of sc.prefabs ?? []) if (o.prefab === d.id) {o.x += d.ad.x; o.y += d.ad.y;}
        }
        for (const [pid, def] of ps) particles[pid] = structuredClone(def);
        // 道具的手上：equip.parts（沒零件＝拿掉）
        if (iid)
        {
            const e = items[iid]?.equip;
            if (!e) throw new Error(`item.json 沒有 ${iid} 的 equip`);
            if (eq.parts) e.parts = structuredClone(eq.parts); else delete e.parts;
        }
    }, undefined, undefined, files);
    if ((!syn && str(S.prefabs[d.id]) !== str(d.pf)) || ps.some(([pid, def]) => str(S.refs.particles[pid]) !== str(def)) ||
        (iid && eqParts(S.refs.items[iid]?.equip) !== eqParts(eq))) return false;
    S.draft = null;
    if (!syn)
    {
        const n0 = S.undo.length;
        try {await finishEdit(d.id, d.ad);}
        catch (e) {showWarn(`prefab 收尾失敗：${e.message}`);}
        mergeUndo(n0);
    }
    refresh();
    return true;
}

function dropDraft()
{
    S.draft = null;
    refresh();
}

// 要離開草稿（取消選取、換場景、換 prefab、刪掉…）：問 儲存／放棄／取消，回傳 true＝可以繼續
async function leaveDraft()
{
    if (!S.draft) return true;
    const iid = draftItem(S.draft), what = iid ? `道具 ${iid} 的手上` : `prefab ${S.draft.id}`;
    const v = await ask('還沒存', `${what} 改了還沒存`, [['save', '儲存'], ['drop', '放棄'], ['cancel', '取消']]);
    if (v === 'save') return saveDraft();
    if (v === 'drop') {dropDraft(); return true;}
    return false;
}

// 別處改了草稿那筆 prefab 或草稿碰過的粒子（prefab.json／particle.json 廣播）：一起問 保留草稿／用新的
async function draftConflict()
{
    const d = S.draft;
    if (!d) return;
    const iid = draftItem(d), syn = isSyn(d.id);
    const pfChanged = !syn && str(S.prefabs[d.id]) !== d.base;
    const itemChanged = !!iid && eqParts(S.refs.items[iid]?.equip) !== d.ibase;
    const pids = livePs(d).map(([pid]) => pid).filter(pid => str(S.refs.particles[pid] ?? null) !== d.pbase[pid]);
    if (!pfChanged && !itemChanged && !pids.length) return;
    if (!syn && !S.prefabs[d.id]) {showWarn(`prefab ${d.id} 在別處被刪了，草稿丟掉`); return dropDraft();}
    if (iid && !S.refs.items[iid]?.equip) {showWarn(`道具 ${iid} 在別處被刪了，草稿丟掉`); return dropDraft();}
    const what = [pfChanged && `prefab ${d.id}`, itemChanged && `道具 ${iid} 的手上`, ...pids.map(pid => `粒子 ${pid}`)].filter(Boolean).join('、');
    const v = await ask('在別處改了', `${what} 在別處改過了（你還有沒存的草稿）`, [['keep', '保留我的草稿'], ['theirs', '放棄草稿用新的']]);
    if (S.draft !== d) return;
    if (v === 'theirs') return dropDraft();
    if (!syn) d.base = str(S.prefabs[d.id]);
    if (iid) d.ibase = eqParts(S.refs.items[iid]?.equip);
    for (const pid of pids) d.pbase[pid] = str(S.refs.particles[pid] ?? null);
}

// 零件欄位：patch 值 undefined＝拿掉；光源的 r/color/… 寫進 light
function setPart(id, i, patch)
{
    return editPf(id, pf => {
        const p = pf.parts?.[i];
        if (!p) throw new Error(`prefab ${id} 沒有第 ${i + 1} 個零件`);
        for (const [k, v] of Object.entries(patch))
        {
            const o = p.light && LIGHT_KEYS.includes(k) ? p.light : p;
            if (v === undefined) delete o[k]; else o[k] = v;
        }
    });
}

// 新的粒子 id（particle.json＋草稿副本都沒有）：預設 <base>-<n> 最小空號；問到的不合法／撞名＝null
const NEW_PARTICLE = '[新增]';
function particleIdError(pid)
{
    if (!pid) return 'id 不能空白';
    if (!PREFAB_ID.test(pid)) return 'id 只能用英數字、_、-';
    if (particleIds().includes(pid)) return `已經有粒子「${pid}」`;
}
const freePid = (base, num) => {
    const ids = particleIds();
    if (!num && !ids.includes(base)) return base;
    let i = num ? 1 : 2;
    while (ids.includes(`${base}-${i}`)) i++;
    return `${base}-${i}`;
};
async function askParticleId(title, def, pid)
{
    pid ??= await askName(title, def);
    if (pid === null) return null;
    const err = particleIdError(pid);
    if (err) {showWarn(err); return null;}
    return pid;
}

// 加零件（放在錨點、永遠出現）：kind＝png／particle／light，v＝圖／粒子 id（沒給就問；粒子 NEW_PARTICLE＝範本，再問新 id＝pid）
async function addPart(id, kind, v, pid)
{
    if (kind === 'png') v ??= await askImg();
    else if (kind === 'particle') v ??= await askId('加粒子（[新增]＝新建一筆 particle.json，存 prefab 時一起寫）', particleIds(), ls.get(LS.particle), [NEW_PARTICLE]);
    if (kind !== 'light' && !v) return;
    if (kind === 'particle' && v === NEW_PARTICLE)
    {
        v = await askParticleId('新粒子 id', freePid(pidBase(id), true), pid);
        if (!v) return;
        pid = v;
    }
    else pid = null;
    if (kind === 'particle') ls.set(LS.particle, v);
    const part = kind === 'png' ? {img: v} : kind === 'particle' ? {particle: v} : {light: {...LIGHT}};
    S.part = pfOf(id)?.parts?.length ?? 0;
    if (isFolded('right.parts')) toggleFold('right.parts');
    await editPf(id, (pf, ps) => {
        (pf.parts ??= []).push(part);
        if (pid) ps[pid] = PSC.template();
    });
}

function movePart(id, i, d)
{
    const n = pfOf(id)?.parts?.length ?? 0;
    if (i + d < 0 || i + d >= n) return Promise.resolve();
    if (S.part === i) S.part = i + d;
    else if (S.part === i + d) S.part = i;
    remapSel(j => (j === i ? i + d : j === i + d ? i : j));
    return editPf(id, pf => {const a = pf.parts; [a[i], a[i + d]] = [a[i + d], a[i]];});
}

async function dupPart(id, i)
{
    const parts = pfOf(id)?.parts;
    const p = parts?.[i];
    if (!p?.particle && !p?.light) return;
    const j = parts.length;
    const psel = structuredClone(S.psel);
    await editPf(id, pf => pf.parts.push(structuredClone(p)));
    S.draft.undo.at(-1).psel = psel;
    openPart(j);
    editSel(s => {s.parts = p.off ? [] : [j]; s.boxes = []; s.pts = [];});
}

// 刪零件（可以好幾個，一筆 undo）
function delParts(id, idxs)
{
    const del = new Set(idxs);
    if (!del.size) return Promise.resolve();
    const shift = (j) => (del.has(j) ? null : j - idxs.filter(k => k < j).length);
    S.part = S.part === null ? null : shift(S.part);
    remapSel(shift);
    return editPf(id, pf => {
        if (!pf.parts?.some((_, j) => del.has(j))) return false;
        pf.parts = pf.parts.filter((_, j) => !del.has(j));
        if (!pf.parts.length) delete pf.parts;
    });
}
const delPart = (id, i) => delParts(id, [i]);

function openPart(i)
{
    S.part = i;
    if (i !== null && isFolded('right.parts')) toggleFold('right.parts');
    toGame(inspectMsg());
    renderRight();
}

// 選中的實例在 sandbox 畫選取的方塊、選取的零件外框（照草稿）
function inspectMsg()
{
    const o = instOf(S.pick), pf = o && pfOf(o.prefab);
    if (!pf) return {sb: 'inspect', inspect: null};
    const s = pselOf();
    // 道具實例：手上的東西沒有占地方塊
    return {sb: 'inspect', inspect: {key: o.key, boxes: Object.fromEntries(BOXES.map(([k]) => [k, (!o.item && pf[k]) || null])),
        boxSel: o.item ? [] : s.boxes.filter(k => pf[k]), partSel: selParts(), part: S.part,
        pts: o.item ? null : (pf.pts ?? null), ptSel: o.item ? [] : (s.pts ?? []).filter(i => pf.pts?.[i]), anchorEdit: anchorEditing()}};
}

// 選取的零件（停用的不算）
const selParts = () => {
    const o = instOf(S.pick), parts = o && pfOf(o.prefab)?.parts;
    return parts ? pselOf().parts.filter(i => parts[i] && !parts[i].off) : [];
};

// 選取的零件一起移（草稿，連按併一步 undo）；moves＝[{i, x, y}]（sandbox 拖曳放開）
function moveParts(id, moves)
{
    return editPf(id, pf => {
        for (const {i, x, y} of moves)
        {
            const p = pf.parts?.[i];
            if (!p) continue;
            if (x) p.x = x; else delete p.x;
            if (y) p.y = y; else delete p.y;
        }
    });
}
function nudgeParts(dx, dy)
{
    const o = instOf(S.pick), parts = o && pfOf(o.prefab)?.parts;
    if (!parts) return;
    H.arrow('part.nudge');
    return moveParts(o.prefab, selParts().map(i => ({i, x: (parts[i].x ?? 0) + dx, y: (parts[i].y ?? 0) + dy})));
}

// 搬錨點（草稿）：內容不動＝零件／占地方塊／互動點反向挪，草稿記累積位移 ad（實例畫在 存檔位置＋ad），thumb 照草稿重算
function shiftAnchor(id, dx, dy)
{
    if (!dx && !dy) return Promise.resolve();
    return editPf(id, pf => shiftPf(pf, dx, dy), {x: dx, y: dy});
}
function shiftPf(pf, dx, dy)
{
    if (!dx && !dy) return;
    const mv = (o) => {
        const x = (o.x ?? 0) - dx, y = (o.y ?? 0) - dy;
        if (x) o.x = x; else delete o.x;
        if (y) o.y = y; else delete o.y;
    };
    for (const p of pf.parts ?? []) mv(p);
    for (const [k] of BOXES) if (pf[k]) {pf[k].x -= dx; pf[k].y -= dy;}
    for (const q of pf.pts ?? []) {q.x -= dx; q.y -= dy;}
    for (const q of pf.hoverPoly ?? []) {q[0] -= dx; q[1] -= dy;}
    shiftPfCoords(pf, dx, dy, S.refs.usages);
}

// 「✥ 編輯錨點」開著的實例 key（換選取自動失效）：拖準星＝搬錨點、方向鍵＝搬錨點
const anchorEditing = () => !!S.pick && S.anchorEdit === S.pick && isInst(S.pick) && !!pfOf(instOf(S.pick)?.prefab);
function setAnchorEdit(on)
{
    S.anchorEdit = on ? S.pick : null;
    toGame(inspectMsg());
    renderRight();
}

// 圖的原始大小（file: 圖＝原圖，不含 pct）
async function imgSize(img)
{
    if (isFile(img)) {const i = await loadImg(fileUrl(img)); return i && {w: i.naturalWidth, h: i.naturalHeight};}
    const r = await IC.frameOf(img);
    return r && {w: r.f.w, h: r.f.h};
}

// 縮圖外框：所有狀態的 png 零件（停用的不算）旋轉後的外接框聯集，相對錨點；沒有＝null（畫法同 tiled.js 的 renderThumb）
async function thumbFor(pf)
{
    let box = null;
    for (const p of thumbBoxImgs(pf))
    {
        const s = await imgSize(p.img);
        if (!s) continue;
        const k = isFile(p.img) ? (p.pct ?? 100) / 100 : 1;
        const kx = (p.flip ? -1 : 1) * (p.sx ?? 1) * k, ky = (p.sy ?? 1) * k;
        const a = (p.angle ?? 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
        const ox = p.ox ?? 0.5, oy = p.oy ?? 1;
        for (const [u, v] of [[-ox, -oy], [1 - ox, -oy], [-ox, 1 - oy], [1 - ox, 1 - oy]])
        {
            const lx = u * s.w * kx, ly = v * s.h * ky;
            const x = (p.x ?? 0) + lx * cos - ly * sin, y = (p.y ?? 0) + lx * sin + ly * cos;
            box = box ? {l: Math.min(box.l, x), t: Math.min(box.t, y), r: Math.max(box.r, x), b: Math.max(box.b, y)} : {l: x, t: y, r: x, b: y};
        }
    }
    if (!box) return null;
    const q = (v) => Math.round(v * 1e6) / 1e6;     // 轉 90° 之類的浮點誤差不要多算一格
    const x = Math.floor(q(box.l)), y = Math.floor(q(box.t));
    return {x, y, w: Math.ceil(q(box.r)) - x, h: Math.ceil(q(box.b)) - y};
}

// 收尾（改了 prefab 內容／組成時）：算縮圖外框；file: 圖照 pct 烤進 textures/prefabs/<id>/<id>-<檔名>.png、改寫成 texture key
//  ad＝這次草稿把錨點搬了多少：舊縮圖外框先照它換到新錨點再比（只搬錨點＝Tiled 物件不會偏）
async function finishEdit(id, ad = NO_AD)
{
    const pf = S.prefabs[id];
    if (!pf) return '';
    const thumb = await thumbFor(pf), t0 = thumbOf(pf);
    const warn = [await thumbShift(id, {...t0, x: t0.x - ad.x, y: t0.y - ad.y}, thumbOf({thumb})),
        ...(ad.x || ad.y ? (await TL.ptsUsers(S.root, id)).map(u => `⚠ ${u} 自己寫了 json_pts（相對錨點），錨點搬了 (${ad.x}, ${ad.y})，要到 Tiled 改`) : [])].filter(Boolean).join('　');
    // Tiled 用的縮圖／tsj／template（烤圖前合成：file: 圖直接讀原圖）
    await TL.syncPrefab(S.root, id, {...pf, thumb: thumb ?? undefined});
    const baked = {};
    const files = [...new Set((pf.parts ?? []).filter(p => p.img && isFile(p.img)).map(p => `${p.pct ?? 100}|${p.img}`))];
    if (files.length)
    {
        const dir = `${TEX}/prefabs/${id}`;
        await mkdirs(dir);
        const taken = new Set();
        for (const f of files)
        {
            const [pct, img] = [Number(f.split('|')[0]), f.slice(f.indexOf('|') + 1)];
            // prefab-* 是 Tiled 縮圖（tiled.js 的 thumbKey）專用，烤圖不能進這個命名空間
            const base = `${id}-${img.split('/').pop().replace(/\.png$/i, '')}`.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^prefab-/i, 'prefab_');
            let name = base;
            for (let i = 2; taken.has(name.toLowerCase()) || await findTexKey(await FS.resolveDir(S.root, TEX), name); i++) name = `${base}-${i}`;
            taken.add(name.toLowerCase());
            await bakeImg(img, pct, dir, name);
            baked[f] = name;
        }
    }
    await updateTextures();
    await commit((s, pfs) => {
        const p = pfs[id];
        if (!p) return false;
        for (const part of p.parts ?? [])
        {
            const k = part.img && isFile(part.img) && baked[`${part.pct ?? 100}|${part.img}`];
            if (k) {part.img = k; delete part.pct;}
        }
        if (thumb) p.thumb = thumb; else delete p.thumb;
    }, undefined, undefined, PREFAB_FILES);
    if (files.length) reloadGame();
    if (warn) showWarn(warn);
    return warn;
}

// 縮圖範圍變了而且有地圖在用：Tiled 物件的左下角不動，錨點跟著偏（只提示，不改地圖）
async function thumbShift(id, t0, t1)
{
    if (str(t0) === str(t1)) return '';
    const used = TL.usedBy(await TL.prefabRefs(S.root, id), id);
    if (!used.length) return '';
    const dx = t0.x - t1.x, dy = (t0.y + t0.h) - (t1.y + t1.h);
    return `⚠ ${id} 的縮圖範圍變了，地圖上的物件錨點會偏 (${dx}, ${dy})，要到 Tiled 重新擺：${used.join('；')}`;
}

// 重產縮圖（零件的 png 在別處改了、手改 prefab.json 之後）：ids 沒給＝全部；一筆 undo
async function regenThumbs(ids = Object.keys(S.prefabs))
{
    if (S.draft && ids.includes(S.draft.id) && !await leaveDraft()) return;
    const n0 = S.undo.length, warns = [];
    for (const id of ids)
    {
        try {const w = await finishEdit(id); if (w) warns.push(w);}
        catch (e) {warns.push(`${id} 重產失敗：${e.message}`);}
    }
    while (S.undo.length > n0 + 1) mergeUndo(S.undo.length - 1);
    renderIcons();
    (warns.length ? showWarn : status)(warns.length ? warns.join('　') : `重產了 ${ids.length} 個 prefab 的縮圖`);
}

async function mkdirs(path)
{
    let d = S.root;
    for (const seg of path.split('/')) d = await d.getDirectoryHandle(seg, {create: true});
    return d;
}

// file: 圖縮成 pct% 存成 <dir>/<name>.png
async function bakeImg(img, pct, dir, name)
{
    const i = await loadImg(fileUrl(img));
    if (!i) throw new Error(`讀不到 ${img.slice(FILE.length)}`);
    const k = pct / 100, w = Math.max(1, Math.round(i.naturalWidth * k)), hh = Math.max(1, Math.round(i.naturalHeight * k));
    const cv = Object.assign(document.createElement('canvas'), {width: w, height: hh});
    const g = cv.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(i, 0, 0, w, hh);
    await FS.writeFile(await FS.resolveDir(S.root, dir), `${name}.png`, await new Promise(res => cv.toBlob(res, 'image/png')));
}

// prefab 本身的欄位（lab／des／look／acts／api／defAct／占地方塊）：patch 值 undefined＝拿掉
function setPf(id, patch)
{
    return editPf(id, pf => {
        for (const [k, v] of Object.entries(patch)) {if (v === undefined) delete pf[k]; else pf[k] = v;}
    });
}

// 狀態下拉：''＝沒有（零件：永遠出現）＋現有狀態＋「新狀態…」
function lookSelect(id, value, set, none = '（永遠出現）')
{
    const looks = looksOf(pfOf(id));
    const sel = h('select', {dataset: {k: 'look'}, onchange: async () => {
        if (sel.value !== '__new') return set(sel.value || undefined);
        const v = (await askName('新狀態（英數字、_、-）', ''))?.trim();
        if (!v) return renderRight();
        if (!PREFAB_ID.test(v)) {showWarn('狀態名只能用英數字、_、-'); return renderRight();}
        set(v);
    }}, h('option', {value: ''}, none), looks.map(v => h('option', {value: v}, v)), h('option', {value: '__new'}, '＋ 新狀態…'));
    if (value && !looks.includes(value)) sel.insertBefore(h('option', {value}, value), sel.lastChild);
    sel.value = value ?? '';
    return sel;
}

// png 零件掛的 fx.json（idle 等 tween）
function fxSelect(value, set)
{
    const sel = h('select', {dataset: {k: 'fx'}, onchange: () => set(sel.value || undefined)},
        h('option', {value: ''}, '（沒有）'), Object.keys(S.refs.fx).map(id => h('option', {value: id}, id)));
    if (value && !S.refs.fx[value]) sel.append(h('option', {value}, `⚠ ${value}`));
    sel.value = value ?? '';
    return sel;
}

const BOXES = [['grid', '占格（grid）'], ['zone', '可點（zone）']];
// 有右鍵動作、名字（可觀察）或要互動的能力卻沒有 zone＝遊戲裡點不到
const pfCaps = (pf) => capsOf(usageOf(null, pf ?? {}), S.refs.usages);
const noZone = (pf) => !pf?.zone && (!!pf?.lab || Object.keys(pf?.acts ?? {}).length > 0 || pfCaps(pf).some(c => CAPS[c]?.act));

// prefab 寫的左鍵動作（defAct）不是它的能力動作、也不是它的 acts
const badDefAct = (pf) => !!pf.defAct && pf.defAct !== ACT_NONE && !defActsOf(pf, S.refs.usages).includes(pf.defAct);

// prefab 的 usage（usage.json 的 key，src/data/caps.js）：決定能力（遊戲照它掛元件）跟下面列的 prefab 參數；deco＝純裝飾（不寫）
//  換 usage：不屬於新 usage 的參數、左鍵動作一起拿掉
function usageSel(pf, set)
{
    const usage = usageOf(null, pf), keys = Object.keys(S.refs.usages);
    const capLab = (k) => capsOf(k, S.refs.usages).map(c => CAPS[c].lab).join('＋') || '純裝飾';
    const sel = h('select', {dataset: {k: 'usage'}, onchange: () => {
        const v = sel.value, keep = Object.keys(pfParams(v, S.refs.usages));
        const dropBlanket = !capsOf(v, S.refs.usages).includes('bed') && (pf.parts ?? []).some(p => p.blanket);
        set({usage: v === 'deco' ? undefined : v, ...(badDefAct({...pf, usage: v}) && {defAct: undefined}), ...Object.fromEntries(PF_KEYS.filter(k => !keep.includes(k) && pf[k] !== undefined).map(k => [k, undefined])),
            ...(dropBlanket && {parts: pf.parts.map(({blanket, ...p}) => p)})});
    }}, keys.map(k => h('option', {value: k}, `${k}（${capLab(k)}）`)), !keys.includes(usage) && h('option', {value: usage}, `⚠ ${usage}`));
    sel.value = usage;
    return sel;
}

// usage 缺的東西：usage.json 沒有、要的 look 沒有零件、yield 型別的必填參數（harvest 的 yield）沒填
function usageWarn(pf)
{
    const usage = usageOf(null, pf);
    if (!S.refs.usages[usage]) return `usage.json 沒有「${usage}」：遊戲當成沒有能力`;
    const miss = pfCaps(pf).flatMap(c => CAPS[c].needLooks ?? []).filter(l => !(pf.parts ?? []).some(p => p.look === l && !p.off));
    if (miss.length) return `沒有零件寫 look「${miss.join('、')}」：採前採後長得一樣（看不到東西）`;
    if (pfCaps(pf).includes('harvest') && !pf.yield?.id) return '沒填摘到什麼（yield）';
    return null;
}

const toolCats = () => [...new Set(Object.values(S.refs.items).flatMap(it => [].concat(it?.cat_sub ?? [])))].sort();

const WEIGHT_DES = '有 grid 時佔格的尋路成本，加在 tile 的 weight 上（沒寫＝1000＝擋路）；椅子寫 10：大家會繞開，但 NPC 走得上去坐；' +
    '−1：蓋在一般地面（weight 1）上變成 0＝牆、完全走不過去（tile 本身比較貴的不會變牆、疊了別的物件會加回去；不擋視線）；Tiled 物件屬性 weight 優先';

// 有說明的欄名：hover 出說明（問號游標）
const kd = (k, des) => h('span', {class: 'kd', title: des}, k);

// usage 的 prefab 參數（caps.js 的 CAPS[].pf）：一個參數一列，空白＝預設值；欄名 hover＝CAPS[].pfDes
function paramRows(pf, set, row)
{
    const usage = usageOf(null, pf), des = pfDes(usage, S.refs.usages);
    return Object.entries(pfParams(usage, S.refs.usages)).map(([k, [type, def]]) => {
        const v = pf[k], ph = def != null ? String(def) : '';
        const num = (val, on, f = 'v') => h('input', {type: 'number', step: 1, min: 0, class: 'n', value: val ?? '', placeholder: ph, dataset: {k: `${k}.${f}`},
            onchange: (e) => on(e.target.value === '' ? undefined : Math.round(+e.target.value))});
        const pick = (opts, val, on, none) => {
            const sel = h('select', {dataset: {k}, onchange: () => on(sel.value || undefined)},
                h('option', {value: ''}, none), opts.map(([o, n]) => h('option', {value: o}, n)), val && !opts.some(([o]) => o === val) && h('option', {value: val}, `⚠ ${val}`));
            sel.value = val ?? '';
            return sel;
        };
        let el;
        if (type === PF_TYPE.toolcat) el = pick(toolCats().map(c => [c, c]), v, (x) => set({[k]: x}), '（不用工具）');
        // 道具不用原生下拉：幾百筆的清單會蓋到游標，放開滑鼠反白就跑到游標底下
        else if (type === PF_TYPE.yield)
        {
            const it = v?.id && S.refs.items[v.id], bad = v?.id && !it;
            el = [h('button', {type: 'button', style: 'display:inline-flex;align-items:center;gap:4px', dataset: {k}, title: bad ? `item.json 沒有「${v.id}」` : '點一下挑道具',
                    onclick: () => pickItem(S.refs.items, {title: `${k}：選擇道具`, multi: false, cur: v?.id,
                        onPick: (id) => set({[k]: {...v, id, count: v?.count ?? 1}})})},
                    v?.id ? [IC.iconEl(it?.icon, 20), `${bad ? '⚠ ' : ''}${v.id}${it?.lab ? `（${it.lab}）` : ''}`] : '（沒有）'),
                v?.id && h('button', {type: 'button', dataset: {k: `${k}.clear`}, title: '清掉', onclick: () => set({[k]: undefined})}, '✕'),
                ' ×', num(v?.count, (c) => v?.id && set({[k]: {...v, count: c ?? 1}}), 'count')];
        }
        else if (type === PF_TYPE.json) el = h('input', {size: 18, value: v === undefined ? '' : JSON.stringify(v), placeholder: 'JSON', dataset: {k}, onchange: (e) => {
            const s = e.target.value.trim();
            try {set({[k]: s ? JSON.parse(s) : undefined});} catch (err) {e.target.value = v === undefined ? '' : JSON.stringify(v); showWarn(`${k} 不是合法的 JSON，沒有改：${err.message}`);}
        }});
        else if (type === 'bool') el = h('input', {type: 'checkbox', checked: !!v, dataset: {k}, onchange: (e) => set({[k]: e.target.checked || undefined})});
        else if (type === 'int') el = num(v, (x) => set({[k]: x}));
        else el = h('input', {size: 12, value: v ?? '', placeholder: ph, dataset: {k}, onchange: (e) => set({[k]: e.target.value.trim() || undefined})});
        return row(kd(k, (des[k] ? `${des[k]}\n` : '') + `prefab 參數（usage「${usage}」）`), el);
    });
}

// 選取（右欄右鍵切換，可多選；只在記憶體、只作用在選中的實例，換實例／取消選取／換場景清掉）：
//  選取的方塊才在 sandbox 畫＋4 邊把手，選取的零件才有外框、點得到、拖得動（所有選取的一起動）、吃方向鍵／Del；
//  停用（off）的零件不能選；選取的互動點才在 sandbox 畫、拖得動。S.psel＝{key（實例）, boxes: [k…], parts: [i…], pts: [i…]}
const pselOf = () => (S.psel?.key === S.pick && instOf(S.pick) ? S.psel : {key: S.pick, boxes: [], parts: [], pts: []});
const clearSel = () => {S.psel = null;};
function editSel(fn)
{
    const s = pselOf();
    S.psel = {key: s.key, boxes: [...s.boxes], parts: [...s.parts], pts: [...(s.pts ?? [])]};
    fn(S.psel);
    toGame(inspectMsg());
    renderRight();
}
const toggle = (a, v) => (a.includes(v) ? a.filter(x => x !== v) : [...a, v]);
function toggleBoxSel(k)
{
    if (!pfOf(instOf(S.pick)?.prefab)?.[k]) return;
    editSel(s => {s.boxes = toggle(s.boxes, k);});
}
function togglePtSel(i)
{
    if (!pfOf(instOf(S.pick)?.prefab)?.pts?.[i]) return;
    editSel(s => {s.pts = toggle(s.pts, i);});
}
// 互動點（pts，相對錨點）改了哪一點（草稿）；sandbox 拖曳放開也走這裡
function setPt(id, i, pt)
{
    const pts = pfOf(id)?.pts ?? [];
    return setPf(id, {pts: pts.map((q, j) => (j === i ? {x: pt.x, y: pt.y} : q))});
}
// 互動點落在 grid 裡、weight 卻是 BLOCK（沒寫＝1000）：空著也算有人站（isStandable 不過），NPC 永遠坐不上去；−1（牆）也走不上去
const ptsBlocked = (pf) => !!pf?.grid && ((pf.weight ?? 1000) >= 1000 || pf.weight < 0) && (pf.pts ?? []).some(q =>
    q.x >= pf.grid.x && q.x < pf.grid.x + pf.grid.w && q.y >= pf.grid.y && q.y < pf.grid.y + pf.grid.h);
function togglePartSel(i)
{
    if (pfOf(instOf(S.pick)?.prefab)?.parts?.[i]?.off) return;
    editSel(s => {s.parts = toggle(s.parts, i);});
}
// 零件順序變了（↑↓／✕）：選取跟著搬；map(i)＝新 index，null＝拿掉
const remapSel = (map) => {if (S.psel) S.psel.parts = S.psel.parts.map(map).filter(i => i !== null);};

// 零件勾選＝作用：沒勾寫 off:true（草稿），遊戲跟 sandbox 都不建；停用時順便取消選取
// 被子（usage 有 bed）：png 零件標 blanket:true，睡的人插在它正下方；一個 prefab 只能一片，勾新的取消舊的（同一步）
const hasBed = (pf) => pfCaps(pf).includes('bed');
function setBlanket(id, i, on)
{
    return editPf(id, pf => (pf.parts ?? []).forEach((p, j) => {if (j === i && on) p.blanket = true; else delete p.blanket;}));
}
// 被子底下（depth 小、或同 depth 排在前面）一片作用中的 png 都沒有：睡的人會被所有零件蓋住
function blanketLow(pf, i)
{
    const parts = pf.parts ?? [], b = parts[i], d = (p) => p.depth ?? 0;
    return !parts.some((p, j) => j !== i && p.img && !p.off && (d(p) < d(b) || (d(p) === d(b) && j < i)));
}

function setPartOn(id, i, on)
{
    if (!on && S.psel) S.psel.parts = S.psel.parts.filter(j => j !== i);
    return setPart(id, i, {off: on ? undefined : true});
}

// sandbox 拖選取的方塊／零件中：右欄欄位直接跟著變＋黃框（不寫草稿，放開才照 box／moveParts 寫）；
//  開始時自動打開屬性區／展開零件、捲到看得見；end＝拿掉黃框
const LIVE_SIDE = {l: ['x', 'w'], r: ['w'], t: ['y', 'h'], b: ['h']};

function dragLive(m)
{
    if (m.key !== S.pick) return;
    const q = (sel) => document.querySelector(`#right ${sel}`);
    if (m.end) {document.querySelectorAll('#right input.live').forEach(e => e.classList.remove('live')); return;}
    let cells;
    if (m.k)
    {
        if (m.start && isFolded('right.props')) toggleFold('right.props');
        cells = ['x', 'y', 'w', 'h'].map(f => [q(`[data-k="${m.k}.${f}"]`), m.box[f], LIVE_SIDE[m.side]?.includes(f)]);
    }
    else
    {
        if (m.start && S.part !== m.part) openPart(m.part);
        cells = Object.entries(m.light ?? {x: m.x, y: m.y}).map(([f, v]) => [q(`.partform [data-k="${f}"]`), v, true]);
    }
    for (const [el, v, live] of cells)
    {
        if (!el) continue;
        el.value = v;
        el.classList.toggle('live', live);
    }
    if (m.start) cells.find(([el, , live]) => el && live)?.[0].scrollIntoView({block: 'nearest'});}


// prefab 的 hover 樣式：沒寫＝只有外框；fill＝外框＋剪影半透明填色（GM.HOVER_FILL，跟外框同色）
const HOVER = [['', '外框'], ['fill', '外框＋填色']];
// 遊戲只在有 lab 或 acts 時開互動（view.js 的 ItemView._setData）
function hoverSel(pf, set)
{
    const sel = h('select', {dataset: {k: 'hover'}, title: '遊戲裡滑鼠移上去（或技能瞄準）的樣子；填色範圍＝跟外框同一組 png（有標 outline 的那幾片，沒標＝全部）',
        onchange: () => set({hover: sel.value || undefined})},
        HOVER.map(([v, n]) => h('option', {value: v}, n)),
        pf.hover && !HOVER.some(([v]) => v === pf.hover) && h('option', {value: pf.hover}, `⚠ ${pf.hover}`));
    sel.value = pf.hover ?? '';
    return sel;
}

function prefabPanel(id)
{
    const pf = pfOf(id) ?? {};
    const row = (k, ...v) => h('tr', null, h('td', {class: 'k'}, k), h('td', null, ...v));
    const acts = Object.entries(pf.acts ?? {}), api = Object.entries(pf.api ?? {});
    const setPf1 = (patch) => setPf(id, patch);
    const setActs = (list) => {
        const next = list.length ? Object.fromEntries(list) : undefined;
        setPf1({acts: next, ...(badDefAct({...pf, acts: next}) && {defAct: undefined})});
    };
    const setApi = (list) => setPf1({api: list.length ? Object.fromEntries(list) : undefined});
    // acts（玩家選單，要有 local.json 文字）跟 api（只有功能、程式 op(id) 呼叫）同一種列
    const opRow = (list, set, key, menu) => ([a, v], i) => h('tr', {dataset: {[key]: a}},
        h('td', null, h('input', {size: 10, value: a, dataset: {k: `${key}${i}`}, onchange: (e) => {
            const n = e.target.value.trim();
            if (!PREFAB_ID.test(n)) {showWarn('動作 id 只能用英數字、_、-'); return renderRight();}
            set(list.map((x, j) => (j === i ? [n, x[1]] : x)));
        }}), !menu || S.refs.local[a] ? null : h('span', {class: 'warn', title: 'local.json 沒有這個 key：遊戲選單會顯示紅字（到文字分頁補）'}, ' ⚠')),
        h('td', null, '→ ', lookSelect(id, v, (nv) => set(list.map((x, j) => (j === i ? [a, nv ?? ''] : x))), '（選狀態）')),
        h('td', null, h('button', {title: '拿掉這個動作', onclick: () => set(list.filter((_, j) => j !== i))}, '✕')));
    const actRow = opRow(acts, setActs, 'act', true), apiRow = opRow(api, setApi, 'api', false);
    const addOp = (list, set, base) => {
        let n = base;
        for (let i = 2; [...acts, ...api].some(([a]) => a === n); i++) n = `${base}${i}`;
        set([...list, [n, pf.look ?? '']]);
    };
    // 左鍵動作：prefab 的 defAct＞usage.json 的 defAct＞遊戲的 ORDER
    const usageDef = S.refs.usages[usageOf(null, pf)]?.defAct;
    const actName = (a) => (a === ACT_NONE ? 'none（只走過去）' : S.refs.local[a]?.lab ? `${a}（${S.refs.local[a].lab}）` : a);
    const defSel = h('select', {dataset: {k: 'defAct'}, onchange: () => setPf1({defAct: defSel.value || undefined})},
        h('option', {value: ''}, usageDef ? `（沒設定：照 usage＝${actName(usageDef)}）` : '（沒設定：照遊戲預設順序）'),
        h('option', {value: ACT_NONE}, actName(ACT_NONE)),
        defActsOf(pf, S.refs.usages).map(a => h('option', {value: a}, actName(a))),
        badDefAct(pf) && h('option', {value: pf.defAct}, `⚠ ${pf.defAct}`));
    defSel.value = pf.defAct ?? '';
    const lb = (f) => h('span', {class: 'dim'}, ` ${f} `);
    const boxRow = ([k, name]) => {
        const b = pf[k];
        const n = (f) => h('input', {type: 'number', step: 1, value: b?.[f] ?? '', class: 'n', dataset: {k: `${k}.${f}`}, disabled: !b,
            onchange: (e) => e.target.value !== '' && setPf1({[k]: {...b, [f]: +e.target.value}})});
        const on = h('input', {type: 'checkbox', checked: !!b, dataset: {k: `${k}.on`}, title: '沒勾＝沒有（沒 grid＝不佔格、沒 zone＝點不到）',
            onchange: (e) => setPf1({[k]: e.target.checked ? {x: -16, y: -32, w: 32, h: 32} : undefined})});
        const zw = k === 'zone' && noZone(pf) && h('span', {class: 'warn', title: '有右鍵動作或名字卻沒有 zone：遊戲裡點不到'}, ' ⚠');
        const picked = !!b && pselOf().boxes.includes(k);
        // 點數字欄／勾選框不算選取
        return h('tr', {class: picked ? 'picked' : '', dataset: {box: k}, title: b ? '左鍵：選取（sandbox 畫出來、拖四邊改大小），再點取消，可多選' : '',
            onclick: (e) => {if (!e.target.closest('input')) toggleBoxSel(k);}},
            h('td', {class: 'k'}, on, ' ', name, zw),
            h('td', null, lb('x'), n('x'), lb('y'), n('y'), '  ', lb('w'), n('w'), lb('h'), n('h')));
    };
    const d = draftOf(id), t = d ? d.thumb : pf.thumb;
    const cw = usageWarn(pf);
    const warn = (acts.some(([a]) => !S.refs.local[a]) || noZone(pf) || cw) && h('span', {class: 'warn', title: '有動作 id 不在 local.json、有右鍵動作／名字卻沒有 zone，或用途（usage）缺東西'}, ' ⚠');
    return [
        ...foldSec('right.props', ['屬性', warn], () => [
            h('table', {class: 'props'},
                row(kd('名字', '遊戲裡顯示的名字；有寫＝右鍵多一個「觀察」。要能互動得靠用途（usage）有互動能力'), h('input', {size: 16, value: pf.lab ?? '', dataset: {k: 'lab'}, placeholder: '有寫＝遊戲裡可 hover、右鍵觀察',
                    onchange: (e) => setPf1({lab: e.target.value.trim() || undefined})})),
                row(kd('說明', '觀察面板上顯示的說明文字'), h('textarea', {rows: 2, cols: 24, dataset: {k: 'des'}, placeholder: '觀察面板顯示的說明',
                    onchange: (e) => setPf1({des: e.target.value.trim() || undefined})}, pf.des ?? '')),
                row(kd('類別', 'kind，自由英數字；NPC 作息的 do 照它找要用的物件（如 forge、chair）'), h('input', {size: 12, value: pf.kind ?? '', dataset: {k: 'kind'}, list: 'pfKinds', placeholder: '如 forge／chair（作息 do 找要用的物件）',
                    onchange: (e) => {
                        const v = e.target.value.trim();
                        if (v && !PREFAB_ID.test(v)) {showWarn('類別只能用英數字、_、-'); return renderRight();}
                        setPf1({kind: v || undefined});
                    }}),
                    h('datalist', {id: 'pfKinds'}, [...new Set(Object.values(S.prefabs).map(p => p.kind).filter(Boolean))].sort().map(k => h('option', {value: k})))),
                row(kd('用途', 'usage：決定物件的能力（usage.json 的 key），遊戲照它掛元件（砍、摘、門、床…），下面會列這個 usage 的參數；deco＝純裝飾'), usageSel(pf, setPf1), cw && h('span', {class: 'warn', dataset: {k: 'usageWarn'}, title: cw}, ' ⚠')),
                ...paramRows(pf, setPf1, row),
                row(kd('存狀態', '狀態（look）要不要跟著存檔；沒勾＝每次進地圖都回到預設狀態'), h('label', {title: '沒勾＝寫 saveLook:false：狀態不存檔，進地圖一律是預設狀態（物件 class 有寫 saveLook 就照 class）'},
                    h('input', {type: 'checkbox', checked: pf.saveLook !== false, dataset: {k: 'saveLook'}, onchange: (e) => setPf1({saveLook: e.target.checked ? undefined : false})}),
                    ' 跟著存檔')),
                row(kd('weight', WEIGHT_DES), h('input', {type: 'number', step: 1, min: -1, class: 'n', value: pf.weight ?? '', dataset: {k: 'weight'}, placeholder: '1000',
                    title: WEIGHT_DES,
                    onchange: (e) => setPf1({weight: e.target.value === '' ? undefined : Math.max(-1, Math.round(+e.target.value))})}),
                    ptsBlocked(pf) && h('span', {class: 'warn', title: '互動點在 grid 裡，weight 卻 ≥ 1000 或 −1：那格永遠算有人／是牆，NPC 坐不上去（椅子用 10）'}, ' ⚠')),
                row(kd('擋視線', 'grid 佔的格子會擋視線／攻擊'), h('label', {title: '勾＝寫 isBlock:true：grid 佔的格子擋視線／攻擊（沒 grid 不擋）；Tiled 物件屬性 isBlock 優先'},
                    h('input', {type: 'checkbox', checked: !!pf.isBlock, dataset: {k: 'isBlock'}, onchange: (e) => setPf1({isBlock: e.target.checked || undefined})}),
                    ' isBlock')),
                row(kd('預設狀態', '一開始（還沒存檔時）的 look；有寫 look 的零件只在那個狀態出現'), lookSelect(id, pf.look, (v) => setPf1({look: v}), '（沒有）')),
                row(kd('左鍵動作', '滑鼠移上去的游標＋左鍵做哪個動作；沒設定＝照 usage.json 的 defAct，再沒有照遊戲預設順序（ORDER）；選的動作當下不能用時也照順序挑；none＝只走過去'), defSel,
                    badDefAct(pf) && h('span', {class: 'warn', dataset: {k: 'defActWarn'}, title: `這個 prefab 沒有「${pf.defAct}」動作：遊戲當成沒設定，照預設順序`}, ' ⚠')),
                row(kd('hover', '滑鼠移上去／技能瞄準時的樣子：只有外框，或外框＋半透明填色'), hoverSel(pf, setPf1)),
                row(kd('外框', '手繪的 hover 外框多邊形；沒有＝照 png／zone 方框描'), h('button', {dataset: {k: 'hoverPoly'}, title: '手繪 hover 時的外框多邊形（相對錨點）：有＝遊戲照多邊形畫框線（＋填色），不照 png 描；觸發範圍還是 zone',
                    onclick: () => editHoverPoly(id)}, '編輯外框…'),
                    pf.hoverPoly ? [h('span', {class: 'dim', dataset: {k: 'hoverPolyN'}}, ` 多邊形 ${pf.hoverPoly.length} 點 `),
                        h('button', {dataset: {k: 'hoverPolyClear'}, title: '拿掉多邊形（回到照 png／zone 方框描）', onclick: () => setPf1({hoverPoly: undefined})}, '✕')]
                        : h('span', {class: 'dim'}, ' 沒有（照 png／zone 方框描）')),
                row(kd('錨點', '物件的位置點，零件／方塊／互動點都相對它；按鈕打開後可以拖準星搬'), h('button', {class: anchorEditing() ? 'on' : '', dataset: {k: 'anchorEdit'},
                    title: '開著時拖 sandbox 的橘色準星＝搬錨點（畫面上的內容不動：零件／占地方塊／互動點反向挪），Shift 吸 16px、方向鍵 1px（Shift 32）；進草稿，儲存時所有場景的實例位置一起補。再按一次或 Esc 關',
                    onclick: () => setAnchorEdit(!anchorEditing())}, '✥ 編輯錨點'),
                    (d?.ad.x || d?.ad.y) ? h('span', {class: 'dim', dataset: {k: 'anchorAd'}}, ` 草稿搬了 (${d.ad.x}, ${d.ad.y})`) : null)),
            h('div', {class: 'row2 sechead'}, h('span', {class: 'sec grow'}, '右鍵動作', h('span', {class: 'dim'}, '（動作 id → 切到的狀態；選單文字＝local.json 的 id）')),
                h('button', {dataset: {k: 'addAct'}, onclick: () => addOp(acts, setActs, 'turn_on')}, '＋ 動作'),
                acts.some(([a]) => !S.refs.local[a]) && h('button', {onclick: () => SH.gotoTab('local')}, '↗ 文字分頁')),
            h('table', {class: 'props'}, acts.map(actRow)),
            h('div', {class: 'row2 sechead'}, h('span', {class: 'sec grow'}, 'api', h('span', {class: 'dim'}, '（只有功能、不出選單：程式 op(id) 切到的狀態，如 NPC 開爐）')),
                h('button', {dataset: {k: 'addApi'}, onclick: () => addOp(api, setApi, 'api')}, '＋ api')),
            h('table', {class: 'props'}, api.map(apiRow)),
            h('div', {class: 'sec'}, '占地方塊', h('span', {class: 'dim'}, '（相對錨點的左上角＋寬高；沒勾＝沒有；Tiled 物件有寫量邊的 gl/zt… 就蓋掉）')),
            h('table', {class: 'props'}, BOXES.map(boxRow)),
            h('div', {class: 'row2 sechead'}, h('span', {class: 'sec grow'}, '互動點', h('span', {class: 'dim'}, '（pts，相對錨點：NPC 走到其中一點＝到了，椅子的座位；沒有＝旁邊能站的格子）'),
                ptsBlocked(pf) && h('span', {class: 'warn', title: '互動點在 grid 裡，weight 卻 ≥ 1000 或 −1：NPC 坐不上去'}, ' ⚠')),
                h('button', {dataset: {k: 'addPt'}, title: '加一點（錨點那格的中心），加完自動選取、可在 sandbox 拖',
                    onclick: () => {const n = (pf.pts ?? []).length; setPf1({pts: [...(pf.pts ?? []), {x: 0, y: 0}]}); editSel(s => {s.pts = [...s.pts, n];});}}, '＋ 點')),
            h('table', {class: 'props'}, (pf.pts ?? []).map((q, i) => {
                const n = (f) => h('input', {type: 'number', step: 1, class: 'n', value: q[f], dataset: {k: `pt${i}.${f}`},
                    onchange: (e) => e.target.value !== '' && setPt(id, i, {...q, [f]: Math.round(+e.target.value)})});
                return h('tr', {class: pselOf().pts?.includes(i) ? 'picked' : '', dataset: {pt: i}, title: '左鍵：選取（sandbox 畫橘圈、可拖，Shift 吸格子中心），再點取消，可多選',
                    onclick: (e) => {if (!e.target.closest('input, button')) togglePtSel(i);}},
                    h('td', {class: 'k'}, `#${i + 1}`), h('td', null, n('x'), n('y'), ' ',
                        h('button', {title: '拿掉這一點', onclick: () => {
                            const pts = (pf.pts ?? []).filter((_, j) => j !== i);
                            if (S.psel) S.psel.pts = (S.psel.pts ?? []).filter(j => j !== i).map(j => (j > i ? j - 1 : j));
                            setPf1({pts: pts.length ? pts : undefined});
                        }}, '✕')));
            })),
            h('div', {class: 'dim'}, t ? `縮圖外框 ${t.x},${t.y} ${t.w}×${t.h}（照預設狀態的 png 自動算）` : '縮圖外框：照預設狀態的 png 自動算'),
        ]),
    ];
}

// 零件自己的粒子（{def}）已不支援：遊戲不畫，列 ⚠、表單只能換成 particle.json 的 id
const isParticle = (p) => !!(p.particle || p.def);
const oldDef = (p) => !!p.def && !p.particle;
const partName = (p) => (p.img ? propName(p) : oldDef(p) ? '⚠ 零件自己的粒子（已不支援）' : p.particle ?? `光源 r${p.light?.r ?? ''}`);

// 用到這個粒子 id 的地方（prefab 照草稿、能力／道具／特效）：['prefab forge', …]，同一筆用幾次列幾次
function particleUsers(pid)
{
    const out = [];
    const walk = (v, who) => {
        if (Array.isArray(v)) return v.forEach(x => walk(x, who));
        if (!v || typeof v !== 'object') return;
        for (const [k, x] of Object.entries(v)) {if ((k === 'particle' || k === 'tickParticle') && x === pid) out.push(who); else walk(x, who);}
    };
    const pfs = S.draft && !isSyn(S.draft.id) ? {...S.prefabs, [S.draft.id]: S.draft.pf} : S.prefabs, iid = draftItem(S.draft);
    const items = iid ? {...S.refs.items, [iid]: {...S.refs.items[iid], equip: itemEquip(iid)}} : S.refs.items;
    for (const [tab, data] of [['prefab', pfs], ['能力', S.refs.abilities], ['道具', items], ['特效', S.refs.fx]])
        for (const [o, v] of Object.entries(data ?? {})) walk(v, `${tab} ${o}`);
    return out;
}
const partIcon = (p) => (p.img ? imgEl(p.img, 20) : isParticle(p) ? h('span', null, '🔥') : h('span', {title: `光色 ${p.light?.color ?? '#ffcc88'}`}, '💡'));

// 零件清單：一列一個，點一下在下面展開表單（一次一個）；不屬於這個實例目前狀態的標灰
function partsPanel(o)
{
    const id = o.prefab, pf = pfOf(id) ?? {}, parts = pf.parts ?? [], look = o.look ?? pf.look;
    const btn = (t, title, fn) => h('button', {title, onclick: (e) => {e.stopPropagation(); fn();}}, t);
    const add = (k, kind, t) => h('button', {dataset: {k}, onclick: () => addPart(id, kind)}, t);
    return foldSec('right.parts', `${o.item ? '手上零件' : '零件'}（${parts.length}）`, () => [
        ...parts.flatMap((p, i) => [
            h('div', {class: `part${(p.look && p.look !== look) || p.off ? ' off' : ''}${pselOf().parts.includes(i) && !p.off ? ' picked' : ''}`, dataset: {part: i},
                title: `左鍵：選取（sandbox 外框、拖曳、方向鍵、Del），再點取消，可多選；右鍵：展開／收起表單${p.particle || p.light ? '、複製' : ''}`,
                onclick: () => togglePartSel(i), oncontextmenu: (e) => {
                    const toggle = () => openPart(i === S.part ? null : i);
                    if (p.particle || p.light) menu(e, [[i === S.part ? '收起表單' : '展開表單', toggle], ['複製', () => dupPart(id, i)]]);
                    else {e.preventDefault(); toggle();}
                }},
                h('input', {type: 'checkbox', checked: !p.off, dataset: {k: `part${i}.on`}, title: '作用：沒勾＝停用（off，遊戲跟 sandbox 都不建，資料留著）',
                    onclick: (e) => e.stopPropagation(), onchange: (e) => setPartOn(id, i, e.target.checked)}),
                partIcon(p), h('span', {class: 'id'}, partName(p)), p.look && h('span', {class: 'lab'}, p.look),
                p.blanket && p.img && hasBed(pf) && h('span', {dataset: {k: `part${i}.blanket`}, title: '被子：睡覺的人插在這片正下方'}, '🛏'),
                p.blanket && p.img && hasBed(pf) && blanketLow(pf, i) && h('span', {class: 'warn', title: '被子在最底下：睡的人會被所有零件蓋住'}, '⚠'),
                h('span', {class: 'grow'}),
                btn('↑', '往前（同深度時畫在下面）', () => movePart(id, i, -1)), btn('↓', '往後', () => movePart(id, i, 1)), btn('✕', '拿掉這個零件', () => delPart(id, i))),
            i === S.part && h('div', {class: 'partform'},
                !oldDef(p) && h('div', {class: 'row2'}, h('button', {dataset: {k: 'toScene'}, title: '從 prefab 拿掉，變成場景的擺設／發射點／光源（位置不動；狀態／特效不帶過去；立刻寫檔）',
                    onclick: () => partsToScene(o.key, [i])}, '移到場景')),
                ...partRows(id, i, p)),
        ]),
    ], [!o.item && add('addPng', 'png', '＋png'), add('addParticle', 'particle', '＋粒子'), add('addLight', 'light', '＋光源')].filter(Boolean));
}

// 道具手上的零件（@<道具>＝equip.parts）：粒子不出深度、狀態，多一個 under；光源不出狀態
function partRows(id, i, p)
{
    const lite = isSyn(id);
    const set = (patch) => setPart(id, i, patch);
    const row = (k, ...v) => h('tr', null, h('td', {class: 'k'}, k), h('td', null, ...v));
    const n = (k, step, ph, src = p) => h('input', {type: 'number', step, value: src[k] ?? '', placeholder: ph, class: 'n', dataset: {k},
        onchange: (e) => set({[k]: e.target.value === '' ? undefined : +e.target.value})});
    const pos = row('位置', n('x', 1, '0'), ' ', n('y', 1, '0'));
    const look = row('狀態', lookSelect(id, p.look, (v) => set({look: v})));
    if (p.img) return [
        h('div', {class: 'row2'}, imgEl(p.img, 48), h('span', {class: 'dim', style: 'word-break: break-all'}, p.img),
            h('button', {onclick: async () => {const v = await askImg(p.img); if (v) set({img: v, pct: isFile(v) ? p.pct : undefined});}}, '換圖…'),
            canCut(p) && h('button', {dataset: {k: 'cut'}, title: '改圖框、手繪切成圈內／圈外兩個零件（PNG 立刻寫進 textures/，零件改在草稿）', onclick: () => cutPart(id, i)}, '編輯圖片…')),
        h('table', {class: 'props'},
            pos,
            ...sizeRows(p, row, set, `${id}#${i}`),
            row('翻轉', h('input', {type: 'checkbox', checked: !!p.flip, dataset: {k: 'flip'}, onchange: (e) => set({flip: e.target.checked || undefined})})),
            row('外框', h('input', {type: 'checkbox', checked: !!p.outline, dataset: {k: 'outline'}, onchange: (e) => set({outline: e.target.checked || undefined})}),
                h('span', {class: 'dim'}, ' hover／瞄準時描這片（都沒勾＝全部 png 一起描）')),
            !lite && hasBed(pfOf(id)) && row('被子', h('input', {type: 'checkbox', checked: !!p.blanket, dataset: {k: 'blanket'}, onchange: (e) => setBlanket(id, i, e.target.checked)}),
                h('span', {class: 'dim'}, ' 睡覺的人插在這片正下方（排在它後面的零件蓋得到人；只能一片）')),
            row('角度', n('angle', 1, '0')),
            row('錨點', n('ox', 0.05, '0.5'), ' ', n('oy', 0.05, '1')),
            row('深度', n('depth', 1, '0'), h('span', {class: 'dim'}, ' prefab 裡的前後（大的在前）')),
            look,
            row('特效', fxSelect(p.fx, (v) => set({fx: v})))),
    ];
    if (isParticle(p))
    {
        const pid = p.particle, def = pDef(pid), k = `${id}#${i}`;
        const idSel = h('select', {dataset: {k: 'particle'}, onchange: () => changePartParticle(id, i, idSel.value)}, [NEW_PARTICLE, ...particleIds()].map(v => h('option', {value: v}, v)));
        if (pid && !def) idSel.append(h('option', {value: pid}, `⚠ ${pid}`));
        if (oldDef(p)) idSel.append(h('option', {value: ''}, '⚠ 零件自己的（選一個 id）'));
        idSel.value = pid ?? '';
        if (oldDef(p)) return [h('div', {class: 'warn', dataset: {k: 'oldDef'}}, '零件自己的粒子已不支援（遊戲不畫）：選一個 particle.json 的 id，或 [新增] 一筆'),
            h('table', {class: 'props'}, row('粒子', idSel), pos, look)];
        if (PQ.key !== k) {PQ.key = k; PQ.drafts = {};}
        PQ.of = [id, i];
        PQ.data = {[k]: def};
        const users = particleUsers(pid), dirty = S.draft?.id === id && pid in S.draft.ps;
        return [
            h('table', {class: 'props'},
                row('粒子', idSel, ' ', S.refs.particles[pid] && h('button', {title: '到粒子分頁（草稿裡改的要先存 prefab）', onclick: () => SH.gotoTab('particle', [pid])}, '↗'),
                    h('span', {class: 'dim'}, ' x '), n('x', 1, '0'), h('span', {class: 'dim'}, ' y '), n('y', 1, '0')),
                !lite && row('深度', Object.assign(n('depth', 1, '0'), {disabled: !def?.local}),
                    h('span', {class: 'dim', dataset: {k: 'depthNote'}}, def?.local ? ' 跟 png 一起排（大的在前），下面的「深度」不管'
                        : ' 勾 local 才能排進零件；沒勾＝整個在 prefab 前面（下面「深度」選目標底下＝後面）')),
                lite && row('後面', h('input', {type: 'checkbox', checked: !!p.under, dataset: {k: 'under'}, onchange: (e) => set({under: e.target.checked || undefined})}),
                    h('span', {class: 'dim'}, def?.local ? ' 畫在道具後面' : ' 畫在手（整個手腕節點）後面')),
                !lite && look),
            ...foldSec('right.partParticle',
                h('span', {dataset: {k: 'defState'}}, `粒子內容：${pid}`,
                    !S.refs.particles[pid] ? h('span', {class: 'dim'}, '（新的，存 prefab 時寫進 particle.json）') : dirty ? h('span', {class: 'warn'}, ' ●') : null,
                    users.length > 1 && h('span', {class: 'warn', dataset: {k: 'shared'}, title: `改了這些地方一起變：\n${users.join('\n')}`}, ` 共用 ${users.length} 處`)),
                () => [!def ? h('div', {class: 'warn'}, `particle.json 沒有 ${pid}`) : h('div', {class: 'pform'}, PP.body(k, def))],
                def && [h('button', {dataset: {k: 'forkParticle'}, title: '把目前的內容複製成新的粒子 id，這個零件改用它（不影響共用的地方）', onclick: (e) => {e.stopPropagation(); forkPartParticle(id, i);}}, '另存新 id…'), PPF.modeBtn()]),
        ];
    }
    const l = p.light ?? {}, point = !(l.arc > 0 && l.arc < 360);
    return [
        h('table', {class: 'props'},
            pos,
            row('半徑', n('r', 10, '120', l)),
            row('光錐', n('arc', 5, '點光源', l), '°'),
            row('方向', Object.assign(n('dir', 15, '0', l), {disabled: point}), '°'),
            row('柔和', Object.assign(n('soft', 0.05, '0.2', l), {disabled: point})),
            row('顏色', h('input', {type: 'color', value: l.color ?? '#ffcc88', dataset: {k: 'color'}, onchange: (e) => set({color: e.target.value})})),
            row('強度', n('i', 0.1, '1', l)),
            ...flickerRows(row, l.flicker, set),
            !lite && look),
        h('div', {class: 'hint dim'}, '選取時 sandbox 畫範圍＋藍色把手：拖把手改半徑（聚光燈：中線末端的把手連方向一起改、弧兩端的把手改光錐；Shift 吸 16px／15°）'),
    ];
}

// ---------- 改名／複製 prefab ----------
// 改名連帶改所有場景的實例（地圖／template／道具的引用在之後的步驟補）
async function renamePrefab(from, to)
{
    if (S.draft?.id === from && !await leaveDraft()) return;
    to ??= await askName(`改名 prefab ${from}`, from);
    if (to === null || to === from) return;
    const err = prefabIdError(to);
    if (err) return showWarn(err);
    // item.json 的 bb.prefab 指到它的一起改（有才讀寫 item.json）
    const withItems = itemPrefabUses(from).length > 0;
    await commit((scenes, pf, items) => {
        if (!(from in pf)) throw new Error(`prefab.json 沒有 ${from}`);
        ST.renameKey(pf, from, to);
        for (const sc of Object.values(scenes)) for (const o of sc.prefabs ?? []) if (o.prefab === from) o.prefab = to;
        for (const it of Object.values(items ?? {})) if (it?.bb?.prefab === from) it.bb.prefab = to;
    }, undefined, undefined, withItems ? [...PREFAB_FILES, ST.ITEM] : PREFAB_FILES);
    if (!S.prefabs[to]) return;
    // 地圖／template／縮圖／tsj 跟著改（不進 undo）
    try
    {
        const done = await TL.renamePrefab(S.root, from, to);
        for (const rel of done.filter(r => r.startsWith('maps/'))) SH.notifySaved(rel);
        await updateTextures();
        if (done.length) status(`連帶改了：${done.join('、')}`);
    }
    catch (e) {showWarn(`地圖／template 沒改完：${e.message}`);}
}

async function dupPrefab(from, to)
{
    if (to === undefined)
    {
        let n = `${from}-copy`;
        for (let i = 2; n in S.prefabs; i++) n = `${from}-copy${i}`;
        to = await askName(`複製 prefab ${from}`, n);
    }
    if (to === null) return;
    const err = prefabIdError(to);
    if (err) return showWarn(err);
    await commit((scenes, pf) => {
        if (!(from in pf)) throw new Error(`prefab.json 沒有 ${from}`);
        pf[to] = structuredClone(pf[from]);
    }, undefined, undefined, PREFAB_FILES);
    if (!S.prefabs[to]) return;
    try {await TL.syncPrefab(S.root, to, S.prefabs[to]); await updateTextures();}
    catch (e) {showWarn(`Tiled 的縮圖／template 沒產生：${e.message}`);}
}

// ---------- 組成 prefab：場景裡挑擺設／粒子／光源 → prefab.json 一筆＋原地換成一個實例 ----------
// 錨點＝第一個勾的擺設（沒有就第一個勾的東西）；跟著角色／擺設的粒子／光源先換成絕對位置；
// 發射點有自己那份（def ✎）的寫進 particle.json：另存新 id（預設 <prefab>-<原 id>）或覆寫原 id；最後收尾（烤圖、縮圖外框）
// opt（測試用）＝{keys, id, particles?: {發射點 key: {mode: 'new'|'over', id?}}}，沒給的 ✎ 照預設另存新 id
async function composePrefab(start, opt)
{
    if (S.sel === null) return showWarn('還沒有場景');
    const sc = scene();
    const all = [...props().map(o => ['props', o, `擺設 ${o.key}　${propName(o)}`]), ...emitters().map(o => ['particles', o, `粒子 ${o.key}　${o.id}${o.def ? ' ✎' : ''}`]),
                 ...lights().map(o => ['lights', o, `光源 ${o.key}`])];
    if (!all.length) return showWarn('場景裡沒有擺設／粒子／光源可以組');
    const own = emitters().filter(o => o.def);
    const defPid = (pfId, o) => freePid(`${pfId}-${o.id}`);
    let pick, id, pmode = {};
    if (opt) ({keys: pick, id, particles: pmode = {}} = opt);
    else
    {
        let n = 'prefab';
        for (let i = 2; n in S.prefabs; i++) n = `prefab${i}`;
        const idInp = h('input', {size: 20, value: n});
        const checks = all.map(([, o, t]) => h('label', {style: 'display:block'}, h('input', {type: 'checkbox', value: o.key, checked: o.key === start || o.follow === start}), ' ', t));
        // ✎ 的發射點：每個一列，另存新 id（跟著 prefab id 改預設，手改過就不動）／覆寫原 id
        const rows = own.map(o => {
            const inp = h('input', {size: 20, value: defPid(n, o), dataset: {k: `pid.${o.key}`}});
            const users = particleUsers(o.id).length;
            const sel = h('select', {dataset: {k: `pmode.${o.key}`}, onchange: () => {inp.disabled = sel.value === 'over';}},
                h('option', {value: 'new'}, '另存新 id'), h('option', {value: 'over'}, `覆寫 ${o.id}${users ? `（共用 ${users} 處）` : ''}`));
            return {o, inp, sel, el: h('div', {class: 'row2'}, `${o.key}（${o.id} ✎）`, sel, inp)};
        });
        let last = n;
        idInp.oninput = () => {
            const v = idInp.value.trim();
            for (const r of rows) if (r.inp.value === defPid(last, r.o)) r.inp.value = defPid(v, r.o);
            last = v;
        };
        const p = ask('組成 prefab', [
            h('label', null, 'id ', idInp, h('span', {class: 'dim'}, '　英數字、_、-')),
            h('div', {class: 'dim', style: 'margin-top:6px'}, '要組進去的東西（錨點＝第一個勾的擺設；✎＝自己改過的粒子，要存進 particle.json）'),
            h('div', {class: 'treebox', style: 'height:auto; max-height:260px; padding:4px'}, checks),
            rows.length ? h('div', {class: 'dim', style: 'margin-top:6px'}, '✎ 的粒子（有勾到才用）：') : null,
            ...rows.map(r => r.el),
        ], [['ok', '組成'], ['cancel', '取消']]);
        idInp.select();
        if (await p !== 'ok') return;
        id = idInp.value.trim();
        pick = checks.map(l => l.querySelector('input')).filter(c => c.checked).map(c => c.value);
        pmode = Object.fromEntries(rows.map(r => [r.o.key, {mode: r.sel.value, id: r.inp.value.trim()}]));
    }
    const err = prefabIdError(id);
    if (err) return showWarn(err);
    const chosen = all.filter(([, o]) => pick.includes(o.key));
    if (!chosen.length) return showWarn('至少勾一個');
    // ✎ 的發射點 → particle.json 的 id（另存的不能撞名、彼此也不能重複）
    const writes = {}, pidOf = {};
    for (const [k, o] of chosen)
    {
        if (k !== 'particles' || !o.def) continue;
        const m = pmode[o.key] ?? {mode: 'new'};
        const pid = m.mode === 'over' ? o.id : (m.id || defPid(id, o));
        if (m.mode !== 'over')
        {
            const perr = particleIdError(pid) ?? (pid in writes ? `粒子 id「${pid}」重複了` : null);
            if (perr) return showWarn(perr);
        }
        writes[pid] = structuredClone(o.def);
        pidOf[o.key] = pid;
    }
    const first = chosen.find(([k]) => k === 'props') ?? chosen[0];
    const anchor = absPos(sc, first[1]);
    const name = S.sel, key = instKey();
    const parts = toParts(sc, chosen, anchor.x, anchor.y, pidOf);
    const pw = Object.entries(writes);
    await commit((scenes, pf, particles) => {
        if (id in pf) throw new Error(`已經有 prefab「${id}」`);
        for (const [pid, def] of pw) particles[pid] = def;
        const s = scenes[name];
        if (!s) throw new Error(`找不到場景「${name}」`);
        pf[id] = {parts};
        dropFromScene(s, new Set(pick));
        (s.prefabs ??= []).push({key, prefab: id, x: anchor.x, y: anchor.y});
    }, undefined, key, pw.length ? [...PREFAB_FILES, ST.PARTICLE] : PREFAB_FILES);
    if (!S.prefabs[id]) return;
    const n0 = S.undo.length;
    try {await finishEdit(id);}
    catch (e) {showWarn(`prefab 收尾失敗：${e.message}`);}
    mergeUndo(n0);
    S.pick = key;
    refresh();
}

// 把 n0 之後多出來的那一步併進前一步（組成＋收尾＝一筆 undo）
function mergeUndo(n0)
{
    if (S.undo.length !== n0 + 1 || n0 < 1) return;
    const b = S.undo.pop(), a = S.undo.at(-1);
    for (const [f, t] of Object.entries(b.files)) a.files[f] = a.files[f] ? {before: a.files[f].before, after: t.after} : t;
}

// 場景裡東西的絕對位置（跟著角色／擺設的換算掉）
const absPos = (sc, o) => {const b = o.follow ? followBase(sc, o.follow) : null; return {x: (b?.x ?? 0) + o.x, y: (b?.y ?? 0) + o.y};};

// chosen＝[[list, 場景的東西]] → 零件（相對 ax, ay）；pidOf＝✎ 發射點 key → 寫進 particle.json 的 id
function toParts(sc, chosen, ax, ay, pidOf)
{
    const syn = {props: [], particles: [], lights: []};
    for (const [k, o] of chosen)
    {
        const {follow, every, ...rest} = o;
        syn[k].push({...rest, ...absPos(sc, o), ...(pidOf[o.key] && {id: pidOf[o.key], def: undefined})});
    }
    return fromSyn(syn, ax, ay);
}

// 從場景拿掉 gone（key 的 Set）；沒拿掉、卻跟著被拿走的擺設的換成絕對位置
function dropFromScene(s, gone)
{
    for (const o of [...(s.particles ?? []), ...(s.lights ?? [])].filter(o => !gone.has(o.key) && gone.has(o.follow)))
    {
        const b = followBase(s, o.follow);
        o.x += b?.x ?? 0;
        o.y += b?.y ?? 0;
        delete o.follow;
    }
    for (const k of KINDS3)
    {
        if (!s[k]) continue;
        s[k] = s[k].filter(o => !gone.has(o.key));
        if (!s[k].length) delete s[k];
    }
}

// ---------- 加到 prefab：擺設／粒子／光源（擺設連跟著它的）加進場景裡某個實例的 prefab，位置換成相對它的錨點（docs/prefab.md） ----------
// 立刻寫 prefab.json＋scenes.json（✎ 的發射點自動另存 <prefab>-<原 id> 進 particle.json），收尾併成一筆 undo；有草稿先問
async function addToPrefab(start, fkey)
{
    if (S.draft && !await leaveDraft()) return;
    const sc = scene(), o = instOf(fkey), id = o?.prefab;
    if (!o) return showWarn(`場景裡沒有 ${fkey}`);
    if (!S.prefabs[id]) return showWarn(`prefab.json 沒有 ${id}`);
    const all = [...props().map(x => ['props', x]), ...emitters().map(x => ['particles', x]), ...lights().map(x => ['lights', x])];
    const chosen = all.filter(([, x]) => x.key === start || (isProp(start) && x.follow === start));
    if (!chosen.length) return showWarn(`場景裡沒有 ${start}`);
    const writes = {}, pidOf = {};
    for (const [, x] of chosen.filter(([k, x]) => k === 'particles' && x.def))
    {
        const base = `${id}-${x.id}`, ids = particleIds();
        let pid = base;
        for (let i = 2; ids.includes(pid) || pid in writes; i++) pid = `${base}-${i}`;
        writes[pid] = structuredClone(x.def);
        pidOf[x.key] = pid;
    }
    const parts = toParts(sc, chosen, o.x, o.y, pidOf);
    const pw = Object.entries(writes), name = S.sel, n0 = S.prefabs[id].parts?.length ?? 0;
    await commit((scenes, pf, particles) => {
        const s = scenes[name], p = pf[id];
        if (!s?.prefabs?.some(x => x.key === fkey)) throw new Error(`場景裡沒有 ${fkey}`);
        if (!p) throw new Error(`prefab.json 沒有 ${id}`);
        for (const [pid, def] of pw) particles[pid] = def;
        dropFromScene(s, new Set(chosen.map(([, x]) => x.key)));
        (p.parts ??= []).push(...parts);
    }, undefined, fkey, pw.length ? [...PREFAB_FILES, ST.PARTICLE] : PREFAB_FILES);
    if ((S.prefabs[id]?.parts?.length ?? 0) !== n0 + parts.length) return;
    const u0 = S.undo.length;
    let warn = '';
    try {warn = await finishEdit(id);}
    catch (e) {showWarn(`prefab 收尾失敗：${e.message}`);}
    mergeUndo(u0);
    S.pick = fkey;
    S.part = null;
    S.psel = {key: fkey, boxes: [], parts: parts.map((_, j) => n0 + j), pts: []};
    if (isFolded('right.parts')) toggleFold('right.parts');
    refresh();
    (warn ? showWarn : status)(`加到 ${fkey}（${id}）：${chosen.map(([, x]) => x.key).join('、')}` + (pw.length ? `；粒子另存成 ${pw.map(([pid]) => pid).join('、')}` : '') + (warn ? `　${warn}` : ''));
}

// 右鍵選單的「加到 prefab ▸」：子選單列場景裡的實例
function addToItems(key, at)
{
    if (!insts().length) return [['加到 prefab（場景裡沒有實例）', null]];
    return [['加到 prefab ▸', () => menu(at, insts().map(o => [`${o.key}　${o.prefab}`, () => addToPrefab(key, o.key)]))]];
}

// ---------- 加到道具：發射點／光源 → 道具的 equip.parts 加一筆（從場景搬走，位置相對道具實例的錨點＝握點，✎ 發射點另存 <道具>-<原 id>）；
//            follow 丟掉；立刻寫 item.json＋scenes.json（＋particle.json）一筆 undo、有草稿先問 ----------
async function addToItem(key, ikey)
{
    if (S.draft && !await leaveDraft()) return;
    const sc = scene(), io = itemInsts().find(x => x.key === ikey), id = io?.item;
    if (!io) return showWarn(`場景裡沒有 ${ikey}`);
    if (!S.refs.items[id]?.equip) return showWarn(`item.json 沒有 ${id} 的 equip`);
    const e = emOf(key), l = !e && lightOf(key);
    if (!e && !l) return showWarn(`${key} 不是發射點或光源`);
    let pid = e?.id, write = null;
    if (e?.def)
    {
        const base = `${id}-${e.id}`, ids = particleIds();
        pid = base;
        for (let i = 2; ids.includes(pid); i++) pid = `${base}-${i}`;
        write = structuredClone(e.def);
    }
    const [raw] = toParts(sc, [[e ? 'particles' : 'lights', e ?? l]], io.x, io.y, e?.def ? {[key]: pid} : {});
    const part = Object.fromEntries(Object.entries(raw).filter(([k]) => ['particle', 'light', 'x', 'y'].includes(k)));
    const name = S.sel, files = [ST.FILE, ST.ITEM, ...(write ? [ST.PARTICLE] : [])];
    await commit((scenes, items, particles) => {
        const s = scenes[name], eq = items[id]?.equip;
        if (!s?.items?.some(o => o.key === ikey)) throw new Error(`場景裡沒有 ${ikey}`);
        if (!eq) throw new Error(`item.json 沒有 ${id} 的 equip`);
        if (!s[e ? 'particles' : 'lights']?.some(o => o.key === key)) throw new Error(`場景裡沒有 ${key}`);
        if (write) particles[pid] = write;
        (eq.parts ??= []).push(part);
        dropFromScene(s, new Set([key]));
    }, undefined, ikey, files);
    status(`加到道具 ${id}：${e ? `粒子 ${pid}${write ? `（${e.id} ✎ 另存）` : ''}` : '光源'}`);
}

// 右鍵選單的「加到道具 ▸」（發射點、光源）：子選單列場景裡的道具實例
function toItemMenu(key, at)
{
    if (!isEm(key) && !isLight(key)) return [];
    if (!itemInsts().length) return [['加到道具（場景裡沒有道具實例）', null]];
    return [['加到道具 ▸', () => menu(at, itemInsts().map(o => [`${o.key}　${o.item}`, () => addToItem(key, o.key)]))]];
}

// ---------- 移到場景：prefab（或道具實例的 equip.parts）的零件搬成場景的擺設／發射點／光源（絕對位置＝實例錨點＋零件 x/y），拿掉它們（docs/prefab.md） ----------
// 場景沒有的 look／off／fx／under／outline 丟掉（狀態列提示）；立刻寫 prefab.json（道具＝item.json）＋scenes.json，收尾併成一筆 undo；有草稿先問；選起新的第一個
async function partsToScene(fkey, idxs)
{
    idxs = [...new Set(idxs)].sort((a, b) => a - b);
    const o0 = instOf(fkey), id = o0?.prefab;
    if (!o0) return showWarn(`場景裡沒有 ${fkey}`);
    const want = idxs.map(i => str(pfOf(id)?.parts?.[i]));
    if (!idxs.length || want.includes(undefined)) return;
    if (S.draft && !await leaveDraft()) return;
    const iid = isSyn(id) ? id.slice(SYN.length) : null, o = instOf(fkey), pf = iid ? (S.refs.items[iid]?.equip && diskPf(id)) : S.prefabs[id];
    if (!o || o.prefab !== id || !pf) return showWarn(`${fkey} 不見了`);
    // 放棄草稿後零件可能不一樣了：不一樣就不搬
    if (idxs.some((i, j) => str(pf.parts?.[i]) !== want[j])) return showWarn(`${id} 的零件變了（草稿放棄了），沒有移`);
    const sc = scene(), taken = new Set(), dropped = [];
    const free = (pre, list) => {let i = 1; while (taken.has(`${pre}${i}`) || (sc?.[list] ?? []).some(x => x.key === `${pre}${i}`)) i++; taken.add(`${pre}${i}`); return `${pre}${i}`;};
    const adds = idxs.filter(i => !oldDef(pf.parts[i])).map(i => {
        const {x, y, look, off, fx, under, outline, img, particle, def, light, ...rest} = pf.parts[i];
        const lost = [look && `狀態 ${look}`, off && '停用', fx && `特效 ${fx}`, under && '後面', outline && '外框'].filter(Boolean);
        if (lost.length) dropped.push(`零件 ${i + 1}：${lost.join('、')}`);
        const pos = {x: o.x + (x ?? 0), y: o.y + (y ?? 0)};
        if (img) return [i, 'props', {key: free('p', 'props'), img, ...pos, ...rest}];
        if (particle) return [i, 'particles', {key: free('e', 'particles'), id: particle, ...pos, ...rest}];
        return [i, 'lights', {key: free('l', 'lights'), ...pos, ...LIGHT, ...light, ...rest}];
    });
    if (!adds.length) return showWarn('零件自己的粒子（已不支援）不能移');
    const name = S.sel, gone = new Set(adds.map(([i]) => i));
    await commit((scenes, pfs) => {
        const s = scenes[name], p = iid ? pfs[iid]?.equip : pfs[id];
        if (!s) throw new Error(`找不到場景「${name}」`);
        if (!p || idxs.some((i, j) => str(p.parts?.[i]) !== want[j])) throw new Error(`${id} 的零件在別處改了，沒有移`);
        p.parts = p.parts.filter((_, i) => !gone.has(i));
        if (!p.parts.length) delete p.parts;
        for (const [, k, x] of adds) (s[k] ??= []).push(x);
    }, undefined, adds[0][2].key, iid ? [ST.FILE, ST.ITEM] : PREFAB_FILES);
    const left = (iid ? diskPf(id) : S.prefabs[id])?.parts;
    if ((left?.length ?? 0) === pf.parts.length) return;
    const u0 = S.undo.length;
    let warn = '';
    if (!iid)
    {
        try {warn = await finishEdit(id);}
        catch (e) {showWarn(`prefab 收尾失敗：${e.message}`);}
    }
    mergeUndo(u0);
    S.pick = adds[0][2].key;
    refresh();
    ((dropped.length || warn) ? showWarn : status)(`${id} 的 ${adds.length} 個零件移到場景：${adds.map(([, , x]) => x.key).join('、')}` + (left ? '' : `（${id} 沒有零件了）`) +
           (dropped.length ? `；場景沒有、沒帶過去：${dropped.join('；')}` : '') + (warn ? `　${warn}` : ''));
}

function instPanel(o)
{
    const pf = S.prefabs[o.prefab], a = adOf(o.prefab);
    // 位置＝畫面上的錨點（草稿搬過錨點＝存檔位置＋ad）
    const n = (k) => h('input', {type: 'number', step: 1, value: o[k] + a[k], class: 'n', dataset: {k}, onchange: (e) => e.target.value !== '' && setInst(o.key, {[k]: +e.target.value - a[k]})});
    const row = (k, ...v) => h('tr', null, h('td', {class: 'k'}, k), h('td', null, ...v));
    const idSel = h('select', {dataset: {k: 'prefab'}, onchange: () => setInst(o.key, {prefab: idSel.value, look: undefined})},
        Object.keys(S.prefabs).map(id => h('option', {value: id}, id)));
    if (!pf) idSel.append(h('option', {value: o.prefab}, `⚠ ${o.prefab}`));
    idSel.value = o.prefab;
    const looks = looksOf(pf);
    const look = h('select', {dataset: {k: 'instLook'}, onchange: () => setInst(o.key, {look: look.value || undefined})},
        h('option', {value: ''}, `（預設${pf?.look ? `：${pf.look}` : ''}）`), looks.map(v => h('option', {value: v}, v)));
    if (o.look && !looks.includes(o.look)) look.append(h('option', {value: o.look}, `⚠ ${o.look}`));
    look.value = o.look ?? '';
    // 有草稿＝標題列右邊「● 未存［儲存］［放棄］」（摺著也在）
    const d = draftOf(o.prefab);
    const draft = d && h('span', {class: 'draft', dataset: {k: 'draft'}}, h('span', {class: 'warn'}, '● 未存 '),
        h('button', {dataset: {k: 'saveDraft'}, title: '寫進 prefab.json（Ctrl+S）', onclick: () => saveDraft()}, '儲存'), ' ',
        h('button', {dataset: {k: 'dropDraft'}, title: '丟掉沒存的改動', onclick: () => dropDraft()}, '放棄'));
    const json = pf && h('button', {class: S.pfJson ? 'on' : '', dataset: {k: 'pfJson'}, title: '切換表單／整筆 prefab JSON（改了進草稿）',
        onclick: (e) => {e.stopPropagation(); S.pfJson = !S.pfJson; renderRight();}}, S.pfJson ? '表單' : 'JSON');
    return foldSec('right.inst', [`實例 ${o.key}`, pf ? null : h('span', {class: 'warn'}, `　prefab.json 沒有 ${o.prefab}`)], () => [
        h('div', {class: 'row2'}, pfIcon(o.prefab, 48)),
        h('table', {class: 'props'},
            row('prefab', idSel),
            row('位置', n('x'), ' ', n('y')),
            row('狀態', look)),
        h('div', {class: 'acts'}, h('button', {onclick: () => deleteObj(o.key)}, '刪除實例（Del）')),
    ], h('span', {class: 'draft'}, draft || null, ' ', json || null));
}

// 整筆 prefab JSON（照草稿，不含自動算的 thumb）：失焦沒錯＝整筆換掉進草稿；有錯留原文（換 prefab 丟掉）
function pfJsonPanel(id)
{
    const {thumb, ...pf} = pfOf(id) ?? {};
    const bad = S.pfJsonBad?.id === id ? S.pfJsonBad : null;
    return [
        h('div', {class: 'row2 sechead'}, h('span', {class: 'sec grow'}, `prefab ${id}`, h('span', {class: 'dim'}, '（整筆 JSON，失焦套用到草稿；thumb 儲存時自動算）')),
            bad && h('span', {class: 'warn', title: bad.msg}, '⚠ 有錯還沒套用')),
        JE.jsonEdit({k: 'pfJsonText', text: bad?.text ?? JSON.stringify(pf, null, 2), placeholder: '{ }', maxRows: 200,
            onApply: (v) => {
                S.pfJsonBad = null;
                editPf(id, (next) => {
                    for (const k of Object.keys(next)) delete next[k];
                    Object.assign(next, v, thumb !== undefined && !('thumb' in v) ? {thumb} : {});
                    S.part = null;
                    clearSel();
                });
            },
            onDraft: (text, msg) => {S.pfJsonBad = {id, text, msg}; renderRight();}}),
    ];
}

// 道具實例：換道具、位置（立刻寫 scenes.json）＋手上零件（草稿）
function itemPanel(o)
{
    const it = S.refs.items[o.item];
    const n = (k) => h('input', {type: 'number', step: 1, value: o[k], class: 'n', dataset: {k}, onchange: (e) => e.target.value !== '' && setInst(o.key, {[k]: +e.target.value})});
    const row = (k, ...v) => h('tr', null, h('td', {class: 'k'}, k), h('td', null, ...v));
    const idSel = h('select', {dataset: {k: 'item'}, onchange: () => setInst(o.key, {item: idSel.value})}, handItemIds().map(id => h('option', {value: id}, id)));
    if (!isHandItem(it)) idSel.append(h('option', {value: o.item}, `⚠ ${o.item}`));
    idSel.value = o.item;
    const d = draftOf(o.prefab);
    const draft = d && h('span', {class: 'draft', dataset: {k: 'draft'}}, h('span', {class: 'warn'}, '● 未存 '),
        h('button', {dataset: {k: 'saveDraft'}, title: '寫進 item.json（＋particle.json）（Ctrl+S）', onclick: () => saveDraft()}, '儲存'), ' ',
        h('button', {dataset: {k: 'dropDraft'}, title: '丟掉沒存的改動', onclick: () => dropDraft()}, '放棄'));
    return [
        ...foldSec('right.inst', [`道具 ${o.key}`, isHandItem(it) ? null : h('span', {class: 'warn'}, `　item.json 沒有拿在手上的 ${o.item}`)], () => [
            h('div', {class: 'row2'}, IC.iconEl(it?.icon, 48), h('span', {class: 'dim'}, '錨點＝握點；道具畫直立的 equip.sprite')),
            h('table', {class: 'props'},
                row('道具', idSel),
                row('位置', n('x'), ' ', n('y'))),
            h('div', {class: 'acts'}, h('button', {onclick: () => deleteObj(o.key)}, '刪除實例（Del）')),
        ], draft || null),
        ...(isHandItem(it) ? [partsPanel(o)] : []),
    ];
}

// ---------- 光源 ----------
const lights = () => scene()?.lights ?? [];
const lightOf = (key) => lights().find(l => l.key === key);
const isLight = (key) => /^l\d+$/.test(key ?? '');
const lightKey = () => {let i = 1; while (lightOf(`l${i}`)) i++; return `l${i}`;};
const LIGHT = {r: 120, color: '#ffcc88'};

function addLight(x, y)
{
    if (S.sel === null) {showWarn('還沒有場景'); return Promise.resolve();}
    const key = lightKey();
    return editScene(sc => {(sc.lights ??= []).push({key, x, y, ...LIGHT});}, key);
}

// 擾動（src/core/spotlight.js 的 setFlicker）：☐ 速度 hz／亮度 i、半徑 r（最多掉幾成，0～1）、位置 xy（px）；勾＝寫預設、取消＝拿掉整個 flicker
const FLICKER_DEF = {i: 0.3, r: 0.1, xy: 2, hz: 8};
function flickerRows(row, f, set)
{
    const num = (k, step, lo, hi) => h('input', {type: 'number', step, min: lo, max: hi, value: f?.[k] ?? '', class: 'n', dataset: {k: `flicker.${k}`}, disabled: !f,
        onchange: (e) => {
            const v = +e.target.value;
            if (e.target.value === '' || !(v >= lo)) return renderRight();
            set({flicker: {...f, [k]: hi === undefined ? v : Math.min(hi, v)}});
        }});
    return [
        row('擾動', h('input', {type: 'checkbox', checked: !!f, dataset: {k: 'flicker'}, title: '亮度、半徑、位置不規則地抖（只在畫面上，資料不動），每盞各自隨機',
            onchange: (e) => set({flicker: e.target.checked ? {...FLICKER_DEF} : undefined})}),
            ' 速度 ', num('hz', 1, 0.1, 60), h('span', {class: 'dim'}, ' 次／秒')),
        row('', '亮度 ', num('i', 0.05, 0, 1), ' 半徑 ', num('r', 0.05, 0, 1), ' 位置 ', num('xy', 1, 0), ' px'),
    ];
}

function setLight(key, patch)
{
    return editScene(sc => {
        const l = sc.lights?.find(x => x.key === key);
        if (!l) throw new Error(`場景裡沒有 ${key}`);
        for (const [k, v] of Object.entries(patch)) {if (v === undefined) delete l[k]; else l[k] = v;}
    });
}

// ---------- follow（粒子、光源）：角色＝格子中心、擺設＝錨點 ----------
function followBase(sc, key)
{
    const r = sc?.roles?.find(x => x.key === key);
    if (r) return {x: r.tx * 32 + 16, y: r.ty * 32 + 16};
    const p = sc?.props?.find(x => x.key === key);
    return p ? {x: p.x, y: p.y} : null;
}

// 換跟隨對象：位置換算成相對新對象／絕對，畫面上不動
function refollow(o, to)
{
    const from = followBase(scene(), o.follow), b = followBase(scene(), to);
    const x = (from?.x ?? 0) + o.x, y = (from?.y ?? 0) + o.y;
    return {follow: to || undefined, x: x - (b?.x ?? 0), y: y - (b?.y ?? 0)};
}

const propName = (p) => (p.img.startsWith(FILE) ? p.img.split('/').pop() : p.img);
const followName = (key) => roleOf(key)?.id ?? (propOf(key) && propName(propOf(key))) ?? key;

function followSelect(o, set)
{
    const sel = h('select', {dataset: {k: 'follow'}, onchange: () => set(refollow(o, sel.value))},
        h('option', {value: ''}, '（不跟）'),
        roles().length && h('optgroup', {label: '角色'}, roles().map(r => h('option', {value: r.key}, `${r.key}　${r.id}`))),
        props().length && h('optgroup', {label: '擺設'}, props().map(p => h('option', {value: p.key}, `${p.key}　${propName(p)}`))));
    if (o.follow && !followBase(scene(), o.follow)) sel.append(h('option', {value: o.follow}, `⚠ ${o.follow}`));
    sel.value = o.follow ?? '';
    return sel;
}

function lightPanel(l)
{
    const n = (k, step, ph, disabled = false) => h('input', {type: 'number', step, value: l[k] ?? '', placeholder: ph, class: 'n', dataset: {k}, disabled,
        onchange: (e) => setLight(l.key, {[k]: e.target.value === '' ? undefined : +e.target.value})});
    const row = (k, ...v) => h('tr', null, h('td', {class: 'k'}, k), h('td', null, ...v));
    const point = !(l.arc > 0 && l.arc < 360);
    return [
        h('div', {class: 'sec'}, `光源 ${l.key}`),
        h('table', {class: 'props'},
            row(l.follow ? `位置（相對 ${followName(l.follow)}）` : '位置', n('x', 1), ' ', n('y', 1)),
            row('半徑', n('r', 10, '120')),
            row('光錐', n('arc', 5, '點光源'), '°'),
            row('方向', n('dir', 15, '0', point), '°'),
            row('柔和', n('soft', 0.05, '0.2', point)),
            row('顏色', h('input', {type: 'color', value: l.color ?? '#ffcc88', dataset: {k: 'color'}, onchange: (e) => setLight(l.key, {color: e.target.value})})),
            row('強度', n('i', 0.1, '1')),
            ...flickerRows(row, l.flicker, (patch) => setLight(l.key, patch)),
            row('跟著', followSelect(l, (patch) => setLight(l.key, patch)))),
        h('div', {class: 'hint dim'}, '強度空白＝1（同遊戲 GM.LIGHT；日夜由 shader 處理：天越亮燈越加不上去、白天看不出來）；光錐空白或 ≥360＝點光源，方向 0＝右、順時針，柔和＝錐邊淡出比例（0～1）；跟著角色時寫的是角色朝右的樣子，朝左自動鏡像；'
            + '拖圓點移動、拖虛線上的把手改半徑（聚光燈：中線末端的把手連方向一起改、弧兩端的把手改光錐；Shift 吸 16px／15°）；方向鍵 1px、Shift＋方向鍵一格'),
        h('div', {class: 'acts'}, h('button', {onclick: () => deleteObj(l.key)}, '刪除（Del）')),
    ];
}

function addEmitter(id, x, y)
{
    const key = emKey();
    return editScene(sc => {(sc.particles ??= []).push({key, id, x, y});}, key);
}

function dupEffect(key)
{
    if (!emOf(key) && !lightOf(key)) return Promise.resolve();
    const list = listOf(key), next = isEm(key) ? emKey() : lightKey();
    return editScene(sc => {
        const objects = sc[list], o = objects?.find(x => x.key === key);
        if (!o || objects.some(x => x.key === next)) return false;
        objects.push({...structuredClone(o), key: next});
    }, next);
}

function setEmitter(key, patch)
{
    return editScene(sc => {
        const e = sc.particles?.find(x => x.key === key);
        if (!e) throw new Error(`場景裡沒有 ${key}`);
        for (const [k, v] of Object.entries(patch)) {if (v === undefined) delete e[k]; else e[k] = v;}
    });
}

async function askId(title, ids, cur, top = [])
{
    const sel = h('select', {size: 14, style: 'width: 100%'}, [...top, ...ids].map(id => h('option', {value: id}, id)));
    sel.value = cur ?? ids[0] ?? '';
    sel.ondblclick = () => $('dlgAsk').close('ok');
    const p = ask(title, sel, [['ok', '確定'], ['cancel', '取消']]);
    sel.focus();
    return await p === 'ok' && sel.value ? sel.value : null;
}

// ---------- 發射點自己那份粒子（def）：沒有＝照 particle.json 的 id；表單第一次改或按「複製」才整筆拷進來，之後跟 particle.json 脫鉤 ----------
const defOf = (e) => e?.def ?? S.refs.particles[e?.id];

// 粒子表單（tools/particle/pform.js）的假 doc：data 只放選中那個發射點，commit 完寫回場景（立刻寫檔＋場景 undo）
const PS = {data: {}, open: {}, json: false, drafts: {}, extra: {}, of: null};
function pCommit(fn)
{
    const key = PS.of, e = emOf(key), cur = defOf(e);
    if (!cur) return;
    PS.data[key] = structuredClone(cur);
    fn();
    if (str(PS.data[key]) === str(cur)) return renderRight();
    return setEmitter(key, {def: PS.data[key]});
}
const PFF = createForm({S: PS, render: () => renderRight(), commit: pCommit});
const PF = createPForm({S: PS, F: PFF, set: (id, path, v) => pCommit(() => setAt(PS.data[id], path, v)), commit: pCommit, render: () => renderRight()});

// prefab 粒子零件的表單：改的是那個 particle id 的草稿副本（S.draft.ps），儲存 prefab 才寫 particle.json（共用的地方一起變）
const PQ = {data: {}, open: {}, json: false, drafts: {}, extra: {}, of: null, key: null};
const partPid = (id, i) => pfOf(id)?.parts?.[i]?.particle;
function ppCommit(fn)
{
    const [id, i] = PQ.of ?? [], k = PQ.key, pid = partPid(id, i), cur = pDef(pid);
    if (!cur) return;
    PQ.data[k] = structuredClone(cur);
    fn();
    if (str(PQ.data[k]) === str(cur)) return renderRight();
    return editPf(id, (pf, ps) => {ps[pid] = PQ.data[k];});
}
const PPF = createForm({S: PQ, render: () => renderRight(), commit: ppCommit});
const PP = createPForm({S: PQ, F: PPF, set: (k, path, v) => ppCommit(() => setAt(PQ.data[k], path, v)), commit: ppCommit, render: () => renderRight()});

// 零件換粒子：[新增]＝問新 id、範本放進草稿副本；舊的 {def} 換掉時拿掉
async function changePartParticle(id, i, v, pid)
{
    if (!v) return renderRight();
    if (v === NEW_PARTICLE)
    {
        v = await askParticleId('新粒子 id', freePid(pidBase(id), true), pid);
        if (!v) return renderRight();
        return editPf(id, (pf, ps) => {
            ps[v] = PSC.template();
            pf.parts[i].particle = v;
            delete pf.parts[i].def;
        });
    }
    await setPart(id, i, {particle: v, def: undefined});
}

// 另存新 id：目前內容（含草稿改的）複製成新 id，這個零件改用它；預設 <prefab>-<原 id>
async function forkPartParticle(id, i, nid)
{
    const pid = partPid(id, i), cur = pDef(pid);
    if (!cur) return;
    nid = await askParticleId(`另存 ${pid} 成新 id`, freePid(`${pidBase(id)}-${pid}`), nid);
    if (!nid) return renderRight();
    return editPf(id, (pf, ps) => {
        ps[nid] = structuredClone(cur);
        pf.parts[i].particle = nid;
    });
}

// 換粒子＝丟掉自己那份；自己那份改過（跟來源不一樣）先問
async function changeEmitterId(e, id)
{
    if (id === e.id && !e.def) return;
    if (e.def && str(e.def) !== str(S.refs.particles[e.id]))
    {
        const ok = await ask('換粒子', `${e.key} 有自己改過的粒子內容，換成 ${id} 會丟掉，確定？`, [['ok', '換'], ['cancel', '取消']]) === 'ok';
        if (!ok) return renderRight();
    }
    await setEmitter(e.key, {id, def: undefined});
}

function emPanel(e)
{
    const idSel = h('select', {dataset: {k: 'id'}, onchange: () => changeEmitterId(e, idSel.value)}, Object.keys(S.refs.particles).map(id => h('option', {value: id}, id)));
    if (!S.refs.particles[e.id]) idSel.append(h('option', {value: e.id}, `⚠ ${e.id}`));
    idSel.value = e.id;
    const fol = followSelect(e, (patch) => setEmitter(e.key, patch));
    const n = (k, step, ph) => h('input', {type: 'number', step, value: e[k] ?? '', placeholder: ph, class: 'n', dataset: {k},
        onchange: (ev) => setEmitter(e.key, {[k]: ev.target.value === '' ? undefined : +ev.target.value})});
    const def = defOf(e), base = S.refs.particles[e.id];
    if (PS.of !== e.key) {PS.of = e.key; PS.drafts = {};}
    PS.data = {[e.key]: def};
    const row = (k, ...v) => h('tr', null, h('td', {class: 'k'}, k), h('td', null, ...v));
    return [
        h('div', {class: 'sec'}, `粒子 ${e.key}`),
        h('table', {class: 'props'},
            row('粒子', idSel),
            row(e.follow ? `位置（相對 ${followName(e.follow)}）` : '位置', n('x', 1), ' ', n('y', 1)),
            row('跟著', fol),
            def?.mode === 'burst' && row('每幾 ms 噴', n('every', 100, '1000'))),
        h('div', {class: 'hint dim'}, '畫面上的橘色菱形＝發射點：拖曳移動、Shift 吸 16px；方向鍵 1px、Shift＋方向鍵一格；emitZone 綠框／deathZone 紅虛線：點框選取、拖本體或白色把手（Shift 吸 4px）'),
        h('div', {class: 'acts'}, h('button', {onclick: () => deleteObj(e.key)}, '刪除（Del）')),
        h('div', {class: 'sec'}, '粒子內容',
            h('span', {class: 'dim', dataset: {k: 'defState'}}, e.def ? `　自訂（從 ${e.id} 複製，只存在這個發射點）` : def ? '　用 particle.json（改了就複製一份到這個發射點）' : '')),
        !def ? h('div', {class: 'warn'}, `particle.json 沒有 ${e.id}`) : h('div', null,
            h('div', {class: 'row2'},
                !e.def && h('button', {dataset: {k: 'copyDef'}, title: '把 particle.json 這筆整筆複製到這個發射點，之後跟 particle.json 脫鉤', onclick: () => setEmitter(e.key, {def: structuredClone(base)})}, '複製'),
                e.def && h('button', {dataset: {k: 'dropDef'}, title: '丟掉這個發射點自己那份，回到用 particle.json 的 ' + e.id, onclick: () => setEmitter(e.key, {def: undefined})}, '丟掉自訂'),
                h('span', {class: 'grow'}), PFF.modeBtn()),
            h('div', {class: 'pform'}, PF.body(e.key, def))),
    ];
}

// 技能、武器打出來的狀態（中毒、凍結…）：sandbox 有變就回報，只重畫這一區
function effRows(key)
{
    const list = S.effs[key] ?? [];
    if (!list.length) return [h('div', {class: 'dim'}, '（沒有）')];
    return list.map(e => h('div', {class: 'row2', dataset: {eff: e.id}},
        e.icon && IC.iconEl(e.icon, 28), h('span', null, S.refs.local[e.id]?.lab ?? e.id), e.n > 1 && h('b', null, `×${e.n}`),
        h('span', {class: 'grow'}), h('span', {class: 'dim'}, e.remaining > 0 ? `剩 ${e.remaining} 回合` : '下回合解除')));
}

const effPanel = (r) => h('div', null,
    h('div', {class: 'sec'}, '目前狀態', h('span', {class: 'dim'}, '（打出來的，不存檔；「⏭ 下一回合」倒數）')),
    h('div', {id: 'effs'}, effRows(r.key)));

// 角色身上的狀態特效（fx.json），存在角色的 fx 陣列；tick 是表演
function fxPanel(r)
{
    const ids = Object.keys(S.refs.fx).filter(id => !(r.fx ?? []).includes(id));
    const add = h('select', {dataset: {k: 'fxAdd'}}, h('option', {value: ''}, '＋ 加狀態特效…'), ids.map(id => h('option', {value: id}, id)));
    add.onchange = () => add.value && setRole(r.key, {fx: [...(r.fx ?? []), add.value]});
    return h('div', null,
        h('div', {class: 'sec'}, '狀態特效', h('span', {class: 'dim'}, '（fx.json，常駐、存檔）')),
        ...(r.fx ?? []).map(id => h('div', {class: 'row2', dataset: {fx: id}},
            h('span', {class: S.refs.fx[id] ? '' : 'warn'}, id), h('span', {class: 'grow'}),
            h('button', {title: '播一次 tick（DOT 扣血那下）', onclick: () => toGame({sb: 'fxTick', key: r.key, id})}, 'tick'),
            h('button', {title: '播 end 收掉、從場景拿掉', onclick: () => setRole(r.key, {fx: r.fx.filter(x => x !== id).length ? r.fx.filter(x => x !== id) : undefined})}, '解除'))),
        add);
}

function deleteObj(key)
{
    const list = listOf(key);
    return editScene(sc => {
        const i = sc[list]?.findIndex(x => x.key === key) ?? -1;
        if (i < 0) return false;
        // 跟著它的粒子／光源改成不跟、位置換成絕對（同一筆 undo）
        const b = followBase(sc, key);
        for (const o of [...(sc.particles ?? []), ...(sc.lights ?? [])].filter(o => o.follow === key))
        {
            o.x += b?.x ?? 0;
            o.y += b?.y ?? 0;
            delete o.follow;
        }
        sc[list].splice(i, 1);
        if (!sc[list].length) delete sc[list];
    }, S.pick === key ? null : S.pick);
}

// 外部 png：專案裡的直接記路徑；專案外的先複製到 images/scene/
async function pickFile()
{
    if (!S.root) {showWarn('先在上方選擇專案資料夾'); return null;}
    let fh;
    try {[fh] = await showOpenFilePicker({types: [{description: 'PNG', accept: {'image/png': ['.png']}}]});}
    catch {return null;}
    const path = await S.root.resolve(fh);
    if (path) return FILE + path.join('/');
    const dir = await FS.resolveDir(S.root, 'images/scene').catch(() => null)
        ?? await (await S.root.getDirectoryHandle('images', {create: true})).getDirectoryHandle('scene', {create: true});
    let name = fh.name;
    for (let i = 2; await FS.tryFile(dir, name); i++) name = fh.name.replace(/\.png$/i, `-${i}.png`);
    await FS.writeFile(dir, name, await fh.getFile());
    status(`複製到 images/scene/${name}`);
    return `${FILE}images/scene/${name}`;
}

async function askImg(cur)
{
    const v = await ask('擺設的圖', h('div', {class: 'hint'}, 'textures 的圖（遊戲已經有的）或專案裡任一張 png（還沒放進 textures/ 也行；專案外的會複製到 images/scene/）'),
        [['tex', 'textures 圖…'], ['file', '外部 png…'], ['cancel', '取消']]);
    if (v === 'tex') return IC.pickIcon(cur?.startsWith(FILE) ? '' : cur, {menu: texMenu, maps: true});
    if (v === 'file') return pickFile();
    return null;
}

function imgEl(img, size)
{
    if (img?.startsWith(FILE)) return h('img', {src: `/${img.slice(FILE.length).replace(/^public\//, '')}`, style: `max-width:${size}px; max-height:${size}px`});
    return IC.iconEl(img, size);
}

// ---------- 擺設大小：畫面＝原圖 × pct%（只有 file: 圖）× sx／sy；pct 是「存檔…」烤圖用、sx/sy 是擺放，兩個不互相換算 ----------
const isFile = (img) => !!img?.startsWith(FILE);
const fileUrl = (img) => `/${img.slice(FILE.length).replace(/^public\//, '')}`;
const pctOf = (p) => (isFile(p.img) ? (p.pct ?? 100) / 100 : 1);
const r4 = (v) => Math.round(v * 10000) / 10000;
const one = (v) => (v === 1 ? undefined : v);
const sizes = {};       // img → {w, h}｜null（載不到）
const freeRatio = new Set();    // sx===sy 卻要分開改的擺設（只在這次開著時）
const sizeLock = () => (ls.get(LS.sizeLock) === 'scale' ? 'scale' : 'pct');

const loadImg = (url) => new Promise(res => {const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url;});

function srcSize(img)
{
    if (img in sizes) return sizes[img];
    sizes[img] = undefined;
    (isFile(img) ? loadImg(fileUrl(img)).then(i => i && {w: i.naturalWidth, h: i.naturalHeight}) : IC.frameOf(img).then(r => r && {w: r.f.w, h: r.f.h}))
        .then(s => {sizes[img] = s ?? null; if (propOf(S.pick)?.img === img || instOf(S.pick)) renderRight();});
    return undefined;
}

// set(patch)＝寫回（擺設＝setProp、prefab 零件＝setPart），fkey＝記「不等比」用的 key
function sizeRows(p, row, set = (patch) => setProp(p.key, patch), fkey = p.key)
{
    const sx = p.sx ?? 1, sy = p.sy ?? 1, k = pctOf(p), src = srcSize(p.img);
    const linked = sx === sy && !freeRatio.has(fkey);
    const inp = (v, step, k2, onchange, ph) => h('input', {type: 'number', step, value: v ?? '', placeholder: ph, class: 'n', dataset: {k: k2}, onchange: (e) => {
        const n = +e.target.value;
        if (e.target.value === '' || !(n > 0)) return renderRight();
        onchange(n);
    }});
    const setS = (a, b) => set({sx: one(r4(a)), sy: one(r4(b))});
    const setPct = (v) => set({pct: r4(v) === 100 ? undefined : r4(v)});
    const byPct = () => sizeLock() === 'scale' && isFile(p.img);
    const setW = (w) => {
        if (byPct()) return setPct(w / (src.w * sx) * 100);
        const v = w / (src.w * k);
        return linked ? setS(v, v) : setS(v, sy);
    };
    const setH = (hh) => {
        if (byPct()) return setPct(hh / (src.h * sy) * 100);
        const v = hh / (src.h * k);
        return linked ? setS(v, v) : setS(sx, v);
    };
    const ratio = h('label', {title: '勾著＝sx 跟 sy 一樣，只有一格'}, h('input', {type: 'checkbox', checked: linked, dataset: {k: 'ratio'}, onchange: (e) => {
        if (e.target.checked) {freeRatio.delete(fkey); if (sx !== sy) return setS(sx, sx);}
        else freeRatio.add(fkey);
        toGame(selMsg());
        renderRight();
    }}), ' 等比');
    const lock = isFile(p.img) && h('select', {title: '改寬高（面板或畫面上拉）時誰吃下變化', dataset: {k: 'lock'}, onchange: (e) => {ls.set(LS.sizeLock, e.target.value); toGame(selMsg()); renderRight();}},
        h('option', {value: 'pct'}, '%'), h('option', {value: 'scale'}, 'scale'));
    if (lock) lock.value = sizeLock();
    const dim = (k2, t) => h('span', {class: 'dim', dataset: {k: k2}}, t);
    const wh = (a, b) => `${Math.max(1, Math.round(a))}×${Math.max(1, Math.round(b))}`;
    return [
        isFile(p.img) && row('%', h('span', {title: '存檔時烤成原圖的幾 %'}, inp(p.pct, 1, 'pct', setPct, '100')), ' ', src && dim('srcDim', `原圖 ${src.w}×${src.h}`)),
        row('scale', linked ? inp(p.sx, 0.05, 'sx', (n) => setS(n, n), '1') : [inp(p.sx, 0.05, 'sx', (n) => setS(n, sy), '1'), ' × ', inp(p.sy, 0.05, 'sy', (n) => setS(sx, n), '1')], ' ', ratio, ' ',
            src && (isFile(p.img) ? dim('bakedDim', `縮放後 ${wh(src.w * k, src.h * k)}`) : dim('srcDim', `原圖 ${src.w}×${src.h}`))),
        row('寬高', src ? [inp(Math.round(src.w * k * sx), 1, 'w', setW), ' × ', inp(Math.round(src.h * k * sy), 1, 'h', setH), ' px', lock && [' 鎖 ', lock]] : h('span', {class: 'dim'}, src === null ? '讀不到圖的大小' : '…')),
    ];
}

const bakeName = (name) => name.trim().replace(/\.png$/i, '');

// 把 file: 圖縮成 pct% 另存一份 PNG（場景不動）；path＝相對專案的資料夾；回傳 {path, w, h} 或丟錯
// overwrite＝同資料夾同名檔可以蓋掉（呼叫端先問過）；擺設自己的原圖一律不能蓋
async function bakeProp(key, path, name, overwrite = false)
{
    const p = propOf(key);
    if (!p || !isFile(p.img)) throw new Error('只有外部 png 的擺設能存檔');
    name = bakeName(name);
    if (!name) throw new Error('檔名不能空白');
    if (/[\\/:*?"<>|]/.test(name)) throw new Error(`檔名不能有 \\ / : * ? " < > |`);
    const out = `${path ? `${path}/` : ''}${name}.png`;
    if (out.toLowerCase() === p.img.slice(FILE.length).toLowerCase()) throw new Error('不能覆蓋擺設正在用的原圖，換個檔名');
    const dir = await FS.resolveDir(S.root, path);
    if (!overwrite && await FS.tryFile(dir, `${name}.png`)) throw new Error(`${out} 已經有了，換個檔名`);
    const inTex = path === TEX || path.startsWith(`${TEX}/`);
    if (inTex)
    {
        const hit = await findTexKey(await FS.resolveDir(S.root, TEX), name);
        if (hit && hit.toLowerCase() !== out.slice(TEX.length + 1, -4).toLowerCase()) throw new Error(`textures/${hit}.png 已經有了（texture key 不能撞名），換個檔名`);
    }
    const img = await loadImg(fileUrl(p.img));
    if (!img) throw new Error(`讀不到 ${p.img.slice(FILE.length)}`);
    const k = (p.pct ?? 100) / 100, w = Math.max(1, Math.round(img.naturalWidth * k)), hh = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = Object.assign(document.createElement('canvas'), {width: w, height: hh});
    const g = cv.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, hh);
    await FS.writeFile(dir, `${name}.png`, await new Promise(res => cv.toBlob(res, 'image/png')));
    if (inTex) await updateTextures();
    return {path: out, w, h: hh};
}

const TEX = 'public/assets/textures';
const TEX_SKIP = ['.tbd', 'minimap'];

// textures/ 底下有沒有同名的 key（大小寫不分）；回傳相對 textures/ 的路徑（不含 .png）
async function findTexKey(dir, name, pre = '')
{
    const {dirs, files} = await FS.listDir(dir);
    const f = files.find(x => x.name.toLowerCase() === `${name.toLowerCase()}.png`);
    if (f) return pre + f.name.slice(0, -4);
    for (const d of dirs)
    {
        if (!pre && TEX_SKIP.includes(d.name)) continue;
        const r = await findTexKey(d, name, `${pre}${d.name}/`);
        if (r) return r;
    }
    return null;
}

async function updateTextures()
{
    try
    {
        const r = await (await fetch('/__tools/textures', {method: 'POST'})).json();
        if (r.ok) {SH.notifySaved('textures.json'); await IC.reloadList();}
        else showWarn(`圖片清單沒更新：${r.errors.join('；')}`);
    }
    catch (e) {showWarn(`圖片清單沒更新：${e.message}`);}
}

// ---------- 圖改名／刪除：選圖器、放置面板擺設分頁右鍵（docs/prefab.md） ----------
// prefabs/ 底下直接放的是 Tiled 縮圖 prefab-<id>.png（tiled.js 管），不算；改名共用圖片分頁的（草稿跟著換）；
// 刪除＝搬到 textures/.tbd/（有引用就擋）；檔案動作記在 undo 那一步的 fops
const IMG_FIELDS = new Set(['icon', 'sprite', 'back', 'img']);
const splitPath = (p) => [p.slice(0, p.lastIndexOf('/')), p.slice(p.lastIndexOf('/') + 1)];

// obj 裡放圖欄位（IMG_FIELDS）的值是 key（key:frame 也算）的位置：['props.0.img', …]
function imgRefs(obj, key, at = [], out = [])
{
    if (!obj || typeof obj !== 'object') return out;
    for (const [k, v] of Object.entries(obj))
    {
        const p = [...at, k];
        if (typeof v === 'string') {if (!Array.isArray(obj) && IMG_FIELDS.has(k) && v.split(':')[0] === key) out.push(p.join('.'));}
        else imgRefs(v, key, p, out);
    }
    return out;
}

function swapImg(pf, from, to)
{
    for (const p of pf?.parts ?? []) if (p.img === from) p.img = to;
}

// 草稿裡的 prefab（含 undo 快照、base）跟粒子草稿 ps 放圖的欄位
function swapDraft(d, from, to)
{
    for (const s of [d, ...d.undo, ...d.redo]) swapImg(s.pf, from, to);
    const b = JSON.parse(d.base ?? 'null');
    if (b) {swapImg(b, from, to); d.base = str(b);}
    for (const p of imgRefs(d.ps, from)) setAt(d.ps, p.split('.'), to + getAt(d.ps, p.split('.')).slice(from.length));
}

// 引用：auto＝改名會跟著改的（prefab 零件、場景擺設、草稿零件），block＝別處（改名、刪除都擋）
// rel＝圖相對 public/assets 的路徑（tsj 的 image 比路徑）；scanned＝scan() 的結果（一次查很多張時共用）
async function texRefs(key, rel, scanned)
{
    const auto = [], block = [];
    const {uses, paths} = scanned ?? await scan(S.root);
    for (const l of uses.get(key) ?? []) (/^prefab\.json：[^.]+\.parts\.\d+\.img$/.test(l.text) ? auto : block).push(l.text);
    for (const l of paths.get(rel) ?? []) block.push(l.text);
    for (const [name, sc] of Object.entries(S.data))
        for (const p of imgRefs(sc, key)) (/^props\.\d+\.img$/.test(p) ? auto : block).push(`scenes.json：${name} ${p}`);
    const d = S.draft;
    if (d)
    {
        if ([d, ...d.undo, ...d.redo].some(s => s.pf?.parts?.some(p => p.img === key))) auto.push(`prefab ${d.id} 的草稿（含草稿的 undo 紀錄）`);
        for (const p of imgRefs(d.ps, key)) block.push(`prefab ${d.id} 草稿的粒子 ${p}`);
    }
    return {auto, block};
}

const refsList = (list) => h('ul', null, list.slice(0, 20).map(t => h('li', null, t)), list.length > 20 && h('li', {class: 'dim'}, `…還有 ${list.length - 20} 處`));

async function checkMove(from, to)
{
    const [fd, fn] = splitPath(from), [td, tn] = splitPath(to);
    const src = await FS.resolveDir(S.root, fd).catch(() => null);
    if (!src || !await FS.tryFile(src, fn)) throw new Error(`${from} 不見了`);
    const dst = await FS.resolveDir(S.root, td).catch(() => null);
    if (dst && await FS.tryFile(dst, tn)) throw new Error(`${to} 已經存在`);
}

async function moveTex(from, to)
{
    await checkMove(from, to);
    const [fd, fn] = splitPath(from), [td, tn] = splitPath(to);
    const src = await FS.resolveDir(S.root, fd);
    await FS.writeFile(await mkdirs(td), tn, await (await src.getFileHandle(fn)).getFile());
    await src.removeEntry(fn);
}

async function blocked(key, list, verb)
{
    if (!list.length) return false;
    await ask(`${key} 不能${verb}`, [h('div', null, '這些地方還在用：'), refsList(list)], [['ok', '知道了']]);
    return true;
}

// 共用圖片分頁的改名（tools/texture/rename.js）：所有引用一起改、src 只列、沒有 undo（改回原名）；回傳 {to}｜null
async function renameTex(key, to)
{
    if (!S.root) return null;
    const all = await listTextures(await FS.resolveDir(S.root, 'public/assets'));
    const e = all.find(x => !x.tbd && x.key === key), keys = all.filter(x => !x.tbd).map(x => x.key);
    if (!e || !RN.canRename(e)) return null;
    if (to === undefined)
    {
        status(`找 ${key} 的引用…`);
        const preview = await RN.planRename(S.root, e, key);
        status('');
        to = await RN.askName(e, preview, keys);
    }
    if (to === null || to === key) return null;
    const err = RN.nameError(to, key, keys);
    if (err) return showWarn(err), null;
    let done = false;
    await queue(async () => {
        const plan = await RN.planRename(S.root, e, to);
        const files = await RN.applyRename(S.root, e, to, plan);
        for (const f of files) SH.notifySaved(f);
        S.data = await ST.read();
        S.prefabs = await ST.read(ST.PREFAB);
        await loadRefs();
        if (S.draft) swapDraft(S.draft, key, to);
        await updateTextures();
        reloadGame();
        refresh();
        const n = plan.edits.reduce((s, x) => s + x.hits.length, 0);
        (plan.src.length ? showWarn : status)(`${key} 改名成 ${to}（引用 ${n} 處一起改` + (plan.src.length ? `，src 有 ${plan.src.length} 處要手動改` : '') + '）');
        done = true;
    });
    return done ? {to} : null;
}

// 刪除＝搬到 textures/.tbd/（保留相對路徑），範圍同改名；sheet／atlas 整張（_sheet／_atlas.json 一起）；有引用擋；回傳 {gone}｜null
async function deleteTex(key, sure)
{
    if (!S.root) return null;
    const e = (await listTextures(await FS.resolveDir(S.root, 'public/assets'))).find(x => !x.tbd && x.key === key);
    if (!e || !RN.canRename(e)) return null;
    status(`找 ${key} 的引用…`);
    const refs = await texRefs(key, e.path);
    status('');
    if (await blocked(key, [...refs.auto, ...refs.block], '刪除')) return null;
    const src = `public/assets/${e.dir}`, dest = `${TEX}/.tbd/${e.dir.slice('textures/'.length)}`;
    const fops = [e.path.split('/').pop(), ...e.metas].map(n => ({from: `${src}/${n}`, to: `${dest}/${n}`}));
    const whole = e.metas.length ? `（整張，連 ${e.metas.join('、')}）` : '';
    if (!sure && await ask(`刪除 ${key}`, `搬到 ${dest.slice('public/assets/'.length)}/${whole}（可以 undo，圖片分頁也能搬回原位）`, [['ok', '刪除'], ['cancel', '取消']]) !== 'ok') return null;
    let done = false;
    await queue(async () => {
        for (const o of fops) await checkMove(o.from, o.to);
        for (const o of fops) await moveTex(o.from, o.to);
        S.undo.push({files: {}, sel: [S.sel, S.sel], pick: [S.pick, S.pick], fops});
        S.redo = [];
        await updateTextures();
        status(`${key} 搬到 .tbd/`);
        done = true;
    });
    return done ? {gone: true} : null;
}

// 改名：textures 裡的圖（不含 prefabs/ 底下直接放的 Tiled 縮圖 prefab-<id>.png）；sheet／atlas 改整張
const canRenameTex = (key) => !!(IC.IMAGES[key] || IC.SHEETS[key] || IC.ATLASES[key]) && !(texDirOf(key) === `${TEX}/prefabs` && /^prefab-/i.test(key));
// 擺設右鍵「改圖名…」：texture key 才有（file: 圖沒有）
function propRenameItems(p)
{
    if (!p?.img || isFile(p.img)) return [];
    const k = p.img.split(':')[0];
    if (!canRenameTex(k)) return [];
    const whole = IC.SHEETS[k] ? `（整張 sheet：${k}）` : IC.ATLASES[k] ? `（整張 atlas：${k}）` : '';
    return [[`改圖名…${whole}`, () => renameTex(k)]];
}

// 選圖器（場景分頁的「textures 圖…」）／放置面板擺設分頁的圖右鍵：改名、刪除（範圍一樣，sheet／atlas 整張）
function texMenu(key, e, host = $('dlgIcon'))
{
    if (!canRenameTex(key)) return null;
    const whole = IC.SHEETS[key] ? '（整張 sheet）' : IC.ATLASES[key] ? '（整張 atlas）' : '';
    const items = [[`改名…${whole}`, () => renameTex(key)], [`刪除（搬到 .tbd）${whole}`, () => deleteTex(key)]];
    return new Promise(res => menu(e, items.map(([t, f]) => [t, async () => res(await f())]), host));
}

// 資料夾樹（懶載入，資料夾後面列 .png）：root＝相對專案的根，cur＝預設選的資料夾，self＝標灰的檔（擺設的原圖）；
// 點資料夾 onPick(path)、點檔案 onPick(所在資料夾, 檔名不含 .png)
function folderTree(root, cur, onPick, self = '')
{
    const skip = (rel, n) => n.startsWith('.') || n === 'node_modules' || (rel === TEX && TEX_SKIP.includes(n));
    let sel = null;
    const select = (line) => {
        sel?.classList.remove('sel');
        (sel = line).classList.add('sel');
    };
    const file = (path, f, depth) => {
        const rel = `${path ? `${path}/` : ''}${f.name}`;
        const mine = rel.toLowerCase() === self.toLowerCase();
        const line = h('div', {class: `fold file${mine ? ' dim' : ''}`, dataset: {file: rel}, title: mine ? '擺設正在用的原圖（不能覆蓋）' : '', style: `padding-left:${depth * 14}px`},
            h('span', {class: 'tw'}), h('span', null, `🖼 ${f.name}`));
        line.onclick = () => {select(line); onPick(path, f.name.slice(0, -4));};
        return line;
    };
    const node = (path, label, depth) => {
        const kids = h('div', {hidden: true});
        const tw = h('span', {class: 'tw'}, '▸');
        const line = h('div', {class: 'fold', dataset: {path}, style: `padding-left:${depth * 14}px`}, tw, h('span', null, `📁 ${label}`));
        let loaded = false;
        const open = async (on) => {
            if (on && !loaded)
            {
                loaded = true;
                const {dirs, files} = await FS.listDir(await FS.resolveDir(S.root, path));
                kids.replaceChildren(
                    ...dirs.filter(d => !skip(path, d.name)).map(d => node(`${path ? `${path}/` : ''}${d.name}`, d.name, depth + 1)),
                    ...files.filter(f => /\.png$/i.test(f.name)).map(f => file(path, f, depth + 1)));
            }
            kids.hidden = !on;
            tw.textContent = on ? '▾' : '▸';
        };
        line.onclick = (e) => {
            if (e.target === tw) return open(kids.hidden);
            select(line);
            onPick(path);
        };
        line.open = open;
        return h('div', null, line, kids);
    };
    const top = node(root, root || S.root.name, 0);
    const el = h('div', {class: 'folders'}, top);
    // 一路展開到 cur、選起來
    (async () => {
        let n = top;
        const segs = cur.slice(root.length).split('/').filter(Boolean);
        for (let i = 0; ; i++)
        {
            const line = n.firstChild;
            await line.open(true);
            const next = i < segs.length && [...n.lastChild.children].find(c => c.firstChild.dataset.path?.split('/').pop() === segs[i]);
            if (!next) {line.click(); line.scrollIntoView({block: 'nearest'}); return;}
            n = next;
        }
    })().catch(() => {});
    return {el};
}

async function exportProp(p)
{
    if (!S.root) return showWarn('先在上方選擇專案資料夾');
    const src = p.img.slice(FILE.length), home = src.split('/').slice(0, -1).join('/');
    const base = src.split('/').pop().replace(/\.png$/i, '');
    let mode = ls.get(LS.exportMode) === 'home' ? 'home' : 'tex', path = '';
    const box = h('div', {class: 'treebox'}), shown = h('div', {class: 'dim', style: 'word-break: break-all'});
    const defName = (m) => (m === 'tex' ? base : `${base}-copy`);
    const name = h('input', {size: 28, value: defName(mode)});
    const build = () => {
        const cur = mode === 'tex' ? (ls.get(LS.exportDir)?.startsWith(TEX) ? ls.get(LS.exportDir) : TEX) : home;
        path = cur;
        shown.textContent = path;
        box.replaceChildren(folderTree(mode === 'tex' ? TEX : '', cur, (v, f) => {
            path = v;
            shown.textContent = v;
            if (f != null) name.value = f;
        }, src).el);
    };
    const radio = (v, t) => h('label', null, h('input', {type: 'radio', name: 'exMode', value: v, checked: mode === v, onchange: () => {
        if (name.value === defName(mode)) name.value = defName(v);
        mode = v;
        ls.set(LS.exportMode, v);
        build();
    }}), t);
    build();
    const k = (p.pct ?? 100) / 100, img = await loadImg(fileUrl(p.img));
    if (!img) return showWarn(`讀不到 ${src}`);
    const p0 = ask(`存檔：烤成 ${p.pct ?? 100}%（${Math.max(1, Math.round(img.naturalWidth * k))}×${Math.max(1, Math.round(img.naturalHeight * k))}）`, [
        h('div', {class: 'row2'}, radio('tex', '存到 textures'), ' ', radio('home', '存到原始路徑')),
        box, shown,
        h('label', null, '檔名 ', name, '.png'),
        h('div', {class: 'hint dim'}, '場景不會改（擺設還是用原圖）；存進 textures/ 會自動更新圖片清單'),
    ], [['ok', '存檔'], ['cancel', '取消']]);
    name.select();
    if (await p0 !== 'ok') return;
    if (mode === 'tex') ls.set(LS.exportDir, path);
    try
    {
        const n = bakeName(name.value), out = `${path ? `${path}/` : ''}${n}.png`;
        const dup = n && out.toLowerCase() !== src.toLowerCase() && !/[\\/:*?"<>|]/.test(n) && await FS.tryFile(await FS.resolveDir(S.root, path), `${n}.png`);
        if (dup && !confirm(`${out} 已存在，要覆蓋嗎？`)) return;
        const r = await bakeProp(p.key, path, name.value, !!dup);
        status(`已存 ${r.path}（${r.w}×${r.h}）`);
    }
    catch (e) {showWarn(e.message);}
}

// ---------- 編輯圖片（docs/scene-tool.md）：改圖框＋可選的手繪切割（圈內／圈外、1px 對齊），PNG 進 textures/；
// 原擺設／零件換成新圖（拿掉 pct、錨點補回圖框位移）、有切割＝圈外留原位、圈內是新的一筆插在前或後、其他欄位照抄 ----------
const canCut = (p) => !!p && (isFile(p.img) || !!IC.IMAGES[p.img]);
const texDirOf = (key) => {
    const u = IC.IMAGES[key];
    return u && `public${decodeURI(new URL(u, location.href).pathname).split('/').slice(0, -1).join('/')}`;
};
const texRel = (path, n) => (path === TEX ? n : `${path.slice(TEX.length + 1)}/${n}`);
const r2 = (v) => Math.round(v * 100) / 100;

// 圖框改了，內容留在原地：ox/oy 不動、錨點 x/y 補回位移（翻面、角度、sx/sy 算進去；圖已照 pct 縮好＝縮好的像素×sx）
function frameShift(q, fr)
{
    if (!fr.l && !fr.r && !fr.t && !fr.b) return null;
    const ox = q.ox ?? 0.5, oy = q.oy ?? 1;
    const dx = (ox * (fr.l + fr.r) - (q.flip ? fr.r : fr.l)) * (q.sx ?? 1), dy = (oy * (fr.t + fr.b) - fr.t) * (q.sy ?? 1);
    const a = (q.angle ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return {x: r2((q.x ?? 0) + dx * c - dy * s), y: r2((q.y ?? 0) + dx * s + dy * c)};
}

// 換成編好的圖：圈外／單張＝原本那筆（img 換新、拿掉 pct、錨點補位移）；圈內＝照抄（呼叫端插進陣列）
function applyEdit(q, r)
{
    const sh = frameShift(q, r.fr);
    if (sh) Object.assign(q, sh);
    delete q.pct;
    q.img = r.names.at(-1);
    if (r.names.length < 2) return null;
    const {img: _i, ...rest} = q;
    return {img: r.names[0], ...structuredClone(rest)};
}

// 格線對齊世界格子用：角度≠0 不對齊（從圖片左上角）
const worldOf = (q, ax, ay) => (q.angle ? null : {ax, ay, sx: q.sx ?? 1, sy: q.sy ?? 1, flip: !!q.flip, ox: q.ox ?? 0.5, oy: q.oy ?? 1});

// 要切的圖：file: 圖先照 pct 縮好（跟「存檔…」烤出來的一樣），頂點對齊的是縮好後的像素
async function cutSrc(p)
{
    const url = isFile(p.img) ? fileUrl(p.img) : IC.IMAGES[p.img];
    const img = url && await loadImg(url);
    if (!img) return null;
    const k = pctOf(p), w = Math.max(1, Math.round(img.naturalWidth * k)), hh = Math.max(1, Math.round(img.naturalHeight * k));
    const c = Object.assign(document.createElement('canvas'), {width: w, height: hh}), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, w, hh);
    return c;
}

// 檔名檢查：texture key 不能撞到別的資料夾；同資料夾已經有（含原圖本身）＝問覆蓋
async function cutCheck(dir, names, srcImg)
{
    for (const n of names)
    {
        if (!n) return '檔名不能空白';
        if (/[\\/:*?"<>|]/.test(n)) return '檔名不能有 \\ / : * ? " < > |';
    }
    if (names.length > 1 && names[0].toLowerCase() === names[1].toLowerCase()) return '圈內跟圈外不能同名';
    const root = await mkdirs(TEX), have = [];
    for (const n of names)
    {
        const hit = await findTexKey(root, n);
        if (hit && hit.toLowerCase() !== texRel(dir, n).toLowerCase()) return `textures/${hit}.png 已經有了（texture key 不能撞名），換個檔名`;
        if (hit) have.push(n.toLowerCase() === srcImg.toLowerCase() ? `${n}.png（原圖，用到它的地方一起變）` : `${n}.png`);
    }
    if (have.length && !confirm(`${have.join('、')} 已經有了，要覆蓋嗎？`)) return '換個檔名，或確定覆蓋';
    return null;
}

// 開對話框編 o（擺設或 prefab 的 png 零件）、寫 PNG：預設 textures 圖存原資料夾、file: 圖存 fileDir（選過資料夾就用上次選的）；
// world＝格線對齊世界格子用；anchor＝prefab 零件才給（✥ 錨點，見 cut.js）；
// 回傳 {names: [一張]｜[圈內, 圈外]｜null（只搬錨點、不寫 PNG）, fr, inFront, dir, over（蓋掉既有檔）, ad}｜null
async function runCut(o, what, fileDir, world, anchor)
{
    if (!S.root) return showWarn('先在上方選擇專案資料夾'), null;
    if (!canCut(o)) return showWarn('只能編單張圖（sheet／atlas 的格子不行）'), null;
    const src = await cutSrc(o);
    if (!src) return showWarn(`讀不到 ${o.img}`), null;
    const last = ls.get(LS.editDir);
    const dir = last?.startsWith(TEX) ? last : isFile(o.img) ? fileDir : texDirOf(o.img) ?? TEX;
    const r = await cutDialog({src, title: `編輯圖片：${what}${pctOf(o) !== 1 ? `（照 ${o.pct}% 縮好再編）` : ''}`,
                               base: propName(o).replace(/\.png$/i, ''), dir, world, anchor,
                               dirPicker: (cur, onPick) => folderTree(TEX, cur, (v) => onPick(v)).el,
                               check: ({names, dir: d}) => cutCheck(d, names, o.img)});
    if (!r) return null;
    if (!r.names) return {...r, over: false};
    if (r.dir !== dir) ls.set(LS.editDir, r.dir);
    let over = false;
    try
    {
        const out = await mkdirs(r.dir);
        const pcs = editPieces(src, r);
        for (let k = 0; k < pcs.length; k++)
        {
            over ||= !!await FS.tryFile(out, `${r.names[k]}.png`);
            await FS.writeFile(out, `${r.names[k]}.png`, await new Promise(res => pcs[k].toBlob(res, 'image/png')));
        }
    }
    catch (e) {return showWarn(`寫不了 PNG：${e.message}`), null;}
    await updateTextures();
    return {...r, over};
}

// 蓋掉既有的圖＝同 key 換內容，sandbox 要重開才會換
const cutSync = (r) => (r.over ? reloadGame() : toGame({sb: 'textures'}));
const cutMsg = (r) => (r.names.length > 1 ? `切成 圈內 ${r.names[0]}＋圈外 ${r.names[1]}` : `換成 ${r.names[0]}`);

async function cutProp(key)
{
    const p = propOf(key);
    if (!p) return;
    const r = await runCut(p, propName(p), `${TEX}/props`, worldOf(p, p.x ?? 0, p.y ?? 0));
    if (!r) return;
    await editScene(sc => {
        const i = sc.props?.findIndex(x => x.key === key) ?? -1;
        if (i < 0) throw new Error(`場景裡沒有 ${key}`);
        const pin = applyEdit(sc.props[i], r);
        if (!pin) return;
        let n = 1;
        while (sc.props.some(x => x.key === `p${n}`)) n++;
        sc.props.splice(r.inFront ? i + 1 : i, 0, {...pin, key: `p${n}`});
    }, key);
    cutSync(r);
    status(`${key} ${cutMsg(r)}（${r.dir}）`);
}

// prefab png 零件（草稿）：圈外／單張留原位、圈內插在前或後、其他欄位全部照抄；file: 圖預設存 textures/prefabs/<id>/；
// 格線用選中實例的位置（畫面位置＝存檔位置＋草稿 ad）對齊世界格子；✥ 搬了錨點＝同一步草稿再 shiftAnchor（內容不動）
async function cutPart(id, i)
{
    const p = pfOf(id)?.parts?.[i];
    if (!p?.img) return;
    const inst = instOf(S.pick), ad0 = draftOf(id)?.ad ?? NO_AD;
    const base = inst?.prefab === id ? {x: inst.x + ad0.x, y: inst.y + ad0.y} : null;
    const world = base && worldOf(p, base.x + (p.x ?? 0), base.y + (p.y ?? 0));
    const r = await runCut(p, `${id} 零件 ${i + 1}（${propName(p)}）`, `${TEX}/prefabs/${id}`, world, {place: {...p}, base});
    if (!r) return;
    const ad = r.ad ?? NO_AD, pd = r.pd ?? NO_AD, moved = !!(ad.x || ad.y);
    if (pfOf(id)?.parts?.[i]?.img !== p.img) return showWarn(`${id} 零件 ${i + 1} 已經變了，沒有改零件${r.names ? '（PNG 已寫）' : ''}`);
    if (r.names?.length > 1)
    {
        const sh = r.inFront ? (j) => (j > i ? j + 1 : j) : (j) => (j >= i ? j + 1 : j);
        S.part = S.part === null ? null : sh(S.part);
        remapSel(sh);
    }
    // 順序：圖框補位移／切割 → 這片（切了＝兩片）加 png 位移 → 錨點反向挪
    await editPf(id, pf => {
        const pin = r.names && applyEdit(pf.parts[i], r);
        if (pin) pf.parts.splice(r.inFront ? i + 1 : i, 0, pin);
        for (const q of pf.parts.slice(i, pin ? i + 2 : i + 1))
        {
            const x = r2((q.x ?? 0) + pd.x), y = r2((q.y ?? 0) + pd.y);
            if (x) q.x = x; else delete q.x;
            if (y) q.y = y; else delete q.y;
        }
        shiftPf(pf, ad.x, ad.y);
    }, moved ? ad : undefined);
    const extra = [(pd.x || pd.y) && `png 移了 (${pd.x}, ${pd.y})`, moved && `錨點搬了 (${ad.x}, ${ad.y})`].filter(Boolean).join('、');
    if (!r.names) return status(`${id} 零件 ${i + 1} ${extra}（沒存圖；存 prefab 才寫進 prefab.json）`);
    cutSync(r);
    status(`${id} 零件 ${i + 1} ${cutMsg(r)}${extra ? `、${extra}` : ''}（${r.dir}，存 prefab 才寫進 prefab.json）`);
}

// hover 多邊形外框（hoverPoly）：對話框編、結果進草稿；格線對齊選中實例的錨點（畫面位置＝存檔位置＋草稿 ad）
async function editHoverPoly(id)
{
    const pf = pfOf(id);
    if (!pf) return;
    const inst = instOf(S.pick), ad = draftOf(id)?.ad ?? NO_AD;
    const world = inst?.prefab === id ? {ax: inst.x + ad.x, ay: inst.y + ad.y} : null;
    const r = await hoverPolyDialog({pf, title: `${id} hover 外框`, world});
    if (!r) return;
    await setPf(id, {hoverPoly: r.poly ?? undefined});
}

function propPanel(p)
{
    const put = (k, conv = Number) => (e) => {
        const v = e.target.type === 'checkbox' ? e.target.checked || undefined : e.target.value === '' ? undefined : conv(e.target.value);
        return setProp(p.key, {[k]: v});
    };
    const n = (k, step, ph) => h('input', {type: 'number', step, value: p[k] ?? '', placeholder: ph, class: 'n', dataset: {k}, onchange: put(k)});
    const row = (k, ...v) => h('tr', null, h('td', {class: 'k'}, k), h('td', null, ...v));
    return [
        h('div', {class: 'sec'}, `擺設 ${p.key}`),
        h('div', {class: 'row2'}, imgEl(p.img, 64), h('span', {class: 'dim', style: 'word-break: break-all'}, p.img),
            h('button', {onclick: async () => {const v = await askImg(p.img); if (v) setProp(p.key, {img: v, pct: isFile(v) ? p.pct : undefined});}}, '換圖…'),
            isFile(p.img) && h('button', {title: '把原圖縮成 % 另存一份 PNG（場景不動）', onclick: () => exportProp(p)}, '存檔…'),
            canCut(p) && h('button', {dataset: {k: 'cut'}, title: '改圖框、手繪切成圈內／圈外兩個擺設（PNG 進 textures/）', onclick: () => cutProp(p.key)}, '編輯圖片…')),
        h('table', {class: 'props'},
            row('位置', n('x', 1), ' ', n('y', 1)),
            ...sizeRows(p, row),
            row('翻轉', h('input', {type: 'checkbox', checked: !!p.flip, dataset: {k: 'flip'}, onchange: put('flip')})),
            row('角度', n('angle', 1, '0')),
            row('錨點', n('ox', 0.05, '0.5'), ' ', n('oy', 0.05, '1')),
            row('深度', n('depth', 1, '0'), h('span', {class: 'dim'}, ' 加在 y 上'))),
        h('div', {class: 'hint dim'}, '拖曳移動、按住 Shift 錨點吸 16px；方向鍵 1px、Shift＋方向鍵一格'),
        h('div', {class: 'acts'}, h('button', {onclick: () => deleteObj(p.key)}, '刪除（Del）')),
    ];
}

function nudge(dx, dy)
{
    const p = propOf(S.pick), e = emOf(S.pick), l = lightOf(S.pick), f = instOf(S.pick);
    if (p) setProp(p.key, {x: p.x + dx, y: p.y + dy});
    else if (f) setInst(f.key, {x: f.x + dx, y: f.y + dy});
    else if (e) setEmitter(e.key, {x: e.x + dx, y: e.y + dy});
    else if (l) setLight(l.key, {x: l.x + dx, y: l.y + dy});
}

// 選取＋畫面上拉擺設大小要的面板狀態（鎖、等比）
function selMsg()
{
    const p = propOf(S.pick);
    return {sb: 'select', key: S.pick, lock: sizeLock(), ratio: !p || ((p.sx ?? 1) === (p.sy ?? 1) && !freeRatio.has(p.key))};
}

// focus＝左欄點的：選到之後 sandbox 鏡頭對準＋閃一下
function pickRole(key, focus = false)
{
    if (S.draft && key !== S.draft.key) {leaveDraft().then(ok => (ok ? pickRole(key, focus) : toGame(selMsg()))); return;}
    if (S.arm && S.arm.key !== key) {S.arm = null; toGame({sb: 'arm', act: null});}
    if (key !== S.pick) {S.part = null; clearSel();}
    S.pick = key;
    toGame(selMsg());
    toGame(inspectMsg());
    renderTree();
    renderRight();
    if (focus && key) focusOn(key);
}

function toggleHide(key)
{
    if (S.hidden.has(key)) S.hidden.delete(key); else S.hidden.add(key);
    toGame({sb: 'hide', keys: [...S.hidden]});
    renderTree();
}

// role.json 照 kind → grp 分組：[[組名, [id…]]]
function roleGroups()
{
    const groups = {};
    for (const [id, r] of Object.entries(S.refs.roles))
    {
        const g = `${KIND_NAMES[r.kind] ?? r.kind ?? '其他'}${r.grp ? `／${r.grp}` : ''}`;
        (groups[g] ??= {kind: KINDS.indexOf(r.kind), ids: []}).ids.push(id);
    }
    return Object.entries(groups).sort((a, b) => (a[1].kind < 0 ? 99 : a[1].kind) - (b[1].kind < 0 ? 99 : b[1].kind)).map(([g, {ids}]) => [g, ids]);
}

function roleSelect(value, size)
{
    const sel = h('select', {size});
    for (const [g, ids] of roleGroups())
        sel.append(h('optgroup', {label: g}, ids.map(id => h('option', {value: id}, `${id}　${roleLab(id)}`))));
    sel.value = value ?? '';
    return sel;
}

// ---------- 畫面 ----------
// parent：開著的 modal dialog 裡要掛在 dialog 上（body 會被蓋在下面）
function menu(e, items, parent = document.body)
{
    e.preventDefault?.();
    document.querySelector('.ctxmenu')?.remove();
    // fn＝null：反灰
    const m = h('div', {class: 'ctxmenu'}, items.map(([t, fn]) => h('button', {type: 'button', disabled: !fn, onclick: () => {m.remove(); fn();}}, t)));
    parent.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = `${Math.min(e.clientX, innerWidth - r.width - 4)}px`;
    m.style.top = `${Math.min(e.clientY, innerHeight - r.height - 4)}px`;
}
addEventListener('pointerdown', (e) => {if (!e.target.closest('.ctxmenu')) document.querySelector('.ctxmenu')?.remove();});
const closeCtx = () => {const m = document.querySelector('.ctxmenu'); m?.remove(); return !!m;};
// 右鍵選單開著時 Esc 只關選單：capture 搶在面板搜尋框／dialog 的 cancel 之前，焦點在哪都一樣
addEventListener('keydown', (e) => {if (e.key === 'Escape' && closeCtx()) {e.preventDefault(); e.stopPropagation();}}, true);
addEventListener('cancel', (e) => {if (closeCtx()) {e.preventDefault(); e.stopPropagation();}}, true);
addEventListener('contextmenu', (e) => {if (!e.target.closest('input, textarea, select')) e.preventDefault();});

// ---------- 右欄每段都能摺疊（點標題；摺起來的段名記 localStorage） ----------
const foldSet = () => {try {return new Set(JSON.parse(ls.get(LS.fold) ?? '[]'));} catch {return new Set();}};
const isFolded = (k) => foldSet().has(k);

function toggleFold(k)
{
    const s = foldSet();
    if (s.has(k)) s.delete(k); else s.add(k);
    ls.set(LS.fold, JSON.stringify([...s]));
    renderRight();
}

function secHead(k, title, ...btns)
{
    const f = isFolded(k), t = () => toggleFold(k);
    return h('div', {class: 'row2 head', dataset: {fold: k}},
        h('span', {class: 'tw', onclick: t}, f ? '▸' : '▾'), h('span', {class: 'sec grow', onclick: t}, title), ...btns);
}

// 右欄可摺的一段（實例／屬性／零件），摺起來只剩標題
const foldSec = (k, title, rows, btn) => [secHead(k, title, btn), ...(isFolded(k) ? [] : rows())];

// 道具：拿在手上的道具（有 equip 的武器／CAT_EQUIP）
const ITEM_DRAG = 'item:';
// 手上零件數（停用的不算）：🔥 粒子 💡 光源
const handOf1 = (id) => {
    const ps = (itemEquip(id)?.parts ?? []).filter(p => !p.off), np = ps.filter(p => p.particle).length, nl = ps.filter(p => p.light).length;
    return [np && `🔥${np}`, nl && `💡${nl}`].filter(Boolean).join(' ');
};

async function gotoItem(id)
{
    const name = Object.keys(S.data).find(n => S.data[n].items?.some(o => o.item === id));
    if (name !== undefined)
    {
        select(name, false);
        S.pick = S.data[name].items.find(o => o.item === id).key;
        refresh();
        return focusOn(S.pick);
    }
    if (S.sel === null) return showWarn('還沒有場景');
    await addItemInst(id, S.center[0] * 32 + 16, S.center[1] * 32 + 16);
}

// ---------- 放置面板（中欄右鍵空地，panel.js）：點一筆放在右鍵位置、Shift 連放、拖到畫面任意位置 ----------
// 拖曳帶的字串：prefab id（沒有冒號）或 <種類>:<id>
const DROP = {role: 'role:', item: ITEM_DRAG, particle: 'particle:', light: 'light:', prop: 'prop:'};
const has = (q, ...s) => !q || s.some(x => String(x ?? '').toLowerCase().includes(q));
// 點一筆：沒按 Shift 就先關面板
const placeBy = (e, fn) => {if (!e.shiftKey) panel.close(); fn();};
let propPath = [];

function dropAt(id, at)
{
    const kind = Object.keys(DROP).find(k => id.startsWith(DROP[k]));
    const v = kind ? id.slice(DROP[kind].length) : id;
    if (kind === 'role') return addRole(v, at.tx, at.ty);
    if (kind === 'item') return addItemInst(v, at.wx, at.wy);
    if (kind === 'particle') {ls.set(LS.particle, v); return addEmitter(v, at.wx, at.wy);}
    if (kind === 'light') return addLight(at.wx, at.wy);
    if (kind === 'prop') return addProp(v, at.wx, at.wy);
    return addInst(v, at.wx, at.wy);
}
const pickDrop = (id, c) => (e) => placeBy(e, () => dropAt(id, c));

function prefabRows(q, c)
{
    const ids = Object.keys(S.prefabs).filter(id => has(q, id));
    if (!ids.length) return [h('div', {class: 'dim'}, q ? '（沒有符合的）' : '還沒有 prefab，按 ＋ 新增')];
    return ids.map(id => {
        const n = prefabUses(id).reduce((s, [, k]) => s + k, 0);
        return P.row({icon: pfIcon(id, 20), id, lab: S.draft?.id === id ? '●' : '', mark: n ? `${n}` : '', data: {prefab: id}, drag: id,
            title: '點一下放在右鍵的位置（Shift＝連放）；拖到畫面任意位置；右鍵 改名／複製／重產縮圖／刪除',
            pick: pickDrop(id, c),
            menu: (e) => menu(e, [['改名…', () => renamePrefab(id)], ['複製…', () => dupPrefab(id)], ['重產縮圖', () => regenThumbs([id])], ['刪除', () => deletePrefab(id)]])});
    });
}

function roleRows(q, c)
{
    const out = [];
    for (const [g, ids] of roleGroups())
    {
        const hit = ids.filter(id => has(q, id, roleLab(id)));
        if (!hit.length) continue;
        out.push(P.groupHead(g), ...hit.map(id => P.row({icon: IC.iconEl(S.refs.roles[id]?.icon, 20), id, lab: roleLab(id), data: {role: id}, drag: DROP.role + id,
            title: '點一下放在右鍵那一格（Shift＝連放）；拖到畫面任意位置', pick: pickDrop(DROP.role + id, c)})));
    }
    return out.length ? out : [h('div', {class: 'dim'}, '（沒有符合的）')];
}

function itemRows(q, c)
{
    const ids = handItemIds().filter(id => has(q, id));
    if (!ids.length) return [h('div', {class: 'dim'}, '（沒有拿在手上的道具）')];
    return ids.map(id => P.row({icon: IC.iconEl(S.refs.items[id].icon, 20), id, lab: handOf1(id), data: {item: id}, drag: DROP.item + id,
        title: '點一下放在右鍵的位置（Shift＝連放）；拖到畫面任意位置（編手上的粒子／光源）', pick: pickDrop(DROP.item + id, c)}));
}

function particleRows(q, c)
{
    const ids = Object.keys(S.refs.particles).filter(id => has(q, id));
    if (!ids.length) return [h('div', {class: 'dim'}, '（沒有符合的）')];
    return ids.map(id => P.row({icon: h('span', null, '🔥'), id, cls: id === ls.get(LS.particle) ? 'last' : '', data: {particle: id}, drag: DROP.particle + id,
        title: '點一下放在右鍵的位置（Shift＝連放）；拖到畫面任意位置', pick: pickDrop(DROP.particle + id, c)}));
}

const lightRows = (q, c) => [P.row({icon: h('span', null, '💡'), id: '放光源', data: {light: ''}, drag: DROP.light,
    title: '點一下放在右鍵的位置（Shift＝連放）；拖到畫面任意位置', pick: pickDrop(DROP.light, c)})];

// 擺設：textures 資料夾（點進去）＋單張圖（點了放）＋sheet／atlas（開選圖器挑格子）＋外部 png；有搜尋＝整個 textures 攤平找
function propRows(q, c)
{
    const texRow = async (e, key) => {if (await texMenu(key, e, document.body)) c.render();};
    const fileRow = (f) => (f.kind === 'image'
        ? P.row({icon: IC.iconEl(f.key, 20), id: f.key, data: {prop: f.key}, drag: DROP.prop + f.key, title: '點一下放在右鍵的位置（Shift＝連放）；拖到畫面任意位置；右鍵 改名／刪除', pick: pickDrop(DROP.prop + f.key, c), menu: (e) => texRow(e, f.key)})
        : P.row({icon: IC.iconEl(f.key, 20), id: `${f.key} ▦`, data: {prop: f.key}, title: '點一下開選圖器挑格子；右鍵 改名／刪除（整張）', menu: (e) => texRow(e, f.key),
            pick: async () => {panel.close(); const v = await IC.pickIcon(f.key, {menu: texMenu, maps: true}); if (v) await addProp(v, c.wx, c.wy);}}));
    if (q)
    {
        const all = [];
        const walk = (n) => {all.push(...n.files); for (const d of Object.values(n.dirs)) walk(d);};
        walk(IC.TREE);
        const hit = all.filter(f => has(q, f.key)).sort((a, b) => a.key.localeCompare(b.key));
        return hit.length ? [...hit.slice(0, 200).map(fileRow), hit.length > 200 && h('div', {class: 'dim'}, `…還有 ${hit.length - 200} 張`)] : [h('div', {class: 'dim'}, '（沒有符合的）')];
    }
    let node = IC.TREE;
    for (const [i, d] of propPath.entries()) {if (!node.dirs[d]) {propPath = propPath.slice(0, i); break;} node = node.dirs[d];}
    const go = (p) => {propPath = p; c.render();};
    return [
        h('div', {class: 'pcrumb'}, h('a', {onclick: () => go([])}, 'textures'), propPath.map((d, i) => [' / ', h('a', {onclick: () => go(propPath.slice(0, i + 1))}, d)])),
        P.row({icon: h('span', null, '📂'), id: '外部 png…', title: '專案裡任一張 png（還沒放進 textures/ 也行；專案外的會複製到 images/scene/）',
            pick: async () => {panel.close(); const v = await pickFile(); if (v) await addProp(v, c.wx, c.wy);}}),
        ...(propPath.length ? [P.row({icon: h('span', null, '📁'), id: '..', pick: () => go(propPath.slice(0, -1))})] : []),
        ...Object.keys(node.dirs).sort().map(d => P.row({icon: h('span', null, '📁'), id: d, data: {dir: d}, pick: () => go([...propPath, d])})),
        ...[...node.files].sort((a, b) => a.key.localeCompare(b.key)).map(fileRow)];
}

const panel = P.createPanel({
    tabs: [
        {k: 'prefab', label: 'prefab', rows: prefabRows, head: (c) => [
            h('button', {type: 'button', dataset: {k: 'newPrefab'}, title: '新增空白 prefab（放一個在右鍵的位置）', onclick: () => {panel.close(); newPrefab(undefined, {x: c.wx, y: c.wy});}}, '＋'),
            h('button', {type: 'button', dataset: {k: 'regenThumbs'}, title: '全部重產縮圖（零件的 png 在別處改了、手改 prefab.json 之後）', onclick: () => {panel.close(); regenThumbs();}}, '⟳')]},
        {k: 'role', label: '角色', rows: roleRows},
        {k: 'item', label: '道具', rows: itemRows},
        {k: 'particle', label: '粒子', rows: particleRows},
        {k: 'light', label: '光源', rows: lightRows},
        {k: 'prop', label: '擺設', rows: propRows},
    ],
    tab: ls.get(LS.panelTab) || 'prefab',
    onTab: (k) => ls.set(LS.panelTab, k),
    onOpen: () => toGame({sb: 'modal', on: true}),
    onClose: () => toGame({sb: 'modal', on: false}),
});

// 圖示換了（prefab 縮圖重產、草稿即時縮圖）：左欄＋面板重畫
function renderIcons()
{
    renderTree();
    if (panel.isOpen()) panel.render();
}

// ---------- 左欄：場景清單（只能切換）＋目前場景的東西（一層：角色 → prefab → 道具 → 擺設 → 粒子 → 光源） ----------
function renderList()
{
    $('list').replaceChildren(h('div', {class: 'row2'}, h('span', {class: 'sec grow'}, '場景')), ...Object.keys(S.data).map(name => h('div', {
        class: `item${name === S.sel ? ' sel' : ''}`, dataset: {name},
        onclick: async () => {if (name !== S.sel && await leaveDraft()) select(name);},
    }, h('span', {class: 'id'}, name), h('span', {class: 'lab'}, S.data[name].map ?? ''))));
    if (!S.root) $('list').append(h('div', {class: 'dim'}, '先在上方選擇專案資料夾'));
}

function renderTree()
{
    const box = $('tree');
    box.hidden = S.sel === null;
    if (box.hidden) return box.replaceChildren();
    const eye = (key) => h('button', {class: 'eye', title: '暫時藏起來（不存檔）', onclick: (ev) => {ev.stopPropagation(); toggleHide(key);}}, S.hidden.has(key) ? '◌' : '👁');
    const row = (o, icon, name, nameCls, lab, items, mark = `${o.x},${o.y}`) => h('div', {
        class: `item${o.key === S.pick ? ' sel' : ''}${S.hidden.has(o.key) ? ' hid' : ''}`, dataset: {key: o.key},
        onclick: () => pickRow(o.key),
        oncontextmenu: (e) => menu(e, items(e)),
    }, eye(o.key), icon, h('span', {class: nameCls}, name), lab && h('span', {class: 'lab'}, lab), h('span', {class: 'mark dim'}, mark));
    const rows = [
        ...roles().map(r => row(r, IC.iconEl(S.refs.roles[r.id]?.icon, 20), r.id, 'id', roleLab(r.id), () => [['刪除', () => deleteRole(r.key)]], `${r.tx},${r.ty}`)),
        ...insts().map(o => row(o, pfIcon(o.prefab, 20), o.prefab, S.prefabs[o.prefab] ? 'id' : 'id warn', o.look,
            (e) => [...toItemMenu(o.key, e), ['刪除', () => deleteObj(o.key)]])),
        ...itemInsts().map(o => row(o, IC.iconEl(S.refs.items[o.item]?.icon, 20), o.item, isHandItem(S.refs.items[o.item]) ? 'id' : 'id warn', handOf1(o.item),
            () => [['刪除', () => deleteObj(o.key)]])),
        ...props().map(p => row(p, imgEl(p.img, 20), propName(p), 'id', '',
            (e) => [...(canCut(p) ? [['編輯圖片…', () => cutProp(p.key)]] : []), ...propRenameItems(p), ['組成 prefab…', () => composePrefab(p.key)], ...addToItems(p.key, e), ['刪除', () => deleteObj(p.key)]])),
        ...emitters().map(e => row(e, h('span', null, '🔥'), e.def ? `${e.id} ✎` : e.id, defOf(e) ? 'id' : 'id warn', e.follow && `→ ${followName(e.follow)}`,
            (ev) => [['複製', () => dupEffect(e.key)], ['組成 prefab…', () => composePrefab(e.key)], ...addToItems(e.key, ev), ...toItemMenu(e.key, ev), ['刪除', () => deleteObj(e.key)]])),
        ...lights().map(l => row(l, h('span', {title: `光色 ${l.color ?? '#ffcc88'}`}, '💡'), l.key, 'id', l.follow && `→ ${followName(l.follow)}`,
            (ev) => [['複製', () => dupEffect(l.key)], ['組成 prefab…', () => composePrefab(l.key)], ...addToItems(l.key, ev), ...toItemMenu(l.key, ev), ['刪除', () => deleteObj(l.key)]])),
    ];
    box.replaceChildren(h('div', {class: 'row2'}, h('span', {class: 'sec grow'}, `物件（${rows.length}）`)),
        ...(rows.length ? rows : [h('div', {class: 'dim'}, '在畫面空地按右鍵放東西')]));
}

const num = (value, onchange) => h('input', {type: 'number', step: 1, value, class: 'n', onchange});

function equipSelect(r, cat)
{
    const meta = S.refs.roles[r.id] ?? {}, sex = meta.sex ?? 'm';
    const orig = (meta.inv?.equips ?? []).map(e => e?.id ?? e).find(id => S.refs.items[id]?.cat === cat);
    const ids = Object.entries(S.refs.items).filter(([, it]) => it.cat === cat && it.equip && (!it.sex || it.sex === sex)).map(([id]) => id);
    const v = r.equip && cat in r.equip ? r.equip[cat] : '__orig';
    const sel = h('select', {dataset: {cat}, onchange: () => setEquip(r.key, cat, sel.value === '__orig' ? undefined : sel.value)},
        h('option', {value: '__orig'}, `（原本：${orig ?? '空'}）`), h('option', {value: ''}, '（空）'),
        ids.map(id => h('option', {value: id}, id)));
    if (v && !ids.includes(v)) sel.append(h('option', {value: v}, `⚠ ${v}`));
    sel.value = v;
    return sel;
}

// 展開的零件換了（收起→展開、換一個、↑↓ 搬動、換實例）才捲一次右欄：列＋表單都看得到就不動，
//  底部超出捲到剛好看到底，比視窗高就讓那一列貼頂；改數字等重畫不捲（scrolledPart＝上次捲過的 實例#index）
let scrolledPart = null;
function scrollOpened(o)
{
    const k = S.part === null ? null : `${o.key}#${S.part}`;
    if (k === scrolledPart) return;
    scrolledPart = k;
    const box = $('right'), row = k && box.querySelector(`.part[data-part="${S.part}"]`);
    if (!row) return;
    const form = row.nextElementSibling?.classList.contains('partform') ? row.nextElementSibling : row;
    const y0 = box.getBoundingClientRect().top - box.scrollTop;
    const top = row.getBoundingClientRect().top - y0, bot = form.getBoundingClientRect().bottom - y0, view = box.clientHeight;
    if (bot - top > view || top < box.scrollTop) box.scrollTop = top;
    else if (bot > box.scrollTop + view) box.scrollTop = bot - view;
}

// 重畫後把焦點還給同一個 data-k 的欄位（粒子表單連按 ↑↓ 才接得上）
function renderRight()
{
    const box = $('right'), a = document.activeElement;
    const focus = box.contains(a) ? a.dataset?.k : null;
    drawRight();
    if (focus) box.querySelector(`[data-k="${CSS.escape(focus)}"]`)?.focus();
}

function drawRight()
{
    const r = roleOf(S.pick);
    // replaceChildren 不像 h() 會濾掉 `cond && …` 留下的 false
    const put = (...kids) => $('right').replaceChildren(...kids.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
    if (propOf(S.pick)) return put(propPanel(propOf(S.pick)));
    if (emOf(S.pick)) return put(emPanel(emOf(S.pick)));
    if (lightOf(S.pick)) return put(lightPanel(lightOf(S.pick)));
    const o = instOf(S.pick);
    if (o?.item) return put(itemPanel(o));
    if (o)
    {
        if (S.pfJsonBad && S.pfJsonBad.id !== o.prefab) S.pfJsonBad = null;
        put(instPanel(o), !pfOf(o.prefab) ? [] : S.pfJson ? pfJsonPanel(o.prefab) : [prefabPanel(o.prefab), partsPanel(o)]);
        return scrollOpened(o);
    }
    if (!r) return put(h('span', {class: 'dim'}, S.sel === null ? '' : '點畫面上的角色、或左邊清單選一個；右鍵畫面放角色'));
    const idSel = roleSelect(r.id);
    idSel.onchange = () => setRole(r.key, {id: idSel.value});
    const face = h('select', {onchange: () => setRole(r.key, {face: face.value || undefined})},
        h('option', {value: ''}, '（預設）'), h('option', {value: 'l'}, '左'), h('option', {value: 'r'}, '右'));
    face.value = r.face ?? '';
    put(
        h('div', {class: 'sec'}, `角色 ${r.key}`, S.refs.roles[r.id] ? null : h('span', {class: 'warn'}, `　role.json 沒有 ${r.id}`)),
        h('table', {class: 'props'},
            h('tr', null, h('td', {class: 'k'}, '角色'), h('td', null, idSel)),
            h('tr', null, h('td', {class: 'k'}, '格子'), h('td', null,
                num(r.tx, (e) => setRole(r.key, {tx: +e.target.value})), ' ', num(r.ty, (e) => setRole(r.key, {ty: +e.target.value})))),
            h('tr', null, h('td', {class: 'k'}, '面向'), h('td', null, face))),
        h('div', {class: 'sec'}, '裝備', h('span', {class: 'dim'}, '（只改這個場景，不寫回 role.json）')),
        h('table', {class: 'props'}, SLOTS.map(([cat, name]) => h('tr', null, h('td', {class: 'k'}, name), h('td', null, equipSelect(r, cat))))),
        h('div', {class: 'acts'}, h('button', {onclick: () => deleteRole(r.key)}, '刪除（Del）')),
        effPanel(r),
        fxPanel(r),
        actPanel(r),
    );
}

// ---------- 動作（表演：不寫檔、不進 undo；「重置」回到場景檔的樣子） ----------
const actOf = (v, key) => {
    if (v === 'attack' || v === 'walk') return {key, kind: v};
    const id = v.slice(3);
    if (!v.startsWith('an:')) return {key, kind: 'ability', id};
    const hd = holdOf(id);
    return {key, kind: 'anim', id, ...(hd && {hold: hd === '-' ? null : hd})};
};

// 動畫預設拿的道具：照 cat_sub 找第一個不是武器的；不在表裡＝普攻會用這個動畫的武器，再沒有就拿身上的；'-'＝空手
const ANIM_TOOL = {pour: 'watering', sow: 'seed', fert: 'fertilizer', reap: '-', chop: 'axe', smith: 'hammer', sweep: 'rake'};
const HOLD_CATS = ['CAT_EQUIP', 'CAT_ITEM', 'CAT_WEAPON'];
const holdIds = () => HOLD_CATS.flatMap(c => Object.entries(S.refs.items).filter(([, it]) => it.cat === c && it.equip).map(([id]) => id));
function defHold(an)
{
    const sub = ANIM_TOOL[an], items = S.refs.items;
    if (sub === '-') return '-';
    return holdIds().find(id => sub ? items[id].cat !== 'CAT_WEAPON' && [].concat(items[id].cat_sub ?? []).includes(sub) : items[id].anim === an) ?? '';
}
const holdOf = (an) => S.hold[an] ?? defHold(an);

// ▶：朝目前面向直接播（不用指定目標）
const playAct = () => toGame({sb: 'do', act: actOf(S.act, S.pick)});

function holdSelect(an)
{
    const name = (id) => id === '' ? '（身上的）' : id === '-' ? '（空手）' : `${S.refs.items[id]?.lab ?? ''}（${id}）`;
    const sel = h('select', {dataset: {k: 'hold'}, title: '播的時候拿著什麼，做完放下（不存檔）', onchange: () => {S.hold[an] = sel.value; if (S.arm) arm(true);}},
        ['', '-', ...holdIds()].map(id => h('option', {value: id}, name(id) + (id === defHold(an) ? '　預設' : ''))));
    sel.value = holdOf(an);
    return sel;
}

function arm(on)
{
    S.arm = on ? actOf(S.act, S.pick) : null;
    toGame({sb: 'arm', act: S.arm});
    renderRight();
}

function actPanel(r)
{
    const sel = h('select', {dataset: {k: 'act'}, onchange: () => {S.act = sel.value; if (S.arm) arm(true); else renderRight();}},
        h('option', {value: 'attack'}, '普攻（照武器）'), h('option', {value: 'walk'}, '走路'),
        h('optgroup', {label: '動畫（anim.json，含粒子、音效；田不會變）'}, Object.entries(S.refs.anims).map(([id, a]) => h('option', {value: `an:${id}`}, a.name ? `${id}　${a.name}` : id))),
        h('optgroup', {label: '技能（不管學沒學、忽略 MP／冷卻／射程）'}, Object.entries(S.refs.abilities).map(([id, a]) => h('option', {value: `ab:${id}`}, a.lab ? `${id}　${a.lab}` : id))));
    sel.value = S.act;
    const an = S.act.startsWith('an:') ? S.act.slice(3) : null;
    const armed = S.arm?.key === r.key;
    const send = (sb) => () => toGame({sb, key: r.key});
    return h('div', null,
        h('div', {class: 'sec'}, '動作', h('span', {class: 'dim'}, '（表演，不存檔；工具列「重置」回原樣）')),
        h('div', {class: 'row2'}, sel,
            an && h('button', {dataset: {k: 'playAct'}, title: '朝目前的面向直接播（空白鍵重播）', onclick: (e) => {e.currentTarget.blur(); playAct();}}, '▶ 播放'),
            h('button', {class: armed ? 'on' : '', dataset: {k: 'arm'}, title: '按下後點畫面上的角色或格子當目標（右鍵／Esc 取消）', onclick: () => arm(!armed)}, armed ? '🎯 取消' : '🎯 指定目標')),
        an && h('div', {class: 'row2'}, h('span', {class: 'dim'}, '拿著'), holdSelect(an)),
        armed && h('div', {class: 'hint'}, '點畫面上的角色或格子；右鍵／Esc 取消；空白鍵重播上一個動作'),
        h('div', {class: 'row2 acts'}, h('button', {onclick: send('hit')}, '被打'), h('button', {onclick: send('die')}, '倒地'), h('button', {onclick: send('revive')}, '復活')),
    );
}

function refresh()
{
    // 永遠選著一個場景：沒選／被刪了＝第一個
    if (S.sel === null || !(S.sel in S.data)) select(Object.keys(S.data)[0] ?? null, false);
    if (S.pick &&!roleOf(S.pick) && !propOf(S.pick) && !emOf(S.pick) && !lightOf(S.pick) && !instOf(S.pick)) S.pick = null;
    if (S.draft && (S.pick !== S.draft.key || instOf(S.pick)?.prefab !== S.draft.id)) {showWarn(`prefab ${S.draft.id} 的實例不見了，草稿丟掉`); S.draft = null;}
    if (S.part !== null && !(S.part < (pfOf(instOf(S.pick)?.prefab)?.parts?.length ?? 0))) S.part = null;
    renderList();
    renderTree();
    renderRight();
    if (panel.isOpen()) panel.render();
    $('sceneName').textContent = S.sel ?? '（沒有場景：空白 sandbox）';
    $('btnUndo').disabled = !(S.draft ?? S).undo.length;
    $('btnRedo').disabled = !(S.draft ?? S).redo.length;
    renderBar();
    syncGame();
}

const cur = () => scene() ?? ST.newScene();

// ---------- 底圖、日夜 ----------
const DEFAULT_TIME = '08:00';
const hhmm = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const mins = (t) => {const [h, m] = t.split(':').map(Number); return h * 60 + m;};

// 場景最上層的欄位：v undefined＝拿掉
const setField = (k, v) => editScene(sc => {if (v === undefined) delete sc[k]; else sc[k] = v;});

function renderBar()
{
    const sc = scene(), off = !sc;
    const sel = $('selMap');
    const map = cur().map;
    sel.replaceChildren(...S.maps.map(m => h('option', {value: m}, m)));
    if (!S.maps.includes(map)) sel.append(h('option', {value: map}, `⚠ ${map}`));
    sel.value = map;
    sel.disabled = off;
    const t = S.liveTime ?? sc?.time ?? DEFAULT_TIME;
    $('rngTime').value = mins(t);
    $('lblTime').textContent = t;
    $('btnPlay').textContent = S.playing ? '⏸' : '▶';
    $('chkAmb').checked = !!sc?.ambient;
    if (sc?.ambient) $('clrAmb').value = sc.ambient;
    for (const id of ['rngTime', 'btnPlay', 'chkAmb', 'clrAmb']) $(id).disabled = off;
}

const playMsg = () => ({sb: 'play', speed: S.playing ? +$('selSpeed').value : 0});

async function setPlaying(on)
{
    if (on === S.playing) return;
    S.playing = on;
    toGame(playMsg());
    if (!on && S.liveTime) {const t = S.liveTime; S.liveTime = null; await setField('time', t === DEFAULT_TIME ? undefined : t);}
    renderBar();
}

// 底圖清單：maps/ 底下所有 .json（相對 maps/、不含 .json）
async function scanMaps(assets)
{
    const out = [];
    const walk = async (dir, pre) => {
        const {dirs, files} = await FS.listDir(dir);
        for (const f of files) if (f.name.endsWith('.json')) out.push(pre + f.name.slice(0, -5));
        for (const d of dirs) await walk(d, `${pre}${d.name}/`);
    };
    const dir = assets && await FS.tryDir(assets, 'maps');
    if (dir) await walk(dir, '');
    return out.sort((a, b) => (a === 'sandbox' ? -1 : b === 'sandbox' ? 1 : a.localeCompare(b)));
}

const iconsMsg = () => ({sb: 'icons', light: S.lightIcon, particle: S.particleIcon});

function syncGame()
{
    toGame({sb: 'grid', on: S.grid});
    toGame({sb: 'anchor', on: S.anchor});
    toGame(iconsMsg());
    toGame(playMsg());
    toGame(selMsg());
    toGame({sb: 'hide', keys: [...S.hidden]});
    toGame({sb: 'modal', on: panel.isOpen()});
    toGame({sb: 'test', on: S.test});
    const iid = draftItem(S.draft);
    toGame({sb: 'load', scene: sceneMsg(cur()), prefabs: prefabsMsg(), particles: particlesMsg(), items: iid ? {[iid]: itemEquip(iid)} : {}});
    toGame(inspectMsg());
}

// ---------- sandbox ----------
function onKey(k)
{
    if (k.ctrl && k.key.toLowerCase() === 's') saveDraft();
    else if (k.ctrl && k.key.toLowerCase() === 'z' && !k.shift) undo();
    else if (k.ctrl && (k.key.toLowerCase() === 'y' || (k.key.toLowerCase() === 'z' && k.shift))) redo();
    // 有選取的零件：Del／方向鍵作用在所有選取的零件（草稿）；Esc 一層一層退：關右鍵選單 → 收面板 → … → 收零件 → 清選取 → 取消選取實例
    else if (k.key === 'Delete' && selParts().length) delParts(instOf(S.pick).prefab, selParts());
    else if (k.key === 'Delete' && S.pick) deleteObj(S.pick);
    else if (k.key.startsWith('Arrow') && (propOf(S.pick) || emOf(S.pick) || lightOf(S.pick) || instOf(S.pick)))
    {
        const d = k.shift ? 32 : 1, dx = {ArrowLeft: -d, ArrowRight: d}[k.key] ?? 0, dy = {ArrowUp: -d, ArrowDown: d}[k.key] ?? 0;
        if (anchorEditing()) {H.arrow('anchor.nudge'); shiftAnchor(instOf(S.pick).prefab, dx, dy);}
        else if (selParts().length) nudgeParts(dx, dy);
        else nudge(dx, dy);
    }
    else if (k.key === ' ') toGame({sb: 'replay'});
    else if (k.key === 'Escape' && closeCtx()) ;
    else if (k.key === 'Escape' && panel.isOpen()) panel.close();
    else if (k.key === 'Escape' && S.arm) arm(false);
    else if (k.key === 'Escape' && anchorEditing()) setAnchorEdit(false);
    else if (k.key === 'Escape' && S.part !== null) openPart(null);
    else if (k.key === 'Escape' && (pselOf().parts.length || pselOf().boxes.length || pselOf().pts?.length)) editSel(s => {s.boxes = []; s.parts = []; s.pts = [];});
    else if (k.key === 'Escape' && S.pick) pickRole(null);
    else return false;
    return true;
}

addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data?.sb) return;
    const m = e.data;
    if (m.sb === 'ready') {S.ready = true; syncGame();}
    else if (m.sb === 'loaded') S.center = [Math.floor(m.w / 2), Math.floor(m.h / 2)];
    else if (m.sb === 'error') showWarn(m.msg);
    else if (m.sb === 'effs') {S.effs = m.effs; $('effs')?.replaceChildren(...effRows(S.pick));}
    else if (m.sb === 'select') pickRole(m.key);
    else if (m.sb === 'disarm') {S.arm = null; renderRight();}
    else if (m.sb === 'time' && S.playing) {S.liveTime = m.t; renderBar();}
    else if (m.sb === 'move') setRole(m.key, {tx: m.tx, ty: m.ty}).then(syncGame);
    else if (m.sb === 'moveProp') setProp(m.key, {x: m.x, y: m.y}).then(syncGame);
    else if (m.sb === 'resizeProp')
    {
        const {x, y, sx, sy, pct} = m.patch;
        setProp(m.key, {x, y, ...('pct' in m.patch ? {pct: pct === 100 ? undefined : pct} : {sx: one(sx), sy: one(sy)})}).then(syncGame);
    }
    else if (m.sb === 'moveEmitter') setEmitter(m.key, {x: m.x, y: m.y}).then(syncGame);
    else if (m.sb === 'part' && m.key === S.pick) openPart(m.i);
    else if (m.sb === 'moveParts' && instOf(m.key)) moveParts(instOf(m.key).prefab, m.moves);
    else if (m.sb === 'partLight' && instOf(m.key) && pfOf(instOf(m.key).prefab)?.parts?.[m.i]?.light) setPart(instOf(m.key).prefab, m.i, m.patch);
    else if (m.sb === 'dragLive') dragLive(m);
    else if (m.sb === 'box' && instOf(m.key) && BOXES.some(([k]) => k === m.k)) setPf(instOf(m.key).prefab, {[m.k]: m.box});
    else if (m.sb === 'pt' && instOf(m.key) && pfOf(instOf(m.key).prefab)?.pts?.[m.i]) setPt(instOf(m.key).prefab, m.i, m.pt);
    else if (m.sb === 'moveInst')
    {
        const a = isInst(m.key) ? adOf(instOf(m.key)?.prefab) : NO_AD;
        setInst(m.key, {x: m.x - a.x, y: m.y - a.y}).then(syncGame);
    }
    else if (m.sb === 'moveAnchor' && isInst(m.key) && instOf(m.key)) shiftAnchor(instOf(m.key).prefab, m.dx, m.dy);
    else if (m.sb === 'dropPrefab')
    {
        if (S.sel === null) return showWarn('還沒有場景');
        dropAt(m.id, m);
    }
    else if (m.sb === 'dismiss') panel.close();
    else if (m.sb === 'zone')
    {
        // 拖 zone＝改粒子內容：寫進發射點自己那份（還沒有就先整筆複製）
        const cur = defOf(emOf(m.key));
        if (cur) setEmitter(m.key, {def: {...structuredClone(cur), [m.k]: m.z}}).then(syncGame);
    }
    else if (m.sb === 'partZone' && instOf(m.key))
    {
        // 拖 prefab 粒子零件的 zone＝改那個粒子 id 的草稿副本
        const id = instOf(m.key).prefab, pid = partPid(id, m.i), cur = pDef(pid);
        if (cur) editPf(id, (pf, ps) => {ps[pid] = {...structuredClone(cur), [m.k]: m.z};});
    }
    else if (m.sb === 'moveLight') setLight(m.key, {x: m.x, y: m.y}).then(syncGame);
    else if (m.sb === 'radiusLight') setLight(m.key, {r: m.r, ...(m.dir !== undefined && {dir: m.dir})}).then(syncGame);
    else if (m.sb === 'arcLight') setLight(m.key, {arc: m.arc}).then(syncGame);
    else if (m.sb === 'key') onKey(m);
    else if (m.sb === 'ctx')
    {
        const b = frame.getBoundingClientRect(), at = {clientX: b.left + m.cx, clientY: b.top + m.cy};
        if (S.sel === null) return showWarn('還沒有場景');
        const onPart = m.part !== null && m.part !== undefined && m.part < (pfOf(instOf(S.pick)?.prefab)?.parts?.length ?? 0);
        // 空地＝放置面板；點到東西＝它的動作選單
        if (!m.key && !onPart)
        {
            document.querySelector('.ctxmenu')?.remove();
            return panel.open(at, {tx: m.tx, ty: m.ty, wx: m.wx, wy: m.wy});
        }
        panel.close();
        const items = [];
        if (emOf(m.key) || lightOf(m.key)) items.push(['複製', () => dupEffect(m.key)]);
        if (canCut(propOf(m.key))) items.push(['編輯圖片…', () => cutProp(m.key)]);
        items.push(...propRenameItems(propOf(m.key)));
        if (m.key && (isProp(m.key) || isEm(m.key) || isLight(m.key))) items.push(['組成 prefab…', () => composePrefab(m.key)], ...addToItems(m.key, at));
        if (m.key) items.push(...toItemMenu(m.key, at));
        // 選取的零件上按右鍵：所有選取的一起移
        if (onPart)
        {
            const id = instOf(S.pick).prefab, p = pfOf(id).parts[m.part];
            const idxs = selParts().includes(m.part) ? selParts() : [m.part];
            items.unshift([`移到場景（${idxs.length > 1 ? `選取的 ${idxs.length} 個零件` : `零件 ${m.part + 1}`}）`, () => partsToScene(S.pick, idxs)]);
            if (p.particle || p.light) items.unshift(['複製零件', () => dupPart(id, m.part)]);
        }
        if (m.key) items.push([`刪除 ${roleOf(m.key)?.id ?? m.key}`, () => deleteObj(m.key)]);
        menu(at, items);
    }
});

function reloadGame()
{
    S.ready = false;
    frame.src = '/?sandbox=1';
}

// ---------- 事件 ----------
$('btnUndo').onclick = undo;
$('btnRedo').onclick = redo;
$('chkGrid').checked = S.grid;
$('chkGrid').onchange = () => {S.grid = $('chkGrid').checked; ls.set(LS.grid, S.grid ? '1' : '0'); toGame({sb: 'grid', on: S.grid});};
$('chkAnchor').checked = S.anchor;
$('chkAnchor').onchange = () => {S.anchor = $('chkAnchor').checked; ls.set(LS.anchor, S.anchor ? '1' : '0'); toGame({sb: 'anchor', on: S.anchor});};
for (const k of ['lightIcon', 'particleIcon'])
{
    const el = $('chk' + k[0].toUpperCase() + k.slice(1));
    el.checked = S[k];
    el.onchange = () => {S[k] = el.checked; ls.set(LS[k], S[k] ? '1' : '0'); toGame(iconsMsg());};
}
// 測試互動：sandbox 把有 zone 的 prefab 實例建成可互動，照遊戲畫 hover（點擊照常編輯）
$('chkTest').onchange = () => {S.test = $('chkTest').checked; toGame({sb: 'test', on: S.test});};
$('btnHome').onclick = () => toGame({sb: 'home'});
$('btnReload').onclick = reloadGame;
$('btnTurn').onclick = (e) => {e.currentTarget.blur(); toGame({sb: 'turn'});};
$('btnReset').onclick = () => toGame({sb: 'reset'});
$('selMap').onchange = () => setField('map', $('selMap').value);
$('rngTime').oninput = () => {
    S.liveTime = hhmm(+$('rngTime').value);
    $('lblTime').textContent = S.liveTime;
    toGame({sb: 'time', t: S.liveTime});
};
$('rngTime').onchange = async () => {
    const t = hhmm(+$('rngTime').value);
    if (S.playing) {S.liveTime = t; return;}
    S.liveTime = null;
    await setField('time', t === DEFAULT_TIME ? undefined : t);
};
$('btnPlay').onclick = () => setPlaying(!S.playing);
$('selSpeed').onchange = () => toGame(playMsg());
$('chkAmb').onchange = () => setField('ambient', $('chkAmb').checked ? $('clrAmb').value : undefined);
$('clrAmb').oninput = () => $('chkAmb').checked && toGame({sb: 'ambient', color: $('clrAmb').value});
$('clrAmb').onchange = () => $('chkAmb').checked && setField('ambient', $('clrAmb').value);
addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.target.closest('dialog'))
    {
        e.preventDefault();
        document.activeElement?.blur();
        saveDraft();
        return;
    }
    if (e.target.closest('input, textarea, select, dialog')) return;
    if (onKey({key: e.key, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey})) e.preventDefault();
});

async function loadRefs()
{
    const json = await FS.tryDir(await FS.tryDir(await FS.tryDir(S.root, 'public'), 'assets'), 'json');
    const read = async (name) => {const fh = json && await FS.tryFile(json, name); return fh ? JSON.parse(await (await fh.getFile()).text()) : {};};
    S.refs = {roles: await read('role.json'), items: await read('item.json'), abilities: await read('ability.json'), anims: await read('anim.json'),
              fx: await read('fx.json'), particles: await read('particle.json'), local: await read('local.json'), usages: await read('usage.json')};
    S.maps = await scanMaps(await FS.tryDir(await FS.tryDir(S.root, 'public'), 'assets'));
}

// 排進寫檔佇列：讀完之前的編輯會等（store 的 root 還沒設好）
function setProject(root)
{
    S.root = root;
    S.draft = null;
    return queue(async () => {
        S.undo = [];
        S.redo = [];
        try {await loadRefs();}
        catch (e) {showWarn(`role.json／item.json 讀不了：${e.message}`);}
        try
        {
            S.data = await ST.load(root);
            // 一個場景都沒有：建一個（分頁不能新增場景；不進 undo）
            if (!Object.keys(S.data).length) gotData((await ST.edit(d => {d['場景'] = ST.newScene();})).data);
        }
        catch (e) {S.data = {}; showWarn(`${ST.FILE} 讀不了：${e.message}`);}
        try {S.prefabs = await ST.read(ST.PREFAB);}
        catch (e) {S.prefabs = {}; showWarn(`${ST.PREFAB} 讀不了：${e.message}`);}
        refresh();
    });
}
SH.onProject(setProject);
// 別的分頁 ↗ 跳過來（粒子／特效／圖片分頁的 prefab 引用）：選第一個放了這個 prefab 的場景、選起那個實例
SH.onGoto(async ([id] = []) => {
    if (!id || !await leaveDraft()) return;
    // 道具分頁「↗ 場景」：item:<道具>＝選第一個放了它的場景的道具實例；都沒有就放在目前場景（沒選＝第一個）中間
    if (id.startsWith(ITEM_DRAG)) return gotoItem(id.slice(ITEM_DRAG.length));
    const name = Object.keys(S.data).find(n => S.data[n].prefabs?.some(o => o.prefab === id));
    if (name === undefined) return showWarn(`prefab ${id} 還沒放在任何場景（畫面空地按右鍵放）`);
    select(name, false);
    S.pick = S.data[name].prefabs.find(o => o.prefab === id).key;
    refresh();
});
IC.onReload(() => renderIcons());   // 縮圖 prefab-<id>.png 重產後換新圖（icons.js 的 url 帶版本）
SH.onSaved((file) => {
    if (!S.root) return;
    if (file === ST.FILE) queue(async () => {S.data = await ST.read(); refresh();});
    else if (file === ST.PREFAB) queue(async () => {S.prefabs = await ST.read(ST.PREFAB); refresh();}).then(draftConflict);
    // particle.json：load 訊息帶整份給 sandbox，不重開；草稿碰過的粒子被改了要問
    else if (file === ST.PARTICLE) queue(async () => {await loadRefs(); refresh();}).then(draftConflict);
    else if (GAME_FILES.includes(file))
    {
        if (['role.json', 'item.json', 'ability.json', 'anim.json', 'fx.json', 'local.json', 'usage.json'].includes(file)) queue(async () => {await loadRefs(); refresh();}).then(() => file === 'item.json' && draftConflict());
        // 加了圖（包括「存檔…」存進 textures/）：sandbox 自己補載新 key，不重開；同 key 換內容要按重開
        if (file === 'textures.json') toGame({sb: 'textures'});
        else reloadGame();
    }
});
S.center = [12, 8];
renderDatalists({eases: easeNames()});
frame.src = '/?sandbox=1';
refresh();

// 給無頭測試用
window.__sc = {S, setProject, addScene, dupScene, renameScene, deleteScene, select, undo, redo, addRole, setRole, setEquip, deleteRole, pickRole, toggleHide, arm, toGame, addProp, setProp, deleteObj, nudge, bakeProp, folderTree, exportProp: (key) => exportProp(propOf(key)), srcSize, addLight, setLight, addEmitter, setEmitter, setField, setPlaying,
               addInst, setInst, newPrefab, deletePrefab, toggleFold, setPf, setPart, addPart, movePart, delPart, delParts, openPart, moveParts, setPartOn, toggleBoxSel, togglePartSel, togglePtSel, setPt, pselOf, saveDraft, dropDraft, changePartParticle, forkPartParticle, particleUsers, pDef, composePrefab, renamePrefab, dupPrefab, cutProp, cutPart, shiftAnchor, editHoverPoly,
               renameTex, deleteTex, texMenu, propRenameItems,addToPrefab, partsToScene, thumbFor, regenThumbs, addItemInst, instOf, itemEquip, addToItem, panel, dropAt, TL, IC, flush: () => S.q};
