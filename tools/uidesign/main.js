import {$, h, status, showWarn, ask} from '../common/dom.js';
import * as FS from '../common/fs.js';
import * as SH from '../common/shell.js';
import * as IC from '../common/icons.js';
import {resizeHeight} from '../common/splitter.js';
import {GM} from '../../src/core/setting.js';
import {ALIGNS} from '../../src/data/uischema.js';
import {PARTS, clone, newSketch, newPart, validateSketch, entries, hit, inRect, clamp, isContainer, canHold, isInside, topEntries, hasLayout, isAcross, layoutSketch, minimumSize,
    contentBox, scrollMax, scrollOffset, childOrigin, endpoint, addPart, removeParts, reparent, copyParts, pasteParts, tabLayout, MENU_PAD, tabOf, setTab, colorHex, resolveColor} from './model.js';
import {drawPart, render, selectionBounds, selectionLock, handleAt, scrollTrack, sliderLayout, imageOf} from './draw.js';

const canvas = $('canvas'), workspace = $('workspace');
const S = {root: null, dir: null, docs: new Map(), current: null, selected: [], folded: new Set(), zoom: 1, fit: true, cx: 0, cy: 0, pan: null,
    clipboard: [], pictures: new Map(), pending: new Map(), gesture: null, dragging: null, drop: null, preview: false, busy: false,
    propertyScope: null, propertyOpen: new Set()};
const serialize = (doc) => JSON.stringify(doc);
const formatJSON = (doc) => JSON.stringify(doc, null, 2) + '\n';
const record = () => S.docs.get(S.current);
const doc = () => record()?.doc;
const all = () => doc() ? entries(doc()) : [];
const selected = () => all().filter(e => S.selected.includes(e.node.id));
const dirty = (r) => r.saved !== serialize(r.doc);
const anyDirty = () => [...S.docs.values()].some(dirty);
const snapGrid = (v) => $('snap').checked ? Math.round(v / gridSize()) * gridSize() : Math.round(v);
const gridSize = () => Math.round(clamp(+$('gridSize').value || 10, 1, 256));
const SPACER_HINT = 'Spacer 只能放在 Panel 或 Tag 視窗裡';
// 目標不能放時，改用它的父零件（拖到 Panel 裡的按鈕上＝放進那個 Panel）
const holder = (e, nodes) => [e, e?.parent].find(t => t && nodes.every(n => canHold(t.node, n))) ?? e;
const shown = (e) => $('annotations').checked || e.node.type !== 'note';

function makeRecord(d, disk = null)
{
    const value = serialize(d);
    return {doc: d, disk, saved: disk === null ? null : value, history: [value], index: 0};
}

function remember(before)
{
    const r = record();
    if (r)
    {
        layoutSketch(r.doc);
        const index = entries(r.doc);
        for (const e of index.filter(e => e.node.type === 'note' && e.node.end.target))
        {
            const p = endpoint(e.node, index);
            Object.assign(e.node.end, {x: Math.round(p.x), y: Math.round(p.y)});
        }
    }
    if (!r || before === serialize(r.doc)) return;
    r.history.splice(r.index + 1);
    r.history.push(serialize(r.doc));
    if (r.history.length > 100) r.history.shift();
    r.index = r.history.length - 1;
}

function edit(fn)
{
    if (!doc()) return;
    const before = serialize(doc());
    fn(doc());
    remember(before);
    update();
}

function undo(step)
{
    const r = record();
    if (!r || r.index + step < 0 || r.index + step >= r.history.length) return;
    r.doc = JSON.parse(r.history[r.index += step]);
    const ids = new Set(all().map(e => e.node.id));
    S.selected = S.selected.filter(id => ids.has(id));
    update();
}

async function directory(create = false)
{
    if (!S.root) throw new Error('請先選擇專案資料夾');
    if (S.dir) return S.dir;
    const docs = await S.root.getDirectoryHandle('docs', {create});
    return S.dir = await docs.getDirectoryHandle('ui-design', {create});
}

async function setRoot(root)
{
    if (S.job) await S.job.catch(() => {});
    if (S.root && await root.isSameEntry(S.root)) return;
    if (anyDirty() && await ask('切換專案', '要放棄尚未儲存的草圖修改嗎？', [['ok', '切換'], ['cancel', '取消']]) !== 'ok') return;
    S.root = root;
    S.dir = null;
    S.docs.clear();
    S.current = null;
    S.selected = [];
    S.folded.clear();
    S.propertyScope = null;
    S.clipboard = [];
    let dir;
    try {dir = await directory();}
    catch (e) {if (e.name !== 'NotFoundError') throw e;}
    if (dir)
    {
        for (const file of (await FS.listDir(dir)).files.filter(f => f.name.endsWith('.json')))
        {
            try
            {
                const disk = await (await file.getFile()).text(), d = validateSketch(JSON.parse(disk), file.name);
                S.docs.set(d.id, makeRecord(d, disk));
            }
            catch (e) {showWarn(`${file.name} 讀取失敗：${e.message}`);}
        }
    }
    S.current = S.docs.keys().next().value ?? null;
    S.fit = true;
    update();
    status(`${S.docs.size} 份草圖 · docs/ui-design/`);
}

function choose(id)
{
    S.current = id;
    S.selected = [];
    S.folded.clear();
    S.fit = true;
    S.preview = false;
    update();
}

function createSketch(copy = false)
{
    if (!S.root) return;
    const fresh = newSketch(`UI 草圖 ${S.docs.size + 1}`);
    const d = copy ? {...clone(doc()), id: fresh.id, name: `${doc().name} 副本`} : fresh;
    S.docs.set(d.id, makeRecord(d));
    choose(d.id);
    status('請在右欄設定草圖名稱與尺寸');
}

async function saveRecord(r)
{
    const dir = await directory(true), filename = `${r.doc.id}.json`;
    const file = await FS.tryFile(dir, filename), disk = file ? await (await file.getFile()).text() : null;
    if (disk !== r.disk && await ask('檔案已修改', `${filename} 已在外部變更，是否覆蓋？`, [['ok', '覆蓋'], ['cancel', '取消']]) !== 'ok') return false;
    const saved = serialize(r.doc), data = formatJSON(r.doc);
    await FS.writeFile(dir, filename, data);
    r.disk = data;
    r.saved = saved;
    status(`已儲存 docs/ui-design/${filename}`);
    return true;
}

async function operation(fn)
{
    if (S.busy) return;
    S.busy = true;
    updateButtons();
    try {await (S.job = fn());}
    catch (e) {showWarn(e.message);}
    finally {S.job = null; S.busy = false; update();}
}

function save()
{
    const r = record();
    if (r) return operation(() => saveRecord(r));
}

