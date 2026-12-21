import {GM} from '../../src/core/setting.js';
import {entries, endpoint, clamp, scrollOffset, scrollMax, gutter, SCROLL_PAD, MENU_PAD, lineHeight, tabLayout, topEntries, backgroundOf, colorHex, stretched, isAcross} from './model.js';

function box(g, r, color, radius = 0)
{
    if (r.w <= 0 || r.h <= 0) return;
    g.fillStyle = colorHex(color);
    g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, radius); g.fill();
}

// 填色與框線，radius 可以是四個角 [左上, 右上, 右下, 左下]
function background(g, r, bg, radius)
{
    if (r.w <= 0 || r.h <= 0) return;
    g.save();
    const alpha = g.globalAlpha;
    g.globalAlpha = alpha * bg.alpha;
    box(g, r, bg.color, radius);
    if (bg.strokeWidth && bg.strokeAlpha)
    {
        const t = bg.strokeWidth, inset = t / 2;
        g.globalAlpha = alpha * bg.strokeAlpha;
        if (t * 2 >= Math.min(r.w, r.h)) box(g, r, bg.strokeColor, radius);
        else
        {
            g.beginPath();
            g.roundRect(r.x + inset, r.y + inset, r.w - t, r.h - t, [radius].flat().map(v => Math.max(0, v - inset)));
            g.strokeStyle = colorHex(bg.strokeColor);
            g.lineWidth = t;
            g.stroke();
        }
    }
    g.restore();
}

function line(g, x1, y1, x2, y2, color = '#c0c0c0')
{
    g.strokeStyle = color;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
}

function wrap(g, value, width)
{
    const lines = [];
    for (const paragraph of String(value ?? '').split('\n'))
    {
        let current = '';
        for (const ch of paragraph)
        {
            if (current && g.measureText(current + ch).width > width) {lines.push(current); current = '';}
            current += ch;
        }
        lines.push(current);
    }
    return lines;
}

// fit＝放不下時縮小字級（同遊戲的 fitText）
function textBox(g, value, r, {size = GM.FONT_SIZE, align = 'center', valign = 'middle', pad = 5, fit = false, font = GM.FONT, color = '#ffffff', leading = lineHeight} = {})
{
    g.save();
    g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
    const width = Math.max(1, r.w - pad * 2);
    let lines;
    for (;; size--)
    {
        g.font = `${size}px ${font}`;
        lines = wrap(g, value, width + .5);
        if (!fit || size <= 1 || lines.length * leading(size) <= r.h && lines.every(s => g.measureText(s).width <= width + .5)) break;
    }
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    const lh = leading(size), x = align === 'left' ? r.x + pad : align === 'right' ? r.x + r.w - pad : r.x + r.w / 2;
    const y = r.y + lh / 2 + (valign === 'top' ? 0 : Math.max(0, (r.h - lines.length * lh) / 2));
    lines.forEach((s, i) => g.fillText(s, x, y + i * lh));
    g.restore();
}

// area＝整條可點的範圍（含留白）
export function scrollTrack(n, r)
{
    const w = gutter(n), area = {x: r.x + r.w - w, y: r.y, w, h: r.h};
    const track = {x: area.x + SCROLL_PAD, y: r.y + SCROLL_PAD, w: Math.max(1, w - SCROLL_PAD * 2), h: Math.max(1, r.h - SCROLL_PAD * 2)};
    const size = Math.min(20, track.h), y = track.y + (scrollMax(n) ? scrollOffset(n) / scrollMax(n) * (track.h - size) : 0);
    return {area, track, thumb: {x: track.x + (track.w - size) / 2, y, w: size, h: size}};
}

function scrollbar(g, {track, thumb})
{
    box(g, track, 'DARK');
    box(g, thumb, 'LIGHT', 5);
}

