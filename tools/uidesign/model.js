import {GM} from '../../src/core/setting.js';
import {ALIGNS} from '../../src/data/uischema.js';

// 欄位名稱同 ui.json（uischema.js）；ui.json 沒有的才用草圖自己的名稱
const space = (side) => ({left: side, right: side, top: side, bottom: side, item: 0});
const NO_SPACE = space(0);

// 寬高＝遊戲元件的預設大小；物品欄＝格子＋內距 5＋捲軸
export const PARTS = {
    panel: {label: 'Panel', w: 240, h: 160, orientation: 'x', space: space(0)},
    overlap: {label: '自由 Panel', w: 240, h: 160},
    top: {label: 'Top Bar', w: 240, h: 33, text: '標題', close: true},
    storage: {label: '物品欄', w: 455, h: 345, column: 5, row: 4, slotSize: GM.SLOT_SIZE, gap: 5, frame: true},
    matgrid: {label: '物品格組', w: 260, h: 260, column: 3, row: 3, size: 80, space: {left: 5, right: 5, top: 5, bottom: 5, column: 5, row: 5}},
    slot: {label: '單個物品格', w: GM.SLOT_SIZE, h: GM.SLOT_SIZE, image: ''},
    menu: {label: 'Menu', w: 180, h: 226, items: ['項目一', '項目二', '項目三', '項目四', '項目五', '項目六'], rowHeight: 36, selected: 0, scrollY: 0},
    scroll: {label: '可滑動 Panel', w: 240, h: 180, space: space(5), contentHeight: 360, scrollY: 0},
    slider: {label: '滑桿', w: 240, h: 50, value: 50, direction: 'horizontal'},
    tabs: {label: 'Tag 視窗', w: 300, h: 200, space: space(0), tabs: ['頁籤一', '頁籤二'], current: 0, side: 'top'},
    button: {label: 'Btn', w: 100, h: 36, text: '按鈕'},
    pic: {label: 'Pic', w: GM.PORTRAITS_W, h: GM.PORTRAITS_H, image: ''},
    text: {label: 'Text', w: 160, h: 26, text: '文字', fontSize: GM.FONT_SIZE, textAlign: 'left'},
    spacer: {label: 'Spacer', w: 100, h: 40, proportion: 1},
    note: {label: '註解', w: 160, h: 58, text: '設計說明', end: {x: 0, y: 0}},
};

export const clone = (v) => structuredClone(v);
export const uid = () => crypto.randomUUID();
export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const isContainer = (n) => !!n && !['note', 'spacer'].includes(n.type);
// spacer 只在會分配剩餘空間的容器裡有作用（scroll 直向沒有剩餘空間）
export const canHold = (parent, n) => n.type !== 'spacer' || ['panel', 'tabs'].includes(parent?.type);
// 自動排子零件的容器；scroll／tabs 固定直排（同 rexUI），只有 panel 能選方向
export const hasLayout = (n) => !!n && ['panel', 'scroll', 'tabs'].includes(n.type);
export const isAcross = (n) => n.type === 'panel' && n.orientation === 'x';
export const SIDES = ['top', 'bottom', 'left', 'right'];
export const SCROLL_PAD = 5;
export const MENU_PAD = 5;
export const gutter = (n) => Math.min(15 + SCROLL_PAD * 2, n.w);
export const lineHeight = (size) => Math.round(size * 1.1);
export const tabOf = (n) => n.tab ?? 0;
export const resolveColor = (color) => typeof color === 'string' ? GM.COLOR[color] : color;
export const colorHex = (color) => `#${resolveColor(color).toString(16).padStart(6, '0')}`;
const validColor = (color) => typeof color === 'string' ? Object.hasOwn(GM.COLOR, color) : Number.isInteger(color) && color >= 0 && color <= 0xffffff;

