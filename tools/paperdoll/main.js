import {History} from './history.js';
import * as PX from './pixels.js';
import {parseTable, gridNames} from './sepgrid.js';
import * as FS from '../common/fs.js';
import * as SH from '../common/shell.js';
import * as ST from '../common/settings.js';
import {WCLS} from '../common/settings.js';
import {equipFor, flatPart, unflatPart, handOf} from '../../src/core/equip.js';
import {DEPTH, BACK_DEPTH} from '../role/schema.js';
import {showWarn} from '../common/dom.js';
import {iconOf as iconOfT, ICON_DEF} from '../common/iconof.js';
import {FIG} from '../../src/data/mapcheck.js';

const TILE = 32;

const $ = (id) => document.getElementById(id);
const el = (tag, cls) => {const e = document.createElement(tag); if (cls) e.className = cls; return e;};
const RAD = Math.PI / 180;
const round = (v, n = 1000) => Math.round(v * n) / n;
const join = (path, name) => path ? `${path}/${name}` : name;

const cv = $('cv'), g = cv.getContext('2d');

// 世界座標 = 遊戲單位；每層畫面大小 = 像素 × L.scale（自動零件的 L.scale 就是 equip.scale）
const LAYER_SCALE = 0.25;
const S = {
    root: null,             // 工作資料夾：專案的 images/
    assets: null,           // 遊戲的 public/assets：{dir, json, roles}
    projSig: null,      // 上次存／開專案時整個畫布的內容，跟現在比對出有沒有沒存的修改
    layers: [],
    active: null,
    sel: new Set(),         // 多選（含主要那層 S.active）；S.active 不在裡面＝只選 S.active（別處直接換 S.active 時）
    selAnchor: null,        // Shift 範圍選的起點
    doll: {sex: 'm', head: true, hair: true, hand: true},
    view: {zoom: 2, px: 0, py: 0},
    mode: {type: 'move'},
    keys: new Set(),
};
const hist = new History();
let uid = 0;

const zoomK = () => S.view.zoom;
const status = (msg) => {$('status').textContent = msg;};

// ---------- 座標轉換 ----------

const scaleOf = (L) => S.mode.type === 'scale' ? S.mode.items.find(it => it.layer === L) ?? null : null;
const modeScale = (L) => scaleOf(L) ? [scaleOf(L).sx, scaleOf(L).sy]
                       : editSp()?.view === L ? editSp().vk : [1, 1];
const layerImg = (L) => S.mode.layer === L && S.mode.preview ? S.mode.preview : L.canvas;

function toWorld(L, px, py, [sx, sy] = modeScale(L))
{
    const img = layerImg(L), k = L.scale;
    const dx = (px - L.ox * img.width) * sx * k, dy = (py - L.oy * img.height) * sy * k;
    const c = Math.cos(L.a * RAD), s = Math.sin(L.a * RAD);
    return {x: L.x + dx * c - dy * s, y: L.y + dx * s + dy * c};
}

function toLocal(L, wx, wy, [sx, sy] = modeScale(L))
{
    const img = layerImg(L), k = L.scale;
    const dx = wx - L.x, dy = wy - L.y;
    const c = Math.cos(-L.a * RAD), s = Math.sin(-L.a * RAD);
    return {x: (dx * c - dy * s) / sx / k + L.ox * img.width, y: (dx * s + dy * c) / sy / k + L.oy * img.height};
}

function screenToWorld(e)
{
    const r = cv.getBoundingClientRect(), K = zoomK();
    return {x: (e.clientX - r.left - S.view.px) / K, y: (e.clientY - r.top - S.view.py) / K};
}

const corners = (L) => {
    const {width: w, height: h} = layerImg(L);
    return [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => toWorld(L, x, y));
};

// ---------- 圖層 ----------

function addLayer(img, name, dir, path)
{
    const src = PX.fromImage(img);
    const L = {id: ++uid, name, dir, path, src, ops: [], canvas: src, x: 0, y: 0, a: 0, ox: 0.5, oy: 1, scale: LAYER_SCALE,
               visible: true, opacity: 1, locked: false, save: true, proj: S.active?.proj ?? null};
    S.layers.push(L);
    select(L);
    status(`載入 ${name}.png`);
    return L;
}

const HEIR_KEYS = ['pool', 'poolId', 'glove', 'gloveId', 'tag'];

// 一次刪幾層＝一步 undo（清單＋接手標記的前後片）；刪到目前那層＝什麼都不選，否則只從多選拿掉
function removeLayers(list)
{
    list = list.filter(L => S.layers.includes(L));
    if (!list.length) return;
    const group = [hist.snapList(S)], seen = new Set();
    const keep = (M) => {
        if (seen.has(M)) return;
        seen.add(M);
        group.push(hist.snap(M, true), ...HEIR_KEYS.map(k => hist.snapProp(M, k)));
    };
    const lost = list.includes(S.active);
    for (const L of list) dropLayer(L, keep);
    hist.push({group});
    if (lost || !S.layers.includes(S.active)) Object.assign(S, {active: null, sel: new Set(), selAnchor: null});
    else S.sel = new Set([...S.sel].filter(M => S.layers.includes(M)));
    refreshAll();
}

const removeLayer = (L) => removeLayers([L]);

// Delete：選取的、跳過鎖定的
function deleteSelected()
{
    const list = selected(), del = list.filter(L => !L.locked), skip = list.length - del.length;
    if (!del.length) return void (list.length && status(`選取的 ${skip} 層都鎖定，沒有刪除`));
    removeLayers(del);
    status(`刪除 ${del.length} 個圖層${skip ? `（跳過 ${skip} 個鎖定）` : ''}`);
}

function dropLayer(L, keep)
{
    const m = S.mode, heir = poolHeir(L);
    if (heir) keep(heir);
    if (m.type === 'auto' && m.parts)
    {
        if (m.src === L) m.src = null;
        m.parts = m.parts.filter(p => p.C !== L);
        if (!m.parts.length) cancelMode();
        else
        {
            const drop = (list) => list.map(s => {const d = History.drop(s, L, true); return d && {...s, ...d};}).filter(Boolean);
            Object.assign(m, {snap: History.drop(m.snap, L, true), hist: drop(m.hist), fut: drop(m.fut)});
        }
    }
    else if (m.type === 'split' && (m.F === L || m.B === L)) m[m.F === L ? 'F' : 'B'] = null;
    else if (m.layer === L || m.items?.some(it => it.layer === L)) cancelMode();
    S.layers.splice(S.layers.indexOf(L), 1);
    if (heir) Object.assign(heir, L.pool && {pool: L.pool, poolId: L.poolId ?? L.name}, L.glove && {glove: L.glove, gloveId: L.gloveId}, L.tag && {tag: L.tag, poolId: L.poolId ?? L.name}, L.alt && {alt: L.alt});
}

// 合成一張新圖層放在最底層的位置；中心點的世界座標沿用最底層的，旋轉烘進像素
function mergeLayers(layers)
{
    cancelMode();
    const base = layers[0];
    const bake = layers.some(L => L.opacity < 1) && confirm('有半透明圖層，要烘入不透明度嗎？（取消＝照 100% 合併）');
    const {big, minX, minY, k} = flatten(layers, bake);
    hist.push(hist.snapList(S));
    const L = {id: ++uid, name: `${base.name}-merged`, dir: base.dir, path: base.path, src: big, ops: [], canvas: big,
               x: base.x, y: base.y, a: 0, ox: (base.x - minX) / k / big.width, oy: (base.y - minY) / k / big.height, scale: k,
               visible: true, opacity: 1, locked: false, save: true, proj: base.proj};
    const i = S.layers.indexOf(base);
    S.layers = S.layers.filter(M => !layers.includes(M));
    S.layers.splice(i, 0, L);
    select(L);
    status(`合併 ${layers.length} 個圖層 → ${L.name}`);
}

// ops 跟 canvas 都不會被就地修改，直接共用參照；複本不算自動拆出的零件，也不帶人偶標記（同部位只能一層）、pool、女版
function cloneAbove(L, name, below = false)
{
    const {auto, autoSrc, splitSrc, tag, pool, poolId, alt, ...rest} = L;
    const C = {...rest, id: ++uid, name};
    S.layers.splice(S.layers.indexOf(L) + (below ? 0 : 1), 0, C);
    return C;
}

function toBottom(L)
{
    S.layers.splice(S.layers.indexOf(L), 1);
    S.layers.unshift(L);
    return L;
}

function duplicateLayer()
{
    const L = S.active;
    if (!L) return showWarn('先選一個圖層');
    cancelMode();
    hist.push(hist.snapList(S));
    const C = cloneAbove(L, `${L.name}-copy`);
    select(C);
    status(`複製圖層 ${L.name} → ${C.name}`);
}

let poseClip = null;

function copyPose()
{
    const L = S.active;
    if (!L) return;
    const {x, y, scale, a, ox, oy} = L;
    poseClip = {x, y, scale, a, ox, oy};
    refreshProps();
    status(`複製 ${L.name} 的擺放`);
}

// 直接寫數字、不走 setOrigin：setOrigin 會補償 x／y，就貼不准了
function pastePose()
{
    const L = S.active;
    if (!canPastePose(L)) return;
    const G = unpinned(linked(L)), H = hairOf(autoOwner(L) ?? L), HG = H ? unpinned(linked(H)) : [], b = {x: L.x, y: L.y, scale: L.scale};
    hist.push({group: [...G, ...HG].map(M => hist.snap(M))});
    for (const M of G) Object.assign(M, poseClip);
    const k = L.scale / b.scale;
    for (const M of HG) Object.assign(M, {scale: round(M.scale * k, 10000), x: round(L.x + (M.x - b.x) * k), y: round(L.y + (M.y - b.y) * k)});
    autoTouch(L);
    refreshAll();
    status(`貼上擺放到 ${L.name}`);
}

const canPastePose = (L) => !!(L && poseClip && S.mode.type === 'move' && !pinned(L));

function mergeDown()
{
    const L = S.active, below = S.layers[S.layers.indexOf(L) - 1];
    if (!L || !below) return showWarn('向下合併需要選取的圖層下面還有一層');
    if (!L.visible || !below.visible) return showWarn('向下合併需要兩層都顯示');
    if (L.locked || below.locked) return showWarn('有鎖定的圖層，不能合併');
    mergeLayers([below, L]);
}

function mergeVisible()
{
    const layers = S.layers.filter(L => L.visible && !L.locked);
    if (layers.length < 2) return showWarn('顯示中、沒鎖定的圖層不到兩層');
    mergeLayers(layers);
}

function closeAll()
{
    if (!S.layers.length) return;
    if (isUnsaved() && !confirm('目前有沒存的修改，要放棄嗎？')) return;
    cancelMode();
    hist.undos.length = hist.redos.length = 0;
    Object.assign(S, {layers: [], active: null, projSig: null});
    refreshAll();
    status('已關閉');
}

// ---------- 參考人偶：圖層標成 男／女 的 髮／頭／身體（tag＝m-hair…）或不分男女的手（tag＝handF／handB），切換時批次改顯示（跟 👁 一樣不進 undo） ----------

const DOLL_SEX = {m: '男', f: '女'}, DOLL_PART = {hair: '髮', head: '頭', body: '身體'};
const DOLL_HAND = {handF: '前手', handB: '後手'};
// [性別（手是 null）, 部位]
const dollKey = (tag) => {const i = tag.indexOf('-'); return [i < 0 ? null : tag.slice(0, i), tag.slice(i + 1)];};
const dollBadge = (tag) => {const [s, p] = dollKey(tag); return s ? (s === 'm' ? '♂' : '♀') + DOLL_PART[p][0] : DOLL_HAND[p];};

// 自動護具零件的標示：看 auto.key 算、只顯示；前後片沒有 auto，從原頭盔層找
const ARMOR_BADGE = {helmet: ['盔', '頭盔'], armor: ['甲', '胸甲'], boots: ['靴', '靴子']};

function armorBadge(L)
{
    const g = splitNew(L), b = ARMOR_BADGE[(g?.O ?? L).auto?.key];
    if (!b) return null;
    const [s, n] = L === g?.F ? ['前', '（前片）'] : L === g?.B ? ['後', '（後片）'] : ['', ''];
    return Object.assign(el('span', 'tag armor'), {textContent: b[0] + s, title: `自動護具：${b[1]}${n}`});
}

// 前後片一組只有一個人偶標記：記在原圖，原圖刪掉時交給前片（removeLayer）
const dollHome = (L) => {const g = splitNew(L), Ms = g ? [g.O, g.F, g.B].filter(Boolean) : [L]; return Ms.find(M => M.tag) ?? Ms[0];};

// 舊專案的標記可能貼在前片／後片：搬回 dollHome，沒有原圖就用去掉 -front／-back 的名字對條目
function dollHomeFix(layers)
{
    for (const L of layers.filter(M => M.tag))
    {
        const g = splitNew(L);
        if (!g) continue;
        const H = g.O ?? g.F ?? g.B;
        if (L !== H)
        {
            H.tag ??= L.tag;
            delete L.tag;
        }
        if (!g.O) H.poolId ??= L.name.replace(/-(front|back)$/, '');
    }
}

function setTag(L, tag)
{
    const undo = tag in DOLL_HAND && hist.snapList(S), order = [...S.layers], H = dollHome(L);
    for (const M of [...S.layers.filter(M => M.tag === tag), ...linked(L)]) delete M.tag;
    if (tag) H.tag = tag;
    else if (!poolHome(L).pool) for (const M of linked(L)) delete M.poolId;
    if (undo)
    {
        dollStack(H);
        if (order.some((M, i) => M !== S.layers[i])) hist.push({group: [undo]});
    }
    refreshAll();
}

const dollRank = (M) => {const p = dollKey(linked(M).find(o => o.tag).tag)[1]; return M === splitNew(M)?.B ? BACK_DEPTH[p] ?? DEPTH.back : DEPTH[p];};

// 標手、拆手的當下照遊戲深度插進其他人偶層之間（之後可以自己拖，非人偶層不動）；沒有其他人偶就留在原處
function dollStack(L)
{
    const T = linked(L).find(M => M.tag);
    if (!T || !(dollKey(T.tag)[1] in DOLL_HAND)) return;
    const g = splitNew(T), Ms = g ? [g.B, g.F, g.O].filter(Boolean) : [T];
    const rank = new Map(S.layers.filter(M => linked(M).some(o => o.tag)).map(M => [M, dollRank(M)]));
    const i0 = S.layers.indexOf(g?.O ?? T), home = i0 - Ms.filter(M => S.layers.indexOf(M) < i0).length;
    S.layers = S.layers.filter(M => !Ms.includes(M));
    for (const M of Ms)
    {
        const on = S.layers.filter(o => rank.has(o)), next = on.find(o => rank.get(o) > rank.get(M)), last = on.at(-1);
        S.layers.splice(next ? S.layers.indexOf(next) : last ? S.layers.indexOf(last) + 1 : home, 0, M);
    }
}

function dollShow()
{
    for (const L of S.layers)
    {
        if (!L.tag) continue;
        const [s, p] = dollKey(L.tag);
        const on = (!s || s === S.doll.sex) && (p !== 'hair' || S.doll.hair) && (p !== 'head' || S.doll.head) && (!(p in DOLL_HAND) || S.doll.hand), g = splitNew(L);
        // 拆了前後片的人偶顯示的是前後片，原圖一直藏著
        if (g)
        {
            if (g.O) g.O.visible = false;
            for (const M of [g.F, g.B]) if (M) M.visible = on;
        }
        else L.visible = on;
    }
}

// 女版：L.alt＝沒顯示的那個性別的 {sex, scale, x, y}（有女版才有，a/ox/oy 男女共用）；性別換了就跟顯示中的數字對調
const ALT_F = ['scale', 'x', 'y'];
const otherSex = (s) => s === 'f' ? 'm' : 'f';
function altSync()
{
    for (const L of S.layers)
    {
        if (L.alt?.sex !== S.doll.sex || handPinned(L)) continue;
        const cur = {sex: otherSex(S.doll.sex), ...pickKeys(L, ALT_F)};
        autoPlace({P: {}, C: L}, L.alt);
        L.alt = cur;
    }
}

// 沒女版的自動零件：同一組基準換到新身體（遊戲數字不變）
function baseMove(L, from, to)
{
    const {x, y} = sexMove(autoP(L), pickKeys(L, ALT_F), from, to);
    autoShift(L, x, y);
}

// 換了性別：有女版的兩組對調、沒女版的換身體，skip＝已經還原好的那組
function sexSwap(from, skip = null)
{
    altSync();
    for (const L of S.layers) if (femAuto(L) && !L.alt && L.auto.gid !== skip) baseMove(L, from, S.doll.sex);
}

const placeSig = (Ls) => JSON.stringify(Ls.map(L => pickKeys(L, ALT_F)));

// 數字是零件自己的，換性別不讀全域；自動模式正在調的那組有變記一步模式內 undo（連性別一起退），
// 模式外有零件或手動層動到才記一筆全域 undo（連性別一起退），模式內其他組不記
function setDoll(d)
{
    const m = S.mode, auto = m.type === 'auto', from = S.doll.sex, change = d.sex && d.sex !== from;
    const parts = change && auto ? (m.parts ?? []).filter(p => AUTO_SEXED.includes(p.P.kind)) : [];
    const before = parts.length && autoState(m), sig = placeSig(autoLayers(parts));
    const Ls = change ? S.layers.filter(L => femAuto(L) || L.alt).flatMap(linked) : [], sig0 = placeSig(Ls);
    const undo = !auto && {group: [hist.snapList(S), ...Ls.map(L => hist.snap(L)), hist.snapProp(S.doll, 'sex')]};
    Object.assign(S.doll, d);
    dollShow();
    if (change) sexSwap(from);
    autoSet(S.auto);
    if (before && placeSig(autoLayers(parts)) !== sig) autoStep(m, before);
    if (undo && placeSig(Ls) !== sig0) hist.push(undo);
    refreshAll();
}

// 有對到 part.json 同名條目（poolId ?? 圖層名、kind 跟標記一樣）的人偶照條目擺好、鎖擺放（點不到、不能拖／轉／縮放、屬性欄停用），
// refreshAll 每次重擺、不進 undo；女的套 f，頭／頭髮掛在同性別參考身體的 neck；對不到的照舊手動擺。圖層像素跟遊戲 PNG 不一樣大只警告
let dollParts = {}, dollTex = new Map();
const dollSize = new Map();
const dollEntry = (L) => {const e = L.tag && dollParts[L.poolId ?? L.name]; return e && e.kind === dollKey(L.tag)[1] ? e : null;};
const pinned = (L) => !!dollEntry(dollHome(L));
// 鎖住的人偶手是唯讀參考：數字照條目（女模式是 f），不能有女版、不能存 pool
const handPinned = (L) => linked(L).some(M => M.tag && dollKey(M.tag)[1] in DOLL_HAND && dollEntry(M));
const unpinned = (G) => G.filter(M => !pinned(M));

// 存讀換算用的 body：同性別參考身體對到的條目，沒有退回 body-man／body-woman
function dollBody(parts, sex)
{
    const L = S.layers.find(M => M.tag === `${sex}-body`), e = L && parts[L.poolId ?? L.name];
    return equipFor(e?.kind === 'body' ? e : parts[PIVOT_BODY[sex]], sex);
}

// 有參考身體但沒同步的性別，存檔確認框提醒
const dollNote = (parts, sexes) => [...new Set(sexes)].filter(s => S.layers.some(L => L.tag === `${s}-body` && parts[L.poolId ?? L.name]?.kind !== 'body'))
    .map(s => `參考${DOLL_SEX[s]}身體沒同步，照 ${PIVOT_BODY[s]} 換算`);

async function dollLoad()
{
    if (!S.assets) return;
    dollParts = await readParts();
    dollTex = await texKeys();
    dollSize.clear();
}

// 不能自動調成遊戲 PNG 大小的原因（空字串＝可以）；[W, H]＝調之前的尺寸
function dollFitBlock(L, z, W, H)
{
    const g = splitNew(L), last = L.ops.at(-1);
    if (L.auto || autoOwner(L)) return '自動零件要改存檔%';
    if (linked(L).some(hasPaint)) return '有像素修補';
    if (last?.sg && !last.dollFit) return '手動縮放過，要先縮回 100%';
    return g && splitScaleBlock(g) || (Math.abs(H * z.w / W - z.h) > 1 ? '長寬比不同' : '');
}

const dollFitSrc = (L) => {const o = L.ops.at(-1); return o?.dollFit ? [o.sw, o.sh] : [L.canvas.width, L.canvas.height];};

// 對到條目就用一步 dollFit 縮放（最後一步、sg：前後片的 mask 插在它前面）調成遊戲 PNG 大小，跟位置一樣每次同步、不進 undo；對不到條目（含拿掉標記）就維持目前大小
function dollFit(L, e)
{
    const had = L.ops.at(-1)?.dollFit ? L.ops.at(-1) : null, g = splitNew(L);
    if (S.mode.type !== 'move' || !e || g && L !== g.O) return;
    const z = dollPng(e.sprite);
    if (!z) return;
    const [W, H] = dollFitSrc(L), want = !dollFitBlock(L, z, W, H) && (z.w !== W || z.h !== H) ? z : null;
    if (want ? had?.w === want.w && had?.h === want.h : !had) return;
    L.ops = [...had ? L.ops.slice(0, -1) : L.ops, ...want ? [{type: 'xform', sx: 0, sy: 0, sw: W, sh: H, w: want.w, h: want.h, smooth: true, sg: true, dollFit: true}] : []];
    L.canvas = PX.replay(L.src, L.ops);
    if (g) splitSync(L);
}

function dollSync()
{
    for (const L of S.layers)
    {
        const e = dollEntry(L);
        dollFit(L, e);
        if (!e) continue;
        const s = dollKey(L.tag)[0] ?? S.doll.sex, p = equipFor(e, s), q = e.kind === 'body' ? p : flatPart(p, dollBody(dollParts, s), PART_NODE[e.kind]);
        for (const M of linked(L)) Object.assign(M, {scale: q.scale ?? 1, x: round(q.x ?? 0), y: round(q.y ?? 0), a: round(q.a ?? 0, 10), ox: q.ox ?? 0.5, oy: q.oy ?? 1});
    }
}

// 遊戲 PNG 的尺寸第一次用到才讀，讀完重畫圖層列
function dollPng(key)
{
    if (dollSize.has(key)) return dollSize.get(key);
    dollSize.set(key, null);
    texSize(key, dollTex).then(z => {if (z) {dollSize.set(key, z); refreshAll();}}).catch(() => {});
    return null;
}

function dollWarn(L)
{
    const e = dollEntry(L), id = L.poolId ?? L.name;
    const k = dollKey(L.tag)[1], hand = DOLL_HAND[k];
    if (!e) return `part.json 沒有同名的${hand ?? DOLL_PART[k]}條目 ${id}，沒同步、照舊手動擺${hand ? `（手要用整張圖，圖層名 ${k}）` : ''}`;
    const z = dollPng(e.sprite), {width: w, height: h} = L.canvas;
    if (!z || z.w === w && z.h === h) return '';
    const why = dollFitBlock(L, z, ...dollFitSrc(L));
    return `圖 ${w}×${h} 跟遊戲的 ${e.sprite}.png ${z.w}×${z.h} 不一樣大，scale 對不上${why ? `（沒自動調：${why}）` : ''}`;
}

function dollTagEl(L)
{
    const H = dollHome(L), w = dollWarn(H);
    return Object.assign(el('span', 'tag ' + (dollKey(H.tag)[0] ?? 'hand')), {textContent: dollBadge(H.tag) + (w ? '⚠' : ''),
        title: ['參考人偶（右鍵改標記）', pinned(H) && `照 part.json 的 ${H.poolId ?? H.name} 擺放、鎖住，去部位／試穿分頁改`, w].filter(Boolean).join('\n')});
}

const dollSig = () => JSON.stringify([dollBody(dollParts, 'm'), dollBody(dollParts, 'f'), ...S.layers.map(dollEntry)]);

// 女版：護具／服飾的自動零件、標了衣服／鞋子／前後手 pool 的手動層，有女版就有 L.alt；
// 能新增的只有這些，其他層有女版（例如之後取消了 pool）只能刪除
const FEM_POOL = ['hat', 'cloth', 'shoes', 'handF', 'handB'];
const femAuto = (L) => AUTO_SEXED.includes(autoP(L)?.kind);
const femAble = (L) => femAuto(L) || FEM_POOL.includes(L.pool);
const hasFem = (L) => !!L.alt;
// 用女版設定拆的自動零件（含前後片）：只有一組，不能新增女版；存檔照樣當「沒有女版」（寫基準、刪 f）
const femLocked = (L) => (autoOwner(L) ?? L).auto?.sex === 'f';

// 新增：自動零件套女版那組（設定分頁的女版數字），手動層從基準複製；刪除：回到基準（女模式換到女身體）。一筆全域 undo
function setFem(L, on)
{
    cancelMode();
    hist.push({group: [hist.snapList(S), ...linked(L).map(M => hist.snap(M))]});
    if (femAuto(L))
    {
        const P = autoP(L), cur = pickKeys(L, ALT_F), female = S.doll.sex === 'f';
        if (on)
        {
            const nums = pickKeys(S.auto.f[P.key], ALT_F);
            L.alt = female ? {sex: 'm', ...pickKeys(sexMove(P, cur, 'f', 'm'), ALT_F)} : {sex: 'f', ...nums};
            if (female) autoPlace({P, C: L}, nums);
        }
        else
        {
            const {alt} = L;
            delete L.alt;
            if (female) autoPlace({P, C: L}, pickKeys(sexMove(P, alt, 'm', 'f'), ALT_F));
        }
    }
    else if (on) L.alt = {sex: otherSex(S.doll.sex), ...pickKeys(L, ALT_F)};
    else
    {
        if (L.alt.sex === 'm') autoPlace({P: {}, C: L}, L.alt);
        delete L.alt;
    }
    status(`${L.name} ${on ? '新增' : '刪除'}女版`);
    refreshAll();
}

// 母子選單：標記（人偶）／pool 部位（L.pool，跟人偶標記分開、數量不限）／女版，母選項顯示目前的值
function tagMenu(e, L)
{
    e.preventDefault();
    const tags = [[null, '無'], ...Object.entries(DOLL_SEX).flatMap(([s, sn]) => Object.entries(DOLL_PART).map(([p, pn]) => [`${s}-${p}`, `${sn}：${pn}`])), ...Object.entries(DOLL_HAND)];
    const pools = [[null, '無'], ...Object.entries(POOL_KIND)];
    const sub = (list, cur, set) => list.map(([k, n]) => [`${k === cur ? '✔ ' : ''}${n}`, () => set(k)]);
    const pool = poolHome(L).pool, F = femHome(L), tag = dollHome(L).tag ?? null;
    ctxMenu(e.clientX, e.clientY, [
        [`標記：${tags.find(([k]) => k === tag)[1]}`, sub(tags, tag, (k) => setTag(L, k))],
        [`pool：${POOL_KIND[pool] ?? '無'}`, sub(pools, pool ?? null, (k) => setPool(L, k))],
        [`手套：${GLOVE_KIND[gloveHome(L).glove] ?? '無'}`, sub([[null, '無'], ...Object.entries(GLOVE_KIND)], gloveHome(L).glove ?? null, (k) => setGlove(L, k))],
        ...handPinned(F) ? [] : hasFem(F) ? [['女版：有', [['刪除', () => setFem(F, false)]]]] : femAble(F) && !femLocked(F) ? [['女版：無', [['新增', () => setFem(F, true)]]]] : [],
    ]);
}

function select(L)
{
    const m = S.mode;
    if (m.type === 'auto' ? !autoKeeps(m, L) : m.layer && m.layer !== L || m.items?.length > 1) leaveMode();
    S.active = L;
    S.sel = new Set(L ? [L] : []);
    S.selAnchor = L;
    refreshAll();
}

// 選取的圖層（照圖層順序），只在記憶體、不存專案；被刪掉的自然不在 S.layers 裡
const selected = () => !S.active ? [] : S.sel.has(S.active) ? S.layers.filter(L => S.sel.has(L)) : [S.active];
const multi = () => selected().length > 1;

// 一起搬的圖層：鎖定的、照 part.json 擺放的跳過；own＝沒跳過的那幾層（拖完寫回自動預設用）
function moveSet(list)
{
    const own = list.filter(M => !M.locked && !pinned(M));
    return {G: [...new Set(own.flatMap(M => unpinned(withHair(M))))], own, skip: list.length - own.length};
}

// 圖層列點擊：Shift＝從上次點的選到這列、Ctrl＝加選／取消這列、普通點＝只選它；最後點的＝主要那層
function selectClick(e, L)
{
    if (!e.shiftKey && !e.ctrlKey) return select(L);
    const m = S.mode;
    if (m.type !== 'move' && m.type !== 'sl') leaveMode();
    const anchor = S.layers.includes(S.selAnchor) ? S.selAnchor : S.active;
    if (e.shiftKey && anchor)
    {
        const [i, j] = [S.layers.indexOf(anchor), S.layers.indexOf(L)].sort((a, b) => a - b);
        S.sel = new Set([...(e.ctrlKey ? selected() : []), ...S.layers.slice(i, j + 1)]);
        S.active = L;
    }
    else
    {
        const cur = new Set(selected());
        if (cur.has(L) && cur.size > 1)
        {
            cur.delete(L);
            if (S.active === L) S.active = S.layers.filter(M => cur.has(M)).at(-1);
        }
        else {cur.add(L); S.active = L;}
        S.sel = cur;
        S.selAnchor = L;
    }
    refreshAll();
}

function pick(w, only = null)
{
    for (let i = S.layers.length - 1; i >= 0; i--)
    {
        const L = S.layers[i];
        if (!L.visible || L.locked || pinned(L) || (only && !only.includes(L))) continue;
        const p = toLocal(L, w.x, w.y, [1, 1]);
        if (PX.alphaAt(L.canvas, p.x, p.y) > 0) return L;
    }
    return null;
}

// 框選：空白處拖出的世界矩形碰到哪幾層的不透明像素（跳過的層同 pick），像素在按下時抓一次
function bandStart(w, add)
{
    const layers = S.layers.filter(L => L.visible && !L.locked && !pinned(L))
        .map(L => ({L, d: L.canvas.getContext('2d').getImageData(0, 0, L.canvas.width, L.canvas.height).data}));
    return {type: 'selBand', a: w, b: w, add, layers, hits: []};
}

function bandHits(d)
{
    const x0 = Math.min(d.a.x, d.b.x), x1 = Math.max(d.a.x, d.b.x), y0 = Math.min(d.a.y, d.b.y), y1 = Math.max(d.a.y, d.b.y);
    const inBand = (p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    return d.layers.filter(({L, d: px}) => {
        const W = L.canvas.width, H = L.canvas.height;
        const cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => toLocal(L, x, y, [1, 1]));
        const u0 = Math.max(0, Math.floor(Math.min(...cs.map(c => c.x)))), u1 = Math.min(W - 1, Math.ceil(Math.max(...cs.map(c => c.x))));
        const v0 = Math.max(0, Math.floor(Math.min(...cs.map(c => c.y)))), v1 = Math.min(H - 1, Math.ceil(Math.max(...cs.map(c => c.y))));
        const straight = L.a % 360 === 0;
        for (let v = v0; v <= v1; v++)
            for (let u = u0; u <= u1; u++)
                if (px[(v * W + u) * 4 + 3] && (straight || inBand(toWorld(L, u + .5, v + .5, [1, 1])))) return true;
        return false;
    }).map(h => h.L);
}

// 直接框＝換成框到的、Ctrl＝加選；框到 0 層不動；主要那層＝框到的最上面那層
function bandSelect(hits, add)
{
    if (!hits.length) return;
    S.sel = new Set([...(add ? selected() : []), ...hits]);
    S.active = S.selAnchor = hits.at(-1);
    refreshAll();
}

// 畫面永遠是「原圖 + 依序重播 ops」；相鄰的 xform（裁切／縮放／trim）合成一步，從原圖只取樣一次
function pushOp(L, op)
{
    const last = L.ops.at(-1);
    if (op.type === 'xform' && last?.type === 'xform') L.ops = [...L.ops.slice(0, -1), PX.compose(last, op)];
    else if (op.type === 'alpha' && last?.type === 'alpha') L.ops = [...L.ops.slice(0, -1), {type: 'alpha', t: Math.max(last.t, op.t)}];
    else L.ops = [...L.ops, op];
    L.canvas = PX.replay(L.src, L.ops);
}

// 裁切後讓內容留在原地：新圖的中心點對應舊圖的 (x + ox*w, y + oy*h)
function applyCrop(L, x, y, w, h)
{
    const p = toWorld(L, x + L.ox * w, y + L.oy * h, [1, 1]);
    pushOp(L, {type: 'xform', sx: x, sy: y, sw: w, sh: h, w, h});
    Object.assign(L, {x: p.x, y: p.y});
}

const trimT = () => Math.min(255, Math.max(1, Math.round(+$('trimT').value || 1)));

function trimLayer(L)
{
    const b = PX.opaqueBounds(L.canvas, trimT());
    if (!b || (b.w === L.canvas.width && b.h === L.canvas.height)) return false;
    hist.record(L);
    applyCrop(L, b.x, b.y, b.w, b.h);
    return true;
}

// ---------- 分離 ----------
// 沒連在一起的塊（透明縫隙 ≤ gap 的併成一塊，PX.blobGroups()）各拆成一層，原圖層藏起來；每層步驟 [...原步驟, blobs{t, pts}, xform(裁到剛好)]，從原圖只取樣一次
// pts＝併進這塊的每個原始塊的種子，keepBlobs 重播就決定結果，所以 min／gap 不進步驟；名字 原名-1…照位置（上到下、左到右），-1 在最上面

function sepBlock(L)
{
    if (L.auto || autoOwner(L)) return `${L.name} 是自動拆出的零件，不能分離`;
    if (splitGroup(L)) return `${L.name} 是前後片那一組，不能分離`;
    if (pinned(L)) return `${L.name} 照 part.json 擺放，不能分離`;
    if (!L.visible) return '選取的圖層隱藏中，先打開顯示';
    return '';
}

// 一列＝上緣在第一塊中線以上的；列裡由左到右
function sepOrder(list)
{
    const rows = [];
    for (const b of [...list].sort((a, b) => a.y - b.y || a.x - b.x))
    {
        const r = rows.at(-1);
        if (r && b.y <= (r[0].y + r[0].y1) / 2) r.push(b);
        else rows.push([b]);
    }
    return rows.flatMap(r => r.sort((a, b) => a.x - b.x));
}

// 預覽時改的名字記在塊上（b.name），重新算時照種子點對回去：照舊順序，舊塊的名字給第一個含它種子點的新塊（併塊＝前面那塊的名字、拆塊＝前面那塊沿用）
function sepCalc(m)
{
    const {min, gap} = ST.get('sep'), all = PX.blobGroups(m.layer.canvas, m.t = trimT(), gap);
    const prev = (m.kept ?? []).filter(b => b.name), key = ([x, y]) => `${x},${y}`;
    m.kept = sepOrder(all.filter(b => b.n >= min));
    m.dropped = all.filter(b => b.n < min);
    const used = new Set();
    for (const b of m.kept)
    {
        const ks = new Set(b.pts.map(key)), o = prev.find(p => !used.has(p) && p.pts.some(q => ks.has(key(q))));
        if (o) {b.name = o.name; used.add(o);}
    }
    return sepGrid(m);
}

// 名稱表（sepgrid.js）：貼上的文字只記在記憶體（離開模式還在、重新整理就沒了）；套上的名字在 b.grid，雙擊改的 b.name 優先
let sepTable = '';

function sepGrid(m)
{
    const g = gridNames(m.kept, parseTable(sepTable));
    for (const b of m.kept)
    {
        const n = g.names.get(b);
        n ? b.grid = n : delete b.grid;
    }
    m.grid = g;
    return m;
}

const sepName = (m, b) => b.name ?? b.grid ?? `${m.layer.name}-${m.kept.indexOf(b) + 1}`;

// 預覽時塊的名字：清空＝回到預設；跟其他塊（含預設名）或已有圖層撞名擋
function sepRename(m, b, raw)
{
    const to = raw.trim();
    if (!to) {delete b.name; return true;}
    if (to === sepName(m, b)) return true;
    const dup = m.kept.some(o => o !== b && sepName(m, o) === to) || S.layers.some(M => M.name === to);
    if (dup) return showWarn(`已經有 ${to} 了，沒有改名`), false;
    b.name = to;
    return true;
}

// 雙擊點到的塊（框重疊時選面積最小的）
function sepHit(m, w)
{
    const p = toLocal(m.layer, w.x, w.y), area = (b) => (b.x1 - b.x + 1) * (b.y1 - b.y + 1);
    const hits = m.kept.filter(b => p.x >= b.x && p.x < b.x1 + 1 && p.y >= b.y && p.y < b.y1 + 1);
    return hits.sort((a, b) => area(a) - area(b))[0] ?? null;
}

function sepEdit(m, b)
{
    const p = toWorld(m.layer, b.x, b.y), K = zoomK(), r = cv.getBoundingClientRect(), sr = $('stage').getBoundingClientRect();
    const inp = Object.assign(el('input'), {value: sepName(m, b), id: 'sepName'});
    inp.style.cssText = `position:absolute;left:${r.left - sr.left + S.view.px + p.x * K}px;top:${r.top - sr.top + S.view.py + p.y * K}px;transform:translateY(-100%);width:12em;z-index:5`;
    let done = false;
    const end = (ok) => {
        if (done) return;
        done = true;
        inp.remove();
        if (ok && S.mode === m) sepRename(m, b, inp.value);
        dirty();
    };
    inp.onpointerdown = (e) => e.stopPropagation();
    inp.onblur = () => end(true);
    inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') end(true);
        else if (e.key === 'Escape') end(false);
    };
    $('stage').append(inp);
    inp.focus();
    inp.select();
}

function sepApply(m)
{
    const L = m.layer, list = m.kept;
    if (list.length < 2) return status(list.length ? '只有一塊，用「裁到剛好」就好' : '沒有內容'), false;
    const names = list.map(b => sepName(m, b));
    const dup = names.find((n, i) => names.indexOf(n) !== i || S.layers.some(M => M.name === n));
    if (dup) return showWarn(`${dup} 重名了，先改名再確定`), false;
    hist.push({group: [hist.snapList(S), hist.snap(L, true)]});
    const made = list.map((b, i) => {
        const C = cloneAbove(L, names[i]);
        delete C.glove;
        delete C.gloveId;
        const w = b.x1 - b.x + 1, h = b.y1 - b.y + 1;
        const op = {type: 'blobs', t: m.t, pts: b.pts}, xo = {type: 'xform', sx: b.x, sy: b.y, sw: w, sh: h, w, h};
        const p = toWorld(L, b.x + L.ox * w, b.y + L.oy * h, [1, 1]);
        return Object.assign(C, {ops: [...L.ops, op, xo], canvas: PX.xform(PX.keepBlobs(L.canvas, op), xo), x: p.x, y: p.y, visible: true});
    });
    L.visible = false;
    S.active = made[0];
    status(`分離 ${L.name} → ${made.length} 層${m.dropped.length ? `，丟掉 ${m.dropped.length} 塊碎屑` : ''}`);
    return true;
}

function drawSep(m, L, K)
{
    const box = (b) => poly([[b.x, b.y], [b.x1 + 1, b.y], [b.x1 + 1, b.y1 + 1], [b.x, b.y1 + 1]].map(([x, y]) => toWorld(L, x, y)));
    g.setLineDash([3 / K, 3 / K]);
    g.strokeStyle = 'rgba(170,170,170,.9)';
    for (const b of m.dropped) box(b);
    g.setLineDash([]);
    g.strokeStyle = '#0f0';
    for (const b of m.kept) box(b);
    g.font = `bold ${12 / K}px sans-serif`;
    g.textBaseline = 'bottom';
    g.lineWidth = 3 / K;
    m.kept.forEach((b, i) => {
        const p = toWorld(L, b.x, b.y);
        g.strokeStyle = '#000';
        const s = b.name ?? b.grid ?? String(i + 1);
        g.strokeText(s, p.x, p.y - 1 / K);
        g.fillStyle = '#0f0';
        g.fillText(s, p.x, p.y - 1 / K);
    });
    g.lineWidth = 1 / K;
}

// ---------- 自動模式 ----------
// 整張 AI 原圖（綠底、零件各在一個象限）拆成零件圖層：清除透明 → 移除綠色 → 只留自己的塊 → 裁到零件的範圍 → 縮放
// 零件可能跨過中線，所以不切象限：去綠後分連通塊，依重心歸到象限，零件範圍＝它所有塊的外接矩形；
// 範圍會跟別的塊重疊（左上戴頭盔的頭，下巴伸進護甲的範圍），所以裁切前先清掉不是自己的塊（左上沒人認領，整塊丟掉）
// 左上的頭盔常跟護甲黏成一塊（重心落到左上，護甲整個被丟掉）：四個象限湊不齊就逐步加侵蝕量重分（最多 AUTO_ERODE px），侵蝕量記在 blobs 步驟上
// 數字記在 localStorage，也跟著專案設定存讀；x/y 是遊戲單位
// kind：'armor'（護具，上面那套）／'weapon'（透明底的單把武器：清除透明 → 去雜點 → 裁到剛好 → 縮放，只有一個零件，多調 a/ox/oy）
//       'head'（透明底、左光頭右頭髮、臉是綠洞：去綠後照重心在中線左右分，只有一邊有塊就全當頭；兩個零件各自 存檔%，連動（headLink）時頭髮跟著頭（hairRow）；
//               零件自動標 pool 的 head／hair，存走「存到 pool」，頭像在角色編輯器由頭+髮產生）

const RG_F = {rgH1: 'h1', rgH2: 'h2', rgS1: 's1', rgS2: 's2', rgV1: 'v1', rgV2: 'v2', rgRgbThr: 'rgbThr', rgGrow: 'grow', rgSeedS: 'seedS', rgSeedV: 'seedV', rgSemiA: 'semiA', rgSemiV: 'semiV'};
const AUTO_ALPHA = 32;
const AUTO_NOISE = 0.01;    // 比最大塊的 1% 還小的塊當雜點
const AUTO_ERODE = 12;
const AUTO_PARTS = [
    {key: 'helmet', kind: 'armor', name: '頭盔', quad: '右上', qx: 1, qy: 0, split: true},
    {key: 'armor', kind: 'armor', name: '護甲', quad: '左下', qx: 0, qy: 1},
    {key: 'boots', kind: 'armor', name: '靴子', quad: '右下', qx: 1, qy: 1},
    {key: 'weapon', kind: 'weapon', name: '武器'},
    {key: 'tool', kind: 'tool', name: '道具'},
    {key: 'head', kind: 'head', name: '頭', side: 0},
    {key: 'hair', kind: 'head', name: '頭髮', side: 1},
    {key: 'hat', kind: 'outfit', name: '帽子', quad: '右上', qx: 1, qy: 0, opt: true, split: true},
    {key: 'cloth', kind: 'outfit', name: '衣服', quad: '左下', qx: 0, qy: 1},
    {key: 'shoes', kind: 'outfit', name: '鞋子', quad: '右下', qx: 1, qy: 1},
    {key: 'handF', kind: 'glove', name: '前手', quad: '右欄下', glove: 'F', opt: true},
    {key: 'handB', kind: 'glove', name: '後手', quad: '右欄上', glove: 'B', opt: true},
];
const AUTO_KINDS = ['armor', 'armorh', 'weapon', 'tool', 'head', 'outfit'];
// 手持道具（tool，CAT_EQUIP 如火把）拆法、欄位同武器（單一零件、alpha 不去綠），差在：數字只有一組（S.auto.tool）、拿哪隻手（S.auto.hand／零件 auto.hand：'F'／'B'，
// 存 item 寫 equip.hand、換算用那隻手腕）、PNG 存 textures/items/、存讀 item 只列 CAT_EQUIP
const isWpn = (kind) => kind === 'weapon' || kind === 'tool';
// pct＝存檔%（原圖縮成幾 % 烤成 PNG），scale＝遊戲的 equip.scale／role 的 head.scale…；畫面大小＝原圖 × pct% × scale，兩個不互相換算
const AUTO_F = {armor: ['pct', 'scale', 'x', 'y'], weapon: ['pct', 'scale', 'x', 'y', 'a', 'ox', 'oy'], tool: ['pct', 'scale', 'x', 'y', 'a', 'ox', 'oy'], head: ['pct', 'scale', 'x', 'y'], outfit: ['pct', 'scale', 'x', 'y'], glove: ['pct', 'scale', 'x', 'y']};
// 分男女兩組的種類；服飾零件自動標 pool（key 就是 pool 的 kind）
const AUTO_SEXED = ['armor', 'armorh', 'outfit'];
// 有女版全域預設（S.auto.f）的種類：面板「套用：女」整組用它拆（零件記 auto.sex = 'f'）
const AUTO_FEM = ['armor', 'armorh', 'outfit', 'head'];
const AUTO_POOL = ['head', 'outfit'];
const AUTO_FF = ['scale', 'x', 'y'];
// 數字的內建值在 tools/common/settings.js（ST.DEF.auto），目前的數字存在 tools/settings.json；localStorage 只記 AUTO_UI 這些介面狀態
const AUTO_DEF = ST.DEF.auto;
const AUTO_KEY = 'paperdoll.auto';
const AUTO_UI = ['cls', 'hand', 'split', 'splitG', 'spm', 'kind', 'headLink', 'headSmall'];
const AUTO_NUM = [...AUTO_PARTS.filter(P => P.kind !== 'weapon').map(P => P.key), 'weapon', 'f'];
// 武器數字照分類各存一組（S.auto.weapon[cls]），cls 是目前的分類；分類從名字第一個 -／_ 前面猜，猜不到歸 default
// 舊格式 weapon 直接放數字：複製到每個分類
const wclsOk = (c) => WCLS.some(([k]) => k === c) ? c : 'default';
const wclsOf = (name) => wclsOk(name?.split(/[-_]/)[0]);
const wclsDef = (c) => AUTO_DEF.weapon[c];
const wclsFrom = (w) => Object.fromEntries(WCLS.map(([k]) => [k, {...wclsDef(k), ...(w && 'pct' in w ? w : w?.[k])}]));
// split：'none'／'split'（拆前後片）／'cut'（挖除）；舊的 true/false 照轉
const AUTO_SPLIT = {true: 'split', false: 'none'};
// spm：上次在自動面板選的切法，頭盔／帽子（split）跟手套（splitG）各一組，每組前後片（split）、挖除（cut）各一個；沒記過＝spPreset 的預設
const SPM_DEF = {split: 'trace', cut: 'wand'}, SPM_OK = ['trace', 'wand', 'hand'];
const spmFrom = (o) => Object.fromEntries(Object.entries(SPM_DEF).map(([k, d]) => [k, SPM_OK.includes(o?.[k]) ? o[k] : d]));
const autoFrom = (v) => ({...Object.fromEntries(AUTO_PARTS.map(P => [P.key, {...AUTO_DEF[P.key], ...v?.[P.key]}])), weapon: wclsFrom(v?.weapon), cls: wclsOk(v?.cls), hand: v?.hand === 'F' ? 'F' : 'B',
                          split: AUTO_SPLIT[v?.split] ?? v?.split ?? 'split', splitG: v?.splitG ?? 'split', kind: AUTO_KINDS.includes(v?.kind) ? v.kind : 'armor',
                          spm: {split: spmFrom(v?.spm?.split), splitG: spmFrom(v?.spm?.splitG)},
                          headLink: v?.headLink ?? true, headSmall: v?.headSmall ?? true,
                          f: Object.fromEntries(AUTO_PARTS.filter(P => AUTO_FEM.includes(P.kind)).map(P => [P.key, femaleFrom(P, v)]))});
// 沒寫的欄位（舊設定的女版沒有存檔%）用內建值
function femaleFrom(P, v)
{
    const o = v?.f?.[P.key];
    return {...AUTO_DEF.f[P.key], ...o && pickKeys(o, AUTO_F[P.kind].filter(f => f in o))};
}
// armorh＝三欄底圖（左頭身｜中頭身｜右雙拳）：護具三件＋手套兩隻，零件本身的 kind 還是 armor／glove
const autoParts = (kind) => AUTO_PARTS.filter(P => kind === 'armorh' ? P.kind === 'armor' || P.kind === 'glove' : P.kind === kind);
const pickKeys = (o, ks) => Object.fromEntries(ks.map(k => [k, o[k]]));
// 護具／服飾的全域預設分男女兩組：S.auto.helmet… 是男版（基準）、S.auto.f.helmet… 是女版（只有 scale/x/y，存檔% 跟男版共用，PNG 只有一張）；
// 拆出來之後數字是零件自己的（圖層上是顯示中的那組），全域只給下次拆圖／新增女版用。女版有沒有看 C.alt（拆出來預設沒有，右鍵新增／刪除）；
// 女模式（header 的 男｜女）有女版用女版，沒有就是基準換到女身體的 rig／支點上（同遊戲）
const autoFemale = (P) => AUTO_SEXED.includes(P.kind) && S.doll.sex === 'f';
const modeC = (P) => S.mode.parts?.find(p => p.P === P)?.C;
const autoNode = (P) => P.kind === 'armor' ? ITEM_NODE[ITEM_CAT[P.key]] : PART_NODE[P.key];
// 畫布數字從 from 性別的身體換到 to 性別的身體（遊戲數字不變）
const sexMove = (P, row, from, to, parts = dollParts) =>
    pivotShift(pivotShift({...row}, parts, autoNode(P), from, 1, false), parts, autoNode(P), to, -1, false);
// 零件用哪組全域預設拆的：拆出來記在 C.auto.sex（'f'＝女版，零件只有這一組、不能再新增女版），沒拆照面板的「套用」（m.use）
const autoUse = (C) => C ? C.auto?.sex ?? 'm' : S.mode.type === 'auto' && S.mode.use || 'm';
// 女版拆的護具／服飾：女版數字是女身體上的，男模式換到男身體；頭像不換身體
const useMove = (P, row, from, to) => AUTO_SEXED.includes(P.kind) && from !== to ? {...row, ...pickKeys(sexMove(P, row, from, to), AUTO_FF)} : row;
const autoCfg = (P, a = S.auto, C = modeC(P), sex = S.doll.sex) => P.kind === 'weapon' ? a.weapon[a.cls]
    : AUTO_FEM.includes(P.kind) && autoUse(C) === 'f' ? useMove(P, a.f[P.key], 'f', sex)
    : !AUTO_SEXED.includes(P.kind) || sex !== 'f' ? a[P.key]
    : C?.alt ? {...a[P.key], ...pickKeys(a.f[P.key], AUTO_FF)} : {...a[P.key], ...pickKeys(sexMove(P, a[P.key], 'm', 'f'), AUTO_FF)};
const autoWith = (a, P, row, C = modeC(P)) => P.kind === 'weapon' ? {...a, weapon: {...a.weapon, [a.cls]: row}}
    : AUTO_FEM.includes(P.kind) && autoUse(C) === 'f' ? {...a, f: {...a.f, [P.key]: pickKeys(useMove(P, row, S.doll.sex, 'f'), AUTO_F[P.kind])}}
    : !autoFemale(P) ? {...a, [P.key]: row}
    : C?.alt ? {...a, [P.key]: {...a[P.key], pct: row.pct}, f: {...a.f, [P.key]: {...a.f[P.key], ...pickKeys(row, AUTO_FF)}}}
    : {...a, [P.key]: {...a[P.key], pct: row.pct, ...pickKeys(sexMove(P, row, 'f', 'm'), AUTO_FF)}};

function autoLoad()
{
    try {return JSON.parse(localStorage.getItem(AUTO_KEY));}
    catch {return null;}
}

// settings.json 還沒讀進來前不寫：localStorage 舊的數字要留著等第一次讀檔時搬過去
function autoSet(v)
{
    S.auto = autoFrom(v);
    if (ST.ready())
    {
        try {localStorage.setItem(AUTO_KEY, JSON.stringify(pickKeys(S.auto, AUTO_UI)));}
        catch {}
        ST.set('auto', pickKeys(S.auto, AUTO_NUM));
    }
    for (const P of AUTO_PARTS) for (const f of AUTO_F[P.kind]) $(`au-${P.key}-${f}`).value = autoCfg(P)[f];
    $('au-link').checked = S.auto.headLink;
    $('au-small').checked = S.auto.headSmall;
    $('auCls').value = S.auto.cls;
    document.querySelector(`[name=auHow][value=${S.auto.split}]`).checked = true;
    document.querySelector(`[name=auHowG][value=${S.auto.splitG}]`).checked = true;
    document.querySelector(`[name=auKind][value=${S.auto.kind}]`).checked = true;
    document.querySelector(`[name=auHand][value=${S.auto.hand}]`).checked = true;
}

// 拆出的零件記 auto = {key, gid}、原圖記 autoSrc = gid；裁切、縮小分兩步，存檔% 記在縮小的 xform 上（pct），
// 之後的裁切／縮放會跟它合成一步、pct 就不見了，所以零件步驟是 [...去綠, blobs, xform(裁切), xform(pct), ...paint] 才能再調（舊專案沒有 blobs）
// 零件拆了前後片時，前後片跟著零件搬、改 存檔% 一起重播、一起進模式內的 undo
const autoGid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function autoBase(C)
{
    let i = C.ops.length - 1;
    while (C.ops[i]?.type === 'paint') i--;
    const s = C.ops[i], c = C.ops[i - 1], k = C.ops[i - 2]?.type === 'blobs' ? 3 : 2;
    const g = C.ops[i - k]?.type === (isWpn(C.auto?.key) ? 'alpha' : 'removeGreen');
    return s?.type === 'xform' && s.pct && c?.type === 'xform' && !c.pct && g ? i : -1;
}

const autoKeep = (C) => {const o = C.ops[autoBase(C) - 2]; return o?.type === 'blobs' ? o : null;};

function autoGroup(L)
{
    const gid = L.auto?.gid ?? L.autoSrc;
    const parts = gid ? S.layers.filter(C => C.auto?.gid === gid) : [];
    return parts.length ? {gid, parts, src: S.layers.find(M => M.autoSrc === gid) ?? null} : null;
}

const autoP = (L) => L.auto ? AUTO_PARTS.find(P => P.key === L.auto.key) : null;
const autoKindOf = (parts) => parts.some(C => autoP(C).kind === 'glove') ? 'armorh' : autoP(parts[0]).kind;
// Ls 所屬的自動組各開成 m（拆完改過、不能再調的組略過）
function groupsOf(Ls)
{
    const ms = new Map();
    for (const L of Ls)
    {
        const g = autoGroup(L);
        if (!g || ms.has(g.gid)) continue;
        const m = autoOpen(g);
        if (typeof m !== 'string') ms.set(g.gid, m);
    }
    return [...ms.values()];
}
const autoLayers = (parts) => parts.flatMap(p => linked(p.C));
const autoSnap = (parts) => ({group: [hist.snapList(S), ...autoLayers(parts).map(L => hist.snap(L, true))]});
const AUTO_STEPS = 50;
const autoRow = ({P, C}) => ({pct: C.ops[autoBase(C)].pct, scale: round(C.scale, 10000), x: round(C.x), y: round(C.y),
                              ...(isWpn(P.kind) && {a: round(C.a, 10), ox: C.ox, oy: C.oy})});
const autoSame = (P, a, b) => AUTO_F[P.kind].every(f => a[f] === b[f]);

function autoScale(T, part, pct)
{
    const {C, box, keep} = part, k = pct / 100;
    const crop = {type: 'xform', ...box, w: box.sw, h: box.sh};
    const op = {type: 'xform', sx: 0, sy: 0, sw: box.sw, sh: box.sh, w: Math.max(1, Math.round(box.sw * k)), h: Math.max(1, Math.round(box.sh * k)), smooth: true, pct};
    const ops = [...(keep ? [keep] : []), crop, op];
    Object.assign(C, {ops: [...T.ops, ...ops], canvas: PX.replay(T.canvas, ops)});
    splitSync(C, T);
}

function autoShift(C, x, y)
{
    const dx = x - C.x, dy = y - C.y;
    for (const L of linked(C)) Object.assign(L, {x: L.x + dx, y: L.y + dy});
}

function autoPlace({P, C}, {scale, x, y, a, ox, oy})
{
    if (isWpn(P.kind)) Object.assign(C, {a, ox, oy});
    for (const L of linked(C)) L.scale = scale;
    autoShift(C, x, y);
}

// 模式內的步驟：每個動作（改一個數字、拖一次、按一下方向鍵、改一下頭盔切線）記零件（含前後片、圖層清單）改之前的樣子和切線；
// 離開時還有步驟才記一筆全域 undo
const autoState = (m) => ({group: m.parts ? [hist.snapList(S), ...autoLayers(m.parts).map(L => hist.snap(L, true))] : [],
                           sps: m.sps && Object.fromEntries(Object.entries(m.sps).map(([k, sp]) => [k, splitState(sp)])), cls: S.auto.cls, hand: S.auto.hand, link: S.auto.headLink,
                           sex: S.doll.sex});

function autoStep(m, s = autoState(m))
{
    m.hist.push(s);
    if (m.hist.length > AUTO_STEPS) m.hist.shift();
    m.fut = [];
}

function autoUndo(m, from, to)
{
    const s = from.pop();
    if (!s) return false;
    to.push(autoState(m));
    History.restore(s);
    if (s.sps && m.sps)
    {
        for (const [k, st] of Object.entries(s.sps))
        {
            const sp = m.sps[k];
            if (!sp) continue;
            Object.assign(sp, st);
            autoSet({...S.auto, [sp.own ? 'splitG' : 'split']: sp.cut ? 'cut' : 'split'});
        }
        spSet(m.sp);
    }
    if (s.sex !== S.doll.sex)
    {
        const from = S.doll.sex;
        S.doll.sex = s.sex;
        dollShow();
        sexSwap(from, m.gid ?? m.layer?.autoSrc);
        autoSet(S.auto);
    }
    if (!m.parts) return true;
    for (const p of m.parts) if (p.P.kind === 'weapon') p.C.auto = {...p.C.auto, cls: s.cls};
    for (const p of m.parts) if (p.P.kind === 'tool') p.C.auto = {...p.C.auto, hand: s.hand};
    autoSet(m.parts.reduce((a, p) => autoWith(a, p.P, autoRow(p), p.C), {...S.auto, cls: s.cls, hand: s.hand, headLink: s.link}));
    return true;
}

// 頭盔的切線（sp，欄位同前後片模式）只在拆之前、選了前後片／挖除時有，畫在原圖頭盔那塊上；拆完就不再顯示，要調去前後片模式
// 追線在裁切後、縮小前的圖（sp.img）上做
function autoSpView(m, sp)
{
    const img = sp.img, L = m.layer, box = sp.box;
    Object.assign(sp, {vk: [1, 1], view: {canvas: img, get x() {return L.x;}, get y() {return L.y;}, get a() {return L.a;}, get scale() {return L.scale;},
                                           get ox() {return (L.ox * L.canvas.width - box.sx) / img.width;},
                                           get oy() {return (L.oy * L.canvas.height - box.sy) / img.height;}}});
}

const autoSpHow = (P) => P.glove ? S.auto.splitG : S.auto.split;
// 存成的預設切法換成這組上次選的（其他數字照 spPreset）
const autoPreset = (glove, cut) => ({...spPreset(cut), method: S.auto.spm[glove ? 'splitG' : 'split'][cut ? 'cut' : 'split']});

// 拆之前切換 不拆／前後片／挖除：不拆就不追那條切線；前後片跟挖除互換記一步、重新追線
// m.sps＝每個要拆的零件一條切線，m.sp＝畫面上正在調的那條（手套一次調一隻，m.spKey 記是哪條）
function autoSpSync(m)
{
    if (m.type !== 'auto' || m.parts) return;
    m.sps ??= {};
    const before = autoState(m);
    let changed = false;
    for (const b of m.plan.filter(b => b.P.split || b.P.glove))
    {
        const k = b.P.key, how = autoSpHow(b.P), sp = m.sps[k];
        if (how === 'none') delete m.sps[k];
        else if (!sp) m.sps[k] = autoSpNew(m, b);
        else if (sp.cut !== (how === 'cut'))
        {
            const p = autoPreset(sp.own, how === 'cut');
            // 換到手繪留著目前的多邊形（同前後片模式從沿線切到手繪）
            if (p.method === 'hand') Object.assign(sp, {cut: p.cut, method: 'hand', c: spCrit('hand')});
            else
            {
                Object.assign(sp, p, {c: spCrit(p.method)});
                splitRun(sp);
            }
            changed = true;
        }
    }
    if (changed) autoStep(m, before);
    if (!m.sps[m.spKey]) m.spKey = Object.keys(m.sps)[0] ?? null;
    m.sp = m.sps[m.spKey] ?? null;
    spSet(m.sp);
}

// 去綠、依象限分好零件的範圍；進模式時就算，頭盔的切線要用
function autoPlan(L, kind)
{
    const T = {src: L.src, ops: L.ops};
    pushOp(T, {type: 'alpha', t: AUTO_ALPHA});
    // inner：落在大塊外接框裡的小塊也留（前額髮絲去綠後是一堆孤島，門檻又是照左邊整張臉算的）
    const split = (erode, inner = false) => {
        const all = PX.blobs(T.canvas, trimT(), erode), big = Math.max(0, ...all.map(b => b.n));
        const main = all.filter(b => b.n >= big * AUTO_NOISE);
        return inner ? all.filter(b => main.some(M => b.x >= M.x && b.y >= M.y && b.x1 <= M.x1 && b.y1 <= M.y1)) : main;
    };
    const part = (P, mine, erode) => {
        const x0 = Math.min(...mine.map(b => b.x)), y0 = Math.min(...mine.map(b => b.y));
        return {P, box: {sx: x0, sy: y0, sw: Math.max(...mine.map(b => b.x1)) + 1 - x0, sh: Math.max(...mine.map(b => b.y1)) + 1 - y0},
                keep: {type: 'blobs', t: trimT(), pts: mine.map(b => [b.sx, b.sy]), ...(erode ? {erode} : {})}};
    };
    if (isWpn(kind))
    {
        const blobs = split(0);
        return {T, plan: blobs.length ? [part(autoParts(kind)[0], blobs, 0)] : [], skipped: []};
    }
    pushOp(T, {type: 'removeGreen', ...ST.get('green')});
    const W = T.canvas.width, H = T.canvas.height;
    if (kind === 'head')
    {
        const blobs = split(0, S.auto.headSmall), left = (b) => b.cx < W / 2, both = blobs.some(left) && !blobs.every(left);
        const plan = [], skipped = [];
        // 頭髮先建，疊在頭上面
        for (const P of autoParts(kind).reverse())
        {
            const mine = blobs.filter(b => both ? left(b) === (P.side === 0) : P.side === 0);
            if (!mine.length) {skipped.push(P.name); continue;}
            plan.push(part(P, mine, 0));
        }
        return {T, plan, skipped};
    }
    // 要湊齊的象限：左上的頭＋各零件的（服飾的帽子可有可無，頭飾「無」時右上是空的）
    const col = (b) => kind === 'armorh' ? Math.min(2, Math.floor(b.cx * 3 / W)) : +(b.cx >= W / 2);
    const quad = (b, qx, qy) => col(b) === qx && (b.cy >= H / 2) === !!qy;
    const mineOf = (b, P) => P.glove ? col(b) === 2 && (b.cy >= H / 2) === (P.glove === 'F') : quad(b, P.qx, P.qy);
    const need = [[0, 0], ...autoParts(kind).filter(P => !P.opt).map(P => [P.qx, P.qy])], full = (bs) => need.every(([qx, qy]) => bs.some(b => quad(b, qx, qy)));
    let blobs = split(0), erode = 0;
    for (let k = 1; k <= AUTO_ERODE && !full(blobs); k++)
    {
        const bs = split(k);
        if (full(bs)) [blobs, erode] = [bs, k];
    }
    const plan = [], skipped = [];
    for (const P of autoParts(kind))
    {
        const mine = blobs.filter(b => mineOf(b, P));
        if (!mine.length) {skipped.push(P.name); continue;}
        plan.push(part(P, mine, erode));
    }
    return {T, plan, skipped};
}

// 手套的切線 own：數字只屬於這條線，不寫回 S.sp
function autoSpNew(m, {P, box, keep})
{
    const p = autoPreset(!!P.glove, autoSpHow(P) === 'cut'), c = spCrit(p.method);
    const sp = {img: PX.replay(m.T.canvas, [keep, {type: 'xform', ...box, w: box.sw, h: box.sh}]), box, c, own: !!P.glove,
                close: S.sp.close, down: S.sp.down, drop: S.sp.drop, right: S.sp.right, reach: S.sp.reach, ...p, mark: null, poly: null, err: null};
    autoSpView(m, sp);
    sp.start = splitDefStart(sp.view, c);
    splitRun(sp);
    return sp;
}

// 拆完後改數字直接套到零件：存檔% 變了才從去綠圖重新取樣（有 paint 要先問），scale／x／y 只改擺放
function autoApply(m, part, row, step = true)
{
    const cur = autoRow(part);
    if (autoSame(part.P, row, cur)) return;
    if (row.pct !== cur.pct && hasPaint(part.C) && !confirm(`${part.C.name} 有像素修補，改存檔% 要清除修補，要清除嗎？`)) return;
    if (step) autoStep(m);
    if (row.pct !== cur.pct)
    {
        m.T.canvas ??= PX.replay(m.T.src, m.T.ops);
        autoScale(m.T, part, row.pct);
    }
    autoPlace(part, row);
    autoSave(part);
}

// 畫布拖曳／方向鍵搬零件：一次拖曳只在第一次真的移動時記步驟，拖完（每按一次方向鍵）寫回全域預設
function autoMove(m, part, x, y, step = true)
{
    const {C} = part, H = hairOf(C);
    if (x === C.x && y === C.y) return false;
    if (step) autoStep(m);
    if (H) autoShift(H, H.x + x - C.x, H.y + y - C.y);
    autoShift(C, x, y);
    return true;
}

// 🔗 頭帶頭髮（單向，同試穿分頁）：頭的存檔%、scale 各乘幾倍，頭髮的也乘幾倍；位置跟著頭走，頭髮對頭的偏移照畫面大小（存檔%×scale）的倍率縮放。
// 頭髮自己照樣能調、不影響頭；被參考人偶鎖住擺放的頭髮不動
const hairRow = (b, n, h) => {
    const kp = n.pct / b.pct, ks = n.scale / b.scale, k = kp * ks;
    return {...h, pct: round(h.pct * kp, 100), scale: round(h.scale * ks, 10000), x: round(n.x + (h.x - b.x) * k), y: round(n.y + (h.y - b.y) * k)};
};

function hairOf(C)
{
    if (C?.auto?.key !== 'head' || !S.auto.headLink) return null;
    const H = S.layers.find(M => M.auto?.gid === C.auto.gid && M.auto.key === 'hair');
    return H && !pinned(H) ? H : null;
}

// 模式外搬頭：連頭髮（含前後片）一起搬
const withHair = (L) => {const H = hairOf(autoOwner(L) ?? L); return [...linked(L), ...(H ? linked(H) : [])];};

// 自動模式改頭的數字：頭髮照 hairRow 跟著，整次一步
function autoLead(m, part, row)
{
    const H = hairOf(part.C), hair = H && m.parts.find(p => p.C === H), cur = autoRow(part);
    autoApplyAll(m, [[part, row], ...(hair ? [[hair, hairRow(cur, {...cur, ...row}, autoRow(hair))]] : [])]);
}

// 武器的支點／角度：x/y（手的位置）不動，圖跟著動
function autoPose(m, part, v, step = true)
{
    const {C} = part;
    if (Object.keys(v).every(k => v[k] === C[k])) return false;
    if (step) autoStep(m);
    Object.assign(C, v);
    return true;
}

const autoWeapon = (m) => m.type === 'auto' && m.parts?.find(p => isWpn(p.P.kind)) || null;
const autoSave = (part) => {
    autoSet(autoWith(S.auto, part.P, autoRow(part), part.C));
    const H = hairOf(part.C);
    if (H) autoTouch(H);
};

// 模式外動了自動零件（或它的前後片）也寫回全域預設，同自動模式；拆完改過、不能再調的不算。武器寫它自己的分類，面板的分類不動
function autoTouch(L)
{
    const C = autoOwner(L), P = C && autoP(C);
    if (!C) return;
    const row = autoRow({P, C}), base = P.kind === 'weapon' ? {...S.auto, cls: wclsOk(C.auto.cls ?? wclsOf(C.name))} : S.auto;
    autoSet({...autoWith(base, P, row, C), cls: S.auto.cls});
    const H = hairOf(C);
    if (H) autoTouch(H);
}

// 沒拆過：先算好零件範圍（勾了拆前後片就追頭盔切線），只調數字和切線，確定才拆；拆過（選原圖或零件）：直接進調整，去綠圖從零件自己的步驟反推
// use：還沒拆時面板的「套用 男｜女」，預設跟 header 的性別
function autoEnter(L, use = S.doll.sex)
{
    const g = autoGroup(splitNew(L)?.O ?? L);
    if (!g)
    {
        if (hasPaint(L)) return showWarn('這層有像素修補，縮放／變形會讓修補對不上；要先到「像素」模式按「清除修補」'), null;
        const kind = S.auto.kind, {T, plan, skipped} = autoPlan(L, kind);
        if (kind === 'weapon') autoSet({...S.auto, cls: wclsOf(L.name)});
        const m = {type: 'auto', kind, layer: L, parts: null, T, plan, skipped, sp: null, hist: [], fut: [], use};
        autoSpSync(m);
        return m;
    }
    const m = autoOpen(g);
    if (typeof m === 'string') return showWarn(m), null;
    autoSet({...S.auto, kind: m.kind});
    status(`調整 ${m.parts.map(p => p.C.name).join('、')}`);
    return m;
}

// 拆過的一組零件做成跟自動模式一樣的 m（存讀模式也用）；不能調回傳原因
function autoOpen(g)
{
    const bad = g.parts.filter(C => autoBase(C) < 0);
    if (bad.length) return `${bad.map(C => C.name).join('、')} 拆完後改過（或是舊格式），不能再自動調整；要重拆先取消自動`;
    const C0 = g.parts[0], kind = autoKindOf(g.parts);
    const T = {src: C0.src, ops: C0.ops.slice(0, autoBase(C0) - (autoKeep(C0) ? 2 : 1)), canvas: null};
    const parts = autoParts(kind).map(P => g.parts.find(C => C.auto.key === P.key)).filter(Boolean).map(C => {
        const {sx, sy, sw, sh} = C.ops[autoBase(C) - 1];
        return {P: AUTO_PARTS.find(P => P.key === C.auto.key), C, box: {sx, sy, sw, sh}, keep: autoKeep(C)};
    });
    if (kind === 'weapon') autoSet({...S.auto, cls: wclsOk(C0.auto.cls ?? wclsOf(C0.name))});
    if (kind === 'tool') autoSet({...S.auto, hand: C0.auto.hand === 'F' ? 'F' : 'B'});
    return {type: 'auto', kind, layer: null, gid: g.gid, src: g.src, T, parts, sp: null, snap: autoSnap(parts), hist: [], fut: [], use: autoUse(C0)};
}

// 照進模式時算好的範圍，每個零件複製一層疊在原圖上（由下往上 靴子、護甲、頭盔），原圖隱藏；
// 頭盔有切線就一起拆成前後片（選前片），之後不再顯示切線；記一筆 undo，留在模式裡繼續調
function autoSplit(m)
{
    const L = m.layer, {T, plan, skipped} = m;
    if (!plan.length) return showWarn(`${isWpn(m.kind) ? '清除透明' : '去綠'}之後找不到零件`);
    const open = Object.entries(m.sps ?? {}).find(([, sp]) => sp.method === 'hand' && !sp.poly?.closed);
    if (open)
    {
        [m.spKey, m.sp] = open;
        spSet(m.sp);
        return showWarn(`${AUTO_PARTS.find(P => P.key === open[0]).name}的手繪${m.sp.poly ? '還沒閉合' : '還沒畫'}`);
    }
    const undo = {group: [hist.snapList(S), hist.snap(L, true)]};
    const gid = L.autoSrc ?? autoGid();
    const parts = plan.map(({P, box, keep}) => {
        const C = cloneAbove(L, P.glove ? gloveName(`${L.name}-gloves`, P.glove) : isWpn(P.kind) ? L.name : AUTO_POOL.includes(P.kind) ? `${P.key}-${L.name}` : `${L.name}-${P.key}`);
        if (P.glove) for (const M of S.layers) if (M.glove === P.glove) delete M.glove;
        Object.assign(C, {a: 0, ox: 0.5, oy: 1, visible: true, opacity: 1, auto: {key: P.key, gid, ...(P.kind === 'weapon' && {cls: S.auto.cls}), ...(P.kind === 'tool' && {hand: S.auto.hand}), ...(AUTO_FEM.includes(P.kind) && m.use === 'f' && {sex: 'f'})},
                          ...(AUTO_POOL.includes(P.kind) && {pool: P.key}),
                          // 手的靜止角度在各自的手腕，圖層照它轉，存到 item 才是 a=0
                          ...(P.glove && {glove: P.glove, oy: 0.5, a: dollBody(dollParts, 'm')?.[gloveWrist(P.glove)]?.a ?? 0})});
        const part = {P, C, box, keep};
        autoScale(T, part, autoCfg(P).pct);
        autoPlace(part, autoCfg(P));
        return part;
    });
    L.autoSrc = gid;
    L.visible = false;
    S.active = parts[0].C;
    hist.push(undo);
    Object.assign(m, {layer: null, gid, src: L, parts, hist: [], fut: []});
    const fails = [];
    for (const {P, C} of parts)
    {
        const sp = m.sps?.[P.key];
        if (!sp) continue;
        if (!sp.poly) {fails.push(`；${P.name}沒拆前後片：${sp.err}`); continue;}
        const F = splitBuild(C, sp, C.splitSrc ?? autoGid());
        if (P.split) S.active = F;
    }
    autoStack(parts);
    autoGloveStack(parts);
    m.sp = m.sps = null;
    m.snap = autoSnap(parts);
    const skip = !skipped.length ? '' : m.kind === 'head' ? '；只有一邊有東西，全部當頭、沒有頭髮' : `；${skipped.join('、')} 的象限是空的，略過`;
    (fails.length ? showWarn : status)(`自動拆出 ${parts.map(p => p.C.name).join('、')}${skip}${fails.join('')}`);
}

// 拆了前後片的手套：有人偶身體或武器層就照遊戲深度（後片＜武器＜前片，後手整組在身體後面、前手在最上面），沒有就後片貼在前片正下方
function autoGloveStack(parts)
{
    const body = S.layers.find(L => /-body$/.test(L.tag ?? '')), wp = S.layers.find(L => L.auto?.key === 'weapon');
    for (const {P, C} of parts.filter(p => p.P.glove))
    {
        const g = splitNew(C);
        if (!g?.F) continue;
        const Ms = [g.B, g.F, C].filter(Boolean), Top = [g.F, C], i0 = S.layers.indexOf(C), home = i0 - Ms.filter(M => S.layers.indexOf(M) < i0).length;
        S.layers = S.layers.filter(M => !Ms.includes(M));
        const at = (o) => S.layers.indexOf(o);
        if (P.glove === 'B' && (body ?? wp)) S.layers.splice(at(body ?? wp), 0, ...Ms);
        else if (P.glove === 'F' && wp)
        {
            S.layers.splice(at(wp) + 1, 0, ...Top);
            if (g.B) S.layers.splice(at(wp), 0, g.B);
        }
        else if (P.glove === 'F' && body) S.layers.push(...Ms);
        else S.layers.splice(home, 0, ...Ms);
    }
}

// 原頭盔層放在前片正上方；有標記成頭的參考人偶就照遊戲深度（PART_DEPTH）插進去：頭盔（前片）在最高的頭／髮上面，後片、護甲、靴子（衣服、鞋子）由上往下接在最低的頭下面
function autoStack(parts)
{
    const C = (k) => parts.find(p => p.P.key === k)?.C, H = parts.find(p => p.P.split)?.C, g = H && splitNew(H);
    if (g?.F)
    {
        S.layers.splice(S.layers.indexOf(H), 1);
        S.layers.splice(S.layers.indexOf(g.F) + 1, 0, H);
    }
    const doll = S.layers.filter(L => /-(head|hair)$/.test(L.tag ?? '')), head = doll.find(L => L.tag.endsWith('-head'));
    if (!head) return;
    const top = H ? [g?.F, H].filter(Boolean) : [], below = [C('shoes'), C('cloth'), C('boots'), C('armor'), g?.B].filter(Boolean);
    S.layers = S.layers.filter(L => !top.includes(L) && !below.includes(L));
    S.layers.splice(S.layers.indexOf(head), 0, ...below);
    S.layers.splice(S.layers.indexOf(doll.at(-1)) + 1, 0, ...top);
}

// 取消自動：刪掉這組零件、原圖重新顯示，記一筆 undo；還沒拆就只是離開
function autoRevoke()
{
    const m = S.mode;
    if (m.type !== 'auto' || !m.parts) return cancelMode();
    const parts = S.layers.filter(C => C.auto?.gid === m.gid).flatMap(linked), src = m.src;
    if (m.hist.length) hist.push(m.snap);
    hist.push({group: [hist.snapList(S), ...(src ? [hist.snap(src, true)] : [])]});
    S.layers = S.layers.filter(C => !parts.includes(C));
    if (src) src.visible = true;
    S.active = src ?? S.layers.at(-1) ?? null;
    S.mode = {type: 'move'};
    status(`取消自動，刪掉 ${parts.map(C => C.name).join('、')}`);
    refreshAll();
}

function autoKeeps(m, L)
{
    if (!m.parts) return L === m.layer;
    return L === m.src || !!autoPart(m, L);
}

const autoPart = (m, L) => m.parts?.find(p => linked(p.C).includes(L)) ?? null;

// 面板點零件名選的圖層：拆了前後片選前片（原圖是隱藏的）；還沒拆、略過或圖層被刪掉＝null
function autoPick(m, P)
{
    const C = m.type === 'auto' && m.parts?.find(p => p.P === P)?.C;
    if (!C) return null;
    const L = splitNew(C)?.F ?? C;
    return S.layers.includes(L) ? L : null;
}

// 自動拆出的零件（或它的前後片）：縮放模式拉它改的是存檔%（重烤），等比
function autoOwner(L)
{
    const g = autoGroup(splitNew(L)?.O ?? L);
    return g?.parts.find(C => linked(C).includes(L) && autoBase(C) >= 0) ?? null;
}

// 縮放模式按確定：借自動模式套數字（存檔%×k，連動時頭髮跟著，拖過的位移換成 x/y），整次一筆 undo
function autoRescale(L, k, dx, dy)
{
    const m = autoEnter(autoOwner(L));
    if (!m) return;
    const part = autoPart(m, L), row = autoRow(part);
    autoLead(m, part, {...row, pct: round(row.pct * k, 100), x: round(row.x + dx), y: round(row.y + dy)});
    if (m.hist.length) hist.push(m.snap);
    status(`${part.C.name} 存檔% ${row.pct} → ${autoRow(part).pct}`);
}

// ---------- 前後片 ----------
// 頭盔拆成三層：原圖 X（隱藏、步驟不動，記 splitSrc = gid）、蓋住頭的前片 X-front（原圖步驟＋mask 挖掉）、
// 被頭蓋住的後片 X-back（＋mask keep），前片疊在原圖上面、後片放到最底層，三層同尺寸、擺放連動（linked()）
// PX.splitTrace() 從起點追輪廓線產生後片多邊形，可以拖頂點／點邊加點，拖起點或改門檻就重算覆蓋
// mask 插在原圖步驟的 splitAt()：一般接在最後；自動零件插在縮小（xform pct）前面，追線在縮小前的圖上做，改 存檔% 前後片跟著重播
// 存成（前後片／挖除 cut）跟切割方法（method：沿線 trace＝PX.splitTrace()、魔術棒 wand＝PX.splitCut()）分開，多邊形都是「從前片拿掉的那塊」
// mask 帶 split = {gid, x, y, c, cut, method, close, down, drop, right, reach, mark, w, h, n}（起點、線的條件、挖除、切割方法、閉運算、往下射／往右射（勾選、X px）、
// 手畫標記（行程編碼）、追線那張圖的尺寸、mask 後面原本跟著幾步），
// 靠 gid 認一組，跟著 ops 存進專案；c 只有 t 的舊資料當只勾亮度；舊格式（前片就是原圖，split 沒有 w）不認
// 挖除（cut）：多邊形那塊挖成透明，只有原圖＋前片、沒有後片；舊挖除的 over 不用了
// 手繪（method: hand，只有前後片模式）：不追線，多邊形全靠點頂點，切到手繪時留著目前的多邊形；頭髮第一次進來預設手繪、存成前後片

const SPLIT_KEY = 'paperdoll.split';
const SPLIT_STEPS = 50;
const splitIdx = (L) => L.ops.findIndex(o => o.type === 'mask' && o.split);
const splitOp = (L) => L.ops[splitIdx(L)] ?? null;
// 手動拆的：最後一步是整組一起縮放（op.sg）時，mask 插在它前面，縮放後切線照舊對得上
const splitAt = (O) => O.auto && autoBase(O) >= 0 ? autoBase(O) : O.ops.at(-1)?.sg ? O.ops.length - 1 : O.ops.length;
const splitOld = (g) => [g.F, g.B].some(M => M && !('w' in splitOp(M).split));
const splitOwn = (M) => M.ops.length - splitIdx(M) - 1 !== splitOp(M).split.n;

// 原圖被刪掉時只剩前後片（照樣能存）；前後片都沒了就不算一組
function splitGroup(L)
{
    const gid = L.splitSrc ?? splitOp(L)?.split.gid;
    if (!gid) return null;
    const find = (keep) => S.layers.find(M => {const o = splitOp(M); return o?.split.gid === gid && !!o.keep === keep;}) ?? null;
    const F = find(false), B = find(true);
    return F || B ? {gid, O: S.layers.find(M => M.splitSrc === gid) ?? null, F, B, cut: !!splitOp(F ?? B).split.cut} : null;
}

const splitNew = (L) => {const g = splitGroup(L); return g && !splitOld(g) ? g : null;};

const linked = (L) => {
    const g = splitNew(L);
    return g ? [L, ...[g.O, g.F, g.B].filter(M => M && M !== L)] : [L];
};

// 照原圖現在的步驟重新產生前後片（mask 不動）；base = {ops, canvas} 是原圖步驟的前段已經算好的圖，從它接著重播
function splitSync(O, base = null)
{
    const g = splitNew(O);
    if (!g) return;
    const at = splitAt(O);
    for (const M of [g.F, g.B].filter(Boolean))
    {
        const o = splitOp(M);
        M.ops = [...O.ops.slice(0, at), {...o, split: {...o.split, n: O.ops.length - at}}, ...O.ops.slice(at)];
        M.canvas = base?.canvas ? PX.replay(base.canvas, M.ops.slice(base.ops.length)) : PX.replay(M.src, M.ops);
    }
}

// 手動拆的一組不能整組縮放的原因（空字串＝可以）：原圖被刪、或有哪一片拆完後自己加過步驟
function splitScaleBlock(g)
{
    if (!g.O) return `${(g.F ?? g.B).name} 的原圖被刪掉了，不能一起縮放`;
    const n = g.O.ops.length - splitAt(g.O), own = [g.F, g.B].find(M => M && splitOwn(M));
    if (own) return `${own.name} 拆完後又加了步驟，不能一起縮放；要先 undo 或清除修補`;
    return [g.F, g.B].some(M => M && splitOp(M).split.n !== n) ? `${g.O.name} 拆完後又加了步驟，不能一起縮放；要先 undo 或清除修補` : '';
}

// 縮放模式套用在手動拆的一組：原圖換成同一步 sg 縮放（一直從縮放前的圖取樣），前後片照原圖重播，一筆 undo
function splitRescale(L, m)
{
    const g = splitNew(L), O = g.O, [W, H] = [L.canvas.width, L.canvas.height];
    const [w, h] = [Math.max(1, Math.round(W * m.sx)), Math.max(1, Math.round(H * m.sy))], [dx, dy] = [L.x - m.snap.x, L.y - m.snap.y];
    if (w === W && h === H && !dx && !dy) return;
    History.restore(m.snap);
    const Ms = [O, g.F, g.B].filter(Boolean);
    hist.push({group: Ms.map(M => hist.snap(M))});
    if (w !== W || h !== H)
    {
        const at = splitAt(O), last = O.ops.at(-1)?.sg ? O.ops.at(-1) : null, [sw, sh] = last ? [last.sw, last.sh] : [W, H];
        O.ops = [...O.ops.slice(0, at), ...(w === sw && h === sh ? [] : [{type: 'xform', sx: 0, sy: 0, sw, sh, w, h, smooth: $('scSmooth').checked, sg: true}])];
        O.canvas = PX.replay(O.src, O.ops);
        splitSync(O);
    }
    for (const M of Ms) {M.x += dx; M.y += dy;}
}

// 線的亮度門檻、挖除、閉運算、往下射是前後片跟自動共用的設定（S.sp），記在 localStorage
// 切線（前後片模式本身、自動模式的 mode.sp）自己帶一份 c = {lum}、cut、method、close、down、drop、right、reach，undo 跟著退
const SP_LUM = 24, SP_CLOSE = 10, SP_DROP = 20, SP_REACH = 20;

// 切換存成時帶的切法（單向，之後可以手動改）：前後片＝沿線，挖除＝魔術棒＋往下射、不往右射
const spPreset = (cut) => cut ? {cut, method: 'wand', down: true, right: false} : {cut, method: 'trace'};

// 亮度門檻依切割方法各存一份 lum = {trace, wand}；舊設定的 lum 是單一數字或 {on, v}、更舊的只有 paperdoll.splitT，兩種方法都用它
function spLoad()
{
    let v = null, t = null;
    try {v = JSON.parse(localStorage.getItem(SPLIT_KEY)); t = +localStorage.getItem('paperdoll.splitT');}
    catch {}
    const old = typeof v?.lum === 'number' ? v.lum : v?.lum?.v ?? (t || SP_LUM);
    const lum = {trace: v?.lum?.trace ?? old, wand: v?.lum?.wand ?? old};
    return {cut: !!v?.cut, method: v?.method ?? (v?.cut ? 'wand' : 'trace'), close: v?.close ?? SP_CLOSE, down: v?.down ?? true, drop: v?.drop ?? SP_DROP,
            right: !!v?.right, reach: v?.reach ?? SP_REACH, lum};
}

const spCrit = (method = S.sp.method) => ({lum: S.sp.lum[method] ?? SP_LUM});
// 舊資料：只有門檻 t、或 c 裡亮度沒勾（當時只勾 RGB）就用預設亮度
const spOf = (o) => ({lum: o.c?.lum ?? o.t ?? SP_LUM});

// 把切線（或只給設定）寫回共用設定跟面板；cut 只有前後片模式的切線才寫回（自動的挖除記在 S.auto）
function spSet(sp = null, cut = false)
{
    // 手繪只屬於這次模式，不寫回共用設定，別的圖層照舊記上次的自動切法
    if (sp && sp.method !== 'hand' && !sp.own) Object.assign(S.sp, {lum: {...S.sp.lum, [sp.method]: sp.c.lum}, method: sp.method, close: sp.close, down: sp.down, drop: sp.drop,
                                                                    right: sp.right, reach: sp.reach, ...(cut && {cut: sp.cut})});
    try {localStorage.setItem(SPLIT_KEY, JSON.stringify(S.sp));}
    catch {}
    // 正在調手套的切線：面板顯示那條線自己的數字
    const own = sp?.own ? sp : !sp && editSp()?.own ? editSp() : null, v = own ?? S.sp;
    $('sp-lum').value = $('sp-lum-v').textContent = own ? own.c.lum : S.sp.lum[S.sp.method];
    $('sp-close').value = v.close;
    $('sp-down').checked = v.down;
    $('sp-drop').value = v.drop;
    $('sp-right').checked = v.right;
    $('sp-reach').value = v.reach;
}

// 共用設定的數字改了：手套的切線不寫回
function spPut(patch)
{
    if (editSp()?.own) return;
    Object.assign(S.sp, patch);
    spSet();
}

// 色塊：游標底下追線那張圖的顏色（透明＝空的），游標不在圖上就清空
function spSwatch(px = null)
{
    const e = $('spSwatch'), show = px && px[3] > 0;
    e.classList.toggle('empty', !show);
    e.style.background = show ? `rgb(${px.slice(0, 3).join(',')})` : '';
    $('spRgba').textContent = px ? `(${px.join(',')})` : '—';
}

// 選三層哪一層都進來調原圖；模式裡顯示原圖、藏起前後片。追線那張圖（m.img）是原圖跑到 splitAt() 的樣子，
// 畫面上照原圖的擺放、縮 m.vk 倍畫（m.view 是借原圖擺放的假圖層，toWorld/toLocal 用它）
function splitStart(L)
{
    const g = splitGroup(L);
    if (g && splitOld(g)) return showWarn('舊格式的前後片（前片就是原圖），要重拆請先 undo 或刪掉前後片'), null;
    const O = g ? g.O : L;
    if (!O) return showWarn(`${L.name} 的原圖被刪掉了，不能再調前後片`), null;
    if (O.locked) return showWarn(`${O.name} 鎖定中`), null;
    const own = [g?.F, g?.B].find(M => M && splitOwn(M));
    if (own) return showWarn(`${own.name} 拆完後又加了步驟，不能再調前後片；要重拆先 undo`), null;
    const at = splitAt(O), img = at < O.ops.length ? PX.replay(O.src, O.ops.slice(0, at)) : O.canvas;
    const view = {canvas: img, get x() {return O.x;}, get y() {return O.y;}, get a() {return O.a;}, get ox() {return O.ox;}, get oy() {return O.oy;},
                  get scale() {return O.scale;}};
    const m = {type: 'split', layer: O, view, img, vk: [O.canvas.width / img.width, O.canvas.height / img.height],
               F: g?.F ?? null, B: g?.B ?? null, gid: g?.gid ?? null, hist: [], fut: [], changed: false, poly: null, err: null};
    const o = g && splitOp(g.F ?? g.B);
    if (o && o.split.w === img.width && o.split.h === img.height)
    {
        Object.assign(m, {start: {x: o.split.x, y: o.split.y}, c: spOf(o.split), cut: g.cut,
                          method: o.split.method ?? (g.cut && o.split.close != null ? 'wand' : 'trace'), close: o.split.close ?? SP_CLOSE, down: o.split.down ?? true, drop: o.split.drop ?? SP_DROP,
                          right: !!o.split.right, reach: o.split.reach ?? SP_REACH, mark: o.split.mark ? PX.markUnpack(o.split.mark, img.width * img.height) : null,
                          poly: {pts: o.pts.map(([x, y]) => ({x, y})), closed: true}});
        spSet(m, true);
        status(`接著調 ${O.name} 的${g.cut ? '挖除' : '前後片'}`);
        return m;
    }
    const hair = ['hair', 'handF', 'handB'].includes(O.pool) || !!O.glove, method = hair || o?.split.method === 'hand' ? 'hand' : S.sp.method;
    Object.assign(m, {c: spCrit(method), cut: g ? g.cut : hair ? false : S.sp.cut, method, close: S.sp.close, down: S.sp.down, drop: S.sp.drop, right: S.sp.right, reach: S.sp.reach, mark: null});
    m.start = splitDefStart(view, m.c);
    splitRun(m);
    if (o) status(`${O.name} 的尺寸變了，前後片重新追線`);
    return m;
}

// 不透明範圍正中央那一直行上，中央所在（落在線上就取線下面）那段線圍起來的區域的中點，離上下的線都遠一點
function splitDefStart(L, c)
{
    const b = PX.opaqueBounds(L.canvas, trimT()) ?? {x: 0, y: 0, w: L.canvas.width, h: L.canvas.height};
    const x = Math.floor(b.x + b.w / 2), y0 = Math.floor(b.y + b.h / 2), y1 = b.y + b.h;
    const px = (y) => PX.pixelAt(L.canvas, x, y) ?? [0, 0, 0, 0];
    const test = PX.lineTest(c);
    const inside = (y) => {const [r, gg, bl, a] = px(y); return a >= 128 && !test(r, gg, bl);};
    let a = y0;
    while (a < y1 && !inside(a)) a++;
    if (a >= y1) return {x, y: y0};
    let e = a;
    while (a > b.y && inside(a - 1)) a--;
    while (e + 1 < y1 && inside(e + 1)) e++;
    return {x, y: Math.floor((a + e) / 2)};
}

function splitRun(m)
{
    if (m.method === 'hand') {m.err = null; return;}
    const r = m.method === 'wand' ? PX.splitCut(m.img, {...m.start, c: m.c, close: m.close, drop: m.down ? m.drop : 0, right: m.right ? m.reach : 0, mark: m.mark})
                                  : PX.splitTrace(m.img, {...m.start, c: m.c, mark: m.mark});
    m.err = r.err ?? null;
    m.poly = r.pts ? {pts: r.pts, closed: true} : null;
}

// mark 是寫入時才複製（一筆畫線換一個新陣列），所以步驟裡直接放參照
const splitState = (m) => ({poly: m.poly && {...m.poly}, start: m.start, c: m.c, cut: m.cut, method: m.method, close: m.close, down: m.down, drop: m.drop, right: m.right, reach: m.reach,
                            mark: m.mark, err: m.err});

// 改線的條件／挖除／閉運算／往下射：重新追線；rec＝這次拖曳滑桿已經記過一步
function spChange(patch, rec = false)
{
    const m = S.mode, sp = editSp();
    if (!sp) return;
    if (!rec || !m.tRec) spCommit(m, spBefore(m));
    if (rec) m.tRec = true;
    Object.assign(sp, patch);
    splitRun(sp);
    refreshModePanel();
    dirty();
}

function spHover(e)
{
    const sp = editSp(), w = screenToWorld(e), p = toLocal(sp.view, w.x, w.y);
    spSwatch(PX.pixelAt(sp.img, p.x, p.y));
}

// -／+：按住連續調，整段跟拖滑桿一樣只記一步
function spStep(d)
{
    const sp = editSp();
    if (sp?.own)
    {
        const lum = Math.max(0, Math.min(256, sp.c.lum + d));
        if (lum === sp.c.lum) return;
        $('sp-lum').value = $('sp-lum-v').textContent = lum;
        return spChange({c: {lum}}, true);
    }
    const k = S.sp.method, v = Math.max(0, Math.min(256, S.sp.lum[k] + d));
    if (v === S.sp.lum[k]) return;
    S.sp.lum = {...S.sp.lum, [k]: v};
    $('sp-lum').value = $('sp-lum-v').textContent = v;
    spChange({c: spCrit()}, true);
}

function splitStep(m, s = splitState(m))
{
    m.hist.push(s);
    if (m.hist.length > SPLIT_STEPS) m.hist.shift();
    m.fut = [];
    m.changed = true;
}

function splitUndo(m, from, to)
{
    const s = from.pop();
    if (!s) return false;
    to.push(splitState(m));
    Object.assign(m, s, {changed: true});
    spSet(m, true);
    return true;
}

const splitStartHit = (m, w) => {
    const p = toWorld(m.view, m.start.x + 0.5, m.start.y + 0.5);
    return Math.hypot(p.x - w.x, p.y - w.y) * zoomK() < 10;
};

// 切線的編輯共用給前後片模式（sp 就是 mode）跟自動模式（sp 是 mode.sp，只在拆之前有）
const editSp = () => S.mode.type === 'split' ? S.mode : S.mode.type === 'auto' ? S.mode.sp : null;
const spBefore = (m) => m.type === 'split' ? splitState(m) : autoState(m);
const spCommit = (m, before) => m.type === 'split' ? splitStep(m, before) : autoStep(m, before);

// 自動模式只在點到起點、頂點、邊時才改切線，其他是拖零件
function spHit(sp, w)
{
    if (splitStartHit(sp, w)) return true;
    if (!sp.poly) return false;
    const p = toLocal(sp.view, w.x, w.y);
    return polyVertexHit(sp.poly, p) >= 0 || !!polyEdgeHit(sp.poly, p);
}

function splitMoveStart(m, w)
{
    const sp = editSp(), p = toLocal(sp.view, w.x, w.y);
    const start = {x: Math.floor(p.x), y: Math.floor(p.y)};
    if (start.x === sp.start.x && start.y === sp.start.y) return;
    if (drag.before) {spCommit(m, drag.before); drag.before = null;}
    sp.start = start;
    splitRun(sp);
}

function spDelPt(m, i)
{
    const sp = editSp(), P = sp.poly;
    if (P.closed && P.pts.length <= 3) return showWarn('多邊形最少要 3 點');
    spCommit(m, spBefore(m));
    sp.poly = P.pts.length > 1 ? {...P, pts: P.pts.filter((_, k) => k !== i), vert: null, edge: null} : null;
}

// ---------- 畫線標記 ----------
// 在追線那張圖（sp.img）上塗標記蓋過亮度條件，不改圖片；一筆（按下到放開）一步，放開才重新追線
const spPaintOn = () => $('spPaint').checked && editSp()?.method !== 'hand';
const spN = () => Math.min(8, Math.max(1, Math.round(+$('spSize').value || 1)));
const markCount = (mark) => mark ? mark.reduce((n, k) => n + (k ? 1 : 0), 0) : 0;

function spMarkDown(m, w, e)
{
    const sp = editSp();
    const d = {type: 'spMark', v: e.button === 2 ? 0 : e.shiftKey ? PX.MARK_OFF : PX.MARK_ON, before: spBefore(m), own: false, changed: false,
               p: toLocal(sp.view, w.x, w.y)};
    spMarkStamp(m, sp, d, d.p);
    return d;
}

function spMarkStamp(m, sp, d, p)
{
    const W = sp.img.width, H = sp.img.height, n = spN(), b = brushAt(p, n);
    const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), x1 = Math.min(W, b.x + n), y1 = Math.min(H, b.y + n);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++)
    {
        const i = y * W + x;
        if ((sp.mark?.[i] ?? 0) === d.v) continue;
        if (!d.own) {sp.mark = sp.mark?.slice() ?? new Uint8Array(W * H); d.own = true;}
        if (!d.changed) {spCommit(m, d.before); d.changed = true;}
        sp.mark[i] = d.v;
        sp.markCv = null;
    }
}

function spMarkLine(m, sp, d, a, b)
{
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
    for (let i = 1; i <= n; i++) spMarkStamp(m, sp, d, {x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n});
}

function spMarkUp(d)
{
    const sp = editSp();
    if (!d.changed || !sp) return;
    if (!markCount(sp.mark)) sp.mark = null;
    splitRun(sp);
    refreshModePanel();
}

function spMarkClear()
{
    const m = S.mode, sp = editSp();
    if (!sp?.mark) return;
    spCommit(m, spBefore(m));
    sp.mark = null;
    splitRun(sp);
    refreshModePanel();
    dirty();
}

function drawMark(sp, K)
{
    const L = sp.view, W = sp.img.width, H = sp.img.height, cur = spPaintOn() && sp.cursor;
    if (!sp.mark && !cur) return;
    g.save();
    g.translate(L.x, L.y);
    g.rotate(L.a * RAD);
    g.scale(sp.vk[0] * L.scale, sp.vk[1] * L.scale);
    g.translate(-L.ox * W, -L.oy * H);
    if (sp.mark)
    {
        if (sp.markCv?.src !== sp.mark)
        {
            const img = new ImageData(W, H);
            sp.mark.forEach((k, i) => {if (k) img.data.set(k === PX.MARK_ON ? [255, 0, 255, 220] : [0, 255, 255, 220], i * 4);});
            const c = PX.newCanvas(W, H);
            c.getContext('2d').putImageData(img, 0, 0);
            sp.markCv = {src: sp.mark, cv: c};
        }
        g.imageSmoothingEnabled = false;
        g.drawImage(sp.markCv.cv, 0, 0);
    }
    if (cur)
    {
        const n = spN(), b = brushAt(sp.cursor, n);
        g.strokeStyle = S.keys.has('shift') ? '#0ff' : '#f0f';
        g.lineWidth = 2 / K / sp.vk[0] / L.scale;
        g.strokeRect(b.x, b.y, n, n);
    }
    g.restore();
}

// 前後片照原圖現在的步驟重新產生（缺的那張複製原圖補上：前片疊在原圖上、後片放到最底層），擺放、不透明度跟原圖一樣；原圖隱藏，回傳前片
// 挖除只做前片，原本有後片就刪掉
// splitSrc 不進快照，所以 undo／撤掉後也留著（前後片都沒了就不算一組），再拆沿用它的 gid
function splitBuild(O, sp, gid)
{
    const g = splitNew(O), at = splitAt(O);
    const split = {gid, x: sp.start.x, y: sp.start.y, c: sp.c, ...(sp.cut && {cut: true}), method: sp.method,
                   ...(sp.method === 'wand' && {close: sp.close, down: sp.down, drop: sp.drop, right: sp.right, reach: sp.reach}),
                   ...(sp.mark && {mark: PX.markPack(sp.mark)}), w: sp.img.width, h: sp.img.height, n: O.ops.length - at};
    const pts = sp.poly.pts.map(p => [round(p.x, 100), round(p.y, 100)]);
    const F = g?.F ?? cloneAbove(O, `${O.name}-front`);
    if (sp.cut && g?.B) S.layers = S.layers.filter(M => M !== g.B);
    const B = sp.cut ? null : g?.B ?? toBottom(cloneAbove(O, `${O.name}-back`));
    const {x, y, a, ox, oy, scale, opacity} = O;
    for (const [M, keep] of [[F, false], [B, true]].filter(([M]) => M))
    {
        const mask = {type: 'mask', pts, keep, split};
        Object.assign(M, {x, y, a, ox, oy, scale, opacity, visible: true, ops: [...O.ops.slice(0, at), mask, ...O.ops.slice(at)],
                          canvas: PX.replay(sp.img, [mask, ...O.ops.slice(at)])});
    }
    O.splitSrc = gid;
    O.visible = false;
    return F;
}

// 記一筆群組 undo、選前片
function splitApply(m)
{
    const O = m.layer;
    hist.push({group: [hist.snapList(S), hist.snap(O, true), ...[m.F, m.B].filter(Boolean).map(M => hist.snap(M, true))]});
    const F = S.active = splitBuild(O, m, m.gid ?? O.splitSrc ?? autoGid());
    if (!m.gid) dollStack(O);
    status(m.cut ? `${O.name} 挖除 → ${F.name}` : `${O.name} 拆成 ${F.name}＋${splitNew(O).B.name}`);
}

// 撤掉：刪掉前後片、原圖重新顯示並選取，記一筆 undo
function splitRevoke()
{
    const m = S.mode, O = m.layer;
    if (m.type !== 'split' || !m.gid) return;
    hist.push({group: [hist.snapList(S), hist.snap(O, true)]});
    S.layers = S.layers.filter(L => L !== m.F && L !== m.B);
    O.visible = true;
    S.active = O;
    S.mode = {type: 'move'};
    status(`撤掉 ${O.name} 的前後片`);
    refreshAll();
}

function drawSplit(m, K)
{
    const L = m.view;
    drawMark(m, K);
    if (m.poly)
    {
        if (m.poly.closed)
        {
            g.fillStyle = 'rgba(255,0,255,.3)';
            g.beginPath();
            m.poly.pts.forEach((p, i) => {const w = toWorld(L, p.x, p.y); i ? g.lineTo(w.x, w.y) : g.moveTo(w.x, w.y);});
            g.closePath();
            g.fill();
        }
        g.strokeStyle = '#f0f';
        drawPolyEdit(m.poly, L, K);
    }
    if (m.method !== 'hand') drawCross(toWorld(L, m.start.x + 0.5, m.start.y + 0.5), K, '#0ff');
}

function drawCross(c, K, color)
{
    const r = 8 / K;
    g.strokeStyle = color;
    g.lineWidth = 2 / K;
    g.beginPath();
    g.moveTo(c.x - r, c.y); g.lineTo(c.x + r, c.y);
    g.moveTo(c.x, c.y - r); g.lineTo(c.x, c.y + r);
    g.stroke();
    g.beginPath();
    g.arc(c.x, c.y, r / 2, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 1 / K;
}

function setOrigin(L, ox, oy)
{
    const p = toWorld(L, ox * L.canvas.width, oy * L.canvas.height, [1, 1]);
    Object.assign(L, {ox, oy, x: p.x, y: p.y});
}

// ---------- 繪製 ----------

let raf = 0;
function dirty() {if (!raf) raf = requestAnimationFrame(render);}

function render()
{
    raf = 0;
    if (S.mode.type === 'warp' && S.mode.stale) updateWarp(S.mode);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== w || cv.height !== h) {cv.width = w; cv.height = h;}
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    const K = zoomK();
    const view = () => g.setTransform(K, 0, 0, K, S.view.px, S.view.py);
    const m = S.mode, split = m.type === 'split';
    for (const L of S.layers)
    {
        if (split ? L !== m.layer && (!L.visible || L === m.F || L === m.B) : !L.visible) continue;
        const [sx, sy] = modeScale(L), img = layerImg(L);
        g.imageSmoothingEnabled = K * L.scale * Math.min(sx, sy) < 1;
        view();
        g.translate(L.x, L.y);
        g.rotate(L.a * RAD);
        g.scale(sx * L.scale, sy * L.scale);
        g.globalAlpha = L.opacity;
        g.drawImage(img, -L.ox * img.width, -L.oy * img.height);
        g.globalAlpha = 1;
    }
    view();
    g.lineWidth = 1 / K;
    drawRefs(K);
    drawOrigins(K);
    drawOverlay(K);
    drawSelBand(K);
    updateTitle();
}

function drawOrigins(K)
{
    if (!$('showOrigin').checked) return;
    const r = 6 / K;
    for (const L of S.layers)
    {
        if (!L.visible) continue;
        g.strokeStyle = L === S.active ? '#ff0' : '#f90';
        g.beginPath();
        g.moveTo(L.x - r, L.y); g.lineTo(L.x + r, L.y);
        g.moveTo(L.x, L.y - r); g.lineTo(L.x, L.y + r);
        g.stroke();
        g.beginPath();
        g.arc(L.x, L.y, r / 2, 0, Math.PI * 2);
        g.stroke();
    }
}

function poly(pts)
{
    g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
    g.closePath();
    g.stroke();
}

function drawRefs(K)
{
    const x0 = -S.view.px / K, y0 = -S.view.py / K, W = cv.width / K, H = cv.height / K;
    g.strokeStyle = 'rgba(255,80,80,.8)';
    g.beginPath();
    g.moveTo(x0, 0); g.lineTo(x0 + W, 0);
    g.moveTo(0, y0); g.lineTo(0, y0 + H);
    g.stroke();

    g.setLineDash([4 / K, 4 / K]);
    g.strokeStyle = 'rgba(255,255,255,.6)';
    g.strokeRect(-FIG.w / 2, FIG.cy - FIG.h / 2, FIG.w, FIG.h);
    g.setLineDash([]);

    g.strokeStyle = 'rgba(80,220,255,.9)';
    g.strokeRect(-TILE / 2, -TILE / 2, TILE, TILE);
    g.beginPath();
    g.arc(0, 0, 4 / K, 0, Math.PI * 2);
    g.stroke();
}

// 框選中：框＋即時框出會被選到的圖層（Ctrl＝加選洋紅、一般青色）
function drawSelBand(K)
{
    if (drag?.type !== 'selBand') return;
    const {a, b} = drag;
    g.lineWidth = 1 / K;
    g.strokeStyle = drag.add ? '#f0f' : '#0ff';
    for (const M of drag.hits) poly(corners(M));
    g.setLineDash([3 / K, 3 / K]);
    g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    g.setLineDash([]);
}

function drawOverlay(K)
{
    const L = S.active, m = S.mode;
    if (!L) return;
    g.setLineDash([3 / K, 3 / K]);
    g.strokeStyle = 'rgba(120,200,255,.8)';
    const main = m.type === 'scale' ? m.layer : L;
    for (const M of m.type === 'scale' ? m.items.map(it => it.layer) : selected()) if (M !== main) poly(corners(M));
    g.strokeStyle = 'rgba(255,220,0,.8)';
    poly(corners(main));
    g.setLineDash([]);

    if (m.type === 'warp') drawWarp(m, K);
    if (m.type === 'crop') drawCrop(m, L, K);
    if (m.type === 'sep' && m.layer === L) drawSep(m, L, K);
    if (m.type === 'pixel') drawPixel(m, L, K);
    if (m.type === 'split') drawSplit(m, K);
    if (m.type === 'auto' && m.sp) drawSplit(m.sp, K);
    const wp = autoWeapon(m);
    if (wp) drawCross(wp.C, K, '#f90');
    if (m.type === 'scale')
    {
        g.fillStyle = '#fff';
        g.strokeStyle = '#000';
        for (const p of corners(m.layer))
        {
            g.fillRect(p.x - 4 / K, p.y - 4 / K, 8 / K, 8 / K);
            g.strokeRect(p.x - 4 / K, p.y - 4 / K, 8 / K, 8 / K);
        }
    }
}

function fitView()
{
    const pts = [{x: -FIG.w / 2, y: FIG.cy - FIG.h / 2}, {x: FIG.w / 2, y: FIG.cy + FIG.h / 2},
                 ...S.layers.filter(L => L.visible).flatMap(corners)];
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const K = Math.min(cv.clientWidth / (maxX - minX), cv.clientHeight / (maxY - minY)) * 0.85;
    S.view.zoom = K;
    S.view.px = cv.clientWidth / 2 - (minX + maxX) / 2 * K;
    S.view.py = cv.clientHeight / 2 - (minY + maxY) / 2 * K;
    dirty();
}

// ---------- 模式：移動 / 裁切 / 縮放 / 清除透明 / 顏色 ----------

// 切換圖層／模式時，變形有沒套用的修改先問
function leaveMode()
{
    const m = S.mode;
    if (m.type === 'warp' && m.changed && confirm('有未套用的變形框，要套用嗎？（取消＝放棄）')) applyMode();
    else if (m.type === 'pixel' && m.changed && confirm('有未套用的像素修補，要套用嗎？（取消＝放棄）')) applyMode();
    else if (m.type === 'split' && m.changed && m.poly?.closed && confirm('有未套用的前後片，要套用嗎？（取消＝放棄）')) applyMode();
    else cancelMode();
}

function setMode(type)
{
    leaveMode();
    const L = S.active;
    if (type !== 'move' && type !== 'sl' && (!L || L.locked && !(type === 'scale' && multi())))
    {
        showWarn('先選一個沒鎖定的圖層');
        type = 'move';
    }
    else if (type === 'pixel' && !L.visible)
    {
        showWarn('選取的圖層隱藏中，先打開顯示');
        type = 'move';
    }
    else if (type === 'warp' && hasPaint(L))
    {
        showWarn('這層有像素修補，縮放／變形會讓修補對不上；要先到「像素」模式按「清除修補」');
        type = 'move';
    }
    else if (type === 'sep' && sepBlock(L))
    {
        showWarn(sepBlock(L));
        type = 'move';
    }
    if (type === 'crop') S.mode = {type, layer: L, rect: null, poly: null};
    else if (type === 'sep') S.mode = sepCalc({type, layer: L});
    else if (type === 'scale') S.mode = scaleStart(L) ?? {type: 'move'};
    else if (type === 'alpha') {S.mode = {type, layer: L, t: +$('alT').value, preview: null}; updateAlpha();}
    else if (type === 'color') {S.mode = {type, layer: L, preview: null}; updateColor();}
    else if (type === 'removeGreen') {
        S.mode = {type, layer: L, ...ST.get('green'), preview: null};
        updateRemoveGreen();
    }
    else if (type === 'warp') S.mode = warpStart(L);
    else if (type === 'auto') S.mode = autoEnter(L) ?? {type: 'move'};
    else if (type === 'pixel') S.mode = pixelStart(L);
    else if (type === 'split') S.mode = splitStart(L) ?? {type: 'move'};
    else if (type === 'icon') S.mode = {type, layer: L};
    else if (type === 'sl') S.mode = {type};
    else S.mode = {type: 'move'};
    refreshAll();
    if (multi() && !['move', 'sl', 'scale'].includes(S.mode.type)) status(`多選時這個模式只作用在 ${L.name}`);
}

// 目前的圖相對原圖縮了多少（只看 xform，裁切不算縮放）；縮放面板的 % 以原圖為 100
const srcScale = (L) => L.ops.reduce((k, o) => o.type === 'xform' ? k * o.w / o.sw : k, 1);

// 不能縮放的原因（空字串＝可以）
function scaleBlock(L)
{
    if (L.locked) return `${L.name} 鎖定中`;
    if (pinned(L)) return `${L.name} 照 part.json 擺放，大小去部位／試穿分頁改`;
    if (autoOwner(L)) return '';
    if (hasPaint(L)) return `${L.name} 有像素修補，縮放／變形會讓修補對不上；要先到「像素」模式按「清除修補」`;
    return splitNew(L) ? splitScaleBlock(splitNew(L)) : '';
}

// 縮放模式：items 每層一筆 {layer, sx, sy, k, snap}，第一筆就是 m 本身（畫把手的那層）；
// 多選時 % 跟寬高都是絕對值（每層變成同一個原圖%／寬／高），不能縮的跳過、同一組前後片只算一次、連動的頭髮跟著頭
function scaleStart(L)
{
    const seen = new Set(), list = [], skip = [];
    for (const M of [L, ...selected().filter(M => M !== L)])
    {
        if (seen.has(M)) continue;
        linked(M).forEach(x => seen.add(x));
        const why = scaleBlock(M);
        why ? skip.push(why) : list.push(M);
    }
    const hairs = list.flatMap(M => {const H = autoOwner(M) && hairOf(autoOwner(M)); return H ? linked(H) : [];});
    for (const M of list.filter(M => hairs.includes(M))) skip.push(`${M.name} 跟著頭一起縮（頭髮連動）`);
    const items = list.filter(M => !hairs.includes(M)).map(M => ({layer: M, sx: 1, sy: 1, k: srcScale(M), snap: hist.snap(M)}));
    if (!items.length) return showWarn(skip.join('\n')), null;
    if (skip.length) showWarn(`略過：\n${skip.join('\n')}`);
    const [m] = items;
    return Object.assign(m, {type: 'scale', items, lock: items.some(it => autoOwner(it.layer)) || $('scLock').checked});
}

// 多選：其他層照主要那層的原圖% 跟著
function scaleFollow(m)
{
    for (const it of m.items) if (it !== m) Object.assign(it, {sx: m.sx * m.k / it.k, sy: m.sy * m.k / it.k});
}

// 每層照自己的路套用（自動零件改存檔%、手動前後片整組重烤、一般層加 xform），整次一步 undo
function scaleApply(m)
{
    const keep = hist.undos;
    hist.undos = [];
    for (const it of m.items)
    {
        const L = it.layer;
        if (autoOwner(L))
        {
            const dx = L.x - it.snap.x, dy = L.y - it.snap.y;
            History.restore(it.snap);
            autoRescale(L, it.sx, dx, dy);
        }
        else if (splitNew(L)) splitRescale(L, it);
        else
        {
            const W = L.canvas.width, H = L.canvas.height;
            const w = Math.max(1, Math.round(W * it.sx)), h = Math.max(1, Math.round(H * it.sy));
            if (w !== W || h !== H)
            {
                hist.push(it.snap);
                pushOp(L, {type: 'xform', sx: 0, sy: 0, sw: W, sh: H, w, h, smooth: $('scSmooth').checked});
            }
            else if (L.x !== it.snap.x || L.y !== it.snap.y) hist.push(it.snap);
        }
    }
    const add = hist.undos;
    hist.undos = keep;
    if (add.length) hist.push(add.length === 1 ? add[0] : {group: add.reverse().flatMap(s => s.group ?? [s])});
}

function cancelMode()
{
    const m = S.mode;
    if (m.type === 'move') return;
    if (m.type === 'scale') m.items.forEach(it => History.restore(it.snap));
    if (m.type === 'warp') History.restore(m.snap);
    if (m.type === 'auto' && m.hist?.length) hist.push(m.snap);
    S.mode = {type: 'move'};
    refreshAll();
}

function applyMode()
{
    const m = S.mode, L = m.layer;
    if (m.type === 'crop')
    {
        const sel = cropSel(m);
        if (!sel) return;
        const how = cropHow();
        if (how === 'keep') {hist.record(L); sel.keep(L);}
        else if (how === 'cut') {hist.record(L); sel.cut(L);}
        else
        {
            hist.push({group: [hist.snapList(S), hist.snap(L)]});
            const C = cloneAbove(L, L.name);
            sel.keep(C);
            if (how === 'move') sel.cut(L);
            S.active = C;
        }
    }
    else if (m.type === 'sep')
    {
        if (!sepApply(m)) return;
    }
    else if (m.type === 'scale') scaleApply(m);
    else if (m.type === 'alpha')
    {
        hist.record(L);
        pushOp(L, {type: 'alpha', t: m.t});
    }
    else if (m.type === 'color')
    {
        hist.record(L);
        pushOp(L, colorOp());
    }
    else if (m.type === 'removeGreen')
    {
        hist.record(L);
        const green = pickKeys(m, Object.values(RG_F));
        pushOp(L, {type: 'removeGreen', ...green});
        ST.set('green', green);
    }
    else if (m.type === 'warp')
    {
        const frames = warpKept(m.frames);
        if (!m.changed) History.restore(m.snap);
        else
        {
            if (m.stale) updateWarp(m);
            L.ops = frames.length ? [...m.baseOps, warpOp(frames)] : m.baseOps;
        }
        if (L.ops !== m.snap.ops || L.canvas !== m.snap.canvas) hist.push(m.snap);
    }
    else if (m.type === 'pixel')
    {
        if (m.changed)
        {
            const px = pixelList(m);
            Object.assign(L, px.length ? {ops: [...m.baseOps, {type: 'paint', px}], canvas: PX.paint(m.base, {px})} : {ops: m.baseOps, canvas: m.base});
            hist.push(m.snap);
        }
    }
    else if (m.type === 'auto')
    {
        if (!m.parts) autoSplit(m);
        return refreshAll();
    }
    else if (m.type === 'split')
    {
        if (!m.poly?.closed) return showWarn(m.err ?? (m.poly ? '多邊形還沒閉合' : '還沒有後片的範圍'));
        splitApply(m);
    }
    else return;
    S.mode = {type: 'move'};
    refreshAll();
}

const cropHow = () => document.querySelector('[name=cropMode]:checked').value;
const cropShape = () => document.querySelector('[name=cropShape]:checked').value;

function cropRect(r, L)
{
    const cl = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
    const W = L.canvas.width, H = L.canvas.height;
    return {x0: cl(Math.min(r.ax, r.bx), W), y0: cl(Math.min(r.ay, r.by), H),
            x1: cl(Math.max(r.ax, r.bx), W), y1: cl(Math.max(r.ay, r.by), H)};
}

// 外接矩形往外取整，限制在圖內（頂點可以點在圖外）
function polyRect(pts, L)
{
    const cl = (v, max) => Math.min(max, Math.max(0, v));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return {x0: cl(Math.floor(Math.min(...xs)), L.canvas.width), y0: cl(Math.floor(Math.min(...ys)), L.canvas.height),
            x1: cl(Math.ceil(Math.max(...xs)), L.canvas.width), y1: cl(Math.ceil(Math.max(...ys)), L.canvas.height)};
}

// 目前的選取範圍：keep(T) 只留範圍內並裁到外接矩形，cut(T) 挖掉範圍內
function cropSel(m)
{
    const L = m.layer;
    if (cropShape() === 'rect')
    {
        if (!m.rect) return null;
        const {x0, y0, x1, y1} = cropRect(m.rect, L), w = x1 - x0, h = y1 - y0;
        if (w < 1 || h < 1) return null;
        return {keep: T => applyCrop(T, x0, y0, w, h), cut: T => pushOp(T, {type: 'erase', x: x0, y: y0, w, h})};
    }
    if (!m.poly?.closed) return null;
    const pts = m.poly.pts.map(p => [round(p.x, 100), round(p.y, 100)]);
    const {x0, y0, x1, y1} = polyRect(pts, L);
    if (x1 - x0 < 1 || y1 - y0 < 1) return null;
    return {keep: T => {pushOp(T, {type: 'mask', pts, keep: true}); applyCrop(T, x0, y0, x1 - x0, y1 - y0);},
            cut: T => pushOp(T, {type: 'mask', pts, keep: false})};
}

// ---------- 多邊形裁切（頂點存圖層本地座標；本地距離＝世界距離 ÷ scale；前後片的本地座標是縮小前的，還要除 vk） ----------

// 螢幕 px 換成多邊形所在圖層的像素
const scrPx = (n) => {const sp = editSp(); return n / zoomK() / (sp?.vk?.[0] ?? 1) / (sp?.view ?? S.mode.layer).scale;};
const polyTol = () => scrPx(8);
const polyLayer = (m) => m.view ?? m.layer;

// Shift：從 from 出發的方向鎖在 45° 的倍數
function snap45(from, p)
{
    const d = Math.hypot(p.x - from.x, p.y - from.y), a = Math.round(Math.atan2(p.y - from.y, p.x - from.x) / (Math.PI / 4)) * Math.PI / 4;
    return {x: from.x + d * Math.cos(a), y: from.y + d * Math.sin(a)};
}

function polyEdgeHit(P, p)
{
    const n = P.pts.length;
    let best = null;
    for (let i = 0; i < n; i++)
    {
        const a = P.pts[i], b = P.pts[(i + 1) % n];
        const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
        const t = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
        const q = {x: a.x + t * dx, y: a.y + t * dy}, d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < polyTol() && (!best || d < best.d)) best = {i, q, d};
    }
    return best;
}

const polyVertexHit = (P, p) => P.pts.findIndex(v => Math.hypot(v.x - p.x, v.y - p.y) < polyTol());
const polyNearFirst = (P, p) => P.pts.length >= 3 && Math.hypot(P.pts[0].x - p.x, P.pts[0].y - p.y) < polyTol();
// 手繪按住 Ctrl（沒按 Shift）＝磁性套索
const magOn = (m, e) => m.method === 'hand' && e.ctrlKey && !e.shiftKey && !m.poly?.closed;

function polyPointerDown(m, e)
{
    const w = screenToWorld(e), raw = toLocal(polyLayer(m), w.x, w.y), P = m.poly;
    if (!P)
    {
        const p = magOn(m, e) ? PX.edgeNear(magGrad(m), raw, scrPx(ST.get('mag').width), ST.get('mag').contrast) ?? raw : raw;
        m.poly = {pts: [p], closed: false, cursor: p};
        if (m.mag) m.mag.trail = [p];
        return null;
    }
    if (!P.closed)
    {
        if (e.detail >= 2) P.closed = P.pts.length >= 3;
        else if (magOn(m, e)) magClick(m, raw);
        else if (polyNearFirst(P, raw)) P.closed = true;
        else P.pts = [...P.pts, e.shiftKey ? snap45(P.pts.at(-1), raw) : raw];
        return null;
    }
    const i = polyVertexHit(P, raw);
    if (i >= 0) return {type: 'polyPt', i};
    const hit = polyEdgeHit(P, raw);
    if (!hit) return null;
    P.pts = [...P.pts.slice(0, hit.i + 1), hit.q, ...P.pts.slice(hit.i + 1)];
    P.edge = null;
    return {type: 'polyPt', i: hit.i + 1};
}

function polyDrag(m, e, i)
{
    const P = m.poly, w = screenToWorld(e), raw = toLocal(polyLayer(m), w.x, w.y);
    const prev = P.pts[(i - 1 + P.pts.length) % P.pts.length];
    P.pts = P.pts.map((v, k) => k === i ? (e.shiftKey ? snap45(prev, raw) : raw) : v);
}

function polyHover(m, e)
{
    const P = m.poly, w = screenToWorld(e), raw = toLocal(polyLayer(m), w.x, w.y);
    if (m.mag && !e.ctrlKey) magEnd(m);
    if (m.mag && P.live) delete P.live;
    if (!P.closed && magOn(m, e)) {magHover(m, raw); P.vert = null;}
    else if (!P.closed)
    {
        P.cursor = e.shiftKey && P.pts.length ? snap45(P.pts.at(-1), raw) : raw;
        const v = polyVertexHit(P, raw);
        P.vert = v >= 0 ? v : null;
    }
    else
    {
        const v = polyVertexHit(P, raw);
        P.vert = v >= 0 ? v : null;
        P.edge = v < 0 ? polyEdgeHit(P, raw)?.i ?? null : null;
    }
}

// Backspace：刪最後一點；已閉合就先解開閉合
function polyBack(m)
{
    const P = m.poly;
    if (P.closed) P.closed = false;
    else if (P.pts.length > 1) P.pts = P.pts.slice(0, -1);
    else m.poly = null;
}

// 手繪按住 Ctrl＝磁性套索（m.mag＝這次按住的 session）：移動時從最後一點沿顏色邊界即時尋路到游標，路徑走滿 freq 就把那段簡化成頂點釘下來；
// Ctrl＋點收進到游標那段，靠近第一點就接回去閉合；放開 Ctrl 丟掉黃線，整段按住期間記一步 undo
const MAG_TOL = 0.75, MAG_KEYS = ['width', 'freq', 'contrast'];
const magGrad = (m) => PX.gradMap(m.view.canvas);

function magBegin(m, before = spBefore(S.mode))
{
    m.mag = {before, changed: false, trail: m.poly ? [m.poly.pts.at(-1)] : []};
}

function magEnd(m)
{
    const s = m.mag;
    if (!s) return;
    m.mag = null;
    if (m.poly) delete m.poly.live;
    if (s.changed) spCommit(S.mode, s.before);
}

function magPath(m, to)
{
    const {width, contrast} = ST.get('mag');
    return PX.liveWire(magGrad(m), m.poly.pts.at(-1), to, [...m.mag.trail, to], scrPx(width), contrast);
}

function magHover(m, raw)
{
    const P = m.poly, s = m.mag ?? (magBegin(m), m.mag), F = scrPx(ST.get('mag').freq);
    let path = magPath(m, raw);
    for (;;)
    {
        let len = 0, i = 1;
        for (; i < path.length; i++)
        {
            len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
            if (len >= F) break;
        }
        if (i >= path.length - 1) break;
        const pin = path[i];
        P.pts = [...P.pts, ...PX.simplify(path.slice(0, i + 1), MAG_TOL).slice(1)];
        s.changed = true;
        const k = s.trail.reduce((b, t, j) => Math.hypot(t.x - pin.x, t.y - pin.y) < Math.hypot(s.trail[b].x - pin.x, s.trail[b].y - pin.y) ? j : b, 0);
        s.trail = [pin, ...s.trail.slice(k + 1)];
        path = path.slice(i);
    }
    s.trail.push(raw);
    P.live = PX.simplify(path, MAG_TOL).slice(1);
    P.cursor = path.at(-1);
}

function magClick(m, raw)
{
    const P = m.poly, s = m.mag ?? (magBegin(m), m.mag);
    const close = polyNearFirst(P, raw);
    const add = PX.simplify(magPath(m, close ? P.pts[0] : raw), MAG_TOL).slice(1);
    if (close && add.length && polyNearFirst(P, add.at(-1))) add.pop();
    P.pts = [...P.pts, ...add];
    if (close) P.closed = P.pts.length >= 3;
    delete P.live;
    P.cursor = P.pts.at(-1);
    s.trail = [P.pts.at(-1)];
}

function drawCrop(m, L, K)
{
    g.strokeStyle = {keep: '#0f0', cut: '#f44', move: '#f0f', copy: '#0cf'}[cropHow()];
    if (cropShape() === 'rect')
    {
        if (!m.rect) return;
        const {x0, y0, x1, y1} = cropRect(m.rect, L);
        poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => toWorld(L, x, y)));
        return;
    }
    if (m.poly) drawPolyEdit(m.poly, L, K);
}

function drawPolyEdit(P, L, K)
{
    const wp = P.pts.map(p => toWorld(L, p.x, p.y));
    if (P.closed)
    {
        poly(wp);
        if (P.edge != null)
        {
            const a = wp[P.edge], b = wp[(P.edge + 1) % wp.length];
            g.lineWidth = 3 / K;
            g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
            g.lineWidth = 1 / K;
        }
    }
    else
    {
        const c = toWorld(L, P.cursor.x, P.cursor.y);
        g.beginPath();
        [...wp, ...(P.live ? [] : [c])].forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
        g.stroke();
        if (P.live)
        {
            const s = g.strokeStyle;
            g.strokeStyle = '#ff0';
            g.beginPath();
            [wp.at(-1), ...P.live.map(p => toWorld(L, p.x, p.y))].forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
            g.stroke();
            g.strokeStyle = s;
        }
    }
    g.fillStyle = '#fff';
    wp.forEach((p, i) => {
        const r = ((i === 0 && !P.closed && polyNearFirst(P, P.cursor)) || i === P.vert ? 6 : 3) / K;
        g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        g.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
    });
}

function updateAlpha()
{
    const m = S.mode;
    m.preview = PX.alphaClear(m.layer.canvas, m.t);
    dirty();
}

const colorHow = () => document.querySelector('[name=colorMode]:checked').value;
const byte = (id, min) => Math.min(255, Math.max(min, Math.round(+$(id).value || 0)));

function colorOp()
{
    const v = parseInt($('colRgb').value.slice(1), 16);
    const rgb = {r: v >> 16, g: (v >> 8) & 255, b: v & 255};
    return colorHow() === 'fill' ? {type: 'fill', ...rgb, a: byte('colA', 0), t: byte('colT', 1)} : {type: 'key', ...rgb};
}

function updateColor()
{
    const m = S.mode, op = colorOp();
    m.preview = op.type === 'fill' ? PX.fill(m.layer.canvas, op) : PX.key(m.layer.canvas, op);
    dirty();
}

function updateRemoveGreen()
{
    const m = S.mode;
    m.preview = PX.removeGreen(m.layer.canvas, m);
    dirty();
}

// 滴管只吸 RGB，填色的 alpha 不跟著變（不然吸到半透明邊緣會被改掉）
function pickColor(w)
{
    const m = S.mode, p = toLocal(m.layer, w.x, w.y);
    const px = PX.pixelAt(m.layer.canvas, p.x, p.y);
    if (!px) return;
    setRgb(px);
    updateColor();
}

// 把手位置投影到「未旋轉、以中心點為原點」的座標，跟角落原本的位置比出倍率
function scaleByHandle(w, [cx, cy])
{
    const m = S.mode, L = m.layer;
    const c = {x: (cx - L.ox) * L.canvas.width * L.scale, y: (cy - L.oy) * L.canvas.height * L.scale};
    const r = -L.a * RAD, dx = w.x - L.x, dy = w.y - L.y;
    const mx = dx * Math.cos(r) - dy * Math.sin(r), my = dx * Math.sin(r) + dy * Math.cos(r);
    if (m.lock)
    {
        const d = c.x * c.x + c.y * c.y;
        if (d) m.sx = m.sy = Math.max(0.01, (mx * c.x + my * c.y) / d);
    }
    else
    {
        if (c.x) m.sx = Math.max(0.01, mx / c.x);
        if (c.y) m.sy = Math.max(0.01, my / c.y);
    }
    scaleFollow(m);
}

// ---------- 變形 ----------
// 框的矩形和網格點都在「變形前那張圖（input）」的座標；base 是 input 的中心點在世界座標的位置
// 最後一步就是 warp 時接著編輯同一組框：拿掉它重播出 input，再從它的 bounds 反推變形前的 x/y
// changed：這次進模式後有動過，切換圖層／模式時才要問

const wpN = (id) => Math.min(12, Math.max(1, Math.round(+$(id).value || 1)));
const warpCur = (m) => m.frames[m.cur] ?? null;
const warpGridOf = (f) => PX.warpGrid(f.cols, f.rows, f.w, f.h).map(p => ({x: p.x + f.x, y: p.y + f.y}));

function warpIsIdentity(f)
{
    const grid = warpGridOf(f);
    return f.pts.every((p, k) => Math.abs(p.x - grid[k].x) < 1e-6 && Math.abs(p.y - grid[k].y) < 1e-6);
}

const warpCopy = ({x, y, w, h, cols, rows, pts}) => ({x, y, w, h, cols, rows, pts: pts.map(p => ({x: p.x, y: p.y}))});

// 每個框有自己的步驟 hist（改之前的樣子）跟 fut（redo），hist 跟著框寫進 op，確定後、存專案再開都還能退
// 沒變形也沒步驟的框不寫
const WARP_HIST = 50;
const warpOp = (frames) => ({type: 'warp', frames: frames.map(f => f.hist.length ? {...warpCopy(f), hist: f.hist.map(warpCopy)} : warpCopy(f))});
const warpKept = (frames) => frames.filter(f => f.hist.length || !warpIsIdentity(f));
const warpFrame = (g) => ({...warpCopy(g), hist: (g.hist ?? []).map(warpCopy), fut: [], sel: new Set(), edited: !warpIsIdentity(g)});

function warpRecord(m)
{
    const f = warpCur(m);
    f.hist.push(warpCopy(f));
    if (f.hist.length > WARP_HIST) f.hist.shift();
    f.fut.length = 0;
    m.frameRedo.length = 0;
    m.changed = true;
}

function warpSetGeom(f, s)
{
    Object.assign(f, warpCopy(s));
    f.sel.clear();
    f.edited = !warpIsIdentity(f);
}

// Ctrl+Z：退目前這框；這框退到剛拉出來的樣子再按就拿掉它；一個框都沒有時依序救回 Delete 掉的框
function warpUndo(m)
{
    const f = warpCur(m);
    if (f?.hist.length)
    {
        f.fut.push(warpCopy(f));
        warpSetGeom(f, f.hist.pop());
    }
    else if (f)
    {
        m.frameRedo.push({add: f, i: m.cur});
        m.frames.splice(m.cur, 1);
        m.cur = m.frames.length - 1;
    }
    else if (m.deleted.length)
    {
        const {f: g, i} = m.deleted.pop();
        m.frames.splice(i, 0, g);
        m.cur = m.frames.indexOf(g);
        m.frameRedo.push({del: g});
    }
    else return false;
    m.changed = m.stale = true;
    return true;
}

function warpRedo(m)
{
    const f = warpCur(m), r = m.frameRedo.at(-1);
    if (f?.fut.length)
    {
        f.hist.push(warpCopy(f));
        warpSetGeom(f, f.fut.pop());
    }
    else if (r?.add)
    {
        m.frameRedo.pop();
        m.frames.splice(r.i, 0, r.add);
        m.cur = m.frames.indexOf(r.add);
    }
    else if (r?.del)
    {
        m.frameRedo.pop();
        const i = m.frames.indexOf(r.del);
        m.frames.splice(i, 1);
        m.deleted.push({f: r.del, i});
        m.cur = m.frames.length - 1;
    }
    else return false;
    m.changed = m.stale = true;
    return true;
}

function warpStart(L)
{
    const m = {type: 'warp', layer: L, snap: hist.snap(L), deleted: [], frameRedo: [], frames: [], cur: -1, stale: false, changed: false};
    const last = L.ops.at(-1);
    if (last?.type !== 'warp')
    {
        Object.assign(m, {baseOps: L.ops, input: L.canvas, base: {x: L.x, y: L.y}});
        return m;
    }
    m.baseOps = L.ops.slice(0, -1);
    m.input = PX.replay(L.src, m.baseOps);
    const W = m.input.width, H = m.input.height;
    const frames = last.frames ?? [{x: 0, y: 0, w: W, h: H, cols: last.cols, rows: last.rows, pts: last.pts}];
    const b = last.frames ? PX.warpFramesBounds(frames, W, H) : PX.warpBounds(last);
    m.base = toWorld(L, L.ox * W - b.bx, L.oy * H - b.by, [1, 1]);
    m.frames = frames.map(warpFrame);
    m.cur = m.frames.length - 1;
    return m;
}

function warpAddFrame(m, r)
{
    const f = warpFrame({...r, cols: wpN('wpCols'), rows: wpN('wpRows'), pts: []});
    f.pts = warpGridOf(f);
    f.edited = false;
    m.frames.push(f);
    m.cur = m.frames.length - 1;
    m.frameRedo.length = 0;
    m.changed = m.stale = true;
    return f;
}

function warpDeleteFrame(m)
{
    if (!warpCur(m)) return;
    m.deleted.push({f: warpCur(m), i: m.cur});
    m.frames.splice(m.cur, 1);
    m.cur = m.frames.length - 1;
    m.frameRedo.length = 0;
    m.changed = m.stale = true;
}

// 世界座標拖出來的範圍換成 input 座標的整數矩形，限制在圖內
function warpRectFrom(m, a, b)
{
    const p = warpLocal(m, a), q = warpLocal(m, b), W = m.input.width, H = m.input.height;
    const cl = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
    const x0 = cl(Math.min(p.x, q.x), W), x1 = cl(Math.max(p.x, q.x), W);
    const y0 = cl(Math.min(p.y, q.y), H), y1 = cl(Math.max(p.y, q.y), H);
    return x1 - x0 >= 2 && y1 - y0 >= 2 ? {x: x0, y: y0, w: x1 - x0, h: y1 - y0} : null;
}

const warpRectPts = (m, r) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => warpWorld(m, {x: r.x + u * r.w, y: r.y + v * r.h}));

// 調整大小的把手放在框外 10 螢幕 px，避開剛好在框邊上的網格點；sx/sy：-1 動左／上邊、1 動右／下邊
const HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

function warpHandles(m, f, K)
{
    const a = m.layer.a * RAD, c = Math.cos(a), s = Math.sin(a), d = 10 / K;
    return HANDLES.map(([sx, sy]) => {
        const p = warpWorld(m, {x: f.x + (sx + 1) / 2 * f.w, y: f.y + (sy + 1) / 2 * f.h});
        const n = Math.hypot(sx, sy), ux = sx / n * d, uy = sy / n * d;
        return {sx, sy, x: p.x + ux * c - uy * s, y: p.y + ux * s + uy * c};
    });
}

function warpHit(m, w)
{
    const f = warpCur(m), K = zoomK();
    if (!f) return null;
    let best = -1, bd = 8;
    f.pts.forEach((pt, k) => {
        const p = warpWorld(m, pt), d = Math.hypot(p.x - w.x, p.y - w.y) * K;
        if (d < bd) {bd = d; best = k;}
    });
    if (best >= 0) return {pt: best};
    const h = warpHandles(m, f, K).find(h => Math.hypot(h.x - w.x, h.y - w.y) * K < 7);
    return h ? {handle: h} : null;
}

// 點一下（沒拖）：點在框裡就切到那個框，重疊時從上面往下輪；點空白取消選點
function warpClick(m, w)
{
    const p = warpLocal(m, w);
    const hits = m.frames.map((_, i) => i).reverse().filter(i => {
        const f = m.frames[i];
        return p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h;
    });
    const i = hits[(hits.indexOf(m.cur) + 1) % hits.length];
    if (hits.length && i !== m.cur) m.cur = i;
    else warpCur(m)?.sel.clear();
}

function warpWorld(m, p)
{
    const L = m.layer, c = Math.cos(L.a * RAD), s = Math.sin(L.a * RAD);
    const dx = (p.x - L.ox * m.input.width) * L.scale, dy = (p.y - L.oy * m.input.height) * L.scale;
    return {x: m.base.x + dx * c - dy * s, y: m.base.y + dx * s + dy * c};
}

function warpLocal(m, w)
{
    const L = m.layer, c = Math.cos(-L.a * RAD), s = Math.sin(-L.a * RAD);
    const dx = (w.x - m.base.x) / L.scale, dy = (w.y - m.base.y) / L.scale;
    return {x: dx * c - dy * s + L.ox * m.input.width, y: dx * s + dy * c + L.oy * m.input.height};
}

// 預覽就是最後結果：直接改圖層的 canvas／x／y
function updateWarp(m)
{
    m.stale = false;
    const L = m.layer, frames = m.frames.filter(f => !warpIsIdentity(f));
    if (!frames.length) return Object.assign(L, {canvas: m.input, x: m.base.x, y: m.base.y});
    const r = PX.warpFrames(m.input, warpOp(frames));
    const p = warpWorld(m, {x: r.bx + L.ox * r.canvas.width, y: r.by + L.oy * r.canvas.height});
    Object.assign(L, {canvas: r.canvas, x: p.x, y: p.y});
}

function drawWarpFrame(m, f, K, cur)
{
    g.setLineDash([4 / K, 4 / K]);
    g.strokeStyle = cur ? '#fff' : 'rgba(215,215,215,.95)';
    poly(warpRectPts(m, f));
    g.setLineDash([]);

    const P = (i, j) => warpWorld(m, f.pts[j * (f.cols + 1) + i]);
    g.strokeStyle = cur ? 'rgba(0,255,200,.8)' : 'rgba(200,200,200,.8)';
    g.beginPath();
    for (let j = 0; j <= f.rows; j++)
        for (let i = 0; i <= f.cols; i++)
        {
            const p = P(i, j);
            if (i < f.cols) {const q = P(i + 1, j); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y);}
            if (j < f.rows) {const q = P(i, j + 1); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y);}
        }
    g.stroke();
    if (!cur) return;

    const r = 4 / K;
    g.strokeStyle = '#000';
    f.pts.forEach((pt, k) => {
        const p = warpWorld(m, pt);
        g.fillStyle = f.sel.has(k) ? '#f0f' : '#fff';
        g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
        g.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
    });
    const h = 3 / K;
    g.strokeStyle = '#fff';
    for (const p of warpHandles(m, f, K)) g.strokeRect(p.x - h, p.y - h, h * 2, h * 2);
}

function drawWarp(m, K)
{
    m.frames.forEach((f, i) => {if (i !== m.cur) drawWarpFrame(m, f, K, false);});
    if (warpCur(m)) drawWarpFrame(m, warpCur(m), K, true);
    const r = drag?.type === 'warpNew' && warpRectFrom(m, drag.a, drag.b);
    if (r)
    {
        g.setLineDash([4 / K, 4 / K]);
        g.strokeStyle = '#fff';
        poly(warpRectPts(m, r));
        g.setLineDash([]);
    }
    if (drag?.type === 'band')
    {
        g.setLineDash([3 / K, 3 / K]);
        g.strokeStyle = drag.add ? '#f0f' : '#f80';
        g.strokeRect(drag.a.x, drag.a.y, drag.b.x - drag.a.x, drag.b.y - drag.a.y);
        g.setLineDash([]);
    }
}

// 點：Ctrl 取消選、Shift 加選；把手：調框大小；其他地方 Shift／Ctrl 拖曳框選點，不然拖出新的框（沒拖就是點一下）
function warpPointerDown(m, w, e)
{
    const f = warpCur(m), hit = warpHit(m, w), ctrl = e.ctrlKey || e.metaKey;
    if (hit?.pt !== undefined)
    {
        const k = hit.pt;
        if (ctrl) {f.sel.delete(k); return null;}
        if (e.shiftKey) f.sel.add(k);
        else if (!f.sel.has(k)) f.sel = new Set([k]);
        return {type: 'warpPt', f, w0: w, orig: new Map([...f.sel].map(k => [k, f.pts[k]]))};
    }
    if (hit?.handle) return {type: 'warpSize', f, h: hit.handle, p0: warpLocal(m, w), r0: {x: f.x, y: f.y, w: f.w, h: f.h}, pts0: f.pts};
    if (f && (e.shiftKey || ctrl)) return {type: 'band', a: w, b: w, add: !ctrl};
    return {type: 'warpNew', a: w, b: w};
}

// 按住 Shift 時鎖在先拖動的方向，放開再按才重新決定；一開始就按著的話以按下滑鼠的位置為起點（lock 還是 undefined）
function shiftLock(e, dx, dy)
{
    if (!e.shiftKey) {drag.lock = null; return [dx, dy];}
    const k = drag.lock ??= drag.lock === undefined ? {dx: 0, dy: 0, axis: null} : {dx, dy, axis: null};
    const mx = Math.abs(dx - k.dx), my = Math.abs(dy - k.dy);
    if (!k.axis && Math.max(mx, my) >= 2) k.axis = mx >= my ? 'x' : 'y';
    return [k.axis === 'x' ? dx : k.dx, k.axis === 'y' ? dy : k.dy];
}

function warpPointerMove(m, e, w)
{
    if (drag.type === 'warpNew') {drag.b = w; return;}
    if (!drag.recorded) {warpRecord(m); drag.recorded = true;}
    const f = drag.f;
    if (drag.type === 'warpPt')
    {
        const [dx, dy] = shiftLock(e, w.x - drag.w0.x, w.y - drag.w0.y);
        const c = Math.cos(-m.layer.a * RAD) / m.layer.scale, s = Math.sin(-m.layer.a * RAD) / m.layer.scale;
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        for (const [k, p] of drag.orig) f.pts[k] = {x: p.x + lx, y: p.y + ly};
        f.edited = true;
    }
    else if (drag.type === 'warpSize')
    {
        // 點跟著框等比例移動，已經做的變形保留
        const p = warpLocal(m, w), {r0, h} = drag, W = m.input.width, H = m.input.height;
        const cl = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
        let x0 = r0.x, x1 = r0.x + r0.w, y0 = r0.y, y1 = r0.y + r0.h;
        if (h.sx < 0) x0 = Math.min(cl(x0 + p.x - drag.p0.x, W), x1 - 2);
        if (h.sx > 0) x1 = Math.max(cl(x1 + p.x - drag.p0.x, W), x0 + 2);
        if (h.sy < 0) y0 = Math.min(cl(y0 + p.y - drag.p0.y, H), y1 - 2);
        if (h.sy > 0) y1 = Math.max(cl(y1 + p.y - drag.p0.y, H), y0 + 2);
        Object.assign(f, {x: x0, y: y0, w: x1 - x0, h: y1 - y0});
        f.pts = drag.pts0.map(q => ({x: x0 + (q.x - r0.x) * f.w / r0.w, y: y0 + (q.y - r0.y) * f.h / r0.h}));
    }
    m.changed = m.stale = true;
}

function warpPointerUp(m)
{
    if (drag.type === 'band') warpBandSelect(m, drag.a, drag.b, drag.add);
    if (drag.type !== 'warpNew') return;
    if (Math.hypot(drag.b.x - drag.a.x, drag.b.y - drag.a.y) * zoomK() < 4) return warpClick(m, drag.a);
    const r = warpRectFrom(m, drag.a, drag.b);
    if (r) warpAddFrame(m, r);
}

function warpBandSelect(m, a, b, add)
{
    const f = warpCur(m);
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    f.pts.forEach((pt, k) => {
        const p = warpWorld(m, pt);
        if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) add ? f.sel.add(k) : f.sel.delete(k);
    });
}

// 世界座標的位移轉成 input 座標（圖層有旋轉時方向要轉回去）
function warpNudge(m, dx, dy)
{
    const f = warpCur(m), c = Math.cos(-m.layer.a * RAD) / m.layer.scale, s = Math.sin(-m.layer.a * RAD) / m.layer.scale;
    const lx = dx * c - dy * s, ly = dx * s + dy * c;
    warpRecord(m);
    for (const k of f.sel) f.pts[k] = {x: f.pts[k].x + lx, y: f.pts[k].y + ly};
    f.edited = m.changed = m.stale = true;
}

function warpCursor(m, w)
{
    const h = warpHit(m, w);
    if (h?.pt !== undefined) return 'move';
    if (!h) return 'crosshair';
    const {sx, sy} = h.handle;
    return !sx ? 'ns-resize' : !sy ? 'ew-resize' : sx === sy ? 'nwse-resize' : 'nesw-resize';
}

// ---------- 像素 ----------
// 修補記成一步 paint（座標是前面步驟跑完那張圖的像素）；最後一步就是 paint 時拿掉它接著編輯，筆畫併進同一步
// 畫在 m.preview 上（每筆只 putImageData 筆刷範圍），m.map（y*W+x → rgba）是要寫進 op 的內容
// 有 paint 的圖層不能再縮放／變形（座標會對不上），要先清除修補

const PIXEL_HIST = 50;
const PIXEL_GRID = 8;
const pxN = () => Math.min(8, Math.max(1, Math.round(+$('pxSize').value || 1)));
const pxTool = () => document.querySelector('[name=pxTool]:checked').value;
const hasPaint = (L) => L.ops.some(o => o.type === 'paint');

function pxColor()
{
    if (pxTool() === 'erase') return [0, 0, 0, 0];
    const v = parseInt($('pxRgb').value.slice(1), 16);
    return [v >> 16, (v >> 8) & 255, v & 255, byte('pxA', 0)];
}

function pixelStart(L)
{
    const last = L.ops.at(-1), resume = last?.type === 'paint';
    const baseOps = resume ? L.ops.slice(0, -1) : L.ops;
    const base = resume ? PX.replay(L.src, baseOps) : L.canvas;
    const m = {type: 'pixel', layer: L, snap: hist.snap(L), baseOps, base, map: new Map(), hist: [], fut: [], changed: false, cursor: null};
    if (resume) for (const [x, y, ...c] of last.px) m.map.set(y * base.width + x, c);
    pixelRebuild(m);
    return m;
}

function pixelList(m)
{
    const W = m.base.width;
    return [...m.map].sort((a, b) => a[0] - b[0]).map(([k, c]) => [k % W, Math.floor(k / W), ...c]);
}

const pixelRebuild = (m) => {m.preview = PX.paint(m.base, {px: pixelList(m)});};

// 筆刷左上角：n 是偶數時中心落在格線上
const brushAt = (p, n) => ({x: Math.floor(p.x - (n - 1) / 2), y: Math.floor(p.y - (n - 1) / 2)});

function pixelStamp(m, p)
{
    const n = pxN(), W = m.base.width, H = m.base.height, b = brushAt(p, n);
    const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), x1 = Math.min(W, b.x + n), y1 = Math.min(H, b.y + n);
    if (x1 <= x0 || y1 <= y0) return;
    // 一筆真的畫到圖上才記進模式內的 undo
    if (m.before)
    {
        m.hist.push(m.before);
        if (m.hist.length > PIXEL_HIST) m.hist.shift();
        m.fut.length = 0;
        m.before = null;
    }
    const c = pxColor(), img = new ImageData(x1 - x0, y1 - y0);
    for (let i = 0; i < img.data.length; i += 4) img.data.set(c, i);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m.map.set(y * W + x, c);
    m.preview.getContext('2d').putImageData(img, x0, y0);
    m.changed = true;
}

// 拖很快時兩次 pointermove 之間補點，線才不會斷
function pixelLine(m, a, b)
{
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
    for (let i = 1; i <= n; i++) pixelStamp(m, {x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n});
}

function pixelDown(m, w, e)
{
    const p = toLocal(m.layer, w.x, w.y);
    if (e.altKey)
    {
        const px = PX.pixelAt(m.preview, p.x, p.y);
        if (px) {setRgb(px); $('pxA').value = px[3];}
        return null;
    }
    m.before = new Map(m.map);
    pixelStamp(m, p);
    m.cursor = p;
    return {type: 'paint', p};
}

function pixelUndo(m, from, to)
{
    if (!from.length) return false;
    to.push(m.map);
    m.map = from.pop();
    m.changed = true;
    pixelRebuild(m);
    return true;
}

// 拿掉這層所有 paint，記一筆 undo；模式裡還沒確定的筆畫一起丟掉
function pixelClear()
{
    const m = S.mode, L = m.layer;
    if (m.type !== 'pixel') return;
    const ops = L.ops.filter(o => o.type !== 'paint');
    if (ops.length !== L.ops.length)
    {
        hist.record(L);
        Object.assign(L, {ops, canvas: PX.replay(L.src, ops)});
        status(`清除 ${L.name} 的像素修補`);
    }
    S.mode = pixelStart(L);
    refreshAll();
}

function drawPixel(m, L, K)
{
    const W = m.preview.width, H = m.preview.height;
    g.save();
    g.translate(L.x, L.y);
    g.rotate(L.a * RAD);
    g.scale(L.scale, L.scale);
    g.translate(-L.ox * W, -L.oy * H);
    K *= L.scale;
    g.lineWidth = 1 / K;
    if (K >= PIXEL_GRID)
    {
        g.strokeStyle = 'rgba(255,255,255,.15)';
        g.beginPath();
        for (let x = 0; x <= W; x++) {g.moveTo(x, 0); g.lineTo(x, H);}
        for (let y = 0; y <= H; y++) {g.moveTo(0, y); g.lineTo(W, y);}
        g.stroke();
    }
    if (m.cursor)
    {
        const n = pxN(), b = brushAt(m.cursor, n);
        g.strokeStyle = pxTool() === 'erase' ? '#fff' : $('pxRgb').value;
        g.lineWidth = 2 / K;
        g.strokeRect(b.x, b.y, n, n);
    }
    g.restore();
}

const PIXEL_KEYS = {
    b: () => {$('pxPen').checked = true;},
    e: () => {$('pxErase').checked = true;},
    '[': () => {$('pxSize').value = pxN() - 1 || 1;},
    ']': () => {$('pxSize').value = Math.min(8, pxN() + 1);},
};

const SPMARK_KEYS = {
    b: () => spPaintSet(!spPaintOn()),
    '[': () => {$('spSize').value = spN() - 1 || 1;},
    ']': () => {$('spSize').value = Math.min(8, spN() + 1);},
};

// 開畫線時頂點／邊不能改，清掉滑鼠停留的標示
function spPaintSet(on)
{
    $('spPaint').checked = on;
    const sp = editSp();
    if (sp?.poly) sp.poly.vert = sp.poly.edge = null;
    if (sp && !on) sp.cursor = null;
}

// 鉛筆跟填色／去色共用色票
function setRgb(px)
{
    $('colRgb').value = $('pxRgb').value = '#' + px.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
    status(`吸取 rgba(${px.join(',')})`);
}

// ---------- 滑鼠 / 鍵盤 ----------

let drag = null;
// 拖曳、方向鍵以 0.25 遊戲單位為一格（scale 0.25 的圖剛好 1 像素）
const onStep = (v) => Math.round(v / ST.step('xy')) * ST.step('xy');

cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    const w = screenToWorld(e), m = S.mode, L = S.active;
    if (e.button === 1)
    {
        e.preventDefault();
        drag = {type: 'pan', sx: e.clientX, sy: e.clientY, px: S.view.px, py: S.view.py};
        return;
    }
    if ((e.button === 0 || e.button === 2) && editSp() && spPaintOn())
    {
        drag = spMarkDown(m, w, e);
        refreshModePanel();
        dirty();
        return;
    }
    if (e.button !== 0) return;
    if (m.type === 'crop' && cropShape() === 'poly')
    {
        drag = polyPointerDown(m, e);
        refreshModePanel();
        dirty();
    }
    else if (m.type === 'crop')
    {
        const p = toLocal(L, w.x, w.y);
        m.rect = {ax: p.x, ay: p.y, bx: p.x, by: p.y};
        drag = {type: 'crop'};
    }
    else if (m.type === 'scale')
    {
        const i = corners(m.layer).findIndex(c => Math.hypot(c.x - w.x, c.y - w.y) * zoomK() < 8);
        drag = i >= 0 ? {type: 'handle', corner: [[0, 0], [1, 0], [1, 1], [0, 1]][i]}
                      : {type: 'move', G: m.items.map(({layer: M}) => ({M, x: M.x, y: M.y})), wx: w.x, wy: w.y};
    }
    else if (m.type === 'color') pickColor(w);
    else if (m.type === 'pixel')
    {
        drag = pixelDown(m, w, e);
        refreshModePanel();
        dirty();
    }
    else if (m.type === 'warp')
    {
        drag = warpPointerDown(m, w, e);
        refreshModePanel();
        dirty();
    }
    else if (m.type === 'split' || (m.type === 'auto' && m.sp && (m.sp.method === 'hand' || spHit(m.sp, w))))
    {
        const sp = editSp(), before = spBefore(m), pts = sp.poly?.pts, closed = sp.poly?.closed, hand = sp.method === 'hand';
        if (e.altKey)
        {
            const i = sp.poly ? polyVertexHit(sp.poly, toLocal(sp.view, w.x, w.y)) : -1;
            if (i >= 0) spDelPt(m, i);
        }
        else if (!hand && splitStartHit(sp, w)) drag = {type: 'splitStart', before};
        else if (sp.poly || hand)
        {
            if (magOn(sp, e) && !sp.mag) magBegin(sp, before);
            drag = polyPointerDown(sp, e);
            const changed = sp.poly.pts !== pts || sp.poly.closed !== closed;
            if (sp.mag) sp.mag.changed ||= changed;
            else if (changed) spCommit(m, before);
            else if (drag) drag.before = before;
        }
        refreshModePanel();
        dirty();
    }
    else if (m.type === 'auto' && m.parts)
    {
        const wp = autoWeapon(m), C = wp?.C;
        if (C && !C.locked && C.visible && (S.keys.has('r') || Math.hypot(w.x - C.x, w.y - C.y) * zoomK() <= 8))
        {
            if (C !== L) select(C);
            drag = S.keys.has('r') ? {type: 'autoPose', part: wp, a0: C.a, ang0: Math.atan2(w.y - C.y, w.x - C.x)}
                                   : {type: 'autoPose', part: wp, wx: w.x, wy: w.y, ox: C.ox, oy: C.oy};
            return;
        }
        const hit = pick(w, autoLayers(m.parts));
        if (!hit) return;
        if (hit !== L) select(hit);
        drag = {type: 'autoMove', part: autoPart(m, hit), wx: w.x, wy: w.y, x: hit.x, y: hit.y};
    }
    else if (m.type === 'move' || m.type === 'sl')
    {
        if (S.keys.has('r') && L && !L.locked && !pinned(L))
        {
            const G = unpinned(linked(L));
            drag = {type: 'rotate', L, G, snap: {group: G.map(M => hist.snap(M))}, a0: L.a, ang0: Math.atan2(w.y - L.y, w.x - L.x)};
            return;
        }
        const hit = pick(w);
        if (!hit) {drag = bandStart(w, e.ctrlKey); return;}
        const lead = selected().find(M => linked(M).includes(hit));
        // Ctrl＋點＝切換這張的選取（同圖層列），不拖
        if (e.ctrlKey) return selectClick({ctrlKey: true, shiftKey: false}, lead ?? hit);
        if (!lead) select(hit);
        const {G, own, skip} = moveSet(lead ? selected() : [hit]);
        drag = {type: 'move', G: G.map(M => ({M, x: M.x, y: M.y})), snap: {group: G.map(M => hist.snap(M))}, own, wx: w.x, wy: w.y};
        if (skip) status(`略過 ${skip} 層（鎖定／照 part.json 擺放）`);
    }
});

cv.addEventListener('pointermove', e => {
    if (!drag)
    {
        const hp = S.mode.type === 'crop' ? S.mode : editSp();
        if (hp?.poly && !(hp === editSp() && spPaintOn())) {polyHover(hp, e); dirty();}
        if (editSp() && spPaintOn()) {const sp = editSp(), w = screenToWorld(e); sp.cursor = toLocal(sp.view, w.x, w.y); dirty();}
        if (S.mode.type === 'warp') cv.style.cursor = warpCursor(S.mode, screenToWorld(e));
        if (S.mode.type === 'pixel') {const w = screenToWorld(e); S.mode.cursor = toLocal(S.mode.layer, w.x, w.y); dirty();}
        if (editSp()) spHover(e);
        return;
    }
    const w = screenToWorld(e);
    if (drag.type === 'pan')
    {
        S.view.px = drag.px + e.clientX - drag.sx;
        S.view.py = drag.py + e.clientY - drag.sy;
    }
    else if (drag.type === 'move')
    {
        const [dx, dy] = shiftLock(e, onStep(w.x - drag.wx), onStep(w.y - drag.wy));
        for (const p of drag.G) Object.assign(p.M, {x: p.x + dx, y: p.y + dy});
    }
    else if (drag.type === 'autoMove')
    {
        const [dx, dy] = shiftLock(e, onStep(w.x - drag.wx), onStep(w.y - drag.wy));
        if (autoMove(S.mode, drag.part, drag.x + dx, drag.y + dy, !drag.moved)) drag.moved = true;
    }
    else if (drag.type === 'autoPose')
    {
        const C = drag.part.C;
        let v;
        if (drag.ang0 !== undefined) v = {a: dragAngle(e, w, C, drag)};
        else
        {
            // 世界位移轉成圖層本地位移，支點反向移動＝圖跟著游標走、x/y 不動
            const [dx, dy] = shiftLock(e, onStep(w.x - drag.wx), onStep(w.y - drag.wy));
            const c = Math.cos(C.a * RAD) / C.scale, s = Math.sin(C.a * RAD) / C.scale;
            v = {ox: round(drag.ox - (dx * c + dy * s) / C.canvas.width, 10000), oy: round(drag.oy - (dy * c - dx * s) / C.canvas.height, 10000)};
        }
        if (autoPose(S.mode, drag.part, v, !drag.moved)) drag.moved = true;
    }
    else if (drag.type === 'rotate')
    {
        const a = dragAngle(e, w, drag.L, drag);
        for (const M of drag.G) M.a = a;
    }
    else if (drag.type === 'crop')
    {
        const p = toLocal(S.active, w.x, w.y);
        Object.assign(S.mode.rect, {bx: p.x, by: p.y});
    }
    else if (drag.type === 'polyPt')
    {
        if (drag.before) {spCommit(S.mode, drag.before); drag.before = null;}
        polyDrag(S.mode.type === 'crop' ? S.mode : editSp(), e, drag.i);
    }
    else if (drag.type === 'splitStart') splitMoveStart(S.mode, w);
    else if (drag.type === 'spMark')
    {
        const sp = editSp(), p = toLocal(sp.view, w.x, w.y);
        spMarkLine(S.mode, sp, drag, drag.p, p);
        drag.p = sp.cursor = p;
    }
    else if (drag.type === 'handle') scaleByHandle(w, drag.corner);
    else if (drag.type === 'band') drag.b = w;
    else if (drag.type === 'selBand') {drag.b = w; drag.hits = bandHits(drag); dirty(); return;}
    else if (drag.type === 'paint')
    {
        const p = toLocal(S.mode.layer, w.x, w.y);
        pixelLine(S.mode, drag.p, p);
        drag.p = S.mode.cursor = p;
    }
    else if (S.mode.type === 'warp') warpPointerMove(S.mode, e, w);
    refreshProps();
    refreshModePanel();
    dirty();
});

cv.addEventListener('pointerup', () => {
    const s = drag?.snap, s0 = s?.group?.[0];
    if (s0 && (s0.x !== s0.layer.x || s0.y !== s0.layer.y || s0.a !== s0.layer.a))
    {
        hist.push(s);
        if (drag.type === 'move' || drag.type === 'rotate') (drag.own ?? [s0.layer]).forEach(autoTouch);
    }
    if (drag && S.mode.type === 'warp') {warpPointerUp(S.mode); refreshModePanel();}
    if (drag?.type === 'autoMove' || drag?.type === 'autoPose') autoSave(drag.part);
    if (drag?.type === 'spMark') spMarkUp(drag);
    if (drag?.type === 'selBand')
    {
        if (Math.hypot(drag.b.x - drag.a.x, drag.b.y - drag.a.y) * zoomK() >= 4) bandSelect(drag.hits, drag.add);
        else if (!drag.add && S.active) select(null);
    }
    drag = null;
    dirty();
});

function dragAngle(e, w, L, {a0, ang0})
{
    let a = a0 + (Math.atan2(w.y - L.y, w.x - L.x) - ang0) / RAD;
    a = e.shiftKey ? Math.round(a / 15) * 15 : round(a, 10);
    return ((a + 180) % 360 + 360) % 360 - 180;
}

cv.addEventListener('pointerleave', () => {
    if (S.mode.type === 'pixel' && !drag) {S.mode.cursor = null; dirty();}
    if (editSp() && !drag) {editSp().cursor = null; dirty();}
});

cv.addEventListener('contextmenu', e => {if (editSp() && spPaintOn()) e.preventDefault();});
cv.addEventListener('dblclick', e => {
    const m = S.mode, b = m.type === 'sep' && sepHit(m, screenToWorld(e));
    if (b) sepEdit(m, b);
});

// 中鍵拖曳平移時，擋掉 Chrome 的中鍵自動捲動
cv.addEventListener('mousedown', e => {if (e.button === 1) e.preventDefault();});

cv.addEventListener('wheel', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const f = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    S.view.px = mx - (mx - S.view.px) * f;
    S.view.py = my - (my - S.view.py) * f;
    S.view.zoom *= f;
    dirty();
}, {passive: false});

const ARROWS = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};

// 數字框記住「已套用」的值：focus 進來或 change 之後；框裡跟它不同＝打了還沒套用
const NUM = 'input[type=number]';
document.addEventListener('focusin', e => {if (e.target.matches(NUM)) e.target._v = e.target.value;});
document.addEventListener('change', e => {if (e.target.matches(NUM)) e.target._v = e.target.value;});

// 數字框裡的 Ctrl+Z／Y：有未套用的輸入先還原框（Z 到此為止），否則走工具 undo/redo；
// 先失焦讓各 refresh 刷到這格（它們會跳過 focus 中的框），再把焦點放回去
function numUndo(inp, redoIt)
{
    const typed = inp.value !== (inp._v ?? inp.value);
    if (typed) inp.value = inp._v;
    if (typed && !redoIt) return;
    const id = inp.id;
    inp.blur();
    redoIt ? redo() : undo();
    ((id && $(id)) || inp).focus();
}

window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    if (e.target.matches(NUM) && e.ctrlKey && ['z', 'y'].includes(e.key.toLowerCase()))
    {
        e.preventDefault();
        numUndo(e.target, e.key.toLowerCase() === 'y' || e.shiftKey);
        return;
    }
    if (e.target.matches('input')) return;
    const key = e.key.toLowerCase();
    S.keys.add(key);
    if (e.key !== 'Control' && e.key !== 'Shift') magStop();
    if (e.ctrlKey && (key === 'z' || key === 'y'))
    {
        e.preventDefault();
        (key === 'y' || e.shiftKey) ? redo() : undo();
        return;
    }
    if (e.ctrlKey && key === 'j')
    {
        e.preventDefault();
        duplicateLayer();
        return;
    }
    if (e.ctrlKey && key === 'e')
    {
        e.preventDefault();
        e.shiftKey ? mergeVisible() : mergeDown();
        return;
    }
    const m = S.mode;
    if (e.key === 'Enter') applyMode();
    else if (e.key === 'Escape' && drag?.type === 'selBand') {drag = null; dirty();}
    else if (e.key === 'Escape' && m.type === 'crop' && (m.rect || m.poly)) {m.rect = m.poly = null; refreshModePanel(); dirty();}
    else if (e.key === 'Escape') {clearPick(); cancelMode();}
    else if (e.key === 'Backspace' && m.type === 'crop' && m.poly) {polyBack(m); refreshModePanel(); dirty();}
    else if ((e.key === 'Delete' || e.key === 'Backspace') && m.type === 'warp' && warpCur(m)) {warpDeleteFrame(m); refreshModePanel(); dirty();}
    else if (m.type === 'pixel' && !e.ctrlKey && !e.altKey && PIXEL_KEYS[key]) {PIXEL_KEYS[key](); refreshModePanel(); dirty();}
    // 沒指著頂點：Backspace 退最後一點（已閉合先解開），沒閉合時 Del 也一樣；指著頂點交給下一條刪那點
    else if ((e.key === 'Backspace' || (e.key === 'Delete' && !editSp()?.poly?.closed)) && editSp()?.method === 'hand' && editSp().poly && editSp().poly.vert == null)
    {
        const sp = editSp();
        spCommit(m, spBefore(m));
        polyBack(sp);
        if (sp.poly) sp.poly.cursor ??= sp.poly.pts.at(-1);
        refreshModePanel();
        dirty();
    }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && editSp()?.poly?.vert != null && !spPaintOn()) {spDelPt(m, editSp().poly.vert); refreshModePanel(); dirty();}
    else if (editSp() && !e.ctrlKey && !e.altKey && SPMARK_KEYS[key]) {SPMARK_KEYS[key](); refreshModePanel(); dirty();}
    else if (e.key === 'Delete' && !drag && !editSp()) {e.preventDefault(); deleteSelected(); return;}
    if ((m.type === 'pixel' || editSp()) && e.key === 'Alt') e.preventDefault();
    const d = ARROWS[e.key], L = S.active;
    const part = m.type === 'auto' && L?.visible && !L.locked ? autoPart(m, L) : null;
    if (d && part)
    {
        e.preventDefault();
        const step = ST.step('xy') * (e.shiftKey ? 10 : 1);
        autoMove(m, part, round(L.x + d[0] * step), round(L.y + d[1] * step));
        autoSave(part);
        refreshProps();
        dirty();
    }
    else if (d && S.mode.type === 'warp' && warpCur(S.mode)?.sel.size)
    {
        e.preventDefault();
        const step = ST.step('xy') * (e.shiftKey ? 10 : 1);
        warpNudge(S.mode, d[0] * step, d[1] * step);
        refreshModePanel();
        dirty();
    }
    else if (d && L && ['move', 'sl', 'scale'].includes(S.mode.type) && (S.mode.type === 'scale' || moveSet(selected()).G.length))
    {
        e.preventDefault();
        const move = S.mode.type !== 'scale', step = ST.step('xy') * (e.shiftKey ? 10 : 1);
        const {G, own, skip} = move ? moveSet(selected()) : {G: S.mode.items.map(it => it.layer), own: [], skip: 0};
        if (move) hist.push({group: G.map(M => hist.snap(M))});
        for (const M of G) Object.assign(M, {x: round(M.x + d[0] * step), y: round(M.y + d[1] * step)});
        own.forEach(autoTouch);
        if (skip) status(`略過 ${skip} 層（鎖定／照 part.json 擺放）`);
        refreshProps();
        dirty();
    }
});
// 磁性套索：放開 Ctrl、失焦都收掉這段 session
function magStop()
{
    const sp = editSp();
    if (!sp?.mag) return;
    magEnd(sp);
    refreshModePanel();
    dirty();
}

window.addEventListener('keyup', e => {
    S.keys.delete(e.key.toLowerCase());
    if (e.key === 'Control') magStop();
});
window.addEventListener('blur', () => {S.keys.clear(); magStop();});

// 變形模式裡只退框的步驟（每框各自的），退到底就停住；要退更早的操作先離開變形
function undo()
{
    const m = S.mode;
    if (m.type === 'warp')
    {
        if (!warpUndo(m)) status('變形沒有步驟可以退了；要退更早的操作請先離開變形');
        return refreshAll();
    }
    if (m.type === 'pixel')
    {
        if (!pixelUndo(m, m.hist, m.fut)) status('像素沒有筆畫可以退了；要退更早的操作請先離開像素模式');
        return refreshAll();
    }
    if (m.type === 'auto')
    {
        if (!autoUndo(m, m.hist, m.fut)) status('自動沒有步驟可以退了；要退更早的操作請先離開自動模式');
        return refreshAll();
    }
    if (m.type === 'split')
    {
        if (!splitUndo(m, m.hist, m.fut)) status('前後片沒有步驟可以退了；要退更早的操作請先離開前後片模式');
        return refreshAll();
    }
    cancelMode();
    histSwap(() => hist.undo());
}

// 全域 undo／redo 可能連人偶性別一起退（切男女重擺自動零件那筆），退了就重新顯示人偶、換自動數字那組
function histSwap(f)
{
    const sex = S.doll.sex, L = f();
    if (S.doll.sex !== sex)
    {
        dollShow();
        altSync();
        autoSet(S.auto);
    }
    select(L ?? S.active);
}

function redo()
{
    const m = S.mode;
    if (m.type === 'warp')
    {
        warpRedo(m);
        return refreshAll();
    }
    if (m.type === 'pixel')
    {
        pixelUndo(m, m.fut, m.hist);
        return refreshAll();
    }
    if (m.type === 'auto')
    {
        autoUndo(m, m.fut, m.hist);
        return refreshAll();
    }
    if (m.type === 'split')
    {
        splitUndo(m, m.fut, m.hist);
        return refreshAll();
    }
    cancelMode();
    histSwap(() => hist.redo());
}

// ---------- UI 同步 ----------

function refreshAll()
{
    dollSync();
    refreshLayers();
    refreshProps();
    refreshModePanel();
    dirty();
}

let dragRow = null;
// 第一下點擊會選取、重建圖層列，瀏覽器的 dblclick 收不到，雙擊自己算
let nameClick = {L: null, t: 0};

const renameBase = (L) => {const g = splitNew(L); return g ? (g.O?.name ?? (g.F ?? g.B).name).replace(/-(front|back)$/, '') : L.name;};

// 只改圖層名（前後片一組改基底名），存過的 pool id 跟著變；原圖、part.json、item.json 不動
function renameLayer(L, raw)
{
    const to = raw.trim(), g = splitNew(L);
    if (!to || to === renameBase(L)) return;
    const pairs = g ? [[g.O, to], [g.F, `${to}-front`], [g.B, `${to}-back`]].filter(([M]) => M) : [[L, to]];
    const mine = pairs.map(([M]) => M), dup = pairs.map(([, n]) => n).find(n => S.layers.some(M => !mine.includes(M) && M.name === n));
    if (dup) return showWarn(`已經有 ${dup} 這層了，沒有改名`);
    hist.push({group: mine.flatMap(M => [hist.snapProp(M, 'name'), hist.snapProp(M, 'poolId')])});
    for (const [M, n] of pairs)
    {
        M.name = n;
        if (M.poolId) M.poolId = to;
    }
    refreshAll();
    status(`圖層改名為 ${to}`);
}

function renameStart(span, L, row)
{
    const inp = Object.assign(el('input'), {value: renameBase(L)});
    inp.style.cssText = 'flex:1;min-width:0';
    row.draggable = false;
    let done = false;
    const end = (ok) => {
        if (done) return;
        done = true;
        if (ok) renameLayer(L, inp.value);
        refreshLayers();
    };
    inp.onclick = (e) => e.stopPropagation();
    inp.onblur = () => end(true);
    inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') end(true);
        else if (e.key === 'Escape') end(false);
    };
    span.replaceWith(inp);
    inp.focus();
    inp.select();
}

function refreshLayers()
{
    const box = $('layers');
    box.innerHTML = '';
    $('btnSaveProj').disabled = !S.layers.some(L => L.save);
    $('btnClose').disabled = !S.layers.length;
    const tagged = S.layers.some(L => L.tag);
    for (const s of Object.keys(DOLL_SEX))
    {
        const b = $(s === 'm' ? 'dollM' : 'dollF');
        b.classList.toggle('on', S.doll.sex === s);
    }
    $('dollHead').disabled = $('dollHair').disabled = $('dollHand').disabled = !tagged;
    $('dollHead').checked = S.doll.head;
    $('dollHair').checked = S.doll.hair;
    $('dollHand').checked = S.doll.hand;
    if (!S.layers.length) box.innerHTML = '<div class="dim">（從左邊點 PNG，或拖檔案進畫布）</div>';
    const sel = selected();
    for (const L of [...S.layers].reverse())
    {
        const row = el('div', 'layer' + (L === S.active ? ' sel' : sel.includes(L) ? ' msel' : sel.some(M => linked(M).includes(L)) ? ' grp' : ''));
        const ico = (txt, on, title, fn) => {
            const b = el('span', 'ico' + (on ? '' : ' off'));
            Object.assign(b, {textContent: txt, title});
            b.onclick = (ev) => {ev.stopPropagation(); fn();};
            return b;
        };
        const name = el('span', 'name');
        name.textContent = `${L.name} (${L.canvas.width}×${L.canvas.height})`;
        name.title = join(L.path ?? '', L.name);
        name.onclick = (ev) => {
            const now = performance.now(), twice = nameClick.L === L && now - nameClick.t < 400;
            nameClick = twice ? {L: null, t: 0} : {L, t: now};
            if (!twice) return;
            ev.stopPropagation();
            renameStart(name, L, row);
        };
        row.append(
            ico('💾', L.save, `專案：${L.proj?.name ?? '（無）'}（點一下切換要不要存進專案）`, () => {L.save = !L.save; refreshAll();}),
            ico('👁', L.visible, '顯示／隱藏', () => {L.visible = !L.visible; refreshAll();}),
            ico(L.locked ? '🔒' : '🔓', L.locked, '鎖定', () => {L.locked = !L.locked; if (L.locked && S.mode.layer === L) cancelMode(); refreshAll();}),
            ...(dollHome(L).tag && L !== splitNew(L)?.O ? [dollTagEl(L)] : []),
            ...[poolBadge(L), gloveBadge(L)].filter(Boolean),
            ...(hasFem(femHome(L)) ? [Object.assign(el('span', 'tag f fem'), {textContent: '♀', title: '有女版（右鍵改）'})] : []),
            ...[armorBadge(L)].filter(Boolean),
            name,
            ico('✕', true, '刪除圖層（可 undo）', () => {removeLayer(L); status(`刪除圖層 ${L.name}`);}),
        );
        row.onclick = (e) => selectClick(e, L);
        row.oncontextmenu = (e) => tagMenu(e, L);
        row.draggable = true;
        row.ondragstart = () => {dragRow = L;};
        row.ondragend = () => {dragRow = null;};
        row.ondragover = (ev) => {if (dragRow) {ev.preventDefault(); row.classList.add('drop');}};
        row.ondragleave = () => row.classList.remove('drop');
        row.ondrop = (ev) => {
            ev.preventDefault();
            row.classList.remove('drop');
            if (!dragRow || dragRow === L) return;
            S.layers.splice(S.layers.indexOf(dragRow), 1);
            S.layers.splice(S.layers.indexOf(L) + 1, 0, dragRow);
            refreshAll();
        };
        box.append(row);
    }
}

const PROP_IDS = ['pX', 'pY', 'pS', 'pA', 'pOx', 'pOy', 'pOp'];

function refreshProps()
{
    const L = S.active, sel = selected(), free = sel.filter(M => !pinned(M));
    const pin = L && pinned(L);
    PROP_IDS.forEach(id => {$(id).disabled = !L || !free.length && id !== 'pOp';});
    $('btnPoseCopy').disabled = !L;
    $('btnPosePaste').disabled = !canPastePose(L);
    $('pName').textContent = sel.length > 1 ? `已選 ${sel.length} 層（主要：${L.name}）`
                                 + (free.length < sel.length ? `　${sel.length - free.length} 層照 part.json 擺放，只改不透明度` : '')
                           : L ? `${join(L.path ?? '', L.name)}.png　原圖 ${L.src.width}×${L.src.height} → ${L.canvas.width}×${L.canvas.height}（${L.ops.length} 步）`
                                 + (pin ? `　照 part.json 的 ${L.poolId ?? L.name} 擺放，去部位／試穿分頁改` : '')
                                 + (femLocked(L) ? '　♀用女版設定拆（只有一組）' : S.doll.sex === 'f' && femAble(L) && !hasFem(L) ? '　♀沒有女版，改的是基準（男女共用）' : '')
                               : '（沒有選取圖層）';
    if (!L) return;
    // 多選：大家一樣顯示那個值，不一樣留空、灰字「多個值」
    const set = (id, f) => {
        const vs = [...new Set((id === 'pOp' || !free.length ? sel : free).map(f))], inp = $(id);
        inp.placeholder = vs.length > 1 ? '多個值' : '';
        if (document.activeElement !== inp) inp.value = vs.length > 1 ? '' : vs[0];
    };
    set('pX', M => round(M.x));
    set('pY', M => round(M.y));
    set('pS', M => round(M.scale, 10000));
    set('pA', M => round(M.a, 10));
    set('pOx', M => M.ox);
    set('pOy', M => M.oy);
    set('pOp', M => Math.round(M.opacity * 100));
}

// 拆完後面板顯示這組零件的實際值，沒有零件的那行反灰
function refreshAuto(m)
{
    $('modeAuto').querySelector('.ok').disabled = !!m.parts;
    document.querySelectorAll('[name=auHow], [name=auHowG]').forEach(r => {r.disabled = !!m.parts;});
    $('auGloveRow').hidden = m.kind !== 'armorh';
    $('auSpAtRow').hidden = m.kind !== 'armorh' || !!m.parts || !m.sps || !Object.keys(m.sps).length;
    document.querySelectorAll('[name=auSpAt]').forEach(r => {r.disabled = !m.sps?.[r.value]; r.checked = r.value === m.spKey;});
    document.querySelectorAll('[name=auKind]').forEach(r => {r.disabled = !!m.parts; r.checked = r.value === m.kind;});
    $('au-small').disabled = !!m.parts;
    $('auUseL').hidden = !AUTO_FEM.includes(m.kind);
    document.querySelectorAll('[name=auUse]').forEach(r => {r.disabled = !!m.parts; r.checked = r.value === (m.use ?? 'm');});
    for (const [k, ids] of [['armor', ['auHintArmor']], ['armorh', ['auHintArmorH']], ['weapon', ['auHintWeapon', 'auClsL']], ['tool', ['auHintTool', 'auHandL']],
                            ['head', ['auHead', 'auSmallL', 'auHintHead']], ['outfit', ['auHintOutfit']]])
        for (const id of ids) $(id).hidden = m.kind !== k;
    $('auWeapon').hidden = !isWpn(m.kind);
    for (const e of $('auWeapon').querySelectorAll('[data-kind]')) e.hidden = e.dataset.kind !== m.kind;
    document.querySelectorAll('[name=auHand]').forEach(r => {r.checked = r.value === S.auto.hand;});
    $('auTable').hidden = $('auSplit').hidden = !AUTO_SEXED.includes(m.kind);
    $('auSpName').textContent = autoParts(m.kind).find(P => P.split)?.name ?? '';
    for (const e of $('auTable').querySelectorAll('[data-kind]')) e.hidden = !autoParts(m.kind).some(P => P.kind === e.dataset.kind);
    $('auCls').value = S.auto.cls;
    $('auSpInfo').textContent = m.sp ? spInfo(m.sp) : '';
    for (const P of autoParts(m.kind))
    {
        const part = m.parts?.find(p => p.P === P), row = part ? autoRow(part) : autoCfg(P);
        const nameEl = $(`au-${P.key}-name`);
        nameEl.classList.toggle('pick', !!autoPick(m, P));
        nameEl.classList.toggle('on', !!part && !!S.active && linked(part.C).includes(S.active));
        if (AUTO_FEM.includes(P.kind)) $(`au-${P.key}-sex`).textContent = autoUse(part?.C) === 'f' ? '♀拆' : !AUTO_SEXED.includes(P.kind) ? ''
            : !part?.C.alt ? '基準' : S.doll.sex === 'f' ? '♀' : '♂';
        for (const f of AUTO_F[P.kind])
        {
            const inp = $(`au-${P.key}-${f}`);
            inp.value = row[f];
            inp.disabled = !!m.parts && !part;
        }
        if (P.key === 'hair') $('au-link').disabled = !!m.parts && !part;
    }
}

function refreshSL()
{
    const g = slGroup(ITEM_KINDS), gl = gloveSel(), pool = S.layers.some(L => L.pool), why = !S.assets && '先在上方選擇專案資料夾';
    $('btnSave').disabled = !S.active;
    $('slItem').disabled = $('slItemLoad').disabled = !S.assets || !g && !gl;
    $('slItem').title = $('slItemLoad').title = why || (g ? `${g.parts.map(C => C.name).join('、')}，照 equip.sprite 找 item` : gl ? '手套（前手＋後手）' : '選一組自動拆的護具／武器零件，或標了手套的圖層');
    $('slPool').disabled = $('slPoolLoad').disabled = !S.assets || !pool;
    $('slPool').title = $('slPoolLoad').title = why || (pool ? '' : '圖層右鍵標 pool 部位');
    $('slInfo').textContent = g ? `item：${g.parts.map(C => C.name).join('、')}` : gl ? `item：手套 ${[gloveLayer('F'), gloveLayer('B')].filter(Boolean).map(L => L.name).join('、')}` : '';
}

const spInfo = (sp) => sp.method === 'hand' ? (sp.poly ? `${sp.cut ? '挖除' : '後片'} ${sp.poly.pts.length} 點${sp.poly.closed ? '' : '（還沒閉合）'}` : '還沒畫')
                     : (sp.err ?? `${sp.cut ? '挖除' : '後片'} ${sp.poly.pts.length} 點`) + `，起點 ${sp.start.x},${sp.start.y}`
                       + (sp.mark ? `，標記 ${markCount(sp.mark)} px` : '');

// 切割方法、線的條件那塊前後片跟自動共用，搬到顯示中的面板；沒有切線時反灰，閉運算／往下射／往右射只在魔術棒時出現
function refreshSpCtl(m)
{
    const sp = editSp(), box = m.type === 'split' ? $('modeSplit') : $('auSplit');
    if ($('spCtl').parentNode !== box) box.insertBefore($('spCtl'), box.querySelector('.spAfter'));
    $('spCtl').querySelectorAll('input, button').forEach(e => {e.disabled = !sp;});
    $('spMarkClear').disabled = !sp?.mark;
    const method = sp?.method ?? S.sp.method;
    document.querySelector(`[name=spMethod][value=${method}]`).checked = true;
    $('spCutRow').hidden = method !== 'wand';
    $('spHandRow').hidden = $('spMagRow').hidden = method !== 'hand';
    $('spCtl').querySelectorAll('.spLine').forEach(e => {e.hidden = method === 'hand';});
    $('spHandClear').disabled = !sp?.poly;
    const mag = ST.get('mag');
    for (const k of MAG_KEYS) if (document.activeElement !== $(`spMag-${k}`)) $(`spMag-${k}`).value = mag[k];
    if (!sp) spSwatch();
    if (m.type === 'split') document.querySelector(`[name=spHow][value=${m.cut ? 'cut' : 'split'}]`).checked = true;
}

function refreshModePanel()
{
    const m = S.mode;
    if (m.type === 'split' || m.type === 'auto') refreshSpCtl(m);
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m.type));
    $('modeCrop').hidden = m.type !== 'crop';
    $('modeSep').hidden = m.type !== 'sep';
    if (m.type === 'sep')
    {
        const s = ST.get('sep'), n = m.kept.length;
        for (const [id, k] of [['sepMin', 'min'], ['sepGap', 'gap']]) if (document.activeElement !== $(id)) $(id).value = s[k];
        $('sepInfo').textContent = (n >= 2 ? `${n} 塊` : n ? '只有一塊，用「裁到剛好」就好' : '沒有內容') + (m.dropped.length ? `，丟掉 ${m.dropped.length} 塊碎屑` : '');
        $('modeSep').querySelector('.ok').disabled = n < 2;
        if (document.activeElement !== $('sepTable')) $('sepTable').value = sepTable;
        const g = m.grid, miss = (k, a) => a.length ? `；${k} ${a.length} 格：${a.join('、')}` : '';
        $('sepGridInfo').textContent = sepTable.trim() ? `套上 ${g.names.size} 塊${miss('沒有塊', g.empty)}${miss('不只一塊', g.multi)}` : '';
        $('sepGridInfo').classList.toggle('warn', !!(g.empty.length || g.multi.length));
    }
    $('modeScale').hidden = m.type !== 'scale';
    $('modeAlpha').hidden = m.type !== 'alpha';
    $('modeColor').hidden = m.type !== 'color';
    $('modeWarp').hidden = m.type !== 'warp';
    $('modeRemoveGreen').hidden = m.type !== 'removeGreen';
    $('modeAuto').hidden = m.type !== 'auto';
    if (m.type === 'auto') refreshAuto(m);
    $('modePixel').hidden = m.type !== 'pixel';
    $('modeSplit').hidden = m.type !== 'split';
    $('modeIcon').hidden = m.type !== 'icon';
    if (m.type === 'icon') iconPreview(m);
    $('modeSL').hidden = m.type !== 'sl';
    if (m.type === 'sl') refreshSL();
    if (m.type === 'split')
    {
        $('spRevoke').disabled = !m.gid;
        $('modeSplit').querySelector('.ok').disabled = !m.poly;
        $('spInfo').textContent = spInfo(m) + `，可退 ${m.hist.length} 步`;
    }
    if (m.type === 'pixel') $('pxInfo').textContent = `修補 ${m.map.size} 像素，可退 ${m.hist.length} 筆`;
    if (m.type === 'removeGreen')
        for (const [id, k] of Object.entries(RG_F)) if ($(id) !== document.activeElement) $(id).value = m[k];
    if (m.type === 'color') document.querySelectorAll('.colFillOnly').forEach(e => {e.hidden = colorHow() !== 'fill';});
    if (m.type !== 'warp') cv.style.cursor = m.type === 'pixel' || (editSp() && spPaintOn()) ? 'crosshair' : '';
    if (m.type === 'warp')
    {
        const f = warpCur(m);
        if (f) {$('wpCols').value = f.cols; $('wpRows').value = f.rows;}
        $('wpCols').disabled = $('wpRows').disabled = !!f?.edited;
        $('wpDelete').disabled = $('wpReset').disabled = !f;
        $('wpInfo').textContent = f ? `框 ${m.cur + 1}／${m.frames.length}　${f.w}×${f.h}，選 ${f.sel.size} 點，可退 ${f.hist.length} 步` : '還沒有變形框：在圖層上拖曳拉一個';
    }
    if (m.type === 'crop')
    {
        const isPoly = cropShape() === 'poly', P = m.poly;
        $('cropHint').textContent = isPoly
            ? '單擊加點，點第一點或雙擊閉合；Backspace 倒退、Shift 鎖 45°；閉合後拖頂點、點邊加點；Esc 清掉重畫'
            : '在圖層上拖曳框選範圍';
        const r = isPoly ? P?.closed && polyRect(P.pts.map(p => [p.x, p.y]), m.layer) : m.rect && cropRect(m.rect, m.layer);
        const pts = isPoly && P ? `${P.pts.length} 點${P.closed ? '' : '（未閉合）'}　` : '';
        $('cropInfo').textContent = pts + (r ? `${r.x0},${r.y0} → ${r.x1},${r.y1}（${r.x1 - r.x0}×${r.y1 - r.y0}）` : '');
    }
    if (m.type === 'scale')
    {
        const set = (id, f) => {
            const vs = [...new Set(m.items.map(f))], inp = $(id);
            inp.placeholder = vs.length > 1 ? '多個值' : '';
            if (document.activeElement !== inp) inp.value = vs.length > 1 ? '' : vs[0];
        };
        set('scPct', it => round(it.sx * it.k * 100, 10));
        set('scW', it => Math.round(it.layer.canvas.width * it.sx));
        set('scH', it => Math.round(it.layer.canvas.height * it.sy));
    }
}

// ---------- 檔案 ----------

const PROJ_EXT = '.pdproj.json';
const isProj = (name) => name.toLowerCase().endsWith(PROJ_EXT);

const treeOpt = {
    onFile: (fh, dir, path) => (isProj(fh.name) ? openProject(fh, dir, path) : loadHandle(fh, dir, path)).catch(e => showWarn(e.message)),
    // 一般位置的「刪除」是移到 .tbd（保留相對路徑），.tbd 裡才真的刪、可以搬回原位
    menu: (e, f) => ctxMenu(e.clientX, e.clientY, [
        ['改名', () => startRename(f)],
        ...(inDir(f.path, TBD)
            ? [['刪除', () => deleteFile(f).catch(err => showWarn(err.message))], ['搬回原位', () => fileBack(f).catch(err => showWarn(err.message))]]
            : [[`移到 ${TBD}`, () => fileToTbd(f).catch(err => showWarn(err.message))]]),
        // 右鍵在已選的列上＝整批，在沒選的列上＝只有那一張
        ...(/\.png$/i.test(f.fh.name) ? [['批次存武器到 item…', () => saveBatch(picked.has(f.row) ? [...picked].map(r => r.file) : [f]).catch(err => showWarn(err.message))]] : []),
    ]),
    // 根節點、.tbd 本身只能新增資料夾
    dirMenu: (e, w) => ctxMenu(e.clientX, e.clientY, [
        ['新增資料夾', () => startNewDir(w).catch(err => showWarn(err.message))],
        ...(!w.dataset.path || sameSrc(w.dataset.path, TBD) ? [] : [
            ['改名', () => startRenameDir(w)],
            ...(inDir(w.dataset.path, TBD)
                ? [['刪除', () => deleteDir(w).catch(err => showWarn(err.message))], ['搬回原位', () => dirBack(w).catch(err => showWarn(err.message))]]
                : [[`移到 ${TBD}`, () => dirToTbd(w).catch(err => showWarn(err.message))]]),
        ]),
    ]),
    move: true,
};

// 主清單多選：Ctrl+點切換、Shift+點從上次點的那列選到這列（同資料夾才算範圍），一般點照舊開圖並清掉選取
const picked = new Set();
let pickAnchor = null, dragFiles = null, dragDir = null;

// 檔案樹拖曳中貼上下緣自動捲：感應區 EDGE px，越貼邊越快（最快 EDGE_SPEED px/秒）；dragover 停了（拖出去、放下、取消）就停
const EDGE = 30, EDGE_SPEED = 600, EDGE_IDLE = 200, HOVER_OPEN = 700;
let edgeV = 0, edgeAt = 0, edgeRaf = 0;
function edgeScroll(e)
{
    const box = $('left'), r = box.getBoundingClientRect();
    const top = e.clientY - r.top, bot = r.bottom - e.clientY, d = Math.min(top, bot);
    edgeV = d >= 0 && d < EDGE ? EDGE_SPEED * (1 - d / EDGE) * (top < bot ? -1 : 1) : 0;
    edgeAt = performance.now();
    if (!edgeV || edgeRaf) return;
    let t0 = edgeAt, acc = 0;
    const step = (t) => {
        if (!edgeV || !(dragFiles || dragDir) || performance.now() - edgeAt > EDGE_IDLE) {edgeRaf = 0; return;}
        acc += edgeV * Math.min(100, Math.max(0, t - t0)) / 1000;
        t0 = t;
        const n = Math.trunc(acc);
        if (n) {box.scrollTop += n; acc -= n;}
        edgeRaf = requestAnimationFrame(step);
    };
    edgeRaf = requestAnimationFrame(step);
}
$('left').addEventListener('dragover', e => {if (dragFiles || dragDir) edgeScroll(e);});

function clearPick()
{
    picked.forEach(r => r.classList.remove('picked'));
    picked.clear();
}

function setPick(r, on)
{
    r.classList.toggle('picked', on);
    on ? picked.add(r) : picked.delete(r);
}

// 回傳 true 表示是選取操作、不開圖
function pickClick(e, r)
{
    const anchor = pickAnchor;
    pickAnchor = r;
    if (e.shiftKey && anchor?.isConnected && anchor.parentElement === r.parentElement)
    {
        const rows = [...r.parentElement.children].filter(x => x.classList.contains('file'));
        const [i, j] = [rows.indexOf(anchor), rows.indexOf(r)].sort((a, b) => a - b);
        rows.slice(i, j + 1).forEach(x => setPick(x, true));
        return true;
    }
    if (e.ctrlKey || e.shiftKey)
    {
        setPick(r, !picked.has(r));
        return true;
    }
    clearPick();
    return false;
}

function buildTree(box, opt)
{
    box.innerHTML = '';
    if (opt.move) clearPick();
    if (S.root) box.append(treeNode(S.root, S.root.name, '', 0, opt, true));
}

// 縮圖裁掉透明邊再縮；快取依路徑，lastModified 變了就重產
const THUMB = 32;
const thumbs = new Map();
const thumbIO = new IntersectionObserver(es => {
    for (const e of es.filter(e => e.isIntersecting))
    {
        thumbIO.unobserve(e.target);
        drawThumb(e.target).catch(() => {});
    }
});

async function thumbOf(fh, key)
{
    const file = await fh.getFile(), hit = thumbs.get(key);
    if (hit?.mod === file.lastModified) return hit.cv;
    const src = PX.fromImage(await createImageBitmap(file));
    const b = PX.opaqueBounds(src, AUTO_ALPHA) ?? {x: 0, y: 0, w: src.width, h: src.height};
    const k = THUMB / Math.max(b.w, b.h), w = b.w * k, h = b.h * k;
    const cv = PX.newCanvas(THUMB, THUMB), g = cv.getContext('2d');
    g.imageSmoothingEnabled = k < 1;
    g.drawImage(src, b.x, b.y, b.w, b.h, (THUMB - w) / 2, (THUMB - h) / 2, w, h);
    thumbs.set(key, {mod: file.lastModified, cv});
    return cv;
}

async function drawThumb(c)
{
    const t = await thumbOf(c.fh, c.key), g = c.getContext('2d');
    g.clearRect(0, 0, THUMB, THUMB);
    g.drawImage(t, 0, 0);
    c.loaded = true;
}

// images/ 有變動（vite dev 監看推 'tools:images'，見 vite/config.dev.mjs）：重列列過的那些資料夾、重畫縮圖；畫布上的圖層不動
async function imagesChanged({dirs = [], changed = []})
{
    const want = new Set(dirs.map(d => d.toLowerCase()));
    const boxes = [$('tree'), ...($('dlgSave').open ? [$('dlgTree')] : [])];
    const nodes = boxes.flatMap(b => [...b.querySelectorAll('.tdir')]).filter(w => want.has(w.dataset.path.toLowerCase()));
    await Promise.all(nodes.map(w => w.reload().catch(() => {})));
    if (changed.length) await refreshThumbs();
}
import.meta.hot?.on('tools:images', (r) => imagesChanged(r).catch(e => showWarn(e.message)));

const refreshThumbs = () => Promise.all([...document.querySelectorAll('.tree canvas.thumb')].filter(c => c.loaded).map(drawThumb));

// 資料夾節點（.tdir）掛 reload()：列過的才重列，子資料夾節點沿用（保留它們的展開狀態），檔案列重建
function treeNode(dir, label, path, depth, opt, open)
{
    const wrap = el('div', 'tdir'), row = el('div', 'row dir'), kids = el('div');
    Object.assign(wrap.dataset, {path, name: dir.name});
    Object.assign(wrap, {fsDir: dir, depth});
    row.style.paddingLeft = `${depth * 12 + 4}px`;
    row.title = label;
    let listing = null, expanded = false;
    const list = async () => {
        const {dirs, files} = await FS.listDir(dir);
        const old = new Map([...kids.children].filter(k => k.classList.contains('tdir')).map(k => [k.dataset.name, k]));
        const out = dirs.filter(d => !opt.skip?.(path, d.name)).map(d => old.get(d.name) ?? treeNode(d, d.name, join(path, d.name), depth + 1, opt, false));
        kids.replaceChildren(...out);
        if (!opt.onFile) return;
        const show = opt.filter ?? (n => /\.png$/i.test(n) || isProj(n));
        for (const f of files.filter(f => show(f.name)))
        {
            const r = el('div', isProj(f.name) ? 'row file proj' : 'row file'), name = el('span', 'name');
            const thumb = /\.png$/i.test(f.name) ? el('canvas', 'thumb') : el('span', 'thumb');
            if (thumb instanceof HTMLCanvasElement)
            {
                Object.assign(thumb, {width: THUMB, height: THUMB, fh: f, key: join(path, f.name)});
                thumbIO.observe(thumb);
            }
            else thumb.textContent = '🧩';
            name.textContent = r.title = f.name;
            r.append(thumb, name);
            r.style.paddingLeft = `${depth * 12 + 28}px`;
            r.file = {fh: f, dir, path, node: wrap};
            r.onclick = opt.move ? (e) => pickClick(e, r) || opt.onFile(f, dir, path, r) : () => opt.onFile(f, dir, path, r);
            if (opt.menu) r.oncontextmenu = (e) => {e.preventDefault(); opt.menu(e, {...r.file, row: r});};
            if (opt.move)
            {
                r.draggable = true;
                r.ondragstart = (e) => {
                    dragFiles = picked.has(r) ? [...picked] : [r];
                    e.dataTransfer.effectAllowed = 'move';
                };
                r.ondragend = () => {dragFiles = null;};
            }
            kids.append(r);
        }
    };
    if (opt.move)
    {
        // 資料夾列也能拖（根節點、.tbd 本身不行），一次一個
        if (path && !sameSrc(path, TBD))
        {
            row.draggable = true;
            row.ondragstart = (e) => {
                dragDir = wrap;
                e.dataTransfer.effectAllowed = 'move';
            };
            row.ondragend = () => {dragDir = null;};
        }
        // 拖著東西停在收合的資料夾上 HOVER_OPEN ms 就展開（拖的資料夾自己跟它底下不展開），展開後維持
        let hoverT = 0;
        const unhover = () => {clearTimeout(hoverT); hoverT = 0;};
        row.ondragover = (e) => {
            if (!dragFiles && !dragDir) return;
            e.preventDefault();
            row.classList.add('drop');
            if (!expanded && !hoverT && !dragDir?.contains(wrap)) hoverT = setTimeout(() => {hoverT = 0; if (dragFiles || dragDir) toggle(true);}, HOVER_OPEN);
        };
        row.ondragleave = () => {row.classList.remove('drop'); unhover();};
        row.ondrop = (e) => {
            e.preventDefault();
            unhover();
            row.classList.remove('drop');
            const rows = dragFiles, w = dragDir;
            dragFiles = dragDir = null;
            if (rows) moveFiles(rows.map(x => x.file), {dir, path, node: wrap}).catch(err => showWarn(err.message));
            else if (w) moveDir(w, wrap).catch(err => showWarn(err.message));
        };
    }
    // listing 是列目錄的 promise：剛展開還沒列完時 expand() 也要等到它
    wrap.reload = () => {
        if (!listing) return Promise.resolve();
        if (opt.move) clearPick();
        return listing = list();
    };
    const toggle = (force) => {
        expanded = force ?? !expanded;
        row.textContent = `${expanded ? '▾' : '▸'} ${label}`;
        kids.hidden = !expanded;
        return expanded ? listing ??= list() : Promise.resolve();
    };
    row.onclick = () => {opt.onDir?.(dir, path, row); toggle();};
    if (opt.dirMenu) row.oncontextmenu = (e) => {e.preventDefault(); opt.dirMenu(e, wrap);};
    wrap.expand = () => toggle(true);
    wrap.append(row, kids);
    toggle(open);
    return wrap;
}

async function readJson(file)
{
    try {return JSON.parse(await file.text());}
    catch {showWarn(`${file.name} 不是合法的 JSON，略過`); return null;}
}

async function loadHandle(fh, dir, path)
{
    addLayer(await createImageBitmap(await fh.getFile()), fh.name.replace(/\.png$/i, ''), dir, path).srcPath = join(path, fh.name);
}

// ---------- 檔案樹右鍵：改名／刪除 ----------

// items＝[label, fn]；fn 是陣列就是子選單（滑過去展開在右邊）
function ctxMenu(x, y, items)
{
    document.querySelector('.ctx')?.close();
    const box = el('div', 'ctx');
    const close = box.close = () => {box.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true);};
    const away = (e) => {if (!box.contains(e.target)) close();};
    const esc = (e) => {if (e.key === 'Escape') {e.stopPropagation(); close();}};
    const place = (m, x, y) => {
        const r = m.getBoundingClientRect();
        m.style.left = `${Math.max(0, Math.min(x, innerWidth - r.width))}px`;
        m.style.top = `${Math.max(0, Math.min(y, innerHeight - r.height))}px`;
    };
    const fill = (m, items) => {
        for (const [label, fn] of items)
        {
            const it = el('div');
            it.textContent = label;
            if (Array.isArray(fn))
            {
                it.className = 'sub';
                const kid = el('div', 'ctx kid');
                fill(kid, fn);
                it.onpointerenter = () => {
                    for (const o of m.querySelectorAll(':scope > .sub')) if (o !== it) o.classList.remove('open');
                    it.classList.add('open');
                    const r = it.getBoundingClientRect();
                    place(kid, r.right, r.top - 4);
                };
                it.append(kid);
            }
            else
            {
                it.onpointerenter = () => {for (const o of m.querySelectorAll(':scope > .sub')) o.classList.remove('open');};
                it.onclick = (e) => {e.stopPropagation(); close(); fn();};
            }
            m.append(it);
        }
    };
    fill(box, items);
    document.body.append(box);
    place(box, x, y);
    addEventListener('pointerdown', away, true);
    addEventListener('keydown', esc, true);
}

// png 連同載入時會讀的同名 .json（擺放資料）一起處理；副檔名保留原本的大小寫
function fileParts(name)
{
    const proj = isProj(name), base = proj ? name.slice(0, -PROJ_EXT.length) : name.replace(/\.png$/i, '');
    return {proj, base, ext: name.slice(base.length)};
}

async function findProjects(dir = S.root, path = '')
{
    const {dirs, files} = await FS.listDir(dir);
    const own = await Promise.all(files.filter(f => isProj(f.name)).map(async f => ({dir, path, name: f.name, data: await readJson(await f.getFile())})));
    const sub = await Promise.all(dirs.map(d => findProjects(d, join(path, d.name))));
    return [...own.filter(p => p.data?.layers), ...sub.flat()];
}

const sameSrc = (a, b) => a?.toLowerCase() === b.toLowerCase();
const projectsUsing = async (src) => (await findProjects()).filter(p => p.data.layers.some(d => sameSrc(d.src, src)));

async function deleteFile({fh, dir, path, node})
{
    const {proj, base} = fileParts(fh.name), key = join(path, fh.name);
    const side = proj ? null : await FS.tryFile(dir, `${base}.json`);
    const users = proj ? [] : await projectsUsing(key);
    const msg = [`刪除 ${key}？（不會進回收桶，救不回來）`,
                 ...(side ? [`也會刪除 ${base}.json`] : []),
                 ...(users.length ? [`這些專案會用到它：${users.map(p => join(p.path, p.name)).join('、')}`] : [])];
    if (!confirm(msg.join('\n'))) return;
    await FS.removeFile(dir, fh.name);
    if (side) await FS.removeFile(dir, side.name);
    forgetFile(path, fh.name);
    await pruneTbd(path);
    await reloadUp(path);
    status(`已刪除 ${key}${side ? `、${base}.json` : ''}`);
}

// 檔案不在原位了（刪掉或移到 .tbd）：開著的圖層脫鉤，原圖是它的清掉 srcPath、專案檔是它的 proj 清掉（標未存）
function forgetFile(path, name)
{
    const {proj, base} = fileParts(name), key = join(path, name);
    thumbs.delete(key);
    if (proj)
    {
        const own = projLayers(projKey(path, base));
        own.forEach(L => {L.proj = null;});
        if (own.length) S.projSig = null;
    }
    else S.layers.filter(L => sameSrc(L.srcPath, key)).forEach(L => {delete L.srcPath;});
}

// 資料夾不在原位了：同上，另外存檔位置在裡面的回到工作資料夾
function forgetDir(from)
{
    for (const k of [...thumbs.keys()]) if (inDir(k, from)) thumbs.delete(k);
    for (const L of S.layers)
    {
        if (inDir(L.srcPath, from)) delete L.srcPath;
        if (inDir(L.path, from)) Object.assign(L, {dir: null, path: ''});
        if (L.proj && inDir(L.proj.path, from)) {L.proj = null; S.projSig = null;}
    }
}

// ---------- .tbd：一般位置的刪除是搬進來（保留相對路徑），撞名合併／覆蓋；.tbd 裡真的刪、搬回原位（原位有同名就不搬） ----------

const TBD = '.tbd';
const tbdPath = (path) => join(TBD, path);
const backPath = (path) => path.slice(TBD.length + 1);
const parentOf = (path) => path.split('/').slice(0, -1).join('/');
const tryResolve = (path) => FS.resolveDir(S.root, path).catch(() => null);

// 由上往下重列 path 跟它所有的上層（新建的中間資料夾才會出現）；列過的才重列，被上層重列拿掉的（清掉的空資料夾）跳過
async function reloadUp(path)
{
    const want = new Set([''].concat(path.split('/').filter(Boolean).map((_, i, a) => a.slice(0, i + 1).join('/'))));
    const nodes = [...$('tree').querySelectorAll('.tdir')].filter(w => want.has(w.dataset.path));
    for (const w of nodes) if (w.isConnected) await w.reload();
    refreshAll();
    updateTitle();
}

// .tbd 裡搬走／刪掉東西後，往上清掉空的資料夾（.tbd 本身留著）
async function pruneTbd(path)
{
    for (let p = path; inDir(p, TBD) && !sameSrc(p, TBD); p = parentOf(p))
    {
        const d = await tryResolve(p), ls = d && await FS.listDir(d);
        if (!d || ls.dirs.length + ls.files.length) return;
        await (await tryResolve(parentOf(p))).removeEntry(p.split('/').at(-1));
    }
}

const usersMsg = (users) => users.length ? [`這些專案會用到，會變成找不到原圖：${users.map(p => join(p.path, p.name)).join('、')}`] : [];

// png 連同名 .json；有專案用到、或 .tbd 裡同名會被覆蓋才問
async function fileToTbd({fh, dir, path})
{
    const {proj, base} = fileParts(fh.name), key = join(path, fh.name), toPath = tbdPath(path);
    const side = proj ? null : await FS.tryFile(dir, `${base}.json`);
    const names = [fh.name, ...(side ? [side.name] : [])];
    const old = await tryResolve(toPath);
    const over = old ? (await Promise.all(names.map(async n => await FS.tryFile(old, n) && join(toPath, n)))).filter(Boolean) : [];
    const users = proj ? [] : await projectsUsing(key);
    const msg = [...(over.length ? [`會覆蓋 ${over.join('、')}`] : []), ...usersMsg(users)];
    if (msg.length && !confirm(`移到 ${toPath}？\n${msg.join('\n')}`)) return;
    const to = await mkDir(S.root, toPath);
    for (const n of names) await FS.moveFile(dir, n, to);
    forgetFile(path, fh.name);
    await reloadUp(path);
    await reloadUp(toPath);
    status(`已移到 ${join(toPath, fh.name)}${side ? `（連同 ${side.name}）` : ''}`);
}

// 兩邊都有的檔案（.tbd 裡會被覆蓋的），路徑相對工作資料夾
async function overlap(from, to, path, out = [])
{
    for await (const h of from.values())
    {
        const p = join(path, h.name);
        if (h.kind === 'directory') {const d = await FS.tryDir(to, h.name); if (d) await overlap(h, d, p, out);}
        else if (await FS.tryFile(to, h.name)) out.push(p);
    }
    return out;
}

// 整棵合併進 .tbd 的同一個位置（建新的／複製／刪舊的，同改名）；複製失敗舊的不動
async function dirToTbd(w)
{
    const from = w.dataset.path, up = w.parentElement.closest('.tdir'), toPath = tbdPath(from);
    const old = await tryResolve(toPath);
    const over = old ? await overlap(w.fsDir, old, toPath) : [];
    const users = (await findProjects()).filter(p => !inDir(p.path, from) && p.data.layers.some(d => inDir(d.src, from)));
    const msg = [...(over.length ? [`會覆蓋 ${over.length} 個檔案：${over.slice(0, 10).join('、')}${over.length > 10 ? '…' : ''}`] : []), ...usersMsg(users)];
    if (msg.length && !confirm(`移到 ${toPath}？\n${msg.join('\n')}`)) return;
    try {await FS.copyDir(w.fsDir, await mkDir(S.root, toPath));}
    catch (e) {return showWarn(`複製到 ${toPath} 失敗，${from} 沒有動：${e.message}`);}
    let left = '';
    try {await up.fsDir.removeEntry(w.dataset.name, {recursive: true});}
    catch (e) {left = `；${from} 刪不掉（${e.message}），要自己刪`;}
    forgetDir(from);
    await reloadUp(up.dataset.path);
    await reloadUp(parentOf(toPath));
    status(`已移到 ${toPath}${left}`);
}

// 不碰引用：專案檔沒改過，搬回來重開就好
async function fileBack({fh, dir, path})
{
    const {proj, base} = fileParts(fh.name), toPath = backPath(path);
    const side = proj ? null : await FS.tryFile(dir, `${base}.json`);
    const names = [fh.name, ...(side ? [side.name] : [])];
    const old = await tryResolve(toPath);
    const clash = old ? (await Promise.all(names.map(async n => await FS.tryFile(old, n) && join(toPath, n)))).filter(Boolean) : [];
    if (clash.length) return showWarn(`${clash.join('、')} 已經存在，沒有搬回`);
    const to = await mkDir(S.root, toPath);
    for (const n of names) await FS.moveFile(dir, n, to);
    thumbs.delete(join(path, fh.name));
    await pruneTbd(path);
    await reloadUp(path);
    await reloadUp(toPath);
    status(`已搬回 ${join(toPath, fh.name)}${side ? `（連同 ${side.name}）` : ''}`);
}

async function dirBack(w)
{
    const from = w.dataset.path, up = w.parentElement.closest('.tdir'), toPath = backPath(from), toUp = parentOf(toPath);
    const parent = await tryResolve(toUp);
    if (parent && await dirHas(parent, w.dataset.name)) return showWarn(`${toPath} 已經存在，沒有搬回`);
    try {await FS.copyDir(w.fsDir, await mkDir(await mkDir(S.root, toUp), w.dataset.name));}
    catch (e)
    {
        await (await tryResolve(toUp))?.removeEntry(w.dataset.name, {recursive: true}).catch(() => {});
        return showWarn(`複製到 ${toPath} 失敗，沒有搬回：${e.message}`);
    }
    let left = '';
    try {await up.fsDir.removeEntry(w.dataset.name, {recursive: true});}
    catch (e) {left = `；${from} 刪不掉（${e.message}），要自己刪`;}
    for (const k of [...thumbs.keys()]) if (inDir(k, from)) thumbs.delete(k);
    await pruneTbd(up.dataset.path);
    await reloadUp(up.dataset.path);
    await reloadUp(toUp);
    status(`已搬回 ${toPath}${left}`);
}

function startRename({fh, dir, path, row, node})
{
    const {base} = fileParts(fh.name), name = row.querySelector('.name');
    const inp = el('input');
    inp.value = base;
    name.replaceWith(inp);
    inp.focus();
    inp.select();
    let done = false;
    const end = (go) => {
        if (done) return;
        done = true;
        inp.replaceWith(name);
        if (go) renameFile({fh, dir, path, node}, inp.value.trim()).catch(e => showWarn(e.message));
    };
    inp.onclick = (e) => e.stopPropagation();
    inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') end(true);
        else if (e.key === 'Escape') end(false);
    };
    inp.onblur = () => end(false);
}

// ---------- 資料夾：新增／刪除空的 ----------

// 在資料夾節點（展開）最上面插一列輸入框，Enter 建立、Esc／失焦取消；在存檔對話框的 form 裡，Enter／Esc 要擋掉送出和關閉
async function startNewDir(w, done)
{
    await w.expand();
    const r = el('div', 'row dir'), inp = el('input');
    r.style.paddingLeft = `${(w.depth + 1) * 12 + 4}px`;
    r.append('📁 ', inp);
    w.lastChild.prepend(r);
    inp.value = '新資料夾';
    inp.focus();
    inp.select();
    let ended = false;
    const end = async (go) => {
        if (ended) return;
        ended = true;
        r.remove();
        const name = inp.value.trim();
        if (!go || !await createDir(w, name)) return;
        await w.reload();
        const k = [...w.lastChild.children].find(x => x.classList.contains('tdir') && x.dataset.name === name);
        if (k) done?.(k);
    };
    inp.onclick = (e) => e.stopPropagation();
    inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Escape') e.preventDefault();
        if (e.key === 'Enter') end(true).catch(err => showWarn(err.message));
        else if (e.key === 'Escape') end(false);
    };
    inp.onblur = () => end(false);
}

const badDirName = (name) => !name || /[\\/:*?"<>|]/.test(name) || /^\.+$/.test(name);
const dirHas = async (dir, name) => {const {dirs, files} = await FS.listDir(dir); return [...dirs, ...files].some(h => h.name.toLowerCase() === name.toLowerCase());};

async function createDir(w, name)
{
    const at = join(w.dataset.path, name);
    if (badDirName(name)) return showWarn(`資料夾名稱不合法：「${name}」`), false;
    if (await dirHas(w.fsDir, name)) return showWarn(`${at} 已經存在，沒有新增`), false;
    await w.fsDir.getDirectoryHandle(name, {create: true});
    status(`已新增資料夾 ${at}`);
    return true;
}

// 路徑 p 等於 dir 或在它底下（不分大小寫）
const inDir = (p, dir) => typeof p === 'string' && (p.toLowerCase() === dir.toLowerCase() || p.toLowerCase().startsWith(`${dir.toLowerCase()}/`));

async function countFiles(dir)
{
    let n = 0;
    for await (const h of dir.values()) n += h.kind === 'directory' ? await countFiles(h) : 1;
    return n;
}

// 只在 .tbd 裡：每次都 confirm（檔案數、資料夾外面用到裡面圖的專案），整棵刪，開著的圖層脫鉤（forgetDir）
async function deleteDir(w)
{
    const from = w.dataset.path, up = w.parentElement.closest('.tdir');
    const n = await countFiles(w.fsDir);
    const users = (await findProjects()).filter(p => !inDir(p.path, from) && p.data.layers.some(d => inDir(d.src, from)));
    const msg = [`刪除資料夾 ${from}？裡面有 ${n} 個檔案（含子資料夾），不會進回收桶，救不回來`,
                 ...(users.length ? [`這些專案會用到裡面的圖：${users.map(p => join(p.path, p.name)).join('、')}`] : [])];
    if (!confirm(msg.join('\n'))) return;
    await up.fsDir.removeEntry(w.dataset.name, {recursive: true});
    forgetDir(from);
    await pruneTbd(up.dataset.path);
    await reloadUp(up.dataset.path);
    status(`已刪除資料夾 ${from}`);
}

// 原地編輯資料夾列（保留 ▸／▾），Enter 改名、Esc／失焦取消
function startRenameDir(w)
{
    const row = w.firstChild, text = row.textContent, inp = el('input');
    inp.value = w.dataset.name;
    row.replaceChildren(text.slice(0, 2), inp);
    inp.focus();
    inp.select();
    let ended = false;
    const end = (go) => {
        if (ended) return;
        ended = true;
        row.textContent = text;
        if (go) renameDir(w, inp.value.trim()).catch(e => showWarn(e.message));
    };
    inp.onclick = (e) => e.stopPropagation();
    inp.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') end(true);
        else if (e.key === 'Escape') end(false);
    };
    inp.onblur = () => end(false);
}

async function renameDir(w, to)
{
    const name = w.dataset.name, from = w.dataset.path, up = w.parentElement.closest('.tdir'), dest = join(up.dataset.path, to);
    if (to === name) return;
    if (badDirName(to)) return showWarn(`資料夾名稱不合法：「${to}」`);
    if (to.toLowerCase() === name.toLowerCase()) return showWarn('只改大小寫不支援（Windows 檔案系統分不出來）');
    if (await dirHas(up.fsDir, to)) return showWarn(`${dest} 已經存在，沒有改名`);
    const r = await relocateDir(w, up, to);
    (r.err ? showWarn : status)(r.err ? `${r.err}，沒有改名` : `已改名 ${from} → ${dest}${r.msg}`);
}

// 拖資料夾列到別的資料夾列上：不能拖進自己（或底下）、原本就在那裡的不動、目的地有同名就拒絕；引用同改名
async function moveDir(w, to)
{
    const from = w.dataset.path, up = w.parentElement.closest('.tdir'), dest = join(to.dataset.path, w.dataset.name);
    if (inDir(to.dataset.path, from)) return showWarn(`${from} 不能搬進自己裡面`);
    if (sameSrc(up.dataset.path, to.dataset.path)) return;
    if (await dirHas(to.fsDir, w.dataset.name)) return showWarn(`${dest} 已經存在，沒有移動`);
    const r = await relocateDir(w, to, w.dataset.name);
    (r.err ? showWarn : status)(r.err ? `${r.err}，沒有移動` : `已移動 ${from} 到 ${to.dataset.path || S.root.name}${r.msg}`);
}

// FS Access 沒有搬資料夾：在 to 底下建 name → 整棵複製 → 刪舊的；複製失敗就刪掉複製一半的、舊的不動，刪舊的失敗就留著兩份、引用照樣改成新的
// 引用：所有專案的 src／path、開著的圖層 srcPath／path／dir、專案歸屬 proj.path／dir（舊的 handle 失效，重新 resolve）
async function relocateDir(w, to, name)
{
    const from = w.dataset.path, up = w.parentElement.closest('.tdir'), dest = join(to.dataset.path, name);
    try {await FS.copyDir(w.fsDir, await to.fsDir.getDirectoryHandle(name, {create: true}));}
    catch (e)
    {
        await to.fsDir.removeEntry(name, {recursive: true}).catch(() => {});
        return {err: `複製到 ${dest} 失敗（${e.message}）`};
    }
    let left = '';
    try {await up.fsDir.removeEntry(w.dataset.name, {recursive: true});}
    catch (e) {left = `；舊的 ${from} 刪不掉（${e.message}），要自己刪`;}

    const moved = (p) => inDir(p, from) ? dest + p.slice(from.length) : null;
    const wasClean = !isUnsaved(), fixed = [];
    for (const p of await findProjects())
    {
        let hit = false;
        for (const d of p.data.layers)
            for (const k of ['src', 'path'])
            {
                const n = moved(d[k]);
                if (n !== null) {d[k] = n; hit = true;}
            }
        if (!hit) continue;
        await FS.writeFile(p.dir, p.name, new Blob([JSON.stringify(p.data, null, 2) + '\n']));
        fixed.push(join(p.path, p.name));
    }
    for (const L of S.layers)
    {
        const s = moved(L.srcPath), p = moved(L.path);
        if (s !== null) L.srcPath = s;
        if (p !== null) Object.assign(L, {path: p, dir: await FS.resolveDir(S.root, p)});
    }
    for (const P of projects())
    {
        const p = moved(P.path);
        if (p !== null) Object.assign(P, {path: p, dir: await FS.resolveDir(S.root, p)});
    }
    for (const k of [...thumbs.keys()]) if (moved(k) !== null) thumbs.delete(k);
    if (wasClean && S.projSig) S.projSig = projectSig();
    for (const n of new Set([up, to])) if (n.isConnected) await n.reload();
    refreshAll();
    updateTitle();
    return {msg: `${fixed.length ? `；更新了專案 ${fixed.join('、')}` : ''}${left}`};
}

// 照路徑一層層展開，回傳那個資料夾節點
async function treeDir(box, path, w = box.querySelector('.tdir'))
{
    for (const seg of path.split('/').filter(Boolean))
    {
        if (!w) break;
        await w.expand();
        w = [...w.lastChild.children].find(k => k.classList.contains('tdir') && k.dataset.name === seg);
    }
    return w ?? null;
}

async function renameFile({fh, dir, path, node}, to)
{
    const {proj, base, ext} = fileParts(fh.name);
    if (to === base) return;
    if (!to || /[\\/:*?"<>|]/.test(to)) return showWarn(`檔名不合法：「${to}」`);
    if (to.toLowerCase() === base.toLowerCase()) return showWarn('只改大小寫不支援（Windows 檔案系統分不出來）');
    const side = proj ? null : await FS.tryFile(dir, `${base}.json`);
    const clash = [to + ext, ...(side ? [`${to}.json`] : [])];
    for (const n of clash) if (await FS.tryFile(dir, n)) return showWarn(`${join(path, n)} 已經存在，沒有改名`);
    const from = join(path, fh.name), dest = join(path, to + ext);
    const wasClean = !isUnsaved();
    await FS.renameFile(dir, fh.name, to + ext);
    if (side) await FS.renameFile(dir, side.name, `${to}.json`);
    thumbs.delete(from);
    const fixed = [];
    if (proj) projLayers(projKey(path, base)).forEach(L => {L.proj.name = to;});
    else
    {
        for (const p of await projectsUsing(from))
        {
            p.data.layers.forEach(d => {if (sameSrc(d.src, from)) d.src = dest;});
            await FS.writeFile(p.dir, p.name, new Blob([JSON.stringify(p.data, null, 2) + '\n']));
            fixed.push(join(p.path, p.name));
        }
        const open = S.layers.filter(L => sameSrc(L.srcPath, from));
        open.forEach(L => {L.srcPath = dest;});
        if (wasClean && S.projSig) S.projSig = projectSig();
        open.filter(L => L.name === base).forEach(L => {L.name = to;});
    }
    await node.reload();
    refreshAll();
    updateTitle();
    status(`已改名 ${from} → ${dest}${side ? `（連同 ${to}.json）` : ''}${fixed.length ? `；更新了專案 ${fixed.join('、')}` : ''}`);
}

// 整批先檢查撞名（目的地已有、或彼此同名，含 png 的同名 .json，大小寫不分），有任何一個就整批不搬
async function moveFiles(files, to)
{
    files = files.filter(f => f.path.toLowerCase() !== to.path.toLowerCase());
    if (!files.length) return;
    const where = to.path || S.root.name;
    const plan = await Promise.all(files.map(async f => {
        const {proj, base} = fileParts(f.fh.name);
        const side = proj ? null : await FS.tryFile(f.dir, `${base}.json`);
        return {...f, proj, base, names: [f.fh.name, ...(side ? [side.name] : [])]};
    }));
    const taken = new Set((await FS.listDir(to.dir)).files.map(h => h.name.toLowerCase())), clash = [];
    for (const n of plan.flatMap(p => p.names))
    {
        if (taken.has(n.toLowerCase())) clash.push(n);
        taken.add(n.toLowerCase());
    }
    if (clash.length) return showWarn(`${where} 撞名，沒有移動：${clash.join('、')}`);
    const wasClean = !isUnsaved(), done = [];
    let err = null;
    for (const p of plan)
    {
        let n = p.names[0];
        try
        {
            await FS.moveFile(p.dir, n, to.dir);
            done.push(p);
            for (n of p.names.slice(1)) await FS.moveFile(p.dir, n, to.dir);
        }
        catch (e) {err = `移動 ${join(p.path, n)} 失敗：${e.message}`; break;}
    }
    const srcs = new Map();
    for (const p of done)
    {
        const from = join(p.path, p.fh.name);
        thumbs.delete(from);
        if (p.proj) projLayers(projKey(p.path, p.base)).forEach(L => {Object.assign(L.proj, {dir: to.dir, path: to.path});});
        else srcs.set(from.toLowerCase(), join(to.path, p.fh.name));
    }
    const fixed = [];
    if (srcs.size)
    {
        for (const p of await findProjects())
        {
            const hits = p.data.layers.filter(d => srcs.has(d.src?.toLowerCase()));
            if (!hits.length) continue;
            hits.forEach(d => {d.src = srcs.get(d.src.toLowerCase());});
            await FS.writeFile(p.dir, p.name, new Blob([JSON.stringify(p.data, null, 2) + '\n']));
            fixed.push(join(p.path, p.name));
        }
        S.layers.filter(L => srcs.has(L.srcPath?.toLowerCase())).forEach(L => {L.srcPath = srcs.get(L.srcPath.toLowerCase());});
        if (wasClean && S.projSig) S.projSig = projectSig();
    }
    await Promise.all([...new Set([...done.map(p => p.node), to.node])].map(n => n.reload()));
    refreshAll();
    updateTitle();
    const msg = done.length ? `已移動 ${done.map(p => p.fh.name).join('、')} 到 ${where}${fixed.length ? `；更新了專案 ${fixed.join('、')}` : ''}` : '';
    (err ? showWarn : status)(err ? `${err}${msg ? `；${msg}` : ''}` : msg);
}

async function setRoot(h)
{
    S.root = h;
    buildTree($('tree'), treeOpt);
}

function needRoot()
{
    if (!S.root) showWarn('先在上方選擇專案資料夾（工作資料夾是裡面的 images/）');
    return !!S.root;
}

// bake：有半透明圖層時傳勾選框的文字，結果的 bake 是有沒有勾；note(path, name)：覆蓋確認時多加的文字
// tex：樹多一個 public/assets/textures 根（不列 .tbd、minimap），選它的話結果的 tex 是 true、path 相對 textures/；
// 存進去的檔名不能跟 textures/ 別的資料夾的 key 撞名，撞了提示後對話框留著讓你改
// many：多選批次存檔的圖層名，檔名欄變成樣板（* ＝圖層名），回傳 names（跟 many 同順序）
const SAVE_MANY_TPL = '*-copy';
const tplNames = (tpl, many) => many.map(n => tpl.replaceAll('*', n));

function saveDialog(title, dir, path, name, ext = '.png', bake = null, note = null, tex = false, many = null)
{
    const dlg = $('dlgSave'), box = $('dlgTree');
    let sel = {dir, path, tex: false};
    const selDir = () => !sel.tex ? sel.path : sel.path ? `textures/${sel.path}` : 'textures';
    const showPath = () => {$('dlgPath').textContent = join(sel.tex ? 'textures' : S.root.name, sel.path);};
    $('dlgTitle').textContent = title;
    $('dlgExt').textContent = ext;
    $('dlgBakeRow').hidden = !bake;
    $('dlgBakeLab').textContent = bake ?? '';
    $('dlgBake').checked = true;
    const curName = () => {
        const n = $('dlgName').value.trim();
        return n.toLowerCase().endsWith(ext) ? n.slice(0, -ext.length) : n;
    };
    let texRoot = null;
    const pick = (d, p, row) => {
        sel = {dir: d, path: p, tex: !!texRoot?.contains(row)};
        box.querySelectorAll('.sel').forEach(r => r.classList.remove('sel'));
        row.classList.add('sel');
        showPath();
    };
    const opt = {
        onDir: pick,
        filter: (n) => n.toLowerCase().endsWith(ext),
        onFile: (f, d, p, row) => {pick(d, p, row); $('dlgName').value = f.name.slice(0, -ext.length);},
    };
    buildTree(box, opt);
    if (tex && S.assets)
    {
        texRoot = treeNode(S.assets.tex, 'textures', '', 0, {...opt, skip: (p, n) => !p && TEX_SKIP.includes(n)}, false);
        box.append(texRoot);
    }
    // 建在目前的目的地底下，建好就選它
    $('dlgNewDir').onclick = () => treeDir(box, sel.path, sel.tex ? texRoot : undefined)
        .then(w => w && startNewDir(w, k => {pick(k.fsDir,k.dataset.path, k.firstChild); $('dlgName').focus();}))
        .catch(e => showWarn(e.message));
    $('dlgName').value = name;
    $('dlgMany').hidden = !many;
    const preview = () => {
        const ns = tplNames(curName(), many);
        $('dlgMany').textContent = `${many.length} 層，* ＝圖層名：` + ns.slice(0, 5).map(n => n + ext).join('、') + (ns.length > 5 ? '…' : '');
    };
    $('dlgName').oninput = many ? preview : null;
    if (many) preview();
    showPath();
    dlg.returnValue = '';
    dlg.showModal();
    $('dlgName').select();
    return new Promise(res => {
        const again = (msg) => {
            dlg.returnValue = '';
            dlg.showModal();
            $('dlgName').select();
            dlg.addEventListener('close', onClose, {once: true});
            showWarn(msg);
        };
        const onClose = async () => {
            const n = curName();
            if (dlg.returnValue !== 'ok' || !n) return res(null);
            if (many && !n.includes('*')) return again('檔名要有 *（代表圖層名），不然每層都存成同一個檔名');
            const ns = many ? tplNames(n, many) : [n];
            const dup = [...new Set(ns.filter((x, i) => ns.findIndex(y => y.toLowerCase() === x.toLowerCase()) !== i))];
            if (dup.length) return again(`這批有同名的檔案，換個樣板或先改圖層名：\n${dup.map(x => x + ext).join('\n')}`);
            if (sel.tex)
            {
                const keys = [...await texKeys()];
                const hits = ns.map(x => keys.find(([k]) => k.toLowerCase() === x.toLowerCase())).filter(h => h && h[1].toLowerCase() !== sel.path.toLowerCase());
                if (hits.length) return again(`${hits.map(h => `textures/${join(h[1], h[0])}.png`).join('\n')}${hits.length > 1 ? '\n' : ' '}已經有了（texture key 不能撞名），換個檔名`);
            }
            const bk = !!bake && $('dlgBake').checked;
            const exist = [];
            for (const x of ns) if (await FS.tryFile(sel.dir, x + ext)) exist.push(join(selDir(), x) + ext);
            const ask = many ? `${exist.join('\n')}\n這 ${exist.length} 個檔已存在，要全部覆蓋嗎？（取消＝一張都不存）` : `${exist[0]} 已存在，要覆蓋嗎？${note?.(sel.path, n) ?? ''}`;
            if (exist.length && !confirm(ask)) return res(null);
            res({...sel, name: n, names: ns, bake: bk});
        };
        dlg.addEventListener('close', onClose, {once: true});
    });
}

const placeOf = (L) => ({x: round(L.x), y: round(L.y), a: round(L.a, 10), scale: round(L.scale, 10000), ox: L.ox, oy: L.oy});

// ---------- icon ----------
// size×size、順時針轉 a 度、內容佔 fill%；icon 模式的設定存 localStorage，自動模式存武器 icon 固定用 ICON_AUTO

const ICON_KEY = 'paperdoll.icon';
const ICON_AUTO = ICON_DEF;

function iconLoad()
{
    let v = null;
    try {v = JSON.parse(localStorage.getItem(ICON_KEY));}
    catch {}
    return {...ICON_AUTO, ...v};
}

function iconSet(v)
{
    S.icon = v;
    try {localStorage.setItem(ICON_KEY, JSON.stringify(v));}
    catch {}
}

// 自動零件從縮小前的圖轉，不然是把縮成 10% 的 equip 圖再放大
function iconSrc(L)
{
    const i = L.auto ? autoBase(L) : -1;
    return i < 0 ? L.canvas : PX.replay(L.src, L.ops.slice(0, i));
}

const iconOf = (c, o) => iconOfT(c, o, trimT());

// 來源圖照圖層目前的 canvas 快取，圖層在模式裡被改（undo）就重取
function iconPreview(m)
{
    if (m.canvas !== m.layer.canvas) Object.assign(m, {canvas: m.layer.canvas, src: iconSrc(m.layer)});
    const c = iconOf(m.src, S.icon), pv = $('icPreview');
    pv.width = pv.height = S.icon.size;
    if (c) pv.getContext('2d').drawImage(c, 0, 0);
    $('icInfo').textContent = c ? `${S.icon.size}×${S.icon.size}，來源 ${m.src.width}×${m.src.height}${m.src !== m.layer.canvas ? '（縮小前）' : ''}` : '沒有不透明的像素';
    $('icSave').disabled = !c;
}

async function saveIcon()
{
    const m = S.mode;
    if (m.type !== 'icon' || !needRoot()) return;
    const L = m.layer, o = {...S.icon};
    const bake = L.opacity < 1 ? `烘入不透明度（目前 ${Math.round(L.opacity * 100)}%）` : null;
    const r = await saveDialog(`存 icon（${o.size}×${o.size}）`, L.dir ?? S.root, L.dir ? L.path : '', `${L.name}-icon`, '.png', bake, null, true);
    if (!r) return;
    const c = iconOf(r.bake ? PX.fade(m.src, L.opacity) : m.src, o);
    if (!c) return showWarn('沒有不透明的像素');
    await FS.writeFile(r.dir, `${r.name}.png`, await PX.toPng(c));
    refreshThumbs();
    status(`${r.tex ? '已匯出 textures/' : '已存 '}${join(r.path, r.name)}.png`);
}

// ---------- 遊戲資料 ----------
// 遊戲的 public/assets：自動零件的 PNG 寫進 textures/ 底下、擺放寫進 json/item.json 的 equip

// h：專案根目錄，或直接給 public/assets（無頭測試）
async function setAssets(h)
{
    const dir = await FS.tryDir(await FS.tryDir(h, 'public'), 'assets') ?? h;
    const json = await FS.tryDir(dir, 'json'), tex = await FS.tryDir(dir, 'textures');
    if (!json || !tex || !await FS.tryFile(json, 'item.json')) throw new Error(`「${h.name}」裡沒有 public/assets/json/item.json 和 textures/`);
    S.assets = {dir, json, tex};
    await dollLoad();
    refreshAll();
    return S.assets;
}

async function mkDir(root, path)
{
    let d = root;
    for (const seg of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(seg, {create: true});
    return d;
}

const readGameJson = async (name) => JSON.parse(await (await (await S.assets.json.getFileHandle(name)).getFile()).text());

// 拆了前後片的 item：sprite 是「X-front」、back 是「X-back」、icon 是完整的原圖 X
const splitBase = (s) => s?.replace(/-front$/, '');
const splitPng = (L, bake) => bake ? PX.fade(L.canvas, L.opacity) : L.canvas;

// 一組前後片能不能存：兩片都要在（挖除只要前片）、三層同尺寸同位置（原圖改過尺寸要先重進前後片模式）
function splitMismatch(g)
{
    if (!g.F || (!g.B && !g.cut)) return `前後片缺了 ${g.F ? '後片' : '前片'}，要重拆先到「前後片」按確定`;
    const [A, ...rest] = [g.O, g.F, g.B].filter(Boolean);
    for (const M of rest)
    {
        if (A.canvas.width !== M.canvas.width || A.canvas.height !== M.canvas.height)
            return `${A.name} 跟 ${M.name} 尺寸不一樣${A === g.O ? '（原圖改過，先到「前後片」按確定更新）' : ''}`;
        const k = ['x', 'y', 'a', 'ox', 'oy', 'scale'].find(k => Math.abs(A[k] - M[k]) > 1e-6);
        if (k) return `${A.name} 跟 ${M.name} 的位置不一樣（${k}）`;
    }
    return '';
}

// 掉在地上的樣子：sprite 是完整原圖（拆了前後片也不用 -front）、scale 跟 equip 一樣；沒有就補，其他 key 保留
const dropOf = (it) => it.drop ??= {sprite: splitBase(it.equip.sprite)};
const dropScale = (it) => {dropOf(it).scale = it.equip.scale;};

// sprite 換成 name（拆了就是 name-front＋back，挖除只有 name-front）；有給 icon 就換成它；drop.sprite 一律換成 name
function setSplit(it, name, g, icon)
{
    const e = it.equip;
    e.sprite = g ? `${name}-front` : name;
    if (g && !g.cut) e.back = `${name}-back`;
    else delete e.back;
    if (icon) it.icon = icon;
    dropOf(it).sprite = name;
}

// 遊戲數字相對 rig（body 的 x/y/a），掛在支點上的（頭盔、武器、手套、頭、頭髮、前後手）再相對 body 的支點，紙娃娃畫布是 shape 座標：存的時候減、載入的時候加
// body 看 dollBody()（同性別參考身體對到的條目，沒有＝男 body-man、女 body-woman 套 f）；sign 1＝存（unflatPart）、-1＝載入（flatPart），含支點的靜止角度 a；
// 沒有 a 欄位的（equip.f 只有 scale/x/y）只轉位置、不寫 a；a 是 0 就刪；node null＝身體自己（它的 x/y/a 就是 rig，不換）
const PIVOT_BODY = {m: 'body-man', f: 'body-woman'};
const ITEM_NODE = {CAT_HELMET: 'neck', CAT_WEAPON: 'wristF', CAT_GLOVES: 'wristF'};
// 手持道具（武器、CAT_EQUIP）掛哪隻手照 item.json 的 equip.hand（弓＝後手 wristB），新道具沒有＝前手
const itemNode = (cat, equip) => (cat === 'CAT_WEAPON' || cat === 'CAT_EQUIP' ? handOf(equip) : ITEM_NODE[cat]);
// 自動拆的道具零件拿哪隻手（面板「拿在」），寫成 equip.hand 的樣子
const toolHand = (C) => (C.auto?.hand === 'F' ? {} : {hand: 'B'});
const PART_NODE = {body: null, head: 'neck', hair: 'neck', hat: 'neck', handF: 'wristF', handB: 'wristB'};
function pivotShift(o, parts, node, sex, sign = 1, withA = true)
{
    if (!o || node === null) return o;
    const r = (sign > 0 ? unflatPart : flatPart)(o, dollBody(parts, sex), node);
    if (r === o) return o;
    o.x = round(r.x);
    o.y = round(r.y);
    if (!withA) return o;
    o.a = round(r.a, 10);
    if (!o.a) delete o.a;
    return o;
}

function writeEquip(e, L)
{
    const o = placeOf(L);
    Object.assign(e, {scale: o.scale, x: o.x, y: o.y});
    for (const [k, def] of [['a', 0], ['ox', 0.5], ['oy', 1]])
    {
        if (o[k] === def) delete e[k];
        else e[k] = o[k];
    }
}

// 多選＝批次：選一次資料夾、檔名用樣板（* ＝圖層名），每層各自照單選的規則
async function saveLayer()
{
    const L = S.active, Ls = selected(), many = Ls.length > 1;
    if (!L || !needRoot()) return;
    cancelMode();
    const fade = Ls.filter(M => M.opacity < 1);
    const bake = !fade.length ? null : many ? `烘入不透明度（${fade.length} 層半透明）` : `烘入不透明度（目前 ${Math.round(L.opacity * 100)}%）`;
    const output = await FS.tryDir(S.root, 'output');
    const [dir, path] = output ? [output, 'output'] : [L.dir ?? S.root, L.dir ? L.path : ''];
    const r = many ? await saveDialog(`存檔：${Ls.length} 層`, dir, path, SAVE_MANY_TPL, '.png', bake, null, true, Ls.map(M => M.name))
                   : await saveDialog(`存檔：${L.name}`, dir, path, `${L.name}-copy`, '.png', bake, null, true);
    if (!r) return;
    const saved = [];
    for (const [i, M] of Ls.entries())
    {
        const name = r.names[i], out = r.bake ? PX.fade(M.canvas, M.opacity) : M.canvas;
        await FS.writeFile(r.dir, `${name}.png`, await PX.toPng(out));
        saved.push(join(r.path, `${name}.png`));
        // 存進 textures/ 是匯出成品：圖層的原圖／位置都不動
        if (r.tex) continue;
        Object.assign(M, {dir: r.dir, path: r.path});
        // 拖進來的圖（沒有原圖路徑）或覆蓋了自己的原圖：改以剛存的檔當原圖，步驟歸零（舊 undo 對不上新原圖，一起清掉）
        // 新原圖已經烘了不透明度，opacity 要歸 1，不然會乘兩次
        if (!M.srcPath || M.srcPath === saved.at(-1))
        {
            hist.forget(M);
            Object.assign(M, {src: out, canvas: out, ops: [], srcPath: saved.at(-1)});
            if (r.bake) M.opacity = 1;
        }
    }
    const where = r.tex ? `textures/${r.path}` : r.path || S.root.name;
    if (r.tex) return status(many ? `已匯出 ${saved.length} 張到 ${where}` : `已匯出 textures/${saved[0]}`);
    refreshThumbs();
    refreshProps();
    dirty();
    status(many ? `已存 ${saved.length} 張到 ${where}` : `已存 ${saved[0]}`);
}

// ---------- 自動零件存到 item.json ----------
// 每個零件一列：選同 cat 的 item 或新增，可改 png 檔名、各自勾要不要更新圖（PNG＋sprite）／更新設定（scale/x/y/a/ox/oy＋drop.scale）

const ITEM_CAT = {helmet: 'CAT_HELMET', armor: 'CAT_CHESTPLATE', boots: 'CAT_BOOTS', weapon: 'CAT_WEAPON', tool: 'CAT_EQUIP', gloves: 'CAT_GLOVES'};
// 護具＋手的手套在存讀 item 是一列（前後手同一件 item）；r.F／r.B 是前手／後手零件
const GLOVE_P = {key: 'gloves', kind: 'glove', name: '手套'};
const itemDir = (P) => P.kind === 'weapon' ? 'weapons' : P.kind === 'tool' ? 'items' : 'equips';
// 武器／道具的 icon 是另外產的斜擺圖 <名>-icon（ICON_AUTO），護具的 icon 就是完整的原圖
const iconKey = (r) => isWpn(r.P.kind) ? `${r.name}-icon` : r.name;
const TEX_SKIP = ['.tbd', 'minimap'];

// texture key → 所在資料夾（相對 textures/）；不讀 textures.json，因為新圖可能還沒更新清單
async function texKeys(dir = S.assets.tex, path = '', out = new Map())
{
    for await (const h of dir.values())
    {
        if (h.kind === 'directory') {if (path || !TEX_SKIP.includes(h.name)) await texKeys(h, join(path, h.name), out);}
        else if (/\.png$/i.test(h.name)) out.set(h.name.slice(0, -4), path);
    }
    return out;
}

// 填 r.err（擋存檔）、r.warn（提示）、r.ask（覆蓋別人的圖，存檔時 confirm）；回傳要處理的列
function itemCheck(rows, items, keys)
{
    const act = rows.filter(r => r.on && (r.png || r.place || r.icon));
    const idOf = (r) => r.id ?? r.newId;
    for (const r of rows) Object.assign(r, {err: '', warn: '', ask: '', dropF: false, only: null});
    for (const r of act)
    {
        const err = (s) => {r.err ||= s;};
        // 目標道具限定性別（item.sex）：遊戲不套 f，忽略零件的女版，照那個性別的數字寫基準、有 f 就清掉
        // 手套沒有女版：一律寫基準、不碰 f
        const glove = r.P === GLOVE_P;
        r.only = glove ? null : items[r.id]?.sex ?? null;
        r.dropF = !glove && !!items[r.id]?.equip?.f && (!!r.only || r.P.kind === 'armor' && !r.part.C.alt);
        if (glove)
        {
            if (!r.F) err('沒有前手');
            const k = r.F && gloveDiff(r.F.C, r.B?.C);
            if (k) err(gloveDiffMsg(k, r.F.C));
        }
        const old = r.id ? splitBase(items[r.id]?.equip?.sprite) : null;
        if (r.id && !items[r.id]) err(`item.json 裡已經沒有 ${r.id}`);
        if (!r.id)
        {
            if (!r.newId) err('要填 id');
            else if (items[r.newId]) err(`id ${r.newId} 已經有了`);
            if (!r.lab) err('要填 lab');
        }
        if (act.filter(o => idOf(o) === idOf(r)).length > 1) err('跟別列是同一個 item');
        if (!r.name) err('要填檔名');
        else if (/[\\/:*?"<>|]/.test(r.name)) err('檔名不能有 \\ / : * ? " < > |');
        const ik = iconKey(r);
        if (r.icon && ik !== r.name && keys.has(ik) && keys.get(ik) !== itemDir(r.P)) err(`textures/${join(keys.get(ik), ik)}.png 已經有了，換個檔名`);
        if (!r.png) continue;
        if (act.filter(o => o.png && o.name === r.name).length > 1) err('跟別列檔名重複');
        const g = splitNew(r.part.C);
        for (const C of glove ? [r.F, r.B].filter(Boolean).map(p => p.C) : [r.part.C])
        {
            const gg = splitNew(C);
            if (gg) err(splitMismatch(gg));
        }
        const home = itemDir(r.P);
        const extra = glove ? gloveItemPngs(r, r.name).map(([n]) => n).filter(n => n !== r.name) : g ? [`${r.name}-front`, ...(g.cut ? [] : [`${r.name}-back`])] : [];
        for (const n of extra)
            if (keys.has(n) && keys.get(n) !== home) err(`textures/${join(keys.get(n), n)}.png 已經有了，換個檔名`);
        const users = Object.keys(items).filter(id => id !== r.id && splitBase(items[id].equip?.sprite) === r.name);
        const dir = keys.get(r.name), also = users.length ? `（${users.join('、')} 也用這張）` : '';
        if (r.name === old)
        {
            if (users.length) r.warn = `另外 ${users.join('、')} 也用這張圖`;
            continue;
        }
        if (old) r.warn = `sprite：${old} → ${r.name}`;
        if (dir === undefined) continue;
        if (dir !== home) err(`textures/${join(dir, r.name)}.png 已經有了，換個檔名`);
        else r.ask = `${home}/${r.name}.png${also}`;
    }
    return act;
}

function insertAfter(obj, after, id, val)
{
    const out = {};
    for (const [k, v] of Object.entries(obj))
    {
        out[k] = v;
        if (k === after) out[id] = val;
    }
    out[id] = val;
    return out;
}

// 武器／道具多認 id＝圖層名（新武器還沒有 equip）
const itemMatch = (items, P, name) => Object.keys(items).find(id => items[id].cat === ITEM_CAT[P.key] && splitBase(items[id].equip?.sprite) === name)
    ?? (isWpn(P.kind) && items[name]?.cat === ITEM_CAT[P.key] ? name : null);

// 存讀 item 的列：護具＋手的前後手併成一列 GLOVE_P（part＝前手，沒有前手才放後手）
function itemParts(m)
{
    const out = [], F = m.parts.find(p => p.P.glove === 'F'), B = m.parts.find(p => p.P.glove === 'B');
    for (const P of autoParts(m.kind))
    {
        if (P.glove === 'B') continue;
        if (P.glove) {out.push({P: GLOVE_P, part: F ?? B ?? null, F: F ?? null, B: B ?? null}); continue;}
        out.push({P, part: m.parts.find(p => p.P === P) ?? null});
    }
    return out;
}

// 手套：先看前手記過的 gloveId，再照 equip.sprite＝前手圖層名
const gloveMatch = (items, F) => F && F.C.gloveId && items[F.C.gloveId]?.cat === 'CAT_GLOVES' ? F.C.gloveId : F ? itemMatch(items, GLOVE_P, F.C.name) : null;
const autoSrcName = (m) => m.src?.name ?? m.parts[0].C.name.replace(/-[^-]+$/, '');

function itemDialog(m, items, keys)
{
    const dlg = $('dlgItems'), parts = m.parts, src = autoSrcName(m);
    // 新增的 id＝<類別>-<原圖名>；武器沒有預設，要自己填
    const rows = itemParts(m).map(({P, part, F, B}) => {
        const name = part?.C.name ?? '', glove = P === GLOVE_P;
        return {P, part, ...(glove && {F, B}), on: !!part, id: glove ? gloveMatch(items, F) : itemMatch(items, P, name), name, png: true, place: true, icon: true,
                newId: isWpn(P.kind) ? '' : `${P.key}-${src}`, lab: ''};
    });
    const reset = (r) => {
        r.name = (r.id && splitBase(items[r.id].equip?.sprite)) || r.part.C.name;
        r.png = r.place = r.icon = true;
    };
    // 選了 <部位>-<系>-<階> 的 id：沒手動選過、有零件的其他列帶到同系同階
    const follow = (r) => {
        const rest = r.id?.match(/^(helmet|armor|boots|gloves)-(.+)$/)?.[2];
        if (!rest) return;
        for (const o of rows)
        {
            const id = `${o.P.key}-${rest}`;
            if (o === r || o.manual || !o.part || items[id]?.cat !== ITEM_CAT[o.P.key]) continue;
            o.id = id;
            reset(o);
            sync(o);
        }
    };
    const refresh = () => {
        const act = itemCheck(rows, items, keys);
        for (const r of rows)
        {
            const k = r.P.key, live = r.on && !!r.part;
            for (const f of ['sel', 'name', 'png', 'place', 'icon', 'id', 'lab']) $(`di-${k}-${f}`).disabled = !live;
            if (live && !r.id) $(`di-${k}-png`).disabled = $(`di-${k}-place`).disabled = $(`di-${k}-icon`).disabled = true;
            if (live && r.id && !r.png) $(`di-${k}-name`).disabled = true;
            $(`di-${k}-new`).hidden = !!r.id;
            const msg = $(`di-${k}-msg`);
            msg.className = r.err ? 'err' : 'warn';
            msg.textContent = !live ? '' : r.err || [r.warn, r.ask && `會覆蓋 ${r.ask}`, onlyNote(r), r.dropF && (r.only ? '會移除女版' : '會移除女版（零件沒有女版）')].filter(Boolean).join('；');
        }
        $('diOk').disabled = !act.length || act.some(r => r.err);
    };
    // 結構變了（換 item、切 PNG）才把 r 寫回輸入框，打字時不動
    const sync = (r) => {
        const k = r.P.key;
        $(`di-${k}-sel`).value = r.id ?? '';
        $(`di-${k}-name`).value = r.name;
        $(`di-${k}-png`).checked = r.png;
        $(`di-${k}-place`).checked = r.place;
        $(`di-${k}-icon`).checked = r.icon;
        $(`di-${k}-on`).checked = r.on;
    };
    $('diRows').replaceChildren(...rows.map(r => {
        const k = r.P.key, row = el('div', 'irow' + (r.part ? '' : ' off'));
        const inp = (f, type, lab, cls) => {
            const i = Object.assign(el('input', cls), {id: `di-${k}-${f}`, ...(type && {type})});
            const l = el('label');
            l.append(...(type === 'checkbox' ? [i, ` ${lab}`] : [`${lab} `, i]));
            return [l, i];
        };
        const thumb = el('canvas');
        thumb.width = thumb.height = 48;
        if (r.part)
        {
            const c = r.part.C.canvas, s = Math.min(48 / c.width, 48 / c.height);
            thumb.getContext('2d').drawImage(c, (48 - c.width * s) / 2, (48 - c.height * s) / 2, c.width * s, c.height * s);
        }
        const [onL, on] = inp('on', 'checkbox', r.P.name);
        on.disabled = !r.part;
        const sel = Object.assign(el('select'), {id: `di-${k}-sel`});
        sel.append(Object.assign(el('option'), {value: '', textContent: '＋新增'}),
                   ...Object.keys(items).filter(id => items[id].cat === ITEM_CAT[k])
                       .map(id => Object.assign(el('option'), {value: id, textContent: `${id} ${items[id].lab ?? ''}（${items[id].equip?.sprite ?? '沒有 sprite'}）`})));
        const [nameL, name] = inp('name', null, '檔名');
        const [pngL, png] = inp('png', 'checkbox', '更新圖');
        const [placeL, place] = inp('place', 'checkbox', '更新設定');
        const [iconL, icon] = inp('icon', 'checkbox', '更新ICON');
        const [idL, id] = inp('id', null, 'id');
        const [labL, lab] = inp('lab', null, 'lab');
        id.value = r.newId;
        const nw = Object.assign(el('div', 'line'), {id: `di-${k}-new`});
        nw.append(idL, labL);
        const msg = Object.assign(el('div'), {id: `di-${k}-msg`});
        const head = el('div', 'line'), line = el('div', 'line'), body = el('div', 'body');
        head.append(onL, sel);
        line.append(nameL, pngL, placeL, iconL);
        body.append(head, line, nw, msg);
        row.append(thumb, body);
        on.onchange = () => {r.on = on.checked; refresh();};
        sel.onchange = () => {r.id = sel.value || null; r.manual = true; reset(r); sync(r); follow(r); refresh();};
        name.oninput = () => {r.name = name.value.trim(); refresh();};
        png.onchange = () => {
            r.png = png.checked;
            if (!r.png) r.name = splitBase(items[r.id].equip?.sprite) ?? r.name;
            sync(r);
            refresh();
        };
        place.onchange = () => {r.place = place.checked; refresh();};
        icon.onchange = () => {r.icon = icon.checked; refresh();};
        id.oninput = () => {r.newId = id.value.trim(); refresh();};
        lab.oninput = () => {r.lab = lab.value.trim(); refresh();};
        return row;
    }));
    rows.forEach(sync);
    const fade = parts.some(p => p.C.opacity < 1);
    $('diBakeRow').hidden = !fade;
    $('diBake').checked = true;
    refresh();
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise(res => dlg.addEventListener('close', () => {
        res(dlg.returnValue === 'ok' ? {rows, bake: fade && $('diBake').checked} : null);
    }, {once: true}));
}

// 每個零件照 itemMatch() 找 item，載入擺放（scale/x/y，武器多 a/ox/oy；沒寫的 key 是預設值，沒有 scale 就不動）；
// 護具基準進男版、有 f 就設成有女版、f 進女版那組（沒有 f＝沒有女版、女版數字不動；限定性別的不改有沒有女版），照目前性別擺；
// 整次一筆全域 undo、寫回全域預設，一個都沒對到（或都沒變）不記
async function loadItems()
{
    if (gloveSel()) return loadGloves();
    const m = slAuto(ITEM_KINDS);
    if (!m || !S.assets) return;
    const items = await readGameJson('item.json'), pjson = await readParts();
    const rows = [], hit = [], miss = [], warn = [], sexed = [], fems = [];
    const gl = itemParts(m).find(r => r.P === GLOVE_P && r.part);
    if (gl) gloveLoad(gl, items, pjson, rows, hit, miss);
    for (const part of m.parts.filter(p => p.P.kind !== 'glove'))
    {
        const id = itemMatch(items, part.P, part.C.name), e0 = id && items[id].equip;
        if (!e0) {miss.push(part.C.name); continue;}
        // 照人偶的 rig／支點換回畫布座標
        const node = itemNode(items[id].cat, e0), cur = autoRow(part);
        const flat = (e, sex) => pivotShift({...e}, pjson, node, sex, -1);
        const pick = (e) => ({scale: e.scale ?? cur.scale, x: e.x ?? 0, y: e.y ?? 0});
        hit.push(`${part.C.name} ← ${id}`);
        if (part.P.kind === 'tool' && (e0.hand === 'B' ? 'B' : 'F') !== (part.C.auto.hand === 'F' ? 'F' : 'B'))
        {
            autoStep(m);
            part.C.auto = {...part.C.auto, hand: e0.hand === 'B' ? 'B' : 'F'};
            autoSet({...S.auto, hand: part.C.auto.hand});
        }
        if (isWpn(part.P.kind))
        {
            const e = flat(e0, S.doll.sex);
            rows.push([part, {...cur, ...pick(e), a: e.a ?? 0, ox: e.ox ?? 0.5, oy: e.oy ?? 1}, e0.sprite]);
            continue;
        }
        const only = items[id].sex;
        // 女版拆的：讀女角在遊戲裡看到的那組（{...基準, ...f}），寫回女版預設（autoApply 照 autoUse 寫）
        if (autoUse(part.C) === 'f')
        {
            rows.push([part, {...cur, ...pick(flat(only ? e0 : {...e0, ...e0.f}, S.doll.sex))}, e0.sprite]);
            continue;
        }
        const fem = only ? !!part.C.alt : !!e0.f;
        const base = pick(flat(e0, 'm')), female = pick(flat(only ? e0 : {...e0, ...e0.f}, 'f'));
        fems.push([part, fem && sexAlt(base, female)]);
        sexed.push([part.P, base, fem && female]);
        rows.push([part, {...cur, ...(autoFemale(part.P) ? female : base)}, e0.sprite]);
    }
    if (!hit.length) return showWarn(`${miss.join('、')} 找不到對應的 item`);
    femFlags(m, fems);
    // 手套的數字不寫回全域預設（那組只給拆圖用）
    const keepG = pickKeys(S.auto, ['handF', 'handB']);
    await loadPlace(m, rows, warn);
    if (gl) autoSet({...S.auto, ...keepG});
    sexedSet(sexed);
    if (m.hist.length) hist.push(m.snap);
    ((miss.length || warn.length) ? showWarn : status)([`載入 ${hit.join('、')}`, miss.length && `${miss.join('、')} 找不到 item`, warn.length && `注意：${warn.join('、')}`].filter(Boolean).join('；'));
    refreshAll();
}

// 手套列：item 只有一組擺放（前手相對 wristF、後手相對 wristB），前後手零件各自照自己的手腕換回畫布座標；存檔% 各自照自己的 PNG 反推（loadPlace）；
// 自動拆的手套換性別不換身體，一律照男身體換回畫布座標
function gloveLoad(gl, items, pjson, rows, hit, miss)
{
    const id = gloveMatch(items, gl.F), e0 = id && items[id].equip;
    if (!e0 || !gl.F) {miss.push(GLOVE_P.name); return;}
    for (const [part, key, w] of [[gl.F, e0.sprite, 'F'], [gl.B, e0.handB?.sprite, 'B']])
    {
        if (!part) continue;
        const e = pivotShift({...e0}, pjson, gloveWrist(w), 'm', -1), cur = autoRow(part);
        rows.push([part, {...cur, scale: e.scale ?? cur.scale, x: e.x ?? 0, y: e.y ?? 0}, key]);
    }
    gl.F.C.gloveId = id;
    hit.push(`${GLOVE_P.name} ← ${id}`);
}

// textures/ 裡 key.png 的尺寸，keys＝texKeys()；找不到回 null
async function texSize(key, keys)
{
    const path = keys.get(key);
    if (path === undefined) return null;
    let dir = S.assets.tex;
    for (const seg of path.split('/').filter(Boolean)) dir = await dir.getDirectoryHandle(seg);
    const {width: w, height: h} = await createImageBitmap(await (await dir.getFileHandle(`${key}.png`)).getFile());
    return {w, h};
}

// 遊戲裡那張 PNG 是原圖縮成幾 %：PNG 尺寸 ÷ 零件的裁切框，長寬都要對得上（先試整數）；找不到圖回 null，對不上回 {warn}
async function pngPct(part, key, keys)
{
    const z = await texSize(key, keys);
    if (!z) return null;
    const {w, h} = z, {sw, sh} = part.box, p0 = w / sw * 100;
    const fit = (p) => Math.max(1, Math.round(sw * p / 100)) === w && Math.max(1, Math.round(sh * p / 100)) === h;
    const pct = [Math.round(p0), round(p0, 100)].find(fit);
    return pct ? {pct} : {warn: `${key}.png ${w}×${h} 跟裁切框 ${sw}×${sh} 的比例對不上，存檔% 不動`};
}

// rows = [[part, row, PNG 的 key]]：照 PNG 反推存檔%，要重烤的一次問；不重烤就只套其他數字（畫面大小會跟遊戲不同）
async function loadPlace(m, rows, warn)
{
    const keys = await texKeys();
    for (const r of rows)
    {
        const got = r[2] && await pngPct(r[0], r[2], keys);
        if (got?.warn) warn.push(got.warn);
        if (got?.pct) r[1].pct = got.pct;
    }
    const re = rows.filter(([part, row]) => row.pct !== autoRow(part).pct);
    if (re.length && !confirm(`遊戲裡的 PNG 跟目前的存檔% 不同，要照遊戲的重烤嗎？（取消＝存檔% 不動）\n${re.map(([p, r]) => `${p.C.name}：${autoRow(p).pct} → ${r.pct}`).join('\n')}`))
    {
        for (const [part, row] of re) row.pct = autoRow(part).pct;
        warn.push(`${re.map(([p]) => p.C.name).join('、')} 存檔% 沒改，畫面大小跟遊戲不同`);
    }
    autoApplyAll(m, rows);
}

// 載入的兩組數字，沒顯示的那組進 alt
const sexAlt = (base, female) => S.doll.sex === 'f' ? {sex: 'm', ...base} : {sex: 'f', ...female};

// 載入改了零件的女版（[[part, alt 或 false]]）：先記一步模式內 undo 再改，之後的 autoApply 才寫進對的那組
function femFlags(m, fems)
{
    const diff = fems.filter(([{C}, alt]) => JSON.stringify(C.alt ?? false) !== JSON.stringify(alt));
    if (!diff.length) return;
    autoStep(m);
    for (const [{C}, alt] of diff)
    {
        if (alt) C.alt = alt;
        else delete C.alt;
    }
}

// 載入後男女兩組都寫回全域預設（存檔% 照 loadPlace 的結果）：[[P, 基準, 女版]]，女版是 false＝沒有女版、女版數字不動
function sexedSet(sexed)
{
    for (const [P, base, female] of sexed)
        autoSet({...S.auto, [P.key]: {...S.auto[P.key], ...base}, ...(female && {f: {...S.auto.f, [P.key]: {...S.auto.f[P.key], ...pickKeys(female, AUTO_FF)}}})});
}

// rows = [[part, row]]：有變的才套，整次一步模式內 undo
function autoApplyAll(m, rows)
{
    const diff = rows.filter(([part, row]) => !autoSame(part.P, row, autoRow(part)));
    if (diff.length) autoStep(m);
    for (const [part, row] of diff) autoApply(m, part, row, false);
}

// 存讀模式的 item 作用在選取圖層所屬的那組自動零件（選原圖、零件、前後片都算），要是 kinds 裡的種類
const ITEM_KINDS = ['armor', 'armorh', 'weapon', 'tool'];

function slGroup(kinds)
{
    const L = S.active, g = L && autoGroup(splitNew(L)?.O ?? L);
    // 護具＋手拆出來的手套也算這組（一起存讀）；手動標的手套不在自動組裡，走手套自己的存讀（gloveSel）
    return g && kinds.includes(autoKindOf(g.parts)) ? g : null;
}

function slAuto(kinds)
{
    const g = slGroup(kinds), m = g && autoOpen(g);
    if (typeof m === 'string') return showWarn(m), null;
    return m;
}

// 一定存男版：女模式下先照男版數字重擺（PNG 男女共用一張，不用重烤），存完復原；零件有女版另寫 equip.f，沒有就刪掉 equip.f
async function saveItems()
{
    if (gloveSel()) return saveGloves();
    const m = slAuto(ITEM_KINDS);
    if (!m || !S.assets) return;
    const back = autoMale(m);
    try
    {
        const d = await itemDialog(m, await readGameJson('item.json'), await texKeys());
        if (d) await commitItems(d.rows, d.bake);
    }
    finally
    {
        if (back) {back(); refreshAll();}
    }
}

// 回傳復原用的函式；不用換（不是女模式）回 null
function autoMale(m)
{
    const parts = m.parts.filter(p => autoFemale(p.P));
    if (!parts.length) return null;
    const s = autoState(m);
    for (const {P, C} of parts)
    {
        const female = partNums(P, C, 'f');
        autoPlace({P, C}, partNums(P, C, 'm'));
        C.keepF = female;
    }
    return () => {
        History.restore(s);
        for (const {C} of parts) delete C.keepF;
    };
}

// 零件某個性別的數字（畫布座標）：有女版＝兩組各自的；沒有＝同一組基準換到那個性別的身體
const partNums = (P, C, sex) => altNums(C.alt || sex === S.doll.sex ? C : sexMove(P, pickKeys(C, ALT_F), S.doll.sex, sex), sex);
// keepF：autoMale() 暫時把零件換成男版時，女版那組記在這裡
const femaleOf = (P, C) => C.keepF ?? partNums(P, C, 'f');
// 目標限定性別時存檔對話框／確認框的說明
const onlyNote = (r) => r.only && `${r.only === 'f' ? '限女' : '限男'}：照${r.only === 'f' ? '女' : '男'}版數字寫基準、不寫女版`;

// 存檔時重讀 item.json、重掃 textures/ 再檢查一次（對話框開著時別的分頁可能改過）；all：換 sprite、共用圖（warn）也一起 confirm
async function commitItems(rows, bake, all = false)
{
    const A = S.assets, tag = (r) => r.tag ?? r.P.name;
    let items = await readGameJson('item.json');
    const keys = await texKeys(), act = itemCheck(rows, items, keys);
    const bad = act.filter(r => r.err);
    if (bad.length) return showWarn(`沒有存檔：\n${bad.map(r => `${tag(r)}：${r.err}`).join('\n')}`);
    // 有男女兩組的（護具）一定存男版、零件有女版才寫 f；其他照目前人偶；限定性別的照那個性別寫基準（限女的護具用女模式顯示的那組）
    // 自動拆的手套換性別不換身體（圖層上一直是男身體的數字），一律照男身體換算
    const pjson = await readParts(), rowSex = (r) => r.only ?? (AUTO_SEXED.includes(r.P.kind) || r.P === GLOVE_P ? 'm' : S.doll.sex);
    const fem = (r) => r.P.kind === 'armor' && !r.only && !!r.part.C.alt;
    const note = dollNote(pjson, act.flatMap(r => [rowSex(r), ...(fem(r) ? ['f'] : [])]));
    const ask = [...act.filter(r => r.ask || all && r.warn || r.dropF || r.only)
        .map(r => `${tag(r)}：${[all ? r.warn : '', r.ask && (all ? `會覆蓋 ${r.ask}` : r.ask), onlyNote(r), r.dropF && (r.only ? '會移除女版' : '會移除女版（零件沒有女版）')].filter(Boolean).join('；')}`), ...note];
    if (ask.length && !confirm(`${all || note.length || act.some(r => r.dropF || r.only) ? '請確認' : '會覆蓋'}：\n${ask.join('\n')}\n要繼續嗎？`)) return;
    const done = [], fresh = [];
    for (const r of act)
    {
        const {C} = r.part, g = splitNew(C), ik = iconKey(r);
        const tool = r.P.kind === 'tool' && toolHand(C);
        const node = itemNode(ITEM_CAT[r.P.key], tool || r.id && items[r.id]?.equip), sex = rowSex(r);
        const place = (e) => {
            writeEquip(e, C);
            if (tool) {delete e.hand; Object.assign(e, tool);}
            if (r.only === 'f' && AUTO_SEXED.includes(r.P.kind)) Object.assign(e, femaleOf(r.P, C));
            pivotShift(e, pjson, node, sex);
        };
        const female = () => pivotShift(femaleOf(r.P, C), pjson, node, 'f', 1, false);
        const put = async (dir, name, c) => {
            if (!keys.has(name)) fresh.push(name);
            await FS.writeFile(await mkDir(A.tex, dir), `${name}.png`, await PX.toPng(c));
        };
        if (r.P === GLOVE_P)
        {
            items = await commitGloveRow(r, items, keys, put, bake, pjson);
            done.push(r.id ? r.id : `新增 ${r.newId}`);
            continue;
        }
        if (r.png)
        {
            const dir = keys.get(r.name) ?? itemDir(r.P);
            await put(dir, r.name, splitPng(C, bake));
            if (g)
            {
                await put(dir, `${r.name}-front`, splitPng(g.F, bake));
                if (!g.cut) await put(dir, `${r.name}-back`, splitPng(g.B, bake));
            }
        }
        if (r.icon && ik !== r.name)
        {
            const src = iconSrc(C), c = iconOf(bake ? PX.fade(src, C.opacity) : src, ICON_AUTO);
            if (c) await put(itemDir(r.P), ik, c);
        }
        if (!r.id)
        {
            const equip = {sprite: g ? `${r.name}-front` : r.name};
            place(equip);
            if (g && !g.cut) equip.back = `${r.name}-back`;
            if (r.P.key === 'helmet') equip.hideHair = true;
            if (fem(r)) equip.f = female();
            const cat = ITEM_CAT[r.P.key], last = Object.keys(items).filter(id => items[id].cat === cat).at(-1);
            items = insertAfter(items, last, r.newId, {cat, icon: ik, lab: r.lab, equip, drop: {sprite: r.name, scale: equip.scale}});
            done.push(`新增 ${r.newId}`);
            continue;
        }
        const it = items[r.id], e = it.equip ??= {};
        if (r.png) setSplit(it, r.name, g, r.icon && ik);
        else if (r.icon) it.icon = ik;
        if (r.place) {place(e); dropScale(it);}
        if (r.P.kind === 'armor' || r.only)
        {
            delete e.f;
            if (fem(r)) e.f = female();
        }
        done.push(r.id);
    }
    await FS.writeFile(A.json, 'item.json', new Blob([JSON.stringify(items, null, 2)]));
    SH.notifySaved('item.json');
    (fresh.length ? showWarn : status)(`已存 item.json：${done.join('、')}${fresh.length ? `；新圖 ${fresh.join('、')} 要按上方「更新圖片清單」遊戲才載得到` : ''}`);
}

// ---------- 手套 ----------
// 一副手套兩層，圖層右鍵標前手／後手（L.glove＝'F'／'B'，同標記只能一層，拆了前後片的一組記在 gloveHome()）
// 前手寫 equip.sprite／back、後手寫 equip.handB.sprite／back；擺放數字只有一組，前手相對 wristF、後手相對 wristB（遊戲同一組數字各掛各的手腕），
// 所以兩層相對各自手腕（男身體）的數字要一樣
const GLOVE_K = ['x', 'y', 'a', 'ox', 'oy', 'scale'];
const gloveWrist = (w) => (w === 'B' ? 'wristB' : 'wristF');
const gloveLocal = (L, w) => {const o = pivotShift(pickKeys(L, GLOVE_K), dollParts, gloveWrist(w), 'm'); return Object.fromEntries(GLOVE_K.map(k => [k, o[k] ?? 0]));};
const gloveDiff = (F, B) => {
    if (!B) return null;
    const f = gloveLocal(F, 'F'), b = gloveLocal(B, 'B');
    return GLOVE_K.find(k => Math.abs(f[k] - b[k]) > 1e-6) ?? null;
};
// 跟前手一樣的後手擺放（畫布座標）：前手相對 wristF 的數字搬到 wristB
const gloveBackOf = (F) => pivotShift(pivotShift(pickKeys(F, GLOVE_K), dollParts, 'wristF', 'm'), dollParts, 'wristB', 'm', -1);
const gloveDiffMsg = (k, F) => {
    const b = gloveBackOf(F);
    return `後手相對後手腕、前手相對前手腕的位置／scale 要一樣（${k} 不同，後手要 x ${b.x}、y ${b.y}、scale ${b.scale}），差異請留在 PNG 裡`;
};
const GLOVE_KIND = {F: '前手', B: '後手'};
const gloveHome = (L) => {const g = splitNew(L), Ms = g ? [g.O, g.F, g.B].filter(Boolean) : [L]; return Ms.find(M => M.glove) ?? Ms[0];};
const gloveLayer = (w) => S.layers.find(L => L.glove === w) ?? null;
const gloveSel = () => !!S.active && !!gloveHome(S.active).glove && !!gloveLayer('F') && !slGroup(ITEM_KINDS);
const gloveName = (name, w) => (w === 'B' ? `${name}-b` : name);
const gloveRefs = (L, n) => {const g = splitNew(L); return g ? {sprite: `${n}-front`, ...(g.cut ? {} : {back: `${n}-back`})} : {sprite: n};};
// 這一層要寫的 [圖檔名, 圖層]；前手多一張完整原圖給 icon／drop
function glovePngs(L, n, w)
{
    const g = splitNew(L);
    if (!g) return [[n, L]];
    return [...(w === 'F' ? [[n, g.O ?? g.F]] : []), [`${n}-front`, g.F], ...(g.cut ? [] : [[`${n}-back`, g.B]])];
}
const gloveRows = (name) => [['F', gloveLayer('F')], ['B', gloveLayer('B')]].filter(([, L]) => L).flatMap(([w, L]) => glovePngs(L, gloveName(name, w), w));

function setGlove(L, w)
{
    for (const M of S.layers) if (w && M.glove === w) delete M.glove;
    const H = gloveHome(L);
    for (const M of linked(L)) delete M.glove;
    if (w) H.glove = w;
    else delete H.gloveId;
    refreshAll();
}

function gloveBadge(L)
{
    const {glove} = gloveHome(L), g = splitNew(L);
    if (!glove || L === g?.O) return null;
    return Object.assign(el('span', 'tag armor'), {textContent: `${GLOVE_KIND[glove][0]}套`, title: `手套：${GLOVE_KIND[glove]}（右鍵改）`});
}

// 填 r.err（擋存檔）、r.ask（覆蓋，存檔時 confirm）
function gloveCheck(r, items, keys)
{
    Object.assign(r, {err: '', ask: ''});
    const F = gloveLayer('F'), B = gloveLayer('B'), err = (s) => {r.err ||= s;};
    if (!F) return err('沒有標前手的圖層');
    if (S.doll.sex === 'f' && items[r.id]?.sex !== 'f') err('手套一定存男版數字，先切回 男');
    if (!r.name) err('檔名不能空白');
    if (!r.id)
    {
        if (!r.newId) err('id 不能空白');
        else if (items[r.newId]) err(`id ${r.newId} 已經有了`);
        if (!r.lab) err('要填 lab');
    }
    for (const L of [F, B].filter(Boolean))
    {
        const g = splitNew(L);
        if (g) err(splitMismatch(g));
    }
    const k = gloveDiff(F, B);
    if (k) err(gloveDiffMsg(k, F));
    const pngs = gloveRows(r.name).map(([n]) => n);
    for (const n of pngs) if (keys.has(n) && keys.get(n) !== 'equips') err(`textures/${join(keys.get(n), n)}.png 已經有了，換個檔名`);
    r.ask = pngs.filter(n => keys.has(n)).map(n => `equips/${n}.png`).join('、');
}

function gloveDialog(items, keys)
{
    const dlg = $('dlgPool'), F = gloveLayer('F'), list = Object.keys(items).filter(id => items[id].cat === 'CAT_GLOVES');
    const match = F.gloveId && items[F.gloveId] ? F.gloveId : list.find(id => splitBase(items[id].equip?.sprite) === F.name) ?? '';
    const r = {id: match, name: splitBase(items[match]?.equip?.sprite) ?? F.name, newId: '', lab: ''};
    $('dpTitle').textContent = '手套存到 item';
    const row = el('div', 'irow'), body = el('div', 'body'), line = el('div', 'line'), thumb = el('canvas'), msg = el('div');
    thumb.width = thumb.height = 48;
    fitDraw(thumb, poolThumb(F, splitNew(F)), true);
    const field = (lab, value, set) => {
        const inp = Object.assign(el('input'), {value, oninput: () => {set(inp.value.trim()); refresh();}}), L = el('label');
        L.append(`${lab} `, inp);
        return [L, inp];
    };
    const sel = Object.assign(el('select'), {onchange: () => {r.id = sel.value; refresh();}});
    sel.append(...[['', '＋新增'], ...list.map(id => [id, `${id}　${items[id].lab ?? ''}`])].map(([value, textContent]) => Object.assign(el('option'), {value, textContent})));
    sel.value = r.id;
    const [nameL] = field('檔名', r.name, (v) => {r.name = v;}), [idL, idI] = field('id', '', (v) => {r.newId = v;}), [labL, labI] = field('lab', '', (v) => {r.lab = v;});
    const refresh = () => {
        gloveCheck(r, items, keys);
        idI.disabled = labI.disabled = !!r.id;
        msg.className = r.err ? 'err' : 'warn';
        msg.textContent = r.err || (r.ask && `會覆蓋 ${r.ask}`);
        $('dpOk').disabled = !!r.err;
    };
    line.append(sel, nameL, idL, labL);
    body.append(line, msg);
    row.append(thumb, body);
    $('dpRows').replaceChildren(row);
    const fade = [F, gloveLayer('B')].some(L => L && L.opacity < 1);
    $('dpBakeRow').hidden = !fade;
    $('dpBake').checked = true;
    refresh();
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise(res => dlg.addEventListener('close', () => res(dlg.returnValue === 'ok' ? {r, bake: fade && $('dpBake').checked} : null), {once: true}));
}

async function saveGloves()
{
    if (!S.assets) return;
    const d = await gloveDialog(await readGameJson('item.json'), await texKeys());
    if (d) await commitGloves(d.r, d.bake);
}

// 存檔時重讀 item.json、重掃 textures/ 再檢查一次；沒標後手就不動現有的 handB
async function commitGloves(r, bake)
{
    const A = S.assets, F = gloveLayer('F'), B = gloveLayer('B');
    let items = await readGameJson('item.json');
    const keys = await texKeys();
    gloveCheck(r, items, keys);
    if (r.err) return showWarn(`沒有存檔：\n${r.err}`);
    const pjson = await readParts(), note = dollNote(pjson, [S.doll.sex]);
    if ((r.ask || note.length) && !confirm(`請確認：\n${[r.ask && `會覆蓋 ${r.ask}`, ...note].filter(Boolean).join('\n')}\n要繼續嗎？`)) return;
    const rows = gloveRows(r.name), fresh = rows.map(([n]) => n).filter(n => !keys.has(n));
    for (const [n, M] of rows) await FS.writeFile(await mkDir(A.tex, keys.get(n) ?? 'equips'), `${n}.png`, await PX.toPng(splitPng(M, bake)));
    const it = r.id ? items[r.id] : null, e = it ? it.equip ??= {} : {};
    delete e.back;
    Object.assign(e, gloveRefs(F, r.name));
    if (B) e.handB = gloveRefs(B, gloveName(r.name, 'B'));
    writeEquip(e, F);
    pivotShift(e, pjson, 'wristF', S.doll.sex);
    if (it)
    {
        it.icon = r.name;
        dropOf(it).sprite = r.name;
        dropScale(it);
    }
    else items = insertAfter(items, Object.keys(items).filter(id => items[id].cat === 'CAT_GLOVES').at(-1), r.newId, {cat: 'CAT_GLOVES', icon: r.name, lab: r.lab, equip: {...e, hideHand: true}, drop: {sprite: r.name, scale: e.scale}});
    F.gloveId = r.id || r.newId;
    await FS.writeFile(A.json, 'item.json', new Blob([JSON.stringify(items, null, 2)]));
    SH.notifySaved('item.json');
    refreshAll();
    (fresh.length ? showWarn : status)(`已存 item.json：${F.gloveId}${fresh.length ? `；新圖 ${fresh.join('、')} 要按上方「更新圖片清單」遊戲才載得到` : ''}`);
}

// 存讀 item 對話框的手套列（護具＋手拆出來的）：r.F／r.B 是前手／後手零件
const gloveItemPngs = (r, name) => [...(r.F ? glovePngs(r.F.C, name, 'F') : []), ...(r.B ? glovePngs(r.B.C, gloveName(name, 'B'), 'B') : [])];

// 同 commitGloves 的寫法，但照護具列的三個勾：更新圖＝PNG＋sprite／back／handB／drop.sprite、更新設定＝前手的擺放（男身體的 wristF）＋drop.scale、更新ICON＝icon；
// 沒有後手不動現有的 handB；回傳新的 items
async function commitGloveRow(r, items, keys, put, bake, pjson)
{
    const F = r.F.C, it = r.id ? items[r.id] : null, e = it ? it.equip ??= {} : {};
    if (r.png)
        for (const [n, M] of gloveItemPngs(r, r.name)) await put(keys.get(n) ?? 'equips', n, splitPng(M, bake));
    if (r.png || !it)
    {
        delete e.back;
        Object.assign(e, gloveRefs(F, r.name));
        if (r.B) e.handB = gloveRefs(r.B.C, gloveName(r.name, 'B'));
    }
    if (r.place || !it)
    {
        writeEquip(e, F);
        pivotShift(e, pjson, 'wristF', 'm');
    }
    F.gloveId = r.id || r.newId;
    if (!it) e.hideHand = true;
    if (!it) return insertAfter(items, Object.keys(items).filter(id => items[id].cat === 'CAT_GLOVES').at(-1), r.newId,
                                {cat: 'CAT_GLOVES', icon: r.name, lab: r.lab, equip: e, drop: {sprite: r.name, scale: e.scale}});
    if (r.icon) it.icon = r.name;
    if (r.png) dropOf(it).sprite = r.name;
    if (r.place) dropScale(it);
    return items;
}

// 照存過的 id（沒有就 equip.sprite＝前手圖層名）找手套，兩層（含前後片）都套同一組擺放；圖不動
async function loadGloves()
{
    const F = gloveLayer('F'), B = gloveLayer('B'), items = await readGameJson('item.json');
    const id = F.gloveId && items[F.gloveId]?.equip ? F.gloveId : Object.keys(items).find(k => items[k].cat === 'CAT_GLOVES' && splitBase(items[k].equip?.sprite) === F.name);
    if (!id) return showWarn(`${F.name} 在 item.json 找不到手套`);
    const Ms = [F, B].filter(Boolean).flatMap(linked), undo = {group: Ms.map(M => hist.snap(M, true))};
    const pjson = await readParts(), eq = equipFor(items[id].equip, S.doll.sex, items[id].sex);
    for (const [L, w] of [[F, 'F'], [B, 'B']].filter(([L]) => L))
    {
        const e = pivotShift({...eq}, pjson, gloveWrist(w), S.doll.sex, -1);
        for (const M of linked(L)) Object.assign(M, {scale: e.scale ?? M.scale, x: e.x ?? 0, y: e.y ?? 0, a: e.a ?? 0, ox: e.ox ?? 0.5, oy: e.oy ?? 1});
    }
    F.gloveId = id;
    hist.push(undo);
    refreshAll();
    status(`載入 ${F.name} ← ${id}`);
}

// ---------- 部位 pool（part.json） ----------
// 圖層右鍵標成 pool 的部位（L.pool＝kind）；「存到 pool…」每個標了的層一列，預設勾 👁 顯示中的：
// PNG 寫 textures/roles/parts/<id>.png、擺放（scale/x/y，a/ox/oy 不是預設才寫）寫成 part.json 的條目，條目其他 key 保留；
// 能有女版的（衣服／鞋子／前後手，服飾自動零件或手動層，femAble()）：自動零件一定存男版（女模式先照男版重擺，存完復原）、
// 手動層有女版存男版那組；有女版另寫 f、沒有刪 f。其他層（身體、頭、頭髮）只有一組，照目前人偶存成基準、f 不動。
// 帽子拆了前後片：寫 <id>-front.png／<id>-back.png（挖除只有 -front），sprite 指前片、back 指後片，同道具的 setSplit()，但部位沒有 icon／drop，不寫完整原圖
// 存過的 id 記在 L.poolId，下次預設用它
// 前後片一組只有一個 pool：標記記在 poolHome()（原圖，原圖刪掉時 poolHeir() 交給前片），徽章掛前後片、右鍵改整組

const POOL_KIND = {body: '身體', shoes: '鞋子', cloth: '衣服', head: '頭', hair: '頭髮', hat: '帽子', handF: '前手', handB: '後手'};
const POOL_BADGE = {body: '身', shoes: '鞋', cloth: '衣', head: '頭', hair: '髮', hat: '帽', handF: '前手', handB: '後手'};
const POOL_DIR = 'roles/parts';
const SPLIT_POOL = ['hat', 'hair', 'handF', 'handB'];
const poolSplit = (L) => SPLIT_POOL.includes(L.pool) ? splitNew(L) : null;
const poolHome = (L) => {const g = splitNew(L), Ms = g ? [g.O, g.F, g.B].filter(Boolean) : [L]; return Ms.find(M => M.pool) ?? Ms[0];};
const femHome = (L) => {const H = poolHome(L); return H.pool ? H : L;};
const poolHeir = (L) => {const g = (L.pool && poolHome(L) === L || L.glove || L.tag) && splitNew(L); return g ? [g.F, g.B].find(M => M && M !== L) ?? null : null;};

function poolBadge(L)
{
    const {pool, poolId} = poolHome(L), g = splitNew(L);
    if (!pool || L === g?.O) return null;
    return Object.assign(el('span', 'tag pool'), {textContent: POOL_BADGE[pool] + (pool in DOLL_HAND ? '' : L === g?.F ? '前' : L === g?.B ? '後' : ''),
        title: `pool：${POOL_KIND[pool]}${poolId ? `（存過 ${poolId}）` : ''}（右鍵改）`});
}

function poolThumb(L, g = poolSplit(L))
{
    if (!g) return L.canvas;
    const Ms = [g.B, g.F].filter(Boolean), c = PX.newCanvas(Ms[0].canvas.width, Ms[0].canvas.height);
    for (const M of Ms) c.getContext('2d').drawImage(M.canvas, 0, 0);
    return c;
}

// 這一列要寫的 [圖檔名, 圖層]
const poolPngs = (L, id) => {const g = poolSplit(L); return g ? [[`${id}-front`, g.F], ...(g.cut ? [] : [[`${id}-back`, g.B]])] : [[id, L]];};
const poolP = (L) => L.pool ? autoP(L) : null;
const poolSexed = (L) => AUTO_SEXED.includes(poolP(L)?.kind);
// 基準照哪個性別的身體換算：限定性別的照那個、服飾跟有女版的手動層一定是男版（女版在 f）、其他照目前人偶
const poolSex = (L, only) => only ?? (poolSexed(L) || L.alt && femAble(L) ? 'm' : S.doll.sex);
// 手動層某個性別的數字（沒有女版就是唯一那組）
const altNums = (L, sex) => {const o = L.alt?.sex === sex ? L.alt : L; return {scale: round(o.scale, 10000), x: round(o.x), y: round(o.y)};};

// 標了 pool 的自動零件照組做成 m（拆完改過、不能再調的組略過，當一般圖層）
const poolGroups = () => groupsOf(S.layers.filter(L => AUTO_POOL.includes(poolP(L)?.kind)));

function setPool(L, kind)
{
    const H = poolHome(L);
    // 人偶標記靠 poolId 對條目，還標著就留著
    const clearId = (M) => {if (!M.tag) delete M.poolId;};
    for (const M of linked(L)) if (M !== H) {delete M.pool; clearId(M);}
    if (kind) H.pool = kind;
    else {delete H.pool; clearId(H);}
    refreshAll();
}

const readParts = async () => await FS.tryFile(S.assets.json, 'part.json') ? readGameJson('part.json') : {};
const partUsers = (roles, id) => Object.keys(roles).filter(rid => Object.keys(POOL_KIND).some(k => roles[rid][k] === id));

// 填 r.err（擋存檔）、r.warn（提示）、r.ask（覆蓋，存檔時 confirm）；回傳要處理的列
function poolCheck(rows, parts, roles, keys)
{
    const act = rows.filter(r => r.on);
    for (const r of rows) Object.assign(r, {err: '', warn: '', ask: '', dropF: false, only: null});
    for (const r of act)
    {
        const err = (s) => {r.err ||= s;};
        const old = parts[r.id], users = partUsers(roles, r.id), also = users.length ? `（${users.join('、')} 在用）` : '';
        r.only = old?.sex ?? null;
        if (handPinned(r.L)) err('鎖住的人偶手是唯讀參考，先拿掉人偶標記再存');
        if (!SPLIT_POOL.includes(r.L.pool) && splitNew(r.L)) err('拆了前後片只能存成帽子、頭髮或手，要先撤掉前後片');
        if (!r.id) err('要填 id');
        else if (/[\\/:*?"<>|]/.test(r.id)) err('id 不能有 \\ / : * ? " < > |');
        if (act.filter(o => o.id === r.id).length > 1) err('跟別列 id 重複');
        if (old && old.kind !== r.L.pool) err(`part.json 的 ${r.id} 是 ${POOL_KIND[old.kind] ?? old.kind}`);
        // 條目限定性別（part.sex）：遊戲不套 f，忽略零件的女版，照那個性別的數字寫基準、有 f 就清掉
        r.dropF = !!old?.f && (!!r.only || femAble(r.L) && !hasFem(r.L));
        r.warn = r.only ? [onlyNote(r), r.dropF && '會移除女版'].filter(Boolean).join('；') : r.dropF ? '會移除女版（零件沒有女版）' : '';
        const g = poolSplit(r.L), bad = g && splitMismatch(g);
        if (bad) err(bad);
        const names = g && !bad ? poolPngs(r.L, r.id).map(([n]) => n) : [r.id];
        const other = names.find(n => keys.has(n) && keys.get(n) !== POOL_DIR), mine = names.filter(n => keys.get(n) === POOL_DIR);
        if (other) err(`textures/${join(keys.get(other), other)}.png 已經有了，換個 id`);
        else if (old) r.ask = `${r.id}（PNG＋擺放）${also}`;
        else if (mine.length) r.ask = mine.map(n => `${POOL_DIR}/${n}.png`).join('、');
    }
    return act;
}

function poolDialog(parts, roles, keys)
{
    const dlg = $('dlgPool');
    // 帽子拆了前後片時原圖是隱藏的，看前後片顯示了沒
    const rows = S.layers.filter(L => L.pool && poolHome(L) === L).reverse().map(L => ({L, on: !handPinned(L) && linked(L).some(M => M.visible), id: L.poolId ?? L.name}));
    $('dpTitle').textContent = '存到 pool（part.json）';
    const refresh = () => {
        const act = poolCheck(rows, parts, roles, keys);
        for (const r of rows)
        {
            r.inp.disabled = !r.on;
            r.msg.className = r.err ? 'err' : 'warn';
            r.msg.textContent = !r.on ? '' : r.err || [r.warn, r.ask && `會覆蓋 ${r.ask}`].filter(Boolean).join('；');
        }
        $('dpOk').disabled = !act.length || act.some(r => r.err);
    };
    $('dpRows').replaceChildren(...rows.map(r => {
        const row = el('div', 'irow'), body = el('div', 'body'), line = el('div', 'line');
        const thumb = el('canvas');
        thumb.width = thumb.height = 48;
        fitDraw(thumb, poolThumb(r.L), true);
        const on = Object.assign(el('input'), {type: 'checkbox', checked: r.on, onchange: () => {r.on = on.checked; refresh();}});
        const onL = el('label');
        onL.append(on, ` ${POOL_KIND[r.L.pool]}　${r.L.name}`);
        r.inp = Object.assign(el('input'), {value: r.id, oninput: () => {r.id = r.inp.value.trim(); refresh();}});
        const idL = el('label');
        idL.append('id ', r.inp);
        r.msg = el('div');
        line.append(onL, idL);
        body.append(line, r.msg);
        row.append(thumb, body);
        return row;
    }));
    const fade = rows.some(r => r.L.opacity < 1);
    $('dpBakeRow').hidden = !fade;
    $('dpBake').checked = true;
    refresh();
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise(res => dlg.addEventListener('close', () => {
        res(dlg.returnValue === 'ok' ? {rows, bake: fade && $('dpBake').checked} : null);
    }, {once: true}));
}

async function savePool()
{
    if (!S.assets || !S.layers.some(L => L.pool)) return;
    const backs = poolGroups().map(autoMale).filter(Boolean);
    try
    {
        const d = await poolDialog(await readParts(), await readGameJson('role.json'), await texKeys());
        if (d) await commitPool(d.rows, d.bake);
    }
    finally
    {
        for (const back of backs) back();
        if (backs.length) refreshAll();
    }
}

// 存檔時重讀 part.json、role.json、重掃 textures/ 再檢查一次；新條目接在同 kind 的最後一筆後面
async function commitPool(rows, bake)
{
    const A = S.assets;
    let parts = await readParts();
    const keys = await texKeys(), act = poolCheck(rows, parts, await readGameJson('role.json'), keys);
    const bad = act.filter(r => r.err);
    if (bad.length) return showWarn(`沒有存檔：\n${bad.map(r => `${r.L.name}：${r.err}`).join('\n')}`);
    const shifted = act.filter(r => PART_NODE[r.L.pool] !== null);
    const fem = (r) => femAble(r.L) && hasFem(r.L) && !r.only;
    const note = dollNote(parts, shifted.flatMap(r => [poolSex(r.L, r.only), ...(fem(r) ? ['f'] : [])]));
    const ask = [...act.filter(r => r.ask || r.dropF || r.only).map(r => `${r.L.name}：${[r.ask && `會覆蓋 ${r.ask}`, onlyNote(r),
        r.dropF && (r.only ? '會移除女版' : '會移除女版（零件沒有女版）')].filter(Boolean).join('；')}`), ...note];
    if (ask.length && !confirm(`請確認：\n${ask.join('\n')}\n要繼續嗎？`)) return;
    const fresh = [];
    for (const r of act)
    {
        const {L, id} = r, sexed = poolSexed(L), g = poolSplit(L);
        for (const [n, M] of poolPngs(L, id))
        {
            if (!keys.has(n)) fresh.push(n);
            await FS.writeFile(await mkDir(A.tex, POOL_DIR), `${n}.png`, await PX.toPng(splitPng(M, bake)));
        }
        const e = {...parts[id] ?? {kind: L.pool}, sprite: g ? `${id}-front` : id};
        if (g && !g.cut) e.back = `${id}-back`;
        else delete e.back;
        writeEquip(e, L);
        if (!sexed && L.alt && femAble(L)) Object.assign(e, altNums(L, r.only ?? 'm'));
        if (r.only === 'f' && sexed) Object.assign(e, femaleOf(poolP(L), L));
        pivotShift(e, parts, PART_NODE[L.pool], poolSex(L, r.only));
        if (femAble(L) || r.only)
        {
            delete e.f;
            if (fem(r)) e.f = pivotShift(sexed ? femaleOf(poolP(L), L) : altNums(L, 'f'), parts, PART_NODE[L.pool], 'f', 1, false);
        }
        if (parts[id]) parts[id] = e;
        else parts = insertAfter(parts, Object.keys(parts).filter(k => parts[k].kind === L.pool).at(-1), id, e);
        L.poolId = id;
    }
    await FS.writeFile(A.json, 'part.json', new Blob([JSON.stringify(parts, null, 2)]));
    SH.notifySaved('part.json');
    await dollLoad();
    refreshAll();
    (fresh.length ? showWarn : status)(`已存 part.json：${act.map(r => r.id).join('、')}${fresh.length ? `；新圖 ${fresh.join('、')} 要按上方「更新圖片清單」遊戲才載得到` : ''}`);
}

// 標了 pool 的層照 id（存過的 poolId，不然圖層名）找條目，載入基準：
// 自動零件（頭像、服飾）照 PNG 反推存檔%（同載入 item 的 loadPlace，寫回全域預設），其他層直接套 scale/x/y/a/ox/oy；
// 能有女版的（femAble()）照 f 設定有沒有女版（限定性別的不改）：服飾基準進男版、f 進女版那組，手動層男版／女版一組在圖層、一組在 L.alt，
// 各自照男／女身體的 rig 換回畫布座標，照目前性別擺；沒有 f＝沒有女版（服飾女版數字不動）。整次一筆全域 undo，都沒對到不記
async function loadPool()
{
    if (!S.assets) return;
    const parts = await readParts(), pool = S.layers.filter(L => L.pool && !handPinned(L)), ms = poolGroups();
    const undo = {group: [hist.snapList(S), ...pool.flatMap(L => linked(L)).map(L => hist.snap(L, true))]};
    const hit = [], miss = [], warn = [], mine = new Set(ms.flatMap(m => m.parts.map(p => p.C)));
    const entry = (L) => {
        const id = L.poolId ?? L.name, e = parts[id];
        if (!e) {miss.push(L.name); return null;}
        hit.push(`${L.name} ← ${id}`);
        L.poolId = id;
        return e;
    };
    const flat = (e, sex) => pivotShift({...e}, parts, PART_NODE[e.kind], sex, -1);
    // 男女兩組：[基準, 女版]，沒有 f 的女版＝基準換到女身體
    const both = (e0) => [flat(e0, 'm'), flat(e0.sex ? e0 : {...e0, ...e0.f}, 'f')];
    for (const L of pool.filter(L => !mine.has(L)))
    {
        const e0 = entry(L);
        if (!e0) continue;
        const fem = femAble(L) && (e0.sex ? !!L.alt : !!e0.f), [eb, ef] = both(e0);
        const e = !fem ? flat(e0, S.doll.sex) : S.doll.sex === 'f' ? ef : eb, o = S.doll.sex === 'f' ? eb : ef;
        for (const M of poolSplit(L) ? linked(L) : [L]) Object.assign(M, {scale: e.scale ?? L.scale, x: e.x ?? 0, y: e.y ?? 0, a: e.a ?? 0, ox: e.ox ?? 0.5, oy: e.oy ?? 1});
        if (fem) L.alt = {sex: otherSex(S.doll.sex), scale: o.scale ?? L.scale, x: o.x ?? 0, y: o.y ?? 0};
        else if (femAble(L)) delete L.alt;
    }
    for (const m of ms)
    {
        const rows = [], sexed = [], fems = [];
        for (const part of m.parts.filter(p => p.C.pool))
        {
            const e0 = entry(part.C), cur = autoRow(part);
            if (!e0) continue;
            const pick = (e) => ({scale: e.scale ?? cur.scale, x: e.x ?? 0, y: e.y ?? 0});
            if (!AUTO_SEXED.includes(part.P.kind) || autoUse(part.C) === 'f')
            {
                rows.push([part, {...cur, ...pick(flat(autoUse(part.C) === 'f' && !e0.sex ? {...e0, ...e0.f} : e0, S.doll.sex))}, e0.sprite]);
                continue;
            }
            const fem = e0.sex ? !!part.C.alt : !!e0.f, [base, female] = both(e0).map(pick);
            fems.push([part, fem && sexAlt(base, female)]);
            sexed.push([part.P, base, fem && female]);
            rows.push([part, {...cur, ...(autoFemale(part.P) ? female : base)}, e0.sprite]);
        }
        femFlags(m, fems);
        if (rows.length) await loadPlace(m, rows, warn);
        sexedSet(sexed);
    }
    if (hit.length) hist.push(undo);
    refreshAll();
    ((miss.length || warn.length) ? showWarn : status)([hit.length && `載入 ${hit.join('、')}`, miss.length && `${miss.join('、')} 在 part.json 找不到`, warn.length && `注意：${warn.join('、')}`].filter(Boolean).join('；'));
}

// ---------- 批次存武器 ----------
// 檔案樹多選 PNG 右鍵：不建圖層，每張照自動武器的步驟算、套全域預設的 scale/x/y/a/ox/oy，一次存進 item.json
// 每列只選 item（對不到預設不處理）；更新圖／ICON 整批一組、檔名固定是原圖名，更新設定每列各自勾（對到 item 的列才有）

const batchP = () => autoParts('weapon')[0];
const BT_W = 48;

// 假圖層：給 itemCheck／commitItems 跟自動零件一樣的欄位（src、ops、canvas、擺放、auto）
function batchPart(src, name, cls)
{
    const C = {name, src, ops: [], canvas: src, x: 0, y: 0, a: 0, ox: 0.5, oy: 1, scale: LAYER_SCALE, opacity: 1, auto: {key: batchP().key}};
    const {T, plan} = autoPlan(C, 'weapon');
    if (!plan.length) return null;
    const part = {...plan[0], C, T};
    autoScale(T, part, S.auto.weapon[cls].pct);
    autoPlace(part, S.auto.weapon[cls]);
    return part;
}

const clsOpts = (sel) => sel.replaceChildren(...WCLS.map(([value, lab]) => Object.assign(el('option'), {value, textContent: `${lab} ${value}`})));

// 成品照實際像素畫（太大才等比縮小），icon 縮進框裡
function fitDraw(cv, c, up = false)
{
    const g = cv.getContext('2d'), s = Math.min(up ? Infinity : 1, cv.width / c.width, cv.height / c.height);
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(c, (cv.width - c.width * s) / 2, (cv.height - c.height * s) / 2, c.width * s, c.height * s);
}

function batchDialog(rows, items, keys)
{
    const dlg = $('dlgBatch'), G = {png: true, icon: true}, top = $('bt-place');
    // 新增強制三個都做；更新設定每列各自勾（上面那個是全選，有勾有不勾就半勾）；沒勾更新圖時檔名＝原本的 sprite（只重產 icon）
    const apply = (r) => {
        r.on = !!r.part && r.sel !== '-';
        r.id = r.on && r.sel || null;
        r.png = !r.id || G.png;
        r.place = !r.id || r.upd;
        r.icon = !r.id || G.icon;
        r.name = r.png ? r.file : splitBase(items[r.id].equip?.sprite) ?? r.file;
    };
    const refresh = () => {
        rows.forEach(apply);
        const act = itemCheck(rows, items, keys), ids = rows.filter(r => r.id), n = ids.filter(r => r.upd).length;
        Object.assign(top, {disabled: !ids.length, checked: !ids.length || n === ids.length, indeterminate: n > 0 && n < ids.length});
        for (const r of rows)
        {
            const e = r.el;
            e.row.classList.toggle('off', !r.on);
            e.updL.hidden = !r.id;
            e.upd.checked = r.upd;
            e.nw.hidden = !r.on || !!r.id;
            e.ic.classList.toggle('dim', !r.icon);
            e.msg.className = r.err || !r.part ? 'err' : 'warn';
            e.msg.textContent = !r.part ? '清除透明之後找不到武器' : !r.on ? '' : r.err || [r.warn, r.ask && `會覆蓋 ${r.ask}`].filter(Boolean).join('；');
        }
        $('btOk').disabled = !act.length || act.some(r => r.err);
    };
    const place = (r, scale) => {
        const w = S.auto.weapon[r.cls];
        if (scale)
        {
            autoScale(r.part.T, r.part, w.pct);
            fitDraw(r.el.pic, r.part.C.canvas);
        }
        autoPlace(r.part, w);
    };
    const opts = [['-', '不處理'], ['', '＋新增'],
                  ...Object.keys(items).filter(id => items[id].cat === ITEM_CAT[batchP().key])
                      .map(id => [id, `${id} ${items[id].lab ?? ''}（${items[id].equip?.sprite ?? '沒有 sprite'}）`])];
    $('btRows').replaceChildren(...rows.map(r => {
        const row = el('div', 'irow'), body = el('div', 'body');
        const pic = Object.assign(el('canvas', 'tall'), {width: BT_W, height: BT_W * 2});
        const ic = Object.assign(el('canvas'), {width: BT_W, height: BT_W});
        const sel = el('select'), cls = el('select');
        sel.append(...opts.map(([value, textContent]) => Object.assign(el('option'), {value, textContent})));
        sel.value = r.sel;
        sel.disabled = !r.part;
        clsOpts(cls);
        cls.value = r.cls;
        cls.disabled = !r.part;
        const box = (lab, type) => {
            const i = Object.assign(el('input'), type && {type}), l = el('label');
            l.append(...(type ? [i, ` ${lab}`] : [`${lab} `, i]));
            return [l, i];
        };
        const [updL, upd] = box('更新設定', 'checkbox');
        const [idL, id] = box('id'), [labL, lab] = box('lab');
        const head = el('div', 'line'), nw = el('div', 'line'), msg = el('div');
        head.append(Object.assign(el('span'), {textContent: r.tag}), cls, sel, updL);
        nw.append(idL, labL);
        body.append(head, nw, msg);
        row.append(pic, ic, body);
        r.el = {row, pic, ic, upd, updL, nw, msg};
        if (r.part)
        {
            fitDraw(pic, r.part.C.canvas);
            const c = iconOf(iconSrc(r.part.C), ICON_AUTO);
            if (c) fitDraw(ic, c, true);
        }
        cls.onchange = () => {r.cls = cls.value; place(r, true); refresh();};
        sel.onchange = () => {r.sel = sel.value; refresh();};
        upd.onchange = () => {r.upd = upd.checked; refresh();};
        id.oninput = () => {r.newId = id.value.trim(); refresh();};
        lab.oninput = () => {r.lab = lab.value.trim(); refresh();};
        return row;
    }));
    for (const f of ['png', 'icon'])
    {
        $(`bt-${f}`).checked = G[f];
        $(`bt-${f}`).onchange = () => {G[f] = $(`bt-${f}`).checked; refresh();};
    }
    top.onchange = () => {for (const r of rows) r.upd = top.checked; refresh();};
    // 數字跟自動面板共用全域預設，上面的分類選要改哪一組（預設第一列的分類），只重算同分類的列；
    // 存檔% 變了才重算成品（icon 用縮小前的圖，不用重算）
    let ecls = rows.find(r => r.part)?.cls ?? 'default';
    const nums = () => {for (const f of AUTO_F.weapon) $(`bt-${f}`).value = S.auto.weapon[ecls][f];};
    clsOpts($('bt-cls'));
    $('bt-cls').value = ecls;
    $('bt-cls').onchange = () => {ecls = $('bt-cls').value; nums();};
    nums();
    for (const f of AUTO_F.weapon)
    {
        const inp = $(`bt-${f}`);
        inp.onchange = () => {
            const v = +inp.value, old = S.auto.weapon[ecls][f];
            if (!Number.isFinite(v) || AUTO_POS.includes(f) && !(v > 0) || v === old) return void (inp.value = old);
            autoSet({...S.auto, weapon: {...S.auto.weapon, [ecls]: {...S.auto.weapon[ecls], [f]: v}}});
            for (const r of rows.filter(r => r.part && r.cls === ecls)) place(r, f === 'pct');
            refresh();
        };
    }
    $('btTitle').textContent = `批次存武器到 item.json（${rows.length} 張）`;
    refresh();
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise(res => dlg.addEventListener('close', () => res(dlg.returnValue === 'ok'), {once: true}));
}

// fs：檔案樹列的 file（{fh, path}）
async function saveBatch(fs)
{
    if (!S.assets) return showWarn('先在上方選擇專案資料夾（要有 public/assets/json/item.json）');
    const files = fs.filter(x => /\.png$/i.test(x.fh.name))
        .sort((a, b) => join(a.path, a.fh.name).localeCompare(join(b.path, b.fh.name)));
    if (!files.length) return status('沒有選到 PNG');
    const items = await readGameJson('item.json'), rows = [];
    for (const x of files)
    {
        const file = x.fh.name.replace(/\.png$/i, '');
        const cls = wclsOf(file), part = batchPart(PX.fromImage(await createImageBitmap(await x.fh.getFile())), file, cls);
        rows.push({P: batchP(), tag: join(x.path, x.fh.name), file, cls, part, sel: part && itemMatch(items, batchP(), file) || '-', upd: true, newId: '', lab: ''});
    }
    if (await batchDialog(rows, items, await texKeys())) await commitItems(rows, false, true);
}

// ---------- 專案 ----------
// 只記原圖路徑（相對工作資料夾）＋步驟清單，開啟時從原圖重播；undo 紀錄不存
// 圖層的 proj 只在開專案時設定，存專案只是把 💾 打勾的圖層寫出去，不改歸屬

function projectData(layers)
{
    return {
        version: 1,
        settings: {showOrigin: $('showOrigin').checked, trimT: trimT(), auto: pickKeys(S.auto, AUTO_UI), doll: {...S.doll}},
        active: layers.indexOf(S.active),
        layers: layers.map(L => ({
            name: L.name, src: L.srcPath, srcW: L.src.width, srcH: L.src.height, path: L.path ?? '',
            ops: L.ops, x: L.x, y: L.y, a: L.a, ox: L.ox, oy: L.oy, scale: L.scale, visible: L.visible, opacity: L.opacity, locked: L.locked,
            ...(L.auto && {auto: L.auto}), ...(L.autoSrc && {autoSrc: L.autoSrc}), ...(L.splitSrc && {splitSrc: L.splitSrc}), ...(L.tag && {tag: L.tag}),
            ...(L.pool && {pool: L.pool}), ...(L.poolId && {poolId: L.poolId}), ...(L.glove && {glove: L.glove}), ...(L.gloveId && {gloveId: L.gloveId}), ...(L.alt && {alt: L.alt}),
        })),
    };
}

const projectSig = () => JSON.stringify(projectData(S.layers));
const isUnsaved = () => S.projSig ? projectSig() !== S.projSig : S.layers.length > 0;
const projKey = (path, name) => join(path, name).toLowerCase();
const projects = () => [...new Set(S.layers.map(L => L.proj).filter(Boolean))];
const projLayers = (key) => S.layers.filter(L => L.proj && projKey(L.proj.path, L.proj.name) === key);

function updateTitle()
{
    const name = projects().map(p => p.name).join(' + ') || '（未命名）', mark = isUnsaved() ? ' *' : '';
    $('projName').textContent = name + mark;
    SH.setDirty(!!mark);
    document.title = `${name}${mark} — 紙娃娃編輯器`;
}

function applySettings(s)
{
    $('showOrigin').checked = s.showOrigin ?? true;
    if (s.trimT) $('trimT').value = s.trimT;
    if (s.doll) Object.assign(S.doll, {head: true, hand: true, ...s.doll});
    // 舊專案的 auto 有整包數字：只拿介面狀態，數字以 settings.json 為準
    autoSet({...S.auto, ...Object.fromEntries(AUTO_UI.filter(k => k in (s.auto ?? {})).map(k => [k, s.auto[k]]))});
}

// 舊專案的女版只有 auto.fem 旗標、另一組數字在全域：補成 alt。加入專案時專案的性別跟目前不同，沒女版的基準換到目前的身體（有女版的 altSync 會對調）
function projSexFix(layers, sex)
{
    for (const L of layers)
    {
        if (!L.auto?.fem) continue;
        const {fem, ...rest} = L.auto, key = L.auto.key;
        L.auto = rest;
        L.alt ??= {sex: otherSex(sex), ...pickKeys(sex === 'f' ? S.auto[key] : S.auto.f[key], ALT_F)};
    }
    if (sex === S.doll.sex) return;
    for (const L of layers) if (femAuto(L) && !L.alt) baseMove(L, sex, S.doll.sex);
}

async function saveProject()
{
    if (!needRoot()) return;
    const layers = S.layers.filter(L => L.save);
    if (!layers.length) return showWarn('沒有 💾 打勾的圖層');
    const loose = layers.filter(L => !L.srcPath);
    if (loose.length) return showWarn(`這些圖層是拖進來的，沒有原圖路徑，先「存檔…」存進工作資料夾：\n${loose.map(L => L.name).join('\n')}`);
    cancelMode();
    const ps = projects(), p = ps.length === 1 ? ps[0] : null;
    const differs = (path, name) => {
        const own = projLayers(projKey(path, name));
        return own.length !== layers.length || own.some(L => !L.save) ? '\n（💾 打勾的圖層跟原專案的圖層不同）' : '';
    };
    const target = await saveDialog(`存專案（${layers.length} 個圖層）`, p?.dir ?? S.root, p?.path ?? '', p?.name ?? 'project', PROJ_EXT, null, differs);
    if (!target) return;
    await FS.writeFile(target.dir, target.name + PROJ_EXT, new Blob([JSON.stringify(projectData(layers), null, 2) + '\n']));
    S.projSig = projectSig();
    updateTitle();
    status(`已存專案 ${join(target.path, target.name + PROJ_EXT)}`);
}

function askOpen(name)
{
    const dlg = $('dlgOpen');
    $('dlgOpenTitle').textContent = `開啟專案 ${name}`;
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise(res => dlg.addEventListener('close', () => res(dlg.returnValue), {once: true}));
}

async function openProject(fh, dir, path)
{
    const name = fh.name.slice(0, -PROJ_EXT.length);
    const how = S.layers.length ? await askOpen(join(path, fh.name)) : 'replace';
    if (how !== 'add' && how !== 'replace') return;
    const add = how === 'add';
    if (add && projLayers(projKey(path, name)).length) return showWarn(`${name} 已經開著了`);
    if (!add && isUnsaved() && !confirm('目前有沒存的修改，要放棄嗎？')) return;
    const data = await readJson(await fh.getFile());
    if (!data?.layers) return;
    cancelMode();
    const wasClean = !isUnsaved(), proj = {dir, path, name};
    // 舊專案：世界座標是像素、全域 settings.scale 換算成遊戲單位；每層填當時的 scale，位置大小不變
    const s0 = data.settings?.scale ?? LAYER_SCALE;
    const layers = [], warns = [];
    for (const d of data.layers)
    {
        let src, srcDir;
        try
        {
            const r = await FS.resolveFile(S.root, d.src);
            srcDir = r.dir;
            src = PX.fromImage(await createImageBitmap(await r.file.getFile()));
        }
        catch {warns.push(`${d.name}：找不到原圖 ${d.src}，略過這層`); continue;}
        if (src.width !== d.srcW || src.height !== d.srcH)
            warns.push(`${d.name}：原圖尺寸變了（${d.srcW}×${d.srcH} → ${src.width}×${src.height}），結果可能不對`);
        const saveDir = await FS.resolveDir(S.root, d.path).catch(() => srcDir);
        const k = d.scale === undefined ? s0 : 1;
        layers.push({id: ++uid, name: d.name, dir: saveDir, path: d.path, srcPath: d.src, src, ops: d.ops,
                     canvas: PX.replay(src, d.ops), x: d.x * k, y: d.y * k, a: d.a, ox: d.ox, oy: d.oy, scale: d.scale ?? s0,
                     visible: d.visible, opacity: d.opacity, locked: d.locked, save: true, proj,
                     ...(d.auto && {auto: d.auto}), ...(d.autoSrc && {autoSrc: d.autoSrc}), ...(d.splitSrc && {splitSrc: d.splitSrc}),
                     ...(d.pool && {pool: d.pool}), ...(d.poolId && {poolId: d.poolId}), ...(d.glove && {glove: d.glove}), ...(d.gloveId && {gloveId: d.gloveId}), ...(d.alt && {alt: d.alt})});
        const had = add && S.layers.some(L => L.tag === d.tag) || layers.some(L => L.tag === d.tag);
        if (d.tag && had) warns.push(`${d.name}：人偶標記 ${dollBadge(d.tag)} 已經有別層了，拿掉這層的標記`);
        else if (d.tag) layers.at(-1).tag = d.tag;
    }
    const lossy = warns.length > 0, projSex = data.settings?.doll?.sex ?? S.doll.sex;
    if (add)
    {
        hist.push(hist.snapList(S));
        S.layers = [...S.layers, ...layers];
        S.active = layers[data.active] ?? layers.at(-1) ?? S.active;
    }
    else
    {
        hist.undos.length = hist.redos.length = 0;
        applySettings(data.settings ?? {});
        S.layers = layers;
        S.active = layers[data.active] ?? layers.at(-1) ?? null;
    }
    dollHomeFix(layers);
    projSexFix(layers, projSex);
    altSync();
    dollSync();
    S.projSig = (!add || wasClean) && !lossy ? projectSig() : null;
    refreshAll();
    if (!add) fitView();
    status(`${add ? '加入' : '開啟'}專案 ${join(path, fh.name)}`);
    if (warns.length) showWarn(warns.join('\n'));
}

// 合成圖的 scale 取最小的那層（像素最密），那層照原尺寸畫、不失真
function flatten(layers, bake)
{
    const k = Math.min(...layers.map(L => L.scale));
    const pts = layers.flatMap(corners);
    const xs = pts.map(p => p.x / k), ys = pts.map(p => p.y / k);
    const minX = Math.floor(Math.min(...xs)), minY = Math.floor(Math.min(...ys));
    const big = PX.newCanvas(Math.ceil(Math.max(...xs)) - minX, Math.ceil(Math.max(...ys)) - minY);
    const bg = big.getContext('2d');
    bg.imageSmoothingQuality = 'high';
    for (const L of layers)
    {
        bg.setTransform(1, 0, 0, 1, -minX, -minY);
        bg.translate(L.x / k, L.y / k);
        bg.rotate(L.a * RAD);
        bg.scale(L.scale / k, L.scale / k);
        bg.globalAlpha = bake ? L.opacity : 1;
        bg.drawImage(L.canvas, -L.ox * L.canvas.width, -L.oy * L.canvas.height);
    }
    return {big, minX: minX * k, minY: minY * k, k};
}


// ---------- 綁定 ----------

$('btnRefresh').onclick = () => {thumbs.clear(); buildTree($('tree'), treeOpt);};
$('btnSaveProj').onclick = () => saveProject().catch(e => showWarn(e.message));
$('btnClose').onclick = closeAll;
$('dollM').onclick = () => setDoll({sex: 'm'});
$('dollF').onclick = () => setDoll({sex: 'f'});
$('dollHead').onchange = () => setDoll({head: $('dollHead').checked});
$('dollHair').onchange = () => setDoll({hair: $('dollHair').checked});
$('dollHand').onchange = () => setDoll({hand: $('dollHand').checked});
$('btnDup').onclick = duplicateLayer;
$('btnPoseCopy').onclick = copyPose;
$('btnPosePaste').onclick = pastePose;
$('btnMergeDown').onclick = mergeDown;
$('btnMergeVisible').onclick = mergeVisible;
$('btnUndo').onclick = undo;
$('btnRedo').onclick = redo;
$('btnFit').onclick = fitView;
$('btnSave').onclick = () => saveLayer().catch(e => showWarn(e.message));
$('btnTrim').onclick = () => {
    const L = S.active;
    if (!L || L.locked) return showWarn('先選一個沒鎖定的圖層');
    cancelMode();
    if (!trimLayer(L)) status('四周沒有透明邊可以裁');
    refreshAll();
};

document.querySelectorAll('[data-mode]').forEach(b => {b.onclick = () => setMode(b.dataset.mode);});
document.querySelectorAll('.mode .ok').forEach(b => {b.onclick = applyMode;});
document.querySelectorAll('.mode .cancel').forEach(b => {b.onclick = cancelMode;});

const onProp = (id, fn) => {
    $(id).onchange = () => {
        const own = selected().filter(M => !pinned(M)), v = +$(id).value;
        if (!own.length || $(id).value === '' || !Number.isFinite(v)) return refreshProps();
        const G = [...new Set(own.flatMap(linked))];
        hist.push({group: G.map(M => hist.snap(M))});
        for (const M of G) fn(M, v);
        own.forEach(autoTouch);
        refreshAll();
    };
};
onProp('pX', (L, v) => {L.x = v;});
onProp('pY', (L, v) => {L.y = v;});
onProp('pS', (L, v) => {if (v > 0) L.scale = v;});
onProp('pA', (L, v) => {L.a = v;});
onProp('pOx', (L, v) => setOrigin(L, v, L.oy));
onProp('pOy', (L, v) => setOrigin(L, L.ox, v));
$('pOp').oninput = () => {
    if (!S.active || $('pOp').value === '') return;
    for (const M of new Set(selected().flatMap(linked))) M.opacity = $('pOp').value / 100;
    dirty();
};

const scaleInput = (id, fn) => {
    $(id).oninput = () => {
        const m = S.mode, v = +$(id).value;
        if (m.type !== 'scale' || !(v > 0)) return;
        for (const it of m.items)
        {
            fn(it, v);
            if (m.lock) it.sy = it.sx;
        }
        refreshModePanel();
        dirty();
    };
};
// 多選時每層都設成同一個值（原圖%／寬／高）
scaleInput('scPct', (it, v) => {it.sx = it.sy = v / 100 / it.k;});
scaleInput('scW', (it, v) => {it.sx = v / it.layer.canvas.width;});
scaleInput('scH', (it, v) => {it.sy = v / it.layer.canvas.height; if (S.mode.lock) it.sx = it.sy;});
$('scLock').onchange = () => {
    const m = S.mode;
    if (m.type !== 'scale') return;
    m.lock = $('scLock').checked;
    if (m.lock) for (const it of m.items) it.sy = it.sx;
    refreshModePanel();
    dirty();
};
const warpButton = (fn) => () => {
    const m = S.mode;
    if (m.type !== 'warp' || !warpCur(m)) return;
    fn(m, warpCur(m));
    refreshAll();
};
const warpRegrid = warpButton((m, f) => {
    warpRecord(m);
    Object.assign(f, {cols: wpN('wpCols'), rows: wpN('wpRows'), sel: new Set(), edited: false});
    f.pts = warpGridOf(f);
    m.changed = m.stale = true;
});
$('wpCols').onchange = warpRegrid;
$('wpRows').onchange = warpRegrid;
$('wpReset').onclick = warpRegrid;
$('wpDelete').onclick = warpButton(warpDeleteFrame);
$('layers').addEventListener('click', (e) => {if (e.target === e.currentTarget && !e.ctrlKey && !e.shiftKey && S.active) select(null);});
window.addEventListener('beforeunload', e => {if (['warp', 'pixel', 'split'].includes(S.mode.type) && S.mode.changed) e.preventDefault();});
// 拖滑桿的一整段只記一步
S.sp = spLoad();
$('sp-lum').oninput = () => {
    $('sp-lum-v').textContent = $('sp-lum').value;
    if (editSp()?.own) return spChange({c: {lum: +$('sp-lum').value}}, true);
    S.sp.lum = {...S.sp.lum, [S.sp.method]: +$('sp-lum').value};
    spChange({c: spCrit()}, true);
};
$('sp-lum').onchange = () => {
    spSet();
    S.mode.tRec = false;
};
spSet();
for (const k of ['down', 'right']) $(`sp-${k}`).onchange = () => {
    const v = $(`sp-${k}`).checked;
    spPut({[k]: v});
    spChange({[k]: v});
};
for (const [k, max] of [['close', 30], ['drop', 50], ['reach', 50]]) $(`sp-${k}`).onchange = () => {
    const v = Math.max(0, Math.min(max, Math.round(+$(`sp-${k}`).value) || 0));
    spPut({[k]: v});
    spChange({[k]: v});
};
document.querySelectorAll('[name=spMethod]').forEach(r => {r.onchange = () => {
    const m = S.mode, sp = editSp();
    if (m.type === 'auto' && !m.parts && sp)
    {
        const g = sp.own ? 'splitG' : 'split';
        autoSet({...S.auto, spm: {...S.auto.spm, [g]: {...S.auto.spm[g], [sp.cut ? 'cut' : 'split']: r.value}}});
    }
    if (r.value === 'hand') return spChange({method: 'hand', c: spCrit('hand')});
    spPut({method: r.value});
    spChange({method: r.value, c: spCrit(r.value)});
    spSet();
};});
document.querySelectorAll('[name=spHow]').forEach(r => {r.onchange = () => {
    const cut = r.value === 'cut';
    if (S.mode.method === 'hand') return spChange({cut});
    const p = spPreset(cut);
    Object.assign(S.sp, p);
    spSet();
    spChange({...p, c: spCrit()});
};});
for (const k of MAG_KEYS)
{
    $(`spMag-${k}`).onchange = (e) => {
        const n = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isFinite(n) && (k === 'contrast' ? n >= 0 : n > 0)) ST.set('mag', {...ST.get('mag'), [k]: n});
        e.target.value = ST.get('mag')[k];
    };
}

$('spHandClear').onclick = () => {
    const m = S.mode, sp = editSp();
    if (!sp?.poly) return;
    spCommit(m, spBefore(m));
    sp.poly = null;
    refreshModePanel();
    dirty();
};
for (const b of document.querySelectorAll('.spStep'))
{
    let t = null;
    const go = (ms) => {spStep(+b.dataset.d); t = setTimeout(() => go(60), ms);};
    b.onpointerdown = (e) => {if (e.button === 0 && t == null) go(400);};
    b.onpointerup = b.onpointerleave = b.onpointercancel = () => {
        if (t == null) return;
        clearTimeout(t);
        t = null;
        spSet();
        S.mode.tRec = false;
    };
}
cv.addEventListener('pointerleave', () => spSwatch());
$('spPaint').onchange = () => {$('spPaint').blur(); spPaintSet(spPaintOn()); refreshModePanel(); dirty();};
$('spSize').oninput = dirty;
$('spMarkClear').onclick = spMarkClear;
$('spRevoke').onclick = splitRevoke;
$('pxClear').onclick = pixelClear;
$('pxRgb').oninput = () => {$('colRgb').value = $('pxRgb').value; dirty();};
for (const id of ['pxPen', 'pxErase', 'pxSize']) $(id).oninput = dirty;
$('showOrigin').onchange = dirty;
document.querySelectorAll('[name=cropMode]').forEach(r => {r.onchange = dirty;});
document.querySelectorAll('[name=cropShape]').forEach(r => {r.onchange = () => {
    if (S.mode.type === 'crop') S.mode.rect = S.mode.poly = null;
    refreshModePanel();
    dirty();
};});

const sepRedo = () => {
    if (S.mode.type !== 'sep') return;
    sepCalc(S.mode);
    refreshModePanel();
    dirty();
};
const sepNum = (id, d) => {const s = $(id).value.trim(), n = Math.round(+s); return s !== '' && Number.isFinite(n) && n >= 0 ? n : d;};
$('sepMin').oninput = $('sepGap').oninput = () => {
    const s = ST.get('sep');
    ST.set('sep', {min: sepNum('sepMin', s.min), gap: sepNum('sepGap', s.gap)});
    sepRedo();
};
$('trimT').oninput = sepRedo;
const sepTableSet = (v) => {
    sepTable = v;
    if (S.mode.type !== 'sep') return;
    sepGrid(S.mode);
    refreshModePanel();
    dirty();
};
$('sepTable').oninput = () => sepTableSet($('sepTable').value);
$('sepTable').onkeydown = (e) => e.stopPropagation();
$('sepTableClear').onclick = () => {
    $('sepTable').value = '';
    sepTableSet('');
};

$('alT').oninput = () => {
    $('alV').textContent = $('alT').value;
    if (S.mode.type === 'alpha') {S.mode.t = +$('alT').value; updateAlpha();}
};

const colorChanged = () => {
    $('colTV').textContent = $('colT').value;
    $('pxRgb').value = $('colRgb').value;
    if (S.mode.type !== 'color') return;
    refreshModePanel();
    updateColor();
};
for (const id of ['colFill', 'colKey', 'colRgb', 'colA', 'colT']) $(id).oninput = colorChanged;

// 打到一半的空白不算數，留著上一個值；按確定才寫 settings.json
const removeGreenChanged = () => {
    const m = S.mode;
    if (m.type !== 'removeGreen') return;
    for (const [id, k] of Object.entries(RG_F))
    {
        const s = $(id).value.trim(), n = Number(s);
        if (s !== '' && Number.isFinite(n)) m[k] = k === 'grow' ? Math.max(0, Math.round(n)) : n;
    }
    updateRemoveGreen();
};
for (const id of Object.keys(RG_F)) $(id).oninput = removeGreenChanged;
$('rgReset').onclick = () => {
    if (S.mode.type !== 'removeGreen') return;
    Object.assign(S.mode, ST.DEF.green);
    refreshModePanel();
    updateRemoveGreen();
};

const dimSpans = (ts) => ts.map(t => Object.assign(el('span', 'dim'), {textContent: t}));
$('auTable').append(...dimSpans(['', '象限', '存檔%', 'scale', 'x', 'y']));
$('auWeapon').append(...dimSpans(['', '存檔%', 'scale', 'x', 'y', 'a', 'ox', 'oy']));
$('auHead').append(...dimSpans(['', '存檔%', 'scale', '', 'x', 'y']));
// 護具跟服飾共用一張表，refreshAuto() 照 data-kind 藏另一種的列
const AUTO_BOX = {armor: 'auTable', weapon: 'auWeapon', tool: 'auWeapon', head: 'auHead', outfit: 'auTable', glove: 'auTable'};
const AUTO_POS = ['pct', 'scale'];
const linkBox = Object.assign(el('label'), {title: '跟頭連動（單向）：頭移動、縮放時頭髮跟著（存檔%／scale 乘一樣的倍率、位置跟著走）；頭髮自己照樣能調'});
linkBox.append(Object.assign(el('input'), {type: 'checkbox', id: 'au-link'}), '🔗');
for (const P of AUTO_PARTS)
{
    const box = $(AUTO_BOX[P.kind]), n0 = box.children.length;
    const name = Object.assign(el('span', 'auName'), {textContent: P.name, id: `au-${P.key}-name`});
    name.onclick = () => {
        const L = autoPick(S.mode, P);
        if (L) select(L);
    };
    if (AUTO_FEM.includes(P.kind)) name.append(' ', Object.assign(el('span', 'sexL'), {id: `au-${P.key}-sex`,
        title: '基準＝沒有女版（男女共用，右鍵圖層新增）；♂／♀＝有女版，顯示中的那組；♀拆＝用女版設定拆（只有一組、不能新增女版）'}));
    box.append(name, ...dimSpans(P.quad ? [P.quad] : []));
    for (const f of AUTO_F[P.kind])
    {
        const inp = Object.assign(el('input'), {type: 'number', id: `au-${P.key}-${f}`});
        inp.dataset.step = f;
        // 連動時改頭，頭髮照 hairRow 跟著（拆之前改的是全域預設，一樣跟著）
        inp.onchange = () => {
            const v = +inp.value, m = S.mode, ok = Number.isFinite(v) && (!AUTO_POS.includes(f) || v > 0);
            const part = m.parts?.find(p => p.P === P);
            if (ok && part) autoLead(m, part, {...autoRow(part), [f]: v});
            else if (ok)
            {
                const b = autoCfg(P, S.auto, null), n = {...b, [f]: v}, R = P.key === 'head' && S.auto.headLink && autoParts('head')[1];
                const a = autoWith(S.auto, P, n, null);
                autoSet(R ? autoWith(a, R, hairRow(b, n, autoCfg(R, a, null)), null) : a);
            }
            else autoSet(S.auto);
            refreshAll();
        };
        box.append(inp);
        if (P.kind === 'head' && f === 'scale') box.append(P.key === 'hair' ? linkBox : el('span'));
    }
    for (const e of [...box.children].slice(n0)) e.dataset.kind = P.kind;
}
$('au-link').onchange = () => {
    autoSet({...S.auto, headLink: $('au-link').checked});
    refreshAll();
};
clsOpts($('auCls'));
autoSet(autoLoad());
ST.applySteps();
// 別的分頁改了設定：數字換成檔案的，介面狀態照舊
ST.onChange(() => {
    autoSet({...S.auto, ...ST.get('auto')});
    if (S.mode.type === 'sep') sepCalc(S.mode);
    ST.applySteps();
    refreshAll();
});
// 換分類：拆過就把那組數字套到武器上（記一步），沒拆只換顯示的數字
$('auCls').onchange = () => {
    const m = S.mode, part = autoWeapon(m)?.P.kind === 'weapon' ? autoWeapon(m) : null, cls = $('auCls').value;
    if (part) autoStep(m);
    autoSet({...S.auto, cls});
    if (part)
    {
        part.C.auto = {...part.C.auto, cls};
        autoApply(m, part, autoCfg(part.P), false);
    }
    refreshAll();
};
// 武器只還原目前分類，護具只還原護具顯示中那組（女模式有女版＝女版，女版的存檔% 跟男版共用，不動；沒有女版＝基準；連頭盔拆法），頭像只還原頭、頭髮（連 🔗）；
// 用女版拆的（或還沒拆、套用女）還原女版那組
$('auReset').onclick = () => {
    const m = S.mode, kind = S.auto.kind, weapon = kind === 'weapon';
    const def = (P, C = modeC(P)) => weapon ? wclsDef(S.auto.cls)
        : AUTO_FEM.includes(P.kind) && autoUse(C) === 'f' ? autoCfg(P, {...S.auto, f: {...S.auto.f, [P.key]: AUTO_DEF.f[P.key]}}, C)
        : autoFemale(P) && C?.alt ? {...pickKeys(AUTO_DEF.f[P.key], AUTO_FF), pct: S.auto[P.key].pct}
        : autoCfg(P, {...S.auto, [P.key]: AUTO_DEF[P.key]}, C);
    for (const part of m.parts ?? []) autoApply(m, part, def(part.P, part.C));
    autoSet(weapon ? autoWith(S.auto, batchP(), def(batchP()))
                   : {...autoParts(kind).reduce((a, P) => autoWith(a, P, def(P)), S.auto),
                      ...(kind === 'head' && {headLink: true}), ...(AUTO_SEXED.includes(kind) && {split: undefined, splitG: undefined})});
    autoSpSync(m);
    refreshAll();
};
// 道具拿哪隻手：拆過就改零件的 auto.hand（記一步），只影響存讀 item 的換算跟 equip.hand，圖層不動
document.querySelectorAll('[name=auHand]').forEach(r => {r.onchange = () => {
    const m = S.mode, part = autoWeapon(m)?.P.kind === 'tool' ? autoWeapon(m) : null;
    if (part) autoStep(m);
    autoSet({...S.auto, hand: r.value});
    if (part) part.C.auto = {...part.C.auto, hand: r.value};
    refreshAll();
};});
// 還沒拆才能切：照新的種類重算零件範圍
document.querySelectorAll('[name=auKind]').forEach(r => {r.onchange = () => {
    autoSet({...S.auto, kind: r.value});
    const m = S.mode;
    if (m.type === 'auto' && !m.parts) S.mode = autoEnter(m.layer, m.use) ?? {type: 'move'};
    refreshAll();
};});
$('au-small').onchange = () => {
    autoSet({...S.auto, headSmall: $('au-small').checked});
    const m = S.mode;
    if (m.type === 'auto' && !m.parts) S.mode = autoEnter(m.layer, m.use) ?? {type: 'move'};
    refreshAll();
};
// 還沒拆才能切：面板數字換成那組
document.querySelectorAll('[name=auUse]').forEach(r => {r.onchange = () => {
    const m = S.mode;
    if (m.type === 'auto' && !m.parts) m.use = r.value;
    autoSet(S.auto);
    refreshAll();
};});
document.querySelectorAll('[name=auHow]').forEach(r => {r.onchange = () => {
    autoSet({...S.auto, split: r.value});
    autoSpSync(S.mode);
    refreshAll();
};});
document.querySelectorAll('[name=auHowG]').forEach(r => {r.onchange = () => {
    autoSet({...S.auto, splitG: r.value});
    autoSpSync(S.mode);
    refreshAll();
};});
document.querySelectorAll('[name=auSpAt]').forEach(r => {r.onchange = () => {
    const m = S.mode;
    if (m.type !== 'auto' || !m.sps?.[r.value]) return;
    m.spKey = r.value;
    m.sp = m.sps[r.value];
    spSet(m.sp);
    refreshAll();
};});
$('auCancel').onclick = autoRevoke;
$('auLeave').onclick = cancelMode;
$('slItem').onclick = () => saveItems().catch(e => showWarn(e.message));
$('slItemLoad').onclick = () => loadItems().catch(e => showWarn(e.message));
$('slPool').onclick = () => savePool().catch(e => showWarn(e.message));
$('slPoolLoad').onclick = () => loadPool().catch(e => showWarn(e.message));

S.icon = iconLoad();
for (const [id, f, ok] of [['icSize', 'size', v => v >= 1], ['icA', 'a', () => true], ['icFill', 'fill', v => v > 0 && v <= 100]])
{
    $(id).value = S.icon[f];
    $(id).onchange = () => {
        const v = f === 'a' ? +$(id).value : Math.round(+$(id).value);
        if (Number.isFinite(v) && ok(v)) iconSet({...S.icon, [f]: v});
        $(id).value = S.icon[f];
        refreshModePanel();
    };
}
$('icSave').onclick = () => saveIcon().catch(e => showWarn(e.message));

$('stage').addEventListener('dragover', e => e.preventDefault());
$('stage').addEventListener('drop', async e => {
    e.preventDefault();
    for (const f of [...e.dataTransfer.files].filter(f => /\.png$/i.test(f.name)))
        addLayer(await createImageBitmap(f), f.name.replace(/\.png$/i, ''), null, null);
});

new ResizeObserver(dirty).observe(cv);

// 側欄分隔線：拖曳改寬、雙擊回預設，寬度記在 localStorage
function splitter(bar, panel, key, def, sign)
{
    const set = (w) => {panel.style.width = `${Math.min(600, Math.max(150, w))}px`;};
    try {set(Number(localStorage.getItem(key)) || def);}
    catch {set(def);}
    const keep = () => {
        try {localStorage.setItem(key, panel.offsetWidth);}
        catch {}
    };
    bar.onpointerdown = (e) => {
        const x0 = e.clientX, w0 = panel.offsetWidth;
        bar.setPointerCapture(e.pointerId);
        bar.onpointermove = (e) => set(w0 + sign * (e.clientX - x0));
        bar.onpointerup = () => {bar.onpointermove = bar.onpointerup = null; keep();};
    };
    bar.ondblclick = () => {set(def); keep();};
}
splitter($('splitL'), $('left'), 'paperdoll.leftW', 230, 1);
splitter($('splitR'), $('right'), 'paperdoll.rightW', 290, -1);

(async () => {
    S.view.px = cv.clientWidth / 2;
    S.view.py = cv.clientHeight / 2;
    refreshAll();
    SH.onProject(async (dir) => {
        await setAssets(dir).catch(e => showWarn(e.message));
        // 第一次沒有 settings.json：把 localStorage 裡舊的數字（開頁時已讀進 S.auto）寫過去
        const had = await ST.load(dir).catch(e => {showWarn(`tools/settings.json 讀不到：${e.message}`); return null;});
        if (had !== null) autoSet(had ? {...S.auto, ...ST.get('auto')} : S.auto);
        ST.applySteps();
        refreshAll();
        const img = await FS.tryDir(dir, 'images');
        if (img) setRoot(img);
        else showWarn(`「${dir.name}」裡沒有 images/（紙娃娃的工作資料夾）`);
    });
    SH.onSaved((file) => {if (file === 'part.json' || file === 'textures.json') partsChanged().catch(e => showWarn(e.message));});
})();

// 別的分頁存了 part.json：參考人偶照新的重擺，其他零件不動（畫布是絕對位置），擺放基準變了就提醒
async function partsChanged()
{
    if (!S.assets) return;
    const before = dollSig();
    await dollLoad();
    refreshAll();
    if (dollSig() !== before && S.layers.some(L => !L.tag))
        showWarn('part.json 改了：參考人偶已照新的重擺，其他零件還是舊位置；要照遊戲現在的樣子就到存讀按「載入 item／載入 pool」');
}

// 給無頭測試用
window.__pd = {S, hist, addLayer, select, setMode, applyMode, cancelMode, trimLayer, setOrigin, placeOf, undo, redo, toWorld, toLocal,
               setRoot, loadHandle, saveProject, openProject, isUnsaved, saveLayer, mergeDown, mergeVisible, removeLayer, removeLayers, deleteSelected, duplicateLayer, pickColor,
               warpAddFrame, autoSet, autoFrom, autoRevoke, setAssets, saveItems, loadItems, commitItems, refreshThumbs, splitRevoke, splitGroup, splitRun, imagesChanged,
               deleteFile, renameFile, moveFiles, spStep, saveIcon, saveBatch, closeAll, setTag, dollHomeFix, setDoll, setPool, renameLayer, setGlove, commitGloves, loadGloves, gloveCheck, gloveBackOf, savePool, commitPool, loadPool, projectData, applySettings, ST, gloveSel,
               pinned, partsChanged, dollWarn, setFem, hasFem, femLocked, PX, selectClick, selected};