// 橫的前面有數值框（遊戲的 uSlider）；滑塊中心在 from～to 之間移動
export function sliderLayout(n, r)
{
    const vertical = n.direction === 'vertical', side = Math.min(50, vertical ? r.w : r.h), thumb = Math.min(40, side);
    const value = vertical ? null : {x: r.x, y: r.y + (r.h - side) / 2, w: Math.min(side, r.w), h: side};
    const start = vertical ? r.y : r.x + value.w + 10, length = Math.max(1, vertical ? r.h : r.x + r.w - start);
    const thick = thumb / 2, center = vertical ? r.x + r.w / 2 : r.y + r.h / 2;
    const track = vertical ? {x: center - thick / 2, y: start, w: thick, h: length} : {x: start, y: center - thick / 2, w: length, h: thick};
    const from = start + thumb / 2, to = Math.max(from, start + length - thumb / 2);
    const t = clamp(n.value / 100, 0, 1), at = from + (vertical ? 1 - t : t) * (to - from);
    const knob = vertical ? {x: center - thumb / 2, y: at - thumb / 2, w: thumb, h: thumb} : {x: at - thumb / 2, y: center - thumb / 2, w: thumb, h: thumb};
    return {value, track, knob, from, to};
}

// 這個零件要載入的圖
export const imageOf = (n) => n.type === 'top' ? n.close ? GM.ICON.CLOSE : '' : n.image;

function drawClose(g, r)
{
    const p = r.w * .28;
    g.lineCap = 'round';
    for (const [color, width] of [['#000000', 7], ['#ffffff', 4]])
    {
        g.lineWidth = width;
        line(g, r.x + p, r.y + p, r.x + r.w - p, r.y + r.h - p, color);
        line(g, r.x + r.w - p, r.y + p, r.x + p, r.y + r.h - p, color);
    }
}

function drawImage(g, picture, r)
{
    const {img, f} = picture, k = Math.min(r.w / f.w, r.h / f.h);
    g.imageSmoothingEnabled = false;
    g.drawImage(img, f.x, f.y, f.w, f.h, r.x + (r.w - f.w * k) / 2, r.y + (r.h - f.h * k) / 2, f.w * k, f.h * k);
}

// 只給編輯看，不進 PNG
function drawSpacer(g, {x, y, w, h}, across, zoom = 1)
{
    g.save();
    g.strokeStyle = 'rgba(200, 200, 200, .6)';
    g.lineWidth = 1 / zoom;
    g.setLineDash([4 / zoom, 3 / zoom]);
    g.strokeRect(x, y, w, h);
    g.setLineDash([]);
    const length = across ? w : h, half = Math.max(0, length / 2 - 4 / zoom), tip = Math.min(5 / zoom, half, (across ? h : w) / 2);
    g.translate(x + w / 2, y + h / 2);
    if (!across) g.rotate(Math.PI / 2);
    g.beginPath();
    g.moveTo(-half, 0); g.lineTo(half, 0);
    for (const side of [-1, 1]) {g.moveTo(side * (half - tip), -tip); g.lineTo(side * half, 0); g.lineTo(side * (half - tip), tip);}
    g.stroke();
    g.restore();
}

const OUTER = {top: [20, 20, 0, 0], bottom: [0, 0, 20, 20], left: [20, 0, 0, 20], right: [0, 20, 20, 0]};