// 顏色寫 GM.COLOR 的名字，跟著遊戲設定變
const BG = {
    panel: {color: 'PRIMARY'},
    top: {alpha: 0},
    storage: {alpha: 0, strokeWidth: 2},
    matgrid: {alpha: 0, strokeWidth: 2},
    slot: {color: 'SLOT'},
    menu: {color: 'DARK', strokeWidth: 3},
    scroll: {alpha: 0, strokeWidth: 2},
    slider: {alpha: 0},
    tabs: {color: 'PRIMARY'},
    button: {color: 'DARK', radius: 10},
    pic: {color: 'SLOT', strokeColor: 'WHITE', strokeWidth: 2},
    text: {alpha: 0},
    note: {color: 0x686868, strokeColor: 0xeeeeee, strokeWidth: 1},
};

export const backgroundOf = (n) => ({color: 'PRIMARY', alpha: 1, strokeWidth: 0, strokeColor: 'GRAY', strokeAlpha: 1, radius: 0, ...BG[n.type], ...n.bg});

// tab＝放在父 Tag 視窗的第幾頁
export function setTab(n, tab)
{
    if (tab === undefined) delete n.tab;
    else n.tab = tab;
}

// width／height＝設定的大小、w／h＝排版後的實際大小；expand／proportion／align 同 ui.json，父零件自動排列時才有作用
const sizing = (n) => ({width: n.w, height: n.h, expand: false, proportion: 0, align: 'center'});

export function newPart(type, x, y)
{
    const {label, ...props} = clone(PARTS[type]);
    const node = {id: uid(), type, name: label, x, y, ...props, memo: ''};
    if (type === 'spacer') return node;
    node.bg = backgroundOf(node);
    if (type === 'note') node.end = {x: x + node.w + 45, y: y + node.h + 30};
    else Object.assign(node, sizing(node), {children: []});
    return node;
}

export function newSketch(name = 'UI 草圖')
{
    return {version: 1, id: `ui-${uid().slice(0, 8)}`, name, width: 1024, height: 768, memo: '', nodes: []};
}

