// 編輯圖片對話框：改圖框（補透明邊／裁掉）＋可選的手繪切割（圈內／圈外兩張）；頂點、圖框都吸整數像素；
// 1px 對齊＝像素中心在多邊形內才算圈內，不反鋸齒，兩張疊回去＝原圖。座標一律是原圖像素（圖框 fr＝四邊各往外幾 px，負＝裁掉）
// 見 docs/scene-tool.md「編輯圖片」
import {h} from '../common/dom.js';
import {panzoom, createView, zoomField, centerBtn, center} from '../common/panzoom.js';

const LS_PV = 'tools.scene.cutPreview', LS_FRONT = 'tools.scene.cutInFront', LS_GRID = 'tools.scene.cutGrid';
const ls = {
    get: (k) => {try {return localStorage.getItem(k);} catch {return null;}},
    set: (k, v) => {try {localStorage.setItem(k, v);} catch { /* 私密視窗 */ }},
};
const GRID_K = 8;           // 放大到幾倍以上畫像素格線
const TINT = [60, 130, 255, 0.55];
const view = createView('tools.scene.cutView');
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const CURSOR = {nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize'};

// 圈內的像素：掃描線，像素中心 (x+.5, y+.5) 在多邊形內（奇偶規則）＝1
export function cutMask(W, H, pts)
{
    const M = new Uint8Array(W * H), n = pts.length;
    for (let y = 0; y < H; y++)
    {
        const cy = y + 0.5, xs = [];
        for (let i = 0; i < n; i++)
        {
            const a = pts[i], b = pts[(i + 1) % n];
            if ((a[1] <= cy) !== (b[1] <= cy)) xs.push(a[0] + (cy - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2)
        {
            const x0 = Math.max(0, Math.ceil(xs[k] - 0.5)), x1 = Math.min(W, Math.ceil(xs[k + 1] - 0.5));
            for (let x = x0; x < x1; x++) M[y * W + x] = 1;
        }
    }
    return M;
}

// keep＝1：只留圈內（mask 內）；keep＝0：只留圈外
export function cutPiece(src, M, keep)
{
    const W = src.width, H = src.height;
    const c = Object.assign(document.createElement('canvas'), {width: W, height: H}), g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    const img = g.getImageData(0, 0, W, H), d = img.data;
    for (let i = 0; i < W * H; i++) if (M[i] !== keep) d[i * 4 + 3] = 0;
    g.putImageData(img, 0, 0);
    return c;
}

// 套圖框：新圖 (W+l+r)×(H+t+b)，原圖畫在 (l,t)
export function framed(src, fr)
{
    const c = Object.assign(document.createElement('canvas'), {width: src.width + fr.l + fr.r, height: src.height + fr.t + fr.b});
    c.getContext('2d').drawImage(src, fr.l, fr.t);
    return c;
}

// 輸出：[一張]｜[圈內, 圈外]（都是套好圖框的尺寸）
export function editPieces(src, {pts, fr})
{
    const C = framed(src, fr);
    if (!pts) return [C];
    const M = cutMask(C.width, C.height, pts.map(([x, y]) => [x + fr.l, y + fr.t]));
    return [cutPiece(C, M, 1), cutPiece(C, M, 0)];
}

// 不透明像素的外框 → 圖框（四邊往內縮）；全透明＝null
function contentFrame(src)
{
    const W = src.width, H = src.height, d = src.getContext('2d').getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    {
        if (!d[(y * W + x) * 4 + 3]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : {l: -x0, t: -y0, r: x1 + 1 - W, b: y1 + 1 - H};
}

// 對齊世界格子的格線位置（原圖像素）：world＝{ax, ay, sx, sy, flip, ox, oy}（沒角度），沒有＝從圖片 (0,0) 開始
function gridLines(world, W, H, G)
{
    if (!world) return {x: {u0: 0, step: G}, y: {u0: 0, step: G}};
    const sx = Math.abs(world.sx) || 1, sy = Math.abs(world.sy) || 1;
    const u0 = world.flip ? W - world.ox * W - (0 - world.ax) / sx : world.ox * W + (0 - world.ax) / sx;
    const v0 = world.oy * H + (0 - world.ay) / sy;
    return {x: {u0, step: G / sx}, y: {u0: v0, step: G / sy}};
}

// Ctrl：從 from 出發的方向鎖在 45° 的倍數（游標投影到那條線上）
function snap45(from, p)
{
    const dx = p.x - from.x, dy = p.y - from.y, a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
    const c = Math.cos(a), s = Math.sin(a), t = dx * c + dy * s;
    return {x: from.x + t * c, y: from.y + t * s};
}
const grid = (p) => ({x: Math.round(p.x), y: Math.round(p.y)});

let dlg = null;

// src：要編的圖（canvas，已經照 pct 縮好）；base：原圖名（不含 .png）；dir：預設存檔資料夾；dirPicker(cur, onPick)→資料夾樹元素；
// world：格線對齊世界格子用的擺放（沒有＝從圖片左上角）；check：async ({names, dir}) → 錯誤字串｜null
// → {pts: [[x,y]…]｜null, fr: {l,t,r,b}, names: [一張]｜[圈內, 圈外], dir, inFront}｜null（取消）
export function cutDialog({src, title, base, dir, dirPicker, world, check})
{
    dlg ??= document.body.appendChild(h('dialog', {id: 'dlgCut'}));
    const W = src.width, H = src.height;
    const S = {P: null, F: {l: 0, t: 0, r: 0, b: 0}, err: null, dir};
    let pv = ['src', 'in', 'out'].includes(ls.get(LS_PV)) ? ls.get(LS_PV) : 'src';
    const gs = (() => {try {return JSON.parse(ls.get(LS_GRID)) ?? {};} catch {return {};}})();
    const G = {on: !!gs.on, step: gs.step > 0 ? gs.step : 32};
    const undo = [], redo = [];
    const snap = () => ({P: S.P && {...S.P, pts: S.P.pts.map(p => ({...p}))}, F: {...S.F}});
    const commit = (before = snap()) => {undo.push(before); redo.length = 0;};
    const cv = h('canvas', {class: 'cutcv'}), g = cv.getContext('2d');
    const msg = h('span', {class: 'cutmsg'});
    const tol = () => 8 / pz.K;
    const pts2 = () => S.P.pts.map(p => [p.x, p.y]);
    const box = () => ({x0: -S.F.l, y0: -S.F.t, x1: W + S.F.r, y1: H + S.F.b});
    // 把手畫在圖框外 10 螢幕 px（角落留給切割頂點點得到）
    const handlePt = (k) => {
        const B = box(), mx = (B.x0 + B.x1) / 2, my = (B.y0 + B.y1) / 2, d = 10 / pz.K;
        return {x: k.includes('w') ? B.x0 - d : k.includes('e') ? B.x1 + d : mx, y: k.includes('n') ? B.y0 - d : k.includes('s') ? B.y1 + d : my};
    };
    let hover = null;
    // 按住 Shift＝格線暫時畫出來（沒勾也畫）
    let shiftOn = false;
    const showShift = (v) => {if (v !== shiftOn) {shiftOn = v; draw();}};

    // 預覽：多邊形變了才重算
    let pvKey = null, pvCv = null;
    const pvImg = () => {
        if (!S.P?.closed) return src;
        const key = `${pv}|${JSON.stringify(pts2())}`;
        if (key === pvKey) return pvCv;
        const M = cutMask(W, H, pts2());
        pvKey = key;
        return (pvCv = pv === 'in' ? cutPiece(src, M, 1) : pv === 'out' ? cutPiece(src, M, 0) : tinted(src, M));
    };

    const nums = Object.fromEntries(['t', 'b', 'l', 'r'].map(k => [k, h('input', {type: 'number', step: 1, class: 'n', dataset: {k: `fr-${k}`}, onchange: (e) => {
        const v = Math.round(Number(e.target.value) || 0), f = {...S.F, [k]: v};
        if (W + f.l + f.r < 1 || H + f.t + f.b < 1) {S.err = '圖框最小 1×1'; return draw();}
        commit();
        S.F = f;
        S.err = null;
        draw();
    }})]));
    const size = h('span', {class: 'dim'});
    const one = h('input', {size: 24, value: `${base}-edit`, dataset: {k: 'name'}});
    const nIn = h('input', {size: 24, value: `${base}-in`, dataset: {k: 'nameIn'}});
    const nOut = h('input', {size: 24, value: `${base}-out`, dataset: {k: 'nameOut'}});
    const rowOne = h('label', null, '檔名 ', one, '.png');
    const rowIn = h('label', null, '圈內 ', nIn, '.png'), rowOut = h('label', null, '圈外 ', nOut, '.png');
    let inFront = ls.get(LS_FRONT) === '1';
    const front = h('div', {class: 'row2'}, '圈內排在 ',
        ...[[false, '後面'], [true, '前面']].map(([v, t]) => h('label', null, h('input', {type: 'radio', name: 'cutFront', checked: inFront === v, dataset: {k: v ? 'inFront' : 'inBack'}, onchange: () => {inFront = v; ls.set(LS_FRONT, v ? '1' : '0');}}), t)));
    const dirTxt = h('span', {class: 'dim', style: 'word-break: break-all'});
    const tree = h('div', {class: 'treebox', hidden: true, style: 'width: auto; height: 200px'});
    const pickBtn = h('button', {type: 'button', dataset: {k: 'pickDir'}, onclick: () => {
        tree.hidden = !tree.hidden;
        if (!tree.hidden) tree.replaceChildren(dirPicker(S.dir, (v) => {S.dir = v; dirTxt.textContent = `存到 ${v}/`;}));
    }}, '選資料夾…');
    dirTxt.textContent = `存到 ${S.dir}/`;

    const draw = () => {
        const {K, cw, ch, o} = pz.begin(g, (gg, w, hh) => {gg.fillStyle = '#202226'; gg.fillRect(0, 0, w, hh);});
        const B = box();
        g.translate(-W / 2, -H / 2);
        g.imageSmoothingEnabled = K < 2;
        g.drawImage(pvImg(), 0, 0);
        // 圖框外（會被裁掉的）蓋暗
        g.fillStyle = 'rgba(0,0,0,.6)';
        g.beginPath();
        g.rect(0, 0, W, H);
        g.rect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
        g.fill('evenodd');
        // 看得到的範圍（原圖座標）
        const vx0 = -o.x / K + W / 2, vx1 = (cw - o.x) / K + W / 2, vy0 = -o.y / K + H / 2, vy1 = (ch - o.y) / K + H / 2;
        const ax0 = Math.min(0, B.x0), ax1 = Math.max(W, B.x1), ay0 = Math.min(0, B.y0), ay1 = Math.max(H, B.y1);
        g.lineWidth = 1 / K;
        if (K >= GRID_K)
        {
            const x0 = Math.max(ax0, Math.floor(vx0)), x1 = Math.min(ax1, Math.ceil(vx1));
            const y0 = Math.max(ay0, Math.floor(vy0)), y1 = Math.min(ay1, Math.ceil(vy1));
            g.strokeStyle = 'rgba(255,255,255,.12)';
            g.beginPath();
            for (let x = x0; x <= x1; x++) {g.moveTo(x, y0); g.lineTo(x, y1);}
            for (let y = y0; y <= y1; y++) {g.moveTo(x0, y); g.lineTo(x1, y);}
            g.stroke();
        }
        if (G.on || shiftOn)
        {
            const L = gridLines(world, W, H, G.step);
            const x0 = vx0, x1 = vx1, y0 = vy0, y1 = vy1;
            g.strokeStyle = 'rgba(160,160,160,.5)';
            g.beginPath();
            if (L.x.step * K >= 3) for (let u = L.x.u0 + Math.ceil((x0 - L.x.u0) / L.x.step) * L.x.step; u <= x1; u += L.x.step) {g.moveTo(u, y0); g.lineTo(u, y1);}
            if (L.y.step * K >= 3) for (let v = L.y.u0 + Math.ceil((y0 - L.y.u0) / L.y.step) * L.y.step; v <= y1; v += L.y.step) {g.moveTo(x0, v); g.lineTo(x1, v);}
            g.stroke();
        }
        g.setLineDash([4 / K, 4 / K]);
        g.strokeStyle = 'rgba(255,255,255,.35)';
        g.strokeRect(0, 0, W, H);
        g.strokeStyle = '#fc4';
        g.strokeRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
        g.setLineDash([]);
        const P = S.P;
        if (P)
        {
            g.strokeStyle = '#4af';
            g.lineWidth = 1.5 / K;
            g.beginPath();
            [...P.pts, ...(!P.closed && P.cursor ? [P.cursor] : [])].forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
            if (P.closed) g.closePath();
            g.stroke();
            if (P.closed && P.edge != null)
            {
                const a = P.pts[P.edge], b = P.pts[(P.edge + 1) % P.pts.length];
                g.lineWidth = 3 / K;
                g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
            }
            g.lineWidth = 1 / K;
            g.fillStyle = '#fff';
            g.strokeStyle = '#000';
            P.pts.forEach((p, i) => {
                const r = (i === P.vert || (i === 0 && !P.closed && P.cursor && nearFirst(P.cursor)) ? 5 : 3) / K;
                g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
                g.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
            });
        }
        // 圖框把手（黃底黑框；畫多邊形中不作用＝不畫）
        g.lineWidth = 1 / K;
        g.strokeStyle = '#000';
        if (!drawing()) for (const k of HANDLES)
        {
            const p = handlePt(k), r = (k === hover ? 5 : 4) / K;
            g.fillStyle = k === hover ? '#fff' : '#fc4';
            g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
            g.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
        }
        for (const k in nums) if (document.activeElement !== nums[k]) nums[k].value = S.F[k];
        size.textContent = `→ ${B.x1 - B.x0}×${B.y1 - B.y0}`;
        const cut = !!S.P;
        rowOne.hidden = cut;
        rowIn.hidden = rowOut.hidden = front.hidden = !cut;
        msg.textContent = S.err ?? (P?.closed ? `切割 ${P.pts.length} 點（圈內／圈外兩張）` : P ? '還沒閉合（點第一點或雙擊）' : '沒切割＝存一張；點頂點圍出圈內就是切成兩張');
    };
    // 置中裝滿：原圖＋圖框的聯集（世界原點＝原圖中心）
    const pz = panzoom(cv, {frame: () => {
        const B = box();
        return {w: 2.2 * Math.max(W / 2 - Math.min(0, B.x0), Math.max(W, B.x1) - W / 2), h: 2.2 * Math.max(H / 2 - Math.min(0, B.y0), Math.max(H, B.y1) - H / 2)};
    }, redraw: draw, view});
    // 多邊形畫到一半：點擊都是加頂點，把手不作用
    const drawing = () => !!S.P && !S.P.closed;
    const handleAt = (p) => drawing() ? null : HANDLES.find(k => {const q = handlePt(k); return Math.abs(q.x - p.x) < tol() && Math.abs(q.y - p.y) < tol();}) ?? null;

    const raw = (e) => {const p = pz.toWorld(e); return {x: p.x + W / 2, y: p.y + H / 2};};
    const nearFirst = (p) => S.P.pts.length >= 3 && Math.hypot(S.P.pts[0].x - p.x, S.P.pts[0].y - p.y) < tol();
    const vertexAt = (p) => S.P.pts.findIndex(v => Math.hypot(v.x - p.x, v.y - p.y) < tol());
    const edgeAt = (p) => {
        const n = S.P.pts.length;
        let best = null;
        for (let i = 0; i < n; i++)
        {
            const a = S.P.pts[i], b = S.P.pts[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
            const t = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
            const q = {x: a.x + t * dx, y: a.y + t * dy}, d = Math.hypot(p.x - q.x, p.y - q.y);
            if (d < tol() && (!best || d < best.d)) best = {i, q, d};
        }
        return best;
    };
    // Shift＝吸最近的格線（沒勾格線也吸），再吸整數像素
    const lineSnap = (v, L) => L.u0 + Math.round((v - L.u0) / L.step) * L.step;
    const gridSnap = (p) => {const L = gridLines(world, W, H, G.step); return {x: lineSnap(p.x, L.x), y: lineSnap(p.y, L.y)};};
    // 新頂點：Shift 吸格線交點、Ctrl 從 from 鎖 45°（Shift 優先），再吸整數像素
    const place = (p, from, e) => grid(e.shiftKey ? gridSnap(p) : e.ctrlKey && from ? snap45(from, p) : p);

    // 拖圖框邊：吸整數像素、最少 1px、不翻面
    const dragFrame = (k, p, d, e) => {
        const raw0 = {x: p.x + (k.includes('w') ? d : k.includes('e') ? -d : 0), y: p.y + (k.includes('n') ? d : k.includes('s') ? -d : 0)};
        const q = grid(e.shiftKey ? gridSnap(raw0) : raw0), f = {...S.F};
        if (k.includes('w')) f.l = Math.min(-q.x, W + f.r - 1);
        if (k.includes('e')) f.r = Math.max(q.x - W, 1 - W - f.l);
        if (k.includes('n')) f.t = Math.min(-q.y, H + f.b - 1);
        if (k.includes('s')) f.b = Math.max(q.y - H, 1 - H - f.t);
        if (Object.keys(f).every(x => f[x] === S.F[x])) return false;
        S.F = f;
        return true;
    };

    let drag = null;
    cv.onpointerdown = (e) => {
        if (e.button !== 0) return;
        if (e.isTrusted) cv.setPointerCapture(e.pointerId);
        const p = raw(e), P = S.P;
        S.err = null;
        const hk = handleAt(p);
        if (hk) {drag = {frame: hk, before: snap(), d: 10 / pz.K}; return draw();}
        if (!P) {commit(); const q = place(p, null, e); S.P = {pts: [q], closed: false, cursor: q};}
        else if (!P.closed)
        {
            commit();
            if ((e.detail >= 2 && P.pts.length >= 3) || nearFirst(p)) P.closed = true;
            else P.pts.push(place(p, P.pts.at(-1), e));
        }
        else
        {
            const i = vertexAt(p);
            if (i >= 0) drag = {i, before: snap()};
            else
            {
                const hit = edgeAt(p);
                if (hit)
                {
                    commit();
                    P.pts.splice(hit.i + 1, 0, grid(hit.q));
                    P.edge = null;
                    drag = {i: hit.i + 1};
                }
            }
        }
        draw();
    };
    cv.onpointermove = (e) => {
        if (pz.panning) return;
        const p = raw(e), P = S.P;
        if (drag?.frame)
        {
            const before = drag.before;
            showShift(e.shiftKey);
            if (!dragFrame(drag.frame, p, drag.d, e)) return;
            if (before) {commit(before); drag.before = null;}
            return draw();
        }
        showShift(e.shiftKey);
        const hk = drag ? null : handleAt(p);
        cv.style.cursor = hk ? CURSOR[hk] : '';
        if (hk !== hover) {hover = hk; if (!P) draw();}
        if (!P) return;
        if (drag)
        {
            if (drag.before) {commit(drag.before); drag.before = null;}
            const n = P.pts.length, q = place(p, P.pts[(drag.i - 1 + n) % n], e);
            if (q.x === P.pts[drag.i].x && q.y === P.pts[drag.i].y) return;
            P.pts[drag.i] = q;
        }
        else if (!P.closed) {P.cursor = place(p, P.pts.at(-1), e); const v = vertexAt(p); P.vert = v >= 0 ? v : null;}
        else {const v = vertexAt(p); P.vert = v >= 0 ? v : null; P.edge = v < 0 ? edgeAt(p)?.i ?? null : null;}
        draw();
    };
    cv.onpointerup = () => {drag = null;};

    const step = (from, to) => {
        if (!from.length) return;
        to.push(snap());
        ({P: S.P, F: S.F} = from.pop());
        S.err = null;
        draw();
    };
    dlg.onkeyup = (e) => {if (e.key === 'Shift') showShift(false);};
    dlg.onkeydown = (e) => {
        if (e.key === 'Shift') showShift(true);
        if (e.target.matches('input, select, textarea')) return;
        const k = e.key.toLowerCase(), P = S.P;
        if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {e.preventDefault(); (k === 'y' || e.shiftKey) ? step(redo, undo) : step(undo, redo);}
        else if (!P || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
        // 指著頂點＝刪那點；沒指著：Backspace（沒閉合時 Del 也一樣）退最後一點，已閉合先解開
        else if (P.vert != null)
        {
            e.preventDefault();
            if (P.closed && P.pts.length <= 3) {S.err = '多邊形最少要 3 點'; return draw();}
            commit();
            P.pts.splice(P.vert, 1);
            P.vert = null;
            if (!P.pts.length) S.P = null;
            draw();
        }
        else if (e.key === 'Backspace' || !P.closed)
        {
            e.preventDefault();
            commit();
            if (P.closed) P.closed = false;
            else if (P.pts.length > 1) P.pts.pop();
            else S.P = null;
            draw();
        }
    };

    const radio = (v, t) => h('label', null, h('input', {type: 'radio', name: 'cutPv', value: v, checked: pv === v, onchange: () => {pv = v; ls.set(LS_PV, v); draw();}}), t);
    const saveGrid = () => ls.set(LS_GRID, JSON.stringify(G));
    const ok = h('button', {type: 'button'}, '確定');
    const cancel = h('button', {type: 'button'}, '取消');
    const fit = h('button', {type: 'button', dataset: {k: 'fit'}, title: '四邊縮到不透明像素的外框', onclick: () => {
        const f = contentFrame(src);
        if (!f) {S.err = '整張都是透明的'; return draw();}
        commit();
        S.F = f;
        S.err = null;
        draw();
    }}, '裁到內容');
    const lab = (t, k) => h('label', null, t, ' ', nums[k]);
    dlg.replaceChildren(
        h('div', {class: 'title'}, title),
        h('div', {class: 'cutbody'},
            h('div', {class: 'cutview'}, cv),
            h('div', {class: 'cutside'},
                h('div', {class: 'row2'}, '看 ', radio('src', '原圖＋圈內'), radio('in', '圈內'), radio('out', '圈外')),
                h('div', {class: 'row2'}, zoomField(view), centerBtn(view, '圖放回中央、倍率剛好裝滿'), h('span', {class: 'dim'}, `${W}×${H}`)),
                h('div', {class: 'row2'},
                    h('label', null, h('input', {type: 'checkbox', checked: G.on, dataset: {k: 'grid'}, onchange: (e) => {G.on = e.target.checked; saveGrid(); draw();}}), '格線'),
                    h('label', null, '間距 ', h('input', {type: 'number', min: 1, step: 1, class: 'n', value: G.step, dataset: {k: 'gridStep'}, onchange: (e) => {
                        const v = Math.round(Number(e.target.value));
                        if (v > 0) {G.step = v; saveGrid(); draw();} else e.target.value = G.step;
                    }})),
                    h('span', {class: 'dim'}, world ? '對齊世界格子' : '從圖片左上角')),
                h('div', {class: 'sec'}, '圖框（各邊 ±px，負＝裁掉）'),
                h('div', {class: 'row2'}, lab('上', 't'), lab('下', 'b')),
                h('div', {class: 'row2'}, lab('左', 'l'), lab('右', 'r')),
                h('div', {class: 'row2'}, fit, size),
                h('div', {class: 'hint'}, '拖圖框外的黃色把手改圖框（吸整數像素，往外補透明、往內裁掉）；圖框外的會蓋暗。',
                    '點頂點圍出「圈內」就是切成兩張（圈內／圈外），不圍＝只存一張；頂點吸整數像素，像素中心在圈內才算。',
                    '按住 Shift＝把手／頂點吸到最近的格線（沒勾格線也吸，按著時格線暫時畫出來）。',
                    `點第一點或雙擊閉合、Ctrl 鎖 45°；閉合後拖頂點、點邊插點；指著頂點按 Del 刪點、Backspace 退一點；Ctrl+Z／Y 復原；滾輪縮放（×${GRID_K} 以上有像素格線）、中鍵平移`),
                h('div', {class: 'cutsave'}, h('div', {class: 'row2'}, dirTxt, pickBtn), tree, rowOne, rowIn, rowOut, front))),
        h('div', {class: 'row2 buttons'}, msg, h('span', {class: 'grow'}), ok, cancel));

    // 無頭測試用：狀態＋像素座標換成滑鼠座標
    dlg.__cut = {S, src, toClient: (x, y) => {
        const rc = cv.getBoundingClientRect(), o = pz.o;
        return {clientX: rc.left + o.x + (x - W / 2) * pz.K, clientY: rc.top + o.y + (y - H / 2) * pz.K};
    }};
    return new Promise(res => {
        const done = (v) => {
            dlg.onkeydown = dlg.onkeyup = null;
            dlg.close();
            res(v);
        };
        ok.onclick = async () => {
            if (S.P && !S.P.closed) {S.err = '多邊形還沒閉合（不切割就按 Backspace 退光）'; return draw();}
            const names = (S.P ? [nIn, nOut] : [one]).map(x => x.value.trim().replace(/\.png$/i, ''));
            const err = await check?.({names, dir: S.dir});
            if (err) {S.err = err; return draw();}
            done({pts: S.P ? pts2() : null, fr: {...S.F}, names, dir: S.dir, inFront});
        };
        cancel.onclick = () => done(null);
        dlg.oncancel = (e) => {e.preventDefault(); if (!drag) done(null);};
        dlg.showModal();
        draw();
        requestAnimationFrame(() => center(view));
    });
}

// 原圖＋圈內染藍（只染不透明的像素）
function tinted(src, M)
{
    const W = src.width, H = src.height;
    const c = Object.assign(document.createElement('canvas'), {width: W, height: H}), g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    const img = g.getImageData(0, 0, W, H), d = img.data, [r, gg, b, a] = TINT;
    for (let i = 0; i < W * H; i++)
    {
        if (!M[i] || !d[i * 4 + 3]) continue;
        d[i * 4] += (r - d[i * 4]) * a;
        d[i * 4 + 1] += (gg - d[i * 4 + 1]) * a;
        d[i * 4 + 2] += (b - d[i * 4 + 2]) * a;
    }
    g.putImageData(img, 0, 0);
    return c;
}