// 形狀、大小照 src/ui/uicomponents.js 的元件
export function drawPart(g, n, r, picture)
{
    if (n.type === 'spacer') {drawSpacer(g, r, true); return;}
    const {x, y, w, h} = r;
    const bg = backgroundOf(n), radius = Math.min(bg.radius, w / 2, h / 2);
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    const tabs = n.type === 'tabs' && tabLayout(n, r);
    if (tabs) background(g, tabs.page, bg, Math.min(bg.radius, tabs.page.w / 2, tabs.page.h / 2));
    else if (n.type !== 'storage' || n.frame) background(g, r, bg, radius);
    if (radius) {g.beginPath(); g.roundRect(x, y, w, h, tabs ? 0 : radius); g.clip();}
    switch (n.type)
    {
        case 'top': {
            textBox(g, n.text, r);
            if (!n.close) break;
            const size = Math.min(33, w, h), icon = {x: x + w - size, y: y + (h - size) / 2, w: size, h: size};
            picture ? drawImage(g, picture, icon) : drawClose(g, icon);
            break;
        }
        case 'storage': {
            const width = n.column * n.slotSize + (n.column - 1) * n.gap, height = n.row * n.slotSize + (n.row - 1) * n.gap;
            const bar = scrollTrack({...n, contentHeight: 0, space: {top: 0, bottom: 0}, scrollY: 0, children: []}, r);
            const scale = Math.max(0, Math.min(1, (w - bar.area.w - 10) / width, (h - 10) / height));
            const slot = n.slotSize * scale, step = (n.slotSize + n.gap) * scale;
            for (let row = 0; row < n.row; row++) for (let col = 0; col < n.column; col++) box(g, {x: x + 5 + col * step, y: y + 5 + row * step, w: slot, h: slot}, 'SLOT');
            scrollbar(g, bar);
            break;
        }
        case 'matgrid': {
            const {column, row, size, space: p} = n;
            for (let i = 0; i < column * row; i++) box(g, {x: x + p.left + i % column * (size + p.column), y: y + p.top + Math.floor(i / column) * (size + p.row), w: size, h: size}, 'SLOT');
            break;
        }
        case 'slot':
            if (picture) drawImage(g, picture, {x: x + 10, y: y + 10, w: Math.max(1, w - 20), h: Math.max(1, h - 20)});
            break;
        case 'menu': {
            const scrolls = scrollMax(n) > 0, offset = scrollOffset(n);
            const rw = w - MENU_PAD * 2 - (scrolls ? gutter(n) - MENU_PAD : 0);
            n.items.forEach((v, i) => {
                const row = {x: x + MENU_PAD, y: y + MENU_PAD + i * n.rowHeight - offset, w: rw, h: n.rowHeight};
                if (row.y + row.h < y || row.y > y + h) return;
                if (i === n.selected) box(g, row, 'LIGHTGRAY');
                textBox(g, v, row, {align: 'left'});
            });
            if (scrolls) scrollbar(g, scrollTrack(n, r));
            break;
        }
        case 'scroll': scrollbar(g, scrollTrack(n, r)); break;
        case 'slider': {
            const s = sliderLayout(n, r);
            if (s.value)
            {
                background(g, s.value, {color: 'DARK', alpha: 1, strokeColor: 'WHITE', strokeWidth: 2, strokeAlpha: 1}, 10);
                textBox(g, n.value, s.value, {pad: 2, fit: true});
            }
            box(g, s.track, 'DARK', Math.min(s.track.w, s.track.h) / 2);
            box(g, s.knob, 'LIGHT', s.knob.w / 2);
            break;
        }
        case 'tabs':
            n.tabs.forEach((v, i) => {
                if (i === n.current) background(g, tabs.tabs[i], bg, OUTER[n.side]);
                textBox(g, v, tabs.tabs[i], {align: 'left', pad: 10});
            });
            break;
        case 'button': textBox(g, n.text, {x: x + 5, y: y + 5, w: Math.max(1, w - 10), h: Math.max(1, h - 10)}, {pad: 0, fit: true}); break;
        case 'pic': if (picture) drawImage(g, picture, r); break;
        case 'text': textBox(g, n.text, r, {size: n.fontSize, align: n.textAlign, valign: 'top', pad: 0, fit: true}); break;
        case 'note': textBox(g, n.text, r, {align: 'left', size: 14, pad: 6, font: 'system-ui, sans-serif', color: '#eeeeee', leading: v => v * 1.25}); break;
    }
    g.restore();
}

function noteArrow(g, e, all)
{
    const end = endpoint(e.node, all), r = e.rect;
    const center = {x: r.x + r.w / 2, y: r.y + r.h / 2};
    const dx = end.x - center.x, dy = end.y - center.y;
    const k = Math.min(1, 1 / Math.max(Math.abs(dx) / (r.w / 2), Math.abs(dy) / (r.h / 2)));
    const start = {x: center.x + dx * k, y: center.y + dy * k};
    const a = Math.atan2(end.y - start.y, end.x - start.x);
    g.lineWidth = 1.5;
    line(g, start.x, start.y, end.x, end.y);
    for (const angle of [a - .5, a + .5]) line(g, end.x, end.y, end.x - 9 * Math.cos(angle), end.y - 9 * Math.sin(angle));
    g.lineWidth = 1;
}

export function selectionBounds(all, ids)
{
    const rects = topEntries(all.filter(e => e.clip), ids).map(e => e.rect);
    if (!rects.length) return null;
    const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y));
    return {x, y, w: Math.max(...rects.map(r => r.x + r.w)) - x, h: Math.max(...rects.map(r => r.y + r.h)) - y};
}

// 選取範圍裡有零件的寬／高由父零件決定、或有物品格組（大小照格子算）、spacer ＝那個方向不能縮放
export function selectionLock(all, ids)
{
    const locks = topEntries(all, ids).map(e => ['matgrid', 'spacer'].includes(e.node.type) ? {x: true, y: true} : stretched(e.node, e.parent?.node));
    return {x: locks.some(v => v.x), y: locks.some(v => v.y)};
}