export function validateSketch(doc, filename)
{
    const dimension = (v) => Number.isInteger(v) && v >= 32 && v <= 4096;
    if (doc.version !== 1 || `${doc.id}.json` !== filename || typeof doc.name !== 'string' || !dimension(doc.width) || !dimension(doc.height) || !Array.isArray(doc.nodes)) throw new Error('草圖格式不符');
    const ids = new Set();
    function validate(nodes, parent)
    {
        for (const n of nodes)
        {
            if (!n || !Object.hasOwn(PARTS, n.type) || typeof n.id !== 'string' || ids.has(n.id) || typeof n.name !== 'string' || ![n.x, n.y, n.w, n.h].every(Number.isFinite) || [n.w, n.h].some(v => v < (n.type === 'spacer' ? 0 : 8))) throw new Error('零件格式、尺寸或 ID 不符');
            ids.add(n.id);
            if (!canHold(parent, n)) throw new Error(`${n.name} 要放在 Panel 或 Tag 視窗裡`);
            if (n.type === 'spacer' && !(Number.isFinite(n.proportion) && n.proportion > 0)) throw new Error(`${n.name} 的分配比例要大於 0`);
            if (isContainer(n))
            {
                if (!Object.hasOwn(n, 'children')) n.children = [];
                for (const [k, v] of Object.entries(sizing(n))) if (!Object.hasOwn(n, k)) n[k] = v;
                if (![n.width, n.height].every(v => Number.isFinite(v) && v >= 8) || typeof n.expand !== 'boolean' || !Number.isFinite(n.proportion) || n.proportion < 0 || !ALIGNS.includes(n.align)) throw new Error(`${n.name} 的尺寸或分配設定不符`);
            }
            if (hasLayout(n))
            {
                for (const k of ['orientation', 'space']) if (Object.hasOwn(PARTS[n.type], k) && !Object.hasOwn(n, k)) n[k] = clone(PARTS[n.type][k]);
                if (n.type === 'panel' && !['x', 'y'].includes(n.orientation) || !n.space || !Object.keys(NO_SPACE).every(k => Number.isFinite(n.space[k]) && n.space[k] >= 0)) throw new Error(`${n.name} 的排版設定不符`);
            }
            if (n.type === 'storage' && !Object.hasOwn(n, 'frame')) n.frame = true;
            if (n.bg !== undefined && (!n.bg || typeof n.bg !== 'object' || Array.isArray(n.bg))) throw new Error(`${n.name} 的外觀設定不符`);
            const bg = backgroundOf(n);
            if (n.type !== 'spacer') n.bg = bg;
            if (![bg.color, bg.strokeColor].every(validColor) ||
                ![bg.alpha, bg.strokeAlpha].every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
                ![bg.strokeWidth, bg.radius].every(v => Number.isFinite(v) && v >= 0)) throw new Error(`${n.name} 的外觀設定不符`);
            const {label, ...props} = PARTS[n.type];
            for (const [k, value] of Object.entries(props))
            {
                if (Array.isArray(value) ? !Array.isArray(n[k]) : typeof n[k] !== typeof value) throw new Error(`${n.name} 缺少或有錯誤欄位 ${k}`);
                if (typeof value === 'number' && !Number.isFinite(n[k])) throw new Error(`${n.name} 的 ${k} 需為數字`);
            }
            if (n.type === 'storage' && (!Number.isInteger(n.column) || !Number.isInteger(n.row) || n.column < 1 || n.column > 40 || n.row < 1 || n.row > 40 || n.slotSize < 1 || n.gap < 0)) throw new Error(`${n.name} 的物品格設定不符`);
            if (n.type === 'matgrid' && (![n.column, n.row].every(v => Number.isInteger(v) && v >= 1 && v <= 40) || n.size < 8 || !n.space || !Object.keys(PARTS.matgrid.space).every(k => Number.isFinite(n.space[k]) && n.space[k] >= 0))) throw new Error(`${n.name} 的物品格設定不符`);
            if (n.type === 'tabs' && (!n.tabs.length || !n.tabs.every(v => typeof v === 'string') || !Number.isInteger(n.current) || n.current < 0 || n.current >= n.tabs.length || !SIDES.includes(n.side))) throw new Error(`${n.name} 的頁籤設定不符`);
            if (n.type === 'menu' && (!n.items.every(v => typeof v === 'string') || n.rowHeight < 8)) throw new Error(`${n.name} 的選單設定不符`);
            if (n.type === 'note' && (parent || !n.end || ![n.end.x, n.end.y].every(Number.isFinite) || n.end.target && ![n.end.fx, n.end.fy].every(Number.isFinite))) throw new Error(`${n.name} 的註解端點不符`);
            if (parent?.type === 'tabs')
            {
                const tab = tabOf(n);
                if (!Number.isInteger(tab) || tab < 0 || tab >= parent.tabs.length) throw new Error(`${n.name} 的所屬頁籤不符`);
                setTab(n, tab);
            }
            if (isContainer(n) && Array.isArray(n.children)) validate(n.children, n);
            else if (isContainer(n) || n.children) throw new Error(`${n.name} 的子零件設定不符`);
        }
    }
    validate(doc.nodes, null);
    layoutSketch(doc);
    return doc;
}

export const inRect = (p, r) => !!r && p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;

function intersect(a, b)
{
    if (!a || !b) return null;
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
    return w > 0 && h > 0 ? {x, y, w, h} : null;
}

export function contentHeight(n)
{
    if (n.type === 'menu') return n.items.length * n.rowHeight + MENU_PAD * 2;
    return Math.max(n.h, n.contentHeight, n.space.top + n.space.bottom + Math.max(0, ...n.children.map(c => c.y + c.h)));
}

export const scrollMax = (n) => Math.max(0, contentHeight(n) - n.h);
export const scrollOffset = (n) => clamp(n.scrollY || 0, 0, scrollMax(n));

let ruler;
export function textWidth(text, size = GM.FONT_SIZE)
{
    ruler ??= document.createElement('canvas').getContext('2d');
    ruler.font = `${size}px ${GM.FONT}`;
    return Math.ceil(ruler.measureText(text).width);
}

const TAB_PAD = 10, TAB_GAP = 10;

