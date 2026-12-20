// 紙娃娃編輯器（tools/paperdoll）：用 window.__pd 直接呼叫，驗證像素操作與位置補償
import {run} from './harness.mjs'

run('paperdoll', async t => {
    await t.page.goto(new URL('tools/paperdoll/', t.page.url()).href);
    await t.page.waitForFunction(() => window.__pd);
    const ev = (fn) => t.page.evaluate(fn);

    const r = await ev(async () => {
        const pd = window.__pd, out = {};
        const img = (w, h, draw) => {const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return createImageBitmap(c);};
        const pos = (L) => ({w: L.canvas.width, h: L.canvas.height, x: L.x, y: L.y});

        const L = pd.addLayer(await img(100, 50, g => g.fillRect(10, 5, 80, 40)), 't', null, null);
        out.loadScale = L.scale;
        Object.assign(L, {x: 8, y: 32, scale: 1});
        out.load = pos(L);
        pd.trimLayer(L);
        out.trim = pos(L);

        pd.setMode('crop');
        pd.S.mode.rect = {ax: 0, ay: 0, bx: 40, by: 40};
        pd.applyMode();
        out.crop = pos(L);
        pd.undo();
        out.undo = pos(L);
        pd.redo();
        out.redo = pos(L);

        pd.setMode('scale');
        pd.S.mode.sx = pd.S.mode.sy = 0.5;
        pd.applyMode();
        out.scale = pos(L);
        out.ops = L.ops.length;

        const grad = (g) => {const gr = g.createLinearGradient(0, 0, 64, 64); gr.addColorStop(0, '#f00'); gr.addColorStop(1, '#00f'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);};
        const pix = (L) => [...L.canvas.getContext('2d').getImageData(0, 0, L.canvas.width, L.canvas.height).data].join();
        const scaleBy = (L, f) => {pd.select(L); pd.setMode('scale'); pd.S.mode.sx = pd.S.mode.sy = f; pd.applyMode();};
        const G1 = pd.addLayer(await img(64, 64, grad), 'g1', null, null);
        const G2 = pd.addLayer(await img(64, 64, grad), 'g2', null, null);
        scaleBy(G1, 0.5); scaleBy(G1, 0.5);
        scaleBy(G2, 0.25);
        out.fromSrc = G1.ops.length === 1 && pix(G1) === pix(G2);
        pd.select(G1); pd.setMode('scale');
        const pct = document.getElementById('scPct'), shown = pct.value;
        pct.value = 50; pct.dispatchEvent(new Event('input')); pd.applyMode();
        out.srcPct = [shown, G1.canvas.width];
        pd.S.layers.splice(pd.S.layers.indexOf(G1), 2);
        pd.select(L);

        const before = pd.toWorld(L, 0, 0);
        pd.setOrigin(L, 0.5, 0.5);
        const after = pd.toWorld(L, 0, 0);
        out.originKeep = Math.hypot(before.x - after.x, before.y - after.y) < 1e-9;
        pd.setOrigin(L, 0.5, 1);

        const A = pd.addLayer(await img(4, 1, g => [10, 50, 200, 255].forEach((a, i) => {g.fillStyle = `rgba(255,0,0,${a / 255})`; g.fillRect(i, 0, 1, 1);})), 'a', null, null);
        document.getElementById('alT').value = 60;
        pd.setMode('alpha');
        pd.applyMode();
        out.alpha = [...A.canvas.getContext('2d').getImageData(0, 0, 4, 1).data].filter((_, i) => i % 4 === 3);

        const rgba = (L) => [...L.canvas.getContext('2d').getImageData(0, 0, L.canvas.width, 1).data].join();
        const strip = () => img(4, 1, g => [[0, 255, 0, 10], [255, 0, 0, 255], [10, 20, 30, 255]].forEach(([r, gg, b, a], i) => {g.fillStyle = `rgba(${r},${gg},${b},${a / 255})`; g.fillRect(i + 1, 0, 1, 1);}));
        const F = pd.addLayer(await strip(), 'f', null, null);
        const fBefore = rgba(F);
        Object.assign(document.getElementById('colRgb'), {value: '#0000ff'});
        document.getElementById('colA').value = 200;
        document.getElementById('colT').value = 20;
        document.getElementById('colFill').checked = true;
        pd.setMode('color');
        pd.applyMode();
        out.fill = [rgba(F).split(',').filter((_, i) => i % 4 === 3).join(), rgba(F).split(',').slice(8, 12).join(), F.ops.at(-1).type];
        pd.undo();
        out.fillUndo = rgba(F) === fBefore;

        const K = pd.addLayer(await strip(), 'k', null, null);
        document.getElementById('colKey').checked = true;
        pd.setMode('color');
        pd.pickColor(pd.toWorld(K, 2.5, 0.5));
        out.picked = document.getElementById('colRgb').value;
        pd.applyMode();
        out.key = rgba(K).split(',').filter((_, i) => i % 4 === 3).join();
        document.getElementById('colFill').checked = true;
        pd.S.layers.splice(pd.S.layers.indexOf(F), 2);
        pd.select(A);

        L.a = 30;
        out.place = JSON.stringify(pd.placeOf(L));

        const N = pd.addLayer(await img(100, 50, g => {g.fillRect(40, 10, 20, 30); g.fillStyle = 'rgba(0,0,0,0.02)'; g.fillRect(0, 0, 1, 1);}), 'n', null, null);
        pd.trimLayer(N);
        out.noise = [N.canvas.width, N.canvas.height];

        const E = pd.addLayer(await img(10, 10, g => g.fillRect(0, 0, 10, 10)), 'e', null, null);
        const ex = E.x, ey = E.y;
        document.getElementById('cropCut').checked = true;
        pd.setMode('crop');
        pd.S.mode.rect = {ax: 2, ay: 3, bx: 6, by: 8};
        pd.applyMode();
        document.getElementById('cropKeep').checked = true;
        const a = (x, y) => E.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        out.erase = [E.canvas.width, E.canvas.height, E.x === ex && E.y === ey, a(2, 3), a(5, 7), a(6, 7), a(1, 3), E.ops.at(-1)?.type];
        pd.undo();
        out.eraseUndo = [E.ops.length, a(2, 3)];

        const toNew = (how) => {
            pd.select(E);
            document.getElementById(how).checked = true;
            pd.setMode('crop');
            pd.S.mode.rect = {ax: 2, ay: 3, bx: 6, by: 8};
            pd.applyMode();
            document.getElementById('cropKeep').checked = true;
            const C = pd.S.active, i = pd.S.layers.indexOf(E);
            const p = pd.toWorld(C, 0, 0), q = pd.toWorld(E, 2, 3);
            return [C !== E && pd.S.layers[i + 1] === C, C.canvas.width, C.canvas.height, p.x === q.x && p.y === q.y, a(2, 3), C.name === E.name];
        };
        const n0 = pd.S.layers.length;
        out.copyNew = toNew('cropCopy');
        pd.undo();
        out.moveNew = toNew('cropMove');
        pd.undo();
        out.moveUndo = [pd.S.layers.length === n0, pd.S.active === E, a(2, 3)];
        pd.redo();
        out.moveRedo = [pd.S.layers.length === n0 + 1, a(2, 3)];
        return out;
    });

    const w = await ev(async () => {
        const pd = window.__pd, out = {};
        const $ = (id) => document.getElementById(id);
        const sq = (n) => {const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').fillRect(0, 0, n, n); return createImageBitmap(c);};
        const alpha = (L, x, y) => L.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        const L = Object.assign(pd.addLayer(await sq(40), 'w', null, null), {x: 5, y: 7, scale: 1});
        L.a = 30;
        const x0 = L.x, y0 = L.y, ops0 = L.ops.length;
        const center0 = pd.toWorld(L, 20, 20);

        $('wpCols').value = 2;
        $('wpRows').value = 2;
        pd.setMode('warp');
        out.empty = pd.S.mode.frames.length;
        let f = pd.warpAddFrame(pd.S.mode, {x: 0, y: 0, w: 40, h: 40});
        f.pts[0] = {x: -10, y: -10};
        pd.applyMode();
        const center1 = pd.toWorld(L, 30, 30);
        out.size = [L.canvas.width, L.canvas.height, L.ops.at(-1)?.type];
        out.centerKeep = Math.hypot(center0.x - center1.x, center0.y - center1.y) < 1e-6;
        out.corner = alpha(L, 1, 1);

        const x1 = L.x, y1 = L.y, n1 = L.ops.length;
        pd.setMode('warp');
        out.resume = pd.S.mode.frames.length === 1 && pd.S.mode.frames[0].pts[0].x === -10 && !pd.S.mode.changed;
        const ctl = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, ctrlKey: true, bubbles: true}));
        ctl('z');
        out.undoAtStart = [pd.S.mode.type, pd.S.mode.frames.length];
        ctl('z');
        out.undoAtStart2 = [pd.S.mode.type, pd.S.mode.frames.length];
        ctl('y');
        out.redoAtStart = [pd.S.mode.frames.length, pd.S.mode.frames[0]?.pts[0].x];
        pd.applyMode();
        out.resumeSame = L.ops.length === n1 && Math.abs(L.x - x1) < 1e-6 && Math.abs(L.y - y1) < 1e-6;

        pd.setMode('warp');
        $('wpReset').click();
        pd.applyMode();
        out.reset = L.ops.length === ops0 + 1 && L.ops.at(-1).frames[0].hist.length === 1 && L.canvas.width === 40 && Math.abs(L.x - x0) < 1e-6 && Math.abs(L.y - y0) < 1e-6;
        pd.undo();
        out.undo = L.canvas.width === 50 && L.ops.at(-1)?.type === 'warp';
        pd.S.layers.splice(pd.S.layers.indexOf(L), 1);

        // 局部框：右邊一排點往左推 5，框外不動、框內右側空出來
        const M = pd.addLayer(await sq(40), 'm', null, null);
        const mx = M.x, my = M.y;
        pd.setMode('warp');
        f = pd.warpAddFrame(pd.S.mode, {x: 10, y: 10, w: 20, h: 20});
        for (const k of [2, 5, 8]) f.pts[k] = {x: 25, y: f.pts[k].y};
        pd.applyMode();
        out.local = [M.canvas.width, M.canvas.height, M.x === mx && M.y === my, alpha(M, 20, 20), alpha(M, 27, 20), alpha(M, 35, 20), alpha(M, 27, 5)];

        // Delete 刪框；有沒套用的修改時切換模式會問
        pd.setMode('warp');
        const m3 = pd.S.mode;
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete', bubbles: true}));
        out.del = [m3.frames.length, m3.cur];
        ctl('z');
        out.delUndo = [m3.frames.length, m3.cur];
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete', bubbles: true}));
        let asked = 0;
        const conf = window.confirm;
        window.confirm = () => (asked++, true);
        pd.setMode('move');
        window.confirm = conf;
        out.leave = [asked, M.ops.length, M.canvas.width];
        pd.undo();
        out.leaveUndo = M.ops.length;
        pd.S.layers.splice(pd.S.layers.indexOf(M), 1);

        // 互動：真的派 pointer 事件
        const Q = Object.assign(pd.addLayer(await sq(40), 'q', null, null), {scale: 1});
        $('wpCols').value = 4;
        $('wpRows').value = 4;
        pd.setMode('warp');
        pd.S.view.zoom = 10;
        const m = pd.S.mode, cv = $('cv'), rc = cv.getBoundingClientRect(), o = pd.toWorld(Q, 0, 0), K = pd.S.view.zoom;
        const at = (x, y) => ({clientX: rc.left + pd.S.view.px + (o.x + x) * K, clientY: rc.top + pd.S.view.py + (o.y + y) * K, pointerId: 1, button: 0, bubbles: true});
        const fire = (type, [x, y], extra) => cv.dispatchEvent(new PointerEvent(type, {...at(x, y), ...extra}));
        const drag = (a, b, extra = {}) => {fire('pointerdown', a, extra); fire('pointermove', b, {buttons: 1, ...extra}); fire('pointerup', b, extra);};
        drag([4, 4], [36, 36]);
        const f1 = m.frames[0];
        out.made = [m.frames.length, f1.x, f1.y, f1.w, f1.h, f1.cols, f1.pts.length];
        drag([34, 0], [39, 39], {shiftKey: true});
        const n1sel = f1.sel.size;
        drag([34, 0], [39, 6], {ctrlKey: true});
        const n2sel = f1.sel.size;
        fire('pointerdown', [36, 12], {ctrlKey: true}); fire('pointerup', [36, 12], {ctrlKey: true});
        out.sel = [n1sel, n2sel, f1.sel.size];
        drag([36, 20], [39, 21], {shiftKey: true});
        const r4 = (v) => Math.round(v * 1e4) / 1e4;
        const selPts = () => [...f1.sel].sort((a, b) => a - b).map(k => `${r4(f1.pts[k].x)},${r4(f1.pts[k].y)}`).join(' ');
        out.lock = selPts();
        fire('pointerdown', [39, 28], {shiftKey: true});
        fire('pointermove', [42, 29], {buttons: 1, shiftKey: true});
        fire('pointermove', [43, 40], {buttons: 1, shiftKey: true});
        const keep = selPts();
        fire('pointermove', [43, 40], {buttons: 1});
        const free = selPts();
        fire('pointermove', [43, 46], {buttons: 1, shiftKey: true});
        fire('pointerup', [43, 46], {});
        out.relock = [keep, free, selPts()];
        ctl('z');
        const hx = 4 - Math.SQRT1_2, hy = 4 - Math.SQRT1_2;
        drag([hx, hy], [hx - 2, hy]);
        out.resize = [f1.x, f1.y, f1.w, f1.h, r4(f1.pts[24].x)];
        drag([0, 30], [3, 39]);
        const n = m.frames.length;
        fire('pointerdown', [20, 20], {}); fire('pointerup', [20, 20], {});
        out.switch = [n, m.cur];
        // 目前是第一個框：Ctrl+Z 只退它（調大小 → 拖點 → 拿掉框），第二個框不動
        ctl('z');
        const u1 = f1.x;
        ctl('z');
        const u2 = r4(f1.pts[24].x);
        ctl('z');
        const u3 = [m.frames.length, m.frames[0].x];
        ctl('y');
        const u4 = [m.frames.length, m.cur];
        ctl('y');
        out.modeUndo = [u1, u2, ...u3, ...u4, r4(f1.pts[24].x), m.frames[1].x];

        // 步驟跟著框寫進 op（存專案也在），重新進來還能退
        pd.applyMode();
        const op = Q.ops.at(-1);
        pd.setMode('warp');
        const m4 = pd.S.mode;
        out.persist = [m4.frames.length, m4.frames[0].hist.length, JSON.parse(JSON.stringify(op)).frames[0].hist.length];
        ctl('z');
        const p1 = r4(m4.frames[0].pts[24].x);
        ctl('z'); ctl('z');
        out.persistUndo = [p1, m4.frames.length, pd.S.mode.type];
        pd.cancelMode();
        pd.S.layers.splice(pd.S.layers.indexOf(Q), 1);
        return out;
    });
    const pg = await ev(async () => {
        const pd = window.__pd, out = {};
        const c = document.createElement('canvas'); c.width = c.height = 10;
        c.getContext('2d').fillRect(0, 0, 10, 10);
        const Q = Object.assign(pd.addLayer(await createImageBitmap(c), 'q', null, null), {scale: 1});
        const a = (L, x, y) => L.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        const tri = [{x: 2, y: 2}, {x: 8, y: 2}, {x: 2, y: 8}];
        const run = (how) => {
            pd.select(Q);
            document.getElementById('cropPolyShape').checked = true;
            document.getElementById(how).checked = true;
            pd.setMode('crop');
            pd.S.mode.poly = {pts: tri, closed: true};
            pd.applyMode();
            document.getElementById('cropKeep').checked = true;
            return pd.S.active;
        };
        const q0 = pd.toWorld(Q, 2, 2);
        run('cropKeep');
        const p = pd.toWorld(Q, 0, 0);
        out.keep = [Q.canvas.width, Q.canvas.height, a(Q, 1, 1), a(Q, 5, 5), Q.ops.map(o => o.type).join(), p.x === q0.x && p.y === q0.y];
        const pix = [...Q.canvas.getContext('2d').getImageData(0, 0, 6, 6).data].join();
        const {replay} = await import('./pixels.js');
        out.replay = [...replay(Q.src, JSON.parse(JSON.stringify(Q.ops))).getContext('2d').getImageData(0, 0, 6, 6).data].join() === pix;
        pd.undo();
        out.keepUndo = Q.canvas.width;
        run('cropCut');
        out.cut = [Q.canvas.width, a(Q, 3, 3), a(Q, 7, 7), Q.ops.at(-1).type];
        pd.undo();
        const n0 = pd.S.layers.length;
        const C = run('cropMove');
        out.move = [C !== Q, C.canvas.width, C.canvas.height, a(C, 1, 1), a(Q, 3, 3), a(Q, 7, 7)];
        pd.undo();
        out.moveUndo = [pd.S.layers.length === n0, a(Q, 3, 3)];

        // 互動：真的派 pointer 事件
        pd.select(Q);
        document.getElementById('cropPolyShape').checked = true;
        pd.setMode('crop');
        pd.S.view.zoom = 10;
        const cv = document.getElementById('cv'), rc = cv.getBoundingClientRect();
        const at = (x, y) => {const w = pd.toWorld(Q, x, y), K = pd.S.view.zoom; return {clientX: rc.left + pd.S.view.px + w.x * K, clientY: rc.top + pd.S.view.py + w.y * K, pointerId: 1, button: 0, bubbles: true};};
        const fire = (type, x, y, extra) => cv.dispatchEvent(new PointerEvent(type, {...at(x, y), ...extra}));
        const click = (x, y) => {fire('pointerdown', x, y, {detail: 1}); fire('pointerup', x, y);};
        const pts = () => pd.S.mode.poly.pts.map(v => `${Math.round(v.x)},${Math.round(v.y)}`).join(' ');
        const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true}));
        click(1, 1); click(9, 1); click(9, 9);
        fire('pointerdown', 1, 9.5, {detail: 1, shiftKey: true}); fire('pointerup', 1, 9.5);
        out.shift = pts();
        key('Backspace');
        click(1.05, 1.05);
        out.closed = [pd.S.mode.poly.closed, pts()];
        fire('pointerdown', 5, 1, {detail: 1}); fire('pointermove', 5, 0, {buttons: 1}); fire('pointerup', 5, 0);
        out.insert = pts();
        click(7, 4);
        out.miss = pts();
        key('Backspace');
        out.reopen = pd.S.mode.poly.closed;
        key('Escape');
        out.esc = [pd.S.mode.type, pd.S.mode.poly];
        pd.cancelMode();
        document.getElementById('cropRectShape').checked = true;
        pd.S.layers.splice(pd.S.layers.indexOf(Q), 1);
        return out;
    });
    t.eq('多邊形（保留）：裁到外接矩形、多邊形外透明、內容不跳位', JSON.stringify(pg.keep), JSON.stringify([6, 6, 255, 0, 'mask,xform', true]));
    t.check('多邊形：步驟 JSON 來回後重播結果相同（專案存讀）', pg.replay);
    t.eq('多邊形（保留）：undo', pg.keepUndo, 10);
    t.eq('多邊形（移除）：多邊形內挖透明、尺寸不變', JSON.stringify(pg.cut), JSON.stringify([10, 0, 255, 'mask']));
    t.eq('多邊形（移到新圖層）：新層只有多邊形內、原圖挖掉', JSON.stringify(pg.move), JSON.stringify([true, 6, 6, 255, 0, 255]));
    t.eq('多邊形（移到新圖層）：一次 undo 還原', JSON.stringify(pg.moveUndo), JSON.stringify([true, 255]));
    t.eq('多邊形互動：Shift 鎖 45°', pg.shift, '1,1 9,1 9,9 1,9');
    t.eq('多邊形互動：點第一點閉合', JSON.stringify(pg.closed), JSON.stringify([true, '1,1 9,1 9,9']));
    t.eq('多邊形互動：點邊插點並直接拖曳', pg.insert, '1,1 5,0 9,1 9,9');
    t.eq('多邊形互動：閉合後點空白不變', pg.miss, '1,1 5,0 9,1 9,9');
    t.check('多邊形互動：Backspace 解開閉合', pg.reopen === false);
    t.eq('多邊形互動：Esc 清掉多邊形、留在裁切模式', JSON.stringify(pg.esc), JSON.stringify(['crop', null]));

    t.eq('變形：一開始沒有框', w.empty, 0);
    t.eq('變形：拉出左上角，畫布擴大', JSON.stringify(w.size), JSON.stringify([50, 50, 'warp']));
    t.check('變形：沒動到的點留在原地（含旋轉）', w.centerKeep);
    t.check('變形：拉出去的角有像素', w.corner > 0, `alpha=${w.corner}`);
    t.check('變形：再按一次接著編輯同一組框', w.resume);
    t.eq('變形：框沒有步驟時 Ctrl+Z 拿掉框', JSON.stringify(w.undoAtStart), JSON.stringify(['warp', 0]));
    t.eq('變形：沒東西可退時 Ctrl+Z 停住、留在變形模式', JSON.stringify(w.undoAtStart2), JSON.stringify(['warp', 0]));
    t.eq('變形：Ctrl+Y 把框加回來', JSON.stringify(w.redoAtStart), JSON.stringify([1, -10]));
    t.check('變形：不改直接確定，結果不變', w.resumeSame);
    t.check('變形：重設後確定＝拿掉變形、位置還原（框和步驟留著）', w.reset);
    t.check('變形：undo 回到變形後', w.undo);
    t.eq('變形：局部框只動框內、框外不變', JSON.stringify(w.local), JSON.stringify([40, 40, true, 255, 0, 255, 255]));
    t.eq('變形：Delete 刪掉目前的框', JSON.stringify(w.del), JSON.stringify([0, -1]));
    t.eq('變形：沒有框時 Ctrl+Z 救回刪掉的框', JSON.stringify(w.delUndo), JSON.stringify([1, 0]));
    t.eq('變形：有沒套用的修改時切換模式會問，確定就套用', JSON.stringify(w.leave), JSON.stringify([1, 0, 40]));
    t.eq('變形：離開模式後整段一筆 undo', w.leaveUndo, 1);
    t.eq('變形互動：拖曳拉出 4×4 的框', JSON.stringify(w.made), JSON.stringify([1, 4, 4, 32, 32, 4, 25]));
    t.eq('變形互動：Shift 拖曳選點、Ctrl 拖曳／點取消', JSON.stringify(w.sel), JSON.stringify([5, 4, 3]));
    t.eq('變形互動：拖點時 Shift 只沿水平', w.lock, '39,20 39,28 39,36');
    t.eq('變形互動：Shift 方向拖到一半不換，放開再按才重新決定', JSON.stringify(w.relock),
         JSON.stringify(['43,20 43,28 43,36', '43,32 43,40 43,48', '43,38 43,46 43,54']));
    t.eq('變形互動：拖把手調框大小，點等比例跟著', JSON.stringify(w.resize), JSON.stringify([2, 4, 34, 32, 39.1875]));
    t.eq('變形互動：點另一個框切換', JSON.stringify(w.switch), JSON.stringify([2, 0]));
    t.eq('變形：每個框各自 Ctrl+Z／Ctrl+Y，退到底拿掉框', JSON.stringify(w.modeUndo), JSON.stringify([4, 36, 1, 0, 2, 0, 39, 0]));
    t.eq('變形：步驟跟著框寫進 op，重新進來還能退', JSON.stringify(w.persist), JSON.stringify([1, 1, 1]));
    t.eq('變形：重新進來退到沒變形、再拿掉框、再按停住', JSON.stringify(w.persistUndo), JSON.stringify([36, 0, 'warp']));

    const px = await ev(async () => {
        const pd = window.__pd, out = {};
        const $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = c.height = 10;
        c.getContext('2d').fillRect(0, 0, 10, 10);
        const L = pd.addLayer(await createImageBitmap(c), 'px', null, null);
        const at = (cv, x, y) => [...cv.getContext('2d').getImageData(x, y, 1, 1).data].join();
        const key = (k, extra = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true, ...extra}));
        const cv = $('cv'), rc = cv.getBoundingClientRect();
        const scr = (x, y) => {const w = pd.toWorld(L, x, y), K = pd.S.view.zoom; return {clientX: rc.left + pd.S.view.px + w.x * K, clientY: rc.top + pd.S.view.py + w.y * K, pointerId: 1, button: 0, bubbles: true};};
        const fire = (type, x, y, extra) => cv.dispatchEvent(new PointerEvent(type, {...scr(x, y), ...extra}));
        const stroke = (pts, extra = {}) => {
            fire('pointerdown', ...pts[0], extra);
            for (const p of pts.slice(1)) fire('pointermove', ...p, {buttons: 1, ...extra});
            fire('pointerup', ...pts.at(-1), extra);
        };
        const types = () => L.ops.map(o => o.type).join();
        const {alert, confirm} = window;
        let alerts = 0, asked = 0;
        window.__warns = [];
        window.confirm = () => (asked++, true);

        $('pxPen').checked = true;
        $('pxSize').value = 1;
        $('pxRgb').value = '#ff0000';
        $('pxA').value = 128;
        pd.setMode('pixel');
        pd.S.view.zoom = 10;
        const m = pd.S.mode;
        stroke([[1.5, 1.5], [4.5, 1.5]]);
        out.stroke = [at(m.preview, 2, 1), at(m.preview, 4, 1), at(L.canvas, 2, 1), m.map.size];

        key('e'); key(']');
        stroke([[7.5, 7.5]]);
        out.erase = [$('pxErase').checked, +$('pxSize').value, at(m.preview, 8, 8), at(m.preview, 6, 6), m.map.size];
        stroke([[20, 20]]);
        out.outside = m.hist.length;
        key('z', {ctrlKey: true});
        const u = [m.map.size, at(m.preview, 8, 8)];
        key('y', {ctrlKey: true});
        out.modeUndo = [...u, m.map.size];

        $('pxRgb').value = '#00ff00';
        $('pxA').value = 255;
        stroke([[2.5, 1.5]], {altKey: true});
        out.pick = [$('pxRgb').value, $('colRgb').value, +$('pxA').value, m.map.size];

        const n0 = pd.hist.undos.length;
        pd.applyMode();
        out.apply = [pd.S.mode.type, types(), at(L.canvas, 2, 1), at(L.canvas, 7, 7), pd.hist.undos.length - n0];

        pd.setMode('pixel');
        key('b'); key('[');
        out.resume = pd.S.mode.map.size;
        stroke([[5.5, 5.5]]);
        pd.applyMode();
        out.merged = [types(), L.ops.at(-1).px.length];

        pd.setMode('scale');
        const s1 = pd.S.mode.type;
        pd.setMode('warp');
        out.blocked = [s1, pd.S.mode.type, window.__warns.length];

        pd.setMode('crop');
        pd.S.mode.rect = {ax: 0, ay: 0, bx: 6, by: 6};
        pd.applyMode();
        out.crop = [types(), L.canvas.width, at(L.canvas, 2, 1)];
        const {replay} = await import('./pixels.js');
        out.replay = at(replay(L.src, JSON.parse(JSON.stringify(L.ops))), 2, 1) === at(L.canvas, 2, 1);

        pd.setMode('pixel');
        $('pxClear').click();
        out.clear = [pd.S.mode.type, types(), at(L.canvas, 2, 1), pd.S.mode.map.size];
        pd.cancelMode();
        pd.undo();
        out.clearUndo = [types(), at(L.canvas, 2, 1)];

        pd.setMode('pixel');
        stroke([[0.5, 0.5]]);
        pd.setMode('move');
        out.leave = [asked, types(), L.ops.at(-1).px.length];
        pd.undo();
        out.leaveUndo = types();

        L.visible = false;
        pd.setMode('pixel');
        out.hidden = pd.S.mode.type;
        Object.assign(window, {alert, confirm});
        $('pxA').value = 255;
        pd.S.layers.splice(pd.S.layers.indexOf(L), 1);
        return out;
    });
    t.eq('像素：拖曳畫線（取代成色票 RGBA），確定前只改預覽', JSON.stringify(px.stroke), JSON.stringify(['255,0,0,128', '255,0,0,128', '0,0,0,255', 4]));
    t.eq('像素：E 切橡皮擦、] 放大筆刷，2px 筆刷擦成透明', JSON.stringify(px.erase), JSON.stringify([true, 2, '0,0,0,0', '0,0,0,255', 8]));
    t.eq('像素：點在圖外不記筆畫', px.outside, 2);
    t.eq('像素：模式內 Ctrl+Z／Ctrl+Y 一筆一筆', JSON.stringify(px.modeUndo), JSON.stringify([4, '0,0,0,255', 8]));
    t.eq('像素：Alt+點吸 RGB 連 alpha，跟顏色模式共用色票，不算筆畫', JSON.stringify(px.pick), JSON.stringify(['#ff0000', '#ff0000', 128, 8]));
    t.eq('像素：確定寫成一步 paint、一筆 undo', JSON.stringify(px.apply), JSON.stringify(['move', 'paint', '255,0,0,128', '0,0,0,0', 1]));
    t.eq('像素：最後一步是 paint 時接著編輯', px.resume, 8);
    t.eq('像素：再畫併進同一步', JSON.stringify(px.merged), JSON.stringify(['paint', 9]));
    t.eq('像素：有修補時擋下縮放、變形', JSON.stringify(px.blocked), JSON.stringify(['move', 'move', 2]));
    t.eq('像素：裁切放行，照順序疊在後面', JSON.stringify(px.crop), JSON.stringify(['paint,xform', 6, '255,0,0,128']));
    t.check('像素：步驟 JSON 來回後重播結果相同（專案存讀）', px.replay);
    t.eq('像素：清除修補拿掉所有 paint、留在像素模式', JSON.stringify(px.clear), JSON.stringify(['pixel', 'xform', '0,0,0,255', 0]));
    t.eq('像素：清除修補可以 undo', JSON.stringify(px.clearUndo), JSON.stringify(['paint,xform', '255,0,0,128']));
    t.eq('像素：有沒套用的筆畫時切換模式會問，確定就套用', JSON.stringify(px.leave), JSON.stringify([1, 'paint,xform,paint', 1]));
    t.eq('像素：undo 拿掉這次的修補', px.leaveUndo, 'paint,xform');
    t.eq('像素：圖層隱藏時不能進模式', px.hidden, 'move');

    // 專案存讀：用 OPFS 當工作資料夾（無頭 Chrome 開不了資料夾選擇視窗）
    t.page.on('dialog', d => d.accept());
    const p = await ev(async () => {
        const pd = window.__pd, out = {};
        const root = await navigator.storage.getDirectory();
        for await (const name of root.keys()) await root.removeEntry(name, {recursive: true});
        const img = await root.getDirectoryHandle('img', {create: true});
        const c = document.createElement('canvas'); c.width = 40; c.height = 20;
        c.getContext('2d').fillRect(0, 0, 40, 20);
        const fh = await img.getFileHandle('a.png', {create: true});
        const w = await fh.createWritable(); await w.write(await new Promise(r => c.toBlob(r))); await w.close();

        const log = [], {confirm, alert} = window;
        window.confirm = (m) => {log.push(m); return confirm.call(window, m);};
        window.alert = (m) => {log.push(m); return alert.call(window, m);};
        const $ = (id) => document.getElementById(id);
        const text = async (name) => (await (await root.getFileHandle(`${name}.pdproj.json`)).getFile()).text();
        const shown = (id, p) => Promise.race([p.then(() => false), new Promise(r => {const f = () => $(id).open ? r(true) : requestAnimationFrame(f); f();})]);
        // 回傳對話框預設檔名；沒跳對話框（被擋下）回傳 null
        const saveProj = async (name) => {
            const p = pd.saveProject();
            if (!await shown('dlgSave', p)) return p.then(() => null);
            const def = $('dlgName').value;
            $('dlgName').value = name;
            $('dlgSave').close('ok');
            await p;
            return def;
        };
        const openProj = async (name, how) => {
            const p = pd.openProject(await root.getFileHandle(`${name}.pdproj.json`), root, '');
            if (await shown('dlgOpen', p)) $('dlgOpen').close(how);
            await p;
        };
        const title = () => new Promise(r => requestAnimationFrame(() => r($('projName').textContent)));

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.hist.undos.length = pd.hist.redos.length = 0;
        await pd.setRoot(root);
        await pd.loadHandle(fh, img, 'img');
        const L = pd.S.active;
        pd.setMode('scale'); pd.S.mode.sx = pd.S.mode.sy = 0.5; pd.applyMode();
        $('colRgb').value = '#ff0000';
        $('colA').value = 128;
        $('colT').value = 1;
        pd.setMode('color'); pd.applyMode();
        L.x = 7;
        out.defNew = await saveProj('t');
        out.savedClean = [!pd.isUnsaved(), L.proj, await title()];
        L.x = 9;
        out.dirty = pd.isUnsaved();

        await openProj('t', 'replace');
        const M = pd.S.layers[0];
        out.reopen = [pd.S.layers.length, M.x, M.canvas.width, M.ops.length, M.srcPath, pd.isUnsaved(), pd.hist.undos.length, M.proj?.name, await title()];
        out.reopenPix = [...M.canvas.getContext('2d').getImageData(5, 5, 1, 1).data].join();

        log.length = 0;
        out.defOwn = [await saveProj('t'), log.length === 1 && !log[0].includes('不同')];

        pd.duplicateLayer();
        const D = pd.S.active;
        out.dupTag = D.proj === M.proj;
        M.save = false;
        await saveProj('u');
        M.save = true;
        pd.removeLayer(D);

        await openProj('u', 'add');
        const U = pd.S.layers.at(-1);
        out.add = [pd.S.layers.length, U.proj?.name, pd.S.active === U, U.x === M.x, U.scale === M.scale, await title()];
        await openProj('u', 'add');
        out.addTwice = pd.S.layers.length;
        pd.undo();
        out.addUndo = [pd.S.layers.length, (await title()).replace(' *', '')];
        pd.redo();

        log.length = 0;
        out.defMulti = await saveProj('t');
        out.diffNote = log.some(m => m.includes('不同'));
        out.tagKeep = [M.proj.name, U.proj.name, JSON.parse(await text('t')).layers.length];
        U.save = false;
        await saveProj('only');
        out.onlySaved = JSON.parse(await text('only')).layers.length;
        U.save = true;

        pd.select(M);
        const before = await text('t');
        const X = pd.addLayer(await createImageBitmap(c), 'dropped', null, null);
        out.dropTag = X.proj === M.proj;
        out.looseBlocked = await saveProj('t') === null && before === await text('t');
        for (const K of pd.S.layers) K.save = false;
        pd.select(M);
        out.btnOff = $('btnSaveProj').disabled;

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const kc = document.createElement('canvas'); kc.width = 40; kc.height = 20;
        kc.getContext('2d').fillRect(24, 0, 16, 20);
        const kh = await img.getFileHandle('kit.png', {create: true});
        const kw = await kh.createWritable(); await kw.write(await new Promise(r => kc.toBlob(r))); await kw.close();
        await pd.loadHandle(kh, img, 'img');
        pd.setMode('auto'); pd.applyMode(); pd.cancelMode();
        await saveProj('auto');
        await openProj('auto', 'replace');
        const [AS, AP] = pd.S.layers;
        pd.select(AP);
        pd.setMode('auto');
        out.autoKeep = [pd.S.layers.length, AP.auto?.key, AP.auto?.gid === AS.autoSrc, AS.visible, pd.S.mode.parts?.length, pd.S.mode.src === AS];
        pd.cancelMode();

        // 舊專案：世界座標是像素、全域 settings.scale，圖層沒有 scale
        const cur = pd.projectData(pd.S.layers.slice(0, 1));
        const old = {...cur, settings: {...cur.settings, scale: 0.5, applyScale: true}, layers: cur.layers.map(({scale, ...d}) => ({...d, x: 8, y: -4}))};
        const ow = await (await root.getFileHandle('old.pdproj.json', {create: true})).createWritable();
        await ow.write(JSON.stringify(old)); await ow.close();
        await openProj('old', 'replace');
        const OL = pd.S.layers[0];
        out.oldProj = [OL.x, OL.y, OL.scale, 'scale' in pd.projectData(pd.S.layers).settings, pd.projectData(pd.S.layers).layers[0].scale];
        await root.removeEntry('old.pdproj.json');
        Object.assign(window, {confirm, alert});
        return out;
    });
    t.eq('專案：沒有專案時預設存成新專案', p.defNew, 'project');
    t.eq('專案：存完沒有未存修改、存檔不改圖層歸屬', JSON.stringify(p.savedClean), JSON.stringify([true, null, '（未命名）']));
    t.check('專案：改了就標記未存', p.dirty);
    t.eq('專案：重開還原圖層、步驟、位置，undo 清空、記得歸屬', JSON.stringify(p.reopen), JSON.stringify([1, 7, 20, 2, 'img/a.png', false, 0, 't', 't']));
    t.eq('專案：重開後重播填色', p.reopenPix, '255,0,0,128');
    t.eq('專案：只開一個專案時預設存回它，圖層相同不提示', JSON.stringify(p.defOwn), JSON.stringify(['t', true]));
    t.check('專案：複製的圖層沿用歸屬', p.dupTag);
    t.eq('專案：加入疊在上面、選取加入的圖層、座標跟 scale 不變', JSON.stringify(p.add), JSON.stringify([2, 'u', true, true, true, 't + u *']));
    t.eq('專案：同一個專案不能加入兩次', p.addTwice, 2);
    t.eq('專案：undo 拿掉加入的圖層', JSON.stringify(p.addUndo), JSON.stringify([1, 't']));
    t.eq('專案：多個專案時預設新專案', p.defMulti, 'project');
    t.check('專案：存進舊專案但圖層不同時，確認視窗會提示', p.diffNote);
    t.eq('專案：存進別的專案不改歸屬', JSON.stringify(p.tagKeep), JSON.stringify(['t', 'u', 2]));
    t.eq('專案：只存 💾 打勾的圖層', p.onlySaved, 1);
    t.check('專案：新圖層歸選取圖層的專案', p.dropTag);
    t.check('專案：有拖進來的圖層時擋下存檔', p.looseBlocked);
    t.check('專案：💾 全關時存專案按鈕不能按', p.btnOff);
    t.eq('專案：自動拆的關係跟著存讀，重開還能再調', JSON.stringify(p.autoKeep), JSON.stringify([2, 'helmet', true, false, 1, true]));
    t.eq('專案：舊格式照 settings.scale 換成遊戲單位、每層填 scale，新存檔不寫全域 scale', JSON.stringify(p.oldProj), JSON.stringify([4, -2, 0.5, false, 0.5]));

    const o = await ev(async () => {
        const pd = window.__pd, out = {};
        const root = await navigator.storage.getDirectory(), img = await root.getDirectoryHandle('img');
        const alphaOf = async (c) => {c = c instanceof Blob ? await createImageBitmap(c) : c; const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const g = k.getContext('2d'); g.drawImage(c, 0, 0); return Math.max(...g.getImageData(0, 0, k.width, k.height).data.filter((_, i) => i % 4 === 3));};
        const save = async (name, bake) => {
            const p = pd.saveLayer();
            const dlg = document.getElementById('dlgSave');
            await new Promise(r => {const f = () => dlg.open ? r() : requestAnimationFrame(f); f();});
            out.shown = !document.getElementById('dlgBakeRow').hidden;
            document.getElementById('dlgName').value = name;
            document.getElementById('dlgBake').checked = bake;
            dlg.close('ok');
            await p;
            return alphaOf(await (await img.getFileHandle(`${name}.png`)).getFile());
        };
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.loadHandle(await img.getFileHandle('a.png'), img, 'img');
        const L = pd.S.active;
        L.opacity = 0.5;
        out.baked = await save('b', true);
        out.keep = [out.shown, L.opacity, L.srcPath];
        out.solid = await save('c', false);
        out.self = [await save('a', true), L.opacity, L.ops.length, await alphaOf(L.canvas)];
        out.hidden = !(await save('d', true), out.shown);
        return out;
    });
    t.check('不透明度：勾選烘入，PNG 變半透明', Math.abs(o.baked - 128) <= 1, `alpha=${o.baked}`);
    t.eq('不透明度：存成別的檔，勾選有出現、opacity 不變', JSON.stringify(o.keep), JSON.stringify([true, 0.5, 'img/a.png']));
    t.eq('不透明度：沒勾就存實心', o.solid, 255);
    t.check('不透明度：覆蓋原圖後 opacity 歸 1，不會乘兩次', Math.abs(o.self[0] - 128) <= 1 && o.self[1] === 1 && o.self[2] === 0 && o.self[3] === o.self[0], JSON.stringify(o.self));
    t.check('不透明度：100% 時不顯示勾選', o.hidden);

    // 一般存檔只存工作資料夾；OPFS 底下建一份假的 public/assets 給後面「存到 item」用
    const it = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), img = await root.getDirectoryHandle('img');
        const assets = await root.getDirectoryHandle('assets', {create: true});
        const json = await assets.getDirectoryHandle('json', {create: true});
        const tex = await assets.getDirectoryHandle('textures', {create: true});
        await tex.getDirectoryHandle('equips', {create: true});
        const output = await root.getDirectoryHandle('output', {create: true});
        const fh = await json.getFileHandle('item.json', {create: true});
        const w = await fh.createWritable(); await w.write('{}'); await w.close();
        const has = async (dir, name) => !!await dir.getFileHandle(name).catch(() => null);
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await new Promise(r => requestAnimationFrame(r));};

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.setAssets(assets);
        await pd.loadHandle(await img.getFileHandle('a.png'), img, 'img');
        const p = pd.saveLayer();
        await until(() => $('dlgSave').open);
        out.def = [$('dlgName').value, $('dlgPath').textContent.endsWith('output')];
        $('dlgSave').close('ok'); await p;
        out.saved = [await has(output, 'a-copy.png'), await has(output, 'a-copy.json')];

        // 存到 textures/：樹多一個根（不列 .tbd、minimap），只寫 PNG、圖層不動；跟別的資料夾撞 key 擋下、對話框留著
        await tex.getDirectoryHandle('.tbd', {create: true});
        await tex.getDirectoryHandle('minimap', {create: true});
        const icons = await tex.getDirectoryHandle('icons', {create: true});
        await (await icons.getFileHandle('dup.png', {create: true})).createWritable().then(async w => {await w.write('x'); await w.close();});
        const equips = await tex.getDirectoryHandle('equips');
        const L = pd.S.active, before = JSON.stringify([L.srcPath, L.path, L.ops.length]);
        const box = $('dlgTree');
        const kid = (w, name) => [...w.lastChild.children].find(k => k.classList.contains('tdir') && k.dataset.name === name);
        const alerts = window.__warns = [];
        let q = pd.saveLayer();
        await until(() => $('dlgSave').open);
        const roots = [...box.children].map(w => w.firstChild.textContent);
        const T = box.children[1];
        T.firstChild.click();
        await until(() => kid(T, 'equips'));
        out.texTree = [roots.join('|'), [...T.lastChild.children].filter(k => k.classList.contains('tdir')).map(k => k.dataset.name).sort().join()];
        kid(T, 'equips').firstChild.click();
        out.texPath = $('dlgPath').textContent;
        $('dlgName').value = 'dup';
        $('dlgSave').close('ok');
        await until(() => alerts.length && $('dlgSave').open);
        out.clash = [alerts[0], $('dlgSave').open, await has(equips, 'dup.png')];
        $('dlgName').value = 'a-tex';
        $('dlgSave').close('ok');
        await q;
        out.texSaved = [await has(equips, 'a-tex.png'), await has(equips, 'a-tex.json'), JSON.stringify([L.srcPath, L.path, L.ops.length]) === before, $('status').textContent];
        for (const n of ['.tbd', 'minimap', 'icons']) await tex.removeEntry(n, {recursive: true});
        await equips.removeEntry('a-tex.png');
        return out;
    });
    t.eq('存檔：預設存到 output/、檔名 -copy', JSON.stringify(it.def), JSON.stringify(['a-copy', true]));
    t.eq('存檔：只寫 PNG（不寫同名 .json）', JSON.stringify(it.saved), JSON.stringify([true, false]));
    t.eq('存檔：對話框多一個 textures 根，不列 .tbd、minimap', JSON.stringify([...it.texTree, it.texPath]),
         JSON.stringify(['▾ |▸ textures', 'equips,icons', 'textures/equips']));
    t.eq('存檔：存到 textures/ 跟別的資料夾撞 key 擋下、對話框留著', JSON.stringify(it.clash),
         JSON.stringify(['textures/icons/dup.png 已經有了（texture key 不能撞名），換個檔名', true, false]));
    t.eq('存檔：存到 textures/ 只寫 PNG、圖層不動', JSON.stringify(it.texSaved),
         JSON.stringify([true, false, true, '已匯出 textures/equips/a-tex.png']));

    // 多選批次存檔：樣板 * ＝圖層名、全存或全不存
    const bs = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), output = await root.getDirectoryHandle('output');
        const tex = await root.getDirectoryHandle('assets').then(a => a.getDirectoryHandle('textures'));
        const equips = await tex.getDirectoryHandle('equips'), icons = await tex.getDirectoryHandle('icons', {create: true});
        await (await icons.getFileHandle('dup.png', {create: true})).createWritable().then(async w => {await w.write('x'); await w.close();});
        const has = async (dir, name) => !!await dir.getFileHandle(name).catch(() => null);
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await new Promise(r => requestAnimationFrame(r));};
        const sq = () => {const c = document.createElement('canvas'); c.width = c.height = 4; c.getContext('2d').fillRect(0, 0, 4, 4); return createImageBitmap(c);};
        const warns = window.__warns = [];
        // warn＝預期被擋：等警告出現、對話框重開；否則送出就回來（呼叫端 await saveLayer）
        const submit = async (name, warn = false) => {
            const n = warns.length;
            $('dlgName').value = name;
            $('dlgSave').close('ok');
            if (warn) await until(() => warns.length > n && $('dlgSave').open);
            return warns[n] ?? null;
        };
        const open = async () => {const p = pd.saveLayer(); await until(() => $('dlgSave').open); return {p};};

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const P = pd.addLayer(await sq(), 'p', null, null), Q = pd.addLayer(await sq(), 'q', null, null);
        P.opacity = 0.5;
        pd.selectClick({ctrlKey: true}, P);
        let q = await open();
        out.dlg = [$('dlgTitle').textContent, $('dlgName').value, $('dlgMany').hidden, $('dlgMany').textContent, $('dlgBakeRow').hidden, $('dlgBakeLab').textContent];
        $('dlgName').value = 'n-*'; $('dlgName').dispatchEvent(new Event('input'));
        out.live = $('dlgMany').textContent;
        out.noStar = [await submit('x', true), $('dlgSave').open];
        window.__warnModal = true;
        await submit('x');
        await until(() => $('dlgWarn')?.open && $('dlgSave').open);
        const warnOk = $('dlgWarn').querySelector('[data-k=warnOk]');
        out.warnTop = document.activeElement === warnOk;
        warnOk.click();
        out.warnBack = $('dlgSave').open && document.activeElement === $('dlgName');
        window.__warnModal = false;
        await submit('z-*');
        await q.p;
        out.saved = [await has(output, 'z-p.png'), await has(output, 'z-q.png'), P.srcPath, P.ops.length, P.opacity, Q.srcPath, $('status').textContent];

        Q.name = 'p';
        q = await open();
        out.dup = [await submit('*-d', true), $('dlgSave').open];
        $('dlgSave').close('cancel'); await q.p;
        Q.name = 'q';

        const conf = window.confirm, asked = [];
        window.confirm = (m) => {asked.push(m); return false;};
        $('status').textContent = '-';
        q = await open();
        await submit('z-*'); await q.p;
        window.confirm = conf;
        out.over = [asked.length, asked[0]?.endsWith('這 2 個檔已存在，要全部覆蓋嗎？（取消＝一張都不存）'), $('status').textContent];

        P.name = 'dup';
        const srcBefore = JSON.stringify([P.srcPath, Q.srcPath, Q.path]);
        q = await open();
        const box = $('dlgTree'), T = box.children[1];
        const kid = (w, name) => [...w.lastChild.children].find(k => k.classList.contains('tdir') && k.dataset.name === name);
        T.firstChild.click();
        await until(() => kid(T, 'equips'));
        kid(T, 'equips').firstChild.click();
        out.texClash = [await submit('*', true), $('dlgSave').open, await has(equips, 'q.png')];
        await submit('e-*'); await q.p;
        out.tex = [await has(equips, 'e-dup.png'), await has(equips, 'e-q.png'), JSON.stringify([P.srcPath, Q.srcPath, Q.path]) === srcBefore, $('status').textContent];
        for (const n of ['e-dup.png', 'e-q.png']) await equips.removeEntry(n);
        await tex.removeEntry('icons', {recursive: true});
        for (const n of ['z-p.png', 'z-q.png']) await output.removeEntry(n);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        return out;
    });
    t.eq('批次存檔：標題、樣板預設 *-copy、預覽、半透明勾選', JSON.stringify(bs.dlg),
         JSON.stringify(['存檔：2 層', '*-copy', false, '2 層，* ＝圖層名：p-copy.png、q-copy.png', false, '烘入不透明度（1 層半透明）']));
    t.eq('批次存檔：改樣板即時預覽', bs.live, '2 層，* ＝圖層名：n-p.png、n-q.png');
    t.eq('批次存檔：沒寫 * 擋下、對話框留著', JSON.stringify(bs.noStar), JSON.stringify(['檔名要有 *（代表圖層名），不然每層都存成同一個檔名', true]));
    t.check('批次存檔：警告在存檔視窗上方，關閉後回到檔名', bs.warnTop && bs.warnBack);
    t.eq('批次存檔：照樣板存、拖進來的圖改成新原圖＋烘入', JSON.stringify(bs.saved),
         JSON.stringify([true, true, 'output/z-p.png', 0, 1, 'output/z-q.png', '已存 2 張到 output']));
    t.eq('批次存檔：同批同名擋下', JSON.stringify(bs.dup), JSON.stringify(['這批有同名的檔案，換個樣板或先改圖層名：\np-d.png', true]));
    t.eq('批次存檔：已存在一次問、取消一張都不存', JSON.stringify(bs.over), JSON.stringify([1, true, '-']));
    t.eq('批次存檔：textures 撞 key 一次擋、一張都沒寫', JSON.stringify(bs.texClash),
         JSON.stringify(['textures/icons/dup.png 已經有了（texture key 不能撞名），換個檔名', true, false]));
    t.eq('批次存檔：匯出 textures 圖層不動', JSON.stringify(bs.tex), JSON.stringify([true, true, true, '已匯出 2 張到 textures/equips']));

    // 合併：dialog 一律 accept，所以有半透明時會烘入
    const m = await ev(async () => {
        const pd = window.__pd, out = {};
        const sq = (n, color) => {const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, n, n); return createImageBitmap(c);};
        const at = (L, wx, wy) => [...L.canvas.getContext('2d').getImageData(Math.floor(wx - L.x + L.ox * L.canvas.width), Math.floor(wy - L.y + L.oy * L.canvas.height), 1, 1).data];
        const names = () => pd.S.layers.map(L => L.name).join();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.hist.undos.length = pd.hist.redos.length = 0;
        const A = pd.addLayer(await sq(20, '#f00'), 'A', null, null);
        const B = pd.addLayer(await sq(10, '#00f'), 'B', null, null);
        const C = pd.addLayer(await sq(10, '#0f0'), 'C', null, null);
        A.scale = B.scale = C.scale = 1;
        B.x = 30;
        C.visible = false;

        pd.mergeDown();
        out.hidden = names();
        pd.select(B);
        pd.mergeDown();
        const M = pd.S.active;
        out.down = [names(), M.x, M.y, M.a, M.canvas.width, M.canvas.height, M.oy, M.srcPath ?? null];
        out.pix = [at(M, 0, -10).join(), at(M, 30, -5).join()];
        pd.undo();
        out.undo = [names(), pd.S.layers[1] === B];
        pd.redo();
        out.redo = pd.S.layers[0] === M;
        pd.undo();

        C.visible = true;
        C.locked = true;
        B.opacity = 0.5;
        pd.mergeVisible();
        out.visible = [names(), at(pd.S.layers[0], 30, -5)[3]];

        pd.undo();
        pd.removeLayer(C);
        pd.redo();
        out.removed = names();
        pd.undo();
        out.removedUndo = names();
        pd.redo();

        pd.select(A);
        pd.duplicateLayer();
        const D = pd.S.active, samePos = D.x === A.x && D.y === A.y;
        pd.setMode('crop');
        pd.S.mode.rect = {ax: 0, ay: 0, bx: 5, by: 5};
        pd.applyMode();
        out.dup = [names(), samePos, D.canvas.width, A.canvas.width];
        pd.undo(); pd.undo();
        out.dupUndo = names();

        // scale 不同的圖層合併：取最小的 scale，畫面大小位置不變
        const X = Object.assign(pd.addLayer(await sq(8, '#f00'), 'X', null, null), {x: 0, y: 0, scale: 0.25});
        const Y = Object.assign(pd.addLayer(await sq(4, '#00f'), 'Y', null, null), {x: 3, y: 0, scale: 0.5});
        pd.select(Y);
        pd.mergeDown();
        const XY = pd.S.active, px2 = (wx, wy) => {const p = pd.toLocal(XY, wx, wy); return [...XY.canvas.getContext('2d').getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data].join();};
        out.mixed = [XY.scale, XY.canvas.width, XY.canvas.height, px2(-0.5, -1), px2(3, -1)];
        return out;
    });
    t.eq('合併：向下合併遇到隱藏的圖層會拒絕', m.hidden, 'A,B,C');
    t.eq('合併：新圖層在底層位置、沿用底層中心點、旋轉歸零、沒有原圖', JSON.stringify(m.down), JSON.stringify(['A-merged,C', 0, 0, 0, 45, 20, 1, null]));
    t.eq('合併：像素位置不變', JSON.stringify(m.pix), JSON.stringify(['255,0,0,255', '0,0,255,255']));
    t.eq('合併：undo 換回原本的圖層', JSON.stringify(m.undo), JSON.stringify(['A,B,C', true]));
    t.check('合併：redo 換回合併後的圖層', m.redo);
    t.check('合併可見：跳過鎖定的圖層、烘入不透明度', m.visible[0] === 'A-merged,C' && Math.abs(m.visible[1] - 128) <= 1, JSON.stringify(m.visible));
    t.eq('合併：刪掉的圖層不會被 redo 合併復活', m.removed, 'A,B');
    t.eq('刪除圖層：undo 救回', m.removedUndo, 'A,B,C');
    t.eq('複製：放在原圖層上面、位置相同、改副本不影響原圖層', JSON.stringify(m.dup), JSON.stringify(['A,A-copy,B', true, 5, 20]));
    t.eq('複製：undo 拿掉副本', m.dupUndo, 'A,B');
    t.eq('合併：scale 不同取最小的、畫面不變', JSON.stringify(m.mixed), JSON.stringify([0.25, 20, 8, '255,0,0,255', '0,0,255,255']));

    // 複製／貼上擺放
    const pose = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const copy = $('btnPoseCopy'), paste = $('btnPosePaste');
        const sq = (n) => {const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').fillRect(0, 0, n, n); return createImageBitmap(c);};
        const nums = (L) => [L.x, L.y, L.scale, L.a, L.ox, L.oy];
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.select(null);
        out.none = [copy.disabled, paste.disabled];

        const A = Object.assign(pd.addLayer(await sq(10), 'A', null, null), {x: 3, y: 4, scale: 0.5, a: 30, ox: 0.2, oy: 0.7});
        const B = pd.addLayer(await sq(20), 'B', null, null);
        pd.select(A);
        copy.click();
        A.x = 99;
        pd.select(B);
        const before = nums(B);
        paste.click();
        out.pasted = nums(B);
        pd.undo();
        out.undo = JSON.stringify(nums(B)) === JSON.stringify(before);
        out.source = A.x;
        pd.select(B);
        pd.setMode('crop');
        out.mode = [copy.disabled, paste.disabled];
        pd.cancelMode();
        out.left = paste.disabled;

        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#a05030'; g.fillRect(20, 20, 160, 160);
        g.strokeStyle = '#000'; g.lineWidth = 4; g.strokeRect(22, 22, 156, 156);
        g.fillStyle = '#000'; g.fillRect(20, 78, 160, 4); g.fillRect(68, 80, 4, 100);
        const H = pd.addLayer(await createImageBitmap(c), 'hood', null, null);
        pd.select(H);
        pd.setMode('split');
        pd.S.mode.start = {x: 100, y: 100};
        pd.splitRun(pd.S.mode);
        pd.applyMode();
        paste.click();
        out.linked = ['hood', 'hood-front', 'hood-back'].map(n => nums(pd.S.layers.find(L => L.name === n)));
        const [HO, HF, HB] = ['hood', 'hood-front', 'hood-back'].map(n => pd.S.layers.find(L => L.name === n));
        const widths = () => [HO, HF, HB].map(L => L.canvas.width);
        const rescale = (L, f) => {pd.select(L); pd.setMode('scale'); pd.S.mode.sx = pd.S.mode.sy = f; pd.applyMode();};
        const w0 = HO.canvas.width;
        rescale(HB, 0.5);
        out.rescale = [...widths(), HO.canvas.width === w0 / 2];
        pd.select(HF); pd.setMode('split');
        out.reSplit = [pd.S.mode.type, !!pd.S.mode.poly?.closed];
        pd.cancelMode();
        rescale(HF, 2);
        out.rescale100 = [...widths().map(w => w === w0), HO.ops.some(o => o.sg)];
        pd.undo();
        out.rescaleUndo = widths().every(w => w === w0 / 2);
        HF.ops = [...HF.ops, {type: 'alpha', t: 1}];
        pd.select(HO); pd.setMode('scale');
        out.rescaleBlock = pd.S.mode.type;

        const names = () => [HO.name, HF.name, HB.name];
        const X = pd.addLayer(await createImageBitmap(c), 'x', null, null);
        pd.setMode('move');
        HO.poolId = 'old';
        pd.renameLayer(HF, 'cap');
        out.rename = [...names(), HO.poolId];
        pd.renameLayer(X, 'cap-back');
        pd.renameLayer(HO, 'x');
        pd.renameLayer(X, '   ');
        out.renameDup = [X.name, ...names()];
        pd.undo();
        out.renameUndo = [...names(), HO.poolId];
        const nameEl = () => [...document.querySelectorAll('#layers .layer .name')].find(s => s.textContent.startsWith('x '));
        nameEl().click();
        nameEl().click();
        const inp = document.querySelector('#layers .layer input');
        out.renameInput = inp?.value;
        inp.value = 'y';
        inp.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
        out.renamed = [X.name, !!document.querySelector('#layers .layer input')];
        return out;
    });
    const posed = [3, 4, 0.5, 30, 0.2, 0.7];
    t.eq('擺放：沒選圖層兩顆都反灰', JSON.stringify(pose.none), JSON.stringify([true, true]));
    t.eq('擺放：六個數字照寫（不補償 x／y）', JSON.stringify(pose.pasted), JSON.stringify(posed));
    t.check('擺放：貼上一筆 undo', pose.undo);
    t.eq('擺放：複製的是當下的值，來源之後改不影響', pose.source, 99);
    t.eq('擺放：模式中可複製、貼上反灰，離開恢復', JSON.stringify([...pose.mode, pose.left]), JSON.stringify([false, true, false]));
    t.eq('擺放：前後片連動層一起貼', JSON.stringify(pose.linked), JSON.stringify([posed, posed, posed]));
    t.check('手動前後片：縮放選後片，三片一起變', pose.rescale[0] === pose.rescale[1] && pose.rescale[1] === pose.rescale[2] && pose.rescale[3], JSON.stringify(pose.rescale));
    t.eq('手動前後片：縮放後還能進前後片模式、切線還在', JSON.stringify(pose.reSplit), JSON.stringify(['split', true]));
    t.eq('手動前後片：回到 100% 拿掉縮放步驟', JSON.stringify(pose.rescale100), JSON.stringify([true, true, true, false]));
    t.check('手動前後片：undo 三片一起退', pose.rescaleUndo);
    t.eq('手動前後片：有一片加過步驟整組擋下', pose.rescaleBlock, 'move');
    t.eq('改名：前後片整組改基底名、pool id 跟著變', JSON.stringify(pose.rename), JSON.stringify(['cap', 'cap-front', 'cap-back', 'cap']));
    t.eq('改名：重名、空白不套用', JSON.stringify(pose.renameDup), JSON.stringify(['x', 'cap', 'cap-front', 'cap-back']));
    t.eq('改名：undo 整組退、id 也退', JSON.stringify(pose.renameUndo), JSON.stringify(['hood', 'hood-front', 'hood-back', 'old']));
    t.eq('改名：雙擊名字開輸入框帶目前名字', pose.renameInput, 'x');
    t.eq('改名：Enter 套用、輸入框收起', JSON.stringify(pose.renamed), JSON.stringify(['y', false]));

    // 數字框 focus 時的 Ctrl+Z／Y
    const nz = await ev(async () => {
        const pd = window.__pd, out = {}, inp = document.getElementById('pX');
        const c = document.createElement('canvas'); c.width = c.height = 4;
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.setMode('move');
        const L = Object.assign(pd.addLayer(await createImageBitmap(c), 'nz', null, null), {x: 10});
        pd.select(L);
        const key = (k, extra = {}) => inp.dispatchEvent(new KeyboardEvent('keydown', {key: k, ctrlKey: true, bubbles: true, cancelable: true, ...extra}));
        const type = (v) => {inp.value = v; inp.dispatchEvent(new Event('input', {bubbles: true}));};
        const commit = (v) => {type(v); inp.dispatchEvent(new Event('change', {bubbles: true}));};
        inp.focus();
        commit('25');
        commit('30');
        key('z');
        out.undo = [L.x, inp.value, document.activeElement === inp];
        key('y');
        out.redo = [L.x, inp.value, document.activeElement === inp];
        key('z', {shiftKey: true});
        out.redoShift = [L.x, inp.value];
        type('99');
        key('z');
        out.typedZ = [L.x, inp.value];
        key('z');
        out.typedZ2 = [L.x, inp.value];
        type('77');
        key('y');
        out.typedY = [L.x, inp.value];
        inp.blur();
        return out;
    });
    t.eq('數字框：Ctrl+Z 走工具 undo、框刷新、焦點留著', JSON.stringify(nz.undo), JSON.stringify([25, '25', true]));
    t.eq('數字框：Ctrl+Y redo', JSON.stringify(nz.redo), JSON.stringify([30, '30', true]));
    t.eq('數字框：Ctrl+Shift+Z 也是 redo（已是最新，不動）', JSON.stringify(nz.redoShift), JSON.stringify([30, '30']));
    t.eq('數字框：打了沒套用，第一下 Ctrl+Z 只還原框', JSON.stringify(nz.typedZ), JSON.stringify([30, '30']));
    t.eq('數字框：再一下才真的 undo', JSON.stringify(nz.typedZ2), JSON.stringify([25, '25']));
    t.eq('數字框：打了沒套用，Ctrl+Y 丟掉輸入並 redo', JSON.stringify(nz.typedY), JSON.stringify([30, '30']));

    t.eq('載入的圖層預設 scale 0.25', r.loadScale, 0.25);
    t.eq('載入：尺寸', JSON.stringify(r.load), JSON.stringify({w: 100, h: 50, x: 8, y: 32}));
    t.eq('trim 後內容不跳位', JSON.stringify(r.trim), JSON.stringify({w: 80, h: 40, x: 8, y: 27}));
    t.eq('裁切後內容不跳位', JSON.stringify(r.crop), JSON.stringify({w: 40, h: 40, x: -12, y: 27}));
    t.eq('undo 還原裁切', JSON.stringify(r.undo), JSON.stringify(r.trim));
    t.eq('redo 重做裁切', JSON.stringify(r.redo), JSON.stringify(r.crop));
    t.eq('縮放以中心點為準，x/y 不變', JSON.stringify(r.scale), JSON.stringify({w: 20, h: 20, x: -12, y: 27}));
    t.eq('trim＋裁切＋縮放合成一步', r.ops, 1);
    t.check('縮兩次 50% 跟直接縮 25% 像素相同（都從原圖取樣）', r.fromSrc);
    t.eq('縮放的 % 以原圖為 100', JSON.stringify(r.srcPct), JSON.stringify(['25', 32]));
    t.check('改中心點時內容不跳位', r.originKeep);
    t.eq('alpha < 60 清除', JSON.stringify(r.alpha), JSON.stringify([0, 0, 200, 255]));
    t.eq('填色：alpha >= 門檻的整組換掉，其餘不動', JSON.stringify(r.fill), JSON.stringify(['0,10,200,200', '0,0,255,200', 'fill']));
    t.check('填色：undo 還原', r.fillUndo);
    t.eq('去色：滴管吸 RGB', r.picked, '#ff0000');
    t.eq('去色：RGB 完全相等的變透明', r.key, '0,10,0,255');
    t.eq('擺放數字（遊戲單位）', r.place, '{"x":-12,"y":27,"a":30,"scale":1,"ox":0.5,"oy":1}');
    t.eq('trim 忽略低於門檻的雜訊', JSON.stringify(r.noise), JSON.stringify([20, 30]));
    t.eq('裁切（移除）：框內挖透明、尺寸位置不變', JSON.stringify(r.erase), JSON.stringify([10, 10, true, 0, 0, 255, 255, 'erase']));
    t.eq('裁切（移除）：undo 還原', JSON.stringify(r.eraseUndo), JSON.stringify([0, 255]));
    t.eq('裁切（複製到新圖層）：新層在上面、內容不跳位、原圖不變、名字沿用', JSON.stringify(r.copyNew), JSON.stringify([true, 4, 5, true, 255, true]));
    t.eq('裁切（移到新圖層）：原圖框內變透明', JSON.stringify(r.moveNew), JSON.stringify([true, 4, 5, true, 0, true]));
    t.eq('裁切（移到新圖層）：一次 undo 拿掉新層＋還原原圖', JSON.stringify(r.moveUndo), JSON.stringify([true, true, 255]));
    t.eq('裁切（移到新圖層）：redo', JSON.stringify(r.moveRedo), JSON.stringify([true, 0]));

    const au = await ev(async () => {
        const pd = window.__pd, out = {};
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ffff00'; g.fillRect(20, 20, 50, 50);
        g.fillStyle = '#ff0000'; g.fillRect(120, 30, 60, 40);
        g.fillStyle = '#0000ff'; g.fillRect(10, 90, 80, 80);
        g.fillRect(150, 150, 2, 2);
        g.clearRect(95, 5, 1, 1); g.fillStyle = 'rgba(255,0,0,0.04)'; g.fillRect(95, 5, 1, 1);
        const O = pd.addLayer(await createImageBitmap(c), 'other', null, null);
        const S = pd.addLayer(await createImageBitmap(c), 'src', null, null);
        const before = pd.S.layers.length, conf = window.confirm;
        const $ = (id) => document.getElementById(id);
        const type = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event('change'));};
        const find = (n) => pd.S.layers.find(L => L.name === n);
        const px = (L, x, y) => [...L.canvas.getContext('2d').getImageData(x, y, 1, 1).data].join();
        // 設定的專案根目錄借放在 assets/ 底下：放在 OPFS 根目錄會多一列檔案樹，後面的分隔線拖曳測試會失準
        const opfs = await (await navigator.storage.getDirectory()).getDirectoryHandle('assets');
        const disk = async () => JSON.parse(await (await (await (await opfs.getDirectoryHandle('tools')).getFileHandle('settings.json')).getFile()).text());
        await pd.ST.load(opfs);
        pd.autoSet({helmet: {pct: 50, x: -2, y: 2}});
        await pd.ST.flush();
        out.stored = [(await disk()).auto.helmet, Object.keys(JSON.parse(localStorage.getItem('paperdoll.auto'))).sort().join()];

        pd.setMode('auto');
        out.enter = [pd.S.mode.type, pd.S.layers.length === before, S.visible, $('modeAuto').querySelector('.ok').disabled];
        pd.autoRevoke();
        out.revokeEarly = [pd.S.mode.type, pd.S.layers.length === before];

        pd.setMode('auto');
        const m = pd.S.mode, n0 = pd.hist.undos.length;
        const nameCls = (k) => $(`au-${k}-name`).className;
        $('au-helmet-name').click();
        out.pickEarly = [pd.S.active === S, nameCls('helmet')];
        pd.applyMode();
        pd.select(find('src-armor'));
        $('au-boots-name').click();
        out.pickSkip = [pd.S.active === find('src-armor'), nameCls('boots')];
        $('au-helmet-name').click();
        out.pick = [pd.S.mode === m, pd.S.active === find('src-helmet'), nameCls('helmet'), nameCls('armor')];
        const H = find('src-helmet'), A = find('src-armor');
        out.split = [pd.S.mode === m, $('modeAuto').querySelector('.ok').disabled, pd.hist.undos.length - n0, $('au-boots-pct').disabled];
        out.layers = pd.S.layers.slice(before - 1).map(L => L.name).join();
        out.boots = !!find('src-boots');
        out.helmet = [H.canvas.width, H.canvas.height, H.x, H.y, H.ox, H.oy, px(H, 15, 10), H.ops.map(o => o.type).join()];
        out.armor = [A.canvas.width, A.canvas.height, A.x, A.y, px(A, 8, 5)];
        out.hidden = [S.visible, pd.S.active === H];
        pd.applyMode();
        out.splitOnce = pd.S.layers.length - before;
        pd.undo();
        out.undoStop = [pd.S.mode === m, !!find('src-helmet'), pd.hist.undos.length - n0];

        const c0 = H.canvas, T = m.T.canvas;
        type('au-helmet-x', 4);
        out.moved = [H.canvas === c0, H.x];
        type('au-helmet-pct', 25);
        out.rescaled = [H.canvas.width, m.T.canvas === T, pd.S.mode === m, pd.hist.undos.length - n0, pd.S.auto.helmet.pct];
        pd.undo();
        out.stepUndo = [pd.S.mode === m, H.canvas.width, H.x, pd.S.auto.helmet.pct, $('au-helmet-pct').value];
        pd.redo();
        out.stepRedo = [H.canvas.width, pd.S.auto.helmet.pct];
        const c1 = H.canvas;
        type('au-helmet-scale', 0.5);
        out.scaleEdit = [H.canvas === c1, H.scale, pd.S.auto.helmet.scale, $('au-helmet-scale').value];
        pd.undo();
        out.scaleUndo = [H.scale, pd.S.auto.helmet.scale];
        pd.select(S);
        out.keepMode = pd.S.mode === m;
        pd.select(O);
        out.leaveOther = [pd.S.mode.type, !!find('src-helmet'), pd.hist.undos.length - n0];

        // 縮放模式拉自動零件：改存檔%（重烤）、scale 不動、等比、一筆 undo
        pd.select(H);
        pd.setMode('scale');
        const lock = pd.S.mode.lock;
        pd.S.mode.sx = pd.S.mode.sy = 0.5;
        const nS = pd.hist.undos.length;
        pd.applyMode();
        out.handle = [lock, H.ops.at(-1).pct, H.canvas.width, H.scale, pd.S.mode.type, pd.hist.undos.length - nS, pd.S.auto.helmet.pct];
        pd.undo();
        out.handleUndo = [H.ops.at(-1).pct, H.canvas.width];

        pd.autoSet({...pd.S.auto, helmet: {pct: 40, x: 0, y: 0}});
        pd.select(S);
        pd.setMode('auto');
        const r = pd.S.mode;
        out.resume = [r.type, r.parts?.length, $('au-helmet-pct').value, $('au-helmet-x').value, $('modeAuto').querySelector('.ok').disabled];
        const n1 = pd.hist.undos.length;
        type('au-helmet-x', 6);
        type('au-helmet-y', 3);
        out.resumeUndo = [pd.hist.undos.length - n1, r.hist.length];
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        out.esc = [pd.S.mode.type, !!find('src-helmet'), H.x];
        pd.undo();
        out.resumeUndone = [H.x, H.y, !!find('src-helmet')];

        // 畫布拖曳：真的派 pointer 事件；cover 疊在頭盔上面，要穿過它抓頭盔
        const cv = $('cv'), rc = cv.getBoundingClientRect();
        const atW = (w) => ({clientX: rc.left + pd.S.view.px + w.x * pd.S.view.zoom, clientY: rc.top + pd.S.view.py + w.y * pd.S.view.zoom, pointerId: 1, button: 0, bubbles: true});
        const fireW = (type, w, extra = {}) => cv.dispatchEvent(new PointerEvent(type, {...atW(w), ...extra}));
        const dragW = (a, b) => {fireW('pointerdown', a); fireW('pointermove', b, {buttons: 1}); fireW('pointerup', b);};
        const arrow = (k, extra = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true, ...extra}));
        const cover = pd.addLayer(await createImageBitmap(c), 'cover', null, null);
        const h0 = pd.toWorld(H, 7, 1), Hx = H.x;
        pd.setMode('auto');
        out.dragBefore = [pd.S.mode.parts, (dragW(h0, {x: h0.x + 2, y: h0.y}), cover.x)];
        pd.cancelMode();
        pd.select(S);
        pd.setMode('auto');
        const n2 = pd.hist.undos.length;
        dragW(h0, {x: h0.x + 2, y: h0.y + 1});
        const am = pd.S.mode;
        out.drag = [pd.S.mode.type, pd.S.active === H, cover.x, H.x, H.y, $('au-helmet-x').value, pd.S.auto.helmet.x, am.hist.length];
        arrow('ArrowRight', {shiftKey: true});
        arrow('ArrowUp');
        out.arrow = [H.x, H.y, $('au-helmet-y').value, pd.S.auto.helmet.x, am.hist.length, pd.hist.undos.length - n2];
        arrow('z', {ctrlKey: true});
        out.arrowUndo = [pd.S.mode === am, H.y, pd.S.auto.helmet.y, $('au-helmet-y').value];
        arrow('y', {ctrlKey: true});
        out.arrowRedo = H.y;
        const Hx1 = H.x;
        dragW({x: 1000, y: 1000}, {x: 1010, y: 1000});
        H.locked = true;
        dragW(pd.toWorld(H, 7, 1), {x: h0.x + 30, y: h0.y});
        H.locked = false;
        out.dragMiss = [pd.S.mode.type, pd.S.active === H, H.x === Hx1];
        pd.cancelMode();
        pd.undo();
        out.dragUndo = [H.x === Hx, H.y];
        pd.removeLayer(cover);

        // 零件拆前後片：mask 插在縮小前面（追線用縮小前的圖），改 scale% 前後片跟著重播、拖曳一起搬
        pd.select(H);
        pd.setMode('split');
        const sm = pd.S.mode;
        sm.poly = {pts: [{x: 0, y: 0}, {x: 30, y: 0}, {x: 30, y: 20}], closed: true};
        out.splitImg = [sm.img.width, sm.img.height];
        pd.applyMode();
        const HF = find('src-helmet-front'), HB = find('src-helmet-back');
        out.autoSplit = [HF.ops.map(o => o.type).join(), HB.canvas.width === H.canvas.width, H.visible];
        pd.select(HF);
        pd.setMode('auto');
        type('au-helmet-pct', 35);
        out.autoSplitScale = [H.canvas.width, HF.canvas.width, HB.canvas.width, HF.ops.map(o => o.type).join()];
        arrow('ArrowRight');
        out.autoSplitMove = [HF.x === H.x, HB.x === H.x];
        pd.select(find('src-armor'));
        $('au-helmet-name').click();
        out.pickFront = [pd.S.mode.type, pd.S.active === HF, document.querySelectorAll('#layers .layer.grp').length, $('au-helmet-name').className];
        $('pOp').value = 40;
        $('pOp').dispatchEvent(new Event('input'));
        out.groupOp = [H.opacity, HF.opacity, HB.opacity, find('src-armor').opacity];
        for (const M of [H, HF, HB]) M.opacity = 1;
        type('au-helmet-pct', 25);
        arrow('ArrowLeft');
        pd.cancelMode();
        pd.select(HF); pd.setMode('split'); pd.splitRevoke();
        out.autoSplitRevoke = [!!find('src-helmet-front'), !!find('src-helmet-back'), H.visible];

        H.ops = [...H.ops, {type: 'paint', px: [[0, 0, 0, 255, 0, 255]]}];
        pd.select(H);
        pd.setMode('auto');
        out.paintEnter = pd.S.mode.type;
        window.confirm = () => false;
        type('au-helmet-pct', 30);
        out.paintNo = [H.canvas.width, H.ops.at(-1).type, $('au-helmet-pct').value];
        window.confirm = () => true;
        type('au-helmet-pct', 30);
        out.paintYes = [H.canvas.width, H.ops.map(o => o.type).join()];
        window.confirm = conf;
        pd.cancelMode();

        const ops = H.ops;
        H.ops = [...ops.slice(0, -1), {...ops.at(-1), pct: undefined}];
        pd.setMode('auto');
        out.edited = pd.S.mode.type;
        H.ops = ops;

        pd.setMode('auto');
        pd.autoRevoke();
        out.revoke = [pd.S.mode.type, pd.S.layers.length === before, S.visible, pd.S.active === S];
        pd.undo();
        out.revokeUndo = [pd.S.layers.length - before, S.visible, !!find('src-helmet')];

        pd.select(S);
        pd.setMode('auto');
        type('au-armor-x', 5);
        pd.removeLayer(find('src-armor'));
        out.delPart = [pd.S.mode.type, pd.S.mode.parts?.length];
        pd.undo();
        pd.cancelMode();
        pd.undo();
        out.delNoRevive = [!!find('src-armor'), !!find('src-helmet')];
        pd.removeLayer(find('src-armor'));
        pd.select(S);
        pd.setMode('auto');
        pd.removeLayer(find('src-helmet'));
        out.delAll = [pd.S.mode.type, S.visible];
        pd.select(S);
        pd.setMode('auto');
        out.again = [pd.S.mode.type, pd.S.mode.parts];
        pd.cancelMode();

        pd.autoSet(null);
        await pd.ST.flush();
        out.reset = [JSON.stringify(await disk()), $('au-helmet-pct').value];
        pd.removeLayer(S);
        pd.removeLayer(O);
        return out;
    });
    t.eq('自動：數字只存跟內建不一樣的進 tools/settings.json、localStorage 只剩介面狀態', JSON.stringify(au.stored),
         JSON.stringify([{pct: 50, x: -2, y: 2}, 'cls,hand,headLink,headSmall,kind,split,splitG,spm']));
    t.eq('自動：進模式什麼都不動、確定可以按', JSON.stringify(au.enter), JSON.stringify(['auto', true, true, false]));
    t.eq('自動：還沒拆時取消＝離開', JSON.stringify(au.revokeEarly), JSON.stringify(['move', true]));
    t.eq('自動：確定才拆、留在模式、確定反灰、記一筆 undo、空的零件那行反灰', JSON.stringify(au.split), JSON.stringify([true, true, 1, true]));
    t.eq('自動：零件疊在原圖上（由下往上 護甲、頭盔）', au.layers, 'src,src-armor,src-helmet');
    t.check('自動：象限裡只有雜點就略過', !au.boots);
    t.eq('自動：頭盔＝右上的塊去綠裁到剛好再縮放（裁切、縮小分兩步）、x/y 是遊戲單位', JSON.stringify(au.helmet), JSON.stringify([30, 20, -2, 2, 0.5, 1, '255,0,0,255', 'alpha,removeGreen,blobs,xform,xform']));
    t.eq('自動：護甲跨過中線也整塊留下、預設 20%', JSON.stringify(au.armor), JSON.stringify([16, 16, 0.25, 26.5, '0,0,255,255']));
    t.eq('自動：原圖隱藏、選取頭盔', JSON.stringify(au.hidden), JSON.stringify([false, true]));
    t.eq('自動：還沒拆點零件名沒反應、不能點', JSON.stringify(au.pickEarly), JSON.stringify([true, 'auName']));
    t.eq('自動：略過的零件名點了沒反應', JSON.stringify(au.pickSkip), JSON.stringify([true, 'auName']));
    t.eq('自動：點零件名選那層、留在模式、那列反白', JSON.stringify(au.pick), JSON.stringify([true, true, 'auName pick on', 'auName pick']));
    t.eq('自動：拆了前後片點名選前片、同組另兩層淡反白', JSON.stringify(au.pickFront), JSON.stringify(['auto', true, 2, 'auName pick on']));
    t.eq('不透明度：前後片整組一起改', JSON.stringify(au.groupOp), JSON.stringify([0.4, 0.4, 0.4, 1]));
    t.eq('自動：拆完再按確定不會再拆', au.splitOnce, 2);
    t.eq('自動：剛拆完 Ctrl+Z 停住、不退拆', JSON.stringify(au.undoStop), JSON.stringify([true, true, 1]));
    t.eq('自動：只改 x 不重新縮放', JSON.stringify(au.moved), JSON.stringify([true, 4]));
    t.eq('自動：改 scale 只重取樣、不重新去綠、模式內不記全域 undo、寫回預設', JSON.stringify(au.rescaled), JSON.stringify([15, true, true, 1, 25]));
    t.eq('自動：模式內 Ctrl+Z 退一步、預設跟著退', JSON.stringify(au.stepUndo), JSON.stringify([true, 30, 4, 50, '50']));
    t.eq('自動：模式內 Ctrl+Y 重做', JSON.stringify(au.stepRedo), JSON.stringify([15, 25]));
    t.eq('自動：改 scale 不重烤、寫回預設', JSON.stringify(au.scaleEdit), JSON.stringify([true, 0.5, 0.5, '0.5']));
    t.eq('自動：改 scale 可以 undo', JSON.stringify(au.scaleUndo), JSON.stringify([0.25, 0.25]));
    t.eq('自動：縮放模式拉零件＝改存檔%（等比、重烤）、scale 不動、一筆 undo', JSON.stringify(au.handle), JSON.stringify([true, 12.5, 8, 0.25, 'move', 1, 12.5]));
    t.eq('自動：縮放模式改存檔% 可以 undo', JSON.stringify(au.handleUndo), JSON.stringify([25, 15]));
    t.check('自動：點原圖不離開模式', au.keepMode);
    t.eq('自動：點別的圖層＝離開、保留零件、調整另記一筆', JSON.stringify(au.leaveOther), JSON.stringify(['move', true, 2]));
    t.eq('自動：選原圖再進來是調整，面板顯示零件的實際值', JSON.stringify(au.resume), JSON.stringify(['auto', 2, '25', '4', true]));
    t.eq('自動：調整中每個修改各一步、離開前不記全域', JSON.stringify(au.resumeUndo), JSON.stringify([0, 2]));
    t.eq('自動：Esc＝離開、保留結果', JSON.stringify(au.esc), JSON.stringify(['move', true, 6]));
    t.eq('自動：undo 退回這次調整', JSON.stringify(au.resumeUndone), JSON.stringify([4, 2, true]));
    t.eq('自動：還沒拆時拖畫布不做事', JSON.stringify(au.dragBefore), JSON.stringify([null, 0]));
    t.eq('自動：拖零件（穿過上面的圖層）、面板跟預設跟著改、一次拖曳一步', JSON.stringify(au.drag), JSON.stringify(['auto', true, 0, 6, 3, '6', 6, 1]));
    t.eq('自動：方向鍵微調（Shift 10px）、每按一下一步', JSON.stringify(au.arrow), JSON.stringify([8.5, 2.75, '2.75', 8.5, 3, 0]));
    t.eq('自動：Ctrl+Z 退一下方向鍵、面板跟預設跟著退', JSON.stringify(au.arrowUndo), JSON.stringify([true, 3, 3, '3']));
    t.eq('自動：Ctrl+Y 重做方向鍵', au.arrowRedo, 2.75);
    t.eq('自動：點空白／鎖定的零件不動、不離開模式', JSON.stringify(au.dragMiss), JSON.stringify(['auto', true, true]));
    t.eq('自動：undo 退回拖曳', JSON.stringify(au.dragUndo), JSON.stringify([true, 2]));
    t.eq('自動：有 paint 的零件可以進來調', au.paintEnter, 'auto');
    t.eq('自動：改 scale 問清除修補，否＝數字退回', JSON.stringify(au.paintNo), JSON.stringify([15, 'paint', '25']));
    t.eq('自動：零件拆前後片：追線用縮小前的圖、mask 插在縮小前面、原圖隱藏', JSON.stringify([au.splitImg, au.autoSplit]), JSON.stringify([[60, 40], ['alpha,removeGreen,blobs,xform,mask,xform', true, false]]));
    t.eq('自動：改 scale% 前後片跟著重播', JSON.stringify(au.autoSplitScale), JSON.stringify([21, 21, 21, 'alpha,removeGreen,blobs,xform,mask,xform']));
    t.eq('自動：方向鍵搬零件，前後片跟著搬', JSON.stringify(au.autoSplitMove), JSON.stringify([true, true]));
    t.eq('自動：撤掉零件的前後片', JSON.stringify(au.autoSplitRevoke), JSON.stringify([false, false, true]));
    t.eq('自動：是＝清掉 paint 再縮放', JSON.stringify(au.paintYes), JSON.stringify([18, 'alpha,removeGreen,blobs,xform,xform']));
    t.eq('自動：零件拆完後改過就擋下', au.edited, 'move');
    t.eq('自動：取消＝刪零件、顯示原圖、選原圖', JSON.stringify(au.revoke), JSON.stringify(['move', true, true, true]));
    t.eq('自動：取消可以 undo', JSON.stringify(au.revokeUndo), JSON.stringify([2, false, true]));
    t.eq('自動：刪部分零件留在模式', JSON.stringify(au.delPart), JSON.stringify(['auto', 1]));
    t.eq('自動：離開模式後 undo 救回刪掉的零件', JSON.stringify(au.delNoRevive), JSON.stringify([true, true]));
    t.eq('自動：零件刪光就離開、原圖維持隱藏', JSON.stringify(au.delAll), JSON.stringify(['move', false]));
    t.eq('自動：零件刪光後可以再拆', JSON.stringify(au.again), JSON.stringify(['auto', null]));
    t.eq('自動：還原預設（settings.json 變空）', JSON.stringify(au.reset), JSON.stringify(['{}', '28']));

    // 護具男女兩組數字：header 男｜女切換、拆過就照新那組重擺（一步 undo 連性別一起退）、還原預設只還原目前性別
    const sx = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ff0000'; g.fillRect(120, 30, 60, 40);
        g.fillStyle = '#0000ff'; g.fillRect(10, 90, 80, 80);
        Object.assign(pd.S, {layers: [], active: null});
        pd.cancelMode();
        const type = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event('change'));};
        pd.setDoll({sex: 'm'});
        pd.autoSet({helmet: {pct: 50, scale: 0.25, x: 1, y: 2}, f: {helmet: {scale: 0.125, x: 3, y: 4}}});
        out.noTag = $('dollF').disabled;
        out.legacy = JSON.stringify(pd.autoFrom({helmet: {pct: 40}}).f.helmet);
        const old = pd.autoFrom({helmet: {pct: 40, x: 1}, f: {helmet: {pct: 20, x: 3, y: 4}}, weapon: {sword: {pct: 9}}});
        out.legacyF = [JSON.stringify(old.f.helmet), old.helmet.scale, old.weapon.sword.scale];
        const S0 = pd.addLayer(await createImageBitmap(c), 'src', null, null);
        pd.select(S0);
        pd.setMode('auto');
        pd.applyMode();
        const m = pd.S.mode, H = pd.S.layers.find(L => L.name === 'src-helmet'), at = () => [H.canvas.width, H.scale, H.x, H.y];
        const sexL = () => $('au-helmet-sex').textContent;
        out.m = [...at(), $('au-helmet-pct').value, sexL()];
        // 拆出來預設沒有女版：切女照基準擺（這裡沒有專案資料夾、男女身體一樣，數字不變）、不記步驟
        $('dollF').click();
        out.noFem = [...at(), pd.hasFem(H), m.hist.length, sexL()];
        $('dollM').click();
        H.alt = {sex: 'f', scale: 0.125, x: 3, y: 4};
        $('dollF').click();
        out.f = [...at(), $('au-helmet-pct').value, sexL(), m.hist.length];
        type('au-helmet-x', 5);
        out.fEdit = [pd.S.auto.f.helmet.x, pd.S.auto.helmet.x];
        pd.undo(); pd.undo();
        out.undo = [...at(), pd.S.doll.sex, $('au-helmet-pct').value, pd.S.auto.helmet.x, pd.S.auto.f.helmet.x, sexL()];
        pd.redo();
        out.redo = [...at(), pd.S.doll.sex];
        $('auReset').click();
        out.reset = [pd.S.auto.f.helmet.scale, pd.S.auto.helmet.pct, H.canvas.width, H.x];
        pd.cancelMode();
        const proj = pd.projectData(pd.S.layers).settings;
        out.saved = [proj.doll.sex, Object.keys(proj.auto).sort().join()];
        // 舊專案的 auto 有數字：開的時候忽略，只拿介面狀態
        const x0 = pd.S.auto.helmet.x;
        pd.applySettings({auto: {helmet: {pct: 1, x: 99}, kind: 'head'}});
        out.oldProj = [pd.S.auto.helmet.x === x0, pd.S.auto.kind];
        pd.applySettings({auto: {kind: 'armor'}});
        pd.setDoll({sex: 'm'});
        pd.autoSet(null);
        Object.assign(pd.S, {layers: [], active: null});
        return out;
    });
    t.eq('男女：沒標記也能切性別', sx.noTag, false);
    t.eq('男女：舊設定沒有 f，女版用內建預設（含存檔%）', sx.legacy, JSON.stringify({pct: 28, scale: 0.25, x: -1.75, y: -0.25}));
    t.eq('男女：舊設定沒有 scale 補 0.25、女版沒寫的欄位用內建', JSON.stringify(sx.legacyF),
         JSON.stringify([JSON.stringify({pct: 20, scale: 0.25, x: 3, y: 4}), 0.25, 0.25]));
    t.eq('男女：男版數字拆、沒女版標基準', JSON.stringify(sx.m), JSON.stringify([30, 0.25, 1, 2, '50', '基準']));
    t.eq('男女：拆出來沒有女版、切女照基準、不記步驟、還是標基準', JSON.stringify(sx.noFem), JSON.stringify([30, 0.25, 1, 2, false, 0, '基準']));
    t.eq('男女：有女版切女照女版重擺（PNG 同一張、存檔% 共用）、記一步、標♀', JSON.stringify(sx.f), JSON.stringify([30, 0.125, 3, 4, '50', '♀', 1]));
    t.eq('男女：女模式改數字寫 f', JSON.stringify(sx.fEdit), JSON.stringify([5, 1]));
    t.eq('男女：undo 連性別一起退、兩組數字各自還原、有女版的男模式標♂', JSON.stringify(sx.undo), JSON.stringify([30, 0.25, 1, 2, 'm', '50', 1, 3, '♂']));
    t.eq('男女：redo 回女版', JSON.stringify(sx.redo), JSON.stringify([30, 0.125, 3, 4, 'f']));
    t.eq('男女：還原預設只還原目前性別（存檔% 共用不動）', JSON.stringify(sx.reset), JSON.stringify([0.25, 50, 30, -1.75]));
    t.eq('男女：性別存進專案、自動數字不存（只存介面狀態）', JSON.stringify(sx.saved), JSON.stringify(['f', 'cls,hand,headLink,headSmall,kind,split,splitG,spm']));
    t.eq('專案：舊專案的自動數字開的時候忽略、介面狀態照讀', JSON.stringify(sx.oldProj), JSON.stringify([true, 'head']));

    // 套用：女＝用女版那組（含存檔%）拆，零件記 auto.sex、只有一組、不能新增女版、改數字／還原預設寫女版
    const fu = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ff0000'; g.fillRect(120, 30, 60, 40);
        g.fillStyle = '#0000ff'; g.fillRect(10, 90, 80, 80);
        Object.assign(pd.S, {layers: [], active: null});
        pd.cancelMode();
        const type = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event('change'));};
        const use = (v) => {const r = document.querySelector(`[name=auUse][value=${v}]`); r.checked = true; r.dispatchEvent(new Event('change'));};
        const useOf = () => [document.querySelector('[name=auUse]:checked').value, document.querySelector('[name=auUse]').disabled, $('auUseL').hidden];
        pd.setDoll({sex: 'm'});
        pd.autoSet({kind: 'armor', helmet: {pct: 50, scale: 0.25, x: 1, y: 2}, f: {helmet: {pct: 25, scale: 0.125, x: 3, y: 4}}});
        const S0 = pd.addLayer(await createImageBitmap(c), 'src', null, null);
        pd.select(S0);
        pd.setMode('auto');
        out.def = useOf();
        use('f');
        out.pre = [$('au-helmet-pct').value, $('au-helmet-x').value, $('au-helmet-sex').textContent, $('au-armor-sex').textContent];
        pd.applyMode();
        const m = pd.S.mode, H = pd.S.layers.find(L => L.name === 'src-helmet');
        out.split = [H.canvas.width, H.scale, H.x, H.y, H.auto.sex, ...useOf(), $('au-helmet-sex').textContent];
        type('au-helmet-x', 7);
        out.edit = [pd.S.auto.f.helmet.x, pd.S.auto.helmet.x];
        $('auReset').click();
        out.reset = [pd.S.auto.f.helmet.pct, pd.S.auto.f.helmet.x, pd.S.auto.helmet.pct, H.canvas.width, H.x];
        pd.cancelMode();
        out.locked = [pd.femLocked(H), pd.hasFem(H)];
        // 再進來：套用照零件記的、反灰
        pd.select(H);
        pd.setMode('auto');
        out.reopen = useOf();
        pd.cancelMode();
        // 頭像：header 女＝預設套用女、拆出的頭用女版
        Object.assign(pd.S, {layers: [], active: null});
        const h = document.createElement('canvas'); h.width = h.height = 200;
        const hg = h.getContext('2d');
        hg.fillStyle = '#ff0000'; hg.fillRect(20, 40, 60, 80);
        hg.fillStyle = '#0000ff'; hg.fillRect(120, 30, 60, 60);
        pd.setDoll({sex: 'f'});
        pd.autoSet({...pd.S.auto, kind: 'head', head: {pct: 50, scale: 0.25, x: 1, y: 2}, f: {...pd.S.auto.f, head: {pct: 20, scale: 0.5, x: 5, y: 6}}});
        pd.select(pd.addLayer(await createImageBitmap(h), 'face', null, null));
        pd.setMode('auto');
        out.headDef = useOf();
        pd.applyMode();
        const D = pd.S.layers.find(L => L.name === 'head-face');
        out.head = [D.canvas.width, D.scale, D.x, D.y, D.auto.sex, pd.S.auto.head.pct];
        pd.cancelMode();
        pd.setDoll({sex: 'm'});
        pd.autoSet(null);
        pd.applySettings({auto: {kind: 'armor'}});
        Object.assign(pd.S, {layers: [], active: null});
        return out;
    });
    t.eq('套用：預設跟 header 的性別、沒拆可以切', JSON.stringify(fu.def), JSON.stringify(['m', false, false]));
    t.eq('套用：切女面板換成女版那組（含存檔%）、標♀拆', JSON.stringify(fu.pre), JSON.stringify(['25', '3', '♀拆', '♀拆']));
    t.eq('套用：女版拆、零件記 auto.sex、拆完反灰', JSON.stringify(fu.split), JSON.stringify([15, 0.125, 3, 4, 'f', 'f', true, false, '♀拆']));
    t.eq('套用：改數字寫女版、男版不動', JSON.stringify(fu.edit), JSON.stringify([7, 1]));
    t.eq('套用：還原預設還原女版內建', JSON.stringify(fu.reset), JSON.stringify([28, -1.75, 50, 17, -1.75]));
    t.eq('套用：女版拆的不能新增女版', JSON.stringify(fu.locked), JSON.stringify([true, false]));
    t.eq('套用：再進來照零件記的、反灰', JSON.stringify(fu.reopen), JSON.stringify(['f', true, false]));
    t.eq('套用：頭像 header 女預設套用女、頭用女版數字、男版不動', JSON.stringify([...fu.headDef, ...fu.head]), JSON.stringify(['f', false, false, 12, 0.5, 5, 6, 'f', 50]));

    // 自動模式的頭盔切線：進模式就追線、確定時一起拆前後片、拆完改切線即時套用
    const ac = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#a05030'; g.fillRect(110, 10, 80, 80);
        g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeRect(111.5, 11.5, 77, 77);
        g.fillStyle = '#000'; g.fillRect(110, 38, 80, 3); g.fillRect(134, 40, 3, 50);
        const before = pd.S.layers.length;
        const K = pd.addLayer(await createImageBitmap(c), 'kit', null, null);
        const find = (n) => pd.S.layers.find(L => L.name === n);
        const slide = (v) => {const e = $('sp-lum'); e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change'));};
        const t0 = +$('sp-lum').value;
        pd.setMode('auto');
        const m = pd.S.mode;
        out.pre = [!!m.sp?.poly, $('auSplit').hidden, pd.S.layers.length - before, m.sp.img.width];
        slide(t0 + 30);
        out.preStep = [m.hist.length, m.sp.c.lum];
        pd.undo();
        out.preUndo = [m.sp.c.lum, $('sp-lum').value === String(t0)];
        pd.applyMode();
        const H = find('kit-helmet'), F = find('kit-helmet-front'), B = find('kit-helmet-back');
        out.made = [!!F, !!B, H.visible, pd.S.active === F, F?.ops.map(o => o.type).join(), pd.S.mode === m];
        out.order = [pd.S.layers[0] === B, pd.S.layers.indexOf(H) === pd.S.layers.indexOf(F) + 1];
        const c0 = F.canvas;
        slide(t0 + 30);
        out.after = [m.sp, document.querySelector('[name=auHow]').disabled, $('sp-lum').disabled, F.canvas === c0];
        pd.cancelMode();
        pd.select(F);
        pd.setMode('auto');
        out.resume = [pd.S.mode.type, pd.S.mode.sp];
        pd.autoRevoke();
        out.revoke = [!!find('kit-helmet-front'), !!find('kit-helmet'), !!find('kit-helmet-back')];

        // 不拆：不追線，只拆零件；切回前後片立刻追線
        const how = (v) => {const r = document.querySelector(`[name=auHow][value=${v}]`); r.checked = true; r.dispatchEvent(new Event('change'));};
        how('none');
        pd.select(K);
        pd.setMode('auto');
        const m2 = pd.S.mode;
        out.off = [m2.sp, $('sp-lum').disabled, JSON.parse(localStorage.getItem('paperdoll.auto')).split];
        how('split');
        out.on = !!m2.sp?.poly;
        how('none');
        pd.applyMode();
        out.offMade = [!!find('kit-helmet'), !!find('kit-helmet-front'), !!find('kit-helmet-back')];
        pd.autoRevoke();

        // 挖除：只拆前片，-front 的 mask 帶 cut
        how('cut');
        pd.select(K);
        pd.setMode('auto');
        const m3 = pd.S.mode;
        out.cutPre = [m3.sp?.cut, !!m3.sp?.poly, $('spCutRow').hidden];
        how('split');
        out.cutSwap = [m3.sp.cut, m3.hist.length];
        pd.undo();
        out.cutUndo = [m3.sp.cut, document.querySelector('[name=auHow]:checked').value];
        pd.applyMode();
        const CF = find('kit-helmet-front');
        out.cutMade = [!!CF, !!find('kit-helmet-back'), CF?.ops.find(o => o.type === 'mask')?.split.cut];
        pd.autoRevoke();
        how('split');
        pd.removeLayer(K);
        slide(t0);
        return out;
    });
    t.eq('自動切線：進模式就在原圖頭盔上追線（縮小前的圖）、不建圖層', JSON.stringify(ac.pre), JSON.stringify([true, false, 1, 80]));
    t.eq('自動切線：拆之前改門檻記一步', JSON.stringify(ac.preStep[0]), '1');
    t.eq('自動切線：拆之前 undo 退回門檻', JSON.stringify(ac.preUndo), JSON.stringify([ac.preUndo[0], true]));
    t.eq('自動切線：確定時頭盔一起拆前後片、選前片、留在模式', JSON.stringify(ac.made), JSON.stringify([true, true, false, true, 'alpha,removeGreen,blobs,xform,mask,xform', true]));
    t.eq('自動切線：後片放到最底層、原頭盔層疊在前片上', JSON.stringify(ac.order), JSON.stringify([true, true]));
    t.eq('自動切線：拆完不再顯示切線、勾選框和門檻反灰、拉門檻不動前後片', JSON.stringify(ac.after), JSON.stringify([null, true, true, true]));
    t.eq('自動切線：選前片再進自動，不帶切線', JSON.stringify(ac.resume), JSON.stringify(['auto', null]));
    t.eq('自動切線：取消自動一起刪前後片', JSON.stringify(ac.revoke), JSON.stringify([false, false, false]));
    t.eq('自動切線：不拆就不追線、記進 localStorage', JSON.stringify(ac.off), JSON.stringify([null, true, 'none']));
    t.eq('自動切線：拆之前切回前後片立刻追線', JSON.stringify(ac.on), 'true');
    t.eq('自動切線：不拆只拆零件', JSON.stringify(ac.offMade), JSON.stringify([true, false, false]));
    t.eq('自動挖除：淹水描外圈、顯示閉運算／往下射', JSON.stringify(ac.cutPre), JSON.stringify([true, true, false]));
    t.eq('自動挖除：切回前後片記一步', JSON.stringify(ac.cutSwap), JSON.stringify([false, 1]));
    t.eq('自動挖除：undo 退回挖除、radio 跟著', JSON.stringify(ac.cutUndo), JSON.stringify([true, 'cut']));
    t.eq('自動挖除：只拆 -front、mask 帶 cut', JSON.stringify(ac.cutMade), JSON.stringify([true, false, true]));

    // 自動只留自己的塊：左上的頭沒人認領，下巴伸進護甲的範圍也不會被裁進去
    const ab = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const type = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event('change'));};
        const a = (L, x, y) => L.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ffff00'; g.fillRect(20, 20, 40, 60);
        g.fillStyle = '#0000ff'; g.fillRect(10, 100, 80, 70); g.fillRect(75, 60, 15, 40);
        const saved = pd.S.auto;
        pd.autoSet({...saved, split: false, armor: {pct: 100, x: 0, y: 0}});
        const K = pd.addLayer(await createImageBitmap(c), 'chin', null, null);
        pd.setMode('auto');
        pd.applyMode();
        const A = pd.S.layers.find(L => L.name === 'chin-armor');
        out.made = [pd.S.layers.filter(L => L.auto).map(L => L.auto.key).join(), A.canvas.width, A.canvas.height, A.ops.map(o => o.type).join()];
        out.cut = [a(A, 20, 10), a(A, 70, 10), a(A, 5, 50)];
        pd.cancelMode();
        pd.select(A);
        pd.setMode('auto');
        type('au-armor-pct', 50);
        type('au-armor-pct', 100);
        out.resume = [pd.S.mode.type, a(A, 20, 10), a(A, 70, 10)];
        pd.autoRevoke();
        pd.removeLayer(K);
        pd.autoSet(saved);
        return out;
    });
    t.eq('自動只留自己的塊：左上的頭丟掉、護甲範圍照外接矩形', JSON.stringify(ab.made), JSON.stringify(['armor', 80, 110, 'alpha,removeGreen,blobs,xform,xform']));
    t.eq('自動只留自己的塊：伸進範圍的下巴清成透明、自己的塊留著', JSON.stringify(ab.cut), JSON.stringify([0, 255, 255]));
    t.eq('自動只留自己的塊：再進來改 scale% 照樣只留自己的塊', JSON.stringify(ab.resume), JSON.stringify(['auto', 0, 255]));

    // 左上的頭盔用細線黏著護甲、重心落在左上：侵蝕到斷開再分，護甲不會整塊被丟掉
    const ae = await ev(async () => {
        const pd = window.__pd;
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ffff00'; g.fillRect(10, 5, 80, 85); g.fillRect(110, 20, 70, 60);
        g.fillStyle = '#0000ff'; g.fillRect(48, 90, 2, 10); g.fillRect(20, 100, 60, 50); g.fillRect(120, 120, 60, 50);
        const saved = pd.S.auto;
        pd.autoSet({...saved, split: false, armor: {pct: 100, x: 0, y: 0}});
        const K = pd.addLayer(await createImageBitmap(c), 'glued', null, null);
        pd.setMode('auto');
        pd.applyMode();
        const A = pd.S.layers.find(L => L.name === 'glued-armor');
        const out = [pd.S.layers.filter(L => L.auto).map(L => L.auto.key).join(), A?.canvas.width, A?.canvas.height <= 60, A?.ops.find(o => o.type === 'blobs').erode];
        pd.autoRevoke();
        pd.removeLayer(K);
        pd.autoSet(saved);
        return out;
    });
    t.eq('自動：左上頭盔黏著護甲時侵蝕分開，護甲留下、侵蝕量記在 blobs', JSON.stringify(ae), JSON.stringify(['boots,armor,helmet', 60, true, 1]));

    // 有標記頭的參考人偶：照遊戲深度排，頭盔（前片）在最高的頭／髮上面，後片、護甲、靴子接在最低的頭下面
    const ad = await ev(async () => {
        const pd = window.__pd, out = {};
        const blank = async () => {const c = document.createElement('canvas'); c.width = c.height = 10; c.getContext('2d').fillRect(0, 0, 10, 10); return createImageBitmap(c);};
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#a05030'; g.fillRect(110, 10, 80, 80);
        g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeRect(111.5, 11.5, 77, 77);
        g.fillStyle = '#000'; g.fillRect(110, 38, 80, 3); g.fillRect(134, 40, 3, 50);
        g.fillStyle = '#0000ff'; g.fillRect(20, 110, 60, 60); g.fillRect(120, 130, 60, 40);
        const saved = pd.S.auto;
        pd.autoSet({...saved, kind: 'armor', split: 'split'});
        const before = pd.S.layers.slice();
        const doll = [];
        for (const tag of ['m-body', 'm-head', 'f-head', 'm-hair']) doll.push(Object.assign(pd.addLayer(await blank(), tag, null, null), {tag}));
        const K = pd.addLayer(await createImageBitmap(c), 'kit', null, null);
        const names = () => pd.S.layers.filter(L => !before.includes(L)).map(L => L.name).join();
        pd.setMode('auto');
        pd.applyMode();
        out.tagged = names();
        const badges = () => [...document.querySelectorAll('#layers .layer')].map(r => r.querySelector('.tag.armor') && `${r.querySelector('.name').textContent.split(' ')[0]}:${r.querySelector('.tag.armor').textContent}`).filter(Boolean).join();
        out.badges = badges();
        out.badgeTitle = [...document.querySelectorAll('#layers .layer .tag.armor')].map(b => b.title).find(s => s.includes('前'));
        pd.autoRevoke();
        out.badgesGone = badges();
        for (const L of doll) delete L.tag;
        pd.select(K);
        pd.setMode('auto');
        pd.applyMode();
        out.plain = names();
        pd.autoRevoke();
        for (const L of [K, ...doll]) pd.removeLayer(L);
        pd.autoSet(saved);
        return out;
    });
    t.eq('自動：有標記頭時照遊戲深度插進參考人偶', ad.tagged, 'm-body,kit-boots,kit-armor,kit-helmet-back,m-head,f-head,m-hair,kit-helmet-front,kit-helmet,kit');
    t.eq('自動：護具零件的圖層標示（前後片加前／後）', ad.badges, 'kit-helmet:盔,kit-helmet-front:盔前,kit-helmet-back:盔後,kit-armor:甲,kit-boots:靴');
    t.eq('自動：標示的提示', ad.badgeTitle, '自動護具：頭盔（前片）');
    t.eq('自動：取消自動標示跟著消失', ad.badgesGone, '');
    t.eq('自動：沒有標記頭就疊在原圖上、後片到最底', ad.plain, 'kit-helmet-back,m-body,m-head,f-head,m-hair,kit,kit-boots,kit-armor,kit-helmet-front,kit-helmet');

    // 前後片追線：左線下段的後片那側是開口時，繼續沿線外緣走到底，斜出去的線不會被延伸線切到
    const so = await ev(async () => {
        const pd = window.__pd, out = {};
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        const poly = (pts) => {g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();};
        g.fillStyle = '#a05030'; g.fillRect(20, 20, 160, 160);
        g.fillStyle = '#000'; g.fillRect(20, 60, 160, 4); g.fillRect(60, 60, 4, 60);
        poly([[60, 120], [64, 120], [84, 180], [80, 180]]);
        g.save(); g.globalCompositeOperation = 'destination-out'; poly([[64, 120], [180, 120], [180, 180], [84, 180]]); g.restore();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(await createImageBitmap(c), 'open', null, null);
        pd.setMode('split');
        const m = pd.S.mode;
        m.start = {x: 120, y: 90};
        pd.splitRun(m);
        out.err = m.err;
        pd.applyMode();
        const a = (n, x, y) => pd.S.layers.find(M => M.name === n).canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        out.alpha = [a('open-front', 78, 170), a('open-back', 78, 170), a('open-front', 120, 90), a('open-back', 120, 90)];
        return out;
    });
    t.eq('前後片：後片那側是開口時沿線外緣走到底，斜出去的線整條留給前片', JSON.stringify(so), JSON.stringify({err: null, alpha: [255, 0, 0, 255]}));

    // 自動零件存到 item.json：沿用上面 OPFS 的假 public/assets
    const si = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), tex = await assets.getDirectoryHandle('textures');
        const equips = await tex.getDirectoryHandle('equips'), icons = await tex.getDirectoryHandle('icons', {create: true});
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const has = async (dir, name) => !!await dir.getFileHandle(name).catch(() => null);
        const items = {
            helmet_01: {cat: 'CAT_HELMET', icon: 'old-hat', equip: {sprite: 'old-hat', scale: 0.25}, drop: {sprite: 'old-hat'}},
            chest_01: {cat: 'CAT_CHESTPLATE', icon: 'src-armor', gold: 5, equip: {sprite: 'src-armor', scale: 0.25}, drop: {sprite: 'src-armor'}},
            boots_01: {cat: 'CAT_BOOTS', equip: {sprite: 'boot'}},
            x1: {cat: 'CAT_FOOD'},
        };
        await put(json, 'item.json', JSON.stringify(items, null, 2));
        for (const n of ['src-armor.png', 'old-hat.png']) await put(equips, n, 'x');
        await put(icons, 'tak.png', 'x');
        const readItems = async () => JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const set = (id, v) => {const e = $(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' || e.type === 'checkbox' ? 'change' : 'input'));};
        const open = async () => {const p = pd.saveItems(); await until(() => $('dlgItems').open); return {p};};
        const close = async ({p}, v) => {$('dlgItems').close(v); await p;};

        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ff0000'; g.fillRect(120, 30, 60, 40);
        g.fillStyle = '#0000ff'; g.fillRect(10, 90, 80, 80);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(await createImageBitmap(c), 'src', null, null);
        await pd.setAssets(assets);
        pd.setMode('sl');
        out.before = $('slItem').disabled;
        pd.setMode('auto');
        pd.applyMode();
        pd.setMode('sl');
        out.after = $('slItem').disabled;

        let p = await open();
        out.rows = [$('di-helmet-sel').value, $('di-helmet-id').value, $('di-helmet-png').disabled, $('di-armor-sel').value, $('di-armor-name').value,
                    $('di-boots-on').disabled, $('di-helmet-msg').textContent, $('diOk').disabled];
        set('di-helmet-lab', '鐵盔');
        out.labOk = $('diOk').disabled;
        set('di-helmet-name', 'tak');
        out.tak = [$('di-helmet-msg').textContent, $('diOk').disabled];
        set('di-helmet-name', 'src-armor');
        out.dup = $('di-helmet-msg').textContent;
        set('di-helmet-name', 'src-helmet');
        await close(p, 'ok');
        const a = await readItems();
        out.saved = [Object.keys(a).join(), JSON.stringify(a['helmet-src']), JSON.stringify(a.chest_01), await has(equips, 'src-helmet.png'), pd.S.mode.type];
        delete a['helmet-src'].drop;
        await put(json, 'item.json', JSON.stringify(a, null, 2));

        p = await open();
        out.match = [$('di-helmet-sel').value, $('di-helmet-new').hidden];
        set('di-helmet-png', false);
        out.locked = [$('di-helmet-name').disabled, $('di-helmet-name').value];
        set('di-armor-name', 'new-armor');
        out.rename = $('di-armor-msg').textContent;
        await close(p, 'ok');
        const b = await readItems();
        out.renamed = [JSON.stringify(b.chest_01), await has(equips, 'new-armor.png'), await has(equips, 'src-armor.png')];
        out.dropFill = JSON.stringify(b['helmet-src'].drop);

        p = await open();
        set('di-helmet-on', false);
        set('di-armor-sel', '');
        out.newRow = [$('di-armor-name').value, $('di-armor-id').value, $('di-armor-png').checked];
        set('di-armor-lab', '甲');
        set('di-armor-name', 'old-hat');
        out.ask = $('di-armor-msg').textContent;
        const conf = window.confirm;
        let asked = '';
        window.confirm = (s) => {asked = s; return false;};
        const txt = JSON.stringify(await readItems());
        await close(p, 'ok');
        window.confirm = conf;
        out.declined = [asked.includes('equips/old-hat.png'), txt === JSON.stringify(await readItems())];

        await put(json, 'item.json', JSON.stringify({
            'helmet-hvy-1': {cat: 'CAT_HELMET', lab: '盔'},
            'armor-hvy-1': {cat: 'CAT_CHESTPLATE', lab: '甲'},
            'armor-hvy-2': {cat: 'CAT_CHESTPLATE', icon: 'keep', lab: '甲2'},
        }, null, 2));
        p = await open();
        set('di-helmet-sel', 'helmet-hvy-1');
        out.follow = [$('di-armor-sel').value, $('di-armor-icon').checked, $('di-boots-sel').value];
        set('di-armor-sel', 'armor-hvy-2');
        set('di-armor-icon', false);
        set('di-helmet-sel', 'helmet-hvy-1');
        out.manual = $('di-armor-sel').value;
        window.confirm = () => true;
        await close(p, 'ok');
        window.confirm = conf;
        const f = await readItems();
        out.icons = [f['helmet-hvy-1'].icon, f['helmet-hvy-1'].equip.sprite, f['armor-hvy-2'].icon, f['armor-hvy-2'].equip.sprite, !!f['armor-hvy-1'].equip];
        pd.cancelMode();
        return out;
    });
    t.eq('存到 item：存讀模式選到拆完的零件才能按', JSON.stringify([si.before, si.after]), JSON.stringify([true, false]));
    t.eq('存到 item：配不到預設新增、id＝類別-原圖名、新增時 PNG 反灰；配得到就選它；沒零件的列反灰；lab 空的擋存',
         JSON.stringify(si.rows), JSON.stringify(['', 'helmet-src', true, 'chest_01', 'src-armor', true, '要填 lab', true]));
    t.check('存到 item：填了 lab 就能存', !si.labOk);
    t.eq('存到 item：撞到 equips 以外的圖擋存', JSON.stringify(si.tak), JSON.stringify(['textures/icons/tak.png 已經有了，換個檔名', true]));
    t.eq('存到 item：跟別列檔名重複', si.dup, '跟別列檔名重複');
    t.eq('存到 item：新增插在同 cat 後面、頭盔 hideHair、帶 drop；已存在的只改擺放＋drop.scale', JSON.stringify(si.saved), JSON.stringify([
        'helmet_01,helmet-src,chest_01,boots_01,x1',
        '{"cat":"CAT_HELMET","icon":"src-helmet","lab":"鐵盔","equip":{"sprite":"src-helmet","scale":0.25,"x":-1.75,"y":-0.25,"hideHair":true},"drop":{"sprite":"src-helmet","scale":0.25}}',
        '{"cat":"CAT_CHESTPLATE","icon":"src-armor","gold":5,"equip":{"sprite":"src-armor","scale":0.25,"x":0.25,"y":26.5},"drop":{"sprite":"src-armor","scale":0.25}}',
        true, 'sl']));
    t.eq('存到 item：存過的下次就配得到', JSON.stringify(si.match), JSON.stringify(['helmet-src', true]));
    t.eq('存到 item：PNG 沒勾時檔名鎖成原本的 sprite', JSON.stringify(si.locked), JSON.stringify([true, 'src-helmet']));
    t.eq('存到 item：改檔名提示 sprite 會換', si.rename, 'sprite：src-armor → new-armor');
    t.eq('存到 item：改檔名連 icon、drop 一起換、舊圖留著', JSON.stringify(si.renamed), JSON.stringify([
        '{"cat":"CAT_CHESTPLATE","icon":"new-armor","gold":5,"equip":{"sprite":"new-armor","scale":0.25,"x":0.25,"y":26.5},"drop":{"sprite":"new-armor","scale":0.25}}', true, true]));
    t.eq('存到 item：只勾更新設定時沒有 drop 就補上（sprite 照 equip）', si.dropFill, '{"sprite":"src-helmet","scale":0.25}');
    t.eq('存到 item：切成新增時檔名回到圖層名、PNG 強制勾', JSON.stringify(si.newRow), JSON.stringify(['src-armor', 'armor-src', true]));
    t.eq('存到 item：覆蓋別人的圖要提示', si.ask, '會覆蓋 equips/old-hat.png（helmet_01 也用這張）');
    t.eq('存到 item：存檔時 confirm 覆蓋、取消就不寫', JSON.stringify(si.declined), JSON.stringify([true, true]));
    t.eq('存到 item：選了 <部位>-<系>-<階> 其他有零件的列帶到同系同階、更新ICON 預設勾', JSON.stringify(si.follow), JSON.stringify(['armor-hvy-1', true, '']));
    t.eq('存到 item：手動選過的列不被別列帶走', si.manual, 'armor-hvy-2');
    t.eq('存到 item：更新ICON 勾了補上空的 icon、沒勾就不動', JSON.stringify(si.icons), JSON.stringify(['src-helmet', 'src-helmet', 'keep', 'src-armor', false]));

    // 載入 item：照 equip.sprite 對 item，載入擺放（scale% 不動），一步模式內 undo、寫回全域預設
    const li = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const key = (id) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: id, ctrlKey: true, bubbles: true}));
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ff0000'; g.fillRect(120, 30, 60, 40);
        g.fillStyle = '#0000ff'; g.fillRect(10, 90, 80, 80);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(await createImageBitmap(c), 'src', null, null);
        await pd.setAssets(assets);
        pd.autoSet({...pd.S.auto, kind: 'armor', split: 'none'});
        pd.setMode('sl');
        out.before = $('slItemLoad').disabled;
        pd.setMode('auto');
        pd.applyMode();
        const m = pd.S.mode, H = m.parts.find(p => p.P.key === 'helmet').C, A = m.parts.find(p => p.P.key === 'armor').C;
        pd.setMode('sl');
        out.after = $('slItemLoad').disabled;
        const pct = H.ops.at(-1).pct, at = (C) => [C.x, C.y];
        const a0 = at(A), u0 = pd.hist.undos.length, U = () => pd.hist.undos.length - u0;

        await put(json, 'item.json', JSON.stringify({x1: {cat: 'CAT_FOOD'}}, null, 2));
        await pd.loadItems();
        out.none = [$('status').textContent, U()];

        await put(json, 'item.json', JSON.stringify({
            helmet_01: {cat: 'CAT_HELMET', equip: {sprite: 'src-helmet-front', back: 'src-helmet-back', scale: 0.5, x: 3, y: -4}},
            chest_01: {cat: 'CAT_HELMET', equip: {sprite: 'src-armor', scale: 0.25, x: 9, y: 9}},
        }, null, 2));
        await pd.loadItems();
        out.load = [...at(H), H.scale, H.ops.at(-1).pct === pct, pd.S.auto.helmet.x, pd.S.auto.helmet.y, pd.S.auto.helmet.scale, at(A).join() === a0.join(), U(), $('status').textContent];
        await pd.loadItems();
        out.again = U();
        key('z');
        out.undo = [...at(H), U()];

        // 照遊戲的 PNG 反推存檔%：頭盔裁切框 60×40，PNG 6×4＝10%；取消＝不重烤，確定＝重烤；比例對不上只警告
        const eq = await (await assets.getDirectoryHandle('textures')).getDirectoryHandle('equips');
        const png = async (w, h) => {const k = document.createElement('canvas'); k.width = w; k.height = h; await put(eq, 'src-helmet.png', await new Promise(r => k.toBlob(r)));};
        await png(6, 4);
        await put(json, 'item.json', JSON.stringify({helmet_01: {cat: 'CAT_HELMET', equip: {sprite: 'src-helmet', scale: 0.5, x: 3, y: -4}}}, null, 2));
        const conf = window.confirm;
        let asked = '';
        window.confirm = (s) => {asked = s; return false;};
        await pd.loadItems();
        out.pngNo = [H.ops.at(-1).pct === pct, asked.includes(`src-helmet：${pct} → 10`), $('status').textContent.includes('存檔% 沒改'), H.scale];
        window.confirm = (s) => {asked = s; return true;};
        await pd.loadItems();
        out.pngYes = [H.ops.at(-1).pct, H.canvas.width, H.canvas.height, pd.S.auto.helmet.pct];
        await png(20, 20);
        asked = '';
        await pd.loadItems();
        out.pngBad = [H.ops.at(-1).pct, asked, $('status').textContent.includes('比例對不上')];
        window.confirm = conf;
        pd.cancelMode();

        const w = document.createElement('canvas'); w.width = 100; w.height = 200;
        w.getContext('2d').fillStyle = '#ff0000'; w.getContext('2d').fillRect(40, 20, 20, 160);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(await createImageBitmap(w), 'sword-1', null, null);
        pd.autoSet({...pd.S.auto, kind: 'weapon'});
        pd.setMode('auto');
        pd.applyMode();
        const Wp = pd.S.mode.parts[0], W = Wp.C;
        pd.setMode('sl');
        out.noF = !$('slItemFL');
        Object.assign(W, {ox: 0.3, oy: 0.2, a: 40});
        await put(json, 'item.json', JSON.stringify({'sword-1': {cat: 'CAT_WEAPON', equip: {sprite: 'sword-1', scale: 0.25, x: 2, y: 3, a: 15}}}, null, 2));
        await pd.loadItems();
        const d = pd.S.auto.weapon.sword;
        out.weapon = [...at(W), W.a, W.ox, W.oy, d.x, d.y, d.a, d.ox, d.oy];
        // 遊戲數字相對支點：有 body-man 的 wristF 就加回去（男人偶），存的時候再減掉
        await put(json, 'part.json', JSON.stringify({'body-man': {kind: 'body', sprite: 'body-man', wristF: {x: -10, y: 20, a: 90}}}, null, 2));
        await pd.loadItems();
        out.weaponPivot = [Math.round(W.x), Math.round(W.y), W.a];
        await pd.commitItems([{P: Wp.P, part: Wp, on: true, id: 'sword-1', name: 'sword-1', png: false, place: true, icon: false}], false);
        const saved = JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text())['sword-1'].equip;
        out.weaponPivot.push(saved.x, saved.y, saved.a);
        await json.removeEntry('part.json');
        pd.cancelMode();
        return out;
    });
    t.eq('載入 item：存讀模式選到拆完的零件才能按', JSON.stringify([li.before, li.after]), JSON.stringify([true, false]));
    t.eq('載入 item：一個都沒對到只提示、不記步驟', JSON.stringify(li.none), JSON.stringify(['src-helmet、src-armor 找不到對應的 item', 0]));
    t.check('存讀：沒有女版勾', li.noF);
    t.eq('載入 item：sprite 是 -front 也算、cat 不對不算、讀 scale、存檔% 不動、寫回預設、一筆全域 undo', JSON.stringify(li.load), JSON.stringify([
        3, -4, 0.5, true, 3, -4, 0.5, true, 1, '載入 src-helmet ← helmet_01；src-armor 找不到 item']));
    t.eq('載入 item：數字沒變不記步驟', li.again, 1);
    t.eq('載入 item：PNG 反推存檔%，取消就不重烤、其他照套', JSON.stringify(li.pngNo), JSON.stringify([true, true, true, 0.5]));
    t.eq('載入 item：PNG 反推存檔%，確定就重烤', JSON.stringify(li.pngYes), JSON.stringify([10, 6, 4, 10]));
    t.eq('載入 item：PNG 比例對不上只警告、不問', JSON.stringify(li.pngBad), JSON.stringify([10, '', true]));
    t.check('載入 item：undo 一步退回', li.undo[2] === 0 && (li.undo[0] !== 3 || li.undo[1] !== -4));
    t.eq('載入 item：武器多載 a/ox/oy，沒寫的 key 當預設、寫回目前分類', JSON.stringify(li.weapon), JSON.stringify([2, 3, 15, 0.5, 1, 2, 3, 15, 0.5, 1]));
    t.eq('存讀 item 換算支點（含 a）：載入照 body-man 的 wristF 轉回身體座標、存回再反轉', JSON.stringify(li.weaponPivot), JSON.stringify([-13, 22, 105, 2, 3, 15]));

    // 存到 item 男女：一定存男版（女模式下 PNG 照男版 pct 烤、存完復原）、勾女版寫 equip.f、沒勾刪 equip.f 要確認；載入 item 女模式讀 equip.f
    const sf = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), equips = await (await assets.getDirectoryHandle('textures')).getDirectoryHandle('equips');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const readItems = async () => JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text());
        const pngW = async (n) => (await createImageBitmap(await (await equips.getFileHandle(n)).getFile())).width;
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const set = (id, v) => {const e = $(id); e.checked = v; e.dispatchEvent(new Event('change'));};
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#ff0000'; g.fillRect(120, 30, 60, 40);
        g.fillStyle = '#0000ff'; g.fillRect(10, 90, 80, 80);
        await put(json, 'item.json', JSON.stringify({helmet_01: {cat: 'CAT_HELMET', equip: {sprite: 'src-helmet', scale: 0.25, f: {scale: 0.2, x: 0, y: 0}}}}, null, 2));
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(await createImageBitmap(c), 'src', null, null);
        await pd.setAssets(assets);
        pd.setDoll({sex: 'm'});
        pd.autoSet({...pd.S.auto, kind: 'armor', split: 'none', helmet: {pct: 50, scale: 0.25, x: 1, y: 2}, f: {helmet: {scale: 0.125, x: 3, y: 4}}});
        pd.setMode('auto');
        pd.applyMode();
        const H = pd.S.mode.parts.find(p => p.P.key === 'helmet').C;
        $('dollF').click();
        pd.setMode('sl');
        let m = pd.S.mode;
        out.ui = [$('slItemF'), $('slPoolF'), pd.hasFem(H), H.scale, H.x];
        let hist0 = pd.hist.undos.length;
        const conf = window.confirm;
        let asked = '';
        window.confirm = (s) => {asked = s; return true;};
        let p = pd.saveItems();
        await until(() => $('dlgItems').open);
        set('di-armor-on', false);
        out.dlg = [H.canvas.width, H.scale, H.x, $('di-helmet-msg').textContent];
        $('dlgItems').close('ok');
        await p;
        let a = await readItems();
        out.male = [JSON.stringify(a.helmet_01.equip), await pngW('src-helmet.png'), asked.includes('頭盔：會移除女版（零件沒有女版）'),
                    H.canvas.width, H.scale, H.x, pd.S.doll.sex, pd.hist.undos.length === hist0, pd.S.mode === m];
        // 右鍵新增女版：套女版那組（女模式馬上重擺）、一筆 undo
        hist0 = pd.hist.undos.length;
        pd.setFem(H, true);
        out.add = [pd.hasFem(H), H.scale, H.x, H.y, pd.hist.undos.length - hist0];
        pd.setMode('sl');
        m = pd.S.mode;
        asked = '';
        p = pd.saveItems();
        await until(() => $('dlgItems').open);
        set('di-armor-on', false);
        out.dlgF = $('di-helmet-msg').textContent;
        $('dlgItems').close('ok');
        await p;
        a = await readItems();
        out.female = [JSON.stringify(a.helmet_01.equip), await pngW('src-helmet.png'), asked];
        // 目標限女（item.sex）：忽略零件的女版，女模式那組數字寫基準、清掉 f，對話框跟確認框都寫清楚
        a.helmet_01.sex = 'f';
        await put(json, 'item.json', JSON.stringify(a, null, 2));
        asked = '';
        p = pd.saveItems();
        await until(() => $('dlgItems').open);
        set('di-armor-on', false);
        const onlyMsg = $('di-helmet-msg').textContent;
        $('dlgItems').close('ok');
        await p;
        a = await readItems();
        out.only = [JSON.stringify(a.helmet_01.equip), onlyMsg.includes('限女'), asked.includes('限女') && asked.includes('會移除女版')];
        delete a.helmet_01.sex;
        await put(json, 'item.json', JSON.stringify(a, null, 2));
        window.confirm = conf;

        a.helmet_01.equip.f = {scale: 0.125, x: 7, y: 8};
        a.helmet_01.equip.x = -5;
        await put(json, 'item.json', JSON.stringify(a, null, 2));
        await pd.loadItems();
        out.loadF = [H.x, H.y, H.scale, pd.S.auto.f.helmet.x, pd.S.auto.f.helmet.scale, pd.S.auto.helmet.x, pd.S.auto.helmet.scale, $('status').textContent.includes('≠')];
        // 沒有 f＝沒有女版：女模式照基準擺、女版數字不動；undo 一步退回有女版
        delete a.helmet_01.equip.f;
        await put(json, 'item.json', JSON.stringify(a, null, 2));
        hist0 = pd.hist.undos.length;
        await pd.loadItems();
        out.loadNoF = [pd.hasFem(H), H.x, H.scale, pd.S.auto.f.helmet.x, pd.hist.undos.length - hist0];
        pd.undo();
        out.loadUndo = [pd.hasFem(H), H.x];
        // 右鍵刪除女版：女模式回到基準；undo 復原
        pd.setFem(H, false);
        out.del = [pd.hasFem(H), H.x];
        pd.undo();
        out.delUndo = [pd.hasFem(H), H.x];
        pd.cancelMode();
        pd.setDoll({sex: 'm'});
        pd.autoSet(null);
        Object.assign(pd.S, {layers: [], active: null});
        return out;
    });
    t.eq('存到 item 男女：沒有女版勾選框、拆出來沒有女版、女模式照基準擺', JSON.stringify(sf.ui), JSON.stringify([null, null, false, 0.25, 1]));
    t.eq('存到 item 男女：零件沒有女版提示會移除', JSON.stringify(sf.dlg), JSON.stringify([30, 0.25, 1, '會移除女版（零件沒有女版）']));
    t.eq('存到 item 男女：一定存男版、刪 equip.f 要確認、存完復原不記步驟', JSON.stringify(sf.male),
         JSON.stringify(['{"sprite":"src-helmet","scale":0.25,"x":1,"y":2}', 30, true, 30, 0.25, 1, 'f', true, true]));
    t.eq('女版：右鍵新增套女版那組、女模式馬上重擺、一筆 undo', JSON.stringify(sf.add), JSON.stringify([true, 0.125, 3, 4, 1]));
    t.eq('存到 item 男女：有女版不提示', sf.dlgF, '');
    t.eq('存到 item 男女：有女版寫 equip.f（女版自己的 scale/x/y）、PNG 同一張、不用確認', JSON.stringify(sf.female),
         JSON.stringify(['{"sprite":"src-helmet","scale":0.25,"x":1,"y":2,"f":{"scale":0.125,"x":3,"y":4}}', 30, '']));
    t.eq('存到 item 限女：女版數字寫基準、清掉 f、對話框跟確認框寫限女', JSON.stringify(sf.only),
         JSON.stringify(['{"sprite":"src-helmet","scale":0.125,"x":3,"y":4}', true, true]));
    t.eq('載入 item 男女：兩組都讀（基準進男版、f 進女版）、照女版擺', JSON.stringify(sf.loadF), JSON.stringify([7, 8, 0.125, 7, 0.125, -5, 0.125, false]));
    t.eq('載入 item 男女：沒有 f＝沒有女版、照基準擺、女版數字不動、一筆 undo', JSON.stringify(sf.loadNoF), JSON.stringify([false, -5, 0.125, 7, 1]));
    t.eq('載入 item 男女：undo 退回有女版', JSON.stringify(sf.loadUndo), JSON.stringify([true, 7]));
    t.eq('女版：右鍵刪除回到基準、undo 復原', JSON.stringify([sf.del, sf.delUndo]), JSON.stringify([[false, -5], [true, 7]]));

    // 自動（武器）：透明底單把武器，一個零件，多調 a/ox/oy，存到 textures/weapons、a 不寫
    const aw = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), tex = await assets.getDirectoryHandle('textures');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        await put(json, 'item.json', JSON.stringify({'sword-1': {cat: 'CAT_WEAPON', lab: '青銅劍'}, x1: {cat: 'CAT_FOOD'}}, null, 2));
        const readItems = async () => JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const set = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input'));};
        const type = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event('change'));};
        const set2 = (id, v) => {const e = $(id); e.checked = v; e.dispatchEvent(new Event('change'));};
        const open = async () => {const p = pd.saveItems(); await until(() => $('dlgItems').open); return {p};};
        const close = async ({p}, v) => {$('dlgItems').close(v); await p;};

        const c = document.createElement('canvas'); c.width = 100; c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#ff0000'; g.fillRect(40, 20, 20, 160);
        g.fillRect(5, 5, 1, 1);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const L = pd.addLayer(await createImageBitmap(c), 'sword-1', null, null);
        await pd.setAssets(assets);
        pd.autoSet({kind: 'weapon', weapon: {pct: 50, x: -13, y: 18, a: 0, ox: 0.5, oy: 0.85}});
        pd.setMode('auto');
        out.enter = [pd.S.mode.kind, $('auWeapon').hidden, $('auTable').hidden, $('auSplit').hidden];
        out.cls = [pd.S.auto.cls, $('auCls').value, $('auClsL').hidden];
        pd.applyMode();
        const W = pd.S.layers.find(M => M.auto?.key === 'weapon');
        out.cls.push(W.auto.cls);
        out.made = [pd.S.layers.filter(M => M.auto).length, W.canvas.width, W.canvas.height, W.ops.map(o => o.type).join(), W.ox, W.oy,
                    W.x, L.visible, document.querySelector('[name=auKind][value=armor]').disabled, W.name];

        const x0 = W.x, y0 = W.y;
        type('au-weapon-oy', 0.5);
        out.oy = [W.oy, W.x === x0 && W.y === y0, pd.S.auto.weapon.sword.oy, pd.S.auto.weapon.bow.oy];

        const cv = $('cv'), rc = cv.getBoundingClientRect(), K = pd.S.view.zoom;
        const atW = (w) => ({clientX: rc.left + pd.S.view.px + w.x * K, clientY: rc.top + pd.S.view.py + w.y * K, pointerId: 1, button: 0, bubbles: true});
        const fireW = (type, w, extra = {}) => cv.dispatchEvent(new PointerEvent(type, {...atW(w), ...extra}));
        const p0 = {x: W.x, y: W.y}, p1 = {x: W.x + 1.25, y: W.y - 2};
        fireW('pointerdown', p0); fireW('pointermove', p1, {buttons: 1}); fireW('pointerup', p1);
        out.pivot = [W.x === x0 && W.y === y0, W.ox, W.oy, $('au-weapon-ox').value, pd.S.auto.weapon.sword.ox, pd.S.mode.hist.length];
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true}));
        out.pivotUndo = [W.ox, W.oy];
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'y', ctrlKey: true, bubbles: true}));
        type('au-weapon-a', 30);
        out.a = W.a;

        pd.select(L);
        pd.cancelMode();
        pd.autoSet({...pd.S.auto, kind: 'armor'});
        pd.select(W);
        pd.setMode('auto');
        out.resume = [pd.S.mode.kind, pd.S.mode.parts?.length, pd.S.auto.kind, document.querySelector('[name=auKind][value=weapon]').checked];

        type('icSize', 32); type('icA', 0);
        let p = await open();
        out.rows = [$('di-weapon-sel').value, !!$('di-helmet-sel'), $('di-weapon-name').value];
        await close(p, 'ok');
        type('icSize', 100); type('icA', 45);
        const it = (await readItems())['sword-1'], weapons = await tex.getDirectoryHandle('weapons');
        out.saved = [JSON.stringify(it.equip), it.icon, JSON.stringify(it.drop), !!await weapons.getFileHandle('sword-1.png').catch(() => null)];
        const ic = await createImageBitmap(await (await weapons.getFileHandle('sword-1-icon.png')).getFile());
        const k = document.createElement('canvas'); k.width = ic.width; k.height = ic.height; k.getContext('2d').drawImage(ic, 0, 0);
        const al = (x, y) => k.getContext('2d').getImageData(x, y, 1, 1).data[3];
        out.icon = [ic.width, ic.height, al(85, 14) > 128, al(14, 14), al(50, 50) > 128];

        // 只勾更新ICON：只重產 -icon、sprite 不動；-icon 撞到 weapons/ 以外的圖就擋
        await put(json, 'item.json', JSON.stringify({'sword-1': {...it, icon: 'old'}}, null, 2));
        await weapons.removeEntry('sword-1-icon.png');
        p = await open();
        set2('di-weapon-png', false); set2('di-weapon-place', false);
        await close(p, 'ok');
        out.iconOnly = [(await readItems())['sword-1'].icon, !!await weapons.getFileHandle('sword-1-icon.png').catch(() => null)];
        await put(await tex.getDirectoryHandle('icons', {create: true}), 'sword-1-icon.png', 'x');
        p = await open();
        out.clash = $('di-weapon-msg').textContent;
        await close(p, 'cancel');
        await (await tex.getDirectoryHandle('icons')).removeEntry('sword-1-icon.png');
        p = await open();
        set('di-weapon-sel', '');
        set('di-weapon-lab', '劍');
        out.newId = [$('di-weapon-id').value, $('di-weapon-msg').textContent];
        await close(p, 'cancel');

        // 換分類：套那組數字、記一步；改數字只寫目前分類；還原預設只還原目前分類
        pd.autoSet({...pd.S.auto, weapon: {...pd.S.auto.weapon, bow: {pct: 50, x: 5, y: 6, a: 0, ox: 0.5, oy: 0.5}}});
        type('auCls', 'bow');
        out.swap = [Math.round(W.x), W.a, W.auto.cls, pd.S.auto.cls, pd.S.auto.weapon.sword.x];
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true}));
        out.swapUndo = [Math.round(W.x), W.a, W.auto.cls, pd.S.auto.cls, $('auCls').value];
        type('auCls', 'bow');
        type('au-weapon-x', 7);
        $('auReset').click();
        out.reset = [pd.S.auto.weapon.bow.x, pd.S.auto.weapon.sword.x, Math.round(W.x)];

        pd.cancelMode();
        pd.autoSet({weapon: {pct: 33}});
        out.legacy = [pd.S.auto.weapon.bow.pct, pd.S.auto.weapon.default.pct, pd.S.auto.weapon.sword.x];
        pd.autoSet({});
        return out;
    });
    t.eq('自動（武器）：進模式顯示武器那一行、藏起護具的表跟頭盔切線', JSON.stringify(aw.enter), JSON.stringify(['weapon', false, true, true]));
    t.eq('自動（武器）：一個零件（名字＝原圖名）、不去綠、丟雜點、裁到剛好再縮、套用 a/ox/oy、拆完不能切種類', JSON.stringify(aw.made),
         JSON.stringify([1, 10, 80, 'alpha,blobs,xform,xform', 0.5, 0.85, -13, false, true, 'sword-1']));
    t.eq('自動（武器）：分類照名字前綴猜、顯示分類下拉、記在零件上', JSON.stringify(aw.cls), JSON.stringify(['sword', 'sword', false, 'sword']));
    t.eq('自動（武器）：改 oy 時 x/y 不動、只寫回目前分類', JSON.stringify(aw.oy), JSON.stringify([0.5, true, 0.5, 0.85]));
    t.eq('自動（武器）：換分類套那組數字、別的分類不動', JSON.stringify(aw.swap), JSON.stringify([5, 0, 'bow', 'bow', -13]));
    t.eq('自動（武器）：換分類可以 undo', JSON.stringify(aw.swapUndo), JSON.stringify([-13, 30, 'sword', 'sword', 'sword']));
    t.eq('自動（武器）：還原預設只還原目前分類', JSON.stringify(aw.reset), JSON.stringify([5, -13, 5]));
    t.eq('自動（武器）：舊格式數字複製到每個分類', JSON.stringify(aw.legacy), JSON.stringify([33, 33, -6]));
    t.eq('自動（武器）：拖支點＝圖跟著動、x/y 不動、一次拖曳一步', JSON.stringify(aw.pivot), JSON.stringify([true, 0, 0.6, '0', 0, 2]));
    t.eq('自動（武器）：拖支點可以 undo', JSON.stringify(aw.pivotUndo), JSON.stringify([0.5, 0.5]));
    t.eq('自動（武器）：改 a 只轉預覽', aw.a, 30);
    t.eq('自動（武器）：選零件再進來照零件的種類', JSON.stringify(aw.resume), JSON.stringify(['weapon', 1, 'weapon', true]));
    t.eq('自動（武器）：存到 item 只有一列、id＝圖層名就配到', JSON.stringify(aw.rows), JSON.stringify(['sword-1', false, 'sword-1']));
    t.eq('自動（武器）：存到 textures/weapons、a 有寫、icon 指 -icon、drop 是原圖', JSON.stringify(aw.saved),
         JSON.stringify(['{"sprite":"sword-1","scale":0.25,"x":-13,"y":18,"a":30,"ox":0,"oy":0.6}', 'sword-1-icon', '{"sprite":"sword-1","scale":0.25}', true]));
    t.eq('自動（武器）：-icon 固定 100×100、斜 45° 朝右上，不看 icon 模式的設定', JSON.stringify(aw.icon), JSON.stringify([100, 100, true, 0, true]));
    t.eq('自動（武器）：只勾更新ICON 也會產 -icon', JSON.stringify(aw.iconOnly), JSON.stringify(['sword-1-icon', true]));
    t.eq('自動（武器）：-icon 撞到 weapons/ 以外的圖就擋', aw.clash, 'textures/icons/sword-1-icon.png 已經有了，換個檔名');
    t.eq('自動（武器）：新增沒有流水號、要填 id', JSON.stringify(aw.newId), JSON.stringify(['', '要填 id']));

    // 自動（道具）：拆法同武器、數字一組、拿在 前手｜後手（預設後手）寫 equip.hand，存讀 item 只列 CAT_EQUIP、PNG 在 textures/items
    const at = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), tex = await assets.getDirectoryHandle('textures');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        await put(json, 'item.json', JSON.stringify({torch: {cat: 'CAT_EQUIP', lab: '火把', light: {radius: 300}}, 'sword-1': {cat: 'CAT_WEAPON'}, bag: {cat: 'CAT_BAG'}}, null, 2));
        const hadParts = !!await json.getFileHandle('part.json').catch(() => null);
        const partsText = hadParts ? await (await (await json.getFileHandle('part.json')).getFile()).text() : null;
        await put(json, 'part.json', JSON.stringify({'body-man': {kind: 'body', sprite: 'body-man', x: 0, y: 16, wristF: {x: -12, y: -12}, wristB: {x: 12, y: -12}}}, null, 2));
        const readItems = async () => JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const pick = (name, v) => {const e = document.querySelector(`[name=${name}][value=${v}]`); e.checked = true; e.dispatchEvent(new Event('change'));};
        const open = async () => {const p = pd.saveItems(); await until(() => $('dlgItems').open); return {p};};
        const close = async ({p}, v) => {$('dlgItems').close(v); await p;};
        const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, ctrlKey: true, bubbles: true}));

        const c = document.createElement('canvas'); c.width = 100; c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#8a5a2b'; g.fillRect(45, 40, 10, 150);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const L = pd.addLayer(await createImageBitmap(c), 'torch', null, null);
        await pd.setAssets(assets);
        pd.autoSet({kind: 'tool'});
        pd.setMode('auto');
        const rowShown = (k) => !$(`au-${k}-name`).hidden;
        out.enter = [pd.S.mode.kind, $('auWeapon').hidden, $('auHandL').hidden, $('auClsL').hidden, rowShown('tool'), rowShown('weapon'),
                     document.querySelector('[name=auHand]:checked').value, +$('au-tool-x').value];
        pd.applyMode();
        const T = pd.S.layers.find(M => M.auto?.key === 'tool');
        out.made = [pd.S.layers.filter(M => M.auto).length, T.name, T.auto.hand, T.ops[0].type, T.ops.some(o => o.type === 'removeGreen'), L.visible];

        // 拆完改拿哪隻手：記一步、圖層不動
        const x0 = T.x;
        pick('auHand', 'F');
        out.hand = [T.auto.hand, pd.S.auto.hand, T.x === x0];
        key('z');
        out.hand.push(T.auto.hand, document.querySelector('[name=auHand]:checked').value);

        let p = await open();
        out.rows = [$('di-tool-sel').value, [...$('di-tool-sel').options].map(o => o.value).join(), $('di-tool-name').value];
        await close(p, 'ok');
        const items = await tex.getDirectoryHandle('items'), it = (await readItems()).torch;
        out.saved = [it.equip.sprite, it.equip.hand, it.icon, it.drop.sprite, !!await items.getFileHandle('torch.png').catch(() => null),
                     !!await items.getFileHandle('torch-icon.png').catch(() => null), it.light.radius];
        const xB = it.equip.x;
        // 前手：不寫 hand、換算用前手腕（x 不一樣）
        pick('auHand', 'F');
        p = await open();
        await close(p, 'ok');
        const itF = (await readItems()).torch;
        out.front = ['hand' in itF.equip, itF.equip.x !== xB];

        // 載入 item：equip.hand 'B' 帶回後手
        await put(json, 'item.json', JSON.stringify({torch: it}, null, 2));
        await pd.loadItems();
        out.load = [T.auto.hand, document.querySelector('[name=auHand]:checked').value];
        pd.cancelMode();
        pd.autoSet({});
        if (hadParts) await put(json, 'part.json', partsText);
        else await json.removeEntry('part.json');
        return out;
    });
    t.eq('自動（道具）：進模式顯示道具那一行（不是武器的）、拿在預設後手、沒有分類下拉', JSON.stringify(at.enter), JSON.stringify(['tool', false, false, true, true, false, 'B', 18]));
    t.eq('自動（道具）：一個零件（名字＝原圖名）、記拿哪隻手、不去綠、原圖藏起來', JSON.stringify(at.made), JSON.stringify([1, 'torch', 'B', 'alpha', false, false]));
    t.eq('自動（道具）：拆完改拿哪隻手記一步、圖層不動、可以 undo', JSON.stringify(at.hand), JSON.stringify(['F', 'F', true, 'B', 'B']));
    t.eq('自動（道具）：存到 item 只列 CAT_EQUIP、id＝圖層名就配到', JSON.stringify(at.rows), JSON.stringify(['torch', ',torch', 'torch']));
    t.eq('自動（道具）：寫 equip.hand B、icon 指 -icon、PNG 在 textures/items、其他欄位保留', JSON.stringify(at.saved),
         JSON.stringify(['torch', 'B', 'torch-icon', 'torch', true, true, 300]));
    t.eq('自動（道具）：前手不寫 hand、照前手腕換算', JSON.stringify(at.front), JSON.stringify([false, true]));
    t.eq('自動（道具）：載入 item 照 equip.hand 帶回拿哪隻手', JSON.stringify(at.load), JSON.stringify(['B', 'B']));

    // 自動（頭像）：左光頭右頭髮（臉是綠洞），共用 scale%，零件自動標 pool、存到 pool／載入 pool
    const ah = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), tex = await assets.getDirectoryHandle('textures');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        await put(json, 'role.json', JSON.stringify({wick: {kind: 'player', head: 'head-wick', hair: 'hair-wick'}}, null, 2));
        await put(json, 'part.json', JSON.stringify({'head-wick': {kind: 'head', sprite: 'head-wick', scale: 0.25, x: -2, y: 4}}, null, 2));
        const readParts = async () => JSON.parse(await (await (await json.getFileHandle('part.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const type = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event('change'));};
        const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, ctrlKey: true, bubbles: true}));
        const open = async () => {const p = pd.savePool(); await until(() => $('dlgPool').open); return {p};};
        const close = async ({p}, v) => {$('dlgPool').close(v); await p;};
        const alpha = (c, x, y) => c.getContext('2d').getImageData(x, y, 1, 1).data[3];
        const at = (C) => [Math.round(C.x), Math.round(C.y)];
        const png = async (path, name) => {
            try
            {
                let d = tex;
                for (const s of path.split('/')) d = await d.getDirectoryHandle(s);
                const b = await createImageBitmap(await (await d.getFileHandle(`${name}.png`)).getFile());
                return [b.width, b.height];
            }
            catch {return null;}
        };

        const c = document.createElement('canvas'); c.width = 200; c.height = 100;
        const g = c.getContext('2d');
        g.fillStyle = '#e0a070'; g.fillRect(20, 20, 60, 60);
        g.fillStyle = '#663311'; g.fillRect(120, 10, 70, 80);
        g.fillStyle = '#00ff00'; g.fillRect(140, 30, 30, 40);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const L = pd.addLayer(await createImageBitmap(c), 'wick', null, null);
        await pd.setAssets(assets);
        pd.autoSet({kind: 'head', head: {pct: 50, x: -2, y: 4}, hair: {pct: 50, x: -1, y: 2}});
        pd.setMode('auto');
        out.enter = [pd.S.mode.kind, $('auHead').hidden, $('auTable').hidden, $('auWeapon').hidden, $('au-hair-pct').disabled, $('au-link').checked];
        pd.applyMode();
        const m = pd.S.mode, Hd = m.parts.find(p => p.P.key === 'head').C, Hr = m.parts.find(p => p.P.key === 'hair').C;
        out.made = [Hd.name, Hr.name, Hd.canvas.width, Hd.canvas.height, Hr.canvas.width, Hr.canvas.height, Hd.ops.map(o => o.type).join(),
                    pd.S.layers.indexOf(Hr) > pd.S.layers.indexOf(Hd), alpha(Hr.canvas, 17, 20), alpha(Hr.canvas, 2, 2) > 128, ...at(Hd), ...at(Hr), L.visible, Hd.pool, Hr.pool];

        // 🔗（單向）：改頭的存檔%／scale，頭髮乘一樣的倍率、對頭的偏移照畫面倍率縮；頭的 x/y 頭髮跟著走
        const pos = (C) => [C.x, C.y];
        type('au-head-pct', 20);
        out.pct = [Hd.canvas.width, Hr.canvas.width, pd.S.auto.head.pct, pd.S.auto.hair.pct, m.hist.length, ...pos(Hr)];
        key('z');
        out.pctUndo = [Hd.canvas.width, Hr.canvas.width, pd.S.auto.hair.pct, $('au-head-pct').value, ...pos(Hr)];
        type('au-head-scale', 0.5);
        out.scale = [Hd.scale, Hr.scale, pd.S.auto.hair.scale, ...pos(Hr)];
        key('z');
        type('au-head-x', 3);
        out.headX = [Hd.x, Hr.x, pd.S.auto.hair.x];
        key('z');
        pd.select(Hd);
        const x0 = [Hd.x, Hr.x];
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
        out.arrow = [Hd.x - x0[0] > 0, Hd.x - x0[0] === Hr.x - x0[1], pd.S.auto.hair.x === Hr.x];
        key('z');
        // 頭髮自己能調、不影響頭
        out.hairFree = [$('au-hair-pct').disabled, $('au-hair-scale').disabled];
        type('au-hair-pct', 20);
        type('au-hair-x', 3);
        out.hairOnly = [Hd.canvas.width, Hr.canvas.width, Hd.x, Hr.x];
        key('z'); key('z');
        // 頭髮跟頭數字不同也照倍率連動（不再要求相等）
        type('au-hair-pct', 40);
        type('au-head-pct', 25);
        out.ratio = [Hd.canvas.width, Hr.canvas.width, pd.S.auto.hair.pct];
        key('z'); key('z');
        // 關掉連動：頭不帶頭髮；開關不記步驟、不改圖
        const link = (on) => {$('au-link').checked = on; $('au-link').dispatchEvent(new Event('change'));};
        let h1 = m.hist.length;
        link(false);
        type('au-head-pct', 40);
        type('au-head-x', 3);
        out.unlink = [pd.S.auto.headLink, Hd.canvas.width, Hr.canvas.width, Hr.x, m.hist.length - h1];
        key('z'); key('z');
        h1 = m.hist.length;
        link(true);
        out.relink = [pd.S.auto.headLink, Hr.canvas.width, m.hist.length - h1];
        type('au-hair-x', 3);

        // 存到 pool：id 預設零件名（head-wick／hair-wick）；已有的 head-wick 提示覆蓋（wick 在用）
        let p = await open();
        const rows = () => [...$('dpRows').children].map(r => ({id: r.querySelector('input:not([type])'), msg: r.querySelector('.body > div:last-child')}));
        out.dlg = rows().map(r => r.id.value);
        rows()[0].id.value = 'hair-wick'; rows()[0].id.dispatchEvent(new Event('input'));
        rows()[1].id.value = 'head-wick'; rows()[1].id.dispatchEvent(new Event('input'));
        out.dlg.push(...rows().map(r => r.msg.textContent));
        const ok = window.confirm; window.confirm = () => true;
        await close(p, 'ok');
        window.confirm = ok;
        const saved = await readParts();
        out.saved = [JSON.stringify(saved['head-wick']), JSON.stringify(saved['hair-wick']), await png('roles/parts', 'head-wick'), await png('roles/parts', 'hair-wick'), Hd.poolId, Hr.poolId];

        // 載入 pool（存讀模式）：x/y 套回、一筆全域 undo；沒有條目的零件略過
        await put(json, 'part.json', JSON.stringify({...saved, 'head-wick': {...saved['head-wick'], x: 5, y: 6}, 'hair-wick': {...saved['hair-wick'], x: 7, y: 8}}, null, 2));
        pd.setMode('sl');
        const h0 = pd.hist.undos.length;
        await pd.loadPool();
        out.load = [...at(Hd), ...at(Hr), pd.hist.undos.length - h0, pd.S.auto.head.x, $('status').textContent];
        key('z');
        out.loadUndo = [...at(Hd), ...at(Hr)];
        await put(json, 'part.json', JSON.stringify({'head-wick': {kind: 'head', sprite: 'head-wick', scale: 0.25, x: 1, y: 1}}, null, 2));
        await pd.loadPool();
        out.loadBald = [...at(Hd), ...at(Hr), $('status').textContent];

        // 只有一塊：全部當頭，頭髮那行反灰
        pd.cancelMode();
        const c2 = document.createElement('canvas'); c2.width = 200; c2.height = 100;
        c2.getContext('2d').fillStyle = '#e0a070'; c2.getContext('2d').fillRect(110, 20, 60, 60);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(await createImageBitmap(c2), 'bald', null, null);
        pd.setMode('auto');
        pd.applyMode();
        out.bald = [pd.S.mode.parts.map(p => p.C.name).join(), $('au-hair-x').disabled, $('au-head-x').disabled, $('status').textContent];
        link(false);
        $('auReset').click();
        out.reset = [pd.S.auto.head.pct, pd.S.auto.helmet.pct, pd.S.auto.headLink];
        pd.cancelMode();

        // 保留框內小塊：綠洞裡的髮絲留、框外的雜點丟；還沒拆時切換就重算，拆完反灰
        const c3 = document.createElement('canvas'); c3.width = 200; c3.height = 100;
        const g3 = c3.getContext('2d');
        g3.fillStyle = '#e0a070'; g3.fillRect(20, 20, 60, 60);
        g3.fillStyle = '#663311'; g3.fillRect(120, 10, 70, 50);
        g3.fillStyle = '#00ff00'; g3.fillRect(140, 25, 30, 25);
        g3.fillStyle = '#663311'; g3.fillRect(150, 35, 3, 3); g3.fillRect(150, 85, 3, 3);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(await createImageBitmap(c3), 'strand', null, null);
        pd.autoSet({kind: 'head', head: {pct: 100}, hair: {pct: 100}});
        pd.setMode('auto');
        const hairPts = () => pd.S.mode.plan.find(b => b.P.key === 'hair').keep.pts.length;
        const toggle = (on) => {$('au-small').checked = on; $('au-small').dispatchEvent(new Event('change'));};
        out.small = [$('auSmallL').hidden, $('au-small').checked, hairPts()];
        toggle(false);
        out.smallOff = [pd.S.auto.headSmall, hairPts()];
        toggle(true);
        pd.applyMode();
        const H3 = pd.S.mode.parts.find(p => p.P.key === 'hair').C;
        out.smallMade = [H3.canvas.height, alpha(H3.canvas, 31, 26) > 128, $('au-small').disabled];
        pd.cancelMode();
        pd.autoSet({});
        return out;
    });
    t.eq('自動（頭像）：進模式顯示頭像的表；預設連動、頭髮格子不鎖', JSON.stringify(ah.enter),
         JSON.stringify(['head', false, true, true, false, true]));
    t.eq('自動（頭像）：左頭右髮、去綠（臉挖空）、頭髮疊在頭上面、自動標 pool', JSON.stringify(ah.made),
         JSON.stringify(['head-wick', 'hair-wick', 30, 30, 35, 40, 'alpha,removeGreen,blobs,xform,xform', true, 0, true, -2, 4, -1, 2, false, 'head', 'hair']));
    t.eq('自動（頭像）：🔗 改頭存檔% 頭髮乘倍率、偏移跟著縮、一步', JSON.stringify(ah.pct), JSON.stringify([12, 14, 20, 20, 1, -1.6, 3.2]));
    t.eq('自動（頭像）：🔗 undo 頭跟頭髮一起退', JSON.stringify(ah.pctUndo), JSON.stringify([30, 35, 50, '50', -1, 2]));
    t.eq('自動（頭像）：🔗 改頭 scale 頭髮乘倍率、偏移跟著縮', JSON.stringify(ah.scale), JSON.stringify([0.5, 0.5, 0.5, 0, 0]));
    t.eq('自動（頭像）：🔗 改頭 x 頭髮跟著走', JSON.stringify(ah.headX), JSON.stringify([3, 4, 4]));
    t.eq('自動（頭像）：🔗 方向鍵搬頭頭髮跟著、寫回全域', JSON.stringify(ah.arrow), JSON.stringify([true, true, true]));
    t.eq('自動（頭像）：🔗 頭髮的格子不鎖', JSON.stringify(ah.hairFree), JSON.stringify([false, false]));
    t.eq('自動（頭像）：🔗 單向：改頭髮不動頭', JSON.stringify(ah.hairOnly), JSON.stringify([30, 14, -2, 3]));
    t.eq('自動（頭像）：🔗 數字不同也照倍率', JSON.stringify(ah.ratio), JSON.stringify([15, 14, 20]));
    t.eq('自動（頭像）：關掉 🔗 頭不帶頭髮、開關不記步驟', JSON.stringify(ah.unlink), JSON.stringify([false, 24, 35, -1, 2]));
    t.eq('自動（頭像）：打開 🔗 不改圖、不記步驟', JSON.stringify(ah.relink), JSON.stringify([true, 35, 0]));
    t.eq('自動（頭像）：存到 pool 預設零件名、已有的提示覆蓋', JSON.stringify(ah.dlg),
         JSON.stringify(['hair-wick', 'head-wick', '', '會覆蓋 head-wick（PNG＋擺放）（wick 在用）']));
    t.eq('自動（頭像）：存成 part.json 條目＋roles/parts 的 PNG、零件記住 id', JSON.stringify(ah.saved),
         JSON.stringify(['{"kind":"head","sprite":"head-wick","scale":0.25,"x":-2,"y":4}', '{"kind":"hair","sprite":"hair-wick","scale":0.25,"x":3,"y":2}',
                         [30, 30], [35, 40], 'head-wick', 'hair-wick']));
    t.eq('自動（頭像）：載入 pool 套回 x/y、一步', JSON.stringify(ah.load), JSON.stringify([5, 6, 7, 8, 1, 5, '載入 head-wick ← head-wick、hair-wick ← hair-wick']));
    t.eq('自動（頭像）：載入 pool 可以 undo', JSON.stringify(ah.loadUndo), JSON.stringify([-2, 4, 3, 2]));
    t.eq('自動（頭像）：沒有條目的零件略過', JSON.stringify(ah.loadBald), JSON.stringify([1, 1, 3, 2, '載入 head-wick ← head-wick；hair-wick 在 part.json 找不到']));
    t.eq('自動（頭像）：只有一塊就全部當頭、頭髮反灰', JSON.stringify(ah.bald),
         JSON.stringify(['head-bald', true, false, '自動拆出 head-bald；只有一邊有東西，全部當頭、沒有頭髮']));
    t.eq('自動（頭像）：還原預設只還原頭、頭髮（連 🔗）', JSON.stringify(ah.reset), JSON.stringify([18, 28, true]));
    t.eq('自動（頭像）：保留框內小塊預設開，框內髮絲留、框外雜點丟', JSON.stringify(ah.small), JSON.stringify([false, true, 2]));
    t.eq('自動（頭像）：關掉保留框內小塊立刻重算', JSON.stringify(ah.smallOff), JSON.stringify([false, 1]));
    t.eq('自動（頭像）：拆出來有髮絲、沒框外雜點，拆完勾選反灰', JSON.stringify(ah.smallMade), JSON.stringify([50, true, true]));

    // 自動（服飾）帽子：右上拆成帽子、切線同頭盔、存 pool 寫 -front／-back
    const hat = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 200, 200);
        g.fillStyle = '#e0a070'; g.fillRect(20, 20, 60, 60);
        g.fillStyle = '#a05030'; g.fillRect(110, 10, 80, 80);
        g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeRect(111.5, 11.5, 77, 77);
        g.fillStyle = '#000'; g.fillRect(110, 38, 80, 3); g.fillRect(134, 40, 3, 50);
        g.fillStyle = '#334455'; g.fillRect(20, 120, 60, 60);
        g.fillStyle = '#663311'; g.fillRect(120, 160, 60, 20);
        const bmp = await createImageBitmap(c);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const find = (n) => pd.S.layers.find(L => L.name === n);
        pd.addLayer(bmp, 'tk', null, null);
        pd.autoSet({kind: 'outfit', split: 'split', hat: {pct: 50, scale: 0.25, x: 1, y: 2}});
        pd.setMode('auto');
        const m = pd.S.mode;
        out.pre = [!!m.sp?.poly, $('auSpName').textContent, $('au-hat-pct').hidden];
        pd.applyMode();
        const O = find('hat-tk'), F = find('hat-tk-front'), B = find('hat-tk-back');
        out.made = [m.parts.map(p => p.C.name).join(), O.pool, O.visible, !!F, !!B, pd.S.active === F];

        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const read = async () => JSON.parse(await (await (await json.getFileHandle('part.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        await put(json, 'role.json', '{}');
        await put(json, 'part.json', JSON.stringify({'body-man': {kind: 'body', sprite: 'body-man', scale: 0.25, y: 32}, 'body-woman': {kind: 'body', sprite: 'body-woman', scale: 0.25, y: 30}}, null, 2));
        await pd.setAssets(assets);
        const ok = window.confirm;
        window.confirm = () => true;
        const save = async () => {
            pd.setMode('sl');
            const p = pd.savePool();
            await until(() => $('dlgPool').open);
            const on = [...$('dpRows').children].map(r => r.querySelector('input[type=checkbox]').checked);
            $('dlgPool').close('ok');
            await p;
            return on;
        };
        out.rowOn = await save();
        let parts = await read();
        out.saved = JSON.stringify(parts['hat-tk']);
        const png = async (n) => {try {await (await (await (await assets.getDirectoryHandle('textures')).getDirectoryHandle('roles')).getDirectoryHandle('parts')).getFileHandle(`${n}.png`); return true;} catch {return false;}};
        out.pngs = [await png('hat-tk-front'), await png('hat-tk-back'), await png('hat-tk')];
        // 部位分頁勾的 hideHair 重存要留著；載入 pool 前後片跟著搬
        await put(json, 'part.json', JSON.stringify({...parts, 'hat-tk': {...parts['hat-tk'], hideHair: true, x: 7, y: 8}}, null, 2));
        await pd.setAssets(assets);
        await pd.loadPool();
        out.load = [O.x, O.y, F.x, F.y, B.x, B.y];
        await save();
        parts = await read();
        out.keep = [parts['hat-tk'].hideHair, parts['hat-tk'].x, parts['hat-tk'].y];

        // 前後片一組一個 pool：徽章掛前後片、右鍵改整組、非帽子擋存檔、刪原圖交給前片
        const badge = (n) => [...document.querySelectorAll('#layers .layer')].find(r => r.querySelector('.name').textContent.startsWith(`${n} `))?.querySelector('.tag.pool')?.textContent ?? null;
        const badges = () => ['hat-tk', 'hat-tk-front', 'hat-tk-back'].map(badge);
        pd.setPool(F, 'hat');
        out.badge = badges();
        pd.setPool(B, null);
        out.badgeNone = [badges(), O.pool ?? null, F.pool ?? null, B.pool ?? null];
        pd.setPool(F, 'hat');
        out.home = [O.pool, F.pool ?? null, B.pool ?? null];
        const dialog = async () => {
            const p = pd.savePool();
            await until(() => $('dlgPool').open);
            const hats = [...$('dpRows').children].filter(c => c.querySelector('input:not([type=checkbox])').value === 'hat-tk');
            const r = [hats.length, hats[0].querySelector('input:not([type=checkbox])').value, hats[0].textContent.includes('要先撤掉前後片'), $('dpOk').disabled];
            $('dlgPool').close();
            await p;
            return r;
        };
        pd.setPool(F, 'cloth');
        out.other = await dialog();
        pd.setPool(F, 'handF');
        out.handSplit = await dialog();
        pd.setPool(F, 'hat');
        pd.setFem(O, true);
        pd.removeLayer(O);
        out.heir = [find('hat-tk') ?? null, F.pool, F.poolId, !!F.alt, O.pool, badges()];
        out.heirRow = await dialog();
        await save();
        parts = await read();
        out.heirSaved = [parts['hat-tk'].sprite, parts['hat-tk'].back, await png('hat-tk')];
        pd.undo();
        out.undo = [find('hat-tk') === O, !!O.alt, !!F.alt, await dialog()];
        pd.setMode('move');

        // 挖除：只有 -front、沒有 back
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(bmp, 'tk2', null, null);
        pd.autoSet({...pd.S.auto, kind: 'outfit', split: 'cut'});
        pd.setMode('auto');
        pd.applyMode();
        await save();
        parts = await read();
        out.cut = [!!find('hat-tk2-front'), find('hat-tk2-back') ?? null, parts['hat-tk2'].sprite, parts['hat-tk2'].back ?? null, await png('hat-tk2-back')];

        // 不拆：一張圖、sprite＝id
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(bmp, 'tk3', null, null);
        pd.autoSet({...pd.S.auto, kind: 'outfit', split: 'none'});
        pd.setMode('auto');
        pd.applyMode();
        await save();
        parts = await read();
        out.none = [parts['hat-tk3'].sprite, parts['hat-tk3'].back ?? null, await png('hat-tk3')];

        // 手套：前手／後手各一層，存成 sprite／handB，載入兩層一起套
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const gF = pd.addLayer(bmp, 'gv', null, null), gB = pd.addLayer(bmp, 'gvb', null, null);
        for (const M of [gF, gB]) Object.assign(M, {x: 2, y: 3, scale: 0.25, a: 0, ox: 0.5, oy: 1});
        Object.assign(gB, pd.gloveBackOf(gF));
        pd.setGlove(gF, 'F');
        pd.setGlove(gB, 'B');
        await put(json, 'item.json', JSON.stringify({old_g: {cat: 'CAT_GLOVES', lab: '舊', equip: {sprite: 'gv', scale: 1}}}, null, 2));
        const items = async () => JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text());
        const eqPng = async (n) => {try {await (await (await assets.getDirectoryHandle('textures')).getDirectoryHandle('equips')).getFileHandle(`${n}.png`); return true;} catch {return false;}};
        const gr = {id: 'old_g', name: 'gv', newId: '', lab: ''};
        await pd.commitGloves(gr, false);
        let g0 = (await items()).old_g;
        out.glove = [g0.equip.sprite, g0.equip.handB?.sprite, g0.equip.back ?? null, g0.icon, g0.drop?.sprite, await eqPng('gv'), await eqPng('gv-b')];
        Object.assign(gF, {x: 9});
        const chk = {id: 'old_g', name: 'gv', newId: '', lab: ''};
        pd.gloveCheck(chk, await items(), new Map());
        out.gloveDiff = chk.err.includes('要一樣');
        pd.setGlove(gB, 'F');
        out.gloveOne = [gF.glove ?? null, gB.glove];
        pd.setGlove(gF, 'B');
        Object.assign(gB, {x: 50, y: 60});
        Object.assign(gF, {x: 50, y: 60});
        gB.gloveId = 'old_g';
        await pd.loadGloves();
        const gb = pd.gloveBackOf(gF);
        out.gloveLoad = [gB.x === gb.x, gB.y === gb.y, gB.scale];
        window.confirm = ok;
        // 挖除連動把切割法切成魔術棒，換回前後片免得影響後面的測試
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.addLayer(bmp, 'tk4', null, null);
        pd.autoSet({...pd.S.auto, kind: 'outfit', split: 'split'});
        pd.setMode('auto');
        pd.setMode('move');
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.autoSet({});
        return out;
    });
    // 頭像拆完手繪頭髮後片：前後片模式預設手繪、點頂點閉合、改存檔% 重播、存 pool 寫 -front／-back
    const hb = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = 200; c.height = 100;
        const g = c.getContext('2d');
        g.fillStyle = '#e0a070'; g.fillRect(20, 20, 60, 60);
        g.fillStyle = '#663311'; g.fillRect(120, 10, 60, 80);
        const bmp = await createImageBitmap(c);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const find = (n) => pd.S.layers.find(L => L.name === n);
        pd.addLayer(bmp, 'hb', null, null);
        pd.autoSet({...pd.S.auto, kind: 'head', headLink: true, head: {...pd.S.auto.head, pct: 50}, hair: {...pd.S.auto.hair, pct: 50}});
        pd.setMode('auto');
        pd.applyMode();
        pd.setMode('move');
        const O = find('hair-hb');
        pd.select(O);
        pd.setMode('split');
        const m = pd.S.mode, cv = document.querySelector('#stage canvas') ?? document.querySelector('canvas');
        out.enter = [m.method, m.cut, m.poly, m.err, $('spHandL').hidden, $('spHandRow').hidden, document.querySelector('#spCtl .spLine').hidden];
        pd.applyMode();
        out.blocked = pd.S.mode === m;
        const click = (x, y, detail = 1) => {
            const v = pd.toWorld(m.view, x, y), r = cv.getBoundingClientRect(), {px, py, zoom} = pd.S.view;
            const opt = {clientX: r.left + px + v.x * zoom, clientY: r.top + py + v.y * zoom, button: 0, detail, pointerId: 1, bubbles: true};
            cv.setPointerCapture = () => {};
            cv.dispatchEvent(new PointerEvent('pointerdown', opt));
            cv.dispatchEvent(new PointerEvent('pointerup', opt));
        };
        click(0, 40); click(60, 40); click(60, 80);
        out.open = [m.poly.pts.length, m.poly.closed, m.hist.length];
        pd.applyMode();
        out.openBlocked = pd.S.mode === m;
        click(0, 80); click(0, 40);
        out.closed = [m.poly.pts.length, m.poly.closed, m.hist.length];
        pd.applyMode();
        const F = find('hair-hb-front'), B = find('hair-hb-back');
        out.made = [!!F, !!B, O.visible, F?.ops.find(o => o.type === 'mask')?.split.method];
        const a = (L, x, y) => L.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        out.alpha = [a(F, 5, 5) > 0, a(F, 15, 30) > 0, a(B, 5, 5) > 0, a(B, 15, 30) > 0];
        pd.setMode('split');
        out.again = [pd.S.mode.method, pd.S.mode.poly.pts.length, pd.S.mode.poly.closed];
        pd.setMode('move');

        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json');
        const put = async (name, text) => {const w = await (await json.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        await put('role.json', '{}');
        await put('part.json', JSON.stringify({'body-man': {kind: 'body', sprite: 'body-man', scale: 0.25, y: 32}, 'body-woman': {kind: 'body', sprite: 'body-woman', scale: 0.25, y: 30}}, null, 2));
        await pd.setAssets(assets);
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await new Promise(r => requestAnimationFrame(r));};
        const ok = window.confirm;
        window.confirm = () => true;
        pd.setMode('sl');
        const p = pd.savePool();
        await until(() => $('dlgPool').open);
        $('dlgPool').close('ok');
        await p;
        window.confirm = ok;
        const parts = JSON.parse(await (await (await json.getFileHandle('part.json')).getFile()).text());
        out.saved = [parts['hair-hb']?.sprite, parts['hair-hb']?.back, parts['head-hb']?.back ?? null];
        pd.setMode('move');

        // 人偶：標成頭髮後 男｜女／☐ 頭髮 控制前後片，原圖一直藏著；對到條目就連前後片一起鎖
        pd.setTag(O, 'm-hair');
        pd.setDoll({hair: false});
        out.dollOff = [O.visible, F.visible, B.visible];
        pd.setDoll({hair: true});
        out.dollOn = [O.visible, F.visible, B.visible, pd.pinned(F), pd.pinned(B)];
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.autoSet({});
        return out;
    });
    t.eq('頭髮後片：前後片模式預設手繪、存成前後片、藏線的設定', JSON.stringify(hb.enter), JSON.stringify(['hand', false, null, null, false, false, true]));
    t.eq('頭髮後片：沒畫不能確定', hb.blocked, true);
    t.eq('頭髮後片：點頂點一步一 undo、沒閉合不能確定', JSON.stringify([hb.open, hb.openBlocked]), JSON.stringify([[3, false, 3], true]));
    t.eq('頭髮後片：點回第一點閉合', JSON.stringify(hb.closed), JSON.stringify([4, true, 5]));
    t.eq('頭髮後片：拆成前後片、原圖隱藏、mask 記手繪', JSON.stringify(hb.made), JSON.stringify([true, true, false, 'hand']));
    t.eq('頭髮後片：圍起來那塊在後片，其他在前片', JSON.stringify(hb.alpha), JSON.stringify([true, false, false, true]));
    t.eq('頭髮後片：再進來帶回手繪和多邊形', JSON.stringify(hb.again), JSON.stringify(['hand', 4, true]));
    t.eq('頭髮後片：存 pool 寫 -front／-back，頭不受影響', JSON.stringify(hb.saved), JSON.stringify(['hair-hb-front', 'hair-hb-back', null]));
    t.eq('頭髮後片：☐ 頭髮關掉藏前後片、原圖不跑出來', JSON.stringify(hb.dollOff), JSON.stringify([false, false, false]));
    t.eq('頭髮後片：☐ 頭髮打開顯示前後片、前後片跟著鎖', JSON.stringify(hb.dollOn), JSON.stringify([false, true, true, true, true]));
    t.eq('帽子：進模式追線、面板標帽子、有帽子那列', JSON.stringify(hat.pre), JSON.stringify([true, '帽子', false]));
    t.eq('帽子：右上拆成帽子並拆前後片、標 pool、原圖隱藏、選前片', JSON.stringify(hat.made), JSON.stringify(['hat-tk,cloth-tk,shoes-tk', 'hat', false, true, true, true]));
    t.eq('帽子：拆了前後片（原圖隱藏）存 pool 預設勾', JSON.stringify(hat.rowOn), JSON.stringify([true, true, true]));
    t.eq('帽子：條目 sprite 指前片、back 指後片、照 neck 換算', hat.saved, '{"kind":"hat","sprite":"hat-tk-front","back":"hat-tk-back","scale":0.25,"x":1,"y":-30}');
    t.eq('帽子：寫前後片 PNG、不寫完整原圖', JSON.stringify(hat.pngs), JSON.stringify([true, true, false]));
    t.eq('帽子：載入 pool 前後片跟著搬', JSON.stringify(hat.load), JSON.stringify([7, 40, 7, 40, 7, 40]));
    t.eq('帽子：重存保留 hideHair', JSON.stringify(hat.keep), JSON.stringify([true, 7, 8]));
    t.eq('帽子：徽章掛前後片、原圖不掛', JSON.stringify(hat.badge), JSON.stringify([null, '帽前', '帽後']));
    t.eq('帽子：右鍵選無整組退出 pool', JSON.stringify(hat.badgeNone), JSON.stringify([[null, null, null], null, null, null]));
    t.eq('帽子：在前片標 pool 記在原圖', JSON.stringify(hat.home), JSON.stringify(['hat', null, null]));
    t.eq('帽子：改成非帽子擋存檔', JSON.stringify(hat.other), JSON.stringify([1, 'hat-tk', true, true]));
    t.eq('手：拆了前後片不再被「要先撤掉」擋（確定反灰是 id 已是帽子條目）', JSON.stringify(hat.handSplit), JSON.stringify([1, 'hat-tk', false, true]));
    t.eq('手套：前手 sprite、後手 handB、PNG、icon／drop', JSON.stringify(hat.glove), JSON.stringify(['gv', 'gv-b', null, 'gv', 'gv', true, true]));
    t.check('手套：後手跟前手位置不同擋存檔', hat.gloveDiff);
    t.eq('手套：同標記只能一層', JSON.stringify(hat.gloveOne), JSON.stringify([null, 'F']));
    t.eq('手套：載入兩層一起套', JSON.stringify(hat.gloveLoad), JSON.stringify([true, true, 0.25]));

    const armh = await ev(async () => {
        const pd = window.__pd, out = {}, ui = pd.S.auto;
        const sheet = async (fists) => {
            const c = document.createElement('canvas'); c.width = 300; c.height = 120;
            const g = c.getContext('2d');
            g.fillStyle = '#00ff00'; g.fillRect(0, 0, 300, 120);
            g.fillStyle = '#ffff00'; g.fillRect(20, 10, 40, 30);
            g.fillStyle = '#0000ff'; g.fillRect(20, 70, 50, 40);
            g.fillStyle = '#ff0000'; g.fillRect(120, 10, 50, 30);
            g.fillRect(110, 80, 25, 30); g.fillRect(150, 80, 25, 30);
            if (fists) {g.fillStyle = '#884400'; g.fillRect(240, 15, 20, 20); g.fillRect(240, 80, 20, 20);}
            return createImageBitmap(c);
        };
        const run = async (fists) => {
            Object.assign(pd.S, {layers: [], active: null, mode: {type: 'move'}});
            pd.addLayer(await sheet(fists), 'set', null, null);
            pd.autoSet({...pd.S.auto, kind: 'armorh', split: 'none'});
            pd.setMode('auto');
            pd.applyMode();
            return pd.S.layers.filter(L => L.auto);
        };
        // 手套照 body-man 的手腕換算（同遊戲資料）
        const assets = await (await navigator.storage.getDirectory()).getDirectoryHandle('assets'), json = await assets.getDirectoryHandle('json');
        const w = await (await json.getFileHandle('part.json', {create: true})).createWritable();
        await w.write(JSON.stringify({'body-man': {kind: 'body', sprite: 'body-man', scale: 0.25, y: 32, wristF: {x: -12, y: -12, a: -30}, wristB: {x: 12, y: -12.5, a: -30}}}));
        await w.close();
        await pd.setAssets(assets);
        const parts = await run(true), at = (k) => parts.find(L => L.auto.key === k);
        out.keys = parts.map(L => L.auto.key).sort();
        out.glove = [at('handF').glove, at('handB').glove, at('handF').name, at('handB').name, at('handF').oy];
        out.boots = at('boots').ops.at(-2).sw;
        const gb = pd.gloveBackOf(at('handF'));
        out.same = [['x', 'y', 'scale'].every(k => gb[k] === at('handB')[k]), at('handB').x - at('handF').x];
        pd.S.active = at('handF');
        out.selGlove = pd.gloveSel();
        pd.S.active = at('helmet');
        out.selArmor = pd.gloveSel();
        out.panel = document.getElementById('au-handF-pct').hidden;
        const none = await run(false);
        out.noFists = none.map(L => L.auto.key).sort();
        Object.assign(pd.S, {layers: [], active: null, mode: {type: 'move'}});
        pd.autoSet({...ui, kind: 'armor'});
        return out;
    });
    t.eq('護具＋手：三欄拆出護具三件＋前後手', JSON.stringify(armh.keys), JSON.stringify(['armor', 'boots', 'handB', 'handF', 'helmet']));
    t.eq('護具＋手：靠中線的靴子不會掉進護甲', armh.boots, 65);
    t.eq('護具＋手：自動標手套、名字、oy', JSON.stringify(armh.glove), JSON.stringify(['F', 'B', 'set-gloves', 'set-gloves-b', 0.5]));
    t.eq('護具＋手：後手預設在後手腕、相對手腕跟前手一樣', JSON.stringify(armh.same), JSON.stringify([true, 24]));
    t.eq('護具＋手：選手套也走護具那組的存檔（不走手套對話框）', JSON.stringify([armh.selGlove, armh.selArmor]), JSON.stringify([false, false]));
    t.eq('護具＋手：面板有手的列', armh.panel, false);
    t.eq('護具＋手：沒畫護手就略過', JSON.stringify(armh.noFists), JSON.stringify(['armor', 'boots', 'helmet']));

    // 護具＋手存讀 item：四列一起、前後手一列
    const ahi = await ev(async () => {
        const pd = window.__pd, out = {}, ui = pd.S.auto, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), equips = await (await assets.getDirectoryHandle('textures')).getDirectoryHandle('equips');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const has = async (dir, name) => !!await dir.getFileHandle(name).catch(() => null);
        const readItems = async () => JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const set = (id, v) => {const e = $(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' || e.type === 'checkbox' ? 'change' : 'input'));};
        const open = async () => {const p = pd.saveItems(); await until(() => $('dlgItems').open); return {p};};
        const close = async ({p}, v) => {$('dlgItems').close(v); await p;};
        const conf = window.confirm, alt = window.alert;
        window.confirm = () => true;
        window.__warns = [];
        await put(json, 'item.json', JSON.stringify({g_old: {cat: 'CAT_GLOVES', equip: {sprite: 'zz'}}}, null, 2));
        await pd.setAssets(assets);
        const c = document.createElement('canvas'); c.width = 300; c.height = 120;
        const g = c.getContext('2d');
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 300, 120);
        g.fillStyle = '#ffff00'; g.fillRect(20, 10, 40, 30);
        g.fillStyle = '#0000ff'; g.fillRect(20, 70, 50, 40);
        g.fillStyle = '#ff0000'; g.fillRect(120, 10, 50, 30);
        g.fillRect(110, 80, 25, 30); g.fillRect(150, 80, 25, 30);
        g.fillStyle = '#884400'; g.fillRect(240, 15, 20, 20); g.fillRect(240, 80, 20, 20);
        Object.assign(pd.S, {layers: [], active: null, mode: {type: 'move'}});
        pd.addLayer(await createImageBitmap(c), 'set', null, null);
        pd.autoSet({...pd.S.auto, kind: 'armorh', split: 'none', splitG: 'none'});
        pd.setMode('auto');
        pd.applyMode();
        const at = (k) => pd.S.layers.find(L => L.auto?.key === k);
        pd.select(at('handB'));
        pd.setMode('sl');
        out.sel = [$('slItem').disabled, $('slItemLoad').disabled, pd.gloveSel()];

        let p = await open();
        out.rows = [...$('diRows').querySelectorAll('[id$="-on"]')].map(e => e.id);
        out.ids = ['helmet', 'armor', 'boots', 'gloves'].map(k => $(`di-${k}-id`).value);
        out.gsel = [$('di-gloves-sel').value, [...$('di-gloves-sel').options].map(o => o.value).join(), $('di-gloves-name').value];
        for (const k of ['helmet', 'armor', 'boots']) set(`di-${k}-on`, false);
        set('di-gloves-lab', '手套');
        await close(p, 'ok');
        const a = await readItems(), e = a['gloves-set'];
        out.saved = [Object.keys(a).join(), e.equip.sprite, e.equip.handB?.sprite, e.icon, e.drop.sprite, e.drop.scale === e.equip.scale, e.equip.oy,
                     await has(equips, 'set-gloves.png'), await has(equips, 'set-gloves-b.png'), at('handF').gloveId, e.equip.hideHand];
        const male = JSON.stringify(pd.placeOf(at('handF')));

        pd.setDoll({sex: 'f'});
        pd.select(at('handF'));
        pd.setMode('sl');
        p = await open();
        out.femSel = [$('di-gloves-sel').value, $('di-gloves-msg').textContent];
        for (const k of ['helmet', 'armor', 'boots']) set(`di-${k}-on`, false);
        set('di-gloves-png', false);
        await close(p, 'ok');
        const b = (await readItems())['gloves-set'];
        out.female = [b.equip.x === e.equip.x, b.equip.y === e.equip.y, 'f' in b.equip, JSON.stringify(pd.placeOf(at('handF'))) === male];
        pd.setDoll({sex: 'm'});

        // 載入：前後手套同一組、存檔% 各自反推、手套的全域預設不動
        const it = await readItems();
        it['gloves-set'].equip.x += 2;
        it['gloves-set'].equip.scale = 0.5;
        await put(json, 'item.json', JSON.stringify(it, null, 2));
        const fx = at('handF').x, bx = at('handB').x, gDef = JSON.stringify([pd.S.auto.handF, pd.S.auto.handB]);
        pd.select(at('helmet'));
        pd.setMode('sl');
        await pd.loadItems();
        const dF = at('handF').x - fx, dB = at('handB').x - bx;
        out.load = [Math.abs(dF - 2 * Math.cos(Math.PI / 6)) < 0.01, Math.abs(dB - dF) < 1e-6, at('handF').scale, at('handB').scale, JSON.stringify([pd.S.auto.handF, pd.S.auto.handB]) === gDef,
                    $('status')?.textContent.includes('手套 ← gloves-set')];
        pd.undo();
        out.loadUndo = [at('handF').x === fx, at('handF').scale !== 0.5];

        // 跟著選：頭盔選 helmet-hvy-1 → 手套帶到 gloves-hvy-1；手套選了也帶頭盔
        await put(json, 'item.json', JSON.stringify({'helmet-hvy-1': {cat: 'CAT_HELMET'}, 'gloves-hvy-1': {cat: 'CAT_GLOVES'}, 'helmet-hvy-2': {cat: 'CAT_HELMET'}, 'gloves-hvy-2': {cat: 'CAT_GLOVES'}}, null, 2));
        at('handF').gloveId = null;
        p = await open();
        set('di-helmet-sel', 'helmet-hvy-1');
        out.follow = [$('di-gloves-sel').value];
        await close(p, '');
        p = await open();
        set('di-gloves-sel', 'gloves-hvy-2');
        out.follow.push($('di-helmet-sel').value);
        await close(p, '');

        // 只有後手：標紅、不能存
        pd.removeLayer(at('handF'));
        pd.select(at('helmet'));
        pd.setMode('sl');
        p = await open();
        out.onlyB = [$('di-gloves-on').checked, $('di-gloves-msg').textContent];
        await close(p, '');
        window.confirm = conf;
        out.alert = window.__warns.filter(m => /沒有存檔/.test(m)).join('');
        Object.assign(pd.S, {layers: [], active: null, mode: {type: 'move'}});
        pd.autoSet({...ui, kind: 'armor'});
        await json.removeEntry('part.json');
        await pd.setAssets(assets);
        return out;
    });
    t.eq('護具＋手 item：沒有跳 alert', ahi.alert ?? '', '');
    t.eq('護具＋手 item：選後手也能存讀、不走手套對話框', JSON.stringify(ahi.sel), JSON.stringify([false, false, false]));
    t.eq('護具＋手 item：四列、前後手一列', JSON.stringify(ahi.rows), JSON.stringify(['di-helmet-on', 'di-armor-on', 'di-boots-on', 'di-gloves-on']));
    t.eq('護具＋手 item：新增 id＝類別-原圖名', JSON.stringify(ahi.ids), JSON.stringify(['helmet-set', 'armor-set', 'boots-set', 'gloves-set']));
    t.eq('護具＋手 item：手套列配不到新增、下拉列手套、檔名＝前手圖層名', JSON.stringify(ahi.gsel), JSON.stringify(['', ',g_old', 'set-gloves']));
    t.eq('護具＋手 item：存手套寫 sprite／handB／icon／drop、兩張 PNG、記 gloveId、新增的藏手', JSON.stringify(ahi.saved),
         JSON.stringify(['g_old,gloves-set', 'set-gloves', 'set-gloves-b', 'set-gloves', 'set-gloves', true, 0.5, true, true, 'gloves-set', true]));
    t.eq('護具＋手 item：女模式存手套照男身體、不寫 f、圖層不動', JSON.stringify([ahi.femSel, ahi.female]), JSON.stringify([['gloves-set', ''], [true, true, false, true]]));
    t.eq('護具＋手 item：載入手套前後手同一組（各自照手腕轉）、不寫回全域預設', JSON.stringify(ahi.load), JSON.stringify([true, true, 0.5, 0.5, true, true]));
    t.eq('護具＋手 item：載入一筆 undo', JSON.stringify(ahi.loadUndo), JSON.stringify([true, true]));
    t.eq('護具＋手 item：跟著選包含手套（兩個方向）', JSON.stringify(ahi.follow), JSON.stringify(['gloves-hvy-1', 'helmet-hvy-2']));
    t.eq('護具＋手 item：只有後手標紅', JSON.stringify(ahi.onlyB), JSON.stringify([true, '沒有前手']));

    const gsp = await ev(async () => {
        const pd = window.__pd, out = {}, ui = pd.S.auto, vis = (id) => !document.getElementById(id).hidden;
        const sheet = async () => {
            const c = document.createElement('canvas'); c.width = 300; c.height = 120;
            const g = c.getContext('2d');
            g.fillStyle = '#00ff00'; g.fillRect(0, 0, 300, 120);
            g.fillStyle = '#ffff00'; g.fillRect(20, 10, 40, 30);
            g.fillStyle = '#0000ff'; g.fillRect(20, 70, 50, 40);
            g.fillStyle = '#ff0000'; g.fillRect(120, 10, 50, 30);
            g.fillRect(110, 80, 25, 30); g.fillRect(150, 80, 25, 30);
            for (const y of [6, 64])
            {
                g.fillStyle = '#884400'; g.fillRect(230, y, 40, 50);
                g.fillStyle = '#000000'; g.fillRect(235, y + 12, 35, 3); g.fillRect(235, y + 12, 3, 38);
            }
            return createImageBitmap(c);
        };
        const run = async () => {
            Object.assign(pd.S, {layers: [], active: null, mode: {type: 'move'}});
            pd.addLayer(await sheet(), 'set', null, null);
            pd.autoSet({...pd.S.auto, kind: 'armorh', split: 'none', splitG: 'split'});
            pd.setMode('auto');
        };
        await run();
        const m = pd.S.mode;
        out.keys = Object.keys(m.sps).sort();
        out.at = m.spKey;
        out.rows = [vis('auGloveRow'), vis('auSpAtRow')];
        out.polys = [m.sps.handF.poly ? true : m.sps.handF.err, m.sps.handB.poly ? true : m.sps.handB.err];
        const lum0 = pd.S.sp.lum.trace, f0 = m.sps.handF.c.lum, b0 = m.sps.handB.c.lum;
        pd.spStep(1);
        pd.S.mode.tRec = false;
        out.own = [pd.S.sp.lum.trace === lum0, m.sps.handF.c.lum === f0 + 1, m.sps.handB.c.lum === b0];
        pd.applyMode();
        const idx = (n) => pd.S.layers.findIndex(L => L.name === n);
        out.alone = [idx('set-gloves-front') - idx('set-gloves-back'), idx('set-gloves-b-front') - idx('set-gloves-b-back')];
        out.glove = pd.S.layers.find(L => L.name === 'set-gloves').glove;

        await run();
        const hm = pd.S.mode, cv = document.getElementById('cv'), rc = cv.getBoundingClientRect(), clk = (x, y, extra = {}) => {
            const w = pd.toWorld(hm.sp.view, x, y), o = {clientX: rc.left + pd.S.view.px + w.x * pd.S.view.zoom, clientY: rc.top + pd.S.view.py + w.y * pd.S.view.zoom, pointerId: 1, button: 0, bubbles: true, detail: 1, ...extra};
            cv.dispatchEvent(new PointerEvent('pointerdown', o));
            cv.dispatchEvent(new PointerEvent('pointerup', o));
        };
        const radio = (n, v) => document.querySelector(`[name=${n}][value=${v}]`).click();
        out.handUi = vis('spHandL');
        radio('spMethod', 'hand');
        out.handRow = [vis('spHandRow'), hm.sps.handF.method, hm.sps.handB.method];
        document.getElementById('spHandClear').click();
        pd.S.view.zoom = 8;
        clk(4, 4); clk(30, 4); clk(30, 30);
        out.handPts = hm.sps.handF.poly.pts.length;
        radio('auSpAt', 'handB');
        pd.applyMode();
        out.blocked = [hm.parts, hm.spKey];
        clk(4, 4);
        const pts = JSON.stringify(hm.sps.handF.poly.pts);
        out.closed = hm.sps.handF.poly.closed;
        radio('auHowG', 'cut');
        out.cutKeep = [hm.sps.handF.cut, hm.sps.handF.method, JSON.stringify(hm.sps.handF.poly.pts) === pts];
        radio('auHowG', 'split');
        pd.applyMode();
        const hf = pd.S.layers.find(L => L.name === 'set-gloves-front');
        out.handMask = [!!hm.parts, hf?.ops.find(o => o.type === 'mask')?.split.method];

        // 自動面板記切法：上面手套選了手繪 → 下次拆新圖兩隻手套都手繪；切挖除換挖除記的（預設魔術棒），切回前後片又是手繪
        await run();
        const sm = pd.S.mode;
        out.spm = [pd.S.auto.spm.splitG.split, pd.S.auto.spm.split.split, sm.sps.handF.method, sm.sps.handB.method];
        radio('auHowG', 'cut');
        out.spmCut = [sm.sps.handF.method, sm.sps.handF.cut];
        radio('auHowG', 'split');
        out.spmBack = sm.sps.handF.method;
        pd.cancelMode();
        pd.autoSet({...pd.S.auto, spm: undefined});

        await run();
        pd.addLayer(await sheet(), 'bd', null, null);
        pd.S.layers.find(L => L.name === 'bd').tag = 'm-body';
        pd.S.active = pd.S.layers.find(L => L.name === 'set');
        pd.setMode('auto');
        pd.applyMode();
        out.stack = [idx('set-gloves-b-back') < idx('set-gloves-b-front'), idx('set-gloves-b-front') < idx('bd'), idx('bd') < idx('set-gloves-back'), idx('set-gloves-back') < idx('set-gloves-front')];

        // 磁性套索：白方塊上緣 y=20，按住 Ctrl 游標貼著 y=24 移動（不按左鍵），頂點要吸到上緣
        const c = document.createElement('canvas'); c.width = c.height = 100;
        const g = c.getContext('2d');
        g.fillStyle = '#ffffff'; g.fillRect(10, 20, 80, 60);
        Object.assign(pd.S, {layers: [], active: null, mode: {type: 'move'}});
        pd.addLayer(await createImageBitmap(c), 'mag', null, null);
        pd.S.view.zoom = 4;
        pd.setMode('split');
        const mm = pd.S.mode;
        mm.method = 'hand';
        mm.poly = null;
        const crc = cv.getBoundingClientRect(), ev = (type, x, y, k = {}) => {
            const w = pd.toWorld(mm.view ?? mm.layer, x, y);
            cv.dispatchEvent(new PointerEvent(type, {clientX: crc.left + pd.S.view.px + w.x * pd.S.view.zoom, clientY: crc.top + pd.S.view.py + w.y * pd.S.view.zoom, pointerId: 1, button: 0, bubbles: true, detail: 1, ...k}));
        };
        const tap = (x, y, k) => {ev('pointerdown', x, y, k); ev('pointerup', x, y, k);};
        const ctrlUp = () => window.dispatchEvent(new KeyboardEvent('keyup', {key: 'Control'}));
        const C = {ctrlKey: true};
        tap(30, 24, C);
        out.magStart = Math.abs(mm.poly.pts[0].y - 20) <= 1;
        for (let x = 33; x <= 85; x += 4) ev('pointermove', x, 24, C);
        out.magLive = !!mm.poly.live;
        const pinned = mm.poly.pts.length;        ctrlUp();
        const mp = mm.poly.pts;
        out.mag = [pinned >= 2, mp.length === pinned, mp.every(p => Math.abs(p.y - 20) <= 1), mm.poly.closed, 'live' in mm.poly, !mm.mag];
        out.magPin = mp.length;
        pd.undo();
        out.magUndo = mm.poly;

        tap(30, 40);
        out.magPlain = JSON.stringify(mm.poly.pts.map(p => ({x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100})));
        ev('pointerdown', 30, 40); ev('pointermove', 50, 40); ev('pointerup', 50, 40);
        out.magDrag = mm.poly.pts.length;
        tap(60, 40); tap(60, 60);
        ev('pointermove', 50, 50, {ctrlKey: true, shiftKey: true});
        out.magShift = !!mm.poly.live;
        ev('pointermove', 35, 45, C);
        tap(31, 41, C);
        out.magClose = mm.poly.closed;
        ctrlUp();
        pd.undo();
        out.magCloseUndo = [mm.poly.closed, mm.poly.pts.length];

        // 沒閉合按 Del：指著頂點刪那點，沒指著退最後一點，一次一步 undo
        const del = () => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Delete', bubbles: true}));
        const r2 = (P) => JSON.stringify(P.pts.map(p => [Math.round(p.x), Math.round(p.y)]));
        mm.poly = null;
        tap(20, 30); tap(50, 30); tap(50, 60);
        ev('pointermove', 50, 30);
        out.delHover = mm.poly.vert;
        del();
        out.delVert = r2(mm.poly);
        ev('pointermove', 80, 80);
        del();
        out.delLast = r2(mm.poly);
        pd.undo();
        out.delUndo = r2(mm.poly);
        del(); del();
        out.delAll = mm.poly;
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, mode: {type: 'move'}});
        pd.autoSet({...ui, kind: 'armor'});
        return out;
    });
    t.eq('手套切線：前後手各一條、先調第一條', JSON.stringify([gsp.keys, gsp.at]), JSON.stringify([['handB', 'handF'], 'handF']));
    t.eq('手套切線：面板列出手套跟調切線', JSON.stringify(gsp.rows), JSON.stringify([true, true]));
    t.eq('手套切線：兩隻都追到線', JSON.stringify(gsp.polys), JSON.stringify([true, true]));
    t.eq('手套切線：門檻只動這隻、不寫回共用', JSON.stringify(gsp.own), JSON.stringify([true, true, true]));
    t.eq('手套切線：沒人偶時後片貼前片下方', JSON.stringify(gsp.alone), JSON.stringify([1, 1]));
    t.eq('手套切線：拆完標記還在', gsp.glove, 'F');
    t.eq('手套切線：有身體照遊戲深度', JSON.stringify(gsp.stack), JSON.stringify([true, true, true, true]));
    t.eq('自動手繪：切法有手繪', gsp.handUi, true);
    t.eq('自動手繪：只切這條線、顯示手繪列', JSON.stringify(gsp.handRow), JSON.stringify([true, 'hand', 'trace']));
    t.eq('自動手繪：點畫布加頂點', gsp.handPts, 3);
    t.eq('自動手繪：沒閉合擋下、切回那條線', JSON.stringify(gsp.blocked), JSON.stringify([null, 'handF']));
    t.eq('自動手繪：點回第一點閉合', gsp.closed, true);
    t.eq('自動手繪：切挖除換挖除記的切法（預設魔術棒、重新追線）', JSON.stringify(gsp.cutKeep), JSON.stringify([true, 'wand', false]));
    t.eq('自動手繪：閉合後拆開、mask 記手繪', JSON.stringify(gsp.handMask), JSON.stringify([true, 'hand']));
    t.eq('磁性套索：Ctrl＋點的起點吸到邊', gsp.magStart, true);
    t.eq('磁性套索：按住 Ctrl 移動有黃線', gsp.magLive, true);
    t.eq('磁性套索：自動釘點、放開 Ctrl 丟黃線留已釘、都貼邊、沒閉合、session 結束', JSON.stringify(gsp.mag), JSON.stringify([true, true, true, false, false, true]));
    t.check('磁性套索：直邊簡化成少數頂點', gsp.magPin <= 5, `${gsp.magPin} 點`);
    t.eq('磁性套索：按住 Ctrl 期間一步 undo（含 Ctrl＋點）', gsp.magUndo, null);
    t.eq('磁性套索：沒按 Ctrl 點不吸', gsp.magPlain, JSON.stringify([{x: 30, y: 40}]));
    t.eq('磁性套索：沒按 Ctrl 拖曳只加按下那點', gsp.magDrag, 2);
    t.eq('磁性套索：Ctrl＋Shift 時 45° 優先、沒黃線', gsp.magShift, false);
    t.eq('磁性套索：Ctrl＋點靠近第一點閉合', gsp.magClose, true);
    t.eq('磁性套索：閉合那段 session 一步 undo', JSON.stringify(gsp.magCloseUndo), JSON.stringify([false, 4]));
    t.eq('自動記切法：手套記手繪、頭盔不受影響、新切線兩隻手都手繪', JSON.stringify(gsp.spm), JSON.stringify(['hand', 'trace', 'hand', 'hand']));
    t.eq('自動記切法：切挖除換挖除記的（預設魔術棒）', JSON.stringify(gsp.spmCut), JSON.stringify(['wand', true]));
    t.eq('自動記切法：切回前後片又是手繪', gsp.spmBack, 'hand');
    t.eq('手繪 Del：沒閉合也偵測指著的頂點', gsp.delHover, 1);
    t.eq('手繪 Del：刪指著的那點', gsp.delVert, JSON.stringify([[20, 30], [50, 60]]));
    t.eq('手繪 Del：沒指著退最後一點', gsp.delLast, JSON.stringify([[20, 30]]));
    t.eq('手繪 Del：一次一步 undo', gsp.delUndo, JSON.stringify([[20, 30], [50, 60]]));
    t.eq('手繪 Del：刪光就清掉多邊形', gsp.delAll, null);
    t.eq('帽子：刪原圖 pool／id／女版交給前片', JSON.stringify(hat.heir), JSON.stringify([null, 'hat', 'hat-tk', true, 'hat', [null, '帽前', '帽後']]));
    t.eq('帽子：刪原圖後對話框還是一列、id 不變', JSON.stringify(hat.heirRow), JSON.stringify([1, 'hat-tk', false, false]));
    t.eq('帽子：刪原圖後存法不變', JSON.stringify(hat.heirSaved), JSON.stringify(['hat-tk-front', 'hat-tk-back', false]));
    t.eq('帽子：undo 刪原圖，原圖跟女版回來、還是一列', JSON.stringify(hat.undo), JSON.stringify([true, true, false, [1, 'hat-tk', false, false]]));
    t.eq('帽子：挖除只有 -front、沒有 back', JSON.stringify(hat.cut), JSON.stringify([true, null, 'hat-tk2-front', null, false]));
    t.eq('帽子：不拆就是一張圖', JSON.stringify(hat.none), JSON.stringify(['hat-tk3', null, true]));

    // 自動（服飾）：左上頭丟掉、左下衣服、右下鞋子（右上空），自動標 pool、男女兩組
    const ao = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = 200; c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#e0a070'; g.fillRect(20, 20, 60, 60);
        g.fillStyle = '#334455'; g.fillRect(20, 120, 60, 60);
        g.fillStyle = '#00ff00'; g.fillRect(40, 130, 20, 20);
        g.fillStyle = '#663311'; g.fillRect(120, 160, 60, 20);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const L = pd.addLayer(await createImageBitmap(c), 'inn', null, null);
        pd.autoSet({kind: 'outfit', cloth: {pct: 50, scale: 0.25, x: 1, y: 2}, shoes: {pct: 50, scale: 0.25, x: 3, y: 4},
                    f: {cloth: {scale: 0.2, x: 5, y: 6}, shoes: {scale: 0.25, x: 3, y: 4}}});
        pd.setMode('auto');
        const shown = (id) => !$(id).hidden;
        out.enter = [pd.S.mode.kind, shown('auTable'), shown('auSplit'), shown('auHintOutfit'), shown('au-cloth-pct'), shown('au-helmet-pct'),
                     $('auFemaleL') === null];
        pd.applyMode();
        const m = pd.S.mode, part = (k) => m.parts.find(p => p.P.key === k)?.C, Cl = part('cloth'), Sh = part('shoes');
        out.made = [m.parts.map(p => p.C.name).join(), Cl.canvas.width, Cl.canvas.height, Sh.canvas.width, Sh.canvas.height, Cl.pool, Sh.pool,
                    pd.S.layers.indexOf(Cl) > pd.S.layers.indexOf(Sh), pd.S.active === Cl, L.visible, Cl.x, Sh.y,
                    Cl.canvas.getContext('2d').getImageData(15, 10, 1, 1).data[3]];
        out.noFem = [pd.hasFem(Cl), pd.hasFem(Sh)];
        Cl.alt = {sex: 'f', scale: 0.2, x: 5, y: 6};
        pd.setDoll({sex: 'f'});
        out.female = [Cl.scale, Cl.x, Cl.y, Cl.canvas.width, $('au-cloth-sex').textContent, $('au-shoes-sex').textContent];
        pd.setDoll({sex: 'm'});
        out.male = [Cl.scale, Cl.x, Cl.y];

        // 存到 pool：一定存男版（女模式先換男版、存完復原），有女版寫 f、沒有刪 f 要確認；載入 pool 基準進男版、f 進女版
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const read = async () => JSON.parse(await (await (await json.getFileHandle('part.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const msgs = () => [...$('dpRows').children].map(r => r.querySelector('.body > div:last-child').textContent);
        await put(json, 'role.json', '{}');
        // 男女身體 rig 故意不同：服飾基準照男身體換算、f 照女身體
        const bodies = {'body-man': {kind: 'body', sprite: 'body-man', scale: 0.25, x: 0.5, y: 32}, 'body-woman': {kind: 'body', sprite: 'body-woman', scale: 0.25, y: 30}};
        await put(json, 'part.json', JSON.stringify({...bodies, 'cloth-inn': {kind: 'cloth', sprite: 'cloth-inn', scale: 0.25, f: {scale: 1, x: 1, y: 1}}}, null, 2));
        await pd.setAssets(assets);
        pd.setDoll({sex: 'f'});
        pd.setMode('sl');
        out.slF = [$('slPoolFL'), $('slPoolF')];
        const ok = window.confirm;
        let asked = '';
        window.confirm = (s) => {asked = s; return true;};
        // 衣服有女版、鞋子沒有
        let p = pd.savePool();
        await until(() => $('dlgPool').open);
        out.dlgF = [Cl.scale, Cl.x, Cl.y, ...msgs()];
        $('dlgPool').close('ok'); await p;
        let parts = await read();
        out.savedF = [JSON.stringify(parts['cloth-inn']), JSON.stringify(parts['shoes-inn']), Cl.scale, Cl.x];
        // 刪掉衣服的女版再存：刪 f 要確認
        pd.setFem(Cl, false);
        pd.setMode('sl');
        p = pd.savePool();
        await until(() => $('dlgPool').open);
        out.dlg = msgs();
        $('dlgPool').close('ok'); await p;
        window.confirm = ok;
        parts = await read();
        out.saved = [JSON.stringify(parts['cloth-inn']), asked.includes('cloth-inn：會覆蓋 cloth-inn（PNG＋擺放）；會移除女版（零件沒有女版）')];

        await put(json, 'part.json', JSON.stringify({...parts, 'cloth-inn': {...parts['cloth-inn'], x: 7, y: 8, f: {scale: 0.3, x: 9, y: 10}}}, null, 2));
        const u0 = pd.hist.undos.length;
        await pd.loadPool();
        out.load = [Cl.scale, Cl.x, Cl.y, pd.S.auto.cloth.x, pd.S.auto.cloth.y, pd.S.auto.cloth.scale, JSON.stringify(pd.S.auto.f.cloth), pd.hist.undos.length - u0];
        window.confirm = () => true;
        p = pd.savePool();
        await until(() => $('dlgPool').open);
        $('dlgPool').close('ok'); await p;
        parts = await read();
        out.round = JSON.stringify(parts['cloth-inn']);
        await put(json, 'part.json', JSON.stringify({...parts, 'cloth-inn': {kind: 'cloth', sprite: 'cloth-inn', scale: 0.25, x: 7, y: 8}}, null, 2));
        await pd.loadPool();
        out.noF = [Cl.scale, Cl.x, Cl.y, JSON.stringify(pd.S.auto.f.cloth), pd.hasFem(Cl)];
        window.confirm = ok;

        // 模式外切男女：零件自己的基準換到新身體、記一筆全域 undo（連性別）；移過的留著；沒換性別不進 undo
        const u1 = pd.hist.undos.length;
        pd.setDoll({sex: 'm'});
        out.outM = [pd.S.mode.type, Cl.x, Cl.y, pd.hist.undos.length - u1];
        Cl.x = 100;
        pd.setDoll({sex: 'f'});
        out.outF = [Cl.x, Cl.y];
        pd.undo();
        out.outUndo = [pd.S.doll.sex, Cl.x, Cl.y];
        pd.redo();
        out.outRedo = [pd.S.doll.sex, Cl.x, Cl.y];
        const u2 = pd.hist.undos.length;
        pd.setDoll({hair: false});
        pd.setDoll({hair: true});
        out.outSame = pd.hist.undos.length - u2;

        // 自動模式裡切男女：正在調的那組記模式內步驟，其他組也跟著重擺（不記全域 undo）；模式內 undo 退男女時其他組也回來
        const L2 = pd.addLayer(await createImageBitmap(c), 'inn2', null, null);
        pd.select(L2);
        pd.setMode('auto');
        pd.applyMode();
        const u3 = pd.hist.undos.length, h3 = pd.S.mode.hist.length;
        pd.setDoll({sex: 'm'});
        out.inM = [Cl.x, Cl.y, pd.hist.undos.length - u3, pd.S.mode.hist.length - h3];
        pd.undo();
        out.inUndo = [pd.S.doll.sex, Cl.x, Cl.y];
        pd.cancelMode();
        pd.setDoll({sex: 'm'});
        pd.cancelMode();

        // 移動模式改的數字：寫零件＋全域預設，切男女不見了不行；別件不跟著跳；有女版兩組各自留著；女模式移動存得進 f
        const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true}));
        const Sh2 = pd.S.layers.find(M => M.name === 'shoes-inn2'), sh0 = [Sh2.x, Sh2.y];
        pd.select(Cl);
        const c0 = Cl.x;
        key('ArrowRight');
        out.touch = [Cl.x - c0 > 0, pd.S.auto.cloth.x === Cl.x, Sh2.x === sh0[0]];
        const moved = [Cl.x, Cl.y];
        pd.setDoll({sex: 'f'});
        out.touchF = [Cl.x, Cl.y];
        pd.setDoll({sex: 'm'});
        out.touchBack = JSON.stringify([Cl.x, Cl.y]) === JSON.stringify(moved);
        pd.setFem(Cl, true);
        pd.setDoll({sex: 'f'});
        pd.select(Cl);
        const fx = Cl.x;
        key('ArrowRight');
        const fMoved = Cl.x;
        out.touchFem = [fMoved - fx > 0, pd.S.auto.f.cloth.x === fMoved, pd.S.auto.cloth.x === moved[0]];
        pd.setDoll({sex: 'm'});
        out.femM = JSON.stringify([Cl.x, Cl.y]) === JSON.stringify(moved);
        pd.setDoll({sex: 'f'});
        out.femF = Cl.x === fMoved;
        pd.setMode('sl');
        window.confirm = () => true;
        p = pd.savePool();
        await until(() => $('dlgPool').open);
        $('dlgPool').close('ok'); await p;
        window.confirm = ok;
        parts = await read();
        out.femSaved = [parts['cloth-inn'].f.x === fMoved, parts['cloth-inn'].x === moved[0] - 0.5, Cl.x === fMoved];
        pd.cancelMode();
        pd.setDoll({sex: 'm'});
        pd.autoSet({});
        return out;
    });
    t.eq('自動（服飾）：進模式用護具那張表、只顯示服飾的列、有帽子拆法', JSON.stringify(ao.enter),
         JSON.stringify(['outfit', true, true, true, true, false, true]));
    t.eq('自動（服飾）：左上丟掉、衣服鞋子各一層（衣服疊在鞋子上、選衣服）、去綠、自動標 pool', JSON.stringify(ao.made),
         JSON.stringify(['cloth-inn,shoes-inn', 30, 30, 30, 10, 'cloth', 'shoes', true, true, false, 1, 4, 0]));
    t.eq('自動（服飾）：拆出來沒有女版', JSON.stringify(ao.noFem), JSON.stringify([false, false]));
    t.eq('自動（服飾）：有女版切女照女版重擺、存檔% 共用、每列標自己', JSON.stringify(ao.female), JSON.stringify([0.2, 5, 6, 30, '♀', '基準']));
    t.eq('自動（服飾）：切回男', JSON.stringify(ao.male), JSON.stringify([0.25, 1, 2]));
    t.eq('自動（服飾）：存讀模式沒有女版勾', JSON.stringify(ao.slF), JSON.stringify([null, null]));
    t.eq('自動（服飾）：女模式存 pool 時零件換成男版、有女版不提示移除', JSON.stringify(ao.dlgF),
         JSON.stringify([0.25, 1, 2, '會覆蓋 cloth-inn（PNG＋擺放）', '']));
    t.eq('自動（服飾）：一定存男版（女模式也照男身體扣 rig）、有女版寫 f（扣女身體 rig）、沒有女版不寫、存完復原女版', JSON.stringify(ao.savedF),
         JSON.stringify(['{"kind":"cloth","sprite":"cloth-inn","scale":0.25,"x":0.5,"y":-30,"f":{"scale":0.2,"x":5,"y":-24}}',
                         '{"kind":"shoes","sprite":"shoes-inn","scale":0.25,"x":2.5,"y":-28}', 0.2, 5]));
    t.eq('自動（服飾）：刪掉女版提示會移除', JSON.stringify(ao.dlg), JSON.stringify(['會移除女版（零件沒有女版）；會覆蓋 cloth-inn（PNG＋擺放）', '會覆蓋 shoes-inn（PNG＋擺放）']));
    t.eq('自動（服飾）：沒有女版刪 f 要確認', JSON.stringify(ao.saved), JSON.stringify(['{"kind":"cloth","sprite":"cloth-inn","scale":0.25,"x":0.5,"y":-30}', true]));
    t.eq('自動（服飾）：載入 pool 基準加男身體 rig 進男版、f 加女身體 rig 進女版、照目前性別擺、一步 undo', JSON.stringify(ao.load),
         JSON.stringify([0.3, 9, 40, 7.5, 40, 0.25, '{"pct":20,"scale":0.3,"x":9,"y":40}', 1]));
    t.eq('自動（服飾）：載入再存數字原樣回來', ao.round, '{"kind":"cloth","sprite":"cloth-inn","scale":0.25,"x":7,"y":8,"f":{"scale":0.3,"x":9,"y":10}}');
    t.eq('自動（服飾）：沒有 f＝沒有女版、女模式照基準加女身體 rig、女版數字不動', JSON.stringify(ao.noF), JSON.stringify([0.25, 7, 38, '{"pct":20,"scale":0.3,"x":9,"y":40}', false]));
    t.eq('自動（服飾）：模式外切男照男版重擺、一筆全域 undo', JSON.stringify(ao.outM), JSON.stringify(['sl', 7.5, 40, 1]));
    t.eq('自動（服飾）：模式外切女移過的留著（基準換到女身體）', JSON.stringify(ao.outF), JSON.stringify([99.5, 38]));
    t.eq('自動（服飾）：模式外 undo 連男女一起退', JSON.stringify(ao.outUndo), JSON.stringify(['m', 100, 40]));
    t.eq('自動（服飾）：模式外 redo 連男女一起重做', JSON.stringify(ao.outRedo), JSON.stringify(['f', 99.5, 38]));
    t.eq('自動（服飾）：沒換性別不進 undo', ao.outSame, 0);
    t.eq('自動（服飾）：模式內切男其他組也換身體、不記全域 undo、這組記模式內一步', JSON.stringify(ao.inM), JSON.stringify([100, 40, 0, 1]));
    t.eq('自動（服飾）：模式內 undo 退男女，其他組跟著回來', JSON.stringify(ao.inUndo), JSON.stringify(['f', 99.5, 38]));
    t.eq('移動：方向鍵寫零件＋全域預設、別件不跳', JSON.stringify(ao.touch), JSON.stringify([true, true, true]));
    t.eq('移動：切回來還在原位', ao.touchBack, true);
    t.eq('移動：有女版時女模式移動寫女版、男版不動', JSON.stringify(ao.touchFem), JSON.stringify([true, true, true]));
    t.eq('移動：有女版切男是男版那組', ao.femM, true);
    t.eq('移動：有女版切回女還在移過的位置', ao.femF, true);
    t.eq('移動：女模式移動的數字存得進 f，基準照男版，存完回女版', JSON.stringify(ao.femSaved), JSON.stringify([true, true, true]));

    // 部位 pool：右鍵標 kind、存到 part.json（預設勾顯示中的、PNG＋擺放、接在同 kind 後面）、女模式只寫 f、載入 pool
    const pl = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), tex = await assets.getDirectoryHandle('textures');
        const put = async (dir, name, text) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(text); await w.close();};
        const read = async (name) => JSON.parse(await (await (await json.getFileHandle(name)).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const open = async () => {const p = pd.savePool(); await until(() => $('dlgPool').open); return {p};};
        const rows = () => [...$('dpRows').children].map(r => ({on: r.querySelector('input[type=checkbox]'), id: r.querySelector('input:not([type])'), msg: r.querySelector('.body > div:last-child')}));
        const png = async (name) => {try {const b = await createImageBitmap(await (await (await (await tex.getDirectoryHandle('roles')).getDirectoryHandle('parts')).getFileHandle(`${name}.png`)).getFile()); return [b.width, b.height];} catch {return null;}};
        await put(json, 'role.json', JSON.stringify({wick: {cloth: 'cloth-old'}}, null, 2));
        await put(json, 'part.json', JSON.stringify({'body-man': {kind: 'body', sprite: 'body-man', scale: 0.25}, 'cloth-old': {kind: 'cloth', sprite: 'cloth-old', scale: 0.25, note: 1}, 'hand-man': {kind: 'hand', sprite: 'hand-man'}}, null, 2));
        const c = document.createElement('canvas'); c.width = 40; c.height = 60;
        c.getContext('2d').fillRect(0, 0, 40, 60);
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.setDoll({sex: 'm'});
        const A = pd.addLayer(await createImageBitmap(c), 'cloth-a', null, null);
        const B = pd.addLayer(await createImageBitmap(c), 'cloth-old', null, null);
        const H = pd.addLayer(await createImageBitmap(c), 'hidden', null, null);
        await pd.setAssets(assets);
        pd.select(null);
        pd.setMode('sl');
        out.sl = [pd.S.mode.type, $('modeSL').hidden, $('btnSave').disabled, !!$('btnPool'), !!$('auItem')];
        pd.select(A);
        out.sl.push($('btnSave').disabled, pd.S.mode.type);
        out.btn0 = $('slPool').disabled;
        pd.setPool(A, 'cloth'); pd.setPool(B, 'cloth'); pd.setPool(H, 'shoes');
        H.visible = false;
        Object.assign(A, {x: 1, y: 2, scale: 0.5});
        out.btn = $('slPool').disabled;
        out.badge = [...document.querySelectorAll('#layers .tag.pool')].map(b => b.textContent).join();
        out.proj = pd.projectData(pd.S.layers).layers.map(d => d.pool ?? '').join();

        let {p} = await open();
        out.dlg = rows().map(r => [r.on.checked, r.id.value, r.msg.textContent]);
        rows()[1].id.value = 'body-man'; rows()[1].id.dispatchEvent(new Event('input'));
        out.kindErr = [rows()[1].msg.textContent, $('dpOk').disabled];
        rows()[1].id.value = 'cloth-old'; rows()[1].id.dispatchEvent(new Event('input'));
        const ok = window.confirm; window.confirm = () => true;
        $('dlgPool').close('ok'); await p;
        let parts = await read('part.json');
        out.saved = [Object.keys(parts).join(), JSON.stringify(parts['cloth-a']), JSON.stringify(parts['cloth-old']), 'shoes' in parts, await png('cloth-a'), A.poolId];

        // 手動圖層沒有女版：女模式照樣存 PNG＋基準、條目的 f 刪掉（要確認）
        await put(json, 'part.json', JSON.stringify({...parts, 'cloth-a': {...parts['cloth-a'], f: {scale: 0.3, x: 9, y: 9}}}, null, 2));
        pd.setDoll({sex: 'f'});
        Object.assign(A, {x: 5, y: 6, scale: 0.4});
        ({p} = await open());
        out.fem = [$('dpTitle').textContent, rows().map(r => r.msg.textContent), $('dpOk').disabled];
        $('dlgPool').close('ok'); await p;
        parts = await read('part.json');
        out.femSaved = JSON.stringify(parts['cloth-a']);
        // 條目限女（part.sex）：忽略女版、照基準寫、清掉 f，對話框寫限女
        await put(json, 'part.json', JSON.stringify({...parts, 'cloth-a': {...parts['cloth-a'], sex: 'f'}}, null, 2));
        ({p} = await open());
        out.only = [rows().find(r => r.id.value === 'cloth-a')?.msg.textContent.includes('限女')];
        $('dlgPool').close('ok'); await p;
        parts = await read('part.json');
        out.only.push('f' in parts['cloth-a'], parts['cloth-a'].sex, parts['cloth-a'].x);
        await put(json, 'part.json', JSON.stringify({...parts, 'cloth-a': {...parts['cloth-a'], sex: undefined, f: {scale: 0.3, x: 9, y: 9}}}, null, 2));
        parts = await read('part.json');
        window.confirm = ok;

        // 載入 pool：條目有 f＝手動圖層有女版，照目前性別擺、另一組放 L.alt，一步 undo；沒有 f 的照目前性別讀基準
        Object.assign(A, {x: 0, y: 0, scale: 1});
        await pd.loadPool();
        out.loadF = [A.x, A.y, A.scale, JSON.stringify(A.alt), pd.hasFem(B), $('status').textContent];
        pd.setDoll({sex: 'm'});
        out.swap = [A.x, A.y, A.scale, A.alt.sex];
        Object.assign(A, {x: 1, y: 1});
        await pd.loadPool();
        out.loadM = [A.x, A.y, A.scale];
        pd.undo();
        out.loadUndo = [A.x, A.y, A.scale, pd.hasFem(A)];
        out.projAlt = JSON.stringify(pd.projectData([A]).layers[0].alt);

        // 右鍵母子選單：標記／pool／女版，母選項顯示目前的值
        const menu = (L) => {
            const row = [...document.querySelectorAll('#layers .layer')].find(r => r.textContent.includes(L.name));
            row.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, clientX: 10, clientY: 10}));
            const box = document.querySelector('.ctx'), top = [...box.children];
            const kids = top.map(d => [...(d.querySelector('.kid')?.children ?? [])].map(k => k.textContent));
            const r = [top.map(d => d.firstChild.textContent), kids];
            box.close();
            return r;
        };
        out.menuA = menu(A);
        out.menuH = menu(H);
        pd.setPool(H, 'head');
        out.menuHead = menu(H)[0];
        pd.setPool(H, 'shoes');
        // 手動層刪除女版：女模式回到基準；undo 復原；新增從基準複製
        pd.setDoll({sex: 'f'});
        out.swapF = [A.x, A.y, A.scale, A.alt.sex];
        pd.setFem(A, false);
        out.del = [pd.hasFem(A), A.x, A.y, A.scale];
        pd.undo();
        out.delUndo = [pd.hasFem(A), A.x];
        pd.setFem(A, false);
        pd.setFem(A, true);
        out.add = [pd.hasFem(A), A.x, A.alt.sex, A.alt.x, document.querySelector('#layers .tag.fem')?.textContent];
        pd.setDoll({sex: 'm'});
        pd.setPool(A, null);
        out.unset = [A.pool, A.poolId];
        return out;
    });
    t.eq('存讀：沒選圖層也能進、存檔要選圖層、選圖層不離開模式；header／自動面板沒有存讀按鈕了', JSON.stringify(pl.sl),
         JSON.stringify(['sl', false, true, false, false, false, 'sl']));
    t.eq('pool：沒標 pool 按鈕停用、標了才能按、徽章、存進專案', JSON.stringify([pl.btn0, pl.btn, pl.badge, pl.proj]), JSON.stringify([true, false, '鞋,衣,衣', 'cloth,cloth,shoes']));
    t.eq('pool：對話框預設勾顯示中的、id＝圖層名、已有的提示覆蓋', JSON.stringify(pl.dlg),
         JSON.stringify([[false, 'hidden', ''], [true, 'cloth-old', '會覆蓋 cloth-old（PNG＋擺放）（wick 在用）'], [true, 'cloth-a', '']]));
    t.eq('pool：kind 不合擋存', JSON.stringify(pl.kindErr), JSON.stringify(['part.json 的 body-man 是 身體', true]));
    t.eq('pool：新條目接在同 kind 後面、PNG 在 roles/parts、覆蓋保留其他 key、記住 id', JSON.stringify(pl.saved),
         JSON.stringify(['body-man,cloth-old,cloth-a,hand-man', '{"kind":"cloth","sprite":"cloth-a","scale":0.5,"x":1,"y":2}',
                         '{"kind":"cloth","sprite":"cloth-old","scale":0.25,"note":1,"x":0,"y":0}', false, [40, 60], 'cloth-a']));
    t.eq('pool：手動圖層沒有女版、女模式照樣存基準、條目有 f 提示會移除', JSON.stringify(pl.fem),
         JSON.stringify(['存到 pool（part.json）', ['', '會覆蓋 cloth-old（PNG＋擺放）（wick 在用）', '會移除女版（零件沒有女版）；會覆蓋 cloth-a（PNG＋擺放）'], false]));
    t.eq('pool：手動圖層沒有女版存基準、刪 f', pl.femSaved, '{"kind":"cloth","sprite":"cloth-a","scale":0.4,"x":5,"y":6}');
    t.eq('pool 限女：對話框寫限女、存基準、清掉 f、sex 保留', JSON.stringify(pl.only), JSON.stringify([true, false, 'f', 5]));
    t.eq('pool：條目有 f 手動圖層載入成有女版、女模式擺女版、基準進 alt；沒 f 的沒有女版', JSON.stringify(pl.loadF),
         JSON.stringify([9, 9, 0.3, '{"sex":"m","scale":0.4,"x":5,"y":6}', false, '載入 cloth-a ← cloth-a、cloth-old ← cloth-old；hidden 在 part.json 找不到']));
    t.eq('pool：切男手動圖層換成基準、女版進 alt', JSON.stringify(pl.swap), JSON.stringify([5, 6, 0.4, 'f']));
    t.eq('pool：男模式載入讀基準、undo（連女版）', JSON.stringify([pl.loadM, pl.loadUndo]), JSON.stringify([[5, 6, 0.4], [1, 1, 0.4, true]]));
    t.eq('pool：手動圖層的女版存進專案', pl.projAlt, '{"sex":"f","scale":0.3,"x":9,"y":9}');
    t.eq('右鍵：母子選單（標記／pool／女版：有 ▸ 刪除），子選單勾目前的值', JSON.stringify(pl.menuA), JSON.stringify([['標記：無', 'pool：衣服', '手套：無', '女版：有'],
        [['✔ 無', '男：髮', '男：頭', '男：身體', '女：髮', '女：頭', '女：身體', '前手', '後手'], ['無', '身體', '鞋子', '✔ 衣服', '頭', '頭髮', '帽子', '前手', '後手'], ['✔ 無', '前手', '後手'], ['刪除']]]));
    t.eq('右鍵：能有女版的沒有女版＝女版：無 ▸ 新增', JSON.stringify([pl.menuH[0], pl.menuH[1][3]]), JSON.stringify([['標記：無', 'pool：鞋子', '手套：無', '女版：無'], ['新增']]));
    t.eq('右鍵：頭不能有女版', JSON.stringify(pl.menuHead), JSON.stringify(['標記：無', 'pool：頭', '手套：無']));
    t.eq('女版（手動層）：切女換成女版', JSON.stringify(pl.swapF), JSON.stringify([9, 9, 0.3, 'm']));
    t.eq('女版（手動層）：刪除回到基準、undo 復原', JSON.stringify([pl.del, pl.delUndo]), JSON.stringify([[false, 1, 1, 0.4], [true, 9]]));
    t.eq('女版（手動層）：新增從基準複製、圖層標 ♀', JSON.stringify(pl.add), JSON.stringify([true, 1, 'm', 1, '♀']));
    t.eq('pool：取消 pool 連 id 一起清', JSON.stringify(pl.unset), JSON.stringify([null, null]));

    // 批次存武器：不建圖層、套全域預設、對不到不處理、已有 equip 預設保留原設定
    const bt = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), tex = await assets.getDirectoryHandle('textures');
        const put = async (dir, name, data) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const readItems = async () => JSON.parse(await (await (await json.getFileHandle('item.json')).getFile()).text());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const fire = (e, v, type) => {e[e.type === 'checkbox' ? 'checked' : 'value'] = v; e.dispatchEvent(new Event(type ?? (e.type === 'text' ? 'input' : 'change')));};
        await put(json, 'item.json', JSON.stringify({
            'sword-1': {cat: 'CAT_WEAPON', lab: '青銅劍', equip: {sprite: 'sword-a', scale: 0.25, x: 1, y: 2}},
            'sword-2': {cat: 'CAT_WEAPON', lab: '鐵劍'},
        }, null, 2));
        const dir = await root.getDirectoryHandle('batch', {create: true}), fs = [];
        for (const [name, draw] of [['sword-a', true], ['blank', false], ['sword-2', true], ['other', true]])
        {
            const c = document.createElement('canvas'); c.width = 100; c.height = 200;
            if (draw) {const g = c.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(40, 20, 20, 160);}
            await put(dir, `${name}.png`, await new Promise(r => c.toBlob(r)));
            fs.push({fh: await dir.getFileHandle(`${name}.png`), path: 'batch'});
        }
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.autoSet({kind: 'weapon', weapon: {pct: 50, x: -13, y: 18, a: 0, ox: 0.5, oy: 0.85}});
        let asked = 0;
        const conf = window.confirm;
        window.confirm = () => (asked++, true);
        const rowsOf = () => [...$('btRows').children].map(r => ({cls: r.querySelectorAll('select')[0], sel: r.querySelectorAll('select')[1], upd: r.querySelector('input[type=checkbox]'),
                                                                   ins: [...r.querySelectorAll('input:not([type])')], msg: r.querySelector('.body > div:last-child'), r}));
        let p = pd.saveBatch(fs);
        await until(() => $('dlgBatch').open);
        let R = rowsOf();
        out.rows = R.map(x => [x.sel.value, x.sel.disabled, x.upd.parentElement.hidden, x.r.classList.contains('off')]);
        out.blank = R[0].msg.textContent;
        const top = () => [$('bt-place').checked, $('bt-place').indeterminate, $('bt-place').disabled, ...R.map(x => x.upd.checked)];
        out.top = [top()];
        fire(R[3].upd, false);
        out.top.push(top());
        fire($('bt-place'), true);
        out.top.push(top());
        fire($('bt-place'), false);
        out.top.push(top());
        fire($('bt-place'), true);
        fire(R[3].upd, false);
        out.nums = [$('bt-pct').value, $('bt-oy').value];
        out.cls = [$('bt-cls').value, ...R.map(x => x.cls.value)];
        fire($('bt-pct'), 25);
        fire($('bt-a'), 30);
        out.pct = [pd.S.auto.weapon.default.pct, $('au-weapon-pct').value, pd.S.auto.weapon.default.a, pd.S.auto.weapon.sword.pct];
        fire($('bt-cls'), 'sword');
        out.pct.push($('bt-pct').value);
        fire($('bt-pct'), 25);
        fire($('bt-a'), 30);
        fire(R[1].cls, 'bow');
        fire(R[1].sel, '');
        out.newMsg = R[1].msg.textContent;
        fire(R[1].ins[0], 'sword-x'); fire(R[1].ins[1], '新劍');
        out.ok = $('btOk').disabled;
        $('dlgBatch').close('ok');
        await p;
        let it = await readItems();
        const weapons = await tex.getDirectoryHandle('weapons');
        const png = async (n) => {const f = await weapons.getFileHandle(`${n}.png`).catch(() => null); if (!f) return null; const b = await createImageBitmap(await f.getFile()); return [b.width, b.height];};
        out.saved = [JSON.stringify(it['sword-1'].equip), it['sword-1'].icon, JSON.stringify(it['sword-2'].equip), JSON.stringify(it['sword-2'].drop),
                     Object.keys(it).join(), JSON.stringify(it['sword-x']), await png('sword-a'), await png('sword-2-icon'), await png('blank'), pd.S.layers.length, asked, await png('other')];

        // 預設勾更新設定＝擺放也寫；只勾更新ICON＝sprite 不動、只重產 -icon
        p = pd.saveBatch(fs.slice(0, 1));
        await until(() => $('dlgBatch').open);
        $('dlgBatch').close('ok');
        await p;
        out.place = JSON.stringify((await readItems())['sword-1'].equip);
        await put(json, 'item.json', JSON.stringify({'sword-1': {cat: 'CAT_WEAPON', lab: '青銅劍', icon: 'old', equip: {sprite: 'old-sword', scale: 0.25, x: 1, y: 2}}}, null, 2));
        await put(dir, 'sword-1.png', await fs[0].fh.getFile());
        p = pd.saveBatch([{fh: await dir.getFileHandle('sword-1.png'), path: 'batch'}]);
        await until(() => $('dlgBatch').open);
        fire($('bt-png'), false); fire($('bt-place'), false);
        $('dlgBatch').close('ok');
        await p;
        it = (await readItems())['sword-1'];
        out.iconOnly = [it.equip.sprite, it.icon, await png('old-sword-icon')];
        window.confirm = conf;
        // 根目錄多一個資料夾，後面的分隔線拖曳測試會失準
        await root.removeEntry('batch', {recursive: true});
        pd.autoSet({});
        return out;
    });
    t.eq('批次：照路徑排序、對 sprite／id 預設選好、對不到不處理、對到 item 才有更新設定、找不到武器的列不能選',
         JSON.stringify(bt.rows), JSON.stringify([['-', true, true, true], ['-', false, true, true], ['sword-2', false, false, false], ['sword-1', false, false, false]]));
    t.eq('批次：上面的更新設定是全選、有勾有不勾就半勾', JSON.stringify(bt.top), JSON.stringify([
        [true, false, false, true, true, true, true], [false, true, false, true, true, true, false],
        [true, false, false, true, true, true, true], [false, false, false, false, false, false, false]]));
    t.eq('批次：找不到武器的列提示', bt.blank, '清除透明之後找不到武器');
    t.eq('批次：數字帶入全域預設', JSON.stringify(bt.nums), JSON.stringify(['50', '0.85']));
    t.eq('批次：每列照檔名猜分類、上面編輯第一列的分類', JSON.stringify(bt.cls), JSON.stringify(['default', 'default', 'default', 'sword', 'sword']));
    t.eq('批次：改數字只寫回編輯中的分類、自動面板同步、切分類換數字', JSON.stringify(bt.pct), JSON.stringify([25, '25', 30, 50, '50']));
    t.eq('批次：新增要填 id', bt.newMsg, '要填 id');
    t.eq('批次：填好就能存', bt.ok, false);
    t.eq('批次：沒勾更新設定不動擺放、其他寫 equip／drop／icon、新增插在最後一件武器後面、成品照列的分類的 scale%、不建圖層、沒有要確認的就不 confirm', JSON.stringify(bt.saved), JSON.stringify([
        '{"sprite":"sword-a","scale":0.25,"x":1,"y":2}', 'sword-a-icon', '{"sprite":"sword-2","scale":0.25,"x":-13,"y":18,"a":30,"oy":0.85}', '{"sprite":"sword-2","scale":0.25}',
        'sword-1,sword-2,sword-x', '{"cat":"CAT_WEAPON","icon":"other-icon","lab":"新劍","equip":{"sprite":"other","scale":0.25,"x":-13,"y":18,"oy":0.85},"drop":{"sprite":"other","scale":0.25}}',
        [5, 40], [100, 100], null, 0, 0, [10, 80]]));
    t.eq('批次：預設勾更新設定就寫擺放', bt.place, '{"sprite":"sword-a","scale":0.25,"x":-13,"y":18,"a":30,"oy":0.85}');
    t.eq('批次：只勾更新ICON 時 sprite 不動、-icon 用原本的 sprite 名', JSON.stringify(bt.iconOnly), JSON.stringify(['old-sword', 'old-sword-icon', [100, 100]]));

    // icon 模式：順時針轉 a 度、佔比、自動零件用縮小前的圖、存檔
    const ic = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory();
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame();};
        const type = (id, v) => {const e = $(id); e.value = v; e.dispatchEvent(new Event('change'));};
        const box = (c) => {
            const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
            let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
            for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++)
                if (d[(y * c.width + x) * 4 + 3] > 128) {x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);}
            return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
        };
        const a = (c, x, y) => c.getContext('2d').getImageData(x, y, 1, 1).data[3];
        const c = document.createElement('canvas'); c.width = 100; c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#ff0000'; g.fillRect(40, 20, 20, 160);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.setRoot(root);
        const L = pd.addLayer(await createImageBitmap(c), 'bar', null, null);
        type('icSize', 64); type('icA', 0); type('icFill', 50);
        pd.setMode('icon');
        const pv = $('icPreview');
        out.upright = [pd.S.mode.type, pv.width, ...box(pv)];
        type('icA', 90);
        out.flat = box(pv);
        type('icSize', 100); type('icA', 45); type('icFill', 90);
        const b = box(pv);
        out.diag = [b[2] >= 86 && b[2] <= 90 && b[3] >= 86 && b[3] <= 90, Math.abs(b[0] + b[2] / 2 - 50) <= 1, a(pv, 85, 14) > 128, a(pv, 14, 14), a(pv, 14, 85) > 128];
        out.saved = JSON.parse(localStorage.getItem('paperdoll.icon'));
        type('icFill', 0);
        out.bad = [pd.S.icon.fill, $('icFill').value];

        const p = pd.saveIcon();
        await until(() => $('dlgSave').open);
        out.defName = $('dlgName').value;
        out.iconTex = [...$('dlgTree').children].map(w => w.firstChild.textContent.slice(2)).includes('textures');
        $('dlgSave').close('ok');
        await p;
        const f = await createImageBitmap(await (await root.getFileHandle('bar-icon.png')).getFile());
        out.file = [f.width, f.height];

        // 自動零件：用縮小前（裁切後）的圖
        pd.cancelMode();
        pd.autoSet({kind: 'weapon', weapon: {pct: 10, x: 0, y: 0, a: 0, ox: 0.5, oy: 0.85}});
        pd.select(L);
        pd.setMode('auto');
        pd.applyMode();
        const W = pd.S.layers.find(M => M.auto?.key === 'weapon');
        pd.cancelMode();
        pd.select(W);
        pd.setMode('icon');
        out.hires = [W.canvas.width, W.canvas.height, pd.S.mode.src.width, pd.S.mode.src.height, $('icInfo').textContent.includes('縮小前')];
        pd.cancelMode();
        pd.autoSet({});
        return out;
    });
    t.eq('icon：轉 0 度、64×64、佔比 50%＝直立置中', JSON.stringify(ic.upright), JSON.stringify(['icon', 64, 30, 16, 4, 32]));
    t.eq('icon：轉 90 度＝橫的', JSON.stringify(ic.flat), JSON.stringify([16, 30, 32, 4]));
    t.eq('icon：45 度、佔比 90%＝塞進 90×90 置中、頂端朝右上', JSON.stringify(ic.diag), JSON.stringify([true, true, true, 0, true]));
    t.eq('icon：設定寫回 localStorage', JSON.stringify(ic.saved), JSON.stringify({size: 100, a: 45, fill: 90}));
    t.eq('icon：不合法的數字不收', JSON.stringify(ic.bad), JSON.stringify([90, '90']));
    t.eq('icon：存檔預設 <名>-icon、寫 尺寸×尺寸 的 PNG', JSON.stringify([ic.defName, ...ic.file]), JSON.stringify(['bar-icon', 100, 100]));
    t.check('icon：存檔對話框也能選 textures', ic.iconTex);
    t.eq('icon：自動零件用縮小前的圖', JSON.stringify(ic.hires), JSON.stringify([2, 16, 20, 160, true]));

    const th = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle('th', {create: true});
        const put = async (draw) => {
            const c = document.createElement('canvas'); c.width = c.height = 100; draw(c.getContext('2d'));
            const w = await (await dir.getFileHandle('x.png', {create: true})).createWritable(); await w.write(await new Promise(r => c.toBlob(r))); await w.close();
        };
        const until = (f) => new Promise(r => {const n = Date.now(), k = () => f() || Date.now() - n > 3000 ? r(f()) : requestAnimationFrame(k); k();});
        const px = (c, x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data].join();
        await put(g => {g.fillStyle = '#f00'; g.fillRect(80, 80, 10, 10);});
        await pd.setRoot(root);
        (await until(() => [...$('tree').querySelectorAll('.row.dir')].find(r => r.title === 'th'))).click();
        const c = await until(() => $('tree').querySelector('canvas.thumb')?.loaded && $('tree').querySelector('canvas.thumb'));
        out.trim = c ? [px(c, 0, 0), px(c, 31, 31)] : null;
        await new Promise(r => setTimeout(r, 20));
        await put(g => {g.fillStyle = '#00f'; g.fillRect(0, 0, 100, 100);});
        await pd.refreshThumbs();
        out.update = c && px(c, 0, 0);
        out.projSpacer = !!$('tree').querySelector('.row.proj span.thumb');
        const b = $('splitL').getBoundingClientRect();
        out.bar = [b.x + b.width / 2, b.y + b.height / 2];
        return out;
    });
    t.eq('縮圖：裁掉透明邊再縮', JSON.stringify(th.trim), JSON.stringify(['255,0,0,255', '255,0,0,255']));
    t.eq('縮圖：檔案改了重產', th.update, '0,0,255,255');
    t.check('縮圖：專案檔留同寬空位', th.projSpacer);

    // images/ 有變動：vite 推 'tools:images'，這裡直接呼叫處理函式（工作資料夾是 OPFS）
    const tw = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle('th');
        const png = async (d, name) => {
            const c = document.createElement('canvas'); c.width = c.height = 4;
            const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(await new Promise(r => c.toBlob(r))); await w.close();
        };
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const names = (path) => [...$('tree').querySelector(`.tdir[data-path="${path}"]`).lastChild.children].map(k => k.classList.contains('tdir') ? `[${k.dataset.name}]` : k.title).join();
        const sub = await dir.getDirectoryHandle('sub', {create: true});
        await png(dir, 'y.png');
        out.before = names('th');
        await pd.imagesChanged({dirs: ['th']});
        out.added = names('th');
        [...$('tree').querySelectorAll('.row.dir')].find(r => r.title === 'sub').click();
        for (let i = 0; i < 10; i++) await frame();
        await png(sub, 'z.png');
        await dir.removeEntry('y.png');
        await pd.imagesChanged({dirs: ['TH', 'th/sub', 'nope']});
        out.removed = [names('th'), names('th/sub'), !$('tree').querySelector('.tdir[data-path="th/sub"]').lastChild.hidden];
        await dir.removeEntry('sub', {recursive: true});
        await pd.imagesChanged({dirs: ['th']});
        out.gone = names('th');
        return out;
    });
    t.eq('檔案變動：重列前看不到新檔', tw.before, 'x.png');
    t.eq('檔案變動：重列展開中的資料夾，新資料夾、新檔出現', tw.added, '[sub],x.png,y.png');
    t.eq('檔案變動：刪檔消失、子資料夾維持展開並重列、路徑不分大小寫', JSON.stringify(tw.removed), JSON.stringify(['[sub],x.png', 'z.png', true]));
    t.eq('檔案變動：資料夾刪掉就拿掉', tw.gone, 'x.png');

    // 檔案樹右鍵：改名／刪除（png 連同名 .json、專案引用、開著的圖層跟著動）
    const fm = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle('rn', {create: true});
        const put = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const c = document.createElement('canvas'); c.width = c.height = 4;
        const png = await new Promise(r => c.toBlob(r));
        await put(dir, 'a.png', png);
        await put(dir, 'b.png', png);
        await put(dir, 'a.json', '{}');
        await put(root, 'p.pdproj.json', JSON.stringify({version: 1, layers: [{name: 'a', src: 'rn/a.png', srcW: 4, srcH: 4, path: 'rn', ops: [], x: 0, y: 0, a: 0, ox: 0.5, oy: 1, visible: true, opacity: 1, locked: false}]}));
        const files = async (d) => {const n = []; for await (const k of d.keys()) n.push(k); return n.sort().join();};
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame(); return f();};
        const row = (name) => [...$('tree').querySelectorAll('.row.file')].find(r => r.title === name);
        const menu = (name, label) => {
            row(name).dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, clientX: 10, clientY: 10}));
            const items = [...document.querySelectorAll('.ctx div')];
            out.menu = items.map(d => d.textContent).join();
            items.find(d => d.textContent === label).click();
        };
        const key = (inp, k) => inp.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true}));
        const log = [], {confirm} = window;
        window.confirm = (m) => {log.push(m); return confirm.call(window, m);};
        const title = () => new Promise(r => requestAnimationFrame(() => r($('projName').textContent)));

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.setRoot(root);
        out.projIcon = (await until(() => row('p.pdproj.json')))?.querySelector('span.thumb').textContent;
        [...$('tree').querySelectorAll('.row.dir')].find(r => r.title === 'rn').click();
        await until(() => row('a.png'));
        await pd.loadHandle(await dir.getFileHandle('a.png'), dir, 'rn');
        const L = pd.S.active;

        menu('a.png', '改名');
        let inp = row('a.png').querySelector('input');
        out.edit = inp?.value;
        inp.value = 'zz';
        key(inp, 'Escape');
        out.esc = [!row('a.png').querySelector('input'), row('a.png').querySelector('.name').textContent, await files(dir)];

        menu('a.png', '改名');
        inp = row('a.png').querySelector('input');
        inp.value = 'c';
        key(inp, 'Enter');
        await until(() => row('c.png'));
        await until(() => $('status').textContent.startsWith('已改名'));
        const p = JSON.parse(await (await (await root.getFileHandle('p.pdproj.json')).getFile()).text());
        out.renamed = [await files(dir), p.layers[0].src, L.srcPath, L.name, $('status').textContent.includes('p.pdproj.json')];

        await pd.renameFile({fh: await dir.getFileHandle('c.png'), dir, path: 'rn', node: {reload: async () => {}}}, 'b');
        out.clash = [await files(dir), $('status').textContent];
        await pd.renameFile({fh: await dir.getFileHandle('c.png'), dir, path: 'rn', node: {reload: async () => {}}}, 'x:y');
        out.bad = $('status').textContent;

        const rootNode = $('tree').querySelector('.tdir');
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.openProject(await root.getFileHandle('p.pdproj.json'), root, '');
        await pd.renameFile({fh: await root.getFileHandle('p.pdproj.json'), dir: root, path: '', node: rootNode}, 'q');
        out.projRename = [!!await root.getFileHandle('q.pdproj.json').catch(() => null), pd.S.layers[0].proj?.name, await title()];
        log.length = 0;
        await pd.deleteFile({fh: await root.getFileHandle('q.pdproj.json'), dir: root, path: '', node: rootNode});
        out.projDelete = [!!await root.getFileHandle('q.pdproj.json').catch(() => null), pd.S.layers[0].proj, await title()];
        await put(root, 'p.pdproj.json', JSON.stringify(p));

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.loadHandle(await dir.getFileHandle('c.png'), dir, 'rn');
        const M = pd.S.active;
        log.length = 0;
        await pd.deleteFile({fh: await dir.getFileHandle('c.png'), dir, path: 'rn'});
        await until(() => !row('c.png'));
        out.deleted = [await files(dir), log[0]?.includes('c.json'), log[0]?.includes('p.pdproj.json'), M.srcPath ?? null];
        window.confirm = confirm;
        await root.removeEntry('rn', {recursive: true});
        await root.removeEntry('p.pdproj.json');
        return out;
    });
    t.eq('檔案樹：專案檔前面是 🧩', fm.projIcon, '🧩');
    t.eq('右鍵選單：改名、移到 .tbd、PNG 有批次存武器', fm.menu, '改名,移到 .tbd,批次存武器到 item…');
    t.eq('改名：原地編輯不含副檔名', fm.edit, 'a');
    t.eq('改名：Esc 取消不動檔案', JSON.stringify(fm.esc), JSON.stringify([true, 'a.png', 'a.json,a.png,b.png']));
    t.eq('改名：連同名 json、專案 src、開著的圖層 srcPath／名稱一起改', JSON.stringify(fm.renamed), JSON.stringify(['b.png,c.json,c.png', 'rn/c.png', 'rn/c.png', 'c', true]));
    t.eq('改名：撞名拒絕', JSON.stringify(fm.clash), JSON.stringify(['b.png,c.json,c.png', 'rn/b.png 已經存在，沒有改名']));
    t.eq('改名：不合法檔名拒絕', fm.bad, '檔名不合法：「x:y」');
    t.eq('改名專案：檔案改名、開著的圖層歸屬跟著改', JSON.stringify(fm.projRename), JSON.stringify([true, 'q', 'q']));
    t.eq('刪除專案：圖層保留、脫鉤、標未存', JSON.stringify(fm.projDelete), JSON.stringify([false, null, '（未命名） *']));
    t.eq('刪除 png：連 json 刪、確認列出引用的專案、開著的圖層清掉 srcPath', JSON.stringify(fm.deleted), JSON.stringify(['b.png', true, true, null]));

    // 資料夾右鍵：新增資料夾（原地編輯）／刪除空的；存檔對話框的「新資料夾」建好就選它
    const nd = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle('nd', {create: true});
        await (await dir.getFileHandle('f.txt', {create: true})).createWritable().then(w => w.close());
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame(); return f();};
        const dirs = async (d) => {const n = []; for await (const [k, h] of d.entries()) if (h.kind === 'directory') n.push(k); return n.sort().join();};
        const dirRow = (box, path) => box.querySelector(`.tdir[data-path="${path}"] > .row.dir`);
        const menu = (r, label) => {
            r.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, clientX: 10, clientY: 10}));
            const items = [...document.querySelectorAll('.ctx div')], names = items.map(d => d.textContent).join();
            if (label) items.find(d => d.textContent === label).click();
            else document.querySelector('.ctx').close();
            return names;
        };
        const input = (box) => until(() => box.querySelector('.tdir > div > .row.dir > input'));
        const key = (inp, k) => inp.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true}));
        const status = () => $('status').textContent;
        const tree = $('tree');

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.setRoot(root);
        await until(() => dirRow(tree, 'nd'));
        out.rootMenu = menu(dirRow(tree, ''));
        out.dirMenu = menu(dirRow(tree, 'nd'));

        menu(dirRow(tree, 'nd'), '新增資料夾');
        let inp = await input(tree);
        out.def = [inp.value, inp.selectionStart, inp.selectionEnd];
        key(inp, 'Escape');
        out.esc = [!tree.querySelector('.row.dir > input'), await dirs(dir)];

        for (const [name, k] of [['a', 'ok'], ['A', 'clash'], ['f.TXT', 'file'], ['x:y', 'bad']])
        {
            $('status').textContent = '';
            menu(dirRow(tree, 'nd'), '新增資料夾');
            inp = await input(tree);
            if (!inp) {out[k] = 'no input'; continue;}
            inp.value = name;
            key(inp, 'Enter');
            await until(() => !tree.querySelector('.row.dir > input') && status());
            out[k] = status();
        }
        await until(() => dirRow(tree, 'nd/a'));
        out.made = [await dirs(dir), !!dirRow(tree, 'nd/a')];
        if (!out.made[1]) return out;

        const {confirm} = window, asked = [];
        let answer = false;
        window.confirm = (m) => {asked.push(m); return answer;};
        // 移到 .tbd：保留相對路徑、沒引用沒覆蓋不問；.tbd 裡搬回原位（清掉空的上層）、撞名拒絕、合併覆蓋要問、真的刪每次問
        const expand = async (path) => {
            let acc = '';
            for (const seg of path.split('/'))
            {
                acc = acc ? `${acc}/${seg}` : seg;
                if (!await until(() => dirRow(tree, acc))) return null;
                await dirRow(tree, acc).parentElement.expand();
            }
            return dirRow(tree, path);
        };
        const has = async (path) => !!await path.split('/').reduce((p, s, i, a) => p.then(d => d && (i === a.length - 1 ? d.getFileHandle(s).catch(() => d.getDirectoryHandle(s)) : d.getDirectoryHandle(s)).catch(() => null)), Promise.resolve(root));
        await (await dir.getDirectoryHandle('a')).getFileHandle('.keep', {create: true});
        menu(dirRow(tree, 'nd/a'), '移到 .tbd');
        await until(() => !dirRow(tree, 'nd/a'));
        await expand('.tbd/nd/a');
        out.toTbd = [asked.length, await dirs(dir), await has('.tbd/nd/a/.keep'), status()];
        out.tbdMenus = [menu(dirRow(tree, '.tbd')), menu(dirRow(tree, '.tbd/nd/a'))];
        menu(dirRow(tree, '.tbd/nd/a'), '搬回原位');
        await until(() => dirRow(tree, 'nd/a'));
        out.back = [await has('nd/a/.keep'), await has('.tbd/nd'), await has('.tbd'), status()];

        menu(dirRow(tree, 'nd/a'), '移到 .tbd');
        await until(() => !dirRow(tree, 'nd/a'));
        await expand('.tbd/nd/a');
        await (await dir.getDirectoryHandle('a', {create: true})).getFileHandle('.keep', {create: true});
        await pd.imagesChanged({dirs: ['nd']});
        await until(() => dirRow(tree, 'nd/a'));
        menu(dirRow(tree, '.tbd/nd/a'), '搬回原位');
        await until(() => status().includes('沒有搬回'));
        out.backClash = status();
        menu(dirRow(tree, 'nd/a'), '移到 .tbd');
        await until(() => asked.length);
        await frame();
        out.overAsk = [asked[0], await dirs(dir)];
        asked.length = 0;
        answer = true;
        menu(dirRow(tree, 'nd/a'), '移到 .tbd');
        await until(() => !dirRow(tree, 'nd/a'));
        out.merged = [await dirs(dir), await has('.tbd/nd/a/.keep')];
        await expand('.tbd/nd/a');
        asked.length = 0;
        menu(dirRow(tree, '.tbd/nd/a'), '刪除');
        await until(() => !dirRow(tree, '.tbd/nd/a'));
        out.deleted = [asked[0], await has('.tbd/nd'), await has('.tbd'), status()];
        answer = false;

        // 檔案：png 連同名 json 一起移、一起搬回
        const pc0 = document.createElement('canvas'); pc0.width = pc0.height = 4;
        const png0 = await new Promise(res => pc0.toBlob(res));
        const put0 = async (d, n, data) => {const w = await (await d.getFileHandle(n, {create: true})).createWritable(); await w.write(data); await w.close();};
        await put0(dir, 'g.png', png0);
        await put0(dir, 'g.json', '{}');
        await pd.imagesChanged({dirs: ['nd']});
        const fileRow = (path, n) => tree.querySelector(`.tdir[data-path="${path}"] > div > .row.file[title="${n}"]`);
        await until(() => fileRow('nd', 'g.png'));
        asked.length = 0;
        out.fileMenu = menu(fileRow('nd', 'g.png'), '移到 .tbd');
        await until(() => !fileRow('nd', 'g.png'));
        await expand('.tbd/nd');
        await until(() => fileRow('.tbd/nd', 'g.png'));
        out.fileTbd = [asked.length, await has('nd/g.png'), await has('nd/g.json'), await has('.tbd/nd/g.png'), await has('.tbd/nd/g.json'), status()];
        out.tbdFileMenu = menu(fileRow('.tbd/nd', 'g.png'), '搬回原位');
        await until(() => fileRow('nd', 'g.png'));
        out.fileBack = [await has('nd/g.png'), await has('nd/g.json'), await has('.tbd/nd'), status()];
        await dir.removeEntry('g.png');
        await dir.removeEntry('g.json');
        await pd.imagesChanged({dirs: ['nd']});

        // 改名：整棵搬過去，專案 src／path、開著的圖層、專案歸屬跟著改
        const r = await dir.getDirectoryHandle('r', {create: true}), sub = await r.getDirectoryHandle('sub', {create: true});
        await dir.getDirectoryHandle('t', {create: true});
        const pc = document.createElement('canvas'); pc.width = pc.height = 4;
        const put = async (d, n, data) => {const w = await (await d.getFileHandle(n, {create: true})).createWritable(); await w.write(data); await w.close();};
        await put(sub, 'x.png', await new Promise(res => pc.toBlob(res)));
        await put(r, 'q.pdproj.json', JSON.stringify({version: 1, layers: [{name: 'x', src: 'nd/r/sub/x.png', srcW: 4, srcH: 4, path: 'nd/r/sub', ops: [], x: 0, y: 0, a: 0, ox: 0.5, oy: 1, visible: true, opacity: 1, locked: false}]}));
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.openProject(await r.getFileHandle('q.pdproj.json'), r, 'nd/r');
        await pd.imagesChanged({dirs: ['nd']});
        await until(() => dirRow(tree, 'nd/r'));
        const rename = async (path, name) => {
            $('status').textContent = '';
            menu(dirRow(tree, path), '改名');
            const i = dirRow(tree, path).querySelector('input');
            if (!i) return 'no input';
            const v = i.value;
            i.value = name;
            key(i, 'Enter');
            await until(() => status());
            return v;
        };
        out.renDef = await rename('nd/r', 'T');
        out.renClash = status();
        await rename('nd/r', 'R');
        out.renCase = status();
        await rename('nd/r', 's');
        await until(() => dirRow(tree, 'nd/s'));
        const s = await dir.getDirectoryHandle('s'), L = pd.S.layers[0];
        const q = JSON.parse(await (await (await s.getFileHandle('q.pdproj.json')).getFile()).text());
        out.renamed = [await dirs(dir), !!await (await s.getDirectoryHandle('sub')).getFileHandle('x.png').catch(() => null), q.layers[0].src, q.layers[0].path,
                       L.srcPath, L.path, await L.dir.isSameEntry(await s.getDirectoryHandle('sub')), L.proj.path, await L.proj.dir.isSameEntry(s),
                       !!dirRow(tree, 'nd/r'), $('projName').textContent, status()];

        // 有專案用到的資料夾移到 .tbd：要問、開著的圖層脫鉤、專案檔不改
        await put(dir, 'o.pdproj.json', JSON.stringify(q));
        asked.length = 0;
        answer = true;
        menu(dirRow(tree, 'nd/s'), '移到 .tbd');
        await until(() => !dirRow(tree, 'nd/s'));
        const o = JSON.parse(await (await (await dir.getFileHandle('o.pdproj.json')).getFile()).text());
        out.delFull = [asked[0], await dirs(dir), await has('.tbd/nd/s/sub/x.png'), o.layers[0].src, L.srcPath ?? null, L.dir, L.path, L.proj, $('projName').textContent, status()];
        window.confirm = confirm;
        await root.removeEntry('.tbd', {recursive: true});
        Object.assign(pd.S, {layers: [], active: null, projSig: null});

        const c = document.createElement('canvas'); c.width = c.height = 4;
        pd.addLayer(await createImageBitmap(c), 'L', dir, 'nd');
        const p = pd.saveLayer();
        await until(() => $('dlgSave').open);
        out.dlgFrom = $('dlgPath').textContent;
        $('dlgNewDir').click();
        const box = $('dlgTree');
        inp = await input(box);
        if (!inp) {$('dlgSave').close('cancel'); await p; return out;}
        inp.value = 'out';
        key(inp, 'Enter');
        await until(() => $('dlgPath').textContent.endsWith('out'));
        // OPFS 根目錄名字是空的，dlgPath 就是相對路徑；之前的測試留下 output/ 的話預設目的地是它
        const want = out.dlgFrom ? `${out.dlgFrom}/out` : 'out';
        const base = out.dlgFrom ? await root.getDirectoryHandle(out.dlgFrom.split('/')[0]) : root;
        const made = await base.getDirectoryHandle('out').catch(() => null);
        out.dlg = [$('dlgPath').textContent === want, !!box.querySelector(`.tdir[data-path="${want}"] > .row.dir.sel`), document.activeElement === $('dlgName'), $('dlgSave').open, !!made];
        $('dlgSave').close('cancel');
        await p;
        if (made) await base.removeEntry('out');
        await root.removeEntry('nd', {recursive: true});
        return out;
    });
    t.eq('資料夾右鍵：根節點只有新增', nd.rootMenu, '新增資料夾');
    t.eq('資料夾右鍵：一般資料夾新增＋改名＋移到 .tbd', nd.dirMenu, '新增資料夾,改名,移到 .tbd');
    t.eq('新增資料夾：預設「新資料夾」全選', JSON.stringify(nd.def), JSON.stringify(['新資料夾', 0, 4]));
    t.eq('新增資料夾：Esc 取消不建', JSON.stringify(nd.esc), JSON.stringify([true, '']));
    t.eq('新增資料夾：Enter 建立', nd.ok, '已新增資料夾 nd/a');
    t.eq('新增資料夾：跟資料夾撞名（大小寫不分）拒絕', nd.clash, 'nd/A 已經存在，沒有新增');
    t.eq('新增資料夾：跟檔案撞名拒絕', nd.file, 'nd/f.TXT 已經存在，沒有新增');
    t.eq('新增資料夾：不合法名稱拒絕', nd.bad, '資料夾名稱不合法：「x:y」');
    t.eq('新增資料夾：重列後出現', JSON.stringify(nd.made), JSON.stringify(['a', true]));
    t.eq('移到 .tbd：保留相對路徑、沒引用沒覆蓋不問', JSON.stringify(nd.toTbd), JSON.stringify([0, '', true, '已移到 .tbd/nd/a']));
    t.eq('.tbd 右鍵：本身只有新增、裡面的有刪除＋搬回原位', JSON.stringify(nd.tbdMenus), JSON.stringify(['新增資料夾', '新增資料夾,改名,刪除,搬回原位']));
    t.eq('搬回原位：回到原路徑、清掉空的上層、.tbd 本身留著', JSON.stringify(nd.back), JSON.stringify([true, false, true, '已搬回 nd/a']));
    t.eq('搬回原位：原位有同名就拒絕', nd.backClash, 'nd/a 已經存在，沒有搬回');
    t.eq('移到 .tbd：會覆蓋就問、取消不動', JSON.stringify(nd.overAsk), JSON.stringify(['移到 .tbd/nd/a？\n會覆蓋 1 個檔案：.tbd/nd/a/.keep', 'a']));
    t.eq('移到 .tbd：確定就合併覆蓋', JSON.stringify(nd.merged), JSON.stringify(['', true]));
    t.eq('.tbd 裡刪除：每次都問、真的刪、清掉空的上層', JSON.stringify(nd.deleted), JSON.stringify([
        '刪除資料夾 .tbd/nd/a？裡面有 1 個檔案（含子資料夾），不會進回收桶，救不回來', false, true, '已刪除資料夾 .tbd/nd/a']));
    t.eq('檔案右鍵：一般位置是移到 .tbd', nd.fileMenu, '改名,移到 .tbd,批次存武器到 item…');
    t.eq('檔案移到 .tbd：連同名 json、不問', JSON.stringify(nd.fileTbd), JSON.stringify([0, false, false, true, true, '已移到 .tbd/nd/g.png（連同 g.json）']));
    t.eq('.tbd 裡的檔案右鍵：刪除＋搬回原位', nd.tbdFileMenu, '改名,刪除,搬回原位,批次存武器到 item…');
    t.eq('檔案搬回原位：連同名 json、清掉空的上層', JSON.stringify(nd.fileBack), JSON.stringify([true, true, false, '已搬回 nd/g.png（連同 g.json）']));
    t.eq('資料夾改名：原地編輯帶原名、撞名拒絕', JSON.stringify([nd.renDef, nd.renClash]), JSON.stringify(['r', 'nd/T 已經存在，沒有改名']));
    t.eq('資料夾改名：只改大小寫拒絕', nd.renCase, '只改大小寫不支援（Windows 檔案系統分不出來）');
    t.eq('資料夾改名：整棵搬、專案 src／path、開著的圖層 srcPath／path／dir、專案歸屬跟著改、不標未存', JSON.stringify(nd.renamed), JSON.stringify([
        's,t', true, 'nd/s/sub/x.png', 'nd/s/sub', 'nd/s/sub/x.png', 'nd/s/sub', true, 'nd/s', true, false, 'q', '已改名 nd/r → nd/s；更新了專案 nd/s/q.pdproj.json']));
    t.eq('移到 .tbd：有專案用到要問、整棵搬、專案檔不改、開著的圖層清 srcPath、存檔位置回根、專案脫鉤標未存', JSON.stringify(nd.delFull), JSON.stringify([
        '移到 .tbd/nd/s？\n這些專案會用到，會變成找不到原圖：nd/o.pdproj.json', 't', true, 'nd/s/sub/x.png', null, null, '', null, '（未命名） *', '已移到 .tbd/nd/s']));
    t.eq('存檔對話框：新資料夾建在目的地底下、建好選它、游標回檔名、對話框不關', JSON.stringify(nd.dlg), JSON.stringify([true, true, true, true, true]));

    // 檔案樹多選＋拖曳搬檔（png 連同名 .json、專案 src、開著的圖層、專案檔歸屬跟著動；撞名整批拒絕）
    const mv = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory();
        const dir = await root.getDirectoryHandle('mv', {create: true}), sub = await dir.getDirectoryHandle('sub', {create: true});
        const dst = await root.getDirectoryHandle('dst', {create: true});
        const put = async (d, name, data) => {const w = await (await d.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const c = document.createElement('canvas'); c.width = c.height = 4;
        const png = await new Promise(r => c.toBlob(r));
        for (const n of ['a.png', 'b.png', 'c.png']) await put(dir, n, png);
        await put(dir, 'a.json', '{}');
        await put(dst, 'C.png', png);
        const layer = (name) => ({name, src: `mv/${name}.png`, srcW: 4, srcH: 4, path: 'mv', ops: [], x: 0, y: 0, a: 0, ox: 0.5, oy: 1, visible: true, opacity: 1, locked: false});
        await put(root, 'p.pdproj.json', JSON.stringify({version: 1, layers: [layer('a'), layer('c')]}));
        const files = async (d) => {const n = []; for await (const k of d.keys()) n.push(k); return n.sort().join();};
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const until = async (f) => {for (let i = 0; i < 100 && !f(); i++) await frame(); return f();};
        const row = (name, dirName) => [...$('tree').querySelectorAll('.tdir')].find(w => w.dataset.name === dirName)
            ?.querySelector(':scope > div > .row.file[title="' + name + '"]');
        const dirRow = (name) => [...$('tree').querySelectorAll('.row.dir')].find(r => r.title === name);
        const click = (r, o = {}) => r.dispatchEvent(new MouseEvent('click', {bubbles: true, ...o}));
        const picked = () => [...$('tree').querySelectorAll('.row.picked')].map(r => r.title).join();
        const drag = async (r, target) => {
            const dt = new DataTransfer();
            r.dispatchEvent(new DragEvent('dragstart', {bubbles: true, dataTransfer: dt}));
            target.dispatchEvent(new DragEvent('dragover', {bubbles: true, cancelable: true, dataTransfer: dt}));
            target.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: dt}));
            r.dispatchEvent(new DragEvent('dragend', {bubbles: true, dataTransfer: dt}));
        };
        const status = () => $('status').textContent;
        const readProj = async (d, n) => JSON.parse(await (await (await d.getFileHandle(n)).getFile()).text());

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.setRoot(root);
        await until(() => dirRow('mv'));
        dirRow('mv').click();
        await until(() => row('a.png', 'mv') && dirRow('sub'));
        dirRow('sub').click();
        dirRow('dst').click();
        await until(() => row('C.png', 'dst'));

        click(row('a.png', 'mv'), {ctrlKey: true});
        out.ctrl = [picked(), pd.S.layers.length];
        click(row('c.png', 'mv'), {shiftKey: true});
        out.shift = picked();
        click(row('C.png', 'dst'), {ctrlKey: true});
        click(row('a.png', 'mv'), {shiftKey: true});
        out.crossShift = picked();
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
        out.esc = picked();
        click(row('b.png', 'mv'), {ctrlKey: true});
        click(row('a.png', 'mv'));
        await until(() => pd.S.layers.length);
        out.plain = [picked(), pd.S.active?.srcPath];
        const L = pd.S.active;

        click(row('a.png', 'mv'), {ctrlKey: true});
        click(row('b.png', 'mv'), {ctrlKey: true});
        await drag(row('a.png', 'mv'), dirRow('sub'));
        await until(() => status().startsWith('已移動'));
        const p = await readProj(root, 'p.pdproj.json');
        out.moved = [await files(dir), await files(sub), p.layers.map(d => d.src).join(), L.srcPath, picked(), status().includes('p.pdproj.json')];

        await drag(row('c.png', 'mv'), dirRow('dst'));
        out.clash = [await files(dir), await files(dst), status()];

        click(row('c.png', 'mv'), {ctrlKey: true});
        await drag(row('b.png', 'sub'), dirRow('mv'));
        await until(() => status().startsWith('已移動 b.png'));
        out.unpicked = [await files(dir), await files(sub)];

        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        await pd.openProject(await root.getFileHandle('p.pdproj.json'), root, '');
        await until(() => row('p.pdproj.json', root.name));
        await drag(row('p.pdproj.json', root.name), dirRow('dst'));
        await until(() => row('p.pdproj.json', 'dst'));
        out.proj = [pd.S.layers[0].proj.path, pd.S.layers[0].proj.dir.name, !!await root.getFileHandle('p.pdproj.json').catch(() => null)];

        await drag(row('a.png', 'sub'), dirRow('sub'));
        out.same = await files(sub);

        // 拖資料夾：整棵搬、專案 src／開著的圖層跟著換；拖進自己底下、撞名拒絕；根節點、.tbd 不能拖
        const pathRow = (p) => $('tree').querySelector(`.tdir[data-path="${p}"] > .row.dir`);
        out.dirDrag = [pathRow('').draggable, pathRow('mv').draggable];
        await drag(pathRow('mv/sub'), pathRow('dst'));
        await until(() => pathRow('dst/sub'));
        const p2 = await readProj(dst, 'p.pdproj.json');
        out.dirMoved = [await files(dir), await files(await dst.getDirectoryHandle('sub')), p2.layers.map(d => d.src).join(), pd.S.layers.map(L => L.srcPath).join(), status()];
        $('status').textContent = '';
        await drag(pathRow('dst'), pathRow('dst/sub'));
        await until(() => status());
        out.intoSelf = status();
        await dir.getDirectoryHandle('sub', {create: true});
        await pd.imagesChanged({dirs: ['mv']});
        await until(() => pathRow('mv/sub'));
        $('status').textContent = '';
        await drag(pathRow('mv/sub'), pathRow('dst'));
        await until(() => status());
        out.dirClash = [status(), await files(dir)];

        // 拖曳停在收合的資料夾上 0.7 秒展開（中途離開取消、拖的資料夾自己底下不展開）
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const opened = (p) => !pathRow(p).parentElement.lastChild.hidden;
        const ev = (el, type, dt, o = {}) => el.dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: dt, ...o}));
        const dt = new DataTransfer(), src = row('C.png', 'dst'), sub2 = pathRow('mv/sub');
        const before = opened('mv/sub');
        ev(pathRow('mv'), 'dragstart', dt);
        ev(sub2, 'dragover', dt);
        await wait(800);
        const selfOpen = opened('mv/sub');
        ev(pathRow('mv'), 'dragend', dt);
        ev(src, 'dragstart', dt);
        ev(sub2, 'dragover', dt);
        await wait(300);
        ev(sub2, 'dragleave', dt);
        await wait(600);
        const leftOpen = opened('mv/sub');
        ev(sub2, 'dragover', dt);
        await wait(800);
        out.hoverOpen = [before, selfOpen, leftOpen, opened('mv/sub')];
        ev(sub2, 'dragleave', dt);

        // 貼上下緣自動捲、中間不捲、dragend 就停
        const box = $('left'), pad = document.createElement('div');
        pad.style.height = '3000px';
        $('tree').append(pad);
        const r = box.getBoundingClientRect();
        const hold = async (y, ms) => {const t1 = performance.now() + ms; do {ev(box, 'dragover', dt, {clientY: y}); await frame();} while (performance.now() < t1);};
        box.scrollTop = 0;
        await hold(r.bottom - 2, 300);
        await hold(r.top + r.height / 2, 0);
        await frame();
        const down = box.scrollTop;
        await hold(r.top + r.height / 2, 200);
        const mid = box.scrollTop;
        await hold(r.top + 2, 150);
        const up = box.scrollTop;
        await hold(r.bottom - 2, 100);
        ev(src, 'dragend', dt);
        await frame();
        const end = box.scrollTop;
        await wait(300);
        out.edge = [down > 50, mid === down, up < mid, box.scrollTop === end];
        pad.remove();
        box.scrollTop = 0;

        for (const n of ['mv', 'dst']) await root.removeEntry(n, {recursive: true});
        await pd.setRoot(root);
        return out;
    });
    t.eq('多選：Ctrl+點選取、不開圖', JSON.stringify(mv.ctrl), JSON.stringify(['a.png', 0]));
    t.eq('多選：Shift+點選範圍', mv.shift, 'a.png,b.png,c.png');
    t.eq('多選：Shift 跨資料夾不算範圍，只切換那列', mv.crossShift, 'C.png,b.png,c.png');
    t.eq('多選：Esc 清除', mv.esc, '');
    t.eq('多選：一般點開圖並清掉選取', JSON.stringify(mv.plain), JSON.stringify(['', 'mv/a.png']));
    t.eq('搬檔：整批連同名 json 搬走、專案 src／開著的圖層跟著換、選取清掉', JSON.stringify(mv.moved),
         JSON.stringify(['c.png,sub', 'a.json,a.png,b.png', 'mv/sub/a.png,mv/c.png', 'mv/sub/a.png', '', true]));
    t.eq('搬檔：撞名（大小寫不分）整批拒絕', JSON.stringify(mv.clash), JSON.stringify(['c.png,sub', 'C.png', 'dst 撞名，沒有移動：c.png']));
    t.eq('搬檔：拖沒選的列只搬它自己', JSON.stringify(mv.unpicked), JSON.stringify(['b.png,c.png,sub', 'a.json,a.png']));
    t.eq('搬專案檔：開著的圖層歸屬跟著改', JSON.stringify(mv.proj), JSON.stringify(['dst', 'dst', false]));
    t.eq('搬檔：拖回原資料夾不動', mv.same, 'a.json,a.png');
    t.eq('拖資料夾：根節點不能拖、一般資料夾可以', JSON.stringify(mv.dirDrag), JSON.stringify([false, true]));
    t.eq('拖曳停留：拖的資料夾底下不展開、中途離開取消、停 0.7 秒展開', JSON.stringify(mv.hoverOpen), JSON.stringify([false, false, false, true]));
    t.eq('拖曳貼邊：下緣往下捲、中間不捲、上緣往上捲、dragend 就停', JSON.stringify(mv.edge), JSON.stringify([true, true, true, true]));
    t.eq('拖資料夾：整棵搬、專案 src／開著的圖層跟著換', JSON.stringify(mv.dirMoved), JSON.stringify([
        'b.png,c.png', 'a.json,a.png', 'dst/sub/a.png,mv/c.png', 'dst/sub/a.png,mv/c.png', '已移動 mv/sub 到 dst；更新了專案 dst/p.pdproj.json']));
    t.eq('拖資料夾：不能拖進自己底下', mv.intoSelf, 'dst 不能搬進自己裡面');
    t.eq('拖資料夾：目的地有同名就拒絕', JSON.stringify(mv.dirClash), JSON.stringify(['dst/sub 已經存在，沒有移動', 'b.png,c.png,sub']));
    const [bx, by] = th.bar;
    await t.page.mouse.move(bx, by);
    await t.page.mouse.down();
    await t.page.mouse.move(bx + 100, by, {steps: 5});
    await t.page.mouse.up();
    const dragged = await ev(() => [document.getElementById('left').offsetWidth, localStorage.getItem('paperdoll.leftW')]);
    await t.page.mouse.click(bx + 100, by, {clickCount: 2});
    const reset = await ev(() => document.getElementById('left').offsetWidth);
    t.eq('分隔線：拖曳改寬並記住、雙擊還原', JSON.stringify([...dragged, reset]), JSON.stringify([330, '330', 230]));

    // 前後片：橫線（帽帶）跟直線（耳罩）圍起來的右下塊是後片
    const sp = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#a05030'; g.fillRect(20, 20, 160, 160);
        g.strokeStyle = '#000'; g.lineWidth = 4; g.strokeRect(22, 22, 156, 156);
        g.fillStyle = '#000'; g.fillRect(20, 78, 160, 4); g.fillRect(68, 80, 4, 100);
        g.fillRect(5, 5, 1, 1); g.fillRect(194, 194, 1, 1);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const L = pd.addLayer(await createImageBitmap(c), 'hood', null, null);
        const a = (M, x, y) => M.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        const probe = [[120, 120], [100, 50], [100, 80], [70, 120], [40, 120], [74, 84]];
        const bits = (M) => probe.map(([x, y]) => a(M, x, y) > 128 ? 1 : 0).join('');

        pd.setMode('split');
        const m = pd.S.mode;
        out.enter = [m.type, m.err, m.start.x, m.start.y, !!m.poly];
        m.start = {x: 100, y: 80};
        pd.splitRun(m);
        out.onLine = [m.err?.includes('輪廓線上'), m.poly];
        m.start = {x: 100, y: 100};
        pd.splitRun(m);
        pd.applyMode();
        const find = (n) => pd.S.layers.find(M => M.name === n);
        const F = find('hood-front'), B = find('hood-back');
        out.layers = [pd.S.layers.map(M => M.name).join(), L.visible, pd.S.active === F, L.ops.length];
        out.same = [F.canvas.width, B.canvas.width, L.canvas.width, B.x === L.x && F.x === L.x && B.y === L.y];
        out.bits = [bits(F), bits(B), bits(L)];
        const grp = pd.splitGroup(B);
        out.group = grp?.O === L && grp.F === F && pd.splitGroup(L)?.B === B;
        out.replay = JSON.stringify(JSON.parse(JSON.stringify(F.ops))) === JSON.stringify(F.ops);

        const n = F.ops.at(-1).pts.length;
        pd.select(B); pd.setMode('split');
        out.resume = [pd.S.mode.layer === L, pd.S.mode.poly.pts.length === n, $('spRevoke').disabled];
        pd.cancelMode();
        out.cancel = [a(F, 120, 120), F.ops.length, pd.S.mode.type];
        pd.undo();
        out.undo = [pd.S.layers.map(M => M.name).join(), L.visible];
        pd.redo();
        out.redo = [pd.S.layers.length, L.visible];

        // 擺放連動：改任一層的 x，三層一起改、一起 undo
        pd.select(F);
        $('pX').value = 5; $('pX').dispatchEvent(new Event('change'));
        out.linked = [L.x, B.x, F.x].map(v => v);
        pd.undo();
        out.linkedUndo = [L.x, B.x, F.x];

        // 原圖改過尺寸：重進前後片模式重新追線、前後片跟著原圖重產
        pd.trimLayer(L);
        pd.select(L); pd.setMode('split');
        const rm = pd.S.mode;
        out.retrace = [rm.img.width, rm.start.x !== 100 || rm.start.y !== 100];
        rm.start = {x: 95, y: 95};
        pd.splitRun(rm);
        pd.applyMode();
        out.resplit = [F.canvas.width === L.canvas.width, B.canvas.width === L.canvas.width, F.x === L.x, pd.S.layers.length];
        pd.undo();
        pd.undo();

        pd.select(L); pd.setMode('split'); pd.splitRevoke();
        out.revoke = [pd.S.layers.map(M => M.name).join(), L.visible, pd.S.mode.type, pd.S.active === L];
        pd.undo();
        out.revokeUndo = [pd.S.layers.length, L.visible];

        // 舊格式（前片就是原圖、split 沒有 w）不認
        const Q = pd.addLayer(await createImageBitmap(c), 'old', null, null);
        Q.ops = [{type: 'mask', pts: [[0, 0], [10, 0], [10, 10]], keep: false, split: {gid: 'old', x: 0, y: 0, t: 24}}];
        pd.setMode('split');
        out.old = pd.S.mode.type;
        pd.removeLayer(Q);
        return out;
    });
    t.eq('前後片：進模式就追線，起點是中央那一直行上、線圍起來那段的中點', JSON.stringify(sp.enter), JSON.stringify(['split', null, 100, 128, true]));
    t.eq('前後片：起點在線上時報錯、沒有多邊形', JSON.stringify(sp.onLine), JSON.stringify([true, null]));
    t.eq('前後片：三層（-back 在最底層、原圖、-front），原圖隱藏、步驟不動、選前片', JSON.stringify(sp.layers), JSON.stringify(['hood-back,hood,hood-front', false, true, 0]));
    t.eq('前後片：三層同尺寸同位置', JSON.stringify(sp.same), JSON.stringify([200, 200, 200, true]));
    t.eq('前後片：右下塊歸後片、線（帽帶、耳罩）留給前片、原圖完整', JSON.stringify(sp.bits), JSON.stringify(['011110', '100001', '111111']));
    t.check('前後片：三層互相認得', sp.group);
    t.check('前後片：步驟 JSON 來回不變（專案存讀）', sp.replay);
    t.eq('前後片：選後片再進來＝調原圖、帶回多邊形、可以撤掉', JSON.stringify(sp.resume), JSON.stringify([true, true, false]));
    t.eq('前後片：取消＝前後片不動', JSON.stringify(sp.cancel), JSON.stringify([0, 1, 'move']));
    t.eq('前後片：一次 undo 拿掉前後片、原圖重新顯示', JSON.stringify(sp.undo), JSON.stringify(['hood', true]));
    t.eq('前後片：redo', JSON.stringify(sp.redo), JSON.stringify([3, false]));
    t.eq('前後片：擺放三層連動', JSON.stringify(sp.linked), JSON.stringify([5, 5, 5]));
    t.eq('前後片：連動一起 undo', JSON.stringify(sp.linkedUndo), JSON.stringify([0, 0, 0]));
    t.eq('前後片：原圖尺寸變了重進＝重新追線', JSON.stringify(sp.retrace), JSON.stringify([190, true]));
    t.eq('前後片：重拆照原圖現在的樣子重產前後片', JSON.stringify(sp.resplit), JSON.stringify([true, true, true, 3]));
    t.eq('前後片：撤掉＝刪前後片、原圖重新顯示並選取、離開模式', JSON.stringify(sp.revoke), JSON.stringify(['hood', true, 'move', true]));
    t.eq('前後片：撤掉可以 undo', JSON.stringify(sp.revokeUndo), JSON.stringify([3, false]));
    t.eq('前後片：舊格式不認、不進模式', sp.old, 'move');

    // 色塊＋亮度門檻＋挖除：紅色上線／下線（亮度 57）、黑色左線，亮度 24 抓不到紅線、60 抓得到
    const cu = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const fire = (id, ev, set) => {const e = $(id); set(e); e.dispatchEvent(new Event(ev));};
        const radio = (v) => {const r = document.querySelector(`[name=spHow][value=${v}]`); r.checked = true; r.dispatchEvent(new Event('change'));};
        const method = (v) => {const r = document.querySelector(`[name=spMethod][value=${v}]`); r.checked = true; r.dispatchEvent(new Event('change'));};
        const draw = (bottom) => {
            const c = document.createElement('canvas'); c.width = c.height = 200;
            const g = c.getContext('2d');
            g.fillStyle = '#a05030'; g.fillRect(20, 20, 160, 160);
            g.fillStyle = '#c00000'; g.fillRect(20, 60, 160, 4);
            if (bottom) g.fillRect(20, 140, 160, 4);
            g.fillStyle = '#000'; g.fillRect(60, 60, 4, 120);
            return createImageBitmap(c);
        };
        const a = (M, x, y) => M.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        const saved = JSON.stringify(pd.S.sp);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const L = pd.addLayer(await draw(true), 'visor', null, null);
        fire('sp-lum', 'input', e => {e.value = 24;}); fire('sp-lum', 'change', () => {});
        fire('sp-close', 'change', e => {e.value = 10;});
        fire('sp-drop', 'change', e => {e.value = 20;});
        fire('sp-right', 'change', e => {e.checked = false;});
        radio('split');
        pd.setMode('split');
        const m = pd.S.mode;
        m.start = {x: 120, y: 100};
        pd.splitRun(m);
        out.lumOnly = !!m.err;

        // 移動滑鼠：色塊跟 (R,G,B,A) 即時顯示游標底下的顏色，離開畫布清空
        const w = pd.toWorld(m.view, 100.5, 61.5);
        const cv = $('cv'), rc = cv.getBoundingClientRect(), K = pd.S.view.zoom;
        const at = (p) => ({clientX: rc.left + pd.S.view.px + p.x * K, clientY: rc.top + pd.S.view.py + p.y * K, bubbles: true});
        cv.dispatchEvent(new PointerEvent('pointermove', at(w)));
        out.hover = [$('spRgba').textContent, $('spSwatch').classList.contains('empty')];
        cv.dispatchEvent(new PointerEvent('pointermove', at(pd.toWorld(m.view, 5.5, 5.5))));
        out.hoverClear = [$('spRgba').textContent, $('spSwatch').classList.contains('empty')];
        cv.dispatchEvent(new PointerEvent('pointerleave'));
        out.leave = $('spRgba').textContent;

        // -／+：一下記一步、重新追線；按住只記一步
        const step = (d, n = 1) => {
            const b = document.querySelector(`.spStep[data-d="${d}"]`);
            b.dispatchEvent(new PointerEvent('pointerdown', {button: 0}));
            for (let i = 1; i < n; i++) pd.spStep(d);
            b.dispatchEvent(new PointerEvent('pointerup'));
        };
        const h0 = m.hist.length;
        step(1);
        step(-1, 3);
        out.step = [pd.S.sp.lum.trace, m.c.lum, m.hist.length - h0, $('sp-lum-v').textContent];

        // 亮度 < 60：紅線（57）、黑線都算線，棕色（100）不算
        fire('sp-lum', 'input', e => {e.value = 60;}); fire('sp-lum', 'change', () => {});
        out.lum60 = [m.err, m.c];

        // 挖除＝魔術棒：停在下線，下線外 20px 內沒透明不往下挖；切到挖除帶魔術棒＋下、關掉右
        fire('sp-right', 'change', e => {e.checked = true;});
        radio('cut');
        out.preset = [m.method, m.down, m.right, $('sp-right').checked, document.querySelector('[name=spMethod]:checked').value];
        // 亮度依切割方法各存一份：魔術棒設 61，切回沿線是剛剛的 60
        fire('sp-lum', 'input', e => {e.value = 61;}); fire('sp-lum', 'change', () => {});
        method('trace');
        out.lumSep = [$('sp-lum').value, m.c.lum];
        method('wand');
        out.lumSep.push($('sp-lum').value, m.c.lum, pd.S.sp.lum);
        out.cutUi = [m.cut, $('spCutRow').hidden, m.err];
        pd.applyMode();
        const F = pd.S.layers.find(M => M.name === 'visor-front');
        out.layers = [pd.S.layers.map(M => M.name).join(), L.visible, pd.S.active === F];
        const probe = [[120, 100], [120, 150], [120, 141], [120, 62], [40, 100], [62, 100]];
        out.bits = probe.map(([x, y]) => a(F, x, y) > 128 ? 1 : 0).join('');
        const grp = pd.splitGroup(F);
        out.group = [grp.cut, grp.B, grp.O === L];

        // 再進來＝帶回挖除；下 50px＝碰到圖底的透明，挖到底
        pd.select(F); pd.setMode('split');
        const m2 = pd.S.mode;
        out.resume = [m2.cut, document.querySelector('[name=spHow]:checked').value, $('spCutRow').hidden, m2.close, m2.drop];
        fire('sp-drop', 'change', e => {e.value = 50;});
        out.overStep = m2.hist.length;
        const maxY = () => Math.max(...m2.poly.pts.map(p => p.y));
        fire('sp-down', 'change', e => {e.checked = false;});
        out.downOff = [maxY(), m2.hist.length, pd.S.sp.drop];
        fire('sp-down', 'change', e => {e.checked = true;});
        out.downOn = maxY();
        fire('sp-right', 'change', e => {e.checked = true;});
        fire('sp-reach', 'change', e => {e.value = 7;});
        out.rightOn = [m2.right, m2.reach, m2.hist.length];
        fire('sp-right', 'change', e => {e.checked = false;});
        pd.applyMode();
        out.overBits = probe.map(([x, y]) => a(F, x, y) > 128 ? 1 : 0).join('');

        // 挖除→前後片：補回 -back
        pd.select(L); pd.setMode('split');
        radio('split');
        pd.applyMode();
        out.toSplit = [pd.S.layers.map(M => M.name).join(), pd.splitGroup(L).cut];
        pd.undo();
        out.toSplitUndo = pd.S.layers.map(M => M.name).join();

        // 下面沒有線：淹到圖底，外圈是剛好貼著格子邊的矩形
        pd.removeLayer(F); pd.removeLayer(L);
        const N = pd.addLayer(await draw(false), 'open2', null, null);
        radio('cut');
        pd.setMode('split');
        const m3 = pd.S.mode;
        m3.start = {x: 120, y: 100};
        pd.splitRun(m3);
        out.noLine = [m3.err, m3.poly.pts.map(p => `${p.x},${p.y}`).sort().join(' ')];
        pd.cancelMode();
        pd.removeLayer(N);

        // 存成跟切割分開：前後片＋魔術棒（選到的那塊變後片）、挖除＋沿線（右下整塊挖空）；手動改切法不動存成
        fire('sp-drop', 'change', e => {e.value = 20;});
        const V = pd.addLayer(await draw(true), 'combo', null, null);
        pd.setMode('split');
        const m4 = pd.S.mode;
        radio('split');
        out.splitPreset = m4.method;
        method('wand');
        m4.start = {x: 120, y: 100};
        pd.splitRun(m4);
        out.manual = [m4.cut, m4.method, document.querySelector('[name=spHow]:checked').value, $('spCutRow').hidden];
        pd.applyMode();
        const F4 = pd.S.layers.find(M => M.name === 'combo-front'), B4 = pd.S.layers.find(M => M.name === 'combo-back');
        const mk = () => F4.ops.find(o => o.type === 'mask').split;
        out.splitWand = [a(F4, 120, 100), a(B4, 120, 100), a(F4, 120, 150), a(B4, 120, 150), mk().method, mk().close];
        pd.select(F4); pd.setMode('split');
        const m5 = pd.S.mode;
        out.resumeWand = [m5.cut, m5.method];
        radio('cut');
        method('trace');
        out.cutTraceUi = [m5.cut, m5.method, $('spCutRow').hidden];
        pd.applyMode();
        out.cutTrace = [pd.S.layers.map(M => M.name).join(), [[120, 100], [120, 150], [120, 62], [40, 100]].map(([x, y]) => a(F4, x, y) > 128 ? 1 : 0).join(''),
                        mk().method, 'close' in mk()];
        // 舊資料沒有 method：挖除而且有 close 當魔術棒，其他當沿線
        delete mk().method;
        pd.select(F4); pd.setMode('split');
        out.oldTrace = pd.S.mode.method;
        pd.cancelMode();
        mk().close = 10;
        pd.select(F4); pd.setMode('split');
        out.oldWand = pd.S.mode.method;
        pd.cancelMode();
        pd.S.layers.filter(M => M.name.startsWith('combo')).forEach(M => pd.removeLayer(M));
        radio('split');
        pd.S.sp = JSON.parse(saved);
        return out;
    });
    t.check('亮度 < 24 抓不到紅線', cu.lumOnly);
    t.eq('色塊：移動滑鼠顯示游標底下的 RGBA', JSON.stringify(cu.hover), JSON.stringify(['(192,0,0,255)', false]));
    t.eq('色塊：透明的地方是空的、(0,0,0,0)', JSON.stringify(cu.hoverClear), JSON.stringify(['(0,0,0,0)', true]));
    t.eq('色塊：離開畫布清空', cu.leave, '—');
    t.eq('-／+：重新追線、按住只記一步', JSON.stringify(cu.step), JSON.stringify([22, 22, 2, '22']));
    t.eq('亮度 < 60 抓到紅線跟黑線', JSON.stringify(cu.lum60), JSON.stringify([null, {lum: 60}]));
    t.eq('存成挖除：帶魔術棒＋下、關掉右', JSON.stringify(cu.preset), JSON.stringify(['wand', true, false, false, 'wand']));
    t.eq('亮度依切割方法各存一份', JSON.stringify(cu.lumSep), JSON.stringify(['60', 60, '61', 61, {trace: 60, wand: 61}]));
    t.eq('挖除：切換重新淹水、顯示閉運算／往下射', JSON.stringify(cu.cutUi), JSON.stringify([true, false, null]));
    t.eq('存成前後片：帶沿線', cu.splitPreset, 'trace');
    t.eq('手動改魔術棒：存成不變、顯示閉運算那列', JSON.stringify(cu.manual), JSON.stringify([false, 'wand', 'split', false]));
    t.eq('前後片＋魔術棒：選到的那塊變後片、下線外面留在前片、split 記 method/close', JSON.stringify(cu.splitWand), JSON.stringify([0, 255, 255, 0, 'wand', 10]));
    t.eq('再進來帶回魔術棒', JSON.stringify(cu.resumeWand), JSON.stringify([false, 'wand']));
    t.eq('存成挖除後手動改沿線：存成不變、藏閉運算那列', JSON.stringify(cu.cutTraceUi), JSON.stringify([true, 'trace', true]));
    t.eq('挖除＋沿線：右下整塊挖空、刪後片、沿線不記魔術棒參數', JSON.stringify(cu.cutTrace), JSON.stringify(['combo,combo-front', '0011', 'trace', false]));
    t.eq('舊資料沒有 method：挖除沒 close 當沿線', cu.oldTrace, 'trace');
    t.eq('舊資料沒有 method：挖除有 close 當魔術棒', cu.oldWand, 'wand');
    t.eq('挖除：只有原圖（隱藏）＋前片、選前片', JSON.stringify(cu.layers), JSON.stringify(['visor,visor-front', false, true]));
    t.eq('挖除：挖到下線為止，上線、下線、左線、線外面都留著', cu.bits, '011111');
    t.eq('挖除：一組認得是挖除、沒有後片', JSON.stringify(cu.group), JSON.stringify([true, null, true]));
    t.eq('挖除：再進來帶回挖除、閉運算、往下射', JSON.stringify(cu.resume), JSON.stringify([true, 'cut', false, 10, 20]));
    t.eq('挖除：改往下射記一步', cu.overStep, 1);
    t.eq('挖除：不勾「下」就停在下線、記一步、X 留著', JSON.stringify(cu.downOff), JSON.stringify([140, 2, 50]));
    t.eq('挖除：勾回「下」再挖到底', cu.downOn, 180);
    t.eq('挖除：勾「右」、改右的 X 各記一步', JSON.stringify(cu.rightOn), JSON.stringify([true, 7, 5]));
    t.eq('挖除：往下 50px 碰到圖底的透明，挖到底', cu.overBits, '000111');
    t.eq('挖除→前後片：補回 -back', JSON.stringify(cu.toSplit), JSON.stringify(['visor-back,visor,visor-front', false]));
    t.eq('挖除→前後片：undo', cu.toSplitUndo, 'visor,visor-front');
    t.eq('挖除：下面沒有線就淹到圖底，外圈貼著格子邊', JSON.stringify(cu.noLine), JSON.stringify([null, '180,180 180,64 64,180 64,64']));

    // 挖除淹水：20×20，x≥18 透明；黑框 (2..15)，框內 (8,8) 孤島、(3..5,11) 連著左牆的半島；n＝每一步收了幾格（淹水、閉運算、往下射）
    const fl = await ev(async () => {
        const PX = await import(new URL('pixels.js', location.href).href);
        const c = document.createElement('canvas'); c.width = c.height = 20;
        const g = c.getContext('2d');
        g.fillStyle = '#808080'; g.fillRect(0, 0, 18, 20);
        g.fillStyle = '#000'; g.fillRect(2, 2, 14, 1); g.fillRect(2, 15, 14, 1); g.fillRect(2, 2, 1, 14); g.fillRect(15, 2, 1, 14);
        g.fillRect(8, 8, 1, 1); g.fillRect(3, 11, 3, 1);
        const o = (v) => ({x: 10, y: 5, c: {lum: 24}, ...v});
        const run = (v) => {const r = PX.splitFlood(c, o(v)); return r.err ?? [1, 2, 3, 4].map(k => r.R.filter(q => q === k).length);};
        const cut = (v) => PX.splitCut(c, o(v)).pts.map(p => `${p.x},${p.y}`).sort().join(' ');
        const out = {plain: run({}), close: run({close: 2}), d5: run({drop: 5}), d6: run({drop: 6}), line: run({x: 2, y: 5}),
                     r4: run({close: 2, right: 4}), r3: run({close: 2, right: 3}), dr: run({close: 2, drop: 6, right: 4}),
                     cutClose: cut({close: 2}), cutNotch: cut({}).split(' ').length};
        g.clearRect(0, 16, 20, 4);
        g.fillStyle = '#808080'; g.fillRect(0, 16, 18, 2);
        out.d3 = run({drop: 3});
        out.d4 = run({drop: 4});
        return out;
    });
    t.eq('淹水：停在線上，孤島、半島不淹', JSON.stringify(fl.plain), JSON.stringify([140, 0, 0, 0]));
    t.eq('淹水：閉運算補孤島跟半島、外框不動', JSON.stringify(fl.close), JSON.stringify([140, 4, 0, 0]));
    t.eq('淹水：往右 4px 才透明，right=4 收線＋2 格', fl.r4[3], 36);
    t.eq('淹水：往右 4px 才透明，right=3 不收', fl.r3[3], 0);
    t.eq('淹水：先下後右，往下收進來的列也往右射（右下角轉角收到）', JSON.stringify(fl.dr), JSON.stringify([140, 4, 60, 51]));
    t.eq('淹水：往下 5px 內沒透明，孤島、半島、下線都不收', fl.d5[2], 0);
    t.eq('淹水：往下 6px 碰到圖邊，中間 5 格都收', fl.d6[2], 60);
    t.eq('淹水：往下 4px 才透明，drop=3 不收', fl.d3[2], 0);
    t.eq('淹水：往下 4px 才透明，drop=4 收線＋2 格', fl.d4[2], 36);
    t.eq('淹水：起點在線上報錯', fl.line, '起點在輪廓線上，拖到線圍起來的區域裡');
    t.eq('挖除外圈：孤島不管、閉運算補掉半島＝框內矩形', fl.cutClose, '15,15 15,3 3,15 3,3');
    t.eq('挖除外圈：沒閉運算，半島留一道凹口', fl.cutNotch, 8);

    // 去綠：20×10 亮綠底；黑框 (4..15, 2..7) 圍住暗綠背心；左邊 x 0..2 是 3 格寬的綠邊（寬鬆綠、不是亮綠）；值＝各點 alpha
    const rg = await ev(async () => {
        const PX = await import(new URL('pixels.js', location.href).href);
        const c = document.createElement('canvas'); c.width = 20; c.height = 10;
        const g = c.getContext('2d', {willReadFrequently: true});
        g.fillStyle = '#00ff00'; g.fillRect(0, 0, 20, 10);
        g.fillStyle = '#000'; g.fillRect(4, 2, 12, 6);
        g.fillStyle = 'rgb(45,61,38)'; g.fillRect(5, 3, 10, 4);
        g.fillStyle = 'rgb(60,140,40)'; g.fillRect(0, 0, 3, 10);
        const G = {h1: 45, h2: 85, s1: 60, s2: 255, v1: 20, v2: 255, rgbThr: 40};
        const pts = [[8, 4], [4, 2], [18, 0], [0, 5], [2, 5]];
        const run = (op) => {const r = PX.removeGreen(c, op).getContext('2d'); return pts.map(([x, y]) => r.getImageData(x, y, 1, 1).data[3]);};
        return {grow3: run({...G, grow: 3, seedS: 150, seedV: 150}), grow1: run({...G, grow: 1, seedS: 150, seedV: 150}), legacy: run(G)};
    });
    t.eq('去綠：暗綠背心隔著描邊留著、亮綠挖掉、3 格綠邊清光', JSON.stringify(rg.grow3), JSON.stringify([255, 255, 0, 0, 0]));
    t.eq('去綠：grow=1 只清貼著亮綠那格綠邊', JSON.stringify(rg.grow1), JSON.stringify([255, 255, 0, 255, 0]));
    t.eq('去綠：舊步驟（沒有 grow）照舊整張寬鬆綠都挖', JSON.stringify(rg.legacy), JSON.stringify([0, 255, 0, 0, 0]));

    // 畫線標記＋刪頂點：同上的紅線／黑線圖，亮度 60、魔術棒不閉運算不射，從 (100,100) 淹到 x 64..179、y 64..139
    const mk = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const fire = (id, ev, set) => {const e = $(id); set(e); e.dispatchEvent(new Event(ev));};
        const c = document.createElement('canvas'); c.width = c.height = 200;
        const g = c.getContext('2d');
        g.fillStyle = '#a05030'; g.fillRect(20, 20, 160, 160);
        g.fillStyle = '#c00000'; g.fillRect(20, 60, 160, 4); g.fillRect(20, 140, 160, 4);
        g.fillStyle = '#000'; g.fillRect(60, 60, 4, 120);
        const saved = JSON.stringify(pd.S.sp);
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const L = pd.addLayer(await createImageBitmap(c), 'mk', null, null);
        pd.setMode('split');
        const m = pd.S.mode;
        const radio = (n, v) => {const r = document.querySelector(`[name=${n}][value=${v}]`); r.checked = true; r.dispatchEvent(new Event('change'));};
        radio('spHow', 'split'); radio('spMethod', 'wand');
        fire('sp-lum', 'input', e => {e.value = 60;}); fire('sp-lum', 'change', () => {});
        fire('sp-close', 'change', e => {e.value = 0;});
        fire('sp-down', 'change', e => {e.checked = false;});
        fire('sp-right', 'change', e => {e.checked = false;});
        m.start = {x: 100, y: 100};
        pd.splitRun(m);
        const box = () => {const xs = m.poly.pts.map(p => p.x), ys = m.poly.pts.map(p => p.y); return [Math.max(...xs), Math.max(...ys)];};
        out.base = box();

        const cv = $('cv'), rc = cv.getBoundingClientRect();
        const at = (x, y) => {const w = pd.toWorld(m.view, x, y), K = pd.S.view.zoom; return {clientX: rc.left + pd.S.view.px + w.x * K, clientY: rc.top + pd.S.view.py + w.y * K, pointerId: 1, button: 0, bubbles: true};};
        const pe = (type, x, y, extra = {}) => cv.dispatchEvent(new PointerEvent(type, {...at(x, y), ...extra}));
        const stroke = (a, b, extra = {}) => {pe('pointerdown', ...a, extra); pe('pointermove', ...b, {buttons: 1, ...extra}); pe('pointerup', ...b, extra);};
        const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true}));

        // B 開畫線；左鍵一筆直線 x=120..121 把區域切開，放開才重算、記一步
        key('b');
        fire('spSize', 'input', e => {e.value = 2;});
        const h0 = m.hist.length;
        stroke([121, 62], [121, 141]);
        out.on = [$('spPaint').checked, box(), m.hist.length - h0, m.mark[100 * 200 + 120], $('spMarkClear').disabled];
        // 開畫線時拖不到起點
        stroke([100.5, 100.5], [90.5, 90.5], {button: 2});
        out.noStart = [m.start.x, m.start.y];
        // 右鍵清掉那條線
        stroke([121, 62], [121, 141], {button: 2});
        out.erase = [box(), m.mark, m.hist.length - h0];
        // Shift＋左鍵在下面的紅線上開個口：當成不是線，淹到下面
        stroke([100, 139], [100, 145], {shiftKey: true});
        out.off = [box(), m.mark[141 * 200 + 100]];
        // 清除鈕一步清光、反灰
        $('spMarkClear').click();
        out.clear = [box(), m.mark, $('spMarkClear').disabled, m.hist.length - h0];
        pd.undo();
        out.clearUndo = [box(), m.mark?.[141 * 200 + 100]];

        // 確定：split 存 mark（行程編碼），再進來帶回標記
        pd.applyMode();
        const F = pd.S.layers.find(M => M.name === 'mk-front');
        const sm = F.ops.find(o => o.type === 'mask').split.mark;
        out.saved = [Array.isArray(sm.on), sm.off.length > 0, JSON.parse(JSON.stringify(sm)).off[1] > 0];
        pd.select(F); pd.setMode('split');
        const m2 = pd.S.mode;
        out.resume = [m2.mark?.[141 * 200 + 100], m2.mark?.length];
        pd.cancelMode();

        // 刪頂點：關畫線；Alt＋點頂點刪掉、最少 3 點；游標停在頂點上按 Delete 也刪
        pd.select(F); pd.setMode('split');
        key('b');
        const m3 = pd.S.mode;
        m3.poly = {pts: [{x: 70, y: 70}, {x: 170, y: 70}, {x: 175, y: 120}, {x: 120, y: 135}, {x: 70, y: 130}], closed: true};
        const at3 = (x, y) => {const w = pd.toWorld(m3.view, x, y), K = pd.S.view.zoom; return {clientX: rc.left + pd.S.view.px + w.x * K, clientY: rc.top + pd.S.view.py + w.y * K, pointerId: 1, button: 0, bubbles: true};};
        const n0 = m3.poly.pts.length, h3 = m3.hist.length, p0 = m3.poly.pts[0];
        cv.dispatchEvent(new PointerEvent('pointerdown', {...at3(p0.x, p0.y), altKey: true}));
        cv.dispatchEvent(new PointerEvent('pointerup', at3(p0.x, p0.y)));
        out.alt = [n0, m3.poly.pts.length, m3.hist.length - h3];
        const p1 = m3.poly.pts[1];
        cv.dispatchEvent(new PointerEvent('pointermove', at3(p1.x, p1.y)));
        out.hover = m3.poly.vert;
        key('Delete');
        out.del = [m3.poly.pts.length, m3.hist.length - h3];
        const p2 = m3.poly.pts[0];
        cv.dispatchEvent(new PointerEvent('pointermove', at3(p2.x, p2.y)));
        key('Backspace');
        out.min = [m3.poly.pts.length, $('status').textContent];
        pd.undo();
        out.undo = m3.poly.pts.length;
        pd.cancelMode();
        pd.S.layers.filter(M => M.name.startsWith('mk')).forEach(M => pd.removeLayer(M));
        pd.S.sp = JSON.parse(saved);
        return out;
    });
    t.eq('畫線：沒標記時淹到 x 180、y 140', JSON.stringify(mk.base), JSON.stringify([180, 140]));
    t.eq('畫線：B 開、一筆加線切開區域、放開記一步、清除鈕可按', JSON.stringify(mk.on), JSON.stringify([true, [120, 140], 1, 1, false]));
    t.eq('畫線：開著時拖不到起點', JSON.stringify(mk.noStart), JSON.stringify([100, 100]));
    t.eq('畫線：右鍵清掉標記、全清就變 null', JSON.stringify(mk.erase), JSON.stringify([[180, 140], null, 2]));
    t.eq('畫線：Shift 去線，紅線開口淹到下面', JSON.stringify(mk.off), JSON.stringify([[180, 180], 2]));
    t.eq('畫線：清除標記一步、反灰', JSON.stringify(mk.clear), JSON.stringify([[180, 140], null, true, 4]));
    t.eq('畫線：清除後 undo 帶回標記', JSON.stringify(mk.clearUndo), JSON.stringify([[180, 180], 2]));
    t.eq('畫線：split 存 mark 行程編碼', JSON.stringify(mk.saved), JSON.stringify([true, true, true]));
    t.eq('畫線：再進來帶回標記', JSON.stringify(mk.resume), JSON.stringify([2, 40000]));
    t.eq('刪點：Alt＋點頂點刪一點、記一步', JSON.stringify([mk.alt[1] === mk.alt[0] - 1, mk.alt[2]]), JSON.stringify([true, 1]));
    t.eq('刪點：游標停在頂點上會標示', mk.hover, 1);
    t.eq('刪點：Delete 刪游標下的頂點', JSON.stringify(mk.del), JSON.stringify([mk.alt[0] - 2, 2]));
    t.eq('刪點：最少留 3 點', JSON.stringify(mk.min), JSON.stringify([3, '多邊形最少要 3 點']));
    t.eq('刪點：undo 退回一點', mk.undo, mk.min[0] + 1);

    // 關閉＋參考人偶標記
    const dl = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const conf = window.confirm;
        const bmp = () => {const c = document.createElement('canvas'); c.width = c.height = 4; return createImageBitmap(c);};
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.cancelMode();
        const vis = () => pd.S.layers.map(L => `${L.name}${L.visible ? '+' : '-'}`).join();
        const L = {};
        for (const n of ['mh', 'mH', 'mb', 'fh', 'fb', 'x']) L[n] = pd.addLayer(await bmp(), n, null, null);
        out.noTag = [$('dollM').disabled, $('dollHead').disabled, $('dollHair').disabled];
        pd.setTag(L.mh, 'm-hair'); pd.setTag(L.mH, 'm-head'); pd.setTag(L.mb, 'm-body');
        pd.setTag(L.fh, 'f-hair'); pd.setTag(L.fb, 'm-body');
        out.unique = [L.mb.tag ?? null, L.fb.tag];
        pd.setTag(L.fb, 'f-body'); pd.setTag(L.mb, 'm-body');
        out.badge = document.querySelector('#layers .layer .tag')?.textContent;
        pd.setDoll({sex: 'f', hair: true});
        out.f = vis();
        pd.setDoll({sex: 'm'});
        out.m = vis();
        pd.setDoll({hair: false});
        out.noHair = vis();
        pd.setDoll({head: false});
        out.noHead = vis();
        $('dollHair').click();
        out.headOnly = vis();
        $('dollHair').click();
        out.btn = [$('dollM').classList.contains('on'), $('dollF').classList.contains('on'), $('dollHead').checked, $('dollHair').checked];
        pd.select(L.mb); pd.duplicateLayer();
        out.dupTag = pd.S.active.tag ?? null;
        pd.setTag(L.mH, null);
        out.untag = 'tag' in L.mH;
        const data = pd.projectData(pd.S.layers);
        out.data = [data.settings.doll, data.layers.map(d => d.tag ?? '').join()];
        pd.applySettings({doll: {sex: 'm', hair: false}});
        out.legacy = [pd.S.doll.head, pd.S.doll.hair];

        let asked = 0;
        window.confirm = () => (asked++, false);
        pd.closeAll();
        out.keep = [pd.S.layers.length > 0, asked];
        window.confirm = () => (asked++, true);
        pd.closeAll();
        out.closed = [pd.S.layers.length, pd.S.active, pd.hist.undos.length, asked, $('btnClose').disabled, $('projName').textContent];
        window.confirm = conf;
        return out;
    });
    t.eq('人偶：沒標記時頭、頭髮 disable（性別也切自動護具數字，不 disable）', JSON.stringify(dl.noTag), JSON.stringify([false, true, true]));
    t.eq('人偶：同部位只能一層，標新的拿掉舊的', JSON.stringify(dl.unique), JSON.stringify([null, 'm-body']));
    t.eq('人偶：圖層列顯示徽章（沒對到 part.json 標 ⚠）', dl.badge, '♀身⚠');
    t.eq('人偶：切女只顯示女的', dl.f, 'mh-,mH-,mb-,fh+,fb+,x+');
    t.eq('人偶：切男只顯示男的', dl.m, 'mh+,mH+,mb+,fh-,fb-,x+');
    t.eq('人偶：取消頭髮藏目前性別的髮', dl.noHair, 'mh-,mH+,mb+,fh-,fb-,x+');
    t.eq('人偶：取消頭藏目前性別的頭', dl.noHead, 'mh-,mH-,mb+,fh-,fb-,x+');
    t.eq('人偶：頭、頭髮各自獨立', dl.headOnly, 'mh+,mH-,mb+,fh-,fb-,x+');
    t.eq('人偶：按鈕狀態', JSON.stringify(dl.btn), JSON.stringify([true, false, false, false]));
    t.eq('人偶：複製不帶標記', dl.dupTag, null);
    t.check('人偶：取消標記', !dl.untag);
    t.eq('人偶：存進專案', JSON.stringify(dl.data), JSON.stringify([{sex: 'm', head: false, hair: false, hand: true}, 'm-hair,,m-body,,f-hair,f-body,']));
    t.eq('人偶：舊專案沒有 head＝勾', JSON.stringify(dl.legacy), JSON.stringify([true, false]));
    t.eq('關閉：有沒存的修改、按取消不關', JSON.stringify(dl.keep), JSON.stringify([true, 1]));
    t.eq('關閉：清空圖層與 undo', JSON.stringify(dl.closed), JSON.stringify([0, null, 0, 2, true, '（未命名）']));

    // 參考人偶照 part.json 同名條目同步：擺好鎖住、頭掛在參考身體的 neck、換算基準用參考身體、圖尺寸不同警告、part.json 改了跟著重擺
    const ds = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets');
        const json = await assets.getDirectoryHandle('json'), tex = await assets.getDirectoryHandle('textures');
        const put = async (dir, name, data) => {const w = await (await dir.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const frame = () => new Promise(r => requestAnimationFrame(r));
        const bmp = (w, h) => {const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').fillRect(0, 0, w, h); return c;};
        const parts = {'body-man': {kind: 'body', sprite: 'body-man', scale: 0.25, y: 30},
                       'body-alt': {kind: 'body', sprite: 'body-alt', scale: 0.5, y: 40, a: 0, neck: {x: 2, y: -30}},
                       'head-x': {kind: 'head', sprite: 'head-x', scale: 0.25, x: 1, y: -2},
                       'hat': {kind: 'cloth', sprite: 'hat', scale: 0.25, x: 0, y: 0}};
        await put(json, 'part.json', JSON.stringify(parts, null, 2));
        const pdir = await (await tex.getDirectoryHandle('roles', {create: true})).getDirectoryHandle('parts', {create: true});
        await put(pdir, 'body-alt.png', await new Promise(r => bmp(5, 8).toBlob(r)));
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.setDoll({sex: 'm', hair: true});
        const B = pd.addLayer(await createImageBitmap(bmp(4, 8)), 'body-alt', null, null);
        const Hd = pd.addLayer(await createImageBitmap(bmp(4, 4)), 'head-x', null, null);
        const N = pd.addLayer(await createImageBitmap(bmp(4, 4)), 'nobody', null, null);
        const X = pd.addLayer(await createImageBitmap(bmp(4, 4)), 'hat', null, null);
        await pd.setAssets(assets);
        pd.setTag(B, 'm-body'); pd.setTag(Hd, 'm-head'); pd.setTag(N, 'f-body');
        Object.assign(N, {x: 7, y: 8});
        pd.select(N);
        out.place = [[B.x, B.y, B.a, B.scale], [Hd.x, Hd.y], [N.x, N.y]];
        out.pinned = [pd.pinned(B), pd.pinned(Hd), pd.pinned(N), pd.pinned(X)];
        for (let i = 0; i < 30 && !pd.dollWarn(B); i++) await frame();
        pd.select(B);
        out.badge = [...document.querySelectorAll('#layers .layer .tag')].map(b => b.textContent).join();
        out.props = [$('pX').disabled, $('pS').disabled, $('pOp').disabled];
        $('btnPoseCopy').click();
        out.poseBtn = [$('btnPoseCopy').disabled, $('btnPosePaste').disabled];
        document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowLeft', bubbles: true}));
        pd.setMode('scale');
        out.locked = [B.x, pd.S.mode.type];
        pd.undo();
        out.undo = B.y;

        // 載入 pool：換算基準用參考身體（body-alt 的 rig y 40），不是 body-man
        pd.setPool(X, 'cloth');
        await pd.loadPool();
        out.load = X.y;
        pd.setPool(X, null);

        // 別的分頁改了 part.json：參考人偶重擺、其他零件不動、提示
        X.y = 0;
        await put(json, 'part.json', JSON.stringify({...parts, 'body-alt': {...parts['body-alt'], y: 20}}, null, 2));
        await pd.partsChanged();
        out.changed = [B.y, Hd.y, X.y, $('status').textContent.includes('part.json 改了')];
        return out;
    });
    t.eq('參考人偶：照條目擺（身體＝rig、頭掛 neck），對不到的照舊', JSON.stringify(ds.place), JSON.stringify([[0, 40, 0, 0.5], [3, 8], [7, 8]]));
    t.eq('參考人偶：只有對到條目的鎖住', JSON.stringify(ds.pinned), JSON.stringify([true, true, false, false]));
    t.eq('參考人偶：徽章 ⚠（圖跟遊戲 PNG 不一樣大／沒對到）', ds.badge, '♀身⚠,♂頭,♂身⚠');
    t.eq('參考人偶：屬性欄停用（不透明度除外）', JSON.stringify(ds.props), JSON.stringify([true, true, false]));
    t.eq('參考人偶：可複製擺放、不能貼上', JSON.stringify(ds.poseBtn), JSON.stringify([false, true]));
    t.eq('參考人偶：方向鍵不動、不能進縮放',JSON.stringify(ds.locked), JSON.stringify([0, 'move']));
    t.eq('參考人偶：undo 也拉回條目位置', ds.undo, 40);
    t.eq('參考人偶：載入 pool 照參考身體的 rig 換算', ds.load, 40);
    t.eq('參考人偶：part.json 改了跟著重擺、其他零件不動＋提示', JSON.stringify(ds.changed), JSON.stringify([20, -12, 0, true]));

    // 人偶手：男女共用、掛手腕支點、☐ 手、唯讀、照遊戲深度排
    const dh = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const root = await navigator.storage.getDirectory(), assets = await root.getDirectoryHandle('assets'), json = await assets.getDirectoryHandle('json');
        const put = async (name, data) => {const w = await (await json.getFileHandle(name, {create: true})).createWritable(); await w.write(data); await w.close();};
        const bmp = (draw) => {const c = document.createElement('canvas'); c.width = c.height = 200; draw?.(c.getContext('2d')); return createImageBitmap(c);};
        await put('part.json', JSON.stringify({
            'body-man': {kind: 'body', sprite: 'body-man', scale: 0.25, y: 30, wristF: {x: -10, y: -13}, wristB: {x: 10, y: -13}},
            'body-woman': {kind: 'body', sprite: 'body-woman', scale: 0.25, y: 32, wristF: {x: -11, y: -12.5}, wristB: {x: 11, y: -12.5}},
            handF: {kind: 'handF', sprite: 'handF-front', back: 'handF-back', scale: 0.25, x: 1, y: 2, f: {scale: 0.2, x: 0, y: 0}},
            handB: {kind: 'handB', sprite: 'handB-front', scale: 0.25, x: 0, y: 0},
        }));
        await put('role.json', '{}');
        const texd = await assets.getDirectoryHandle('textures'), pngd = await (await texd.getDirectoryHandle('roles', {create: true})).getDirectoryHandle('parts', {create: true});
        const png = document.createElement('canvas'); png.width = png.height = 50;
        const pw = await (await pngd.getFileHandle('handB-front.png', {create: true})).createWritable();
        await pw.write(await new Promise(r => png.toBlob(r))); await pw.close();
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        pd.setDoll({sex: 'm', head: true, hair: true, hand: true});
        await pd.setAssets(assets);
        const add = async (n, draw) => pd.addLayer(await bmp(draw), n, null, null);
        const W = await add('w'), B = await add('b'), Hd = await add('h'), HF = await add('handF'), HB = await add('handB');
        const names = () => pd.S.layers.map(L => L.name).join();
        pd.setTag(B, 'm-body'); pd.setTag(Hd, 'm-head');
        pd.setTag(HF, 'handF');
        pd.setTag(HB, 'handB');
        out.order = names();
        pd.undo();
        out.undo = [names(), HB.tag];
        pd.setTag(HB, 'handB');
        const pos = (L) => [L.x, L.y, L.scale];
        out.m = [pos(HF), pos(HB), pd.pinned(HF)];
        out.badge = [...document.querySelectorAll('#layers .layer .tag.hand')].map(b => b.textContent).join();
        pd.setDoll({sex: 'f'});
        out.f = [pos(HF), HF.visible, B.visible];
        pd.setDoll({sex: 'm'});
        $('dollHand').click();
        out.off = [HF.visible, HB.visible, Hd.visible];
        $('dollHand').click();
        out.on = [HF.visible, HB.visible];

        window.__warns = [];
        pd.setPool(HF, 'handF');
        await pd.commitPool([{L: HF, id: 'handF', on: true}], false);
        const msg = window.__warns.join();
        out.save = msg.includes('唯讀');
        HF.alt = {sex: 'f', scale: 9, x: 9, y: 9};
        pd.setDoll({sex: 'f'});
        pd.setDoll({sex: 'm'});
        out.alt = [HF.alt.sex, HF.alt.x];
        delete HF.alt;
        pd.setPool(HF, null);

        pd.setTag(HF, null);
        const paint = g => {g.fillStyle = '#a05030'; g.fillRect(20, 20, 160, 160); g.fillStyle = '#000'; g.fillRect(20, 78, 160, 4); g.fillRect(68, 80, 4, 100);};
        const G = await add('hx', paint);
        pd.setTag(G, 'handF');
        out.unmatched = [pd.pinned(G), pd.dollWarn(G).includes('整張')];
        pd.select(G);
        pd.setMode('split');
        pd.S.mode.start = {x: 100, y: 100};
        pd.splitRun(pd.S.mode);
        pd.applyMode();
        out.split = names();

        // 前後片一組一個標記：點前片標，記在原圖、對得到條目；砍原圖交給前片；舊專案貼在前片的搬回原圖
        pd.setTag(G, null);
        const O = await add('handF', paint);
        HF.name = 'old';
        pd.select(O);
        pd.setMode('split');
        pd.S.mode.start = {x: 100, y: 100};
        pd.splitRun(pd.S.mode);
        pd.applyMode();
        const F = pd.S.layers.find(L => L.name === 'handF-front'), K = pd.S.layers.find(L => L.name === 'handF-back');
        pd.setTag(F, 'handF');
        out.home = [O.tag, F.tag ?? null, pd.pinned(F), pd.pinned(K)];
        out.groupBadge = [...document.querySelectorAll('#layers .layer .tag.hand')].filter(b => b.textContent === '前手').length;
        pd.setDoll({hand: false});
        out.groupOff = [O.visible, F.visible, K.visible];
        pd.setDoll({hand: true});
        out.groupOn = [O.visible, F.visible, K.visible];
        pd.removeLayer(O);
        out.heir = [F.tag, F.poolId, pd.pinned(K)];
        pd.undo();
        out.heirUndo = [O.tag, F.tag ?? null, F.poolId ?? null];
        pd.setTag(K, null);
        out.untag = [O.tag ?? null, F.tag ?? null];
        F.tag = 'handF';
        pd.dollHomeFix(pd.S.layers);
        out.fix = [O.tag, F.tag ?? null];
        O.tag = undefined; delete O.tag;
        F.tag = 'handF';
        pd.S.layers = pd.S.layers.filter(L => L !== O);
        pd.dollHomeFix(pd.S.layers);
        out.fixNoO = [F.tag, F.poolId];

        // 取消 pool 時人偶標記還靠 poolId 對條目
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const Z = await add('zz');
        Z.poolId = 'handF';
        pd.setTag(Z, 'handF');
        pd.setPool(Z, 'handF');
        pd.setPool(Z, null);
        out.keepId = [Z.poolId, pd.pinned(Z), pd.dollWarn(Z)];
        pd.setPool(Z, 'handF');
        pd.setTag(Z, null);
        out.keepPool = Z.poolId;
        pd.setPool(Z, null);
        out.noPool = Z.poolId ?? null;
        Z.poolId = 'handF';
        pd.setTag(Z, 'handF');
        pd.setTag(Z, null);
        out.noTag = Z.poolId ?? null;

        // 自動調成遊戲 PNG 大小：拿掉標記保留大小、長寬比不同不調、前後片整組
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        const until = async (f) => {for (let i = 0; i < 40 && !f(); i++) await new Promise(r => requestAnimationFrame(r));};
        const A = await add('handB');
        pd.hist.undos.length = pd.hist.redos.length = 0;
        pd.hist.record(A);
        pd.setTag(A, 'handB');
        await until(() => A.canvas.width === 50);
        out.fit = [A.canvas.width, A.canvas.height, !!A.ops.at(-1)?.dollFit, pd.dollWarn(A)];
        pd.undo();
        pd.select(A);
        out.fitUndo = A.canvas.width;
        pd.setTag(A, null);
        pd.select(A);
        out.unfit = [A.canvas.width, A.ops.length];
        pd.S.layers = [];
        const wide = document.createElement('canvas'); wide.width = 200; wide.height = 100;
        const R = pd.addLayer(await createImageBitmap(wide), 'handB', null, null);
        pd.setTag(R, 'handB');
        await until(() => pd.dollWarn(R));
        out.ratio = [R.canvas.width, pd.dollWarn(R).includes('長寬比不同')];
        pd.S.layers = [];
        const SO = await add('handB', paint);
        pd.select(SO);
        pd.setMode('split');
        pd.S.mode.start = {x: 100, y: 100};
        pd.splitRun(pd.S.mode);
        pd.applyMode();
        const SF = pd.S.layers.find(L => L.name === 'handB-front'), SB = pd.S.layers.find(L => L.name === 'handB-back');
        pd.setTag(SF, 'handB');
        await until(() => SF.canvas.width === 50);
        out.fitSplit = [SO, SF, SB].map(M => M.canvas.width);
        pd.setTag(SF, null);
        pd.select(SO);
        out.unfitSplit = [SO, SF, SB].map(M => M.canvas.width);

        pd.setDoll({sex: 'm', head: true, hair: true, hand: true});
        pd.applySettings({doll: {sex: 'm', hair: true}});
        out.legacy = pd.S.doll.hand;
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        return out;
    });
    t.eq('人偶手：後手插身體下面、前手在最上面人偶上面、非人偶不動', dh.order, 'w,handB,b,h,handF');
    t.eq('人偶手：排序一筆 undo、標記留著', JSON.stringify(dh.undo), JSON.stringify(['w,b,h,handF,handB', 'handB']));
    t.eq('人偶手：掛各自手腕、鎖住', JSON.stringify(dh.m), JSON.stringify([[-9, 19, 0.25], [10, 17, 0.25], true]));
    t.eq('人偶手：徽章', dh.badge, '前手,後手');
    t.eq('人偶手：切女套 f＋女身體支點、手不藏', JSON.stringify(dh.f), JSON.stringify([[-11, 19.5, 0.2], true, false]));
    t.eq('人偶手：☐ 手 一次藏兩隻、不影響頭', JSON.stringify(dh.off), JSON.stringify([false, false, true]));
    t.eq('人偶手：☐ 手 打開', JSON.stringify(dh.on), JSON.stringify([true, true]));
    t.check('人偶手：鎖住的不能存 pool', dh.save);
    t.eq('人偶手：鎖住時切男女不動 alt', JSON.stringify(dh.alt), JSON.stringify(['f', 9]));
    t.eq('人偶手：對不到條目沒鎖、提示用整張', JSON.stringify(dh.unmatched), JSON.stringify([false, true]));
    t.eq('人偶手：拆前後片照遊戲深度（後片在頭上、前片在上面）', dh.split, 'w,handB,b,h,hx-back,hx-front,hx,handF');
    t.eq('人偶前後片：點前片標，記在原圖、整組鎖', JSON.stringify(dh.home), JSON.stringify(['handF', null, true, true]));
    t.eq('人偶前後片：徽章掛前後片、原圖不掛', dh.groupBadge, 2);
    t.eq('人偶前後片：☐ 手 整組藏', JSON.stringify(dh.groupOff), JSON.stringify([false, false, false]));
    t.eq('人偶前後片：打開顯示前後片、原圖藏著', JSON.stringify(dh.groupOn), JSON.stringify([false, true, true]));
    t.eq('人偶前後片：砍原圖標記交給前片、id 留原名、還鎖著', JSON.stringify(dh.heir), JSON.stringify(['handF', 'handF', true]));
    t.eq('人偶前後片：undo 標記回原圖', JSON.stringify(dh.heirUndo), JSON.stringify(['handF', null, null]));
    t.eq('人偶前後片：點後片取消整組', JSON.stringify(dh.untag), JSON.stringify([null, null]));
    t.eq('人偶前後片：舊專案貼在前片的搬回原圖', JSON.stringify(dh.fix), JSON.stringify(['handF', null]));
    t.eq('人偶前後片：舊專案沒原圖留前片、id 去後綴', JSON.stringify(dh.fixNoO), JSON.stringify(['handF', 'handF']));
    t.eq('人偶標記：取消 pool 留 poolId、還鎖著、沒 ⚠', JSON.stringify(dh.keepId), JSON.stringify(['handF', true, '']));
    t.eq('人偶標記：拿掉標記、pool 還在就留 id', dh.keepPool, 'handF');
    t.eq('人偶標記：沒標記取消 pool 清 id', dh.noPool, null);
    t.eq('人偶標記：沒 pool 拿掉標記清 id', dh.noTag, null);
    t.eq('人偶調%：對到條目自動調成遊戲 PNG 大小、⚠ 消失', JSON.stringify(dh.fit), JSON.stringify([50, 50, true, '']));
    t.eq('人偶調%：undo 退不掉（仍照遊戲大小）', dh.fitUndo, 50);
    t.eq('人偶調%：拿掉標記保留調好的大小', JSON.stringify(dh.unfit), JSON.stringify([50, 1]));
    t.eq('人偶調%：長寬比不同不調、⚠ 寫原因', JSON.stringify(dh.ratio), JSON.stringify([200, true]));
    t.eq('人偶調%：前後片整組調', JSON.stringify(dh.fitSplit), JSON.stringify([50, 50, 50]));
    t.eq('人偶調%：前後片拿掉標記整組保留大小', JSON.stringify(dh.unfitSplit), JSON.stringify([50, 50, 50]));
    t.check('人偶手：舊專案沒有 hand＝勾', dh.legacy);

    // 移除綠色：半透明綠霧也算種子、不透明暗綠跟暗描邊留著、舊步驟不變；參數按確定才存、可還原
    const rgn = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const PX = await import(new URL('pixels.js', location.href).href);
        const c = document.createElement('canvas');
        c.width = 40; c.height = 4;
        const g = c.getContext('2d'), im = g.createImageData(40, 4);
        const band = (x0, x1, px) => {for (let y = 0; y < 4; y++) for (let x = x0; x < x1; x++) im.data.set(px, (y * 40 + x) * 4);};
        band(0, 4, [0, 255, 0, 255]);
        band(20, 24, [4, 131, 0, 97]);
        band(28, 32, [4, 131, 0, 255]);
        band(36, 40, [3, 11, 2, 230]);
        g.putImageData(im, 0, 0);
        const alphas = (cv) => [2, 22, 30, 38].map(x => PX.alphaAt(cv, x, 1));
        const def = pd.ST.DEF.green, {semiA, semiV, ...old} = def;

        out.rule = alphas(PX.removeGreen(c, def));
        out.old = alphas(PX.removeGreen(c, old));

        const L = pd.addLayer(await createImageBitmap(c), 'rg', null, null);
        pd.select(L);
        const type = (id, v) => {$(id).value = v; $(id).dispatchEvent(new Event('input'));};
        pd.setMode('removeGreen');
        out.shown = [$('rgSemiA').value, $('rgSemiV').value, $('rgSeedS').value, $('rgGrow').value];
        type('rgRgbThr', 0);
        out.zero = pd.S.mode.rgbThr;
        type('rgRgbThr', 40);
        type('rgSemiA', 0);
        out.preview = [alphas(pd.S.mode.preview), $('rgSemiA').value];
        pd.cancelMode();
        out.cancel = pd.ST.get('green').semiA;

        pd.setMode('removeGreen');
        type('rgSemiA', 200);
        pd.applyMode();
        out.apply = [pd.ST.get('green').semiA, L.ops.at(-1).semiA, alphas(L.canvas)];
        pd.undo();

        pd.setMode('removeGreen');
        out.again = $('rgSemiA').value;
        $('rgReset').click();
        out.reset = [pd.S.mode.semiA, $('rgSemiA').value, pd.ST.get('green').semiA, alphas(pd.S.mode.preview)];
        pd.cancelMode();

        pd.setMode('auto');
        out.auto = pd.S.mode.T?.ops.find(o => o.type === 'removeGreen')?.semiA;
        pd.cancelMode();
        pd.ST.set('green', def);
        return out;
    });
    t.eq('移除綠色：亮綠、半透明綠霧挖掉，不透明暗綠、暗描邊留著', JSON.stringify(rgn.rule), JSON.stringify([0, 0, 255, 230]));
    t.eq('移除綠色：舊步驟沒有 semiA，綠霧照舊留著', JSON.stringify(rgn.old), JSON.stringify([0, 97, 255, 230]));
    t.eq('移除綠色：面板顯示共用參數', JSON.stringify(rgn.shown), JSON.stringify(['254', '100', '150', '3']));
    t.eq('移除綠色：填 0 就是 0，不會變回預設', rgn.zero, 0);
    t.eq('移除綠色：改數字預覽跟著變、輸入框不被蓋回', JSON.stringify(rgn.preview), JSON.stringify([[0, 97, 255, 230], '0']));
    t.eq('移除綠色：取消不存', rgn.cancel, 254);
    t.eq('移除綠色：確定才存、步驟記參數', JSON.stringify(rgn.apply), JSON.stringify([200, 200, [0, 0, 255, 230]]));
    t.eq('移除綠色：下次進模式沿用', rgn.again, '200');
    t.eq('移除綠色：還原預設只填欄位＋預覽，共用參數要按確定才改', JSON.stringify(rgn.reset), JSON.stringify([254, '254', 200, [0, 0, 255, 230]]));
    t.eq('移除綠色：自動拆圖讀共用參數', rgn.auto, 200);

    // 分離：沒連在一起的塊各拆成一層、裁到剛好
    const sep = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const def = pd.ST.get('sep');
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        window.__warns = [];
        const c = document.createElement('canvas'); c.width = 100; c.height = 60;
        const g = c.getContext('2d');
        g.fillRect(60, 5, 10, 10);
        g.fillRect(5, 8, 10, 10);
        g.fillRect(30, 40, 20, 15);
        g.fillRect(52, 40, 10, 10);
        g.fillRect(95, 55, 1, 1);
        g.fillRect(90, 5, 2, 2);
        const L = pd.addLayer(await createImageBitmap(c), 's', null, null);
        Object.assign(L, {x: 3, y: 7, a: 30, scale: 0.5});
        $('trimT').value = 16;
        pd.ST.set('sep', {min: 10, gap: 0});

        pd.setMode('sep');
        const m = pd.S.mode;
        out.gap0 = [m.type, m.kept.map(b => b.x).join(), m.dropped.length, $('sepInfo').textContent];
        $('sepGap').value = 1; $('sepGap').dispatchEvent(new Event('input'));
        out.gap1 = pd.S.mode.kept.length;
        $('sepGap').value = 2; $('sepGap').dispatchEvent(new Event('input'));
        out.gap2 = [pd.S.mode.kept.length, pd.ST.get('sep').gap];
        const boxes = pd.S.mode.kept.map(b => ({...b}));
        pd.applyMode();

        const i = pd.S.layers.indexOf(L), made = pd.S.layers.slice(i + 1);
        out.names = pd.S.layers.map(M => M.name).join();
        out.state = [pd.S.mode.type, pd.S.active?.name, L.visible, made.every(M => M.visible)];
        out.sizes = ['s-1', 's-2', 's-3'].map(n => {const M = pd.S.layers.find(M => M.name === n); return `${M.canvas.width}x${M.canvas.height}`;}).join();
        out.keep = ['s-1', 's-2', 's-3'].every((n, k) => {
            const M = pd.S.layers.find(M => M.name === n), b = boxes[k], p = pd.toWorld(M, 0, 0), q = pd.toWorld(L, b.x, b.y);
            return Math.hypot(p.x - q.x, p.y - q.y) < 1e-9 && M.scale === 0.5 && M.a === 30;
        });
        const pix = (cv) => [...cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data].join();
        out.replay = made.every(M => pix(pd.PX.replay(M.src, JSON.parse(JSON.stringify(M.ops)))) === pix(M.canvas));
        out.ops = made[0].ops.map(o => o.type).join();
        const s3 = pd.S.layers.find(M => M.name === 's-3'), a3 = (x, y) => s3.canvas.getContext('2d').getImageData(x, y, 1, 1).data[3];
        out.merged = [a3(0, 0), a3(20, 0), a3(21, 0), a3(22, 0)];

        pd.undo();
        out.undo = [pd.S.layers.length, L.visible, pd.S.active === L];
        pd.redo();
        out.redo = [pd.S.layers.length, L.visible];
        pd.undo();

        pd.ST.set('sep', {min: 400, gap: 2});
        pd.select(L);
        pd.setMode('sep');
        out.one = [pd.S.mode.kept.length, $('modeSep').querySelector('.ok').disabled, $('sepInfo').textContent];
        pd.applyMode();
        out.oneStay = [pd.S.mode.type, pd.S.layers.length];
        pd.cancelMode();

        L.auto = {key: 'weapon', gid: 999};
        pd.setMode('sep');
        out.auto = [pd.S.mode.type, window.__warns.length];
        delete L.auto;
        L.visible = false;
        pd.setMode('sep');
        out.hidden = [pd.S.mode.type, window.__warns.length];
        L.visible = true;
        pd.ST.set('sep', def);
        return out;
    });
    t.eq('分離：照位置編號、碎屑丟掉', JSON.stringify(sep.gap0), JSON.stringify(['sep', '5,60,30,52', 2, '4 塊，丟掉 2 塊碎屑']));
    t.eq('分離：縫隙 2 px，間隔 1 不併', sep.gap1, 4);
    t.eq('分離：間隔 2 併成一塊、寫進設定', JSON.stringify(sep.gap2), JSON.stringify([3, 2]));
    t.eq('分離：原圖層上面依序 -3 -2 -1', sep.names, 's,s-3,s-2,s-1');
    t.eq('分離：離開模式、選 -1、原圖隱藏、新層顯示', JSON.stringify(sep.state), JSON.stringify(['move', 's-1', false, true]));
    t.eq('分離：每層裁到剛好', sep.sizes, '10x10,10x10,32x15');
    t.check('分離：位置不跳、沿用 scale／角度', sep.keep);
    t.check('分離：步驟 JSON 來回重播結果相同', sep.replay);
    t.eq('分離：步驟＝原步驟＋blobs＋xform', sep.ops, 'blobs,xform');
    t.eq('分離：併起來的縫隙留透明', JSON.stringify(sep.merged), JSON.stringify([255, 0, 0, 255]));
    t.eq('分離：一筆 undo', JSON.stringify(sep.undo), JSON.stringify([1, true, true]));
    t.eq('分離：redo', JSON.stringify(sep.redo), JSON.stringify([4, false]));
    t.eq('分離：只剩一塊不能確定', JSON.stringify(sep.one), JSON.stringify([1, true, '只有一塊，用「裁到剛好」就好，丟掉 4 塊碎屑']));
    t.eq('分離：只剩一塊按 Enter 不建圖層', JSON.stringify(sep.oneStay), JSON.stringify(['sep', 1]));
    t.eq('分離：擋下自動零件', JSON.stringify(sep.auto), JSON.stringify(['move', 1]));
    t.eq('分離：擋下隱藏的圖層', JSON.stringify(sep.hidden), JSON.stringify(['move', 2]));

    // 分離預覽：雙擊綠框改名、名字照種子點跟著塊走
    const sepn = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const def = pd.ST.get('sep');
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        window.__warns = [];
        const img = async (draw) => {const c = document.createElement('canvas'); c.width = 100; c.height = 60; draw(c.getContext('2d')); return createImageBitmap(c);};
        const L = pd.addLayer(await img(g => {
            g.fillRect(60, 5, 10, 10);
            g.fillRect(5, 8, 10, 10);
            g.fillRect(30, 40, 20, 15);
            g.fillRect(52, 40, 10, 10);
        }), 's', null, null);
        Object.assign(L, {x: 3, y: 7, a: 30, scale: 0.5});
        $('trimT').value = 16;
        pd.ST.set('sep', {min: 10, gap: 1});
        pd.setMode('sep');
        const cv = $('cv');
        const dbl = (x, y) => {
            const w = pd.toWorld(pd.S.mode.layer, x, y), r = cv.getBoundingClientRect(), K = pd.S.view.zoom;
            cv.dispatchEvent(new MouseEvent('dblclick', {bubbles: true, clientX: r.left + pd.S.view.px + w.x * K, clientY: r.top + pd.S.view.py + w.y * K}));
            return $('sepName');
        };
        const type = (x, y, v, key = 'Enter') => {
            const inp = dbl(x, y);
            if (!inp) return null;
            const was = inp.value;
            inp.value = v;
            inp.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true}));
            return was;
        };
        const names = () => pd.S.mode.kept.map(b => b.name ?? '').join();
        out.first = [type(35, 45, '腳'), !!$('sepName')];
        type(55, 45, '鞋');
        type(65, 10, '頭');
        out.named = names();
        type(10, 12, '頭');
        type(10, 12, 's');
        out.dup = [names(), window.__warns.length];
        type(10, 12, 'x', 'Escape');
        out.esc = names();
        $('sepGap').value = 2; $('sepGap').dispatchEvent(new Event('input'));
        out.merge = names();
        $('sepGap').value = 1; $('sepGap').dispatchEvent(new Event('input'));
        out.split = names();
        type(65, 10, '  ');
        out.clear = names();
        out.miss = !!dbl(80, 30);
        type(65, 10, '盔');
        pd.applyMode();
        out.made = pd.S.layers.map(M => M.name).join();
        pd.undo();

        const L2 = pd.addLayer(await img(g => {
            g.fillRect(0, 0, 40, 5);
            g.fillRect(0, 0, 5, 40);
            g.fillRect(20, 20, 5, 5);
        }), 'k', null, null);
        pd.select(L2);
        pd.setMode('sep');
        out.small = type(22, 22, '方');
        out.smallNames = names();
        pd.cancelMode();
        pd.ST.set('sep', def);
        return out;
    });
    t.eq('分離改名：雙擊綠框帶目前名字、Enter 套用收起', JSON.stringify(sepn.first), JSON.stringify(['s-3', false]));
    t.eq('分離改名：改三塊', sepn.named, ',頭,腳,鞋');
    t.eq('分離改名：跟別塊／已有圖層撞名擋下', JSON.stringify(sepn.dup), JSON.stringify([',頭,腳,鞋', 2]));
    t.eq('分離改名：Esc 不改', sepn.esc, ',頭,腳,鞋');
    t.eq('分離改名：併塊用前面那塊的名字', sepn.merge, ',頭,腳');
    t.eq('分離改名：拆塊前面那塊沿用', sepn.split, ',頭,腳,');
    t.eq('分離改名：清空回到編號', sepn.clear, ',,腳,');
    t.check('分離改名：雙擊框外不出文字框', !sepn.miss);
    t.eq('分離改名：確定照名字建圖層', sepn.made, 's,s-4,腳,盔,s-1');
    t.eq('分離改名：框重疊選面積最小的', JSON.stringify([sepn.small, sepn.smallNames]), JSON.stringify(['k-2', ',方']));

    // 分離名稱表：底邊分列、水平中心分欄（小芽貼格子底、上緣比同列置中的低也算同一列）
    const sepg = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        const G = await import('/tools/paperdoll/sepgrid.js');
        const def = pd.ST.get('sep');
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        window.__warns = [];
        const c = document.createElement('canvas');
        c.width = 100; c.height = 60;
        const g = c.getContext('2d');
        for (const [x, y, w, h] of [[5, 4, 10, 20], [40, 18, 6, 6], [70, 10, 10, 14], [5, 34, 10, 20], [40, 48, 6, 6], [70, 40, 4, 14], [78, 40, 4, 14]]) g.fillRect(x, y, w, h);
        pd.addLayer(await createImageBitmap(c), 'g', null, null);
        $('trimT').value = 16;
        pd.ST.set('sep', {min: 10, gap: 0});
        const typeTable = (v) => {$('sepTable').value = v; $('sepTable').dispatchEvent(new Event('input'));};
        const names = () => pd.S.mode.kept.map(b => `${b.x},${b.y}:${b.name ?? b.grid ?? ''}`).sort().join(' ');
        pd.setMode('sep');
        typeTable('a-0, a-1, a-2\nb-0, b-1, b-2');
        out.grid = names();
        out.info = $('sepGridInfo').textContent;
        typeTable('a-0, , a-2\nb-0, -, b-2\n');
        out.skip = names();
        const enter = new KeyboardEvent('keydown', {key: 'Enter', bubbles: true});
        $('sepTable').dispatchEvent(enter);
        out.stay = pd.S.mode.type;
        pd.cancelMode();
        pd.select(pd.S.layers[0]);
        pd.setMode('sep');
        out.kept = $('sepTable').value;
        out.again = names();
        const b = pd.S.mode.kept.find(b => b.grid === 'a-0');
        b.name = '手動';
        typeTable('a-0, a-1, a-2\nb-0, b-1, b-2');
        out.manual = [b.name, b.grid];
        $('sepTableClear').click();
        out.clear = [$('sepTable').value, names(), $('sepGridInfo').textContent];
        typeTable('a-0, a-1, a-2\nb-0, b-1, b-2');
        delete b.name;
        pd.applyMode();
        out.made = pd.S.layers.map(M => M.name).sort().join();
        pd.undo();
        $('sepTableClear').click();
        pd.ST.set('sep', def);

        const blk = (x, y, w, h) => ({x, y, x1: x + w - 1, y1: y + h - 1});
        const bs = [blk(0, 0, 10, 10), blk(20, 5, 5, 5), blk(0, 20, 10, 10)];
        const r = G.gridNames(bs, G.parseTable('p, q\nr, s'));
        out.empty = [[...r.names.values()].join(), r.empty.join(), r.multi.join()];
        out.parse = JSON.stringify(G.parseTable('\n a ,-\tb\n\nc，d,,\n\n'));
        return out;
    });
    t.eq('分離名稱表：照格子給名字、一格多塊留編號', sepg.grid, '40,18:a-1 40,48:b-1 5,34:b-0 5,4:a-0 70,10:a-2 70,40: 78,40:');
    t.eq('分離名稱表：列出不只一塊的格子', sepg.info, '套上 5 塊；不只一塊 1 格：b-2');
    t.eq('分離名稱表：留空／- 跳過', sepg.skip, '40,18: 40,48: 5,34:b-0 5,4:a-0 70,10:a-2 70,40: 78,40:');
    t.eq('分離名稱表：框裡按 Enter 不確定', sepg.stay, 'sep');
    t.eq('分離名稱表：離開再進還在', JSON.stringify([sepg.kept, sepg.again]), JSON.stringify(['a-0, , a-2\nb-0, -, b-2\n', sepg.skip]));
    t.eq('分離名稱表：雙擊改的名字優先', JSON.stringify(sepg.manual), JSON.stringify(['手動', 'a-0']));
    t.eq('分離名稱表：清除', JSON.stringify(sepg.clear), JSON.stringify(['', '40,18: 40,48: 5,34: 5,4:手動 70,10: 70,40: 78,40:', '']));
    t.eq('分離名稱表：確定照名字建圖層', sepg.made, 'a-0,a-1,a-2,b-0,b-1,g,g-5,g-6');
    t.eq('分離名稱表：沒有塊的格子', JSON.stringify(sepg.empty), JSON.stringify(['p,q,r', 's', '']));
    t.eq('分離名稱表：解析（- 跟空白＝不要、尾巴空的去掉、全形逗號）', sepg.parse, JSON.stringify([['a', '', 'b'], [], ['c', 'd']]));

    // 多選：Shift 範圍、Ctrl 加選；屬性絕對值、方向鍵整批、縮放 %／寬 絕對值、跳過不能縮的
    const ms = await ev(async () => {
        const pd = window.__pd, out = {}, $ = (id) => document.getElementById(id);
        pd.cancelMode();
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        window.__warns = [];
        const img = (n) => {const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').fillRect(0, 0, n, n); return createImageBitmap(c);};
        const A = pd.addLayer(await img(64), 'A', null, null), B = pd.addLayer(await img(32), 'B', null, null), C = pd.addLayer(await img(16), 'C', null, null);
        [A, B, C].forEach((M, i) => Object.assign(M, {x: i * 10, y: 0, scale: 1}));
        const names = () => pd.selected().map(M => M.name).join();
        const click = (L, o = {}) => pd.selectClick({shiftKey: false, ctrlKey: false, ...o}, L);
        click(A);
        click(C, {shiftKey: true});
        out.range = [names(), pd.S.active.name, document.querySelectorAll('#layers .layer.msel').length];
        click(B, {ctrlKey: true});
        out.ctrlOff = names();
        click(B, {ctrlKey: true});
        out.ctrlOn = [names(), pd.S.active.name];
        out.mixed = [$('pX').value, $('pX').placeholder, $('pS').value];

        pd.hist.undos.length = pd.hist.redos.length = 0;
        $('pX').value = 5; $('pX').dispatchEvent(new Event('change'));
        out.propX = [A.x, B.x, C.x, $('pX').value, pd.hist.undos.length];
        pd.undo();
        out.propUndo = [A.x, B.x, C.x];
        click(A); click(C, {shiftKey: true});

        const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true}));
        const step = pd.ST.step('xy');
        key('ArrowDown');
        out.arrow = [A.y, B.y, C.y].map(v => v / step);
        B.locked = true;
        key('ArrowDown');
        out.arrowLock = [[A.y, B.y, C.y].map(v => v / step), $('status').textContent];
        B.locked = false;

        pd.hist.undos.length = 0;
        pd.setMode('scale');
        out.scaleItems = pd.S.mode.items.length;
        $('scPct').value = 50; $('scPct').dispatchEvent(new Event('input'));
        pd.applyMode();
        out.pct = [A, B, C].map(M => M.canvas.width).join();
        pd.setMode('scale');
        out.pctShown = [$('scPct').value, $('scW').value, $('scW').placeholder];
        $('scW').value = 20; $('scW').dispatchEvent(new Event('input'));
        pd.applyMode();
        out.w = [A, B, C].map(M => `${M.canvas.width}x${M.canvas.height}`).join();
        out.steps = pd.hist.undos.length;
        pd.undo();
        out.wUndo = [A, B, C].map(M => M.canvas.width).join();
        click(A); click(C, {shiftKey: true});

        B.locked = true;
        const warns = window.__warns.length;
        pd.setMode('scale');
        out.skip = [pd.S.mode.items.map(it => it.layer.name).join(), window.__warns.length - warns, pd.S.mode.layer.name];
        pd.S.mode.sx = pd.S.mode.sy = 2;
        Object.assign(pd.S.mode.items[1], {sx: 2, sy: 2});
        pd.cancelMode();
        out.cancel = [A, C].map(M => M.canvas.width).join();
        A.locked = C.locked = true;
        pd.setMode('scale');
        out.allBlocked = pd.S.mode.type;
        [A, B, C].forEach(M => {M.locked = false;});

        click(A);
        out.single = [names(), document.querySelectorAll('#layers .layer.msel').length];

        // 畫布 Ctrl＋點：切換選取、不拖；只有移動／存讀模式
        [A, B, C].forEach((M, i) => Object.assign(M, {x: i * 100, y: 0, ox: 0.5, oy: 0.5}));
        const cv = $('cv');
        cv.setPointerCapture = () => {};
        const tap = (M, o = {}) => {
            const r = cv.getBoundingClientRect(), {px, py, zoom} = pd.S.view;
            const e = {clientX: r.left + px + M.x * zoom, clientY: r.top + py + M.y * zoom, button: 0, pointerId: 1, bubbles: true, ...o};
            cv.dispatchEvent(new PointerEvent('pointerdown', e));
            cv.dispatchEvent(new PointerEvent('pointerup', e));
        };
        pd.S.view = {zoom: 1, px: 50, py: 50};
        click(A);
        tap(C, {ctrlKey: true});
        out.cvAdd = [names(), pd.S.active.name];
        pd.hist.undos.length = 0;
        tap(B, {ctrlKey: true});
        tap(C, {ctrlKey: true});
        out.cvOff = [names(), pd.S.active.name, A.x, pd.hist.undos.length];
        tap(B, {ctrlKey: true});
        tap(A, {ctrlKey: true});
        out.cvLast = names();
        pd.setMode('sl');
        tap(B, {ctrlKey: true});
        out.cvSl = [names(), pd.S.mode.type];
        pd.cancelMode();
        tap(C);
        out.cvPlain = names();

        // 空白處拖曳＝框選：碰到不透明像素就算、Ctrl＝加選、點一下／Esc／框到 0 層不動
        const at = (x, y, o = {}) => {const r = cv.getBoundingClientRect(); return {clientX: r.left + 50 + x, clientY: r.top + 50 + y, button: 0, pointerId: 1, bubbles: true, buttons: 1, ...o};};
        const band = (a, b, o = {}, esc = false) => {
            cv.dispatchEvent(new PointerEvent('pointerdown', at(...a, o)));
            cv.dispatchEvent(new PointerEvent('pointermove', at(...b, o)));
            if (esc) key('Escape');
            cv.dispatchEvent(new PointerEvent('pointerup', at(...b, o)));
        };
        const dc = document.createElement('canvas'); dc.width = dc.height = 40; dc.getContext('2d').fillRect(18, 18, 4, 4);
        const D = pd.addLayer(await createImageBitmap(dc), 'D', null, null);
        Object.assign(D, {x: 300, y: 0, scale: 1, ox: 0.5, oy: 0.5});
        click(C);
        pd.hist.undos.length = 0;
        band([-50, -50], [95, 0]);
        out.band = [names(), pd.S.active.name, A.x, B.x, pd.hist.undos.length];
        band([-50, -50], [-49, -49], {ctrlKey: true});
        out.bandTapCtrl = names();
        band([-50, -50], [-49, -49]);
        out.bandTap = [names(), pd.S.active];
        band([-50, -50], [95, 0]);
        band([150, -50], [180, -40]);
        out.bandNone = names();
        band([250, -50], [290, 0]);
        out.bandClear = names();
        band([150, -50], [300, 0]);
        out.bandPixel = names();
        click(A);
        band([150, -50], [210, 0], {ctrlKey: true});
        out.bandAdd = [names(), pd.S.active.name];
        C.visible = false;
        click(A);
        band([150, -50], [210, 0]);
        out.bandHidden = names();
        C.visible = true;
        band([150, -50], [210, 0], {}, true);
        out.bandEsc = names();
        pd.setMode('sl');
        band([-50, -50], [95, 0]);
        out.bandSl = [names(), pd.S.mode.type];
        pd.cancelMode();

        // 圖層清單空白處點一下＝什麼都不選
        click(A);
        $('layers').dispatchEvent(new MouseEvent('click', {bubbles: true}));
        out.listTap = [names(), pd.S.active];

        // Delete：刪選取的、跳過鎖定、一步 undo 整批救回、刪到目前那層＝什麼都不選
        const order = () => pd.S.layers.map(M => M.name).join();
        const before = order();
        click(A); click(C, {shiftKey: true});
        B.locked = true;
        pd.hist.undos.length = 0;
        key('Delete');
        out.del = [order(), names(), pd.S.active, pd.hist.undos.length, $('status').textContent];
        pd.undo();
        out.delUndo = [order(), pd.S.active?.name];
        pd.redo();
        out.delRedo = order();
        pd.undo();
        click(B);
        key('Delete');
        out.delAllLocked = [order(), $('status').textContent];
        B.locked = false;
        key('Backspace');
        out.backspace = order();
        // ✕ 不看鎖定、不確認；刪的不是目前那層＝選取不動、只從多選拿掉
        click(A); click(C, {shiftKey: true});
        B.locked = true;
        const row = [...document.querySelectorAll('#layers .layer')].find(r => r.querySelector('.name').textContent.startsWith('B '));
        [...row.querySelectorAll('.ico')].at(-1).click();
        out.x = [order(), names(), pd.S.active.name];
        pd.undo();
        out.xUndo = [order(), B.locked];
        B.locked = false;
        // 變形模式有框時 Delete 刪框、不刪圖層
        click(A);
        pd.setMode('warp');
        pd.warpAddFrame(pd.S.mode, {x: 0, y: 0, w: A.canvas.width, h: A.canvas.height});
        const frames = pd.S.mode.frames.length;
        key('Delete');
        out.warp = [order(), frames, pd.S.mode.frames.length];
        pd.cancelMode();
        out.before = before;
        Object.assign(pd.S, {layers: [], active: null, projSig: null});
        return out;
    });
    t.eq('多選：Shift 範圍選、最後點的是主要、其他標 msel', JSON.stringify(ms.range), JSON.stringify(['A,B,C', 'C', 2]));
    t.eq('多選：Ctrl 取消一層', ms.ctrlOff, 'A,C');
    t.eq('多選：Ctrl 加回來變主要', JSON.stringify(ms.ctrlOn), JSON.stringify(['A,B,C', 'B']));
    t.eq('多選：值不一樣顯示「多個值」、一樣顯示數字', JSON.stringify(ms.mixed), JSON.stringify(['', '多個值', '1']));
    t.eq('多選屬性：絕對值套全部、一筆 undo', JSON.stringify(ms.propX), JSON.stringify([5, 5, 5, '5', 1]));
    t.eq('多選屬性：undo 全部還原', JSON.stringify(ms.propUndo), JSON.stringify([0, 10, 20]));
    t.eq('多選方向鍵：整批一起移', JSON.stringify(ms.arrow), JSON.stringify([1, 1, 1]));
    t.eq('多選方向鍵：鎖定的跳過＋提示', JSON.stringify(ms.arrowLock), JSON.stringify([[2, 1, 2], '略過 1 層（鎖定／照 part.json 擺放）']));
    t.eq('多選縮放：三層都進模式', ms.scaleItems, 3);
    t.eq('多選縮放：% 是原圖的絕對值', ms.pct, '32,16,8');
    t.eq('多選縮放：% 一樣顯示、寬不一樣顯示多個值', JSON.stringify(ms.pctShown), JSON.stringify(['50', '', '多個值']));
    t.eq('多選縮放：寬絕對值、等比', ms.w, '20x20,20x20,20x20');
    t.eq('多選縮放：每次確定一步 undo', ms.steps, 2);
    t.eq('多選縮放：undo 一步全部回去', ms.wUndo, '32,16,8');
    t.eq('多選縮放：跳過鎖定的、警告一次、把手在主要那層', JSON.stringify(ms.skip), JSON.stringify(['C,A', 1, 'C']));
    t.eq('多選縮放：取消全部還原', ms.cancel, '32,8');
    t.eq('多選縮放：全部不能縮退回移動', ms.allBlocked, 'move');
    t.eq('多選：普通點回到只選一層', JSON.stringify(ms.single), JSON.stringify(['A', 0]));
    t.eq('畫布 Ctrl＋點：加選、變主要', JSON.stringify(ms.cvAdd), JSON.stringify(['A,C', 'C']));
    t.eq('畫布 Ctrl＋點：已選的拿掉、不拖不記 undo', JSON.stringify(ms.cvOff), JSON.stringify(['A,B', 'B', 0, 0]));
    t.eq('畫布 Ctrl＋點：剩一層不動', ms.cvLast, 'A');
    t.eq('畫布 Ctrl＋點：存讀模式也能用、不離開模式', JSON.stringify(ms.cvSl), JSON.stringify(['A,B', 'sl']));
    t.eq('畫布：普通點回到只選一層', ms.cvPlain, 'C');
    t.eq('框選：空白處拖＝換成框到的、最上面那層是主要、不搬不記 undo', JSON.stringify(ms.band), JSON.stringify(['A,B', 'B', 0, 100, 0]));
    t.eq('框選：Ctrl＋點空白不動', ms.bandTapCtrl, 'A,B');
    t.eq('畫布：點空白＝什麼都不選', JSON.stringify(ms.bandTap), JSON.stringify(['', null]));
    t.eq('框選：框到 0 層不動', ms.bandNone, 'A,B');
    t.eq('框選：只碰到透明的邊不算', ms.bandClear, 'A,B');
    t.eq('框選：碰到不透明像素就算', ms.bandPixel, 'C,D');
    t.eq('框選：Ctrl＝加選', JSON.stringify(ms.bandAdd), JSON.stringify(['A,C', 'C']));
    t.eq('框選：跳過隱藏的', ms.bandHidden, 'A');
    t.eq('框選：Esc 取消', ms.bandEsc, 'A');
    t.eq('框選：存讀模式也能用、不離開模式', JSON.stringify(ms.bandSl), JSON.stringify(['A,B', 'sl']));
    t.eq('圖層清單：點空白＝什麼都不選', JSON.stringify(ms.listTap), JSON.stringify(['', null]));
    t.eq('Delete：刪選取的、跳過鎖定、一步 undo、什麼都不選', JSON.stringify(ms.del),
         JSON.stringify([ms.before.replace(/A,|C,/g, ''), '', null, 1, '刪除 2 個圖層（跳過 1 個鎖定）']));
    t.eq('Delete：undo 整批救回、原順序、選回原本那層', JSON.stringify(ms.delUndo), JSON.stringify([ms.before, 'C']));
    t.eq('Delete：redo', ms.delRedo, ms.before.replace(/A,|C,/g, ''));
    t.eq('Delete：全部鎖定不刪＋提示', JSON.stringify(ms.delAllLocked), JSON.stringify([ms.before, '選取的 1 層都鎖定，沒有刪除']));
    t.eq('Backspace 不刪圖層', ms.backspace, ms.before);
    t.eq('✕：只刪那列、不看鎖定、選取不動只拿掉它', JSON.stringify(ms.x), JSON.stringify([ms.before.replace('B,', ''), 'A,C', 'C']));
    t.eq('✕：可以 undo', JSON.stringify(ms.xUndo), JSON.stringify([ms.before, true]));
    t.eq('變形模式有框：Delete 刪框不刪圖層', JSON.stringify(ms.warp), JSON.stringify([ms.before, 1, 0]));
});
