// 編輯圖片對話框：改圖框（補透明邊／裁掉）＋可選的手繪切割（圈內／圈外兩張）；頂點、圖框都吸整數像素；
// 1px 對齊＝像素中心在多邊形內才算圈內，不反鋸齒，兩張疊回去＝原圖。座標一律是原圖像素（圖框 fr＝四邊各往外幾 px，負＝裁掉）
// 見 docs/scene-tool.md「編輯圖片」
import {h} from '../common/dom.js';
import {panzoom, createView, zoomField, centerBtn, center} from '../common/panzoom.js';
import {polyTool, snap45, toInt} from './poly.js';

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

// prefab 錨點：原圖像素 ↔ 相對原本錨點的世界位移；pl＝零件擺放 {x, y, sx, sy, flip, ox, oy, angle}（圖已照 pct 縮好）
export function anchorMap(pl, W, H)
{
    const sx = pl.sx ?? 1, sy = pl.sy ?? 1, ox = (pl.ox ?? 0.5) * W, oy = (pl.oy ?? 1) * H, px = pl.x ?? 0, py = pl.y ?? 0;
    const a = (pl.angle ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return {
        toWorld: (u, v) => {
            const lx = (pl.flip ? ox - u : u - ox) * sx, ly = (v - oy) * sy;
            return {x: px + lx * c - ly * s, y: py + lx * s + ly * c};
        },
        toPx: (d) => {
            const qx = d.x - px, qy = d.y - py, lx = qx * c + qy * s, ly = -qx * s + qy * c;
            return {x: pl.flip ? ox - lx / sx : ox + lx / sx, y: oy + ly / sy};
        },
    };
}

const grid = toInt;
const ANCHOR_COLOR = '#f80';
const ANCHOR_SNAP = 16;
const r2 = (v) => Math.round(v * 100) / 100;

let dlg = null;

// src：要編的圖（canvas，已經照 pct 縮好）；base：原圖名（不含 .png）；dir：預設存檔資料夾；dirPicker(cur, onPick)→資料夾樹元素；
// world：格線對齊世界格子用的擺放（沒有＝從圖片左上角）；check：async ({names, dir}) → 錯誤字串｜null；
// anchor：prefab 零件才給＝{place: 零件擺放, base: 錨點在世界的位置｜null}，出模式列「✎ 切割｜✥ 錨點｜✋ 移 png」
// → {pts: [[x,y]…]｜null, fr: {l,t,r,b}, names: [一張]｜[圈內, 圈外]｜null（只搬錨點／移位置）, dir, inFront, ad: 錨點搬了多少, pd: png 移了多少}｜null（取消）
// 畫布座標＝原圖在原本擺放時的像素（跟世界綁在一起：錨點準星、世界格線不動）；png 移了 M＝圖／圖框／多邊形畫在 off()，多邊形與圖框存的是圖自己的像素
export function cutDialog({src, title, base, dir, dirPicker, world, check, anchor})
{
    dlg ??= document.body.appendChild(h('dialog', {id: 'dlgCut'}));
    const W = src.width, H = src.height;
    const S = {P: null, F: {l: 0, t: 0, r: 0, b: 0}, A: {x: 0, y: 0}, M: {x: 0, y: 0}, mode: 'cut', err: null, dir};
    const AM = anchor && anchorMap(anchor.place, W, H);
    const aMoved = () => !!(S.A.x || S.A.y);
    const mMoved = () => !!(S.M.x || S.M.y);
    const frMoved = () => !!(S.F.l || S.F.t || S.F.r || S.F.b);
    // 世界位移 ↔ 畫布像素位移（線性部分）
    const pxOf = (d) => {if (!AM) return {x: 0, y: 0}; const a = AM.toPx(d), z = AM.toPx({x: 0, y: 0}); return {x: a.x - z.x, y: a.y - z.y};};
    const wOf = (d) => {const a = AM.toWorld(d.x, d.y), z = AM.toWorld(0, 0); return {x: a.x - z.x, y: a.y - z.y};};
    const off = () => pxOf(S.M);
    let arrowRun = false;
    let pv = ['src', 'in', 'out'].includes(ls.get(LS_PV)) ? ls.get(LS_PV) : 'src';
    const gs = (() => {try {return JSON.parse(ls.get(LS_GRID)) ?? {};} catch {return {};}})();
    const G = {on: !!gs.on, step: gs.step > 0 ? gs.step : 32};
    const undo = [], redo = [];
    const snap = () => ({P: S.P && {...S.P, pts: S.P.pts.map(p => ({...p}))}, F: {...S.F}, A: {...S.A}, M: {...S.M}});
    const commit = (before = snap()) => {undo.push(before); redo.length = 0; arrowRun = false;};
    const cv = h('canvas', {class: 'cutcv'}), g = cv.getContext('2d');
    const msg = h('span', {class: 'cutmsg'});
    const tol = () => 8 / pz.K;
    const poly = polyTool({S, tol, place: (...a) => place(...a), snap, commit});
    const pts2 = () => poly.pts();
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
    const onlyA = h('div', {class: 'dim'}, '只移了位置：不存圖');
    const aTxt = h('span', {class: 'dim'}), mTxt = h('span', {class: 'dim'});
    const setMode = (v) => {S.mode = v; arrowRun = false; drag = null; draw();};
    const MODES = [['cut', '✎ 切割', '點頂點切割、拖黃色把手改圖框'],
                   ['anchor', '✥ 錨點', '拖準星／點圖＝搬 prefab 錨點（內容不動），Shift 吸半格，方向鍵 1px（Shift 32）；Esc 回切割'],
                   ['move', '✋ 移 png', '拖＝這片 png 跟著移（改零件 x/y），Shift 圖框的邊吸格線，方向鍵 1px（Shift 32）；Esc 回切割']];
    const modeBtns = MODES.map(([v, t, tip]) => h('button', {type: 'button', dataset: {k: `mode-${v}`}, title: tip, onclick: () => setMode(v)}, t));
    const zero = (k) => h('button', {type: 'button', dataset: {k: `${k === 'A' ? 'anchor' : 'move'}Zero`}, onclick: () => {
        if (!S[k].x && !S[k].y) return;
        commit();
        S[k] = {x: 0, y: 0};
        draw();
    }}, '歸零');
    const clear = h('button', {type: 'button', dataset: {k: 'clear'}, title: '拿掉切割（確定後只存一張）', onclick: () => {
        if (!S.P) return;
        commit();
        S.P = null;
        S.err = null;
        draw();
    }}, '清掉');
    // png 位移：整數世界 px（保留零件原本的小數）；Shift＝圖框最近的邊吸世界格線（兩軸各自挑邊），沒有世界格線＝位移吸 16
    const moveTo = (M0, dp, e) => {
        const w = wOf(dp);
        let d = {x: M0.x + Math.round(w.x), y: M0.y + Math.round(w.y)};
        if (e.shiftKey)
        {
            if (world && anchor.base)
            {
                const B = box(), st = G.step, b = anchor.base;
                const edge = (vals) => {
                    let best = null;
                    for (const v of vals) {const s = Math.round(v / st) * st - v; if (best === null || Math.abs(s) < Math.abs(best)) best = s;}
                    return best;
                };
                const xs = [B.x0, B.x1].map(u => b.x + AM.toWorld(u, 0).x + M0.x + w.x);
                const ys = [B.y0, B.y1].map(v => b.y + AM.toWorld(0, v).y + M0.y + w.y);
                d = {x: r2(M0.x + w.x + edge(xs)), y: r2(M0.y + w.y + edge(ys))};
            }
            else d = {x: M0.x + Math.round(w.x / ANCHOR_SNAP) * ANCHOR_SNAP, y: M0.y + Math.round(w.y / ANCHOR_SNAP) * ANCHOR_SNAP};
        }
        if (d.x === S.M.x && d.y === S.M.y) return false;
        S.M = d;
        return true;
    };
    // 錨點吸整數世界 px；Shift＝有世界格線吸半格（兩軸各自 step/2：交點／邊中點／格子中心）、沒有吸 16px（知道錨點在世界哪裡就照絕對座標吸）
    const anchorTo = (p, e) => {
        let w = AM.toWorld(p.x, p.y);
        if (e.shiftKey)
        {
            const st = world ? G.step / 2 : ANCHOR_SNAP, b = anchor.base ?? {x: 0, y: 0};
            w = {x: Math.round((b.x + w.x) / st) * st - b.x, y: Math.round((b.y + w.y) / st) * st - b.y};
        }
        const d = {x: Math.round(w.x), y: Math.round(w.y)};
        if (d.x === S.A.x && d.y === S.A.y) return false;
        S.A = d;
        return true;
    };

    // 錨點準星（同 sandbox 的 ✥：空心圓＋穿出圓的十字、外描黑邊）；沒開 ✥＝半透明
    const drawAnchor = (K) => {
        const p = AM.toPx(S.A), r = 5 / K, R = 9 / K;
        g.save();
        g.globalAlpha = S.mode === 'anchor' ? 1 : 0.5;
        for (const [c, lw] of [['#000', 3.5], [ANCHOR_COLOR, 1.5]])
        {
            g.strokeStyle = c;
            g.lineWidth = lw / K;
            g.beginPath();
            g.arc(p.x, p.y, r, 0, Math.PI * 2);
            g.moveTo(p.x - R, p.y); g.lineTo(p.x + R, p.y);
            g.moveTo(p.x, p.y - R); g.lineTo(p.x, p.y + R);
            g.stroke();
        }
        g.restore();
    };
    const draw = () => {
        const {K, cw, ch, o} = pz.begin(g, (gg, w, hh) => {gg.fillStyle = '#202226'; gg.fillRect(0, 0, w, hh);});
        const B = box(), D = off();
        g.translate(-W / 2, -H / 2);
        // 圖這層（png 移了就整層挪 D）：圖、圖框外蓋暗、像素格線
        g.save();
        g.translate(D.x, D.y);
        g.imageSmoothingEnabled = K < 2;
        g.drawImage(pvImg(), 0, 0);
        // 圖框外（會被裁掉的）蓋暗
        g.fillStyle = 'rgba(0,0,0,.6)';
        g.beginPath();
        g.rect(0, 0, W, H);
        g.rect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
        g.fill('evenodd');
        // 看得到的範圍（畫布座標）
        const vx0 = -o.x / K + W / 2, vx1 = (cw - o.x) / K + W / 2, vy0 = -o.y / K + H / 2, vy1 = (ch - o.y) / K + H / 2;
        const ax0 = Math.min(0, B.x0), ax1 = Math.max(W, B.x1), ay0 = Math.min(0, B.y0), ay1 = Math.max(H, B.y1);
        g.lineWidth = 1 / K;
        if (K >= GRID_K)
        {
            const x0 = Math.max(ax0, Math.floor(vx0 - D.x)), x1 = Math.min(ax1, Math.ceil(vx1 - D.x));
            const y0 = Math.max(ay0, Math.floor(vy0 - D.y)), y1 = Math.min(ay1, Math.ceil(vy1 - D.y));
            g.strokeStyle = 'rgba(255,255,255,.12)';
            g.beginPath();
            for (let x = x0; x <= x1; x++) {g.moveTo(x, y0); g.lineTo(x, y1);}
            for (let y = y0; y <= y1; y++) {g.moveTo(x0, y); g.lineTo(x1, y);}
            g.stroke();
        }
        g.restore();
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
        g.save();
        g.translate(D.x, D.y);
        g.setLineDash([4 / K, 4 / K]);
        g.strokeStyle = 'rgba(255,255,255,.35)';
        g.strokeRect(0, 0, W, H);
        g.strokeStyle = '#fc4';
        g.strokeRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0);
        g.setLineDash([]);
        const P = S.P;
        poly.paint(g, K);
        // 圖框把手（黃底黑框；畫多邊形中／不是切割模式不作用＝不畫）
        g.lineWidth = 1 / K;
        g.strokeStyle = '#000';
        if (!drawing() && S.mode === 'cut') for (const k of HANDLES)
        {
            const p = handlePt(k), r = (k === hover ? 5 : 4) / K;
            g.fillStyle = k === hover ? '#fff' : '#fc4';
            g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
            g.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
        }
        g.restore();
        if (AM) drawAnchor(K);
        for (const k in nums) if (document.activeElement !== nums[k]) nums[k].value = S.F[k];
        size.textContent = `→ ${B.x1 - B.x0}×${B.y1 - B.y0}`;
        const cut = !!S.P, only = (aMoved() || mMoved()) && !cut && !frMoved();
        clear.disabled = !cut;
        rowOne.hidden = cut || only;
        onlyA.hidden = !only;
        rowIn.hidden = rowOut.hidden = front.hidden = !cut;
        if (AM)
        {
            modeBtns.forEach((b, i) => b.classList.toggle('on', MODES[i][0] === S.mode));
            aTxt.textContent = aMoved() ? `錨點搬了 (${S.A.x}, ${S.A.y})` : '錨點沒搬';
            mTxt.textContent = mMoved() ? `png 移了 (${S.M.x}, ${S.M.y})` : 'png 沒移';
        }
        msg.textContent = S.err ?? (S.mode !== 'cut' ? MODES.find(m => m[0] === S.mode)[2] :
            P?.closed ? `切割 ${P.pts.length} 點（圈內／圈外兩張）` : P ? '還沒閉合（點第一點或雙擊）' : '沒切割＝存一張；點頂點圍出圈內就是切成兩張');
    };
    // 置中裝滿：原圖＋圖框（＋錨點）的聯集（世界原點＝原圖中心）
    const pz = panzoom(cv, {frame: () => {
        const B = box(), D = off(), a = AM?.toPx(S.A);
        const x0 = Math.min(D.x, B.x0 + D.x, a?.x ?? 0), x1 = Math.max(W + D.x, B.x1 + D.x, a?.x ?? 0);
        const y0 = Math.min(D.y, B.y0 + D.y, a?.y ?? 0), y1 = Math.max(H + D.y, B.y1 + D.y, a?.y ?? 0);
        return {w: 2.2 * Math.max(W / 2 - x0, x1 - W / 2), h: 2.2 * Math.max(H / 2 - y0, y1 - H / 2)};
    }, redraw: draw, view});
    // 多邊形畫到一半：點擊都是加頂點，把手不作用；不是切割模式也不作用
    const drawing = () => poly.drawing();
    const handleAt = (p) => drawing() || S.mode !== 'cut' ? null : HANDLES.find(k => {const q = handlePt(k); return Math.abs(q.x - p.x) < tol() && Math.abs(q.y - p.y) < tol();}) ?? null;

    // raw＝畫布座標（錨點、世界格線用）；img＝圖自己的像素（多邊形、圖框用）
    const raw = (e) => {const p = pz.toWorld(e); return {x: p.x + W / 2, y: p.y + H / 2};};
    const img = (e) => {const p = raw(e), D = off(); return {x: p.x - D.x, y: p.y - D.y};};
    // Shift＝吸最近的格線（沒勾格線也吸），再吸整數像素；p 是圖的像素，格線在畫布上
    const lineSnap = (v, L) => L.u0 + Math.round((v - L.u0) / L.step) * L.step;
    const gridSnap = (p) => {
        const L = gridLines(world, W, H, G.step), D = off();
        return {x: lineSnap(p.x + D.x, L.x) - D.x, y: lineSnap(p.y + D.y, L.y) - D.y};
    };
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
        S.err = null;
        arrowRun = false;
        if (S.mode === 'anchor')
        {
            const before = snap();
            drag = {anchor: true, before};
            if (anchorTo(raw(e), e)) {commit(before); drag.before = null;}
            return draw();
        }
        if (S.mode === 'move') {drag = {move: true, before: snap(), p0: raw(e), M0: {...S.M}}; return;}
        const p = img(e);
        const hk = handleAt(p);
        if (hk) {drag = {frame: hk, before: snap(), d: 10 / pz.K}; return draw();}
        poly.down(p, e);
        draw();
    };
    cv.onpointermove = (e) => {
        if (pz.panning) return;
        if (S.mode !== 'cut')
        {
            cv.style.cursor = S.mode === 'anchor' ? 'crosshair' : 'move';
            showShift(e.shiftKey);
            const q = raw(e);
            if (!(S.mode === 'anchor' ? drag?.anchor && anchorTo(q, e) : drag?.move && moveTo(drag.M0, {x: q.x - drag.p0.x, y: q.y - drag.p0.y}, e))) return;
            if (drag.before) {commit(drag.before); drag.before = null;}
            return draw();
        }
        const p = img(e);
        if (drag?.frame)
        {
            const before = drag.before;
            showShift(e.shiftKey);
            if (!dragFrame(drag.frame, p, drag.d, e)) return;
            if (before) {commit(before); drag.before = null;}
            return draw();
        }
        showShift(e.shiftKey);
        const hk = poly.dragging() ? null : handleAt(p);
        cv.style.cursor = hk ? CURSOR[hk] : '';
        if (hk !== hover) {hover = hk; if (!S.P) draw();}
        if (poly.move(p, e)) draw();
    };
    cv.onpointerup = () => {drag = null; poly.up();};

    const step = (from, to) => {
        if (!from.length) return;
        to.push(snap());
        const u = from.pop();
        ({P: S.P, F: S.F} = u);
        S.A = u.A ?? {x: 0, y: 0};
        S.M = u.M ?? {x: 0, y: 0};
        S.err = null;
        arrowRun = false;
        draw();
    };
    const ARROW = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
    dlg.onkeyup = (e) => {if (e.key === 'Shift') showShift(false);};
    dlg.onkeydown = (e) => {
        if (e.key === 'Shift') showShift(true);
        if (e.target.matches('input, select, textarea')) return;
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) {e.preventDefault(); (k === 'y' || e.shiftKey) ? step(redo, undo) : step(undo, redo);}
        else if (S.mode !== 'cut' && ARROW[e.key])
        {
            // 連按併成一步 undo
            e.preventDefault();
            const [dx, dy] = ARROW[e.key], n = e.shiftKey ? 32 : 1, k2 = S.mode === 'anchor' ? 'A' : 'M';
            if (!arrowRun) {commit(); arrowRun = true;}
            S[k2] = {x: r2(S[k2].x + dx * n), y: r2(S[k2].y + dy * n)};
            draw();
        }
        else if (poly.key(e)) {arrowRun = false; draw();}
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
                AM && h('div', {class: 'sec'}, '模式（錨點／位置進草稿，存 prefab 才寫）'),
                AM && h('div', {class: 'row2'}, ...modeBtns),
                AM && h('div', {class: 'row2'}, aTxt, zero('A')),
                AM && h('div', {class: 'row2'}, mTxt, zero('M')),
                h('div', {class: 'row2'}, clear),
                h('div', {class: 'hint'}, '拖圖框外的黃色把手改圖框（吸整數像素，往外補透明、往內裁掉）；圖框外的會蓋暗。',
                    AM ? '「✥ 錨點」拖橘色準星／點圖＝搬 prefab 錨點（內容不動、吸整數世界 px、Shift 吸半格＝交點／邊中點／格子中心）；「✋ 移 png」拖＝這片 png 跟著移（Shift 圖框的邊吸格線）；這兩個模式不加頂點、把手不作用，Esc 回切割。' : '',
                    '點頂點圍出「圈內」就是切成兩張（圈內／圈外），不圍＝只存一張；頂點吸整數像素，像素中心在圈內才算；「清掉」＝拿掉整個切割，只存一張。',
                    '按住 Shift＝把手／頂點吸到最近的格線（沒勾格線也吸，按著時格線暫時畫出來）。',
                    `點第一點或雙擊閉合、Ctrl 鎖 45°；閉合後拖頂點、點邊插點；指著頂點按 Del 刪點、Backspace 退一點；Ctrl+Z／Y 復原；滾輪縮放（×${GRID_K} 以上有像素格線）、中鍵平移`),
                h('div', {class: 'cutsave'}, h('div', {class: 'row2'}, dirTxt, pickBtn), tree, rowOne, onlyA, rowIn, rowOut, front))),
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
            if (S.P && !S.P.closed) {S.err = '多邊形還沒閉合（不切割就按「清掉」）'; return draw();}
            const ad = {...S.A}, pd = {...S.M};
            if (!S.P && !frMoved() && (aMoved() || mMoved())) return done({pts: null, fr: {...S.F}, names: null, dir: S.dir, inFront, ad, pd});
            const names = (S.P ? [nIn, nOut] : [one]).map(x => x.value.trim().replace(/\.png$/i, ''));
            const err = await check?.({names, dir: S.dir});
            if (err) {S.err = err; return draw();}
            done({pts: S.P ? pts2() : null, fr: {...S.F}, names, dir: S.dir, inFront, ad, pd});
        };
        cancel.onclick = () => done(null);
        // Esc：不在切割模式先回切割，再按才是取消
        dlg.oncancel = (e) => {
            e.preventDefault();
            if (drag || poly.dragging()) return;
            if (S.mode !== 'cut') return setMode('cut');
            done(null);
        };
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