function tabStrip(n)
{
    const across = n.side === 'top' || n.side === 'bottom', h = lineHeight(GM.FONT_SIZE) + TAB_PAD * 2;
    let widths = n.tabs.map(v => textWidth(v) + TAB_PAD * 2);
    if (!across) widths = widths.map(() => Math.max(...widths));
    const sum = (list) => list.reduce((a, b) => a + b, 0) + TAB_GAP * (list.length - 1);
    return {across, widths, tabH: h, w: across ? sum(widths) : widths[0], h: across ? h : sum(widths.map(() => h))};
}

// 每個頁籤的框（tabs）＋扣掉頁籤列的內容頁（page）
export function tabLayout(n, r)
{
    const s = tabStrip(n);
    const x = n.side === 'right' ? r.x + r.w - s.w : r.x, y = n.side === 'bottom' ? r.y + r.h - s.h : r.y;
    let offset = 0;
    const tabs = s.widths.map(w => {
        const tab = {x: x + (s.across ? offset : 0), y: y + (s.across ? 0 : offset), w, h: s.tabH};
        offset += (s.across ? w : s.tabH) + TAB_GAP;
        return tab;
    });
    const page = s.across ? {x: r.x, y: r.y + (n.side === 'top' ? s.h : 0), w: r.w, h: Math.max(0, r.h - s.h)}
        : {x: r.x + (n.side === 'left' ? s.w : 0), y: r.y, w: Math.max(0, r.w - s.w), h: r.h};
    return {tabs, page};
}

export function contentBox(e)
{
    const {node: n} = e, r = n.type === 'tabs' ? tabLayout(n, e.rect).page : e.rect;
    const p = hasLayout(n) ? n.space : NO_SPACE, right = n.type === 'scroll' ? gutter(n) : 0;
    return {x: r.x + p.left, y: r.y + p.top, w: Math.max(0, r.w - p.left - p.right - right), h: Math.max(0, r.h - p.top - p.bottom)};
}

export function childOrigin(e)
{
    if (!e) return {x: 0, y: 0};
    const b = contentBox(e);
    return {x: b.x, y: b.y - (e.node.type === 'scroll' ? scrollOffset(e.node) : 0)};
}

const total = (list, gap) => list.reduce((a, b) => a + b, 0) + gap * Math.max(0, list.length - 1);

// 縮放的下限：自動排列＝裝得下內容，其他＝8
export function minimumSize(n)
{
    if (!hasLayout(n)) return {w: 8, h: 8};
    const kids = (n.type === 'tabs' ? n.children.filter(c => tabOf(c) === n.current) : n.children).map(needSize);
    const p = n.space, across = isAcross(n), ws = kids.map(c => c.w), hs = kids.map(c => c.h);
    let w = p.left + p.right + (across ? total(ws, p.item) : Math.max(0, ...ws));
    let h = p.top + p.bottom + (across ? Math.max(0, ...hs) : total(hs, p.item));
    if (n.type === 'scroll') {w += gutter({w: Infinity}); h = 8;}
    if (n.type === 'tabs')
    {
        const s = tabStrip(n);
        w = s.across ? Math.max(w, s.w) : w + s.w;
        h = s.across ? h + s.h : Math.max(h, s.h);
    }
    return {w: Math.max(8, w), h: Math.max(8, h)};
}

// 物品格組沒有設定尺寸，大小完全由格子決定
function matgridSize(n)
{
    const {column, row, size, space: p} = n;
    return {w: p.left + p.right + column * size + (column - 1) * p.column, h: p.top + p.bottom + row * size + (row - 1) * p.row};
}

function needSize(n)
{
    if (n.type === 'spacer') return {w: 0, h: 0};
    if (n.type === 'matgrid')
    {
        const {w, h} = matgridSize(n);
        n.width = w; n.height = h;
        return {w, h};
    }
    const min = minimumSize(n);
    return {w: Math.max(n.width, min.w), h: Math.max(n.height, min.h)};
}

// 哪個方向的大小由父零件決定；直向捲動的內容沒有剩餘空間，proportion 不作用
export function stretched(n, parent)
{
    if (!hasLayout(parent) || n.type === 'note') return {x: false, y: false};
    const across = isAcross(parent), share = n.proportion > 0 && (across || parent.type !== 'scroll');
    return {x: across ? share : n.expand, y: across ? n.expand : share};
}