function showJSON()
{
    const d = doc();
    if (!d) return;
    $('jsonTitle').textContent = `${d.name} · JSON`;
    $('jsonText').value = formatJSON(d);
    $('jsonText').scrollTop = $('jsonText').scrollLeft = 0;
    $('jsonStatus').textContent = '';
    $('dlgJson').showModal();
}

async function copyJSON()
{
    try
    {
        await navigator.clipboard.writeText($('jsonText').value);
        $('jsonStatus').textContent = '已複製 JSON';
    }
    catch (e) {showWarn(`複製失敗：${e.message}`);}
}

function deleteSketch()
{
    const r = record();
    if (!r) return;
    operation(async () => {
        if (await ask('刪除草圖', `刪除「${r.doc.name}」及其已匯出的 PNG？`, [['ok', '刪除'], ['cancel', '取消']]) !== 'ok') return;
        if (r.disk !== null)
        {
            const dir = await directory();
            for (const name of [`${r.doc.id}.json`, `${r.doc.id}.png`]) if (await FS.tryFile(dir, name)) await FS.removeFile(dir, name);
        }
        S.docs.delete(r.doc.id);
        if (S.current === r.doc.id) choose(S.docs.keys().next().value ?? null);
        status('已刪除草圖');
    });
}

async function picture(key)
{
    if (!key || S.pictures.has(key)) return S.pictures.get(key);
    if (!S.pending.has(key))
    {
        const p = IC.frameOf(key).catch(() => null).then(img => {
            if (S.pending.get(key) === p) {S.pictures.set(key, img); S.pending.delete(key); redraw();}
            return img;
        });
        S.pending.set(key, p);
    }
    return S.pending.get(key);
}