export function handles(r, lock = {})
{
    return [
        [-1, -1, 'nwse-resize'], [0, -1, 'ns-resize'], [1, -1, 'nesw-resize'],
        [-1, 0, 'ew-resize'], [1, 0, 'ew-resize'],
        [-1, 1, 'nesw-resize'], [0, 1, 'ns-resize'], [1, 1, 'nwse-resize'],
    ].filter(([sideX, sideY]) => !(sideX && lock.x) && !(sideY && lock.y))
        .map(([sideX, sideY, cursor]) => ({x: r.x + (sideX + 1) * r.w / 2, y: r.y + (sideY + 1) * r.h / 2, sideX, sideY, cursor}));
}

export function handleAt(r, p, zoom, lock)
{
    if (!r) return null;
    const radius = Math.min(8 / zoom, Math.min(r.w, r.h) / 3);
    let closest = null, distance = radius;
    for (const handle of handles(r, lock))
    {
        const d = Math.hypot(p.x - handle.x, p.y - handle.y);
        if (d <= distance) {closest = handle; distance = d;}
    }
    return closest;
}

export function render(g, doc, {background = null, grid = false, gridSize = 10, notes = true, selected = [], zoom = 1, pictures = new Map(), drop = null, guides = false} = {})
{
    const all = entries(doc);
    g.clearRect(0, 0, doc.width, doc.height);
    if (background) {g.fillStyle = background; g.fillRect(0, 0, doc.width, doc.height);}
    for (const e of all.filter(e => e.node.type !== 'note'))
    {
        if (!e.clip || e.node.type === 'spacer' && !guides) continue;
        g.save();
        const r = e.clip;
        g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
        if (e.node.type === 'spacer') drawSpacer(g, e.rect, isAcross(e.parent.node), zoom);
        else drawPart(g, e.node, e.rect, pictures.get(imageOf(e.node)));
        g.restore();
    }
    if (grid)
    {
        const step = Math.max(1, gridSize) * Math.max(1, Math.ceil(5 / (gridSize * zoom)));
        const tile = document.createElement('canvas');
        tile.width = tile.height = step;
        const dots = tile.getContext('2d');
        dots.fillStyle = 'rgba(135, 135, 135, .42)';
        dots.fillRect(0, 0, 1 / zoom, 1 / zoom);
        g.fillStyle = g.createPattern(tile, 'repeat');
        g.fillRect(0, 0, doc.width, doc.height);
    }
    if (notes) for (const e of all.filter(e => e.node.type === 'note' && e.clip))
    {
        noteArrow(g, e, all);
        drawPart(g, e.node, e.rect);
    }
    g.save();
    g.lineWidth = 1 / zoom;
    g.strokeStyle = '#307fe5';
    const chosen = notes ? selected : selected.filter(id => all.find(e => e.node.id === id)?.node.type !== 'note');
    for (const e of all.filter(e => chosen.includes(e.node.id) && e.clip)) g.strokeRect(e.rect.x, e.rect.y, e.rect.w, e.rect.h);
    const bounds = selectionBounds(all, chosen);
    if (bounds)
    {
        g.strokeRect(bounds.x, bounds.y, bounds.w, bounds.h);
        const s = Math.min(7 / zoom, Math.min(bounds.w, bounds.h) / 3);
        g.fillStyle = '#fff'; g.strokeStyle = '#307fe5';
        for (const h of handles(bounds, selectionLock(all, chosen)))
        {
            g.fillRect(h.x - s / 2, h.y - s / 2, s, s);
            g.strokeRect(h.x - s / 2, h.y - s / 2, s, s);
        }
        const e = chosen.length === 1 && all.find(e => e.node.id === chosen[0] && e.node.type === 'note');
        if (e)
        {
            const p = endpoint(e.node, all);
            g.fillStyle = '#307fe5'; g.beginPath(); g.arc(p.x, p.y, 5 / zoom, 0, Math.PI * 2); g.fill();
        }
    }
    if (drop) {g.strokeStyle = '#e5a600'; g.lineWidth = 2 / zoom; g.setLineDash([5 / zoom, 3 / zoom]); g.strokeRect(drop.x, drop.y, drop.w, drop.h);}
    g.restore();
    return all;
}