const alignRatio = (align, start, end) => align.split('-').includes(start) ? 0 : align.split('-').includes(end) ? 1 : .5;

// rexUI Sizer 的分配：有剩餘空間時，扣掉沒有 proportion 的子零件後整塊照比例分；沒有剩餘就維持原尺寸
function arrangeLine(n, kids)
{
    const across = isAcross(n), gap = n.space.item;
    const [mx, mw, cx, cw] = across ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'];
    const needs = kids.map(needSize), box = contentBox({node: n, rect: {x: 0, y: 0, w: n.w, h: n.h}});
    if (n.type === 'scroll') box.h = 0;
    const shares = kids.reduce((sum, c) => sum + c.proportion, 0);
    const fixed = total(needs.map((v, i) => kids[i].proportion > 0 ? 0 : v[mw]), gap);
    const unit = shares && box[mw] > total(needs.map(v => v[mw]), gap) ? (box[mw] - fixed) / shares : 0;
    let offset = 0;
    kids.forEach((c, i) => {
        const length = unit && c.proportion > 0 ? unit * c.proportion : needs[i][mw];
        c[mx] = Math.round(offset);
        if (c.type === 'spacer')
        {
            // 交叉方向撐滿只是為了好點選，遊戲裡不佔空間
            c[mw] = Math.round(offset + length) - c[mx];
            c[cw] = box[cw];
            c[cx] = 0;
        }
        else
        {
            c[mw] = Math.max(8, Math.round(offset + length) - c[mx]);
            c[cw] = Math.max(8, c.expand ? box[cw] : needs[i][cw]);
            c[cx] = Math.round((box[cw] - c[cw]) * (across ? alignRatio(c.align, 'top', 'bottom') : alignRatio(c.align, 'left', 'right')));
        }
        offset += length + gap;
    });
}

// 每次都從 width／height 重算，實際的 x／y／w／h 存回資料，讓 JSON 本身也能提供完整的排版結果。
export function layoutSketch(doc)
{
    function arrange(n)
    {
        if (!isContainer(n)) return;
        if (n.type === 'tabs') n.tabs.forEach((_, i) => arrangeLine(n, n.children.filter(c => tabOf(c) === i)));
        else if (hasLayout(n)) arrangeLine(n, n.children);
        else for (const c of n.children) Object.assign(c, needSize(c));
        n.children.forEach(arrange);
        if (n.type === 'scroll') n.scrollY = scrollOffset(n);
    }
    for (const n of doc.nodes) if (isContainer(n)) Object.assign(n, needSize(n));
    doc.nodes.forEach(arrange);
}

export function entries(doc)
{
    const all = [];
    const canvas = {x: 0, y: 0, w: doc.width, h: doc.height};
    function walk(nodes, parent, clip, visible)
    {
        const origin = childOrigin(parent);
        for (const node of nodes)
        {
            const rect = {x: origin.x + node.x, y: origin.y + node.y, w: node.w, h: node.h};
            const active = visible && (parent?.node.type !== 'tabs' || tabOf(node) === parent.node.current);
            const e = {node, parent, nodes, rect, clip: active ? clip : null, active};
            all.push(e);
            const childClip = ['scroll', 'tabs'].includes(node.type) ? intersect(e.clip, contentBox(e)) : e.clip;
            if (isContainer(node)) walk(node.children, e, childClip, active);
        }
    }
    walk(doc.nodes, null, canvas, true);
    return all;
}

export function hit(all, point, {notes = true, exclude = []} = {})
{
    const ordered = [...all.filter(e => e.node.type !== 'note'), ...all.filter(e => e.node.type === 'note')];
    return ordered.reverse().find(e => !exclude.includes(e.node.id) && (notes || e.node.type !== 'note') &&
        e.rect.w > 0 && e.rect.h > 0 && inRect(point, e.clip) && inRect(point, e.rect));
}

export function isInside(e, ids)
{
    for (let p = e.parent; p; p = p.parent) if (ids.includes(p.node.id)) return true;
    return false;
}

export const topEntries = (all, ids) => all.filter(e => ids.includes(e.node.id) && !isInside(e, ids));