function exportPNG()
{
    const r = record();
    if (!r) return;
    return operation(async () => {
        if (!await saveRecord(r)) return;
        const d = JSON.parse(r.saved), notes = $('annotations').checked;
        const keys = [...new Set(entries(d).map(e => imageOf(e.node)).filter(Boolean))];
        const pictures = new Map(await Promise.all(keys.map(async key => [key, await picture(key)])));
        const out = document.createElement('canvas');
        out.width = d.width; out.height = d.height;
        render(out.getContext('2d'), d, {notes, pictures});
        const blob = await new Promise(resolve => out.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('PNG 產生失敗');
        const filename = `${d.id}.png`;
        await FS.writeFile(await directory(true), filename, blob);
        status(`已匯出 docs/ui-design/${filename}`);
    });
}

function updateButtons()
{
    const r = record(), has = !!r, picked = S.selected.length > 0;
    $('newSketch').disabled = !S.root || S.busy;
    for (const k of ['duplicateSketch', 'deleteSketch', 'save', 'export']) $(k).disabled = !has || S.busy;
    $('showJson').disabled = !has;
    for (const k of ['raise', 'lower', 'remove']) $(k).disabled = !picked || S.preview;
    $('undo').disabled = !r || r.index === 0;
    $('redo').disabled = !r || r.index === r.history.length - 1;
    $('preview').disabled = !has;
    $('preview').classList.toggle('on', S.preview);
    SH.setDirty(anyDirty());
}

function listSketches()
{
    $('sketchList').replaceChildren(...[...S.docs.values()].map(r => h('div', {class: `item ${r.doc.id === S.current ? 'sel' : ''}`, title: `${r.doc.name}\n${r.doc.id}.json`, onclick: () => choose(r.doc.id)},
        h('span', {class: 'tree-name'}, r.doc.name), h('span', {class: 'tree-type'}, `${r.doc.width}×${r.doc.height}`), dirty(r) && h('span', {class: 'dirty'}, '●'))));
}

function select(id, multi = false, reveal = false)
{
    if (reveal) S.preview = false;
    if (id === null) S.selected = [];
    else if (multi) S.selected = S.selected.includes(id) ? S.selected.filter(v => v !== id) : [...S.selected, id];
    else S.selected = [id];
    if (reveal && id && S.selected.includes(id))
    {
        const before = serialize(doc());
        for (let e = all().find(e => e.node.id === id); e?.parent; e = e.parent)
        {
            S.folded.delete(e.parent.node.id);
            if (e.parent.node.type === 'tabs') e.parent.node.current = tabOf(e.node);
            if (e.parent.node.type === 'scroll')
            {
                const current = all(), p = current.find(p => p.node === e.parent.node), target = current.find(p => p.node.id === id);
                const box = contentBox(p), y = target.rect.y;
                const delta = y < box.y ? y - box.y : y >= box.y + box.h ? y - box.y : 0;
                p.node.scrollY = Math.round(clamp(scrollOffset(p.node) + delta, 0, scrollMax(p.node)));
            }
        }
        remember(before);
    }
    update();
}

function tree()
{
    const rows = [];
    const root = h('div', {class: `item ${!S.selected.length ? 'sel' : ''}`, onclick: () => select(null)}, '▣ 畫布');
    bindTreeDrop(root, null);
    if (doc()) rows.push(root);
    const index = all();
    function add(nodes, depth)
    {
        for (const n of nodes)
        {
            const e = index.find(e => e.node === n), kids = !!n.children?.length, folded = S.folded.has(n.id);
            const arrow = h('span', {class: 'tree-arrow', onclick: (ev) => {if (kids) {ev.stopPropagation(); folded ? S.folded.delete(n.id) : S.folded.add(n.id); tree();}}}, kids ? (folded ? '▸' : '▾') : '');
            const detail = [n.name === PARTS[n.type].label ? '' : PARTS[n.type].label, e.parent?.node.type === 'tabs' ? e.parent.node.tabs[tabOf(n)] : ''].filter(Boolean).join(' · ');
            const row = h('div', {class: `item ${S.selected.includes(n.id) ? 'sel' : ''}`, dataset: {id: n.id}, style: `padding-left:${4 + depth * 13}px;${shown(e) && e.active ? '' : 'opacity:.55'}`, draggable: 'true',
                onclick: (ev) => select(n.id, ev.ctrlKey || ev.shiftKey, true)}, arrow, h('span', {class: 'tree-name'}, n.name),
                detail && h('span', {class: 'tree-type'}, detail));
            row.ondragstart = (ev) => {
                if (!S.selected.includes(n.id)) S.selected = [n.id];
                S.dragging = {ids: [...S.selected], hasNote: selected().some(e => e.node.type === 'note'),
                    nodes: topEntries(all(), S.selected).map(e => e.node)};
                ev.dataTransfer.setData('application/x-uidesign-node', n.id);
                ev.dataTransfer.setData('text/plain', n.name);
                ev.dataTransfer.effectAllowed = 'move';
                for (const item of $('tree').querySelectorAll('.item')) item.classList.toggle('sel', S.selected.includes(item.dataset.id));
                properties(); updateButtons(); redraw();
            };
            row.ondragend = endDrop;
            bindTreeDrop(row, e);
            rows.push(row);
            if (kids && !folded) add(n.children, depth + 1);
        }
    }
    if (doc()) add(doc().nodes, 1);
    $('tree').replaceChildren(...rows);
}

function clearTreeDrop()
{
    for (const row of $('tree').querySelectorAll('.drop-target, .drop-before, .drop-after'))
        row.classList.remove('drop-target', 'drop-before', 'drop-after');
}

function treeDestination(row, entry, event)
{
    const target = treeTarget(row, entry, event), nodes = S.dragging?.nodes ?? [{type: S.dragging?.type}];
    return target && !nodes.every(n => canHold(target.parent?.node, n)) ? {blocked: true} : target;
}

function treeTarget(row, entry, event)
{
    const drag = S.dragging;
    if (!drag) return null;
    if (!entry) return {parent:null, mark:'drop-target'};
    if (drag.type) return isContainer(entry.node) ? {parent:entry, mark:'drop-target'} : null;
    if (drag.ids.includes(entry.node.id) || isInside(entry, drag.ids)) return null;
    const rect = row.getBoundingClientRect(), y = (event.clientY - rect.top) / rect.height;
    const before = y < .25, after = y > .75 || !isContainer(entry.node);
    const parent = before || after ? entry.parent : entry;
    if (parent && drag.hasNote) return null;
    if (before || after) return {parent, sibling:entry.node, after:!before, mark:before ? 'drop-before' : 'drop-after'};
    return {parent, mark:'drop-target'};
}

function bindTreeDrop(row, entry)
{
    row.ondragover = event => {
        const target = treeDestination(row, entry, event);
        clearTreeDrop();
        if (!target) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = S.dragging.type ? 'copy' : 'move';
        if (!target.blocked) row.classList.add(target.mark);
    };
    row.ondragleave = event => {
        if (!row.contains(event.relatedTarget)) row.classList.remove('drop-target', 'drop-before', 'drop-after');
    };
    row.ondrop = event => {
        event.preventDefault();
        event.stopPropagation();
        const target = treeDestination(row, entry, event);
        if (target && !target.blocked) treeDrop(target);
        else endDrop();
        if (target?.blocked) showWarn(SPACER_HINT);
    };
}

function treeDrop({parent, sibling, after})
{
    const drag = S.dragging;
    endDrop();
    if (!drag || !doc()) return;
    if (drag.type)
    {
        const o = childOrigin(parent);
        insert(drag.type, {x: o.x + 10, y: o.y + 10}, parent);
    }
    else edit(d => {
        if (!reparent(d, drag.ids, parent, null, {sibling, after})) status('不能將零件移進自己或子零件');
        else if (parent)
        {
            S.folded.delete(parent.node.id);
            if (sibling && parent.node.type === 'tabs') parent.node.current = tabOf(sibling);
        }
    });
}

function endDrop()
{
    S.dragging = S.drop = null;
    clearTreeDrop();
    redraw();
}

function insert(type, point, parent)
{
    if (!doc()) return;
    if (!canHold(parent?.node, {type})) {showWarn(SPACER_HINT); return;}
    S.preview = false;
    edit(d => {
        const o = childOrigin(type === 'note' ? null : parent);
        const p = {x: o.x + snapGrid(point.x - o.x), y: o.y + snapGrid(point.y - o.y)};
        const n = addPart(d, type, p, parent);
        S.selected = [n.id];
        if (parent) S.folded.delete(parent.node.id);
        if (type === 'note') $('annotations').checked = true;
    });
}

function defaultInsert(type)
{
    if (!doc()) return;
    const choice = selected().at(-1);
    const parent = type !== 'note' && holder(isContainer(choice?.node) ? choice : choice?.parent, [{type}]);
    const o = childOrigin(parent);
    const point = parent ? {x: o.x + 10, y: o.y + 10} : {x: Math.max(0, (doc().width - PARTS[type].w) / 2), y: Math.max(0, (doc().height - PARTS[type].h) / 2)};
    insert(type, point, parent);
}

function buildPalette()
{
    for (const [type, p] of Object.entries(PARTS))
    {
        const cv = h('canvas', {width: 76, height: 48}), g = cv.getContext('2d');
        const n = newPart(type, 0, 0), scale = Math.min(68 / n.w, 40 / n.h);
        g.translate((76 - n.w * scale) / 2, (48 - n.h * scale) / 2);
        g.scale(scale, scale);
        drawPart(g, n, {x: 0, y: 0, w: n.w, h: n.h});
        const card = h('button', {class: 'part-card', draggable: 'true', title: `拖入畫布或點一下新增 ${p.label}`, onclick: () => defaultInsert(type)}, cv, p.label);
        card.ondragstart = (e) => {S.dragging = {type}; e.dataTransfer.setData('application/x-uidesign-part', type); e.dataTransfer.effectAllowed = 'copy';};
        card.ondragend = endDrop;
        $('palette').append(card);
    }
}

// key＝草圖 JSON 裡的完整路徑，hover 欄位名顯示；沒有對應的 key＝null
function field(label, key, control) {return h('label', {class: 'field'}, h('span', {title: key ?? undefined}, label), control);}
function input(label, key, value, change, type = 'text', min, max, step = 1)
{
    return field(label, key, h('input', {type, value, min, max, step: type === 'number' ? step : undefined, onchange: (e) => {
        const v = type === 'number' ? +e.target.value : e.target.value;
        if (type === 'number' && (!e.target.value || !Number.isFinite(v))) {e.target.value = value; return;}
        if (type === 'number')
        {
            const limited = clamp(v, min ?? -100000, max ?? 100000);
            change(step === 1 ? Math.round(limited) : limited);
        }
        else change(v);
    }}));
}
function area(label, key, value, change) {return field(label, key, h('textarea', {value, onchange: (e) => change(e.target.value)}));}
const named = (options) => options.map(([v, lab]) => [v, `${lab} ${v}`]);
function dropdown(label, key, value, options, change)
{
    const el = h('select', {onchange: (e) => change(e.target.value)}, options.map(([v, lab]) => h('option', {value: v}, lab)));
    el.value = value;
    return field(label, key, el);
}
const bool = (label, key, value, change) => field(label, key, h('input', {type: 'checkbox', checked: value, onchange: (e) => change(e.target.checked)}));

const ALIGN_LABEL = {left:'左', center:'中', right:'右', top:'上', bottom:'下'};
const alignLabel = v => v === 'center' ? '置中' : v.split('-').map(k => ALIGN_LABEL[k]).join('');
const PROPERTY_GROUPS = {geometry:'位置與尺寸', appearance:'外觀', hierarchy:'階層', layout:'排版', settings:'零件設定', memo:'備註'};

function appearanceFields(n)
{
    const bg = n.bg, set = k => v => edit(() => {bg[k] = v;});
    const swatch = value => h('span', {class:'swatch', style:value === undefined ? undefined : `background-color:${colorHex(value)}`});
    const color = (label, k) => {
        const value = bg[k], custom = typeof value === 'number', hex = colorHex(value);
        const select = h('select', {'aria-label':`${label}來源`, title:hex,
            onchange:e => set(k)(e.target.value === '' ? resolveColor(value) : e.target.value)},
            Object.keys(GM.COLOR).map(name => h('option', {value:name, title:colorHex(name)}, swatch(name), name)),
            h('option', {value:''}, swatch(custom ? value : undefined), custom ? `自訂 ${hex}` : '自訂顏色…'));
        select.value = custom ? '' : value;
        // select 要排在 input 前面：外層是 label，點欄位名會觸發第一個控制項
        return field(label, `bg.${k}`, h('div', {class:'color-field'}, select, custom
            ? h('input', {type:'color', class:'swatch', title:'選擇自訂顏色', 'aria-label':label, value:hex, onchange:e => set(k)(parseInt(e.target.value.slice(1), 16))})
            : swatch(value)));
    };
    const alpha = (label, k) => input(label, `bg.${k}`, bg[k], set(k), 'number', 0, 1, .01);
    return [
        color('填色', 'color'), alpha('Alpha', 'alpha'),
        input('邊框厚度', 'bg.strokeWidth', bg.strokeWidth, set('strokeWidth'), 'number', 0, 4096),
        color('邊框顏色', 'strokeColor'), alpha('邊框 Alpha', 'strokeAlpha'),
        input('圓角半徑', 'bg.radius', bg.radius, set('radius'), 'number', 0, 4096),
    ];
}

function geometryLabel(n)
{
    return `(${n.x ?? 0},${n.y ?? 0},${n.w ?? n.width},${n.h ?? n.height})`;
}

function setPropertyGroup(group, open)
{
    group.open = open;
    if (open) S.propertyOpen.add(group.dataset.group);
    else S.propertyOpen.delete(group.dataset.group);
}

function setAllPropertyGroups(open)
{
    for (const group of $('properties').querySelectorAll('.property-group')) setPropertyGroup(group, open);
}

function renderPropertyGroups(panel, name, geometry, groups)
{
    const sections = [];
    for (const [key, label] of Object.entries(PROPERTY_GROUPS))
    {
        const rows = groups[key];
        if (!rows?.length) continue;
        const summary = h('summary', null, h('span', null, label),
            key === 'geometry' && h('span', {id:'geometrySummary', class:'geometry-summary'}, geometryLabel(geometry)));
        const group = h('details', {class:'property-group', dataset:{group:key}, open:S.propertyOpen.has(key)},
            summary, h('div', {class:'group-fields'}, rows));
        summary.onclick = event => {
            event.preventDefault();
            setPropertyGroup(group, !group.open);
        };
        sections.push(group);
    }
    panel.replaceChildren(name, ...sections);
}

function properties()
{
    const d = doc(), picks = selected();
    const panel = $('properties');
    const scope = JSON.stringify([d?.id, picks.map(e => e.node.id)]);
    if (S.propertyScope !== scope)
    {
        S.propertyScope = scope;
        S.propertyOpen.clear();
    }
    $('expandProperties').disabled = $('collapseProperties').disabled = !d || picks.length > 1;
    if (!d) {$('propertiesTitle').textContent = '草圖屬性'; panel.replaceChildren(); return;}
    if (!picks.length)
    {
        $('propertiesTitle').textContent = '草圖屬性';
        const set = (k) => v => edit(() => {d[k] = v;});
        renderPropertyGroups(panel, h('div', {class:'property-name'}, input('名稱', 'name', d.name, set('name')), h('div', {class:'hint'}, `檔案 ${d.id}.json`)), d, {
            geometry:[input('寬度', 'width', d.width, set('width'), 'number', 32, 4096), input('高度', 'height', d.height, set('height'), 'number', 32, 4096)],
            memo:[area('設計備註', 'memo', d.memo, set('memo'))],
        });
        return;
    }
    $('propertiesTitle').textContent = picks.length === 1 ? `${PARTS[picks[0].node.type].label} 屬性` : `選取 ${picks.length} 個零件`;
    if (picks.length > 1)
    {
        panel.replaceChildren(h('div', {class: 'hint'}, '拖曳選取範圍移動或縮放，Ctrl+C/V 複製貼上。'), h('button', {onclick: () => copy(true)}, '複製零件'), h('button', {onclick: remove}, '刪除零件'));
        return;
    }
    const e = picks[0], n = e.node;
    const set = (k) => v => edit(() => {n[k] = v;});
    const num = (label, k, min = 0, max = 4096) => input(label, k, n[k], set(k), 'number', min, max);
    const positioned = hasLayout(e.parent?.node);
    const fixed = (label, k, title) => field(label, k, h('input', {type: 'number', value: n[k], readonly: true, title}));
    const pos = (label, k) => positioned ? fixed(label, k, '由父零件的排版計算') : num(label, k, -4096);
    const sized = (label, k) => n.type === 'matgrid' ? fixed(label, k, '照格子自動計算') : num(`設定${label}`, k, 8);
    const spaces = (list) => list.map(([label, k]) => input(label, `space.${k}`, n.space[k], v => edit(() => {n.space[k] = v;}), 'number', 0, 4096));
    const PADS = [['上內距', 'top'], ['下內距', 'bottom'], ['左內距', 'left'], ['右內距', 'right']];
    const hierarchy = [], layout = [], rows = [];
    if (e.parent?.node.type === 'tabs') hierarchy.push(dropdown('所屬頁籤', 'tab', tabOf(n), e.parent.node.tabs.map((v, i) => [i, v]), v => edit(() => {setTab(n, +v); e.parent.node.current = +v;})));
    if (n.type !== 'note')
    {
        const containers = all().filter(c => isContainer(c.node) && c.node !== n && !isInside(c, [n.id]) && canHold(c.node, n));
        hierarchy.push(dropdown('父零件', null, e.parent?.node.id || '', [...(canHold(null, n) ? [['', '畫布']] : []), ...containers.map(c => [c.node.id, c.node.name])], id => edit(() => {
            reparent(d, [n.id], containers.find(c => c.node.id === id));
            S.folded.delete(id);
        })));
    }
    if (hasLayout(n))
    {
        if (n.type === 'panel') layout.push(dropdown('排版方向', 'orientation', n.orientation, named([['x', '水平'], ['y', '垂直']]), set('orientation')));
        layout.push(...spaces([...PADS, ['子零件間距', 'item']]));
    }
    if (n.type === 'matgrid') layout.push(...spaces([...PADS, ['左右格距', 'column'], ['上下格距', 'row']]));
    if (n.type === 'spacer') layout.push(input('分配比例', 'proportion', n.proportion, set('proportion'), 'number', .1, 100, .1));
    else if (positioned && n.type !== 'note')
        layout.push(bool('撐滿交叉方向', 'expand', n.expand, set('expand')), input('分配比例（0＝不分）', 'proportion', n.proportion, set('proportion'), 'number', 0, 100, .1),
            dropdown('在父零件裡對齊', 'align', n.align, named(ALIGNS.map(v => [v, alignLabel(v)])), set('align')));
    if ('text' in n) rows.push(area('文字', 'text', n.text, set('text')));
    switch (n.type)
    {
        case 'top': rows.push(bool('關閉按鈕', 'close', n.close, set('close'))); break;
        case 'storage': rows.push(num('欄數', 'column', 1, 40), num('列數', 'row', 1, 40), num('格子大小', 'slotSize', 1, 512), num('格距', 'gap', 0, 128), bool('顯示外框', 'frame', n.frame, set('frame'))); break;
        case 'matgrid': rows.push(num('欄數', 'column', 1, 40), num('列數', 'row', 1, 40), num('格子大小', 'size', 8, 512)); break;
        case 'menu': rows.push(area('選單項目（每行一項）', 'items', n.items.join('\n'), v => edit(() => {n.items = v.split('\n'); n.selected = clamp(n.selected, -1, n.items.length - 1); n.scrollY = scrollOffset(n);})), num('列高', 'rowHeight', 8, 256), input('選中項目（1 起算）', 'selected', n.selected + 1, v => set('selected')(v - 1), 'number', 0, n.items.length), num('捲動位置', 'scrollY', 0, scrollMax(n))); break;
        case 'scroll': rows.push(num('內容高度', 'contentHeight', 8, 16384), num('捲動位置', 'scrollY', 0, scrollMax(n))); break;
        case 'slider': rows.push(num('數值（%）', 'value', 0, 100), dropdown('方向', 'direction', n.direction, named([['horizontal', '水平'], ['vertical', '垂直']]), set('direction'))); break;
        case 'tabs': rows.push(area('頁籤（每行一頁）', 'tabs', n.tabs.join('\n'), v => edit(() => {n.tabs = v.split('\n').filter(Boolean); if (!n.tabs.length) n.tabs = ['頁籤']; n.current = clamp(n.current, 0, n.tabs.length - 1); for (const child of n.children) setTab(child, clamp(tabOf(child), 0, n.tabs.length - 1));})), dropdown('目前頁籤', 'current', n.current, n.tabs.map((v, i) => [i, v]), v => set('current')(+v)), dropdown('頁籤位置', 'side', n.side, named([['top', '上'], ['bottom', '下'], ['left', '左'], ['right', '右']]), set('side'))); break;
        case 'slot':
        case 'pic': rows.push(field('圖片', 'image', h('div', {class: 'pic-field'}, h('input', {value: n.image, onchange: ev => set('image')(ev.target.value.trim())}), h('button', {onclick: async () => {const key = await IC.pickIcon(n.image); if (key !== null && doc() === d) set('image')(key);}}, '選圖')))); break;
        case 'text': rows.push(num('字級', 'fontSize', 6, 128), dropdown('文字對齊', 'textAlign', n.textAlign, named([['left', '靠左'], ['center', '置中'], ['right', '靠右']]), set('textAlign'))); break;
        case 'note': {
            const p = endpoint(n, all());
            const targets = all().filter(e => e.node.type !== 'note');
            rows.push(dropdown('綁定零件', 'end.target', n.end.target || '', [['', '自由定位'], ...targets.map(t => [t.node.id, t.node.name])], id => edit(() => {n.end = {...p}; if (id) {const r = targets.find(t => t.node.id === id).rect; n.end = {x: r.x + r.w / 2, y: r.y + r.h / 2, target: id, fx: .5, fy: .5};}})),
                input('端點 X', 'end.x', Math.round(p.x), v => edit(() => {n.end = {x: v, y: Math.round(p.y)};}), 'number', -4096, 8192), input('端點 Y', 'end.y', Math.round(p.y), v => edit(() => {n.end = {x: Math.round(p.x), y: v};}), 'number', -4096, 8192));
            break;
        }
    }
    renderPropertyGroups(panel, input('名稱', 'name', n.name, set('name')), n, {
        geometry:n.type !== 'spacer' && [pos('X', 'x'), pos('Y', 'y'), ...(n.type === 'note' ? [num('寬度', 'w', 8), num('高度', 'h', 8)] : [sized('寬度', 'width'), sized('高度', 'height')])],
        appearance:n.type !== 'spacer' && appearanceFields(n), hierarchy, layout, settings:rows, memo:[area('功能備註', 'memo', n.memo, set('memo'))],
    });
}

function fitZoom()
{
    if (doc() && S.fit)
    {
        S.zoom = clamp(Math.min((workspace.clientWidth - 48) / doc().width, (workspace.clientHeight - 48) / doc().height), .05, 20);
        S.cx = doc().width / 2; S.cy = doc().height / 2;
    }
}

function redraw()
{
    const d = doc();
    if (!d) return;
    fitZoom();
    const density = Math.max(1, Math.min(S.zoom * devicePixelRatio, 4096 / d.width, 4096 / d.height));
    const w = Math.round(d.width * density), h = Math.round(d.height * density);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    canvas.style.width = `${d.width * S.zoom}px`; canvas.style.height = `${d.height * S.zoom}px`;
    canvas.style.left = `${workspace.clientWidth / 2 - S.cx * S.zoom}px`;
    canvas.style.top = `${workspace.clientHeight / 2 - S.cy * S.zoom}px`;
    $('zoomLabel').textContent = `${Math.round(S.zoom * 100)}%`;
    const index = all();
    for (const key of new Set(index.map(e => imageOf(e.node)))) if (key && !S.pictures.has(key)) picture(key);
    const summary = $('geometrySummary');
    if (summary)
    {
        const value = geometryLabel(index.find(e => S.selected.includes(e.node.id))?.node ?? d);
        if (summary.textContent !== value) summary.textContent = value;
    }
    const g = canvas.getContext('2d');
    g.setTransform(w / d.width, 0, 0, h / d.height, 0, 0);
    render(g, d, {background: '#303236', grid: $('grid').checked, gridSize: gridSize(), notes: $('annotations').checked,
        selected: S.preview ? [] : S.selected, zoom: S.zoom, pictures: S.pictures, drop: S.drop, guides: !S.preview});
}

function update()
{
    const d = doc();
    $('currentName').textContent = d ? `${d.name} · ${d.width}×${d.height}` : 'UI 草圖';
    $('empty').hidden = !!d;
    $('empty').textContent = S.root ? '按左欄 ＋ 新增 UI 草圖' : '選擇專案資料夾，再新增一份 UI 草圖。';
    $('stage').hidden = !d;
    listSketches(); tree(); properties(); updateButtons(); redraw();
}

function point(e)
{
    const r = canvas.getBoundingClientRect();
    return {x: (e.clientX - r.left) * doc().width / r.width, y: (e.clientY - r.top) * doc().height / r.height};
}

function remove()
{
    edit(d => {removeParts(d, S.selected); S.selected = [];});
}

function order(step)
{
    edit(() => {
        const picks = topEntries(all(), S.selected);
        if (step > 0) picks.reverse();
        for (const e of picks)
        {
            const i = e.nodes.indexOf(e.node);
            let j = i + step;
            if (e.parent?.node.type === 'tabs')
                while (j >= 0 && j < e.nodes.length && tabOf(e.nodes[j]) !== tabOf(e.node)) j += step;
            if (j >= 0 && j < e.nodes.length && !S.selected.includes(e.nodes[j].id)) [e.nodes[i], e.nodes[j]] = [e.nodes[j], e.nodes[i]];
        }
    });
}

function copy(duplicate = false)
{
    if (!doc() || !S.selected.length) return;
    S.clipboard = copyParts(doc(), S.selected);
    if (duplicate) paste();
    else status(`已複製 ${S.clipboard.length} 個零件`);
}

function paste()
{
    if (!S.clipboard.length) return;
    let count = 0;
    edit(d => {
        const ids = pasteParts(d, S.clipboard, gridSize());
        count = ids.length;
        if (count) S.selected = ids;
    });
    if (count < S.clipboard.length) showWarn(`${SPACER_HINT}，有 ${S.clipboard.length - count} 個沒有貼上`);
}

function moveBy(dx, dy)
{
    edit(() => {
        for (const e of topEntries(all(), S.selected))
            if (!hasLayout(e.parent?.node)) {e.node.x += dx; e.node.y += dy;}
    });
}

function startGesture(e, info)
{
    S.gesture = {before: serialize(doc()), start: point(e), ...info};
    if (info.kind === 'move' || info.kind === 'resize')
    {
        const index = all();
        S.gesture.geometry = index.map(e => ({node: e.node, x: e.node.x, y: e.node.y, w: e.node.w, h: e.node.h, width: e.node.width, height: e.node.height, scrollY: e.node.scrollY, tab: e.node.tab}));
        const lists = [doc().nodes, ...index.filter(e => isContainer(e.node)).map(e => e.node.children)];
        S.gesture.orders = lists.map(nodes => ({nodes, original: [...nodes]}));
    }
    canvas.setPointerCapture(e.pointerId);
}

function restoreGeometry(g)
{
    for (const {node, scrollY, tab, ...rect} of g.geometry)
    {
        Object.assign(node, rect);
        if (scrollY !== undefined) node.scrollY = scrollY;
        setTab(node, tab);
    }
    for (const {nodes, original} of g.orders) nodes.splice(0, nodes.length, ...original);
}

function dragTarget(p, ids = [])
{
    return hit(all().filter(e => isContainer(e.node) && !isInside(e, ids)), p, {notes: false, exclude: ids});
}

function reorderWithinLayout(parts, p, parent)
{
    if (!hasLayout(parent)) return;
    const moving = parts.map(part => part.node), horizontal = isAcross(parent);
    const samePage = n => parent.type !== 'tabs' || tabOf(n) === tabOf(moving[0]);
    if (!moving.every(n => parent.children.includes(n) && samePage(n))) return;
    const siblings = all().filter(e => e.parent?.node === parent && !moving.includes(e.node) && samePage(e.node));
    const next = siblings.find(e => horizontal ? p.x < e.rect.x + e.rect.w / 2 : p.y < e.rect.y + e.rect.h / 2);
    const nodes = parent.children;
    for (const n of moving) nodes.splice(nodes.indexOf(n), 1);
    const index = next ? nodes.indexOf(next.node) : siblings.length ? nodes.indexOf(siblings.at(-1).node) + 1 : nodes.length;
    nodes.splice(index, 0, ...moving);
}

function moveGesture(g, p, e)
{
    const first = g.parts[0];
    if (!first) return;
    const dx = p.x - g.start.x, dy = p.y - g.start.y;
    if (!g.moved && Math.hypot(dx, dy) * S.zoom < 3) return;
    g.moved = true;
    restoreGeometry(g);
    const mx = dx ? snapGrid(first.x + dx) - first.x : 0, my = dy ? snapGrid(first.y + dy) - first.y : 0;
    const ids = g.parts.map(part => part.node.id);
    const over = dragTarget(p, ids), target = holder(over, g.parts.map(part => part.node));
    const sameParent = g.parts.every(part => part.parent === first.parent);
    const withinLayout = sameParent && hasLayout(first.parent) && over && isInside(over, [first.parent.id]);
    const reparenting = !g.keepParent && !e.shiftKey && g.parts.every(part => part.node.type !== 'note') &&
        (!sameParent || target?.node !== first.parent) && (e.altKey || !withinLayout);
    g.blocked = reparenting && !g.parts.every(part => canHold(target?.node, part.node));
    if (g.blocked) {g.target = S.drop = null; layoutSketch(doc()); return;}
    g.target = reparenting ? target : null;
    S.drop = reparenting ? target?.rect ?? {x:0, y:0, w:doc().width, h:doc().height} : null;
    if (reparenting)
    {
        const origin = childOrigin(target);
        const positions = new Map(g.parts.map(part => [part.node.id, {
            x: origin.x + snapGrid(part.rect.x + mx - origin.x),
            y: origin.y + snapGrid(part.rect.y + my - origin.y),
        }]));
        reparent(doc(), ids, target, positions);
        reorderWithinLayout(g.parts, p, target?.node);
    }
    else
    {
        if (sameParent) reorderWithinLayout(g.parts, p, first.parent);
        for (const part of g.parts)
            if (!hasLayout(part.parent)) {part.node.x = part.x + mx; part.node.y = part.y + my;}
    }
    layoutSketch(doc());
}

function gestureParts(index)
{
    return topEntries(index.filter(e => e.clip), S.selected).map(e => ({node: e.node, parent: e.parent?.node, rect: {...e.rect}, x: e.node.x, y: e.node.y, w: e.node.w, h: e.node.h}));
}

// 外框被子零件蓋滿時左鍵只抓得到子零件，右鍵不看點到誰，一律移動已選取的
function grabSelected(e, p)
{
    const index = all().filter(shown);
    if (!index.some(v => S.selected.includes(v.node.id) && v.clip && inRect(p, v.clip) && inRect(p, v.rect))) return;
    startGesture(e, {kind: 'move', keepParent: true, parts: gestureParts(index)});
    canvas.style.cursor = 'move';
}

function selectCanvas(e, p)
{
    const index = all().filter(shown), picks = selected().filter(shown);
    const note = picks.length === 1 && picks[0].node.type === 'note' && picks[0].node;
    if (note)
    {
        const end = endpoint(note, index);
        if (Math.hypot(p.x - end.x, p.y - end.y) <= 9 / S.zoom) {startGesture(e, {kind: 'endpoint', node: note}); return;}
    }
    const bounds = selectionBounds(index, S.selected);
    const handle = handleAt(bounds, p, S.zoom, selectionLock(index, S.selected));
    if (handle)
    {
        const parts = gestureParts(index);
        for (const part of parts) part.min = minimumSize(part.node);
        canvas.style.cursor = handle.cursor;
        startGesture(e, {kind: 'resize', handle, bounds, parts});
        return;
    }
    const found = hit(index, p);
    if (!found) {select(null); return;}
    if (e.shiftKey || e.ctrlKey) {select(found.node.id, true); return;}
    if (!S.selected.includes(found.node.id)) select(found.node.id);
    startGesture(e, {kind: 'move', parts: gestureParts(index), altClickParent: e.altKey ? found.parent?.node.id : null});
}

function setSlider(n, r, p)
{
    const {from, to} = sliderLayout(n, r), vertical = n.direction === 'vertical';
    const v = clamp(((vertical ? p.y : p.x) - from) / Math.max(1, to - from), 0, 1);
    n.value = Math.round((vertical ? 1 - v : v) * 100);
}

function setScroll(n, r, p)
{
    const {thumb, track} = scrollTrack(n, r);
    n.scrollY = Math.round(clamp((p.y - track.y - thumb.h / 2) / Math.max(1, track.h - thumb.h), 0, 1) * scrollMax(n));
}

function previewDown(e, p)
{
    const found = hit(all(), p, {notes: false});
    if (!found) return;
    const {node: n, rect: r} = found;
    if (n.type === 'tabs')
    {
        const page = tabLayout(n, r).tabs.findIndex(tab => inRect(p, tab));
        if (page >= 0) edit(() => {n.current = page;});
    }
    else if (n.type === 'slider') {startGesture(e, {kind: 'slider', node: n, rect: r}); setSlider(n, r, p); redraw();}
    else if (['menu', 'scroll'].includes(n.type))
    {
        if (scrollMax(n) && inRect(p, scrollTrack(n, r).area)) {startGesture(e, {kind: 'scroll', node: n, rect: r}); setScroll(n, r, p); redraw();}
        else if (n.type === 'menu') edit(() => {n.selected = clamp(Math.floor((p.y - r.y - MENU_PAD + scrollOffset(n)) / n.rowHeight), 0, n.items.length - 1);});
    }
}

canvas.onpointerdown = (e) => {
    if (!doc() || ![0, 2].includes(e.button)) return;
    e.preventDefault(); canvas.focus();
    const p = point(e);
    if (e.button === 2) {if (!S.preview) grabSelected(e, p);}
    else if (S.preview) previewDown(e, p);
    else selectCanvas(e, p);
};

canvas.onpointermove = (e) => {
    const g = S.gesture;
    if (!g)
    {
        const index = doc() && !S.preview ? all().filter(shown) : [], bounds = selectionBounds(index, S.selected);
        canvas.style.cursor = bounds ? handleAt(bounds, point(e), S.zoom, selectionLock(index, S.selected))?.cursor ?? '' : '';
        return;
    }
    const p = point(e), dx = p.x - g.start.x, dy = p.y - g.start.y;
    if (g.kind === 'endpoint') g.node.end = {x: snapGrid(p.x), y: snapGrid(p.y)};
    else if (g.kind === 'move') moveGesture(g, p, e);
    else if (g.kind === 'resize')
    {
        restoreGeometry(g);
        const b = g.bounds;
        const {sideX, sideY} = g.handle;
        const minW = Math.ceil(Math.max(...g.parts.map(part => b.w * part.min.w / part.w)));
        const minH = Math.ceil(Math.max(...g.parts.map(part => b.h * part.min.h / part.h)));
        const w = sideX && dx ? Math.max(minW, snapGrid(b.w + dx * sideX)) : b.w;
        const h = sideY && dy ? Math.max(minH, snapGrid(b.h + dy * sideY)) : b.h;
        const sx = w / b.w, sy = h / b.h;
        const ox = sideX < 0 ? b.w - w : 0, oy = sideY < 0 ? b.h - h : 0;
        for (const part of g.parts)
        {
            if (sideX && dx)
            {
                const x = part.x + ox + (part.rect.x - b.x) * (sx - 1);
                part.node.x = Math.round(x);
                part.node[part.node.type === 'note' ? 'w' : 'width'] = Math.max(part.min.w, Math.round(x + part.w * sx) - part.node.x);
            }
            if (sideY && dy)
            {
                const y = part.y + oy + (part.rect.y - b.y) * (sy - 1);
                part.node.y = Math.round(y);
                part.node[part.node.type === 'note' ? 'h' : 'height'] = Math.max(part.min.h, Math.round(y + part.h * sy) - part.node.y);
            }
        }
        layoutSketch(doc());
    }
    else if (g.kind === 'slider') setSlider(g.node, g.rect, p);
    else if (g.kind === 'scroll') setScroll(g.node, g.rect, p);
    redraw();
};

function finishGesture(e, cancel = false)
{
    const g = S.gesture;
    if (!g) return;
    S.gesture = null;
    S.drop = null;
    canvas.style.cursor = '';
    if (cancel) record().doc = JSON.parse(g.before);
    else
    {
        if (g.kind === 'move' && g.moved)
        {
            moveGesture(g, point(e), e);
            if (g.target) S.folded.delete(g.target.node.id);
            S.drop = null;
        }
        else if (g.kind === 'move' && !g.moved && g.altClickParent)
        {
            select(g.altClickParent);
            return;
        }
        if (g.kind === 'endpoint')
        {
            const p = point(e), target = hit(all(), p, {notes: false});
            if (target) g.node.end = {x: Math.round(p.x), y: Math.round(p.y), target: target.node.id, fx: clamp((p.x - target.rect.x) / target.rect.w, 0, 1), fy: clamp((p.y - target.rect.y) / target.rect.h, 0, 1)};
        }
        remember(g.before);
    }
    update();
    if (!cancel && g.blocked) showWarn(SPACER_HINT);
}
canvas.onpointerup = finishGesture;
canvas.onpointercancel = (e) => finishGesture(e, true);
canvas.onlostpointercapture = (e) => finishGesture(e, true);
// 右鍵拖到畫布外才放開時，選單事件會落在別的元素上，所以看按下的位置
let pressed = null;
addEventListener('pointerdown', e => {pressed = e.target;}, true);
addEventListener('contextmenu', e => {if (workspace.contains(e.target) || workspace.contains(pressed)) e.preventDefault();});
canvas.ondblclick = (e) => {
    if (S.preview) return;
    const found = hit(all().filter(shown), point(e));
    if (found && 'text' in found.node)
    {
        select(found.node.id);
        const group = $('properties').querySelector('[data-group="settings"]');
        setPropertyGroup(group, true);
        group.querySelector('textarea')?.focus();
    }
};

canvas.ondragover = (e) => {
    if (!doc() || !S.dragging?.type) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    const type = S.dragging.type, parent = type !== 'note' && holder(dragTarget(point(e)), [{type}]);
    S.drop = canHold(parent?.node, {type}) ? parent?.rect ?? null : null;
    redraw();
};
canvas.ondragleave = () => {S.drop = null; redraw();};
canvas.ondrop = (e) => {
    const type = S.dragging?.type;
    if (!type || !doc()) return;
    e.preventDefault();
    const p = point(e), parent = holder(dragTarget(p), [{type}]);
    endDrop(); insert(type, p, parent);
};

workspace.addEventListener('wheel', (e) => {
    if (!doc()) return;
    e.preventDefault();
    if (S.gesture || S.pan) return;
    if (S.preview && !e.ctrlKey)
    {
        const p = point(e);
        const scroll = all().reverse().find(e => ['scroll', 'menu'].includes(e.node.type) && inRect(p, e.rect) && inRect(p, e.clip));
        if (scroll)
        {
            edit(() => {scroll.node.scrollY = Math.round(clamp(scrollOffset(scroll.node) + e.deltaY / S.zoom, 0, scrollMax(scroll.node)));});
            return;
        }
    }
    if (e.deltaY) setZoom(S.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e);
}, {passive: false});

workspace.addEventListener('pointerdown', e => {
    if (doc() && e.button === 0 && e.target !== canvas && !S.preview) {select(null); return;}
    if (!doc() || e.button !== 1 || S.gesture) return;
    e.preventDefault();
    canvas.style.cursor = '';
    S.fit = false;
    S.pan = {x: e.clientX, y: e.clientY, cx: S.cx, cy: S.cy};
    workspace.classList.add('panning');
    workspace.setPointerCapture(e.pointerId);
});
workspace.addEventListener('pointermove', e => {
    if (!S.pan) return;
    S.cx = S.pan.cx - (e.clientX - S.pan.x) / S.zoom;
    S.cy = S.pan.cy - (e.clientY - S.pan.y) / S.zoom;
    redraw();
});
function finishPan()
{
    S.pan = null;
    workspace.classList.remove('panning');
}
workspace.addEventListener('pointerup', finishPan);
workspace.addEventListener('pointercancel', finishPan);
workspace.addEventListener('lostpointercapture', finishPan);
workspace.addEventListener('auxclick', e => {if (e.button === 1) e.preventDefault();});

function setZoom(zoom, event = null)
{
    if (!doc()) return;
    const value = clamp(zoom, .05, 20);
    if (event)
    {
        const r = workspace.getBoundingClientRect();
        const x = event.clientX - r.left - workspace.clientWidth / 2, y = event.clientY - r.top - workspace.clientHeight / 2;
        S.cx += x / S.zoom - x / value;
        S.cy += y / S.zoom - y / value;
    }
    S.fit = false;
    S.zoom = value;
    redraw();
}

$('newSketch').onclick = () => createSketch();
$('duplicateSketch').onclick = () => createSketch(true);
$('deleteSketch').onclick = deleteSketch;
$('save').onclick = save;
$('showJson').onclick = showJSON;
$('copyJson').onclick = copyJSON;
$('export').onclick = exportPNG;
$('undo').onclick = () => undo(-1);
$('redo').onclick = () => undo(1);
$('remove').onclick = remove;
$('raise').onclick = () => order(1);
$('lower').onclick = () => order(-1);
$('expandTree').onclick = () => {S.folded.clear(); tree();};
$('collapseTree').onclick = () => {S.folded = new Set(all().filter(e => e.node.children?.length).map(e => e.node.id)); tree();};
$('expandProperties').onclick = () => setAllPropertyGroups(true);
$('collapseProperties').onclick = () => setAllPropertyGroups(false);
$('zoomIn').onclick = () => setZoom(S.zoom * 1.2);
$('zoomOut').onclick = () => setZoom(S.zoom / 1.2);
$('zoomOne').onclick = () => setZoom(1);
$('fit').onclick = () => {S.fit = true; redraw();};
$('preview').onclick = () => {S.preview = !S.preview; update();};
for (const k of ['grid', 'snap', 'gridSize', 'annotations']) $(k).onchange = () => {
    if (k === 'gridSize') $('gridSize').value = gridSize();
    if (k === 'annotations' && !$('annotations').checked) S.selected = S.selected.filter(id => all().find(e => e.node.id === id)?.node.type !== 'note');
    update();
};

addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && k === 's') {e.preventDefault(); document.activeElement?.blur(); save(); return;}
    if (e.target.matches?.('input, textarea, select, option') || !doc()) return;
    if (ctrl && k === 'z') {e.preventDefault(); undo(e.shiftKey ? 1 : -1);}
    else if (ctrl && k === 'y') {e.preventDefault(); undo(1);}
    else if (!S.preview)
    {
        if (ctrl && k === 'c') {e.preventDefault(); copy();}
        else if (ctrl && k === 'v') {e.preventDefault(); paste();}
        else if (ctrl && k === 'd') {e.preventDefault(); copy(true);}
        else if (k === 'delete' && S.selected.length) {e.preventDefault(); remove();}
        else if (k === 'escape') select(null);
        else if (k.startsWith('arrow') && S.selected.length)
        {
            e.preventDefault(); const step = e.shiftKey ? gridSize() : 1;
            moveBy(k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0, k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0);
        }
    }
});

new ResizeObserver(redraw).observe(workspace);
resizeHeight($('sketchList'), 'sketches', 200, $('tree'), {min: 60});
resizeHeight($('palette'), 'palette', 360, $('properties'), {min: 65, restMin: 80});
IC.onReload(() => {S.pictures.clear(); S.pending.clear(); redraw();});
SH.onProject(root => setRoot(root).catch(e => {showWarn(e.message); update();}));
buildPalette(); update();

window.__uidesign = {S, setRoot, createSketch, edit, undo, save, exportPNG, insert, select, choose, copy, paste, redraw, entries, doc};
