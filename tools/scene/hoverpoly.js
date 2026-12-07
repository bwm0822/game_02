// prefab 的 hover 多邊形外框（hoverPoly，相對錨點 [[x,y]…]）對話框：底圖＝勾選的 png 零件照 prefab 合成、zone 淡藍虛線參考；
// 多邊形操作同編輯圖片（poly.js），頂點吸整數 px、Shift 吸世界格線交點、Ctrl 鎖 45°。見 docs/prefab.md「hover 多邊形」
import {h} from '../common/dom.js';
import {panzoom, createView, zoomField, centerBtn, center} from '../common/panzoom.js';
import {polyTool, snap45, toInt} from './poly.js';
import {partImg} from './tiled.js';
import {defaultImgs} from '../../src/core/prefab.js';

const LS_GRID = 'tools.scene.cutGrid';      // 格線開關／間距跟編輯圖片共用
const ls = {
    get: (k) => {try {return localStorage.getItem(k);} catch {return null;}},
    set: (k, v) => {try {localStorage.setItem(k, v);} catch { /* 私密視窗 */ }},
};
const view = createView('tools.scene.hoverPolyView');
const FILE = 'file:';

let dlg = null;

// pf：prefab（草稿）；title；world＝{ax, ay}（選中實例的錨點世界座標，格線對齊世界格子；沒有＝錨點在格子交點）
// → {poly: [[x,y]…]｜null（清掉）}｜null（取消）
export async function hoverPolyDialog({pf, title, world})
{
    dlg ??= document.body.appendChild(h('dialog', {id: 'dlgHoverPoly'}));
    // png 零件（照 depth 排）＋圖
    const def = new Set(defaultImgs(pf));
    const list = (pf.parts ?? []).map((p, i) => ({p, i})).filter(({p}) => p.img)
        .sort((a, b) => (a.p.depth ?? 0) - (b.p.depth ?? 0) || a.i - b.i);
    const imgs = await Promise.all(list.map(({p}) => partImg(p.img)));
    const layers = list.map(({p, i}, k) => ({p, i, r: imgs[k], on: def.has(p)}));

    const S = {P: pf.hoverPoly?.length >= 3 ? {pts: pf.hoverPoly.map(([x, y]) => ({x, y})), closed: true} : null, err: null};
    const gs = (() => {try {return JSON.parse(ls.get(LS_GRID)) ?? {};} catch {return {};}})();
    const G = {on: !!gs.on, step: gs.step > 0 ? gs.step : 32};
    const undo = [], redo = [];
    const snap = () => ({P: S.P && {...S.P, pts: S.P.pts.map(p => ({...p}))}});
    const commit = (before = snap()) => {undo.push(before); redo.length = 0;};
    const cv = h('canvas', {class: 'cutcv'}), g = cv.getContext('2d');
    const msg = h('span', {class: 'cutmsg'});
    const tol = () => 8 / pz.K;
    let shiftOn = false;
    const showShift = (v) => {if (v !== shiftOn) {shiftOn = v; draw();}};

    // 零件四角（相對錨點，畫法同 renderThumb）
    const corners = ({p, r}) => {
        const k = p.img.startsWith(FILE) ? (p.pct ?? 100) / 100 : 1;
        const kx = (p.flip ? -1 : 1) * (p.sx ?? 1) * k, ky = (p.sy ?? 1) * k;
        const a = (p.angle ?? 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), ox = p.ox ?? 0.5, oy = p.oy ?? 1;
        return [[-ox, -oy], [1 - ox, -oy], [-ox, 1 - oy], [1 - ox, 1 - oy]].map(([u, v]) => {
            const lx = u * r.f.w * kx, ly = v * r.f.h * ky;
            return {x: (p.x ?? 0) + lx * cos - ly * sin, y: (p.y ?? 0) + lx * sin + ly * cos};
        });
    };
    // 置中範圍：所有 png（含沒勾的）、zone、多邊形、錨點的聯集；畫布原點＝它的中心 C
    const bounds = () => {
        const ps = [{x: 0, y: 0}, ...layers.filter(l => l.r).flatMap(corners), ...(S.P?.pts ?? [])];
        const z = pf.zone;
        if (z) ps.push({x: z.x, y: z.y}, {x: z.x + z.w, y: z.y + z.h});
        const xs = ps.map(q => q.x), ys = ps.map(q => q.y);
        return {x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys)};
    };
    const B0 = bounds(), C = {x: Math.round((B0.x0 + B0.x1) / 2), y: Math.round((B0.y0 + B0.y1) / 2)};
    // 世界格線：線在 錨點座標 u，u + ax ≡ 0 (mod step)
    const off = {x: world?.ax ?? 0, y: world?.ay ?? 0};
    const lineSnap = (v, o) => Math.round((v + o) / G.step) * G.step - o;
    const place = (p, from, e) => toInt(e.shiftKey ? {x: lineSnap(p.x, off.x), y: lineSnap(p.y, off.y)} : e.ctrlKey && from ? snap45(from, p) : p);
    const poly = polyTool({S, tol, place, snap, commit});
    const clear = h('button', {type: 'button', dataset: {k: 'clear'}, title: '拿掉多邊形（確定後回到照 png／zone 方框描）',
        onclick: () => {if (!S.P) return; commit(); S.P = null; S.err = null; draw();}}, '清掉');

    const draw = () => {
        const {K, cw, ch, o} = pz.begin(g, (gg, w, hh) => {gg.fillStyle = '#202226'; gg.fillRect(0, 0, w, hh);});
        g.translate(-C.x, -C.y);
        g.imageSmoothingEnabled = K < 2;
        for (const l of layers)
        {
            if (!l.on || !l.r) continue;
            const {p, r} = l, k = p.img.startsWith(FILE) ? (p.pct ?? 100) / 100 : 1;
            g.save();
            g.translate(p.x ?? 0, p.y ?? 0);
            g.rotate((p.angle ?? 0) * Math.PI / 180);
            g.scale((p.flip ? -1 : 1) * (p.sx ?? 1) * k, (p.sy ?? 1) * k);
            g.drawImage(r.img, r.f.x, r.f.y, r.f.w, r.f.h, -(p.ox ?? 0.5) * r.f.w, -(p.oy ?? 1) * r.f.h, r.f.w, r.f.h);
            g.restore();
        }
        const vx0 = -o.x / K + C.x, vx1 = (cw - o.x) / K + C.x, vy0 = -o.y / K + C.y, vy1 = (ch - o.y) / K + C.y;
        g.lineWidth = 1 / K;
        if ((G.on || shiftOn) && G.step * K >= 3)
        {
            g.strokeStyle = 'rgba(160,160,160,.5)';
            g.beginPath();
            for (let u = lineSnap(vx0, off.x) - G.step; u <= vx1; u += G.step) {g.moveTo(u, vy0); g.lineTo(u, vy1);}
            for (let v = lineSnap(vy0, off.y) - G.step; v <= vy1; v += G.step) {g.moveTo(vx0, v); g.lineTo(vx1, v);}
            g.stroke();
        }
        const z = pf.zone;
        if (z)
        {
            g.setLineDash([4 / K, 4 / K]);
            g.strokeStyle = 'rgba(120,180,255,.7)';
            g.strokeRect(z.x, z.y, z.w, z.h);
            g.setLineDash([]);
        }
        // 錨點準星
        const r = 6 / K;
        g.strokeStyle = '#fa4';
        g.lineWidth = 1.5 / K;
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.moveTo(-r * 1.8, 0); g.lineTo(r * 1.8, 0);
        g.moveTo(0, -r * 1.8); g.lineTo(0, r * 1.8);
        g.stroke();
        poly.paint(g, K, '#fff');
        const P = S.P;
        clear.disabled = !P;
        msg.textContent = S.err ?? (P?.closed ? `外框 ${P.pts.length} 點` : P ? '還沒閉合（點第一點或雙擊）' : '沒有多邊形＝確定後拿掉 hoverPoly（照 png／方框描）');
    };
    const pz = panzoom(cv, {frame: () => {
        const B = bounds();
        return {w: 2.4 * Math.max(C.x - B.x0, B.x1 - C.x, 16), h: 2.4 * Math.max(C.y - B.y0, B.y1 - C.y, 16)};
    }, redraw: draw, view});
    const raw = (e) => {const p = pz.toWorld(e); return {x: p.x + C.x, y: p.y + C.y};};

    cv.onpointerdown = (e) => {
        if (e.button !== 0) return;
        if (e.isTrusted) cv.setPointerCapture(e.pointerId);
        S.err = null;
        poly.down(raw(e), e);
        draw();
    };
    cv.onpointermove = (e) => {
        if (pz.panning) return;
        showShift(e.shiftKey);
        if (poly.move(raw(e), e)) draw();
    };
    cv.onpointerup = () => poly.up();

    const step = (from, to) => {
        if (!from.length) return;
        to.push(snap());
        ({P: S.P} = from.pop());
        S.err = null;
        draw();
    };
    dlg.onkeyup = (e) => {if (e.key === 'Shift') showShift(false);};
    dlg.onkeydown = (e) => {
        if (e.key === 'Shift') showShift(true);
        if (e.target.matches('input, select, textarea')) return;
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {e.preventDefault(); (k === 'y' || e.shiftKey) ? step(redo, undo) : step(undo, redo);}
        else if (poly.key(e)) draw();
    };

    const saveGrid = () => ls.set(LS_GRID, JSON.stringify(G));
    const ok = h('button', {type: 'button', dataset: {k: 'ok'}}, '確定');
    const cancel = h('button', {type: 'button'}, '取消');
    const layerRow = (l) => h('label', {class: 'row2', title: l.r ? '' : '圖不存在'},
        h('input', {type: 'checkbox', checked: l.on, dataset: {k: `layer${l.i}`}, onchange: (e) => {l.on = e.target.checked; draw();}}),
        `#${l.i + 1} ${l.p.img.replace(/^file:.*\//, '')}`,
        h('span', {class: 'dim'}, [l.p.look && ` look:${l.p.look}`, l.p.off && ' 停用', !l.r && ' ⚠'].filter(Boolean).join('')));
    dlg.replaceChildren(
        h('div', {class: 'title'}, title),
        h('div', {class: 'cutbody'},
            h('div', {class: 'cutview'}, cv),
            h('div', {class: 'cutside'},
                h('div', {class: 'row2'}, zoomField(view), centerBtn(view, '放回中央、倍率剛好裝滿')),
                h('div', {class: 'row2'},
                    h('label', null, h('input', {type: 'checkbox', checked: G.on, dataset: {k: 'grid'}, onchange: (e) => {G.on = e.target.checked; saveGrid(); draw();}}), '格線'),
                    h('label', null, '間距 ', h('input', {type: 'number', min: 1, step: 1, class: 'n', value: G.step, dataset: {k: 'gridStep'}, onchange: (e) => {
                        const v = Math.round(Number(e.target.value));
                        if (v > 0) {G.step = v; saveGrid(); draw();} else e.target.value = G.step;
                    }})),
                    h('span', {class: 'dim'}, world ? '對齊世界格子' : '錨點在格子交點')),
                h('div', {class: 'sec'}, '底圖（只影響這裡看到的）'),
                ...(layers.length ? layers.map(layerRow) : [h('div', {class: 'dim'}, '沒有 png 零件')]),
                h('div', {class: 'row2'}, clear),
                h('div', {class: 'hint'}, '畫 hover 時的外框（遊戲裡框線＋hover「外框＋填色」時半透明填色，取代照 png 描）；觸發範圍還是 zone（淡藍虛線）。',
                    '座標相對錨點（橘色準星），頂點吸整數 px；按住 Shift＝吸最近的格線交點（沒勾格線也吸）。',
                    '點第一點或雙擊閉合、Ctrl 鎖 45°；閉合後拖頂點、點邊插點；指著頂點按 Del 刪點、Backspace 退一點；Ctrl+Z／Y 復原；滾輪縮放、中鍵平移'))),
        h('div', {class: 'row2 buttons'}, msg, h('span', {class: 'grow'}), ok, cancel));

    dlg.__hp = {S, layers, toClient: (x, y) => {
        const rc = cv.getBoundingClientRect(), o = pz.o;
        return {clientX: rc.left + o.x + (x - C.x) * pz.K, clientY: rc.top + o.y + (y - C.y) * pz.K};
    }};
    return new Promise(res => {
        const done = (v) => {
            dlg.onkeydown = dlg.onkeyup = null;
            dlg.close();
            res(v);
        };
        ok.onclick = () => {
            if (S.P && !S.P.closed) {S.err = '多邊形還沒閉合（不要就按「清掉」）'; return draw();}
            done({poly: S.P ? poly.pts() : null});
        };
        cancel.onclick = () => done(null);
        dlg.oncancel = (e) => {e.preventDefault(); if (!poly.dragging()) done(null);};
        dlg.showModal();
        draw();
        requestAnimationFrame(() => center(view));
    });
}
