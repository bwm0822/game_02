import {GM, UI} from '../core/setting.js'
import {T, dlog} from '../core/debug.js'
import {tr} from '../infra/lang.js'
import DB from '../data/db.js'
import {EXT_KEYS, ROOT, PADDING, spaceDef, resolveSpace as resolveSp} from '../data/uischema.js'

// ui.json（docs/ui-architecture.md）：panels.<id> 是面板根節點、templates.<id> 是 list 的項目樣板
// TYPES 由 uitypes.js 填（它 import uiclass，uiclass 又有面板繼承 UiFrame，直接 import 會循環）
export const TYPES = {};

// space／padding：數字、UI.SPACE 的名字（可帶 .，如 LRTBI.p5）、物件（$＝名字或數字當底再蓋），疊在 def（schema 的預設）上
export const resolveSpace = (v, def) => resolveSp(v, def, UI.SPACE, (s) => dlog(T.WARN)(`ui.json：UI.SPACE 沒有 ${s}`));

// 節點的 space 型別欄位（key 預設 space），預設值照 schema
const spaceOf = (n, key = 'space') => resolveSpace(n[key], spaceDef(TYPES[n.type]?.params?.[key], n));

export function resolveBg(v)
{
    if(!v) {return undefined;}
    if(typeof v === 'string')
    {
        const b = UI.BG[v];
        if(!b) {dlog(T.WARN)(`ui.json：UI.BG 沒有 ${v}`);}
        return b && {...b};
    }
    return {...v};
}

function resolveImages(v)
{
    if(!v) {return undefined;}
    return Object.fromEntries(Object.entries(v).map(([k, im]) => [k, {width:GM.FONT_SIZE, height:GM.FONT_SIZE, ...im}]));
}

function extOf(n)
{
    const ext = {...TYPES[n.type]?.ext};
    for(const k of EXT_KEYS) {if(n[k] !== undefined) {ext[k] = k === 'padding' ? resolveSpace(n[k], PADDING.def) : n[k];}}
    return ext;
}

function ctxOf(frame, domain)
{
    return {
        frame,
        space: spaceOf,
        bg: resolveBg,
        images: resolveImages,
        click: (name, ...a) => typeof frame[name] === 'function' ? frame[name](...a) :dlog(T.WARN)(`ui.json：${frame.constructor.name} 沒有 ${name}()`),
        text: n => n.lab ? n.lab.lab() : n.text != null ? tr(domain, n.text) : undefined,
    };
}

function buildNode(scene, n, R, ids, types)
{
    const def = TYPES[n.type];
    if(!def) {dlog(T.WARN)(`ui.json 不認識的 type：${n.type}`); return null;}
    const o = def.make(scene, n, R);
    o._uiNode = n;
    if(n.id) {ids[n.id] = o;}
    (types[n.type] ??= []).push(o);
    if(def.kids)
    {
        for(const c of n.children ?? [])
        {
            const k = buildNode(scene, c, R, ids, types);
            if(!k) {continue;}
            o._addKid ? o._addKid(k, extOf(c)) : o.add(k, extOf(c));
        }
        o._kidsDone?.();
    }
    return o;
}

const ANCHOR = {left:0, center:0.5, right:1, top:0, bottom:1};

// 面板根節點 → UiFrame（Sizer）建構參數；anchor＝'<left|center|right>-<top|center|bottom>' 貼畫面邊，x/y 是再偏移
export function rootCfg(id)
{
    const n = DB.ui(id);
    if(!n) {dlog(T.WARN)(`ui.json 沒有面板 ${id}`); return {};}
    const [h, v] = (n.anchor ?? 'center-center').split('-');
    const fx = ANCHOR[h] ?? 0.5, fy = ANCHOR[v] ?? 0.5;
    const cfg = {x:GM.w * fx + (n.x ?? 0), y:GM.h * fy + (n.y ?? 0), orientation:n.orientation ?? 'x', space:resolveSpace(n.space, spaceDef(ROOT.space, n))};
    if(n.width !== undefined) {cfg.width = n.width;}
    if(n.height !== undefined) {cfg.height = n.height;}
    return cfg;
}

export const rootCover = (id) => DB.ui(id)?.cover;

// 照 panels.<id> 的 children 建進 frame；回傳 {ids, types}
export function buildUi(frame, scene, id)
{
    const n = DB.ui(id), ids = {}, types = {};
    if(!n) {return {ids, types};}
    const R = ctxOf(frame, `uipanel.${id}`);
    if(n.bg) {frame.addBg(scene, n.bg === true ? undefined : {color:GM.COLOR.PRIMARY, ...resolveBg(n.bg)});}
    for(const c of n.children ?? [])
    {
        const k = buildNode(scene, c, R, ids, types);
        k && frame.add(k, extOf(c));
    }
    const [h, v] = (n.anchor ?? 'center-center').split('-');
    frame.setOrigin(ANCHOR[h] ?? 0.5, ANCHOR[v] ?? 0.5);
    return {ids, types};
}

// list 的一項：照 templates.<tpl> 建，row.$(id) 查樣板裡的節點
export function buildTemplate(frame, scene, tpl)
{
    const n = DB.uiTemplate(tpl);
    if(!n) {dlog(T.WARN)(`ui.json 沒有樣板 ${tpl}`); return null;}
    const ids = {};
    const o = buildNode(scene, n, ctxOf(frame, `uitpl.${tpl}`), ids, {});
    if(o) {o.$ = id => ids[id]; o._uiExt = extOf(n);}
    return o;
}