export function endpoint(note, all)
{
    const target = note.end.target && all.find(e => e.node.id === note.end.target);
    if (!target) return {x: note.end.x, y: note.end.y};
    return {x: target.rect.x + target.rect.w * note.end.fx, y: target.rect.y + target.rect.h * note.end.fy};
}

export function addPart(doc, type, point, parent = null)
{
    if (type === 'note' || !isContainer(parent?.node)) parent = null;
    const origin = childOrigin(parent);
    const node = newPart(type, point.x - origin.x, point.y - origin.y);
    if (parent?.node.type === 'tabs') setTab(node, parent.node.current);
    (parent ? parent.node.children : doc.nodes).push(node);
    return node;
}

export function removeParts(doc, ids)
{
    const all = entries(doc);
    const gone = all.filter(e => ids.includes(e.node.id) || isInside(e, ids)).map(e => e.node.id);
    for (const e of all)
    {
        if (e.node.type === 'note' && gone.includes(e.node.end.target)) e.node.end = endpoint(e.node, all);
    }
    for (const e of topEntries(all, ids)) e.nodes.splice(e.nodes.indexOf(e.node), 1);
}

export function reparent(doc, ids, parent, positions = null, {sibling, after = false} = {})
{
    const all = entries(doc);
    if (parent && (!isContainer(parent.node) || ids.includes(parent.node.id) || isInside(parent, ids))) return false;
    const destination = parent ? parent.node.children : doc.nodes;
    const moving = topEntries(all, ids).filter(e => !parent || e.node.type !== 'note');
    if (!moving.every(e => canHold(parent?.node, e.node))) return false;
    if (sibling && (!destination.includes(sibling) || moving.some(e => e.node === sibling))) return false;
    const origin = childOrigin(parent);
    const tab = parent?.node.type === 'tabs' ? (sibling ? tabOf(sibling) : parent.node.current) : undefined;
    for (const e of moving)
    {
        e.nodes.splice(e.nodes.indexOf(e.node), 1);
        const rect = positions?.get(e.node.id) ?? e.rect;
        e.node.x = rect.x - origin.x;
        e.node.y = rect.y - origin.y;
        if (parent && !positions && e.parent?.node !== parent.node)
        {
            const box = contentBox(parent), left = box.x - origin.x, top = box.y - origin.y;
            if (!inRect(rect, box)) {e.node.x = left; e.node.y = top;}
        }
        setTab(e.node, tab);
    }
    const index = sibling ? destination.indexOf(sibling) + Number(after) : destination.length;
    destination.splice(index, 0, ...moving.map(e => e.node));
    return true;
}

export function copyParts(doc, ids)
{
    const all = entries(doc);
    return topEntries(all, ids).map(e => {
        const node = clone(e.node);
        if (node.type === 'note') Object.assign(node.end, endpoint(node, all));
        return {node, x: e.rect.x, y: e.rect.y, parent: e.parent?.node.id, sketch: doc.id};
    });
}

export function pasteParts(doc, copies, offset)
{
    const all = entries(doc), remap = new Map(), notes = [];
    const pasted = [];
    function renew(n)
    {
        const id = uid();
        remap.set(n.id, id);
        n.id = id;
        if (n.type === 'note') notes.push(n);
        n.children?.forEach(renew);
    }
    for (const copy of copies)
    {
        const n = clone(copy.node);
        const parent = copy.sketch === doc.id && all.find(e => e.node.id === copy.parent);
        if (!canHold(parent?.node, n)) continue;
        renew(n);
        const origin = childOrigin(parent);
        n.x = copy.x - origin.x + offset;
        n.y = copy.y - origin.y + offset;
        if (!parent) setTab(n, undefined);
        (parent ? parent.node.children : doc.nodes).push(n);
        pasted.push(n.id);
    }
    for (const n of notes)
    {
        n.end.x += offset;
        n.end.y += offset;
        if (remap.has(n.end.target)) n.end.target = remap.get(n.end.target);
        else if (!all.some(e => e.node.id === n.end.target)) delete n.end.target;
    }
    return pasted;
}
